-- supabase/migrations/20261231T1600_ub1x7q_orden_unica_cobro.sql
--
-- cambia: public._conta_cuota_aprobar · prueba: supabase/staging/sql/20261231_ub1x7q_orden_unica_cobro_prueba.sql
--
-- UB1 · COBRAR EL MES CON UN SOLO BOTÓN (Julio, 29/12: «un único paso manual al mes»). El «Sí» se guarda (quién, cuándo, a quién y cuánto) y es el
-- permiso de los correos y los cargos de ESE mes. El servidor sigue con la página cerrada y solo puede hacer lo guardado, una vez.
--   · AÑADE conta_cobro_un_boton: en qué empresas y desde qué mes se puede. NACE VACÍA: aplicar esto no enciende nada en ninguna empresa.
--   · AÑADE conta_cobro_orden y conta_cobro_orden_cliente: el «Sí» y, por cliente, lo confirmado y por dónde va. Una orden por empresa y mes.
--   · AÑADE conta_cobro_duda_vista: la respuesta «sí, cobrar» a la duda de un cliente, por el importe que se veía.
--   · UNA SOLA APROBACIÓN AL MES: el «Sí» aprueba por _conta_cuota_aprobar, la de «Cuotas del mes»; si lo vigente ya es eso mismo, se usa y no se
--     aprueba otra vez.
--   · CAMBIA _conta_cuota_aprobar en una cosa, y solo dentro del «Sí»: un cargo de GoCardless sin ficha en Sumied, dicho en la orden, no impide aprobar a
--     los demás. Por el camino de siempre («Aprobar») sigue impidiéndolo.
--   · Todo envío pide antes su permiso (conta_cobro_orden_permiso), que mira que ese cliente, ese paso y ese importe están en el «Sí» y lo apunta ANTES de
--     salir. Un aviso apuntado y sin constancia de haber salido NO se repite: ese cliente queda fuera y se dice.
-- Regla 9: todo por account_id y company_id. No cobra, no avisa y no cambia ninguna fila al aplicarse. Se puede pasar dos veces.
-- Vuelta atrás: supabase/vuelta-atras/20261231T1600_ub1x7q_orden_unica_cobro.down.sql

set local lock_timeout = '20s';

