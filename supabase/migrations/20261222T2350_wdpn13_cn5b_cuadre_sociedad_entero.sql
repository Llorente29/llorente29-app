-- supabase/migrations/20261222T2350_wdpn13_cn5b_cuadre_sociedad_entero.sql
-- cambia: public.conta_erp10_cuadre_avisar · prueba: supabase/staging/sql/20261222_wdpn13_cn5b_cuadre_sociedad_entero_prueba.sql
-- cambia: public.conta_erp10_cuadre_sociedad_cerrar · prueba: supabase/staging/sql/20261222_wdpn13_cn5b_cuadre_sociedad_entero_prueba.sql
--
-- CN5b (Julio, 22/12/2026: «CEGID y SUMIED tienen que tener los mismos datos constantemente») · EL CUADRE DE CADA NOCHE DE UNA SOCIEDAD (QBO), ENTERO:
-- además de las facturas emitidas (CN5a), las recibidas, los cobros y los pagos, los demás asientos y el saldo de cada cuenta. En ERP10 solo se lee.
--
-- AÑADE:
--   1. conta_erp10_cuadre_diferencia.detalle: el concepto de un asiento que no cuadra;
--   2. conta_erp10_cuadre_sociedad_detalle: los saldos que no son iguales (consecuencia de las diferencias) y lo que espera a pasar a ERP10, con su
--      porqué. Los de la última pasada; se rehace en cada una;
--   3. el lado de Sumied, que solo lee: conta_erp10_cuadre_sociedad_recibidas, _asientos, _frenados (qué asientos no deja pasar todavía una regla
--      de la salida) y _cobros (los que Sumied conoce y no tienen asiento).
-- CAMBIA, con su respaldo: conta_erp10_cuadre_sociedad_cerrar (guarda también lo de 1 y 2; con una pasada sin saldos hace lo de siempre) y
-- conta_erp10_cuadre_avisar (el correo de la noche dice las diferencias por clases). No escribe en filas que ya existan. Nada en el camino del pedido.
--
-- Vuelta atrás: supabase/vuelta-atras/20261222T2350_wdpn13_cn5b_cuadre_sociedad_entero.down.sql

-- ── 1 · El concepto de un asiento ───────────────────────────────────────────────────────────────────────────────────────
alter table public.conta_erp10_cuadre_diferencia add column if not exists detalle text;
comment on column public.conta_erp10_cuadre_diferencia.detalle is 'CN5b · En un cobro o un asiento de una sociedad, su concepto (o por qué falta).';

