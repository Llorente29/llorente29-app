-- supabase/staging/sql/20261202_x36c_serie_y_retencion_prueba.sql
--
-- SOLO STAGING. Prueba del X36c (20261202T2130_x36c_serie_y_retencion). Todo en una transacción con ROLLBACK: staging no
-- cambia. Nombra el objeto que cambia: public.conta_erp10_emitidas_por_salir(uuid,date).
--
-- Con una empresa inventada (cuenta A del X05), creada aquí. Las facturas de venta, por el camino de verdad
-- (conta_venta_guardar y conta_venta_emitir), como el administrador de A:
--   0. La forma: misma firma, sus permisos, solo lee.
--   1. Una factura de la serie 3 con dos líneas, una con la retención del 15 % de profesionales y otra sin ella: trae su
--      serie («3»), la base de la línea que la lleva (100,00), su % (15) y su cuota (15,00): base 115,24 + IVA 24,20 − 15,00.
--   2. Una de la serie 1 sin retención: su serie («1») y sin base ni % de retención.
--   3. La vuelta atrás: la función de antes (sin la serie ni la retención nuevas).
--
-- Sin datos reales (T11): nombres y NIF inventados, que se ven inventados.
--
-- sin usuario: las facturas se hacen como el usuario a1 de la cuenta A (request.jwt.claims), por las funciones de verdad,
-- como en la prueba del X05; dar de alta la empresa inventada y su plan no lo puede hacer un usuario y lo hace la prueba
-- por debajo. Por eso no va con «set local role authenticated».

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA X36c: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';

-- 0 · La forma ---------------------------------------------------------------------------------
do $$
declare f constant text := 'public.conta_erp10_emitidas_por_salir(uuid, date)';
begin
  if to_regprocedure(f) is null then raise exception 'PRUEBA X36c · 0: falta %.', f; end if;
  if (select count(*) from pg_proc where proname = 'conta_erp10_emitidas_por_salir') <> 1 then raise exception 'PRUEBA X36c · 0: más de una firma (regla 2).'; end if;
  if has_function_privilege('anon', f, 'execute') then raise exception 'PRUEBA X36c · 0: anon puede ejecutar %.', f; end if;
  if not has_function_privilege('authenticated', f, 'execute') then raise exception 'PRUEBA X36c · 0: authenticated no puede ejecutar %.', f; end if;
  if (select provolatile from pg_proc where oid = f::regprocedure) <> 's' then raise exception 'PRUEBA X36c · 0: % no es stable (solo lee).', f; end if;
  if strpos(pg_get_functiondef(f::regprocedure), 'retencionBase') = 0 then raise exception 'PRUEBA X36c · 0: falta la 20261202T2130.'; end if;
  raise notice 'PRUEBA X36c · 0 bien: una sola firma, sus permisos, solo lee.';
end $$;

-- La empresa inventada ------------------------------------------------------------------------
do $$
declare
  a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
  c uuid; x record; p uuid;
begin
  insert into public.company (account_id, legal_name) values (a, 'Empresa Inventada X36c, S.L.') returning id into c;
  perform set_config('x36c.c', c::text, true);
  insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on) values (a, c, '2026', '2026-01-01', '2026-12-31');
  for x in select * from (values
      ('70500000', '705', 'Prestaciones de servicios', 'template'), ('47700021', '477', 'IVA repercutido 21 %', 'own'),
      ('47300000', '473', 'Retenciones y pagos a cuenta', 'template'), ('43000001', '4300', 'Cliente Inventado X36c', 'own')
    ) v(codigo, plantilla, nombre, clase) loop
    insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source) values (a, c, 'pymes', x.codigo, x.plantilla, x.nombre, x.clase, 'manual');
  end loop;
  insert into public.party (account_id, name, tax_id) values (a, 'Cliente Inventado X36c, S.L.', 'B00000000') returning id into p;
  perform set_config('x36c.p', p::text, true);
  insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
  select a, c, id, 'customer', p::text, 'principal', 'manual' from public.company_account where company_id = c and code = '43000001';
  insert into public.invoice_series (account_id, company_id, code, name, doc_type, digits, reset_yearly, starts_at, is_active, formato)
  values (a, c, '1', 'Serie 1', 'invoice', 6, true, 1, true, '{año}/{serie}/{número}'), (a, c, '3', 'Serie 3', 'invoice', 6, true, 1, true, '{año}/{serie}/{número}');
end $$;

-- 1 y 2 · Las facturas (administrador de A) -------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare
  c constant uuid := current_setting('x36c.c')::uuid;
  t21 uuid; r15 uuid; cu jsonb; r jsonb; f1 uuid; f2 uuid; e jsonb; e1 jsonb; e2 jsonb;