-- ── 1 · Las tablas ──────────────────────────────────────────────────────────
create table if not exists public.conta_cobro_un_boton (
  company_id uuid primary key references public.company(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  desde_mes text not null check (desde_mes ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  encendido_at timestamptz not null default now());
comment on table public.conta_cobro_un_boton is 'UB1 · Empresas que cobran el mes con un solo botón, y desde qué mes. Nace vacía: sin fila, el «Sí» no hace nada.';

create table if not exists public.conta_cobro_orden (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.company(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  mes text not null check (mes ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  aprobacion_id uuid not null references public.conta_cuota_aprobacion(id),
  dicho_por uuid not null,
  dicho_por_name text not null,
  dicho_at timestamptz not null default now(),
  n integer not null check (n > 0),
  total_cent bigint not null check (total_cent > 0),
  n_notas integer not null check (n_notas >= 0),
  notas_cent bigint not null check (notas_cent >= 0),
  estado text not null default 'en_marcha' check (estado in ('en_marcha', 'acabada', 'parada')),
  parada_porque text,
  turno uuid,
  turno_hasta timestamptz,
  sin_avance_desde timestamptz,
  ultimo_error text,
  resumen jsonb,
  acabada_at timestamptz,
  unique (company_id, mes));
comment on table public.conta_cobro_orden is 'UB1 · El «Sí» del cobro de un mes: quién, cuándo, a cuántos y cuánto. Una por empresa y mes. La escribe solo el servidor.';

create table if not exists public.conta_cobro_orden_cliente (
  orden_id uuid not null references public.conta_cobro_orden(id) on delete cascade,
  party_id uuid not null,
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  cliente text not null,
  total_cent bigint not null check (total_cent > 0),
  nota_cent bigint not null check (nota_cent >= 0),
  pausas jsonb not null default '[]'::jsonb check (jsonb_typeof(pausas) = 'array'),
  hechos text[] not null default '{}' check (hechos <@ array['nota', 'aviso', 'pausa', 'cargo']),
  empezado text check (empezado in ('nota', 'aviso', 'pausa', 'cargo')),
  empezado_at timestamptz,
  intentos smallint not null default 0,
  reintentar_at timestamptz,
  ultimo_fallo text,
  fuera text,
  fuera_at timestamptz,
  primary key (orden_id, party_id));
comment on table public.conta_cobro_orden_cliente is
  'UB1 · Lo confirmado de cada cliente. total_cent: todo lo suyo del mes; nota_cent: lo que avisa y carga Sumied (el resto lo cobra ya GoCardless o va aparte); pausas: sus suscripciones por pausar.';

create table if not exists public.conta_cobro_duda_vista (
  company_id uuid not null references public.company(id) on delete cascade,
  mes text not null check (mes ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  party_id uuid not null references public.party(id) on delete cascade,
  tipo text not null check (tipo in ('baja', 'cambio')),
  account_id uuid not null references public.accounts(id) on delete cascade,
  cent bigint not null check (cent > 0),
  por uuid not null,
  por_name text,
  vista_at timestamptz not null default now(),
  primary key (company_id, mes, party_id, tipo));
comment on table public.conta_cobro_duda_vista is 'UB1 · «Sí, cobrar X» a la duda de un cliente. Vale solo por ese importe: si cambia, se vuelve a preguntar.';

alter table public.conta_cobro_un_boton enable row level security;
alter table public.conta_cobro_orden enable row level security;
alter table public.conta_cobro_orden_cliente enable row level security;
alter table public.conta_cobro_duda_vista enable row level security;
revoke all on public.conta_cobro_un_boton, public.conta_cobro_orden, public.conta_cobro_orden_cliente, public.conta_cobro_duda_vista from public, anon, authenticated;
-- Escribir, solo por las funciones de aquí; el servidor lee directamente la orden.
grant select on public.conta_cobro_un_boton, public.conta_cobro_orden, public.conta_cobro_orden_cliente, public.conta_cobro_duda_vista to authenticated, service_role;
drop policy if exists conta_cobro_un_boton_lee on public.conta_cobro_un_boton;
create policy conta_cobro_un_boton_lee on public.conta_cobro_un_boton for select to authenticated using (public.belongs_to_account(account_id) and public._acc_empresa_ok(company_id));
drop policy if exists conta_cobro_orden_lee on public.conta_cobro_orden;
create policy conta_cobro_orden_lee on public.conta_cobro_orden for select to authenticated using (public.belongs_to_account(account_id) and public._acc_empresa_ok(company_id));
drop policy if exists conta_cobro_orden_cliente_lee on public.conta_cobro_orden_cliente;
create policy conta_cobro_orden_cliente_lee on public.conta_cobro_orden_cliente for select to authenticated using (public.belongs_to_account(account_id) and public._acc_empresa_ok(company_id));
drop policy if exists conta_cobro_duda_vista_lee on public.conta_cobro_duda_vista;
create policy conta_cobro_duda_vista_lee on public.conta_cobro_duda_vista for select to authenticated using (public.belongs_to_account(account_id) and public._acc_empresa_ok(company_id));

-- ── 2 · Aprobar: un cargo sin ficha no frena a los demás, y solo dentro del «Sí» ─────────────────────────────────
-- Desde lo que hay desplegado: si la frase no está una sola vez, no es la medida y no se toca.
select public._respaldar_funcion('public._conta_cuota_aprobar(uuid,text,uuid,text,integer,bigint,jsonb,jsonb)', '20261231T1600_ub1x7q_orden_unica_cobro')
 where position('UB1' in pg_get_functiondef('public._conta_cuota_aprobar(uuid,text,uuid,text,integer,bigint,jsonb,jsonb)'::regprocedure)) = 0;
do $$
declare
  v_def text := pg_get_functiondef('public._conta_cuota_aprobar(uuid,text,uuid,text,integer,bigint,jsonb,jsonb)'::regprocedure);
  v_de constant text := $f$where (v_comparada or g.o_tipo <> 'cuota' or not g.o_pausada) and not exists$f$;
  v_a constant text := $f$where (v_comparada or g.o_tipo <> 'cuota' or not g.o_pausada)
                      -- UB1 · Dentro del «Sí», los cargos sin ficha que la orden dice que deja aparte no impiden aprobar a los demás.
                      and not (g.o_party is null and g.o_gc_id = any (string_to_array(coalesce(current_setting('conta.cobro_sin_ficha', true), ''), ',')))
                      and not exists$f$;
  v_n int;
begin
  if position('UB1' in v_def) > 0 then return; end if;
  v_n := (length(v_def) - length(replace(v_def, v_de, ''))) / length(v_de);
  if v_n <> 1 then raise exception 'UB1: _conta_cuota_aprobar no es la medida (la frase está % veces, y era 1). No se toca.', v_n; end if;
  execute replace(v_def, v_de, v_a);
end $$;

-- ── 3 · Lo que mira la pantalla, y la respuesta a una duda ─────────────────────
-- Para conta-cobro: si esta empresa cobra con un botón, su orden del mes, a quién frena su ficha (y por qué) y las dudas ya contestadas.
create or replace function public.conta_cobro_orden_datos(p_company uuid, p_mes text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Lo del cobro con un botón lo pide el servidor.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'encendido', exists (select 1 from public.conta_cobro_un_boton b where b.company_id = p_company and p_mes >= b.desde_mes),
    'orden', (select jsonb_build_object('id', o.id, 'estado', o.estado, 'por', o.dicho_por_name, 'cuando', o.dicho_at, 'n', o.n, 'total_cent', o.total_cent, 'resumen', o.resumen)
                from public.conta_cobro_orden o where o.company_id = p_company and o.mes = p_mes),
    'frenan', coalesce((select jsonb_agg(jsonb_build_object('party_id', x->>'party_id', 'motivo',
                          (select string_agg(k->>'detalle', ' ') from jsonb_array_elements(x->'comprobaciones') k where not (k->>'ok')::boolean and k->>'nivel' <> 'aviso')))
                          from jsonb_array_elements(public._conta_cobro_comprobar_filas(p_company, p_mes, null)) x where x->>'estado' = 'frena'), '[]'::jsonb),
    'vistas', coalesce((select jsonb_agg(jsonb_build_object('party_id', v.party_id, 'tipo', v.tipo, 'cent', v.cent)) from public.conta_cobro_duda_vista v where v.company_id = p_company and v.mes = p_mes), '[]'::jsonb));
end $$;
revoke all on function public.conta_cobro_orden_datos(uuid, text) from public, anon, authenticated;
grant execute on function public.conta_cobro_orden_datos(uuid, text) to service_role;

-- «Sí, cobrar X» a la duda de un cliente. («Este mes no» es conta_previsto_dejar_fuera, la de siempre.)
create or replace function public.conta_cobro_duda_contestar(p_company uuid, p_mes text, p_party uuid, p_tipo text, p_cent bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_nombre text; v_quien text := public.conta_nombre_actor();
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not (public.belongs_to_account(v_cuenta) and public._acc_empresa_ok(p_company)) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public._conta_cuota_es_aprobador(p_company) then raise exception 'Solo una persona con el permiso «Aprobar cuotas» contesta esta duda.' using errcode = '42501'; end if;
  if p_mes is null or p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes tiene que ser AAAA-MM.' using errcode = '22023'; end if;
  if p_tipo not in ('baja', 'cambio') or coalesce(p_cent, 0) <= 0 then raise exception 'Esa duda no se contesta así: hay que arreglarla o dejar fuera al cliente.' using errcode = '22023'; end if;
  if exists (select 1 from public.conta_cobro_orden o where o.company_id = p_company and o.mes = p_mes) then raise exception 'El cobro de % ya se ha mandado: ese cliente se cobra desde «Revisar el cobro».', public._conta_cobro_mes_texto(p_mes) using errcode = '23514'; end if;
  select name into v_nombre from public.party where id = p_party and account_id = v_cuenta;
  if v_nombre is null then raise exception 'Ese cliente no está.' using errcode = 'P0002'; end if;
  insert into public.conta_cobro_duda_vista (company_id, mes, party_id, tipo, account_id, cent, por, por_name) values (p_company, p_mes, p_party, p_tipo, v_cuenta, p_cent, auth.uid(), v_quien)
  on conflict (company_id, mes, party_id, tipo) do update set cent = excluded.cent, por = excluded.por, por_name = excluded.por_name, vista_at = now();
  return jsonb_build_object('frase', format('%s entra en el cobro de %s por %s.', v_nombre, public._conta_cobro_mes_texto(p_mes), public._conta_cuota_euros(p_cent)));
end $$;
revoke all on function public.conta_cobro_duda_contestar(uuid, text, uuid, text, bigint) from public, anon;
grant execute on function public.conta_cobro_duda_contestar(uuid, text, uuid, text, bigint) to authenticated;

-- ── 4 · El «Sí»: todo o nada, en una transacción ────────────────────────────
-- p_clientes, p_recibos y p_sin_recibo los calcula conta-cobro con la vara de siempre. p_fuera: los clientes con duda, [{party_id, motivo}]. p_sin_ficha: los
-- cargos de GoCardless sin ficha, que se dicen y se dejan aparte. p_notas / p_notas_cent: los correos y cargos que se confirmaron.
create or replace function public.conta_cobro_orden_decir(p_company uuid, p_mes text, p_user uuid, p_quien text, p_n integer, p_total_cent bigint, p_notas integer, p_notas_cent bigint,
                                                          p_clientes jsonb, p_fuera jsonb, p_sin_ficha text[], p_recibos jsonb, p_sin_recibo jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_txt text; v_quien text := coalesce(nullif(btrim(p_quien), ''), 'Una persona de la cuenta'); v_o public.conta_cobro_orden; v_a public.conta_cuota_aprobacion;
        v_ap uuid; v_id uuid; v_n int; v_cent bigint;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'El cobro del mes pasa por el servidor del cobro.' using errcode = '42501'; end if;
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if p_mes is null or p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes tiene que ser AAAA-MM.' using errcode = '22023'; end if;
  v_txt := public._conta_cobro_mes_texto(p_mes);
  if not exists (select 1 from public.conta_cobro_un_boton b where b.company_id = p_company and p_mes >= b.desde_mes) then
    raise exception 'El cobro con un solo botón no está encendido en esta empresa para %. No se ha hecho nada.', v_txt using errcode = '42501';
  end if;
  -- Los correos a clientes los autoriza Julio (24/12); y quien aprueba el cobro tiene el permiso «Aprobar cuotas».
  if not exists (select 1 from public.platform_admins z where z.user_id = p_user and z.active) then raise exception 'El cobro del mes lo manda Julio. No se ha hecho nada.' using errcode = '42501'; end if;
  if not public._conta_cuota_es_aprobador_de(p_company, p_user) then raise exception 'No tienes el permiso «Aprobar cuotas» en esta empresa. No se ha hecho nada.' using errcode = '42501'; end if;
  if p_mes < public._conta_cuota_mes_hoy() then raise exception 'Ese mes ya pasó: no se cobra.' using errcode = '22023'; end if;
  if jsonb_typeof(p_clientes) is distinct from 'array' or jsonb_typeof(p_recibos) is distinct from 'array' then raise exception 'Faltan los clientes del mes.' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('cobro:' || p_company::text || ':' || p_mes, 0));
  select * into v_o from public.conta_cobro_orden where company_id = p_company and mes = p_mes;
  if v_o.id is not null then raise exception 'El cobro de % ya lo mandó % el %: no se manda dos veces.', v_txt, v_o.dicho_por_name, to_char(v_o.dicho_at at time zone 'Europe/Madrid', 'DD/MM/YYYY "a las" HH24:MI') using errcode = '23505'; end if;

  -- Los que tienen una duda, fuera de este mes: solo ellos.
  insert into public.conta_cobro_fuera_mes (account_id, company_id, party_id, mes, motivo, por_name)
  select v_cuenta, p_company, (f->>'party_id')::uuid, p_mes, left('Duda sin resolver al cobrar: ' || coalesce(nullif(btrim(f->>'motivo'), ''), 'sin decir cuál'), 200), v_quien
    from jsonb_array_elements(coalesce(p_fuera, '[]'::jsonb)) f
    join public.party p on p.id = (f->>'party_id')::uuid and p.account_id = v_cuenta
  on conflict (company_id, party_id, mes) where vuelto_at is null do nothing;
  update public.conta_recibo r set decision = 'este_mes_no', decidido_por_name = v_quien, decidido_at = now(), updated_at = now()
   where r.company_id = p_company and r.mes = p_mes and r.numero is null and r.estado = 'preparado' and r.decision <> 'este_mes_no'
     and r.party_id in (select (f->>'party_id')::uuid from jsonb_array_elements(coalesce(p_fuera, '[]'::jsonb)) f);

  -- Los recibos del mes, como «Preparar el cobro».
  perform public.conta_cobro_guardar(p_company, p_mes, p_recibos, coalesce(p_sin_recibo, '[]'::jsonb), v_quien);

  -- La aprobación del mes, la única: la vigente si ya es esto mismo y nada ha cambiado; si no, se aprueba por donde siempre.
  select * into v_a from public.conta_cuota_aprobacion a where a.company_id = p_company and a.mes = p_mes and a.estado = 'vigente';
  if v_a.id is not null and v_a.clientes = p_clientes and v_a.n = p_n and v_a.total_cent = p_total_cent and v_a.desglose is not null
     and not exists (select 1 from public.conta_cuota_cambio_tras_aprobar c where c.aprobacion_id = v_a.id and c.resuelta_at is null) then
    v_ap := v_a.id;
  else
    perform set_config('conta.cobro_sin_ficha', array_to_string(coalesce(p_sin_ficha, '{}'), ','), true);
    v_ap := (public._conta_cuota_aprobar(p_company, p_mes, p_user, v_quien, p_n, p_total_cent, p_clientes, '[]'::jsonb)->>'id')::uuid;
    perform set_config('conta.cobro_sin_ficha', '', true);
  end if;

  insert into public.conta_cobro_orden (company_id, account_id, mes, aprobacion_id, dicho_por, dicho_por_name, n, total_cent, n_notas, notas_cent)
  values (p_company, v_cuenta, p_mes, v_ap, p_user, v_quien, p_n, p_total_cent, p_notas, p_notas_cent) returning id into v_id;
  -- Lo de cada cliente: la nota (sus cuotas y los trabajos extra que van con ella) y sus suscripciones que GoCardless cobraría este mes.
  insert into public.conta_cobro_orden_cliente (orden_id, party_id, account_id, company_id, cliente, total_cent, nota_cent, pausas)
  select v_id, q.party, v_cuenta, p_company, q.cliente, q.total, q.nota,
         case when q.nota = 0 then '[]'::jsonb else coalesce((select jsonb_agg(jsonb_build_object('gc_id', s.gc_id, 'cent', round(s.importe * 100)::bigint) order by s.gc_id)
           from public.conta_gc_suscripcion s where s.company_id = p_company and s.estado = 'active' and s.gc_id in (select g->>'gc_id' from jsonb_array_elements(q.gc) g where g->>'tipo' = 'cuota')), '[]'::jsonb) end
    from (select (c->>'party_id')::uuid party, coalesce(nullif(btrim(c->>'cliente'), ''), 'Cliente sin nombre') cliente, (c->>'total_cent')::bigint total, c->'gc' gc,
                 (c->>'cobrar_cent')::bigint + coalesce((select sum((e->>'cent')::bigint) from jsonb_array_elements(c->'extras') e where e->>'forma' <> 'aparte'), 0) nota
            from jsonb_array_elements(p_clientes) c) q;
  select count(*) filter (where x.nota_cent > 0), coalesce(sum(x.nota_cent), 0) into v_n, v_cent from public.conta_cobro_orden_cliente x where x.orden_id = v_id;
  if v_n <> p_notas or v_cent <> p_notas_cent then
    raise exception 'Lo que confirmaste ya no es lo que hay: ahora serían % correos y cargos por %. No se ha hecho nada: vuelve a abrir la pantalla.', v_n, public._conta_cuota_euros(v_cent) using errcode = 'P0001';
  end if;

  -- Su recibo queda aprobado si es, al céntimo, lo confirmado.
  update public.conta_recibo r set decision = 'aprobado', decidido_por_name = v_quien, decidido_at = now(), updated_at = now()
    from public.conta_cobro_orden_cliente x
   where x.orden_id = v_id and x.nota_cent > 0 and r.company_id = p_company and r.mes = p_mes and r.party_id = x.party_id and r.numero is null and r.estado = 'preparado'
     and r.decision = 'pendiente' and cardinality(r.parado) = 0 and r.cobrar_cent = x.nota_cent;
  return jsonb_build_object('orden', v_id, 'aprobacion', v_ap, 'n', p_n, 'total_cent', p_total_cent, 'n_notas', v_n, 'notas_cent', v_cent,
    'frase', format('Cobro de %s en marcha: %s clientes, %s. Puedes cerrar la página: Sumied sigue solo y te avisa al acabar.', v_txt, p_n, public._conta_cuota_euros(p_total_cent)));
end $$;
revoke all on function public.conta_cobro_orden_decir(uuid, text, uuid, text, integer, bigint, integer, bigint, jsonb, jsonb, text[], jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.conta_cobro_orden_decir(uuid, text, uuid, text, integer, bigint, integer, bigint, jsonb, jsonb, text[], jsonb, jsonb) to service_role;

-- ── 5 · Seguir: el turno, por dónde va cada uno y el permiso de cada envío ─────────────────────────────────
-- Un solo servidor a la vez por orden. El turno dura más que lo que puede vivir una función: cuando caduca, no queda ninguna trabajando.
create or replace function public.conta_cobro_orden_turno(p_orden uuid, p_turno uuid)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Solo el servidor del cobro.' using errcode = '42501'; end if;
  update public.conta_cobro_orden set turno = p_turno, turno_hasta = now() + interval '8 minutes' where id = p_orden and estado = 'en_marcha' and (turno is null or turno_hasta < now());
  return found;
end $$;

create or replace function public.conta_cobro_orden_soltar(p_orden uuid, p_turno uuid, p_avanza boolean, p_error text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_o public.conta_cobro_orden;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Solo el servidor del cobro.' using errcode = '42501'; end if;
  update public.conta_cobro_orden set turno = null, turno_hasta = null, ultimo_error = left(p_error, 500), sin_avance_desde = case when p_avanza then null else coalesce(sin_avance_desde, now()) end
   where id = p_orden and turno = p_turno returning * into v_o;
  -- Seis horas sin avanzar: se para y se dice. No se queda intentándolo en silencio.
  if v_o.estado = 'en_marcha' and v_o.sin_avance_desde < now() - interval '6 hours' then
    update public.conta_cobro_orden set estado = 'parada', parada_porque = coalesce(v_o.ultimo_error, 'Lleva seis horas sin avanzar.') where id = p_orden;
    perform public._conta_cobro_orden_avisar(p_orden, format('El cobro de %s se ha parado: %s', public._conta_cobro_mes_texto(v_o.mes), coalesce(v_o.ultimo_error, 'lleva seis horas sin avanzar.')));
  end if;
end $$;

-- Avisa dentro de Sumied a quien dijo el «Sí». Si falla, no rompe nada.
create or replace function public._conta_cobro_orden_avisar(p_orden uuid, p_texto text)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.conta_crm_aviso (account_id, user_id, texto, url)
  select o.account_id, o.dicho_por, left(p_texto, 1000), format('/conta/ventas/clientes-y-cuotas/cobro?empresa=%s&mes=%s', o.company_id, o.mes) from public.conta_cobro_orden o
   where o.id = p_orden and exists (select 1 from public.user_profiles up where up.user_id = o.dicho_por and up.account_id = o.account_id and up.active);
exception when others then raise warning 'UB1 · No se ha podido avisar: %', sqlerrm;
end $$;

-- Por dónde va cada cliente. Primero pone al día lo hecho con lo que de verdad consta (número de nota, aviso, suscripción pausada, cargo): así una orden
-- cortada a la mitad se reanuda sin repetir nada, aunque el servidor no llegara a contarlo.
create or replace function public.conta_cobro_orden_estado(p_orden uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_o public.conta_cobro_orden; v_frenan jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Solo el servidor del cobro.' using errcode = '42501'; end if;
  select * into v_o from public.conta_cobro_orden where id = p_orden;
  if v_o.id is null then raise exception 'Esa orden no está.' using errcode = 'P0002'; end if;
  with v as (
    select x.party_id, x.hechos antes, array(select distinct h from unnest(x.hechos
        || case when r.numero is not null and r.cobrar_cent = x.nota_cent and r.anulada_motivo is null then array['nota'] else '{}'::text[] end
        || case when (select nullif(e.detalle->>'total_cent', '')::bigint from public.conta_recibo_evento e where e.recibo_id = r.id and e.tipo = 'aviso_cargo' order by e.cuando desc limit 1) = x.nota_cent then array['aviso'] else '{}'::text[] end
        || case when x.pausas <> '[]'::jsonb and not exists (select 1 from jsonb_array_elements(x.pausas) z join public.conta_gc_suscripcion s on s.company_id = v_o.company_id and s.gc_id = z->>'gc_id' where s.estado = 'active') then array['pausa'] else '{}'::text[] end
        || case when r.gc_cobro_id is not null and r.cobrar_cent = x.nota_cent and r.estado not in ('preparado', 'cancelado') and r.anulada_motivo is null then array['cargo'] else '{}'::text[] end) h order by h) ahora
      from public.conta_cobro_orden_cliente x left join public.conta_recibo r on r.company_id = v_o.company_id and r.mes = v_o.mes and r.party_id = x.party_id
     where x.orden_id = p_orden and x.nota_cent > 0)
  update public.conta_cobro_orden_cliente c set hechos = v.ahora, empezado = case when c.empezado = any (v.ahora) then null else c.empezado end, intentos = 0, reintentar_at = null
    from v where c.orden_id = p_orden and c.party_id = v.party_id and cardinality(v.ahora) > cardinality(v.antes);
  select coalesce(jsonb_object_agg(q.p, q.m), '{}'::jsonb) into v_frenan from (select f.o_party::text p, string_agg(distinct f.o_motivo, '; ') m from public._conta_cuota_frenan(v_o.company_id, v_o.mes) f group by f.o_party) q;
  return jsonb_build_object('id', v_o.id, 'company_id', v_o.company_id, 'mes', v_o.mes, 'estado', v_o.estado, 'dicho_por', v_o.dicho_por, 'dicho_por_name', v_o.dicho_por_name,
    'clientes', coalesce((select jsonb_agg(jsonb_build_object('party_id', x.party_id, 'cliente', x.cliente, 'total_cent', x.total_cent, 'nota_cent', x.nota_cent, 'pausas', x.pausas, 'hechos', to_jsonb(x.hechos),
        'empezado', x.empezado, 'fuera', x.fuera, 'espera', x.reintentar_at is not null and x.reintentar_at > now(), 'recibo_id', r.id, 'ahora_cent', r.cobrar_cent,
        'parado', case when x.nota_cent = 0 or 'cargo' = any (x.hechos) then null
                       when r.id is null then 'ya no tiene su nota del mes'
                       when r.anulada_motivo is not null then 'su nota se ha anulado'
                       when r.estado = 'cancelado' then 'su cargo se ha cancelado en GoCardless'
                       when r.decision = 'este_mes_no' then 'se ha dejado fuera de este mes'
                       when r.decision <> 'aprobado' then 'su nota no está aprobada'
                       when cardinality(r.parado) > 0 then array_to_string(r.parado, '; ')
                       else v_frenan->>x.party_id::text end) order by x.cliente, x.party_id)
      from public.conta_cobro_orden_cliente x left join public.conta_recibo r on r.company_id = v_o.company_id and r.mes = v_o.mes and r.party_id = x.party_id where x.orden_id = p_orden), '[]'::jsonb));
end $$;

-- Las notas de los clientes que toca, de una vez. Al que frena su ficha o lo aprobado se le deja fuera, y las demás se numeran.
create or replace function public.conta_cobro_orden_notas(p_orden uuid, p_parties uuid[])
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_o public.conta_cobro_orden; v_ids uuid[]; v_cent bigint; v_r jsonb; v_porque text; v_uno record; v_n int := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Solo el servidor del cobro.' using errcode = '42501'; end if;
  select * into v_o from public.conta_cobro_orden where id = p_orden and estado = 'en_marcha' for share;
  if v_o.id is null then raise exception 'Esa orden no está en marcha.' using errcode = 'P0002'; end if;
  update public.conta_cobro_orden_cliente c set fuera = left(q.motivo, 500), fuera_at = now()
    from (select z.party, string_agg(distinct z.motivo, '; ') motivo from (
            select (x->>'party_id')::uuid party, 'su ficha lo frena: ' || (select string_agg(k->>'detalle', ' ') from jsonb_array_elements(x->'comprobaciones') k where not (k->>'ok')::boolean and k->>'nivel' <> 'aviso') motivo
              from jsonb_array_elements(public._conta_cobro_comprobar_filas(v_o.company_id, v_o.mes, null)) x where x->>'estado' = 'frena'
            union all select f.o_party, f.o_motivo from public._conta_cuota_frenan(v_o.company_id, v_o.mes) f) z group by z.party) q
   where c.orden_id = p_orden and c.party_id = q.party and c.party_id = any (p_parties) and c.fuera is null and not ('nota' = any (c.hechos));
  select array_agg(r.id), sum(r.cobrar_cent) into v_ids, v_cent from public.conta_cobro_orden_cliente c join public.conta_recibo r on r.company_id = v_o.company_id and r.mes = v_o.mes and r.party_id = c.party_id
   where c.orden_id = p_orden and c.party_id = any (p_parties) and c.fuera is null and c.nota_cent > 0 and not ('nota' = any (c.hechos))
     and r.numero is null and r.estado = 'preparado' and r.decision = 'aprobado' and cardinality(r.parado) = 0 and r.cobrar_cent = c.nota_cent;
  if v_ids is null then return jsonb_build_object('n', 0, 'ok', true); end if;
  begin
    v_r := public.conta_notas_emitir(v_o.company_id, v_o.mes, v_o.dicho_por_name, v_ids, v_cent);
    if not coalesce((v_r->>'ok')::boolean, false) then raise exception '%', v_r->>'frase' using errcode = 'P0001'; end if;
    return v_r;
  exception when others then
    v_porque := sqlerrm;
  end;
  -- Emitirlas es todo o nada: si una no se puede, se va una a una y solo esa espera (y a la tercera queda fuera).
  for v_uno in select r.id, r.party_id, r.cobrar_cent cent from public.conta_recibo r where r.id = any (v_ids) order by r.party_id loop
    begin
      v_r := public.conta_notas_emitir(v_o.company_id, v_o.mes, v_o.dicho_por_name, array[v_uno.id], v_uno.cent);
      if not coalesce((v_r->>'ok')::boolean, false) then raise exception '%', v_r->>'frase' using errcode = 'P0001'; end if;
      v_n := v_n + 1;
    exception when others then
      perform public.conta_cobro_orden_apuntar(p_orden, v_uno.party_id, 'nota', 'reintentar', 'su nota no se ha podido emitir: ' || sqlerrm);
    end;
  end loop;
  return jsonb_build_object('n', v_n, 'ok', true, 'una_a_una', v_porque);
end $$;

-- EL PERMISO de un envío, justo antes de hacerlo: solo lo que dice el «Sí» (ese cliente, ese mes, ese paso y ese importe), en su orden y una vez. Lo deja
-- apuntado como empezado. Un aviso empezado no se vuelve a permitir: no se sabe si salió. Pausar y cargar sí se pueden repetir: GoCardless no los duplica.
create or replace function public.conta_cobro_orden_permiso(p_orden uuid, p_company uuid, p_mes text, p_party uuid, p_paso text, p_cent bigint, p_sub text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_o public.conta_cobro_orden; v_c public.conta_cobro_orden_cliente; v_no text;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Solo el servidor del cobro.' using errcode = '42501'; end if;
  select * into v_o from public.conta_cobro_orden where id = p_orden for share;
  select * into v_c from public.conta_cobro_orden_cliente where orden_id = p_orden and party_id = p_party for update;
  v_no := case
    when v_o.id is null or v_o.company_id is distinct from p_company or v_o.mes is distinct from p_mes then 'no hay un «Sí» para esa empresa y ese mes'
    when v_o.estado <> 'en_marcha' then 'el cobro está parado o ya acabó'
    when p_mes < public._conta_cuota_mes_hoy() then 'el mes del «Sí» ya ha pasado'
    when v_c.party_id is null then 'ese cliente no estaba en lo que se confirmó'
    when v_c.fuera is not null then 'ese cliente ha quedado fuera: ' || v_c.fuera
    when p_paso is null or p_paso not in ('aviso', 'pausa', 'cargo') then 'ese paso no existe'
    when p_paso = any (v_c.hechos) then 'ya estaba hecho'
    when p_paso = 'aviso' and not ('nota' = any (v_c.hechos)) then 'aún no tiene su nota'
    when p_paso <> 'aviso' and not ('aviso' = any (v_c.hechos)) then 'aún no tiene su aviso'
    when p_paso = 'cargo' and v_c.pausas <> '[]'::jsonb and not ('pausa' = any (v_c.hechos)) then 'aún no están pausadas sus suscripciones'
    when p_paso = 'pausa' and not (v_c.pausas @> jsonb_build_array(jsonb_build_object('gc_id', p_sub, 'cent', p_cent))) then 'esa suscripción, por ese importe, no estaba en lo que se confirmó'
    when p_paso <> 'pausa' and p_cent is distinct from v_c.nota_cent then format('se confirmó %s y ahora sería %s', public._conta_cuota_euros(v_c.nota_cent), public._conta_cuota_euros(p_cent))
    when p_paso = 'aviso' and v_c.empezado = 'aviso' then 'no se sabe si su aviso salió'
  end;
  -- «todo»: no es cosa de este cliente, es que la orden no puede seguir; no se le deja fuera por eso.
  if v_no is not null then return jsonb_build_object('ok', false, 'porque', v_no, 'todo', v_o.id is null or v_o.company_id is distinct from p_company or v_o.mes is distinct from p_mes or v_o.estado <> 'en_marcha' or p_mes < public._conta_cuota_mes_hoy()); end if;
  update public.conta_cobro_orden_cliente set empezado = p_paso, empezado_at = clock_timestamp() where orden_id = p_orden and party_id = p_party;
  return jsonb_build_object('ok', true);
end $$;

-- Lo que ha pasado con un paso: «hecho» (ya no había nada que hacer), «reintentar» (seguro que no salió: tres veces como mucho), «esperar» (un límite o un
-- permiso de Google: no cuenta como intento) o «fuera» (solo ese cliente).
create or replace function public.conta_cobro_orden_apuntar(p_orden uuid, p_party uuid, p_paso text, p_que text, p_porque text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_c public.conta_cobro_orden_cliente; v_porque text := left(coalesce(nullif(btrim(p_porque), ''), 'sin decir por qué'), 500);
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Solo el servidor del cobro.' using errcode = '42501'; end if;
  if p_que is null or p_que not in ('hecho', 'reintentar', 'esperar', 'fuera') then raise exception 'Eso no se apunta.' using errcode = '22023'; end if;
  select * into v_c from public.conta_cobro_orden_cliente where orden_id = p_orden and party_id = p_party for update;
  if v_c.party_id is null then raise exception 'Ese cliente no está en la orden.' using errcode = 'P0002'; end if;
  if v_c.fuera is not null or p_paso = any (v_c.hechos) then return; end if;
  if p_que = 'hecho' then
    update public.conta_cobro_orden_cliente set hechos = hechos || p_paso, empezado = null, intentos = 0, reintentar_at = null where orden_id = p_orden and party_id = p_party;
    -- Pausadas en GoCardless (leído allí en vivo) pero cortado antes de contarlo: la copia se pone al día, como conta_cobro_pausa_acabar, o el candado del
    -- cargo creería que GoCardless aún le cobra.
    if p_paso = 'pausa' then
      update public.conta_gc_suscripcion s set estado = 'paused', proximo_cobro_fecha = null, proximo_cobro_importe = null
       where s.company_id = v_c.company_id and s.estado = 'active' and s.gc_id in (select z->>'gc_id' from jsonb_array_elements(v_c.pausas) z);
    end if;
  elsif p_que = 'esperar' then
    update public.conta_cobro_orden_cliente set empezado = null, reintentar_at = now() + interval '30 minutes', ultimo_fallo = v_porque where orden_id = p_orden and party_id = p_party;
  elsif p_que = 'reintentar' and v_c.intentos < 2 then
    update public.conta_cobro_orden_cliente set empezado = null, intentos = intentos + 1, reintentar_at = now() + interval '10 minutes', ultimo_fallo = v_porque where orden_id = p_orden and party_id = p_party;
  else
    update public.conta_cobro_orden_cliente set fuera = v_porque, fuera_at = now(), ultimo_fallo = v_porque where orden_id = p_orden and party_id = p_party;
  end if;
end $$;

-- El final, con contenido: cobrados + fuera = lo confirmado, y por qué queda fuera cada uno. Dice también si ya tenía su aviso o su suscripción pausada.
create or replace function public.conta_cobro_orden_acabar(p_orden uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_o public.conta_cobro_orden; v_r jsonb; v_faltan int; v_n int; v_cent bigint; v_nf int; v_cf bigint; v_lista text;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Solo el servidor del cobro.' using errcode = '42501'; end if;
  select * into v_o from public.conta_cobro_orden where id = p_orden for update;
  if v_o.id is null then raise exception 'Esa orden no está.' using errcode = 'P0002'; end if;
  if v_o.estado = 'acabada' then return v_o.resumen; end if;
  if v_o.estado <> 'en_marcha' then raise exception 'Ese cobro está parado.' using errcode = '23514'; end if;
  select count(*) filter (where x.fuera is null and x.nota_cent > 0 and not ('cargo' = any (x.hechos))), count(*) filter (where x.fuera is null), coalesce(sum(x.total_cent) filter (where x.fuera is null), 0),
         count(*) filter (where x.fuera is not null), coalesce(sum(x.total_cent) filter (where x.fuera is not null), 0)
    into v_faltan, v_n, v_cent, v_nf, v_cf from public.conta_cobro_orden_cliente x where x.orden_id = p_orden;
  if v_faltan > 0 then raise exception 'Aún faltan % clientes.', v_faltan using errcode = '23514'; end if;
  if v_n + v_nf <> v_o.n or v_cent + v_cf <> v_o.total_cent then raise exception 'Lo hecho y lo que queda fuera no suman lo confirmado.' using errcode = '23514'; end if;
  select string_agg(s.t, '; ' order by s.o) into v_lista from (
    select row_number() over (order by x.cliente) o, format('%s (%s): %s', x.cliente, public._conta_cuota_euros(x.total_cent), x.fuera) t from public.conta_cobro_orden_cliente x where x.orden_id = p_orden and x.fuera is not null order by x.cliente limit 5) s;
  v_r := jsonb_build_object('n', v_n, 'cent', v_cent, 'n_fuera', v_nf, 'fuera_cent', v_cf,
    'correos', (select count(*) from public.conta_cobro_orden_cliente x where x.orden_id = p_orden and 'aviso' = any (x.hechos)), 'cargos', (select count(*) from public.conta_cobro_orden_cliente x where x.orden_id = p_orden and 'cargo' = any (x.hechos)),
    'fuera', coalesce((select jsonb_agg(jsonb_build_object('party_id', x.party_id, 'cliente', x.cliente, 'cent', x.total_cent, 'motivo', x.fuera, 'avisado', 'aviso' = any (x.hechos), 'pausado', 'pausa' = any (x.hechos)) order by x.cliente)
                         from public.conta_cobro_orden_cliente x where x.orden_id = p_orden and x.fuera is not null), '[]'::jsonb),
    'frase', format('Cobro de %s: %s clientes, %s.%s', public._conta_cobro_mes_texto(v_o.mes), v_n, public._conta_cuota_euros(v_cent),
      case when v_nf = 0 then ' Todo lo que confirmaste está hecho.' else format(' De los %s que confirmaste, %s %s fuera por %s: %s%s.', v_o.n, v_nf, case when v_nf = 1 then 'queda' else 'quedan' end, public._conta_cuota_euros(v_cf), v_lista,
        case when v_nf > 5 then format('; y %s más', v_nf - 5) else '' end) end));
  update public.conta_cobro_orden set estado = 'acabada', acabada_at = now(), resumen = v_r, turno = null, turno_hasta = null, ultimo_error = null where id = p_orden;
  perform public._conta_cobro_orden_avisar(p_orden, v_r->>'frase');
  return v_r;
end $$;

-- Parar y seguir, desde la pantalla: lo que ya ha salido no se deshace; lo demás no sale mientras esté parado.
create or replace function public.conta_cobro_orden_mando(p_orden uuid, p_que text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_o public.conta_cobro_orden; v_quien text := public.conta_nombre_actor();
begin
  select * into v_o from public.conta_cobro_orden where id = p_orden for update;
  if v_o.id is null or not (public.belongs_to_account(v_o.account_id) and public._acc_empresa_ok(v_o.company_id)) then raise exception 'Ese cobro no está.' using errcode = 'P0002'; end if;
  if p_que = 'parar' then
    if not public.current_user_is_admin_or_manager_of(v_o.account_id) then raise exception 'Solo un administrador o un encargado para el cobro.' using errcode = '42501'; end if;
    if v_o.estado <> 'en_marcha' then raise exception 'Ese cobro no está en marcha.' using errcode = '23514'; end if;
    update public.conta_cobro_orden set estado = 'parada', parada_porque = format('Lo ha parado %s.', coalesce(v_quien, 'una persona')) where id = p_orden;
    return jsonb_build_object('frase', format('Parado el cobro de %s: no sale nada más hasta que le des a seguir.', public._conta_cobro_mes_texto(v_o.mes)));
  elsif p_que = 'seguir' then
    if v_o.dicho_por is distinct from auth.uid() then raise exception 'Lo sigue quien dijo el «Sí»: %.', v_o.dicho_por_name using errcode = '42501'; end if;
    if v_o.estado <> 'parada' then raise exception 'Ese cobro no está parado.' using errcode = '23514'; end if;
    update public.conta_cobro_orden set estado = 'en_marcha', parada_porque = null, sin_avance_desde = null where id = p_orden;
    return jsonb_build_object('frase', format('El cobro de %s sigue donde estaba, en unos minutos.', public._conta_cobro_mes_texto(v_o.mes)));
  end if;
  raise exception 'Solo se puede parar o seguir.' using errcode = '22023';
end $$;
revoke all on function public.conta_cobro_orden_mando(uuid, text) from public, anon;
grant execute on function public.conta_cobro_orden_mando(uuid, text) to authenticated;

revoke all on function public.conta_cobro_orden_turno(uuid, uuid), public.conta_cobro_orden_soltar(uuid, uuid, boolean, text), public._conta_cobro_orden_avisar(uuid, text), public.conta_cobro_orden_estado(uuid),
  public.conta_cobro_orden_notas(uuid, uuid[]), public.conta_cobro_orden_permiso(uuid, uuid, text, uuid, text, bigint, text), public.conta_cobro_orden_apuntar(uuid, uuid, text, text, text),
  public.conta_cobro_orden_acabar(uuid) from public, anon, authenticated;
grant execute on function public.conta_cobro_orden_turno(uuid, uuid), public.conta_cobro_orden_soltar(uuid, uuid, boolean, text), public.conta_cobro_orden_estado(uuid),
  public.conta_cobro_orden_notas(uuid, uuid[]), public.conta_cobro_orden_permiso(uuid, uuid, text, uuid, text, bigint, text), public.conta_cobro_orden_apuntar(uuid, uuid, text, text, text),
  public.conta_cobro_orden_acabar(uuid) to service_role;

-- ── 6 · Que siga sola: cada cinco minutos, si hay una orden en marcha que nadie lleva ─────────────────────────────────
create or replace function public.conta_cobro_orden_despertar()
returns jsonb language plpgsql security definer set search_path = public as $$
declare k record; v_secreto text; v_n int := 0;
begin
  for k in select o.id from public.conta_cobro_orden o where o.estado = 'en_marcha' and (o.turno is null or o.turno_hasta < now()) loop
    if v_secreto is null then
      select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'cron_secret';
      if v_secreto is null then raise exception 'Falta cron_secret en el Vault: no se puede seguir el cobro.' using errcode = '55000'; end if;
    end if;
    perform net.http_post(url := public._project_url() || '/functions/v1/conta-cobro-mes', headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secreto),
      body := jsonb_build_object('accion', 'seguir', 'orden', k.id), timeout_milliseconds := 150000);
    v_n := v_n + 1;
  end loop;
  return jsonb_build_object('ordenes', v_n);
end $$;
revoke all on function public.conta_cobro_orden_despertar() from public, anon, authenticated;
grant execute on function public.conta_cobro_orden_despertar() to service_role;
do $$ begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then return; end if;
  perform cron.unschedule(j.jobid) from cron.job j where j.jobname = 'conta-cobro-orden-seguir';
  perform cron.schedule('conta-cobro-orden-seguir', '3-58/5 * * * *', 'select public.conta_cobro_orden_despertar()');
end $$;

do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
