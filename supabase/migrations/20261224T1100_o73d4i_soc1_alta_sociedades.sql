-- supabase/migrations/20261224T1100_o73d4i_soc1_alta_sociedades.sql
-- cambia: public._conta_traer_comparar(uuid) · prueba: supabase/staging/sql/20261224_o73d4i_soc1_alta_sociedades_prueba.sql
-- cambia: public.conta_alta_bloque_reservar(timestamp with time zone) · prueba: supabase/staging/sql/20261224_o73d4i_soc1_alta_sociedades_prueba.sql
--
-- SOC1 · Dar de alta las SOCIEDADES de ERP10 leyendo por la conexión: LA BASE (SOC_especificacion.md, §4 y §9). Sin proceso (SOC2) ni pantalla (SOC3):
-- hasta entonces no la llama nadie y no entra ninguna sociedad. En ERP10 solo se lee.
--
-- AÑADE dos tablas y sus funciones:
--   conta_alta_sociedad          la cola: una fila por sociedad, con el OK de quien la pidió, por dónde va y por qué se ha parado
--   conta_alta_sociedad_pagina   lo leído de ERP10, página a página; se borra al activar la empresa. Solo la ve el servidor
--
--   Un administrador:  conta_alta_sociedad_crear · _seguir · _anular
--   Solo el servidor:  _reservar (un turno; una sola a la vez, y nunca mientras haya autónomos por entrar: ERP10 no aguanta dos lecturas)
--                      _empezar → _pagina_guardar… → _comprobar → _empresa → _traer… → _activar, _sigo (el turno sigue vivo) y _apuntar (soltarlo o
--                      decir qué ha fallado)
--
-- Cómo entra una sociedad:
--   · La empresa nace INACTIVA y se activa al final: así las facturas de QBO y Anny (EMC1) llegan cuando las de ERP10 ya están.
--   · El día de inicio se pone al crearla y es el primer día del trimestre cuyo IVA todavía está en plazo (hoy, 01/10/2026). Lo de antes entra con
--     conta_traer_cargar, un ejercicio cada vez; lo de ese día en adelante, con conta_traer_lo_nuevo, igual que en QBO. Con el día del alta, como
--     decía el §4.7, los meses de octubre y noviembre quedarían cerrados: no entrarían las facturas de QBO y Anny que esperan (son de octubre en
--     adelante) ni lo que se teclee después en ERP10 con fecha anterior.
--   · El servidor trabaja con el usuario del administrador que dio el OK, solo dentro de la transacción, como ya hace conta_traer_dar_trabajar: no
--     se abre ninguna función a nadie más, y si esa persona deja de ser administradora, se para.
--   · Nada sale a ERP10: la salida queda apagada.
--   · Una que se queda parada con la empresa ya creada se puede anular: su empresa, que nunca ha estado activa, se elimina con lo cargado y el código
--     queda libre para empezar de nuevo.
--
-- CAMBIA, con su respaldo, _conta_traer_comparar: además del fichero de sumas y saldos vale «lectura_completa», que solo pone conta_alta_sociedad_traer
-- y solo si la lectura tiene, mes a mes, las líneas que cuenta ERP10. Las sumas salen de las páginas tal como llegaron, no de lo que se apuntó. Para
-- las cargas a mano no cambia nada: sin fichero no se dan por buenas.
-- CAMBIA, con su respaldo, conta_alta_bloque_reservar: con una sociedad leyéndose no da turno a un autónomo hasta que esa pasada lo suelta.
--
-- No escribe en ninguna fila que ya exista. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261224T1100_o73d4i_soc1_alta_sociedades.down.sql

-- 1 · Las tablas ───────────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_alta_sociedad (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  codigo text not null check (codigo ~ '^[1-9][0-9]{0,8}$'),
  orden integer not null check (orden > 0),
  estado text not null default 'pendiente' check (estado in ('pendiente', 'en_curso', 'fallo', 'dentro', 'anulada')),
  paso text not null default 'leer' check (paso in ('leer', 'comprobar', 'empresa', 'libros', 'hecho')),
  inicio date not null,
  ejercicios text[] not null check (cardinality(ejercicios) between 1 and 6),
  -- La lectura: la próxima página, las líneas de cada mes según ERP10 y lo que dice de la empresa (nif, nombre, digitos).
  cursor_lectura jsonb,
  resumen jsonb,
  ficha jsonb,
  -- Solo recuentos.
  comprobacion jsonb,
  -- Solo de una persona física con contabilidad general: se elige al ponerla en la cola.
  regimen text check (regimen is null or regimen in ('plan_general', 'directa_normal')),
  company_id uuid references public.company(id) on delete set null,
  cargas jsonb not null default '{}'::jsonb check (jsonb_typeof(cargas) = 'object'),
  -- Lo que ERP10 no dice y hay que mirar a mano en la ficha.
  por_confirmar text[] not null default '{}',
  turno uuid,
  reservada_en timestamptz,
  intentos smallint not null default 0 check (intentos >= 0),
  -- Las veces que se ha vuelto a leer desde cero: guardar páginas no las borra, a diferencia de los intentos.
  relecturas smallint not null default 0 check (relecturas >= 0),
  siguiente_intento timestamptz,
  causa text check (causa is null or causa ~ '^[a-z0-9_]{3,40}$'),
  causa_texto text check (causa_texto is null or char_length(causa_texto) <= 300),
  -- Tres fallos por la misma causa paran la cola; «Seguir» los deja a falso.
  cuenta_freno boolean not null default true,
  ok_por uuid not null,
  ok_por_nombre text not null check (btrim(ok_por_nombre) <> ''),
  ok_en timestamptz not null default now(),
  ok_texto text not null check (btrim(ok_texto) <> ''),
  dentro_en timestamptz,
  creado_en timestamptz not null default now(),
  cambiado_en timestamptz not null default now()
);
create unique index if not exists conta_alta_sociedad_viva_uq on public.conta_alta_sociedad (account_id, codigo) where estado in ('pendiente', 'en_curso', 'fallo');
create index if not exists conta_alta_sociedad_cola_idx on public.conta_alta_sociedad (estado, orden);
create index if not exists conta_alta_sociedad_empresa_idx on public.conta_alta_sociedad (company_id) where company_id is not null;
comment on table public.conta_alta_sociedad is
  'SOC1 · La cola del alta de sociedades de ERP10 por la conexión: una fila por sociedad, con el OK de un administrador, por dónde va y su causa si se para. Se escribe solo con conta_alta_sociedad_*.';

create table if not exists public.conta_alta_sociedad_pagina (
  item_id uuid not null references public.conta_alta_sociedad(id) on delete cascade,
  que text not null check (que in ('subcuentas', 'apuntes', 'facturas')),
  mes text not null default '' check (mes ~ '^([0-9]{4}-[0-9]{2})?$'),
  ejercicio text not null check (ejercicio ~ '^[0-9]{4}$'),
  pagina integer not null check (pagina >= 0),
  filas jsonb not null check (jsonb_typeof(filas) = 'array'),
  leida_en timestamptz not null default now(),
  primary key (item_id, que, mes, pagina)
);
comment on table public.conta_alta_sociedad_pagina is
  'SOC1 · Lo leído de ERP10 de una sociedad que se está dando de alta, página a página y sin tocar. Lleva nombres, NIF e importes: solo la lee el servidor, y se borra al activar o anular.';

alter table public.conta_alta_sociedad enable row level security;
alter table public.conta_alta_sociedad_pagina enable row level security;
drop policy if exists conta_alta_sociedad_leer on public.conta_alta_sociedad;
create policy conta_alta_sociedad_leer on public.conta_alta_sociedad for select to authenticated using (public.current_user_es_admin_de(account_id));
revoke all on public.conta_alta_sociedad, public.conta_alta_sociedad_pagina from anon, authenticated;
grant select on public.conta_alta_sociedad to authenticated;
grant select, insert, update, delete on public.conta_alta_sociedad, public.conta_alta_sociedad_pagina to service_role;

-- 2 · Comparar también vale con la lectura completa de ERP10 ─────────────────────────────────────────────────────────────
select public._respaldar_funcion('public._conta_traer_comparar(uuid)', '20261224T1100_o73d4i_soc1_alta_sociedades');
create or replace function public._conta_traer_comparar(p_carga uuid)
returns jsonb language sql stable security definer set search_path = public as $function$
  with r as (select * from public.import_run where id = p_carga),
  alli as (
    select s->>'cuenta' cuenta, max(s->>'nombre') nombre, sum((s->>'debe')::numeric) / 100 debe, sum((s->>'haber')::numeric) / 100 haber
      from r, jsonb_array_elements(coalesce(r.detail->'sumas', '[]')) s group by 1),
  traido as (
    select a.code cuenta, max(a.name) nombre, sum(l.debit) debe, sum(l.credit) haber
      from public.journal_entry e join public.journal_line l on l.entry_id = e.id join public.company_account a on a.id = l.company_account_id
     where e.import_run_id = p_carga and e.source_type = 'migrated' group by 1),
  todo as (
    select coalesce(t.cuenta, x.cuenta) cuenta, coalesce(x.nombre, t.nombre) nombre,
           coalesce(x.debe, 0) alli_debe, coalesce(x.haber, 0) alli_haber, coalesce(t.debe, 0) traido_debe, coalesce(t.haber, 0) traido_haber
      from traido t full join alli x on x.cuenta = t.cuenta)
  -- X14 · 2 · Solo se compara con un sumas y saldos de ERP10 (su fichero: detail.sumas_de = 'fichero'). El calculado de los
  -- mismos asientos (la conexión) no compara nada: daba «Cuadra» siempre.
  -- SOC1 · O con 'lectura_completa': las sumas de las páginas de ERP10 tal como llegaron, cuando tienen todas las líneas que él cuenta
  -- cada mes. Solo la pone conta_alta_sociedad_traer.
  , vale as (select coalesce((select detail->>'sumas_de' from r) in ('fichero', 'lectura_completa'), false) and jsonb_array_length(coalesce((select detail->'sumas' from r), '[]')) > 0 ok)
  select jsonb_build_object(
    'comparado', (select ok from vale),
    'cuentas', case when (select ok from vale) then (select count(*) from todo) else 0 end,
    'diferencias', coalesce((select jsonb_agg(jsonb_build_object('cuenta', cuenta, 'nombre', nombre, 'alli_debe', alli_debe, 'alli_haber', alli_haber,
                                                                 'traido_debe', traido_debe, 'traido_haber', traido_haber) order by cuenta)
                               from todo where (select ok from vale)
                                and (round(alli_debe, 2) <> round(traido_debe, 2) or round(alli_haber, 2) <> round(traido_haber, 2))), '[]'))
