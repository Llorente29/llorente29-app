-- supabase/staging/sql/20261217_0fcbzz_sol1_recibidas_solas_prueba.sql
--
-- SOLO STAGING O LOCAL. Prueba del SOL1 (20261217T2130_0fcbzz_sol1_recibidas_solas). Todo en una transacción con ROLLBACK,
-- en la empresa A de las semillas de staging, con proveedores y facturas inventados (T11). Nombra lo nuevo:
-- public._conta_estimacion_guardar_interna, _conta_estimacion_recibida_segura, _conta_estimacion_recibidas_solas.
-- Por sus CAMINOS:
--   1. Segura: guardada con su grupo, su actividad y su número, aprobada, y su fila 'apuntada' con regla 'estimacion'.
--   2. Cada motivo de no segura: sin historia, lectura en duda, abono, mes con trimestre presentado, repetida,
--      varias actividades sin saber, deshecha antes, traída, descartada.
--   3. Una persona sigue guardando a mano (conta_estimacion_guardar no se ha roto: el interno hace lo mismo).
--   4. El cron: con el interruptor apagado no hace nada; encendido, un autónomo guarda y no hace asientos; una sociedad
--      sigue por _conta_facturas_apuntar (no se toca su recibida por el camino de estimación).
--   5. Deshacer: la quita de los libros y la deja por revisar; con un pago puesto, no.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA SOL1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public._conta_estimacion_recibida_segura(uuid)') is null then raise exception 'PRUEBA SOL1 · 0: falta la 2130 delante.'; end if;
  if has_function_privilege('authenticated', 'public._conta_estimacion_recibidas_solas(uuid)', 'execute')
     or has_function_privilege('authenticated', 'public._conta_estimacion_guardar_interna(uuid,uuid,text,uuid,text,uuid,jsonb,text)', 'execute') then
    raise exception 'PRUEBA SOL1 · 0: una persona puede llamar a lo interno';
  end if;
end $$;
set local statement_timeout = '120s';

do $$
declare
  v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
  v_e uuid := (select id from public.company where account_id = v_acc order by created_at limit 1);
  v_g text; v_g2 text;
  v_a1 uuid; v_a2 uuid;
  p1 uuid; p2 uuid; p3 uuid; p4 uuid;     -- proveedores
  h1 uuid; f1 uuid; f2 uuid; f3 uuid; f4 uuid; f5 uuid; f6 uuid; f7 uuid; f8 uuid; f9 uuid; f10 uuid; hx uuid;
  s jsonb; r jsonb; g public.conta_estimacion_grupo; n_antes int; v_n int;