begin
  select id into t21 from public.tax_rate where is_system and code = 'iva_general' and rate = 21 and valid_to is null;
  select id into r15 from public.withholding_rate where is_system and code = 'profesional' and rate = 15 limit 1;
  if t21 is null or r15 is null then raise exception 'PRUEBA X36c · 1: faltan el IVA general o la retención del 15 %% de profesionales del sistema.'; end if;
  select jsonb_object_agg(code, id) into cu from public.company_account where company_id = c;
  perform public.conta_erp10_salida_poner(c, true, '0007', 8, '2026-10-01');

  r := public.conta_venta_guardar(c, null, jsonb_build_object('cliente_id', current_setting('x36c.p'), 'fecha', '2026-11-05', 'serie', '3'),
         jsonb_build_array(
           jsonb_build_object('concepto', 'Servicio inventado X36c con retención', 'cantidad', 1, 'precio', 100, 'tipo_id', t21, 'cuenta_id', cu ->> '70500000', 'retencion_id', r15),
           jsonb_build_object('concepto', 'Recargo inventado X36c', 'cantidad', 1, 'precio', 15.24, 'tipo_id', t21, 'cuenta_id', cu ->> '70500000')));
  f1 := (r ->> 'id')::uuid;
  perform public.conta_venta_emitir(f1);
  r := public.conta_venta_guardar(c, null, jsonb_build_object('cliente_id', current_setting('x36c.p'), 'fecha', '2026-11-06', 'serie', '1'),
         jsonb_build_array(jsonb_build_object('concepto', 'Servicio inventado X36c', 'cantidad', 1, 'precio', 50, 'tipo_id', t21, 'cuenta_id', cu ->> '70500000')));
  f2 := (r ->> 'id')::uuid;
  perform public.conta_venta_emitir(f2);

  e := public.conta_erp10_emitidas_por_salir(c, '2026-11-01');
  select x into e1 from jsonb_array_elements(e -> 'emitidas') x where x ->> 'entryId' = (select entry_id::text from public.customer_invoice where id = f1);
  select x into e2 from jsonb_array_elements(e -> 'emitidas') x where x ->> 'entryId' = (select entry_id::text from public.customer_invoice where id = f2);
  if e1 is null or e2 is null then raise exception 'PRUEBA X36c · 1: las dos emitidas tienen que salir (%).', e; end if;
  if e1 ->> 'serie' <> '3' or (e1 ->> 'retencionBase')::numeric <> 100 or (e1 ->> 'retencionPct')::numeric <> 15 or (e1 ->> 'retencion')::numeric <> 15 then
    raise exception 'PRUEBA X36c · 1: la de la serie 3 trae su serie, la base (100), el %% (15) y la cuota (15) de su retención: %', e1;
  end if;
  if not exists (select 1 from jsonb_array_elements(e1 -> 'lineas') l where l ->> 'cuenta' = '47300000' and (l ->> 'debe')::numeric = 15) then
    raise exception 'PRUEBA X36c · 1: su asiento lleva la retención en la 473: %', e1 -> 'lineas';
  end if;
  raise notice 'PRUEBA X36c · 1 bien: la de la serie 3 trae su serie y su retención (base 100,00, 15 %%, 15,00).';
  if e2 ->> 'serie' <> '1' or (e2 -> 'retencionBase') <> 'null'::jsonb or (e2 -> 'retencionPct') <> 'null'::jsonb or (e2 ->> 'retencion')::numeric <> 0 then
    raise exception 'PRUEBA X36c · 2: la de la serie 1, su serie y sin retención: %', e2;
  end if;
  raise notice 'PRUEBA X36c · 2 bien: la de la serie 1, su serie y sin retención.';
  perform set_config('x36c.f1', f1::text, true);
end $$;

-- 3 · La vuelta atrás ----------------------------------------------------------------------------
reset role;
\i supabase/vuelta-atras/20261202T2130_x36c_serie_y_retencion.down.sql
do $$ begin
  if strpos(pg_get_functiondef('public.conta_erp10_emitidas_por_salir(uuid,date)'::regprocedure), 'retencionBase') > 0 then
    raise exception 'PRUEBA X36c · 3: la vuelta atrás tiene que dejar la función del X05.';
  end if;
  if (select count(*) from pg_proc where proname = 'conta_erp10_emitidas_por_salir') <> 1 then raise exception 'PRUEBA X36c · 3: más de una firma.'; end if;
  raise notice 'PRUEBA X36c · 3 bien: vuelta atrás, la función del X05.';
end $$;

rollback;
