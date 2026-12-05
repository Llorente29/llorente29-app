-- supabase/staging/sql/20261210_a31_devuelto_despues_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261210T0300 y la 0310 (A31), con \i dentro de la transacción y ROLLBACK: staging no cambia.
-- Con un cobro inventado de la cuenta D (la Asesoría de Prueba Oeste, con su plan contable), cobrado en noviembre, facturado, y devuelto el 04/12 (el mes siguiente):
--   1. El disparador: el día de la devolución sin evento (hoy), con evento (el suyo), una lectura sin evento no lo borra,
--      y si vuelve a estar cobrado lo pierde. La 0310 pone el día de la última copia cobrada.
--   2. Lo cobrado del mes con cómo estaba al cerrarse (_conta_gc_cobrado_al): en noviembre cuenta; en diciembre no. La
--      relación del mes lo usa.
--   3. El plan de GoCardless: el cobro sigue en noviembre (sin «Falta el día de la devolución»); la devolución sale el
--      04/12, 430 del cliente al debe y 57200002 al haber.
--   4. «Preparar» diciembre: el asiento de la devolución y la factura vuelve a «Por cobrar» (cobro en negativo atado a
--      ese asiento); noviembre no cambia.
--   5. La vuelta atrás: todo como estaba.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA A31: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
-- Staging tiene el plan de la A20p, pero no la tabla de la A20o (medido el 05/12): la de la A20o, aquí dentro, como en
-- producción.
create table if not exists public.conta_gc_devolucion (
  company_id uuid not null references public.company(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  gc_id text not null,
  fecha date not null,
  payout_gc_id text,
  origen text not null,
  creado_en timestamptz not null default now(),
  primary key (company_id, gc_id)
);
\i supabase/migrations/20261210T0300_a31_devuelto_despues.sql

-- El cobro inventado, cobrado en noviembre y facturado (cuenta D de las semillas: su empresa con plan y su administrador).
create temp table _a31 on commit drop as
select 'c01d0000-0000-4000-8000-00000000000d'::uuid a,
       (select id from public.company where id = 'c01d0000-0000-4000-8000-0000000000d2' and account_id = 'c01d0000-0000-4000-8000-00000000000d') e;
do $$
declare v_a uuid := (select a from _a31); v_e uuid := (select e from _a31);
begin
  if v_e is null then raise exception 'PRUEBA A31: falta la empresa de la cuenta D.'; end if;
  -- Su ejercicio de 2026, si no lo tiene (el asiento de la devolución es del 04/12/2026).
  if not exists (select 1 from public.fiscal_year where company_id = v_e and date '2026-12-04' between starts_on and ends_on) then
    insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on, status)
    values (v_a, v_e, '2026', '2026-01-01', '2026-12-31', 'open');
  end if;
  insert into public.party (id, account_id, name, created_by_name) values ('a3100000-0000-4000-8000-0000000000b1', v_a, 'Cliente Inventado A31, S.L.', 'prueba A31');
  insert into public.conta_gc_cliente (company_id, gc_id, account_id, nombre, party_id) values (v_e, 'CU00A31PRUEBA', v_a, 'Cliente Inventado A31, S.L.', 'a3100000-0000-4000-8000-0000000000b1');
  insert into public.conta_gc_mandato (company_id, gc_id, account_id, gc_cliente_id) values (v_e, 'MD00A31PRUEBA', v_a, 'CU00A31PRUEBA');
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente, forma_cobro)
  values (v_e, 'a3100000-0000-4000-8000-0000000000b1', v_a, 9931, 'gocardless')
  on conflict (company_id, party_id) do update set codigo_cliente = 9931;
  insert into public.customer_invoice (id, account_id, company_id, status, doc_type, origin, series_code, fiscal_year, number, number_text,
                                       issue_date, party_id, base, tax, total, created_by_name)
  values ('a3100000-0000-4000-8000-0000000000c1', v_a, v_e, 'emitida', 'factura', 'traida', 'A31', 2026, 9931, '2026/1/9931', '2026-11-30',
          'a3100000-0000-4000-8000-0000000000b1', 50, 10.5, 60.5, 'prueba A31');
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, mandato_gc_id, estado, fecha, importe, moneda, payout_gc_id)
  values (v_e, 'PM00A31PRUEBA', v_a, 'MD00A31PRUEBA', 'paid_out', '2026-11-04', 60.5, 'EUR', 'PO00A31PRUEBA');
  insert into public.conta_gc_cobro_factura (company_id, gc_id, invoice_id, account_id)
  values (v_e, 'PM00A31PRUEBA', 'a3100000-0000-4000-8000-0000000000c1', v_a);
  insert into public.customer_invoice_payment (account_id, company_id, invoice_id, paid_on, amount, method, note, created_by_name)
  values (v_a, v_e, 'a3100000-0000-4000-8000-0000000000c1', '2026-11-04', 60.5, 'GoCardless', 'GoCardless PM00A31PRUEBA', 'prueba A31');