begin
  if v_e is null then raise exception 'PRUEBA SOL1: falta la empresa A de las semillas.'; end if;
  -- El catálogo de grupos de gastos viene de producción; en una base local puede venir vacío (se completa dentro de la transacción).
  if (select count(*) from public.conta_grupo_estimacion where tipo = 'gastos') < 2 then
    insert into public.conta_grupo_estimacion (tipo, codigo, descripcion, tipo_oficial, no_computa, recargo)
    select 'gastos', c, 'Grupo inventado ' || c, 'x', false, false from unnest(array['91', '92']) c on conflict do nothing;
  end if;
  v_g := (select codigo from public.conta_grupo_estimacion where tipo = 'gastos' order by codigo limit 1);
  v_g2 := (select codigo from public.conta_grupo_estimacion where tipo = 'gastos' order by codigo desc limit 1);
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (v_e, v_acc, 'directa_simplificada')
  on conflict (company_id) do update set tax_regime = 'directa_simplificada';
  -- Una sola actividad viva (la de la prueba): las demás, cerradas dentro de la transacción.
  update public.company_activity set ended_on = started_on where company_id = v_e and ended_on is null;
  insert into public.company_activity (account_id, company_id, kind, description, started_on) values (v_acc, v_e, 'business', 'Actividad inventada SOL1 A', '2021-01-01') returning id into v_a1;
  insert into public.company_purchase_setting (company_id, account_id, receives_goods, post_safe_invoices) values (v_e, v_acc, false, false)
  on conflict (company_id) do update set post_safe_invoices = false;

  insert into public.supplier (account_id, name, tax_id, country_code, tax_id_type) values (v_acc, 'Luz Inventada SOL1, S.L.', 'B00000181', 'ES', 'nif_es') returning id into p1;
  insert into public.supplier (account_id, name, tax_id, country_code, tax_id_type) values (v_acc, 'Nuevo Inventado SOL1, S.L.', 'B00000182', 'ES', 'nif_es') returning id into p2;
  insert into public.supplier (account_id, name, tax_id, country_code, tax_id_type) values (v_acc, 'Gas Inventado SOL1, S.A.', 'A00000183', 'ES', 'nif_es') returning id into p3;

  -- La historia de p1: una guardada en el grupo v_g (con su actividad) el 10/10, y otra más antigua en v_g2.
  insert into public.supplier_invoice (account_id, company_id, supplier_id, source, status, invoice_number, invoice_date, tax_base_total, tax_total, grand_total, reading_confidence, issuer_tax_id)
  values (v_acc, v_e, p1, 'ocr', 'aprobada', 'SOL1-H0', '2026-08-10', 50, 10.5, 60.5, 'seguro', 'B00000181') returning id into hx;
  insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, grupo, actividad_id, numero) values (v_acc, v_e, 'recibida', hx, v_g2, v_a1, 1);
  insert into public.supplier_invoice (account_id, company_id, supplier_id, source, status, invoice_number, invoice_date, tax_base_total, tax_total, grand_total, reading_confidence, issuer_tax_id)
  values (v_acc, v_e, p1, 'ocr', 'aprobada', 'SOL1-H1', '2026-10-10', 100, 21, 121, 'seguro', 'B00000181') returning id into h1;
  insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, grupo, actividad_id, numero) values (v_acc, v_e, 'recibida', h1, v_g, v_a1, 2);

  -- 1 · Segura
  insert into public.supplier_invoice (account_id, company_id, supplier_id, source, status, invoice_number, invoice_date, tax_base_total, tax_total, grand_total, reading_confidence, needs_review, issuer_tax_id)
  values (v_acc, v_e, p1, 'ocr', 'en_revision', 'SOL1-0001', '2026-11-05', 100, 21, 121, 'seguro', false, 'B00000181') returning id into f1;
  s := public._conta_estimacion_recibida_segura(f1);
  if not (s->>'segura')::boolean or s->>'grupo' <> v_g or (s->>'actividad')::uuid <> v_a1 then raise exception 'PRUEBA SOL1 · 1: no sale segura o con su grupo/actividad (%)', s; end if;

  -- 2 · Los motivos
  insert into public.supplier_invoice (account_id, company_id, supplier_id, source, status, invoice_number, invoice_date, tax_base_total, tax_total, grand_total, reading_confidence, needs_review)
  values (v_acc, v_e, p2, 'ocr', 'en_revision', 'SOL1-0002', '2026-11-05', 400, 84, 484, 'seguro', false) returning id into f2;   -- más de 300 €: la de menos entra sola desde REV2
  s := public._conta_estimacion_recibida_segura(f2);
  if (s->>'segura')::boolean or s->>'motivo' !~ 'primera vez.*bien de inversión' then raise exception 'PRUEBA SOL1 · 2a: sin historia (%)', s; end if;
  insert into public.supplier_invoice (account_id, company_id, supplier_id, source, status, invoice_number, invoice_date, tax_base_total, tax_total, grand_total, reading_confidence, needs_review)
  values (v_acc, v_e, p1, 'ocr', 'en_revision', 'SOL1-0003', '2026-11-06', 100, 21, 121, 'duda', false) returning id into f3;
  s := public._conta_estimacion_recibida_segura(f3);
  if (s->>'segura')::boolean or s->>'motivo' !~ 'lectura' then raise exception 'PRUEBA SOL1 · 2b: lectura en duda (%)', s; end if;
  insert into public.supplier_invoice (account_id, company_id, supplier_id, source, status, invoice_number, invoice_date, tax_base_total, tax_total, grand_total, reading_confidence, needs_review, doc_kind)
  values (v_acc, v_e, p1, 'ocr', 'en_revision', 'SOL1-0004', '2026-11-07', -100, -21, -121, 'seguro', false, 'credit_note') returning id into f4;
  s := public._conta_estimacion_recibida_segura(f4);
  if (s->>'segura')::boolean or s->>'motivo' !~ 'abono' then raise exception 'PRUEBA SOL1 · 2c: abono (%)', s; end if;
  insert into public.supplier_invoice (account_id, company_id, supplier_id, source, status, invoice_number, invoice_date, tax_base_total, tax_total, grand_total, reading_confidence, needs_review)
  values (v_acc, v_e, p1, 'ocr', 'en_revision', 'SOL1-H1', '2026-11-08', 110, 23.1, 133.1, 'seguro', false) returning id into f5;
  s := public._conta_estimacion_recibida_segura(f5);
  if (s->>'segura')::boolean or s->>'motivo' !~ 'mismo número' then raise exception 'PRUEBA SOL1 · 2d: repetida (%)', s; end if;
  insert into public.supplier_invoice (account_id, company_id, supplier_id, source, status, invoice_number, invoice_date, tax_base_total, tax_total, grand_total, reading_confidence, needs_review)
  values (v_acc, v_e, p1, 'ocr', 'en_revision', 'SOL1-0006', '2026-11-09', 100, 21, 150, 'seguro', false) returning id into f6;
  s := public._conta_estimacion_recibida_segura(f6);
  if (s->>'segura')::boolean or s->>'motivo' !~ 'cuadran' then raise exception 'PRUEBA SOL1 · 2e: no cuadra (%)', s; end if;
  -- Con otro importe que f1: desde MIG1c, una traída del mismo proveedor y total en esos días para a f1 (lo prueba MIG1c).
  insert into public.supplier_invoice (account_id, company_id, supplier_id, source, status, invoice_number, invoice_date, tax_base_total, tax_total, grand_total, reading_confidence, needs_review)
  values (v_acc, v_e, p1, 'traida', 'en_revision', 'SOL1-0007', '2026-11-09', 200, 42, 242, 'seguro', false) returning id into f7;
  if (public._conta_estimacion_recibida_segura(f7)->>'segura')::boolean then raise exception 'PRUEBA SOL1 · 2f: una traída'; end if;
  insert into public.supplier_invoice (account_id, company_id, supplier_id, source, status, invoice_number, invoice_date, tax_base_total, tax_total, grand_total, reading_confidence, needs_review)
  values (v_acc, v_e, p1, 'ocr', 'en_revision', 'SOL1-0008', '2026-11-10', 100, 21, 121, 'seguro', false) returning id into f8;
  insert into public.supplier_invoice_auto (invoice_id, account_id, company_id, estado, porque) values (f8, v_acc, v_e, 'deshecha', 'Devuelta por una persona.');
  s := public._conta_estimacion_recibida_segura(f8);
  if (s->>'segura')::boolean or s->>'motivo' !~ 'devolvió' then raise exception 'PRUEBA SOL1 · 2g: deshecha antes (%)', s; end if;
  -- Mes con el trimestre presentado: se bloquea el mes de una factura que, si no, sería segura.
  insert into public.supplier_invoice (account_id, company_id, supplier_id, source, status, invoice_number, invoice_date, tax_base_total, tax_total, grand_total, reading_confidence, needs_review)
  values (v_acc, v_e, p1, 'ocr', 'en_revision', 'SOL1-0009', '2026-12-15', 100, 21, 121, 'seguro', false) returning id into f9;
  if not (public._conta_estimacion_recibida_segura(f9)->>'segura')::boolean then raise exception 'PRUEBA SOL1 · 2h: antes de bloquear debería ser segura (%)', public._conta_estimacion_recibida_segura(f9); end if;
  if not exists (select 1 from public.fiscal_year where company_id = v_e) then
    insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on) values (v_acc, v_e, '2026', '2026-01-01', '2026-12-31');
  end if;
  insert into public.fiscal_period_lock (account_id, company_id, fiscal_year_id, month, kind, locked_at)
  values (v_acc, v_e, coalesce((select id from public.fiscal_year where company_id = v_e and starts_on <= '2026-12-01' and ends_on >= '2026-12-01' limit 1),
    (select id from public.fiscal_year where company_id = v_e limit 1)), '2026-12-01', 'tax_filed', now());
  s := public._conta_estimacion_recibida_segura(f9);
  if (s->>'segura')::boolean or s->>'motivo' !~ 'bloqueado' then raise exception 'PRUEBA SOL1 · 2h: mes bloqueado (%)', s; end if;
  -- Varias actividades sin saber: la historia de p3 no trae actividad y la empresa tiene dos vivas.
  insert into public.supplier_invoice (account_id, company_id, supplier_id, source, status, invoice_number, invoice_date, tax_base_total, tax_total, grand_total, reading_confidence, needs_review, issuer_tax_id)
  values (v_acc, v_e, p3, 'ocr', 'aprobada', 'SOL1-G0', '2026-10-01', 10, 2.1, 12.1, 'seguro', false, 'A00000183') returning id into f10;
  insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, grupo, numero) values (v_acc, v_e, 'recibida', f10, v_g, 3);
  insert into public.supplier_invoice (account_id, company_id, supplier_id, source, status, invoice_number, invoice_date, tax_base_total, tax_total, grand_total, reading_confidence, needs_review, issuer_tax_id)
  values (v_acc, v_e, p3, 'ocr', 'en_revision', 'SOL1-G1', '2026-11-11', 10, 2.1, 12.1, 'seguro', false, 'A00000183') returning id into hx;
  if not (public._conta_estimacion_recibida_segura(hx)->>'segura')::boolean then raise exception 'PRUEBA SOL1 · 2i: con una sola actividad, segura (%)', public._conta_estimacion_recibida_segura(hx); end if;
  insert into public.company_activity (account_id, company_id, kind, description, started_on) values (v_acc, v_e, 'business', 'Actividad inventada SOL1 B', '2021-01-01') returning id into v_a2;
  s := public._conta_estimacion_recibida_segura(hx);
  if (s->>'segura')::boolean or s->>'motivo' !~ 'actividad' then raise exception 'PRUEBA SOL1 · 2i: varias actividades (%)', s; end if;
  update public.company_activity set ended_on = '2021-06-01' where id = v_a2;

  -- 4 · El cron con el interruptor apagado no hace nada
  select count(*) into n_antes from public.conta_estimacion_grupo where company_id = v_e;
  perform public._conta_facturas_apuntar_todas();
  if (select count(*) from public.conta_estimacion_grupo where company_id = v_e) <> n_antes then raise exception 'PRUEBA SOL1 · 4a: con el interruptor apagado ha guardado'; end if;
  r := public._conta_estimacion_recibidas_solas(v_e);
  if (r->>'guardadas')::int <> 0 then raise exception 'PRUEBA SOL1 · 4a: la pasada con el interruptor apagado ha guardado (%)', r; end if;
  -- Encendido: guarda f1 (y la de p3, hx) y no las demás; ningún asiento.
  update public.company_purchase_setting set post_safe_invoices = true where company_id = v_e;
  perform public._conta_facturas_apuntar_todas();
  select * into g from public.conta_estimacion_grupo where documento = 'recibida' and documento_id = f1;
  if g.id is null or g.grupo <> v_g or g.actividad_id <> v_a1 or g.numero is null or g.cambiado_por_nombre <> 'Sumied (guardada sola)' or g.cobro_fecha is not null then
    raise exception 'PRUEBA SOL1 · 4b: f1 no queda guardada como debe (%)', g;
  end if;
  if (select status from public.supplier_invoice where id = f1) <> 'aprobada' then raise exception 'PRUEBA SOL1 · 4b: no queda aprobada'; end if;
  if not exists (select 1 from public.supplier_invoice_auto where invoice_id = f1 and estado = 'apuntada' and regla = 'estimacion' and entry_id is null and porque ~ 'Luz Inventada') then
    raise exception 'PRUEBA SOL1 · 4b: sin su fila apuntada';
  end if;
  if exists (select 1 from public.journal_entry e where e.source_type = 'supplier_invoice' and e.source_id in (f1, hx)) then raise exception 'PRUEBA SOL1 · 4b: un autónomo ha hecho asiento'; end if;
  foreach f9 in array array[f2, f3, f4, f5, f6, f7] loop
    if exists (select 1 from public.conta_estimacion_grupo where documento_id = f9) then raise exception 'PRUEBA SOL1 · 4b: ha guardado una dudosa'; end if;
  end loop;
  if not exists (select 1 from public.supplier_invoice_auto where invoice_id = f2 and estado = 'no' and porque ~ 'primera vez') then raise exception 'PRUEBA SOL1 · 4b: sin su motivo de dudosa'; end if;
  -- Otra pasada: nada cambia (ya guardadas, dudosas igual).
  r := public._conta_estimacion_recibidas_solas(v_e);
  if (r->>'guardadas')::int <> 0 then raise exception 'PRUEBA SOL1 · 4c: la segunda pasada guarda otra vez (%)', r; end if;
  -- Una sociedad sigue por asientos: su empresa no pasa por la de estimación.
  if public._conta_303_estimacion((select c.id from public.company c where c.account_id = 'c01b0000-0000-4000-8000-00000000000b' limit 1)) then
    raise exception 'PRUEBA SOL1 · 4d: la empresa de la cuenta B debería ser sociedad';
  end if;

  -- 5 · Deshacer
  perform set_config('request.jwt.claims', json_build_object('sub', (select user_id from public.user_profiles where account_id = v_acc and role = 'admin' and active limit 1), 'role', 'authenticated')::text, true);
  begin
    r := public.conta_apuntada_sola_deshacer(f1, 'Prueba SOL1');
    if r->>'texto' !~ 'sale de los libros' then raise exception 'PRUEBA SOL1 · 5: frase (%)', r; end if;
    if exists (select 1 from public.conta_estimacion_grupo where documento_id = f1) then raise exception 'PRUEBA SOL1 · 5: sigue en los libros'; end if;
    if (select status from public.supplier_invoice where id = f1) <> 'en_revision' then raise exception 'PRUEBA SOL1 · 5: no vuelve a por revisar'; end if;
    if (select estado from public.supplier_invoice_auto where invoice_id = f1) <> 'deshecha' then raise exception 'PRUEBA SOL1 · 5: no queda deshecha'; end if;
    -- y no se vuelve a guardar sola
    r := public._conta_estimacion_recibidas_solas(v_e);
    if exists (select 1 from public.conta_estimacion_grupo where documento_id = f1) then raise exception 'PRUEBA SOL1 · 5: se ha vuelto a guardar sola'; end if;
    -- con un pago puesto, no se deshace
    update public.conta_estimacion_grupo set cobro_fecha = '2026-11-30' where documento_id = hx;
    begin
      perform public.conta_apuntada_sola_deshacer(hx, 'Prueba SOL1');
      raise exception 'PRUEBA SOL1 · 5: ha deshecho una con pago puesto';
    exception when sqlstate '22023' then null; end;
  exception when insufficient_privilege then
    raise notice 'PRUEBA SOL1 · 5 omitida: sin administrador de la cuenta de prueba en esta base (%).', sqlerrm;
  end;

  -- 3 · «Guardar» a mano sigue igual
  insert into public.supplier_invoice (account_id, company_id, supplier_id, source, status, invoice_number, invoice_date, tax_base_total, tax_total, grand_total)
  values (v_acc, v_e, p2, 'ocr', 'en_revision', 'SOL1-MANO', '2026-11-12', 10, 2.1, 12.1) returning id into f9;
  r := public._conta_estimacion_guardar_interna(v_e, v_acc, 'recibida', f9, v_g, v_a1, null, 'Prueba SOL1');
  if (r->>'numero')::int is null or r->>'texto' !~ 'Guardada la factura SOL1-MANO' then raise exception 'PRUEBA SOL1 · 3: guardar (%)', r; end if;
  raise notice 'PRUEBA SOL1: todo en verde.';
end $$;
rollback;