$function$;

-- 3 · Piezas de dentro ─────────────────────────────────────────────────────────────────────────────────────────────────
-- El primer día del trimestre cuyo IVA todavía está en plazo: el 4T se presenta hasta el 30 de enero.
create or replace function public._conta_alta_sociedad_inicio(p_hoy date)
returns date language sql immutable set search_path = public as $$ select date_trunc('quarter', p_hoy - 30)::date $$;

-- La causa que tiene parada la cola de un despacho (tres fallos iguales), o nulo.
create or replace function public._conta_alta_sociedad_frenada(p_despacho uuid)
returns text language sql stable security definer set search_path = public as $$
  select s.causa from public.conta_alta_sociedad s
   where s.account_id = p_despacho and s.estado = 'fallo' and s.cuenta_freno
   group by s.causa having count(*) >= 3 order by count(*) desc, s.causa limit 1
$$;

-- Si la cola acaba de quedarse parada, avisa. Devuelve la causa, o nulo.
create or replace function public._conta_alta_sociedad_avisar(p_despacho uuid)
returns text language plpgsql security definer set search_path = public as $$
declare v_freno text := public._conta_alta_sociedad_frenada(p_despacho);
begin
  if v_freno is null then return null; end if;
  begin
    perform public.encolar_alerta('alta_bloque', 'Alta de sociedades parada: tres fallos por «' || v_freno || '»',
      'Tres sociedades se han parado por la misma causa («' || v_freno || '»). No se da de alta ninguna más hasta que un administrador pulse «Seguir».',
      'alta_sociedad-freno-' || p_despacho::text || '-' || v_freno, interval '20 hours', p_despacho, null, null, 'critico');
  exception when others then raise warning 'SOC1 · no se ha podido avisar del freno: %', sqlerrm;
  end;
  return v_freno;
end $$;

-- Los ejercicios que se leen: el anterior al día de inicio y todos hasta hoy.
create or replace function public._conta_alta_sociedad_ejercicios(p_inicio date, p_hoy date)
returns text[] language sql immutable set search_path = public as $$
  select array_agg(y::text order by y) from generate_series(extract(year from p_inicio)::int - 1, extract(year from p_hoy)::int) y
$$;

-- Un N.I.F. que no empieza por letra de sociedad es de una persona.
create or replace function public._conta_alta_sociedad_es_persona(p_nif text)
returns boolean language sql immutable set search_path = public as $$ select p_nif !~ '^[ABCDEFGHJNPQRSUVW]' $$;

-- Ese N.I.F. ya tiene empresa en el despacho.
create or replace function public._conta_alta_sociedad_nif_dentro(p_despacho uuid, p_nif text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.company c where public.party_nif(c.tax_id) = p_nif and (c.account_id = p_despacho
                    or exists (select 1 from public.conta_despacho_empresa d where d.account_id = p_despacho and d.company_id = c.id)))
$$;

-- La fila de quien tiene el turno, bloqueada. Un turno caducado que ha cogido otra pasada ya no escribe nada.
create or replace function public._conta_alta_sociedad_de(p_item uuid, p_turno uuid)
returns public.conta_alta_sociedad language plpgsql security definer set search_path = public as $$
declare v public.conta_alta_sociedad;
begin
  select * into v from public.conta_alta_sociedad where id = p_item for update;
  if v.id is null then raise exception 'Esa sociedad no está en la cola.' using errcode = 'P0002'; end if;
  if v.estado <> 'en_curso' or p_turno is null or v.turno is distinct from p_turno then
    raise exception 'Esta pasada ya no tiene el turno de esa sociedad.' using errcode = '55000', hint = 'sin_turno';
  end if;
  update public.conta_alta_sociedad set reservada_en = clock_timestamp(), cambiado_en = now() where id = p_item;
  return v;
end $$;

-- Con el usuario de quien dio el OK, solo dentro de la transacción (como conta_traer_dar_trabajar). Devuelve lo que había, para dejarlo igual.
create or replace function public._conta_alta_sociedad_como(p_item public.conta_alta_sociedad)
returns text[] language plpgsql security definer set search_path = public as $$
declare v_antes text[] := array[coalesce(current_setting('request.jwt.claims', true), ''), coalesce(current_setting('folvy.cuenta_activa', true), '')];
begin
  if not exists (select 1 from public.user_profiles p where p.user_id = p_item.ok_por and p.account_id = p_item.account_id and p.role = 'admin'
                    and p.active and p.suspended_at is null) then
    raise exception 'Quien dio el OK ya no es administrador del despacho: lo tiene que dar otro.' using errcode = '42501', hint = 'ok_sin_permiso';
  end if;
  perform set_config('request.jwt.claims', json_build_object('sub', p_item.ok_por, 'role', 'authenticated')::text, true);
  perform set_config('folvy.cuenta_activa', p_item.ok_por::text || ':' || p_item.account_id::text, true);
  return v_antes;
end $$;
create or replace function public._conta_alta_sociedad_como_antes(p_antes text[])
returns void language plpgsql security definer set search_path = public as $$
begin
  perform set_config('request.jwt.claims', p_antes[1], true);
  perform set_config('folvy.cuenta_activa', p_antes[2], true);
end $$;

-- Las sumas de cada cuenta entre dos días, en céntimos, de las páginas tal como llegaron de ERP10.
create or replace function public._conta_alta_sociedad_sumas(p_item uuid, p_desde date, p_hasta date)
returns table (cuenta text, debe numeric, haber numeric) language sql stable security definer set search_path = public as $$
  select l->>'cuenta', sum((l->>'debe')::numeric), sum((l->>'haber')::numeric)
    from public.conta_alta_sociedad_pagina p, jsonb_array_elements(p.filas) a, jsonb_array_elements(a->'lineas') l
   where p.item_id = p_item and p.que = 'apuntes' and p.ejercicio between to_char(p_desde, 'YYYY') and to_char(p_hasta, 'YYYY')
     and (a->>'fecha')::int between to_char(p_desde, 'YYYYMMDD')::int and to_char(p_hasta, 'YYYYMMDD')::int
     and btrim(coalesce(l->>'cuenta', '')) <> ''
   group by 1
$$;

