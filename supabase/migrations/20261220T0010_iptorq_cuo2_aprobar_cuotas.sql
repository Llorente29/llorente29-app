-- supabase/migrations/20261220T0010_iptorq_cuo2_aprobar_cuotas.sql
-- cambia: public.conta_notas_emitir, public.conta_cobro_candado · prueba: supabase/staging/sql/20261220_iptorq_cuo2_aprobar_cuotas_prueba.sql
--
-- CUO2 · Aprobar las cuotas del mes con candado (Julio, 19/12: «una vez aprobados los importes y conceptos, solo se puedan modificar por su
-- persona autorizada»). Hasta la pausa manda GoCardless: solo se aprueba si TODAS las cuotas del mes cuadran con él; desde la pausa manda lo aprobado.
--   · AÑADE conta_cobro_aprobador (quién puede aprobar, por empresa; solo un administrador lo pone o quita), conta_cuota_aprobacion (cada
--     aprobación, con su huella: línea, cliente, concepto, base, importe y lo de GoCardless) y conta_cuota_cambio_tras_aprobar (cada cambio de
--     una cuota aprobada, con antes y después).
--   · AÑADE los disparadores BEFORE de conta_linea y conta_tarifa: tocar importe, concepto, fechas o servicio de una cuota aprobada de un
--     mes que aún no ha pasado solo lo hace quien tiene el permiso (42501 si no). Quien lo tiene, puede, y la cuota pasa a «Cambiada tras
--     aprobar» hasta que se vuelva a aprobar. Las tandas y el servidor (sin persona) también la marcan, con su motivo si traen
--     set_config('conta.cuota_tanda', motivo, true). El registro de cambios de siempre (conta_gestoria_cambio) sigue apuntando todo.
--   · CAMBIA conta_notas_emitir y conta_cobro_candado (misma firma; con respaldo): una nota no se numera ni se carga si su cliente tiene cuotas sin
--     aprobar, cambiadas tras aprobar o con otro importe que el aprobado. SOLO rige en las empresas con alguna persona que aprueba: una empresa
--     sin aprobadores se comporta exactamente como hasta ahora.
-- No cambia ninguna fila al aplicarse. Vuelta atrás: supabase/vuelta-atras/20261220T0010_iptorq_cuo2_aprobar_cuotas.down.sql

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
  huella             jsonb not null,
  total_cent         bigint not null,
  n                  integer not null,
  estado             text not null default 'vigente' check (estado in ('vigente', 'sustituida'))
);
create unique index if not exists conta_cuota_aprobacion_vigente on public.conta_cuota_aprobacion (company_id, mes) where estado = 'vigente';
comment on table public.conta_cuota_aprobacion is
  'CUO2 · Una aprobación de las cuotas de un mes: la huella es cada cuota como se aprobó (linea_id, party_id, servicio_id, cliente, concepto, base_cent, importe_cent, propio, periodo, gc_suscripcion_id, gc_importe_cent). Una por empresa y mes vigente; al aprobar de nuevo, la anterior pasa a «sustituida».';

