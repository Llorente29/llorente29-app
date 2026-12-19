-- supabase/staging/sql/20261219_alt6_cuadre_sin_libro_prueba.sql
--
-- SOLO STAGING (y una base local). Prueba de ALT6 (20261219T1700_d1t2hk_alt6_cuadre_sin_libro), que el ensayo pone delante en la misma sesión
-- (con la 2100 y la 2230 de CN1 y CN2). Todo en una transacción con ROLLBACK. Nombra lo cambiado: public.conta_erp10_cuadre_pendientes(date)
-- y public.conta_erp10_cuadre_por_cuadrar(date).
--
-- Con cinco empresas cualquiera de la base (la salida a ERP10 encendida, todo lo demás inventado y deshecho al final):
--   a · con libro de ingresos con actividad y un vínculo de salida (como Anny): sale, como antes;
--   b · sin fila de libro, directa simplificada, actividad viva con número de ERP10 y documentos traídos de ERP10 (el 22 y el 78): SALE;
--   c · lo mismo pero con una fila «plan general» (una sociedad): no sale;
--   d · lo mismo que b sin ninguna actividad viva con número de ERP10: no sale;
--   e · lo mismo que b sin documentos traídos ni vínculos: no sale.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA ALT6: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_erp10_cuadre_por_cuadrar(date)') is null then raise exception 'PRUEBA ALT6 · 0: falta la 2230 de CN2 delante.'; end if;
end $$;

do $$
declare
  c uuid[]; i int; n date := '2026-12-10'; k text;
begin
  select array_agg(id) into c from (select id from public.company where public.cuenta_puede_salir(account_id) order by id limit 5) t;
  if coalesce(array_length(c, 1), 0) < 5 then raise exception 'PRUEBA ALT6 · 1: hacen falta cinco sociedades en la base.'; end if;
  select coalesce((select kind from public.company_activity limit 1), 'empresarial') into k;
  delete from public.conta_erp10_cuadre where company_id = any (c);
  delete from public.conta_erp10_salida_empresa where company_id = any (c);
  delete from public.conta_erp10_libro_ingresos where company_id = any (c);
  delete from public.conta_erp10_vinculo where company_id = any (c);
  delete from public.conta_estimacion_erp10 where company_id = any (c);
  delete from public.company_activity where company_id = any (c);
  delete from public.company_tax_profile where company_id = any (c);
  insert into public.conta_erp10_salida_empresa (company_id, account_id, encendida, es_pruebas, codigo_erp10, largo_subcuenta, desde)
    select id, account_id, true, false, (900 + row_number() over (order by id))::text, 8, '2026-01-01' from public.company where id = any (c);
  -- Todas: estimación directa simplificada y una actividad viva con número de ERP10 (menos d, que no la tiene).
  insert into public.company_tax_profile (company_id, account_id, tax_regime) select id, account_id, 'directa_simplificada' from public.company where id = any (c);
  insert into public.company_activity (account_id, company_id, kind, description, is_main, erp10_number)
    select account_id, id, k, 'Actividad inventada', true, 1 from public.company where id = any (c) and id <> c[4];
  -- a · libro de ingresos + vínculo de salida
  insert into public.conta_erp10_libro_ingresos (company_id, account_id, modo, actividad, grupos) select id, account_id, 'libro_ingresos', '1', '{"*": "01"}'::jsonb from public.company where id = c[1];
  insert into public.conta_erp10_vinculo (company_id, account_id, modo, clase, doc_tabla, doc_id, origen)
    select id, account_id, 'estimacion', 'emitida', 'customer_invoice', gen_random_uuid(), 'sumied' from public.company where id = c[1];
  -- b, c, d: documentos traídos de ERP10 (e: ninguno).
  insert into public.conta_estimacion_erp10 (account_id, company_id, tipo, ejercicio, actividad, numero, documento_id, como)
    select account_id, id, 'recibida', 2026, 1, 1, gen_random_uuid(), 'nueva' from public.company where id in (c[2], c[3], c[4]);
  -- c · una fila «plan general»
  insert into public.conta_erp10_libro_ingresos (company_id, account_id, modo, actividad, grupos) select id, account_id, 'plan_general', null, '{}'::jsonb from public.company where id = c[3];
  -- Solo estas cinco cuentan en la prueba.
  update public.conta_erp10_salida_empresa set encendida = false where company_id <> all (c);

  select count(*) into i from public.conta_erp10_cuadre_por_cuadrar(n) p where p.company_id = any (c);
  if i <> 2 then raise exception 'PRUEBA ALT6 · 2: de las cinco salen dos (a y b), salen %', i; end if;
  if exists (select 1 from public.conta_erp10_cuadre_por_cuadrar(n) p where p.company_id in (c[3], c[4], c[5])) then
    raise exception 'PRUEBA ALT6 · 3: una sociedad (plan general), una sin actividad de ERP10 y una sin nada traído NO se cuadran.';
  end if;
  if not exists (select 1 from public.conta_erp10_cuadre_por_cuadrar(n) p where p.company_id = c[1]) or not exists (select 1 from public.conta_erp10_cuadre_por_cuadrar(n) p where p.company_id = c[2]) then
    raise exception 'PRUEBA ALT6 · 4: a y b salen.';
  end if;
  -- La reserva sigue sirviendo a b.
  if public.conta_erp10_cuadre_reservar(n, c[2]) is null then raise exception 'PRUEBA ALT6 · 5: reservar «ahora» el autónomo traído de ERP10.'; end if;
  raise notice 'PRUEBA ALT6 · todo en verde';
end $$;
rollback;