end $$;

-- 1 · El disparador y la 0310.
do $$
declare v_e uuid := (select e from _a31); v_d date; v_hoy date := (now() at time zone 'Europe/Madrid')::date;
begin
  if (select devuelto_el from public.conta_gc_cobro where company_id = v_e and gc_id = 'PM00A31PRUEBA') is not null then
    raise exception 'PRUEBA A31 · 1: un cobro cobrado no lleva día de devolución.'; end if;
  update public.conta_gc_cobro set estado = 'charged_back', payout_gc_id = null where company_id = v_e and gc_id = 'PM00A31PRUEBA';
  select devuelto_el into v_d from public.conta_gc_cobro where company_id = v_e and gc_id = 'PM00A31PRUEBA';
  if v_d is distinct from v_hoy then raise exception 'PRUEBA A31 · 1: sin evento, el día es el de hoy (%), no %.', v_hoy, v_d; end if;
  update public.conta_gc_cobro set devuelto_el = '2026-12-04' where company_id = v_e and gc_id = 'PM00A31PRUEBA';
  update public.conta_gc_cobro set devuelto_el = null, motivo = 'leído otra vez' where company_id = v_e and gc_id = 'PM00A31PRUEBA';
  select devuelto_el into v_d from public.conta_gc_cobro where company_id = v_e and gc_id = 'PM00A31PRUEBA';
  if v_d is distinct from date '2026-12-04' then raise exception 'PRUEBA A31 · 1: el día del evento se pierde (%).', v_d; end if;
  update public.conta_gc_cobro set estado = 'paid_out' where company_id = v_e and gc_id = 'PM00A31PRUEBA';
  if (select devuelto_el from public.conta_gc_cobro where company_id = v_e and gc_id = 'PM00A31PRUEBA') is not null then
    raise exception 'PRUEBA A31 · 1: vuelto a cobrar, sigue con día de devolución.'; end if;
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, estado, fecha, importe, moneda)
  values (v_e, 'PM00A31FALLIDO', (select a from _a31), 'failed', '2026-11-04', 10, 'EUR');
  if (select devuelto_el from public.conta_gc_cobro where company_id = v_e and gc_id = 'PM00A31FALLIDO') is not null then
    raise exception 'PRUEBA A31 · 1: un cobro que nunca se cobró no lleva día de devolución.'; end if;
  delete from public.conta_gc_cobro where company_id = v_e and gc_id = 'PM00A31FALLIDO';
  -- La 0310: con una copia cobrada del 04/12 (03:19 UTC) y el cobro devuelto sin día.
  alter table public.conta_gc_cobro disable trigger a31_conta_gc_cobro_devuelto_el;
  update public.conta_gc_cobro set estado = 'charged_back', devuelto_el = null where company_id = v_e and gc_id = 'PM00A31PRUEBA';
  alter table public.conta_gc_cobro enable trigger a31_conta_gc_cobro_devuelto_el;
  insert into public.conta_gc_copia (id, account_id, company_id, tomada_at, por, clientes, mandatos, suscripciones, cobros, huella)
  values ('a3100000-0000-4000-8000-0000000000d1', (select a from _a31), v_e, '2026-12-04 03:19:11+00', 'cada_noche', 0, 0, 0, 1, 'prueba A31');
  insert into public.conta_gc_copia_fila (copia_id, account_id, tipo, gc_id, datos)
  values ('a3100000-0000-4000-8000-0000000000d1', (select a from _a31), 'cobro', 'PM00A31PRUEBA', '{"estado": "paid_out"}');