create table if not exists public.conta_cuota_cambio_tras_aprobar (
  id            uuid primary key default gen_random_uuid(),
  account_id    uuid not null references public.accounts(id) on delete cascade,
  company_id    uuid not null references public.company(id) on delete cascade,
  mes           text not null,
  aprobacion_id uuid not null references public.conta_cuota_aprobacion(id) on delete cascade,
  linea_id      uuid not null,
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
  'CUO2 · Cada cambio de una cuota ya aprobada (por una persona con permiso, una tanda o el servidor): antes, después, quién y por qué. Mientras no esté resuelta (al volver a aprobar), la cuota figura «Cambiada tras aprobar» y su nota no se numera ni se carga.';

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
create or replace function public._conta_cuota_es_aprobador(p_company uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and exists (select 1 from public.conta_cobro_aprobador a where a.company_id = p_company and a.user_id = auth.uid())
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

-- El precio entero de la línea ese mes (sin dividir entre 12 lo anual): importe propio, tarifa del cliente o tarifa general. NULL si no hay (o es por uso).
create or replace function public._conta_cuota_precio(p_linea public.conta_linea, p_mes text)
returns numeric language plpgsql stable security definer set search_path = public as $$
declare t public.conta_tarifa; v_mes date := to_date(p_mes || '-01', 'YYYY-MM-DD');
begin
  if p_linea.periodo = 'unidad' then return null; end if;
  if p_linea.importe_propio is not null then return p_linea.importe_propio; end if;
  select * into t from public.conta_tarifa x
   where x.company_id = p_linea.company_id and x.servicio_id = p_linea.servicio_id and x.party_id = p_linea.party_id
     and x.desde <= v_mes and (x.hasta is null or x.hasta >= v_mes) order by x.desde desc limit 1;
  if t.id is null then
    select * into t from public.conta_tarifa x
     where x.company_id = p_linea.company_id and x.servicio_id = p_linea.servicio_id and x.party_id is null
       and x.desde <= v_mes and (x.hasta is null or x.hasta >= v_mes) order by x.desde desc limit 1;
  end if;
  if t.id is null or t.periodo = 'unidad' then return null; end if;
  return t.importe;
end $$;
revoke all on function public._conta_cuota_precio(public.conta_linea, text) from public, anon, authenticated;
grant execute on function public._conta_cuota_precio(public.conta_linea, text) to service_role;

create or replace function public._conta_cuota_euros(p_cent bigint)
returns text language sql immutable as $$
  select regexp_replace(replace(to_char(p_cent / 100.0, 'FM999999999990.00'), '.', ','), '(\d)(?=(\d{3})+,)', '\1.', 'g') || ' €'
$$;

-- ── 3 · Las cuotas del mes, tal como se aprobarían ─────────────────────────
-- Recomputa en el servidor con la misma vara que «Igualar a GoCardless» (CUO1): base + IVA − retención de la ficha, al céntimo, frente a lo que GoCardless
-- cobrará ese mes. Devuelve las líneas (la huella) y los problemas que impiden aprobar. Si la empresa no usa GoCardless, no compara con nadie.
-- Una cuota cuya suscripción está pausada por Sumied (C4) no se compara con GoCardless: desde la pausa manda lo aprobado.
create or replace function public._conta_cuota_huella(p_company uuid, p_mes text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_cuenta uuid; v_f jsonb; v_emp jsonb; v_con_iva boolean; v_iva numeric; v_ret numeric; v_l public.conta_linea; v_precio numeric;
  v_base bigint; v_imp bigint; v_cliente text; v_serv text; v_conc text; v_lineas jsonb := '[]'::jsonb; v_pro jsonb := '[]'::jsonb;
  v_total bigint := 0; v_n int := 0; v_gc_uso boolean; v_s public.conta_gc_suscripcion; v_vistas text[] := '{}'; v_pausada boolean;
  v_var boolean; v_gc_ent bigint;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  v_gc_uso := exists (select 1 from public.conta_cobro_gocardless g where g.company_id = p_company);
  v_f := public._conta_fiscal_del_cobro(v_cuenta);
  select e into v_emp from jsonb_array_elements(coalesce(v_f->'empresas', '[]'::jsonb)) e where (e->>'company_id')::uuid = p_company;
  v_con_iva := coalesce((v_emp->>'precios_con_iva')::boolean, true);
  v_iva := case when v_con_iva then 0 else coalesce((v_emp->>'iva_pct')::numeric, 21) end;
  for v_l in
    select * from public.conta_linea l
     where l.company_id = p_company and l.account_id = v_cuenta and l.tipo = 'cuota' and public._conta_cuota_viva(l.desde, l.hasta, l.baja_el, p_mes)
     order by l.id
  loop
    select name into v_cliente from public.party where id = v_l.party_id and account_id = v_cuenta;
    select nombre into v_serv from public.conta_servicio where id = v_l.servicio_id and account_id = v_cuenta;
    v_conc := coalesce(v_serv, 'Servicio') || coalesce(' · ' || nullif(btrim(coalesce(v_l.detalle, '')), ''), '') || coalesce(' · ' || nullif(btrim(coalesce(v_l.empleado_nombre, '')), ''), '');
    v_var := v_l.periodo = 'unidad' or v_l.empleado_nombre is not null;
    v_precio := public._conta_cuota_precio(v_l, p_mes);
    v_ret := case when v_con_iva or coalesce((v_emp->>'retiene_por_cliente')::boolean, false) is not true
                       or exists (select 1 from jsonb_array_elements_text(coalesce(v_f->'servicios_sin_retencion', '[]'::jsonb)) z where z = v_l.servicio_id::text) then 0
                  else coalesce((select (r->>'pct')::numeric from jsonb_array_elements(coalesce(v_f->'retienen', '[]'::jsonb)) r where (r->>'party_id')::uuid = v_l.party_id limit 1), 0) end;
    v_base := 0; v_imp := 0; v_gc_ent := null;
    if v_precio is null then
      if not v_var then
        v_pro := v_pro || jsonb_build_object('linea_id', v_l.id, 'cliente', v_cliente, 'concepto', v_conc, 'motivo', 'no tiene precio (ni propio ni de tarifa)');
      end if;
    else
      v_base := round(v_precio * 100);
      v_imp := v_base + round(v_base * v_iva / 100) - round(v_base * v_ret / 100);
    end if;
    if v_gc_uso and not v_var and v_precio is not null then
      if v_l.suscripcion_gc_id is null then
        if v_l.periodo = 'mes' then
          v_pro := v_pro || jsonb_build_object('linea_id', v_l.id, 'cliente', v_cliente, 'concepto', v_conc, 'motivo', 'no está atada a ninguna suscripción de GoCardless');
        end if;
      else
        select * into v_s from public.conta_gc_suscripcion s where s.company_id = p_company and s.account_id = v_cuenta and s.gc_id = v_l.suscripcion_gc_id;
        v_vistas := v_vistas || v_l.suscripcion_gc_id;
        if v_s.gc_id is null then
          v_pro := v_pro || jsonb_build_object('linea_id', v_l.id, 'cliente', v_cliente, 'concepto', v_conc, 'motivo', 'su suscripción no está en GoCardless');
        elsif v_s.estado = 'active' and v_s.proximo_cobro_fecha is not null and to_char(v_s.proximo_cobro_fecha, 'YYYY-MM') = p_mes and v_s.proximo_cobro_importe is not null then
          v_gc_ent := round(v_s.proximo_cobro_importe * 100);
          if v_gc_ent <> v_imp then
            v_pro := v_pro || jsonb_build_object('linea_id', v_l.id, 'cliente', v_cliente, 'concepto', v_conc,
              'motivo', format('Sumied cobraría %s y GoCardless %s', public._conta_cuota_euros(v_imp), public._conta_cuota_euros(v_gc_ent)));
          end if;
        else
          v_pausada := (select p.accion from public.conta_cobro_pausa p where p.company_id = p_company and p.gc_suscripcion_id = v_l.suscripcion_gc_id
                         and p.entorno = 'real' and p.estado = 'hecha' order by p.creado_at desc limit 1) = 'pausar';
          if not coalesce(v_pausada, false) and v_l.periodo = 'mes' then
            v_pro := v_pro || jsonb_build_object('linea_id', v_l.id, 'cliente', v_cliente, 'concepto', v_conc,
              'motivo', format('GoCardless no la cobra en %s (suscripción %s%s)', p_mes, coalesce(v_s.estado, '—'), coalesce(', próximo cobro ' || v_s.proximo_cobro_fecha::text, '')));
          end if;
        end if;
      end if;
    end if;
    v_lineas := v_lineas || jsonb_build_object('linea_id', v_l.id, 'party_id', v_l.party_id, 'servicio_id', v_l.servicio_id, 'cliente', v_cliente, 'concepto', v_conc,
      'base_cent', v_base, 'importe_cent', v_imp, 'propio', v_l.importe_propio is not null, 'periodo', v_l.periodo, 'variable', v_var,
      'gc_suscripcion_id', v_l.suscripcion_gc_id, 'gc_importe_cent', v_gc_ent);
    v_n := v_n + 1; v_total := v_total + v_imp;
  end loop;
  -- Lo que GoCardless cobra ese mes y ninguna cuota tiene atado.
  if v_gc_uso then
    for v_s in select * from public.conta_gc_suscripcion s where s.company_id = p_company and s.account_id = v_cuenta and s.estado = 'active'
                  and s.proximo_cobro_fecha is not null and to_char(s.proximo_cobro_fecha, 'YYYY-MM') = p_mes and s.proximo_cobro_importe is not null
                  and not (s.gc_id = any (v_vistas)) order by s.gc_id
    loop
      v_pro := v_pro || jsonb_build_object('linea_id', null, 'cliente', coalesce((select c.nombre from public.conta_gc_cliente c where c.company_id = p_company and c.gc_id = v_s.gc_cliente_id), v_s.gc_cliente_id),
        'concepto', v_s.nombre, 'motivo', format('GoCardless cobra %s y no hay cuota en Sumied', public._conta_cuota_euros(round(v_s.proximo_cobro_importe * 100)::bigint)));
    end loop;
  end if;
  return jsonb_build_object('lineas', v_lineas, 'problemas', v_pro, 'n', v_n, 'total_cent', v_total);
end $$;
revoke all on function public._conta_cuota_huella(uuid, text) from public, anon, authenticated;
grant execute on function public._conta_cuota_huella(uuid, text) to service_role;

-- La pantalla: lo que se aprobaría, lo ya aprobado y el estado de cada cuota.
create or replace function public.conta_cuota_aprobar_vista(p_company uuid, p_mes text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid; v_h jsonb; v_a public.conta_cuota_aprobacion; v_est jsonb := '{}'::jsonb; v_x record; v_nombres jsonb;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not (coalesce(auth.role(), '') = 'service_role' or (public.belongs_to_account(v_cuenta) and public._acc_empresa_ok(p_company))) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if p_mes is null or p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes tiene que ser AAAA-MM.' using errcode = '22023'; end if;
  v_h := public._conta_cuota_huella(p_company, p_mes);
  select * into v_a from public.conta_cuota_aprobacion where company_id = p_company and mes = p_mes and estado = 'vigente';
  if v_a.id is not null then
    for v_x in select (e->>'linea_id')::uuid id,
                      exists (select 1 from public.conta_cuota_cambio_tras_aprobar c where c.aprobacion_id = v_a.id and c.linea_id = (e->>'linea_id')::uuid and c.resuelta_at is null) cambiada
                 from jsonb_array_elements(v_a.huella) e
    loop v_est := v_est || jsonb_build_object(v_x.id::text, case when v_x.cambiada then 'cambiada' else 'aprobada' end); end loop;
    for v_x in select (e->>'linea_id')::uuid id from jsonb_array_elements(v_h->'lineas') e where not (v_a.huella @> jsonb_build_array(jsonb_build_object('linea_id', (e->>'linea_id')::uuid)))
    loop v_est := v_est || jsonb_build_object(v_x.id::text, 'sin_aprobar'); end loop;
  end if;
  select coalesce(jsonb_agg(coalesce(up.display_name, 'Persona') order by up.display_name), '[]'::jsonb) into v_nombres
    from public.conta_cobro_aprobador ap left join public.user_profiles up on up.user_id = ap.user_id and up.account_id = v_cuenta and up.active
   where ap.company_id = p_company;
  return jsonb_build_object('mes', p_mes, 'n', v_h->'n', 'total_cent', v_h->'total_cent', 'problemas', v_h->'problemas',
    'aprobable', jsonb_array_length(v_h->'problemas') = 0 and (v_h->>'n')::int > 0,
    'hay_aprobadores', jsonb_array_length(v_nombres) > 0, 'soy_aprobador', public._conta_cuota_es_aprobador(p_company), 'aprobadores', v_nombres,
    'aprobacion', case when v_a.id is null then null else jsonb_build_object('id', v_a.id, 'aprobada_at', v_a.aprobada_at, 'por', v_a.aprobada_por_name, 'n', v_a.n, 'total_cent', v_a.total_cent) end,
    'estados', v_est,
    'cambiadas', (select count(*) from public.conta_cuota_cambio_tras_aprobar c where v_a.id is not null and c.aprobacion_id = v_a.id and c.resuelta_at is null));
end $$;
revoke all on function public.conta_cuota_aprobar_vista(uuid, text) from public, anon;
grant execute on function public.conta_cuota_aprobar_vista(uuid, text) to authenticated, service_role;

-- Aprobar. Exige el permiso, recomputa en el servidor y solo aprueba si n y total son lo que la persona confirmó y todo cuadra.
create or replace function public.conta_cuota_aprobar(p_company uuid, p_mes text, p_n integer, p_total_cent bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_h jsonb; v_quien text; v_id uuid; v_nombres text; v_k int; v_lista text; v_mes_txt text;
begin
  v_cuenta := public._conta_gestoria_puede(p_company);
  if not public._conta_cuota_es_aprobador(p_company) then
    raise exception 'No tienes el permiso «Aprobar cuotas» en esta empresa. Pídeselo a un administrador (Ajustes › Cobros › Personas que aprueban cuotas).' using errcode = '42501';
  end if;
  if p_mes is null or p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes tiene que ser AAAA-MM.' using errcode = '22023'; end if;
  if p_mes < public._conta_cuota_mes_hoy() then raise exception 'Ese mes ya ha pasado: no se aprueba.' using errcode = 'P0001'; end if;
  v_mes_txt := public._conta_cobro_mes_texto(p_mes);
  perform pg_advisory_xact_lock(hashtextextended('cobro:' || p_company::text || ':' || p_mes, 0));
  v_h := public._conta_cuota_huella(p_company, p_mes);
  v_k := jsonb_array_length(v_h->'problemas');
  if v_k > 0 then
    select string_agg(coalesce(s.x->>'cliente', '—') || ' (' || coalesce(s.x->>'concepto', '') || '): ' || (s.x->>'motivo'), '; ') into v_lista
      from (select x from jsonb_array_elements(v_h->'problemas') x limit 5) s;
    raise exception 'No se aprueban las cuotas de %: % no cuadra%. % %', v_mes_txt, v_k, case when v_k = 1 then '' else 'n' end, v_lista, case when v_k > 5 then ' …y ' || (v_k - 5) || ' más.' else '' end using errcode = 'P0001';
  end if;
  if (v_h->>'n')::int = 0 then raise exception 'No hay cuotas vivas en %.', v_mes_txt using errcode = 'P0001'; end if;
  if (v_h->>'n')::int <> p_n or (v_h->>'total_cent')::bigint <> p_total_cent then
    raise exception 'Lo que confirmaste ya no es lo que hay: ahora son % cuotas por %. Vuelve a abrir la pantalla.', v_h->>'n', public._conta_cuota_euros((v_h->>'total_cent')::bigint) using errcode = 'P0001';
  end if;
  v_quien := coalesce(public.conta_nombre_actor(), 'Sumied');
  update public.conta_cuota_aprobacion set estado = 'sustituida' where company_id = p_company and mes = p_mes and estado = 'vigente';
  update public.conta_cuota_cambio_tras_aprobar set resuelta_at = now() where company_id = p_company and mes = p_mes and resuelta_at is null;
  insert into public.conta_cuota_aprobacion (account_id, company_id, mes, aprobada_por, aprobada_por_name, huella, total_cent, n)
  values (v_cuenta, p_company, p_mes, auth.uid(), v_quien, v_h->'lineas', (v_h->>'total_cent')::bigint, (v_h->>'n')::int) returning id into v_id;
  select string_agg(coalesce(up.display_name, 'una persona'), ', ' order by up.display_name) into v_nombres
    from public.conta_cobro_aprobador ap left join public.user_profiles up on up.user_id = ap.user_id and up.account_id = v_cuenta and up.active where ap.company_id = p_company;
  return jsonb_build_object('id', v_id, 'n', (v_h->>'n')::int, 'total_cent', (v_h->>'total_cent')::bigint,
    'frase', format('Aprobadas %s cuotas de %s: %s. Solo pueden cambiarlas: %s.', v_h->>'n', v_mes_txt, public._conta_cuota_euros((v_h->>'total_cent')::bigint), coalesce(v_nombres, v_quien)));
end $$;
revoke all on function public.conta_cuota_aprobar(uuid, text, integer, bigint) from public, anon;
grant execute on function public.conta_cuota_aprobar(uuid, text, integer, bigint) to authenticated;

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
  if (select count(*) from public.conta_cobro_aprobador where company_id = p_company) = 1
     and exists (select 1 from public.conta_cuota_aprobacion a where a.company_id = p_company and a.estado = 'vigente' and a.mes >= public._conta_cuota_mes_hoy()) then
    raise exception 'Es la única persona que aprueba y hay cuotas aprobadas de este mes o de los siguientes: añade a otra antes de quitarla.' using errcode = 'P0001';
  end if;
  select display_name into v_nombre from public.user_profiles where user_id = p_user and account_id = v_cuenta;
  delete from public.conta_cobro_aprobador where company_id = p_company and user_id = p_user;
  return jsonb_build_object('frase', format('%s ya no puede aprobar cuotas.', coalesce(v_nombre, 'La persona')));
end $$;
revoke all on function public.conta_cobro_aprobador_quitar(uuid, uuid) from public, anon;
grant execute on function public.conta_cobro_aprobador_quitar(uuid, uuid) to authenticated;

-- ── 5 · El candado: nadie cambia una cuota aprobada sin el permiso ─────────
create or replace function public._conta_cuota_candado_linea()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_old public.conta_linea; v_new public.conta_linea; v_company uuid; v_a public.conta_cuota_aprobacion; v_uid uuid := auth.uid();
  v_origen text; v_motivo text; v_quien text; v_toca boolean;
begin
  if tg_op in ('UPDATE', 'DELETE') then v_old := old; end if;
  if tg_op in ('INSERT', 'UPDATE') then v_new := new; end if;
  v_company := coalesce(v_new.company_id, v_old.company_id);
  if tg_op = 'UPDATE' and
     jsonb_build_object('i', v_old.importe_propio, 'd', v_old.detalle, 'a', v_old.desde, 'h', v_old.hasta, 's', v_old.servicio_id, 'p', v_old.periodo, 'e', v_old.empleado_nombre,
                        't', v_old.tipo, 'b', v_old.baja_el, 'c', v_old.party_id, 'g', v_old.suscripcion_gc_id, 'm', v_old.company_id)
     = jsonb_build_object('i', v_new.importe_propio, 'd', v_new.detalle, 'a', v_new.desde, 'h', v_new.hasta, 's', v_new.servicio_id, 'p', v_new.periodo, 'e', v_new.empleado_nombre,
                        't', v_new.tipo, 'b', v_new.baja_el, 'c', v_new.party_id, 'g', v_new.suscripcion_gc_id, 'm', v_new.company_id) then
    return new;
  end if;
  for v_a in select * from public.conta_cuota_aprobacion a where a.company_id = v_company and a.estado = 'vigente' and a.mes >= public._conta_cuota_mes_hoy() loop
    v_toca := (v_old.id is not null and v_a.huella @> jsonb_build_array(jsonb_build_object('linea_id', v_old.id)))
           or (v_new.id is not null and v_new.tipo = 'cuota' and public._conta_cuota_viva(v_new.desde, v_new.hasta, v_new.baja_el, v_a.mes));
    continue when not v_toca;
    if v_uid is not null then
      if not public._conta_cuota_es_aprobador(v_company) then
        raise exception 'Cuota aprobada: solo la cambia quien tiene permiso para aprobar cuotas.' using errcode = '42501';
      end if;
      v_origen := 'persona'; v_quien := public.conta_nombre_actor();
    else
      v_motivo := nullif(current_setting('conta.cuota_tanda', true), '');
      v_origen := case when v_motivo is null then 'servidor' else 'tanda' end;
      v_quien := coalesce(v_new.updated_by_name, v_old.updated_by_name, 'Sumied');
    end if;
    insert into public.conta_cuota_cambio_tras_aprobar (account_id, company_id, mes, aprobacion_id, linea_id, origen, motivo, antes, despues, quien, quien_name)
    values (v_a.account_id, v_company, v_a.mes, v_a.id, coalesce(v_old.id, v_new.id), v_origen, v_motivo,
            case when v_old.id is null then null else to_jsonb(v_old) end, case when v_new.id is null then null else to_jsonb(v_new) end, v_uid, v_quien);
  end loop;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
revoke all on function public._conta_cuota_candado_linea() from public, anon, authenticated;

create or replace function public._conta_cuota_candado_tarifa()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_old public.conta_tarifa; v_new public.conta_tarifa; v_company uuid; v_a public.conta_cuota_aprobacion; v_uid uuid := auth.uid(); v_e jsonb;
  v_origen text; v_motivo text; v_quien text; v_ini date; v_vale boolean; v_chequeado boolean;
begin
  if tg_op in ('UPDATE', 'DELETE') then v_old := old; end if;
  if tg_op in ('INSERT', 'UPDATE') then v_new := new; end if;
  v_company := coalesce(v_new.company_id, v_old.company_id);
  if tg_op = 'UPDATE' and
     jsonb_build_object('i', v_old.importe, 'p', v_old.periodo, 'd', v_old.desde, 'h', v_old.hasta, 's', v_old.servicio_id, 'c', v_old.party_id, 'm', v_old.company_id)
     = jsonb_build_object('i', v_new.importe, 'p', v_new.periodo, 'd', v_new.desde, 'h', v_new.hasta, 's', v_new.servicio_id, 'c', v_new.party_id, 'm', v_new.company_id) then
    return new;
  end if;
  for v_a in select * from public.conta_cuota_aprobacion a where a.company_id = v_company and a.estado = 'vigente' and a.mes >= public._conta_cuota_mes_hoy() loop
    v_ini := to_date(v_a.mes || '-01', 'YYYY-MM-DD');
    v_vale := (v_old.id is not null and v_old.desde <= v_ini and (v_old.hasta is null or v_old.hasta >= v_ini))
           or (v_new.id is not null and v_new.desde <= v_ini and (v_new.hasta is null or v_new.hasta >= v_ini));
    continue when not v_vale;
    v_chequeado := false;
    for v_e in
      select e from jsonb_array_elements(v_a.huella) e
       where coalesce((e->>'propio')::boolean, false) = false
         and ((v_old.id is not null and (e->>'servicio_id')::uuid = v_old.servicio_id and (v_old.party_id is null or (e->>'party_id')::uuid = v_old.party_id))
           or (v_new.id is not null and (e->>'servicio_id')::uuid = v_new.servicio_id and (v_new.party_id is null or (e->>'party_id')::uuid = v_new.party_id)))
    loop
      if not v_chequeado then
        v_chequeado := true;
        if v_uid is not null then
          if not public._conta_cuota_es_aprobador(v_company) then
            raise exception 'Cuota aprobada: solo la cambia quien tiene permiso para aprobar cuotas.' using errcode = '42501';
          end if;
          v_origen := 'persona'; v_quien := public.conta_nombre_actor();
        else
          v_motivo := nullif(current_setting('conta.cuota_tanda', true), '');
          v_origen := case when v_motivo is null then 'servidor' else 'tanda' end;
          v_quien := coalesce(v_new.created_by_name, v_old.created_by_name, 'Sumied');
        end if;
      end if;
      insert into public.conta_cuota_cambio_tras_aprobar (account_id, company_id, mes, aprobacion_id, linea_id, origen, motivo, antes, despues, quien, quien_name)
      values (v_a.account_id, v_company, v_a.mes, v_a.id, (v_e->>'linea_id')::uuid, v_origen, coalesce(v_motivo, 'cambio de tarifa'),
              case when v_old.id is null then null else to_jsonb(v_old) end, case when v_new.id is null then null else to_jsonb(v_new) end, v_uid, v_quien);
    end loop;
  end loop;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
revoke all on function public._conta_cuota_candado_tarifa() from public, anon, authenticated;

drop trigger if exists conta_linea_candado on public.conta_linea;
create trigger conta_linea_candado before insert or update or delete on public.conta_linea for each row execute function public._conta_cuota_candado_linea();
drop trigger if exists conta_tarifa_candado on public.conta_tarifa;
create trigger conta_tarifa_candado before insert or update or delete on public.conta_tarifa for each row execute function public._conta_cuota_candado_tarifa();

-- ── 6 · Qué clientes frenan por sus cuotas (lo usan emitir y el candado del cargo) ──
-- Solo rige en una empresa con alguna persona que aprueba. Una fila por cliente y motivo.
create or replace function public._conta_cuota_frenan(p_company uuid, p_mes text)
returns table (o_party uuid, o_motivo text) language plpgsql stable security definer set search_path = public as $$
declare v_a public.conta_cuota_aprobacion; v_e jsonb; v_l public.conta_linea; v_p numeric;
begin
  if not exists (select 1 from public.conta_cobro_aprobador ap where ap.company_id = p_company) then return; end if;
  select * into v_a from public.conta_cuota_aprobacion a where a.company_id = p_company and a.mes = p_mes and a.estado = 'vigente';
  if v_a.id is null then
    return query select distinct l.party_id, format('las cuotas de %s no están aprobadas', public._conta_cobro_mes_texto(p_mes))
                   from public.conta_linea l where l.company_id = p_company and l.tipo = 'cuota' and public._conta_cuota_viva(l.desde, l.hasta, l.baja_el, p_mes);
    return;
  end if;
  for v_e in select e from jsonb_array_elements(v_a.huella) e loop
    select * into v_l from public.conta_linea where id = (v_e->>'linea_id')::uuid;
    if v_l.id is null or v_l.tipo <> 'cuota' or not public._conta_cuota_viva(v_l.desde, v_l.hasta, v_l.baja_el, p_mes) then
      o_party := (v_e->>'party_id')::uuid; o_motivo := 'una cuota aprobada ya no existe o ya no está viva: hay que volver a aprobar'; return next; continue;
    end if;
    v_p := public._conta_cuota_precio(v_l, p_mes);
    if coalesce(round(v_p * 100), 0) <> (v_e->>'base_cent')::bigint then
      o_party := v_l.party_id; o_motivo := format('una cuota ya no tiene el importe aprobado (%s): hay que volver a aprobar', coalesce(v_e->>'concepto', '—')); return next;
    elsif exists (select 1 from public.conta_cuota_cambio_tras_aprobar c where c.aprobacion_id = v_a.id and c.linea_id = v_l.id and c.resuelta_at is null) then
      o_party := v_l.party_id; o_motivo := format('una cuota se cambió después de aprobarla (%s): hay que volver a aprobar', coalesce(v_e->>'concepto', '—')); return next;
    end if;
  end loop;
  for v_l in select * from public.conta_linea l where l.company_id = p_company and l.tipo = 'cuota' and public._conta_cuota_viva(l.desde, l.hasta, l.baja_el, p_mes)
                and not (v_a.huella @> jsonb_build_array(jsonb_build_object('linea_id', l.id)))
  loop
    o_party := v_l.party_id; o_motivo := 'tiene una cuota nueva sin aprobar'; return next;
  end loop;
  return;
end $$;
revoke all on function public._conta_cuota_frenan(uuid, text) from public, anon, authenticated;
grant execute on function public._conta_cuota_frenan(uuid, text) to service_role;

-- ── 7 · Emitir y cargar piden lo aprobado (con respaldo de las dos funciones) ──
select public._respaldar_funcion('public.conta_notas_emitir(uuid,text,text,uuid[],bigint)', '20261220T0010_iptorq_cuo2_aprobar_cuotas');
select public._respaldar_funcion('public.conta_cobro_candado(uuid,text)', '20261220T0010_iptorq_cuo2_aprobar_cuotas');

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