-- ── 2 · Los saldos que no son iguales y lo que espera ───────────────────────────────────────────────────────────────────
create table if not exists public.conta_erp10_cuadre_sociedad_detalle (
  company_id uuid not null references public.company(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  tipo text not null check (tipo in ('saldo', 'espera')),
  ejercicio integer not null,
  orden integer not null,
  -- De un saldo, su cuenta; de lo que espera, su fecha.
  cuenta text,
  fecha date,
  que text,
  -- En céntimos. De lo que espera, su importe va en «sumied».
  sumied bigint,
  erp10 bigint,
  -- De un saldo, los asientos de los que viene; de lo que espera, por qué.
  motivo text,
  primary key (company_id, tipo, ejercicio, orden)
);
create index if not exists conta_erp10_cuadre_sociedad_detalle_cuenta on public.conta_erp10_cuadre_sociedad_detalle (account_id);
comment on table public.conta_erp10_cuadre_sociedad_detalle is
  'CN5b · De la última pasada del cuadre de una sociedad con ERP10: las cuentas cuyo saldo no es igual, con los asientos de los que viene, y lo que espera a pasar a ERP10, con su porqué. La escribe conta_erp10_cuadre_sociedad_cerrar.';
alter table public.conta_erp10_cuadre_sociedad_detalle enable row level security;
drop policy if exists conta_erp10_cuadre_sociedad_detalle_leer on public.conta_erp10_cuadre_sociedad_detalle;
create policy conta_erp10_cuadre_sociedad_detalle_leer on public.conta_erp10_cuadre_sociedad_detalle for select to authenticated using (public.belongs_to_account(account_id));
revoke all on table public.conta_erp10_cuadre_sociedad_detalle from public, anon, authenticated;
grant select on table public.conta_erp10_cuadre_sociedad_detalle to authenticated;
grant select, insert, update, delete on table public.conta_erp10_cuadre_sociedad_detalle to service_role;

-- ── 3 · El lado de Sumied ───────────────────────────────────────────────────────────────────────────────────────────────
-- Las recibidas: una por asiento validado del libro de IVA soportado; más (fueraDelLibro) los asientos traídos de ERP10 que son una recibida y no
-- están en el libro. El n.º, los importes y los tipos, los de su ficha (los de ERP10 si se trajo); sin ficha, los del asiento. Céntimos, con signo.
create or replace function public.conta_erp10_cuadre_sociedad_recibidas(p_company uuid, p_desde date, p_hasta date)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with e as materialized (
    select j.id, j.entry_date, j.document_date, j.document_ref, j.validated_at,
           case when j.external_number ~ '^[0-9]{1,9}$' then j.external_number::integer end as doc, j.external_series,
           coalesce(nullif(j.external_year, '')::integer, extract(year from j.entry_date)::integer) as anio, j.external_number is not null as traido
      from public.journal_entry j
     where j.company_id = p_company and j.entry_date between p_desde and p_hasta and j.status = 'validado' and j.reverses_entry_id is null
  ), iva as materialized (
    select l.entry_id, t.rate, sum(case when l.debit - l.credit < 0 then -abs(coalesce(l.tax_base, 0)) else coalesce(l.tax_base, 0) end) as base,
           sum(case when coalesce(t.treatment, 'taxed') = 'taxed' and coalesce(t.rate, 1) <> 0 then l.debit - l.credit else 0 end) as cuota
      from public.journal_line l join e on e.id = l.entry_id left join public.tax_rate t on t.id = l.tax_rate_id
     where l.company_id = p_company and l.vat_book = 'received'
     group by l.entry_id, t.rate
  ), tramos as (
    select entry_id, sum(base + cuota) as suma,
           jsonb_agg(jsonb_build_object('base', round(base * 100)::bigint, 'tipo', coalesce(rate, 0), 'cuota', round(cuota * 100)::bigint)) as ts
      from iva group by entry_id
  ), ficha as (
    select distinct on (i.journal_entry_id) i.journal_entry_id as entry_id, i.id, i.invoice_number, i.invoice_date, i.grand_total, i.withholding_amount,
           coalesce(nullif(btrim(i.issuer_tax_id), ''), s.tax_id) as nif,
           (select jsonb_agg(jsonb_build_object('base', round(x.base * 100)::bigint, 'tipo', x.vat_pct, 'cuota', round(x.vat_amount * 100)::bigint))
              from public.supplier_invoice_tax x where x.supplier_invoice_id = i.id) as ts
      from public.supplier_invoice i left join public.supplier s on s.id = i.supplier_id
     where i.company_id = p_company and i.journal_entry_id is not null and i.discarded_at is null
     order by i.journal_entry_id, i.created_at
  ), libro as (
    select jsonb_build_object(
             'factura', coalesce(nullif(btrim(f.invoice_number), ''), lb.numero, e.document_ref, ''),
             'ejercicio', case when e.doc is not null then e.anio when v.id is not null then v.erp10_ejercicio::integer end,
             'serie', case when e.doc is not null then e.external_series when v.id is not null then v.erp10_serie end,
             'documento', case when e.doc is not null then e.doc when v.id is not null then v.erp10_documento end,
             'fecha', e.entry_date, 'fechaFactura', coalesce(f.invoice_date, e.document_date, e.entry_date), 'nif', coalesce(f.nif, lb.nif, ''),
             'tramos', coalesce(f.ts, t.ts), 'retencion', round(coalesce(f.withholding_amount, lb.retencion, 0) * 100)::bigint,
             'total', round(coalesce(f.grand_total, t.suma - coalesce(lb.retencion, 0)) * 100)::bigint,
             'facturaId', f.id, 'asientoId', e.id, 'origen', case when e.traido then 'erp10' else 'sumied' end,
             'emitidaEn', case when not e.traido then e.validated_at end, 'entroEn', case when v.id is not null then v.cambiado_en end) as x
      from tramos t
      join e on e.id = t.entry_id
      left join ficha f on f.entry_id = e.id
      left join lateral (select min(coalesce(b.received_number, b.number)) as numero, min(b.counterpart_tax_id) as nif, sum(coalesce(b.withholding_amount, 0)) as retencion
                           from public.vat_book_entry b where b.entry_id = e.id and b.book = 'received' and b.voided_at is null) lb on true
      left join public.conta_erp10_envio v on v.entry_id = e.id and v.company_id = p_company and v.estado = 'en_erp10' and v.erp10_documento is not null
  ), fuera as (
    select jsonb_build_object(
             'factura', '', 'ejercicio', e.anio, 'serie', e.external_series, 'documento', e.doc, 'fecha', e.entry_date, 'fechaFactura', e.entry_date, 'nif', '', 'tramos', '[]'::jsonb,
             'retencion', 0, 'total', 0, 'facturaId', null, 'asientoId', e.id, 'origen', 'erp10', 'fueraDelLibro', true, 'emitidaEn', null, 'entroEn', null) as x
      from e
     where e.doc is not null and not exists (select 1 from tramos t where t.entry_id = e.id)
       and exists (select 1 from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = e.id and a.code ~ '^4[01]')
  )
  select coalesce((select jsonb_agg(z.x) from (select x from libro union all select x from fuera) z), '[]'::jsonb)
$$;
comment on function public.conta_erp10_cuadre_sociedad_recibidas(uuid, date, date) is
  'CN5b · Las facturas recibidas de una sociedad según sus libros, para compararlas con ERP10: n.º, clave de ERP10, fechas, NIF, IVA por tipo, retención y total, en céntimos. Solo lee.';
revoke all on function public.conta_erp10_cuadre_sociedad_recibidas(uuid, date, date) from public, anon, authenticated;
grant execute on function public.conta_erp10_cuadre_sociedad_recibidas(uuid, date, date) to service_role;

-- Todos los asientos del diario (validados, y anulados con su contraasiento), con lo que dejan en cada cuenta de ERP10. La forma: AsientoSumied.
create or replace function public.conta_erp10_cuadre_sociedad_asientos(p_company uuid, p_desde date, p_hasta date)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with cuentas as materialized (
    select a.id, coalesce(x.codigo_erp10, public.conta_erp10_subcuenta(a.code, a.template_code, z.largo_subcuenta), a.code) as codigo
      from public.company_account a
      left join public.conta_erp10_salida_empresa z on z.company_id = a.company_id
      left join public.conta_erp10_subcuenta_salida x on x.company_id = a.company_id and x.company_account_id = a.id
     where a.company_id = p_company
  ), e as materialized (
    select j.* from public.journal_entry j where j.company_id = p_company and j.entry_date between p_desde and p_hasta and j.status in ('validado', 'anulado')
  ), netas as (
    select l.entry_id, c.codigo, round(sum(l.debit - l.credit) * 100)::bigint as cent
      from public.journal_line l join e on e.id = l.entry_id join cuentas c on c.id = l.company_account_id
     where l.company_id = p_company group by l.entry_id, c.codigo having sum(l.debit - l.credit) <> 0
  ), lineas as (
    select entry_id, jsonb_agg(jsonb_build_array(codigo, cent) order by codigo) as ls from netas group by entry_id
  ), facturas as (
    select entry_id, min(id::text) as id from (
      select i.entry_id, i.id from public.customer_invoice i where i.company_id = p_company and i.entry_id is not null
      union all select s.journal_entry_id, s.id from public.supplier_invoice s where s.company_id = p_company and s.journal_entry_id is not null) f group by entry_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', e.id, 'numero', concat_ws('/', e.series, e.number), 'fecha', e.entry_date, 'concepto', left(coalesce(e.concept, ''), 80),
           'claves', case when e.external_number is not null then jsonb_build_array(concat_ws('|', coalesce(nullif(e.external_year, ''), extract(year from e.entry_date)::text), coalesce(e.external_series, ''), e.external_number))
                          when v.erp10_documento is not null then jsonb_build_array(concat_ws('|', v.erp10_ejercicio, coalesce(v.erp10_serie, ''), v.erp10_documento))
                               || case when v.cobro_documento is not null then jsonb_build_array(concat_ws('|', v.erp10_ejercicio, coalesce(v.cobro_serie, ''), v.cobro_documento)) else '[]'::jsonb end
                          else '[]'::jsonb end,
           'origen', case when e.external_number is not null then 'erp10' else 'sumied' end, 'deshace', e.reverses_entry_id, 'facturaId', f.id,
           'emitidaEn', case when e.external_number is null then coalesce(e.validated_at, e.created_at) end, 'entroEn', v.cambiado_en, 'lineas', coalesce(l.ls, '[]'::jsonb))), '[]'::jsonb)
    from e
    left join lineas l on l.entry_id = e.id
    left join facturas f on f.entry_id = e.id
    left join public.conta_erp10_envio v on v.entry_id = e.id and v.company_id = p_company and v.estado = 'en_erp10'