end $$;
\i supabase/migrations/20261210T0310_a31_devuelto_despues_datos.sql
do $$
declare v_e uuid := (select e from _a31);
begin
  if (select devuelto_el from public.conta_gc_cobro where company_id = (select e from _a31) and gc_id = 'PM00A31PRUEBA') is distinct from date '2026-12-04' then
    raise exception 'PRUEBA A31 · 1: la 0310 no pone el día de la última copia cobrada (04/12).'; end if;
  raise notice 'PRUEBA A31 · 1: el día de la devolución, guardado (sin evento, con evento, sin borrar, la 0310). OK';
end $$;

-- 2 · Lo cobrado del mes, con cómo estaba al cerrarse.
do $$ begin
  if not public._conta_gc_cobrado_al('charged_back', '2026-12-04', '2026-12-01') then raise exception 'PRUEBA A31 · 2: en noviembre estaba cobrado.'; end if;
  if public._conta_gc_cobrado_al('charged_back', '2026-12-04', '2027-01-01') then raise exception 'PRUEBA A31 · 2: en diciembre ya no.'; end if;
  if public._conta_gc_cobrado_al('failed', null, '2026-12-01') then raise exception 'PRUEBA A31 · 2: un fallido sin cobrar no cuenta.'; end if;
  if not public._conta_gc_cobrado_al('paid_out', null, '2026-12-01') then raise exception 'PRUEBA A31 · 2: un cobrado cuenta.'; end if;
  if strpos((select prosrc from pg_proc where oid = 'public.conta_qbo_relacion_del_mes(uuid,date)'::regprocedure),
            'public._conta_gc_cobrado_al(g.estado, g.devuelto_el, v_fin)') = 0 then
    raise exception 'PRUEBA A31 · 2: la relación del mes no cuenta con cómo estaba al cerrarse.'; end if;
  raise notice 'PRUEBA A31 · 2: cobrado al cerrar el mes, y la relación lo usa. OK';
end $$;

-- 3 · El plan: el cobro en noviembre, la devolución el 04/12.
do $$
declare v_e uuid := (select e from _a31); v_x record; v_n int;
begin
  select count(*) into v_n from public._conta_gc_asientos_plan(v_e, '2026-11-01') p where p.gc_id = 'PM00A31PRUEBA' and p.clase = 'cobro';
  if v_n <> 1 then raise exception 'PRUEBA A31 · 3: el cobro no está en noviembre (%).', v_n; end if;
  select count(*) into v_n from public._conta_gc_asientos_plan(v_e, '2026-11-01') p where p.gc_id = 'PM00A31PRUEBA' and p.clase = 'devolucion';
  if v_n <> 0 then raise exception 'PRUEBA A31 · 3: la devolución sale en noviembre.'; end if;
  select * into v_x from public._conta_gc_asientos_plan(v_e, '2026-12-01') p where p.gc_id = 'PM00A31PRUEBA' and p.clase = 'devolucion';
  if v_x.fecha is distinct from date '2026-12-04' or v_x.importe <> 60.5 or cardinality(v_x.pendiente) > 0 then
    raise exception 'PRUEBA A31 · 3: la devolución de diciembre no es la del 04/12 por 60,50 (%, %, %).', v_x.fecha, v_x.importe, v_x.pendiente; end if;
  if (v_x.lineas->0->>'cuenta') !~ '^430.*9931$' or (v_x.lineas->0->>'debe')::numeric <> 60.5
     or (v_x.lineas->1->>'cuenta') <> '57200002' or (v_x.lineas->1->>'haber')::numeric <> 60.5 then
    raise exception 'PRUEBA A31 · 3: la devolución no va 430 al debe y 57200002 al haber: %', v_x.lineas; end if;
  if v_x.concepto not like 'Devuelto 2026/1/9931-%' then raise exception 'PRUEBA A31 · 3: el concepto no dice su factura: %', v_x.concepto; end if;
  raise notice 'PRUEBA A31 · 3: el cobro sigue en noviembre y la devolución sale el 04/12 (430 / 57200002). OK';
