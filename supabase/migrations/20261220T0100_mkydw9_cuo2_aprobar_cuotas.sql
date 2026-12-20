-- supabase/migrations/20261220T0100_mkydw9_cuo2_aprobar_cuotas.sql
-- cambia: public.conta_notas_emitir · prueba: supabase/staging/sql/20261220_mkydw9_cuo2_aprobar_cuotas_prueba.sql
-- cambia: public.conta_cobro_candado · prueba: supabase/staging/sql/20261220_mkydw9_cuo2_aprobar_cuotas_prueba.sql
--
-- CUO2 · Aprobar las cuotas del mes con candado (Julio, 19/12: «una vez aprobados los importes y conceptos, solo se puedan modificar por su
-- persona autorizada»). Hasta la pausa manda GoCardless: solo se aprueba si lo que Sumied cobrará a cada cliente es, al céntimo, lo que
-- GoCardless le cobra ese mes; desde la pausa manda lo aprobado.
--   · LA VARA ES UNA: lo que se aprueba es, por cliente, el cobrar_cent y los conceptos que calcula conta-cobro con la MISMA función que
--     prepara la nota (calcular → prepararRecibo → facturaDelRecibo: anuales, niveles, paquetes, precios por tramo, IVA y retención). La
--     edge lo calcula y lo pasa a _conta_cuota_aprobar (solo servidor), que comprueba la persona, lo confirmado y que no haya problemas.
--   · AÑADE conta_cobro_aprobador (quién aprueba, por empresa; lo pone o quita un administrador), conta_cuota_aprobacion (cada aprobación:
--     por cliente, importe y conceptos; y las cuotas que entran) y conta_cuota_cambio_tras_aprobar (cada cambio tras aprobar, con antes y después).
--   · AÑADE el candado: disparadores BEFORE en todo lo que mueve el precio o el concepto (conta_linea, conta_tarifa, conta_precio,
--     conta_precio_tramo, conta_servicio, conta_servicio_nivel, conta_paquete, conta_paquete_linea, conta_cliente_paquete, el IVA de
--     conta_gestoria_ajustes y la retención de customer_fiscal). Con una aprobación vigente de este mes o de uno que viene: una persona sin el
--     permiso → 42501; con el permiso, pasa y queda apuntado. El servidor (sin persona) no cambia una cuota aprobada sin motivo
--     (set_config('conta.cuota_tanda', motivo, true)): así la lectura nocturna de GoCardless ya no salta el candado.
--   · CAMBIA conta_notas_emitir y conta_cobro_candado (misma firma; con respaldo): una nota no se numera ni se carga si su cliente no está en lo
--     aprobado, si su importe o sus conceptos no son los aprobados o si una de sus cuotas cambió tras aprobar. conta-cobro-aviso lo mira igual.
--     SOLO rige en las empresas con alguna persona que aprueba: sin aprobadores, todo sigue exactamente como hasta ahora.
-- No cambia ninguna fila al aplicarse. Vuelta atrás: supabase/vuelta-atras/20261220T0100_mkydw9_cuo2_aprobar_cuotas.down.sql

-- ── 1 · Las tablas ──────────────────────────────────────────────────────────
create table if not exists public.conta_cobro_aprobador (
  company_id      uuid not null references public.company(id) on delete cascade,
  account_id      uuid not null references public.accounts(id) on delete cascade,
  user_id         uuid not null,
  puesto_por      uuid,
  puesto_por_name text,
  puesto_at       timestamptz not null default now(),
  primary key (company_id, user_id)
);
comment on table public.conta_cobro_aprobador is
  'CUO2 · Las personas que pueden aprobar las cuotas de una empresa (permiso «Aprobar cuotas»). Sin filas = el candado no rige en esa empresa. Solo las pone o quita un administrador de la cuenta.';

