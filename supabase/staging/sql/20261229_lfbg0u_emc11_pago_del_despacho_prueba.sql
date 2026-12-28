-- supabase/staging/sql/20261229_lfbg0u_emc11_pago_del_despacho_prueba.sql
--
-- EMC11 · El pago de la factura del despacho consta en los libros de su cliente autónomo: exacto, sin pisar a nadie y de ida y vuelta. Todo inventado, en ROLLBACK.
-- sin usuario: son funciones solo del servicio (las llama el cron), sin permiso para la app.
begin;
alter table public.customer_invoice disable trigger user;
do $$
declare
  a uuid := gen_random_uuid(); em uuid := gen_random_uuid(); c uuid := gen_random_uuid(); p uuid := gen_random_uuid(); p2 uuid := gen_random_uuid(); f uuid[] := '{}'; s uuid[] := '{}'; k int; r jsonb; g public.conta_estimacion_grupo; j uuid; cli uuid; ban uuid; x text;
  n constant int := 15;
  -- 1 un recibo · 2 dos cobros en días distintos · 3 sin cobrar entera · 4 devuelta y sin cobrar · 5 devuelta y pagada después · 6 cargos de GoCardless, sin cobro apuntado
  -- 7 traída de Cegid, cobrada en su asiento · 8 ya tiene su pago puesto por una persona · 9 cobrada antes del 01/10 · 10 traída, cobrada dos veces
  -- 11 devuelta y cobrada otra vez el mismo día · 12 en dos recibos, devuelto el primero (por su referencia) y vuelto a cobrar · 13 traída con un recibo fallido enlazado · 14 con un enlace de pago, por Bizum
  -- 15 traída, apuntada en Cegid el 03/11 y cobrada por recibo el 20/10
  dia constant date[] := array['2026-11-04', '2026-11-20', null, null, '2026-11-24', '2026-11-05', '2026-11-03', '2026-11-30', null, null, '2026-11-10', '2026-11-25', '2026-11-03', '2026-11-05', '2026-10-20'];
  medio constant text[] := array['Domiciliación', 'Transferencia', null, null, 'Transferencia', 'Domiciliación', null, 'Bizum', null, null, 'Domiciliación', 'Domiciliación', null, 'Bizum', 'Domiciliación'];
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  insert into public.accounts (id, name, slug) values (a, 'Despacho inventado', 'emc11-' || left(a::text, 8));
  insert into public.company (id, account_id, legal_name, tax_id, is_active) values (em, a, 'Gestoría Inventada SL', 'B99999997', true), (c, a, 'Autónomo Inventado', 'B00000101', true);
  insert into public.party (id, account_id, name) values (p, a, 'Autónomo Inventado');
  insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on) select a, q, '2026', '2026-01-01', '2026-12-31' from unnest(array[em, c]) q where not exists (select 1 from public.fiscal_year y where y.company_id = q and '2026-12-01' between y.starts_on and y.ends_on);
  foreach x in array array['43000001', '57200001'] loop
    insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source, status)
    select a, em, 'pymes', x, case when x ~ '^572' then left(x, 3) else left(x, 4) end, 'Cuenta inventada', 'own', 'manual', 'activa' where not exists (select 1 from public.company_account y where y.company_id = em and y.code = x);
  end loop;
  select id into cli from public.company_account where company_id = em and code = '43000001';
  select id into ban from public.company_account where company_id = em and code = '57200001';
  for k in 1..n loop
    f := f || gen_random_uuid(); s := s || gen_random_uuid();
    insert into public.customer_invoice (id, account_id, company_id, party_id, status, series_code, fiscal_year, number, number_text, issue_date, customer, base, tax, withholding_amount, total, origin)
    values (f[k], a, em, p, 'emitida', '1', 2026, 9200 + k, '2026/1/' || (9200 + k), '2026-11-30', '{"nif":"B00000101"}', 100, 21, 0, 121, case when k in (7, 10, 13, 15) then 'traida' else 'a_mano' end);
    insert into public.supplier_invoice (id, account_id, company_id, status, invoice_number, invoice_date, issuer_name, issuer_tax_id, tax_base_total, tax_total, grand_total, doc_kind)
    values (s[k], a, c, 'aprobada', '2026/1/' || (9200 + k), '2026-11-30', 'Gestoría Inventada SL', 'B99999997', 100, 21, 121, 'invoice');
    insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, grupo, numero) values (a, c, 'recibida', s[k], '16', k);
    insert into public.conta_emitida_a_cliente (emitida_id, recibida_id, account_id, company_id, estado) values (f[k], s[k], a, c, 'nueva');
  end loop;
  insert into public.customer_invoice_payment (account_id, company_id, invoice_id, paid_on, amount, method) values
    (a, em, f[1], '2026-11-04', 121, 'GoCardless'), (a, em, f[2], '2026-11-04', 72.60, 'GoCardless'), (a, em, f[2], '2026-11-20', 48.40, 'Banco'), (a, em, f[3], '2026-11-04', 60, 'Banco'),
    (a, em, f[4], '2026-11-04', 121, 'GoCardless'), (a, em, f[4], '2026-11-10', -121, 'GoCardless'),
    (a, em, f[5], '2026-11-04', 121, 'GoCardless'), (a, em, f[5], '2026-11-10', -121, 'GoCardless'), (a, em, f[5], '2026-11-24', 121, 'Banco'),
    (a, em, f[8], '2026-11-04', 121, 'GoCardless'), (a, em, f[9], '2026-09-30', 121, 'Banco'),
    (a, em, f[11], '2026-11-04', 121, 'GoCardless'), (a, em, f[11], '2026-11-10', -121, 'GoCardless'), (a, em, f[11], '2026-11-10', 121, 'GoCardless'), (a, em, f[14], '2026-11-05', 121, 'bizum');
  insert into public.customer_invoice_payment (account_id, company_id, invoice_id, paid_on, amount, method, note) values
    (a, em, f[12], '2026-11-04', 60.5, 'GoCardless', 'GoCardless PMINVA'), (a, em, f[12], '2026-11-15', 60.5, 'GoCardless', 'GoCardless PMINVB'), (a, em, f[12], '2026-11-20', -60.5, 'GoCardless', 'GoCardless PMINVA · devuelto'), (a, em, f[12], '2026-11-25', 60.5, 'GoCardless', 'GoCardless PMINVC');
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, estado, fecha, importe, moneda) values (em, 'PMINV1', a, 'paid_out', '2026-11-05', 100, 'EUR'), (em, 'PMINV2', a, 'confirmed', '2026-11-05', 21, 'EUR'), (em, 'PMINV3', a, 'failed', '2026-11-01', 121, 'EUR');
  insert into public.conta_gc_cobro_factura (company_id, account_id, gc_id, invoice_id) values (em, a, 'PMINV1', f[6]), (em, a, 'PMINV2', f[6]), (em, a, 'PMINV3', f[13]);
  -- La 15 es de otro cliente, con su recibo.
  insert into public.party (id, account_id, name) values (p2, a, 'Otro Inventado');
  update public.customer_invoice set party_id = p2 where id = f[15];
  insert into public.conta_gc_cliente (company_id, gc_id, account_id, party_id) values (em, 'CUINV', a, p2);
  insert into public.conta_gc_mandato (company_id, gc_id, account_id, gc_cliente_id, estado) values (em, 'MDINV', a, 'CUINV', 'active');
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, mandato_gc_id, estado, fecha, importe, moneda) values (em, 'PMINV4', a, 'MDINV', 'paid_out', '2026-10-20', 121, 'EUR');
  update public.conta_estimacion_grupo set cobro_fecha = '2026-11-30', cobro_medio = 'Bizum', cobro_importe = 121 where documento_id = s[8];
  foreach k in array array[7, 10, 10, 13, 15] loop
    insert into public.journal_entry (account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, status) values (a, em, (select id from public.fiscal_year y where y.company_id = em and '2026-11-03' between y.starts_on and y.ends_on), '1', '2026-11-03', 'Cobro', 'manual', 'borrador') returning id into j;
    insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, concept, party_id) values
      (a, em, j, 1, ban, 121, 0, '2026/1/' || (9200 + k) || '-AUTONOMO INVENTADO', null), (a, em, j, 2, cli, 0, 121, '2026/1/' || (9200 + k) || '-AUTONOMO INVENTADO', case when k = 15 then p2 else p end);
    perform public._journal_entry_validar(j, 'Prueba');
  end loop;

  r := public.conta_del_despacho_pagos_poner(1000);
  if r->>'puestos' <> '10' or r->>'fallos' <> '0' then raise exception 'EMC11 · 1: la pasada: %', r; end if;
  for k in 1..n loop
    select * into g from public.conta_estimacion_grupo where documento_id = s[k];
    if g.cobro_fecha is distinct from dia[k] or g.cobro_medio is distinct from medio[k] or g.cobro_importe is distinct from (case when dia[k] is not null then 121 end) then
      raise exception 'EMC11 · 1: la % lleva % % % · %', k, g.cobro_fecha, g.cobro_medio, g.cobro_importe, g.cobro_datos; end if;
  end loop;
  if (select cobro_datos from public.conta_estimacion_grupo where documento_id = s[2]) not like 'Según el despacho: Domiciliación 04/11/2026 72,60%Transferencia 20/11/2026 48,40%' then raise exception 'EMC11 · 1: el detalle'; end if;
  if (select cobro_datos from public.conta_estimacion_grupo where documento_id = s[12]) not like '%15/11/2026%25/11/2026%' then raise exception 'EMC11 · 1: la devuelta no es la de su referencia'; end if;

  -- Otra pasada no cambia nada.
  r := public.conta_del_despacho_pagos_poner(1000);
  if r->>'puestos' <> '0' or r->>'quitados' <> '0' or r->>'de_una_persona' <> '0' then raise exception 'EMC11 · 2: la segunda pasada: %', r; end if;
  -- El despacho corrige el día del cobro: se corrige también en el cliente.
  update public.customer_invoice_payment set paid_on = '2026-11-06' where invoice_id = f[14];
  r := public.conta_del_despacho_pagos_poner(1000);
  if r->>'cambiados' <> '1' or (select cobro_fecha from public.conta_estimacion_grupo where documento_id = s[14]) <> '2026-11-06' then raise exception 'EMC11 · 2b: el día corregido: %', r; end if;
  -- Lo vacía un «Deshacer» del banco (nadie guarda la ficha): se repone. Lo guarda una persona con la pantalla abierta de antes: se repone una vez, no dos.
  update public.conta_estimacion_grupo set cobro_fecha = null, cobro_medio = null, cobro_importe = null, cobro_datos = null where documento_id = s[14];
  if public.conta_del_despacho_pagos_poner(1000)->>'puestos' <> '1' then raise exception 'EMC11 · 2c: el deshacer del banco'; end if;
  update public.conta_estimacion_grupo set cobro_fecha = null, cobro_medio = null, cobro_importe = null, cobro_datos = null, cambiado_en = clock_timestamp() where documento_id = s[14];
  if public.conta_del_despacho_pagos_poner(1000)->>'puestos' <> '1' then raise exception 'EMC11 · 2d: la pantalla abierta de antes'; end if;
  update public.conta_estimacion_grupo set cobro_fecha = null, cobro_medio = null, cobro_importe = null, cobro_datos = null, cambiado_en = clock_timestamp() where documento_id = s[14];
  r := public.conta_del_despacho_pagos_poner(1000);
  if r->>'puestos' <> '0' or r->>'de_una_persona' <> '1' then raise exception 'EMC11 · 2e: la segunda vez es de una persona: %', r; end if;
  -- El recibo devuelto quita el pago; la que quita una persona no vuelve; la que cambia el banco, tampoco se toca.
  insert into public.customer_invoice_payment (account_id, company_id, invoice_id, paid_on, amount, method) values (a, em, f[1], '2026-11-12', -121, 'GoCardless');
  update public.conta_estimacion_grupo set cobro_fecha = null, cobro_medio = null, cobro_importe = null, cobro_datos = null, cambiado_en = clock_timestamp() + interval '3 hours' where documento_id = s[2];
  update public.conta_estimacion_grupo set cobro_fecha = '2026-11-25', cobro_medio = 'Cargo en cuenta' where documento_id = s[5];
  r := public.conta_del_despacho_pagos_poner(1000);
  if r->>'puestos' <> '0' or r->>'quitados' <> '1' or r->>'de_una_persona' <> '2' then raise exception 'EMC11 · 3: %', r; end if;
  if exists (select 1 from public.conta_estimacion_grupo where documento_id in (s[1], s[2]) and cobro_fecha is not null) or (select cobro_fecha from public.conta_estimacion_grupo where documento_id = s[5]) <> '2026-11-25' then raise exception 'EMC11 · 3: lo que queda'; end if;
  -- Y si vuelve a pagar, vuelve a constar.
  insert into public.customer_invoice_payment (account_id, company_id, invoice_id, paid_on, amount, method) values (a, em, f[1], '2026-11-26', 121, 'Tarjeta');
  r := public.conta_del_despacho_pagos_poner(1000);
  if r->>'puestos' <> '1' or not exists (select 1 from public.conta_estimacion_grupo where documento_id = s[1] and cobro_fecha = '2026-11-26' and cobro_medio = 'Tarjeta') then raise exception 'EMC11 · 4: %', r; end if;
  -- Con el mes del pago cerrado, no se pone.
  insert into public.customer_invoice_payment (account_id, company_id, invoice_id, paid_on, amount, method) values (a, em, f[3], '2026-12-02', 61, 'Banco');
  insert into public.fiscal_period_lock (account_id, company_id, fiscal_year_id, month) values (a, c, (select id from public.fiscal_year y where y.company_id = c limit 1), '2026-12-01');
  if public.conta_del_despacho_pagos_poner(1000)->>'puestos' <> '0' then raise exception 'EMC11 · 5: el mes cerrado'; end if;
  if exists (select 1 from unnest(array['public._conta_emitida_como_se_cobro(uuid)', 'public._conta_del_despacho_pago_abierto(uuid,date)', 'public.conta_del_despacho_pagos_poner(integer)']) z
              where has_function_privilege('authenticated', z, 'execute') or has_function_privilege('anon', z, 'execute')) or has_table_privilege('authenticated', 'public.conta_emitida_a_cliente_pago', 'select') then raise exception 'EMC11 · 6: la app llega'; end if;
  raise notice 'PRUEBA emc11: bien.';
end $$;

-- Y la vuelta atrás quita los pagos que siguen como los dejó el pase, y no deja nada.
\i supabase/vuelta-atras/20261229T0330_lfbg0u_emc11_pago_del_despacho_en_autonomos.down.sql
do $$ begin
  if to_regprocedure('public.conta_del_despacho_pagos_poner(integer)') is not null or to_regclass('public.conta_emitida_a_cliente_pago') is not null
     or exists (select 1 from public.conta_estimacion_grupo where cobro_datos like 'Según el despacho:%' and cobro_medio is distinct from 'Cargo en cuenta') then raise exception 'EMC11: la vuelta atrás deja algo.'; end if;
end $$;
rollback;