-- 4 · El administrador ─────────────────────────────────────────────────────────────────────────────────────────────────
-- Pone sociedades en la cola, en el orden en que llegan. Todas o ninguna.
-- p_regimenes: {código: régimen}, solo para las personas físicas, que lo necesitan.
create or replace function public.conta_alta_sociedad_crear(p_despacho uuid, p_codigos text[], p_texto text, p_regimenes jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_quien text := public._conta_alta_bloque_admin(p_despacho);
  v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  v_inicio date := public._conta_alta_sociedad_inicio(v_hoy);
  v_mal text; v_n integer; v_orden integer;
begin
  if coalesce(cardinality(p_codigos), 0) not between 1 and 200 then raise exception 'Elige entre 1 y 200 sociedades.' using errcode = '22023'; end if;
  if btrim(coalesce(p_texto, '')) = '' then raise exception 'Falta la frase que se ha confirmado.' using errcode = '22023'; end if;
  if (select count(distinct c) from unnest(p_codigos) c) <> cardinality(p_codigos) then raise exception 'Hay códigos repetidos.' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('conta_alta_sociedad:' || p_despacho::text, 0));

  -- La primera que no puede entrar, y por qué.
  select x.c || ': ' || x.porque into v_mal from (
    select u.c, u.o, case
        when u.c !~ '^[1-9][0-9]{0,8}$' then 'no es un código de ERP10.'
        when d.id is null or d.erp10 is null or d.erp10_falta_desde is not null then 'no está en la lista de ERP10 del despacho.'
        when d.company_id is not null or public._conta_alta_bloque_empresa_de(p_despacho, u.c) is not null then 'ya está en Sumied.'
        when coalesce(d.erp10->>'contabilidad', '') <> 'general' then 'no lleva contabilidad general: se da de alta con los autónomos.'
        when public.party_nif(d.erp10->>'nif') is null then 'no tiene N.I.F. en ERP10.'
        when exists (select 1 from public.conta_alta_sociedad s where s.account_id = p_despacho and s.codigo = u.c and s.estado in ('pendiente', 'en_curso', 'fallo'))
          then 'ya está en la cola.'
        when exists (select 1 from public.conta_alta_bloque_item i where i.account_id = p_despacho and i.codigo = u.c and i.estado in ('pendiente', 'en_curso'))
          then 'está en un alta de autónomos.'
        when public._conta_alta_sociedad_nif_dentro(p_despacho, public.party_nif(d.erp10->>'nif')) then 'ya hay una empresa con ese N.I.F. en el despacho.'
        when exists (select 1 from public.conta_despacho_empresa d2 where d2.account_id = p_despacho and d2.codigo <> u.c and public.party_nif(d2.erp10->>'nif') = public.party_nif(d.erp10->>'nif')
                        and (d2.codigo = any (p_codigos) or exists (select 1 from public.conta_alta_sociedad s where s.account_id = p_despacho and s.codigo = d2.codigo and s.estado in ('pendiente', 'en_curso', 'fallo'))))
          then 'hay otro código con su mismo N.I.F. en la cola.'
        when public._conta_alta_sociedad_es_persona(public.party_nif(d.erp10->>'nif')) and coalesce(p_regimenes->>u.c, '') not in ('plan_general', 'directa_normal')
          then 'es una persona física con contabilidad general: hay que elegir su régimen.'
      end porque
      from unnest(p_codigos) with ordinality u(c, o)
      left join public.conta_despacho_empresa d on d.account_id = p_despacho and d.codigo = u.c) x
   where x.porque is not null order by x.o limit 1;
  if v_mal is not null then raise exception 'No se ha puesto ninguna en la cola. La %', v_mal using errcode = '23514'; end if;

  select coalesce(max(orden), 0) into v_orden from public.conta_alta_sociedad where account_id = p_despacho and estado in ('pendiente', 'en_curso', 'fallo');
  insert into public.conta_alta_sociedad (account_id, codigo, orden, inicio, ejercicios, regimen, ok_por, ok_por_nombre, ok_texto)
  select p_despacho, u.c, v_orden + u.o, v_inicio,
         public._conta_alta_sociedad_ejercicios(v_inicio, v_hoy), case when public._conta_alta_sociedad_es_persona(public.party_nif(d.erp10->>'nif')) then p_regimenes->>u.c end,
         auth.uid(), v_quien, btrim(p_texto)
    from unnest(p_codigos) with ordinality u(c, o) join public.conta_despacho_empresa d on d.account_id = p_despacho and d.codigo = u.c;
  get diagnostics v_n = row_count;
  return jsonb_build_object('en_cola', v_n, 'inicio', v_inicio,
    'texto', case when v_n = 1 then '1 sociedad en la cola.' else v_n || ' sociedades en la cola.' end);
end $$;

-- Quita el freno y, si se dicen, vuelve a intentar las que fallaron: de cero si aún no tenían empresa; si la tenían, por donde iban.
create or replace function public.conta_alta_sociedad_seguir(p_despacho uuid, p_items uuid[] default '{}')
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_quien text := public._conta_alta_bloque_admin(p_despacho); v_n integer;
begin
  update public.conta_alta_sociedad set cuenta_freno = false, cambiado_en = now() where account_id = p_despacho and estado = 'fallo' and cuenta_freno;
  delete from public.conta_alta_sociedad_pagina g using public.conta_alta_sociedad s
   where g.item_id = s.id and s.account_id = p_despacho and s.estado = 'fallo' and s.company_id is null and s.id = any (coalesce(p_items, '{}'));
  update public.conta_alta_sociedad s
     set estado = 'pendiente', intentos = 0, relecturas = 0, siguiente_intento = null, causa = null, causa_texto = null, turno = null, reservada_en = null,
         paso = case when s.company_id is null then 'leer' else s.paso end, cursor_lectura = case when s.company_id is null then null else s.cursor_lectura end,
         resumen = case when s.company_id is null then null else s.resumen end, comprobacion = case when s.company_id is null then null else s.comprobacion end,
         ok_por = auth.uid(), ok_por_nombre = v_quien, ok_en = now(), cambiado_en = now()
   where s.account_id = p_despacho and s.estado = 'fallo' and s.id = any (coalesce(p_items, '{}'));
  get diagnostics v_n = row_count;
  return jsonb_build_object('otra_vez', v_n, 'texto', case v_n when 0 then 'La cola sigue con las demás.' when 1 then 'Se vuelve a intentar 1 sociedad.' else 'Se vuelven a intentar ' || v_n || ' sociedades.' end);
end $$;

-- Elimina la empresa de una sociedad que se ha quedado a medias, con todo lo que cargó: nunca ha estado activa, no ha enviado nada y solo tiene lo traído.
-- Se borra como conta_empresa_eliminar (mismo registro, mismo orden), que se niega con facturas o con una carga dada por buena.
create or replace function public._conta_alta_sociedad_empresa_quitar(p_item public.conta_alta_sociedad, p_quien text)
returns void language plpgsql security definer set search_path = public as $$
declare
  c public.company; v_id uuid; v_cargas uuid[]; v_uno uuid; t text; v_filas jsonb;
  v_orden constant text[] := array['vat_book_entry', 'supplier_invoice', 'customer_invoice', 'journal_line', 'journal_entry', 'conta_traer_dar', 'company_account_link', 'conta_erp10_subcuenta_salida',
    'conta_ventas_marca', 'entry_template_line', 'entry_template', 'company_account_log', 'company_account', 'fiscal_period_lock', 'fiscal_year', 'conta_erp10_tercero_importado', 'company_chart_import'];
begin
  select * into c from public.company where id = p_item.company_id for update;
  if c.id is null then return; end if;
  if c.is_active or c.account_id <> p_item.account_id
     or exists (select 1 from public.account_connector k where k.company_id = c.id) or exists (select 1 from public.conta_erp10_salida_empresa s where s.company_id = c.id)
     or exists (select 1 from public.conta_despacho_empresa d where d.company_id = c.id) or exists (select 1 from public.conta_erp10_envio e where e.company_id = c.id)
     or exists (select 1 from public.tax_return r where r.company_id = c.id) or exists (select 1 from public.bank_movement m where m.company_id = c.id)
     or exists (select 1 from public.journal_entry j where j.company_id = c.id and j.source_type is distinct from 'migrated')
     or exists (select 1 from public.supplier_invoice i where i.company_id = c.id and i.source is distinct from 'traida')
     or exists (select 1 from public.customer_invoice i where i.company_id = c.id and i.origin is distinct from 'traida') then
    raise exception 'La % ya tiene en Sumied más que lo traído de ERP10: no se elimina.', p_item.codigo using errcode = '23514';
  end if;
  select coalesce(array_agg(i.id), '{}') into v_cargas from public.import_run i where i.company_id = c.id;
  -- Lo que está en prueba tiene su propio deshacer, que deja las fichas como estaban.
  for v_uno in select i.id from public.import_run i where i.company_id = c.id and i.kind = 'carga' and i.status in ('cargando', 'en_prueba') order by i.started_at desc loop
    delete from public.conta_traer_dar where import_run_id = v_uno;
    perform public.conta_traer_deshacer(v_uno, p_quien);
  end loop;
  insert into public.conta_empresa_eliminada (account_id, company_id, nombre, nif, codigo_erp10, txid, filas, total, por, por_nombre)
  select c.account_id, c.id, c.legal_name, c.tax_id, p_item.codigo::int, txid_current(), f, coalesce((select sum(value::bigint) from jsonb_each_text(f)), 0), auth.uid(), p_quien
    from public._conta_empresa_filas(c.id) f returning id into v_id;
  foreach t in array v_orden loop
    if to_regclass('public.' || t) is not null then execute format('delete from public.%I where company_id = $1', t) using c.id; end if;
  end loop;
  -- Las fichas que solo creó esta sociedad y no usa nadie más.
  for v_uno in select id from public.supplier where import_run_id = any (v_cargas) loop
    begin delete from public.supplier where id = v_uno; exception when foreign_key_violation or raise_exception or check_violation then null; end;
  end loop;
  for v_uno in select id from public.party where import_run_id = any (v_cargas) loop
    begin delete from public.party where id = v_uno; exception when foreign_key_violation or raise_exception or check_violation then null; end;
  end loop;
  update public.conta_alta_sociedad set company_id = null where id = p_item.id;
  delete from public.import_run where company_id = c.id;
  delete from public.company_tax_profile where company_id = c.id;
  delete from public.company where id = c.id;
  v_filas := public._conta_empresa_filas(c.id);
  if v_filas <> '{}'::jsonb then raise exception 'La empresa de la % no se ha podido eliminar entera (quedan: %). No se ha borrado nada.', p_item.codigo, v_filas using errcode = '23514'; end if;
  update public.conta_empresa_eliminada set estado = 'eliminada' where id = v_id;
end $$;