$$;
comment on function public.conta_erp10_cuadre_sociedad_asientos(uuid, date, date) is
  'CN5b · El diario de una sociedad para compararlo con el de ERP10: cada asiento con su documento de ERP10 y lo que deja en cada cuenta, en céntimos. Solo lee.';
revoke all on function public.conta_erp10_cuadre_sociedad_asientos(uuid, date, date) from public, anon, authenticated;
grant execute on function public.conta_erp10_cuadre_sociedad_asientos(uuid, date, date) to service_role;

-- De los asientos que no están en ERP10, los que una regla de la salida todavía no deja pasar (la misma pregunta que hace la cola: el cobro que
-- espera a que cuadre su mes, X36). Lo que la regla deja pasar no sale aquí: falta de verdad.
create or replace function public.conta_erp10_cuadre_sociedad_frenados(p_company uuid, p_asientos uuid[])
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'motivo',
           case when exists (select 1 from public.conta_erp10_facturas_fuera f where f.company_id = p_company and f.encendido)
                     and (exists (select 1 from public.supplier_invoice i where i.journal_entry_id = e.id) or exists (select 1 from public.customer_invoice i where i.entry_id = e.id))
                then 'La empresa tiene puesto que sus facturas no pasen de Sumied a ERP10.'
                else 'La salida a ERP10 no lo deja pasar hasta que cuadren los cobros de ' || to_char(e.entry_date, 'MM/YYYY') || '.' end)), '[]'::jsonb)
    from public.journal_entry e
   where e.company_id = p_company and e.id = any (p_asientos) and e.status = 'validado' and e.external_number is null
     and public._conta_erp10_factura_frenada(p_company, e.id)