end $$;

-- 4 · «Preparar» diciembre, como el administrador de la cuenta D.
select set_config('request.jwt.claims', '{"sub": "c01d0000-0000-4000-8000-0000000000d1", "role": "authenticated"}', true);
do $$
declare v_e uuid := (select e from _a31); v_r jsonb; v_entry uuid; v_cobrado numeric;
begin
  v_r := public.conta_gc_asientos_preparar(v_e, '2026-12-01', 'Prueba A31');
  select entry_id into v_entry from public.conta_gc_asiento where company_id = v_e and clase = 'devolucion' and gc_id = 'PM00A31PRUEBA';
  if v_entry is null then raise exception 'PRUEBA A31 · 4: la devolución no tiene su asiento: % · %', v_r,
    (select pendiente from public.conta_gc_asiento where company_id = v_e and clase = 'devolucion' and gc_id = 'PM00A31PRUEBA'); end if;
  if not exists (select 1 from public.customer_invoice_payment p where p.invoice_id = 'a3100000-0000-4000-8000-0000000000c1'
                  and p.amount = -60.5 and p.entry_id = v_entry and p.paid_on = '2026-12-04' and p.note = 'GoCardless PM00A31PRUEBA · devuelto') then
    raise exception 'PRUEBA A31 · 4: la factura no vuelve a «Por cobrar» con el cobro en negativo del asiento.'; end if;
  select sum(amount) into v_cobrado from public.customer_invoice_payment where invoice_id = 'a3100000-0000-4000-8000-0000000000c1';
  if v_cobrado <> 0 then raise exception 'PRUEBA A31 · 4: la factura queda con % cobrado.', v_cobrado; end if;
  if (select count(*) from public.customer_invoice_payment where invoice_id = 'a3100000-0000-4000-8000-0000000000c1' and note = 'GoCardless PM00A31PRUEBA') <> 1 then
    raise exception 'PRUEBA A31 · 4: el cobro de noviembre en la factura ha cambiado.'; end if;
  -- Otra vez: no escribe nada dos veces.
  v_r := public.conta_gc_asientos_preparar(v_e, '2026-12-01', 'Prueba A31');
  if (select count(*) from public.customer_invoice_payment where invoice_id = 'a3100000-0000-4000-8000-0000000000c1') <> 2 then
    raise exception 'PRUEBA A31 · 4: preparar otra vez escribe otro cobro.'; end if;
  if exists (select 1 from public.conta_gc_asiento where company_id = v_e and gc_id = 'PM00A31PRUEBA' and fecha < '2026-12-01') then
    raise exception 'PRUEBA A31 · 4: preparar diciembre ha escrito en noviembre.'; end if;
  raise notice 'PRUEBA A31 · 4: la devolución con su asiento y la factura en «Por cobrar»; noviembre, quieto. OK';
end $$;
select set_config('request.jwt.claims', '', true);

-- 5 · La vuelta atrás.
\i supabase/vuelta-atras/20261210T0310_a31_devuelto_despues_datos.down.sql
\i supabase/vuelta-atras/20261210T0300_a31_devuelto_despues.down.sql
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_gc_cobro' and column_name = 'devuelto_el') then
    raise exception 'PRUEBA A31 · 5: la columna sigue.'; end if;
  if to_regprocedure('public._conta_gc_cobrado_al(text,date,date)') is not null then raise exception 'PRUEBA A31 · 5: la función nueva sigue.'; end if;
  if strpos((select prosrc from pg_proc where oid = 'public.conta_qbo_relacion_del_mes(uuid,date)'::regprocedure), '_conta_gc_cobrado_al') > 0
     or strpos((select prosrc from pg_proc where oid = 'public._conta_gc_asientos_plan(uuid,date)'::regprocedure), 'devuelto_el') > 0
     or strpos((select prosrc from pg_proc where oid = 'public.conta_gc_asientos_preparar(uuid,date,text)'::regprocedure), 'devuelto_el') > 0 then
    raise exception 'PRUEBA A31 · 5: alguna función sigue con la A31.'; end if;
  raise notice 'PRUEBA A31 · 5: la vuelta atrás lo deja como estaba. OK';
end $$;
rollback;