-- Saca sociedades de la cola: las que esperan y las que se han parado. Si ya tenían empresa (sin activar), se elimina con lo cargado.
create or replace function public.conta_alta_sociedad_anular(p_despacho uuid, p_items uuid[])
returns jsonb language plpgsql security definer set search_path = public set statement_timeout = '55s' as $$
declare v_quien text := public._conta_alta_bloque_admin(p_despacho); v_mal text; v_n integer; v_empresas integer := 0; v public.conta_alta_sociedad;
begin
  perform 1 from public.conta_alta_sociedad where account_id = p_despacho and id = any (p_items) for update;
  select string_agg(s.codigo || case s.estado when 'dentro' then ' ya está en Sumied' when 'anulada' then ' ya estaba fuera' when 'en_curso' then ' se está leyendo ahora' else ' está entrando' end, ', ' order by s.orden)
    into v_mal from public.conta_alta_sociedad s
   where s.account_id = p_despacho and s.id = any (p_items) and not (s.estado = 'fallo' or (s.estado = 'pendiente' and s.company_id is null));
  if v_mal is not null then raise exception 'No se ha sacado ninguna: la %.', v_mal using errcode = '23514'; end if;
  for v in select * from public.conta_alta_sociedad s where s.account_id = p_despacho and s.id = any (p_items) and s.company_id is not null loop
    perform public._conta_alta_sociedad_empresa_quitar(v, v_quien);
    v_empresas := v_empresas + 1;
  end loop;
  update public.conta_alta_sociedad set estado = 'anulada', cursor_lectura = null, resumen = null, ficha = null, cargas = '{}', cambiado_en = now()
   where account_id = p_despacho and id = any (p_items);
  get diagnostics v_n = row_count;
  delete from public.conta_alta_sociedad_pagina g using public.conta_alta_sociedad s where g.item_id = s.id and s.account_id = p_despacho and s.id = any (p_items);
  return jsonb_build_object('anuladas', v_n, 'empresas', v_empresas, 'texto', case when v_n = 1 then '1 sociedad fuera de la cola.' else v_n || ' sociedades fuera de la cola.' end
    || case v_empresas when 0 then '' when 1 then ' Se ha eliminado la empresa que tenía a medias.' else ' Se han eliminado las ' || v_empresas || ' empresas que tenían a medias.' end);
end $$;