create table if not exists public.conta_cuota_aprobacion (
  id                 uuid primary key default gen_random_uuid(),
  account_id         uuid not null references public.accounts(id) on delete cascade,
  company_id         uuid not null references public.company(id) on delete cascade,
  mes                text not null check (mes ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  aprobada_at        timestamptz not null default now(),
  aprobada_por       uuid,
  aprobada_por_name  text,
  clientes           jsonb not null,
  huella             jsonb not null,
  total_cent         bigint not null,
  n                  integer not null,
  n_cuotas           integer not null,
  estado             text not null default 'vigente' check (estado in ('vigente', 'sustituida'))
);
create unique index if not exists conta_cuota_aprobacion_vigente on public.conta_cuota_aprobacion (company_id, mes) where estado = 'vigente';
comment on table public.conta_cuota_aprobacion is
  'CUO2 · Una aprobación de un mes (las cuotas; los cargos extra van aparte). clientes: por cliente, lo que se le cobrará por sus cuotas (cobrar_cent), lo que cobra GoCardless (gc_cent) y sus conceptos, calculados por conta-cobro con la misma función que la nota. huella: las cuotas que entran ({linea_id, party_id}). Una vigente por empresa y mes.';

create table if not exists public.conta_cuota_cambio_tras_aprobar (
  id            uuid primary key default gen_random_uuid(),
  account_id    uuid not null references public.accounts(id) on delete cascade,
  company_id    uuid not null references public.company(id) on delete cascade,
  mes           text not null,
  aprobacion_id uuid not null references public.conta_cuota_aprobacion(id) on delete cascade,
  tabla         text not null,
  linea_id      uuid,
  party_id      uuid,
  origen        text not null check (origen in ('persona', 'tanda', 'servidor')),
  motivo        text,
  antes         jsonb,
  despues       jsonb,
  quien         uuid,
  quien_name    text,
  cuando        timestamptz not null default now(),
  resuelta_at   timestamptz
);
create index if not exists conta_cuota_cambio_abiertos on public.conta_cuota_cambio_tras_aprobar (company_id, mes) where resuelta_at is null;
comment on table public.conta_cuota_cambio_tras_aprobar is
  'CUO2 · Cada cambio de algo que mueve el precio o el concepto de una cuota aprobada (persona con permiso, tanda o servidor): tabla, antes, después, quién y por qué. Con party_id, su cliente figura «Cambiada tras aprobar» y su nota no se numera ni se carga hasta volver a aprobar. Sin party_id (precio general, IVA), queda apuntado y lo frena la comparación de importes.';

alter table public.conta_cobro_aprobador enable row level security;
alter table public.conta_cuota_aprobacion enable row level security;
alter table public.conta_cuota_cambio_tras_aprobar enable row level security;
drop policy if exists conta_cobro_aprobador_lee on public.conta_cobro_aprobador;
create policy conta_cobro_aprobador_lee on public.conta_cobro_aprobador for select using (public.belongs_to_account(account_id));
drop policy if exists conta_cuota_aprobacion_lee on public.conta_cuota_aprobacion;
create policy conta_cuota_aprobacion_lee on public.conta_cuota_aprobacion for select using (public.belongs_to_account(account_id));
drop policy if exists conta_cuota_cambio_lee on public.conta_cuota_cambio_tras_aprobar;
create policy conta_cuota_cambio_lee on public.conta_cuota_cambio_tras_aprobar for select using (public.belongs_to_account(account_id));
revoke insert, update, delete on public.conta_cobro_aprobador, public.conta_cuota_aprobacion, public.conta_cuota_cambio_tras_aprobar from anon, authenticated;

-- ── 2 · Ayudas internas ─────────────────────────────────────────────────────
create or replace function public._conta_cuota_es_aprobador_de(p_company uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_user is not null and exists (select 1 from public.conta_cobro_aprobador a join public.user_profiles up on up.user_id = a.user_id and up.account_id = a.account_id and up.active
                                         where a.company_id = p_company and a.user_id = p_user)
$$;
revoke all on function public._conta_cuota_es_aprobador_de(uuid, uuid) from public, anon, authenticated;
grant execute on function public._conta_cuota_es_aprobador_de(uuid, uuid) to service_role;

create or replace function public._conta_cuota_es_aprobador(p_company uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public._conta_cuota_es_aprobador_de(p_company, auth.uid())
$$;
revoke all on function public._conta_cuota_es_aprobador(uuid) from public, anon;
grant execute on function public._conta_cuota_es_aprobador(uuid) to authenticated, service_role;

-- El mes de hoy en Madrid (AAAA-MM): el candado rige para el mes en curso y los siguientes.
create or replace function public._conta_cuota_mes_hoy()
returns text language sql stable as $$ select to_char((now() at time zone 'Europe/Madrid')::date, 'YYYY-MM') $$;

-- Una línea cuenta en un mes: la misma vara que el cobro (desde ≤ fin de mes; hasta y baja nulos o ≥ inicio).
create or replace function public._conta_cuota_viva(p_desde date, p_hasta date, p_baja date, p_mes text)
returns boolean language sql immutable as $$
  select p_desde <= (to_date(p_mes || '-01', 'YYYY-MM-DD') + interval '1 month - 1 day')::date
     and (p_hasta is null or p_hasta >= to_date(p_mes || '-01', 'YYYY-MM-DD'))
     and (p_baja is null or p_baja >= to_date(p_mes || '-01', 'YYYY-MM-DD'))
$$;

create or replace function public._conta_cuota_euros(p_cent bigint)
returns text language sql immutable as $$
  select regexp_replace(replace(to_char(p_cent / 100.0, 'FM999999999990.00'), '.', ','), '(\d)(?=(\d{3})+,)', '\1.', 'g') || ' €'
$$;

-- Los conceptos de una nota, en una sola vara: «texto · importe en céntimos», ordenados. Se aplica igual a conta_recibo.lineas y a lo aprobado
-- (que guarda esas mismas líneas tal como salieron de conta-cobro), así un cambio de concepto o de importe de una línea se ve aunque el total no cambie.
-- Los cargos extra (líneas con extraId, que pone el disparador de conta_cargo_extra) no son cuotas: no se aprueban aquí (van por su propio camino).
create or replace function public._conta_cuota_conceptos(p_lineas jsonb)
returns text[] language sql immutable as $$
  select coalesce(array_agg(x order by x), '{}') from (
    select coalesce(e->>'texto', '') || ' · ' || coalesce(e->>'importeCent', e->>'importe_cent', '—') x
      from jsonb_array_elements(case when jsonb_typeof(p_lineas) = 'array' then p_lineas else '[]'::jsonb end) e where not (e ? 'extraId')) s
$$;

-- Lo que la nota cobra por sus cuotas: cobrar_cent sin los cargos extra (la misma vara que calcula conta-cobro, que no los lleva).
create or replace function public._conta_cuota_cent_sin_extras(p_cent bigint, p_lineas jsonb)
returns bigint language sql immutable as $$
  select p_cent - coalesce((select sum((e->>'importeCent')::bigint) from jsonb_array_elements(case when jsonb_typeof(p_lineas) = 'array' then p_lineas else '[]'::jsonb end) e
                             where e ? 'extraId'), 0)
$$;

-- ── 3 · Aprobar (lo calcula conta-cobro; aquí se comprueba y se guarda) ──────
-- Solo el servidor: conta-cobro calcula, con la misma función que la nota, lo que se cobrará a cada cliente y los problemas frente a GoCardless,
-- y llama aquí en nombre de la persona (p_user, comprobada con su sesión en la edge). p_clientes: [{party_id, cliente, cobrar_cent, gc_cent,
-- pausada, lineas:[{asignacionId, texto, importeCent}]}]. p_problemas: [{cliente, concepto, motivo}].
create or replace function public._conta_cuota_aprobar(p_company uuid, p_mes text, p_user uuid, p_quien text, p_n integer, p_total_cent bigint,
                                                       p_clientes jsonb, p_problemas jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_id uuid; v_nombres text; v_k int; v_lista text; v_mes_txt text; v_n int; v_total bigint; v_cuotas int; v_huella jsonb; v_mal text;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Aprobar las cuotas pasa por el servidor del cobro.' using errcode = '42501'; end if;
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public._conta_cuota_es_aprobador_de(p_company, p_user) then
    raise exception 'No tienes el permiso «Aprobar cuotas» en esta empresa. Pídeselo a un administrador (Personas que aprueban cuotas).' using errcode = '42501';
  end if;
  if p_mes is null or p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes tiene que ser AAAA-MM.' using errcode = '22023'; end if;
  if jsonb_typeof(p_clientes) <> 'array' or jsonb_typeof(coalesce(p_problemas, '[]'::jsonb)) <> 'array' then raise exception 'Faltan los clientes del mes.' using errcode = '22023'; end if;
  v_mes_txt := public._conta_cobro_mes_texto(p_mes);
  perform pg_advisory_xact_lock(hashtextextended('cobro:' || p_company::text || ':' || p_mes, 0));
  v_k := jsonb_array_length(coalesce(p_problemas, '[]'::jsonb));
  if v_k > 0 then
    select string_agg(coalesce(s.x->>'cliente', '—') || coalesce(' (' || nullif(s.x->>'concepto', '') || ')', '') || ': ' || (s.x->>'motivo'), '; ') into v_lista
      from (select x from jsonb_array_elements(p_problemas) x limit 5) s;
    raise exception 'No se aprueban las cuotas de %: % no cuadra%. % %', v_mes_txt, v_k, case when v_k = 1 then '' else 'n' end, v_lista, case when v_k > 5 then ' …y ' || (v_k - 5) || ' más.' else '' end using errcode = 'P0001';
  end if;
  -- Lo que se guarda tiene que ser coherente por sí mismo: cada cliente con importe, y si GoCardless lo cobra (y no está pausada por Sumied), igual al céntimo.
  select string_agg(coalesce(c->>'cliente', '—'), ', ') into v_mal from jsonb_array_elements(p_clientes) c
   where nullif(c->>'party_id', '') is null or nullif(c->>'cobrar_cent', '') is null
      or (nullif(c->>'gc_cent', '') is not null and coalesce((c->>'pausada')::boolean, false) = false and (c->>'gc_cent')::bigint <> (c->>'cobrar_cent')::bigint);
  if v_mal is not null then raise exception 'No se aprueba: no cuadra con GoCardless o le falta el importe: %.', v_mal using errcode = 'P0001'; end if;
  select count(*), coalesce(sum((c->>'cobrar_cent')::bigint), 0), coalesce(sum(jsonb_array_length(coalesce(c->'lineas', '[]'::jsonb))), 0)
    into v_n, v_total, v_cuotas from jsonb_array_elements(p_clientes) c;
  if v_n = 0 then raise exception 'No hay nada que cobrar en %.', v_mes_txt using errcode = 'P0001'; end if;
  if v_n <> p_n or v_total <> p_total_cent then
    raise exception 'Lo que confirmaste ya no es lo que hay: ahora son % clientes por %. Vuelve a abrir la pantalla.', v_n, public._conta_cuota_euros(v_total) using errcode = 'P0001';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('linea_id', l->>'asignacionId', 'party_id', c->>'party_id')), '[]'::jsonb) into v_huella
    from jsonb_array_elements(p_clientes) c, jsonb_array_elements(coalesce(c->'lineas', '[]'::jsonb)) l where nullif(l->>'asignacionId', '') is not null;
  update public.conta_cuota_aprobacion set estado = 'sustituida' where company_id = p_company and mes = p_mes and estado = 'vigente';
  update public.conta_cuota_cambio_tras_aprobar set resuelta_at = now() where company_id = p_company and mes = p_mes and resuelta_at is null;
  insert into public.conta_cuota_aprobacion (account_id, company_id, mes, aprobada_por, aprobada_por_name, clientes, huella, total_cent, n, n_cuotas)
  values (v_cuenta, p_company, p_mes, p_user, coalesce(nullif(btrim(p_quien), ''), 'Una persona de la cuenta'), p_clientes, v_huella, v_total, v_n, v_cuotas) returning id into v_id;
  select string_agg(coalesce(up.display_name, 'una persona'), ', ' order by up.display_name) into v_nombres
    from public.conta_cobro_aprobador ap left join public.user_profiles up on up.user_id = ap.user_id and up.account_id = v_cuenta and up.active where ap.company_id = p_company;
  return jsonb_build_object('id', v_id, 'n', v_n, 'n_cuotas', v_cuotas, 'total_cent', v_total,
    'frase', format('Aprobado el cobro de %s: %s clientes, %s cuotas, %s. Solo pueden cambiarlas: %s.', v_mes_txt, v_n, v_cuotas, public._conta_cuota_euros(v_total), coalesce(v_nombres, p_quien)));
end $$;
revoke all on function public._conta_cuota_aprobar(uuid, text, uuid, text, integer, bigint, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public._conta_cuota_aprobar(uuid, text, uuid, text, integer, bigint, jsonb, jsonb) to service_role;

-- La pantalla: lo ya aprobado, quién aprueba y el estado de cada cliente (lo que se aprobaría lo calcula conta-cobro).
create or replace function public.conta_cuota_aprobacion_estado(p_company uuid, p_mes text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid; v_a public.conta_cuota_aprobacion; v_est jsonb := '{}'::jsonb; v_x record; v_nombres jsonb;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not (coalesce(auth.role(), '') = 'service_role' or (public.belongs_to_account(v_cuenta) and public._acc_empresa_ok(p_company))) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if p_mes is null or p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes tiene que ser AAAA-MM.' using errcode = '22023'; end if;
  select * into v_a from public.conta_cuota_aprobacion where company_id = p_company and mes = p_mes and estado = 'vigente';
  if v_a.id is not null then
    for v_x in select c->>'party_id' p from jsonb_array_elements(v_a.clientes) c loop v_est := v_est || jsonb_build_object(v_x.p, 'aprobada'); end loop;
    for v_x in select o_party::text p, string_agg(distinct o_motivo, '; ') m from public._conta_cuota_frenan(p_company, p_mes) group by o_party loop
      v_est := v_est || jsonb_build_object(v_x.p, case when v_x.m like '%después de aprobar%' then 'cambiada' else 'sin_aprobar' end);
    end loop;
  end if;
  select coalesce(jsonb_agg(coalesce(up.display_name, 'Persona') order by up.display_name), '[]'::jsonb) into v_nombres
    from public.conta_cobro_aprobador ap left join public.user_profiles up on up.user_id = ap.user_id and up.account_id = v_cuenta and up.active
   where ap.company_id = p_company;
  return jsonb_build_object('mes', p_mes,
    'hay_aprobadores', jsonb_array_length(v_nombres) > 0, 'soy_aprobador', public._conta_cuota_es_aprobador(p_company), 'aprobadores', v_nombres,
    'aprobacion', case when v_a.id is null then null else jsonb_build_object('id', v_a.id, 'aprobada_at', v_a.aprobada_at, 'por', v_a.aprobada_por_name,
                       'n', v_a.n, 'n_cuotas', v_a.n_cuotas, 'total_cent', v_a.total_cent) end,
    'estados', v_est,
    'frenan', (select count(distinct o_party) from public._conta_cuota_frenan(p_company, p_mes) where v_a.id is not null),
    'cambios', coalesce((select jsonb_agg(jsonb_build_object('cuando', c.cuando, 'quien', c.quien_name, 'origen', c.origen, 'tabla', c.tabla, 'party_id', c.party_id,
                                 'cliente', (select name from public.party where id = c.party_id), 'motivo', c.motivo) order by c.cuando desc)
                          from public.conta_cuota_cambio_tras_aprobar c where v_a.id is not null and c.aprobacion_id = v_a.id and c.resuelta_at is null), '[]'::jsonb));
end $$;
revoke all on function public.conta_cuota_aprobacion_estado(uuid, text) from public, anon;
grant execute on function public.conta_cuota_aprobacion_estado(uuid, text) to authenticated, service_role;

-- ── 4 · Quién puede aprobar (solo un administrador lo cambia) ───────────────
create or replace function public.conta_cobro_aprobadores(p_company uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not (coalesce(auth.role(), '') = 'service_role' or (public.belongs_to_account(v_cuenta) and public._acc_empresa_ok(p_company))) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  return jsonb_build_object(
    'soy_admin', public.current_user_is_admin_of(v_cuenta),
    'aprobadores', coalesce((select jsonb_agg(jsonb_build_object('user_id', ap.user_id, 'nombre', coalesce(up.display_name, 'Persona'), 'desde', ap.puesto_at, 'por', ap.puesto_por_name) order by up.display_name)
                               from public.conta_cobro_aprobador ap left join public.user_profiles up on up.user_id = ap.user_id and up.account_id = v_cuenta and up.active
                              where ap.company_id = p_company), '[]'::jsonb),
    'candidatos', coalesce((select jsonb_agg(jsonb_build_object('user_id', up.user_id, 'nombre', coalesce(up.display_name, 'Persona'), 'rol', up.role) order by up.display_name)
                              from public.user_profiles up where up.account_id = v_cuenta and up.active and up.role = any (array['admin', 'manager'])
                               and not exists (select 1 from public.conta_cobro_aprobador ap where ap.company_id = p_company and ap.user_id = up.user_id)), '[]'::jsonb));
end $$;
revoke all on function public.conta_cobro_aprobadores(uuid) from public, anon;
grant execute on function public.conta_cobro_aprobadores(uuid) to authenticated, service_role;

create or replace function public.conta_cobro_aprobador_poner(p_company uuid, p_user uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_nombre text;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.current_user_is_admin_of(v_cuenta) or not public._acc_empresa_ok(p_company) then
    raise exception 'Solo un administrador de la cuenta decide quién aprueba cuotas.' using errcode = '42501';
  end if;
  select display_name into v_nombre from public.user_profiles where user_id = p_user and account_id = v_cuenta and active and role = any (array['admin', 'manager']);
  if not found then raise exception 'Esa persona no es administradora ni encargada de la cuenta.' using errcode = 'P0001'; end if;
  insert into public.conta_cobro_aprobador (company_id, account_id, user_id, puesto_por, puesto_por_name) values (p_company, v_cuenta, p_user, auth.uid(), public.conta_nombre_actor()) on conflict do nothing;
  return jsonb_build_object('frase', format('%s ya puede aprobar y cambiar las cuotas. Desde ahora, las notas de cargo de esta empresa piden las cuotas aprobadas.', coalesce(v_nombre, 'La persona')));
end $$;
revoke all on function public.conta_cobro_aprobador_poner(uuid, uuid) from public, anon;
grant execute on function public.conta_cobro_aprobador_poner(uuid, uuid) to authenticated;

create or replace function public.conta_cobro_aprobador_quitar(p_company uuid, p_user uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_nombre text;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.current_user_is_admin_of(v_cuenta) or not public._acc_empresa_ok(p_company) then
    raise exception 'Solo un administrador de la cuenta decide quién aprueba cuotas.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.conta_cobro_aprobador ap join public.user_profiles up on up.user_id = ap.user_id and up.account_id = ap.account_id and up.active
                  where ap.company_id = p_company and ap.user_id <> p_user)
     and exists (select 1 from public.conta_cuota_aprobacion a where a.company_id = p_company and a.estado = 'vigente' and a.mes >= public._conta_cuota_mes_hoy()) then
    raise exception 'Es la única persona que aprueba y hay cuotas aprobadas de este mes o de los siguientes: añade a otra antes de quitarla.' using errcode = 'P0001';
  end if;
  select display_name into v_nombre from public.user_profiles where user_id = p_user and account_id = v_cuenta;
  delete from public.conta_cobro_aprobador where company_id = p_company and user_id = p_user;
  return jsonb_build_object('frase', format('%s ya no puede aprobar cuotas.', coalesce(v_nombre, 'La persona')));
end $$;
revoke all on function public.conta_cobro_aprobador_quitar(uuid, uuid) from public, anon;
grant execute on function public.conta_cobro_aprobador_quitar(uuid, uuid) to authenticated;

-- ── 5 · El candado: nadie cambia lo que mueve una cuota aprobada sin el permiso ──
-- Un solo disparador para todo lo que cambia el precio o el concepto de lo que se cobra. Con una aprobación vigente de este mes o de uno que viene:
--   · una persona sin el permiso «Aprobar cuotas» → 42501; con el permiso, pasa y queda apuntado;
--   · el servidor (sin persona) con motivo (set_config('conta.cuota_tanda', motivo, true)) pasa y queda apuntado; SIN motivo, solo puede añadir
--     (una cuota nueva frena su nota hasta volver a aprobar): cambiar o borrar lo aprobado → 42501. Así la lectura nocturna de GoCardless no lo pisa.
-- Lo de un cliente (con party_id) lo marca «Cambiada tras aprobar»; lo general (precio de todos, IVA, nombre de un servicio) queda apuntado sin cliente
-- y lo frena la comparación de importes y conceptos de cada nota con lo aprobado.
create or replace function public._conta_cuota_candado()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_o jsonb; v_n jsonb; v_t text := tg_table_name; v_cuenta uuid; v_company uuid; v_parties uuid[]; v_linea uuid; v_a public.conta_cuota_aprobacion;
  v_uid uuid := auth.uid(); v_motivo text; v_origen text; v_quien text; v_toca boolean; v_ini date; v_fin date; v_x jsonb; v_comprobado boolean := false;
  v_fuera text[] := array['updated_at', 'updated_by_name', 'created_at', 'created_by_name', 'created_by', 'tax_id_checked_at', 'tax_id_verified_at'];
begin
  if tg_op <> 'INSERT' then v_o := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then v_n := to_jsonb(new); end if;
  -- Solo lo que mueve el precio o el concepto.
  if v_t = 'conta_gestoria_ajustes' then
    -- Un INSERT … ON CONFLICT DO UPDATE dispara el BEFORE INSERT aunque acabe en UPDATE (el cambio lo mira el BEFORE UPDATE). Un INSERT
    -- solo cambia lo fiscal si trae algo distinto de lo que vale sin fila (_conta_cobro_ajustes: precios con IVA, 21 %, 0 %).
    if tg_op = 'INSERT' and coalesce((v_n->>'precios_con_iva')::boolean, true) and coalesce((v_n->>'iva_pct')::numeric, 21) = 21
       and coalesce((v_n->>'retencion_pct')::numeric, 0) = 0 then return new; end if;
    if tg_op = 'UPDATE' and (v_o->'precios_con_iva', v_o->'iva_pct', v_o->'retencion_pct') is not distinct from (v_n->'precios_con_iva', v_n->'iva_pct', v_n->'retencion_pct') then return new; end if;
  elsif v_t = 'customer_fiscal' then
    if tg_op = 'INSERT' or (tg_op = 'UPDATE' and v_o->'withholding_rate_id' is not distinct from v_n->'withholding_rate_id') then return new; end if;
  elsif tg_op = 'UPDATE' and (v_o - v_fuera) = (v_n - v_fuera) then
    return new;
  end if;
  -- Crear un servicio, un nivel o un paquete no cambia lo que ya se cobra.
  if tg_op = 'INSERT' and v_t in ('conta_servicio', 'conta_servicio_nivel', 'conta_paquete') then return new; end if;
  v_x := coalesce(v_n, v_o);
  v_cuenta := (v_x->>'account_id')::uuid;
  v_company := nullif(v_x->>'company_id', '')::uuid;
  v_parties := array_remove(array[nullif(v_o->>'party_id', '')::uuid, nullif(v_n->>'party_id', '')::uuid], null);
  if v_t in ('conta_linea', 'conta_cliente_paquete') then v_linea := (v_x->>'id')::uuid; end if;
  if v_t = 'conta_precio_tramo' then
    select p.company_id, p.party_id into v_company, v_linea from public.conta_precio p where p.id = (v_x->>'precio_id')::uuid;
    v_parties := array_remove(array[v_linea], null); v_linea := null;
  elsif v_t = 'conta_paquete_linea' then
    select p.company_id into v_company from public.conta_paquete p where p.id = (v_x->>'paquete_id')::uuid;
  elsif v_t = 'customer_fiscal' then
    v_company := null;
  end if;
  for v_a in select * from public.conta_cuota_aprobacion a
              where a.account_id = v_cuenta and (v_company is null or a.company_id = v_company) and a.estado = 'vigente' and a.mes >= public._conta_cuota_mes_hoy()
  loop
    v_ini := to_date(v_a.mes || '-01', 'YYYY-MM-DD'); v_fin := (v_ini + interval '1 month - 1 day')::date;
    -- ¿Le toca a esta aprobación? Lo de un cliente, si ese cliente está aprobado; lo general, siempre.
    v_toca := cardinality(v_parties) = 0
           or exists (select 1 from jsonb_array_elements(v_a.clientes) c where (c->>'party_id')::uuid = any (v_parties));
    -- Las cuotas y los paquetes de un cliente, si cuentan ese mes; tarifas y precios, si valen ese mes.
    if v_toca and v_t in ('conta_linea', 'conta_cliente_paquete') then
      v_toca := (v_o is not null and public._conta_cuota_viva((v_o->>'desde')::date, (v_o->>'hasta')::date, (v_o->>'baja_el')::date, v_a.mes))
             or (v_n is not null and public._conta_cuota_viva((v_n->>'desde')::date, (v_n->>'hasta')::date, (v_n->>'baja_el')::date, v_a.mes));
    elsif v_toca and v_t in ('conta_tarifa', 'conta_precio') then
      v_toca := (v_o is not null and (v_o->>'desde')::date <= v_fin and ((v_o->>'hasta') is null or (v_o->>'hasta')::date >= v_ini))
             or (v_n is not null and (v_n->>'desde')::date <= v_fin and ((v_n->>'hasta') is null or (v_n->>'hasta')::date >= v_ini));
    end if;
    continue when not v_toca;
    if not v_comprobado then
      v_comprobado := true;
      if v_uid is not null then
        if not public._conta_cuota_es_aprobador_de(v_a.company_id, v_uid) then
          raise exception 'Cuota aprobada: solo la cambia quien tiene permiso para aprobar cuotas (cobro de %).', public._conta_cobro_mes_texto(v_a.mes) using errcode = '42501';
        end if;
        v_origen := 'persona'; v_quien := public.conta_nombre_actor();
      else
        v_motivo := nullif(current_setting('conta.cuota_tanda', true), '');
        if v_motivo is null and tg_op <> 'INSERT' then
          raise exception 'Cuota aprobada (cobro de %): el servidor no la cambia sin motivo; queda para revisar.', public._conta_cobro_mes_texto(v_a.mes) using errcode = '42501';
        end if;
        v_origen := case when v_motivo is null then 'servidor' else 'tanda' end;
        v_quien := coalesce(v_x->>'updated_by_name', v_x->>'created_by_name', 'Sumied');
      end if;
    end if;
    insert into public.conta_cuota_cambio_tras_aprobar (account_id, company_id, mes, aprobacion_id, tabla, linea_id, party_id, origen, motivo, antes, despues, quien, quien_name)
    select v_a.account_id, v_a.company_id, v_a.mes, v_a.id, v_t, v_linea, p, v_origen, v_motivo, v_o, v_n, v_uid, v_quien
      from unnest(case when cardinality(v_parties) = 0 then array[null::uuid] else array(select distinct x from unnest(v_parties) x) end) p;
  end loop;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
revoke all on function public._conta_cuota_candado() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['conta_linea', 'conta_tarifa', 'conta_precio', 'conta_precio_tramo', 'conta_servicio', 'conta_servicio_nivel', 'conta_paquete',
                           'conta_paquete_linea', 'conta_cliente_paquete', 'conta_gestoria_ajustes', 'customer_fiscal'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_candado', t);
    execute format('create trigger %I before insert or update or delete on public.%I for each row execute function public._conta_cuota_candado()', t || '_candado', t);
  end loop;
end $$;

-- ── 6 · Qué clientes frenan (lo usan emitir, el aviso y el candado del cargo) ──
-- Solo rige en una empresa con alguna persona que aprueba. Compara cada nota del mes (conta_recibo, lo que se va a numerar, avisar y cargar) con lo
-- aprobado para su cliente, con la misma vara: el importe a cobrar y los conceptos tal como los calculó conta-cobro. Una fila por cliente y motivo.
create or replace function public._conta_cuota_frenan(p_company uuid, p_mes text)
returns table (o_party uuid, o_motivo text) language plpgsql stable security definer set search_path = public as $$
declare v_a public.conta_cuota_aprobacion; v_r record; v_c jsonb;
begin
  if not exists (select 1 from public.conta_cobro_aprobador ap where ap.company_id = p_company) then return; end if;
  select * into v_a from public.conta_cuota_aprobacion a where a.company_id = p_company and a.mes = p_mes and a.estado = 'vigente';
  for v_r in select r.party_id, public._conta_cuota_cent_sin_extras(coalesce(r.cobrar_cent, r.total_cent), r.lineas) cent, r.lineas,
                    exists (select 1 from jsonb_array_elements(coalesce(r.lineas, '[]'::jsonb)) e where not (e ? 'extraId')) con_cuotas
               from public.conta_recibo r
              where r.company_id = p_company and r.mes = p_mes and r.anulada_motivo is null
  loop
    -- Una nota que solo lleva cargos extra no tiene cuotas que aprobar.
    continue when not v_r.con_cuotas;
    if v_a.id is null then
      o_party := v_r.party_id; o_motivo := format('el cobro de %s no está aprobado', public._conta_cobro_mes_texto(p_mes)); return next; continue;
    end if;
    select c into v_c from jsonb_array_elements(v_a.clientes) c where (c->>'party_id')::uuid = v_r.party_id limit 1;
    if v_c is null then
      o_party := v_r.party_id; o_motivo := 'no estaba en lo aprobado: hay que volver a aprobar'; return next;
    elsif (v_c->>'cobrar_cent')::bigint is distinct from v_r.cent then
      o_party := v_r.party_id; o_motivo := format('se aprobó %s y la nota es de %s: hay que volver a aprobar', public._conta_cuota_euros((v_c->>'cobrar_cent')::bigint), public._conta_cuota_euros(v_r.cent)); return next;
    elsif public._conta_cuota_conceptos(v_c->'lineas') is distinct from public._conta_cuota_conceptos(v_r.lineas) then
      o_party := v_r.party_id; o_motivo := 'sus conceptos no son los aprobados: hay que volver a aprobar'; return next;
    end if;
    if v_a.id is not null and exists (select 1 from public.conta_cuota_cambio_tras_aprobar c where c.aprobacion_id = v_a.id and c.party_id = v_r.party_id and c.resuelta_at is null) then
      o_party := v_r.party_id; o_motivo := 'una de sus cuotas se cambió después de aprobar: hay que volver a aprobar'; return next;
    end if;
  end loop;
  return;
end $$;
revoke all on function public._conta_cuota_frenan(uuid, text) from public, anon, authenticated;
grant execute on function public._conta_cuota_frenan(uuid, text) to service_role;

-- Para conta-cobro-aviso (solo servidor): {party_id: motivo} de los clientes que frenan.
create or replace function public.conta_cuota_frenan_mapa(p_company uuid, p_mes text)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(q.p, q.m), '{}'::jsonb) from (select o_party::text p, string_agg(distinct o_motivo, '; ') m from public._conta_cuota_frenan(p_company, p_mes) group by o_party) q
$$;
revoke all on function public.conta_cuota_frenan_mapa(uuid, text) from public, anon, authenticated;
grant execute on function public.conta_cuota_frenan_mapa(uuid, text) to service_role;

-- ── 7 · Emitir y cargar piden lo aprobado (con respaldo de las dos funciones) ──
select public._respaldar_funcion('public.conta_notas_emitir(uuid,text,text,uuid[],bigint)', '20261220T0100_mkydw9_cuo2_aprobar_cuotas');
select public._respaldar_funcion('public.conta_cobro_candado(uuid,text)', '20261220T0100_mkydw9_cuo2_aprobar_cuotas');

create or replace function public.conta_notas_emitir(p_company uuid, p_mes text, p_quien text default null, p_ids uuid[] default null, p_total_cent bigint default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_cuenta uuid; v_anio int; v_quien text; v_x record; v_n int := 0; v_ultimo int; v_primero text; v_ult text; v_cent bigint := 0;
  v_servidor boolean := coalesce(auth.role(), '') = 'service_role';
  v_frenan uuid[]; v_frenan_nom text; v_quedan int := 0;
  v_elige boolean := p_ids is not null; v_dist int; v_buenos int := 0; v_buenos_cent bigint := 0; v_malos text;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not (v_servidor or public.belongs_to_account(v_cuenta)) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not v_servidor and not public.current_user_is_admin_or_manager_of(v_cuenta) then
    raise exception 'Solo un administrador o un encargado emite las notas de cargo.' using errcode = '42501';
  end if;
  if p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes tiene que ser AAAA-MM.' using errcode = '22023'; end if;
  if (p_ids is null) <> (p_total_cent is null) then raise exception 'La lista y el total se dan juntos.' using errcode = '22023'; end if;
  v_anio := substr(p_mes, 1, 4)::int;
  select coalesce(array_agg((x ->> 'party_id')::uuid), '{}')
    into v_frenan
    from jsonb_array_elements(public._conta_cobro_comprobar_filas(p_company, p_mes, null)) x where x ->> 'estado' = 'frena';
  -- CUO2 · En una empresa con quien aprueba cuotas, un cliente con cuotas sin aprobar, cambiadas tras aprobar o con otro importe que el aprobado, frena.
  v_frenan := v_frenan || coalesce((select array_agg(distinct o_party) from public._conta_cuota_frenan(p_company, p_mes)), '{}');
  v_quien := case when v_servidor then coalesce(nullif(btrim(p_quien), ''), 'Sumied') else public.conta_nombre_actor() end;

  insert into public.conta_nota_cargo_contador (company_id, anio, account_id) values (p_company, v_anio, v_cuenta) on conflict do nothing;
  select ultimo into v_ultimo from public.conta_nota_cargo_contador where company_id = p_company and anio = v_anio for update;
  -- SEL2 · Con lista: recuento antes de numerar nada (con el cerrojo del contador ya cogido: dos emisiones a la vez esperan una a otra). Lo marcado tiene que ser, uno a uno, numerable, y sumar lo que se confirmó.
  if v_elige then
    select count(distinct i) into v_dist from unnest(p_ids) i;
    if v_dist = 0 then
      return jsonb_build_object('n', 0, 'cent', 0, 'frenadas', 0, 'ok', false, 'frase', 'No se ha emitido nada: no hay ningún recibo marcado.');
    end if;
    select count(*), coalesce(sum(coalesce(r.cobrar_cent, r.total_cent)), 0)::bigint into v_buenos, v_buenos_cent
      from public.conta_recibo r
     where r.id = any (p_ids) and r.company_id = p_company and r.mes = p_mes and r.numero is null and r.estado = 'preparado'
       and r.decision = 'aprobado' and cardinality(r.parado) = 0 and r.cobrar_cent is not null and not (r.party_id = any (v_frenan));
    if v_buenos <> v_dist or v_buenos_cent <> p_total_cent then
      select string_agg(coalesce(p.name, 'un recibo') || case
               when r.id is null then ' (no está en este mes)'
               when r.numero is not null then ' (ya tiene la nota ' || r.numero || ')'
               when r.estado <> 'preparado' then ' (ya no está preparado)'
               when r.decision is distinct from 'aprobado' then ' (no está aprobado)'
               when cardinality(r.parado) > 0 then ' (está parado)'
               when r.cobrar_cent is null then ' (sin importe a cobrar)'
               when r.party_id = any (v_frenan) then ' (su ficha frena o sus cuotas no están aprobadas: mira «Así se le cobra» y «Cuotas del mes»)'
               else '' end, ', ' order by p.name)
        into v_malos
        from unnest(p_ids) i
        left join public.conta_recibo r on r.id = i and r.company_id = p_company and r.mes = p_mes
        left join public.party p on p.id = r.party_id
       where r.id is null or r.numero is not null or r.estado <> 'preparado' or r.decision <> 'aprobado' or cardinality(r.parado) > 0
          or r.cobrar_cent is null or r.party_id = any (v_frenan);
      return jsonb_build_object('n', 0, 'cent', 0, 'frenadas', 0, 'ok', false,
        'frase', case when v_malos is not null
                      then format('No se ha emitido ninguna nota: de los %s marcados, no se pueden numerar: %s. Desmárcalos o arréglalos.', v_dist, v_malos)
                      else format('No se ha emitido ninguna nota: habías confirmado %s y ahora la suma de lo marcado es %s. Vuelve a mirarlo y confirma.',
                                  public._conta_gestoria_euros(p_total_cent / 100.0), public._conta_gestoria_euros(v_buenos_cent / 100.0)) end);
    end if;
  end if;

  for v_x in
    select r.id, coalesce(r.cobrar_cent, r.total_cent) cent
      from public.conta_recibo r
      left join public.conta_cobro_cliente cc on cc.company_id = r.company_id and cc.party_id = r.party_id
      left join public.party p on p.id = r.party_id
     where r.company_id = p_company and r.mes = p_mes and r.numero is null and r.estado = 'preparado'
       and r.decision = 'aprobado' and cardinality(r.parado) = 0 and r.cobrar_cent is not null
       and not (r.party_id = any (v_frenan))
       and (not v_elige or r.id = any (p_ids))
     order by cc.codigo_cliente nulls last, lower(coalesce(p.name, '')), r.id
     for update of r
  loop
    if v_ultimo >= 99999 then raise exception 'El contador de notas de % de esta empresa ha llegado a 99999.', v_anio using errcode = '22003'; end if;
    v_ultimo := v_ultimo + 1;
    v_ult := 'NC-' || v_anio || '-' || lpad(v_ultimo::text, 5, '0');
    v_primero := coalesce(v_primero, v_ult);
    update public.conta_recibo set numero = v_ult, emitida_at = now(), emitida_por_name = v_quien, updated_at = now() where id = v_x.id;
    perform public._conta_cobro_evento(v_x.id, 'emitida', format('Nota de cargo %s emitida: %s.', v_ult, public._conta_gestoria_euros(v_x.cent / 100.0)), jsonb_build_object('numero', v_ult), v_quien);
    v_n := v_n + 1; v_cent := v_cent + v_x.cent;
  end loop;
  -- Con lista, lo que queda sin numerar es lo desmarcado: no es un «frena». Sin lista, como siempre.
  select count(*), string_agg(p.name, ', ' order by p.name) into v_quedan, v_frenan_nom from public.conta_recibo r
    join public.party p on p.id = r.party_id
   where r.company_id = p_company and r.mes = p_mes and r.numero is null and r.estado = 'preparado' and r.decision = 'aprobado'
     and cardinality(r.parado) = 0 and r.cobrar_cent is not null and r.party_id = any (v_frenan) and (not v_elige or r.id = any (p_ids));
  -- Con lista, lo numerado tiene que ser exactamente lo confirmado; si no, se deshace todo (también la numeración).
  if v_elige and (v_n <> v_dist or v_cent <> p_total_cent) then
    raise exception 'La emisión no coincide con lo confirmado (%, %): no se ha numerado nada.', v_n, v_cent using errcode = '23514';
  end if;
  update public.conta_nota_cargo_contador set ultimo = v_ultimo where company_id = p_company and anio = v_anio;
  return jsonb_build_object('n', v_n, 'desde', v_primero, 'hasta', v_ult, 'cent', v_cent, 'frenadas', v_quedan, 'ok', v_n > 0,
    'frase', case when v_n = 0 and v_quedan > 0 then format('No se ha emitido ninguna nota de %s: %s frenan (%s). Arréglalas o déjalas fuera este mes.', p_mes, v_quedan, v_frenan_nom)
                  when v_n = 0 then format('No hay notas de %s por emitir: emitir pide el recibo aprobado y sin nada que lo pare.', p_mes)
                  when v_n = 1 then format('Emitida la nota %s por %s.', v_primero, public._conta_gestoria_euros(v_cent / 100.0)) || case when v_quedan > 0 then format(' Quedan sin número %s que frenan: %s.', v_quedan, v_frenan_nom) else '' end
                  else format('Emitidas %s notas, de la %s a la %s, por %s.', v_n, v_primero, v_ult, public._conta_gestoria_euros(v_cent / 100.0)) || case when v_quedan > 0 then format(' Quedan sin número %s que frenan: %s.', v_quedan, v_frenan_nom) else '' end end);
end $$;


-- (la firma, los permisos y los privilegios de conta_notas_emitir no cambian)

create or replace function public.conta_cobro_candado(p_company uuid, p_mes text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cq jsonb; v_out jsonb := '[]'::jsonb; v_r record; v_avisado bigint; v_gc bigint; v_n_gc int; v_ok boolean; v_motivo text; v_dia_aviso text;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'El candado del cargo lo lee solo el servidor.' using errcode = '42501'; end if;
  -- CUO2 · Lo aprobado manda: una nota cuyo cliente tiene cuotas sin aprobar, cambiadas o con otro importe no se carga.
  select coalesce(jsonb_object_agg(q.p, q.m), '{}'::jsonb) into v_cq from (select o_party::text p, string_agg(distinct o_motivo, '; ') m from public._conta_cuota_frenan(p_company, p_mes) group by o_party) q;
  for v_r in
    select r.id, r.numero, coalesce(r.cobrar_cent, r.total_cent) cent, r.party_id, r.cargo_el
      from public.conta_recibo r
     where r.company_id = p_company and r.mes = p_mes and r.numero is not null and r.estado = 'preparado' and r.anulada_motivo is null
  loop
    v_ok := true; v_motivo := null; v_avisado := null; v_gc := null;
    -- 1 · El aviso: el último que se mandó, con el importe que decía.
    select nullif(e.detalle ->> 'total_cent', '')::bigint into v_avisado
      from public.conta_recibo_evento e where e.recibo_id = v_r.id and e.tipo = 'aviso_cargo' order by e.cuando desc limit 1;
    if not exists (select 1 from public.conta_recibo_evento e where e.recibo_id = v_r.id and e.tipo = 'aviso_cargo') then
      v_ok := false; v_motivo := format('La nota %s no tiene su aviso de cargo: primero se avisa al cliente y luego se carga.', v_r.numero);
    elsif v_avisado is null then
      v_ok := false; v_motivo := format('El aviso de la nota %s no guardó el importe que decía: no se puede comprobar que se carga lo avisado.', v_r.numero);
    elsif v_avisado <> v_r.cent then
      v_ok := false; v_motivo := format('La nota %s se avisó por %s y ahora se cobraría %s: no se carga hasta que coincidan.', v_r.numero,
        public._conta_gestoria_euros(v_avisado / 100.0), public._conta_gestoria_euros(v_r.cent / 100.0));
    end if;
    -- 1b · El día: el aviso dijo «cargo el dd/mm»; si la fecha de la nota cambió después, no se carga otro día.
    if v_ok then
      select e.detalle ->> 'cargo_el' into v_dia_aviso from public.conta_recibo_evento e where e.recibo_id = v_r.id and e.tipo = 'aviso_cargo' order by e.cuando desc limit 1;
      if v_dia_aviso is not null and v_dia_aviso <> coalesce(v_r.cargo_el::text, (select m.cargo_el::text from public.conta_cobro_mes m where m.company_id = p_company and m.mes = p_mes), '') then
        v_ok := false; v_motivo := format('La nota %s se avisó con cargo el %s y ahora la fecha es otra: no se carga hasta que coincidan.', v_r.numero, v_dia_aviso);
      end if;
    end if;
    -- 2 · GoCardless, mientras su suscripción siga viva en el mes: lo que cobrará GoCardless es lo que se carga.
    if v_ok then
      select count(*), coalesce(sum(round(s.proximo_cobro_importe * 100)), 0)::bigint into v_n_gc, v_gc
        from public.conta_cobro_cliente cc
        join public.conta_gc_suscripcion s on s.company_id = cc.company_id and s.gc_cliente_id = cc.gc_cliente_id
       where cc.company_id = p_company and cc.party_id = v_r.party_id and cc.gc_cliente_id is not null
         and s.estado = 'active' and s.proximo_cobro_fecha is not null and to_char(s.proximo_cobro_fecha, 'YYYY-MM') = p_mes;
      if v_n_gc > 0 and v_gc <> v_r.cent then
        v_ok := false; v_motivo := format('La nota %s sería de %s y GoCardless tiene %s para este cliente: no se carga hasta que coincidan.', v_r.numero,
          public._conta_gestoria_euros(v_r.cent / 100.0), public._conta_gestoria_euros(v_gc / 100.0));
      elsif v_n_gc = 0 then v_gc := null; end if;
    end if;
    if v_cq ? v_r.party_id::text then
      v_ok := false; v_motivo := format('La nota %s no se carga: %s.', v_r.numero, v_cq ->> v_r.party_id::text) || coalesce(' ' || v_motivo, '');
    end if;
    v_out := v_out || jsonb_build_object('recibo_id', v_r.id, 'numero', v_r.numero, 'ok', v_ok, 'motivo', v_motivo, 'avisado_cent', v_avisado, 'gc_cent', v_gc, 'cobrar_cent', v_r.cent);
  end loop;
  return v_out;
end $$;


-- (la firma, los permisos y los privilegios de conta_cobro_candado no cambian)
