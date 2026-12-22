-- supabase/migrations/20261222T2000_wncd1m_cn5a_cuadre_sociedad.sql
-- cambia: public.conta_erp10_cuadre_avisar · prueba: supabase/staging/sql/20261222_wncd1m_cn5a_cuadre_sociedad_prueba.sql
--
-- CN5a (Julio, 22/12/2026: «se supone que es un proceso espejo») · EL CUADRE DE CADA NOCHE, TAMBIÉN PARA LAS FACTURAS EMITIDAS DE UNA SOCIEDAD
-- (QBO): factura a factura y al céntimo contra ERP10. Hasta hoy solo miraba autónomos, y nadie avisó de que faltaban 192 de diciembre.
--
-- AÑADE:
--   1. conta_erp10_cuadre_diferencia.factura: el n.º de la factura (una sociedad se busca por él, no por el documento de ERP10);
--   2. conta_erp10_cuadre_sociedad_mes: los meses de ERP10 ya leídos de una pasada a medias (la función muere a los 150 s y el año no cabe).
--      Se borran al cerrar la pasada. Solo el servicio;
--   3. conta_erp10_cuadre_es_sociedad / _sociedades_pendientes: qué sociedades se cuadran y cuáles faltan esta noche;
--   4. conta_erp10_cuadre_sociedad_emitidas: el lado de Sumied, su libro de IVA repercutido. Solo lee;
--   5. conta_erp10_cuadre_sociedad_meses / _mes_guardar / _cerrar: por dónde va la pasada, y cerrarla (con conta_erp10_cuadre_guardar, CN1);
--   6. conta_erp10_cuadre_sociedad_despertar y su cron, cada 3 minutos de 03:00 a 06:50 de Madrid.
-- CAMBIA, con su respaldo (7): conta_erp10_cuadre_avisar, el correo de la noche. Espera también a las sociedades y pone delante sus facturas,
-- con sus números. Sigue siendo UN correo por noche. No escribe en filas que ya existan. Nada en el camino del pedido.
--
-- Vuelta atrás: supabase/vuelta-atras/20261222T2000_wncd1m_cn5a_cuadre_sociedad.down.sql

-- ── 1 · El n.º de la factura ────────────────────────────────────────────────────────────────────────────────────────────
alter table public.conta_erp10_cuadre_diferencia add column if not exists factura text;
comment on column public.conta_erp10_cuadre_diferencia.factura is 'CN5a · En una sociedad, el n.º de la factura que no cuadra (una fila por factura).';