-- 5 · El servidor ──────────────────────────────────────────────────────────────────────────────────────────────────────
-- Da el turno de la siguiente, o nada. Una sola a la vez, contando las altas de autónomos.
create or replace function public.conta_alta_sociedad_reservar(p_ahora timestamptz default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_ahora timestamptz := coalesce(p_ahora, now()); v_hoy date := (v_ahora at time zone 'Europe/Madrid')::date; v_inicio date; v public.conta_alta_sociedad;
begin
  if not public._conta_alta_bloque_en_ventana(v_ahora) then return null; end if;
  if not pg_try_advisory_xact_lock(hashtextextended('conta_alta_sociedad:turno', 0)) then return null; end if;
  if exists (select 1 from public.conta_alta_sociedad where estado = 'en_curso' and reservada_en > v_ahora - interval '5 minutes') then return null; end if;
  -- Los autónomos van delante: mientras quede alguno por entrar, ERP10 es suyo.
  if exists (select 1 from public.conta_alta_bloque_item i join public.conta_alta_bloque b on b.id = i.lote_id
              where (i.estado = 'en_curso' and i.reservado_desde > v_ahora - interval '5 minutes')
                 or (i.estado in ('pendiente', 'en_curso') and b.estado in ('esperando', 'en_marcha') and (i.siguiente_intento is null or i.siguiente_intento <= v_ahora))) then
    return null;
  end if;
  loop
    select s.* into v from public.conta_alta_sociedad s
     where (s.estado = 'en_curso' or (s.estado = 'pendiente' and (s.siguiente_intento is null or s.siguiente_intento <= v_ahora)))
       and public._conta_alta_sociedad_frenada(s.account_id) is null and public.cuenta_puede_salir(s.account_id)
     order by (s.resumen is not null) desc, s.orden, s.creado_en limit 1 for update skip locked;   -- la que está a medias, antes que empezar otra
    if v.id is null then return null; end if;
    -- Una pasada que se cortó sin decir nada cuenta como un intento.
    if v.estado = 'en_curso' and v.intentos >= 2 then
      update public.conta_alta_sociedad set estado = 'fallo', causa = 'cortada', causa_texto = 'La pasada se ha cortado tres veces seguidas.', cuenta_freno = true,
             intentos = 3, turno = null, reservada_en = null, cambiado_en = now() where id = v.id;
      perform public._conta_alta_sociedad_avisar(v.account_id);
      continue;
    end if;
    update public.conta_alta_sociedad set intentos = intentos + case when v.estado = 'en_curso' then 1 else 0 end, estado = 'en_curso', turno = gen_random_uuid(),
           reservada_en = v_ahora, siguiente_intento = null, cambiado_en = now() where id = v.id returning * into v;
    -- Mientras no se ha empezado a leer, el día de inicio y los ejercicios son los de hoy, no los del día en que se puso en la cola.
    if v.resumen is null and v.company_id is null then
      v_inicio := public._conta_alta_sociedad_inicio(v_hoy);
      update public.conta_alta_sociedad set inicio = v_inicio, ejercicios = public._conta_alta_sociedad_ejercicios(v_inicio, v_hoy) where id = v.id returning * into v;
    end if;
    return jsonb_build_object('item_id', v.id, 'turno', v.turno, 'account_id', v.account_id, 'codigo', v.codigo, 'paso', v.paso, 'inicio', v.inicio, 'ejercicios', to_jsonb(v.ejercicios),
      'cursor', v.cursor_lectura, 'resumen', v.resumen, 'ficha', v.ficha, 'company_id', v.company_id, 'cargas', v.cargas, 'intentos', v.intentos);
  end loop;
end $$;

-- El turno sigue vivo: se llama mientras ERP10 tarda en contestar.
create or replace function public.conta_alta_sociedad_sigo(p_item uuid, p_turno uuid)
returns void language sql security definer set search_path = public as $$ select public._conta_alta_sociedad_de(p_item, p_turno); $$;

-- Empieza a leer (o vuelve a empezar): lo que ERP10 dice de la empresa y las líneas de cada mes. Lo leído antes ya no vale.
create or replace function public.conta_alta_sociedad_empezar(p_item uuid, p_turno uuid, p_resumen jsonb, p_ficha jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare v public.conta_alta_sociedad := public._conta_alta_sociedad_de(p_item, p_turno); v_nif text := public.party_nif(p_ficha->>'nif');
begin
  if v.company_id is not null then raise exception 'Esa sociedad ya tiene empresa en Sumied: no se vuelve a leer.' using errcode = '55000', hint = 'con_empresa'; end if;
  if jsonb_typeof(p_resumen) is distinct from 'array' then raise exception 'Falta el resumen de ERP10.' using errcode = '22023'; end if;
  if v_nif is null or btrim(coalesce(p_ficha->>'nombre', '')) = '' then raise exception 'ERP10 no da el N.I.F. o el nombre.' using errcode = '23514', hint = 'sin_ficha'; end if;
  if not exists (select 1 from public.conta_despacho_empresa d where d.account_id = v.account_id and d.codigo = v.codigo and public.party_nif(d.erp10->>'nif') = v_nif) then
    raise exception 'El N.I.F. que da ERP10 no es el de la lista del despacho.' using errcode = '23514', hint = 'nif_distinto';
  end if;
  if coalesce(p_ficha->>'digitosPlan', '') !~ '^[0-9]+$' or (p_ficha->>'digitosPlan')::int not between 6 and 12 then
    raise exception 'ERP10 no la lleva con plan de cuentas.' using errcode = '23514', hint = 'sin_plan';
  end if;
  if exists (select 1 from jsonb_array_elements(p_resumen) r where (r->>'lineas')::int > 0 and not (r->>'ejercicio' = any (v.ejercicios))) then
    raise exception 'Su ejercicio en ERP10 no es el año natural.' using errcode = '23514', hint = 'ejercicio_partido';
  end if;
  delete from public.conta_alta_sociedad_pagina where item_id = p_item;
  update public.conta_alta_sociedad set paso = 'leer', cursor_lectura = null, resumen = p_resumen, comprobacion = null, cambiado_en = now(),
         ficha = jsonb_build_object('nif', v_nif, 'nombre', btrim(p_ficha->>'nombre'), 'digitos', (p_ficha->>'digitosPlan')::int) where id = p_item;
end $$;

-- Guarda una página ANTES de pedir la siguiente (p_sigue; nulo si era la última de todas). La página 0 de una parte sustituye a las suyas.
create or replace function public.conta_alta_sociedad_pagina_guardar(p_item uuid, p_turno uuid, p_pagina jsonb, p_sigue jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  v public.conta_alta_sociedad := public._conta_alta_sociedad_de(p_item, p_turno);
  v_que text := p_pagina->>'que'; v_mes text := coalesce(p_pagina->>'mes', ''); v_n integer := (p_pagina->>'pagina')::int;
  v_sigue jsonb := case when jsonb_typeof(p_sigue) = 'object' then p_sigue end;
begin
  if v.paso <> 'leer' or v.resumen is null then raise exception 'Esa sociedad no se está leyendo.' using errcode = '55000', hint = 'paso'; end if;
  -- La que toca: la primera del plan o, después, la que dice el cursor (o su parte desde el principio).
  if v_que is null or v_n is null
     or (v.cursor_lectura is null and (v_que <> 'subcuentas' or v_n <> 0))
     or (v.cursor_lectura is not null and (v_que <> v.cursor_lectura->>'que' or v_mes <> coalesce(v.cursor_lectura->>'mes', '') or v_n not in (0, (v.cursor_lectura->>'pagina')::int))) then
    raise exception 'Esa página no es la que toca.' using errcode = '55000', hint = 'paso';
  end if;
  if v_n = 0 then delete from public.conta_alta_sociedad_pagina where item_id = p_item and que = v_que and mes = v_mes; end if;
  insert into public.conta_alta_sociedad_pagina (item_id, que, mes, ejercicio, pagina, filas) values (p_item, v_que, v_mes, p_pagina->>'ejercicio', v_n, p_pagina->'filas');
  update public.conta_alta_sociedad set cursor_lectura = v_sigue, paso = case when v_sigue is null then 'comprobar' else 'leer' end, intentos = 0, cambiado_en = now() where id = p_item;
end $$;

-- ¿Está entero lo leído, y se puede meter? Las líneas de cada mes son las de ERP10, se han leído sus facturas, nada está repetido, todos los asientos
-- cuadran y cada cuenta que usan está en su plan y cuelga del oficial. No arregla nada: devuelve la causa, y las cifras quedan guardadas (solo recuentos).
create or replace function public.conta_alta_sociedad_comprobar(p_item uuid, p_turno uuid)
returns jsonb language plpgsql security definer set search_path = public set statement_timeout = '55s' as $$
declare v public.conta_alta_sociedad := public._conta_alta_sociedad_de(p_item, p_turno); c jsonb; v_causa text;
begin
  if v.paso not in ('comprobar', 'empresa') then raise exception 'A esa sociedad no le toca comprobarse.' using errcode = '55000', hint = 'paso'; end if;
  with asiento as materialized (
    select g.mes, a->>'serie' serie, a->>'documento' documento, a->>'fecha' fecha,
           count(l) todas,
           count(l) filter (where btrim(coalesce(l->>'cuenta', '')) <> '' or (l->>'debe')::numeric <> 0 or (l->>'haber')::numeric <> 0) con_algo,
           count(l) filter (where btrim(coalesce(l->>'cuenta', '')) = '' and ((l->>'debe')::numeric <> 0 or (l->>'haber')::numeric <> 0)) sin_cuenta,
           coalesce(sum((l->>'debe')::numeric - (l->>'haber')::numeric), 0) descuadre
      from public.conta_alta_sociedad_pagina g cross join jsonb_array_elements(g.filas) with ordinality f(a, n) left join lateral jsonb_array_elements(a->'lineas') l on true
     where g.item_id = p_item and g.que = 'apuntes' group by g.mes, g.pagina, f.n, a->>'serie', a->>'documento', a->>'fecha'
  ), factura as materialized (
    select a->>'serie' serie, a->>'documento' documento, a->>'fecha' fecha
      from public.conta_alta_sociedad_pagina g, jsonb_array_elements(g.filas) a where g.item_id = p_item and g.que = 'facturas'
  ), leido as (select mes, sum(todas) todas, sum(con_algo) con_algo from asiento group by mes),
  erp as (select (r->>'ejercicio') || '-' || lpad(r->>'mes', 2, '0') mes, sum((r->>'lineas')::int) lineas from jsonb_array_elements(v.resumen) r group by 1),
  usada as materialized (select distinct btrim(l->>'cuenta') cuenta from public.conta_alta_sociedad_pagina g, jsonb_array_elements(g.filas) a, jsonb_array_elements(a->'lineas') l
     where g.item_id = p_item and g.que = 'apuntes' and btrim(coalesce(l->>'cuenta', '')) <> ''),
  suya as materialized (select distinct s->>'codigo' codigo from public.conta_alta_sociedad_pagina g, jsonb_array_elements(g.filas) s where g.item_id = p_item and g.que = 'subcuentas'),
  cuenta as materialized (select u.cuenta, u.cuenta ~ ('^[0-9]{' || (v.ficha->>'digitos') || '}$') and u.cuenta in (select codigo from suya) en_su_plan,
      exists (select 1 from public.pgc_account a where a.plan = 'pymes' and a.is_leaf and a.valid_to is null and u.cuenta like a.code || '%') en_pymes,
      exists (select 1 from public.pgc_account a where a.plan = 'general' and a.is_leaf and a.valid_to is null and u.cuenta like a.code || '%') en_general from usada u)
  select jsonb_build_object(
      'cuentas', (select count(*) from public.conta_alta_sociedad_pagina g, jsonb_array_elements(g.filas) where g.item_id = p_item and g.que = 'subcuentas'),
      'asientos', (select count(*) from asiento), 'lineas', (select coalesce(sum(todas), 0) from asiento), 'facturas', (select count(*) from factura),
      -- X14p · ERP10 cuenta a veces las líneas sin cuenta y a cero, que no entran: vale con ellas o sin ellas.
      'meses_mal', (select coalesce(jsonb_agg(coalesce(e.mes, l.mes) order by coalesce(e.mes, l.mes)), '[]') from erp e full join leido l on l.mes = e.mes
                     where coalesce(e.lineas, 0) not in (coalesce(l.todas, 0), coalesce(l.con_algo, 0))),
      'repetidos', (select count(*) - count(distinct (serie, documento, fecha)) from asiento) + (select count(*) - count(distinct (serie, documento, fecha)) from factura),
      -- ERP10 no resume las facturas: se han tenido que pedir las de cada mes con líneas, aunque no haya ninguna.
      'meses_sin_facturas', (select coalesce(jsonb_agg(e.mes order by e.mes), '[]') from erp e where e.lineas > 0
                     and not exists (select 1 from public.conta_alta_sociedad_pagina g where g.item_id = p_item and g.que = 'facturas' and g.mes = e.mes)),
      'cuentas_fuera', (select coalesce(jsonb_agg(q.cuenta), '[]') from (select u.cuenta from cuenta u
                     where not u.en_su_plan or not case when (select bool_and(en_pymes) from cuenta) then u.en_pymes else u.en_general end order by 1 limit 20) q),
      'plan', case when (select coalesce(bool_and(en_pymes), true) from cuenta) then 'pymes' else 'normal' end,
      'descuadrados', (select count(*) from asiento where descuadre <> 0), 'descuadre_mayor', (select coalesce(max(abs(descuadre)), 0) from asiento),
      'sin_cuenta', (select count(*) from asiento where sin_cuenta > 0))
    into c;
  v_causa := case when jsonb_array_length(c->'meses_mal') > 0 or jsonb_array_length(c->'meses_sin_facturas') > 0 or (c->>'repetidos')::int > 0 then 'lectura_cambiada'
                  when (c->>'asientos')::int = 0 then 'sin_movimientos'
                  when (c->>'descuadrados')::int > 0 then 'descuadrada' when (c->>'sin_cuenta')::int > 0 then 'sin_cuenta'
                  when jsonb_array_length(c->'cuentas_fuera') > 0 then 'cuenta_fuera' end;
  update public.conta_alta_sociedad set comprobacion = c, paso = case when v_causa is null then 'empresa' else 'comprobar' end, relecturas = case when v_causa is null then 0 else relecturas end, cambiado_en = now() where id = p_item;
  return jsonb_build_object('ok', v_causa is null, 'causa', v_causa, 'texto', case v_causa
      when 'lectura_cambiada' then 'Lo leído no tiene las líneas que cuenta ERP10: hay que leerlo otra vez.'
      when 'sin_movimientos' then 'ERP10 no tiene ningún asiento suyo en esos ejercicios.'
      when 'cuenta_fuera' then 'Usa cuentas que no están en su plan de ERP10 o no cuelgan del plan oficial: ' || (select string_agg(q, ', ') from jsonb_array_elements_text(c->'cuentas_fuera') q) || '.'
      when 'descuadrada' then 'Asientos que no cuadran en ERP10: ' || (c->>'descuadrados') || '. El que más, por ' || public._conta_traer_euros((c->>'descuadre_mayor')::numeric) || '.'
      when 'sin_cuenta' then 'Asientos con importe en una línea sin cuenta: ' || (c->>'sin_cuenta') || '.' end) || c;
end $$;

-- Crea la empresa, INACTIVA, con su plan, sus ejercicios y su día de inicio. p_extra: {periodo_iva, modelos}, lo que se sepa.
create or replace function public.conta_alta_sociedad_empresa(p_item uuid, p_turno uuid, p_extra jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v public.conta_alta_sociedad := public._conta_alta_sociedad_de(p_item, p_turno);
  x jsonb := coalesce(p_extra, '{}'); v_erp jsonb; v_antes text[]; v_company uuid; v_ant uuid; v_y text; v_confirmar text[] := array['plan', 'bancos'];
  v_nif text := v.ficha->>'nif'; v_persona boolean; v_modelos text[]; v_prov text;
begin
  if v.company_id is not null then return jsonb_build_object('company_id', v.company_id, 'nueva', false); end if;
  if v.paso <> 'empresa' then raise exception 'Esa sociedad no está comprobada: no se crea.' using errcode = '55000', hint = 'paso'; end if;
  -- Los mismos cerrojos que conta_alta_erp10_codigo: dos altas del mismo código o N.I.F. se esperan.
  perform pg_advisory_xact_lock(hashtextextended('alt2:' || v.account_id::text || ':c:' || v.codigo, 0));
  perform pg_advisory_xact_lock(hashtextextended('alt2:' || v.account_id::text || ':n:' || v_nif, 0));
  if public._conta_alta_bloque_empresa_de(v.account_id, v.codigo) is not null then
    raise exception 'Ese código ya tiene empresa en Sumied.' using errcode = '23505', hint = 'ya_en_sumied';
  end if;
  if public._conta_alta_sociedad_nif_dentro(v.account_id, v_nif) then
    raise exception 'Ya hay una empresa con ese N.I.F. en el despacho.' using errcode = '23505', hint = 'nif_en_cuenta';
  end if;
  v_persona := public._conta_alta_sociedad_es_persona(v_nif);
  if v_persona and v.regimen is null then
    raise exception 'Es una persona física con contabilidad general: hay que elegir su régimen.' using errcode = '23514', hint = 'persona_fisica';
  end if;
  select coalesce(array_agg(distinct m order by m), '{}') into v_modelos from jsonb_array_elements_text(coalesce(x->'modelos', '[]')) m;
  if exists (select 1 from unnest(v_modelos) m where not exists (select 1 from public.tax_form f where f.code = m)) then
    raise exception 'Hay un modelo de impuestos que no existe.' using errcode = '22023';
  end if;
  if coalesce(x->>'periodo_iva', 'quarterly') not in ('quarterly', 'monthly') then raise exception 'El periodo del IVA no es válido.' using errcode = '22023'; end if;
  v_confirmar := v_confirmar || 'periodo_iva'::text || case when cardinality(v_modelos) = 0 then array['modelos'] else '{}'::text[] end;
  select d.erp10 into v_erp from public.conta_despacho_empresa d where d.account_id = v.account_id and d.codigo = v.codigo;
  v_prov := coalesce(v_erp->>'provincia', '');

  insert into public.company (account_id, legal_name, trade_name, tax_id, tax_id_type, entity_kind, fiscal_country, fiscal_city, fiscal_province, is_active, setup_step, created_by, updated_by)
  values (v.account_id, v.ficha->>'nombre', nullif(btrim(v_erp->>'comercial'), ''), v_nif, 'nif_es', case when v_persona then 'self_employed' else 'company' end, 'ES',
          nullif(btrim(v_erp->>'poblacion'), ''), nullif(btrim(v_prov), ''), false, 'impuestos', v.ok_por, v.ok_por) returning id into v_company;
  insert into public.company_tax_profile (company_id, account_id, tax_territory, vat_period, sii, chart_kind, account_digits, tax_forms, tax_regime, updated_by)
  values (v_company, v.account_id, case when v_prov ~* 'tenerife|palmas|canarias' then 'canarias' when v_prov ~* 'ceuta|melilla' then 'ceuta_melilla' else 'peninsula_baleares' end,
          coalesce(x->>'periodo_iva', 'quarterly'), false, coalesce(v.comprobacion->>'plan', 'pymes'), (v.ficha->>'digitos')::int, v_modelos, case when v_persona then v.regimen end, v.ok_por);
  foreach v_y in array v.ejercicios loop
    insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on, previous_year_id, created_by)
    values (v.account_id, v_company, v_y, make_date(v_y::int, 1, 1), make_date(v_y::int, 12, 31), v_ant, v.ok_por) returning id into v_ant;
  end loop;

  v_antes := public._conta_alta_sociedad_como(v);
  -- El plan de serie, con el IVA y los tipos de gasto enlazados. Los proveedores de las demás empresas del despacho no son suyos: sin enlace.
  perform public.company_chart_activate(v_company, true, v.ok_por_nombre);
  delete from public.company_account_link where company_id = v_company and entity = 'supplier' and source = 'serie';
  perform public.conta_fijar_corte(v_company, v.inicio - 1, 'erp10');
  perform public._conta_alta_sociedad_como_antes(v_antes);

  update public.conta_alta_sociedad set company_id = v_company, paso = 'libros', intentos = 0, por_confirmar = v_confirmar, cambiado_en = now() where id = p_item;
  return jsonb_build_object('company_id', v_company, 'nueva', true, 'inicio', v.inicio, 'por_confirmar', to_jsonb(v_confirmar));
end $$;

-- El pase del servidor a lo que ya trae y da por bueno, con el usuario de quien dio el OK y solo para la empresa de este turno.
--   cargar {ejercicio, datos} · seguir {carga} · comparar {carga} · dar_por_bueno {carga} · avance {carga} · lo_nuevo {desde, hasta, datos}
create or replace function public.conta_alta_sociedad_traer(p_item uuid, p_turno uuid, p_que text, p_args jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v public.conta_alta_sociedad := public._conta_alta_sociedad_de(p_item, p_turno);
  v_nombre text := 'Alta de sociedades · OK de ' || v.ok_por_nombre || ' ' || to_char(v.ok_en at time zone 'Europe/Madrid', 'DD/MM/YYYY');
  v_carga uuid; v_run public.import_run; v_ej text; v_antes text[]; r jsonb; v_sumas jsonb;
begin
  if v.paso <> 'libros' or v.company_id is null then raise exception 'Esa sociedad no tiene la empresa creada.' using errcode = '55000', hint = 'paso'; end if;
  if p_que is null or p_que not in ('cargar', 'seguir', 'comparar', 'dar_por_bueno', 'avance', 'lo_nuevo') then raise exception 'Eso no se hace desde el alta de sociedades.' using errcode = '22023'; end if;
  if p_que in ('seguir', 'comparar', 'dar_por_bueno', 'avance') then
    v_carga := nullif(p_args->>'carga', '')::uuid;
    select * into v_run from public.import_run where id = v_carga and company_id = v.company_id and kind = 'carga';
    select k into v_ej from jsonb_each_text(v.cargas) e(k, c) where e.c = v_carga::text;
    if v_run.id is null or v_ej is null then raise exception 'Esa carga no es de esta sociedad.' using errcode = '22023'; end if;
  end if;

  if p_que = 'comparar' then
    if v_run.status <> 'en_prueba' then raise exception 'Esa carga no está en prueba.' using errcode = '23514'; end if;
    -- Lo que hay en ERP10 hasta el día de inicio, según las páginas; y lo que ha entrado, en _conta_traer_comparar.
    select jsonb_agg(jsonb_build_object('cuenta', s.cuenta, 'debe', s.debe, 'haber', s.haber) order by s.cuenta) into v_sumas
      from public._conta_alta_sociedad_sumas(p_item, make_date(v_ej::int, 1, 1), least(make_date(v_ej::int, 12, 31), v.inicio - 1)) s;
    if v_sumas is not null then
      update public.import_run set detail = coalesce(detail, '{}') || jsonb_build_object('sumas', v_sumas, 'sumas_de', 'lectura_completa',
             'sumas_puestas', jsonb_build_object('por', v_nombre, 'el', now(), 'cuentas', jsonb_array_length(v_sumas))) where id = v_carga;
    end if;
    return public._conta_traer_comparar(v_carga);
  end if;

  v_antes := public._conta_alta_sociedad_como(v);
  if p_que = 'cargar' then
    v_ej := p_args->>'ejercicio';
    if v_ej is null or not (v_ej = any (v.ejercicios)) or make_date(v_ej::int, 1, 1) >= v.inicio then raise exception 'Ese ejercicio no se carga entero en esta alta.' using errcode = '22023'; end if;
    if exists (select 1 from public.import_run i where i.id::text = v.cargas->>v_ej and i.status <> 'deshecha') then
      raise exception 'El ejercicio % ya está cargado.', v_ej using errcode = '23514', hint = 'ya_cargado';
    end if;
    r := public.conta_traer_cargar(v.company_id, v_ej, p_args->'datos', v_nombre);
    update public.conta_alta_sociedad set cargas = cargas || jsonb_build_object(v_ej, r->>'carga') where id = p_item;
  elsif p_que = 'seguir' then r := public.conta_traer_seguir(v_carga);
  elsif p_que = 'dar_por_bueno' then r := public.conta_traer_dar_por_bueno_pedir(v_carga, v_nombre);
  elsif p_que = 'avance' then r := public.conta_traer_dar_avance(v_carga);
  else r := public.conta_traer_lo_nuevo(v.company_id, (p_args->>'desde')::date, (p_args->>'hasta')::date, p_args->'datos', v_nombre);
  end if;
  perform public._conta_alta_sociedad_como_antes(v_antes);
  -- Los fallos se cuentan seguidos: solo los borra lo que de verdad avanza, no mirar cómo va ni seguir una carga ya acabada.
  if p_que = 'cargar' or (p_que = 'seguir' and v_run.status = 'cargando') or (p_que = 'lo_nuevo' and coalesce((r->>'asientos')::int, 0) > 0) then
    update public.conta_alta_sociedad set intentos = 0 where id = p_item and intentos > 0;
  end if;
  return r;
end $$;

-- El final: si el saldo de cada cuenta, año a año, es el de ERP10, la empresa se activa, queda atada a su código con la salida APAGADA y lo que se
-- teclee en ERP10 empieza a entrar solo. Si no cuadra, no toca nada y dice cuántas cuentas.
--   p_resumen: las líneas de cada mes según ERP10 AHORA. Lo de antes del día de inicio tiene que seguir como se leyó: después ya no lo mira nadie.
--   p_fuera: [{motivo, n}], las facturas de ERP10 que no se han podido traer y por qué. Tienen que explicar toda la diferencia.
create or replace function public.conta_alta_sociedad_activar(p_item uuid, p_turno uuid, p_resumen jsonb, p_fuera jsonb default '[]')
returns jsonb language plpgsql security definer set search_path = public set statement_timeout = '55s' as $$
declare
  v public.conta_alta_sociedad := public._conta_alta_sociedad_de(p_item, p_turno);
  v_dif integer; v_erp integer; v_aqui integer; v_fuera integer; v_dentro jsonb; v_conector uuid; v_antes text[]; v_digitos smallint;
  v_facturas integer; v_sin integer; v_mal text; v_y integer;
begin
  if v.paso <> 'libros' or v.company_id is null then raise exception 'Esa sociedad no tiene la empresa creada.' using errcode = '55000', hint = 'paso'; end if;
  if exists (select 1 from public.import_run i where i.company_id = v.company_id and i.kind = 'carga' and i.status in ('cargando', 'en_prueba'))
     or exists (select 1 from public.journal_entry j where j.company_id = v.company_id and j.status = 'borrador') then
    raise exception 'Le queda una carga sin dar por buena.' using errcode = '23514', hint = 'a_medias';
  end if;

  if jsonb_typeof(p_resumen) is distinct from 'array' then raise exception 'Falta el resumen de ERP10 de ahora.' using errcode = '22023'; end if;
  with antes as (select (r->>'ejercicio') || '-' || lpad(r->>'mes', 2, '0') mes, sum((r->>'lineas')::int) n from jsonb_array_elements(v.resumen) r group by 1),
  ahora as (select (r->>'ejercicio') || '-' || lpad(r->>'mes', 2, '0') mes, sum((r->>'lineas')::int) n from jsonb_array_elements(p_resumen) r where r->>'ejercicio' = any (v.ejercicios) group by 1)
  select string_agg(mes, ', ' order by mes) into v_mal from antes full join ahora using (mes) where mes < to_char(v.inicio, 'YYYY-MM') and coalesce(antes.n, 0) <> coalesce(ahora.n, 0);
  if v_mal is not null then
    return jsonb_build_object('hecho', false, 'causa', 'ha_cambiado', 'texto', 'En ERP10 ha cambiado desde que se leyó: ' || v_mal || '. Hay que anularla y volver a ponerla en la cola.');
  end if;

  with erp as (select y, s.cuenta, s.debe - s.haber saldo from unnest(v.ejercicios) y, public._conta_alta_sociedad_sumas(p_item, make_date(y::int, 1, 1), make_date(y::int, 12, 31)) s),
  aqui as (select to_char(j.entry_date, 'YYYY') y, a.code cuenta, round(sum(l.debit - l.credit) * 100) saldo
             from public.journal_entry j join public.journal_line l on l.entry_id = j.id join public.company_account a on a.id = l.company_account_id
            where j.company_id = v.company_id and j.status <> 'anulado' group by 1, 2)
  select count(*) into v_dif from erp full join aqui using (y, cuenta) where coalesce(erp.saldo, 0) <> coalesce(aqui.saldo, 0);
  -- Los asientos que mueven algo, uno a uno: dos que se anulan entre sí no se notan en los saldos.
  select count(*) into v_erp from public.conta_alta_sociedad_pagina g, jsonb_array_elements(g.filas) a where g.item_id = p_item and g.que = 'apuntes'
     and exists (select 1 from jsonb_array_elements(a->'lineas') l where (l->>'debe')::numeric <> 0 or (l->>'haber')::numeric <> 0);
  select count(*) into v_aqui from public.journal_entry j where j.company_id = v.company_id and j.status <> 'anulado'
     and exists (select 1 from public.journal_line l where l.entry_id = j.id and (l.debit <> 0 or l.credit <> 0));
  select count(*) into v_fuera from public.conta_alta_sociedad_pagina g, jsonb_array_elements(g.filas) where g.item_id = p_item and g.que = 'facturas';
  v_facturas := (select count(*) from public.supplier_invoice i where i.company_id = v.company_id) + (select count(*) from public.customer_invoice i where i.company_id = v.company_id);
  select coalesce(sum((q->>'n')::int), 0) into v_sin from jsonb_array_elements(coalesce(p_fuera, '[]')) q where btrim(coalesce(q->>'motivo', '')) <> '' and (q->>'n')::int > 0;
  v_dentro := jsonb_build_object('asientos_erp10', v_erp, 'asientos', v_aqui, 'cuentas_distintas', v_dif, 'facturas_erp10', v_fuera,
    'facturas', v_facturas, 'facturas_fuera', coalesce(p_fuera, '[]'));
  update public.conta_alta_sociedad set comprobacion = coalesce(comprobacion, '{}') || jsonb_build_object('dentro', v_dentro), cambiado_en = now() where id = p_item;
  if v_dif > 0 or v_erp <> v_aqui then
    return jsonb_build_object('hecho', false, 'causa', 'no_cuadra', 'texto', 'No cuadra con ERP10: ' || v_dif || ' cuentas con otro saldo; ' || v_erp || ' asientos allí y ' || v_aqui || ' aquí.') || v_dentro;
  end if;
  if v_fuera <> v_facturas + v_sin then
    return jsonb_build_object('hecho', false, 'causa', 'faltan_facturas', 'texto', 'Las facturas no son las de ERP10: ' || v_fuera || ' allí, ' || v_facturas || ' aquí y ' || v_sin || ' con su motivo para no entrar.') || v_dentro;
  end if;

  if exists (select 1 from public.conta_despacho_empresa d where d.account_id = v.account_id and d.codigo = v.codigo and d.company_id is distinct from v.company_id and d.company_id is not null) then
    raise exception 'Ese código ya tiene otra empresa en Sumied.' using errcode = '23505', hint = 'ya_en_sumied';
  end if;
  select k.id into v_conector from public.connector k where k.code = 'erp10';
  if v_conector is null then raise exception 'Falta el conector de ERP10 en esta base.' using errcode = 'P0002'; end if;
  -- Si ha cambiado el año desde que se creó, le falta el ejercicio en curso.
  for v_y in select g from generate_series((select max(f.code)::int + 1 from public.fiscal_year f where f.company_id = v.company_id), extract(year from now() at time zone 'Europe/Madrid')::int) g loop
    insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on, previous_year_id, created_by)
    select v.account_id, v.company_id, v_y::text, make_date(v_y, 1, 1), make_date(v_y, 12, 31), (select f.id from public.fiscal_year f where f.company_id = v.company_id and f.code = (v_y - 1)::text), v.ok_por;
  end loop;
  insert into public.account_connector (account_id, connector_id, scope, company_id, external_account_id, status, config, created_by, created_by_name, connected_by, connected_at)
  values (v.account_id, v_conector, 'company', v.company_id, v.codigo, 'connected', '{}'::jsonb, v.ok_por, v.ok_por_nombre, v.ok_por, now());
  select p.account_digits into v_digitos from public.company_tax_profile p where p.company_id = v.company_id;
  insert into public.conta_erp10_salida_empresa (company_id, account_id, encendida, codigo_erp10, largo_subcuenta, desde, libro_sola, cambiado_por, cambiado_por_nombre)
  values (v.company_id, v.account_id, false, v.codigo, v_digitos, v.inicio, false, v.ok_por, v.ok_por_nombre);
  update public.company set is_active = true, setup_step = 'hecho', setup_completed_at = now(), updated_at = now(), updated_by = v.ok_por where id = v.company_id;
  update public.conta_despacho_empresa set company_id = v.company_id, cambiado_en = now(), cambiado_por = v.ok_por where account_id = v.account_id and codigo = v.codigo;
  if not found then raise exception 'Su código ya no está en la lista del despacho.' using errcode = '23514', hint = 'sin_fila'; end if;
  v_antes := public._conta_alta_sociedad_como(v);
  perform public.conta_erp10_traida_sola_poner(v.company_id, true, v.ok_por_nombre);
  perform public._conta_alta_sociedad_como_antes(v_antes);

  delete from public.conta_alta_sociedad_pagina where item_id = p_item;
  update public.conta_alta_sociedad set estado = 'dentro', paso = 'hecho', turno = null, reservada_en = null, cursor_lectura = null, resumen = null, ficha = null, intentos = 0,
         causa = null, causa_texto = null, dentro_en = now(), cambiado_en = now() where id = p_item;
  return jsonb_build_object('hecho', true, 'company_id', v.company_id, 'texto', v.codigo || ' ya está en Sumied: ' || v_aqui || ' asientos, los mismos que en ERP10, y ' || v_facturas || ' facturas'
    || case when v_sin > 0 then '; sin entrar, con su motivo, ' || v_sin || '.' else '.' end) || v_dentro;
end $$;

-- Suelta el turno. Sin fallo, sigue en la próxima pasada. p_fallo: {causa, texto, pasajero}. Un fallo pasajero se repite a los 2 y a los 10 minutos, y al
-- tercero seguido se queda; los demás se quedan a la primera. Tres paradas por la misma causa frenan la cola del despacho y avisan.
create or replace function public.conta_alta_sociedad_apuntar(p_item uuid, p_turno uuid, p_fallo jsonb default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v public.conta_alta_sociedad := public._conta_alta_sociedad_de(p_item, p_turno);
  v_causa text := p_fallo->>'causa'; v_otra boolean; v_de_cero boolean; v_van smallint;
  -- Estas son de cada sociedad: que haya tres no dice nada de las demás.
  v_propia constant text[] := array['persona_fisica', 'descuadrada', 'sin_cuenta', 'cuenta_fuera', 'sin_movimientos', 'nif_en_cuenta', 'nif_distinto', 'ya_en_sumied', 'sin_ficha', 'sin_plan', 'ejercicio_partido', 'ha_cambiado'];
begin
  if p_fallo is null or jsonb_typeof(p_fallo) = 'null' then
    update public.conta_alta_sociedad set estado = 'pendiente', turno = null, reservada_en = null, cambiado_en = now() where id = p_item;
    return jsonb_build_object('estado', 'pendiente', 'freno', null);
  end if;
  if v_causa is null then raise exception 'Falta la causa.' using errcode = '22023'; end if;
  -- Lo que ha cambiado en ERP10 mientras se leía se vuelve a leer desde el principio, y eso lleva su propia cuenta: si no, no acabaría nunca.
  v_de_cero := v_causa = 'lectura_cambiada' and v.company_id is null;
  v_van := case when v_de_cero then v.relecturas else v.intentos end;
  v_otra := coalesce((p_fallo->>'pasajero')::boolean, false) and v_van < 2;
  if v_de_cero then delete from public.conta_alta_sociedad_pagina where item_id = p_item; end if;
  update public.conta_alta_sociedad s
     set estado = case when v_otra then 'pendiente' else 'fallo' end, intentos = case when v_de_cero then s.intentos else s.intentos + 1 end, relecturas = case when v_de_cero then s.relecturas + 1 else s.relecturas end, siguiente_intento = case when v_otra then now() + case v_van when 0 then interval '2 minutes' else interval '10 minutes' end end,
         causa = v_causa, causa_texto = left(p_fallo->>'texto', 300), cuenta_freno = not v_causa = any (v_propia), turno = null, reservada_en = null, cambiado_en = now(),
         paso = case when v_de_cero then 'leer' else s.paso end, cursor_lectura = case when v_de_cero then null else s.cursor_lectura end, resumen = case when v_de_cero then null else s.resumen end
   where s.id = p_item;
  if v_otra then return jsonb_build_object('estado', 'pendiente', 'freno', null); end if;
  return jsonb_build_object('estado', 'fallo', 'freno', public._conta_alta_sociedad_avisar(v.account_id));
end $$;

-- 6 · Los autónomos esperan a que se suelte el turno ──────────────────────────────────────────────────────────────────
select public._respaldar_funcion('public.conta_alta_bloque_reservar(timestamp with time zone)', '20261224T1100_o73d4i_soc1_alta_sociedades');
CREATE OR REPLACE FUNCTION public.conta_alta_bloque_reservar(p_ahora timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_ahora timestamptz := coalesce(p_ahora, now());
  v_hora time := (v_ahora at time zone 'Europe/Madrid')::time;
  v_it public.conta_alta_bloque_item;
  v_b public.conta_alta_bloque;
  v_s public.conta_semaforo_autonomo;
  v_motivo text;
  v_lotes uuid[];
  v_l uuid;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Solo el servidor reserva el alta en bloque.' using errcode = '42501';
  end if;
  if not public._conta_alta_bloque_en_ventana(v_ahora) then return null; end if;
  -- SOC1 · ERP10 no aguanta dos lecturas: con una sociedad leyéndose, se espera a que esa pasada suelte el turno.
  if exists (select 1 from public.conta_alta_sociedad where estado = 'en_curso' and reservada_en > v_ahora - interval '5 minutes') then return null; end if;

  -- Las reservas cortadas (más de 5 minutos): un intento; a la tercera, fallo «cortada».
  for v_it in select * from public.conta_alta_bloque_item where estado = 'en_curso' and reservado_desde < v_ahora - interval '5 minutes' for update skip locked loop
    if v_it.intentos + 1 >= 3 then
      update public.conta_alta_bloque_item set estado = 'fallo', intentos = intentos + 1, reservado_desde = null, causa = 'cortada',
             causa_texto = 'La función se cortó tres veces seguidas.', actualizado_en = now() where id = v_it.id;
      perform public._conta_alta_bloque_freno(v_it.lote_id);
    else
      update public.conta_alta_bloque_item set estado = 'pendiente', intentos = intentos + 1, reservado_desde = null,
             siguiente_intento = v_ahora + interval '10 minutes', actualizado_en = now() where id = v_it.id;
    end if;
    perform public._conta_alta_bloque_cerrar(v_it.lote_id);
  end loop;

  select coalesce(array_agg(b.id order by b.creado_en), '{}') into v_lotes from public.conta_alta_bloque b where b.estado in ('esperando', 'en_marcha');
  foreach v_l in array v_lotes loop
    -- Una sola alta a la vez: si hay otro ítem de este lote con reserva viva, nada.
    if exists (select 1 from public.conta_alta_bloque_item i where i.lote_id = v_l and i.estado = 'en_curso') then continue; end if;
    loop
      select * into v_it from public.conta_alta_bloque_item i
       where i.lote_id = v_l and i.estado = 'pendiente' and (i.siguiente_intento is null or i.siguiente_intento <= v_ahora)
       order by i.orden limit 1 for update skip locked;
      exit when not found;
      select * into v_b from public.conta_alta_bloque where id = v_l;
      v_motivo := null;
      -- «Nada cambió desde el OK». Un ítem que ya tiene empresa (se reparte en varias vueltas) no se vuelve a comprobar.
      if v_it.company_id is null and coalesce((v_it.pasos #>> '{alta,ok}')::boolean, false) is not true then
        select * into v_s from public.conta_semaforo_autonomo s where s.account_id = v_it.account_id and s.codigo = v_it.codigo;
        if not found or v_s.quitado_en is not null then v_motivo := 'Se quitó del semáforo desde el OK: vuelve a mirarlo.';
        elsif v_s.leido_en is distinct from v_it.leido_en then v_motivo := 'Se volvió a leer desde el OK: vuelve a mirarlo.';
        elsif exists (select 1 from public.conta_semaforo_marca m where m.account_id = v_it.account_id and m.codigo = v_it.codigo and m.marcado_en > v_b.ok_en) then
          v_motivo := 'Alguien marcó una situación desde el OK: vuelve a mirarlo.';
        elsif public._conta_alta_bloque_empresa_de(v_it.account_id, v_it.codigo) is not null
              and public._conta_alta_bloque_empresa_de(v_it.account_id, v_it.codigo) is distinct from v_it.company_id then
          v_motivo := 'Ya está en Sumied: vuelve a mirarlo.';
        end if;
      end if;
      if v_motivo is not null then
        update public.conta_alta_bloque_item set estado = 'saltado', causa = 'cambio_desde_ok', causa_texto = 'Cambió desde el OK: ' || v_motivo, actualizado_en = now() where id = v_it.id;
        continue;
      end if;
      update public.conta_alta_bloque_item set estado = 'en_curso', reservado_desde = v_ahora, actualizado_en = now() where id = v_it.id;
      update public.conta_alta_bloque set estado = 'en_marcha' where id = v_l and estado = 'esperando';
      perform public._conta_alta_bloque_cerrar(v_l);
      return jsonb_build_object('item_id', v_it.id, 'lote_id', v_l, 'despacho', v_it.account_id, 'codigo', v_it.codigo, 'regimen', v_it.regimen,
        'pasos', v_it.pasos, 'intentos', v_it.intentos, 'company_id', v_it.company_id,
        'ok_por', v_b.ok_por, 'ok_por_nombre', v_b.ok_por_nombre, 'ok_en', v_b.ok_en);
    end loop;
    perform public._conta_alta_bloque_cerrar(v_l);
  end loop;
  return null;
end $function$;

-- 7 · Quién puede llamar a cada una ────────────────────────────────────────────────────────────────────────────────────
revoke all on function public._conta_alta_sociedad_inicio(date), public._conta_alta_sociedad_frenada(uuid), public._conta_alta_sociedad_de(uuid, uuid),
  public._conta_alta_sociedad_avisar(uuid), public._conta_alta_sociedad_ejercicios(date, date), public._conta_alta_sociedad_es_persona(text), public._conta_alta_sociedad_nif_dentro(uuid, text),
  public._conta_alta_sociedad_empresa_quitar(public.conta_alta_sociedad, text), public.conta_alta_sociedad_sigo(uuid, uuid),
  public._conta_alta_sociedad_como(public.conta_alta_sociedad), public._conta_alta_sociedad_como_antes(text[]), public._conta_alta_sociedad_sumas(uuid, date, date),
  public.conta_alta_sociedad_reservar(timestamptz), public.conta_alta_sociedad_empezar(uuid, uuid, jsonb, jsonb), public.conta_alta_sociedad_pagina_guardar(uuid, uuid, jsonb, jsonb),
  public.conta_alta_sociedad_comprobar(uuid, uuid), public.conta_alta_sociedad_empresa(uuid, uuid, jsonb), public.conta_alta_sociedad_traer(uuid, uuid, text, jsonb),
  public.conta_alta_sociedad_activar(uuid, uuid, jsonb, jsonb), public.conta_alta_sociedad_apuntar(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.conta_alta_sociedad_reservar(timestamptz), public.conta_alta_sociedad_sigo(uuid, uuid), public.conta_alta_sociedad_empezar(uuid, uuid, jsonb, jsonb), public.conta_alta_sociedad_pagina_guardar(uuid, uuid, jsonb, jsonb),
  public.conta_alta_sociedad_comprobar(uuid, uuid), public.conta_alta_sociedad_empresa(uuid, uuid, jsonb), public.conta_alta_sociedad_traer(uuid, uuid, text, jsonb),
  public.conta_alta_sociedad_activar(uuid, uuid, jsonb, jsonb), public.conta_alta_sociedad_apuntar(uuid, uuid, jsonb) to service_role;
revoke all on function public.conta_alta_sociedad_crear(uuid, text[], text, jsonb), public.conta_alta_sociedad_seguir(uuid, uuid[]), public.conta_alta_sociedad_anular(uuid, uuid[]) from public, anon;
grant execute on function public.conta_alta_sociedad_crear(uuid, text[], text, jsonb), public.conta_alta_sociedad_seguir(uuid, uuid[]), public.conta_alta_sociedad_anular(uuid, uuid[]) to authenticated, service_role;