$$;
comment on function public.conta_erp10_cuadre_sociedad_frenados(uuid, uuid[]) is
  'CN5b · De unos asientos que no están en ERP10, los que una regla de la salida todavía no deja pasar, con su porqué. Solo lee.';
revoke all on function public.conta_erp10_cuadre_sociedad_frenados(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.conta_erp10_cuadre_sociedad_frenados(uuid, uuid[]) to service_role;

-- Los cobros que Sumied conoce (GoCardless, y los del banco que son de un cliente o del TPV) y no tienen asiento, y los asientos sin validar.
-- «falta»: con los cobros al día (conta_erp10_salida_empresa.cobros_al_dia, si existe y está encendida), el que tiene su cliente y lleva más de
-- dos días. Los demás esperan, cada uno con su porqué. Desde el 01/11/2026: hasta el 31/10 los cobros son los de ERP10.
create or replace function public.conta_erp10_cuadre_sociedad_cobros(p_company uuid, p_desde date, p_hasta date)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with z as materialized (
    select coalesce((select (to_jsonb(s) ->> 'cobros_al_dia')::boolean from public.conta_erp10_salida_empresa s where s.company_id = p_company), false) as al_dia,
           greatest(p_desde, date '2026-11-01') as desde, (now() at time zone 'Europe/Madrid')::date as hoy
  ), preparados as materialized (
    -- Los que ya pasaron por la preparación: con asiento, con nota (su asiento es otro) o esperando, con su porqué.
    select a.clave, a.fecha, a.importe, a.entry_id, a.nota, a.pendiente, a.clase,
           coalesce(substring(a.clave from '([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})'),
                    -- «cobro:<GoCardless>»: el que se cobró por el banco lo dice su incidencia.
                    (select substring(i.origen_clave from 5 for 36) from public.conta_cegid_incidencia i
                      where i.company_id = p_company and 'cobro:' || i.gc_cobro_id = a.clave and i.estado = 'mandada' and i.origen_clave like 'mov:%' limit 1)) as mov
      from public.conta_erp10_cobro_asiento a where a.company_id = p_company
  ), x as (
    select 'x36:' || p.clave as clave, case p.clase when 'tarjeta' then 'Cobro con tarjeta' when 'abono_tpv' then 'Abono del TPV' else 'Cobro' end as que, p.fecha, p.importe,
           coalesce(nullif(array_to_string(p.pendiente, ' · '), ''), 'Todavía no tiene su asiento.') as motivo, cardinality(coalesce(p.pendiente, '{}')) = 0 as listo
      from preparados p where p.entry_id is null and nullif(btrim(p.nota), '') is null
    union all
    select 'gc:' || g.clase || ':' || g.gc_id, case g.clase when 'cobro' then 'Cobro de GoCardless' else 'Devolución de GoCardless' end, g.fecha, g.importe,
           coalesce(nullif(array_to_string(g.pendiente, ' · '), ''), 'Todavía no tiene su asiento.'), cardinality(coalesce(g.pendiente, '{}')) = 0
      from public.conta_gc_asiento g where g.company_id = p_company and g.entry_id is null and nullif(btrim(g.nota), '') is null
    union all
    select 'gc:cobro:' || c.gc_id, 'Cobro de GoCardless', c.fecha, c.importe, null, true
      from public.conta_gc_cobro c
     where c.company_id = p_company and c.estado in ('paid_out', 'charged_back')
       and not exists (select 1 from public.conta_gc_asiento g where g.company_id = p_company and g.gc_id = c.gc_id)
    union all
    -- Del banco: «otra» sin cliente no es un cobro de un cliente (una devolución de una compra, un abono suelto).
    select 'mov:' || b.movement_id, case b.via when 'tarjeta' then 'Abono del TPV' else 'Cobro por banco' end, b.fecha, b.importe,
           case when b.estado in ('sin_cliente', 'por_confirmar') then 'Falta saber de qué cliente es.' end, b.estado not in ('sin_cliente', 'por_confirmar')
      from public.conta_banco_cobro b
     where b.company_id = p_company and not coalesce(b.decidido_ninguno, false) and not (b.via = 'otra' and b.estado = 'sin_cliente')
       and not exists (select 1 from preparados p where p.mov = b.movement_id::text)
       and not exists (select 1 from public.bank_match m where m.movement_id = b.movement_id and m.status = 'vivo')
    union all
    select 'propuesto:' || j.id, 'Asiento sin validar: ' || left(coalesce(j.concept, ''), 80), j.entry_date,
           (select sum(l.debit) from public.journal_line l where l.entry_id = j.id), 'Su asiento está en Sumied sin validar.', false
      from public.journal_entry j
     where j.company_id = p_company and j.status = 'propuesto' and j.entry_date between p_desde and p_hasta
       -- El de una emitida ya se dice en las emitidas; el de un cobro preparado tiene su fila arriba solo si no tiene asiento.
       and not exists (select 1 from public.customer_invoice i where i.entry_id = j.id and i.status <> 'borrador')
  )
  select coalesce(jsonb_agg(jsonb_build_object('clave', x.clave, 'que', x.que, 'fecha', x.fecha, 'importe', round(coalesce(x.importe, 0) * 100)::bigint,
                                               'motivo', case when x.listo and z.al_dia then 'Tiene todo lo que hace falta y no tiene su asiento.'
                                                              when x.listo then 'Los cobros pasan a ERP10 cuando cuadra su mes.' else x.motivo end,
                                               'falta', x.listo and z.al_dia and x.fecha < z.hoy - 2) order by x.fecha, x.clave), '[]'::jsonb)
    from x, z where x.fecha between z.desde and p_hasta
$$;
comment on function public.conta_erp10_cuadre_sociedad_cobros(uuid, date, date) is
  'CN5b · Los cobros de una sociedad que Sumied conoce y que todavía no tienen asiento, con su porqué, y cuáles ya tendrían que tenerlo. Solo lee.';
revoke all on function public.conta_erp10_cuadre_sociedad_cobros(uuid, date, date) from public, anon, authenticated;
grant execute on function public.conta_erp10_cuadre_sociedad_cobros(uuid, date, date) to service_role;

-- ── 4 · Cerrar la pasada, con sus saldos y lo que espera ────────────────────────────────────────────────────────────────
select public._respaldar_funcion('public.conta_erp10_cuadre_sociedad_cerrar(jsonb, jsonb)', '20261222T2350_wdpn13_cn5b_cuadre_sociedad_entero');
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
     set factura = f.x ->> 'factura', detalle = left(f.x ->> 'detalle', 200)
    from jsonb_array_elements(coalesce(p_filas, '[]'::jsonb)) f(x)
   where d.company_id = v_company and d.clave = f.x ->> 'clave' and (d.factura is distinct from f.x ->> 'factura' or d.detalle is distinct from left(f.x ->> 'detalle', 200));
  -- CN5b · Los saldos que no son iguales y lo que espera, los de esta pasada (los de los años que ha mirado).
  if p_pasada ? 'saldos' then
    delete from public.conta_erp10_cuadre_sociedad_detalle d where d.company_id = v_company and d.ejercicio in (select e::integer from jsonb_array_elements_text(p_pasada -> 'ejercicios') e);
    insert into public.conta_erp10_cuadre_sociedad_detalle (company_id, account_id, tipo, ejercicio, orden, cuenta, que, sumied, erp10, motivo)
    select c.id, c.account_id, 'saldo', (s.x ->> 'ejercicio')::integer, s.n, s.x ->> 'cuenta',
           (select min(a.name) from public.company_account a where a.company_id = c.id and a.code = s.x ->> 'cuenta'), (s.x ->> 'sumied')::bigint, (s.x ->> 'erp10')::bigint, s.x ->> 'por'
      from public.company c, jsonb_array_elements(p_pasada -> 'saldos') with ordinality s(x, n) where c.id = v_company;
    insert into public.conta_erp10_cuadre_sociedad_detalle (company_id, account_id, tipo, ejercicio, orden, fecha, que, sumied, motivo)
    select c.id, c.account_id, 'espera', (s.x ->> 'ejercicio')::integer, s.n, (s.x ->> 'fecha')::date, left(s.x ->> 'que', 200), (s.x ->> 'importe')::bigint, s.x ->> 'motivo'
      from public.company c, jsonb_array_elements(coalesce(p_pasada -> 'esperan', '[]'::jsonb)) with ordinality s(x, n) where c.id = v_company;
  end if;
  delete from public.conta_erp10_cuadre_sociedad_mes m where m.company_id = v_company and m.origen = coalesce(nullif(p_pasada ->> 'origen', ''), 'noche');
  return v;
end $$;
revoke all on function public.conta_erp10_cuadre_sociedad_cerrar(jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.conta_erp10_cuadre_sociedad_cerrar(jsonb, jsonb) to service_role;

-- ── 5 · El correo de la noche, por clases ───────────────────────────────────────────────────────────────────────────────
select public._respaldar_funcion('public.conta_erp10_cuadre_avisar(date, boolean)', '20261222T2350_wdpn13_cn5b_cuadre_sociedad_entero');
create or replace function public.conta_erp10_cuadre_avisar(p_noche date default null, p_final boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_noche date := coalesce(p_noche, (now() at time zone 'Europe/Madrid')::date);
  v_msg text := ''; v_asunto text; v_r record; v_n integer := 0; v_dif integer := 0; v_caidas integer := 0; v_id bigint;
  v_soc integer := 0; v_soc_msg text := ''; v_x record; v_que text;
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
    -- CN5b · Una sociedad: una cifra (sus diferencias), su desglose, que la suma, y sus números; arriba del todo.
    if public.conta_erp10_cuadre_es_sociedad(v_r.company_id) and v_r.estado <> 'no_se_pudo' then
      if v_r.abiertas > 0 then
        v_soc := v_soc + v_r.abiertas::integer;
        select string_agg(format('%s %s', z.n, case z.libro when 'emitida' then case when z.n = 1 then 'factura emitida' else 'facturas emitidas' end
                                                             when 'recibida' then case when z.n = 1 then 'recibida' else 'recibidas' end
                                                             when 'cobro' then case when z.n = 1 then 'cobro o pago' else 'cobros y pagos' end
                                                             else case when z.n = 1 then 'asiento más' else 'asientos más' end end), ', '
                          order by array_position(array['emitida', 'recibida', 'cobro', 'asiento'], z.libro)) into v_que
          from (select d.libro, count(*) as n from public.conta_erp10_cuadre_diferencia d
                 where d.company_id = v_r.company_id and d.resuelta_en is null and d.ejercicio = any (v_r.ejercicios) group by d.libro) z;
        v_soc_msg := v_soc_msg || format(E'• %s: %s con ERP10: %s (nuevas %s, siguen %s; resueltas esta noche %s).\n',
                                         v_r.empresa, case when v_r.abiertas = 1 then '1 diferencia' else v_r.abiertas || ' diferencias' end, v_que, v_r.nuevas, v_r.siguen, v_r.resueltas);
        for v_x in
          select z.que, count(*) as n, string_agg(z.factura, ', ' order by z.factura) filter (where z.k <= 10) as cuales
            from (select case d.libro when 'emitida' then '1 Emitidas' when 'recibida' then '2 Recibidas' when 'cobro' then '3 Cobros y pagos' else '4 Otros asientos' end
                         || case d.campo when 'solo_sumied' then ', no están en ERP10' when 'sin_asiento' then ', sin su asiento validado en Sumied'
                                         when 'solo_erp10' then ', están en ERP10 y no en Sumied' when 'distinta' then ', no coinciden'
                                         when 'sin_libro' then ', con su asiento en Sumied pero fuera del libro' else ', de ERP10, sin saber si son emitidas' end as que,
                         coalesce(d.factura, 'sin número') as factura, row_number() over (partition by d.libro, d.campo order by d.factura) as k
                    from public.conta_erp10_cuadre_diferencia d
                   where d.company_id = v_r.company_id and d.resuelta_en is null and d.ejercicio = any (v_r.ejercicios)) z
           group by z.que order by z.que
        loop
          v_soc_msg := v_soc_msg || format(E'    · %s: %s (%s%s)\n', substr(v_x.que, 3), v_x.n, v_x.cuales, case when v_x.n > 10 then format(' y %s más', v_x.n - 10) else '' end);
        end loop;
        for v_x in
          select count(*) as n, string_agg(z.cuenta, ', ' order by z.cuenta) filter (where z.k <= 10) as cuales
            from (select t.cuenta, row_number() over (order by t.cuenta) as k from (select distinct d.cuenta from public.conta_erp10_cuadre_sociedad_detalle d where d.company_id = v_r.company_id and d.tipo = 'saldo') t) z
          having count(*) > 0
        loop
          v_soc_msg := v_soc_msg || format(E'    Por eso no %s (%s%s).\n', case when v_x.n = 1 then 'es igual el saldo de 1 cuenta' else 'son iguales los saldos de ' || v_x.n || ' cuentas' end,
                                           v_x.cuales, case when v_x.n > 10 then format(' y %s más', v_x.n - 10) else '' end);
        end loop;
        for v_x in
          select d.motivo, count(*) as n from public.conta_erp10_cuadre_sociedad_detalle d
           where d.company_id = v_r.company_id and d.tipo = 'espera' group by d.motivo order by count(*) desc, d.motivo
        loop
          v_soc_msg := v_soc_msg || format(E'    Aparte, %s a pasar a ERP10 (no %s): %s\n', case when v_x.n = 1 then '1 espera' else v_x.n || ' esperan' end,
                                           case when v_x.n = 1 then 'es una diferencia' else 'son diferencias' end, v_x.motivo);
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
  -- Las de una sociedad van delante: en el asunto y en el texto.
  if v_soc > 0 then
    v_asunto := format('Cuadre con ERP10: %s de sociedades', case when v_soc = 1 then '1 diferencia' else v_soc || ' diferencias' end)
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
  'CN2a, CN5a y CN5b · Cuando ya no queda ninguna empresa por cuadrar (o en la última vuelta, p_final), UN correo con el resumen de la noche si hay diferencias o una empresa sin cuadrar: delante, las diferencias de las sociedades (facturas, cobros y asientos) con sus números, los saldos que mueven y lo que espera; de los autónomos, recuentos.';
revoke all on function public.conta_erp10_cuadre_avisar(date, boolean) from public, anon, authenticated;
grant execute on function public.conta_erp10_cuadre_avisar(date, boolean) to service_role;