-- ── 2 · Los meses ya leídos de una pasada a medias ──────────────────────────────────────────────────────────────────────
create table if not exists public.conta_erp10_cuadre_sociedad_mes (
  company_id uuid not null references public.company(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  origen text not null check (origen in ('noche', 'ahora')),
  noche date not null,
  desde date not null,
  leido_en timestamptz not null default now(),
  -- Lo leído de ERP10 en la forma corta (TrozoErp10 de _shared/erp10CuadreSociedad.ts). Se borra al cerrar la pasada.
  trozo jsonb not null check (jsonb_typeof(trozo) = 'object'),
  primary key (company_id, origen, noche, desde)
);
create index if not exists conta_erp10_cuadre_sociedad_mes_cuenta on public.conta_erp10_cuadre_sociedad_mes (account_id);
comment on table public.conta_erp10_cuadre_sociedad_mes is
  'CN5a · Los meses de facturas de ERP10 que una pasada del cuadre de una sociedad ya ha leído. Se borran al cerrarla. Solo el servicio.';
alter table public.conta_erp10_cuadre_sociedad_mes enable row level security;
revoke all on table public.conta_erp10_cuadre_sociedad_mes from public, anon, authenticated;
grant select, insert, update, delete on table public.conta_erp10_cuadre_sociedad_mes to service_role;

-- ── 3 · Qué sociedades ──────────────────────────────────────────────────────────────────────────────────────────────────
-- Plan general dicho en su Salida a ERP10, encendida, con su código, no de pruebas, y que emite desde Sumied.
create or replace function public.conta_erp10_cuadre_es_sociedad(p_company uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.conta_erp10_salida_empresa s
      join public.conta_erp10_libro_ingresos l on l.company_id = s.company_id and l.account_id = s.account_id and l.modo = 'plan_general'
     where s.company_id = p_company and s.encendida and not coalesce(s.es_pruebas, false) and nullif(btrim(s.codigo_erp10), '') is not null
       and exists (select 1 from public.customer_invoice i where i.company_id = s.company_id and i.account_id = s.account_id
                    and i.status <> 'borrador' and coalesce(i.origin, '') <> 'traida'))
$$;
revoke all on function public.conta_erp10_cuadre_es_sociedad(uuid) from public, anon, authenticated;
grant execute on function public.conta_erp10_cuadre_es_sociedad(uuid) to service_role;

-- Las que no tienen su noche cerrada. Una caída (ERP10 no contesta) se reintenta hasta 6 veces: los meses ya leídos no se repiten.
create or replace function public.conta_erp10_cuadre_sociedades_pendientes(p_noche date default null)
returns table (company_id uuid, account_id uuid, intentos integer)
language sql
stable
security definer
set search_path = public
as $$
  select s.company_id, s.account_id, coalesce(c.intento, 0)::integer
    from public.conta_erp10_salida_empresa s
    left join public.conta_erp10_cuadre c on c.company_id = s.company_id and c.origen = 'noche'
         and c.noche = coalesce(p_noche, (now() at time zone 'Europe/Madrid')::date)
   where s.encendida and (c.id is null or (c.estado = 'no_se_pudo' and c.intento < 6))
     and public.cuenta_puede_salir(s.account_id) and public.conta_erp10_cuadre_es_sociedad(s.company_id)
   order by coalesce(c.intento, 0), s.company_id
$$;
revoke all on function public.conta_erp10_cuadre_sociedades_pendientes(date) from public, anon, authenticated;
grant execute on function public.conta_erp10_cuadre_sociedades_pendientes(date) to service_role;

-- ── 4 · El lado de Sumied ───────────────────────────────────────────────────────────────────────────────────────────────
-- Una por asiento validado del libro de IVA repercutido que es de una factura (de Sumied, o traída de ERP10), más las emitidas en Sumied que
-- no tienen su asiento validado en el libro, y (fueraDelLibro) los asientos con 477 traídos de ERP10 que no están en el libro. Importes en céntimos, con el signo de la cuota (una rectificativa, en negativo). La forma: EmitidaSumied.
create or replace function public.conta_erp10_cuadre_sociedad_emitidas(p_company uuid, p_desde date, p_hasta date)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with iva as materialized (
    select j.id, t.rate,
           sum(case when l.credit - l.debit < 0 then -abs(coalesce(l.tax_base, 0)) else coalesce(l.tax_base, 0) end) as base,
           -- Sin cuota (exenta, UE…) el libro va en el propio apunte de la venta (E8b): su importe es la base, no el IVA.
           sum(case when coalesce(t.treatment, 'taxed') = 'taxed' and coalesce(t.rate, 1) <> 0 then l.credit - l.debit else 0 end) as cuota
      from public.journal_entry j
      join public.journal_line l on l.entry_id = j.id and l.vat_book = 'issued'
      left join public.tax_rate t on t.id = l.tax_rate_id
     where j.company_id = p_company and j.entry_date between p_desde and p_hasta and j.status = 'validado' and j.reverses_entry_id is null
     group by j.id, t.rate
  ), tramos as (
    select id, sum(base + cuota) as suma,
           jsonb_agg(jsonb_build_object('base', round(base * 100)::bigint, 'tipo', coalesce(rate, 0), 'cuota', round(cuota * 100)::bigint)) as ts
      from iva group by id
  ), libro as (
    select jsonb_build_object(
             'factura', coalesce(i.number_text, j.document_ref, ''),
             'ejercicio', case when j.external_number ~ '^[0-9]{1,9}$' then coalesce(nullif(j.external_year, '')::integer, extract(year from j.entry_date)::integer)
                               when v.id is not null then v.erp10_ejercicio::integer end,
             'serie', case when j.external_number ~ '^[0-9]{1,9}$' then j.external_series when v.id is not null then v.erp10_serie end,
             'documento', case when j.external_number ~ '^[0-9]{1,9}$' then j.external_number::integer when v.id is not null then v.erp10_documento end,
             'fecha', j.entry_date, 'fechaFactura', coalesce(i.issue_date, j.document_date, j.entry_date), 'nif', coalesce(nullif(btrim(i.customer ->> 'nif'), ''), pa.tax_id, lb.nif, ''),
             'tramos', t.ts, 'retencion', round(coalesce(i.withholding_amount, lb.retencion, 0) * 100)::bigint, 'total', round(coalesce(i.total, t.suma - coalesce(lb.retencion, 0)) * 100)::bigint,
             'facturaId', i.id, 'origen', case when j.external_number is not null then 'erp10' else 'sumied' end,
             'emitidaEn', case when j.external_number is null then coalesce(i.issued_at, i.created_at) end, 'entroEn', case when v.id is not null then v.cambiado_en end) as x
      from tramos t
      join public.journal_entry j on j.id = t.id
      left join public.customer_invoice i on i.entry_id = j.id and i.company_id = p_company
      -- Sin NIF en la factura, el de la ficha del cliente: el mismo que manda la salida a ERP10 (conta_erp10_emitidas_por_salir).
      left join public.party pa on pa.id = i.party_id
      -- Un asiento traído sin ficha de factura: el NIF y la retención, los de su apunte del libro.
      left join lateral (select min(b.counterpart_tax_id) as nif, sum(coalesce(b.withholding_amount, 0)) as retencion
                           from public.vat_book_entry b where i.id is null and b.entry_id = j.id and b.book = 'issued' and b.voided_at is null) lb on true
      left join public.conta_erp10_envio v on v.entry_id = j.id and v.company_id = p_company and v.estado = 'en_erp10' and v.erp10_documento is not null
     where i.id is not null or j.external_number is not null
  ), sin_asiento as (
    select jsonb_build_object(
             'factura', coalesce(i.number_text, ''), 'ejercicio', null, 'serie', null, 'documento', null, 'fecha', i.issue_date, 'fechaFactura', i.issue_date,
             'nif', coalesce(nullif(btrim(i.customer ->> 'nif'), ''), pa.tax_id, ''), 'tramos', '[]'::jsonb, 'retencion', round(coalesce(i.withholding_amount, 0) * 100)::bigint,
             'total', round(coalesce(i.total, 0) * 100)::bigint, 'facturaId', i.id, 'origen', 'sumied', 'sinAsiento', true,
             'emitidaEn', coalesce(i.issued_at, i.created_at), 'entroEn', null) as x
      from public.customer_invoice i
      left join public.journal_entry j on j.id = i.entry_id
      left join public.party pa on pa.id = i.party_id
     where i.company_id = p_company and i.issue_date between p_desde and p_hasta and i.status <> 'borrador' and coalesce(i.origin, '') <> 'traida'
       -- Sin asiento, sin validar, anulado, o validado sin ninguna línea en el libro: ninguna emitida se queda sin contar.
       and not (j.id is not null and j.status = 'validado' and exists (select 1 from public.journal_line l where l.entry_id = j.id and l.vat_book = 'issued'))
       -- La rectificativa que solo cambia datos del cliente no lleva asiento a propósito (no cambia importes).
       and not (j.id is null and coalesce(i.correction_kind, '') = 'datos')
       and not exists (select 1 from public.conta_factura_sumied_emitida p where p.invoice_id = i.id and p.prueba)
  ), fuera as (
    -- Los asientos traídos de ERP10 con IVA repercutido (477) que no están en el libro: la factura falta en Sumied, su asiento no.
    select jsonb_build_object(
             'factura', '', 'ejercicio', coalesce(nullif(j.external_year, '')::integer, extract(year from j.entry_date)::integer), 'serie', j.external_series,
             'documento', j.external_number::integer, 'fecha', j.entry_date, 'fechaFactura', j.entry_date, 'nif', '', 'tramos', '[]'::jsonb, 'retencion', 0, 'total', 0,
             'facturaId', null, 'origen', 'erp10', 'fueraDelLibro', true, 'emitidaEn', null, 'entroEn', null) as x
      from public.journal_entry j
     where j.company_id = p_company and j.entry_date between p_desde and p_hasta and j.status = 'validado' and j.external_number ~ '^[0-9]{1,9}$'
       and exists (select 1 from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = j.id and a.code like '477%')
       and not exists (select 1 from public.journal_line l where l.entry_id = j.id and l.vat_book is not null)
  )
  select coalesce((select jsonb_agg(z.x) from (select x from libro union all select x from sin_asiento union all select x from fuera) z), '[]'::jsonb)
$$;
comment on function public.conta_erp10_cuadre_sociedad_emitidas(uuid, date, date) is
  'CN5a · Las facturas emitidas de una sociedad según sus libros, para compararlas con ERP10: n.º, clave de ERP10, fechas, NIF, IVA por tipo y total, en céntimos. Solo lee.';
revoke all on function public.conta_erp10_cuadre_sociedad_emitidas(uuid, date, date) from public, anon, authenticated;
grant execute on function public.conta_erp10_cuadre_sociedad_emitidas(uuid, date, date) to service_role;

-- ── 5 · Por dónde va la pasada, y cerrarla ──────────────────────────────────────────────────────────────────────────────
-- Los meses ya leídos de esta pasada. De paso, fuera los de otra noche; y con p_nueva (la primera llamada de «Cuadrar ahora»),
-- todos: lo que se leyó antes de pulsar no vale, porque entre medias se puede haber arreglado algo en ERP10.
create or replace function public.conta_erp10_cuadre_sociedad_meses(p_company uuid, p_origen text, p_noche date, p_nueva boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.conta_erp10_cuadre_sociedad_mes m
   where m.company_id = p_company and m.origen = p_origen and (p_nueva or m.noche <> p_noche);
  return coalesce((select jsonb_agg(m.trozo order by m.desde) from public.conta_erp10_cuadre_sociedad_mes m
                    where m.company_id = p_company and m.origen = p_origen and m.noche = p_noche), '[]'::jsonb);
end $$;
revoke all on function public.conta_erp10_cuadre_sociedad_meses(uuid, text, date, boolean) from public, anon, authenticated;
grant execute on function public.conta_erp10_cuadre_sociedad_meses(uuid, text, date, boolean) to service_role;

create or replace function public.conta_erp10_cuadre_sociedad_mes_guardar(p_company uuid, p_origen text, p_noche date, p_trozo jsonb)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.conta_erp10_cuadre_sociedad_mes as m (company_id, account_id, origen, noche, desde, leido_en, trozo)
  select c.id, c.account_id, p_origen, p_noche, (p_trozo ->> 'desde')::date, now(), p_trozo from public.company c where c.id = p_company
  on conflict (company_id, origen, noche, desde) do update set leido_en = excluded.leido_en, trozo = excluded.trozo
$$;
revoke all on function public.conta_erp10_cuadre_sociedad_mes_guardar(uuid, text, date, jsonb) from public, anon, authenticated;
grant execute on function public.conta_erp10_cuadre_sociedad_mes_guardar(uuid, text, date, jsonb) to service_role;

-- Guarda la pasada (CN1: lo que sigue conserva su «desde», lo que ya no sale se resuelve), pone el n.º de factura y borra los meses leídos.
create or replace function public.conta_erp10_cuadre_sociedad_cerrar(p_pasada jsonb, p_filas jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid := nullif(p_pasada ->> 'company_id', '')::uuid;
  v jsonb;
begin
  v := public.conta_erp10_cuadre_guardar(p_pasada, p_filas);
  update public.conta_erp10_cuadre_diferencia d
     set factura = f.x ->> 'factura'
    from jsonb_array_elements(coalesce(p_filas, '[]'::jsonb)) f(x)
   where d.company_id = v_company and d.clave = f.x ->> 'clave' and d.factura is distinct from f.x ->> 'factura';
  delete from public.conta_erp10_cuadre_sociedad_mes m where m.company_id = v_company and m.origen = coalesce(nullif(p_pasada ->> 'origen', ''), 'noche');
  return v;
end $$;
revoke all on function public.conta_erp10_cuadre_sociedad_cerrar(jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.conta_erp10_cuadre_sociedad_cerrar(jsonb, jsonb) to service_role;

-- ── 6 · Despertar y cron ────────────────────────────────────────────────────────────────────────────────────────────────
-- De 03:00 a 06:50 de Madrid (el correo de última hora, a las 06:50, lo manda conta_erp10_cuadre_despertar y dice lo que no se llegó a
-- cuadrar). Con p_ya, a cualquier hora (la primera pasada, o repetir una noche que se cayó).
create or replace function public.conta_erp10_cuadre_sociedad_despertar(p_ya boolean default false)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_secreto text;
  v_hora time := (now() at time zone 'Europe/Madrid')::time;
begin
  if not p_ya and (v_hora < time '03:00' or v_hora >= time '06:50') then return; end if;
  -- La que acaba de caer espera 20 minutos: ERP10 falla a ratos, y seis intentos seguidos caerían en el mismo rato malo (LOTE22).
  if not exists (select 1 from public.conta_erp10_cuadre_sociedades_pendientes() p
                  where p_ya or not exists (select 1 from public.conta_erp10_cuadre c where c.company_id = p.company_id and c.origen = 'noche' and c.estado = 'no_se_pudo'
                                             and c.noche = (now() at time zone 'Europe/Madrid')::date and c.terminado_en > now() - interval '20 minutes')) then return; end if;
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'cron_secret';
  if v_secreto is null then raise exception 'Falta cron_secret en el Vault: no se puede despertar a conta-erp10-cuadre-sociedad.' using errcode = '55000'; end if;
  perform net.http_post(url := public._project_url() || '/functions/v1/conta-erp10-cuadre-sociedad',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secreto), body := '{}'::jsonb, timeout_milliseconds := 150000);
end $$;
revoke all on function public.conta_erp10_cuadre_sociedad_despertar(boolean) from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') and to_regclass('vault.secrets') is not null then
    if exists (select 1 from vault.secrets where name = 'cron_secret') then
      if exists (select 1 from cron.job where jobname = 'conta-erp10-cuadre-sociedad') then perform cron.unschedule('conta-erp10-cuadre-sociedad'); end if;
      perform cron.schedule('conta-erp10-cuadre-sociedad', '1-58/3 1-5 * * *', $cron$select public.conta_erp10_cuadre_sociedad_despertar()$cron$);
    end if;
  end if;
end $$;

-- ── 7 · El correo de la noche, también con las sociedades ───────────────────────────────────────────────────────────────
select public._respaldar_funcion('public.conta_erp10_cuadre_avisar(date, boolean)', '20261222T2000_wncd1m_cn5a_cuadre_sociedad');

create or replace function public.conta_erp10_cuadre_avisar(p_noche date default null, p_final boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_noche date := coalesce(p_noche, (now() at time zone 'Europe/Madrid')::date);
  v_msg text := ''; v_asunto text; v_r record; v_n integer := 0; v_dif integer := 0; v_caidas integer := 0; v_id bigint;
  v_soc integer := 0; v_soc_msg text := ''; v_x record;
begin
  perform pg_advisory_xact_lock(hashtext('cuadre_erp10-' || v_noche::text));
  if not p_final and (exists (select 1 from public.conta_erp10_cuadre_por_cuadrar(v_noche))
     or exists (select 1 from public.conta_erp10_cuadre_sociedades_pendientes(v_noche))
     or exists (select 1 from public.conta_erp10_cuadre_reserva r where r.noche = v_noche and r.desde >= now() - interval '10 minutes')) then
    return jsonb_build_object('enviado', false, 'motivo', 'faltan empresas por cuadrar');
  end if;
  for v_r in
    select c.company_id, coalesce(co.trade_name, co.legal_name) as empresa, c.estado, c.motivo, c.ejercicios,
           (select count(*) from public.conta_erp10_cuadre_diferencia d where d.company_id = c.company_id and d.resuelta_en is null and d.ejercicio = any (c.ejercicios)) as abiertas,
           (select count(*) from public.conta_erp10_cuadre_diferencia d where d.company_id = c.company_id and d.resuelta_en is null and d.ejercicio = any (c.ejercicios) and d.gravedad = 1) as g1,
           (select count(*) from public.conta_erp10_cuadre_diferencia d where d.company_id = c.company_id and d.resuelta_en is null and d.ejercicio = any (c.ejercicios) and d.gravedad = 2) as g2,
           (select count(*) from public.conta_erp10_cuadre_diferencia d where d.company_id = c.company_id and d.resuelta_en is null and d.ejercicio = any (c.ejercicios) and d.gravedad = 3) as g3,
           (select count(*) from public.conta_erp10_cuadre_diferencia d where d.company_id = c.company_id and d.vista_desde = v_noche and d.resuelta_en is null) as nuevas,
           (select count(*) from public.conta_erp10_cuadre_diferencia d where d.company_id = c.company_id and d.vista_desde < v_noche and d.resuelta_en is null and d.ejercicio = any (c.ejercicios)) as siguen,
           (select count(*) from public.conta_erp10_cuadre_diferencia d where d.company_id = c.company_id and d.resuelta_en = v_noche) as resueltas
      from public.conta_erp10_cuadre c join public.company co on co.id = c.company_id
     where c.origen = 'noche' and c.noche = v_noche
     order by coalesce(co.trade_name, co.legal_name)
  loop
    v_n := v_n + 1;
    -- CN5a · Una sociedad: sus facturas emitidas, con sus números (una factura = una diferencia), arriba del todo.
    if public.conta_erp10_cuadre_es_sociedad(v_r.company_id) and v_r.estado <> 'no_se_pudo' then
      if v_r.abiertas > 0 then
        v_soc := v_soc + v_r.abiertas::integer;
        v_soc_msg := v_soc_msg || format(E'• %s, facturas emitidas: %s no %s con ERP10 (nuevas %s, siguen %s; resueltas esta noche %s).\n',
                                         v_r.empresa, v_r.abiertas, case when v_r.abiertas = 1 then 'cuadra' else 'cuadran' end, v_r.nuevas, v_r.siguen, v_r.resueltas);
        for v_x in
          select z.que, count(*) as n, string_agg(z.factura, ', ' order by z.factura) filter (where z.k <= 10) as cuales
            from (select case d.campo when 'solo_sumied' then '1 No están en ERP10' when 'sin_asiento' then '2 Emitidas sin su asiento validado en el libro de Sumied'
                                      when 'solo_erp10' then '3 Están en ERP10 y no en Sumied' when 'distinta' then '4 No coinciden'
                                      when 'sin_libro' then '5 Su asiento está en Sumied, pero no están en el libro de emitidas' else '6 De ERP10, sin saber si son emitidas' end as que,
                         coalesce(d.factura, 'sin número') as factura, row_number() over (partition by d.campo order by d.factura) as k
                    from public.conta_erp10_cuadre_diferencia d
                   where d.company_id = v_r.company_id and d.resuelta_en is null and d.ejercicio = any (v_r.ejercicios)) z
           group by z.que order by z.que
        loop
          v_soc_msg := v_soc_msg || format(E'    · %s: %s (%s%s)\n', substr(v_x.que, 3), v_x.n, v_x.cuales, case when v_x.n > 10 then format(' y %s más', v_x.n - 10) else '' end);
        end loop;
      end if;
      continue;
    end if;
    if v_r.estado = 'no_se_pudo' then
      v_caidas := v_caidas + 1;
      v_msg := v_msg || format(E'• %s: esta noche no se pudo cuadrar (%s).\n', v_r.empresa, v_r.motivo);
    elsif v_r.abiertas > 0 then
      v_dif := v_dif + v_r.abiertas::integer;
      v_msg := v_msg || format(E'• %s: no cuadra, %s diferencias abiertas (en trimestre presentado %s, en casillas %s, en documentos %s): nuevas %s, siguen %s, resueltas esta noche %s.\n',
                               v_r.empresa, v_r.abiertas, v_r.g1, v_r.g2, v_r.g3, v_r.nuevas, v_r.siguen, v_r.resueltas);
    end if;
  end loop;
  -- Las que no llegaron a cuadrar esta noche (última vuelta): también se dicen.
  if p_final then
    for v_r in
      select coalesce(co.trade_name, co.legal_name) as empresa
        from (select company_id from public.conta_erp10_cuadre_por_cuadrar(v_noche)
              union select s.company_id from public.conta_erp10_cuadre_sociedades_pendientes(v_noche) s
               -- La que ya cayó esta noche está arriba, con su motivo.
               where not exists (select 1 from public.conta_erp10_cuadre c where c.company_id = s.company_id and c.origen = 'noche' and c.noche = v_noche)) p
        join public.company co on co.id = p.company_id order by coalesce(co.trade_name, co.legal_name)
    loop
      v_n := v_n + 1; v_caidas := v_caidas + 1;
      v_msg := v_msg || format(E'• %s: esta noche no se llegó a cuadrar.\n', v_r.empresa);
    end loop;
  end if;
  if v_dif = 0 and v_caidas = 0 and v_soc = 0 then
    return jsonb_build_object('enviado', false, 'motivo', 'todo cuadra', 'empresas', v_n, 'con_diferencias', 0, 'no_se_pudo', 0, 'facturas_sociedad', 0);
  end if;
  v_asunto := case when v_caidas > 0 and v_dif > 0 then format('Cuadre con ERP10: %s diferencias y %s empresas sin cuadrar', v_dif, v_caidas)
                   when v_dif > 0 then format('Cuadre con ERP10: %s diferencias abiertas', v_dif)
                   else format('Cuadre con ERP10: %s empresas no se han podido cuadrar', v_caidas) end;
  -- CN5a · Las facturas de una sociedad van delante: en el asunto y en el texto.
  if v_soc > 0 then
    v_asunto := format('Cuadre con ERP10: %s de sociedades no %s', case when v_soc = 1 then '1 factura emitida' else v_soc || ' facturas emitidas' end, case when v_soc = 1 then 'cuadra' else 'cuadran' end)
      || case when v_dif > 0 then format(' · %s diferencias de autónomos', v_dif) else '' end
      || case when v_caidas > 0 then format(' · %s empresas sin cuadrar', v_caidas) else '' end;
  end if;
  v_id := public.encolar_alerta('cuadre_erp10', v_asunto,
            'Cuadre nocturno Sumied ↔ ERP10 del ' || to_char(v_noche, 'DD/MM/YYYY') || E':\n' || v_soc_msg || v_msg
            || E'\nEl detalle, documento a documento, está en la pantalla «Cuadre con ERP10» (Contabilidad › Libros › Cierre). Sin diferencias no hay correo; una noche que no se pudo cuadrar también avisa.',
            'cuadre_erp10-' || to_char(v_noche, 'YYYY-MM-DD'), interval '20 hours', null, null, null, 'critico');
  return jsonb_build_object('enviado', v_id is not null, 'motivo', case when v_id is null then 'ya avisado esta noche' else 'avisado' end,
                            'empresas', v_n, 'con_diferencias', v_dif, 'no_se_pudo', v_caidas, 'facturas_sociedad', v_soc);
end;
$$;
comment on function public.conta_erp10_cuadre_avisar(date, boolean) is
  'CN2a y CN5a · Cuando ya no queda ninguna empresa por cuadrar (o en la última vuelta, p_final), UN correo con el resumen de la noche si hay diferencias o una empresa sin cuadrar: delante, las facturas emitidas de las sociedades con sus números; de los autónomos, recuentos.';
revoke all on function public.conta_erp10_cuadre_avisar(date, boolean) from public, anon, authenticated;
grant execute on function public.conta_erp10_cuadre_avisar(date, boolean) to service_role;
