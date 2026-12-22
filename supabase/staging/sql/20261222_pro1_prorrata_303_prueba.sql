-- supabase/staging/sql/20261222_pro1_prorrata_303_prueba.sql
--
-- SOLO STAGING. Prueba del PRO1 (20261222T1900_vx9386_pro1_prorrata_303), que el ensayo de staging pone delante en la misma sesión.
-- Todo en una transacción con ROLLBACK: staging no cambia. En la gestoría de ejemplo del núcleo. Todo inventado (T11).
-- El año 2031 de un autónomo con prorrata del 60 % en Parámetros (conta_estimacion_traer_erp10, conta_impuesto_303_apuntes,
-- conta_impuesto_303_calcular, conta_impuesto_303_desde_libro, _conta_390_lineas, conta_impuesto_390_casillas,
-- conta_impuesto_390_fichero y tax_return_check):
--   ventas     1T 1.000,00 al 21 % · 1T 800,00 al 0 % (exenta) · 4T 500,00 al 21 %  →  1.500 / 2.300 = 65,2 → 66 %
--   recibidas  1T A 100,00 + 21,00 (marcada en ERP10) · 1T B 200,00 + 42,00 · 4T C 100,00 + 21,00 y 33,33 + 3,33 (marcada)
--   a. sin prorrata: todo se deduce, y el 303 avisa de las marcadas;
--   b. general al 60 %: [28] entera y [29] 12,60 + 25,20; en el 4T, 14,60;
--   c. la propuesta (66 %), y los noes de conta_prorrata_poner;
--   d. el 4T sin definitiva se para; con el 66 %, [44] 5,24, y el año suma lo deducible al 66 %: 13,86 + 27,72 + 16,06 = 57,64;
--   e. el 390: por tramos, [522] y la [64] iguales al año de los 303; y el apartado 12 de su fichero;
--   e2. provisional del 0 %: la base sigue en la [28] y el 4T regulariza todo el año;
--   f. especial: solo las marcadas; su propio % deducible manda; volver a traer sin la marca la quita;
--   g. el año siguiente empieza con la definitiva; con el último 303 presentado, la prorrata no se cambia, y tocar Parámetros no mueve su 390;
--   h. como usuario: se guarda y se lee por sus funciones, y nada más.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA PRO1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if strpos(pg_get_functiondef('public.conta_impuesto_303_apuntes(uuid,integer,text)'::regprocedure), 'PRO1') = 0
     or strpos(pg_get_functiondef('public.conta_impuesto_390_fichero(uuid,uuid)'::regprocedure), 'PRO1') = 0
     or to_regprocedure('public._conta_prorrata(uuid,integer)') is null then
    raise exception 'PRUEBA PRO1 · 0: falta la 20261222T1900 delante.';
  end if;
end $$;
set local statement_timeout = '120s';

do $$
declare
  a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
  act constant uuid := 'c0e2b1b1-0000-4000-8000-0000000000a1';
  acts constant jsonb := '[{"numero":9,"actividad_id":"c0e2b1b1-0000-4000-8000-0000000000a1"}]';
  rec jsonb := ('[' ||
    '{"ejercicio":2031,"actividad":9,"numero":9201,"fecha":"2031-02-01","proveedor":"PROVEEDOR DE PRUEBA PRO1","nif":"B00000431","factura":"PRO1-A","grupo":"01","tramos":[{"base":100,"pct":21,"cuota":21}],"recargo":0,"retencion":null,"total":121,"pagada":null,"importe_pagado":null,"tipo_factura":1,"recargo_eq":false,"gasto":null,"prorrata":true},' ||
    '{"ejercicio":2031,"actividad":9,"numero":9202,"fecha":"2031-02-02","proveedor":"PROVEEDOR DE PRUEBA PRO1","nif":"B00000431","factura":"PRO1-B","grupo":"01","tramos":[{"base":200,"pct":21,"cuota":42}],"recargo":0,"retencion":null,"total":242,"pagada":null,"importe_pagado":null,"tipo_factura":1,"recargo_eq":false,"gasto":null},' ||
    '{"ejercicio":2031,"actividad":9,"numero":9203,"fecha":"2031-11-03","proveedor":"PROVEEDOR DE PRUEBA PRO1","nif":"B00000431","factura":"PRO1-C","grupo":"01","tramos":[{"base":100,"pct":21,"cuota":21},{"base":33.33,"pct":10,"cuota":3.33}],"recargo":0,"retencion":null,"total":157.66,"pagada":null,"importe_pagado":null,"tipo_factura":1,"recargo_eq":false,"gasto":null,"prorrata":true}' || ']')::jsonb;
  x jsonb; y jsonb; v text; n int; k text; v_ret uuid;
begin
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (emp, a, 'directa_simplificada')
  on conflict (company_id) do update set tax_regime = 'directa_simplificada';
  update public.company_tax_profile set vat_prorata = false, vat_prorata_pct = null where company_id = emp;
  delete from public.tax_return where company_id = emp and form_code in ('303', '390') and fiscal_year in (2031, 2032);
  insert into public.tax_holiday_year (year, scope, source_key, provisional_reason)
  select 2031 + d, s, 'boe-fiestas-laborales-2026', 'prueba' from unnest(array['ES', 'ES-MD']) s, generate_series(0, 1) d on conflict do nothing;
  insert into public.company_activity (id, account_id, company_id, kind, description, is_main, erp10_number, started_on, income_group, expense_group)
  values (act, a, emp, 'professional', 'ACTIVIDAD DE PRUEBA PRO1', false, 9, '2030-01-01', '01', '01');
  insert into public.conta_estimacion_emitida (account_id, company_id, ejercicio, numero, factura, fecha, actividad_erp10, grupo, tramos, base, iva, total)
  values (a, emp, 2031, 9301, 'PRO1/1', '2031-02-10', 9, '01', '[{"pct": 21, "base": 1000, "cuota": 210}]', 1000, 210, 1210),
         (a, emp, 2031, 9302, 'PRO1/2', '2031-02-11', 9, '01', '[{"pct": 0, "base": 800, "cuota": 0}]', 800, 0, 800),
         (a, emp, 2031, 9303, 'PRO1/3', '2031-11-12', 9, '01', '[{"pct": 21, "base": 500, "cuota": 105}]', 500, 105, 605);
  perform set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);

  -- ── a · Sin prorrata ──
  x := public.conta_estimacion_traer_erp10(emp, rec, '[]'::jsonb, acts, false, 'Prueba PRO1');
  if (x->'recibidas'->>'nuevas')::int <> 3 then raise exception 'PRUEBA PRO1 · a: no han entrado 3 nuevas: %', x; end if;
  select string_agg(t.numero || '|' || t.prorrata, ';' order by t.numero) into v from public.conta_estimacion_erp10_tipo t where t.company_id = emp and t.ejercicio = 2031;
  if v is distinct from '9201|true;9202|false;9203|true' then raise exception 'PRUEBA PRO1 · a: las marcas de ERP10: %', v; end if;
  x := public.conta_impuesto_303_desde_libro(emp, 2031, '1T') -> 'casillas';
  if (x->>'28')::numeric is distinct from 300 or (x->>'29')::numeric is distinct from 63 or x ? '44' then raise exception 'PRUEBA PRO1 · a: el 1T sin prorrata: %', x; end if;
  y := public.conta_impuesto_303_calcular(emp, 2031, '1T');
  select string_agg(result || ': ' || title, ' ') into v from public.tax_return_check where tax_return_id = (y->>'declaracion')::uuid and check_key = 'prorrata';
  if v is distinct from 'warning: 1 recibida lleva la marca «Prorrata I.V.A.» y la empresa no aplica prorrata (Definiciones › Parámetros): se deduce todo su I.V.A.' then
    raise exception 'PRUEBA PRO1 · a: el aviso de la marcada: %', v; end if;
  -- (lo que quedó por compensar de antes, a mano: sin eso no hay resultado ni casillas)
  insert into public.tax_return_box (tax_return_id, account_id, company_id, box, value, origin, manual_reason) values ((y->>'declaracion')::uuid, a, emp, '110', 0, 'manual', 'Prueba PRO1');
  if public.conta_prorrata_de(emp, 2031) <> '{"aplica": false}'::jsonb then raise exception 'PRUEBA PRO1 · a: no aplica, y dice %', public.conta_prorrata_de(emp, 2031); end if;
  begin
    perform public.conta_prorrata_poner(emp, 2031, 'G', 50, null); raise exception 'PRUEBA PRO1 · a: ha dejado poner la prorrata a quien no la aplica.';
  exception when sqlstate '22023' then null; end;
  raise notice 'PRO1 · a · sin prorrata, como siempre, y avisa ✓';

  -- ── b · General al 60 % (la de Parámetros) ──
  update public.company_tax_profile set vat_prorata = true, vat_prorata_pct = 60 where company_id = emp;
  x := public.conta_impuesto_303_desde_libro(emp, 2031, '1T') -> 'casillas';
  if (x->>'28')::numeric is distinct from 300 or (x->>'29')::numeric is distinct from 37.80 then raise exception 'PRUEBA PRO1 · b: el 1T al 60 %%: %', x; end if;
  x := public.conta_impuesto_303_desde_libro(emp, 2031, '4T') -> 'casillas';
  if (x->>'28')::numeric is distinct from 133.33 or (x->>'29')::numeric is distinct from 14.60 or x ? '44' then raise exception 'PRUEBA PRO1 · b: el 4T al 60 %%: %', x; end if;
  y := public.conta_impuesto_303_calcular(emp, 2031, '1T');
  select string_agg(result || ': ' || title, ' ') into v from public.tax_return_check where tax_return_id = (y->>'declaracion')::uuid and check_key = 'prorrata';
  if v is distinct from 'warning: Prorrata general del 60 % (la de Parámetros): de 63,00 € de I.V.A. de 2 recibidas se deducen 37,80 €. Ojo: 1 lleva la marca «Prorrata I.V.A.», que es de la especial, y nadie ha elegido el tipo: elígelo en «Prorrata».' then raise exception 'PRUEBA PRO1 · b: lo comprobado: %', v; end if;
  if exists (select 1 from public.tax_return_check where tax_return_id = (y->>'declaracion')::uuid and result = 'error' and check_key <> 'previous_offset') then
    raise exception 'PRUEBA PRO1 · b: el 1T no se puede presentar: %', (select string_agg(title, ' / ') from public.tax_return_check where tax_return_id = (y->>'declaracion')::uuid and result = 'error' and check_key <> 'previous_offset'); end if;
  if (select value from public.tax_return_box where tax_return_id = (y->>'declaracion')::uuid and box = '29') is distinct from 37.80 then raise exception 'PRUEBA PRO1 · b: las casillas guardadas: %', (select jsonb_object_agg(box, value) from public.tax_return_box where tax_return_id = (y->>'declaracion')::uuid); end if;
  raise notice 'PRO1 · b · general: la base entera y la cuota al 60 %% ✓';

  -- ── c · La propuesta y los noes ──
  x := public.conta_prorrata_de(emp, 2031);
  if (x->>'con_derecho')::numeric <> 1500 or (x->>'sin_derecho')::numeric <> 800 or (x->>'al_cero')::numeric <> 800 or (x->>'propuesta')::int <> 66
     or (x->>'iva')::numeric <> 87.33 or (x->>'deducido')::numeric <> 52.40 or (x->>'recibidas')::int <> 3 or x->>'tipo' <> 'G' or (x->>'cerrado')::boolean then
    raise exception 'PRUEBA PRO1 · c: la propuesta: %', x; end if;
  begin
    perform public.conta_prorrata_poner(emp, 2031, 'G', null, 65.5); raise exception 'PRUEBA PRO1 · c: ha dejado una definitiva con decimales.';
  exception when sqlstate '22023' then null; end;
  begin
    perform public.conta_prorrata_poner(emp, 2031, 'G', 120, null); raise exception 'PRUEBA PRO1 · c: ha dejado un 120 %%.';
  exception when sqlstate '22023' then null; end;
  raise notice 'PRO1 · c · propone el 66 %% ✓';

  -- ── d · La definitiva ──
  y := public.conta_impuesto_303_calcular(emp, 2031, '4T');
  if not exists (select 1 from public.tax_return_check where tax_return_id = (y->>'declaracion')::uuid and result = 'error' and (title ~ 'Falta la prorrata definitiva' or detail::text ~ 'prorrata_definitiva')) then
    raise exception 'PRUEBA PRO1 · d: el 4T sin definitiva no se para: %', (select jsonb_agg(jsonb_build_array(check_key, result, title)) from public.tax_return_check where tax_return_id = (y->>'declaracion')::uuid); end if;
  insert into public.tax_return_box (tax_return_id, account_id, company_id, box, value, origin, manual_reason) values ((y->>'declaracion')::uuid, a, emp, '110', 0, 'manual', 'Prueba PRO1');
  x := public.conta_prorrata_poner(emp, 2031, 'G', null, 66, 'Prueba PRO1');
  if x->>'texto' is distinct from 'Guardado: prorrata general de 2031, 60 % provisional (la de Parámetros) y 66 % definitiva. Vuelve a calcular el 303 para verla en sus casillas.' then raise exception 'PRUEBA PRO1 · d: %', x; end if;
  y := public.conta_impuesto_303_calcular(emp, 2031, '4T');
  if exists (select 1 from public.tax_return_check where tax_return_id = (y->>'declaracion')::uuid and (title ~ 'Falta la prorrata definitiva' or detail::text ~ 'prorrata_definitiva')) then raise exception 'PRUEBA PRO1 · d: sigue parado con la definitiva puesta.'; end if;
  select jsonb_object_agg(box, value) into x from public.tax_return_box where tax_return_id = (y->>'declaracion')::uuid;
  if (x->>'29')::numeric is distinct from 14.60 or (x->>'44')::numeric is distinct from 5.24 or (x->>'45')::numeric is distinct from 19.84 then raise exception 'PRUEBA PRO1 · d: el 4T: %', x; end if;
  if (public.conta_impuesto_303_desde_libro(emp, 2031, '4T') -> 'casillas' ->> '44')::numeric is distinct from 5.24 then raise exception 'PRUEBA PRO1 · d: la [44] desde el libro.'; end if;
  if public.conta_impuesto_303_desde_libro(emp, 2031, '1T') -> 'casillas' ? '44' then raise exception 'PRUEBA PRO1 · d: la [44] en el 1T.'; end if;
  raise notice 'PRO1 · d · sin definitiva se para; con ella, la [44] ✓';

  -- ── e · El 390 ──
  select jsonb_object_agg(box, value) into x from public.conta_impuesto_390_casillas(emp, 2031);
  if (x->>'605')::numeric is distinct from 400 or (x->>'606')::numeric is distinct from 50.40 or (x->>'603')::numeric is distinct from 33.33 or (x->>'604')::numeric is distinct from 2.00
     or (x->>'49')::numeric is distinct from 52.40 or (x->>'522')::numeric is distinct from 5.24 or (x->>'64')::numeric is distinct from 57.64 then
    raise exception 'PRUEBA PRO1 · e: el 390: %', x; end if;
  y := public.conta_impuesto_390_calcular(emp, 2031);
  v_ret := (y->>'declaracion')::uuid;
  if (select value from public.tax_return_box where tax_return_id = v_ret and box = '522') is distinct from 5.24 then raise exception 'PRUEBA PRO1 · e: la [522] guardada.'; end if;
  if exists (select 1 from public.tax_return_check where tax_return_id = v_ret and check_key = 'unmapped_390' and result <> 'ok') then raise exception 'PRUEBA PRO1 · e: el 390 deja algo sin casilla: %', (select title from public.tax_return_check where tax_return_id = v_ret and check_key = 'unmapped_390'); end if;
  -- el fichero (sin lo que hay que mirar, que no es de esta prueba): lleva la prorrata, y se niega sin la definitiva
  delete from public.tax_return_check where tax_return_id = v_ret and result in ('error', 'warning');
  update public.company set legal_name = 'PRUEBA PRO, UNO' where id = emp and position(',' in legal_name) = 0;
  y := public.conta_impuesto_390_fichero(v_ret, null) -> 'prorrata';
  if (y->>'definitiva')::numeric is distinct from 66 or (y->>'con_derecho')::numeric is distinct from 1500 or y->>'tipo' is distinct from 'G' then raise exception 'PRUEBA PRO1 · e: el apartado 12: %', y; end if;
  update public.conta_prorrata_ejercicio set definitiva_pct = null where company_id = emp;
  begin
    perform public.conta_impuesto_390_fichero(v_ret, null); raise exception 'PRUEBA PRO1 · e: ha dado el fichero sin la definitiva.';
  exception when sqlstate '22023' then null; end;
  update public.conta_prorrata_ejercicio set definitiva_pct = 66 where company_id = emp;
  raise notice 'PRO1 · e · el 390 suma lo mismo que los 303 del año ✓';

  -- ── e2 · Provisional del 0 % (una definitiva del 0 % pasa sola al año siguiente): la base sigue en la [28] y la [44] lleva todo el año ──
  perform public.conta_prorrata_poner(emp, 2031, 'G', 0, 10, 'Prueba PRO1');
  x := public.conta_impuesto_303_desde_libro(emp, 2031, '1T') -> 'casillas';
  if (x->>'28')::numeric is distinct from 300 or coalesce((x->>'29')::numeric, 0) <> 0 then raise exception 'PRUEBA PRO1 · e2: el 1T al 0 %%: %', x; end if;
  x := public.conta_impuesto_303_desde_libro(emp, 2031, '4T') -> 'casillas';
  if (x->>'28')::numeric is distinct from 133.33 or (x->>'44')::numeric is distinct from 8.73 then raise exception 'PRUEBA PRO1 · e2: el 4T al 0 %%: %', x; end if;
  select jsonb_object_agg(box, value) into x from public.conta_impuesto_390_casillas(emp, 2031);
  if (x->>'48')::numeric is distinct from 433.33 or (x->>'522')::numeric is distinct from 8.73 or (x->>'64')::numeric is distinct from 8.73 then raise exception 'PRUEBA PRO1 · e2: el 390 al 0 %%: %', x; end if;
  raise notice 'PRO1 · e2 · al 0 %% no se pierde ninguna base ni regularización ✓';

  -- ── f · Especial: solo las marcadas ──
  perform public.conta_prorrata_poner(emp, 2031, 'E', null, 66, 'Prueba PRO1');
  x := public.conta_impuesto_303_desde_libro(emp, 2031, '1T') -> 'casillas';
  if (x->>'28')::numeric is distinct from 300 or (x->>'29')::numeric is distinct from 54.60 then raise exception 'PRUEBA PRO1 · f: el 1T especial: %', x; end if;
  x := public.conta_impuesto_303_desde_libro(emp, 2031, '4T') -> 'casillas';
  if (x->>'44')::numeric is distinct from 2.72 then raise exception 'PRUEBA PRO1 · f: la [44] especial: %', x; end if;
  -- la B, con su propio % deducible: manda, y no se regulariza
  update public.supplier_invoice set vat_deductible_pct = 50 where company_id = emp and invoice_number = 'PRO1-B';
  x := public.conta_impuesto_303_desde_libro(emp, 2031, '1T') -> 'casillas';
  if (x->>'29')::numeric is distinct from 33.60 then raise exception 'PRUEBA PRO1 · f: con su propio %%: %', x; end if;
  if (public.conta_impuesto_303_desde_libro(emp, 2031, '4T') -> 'casillas' ->> '44')::numeric is distinct from 2.72 then raise exception 'PRUEBA PRO1 · f: la del propio %% se regulariza.'; end if;
  update public.supplier_invoice set vat_deductible_pct = null where company_id = emp and invoice_number = 'PRO1-B';
  -- volver a traer, sin la marca en la A
  y := public.conta_estimacion_traer_erp10(emp, jsonb_set(rec, '{0,prorrata}', 'false'), '[]'::jsonb, acts, false, 'Prueba PRO1');
  if (y->'recibidas'->>'nuevas')::int <> 0 then raise exception 'PRUEBA PRO1 · f: ha entrado otra vez: %', y; end if;
  if (public.conta_impuesto_303_desde_libro(emp, 2031, '1T') -> 'casillas' ->> '29')::numeric is distinct from 63 then raise exception 'PRUEBA PRO1 · f: la marca quitada no se ha corregido.'; end if;
  raise notice 'PRO1 · f · especial: solo las marcadas ✓';

  -- ── g · El año siguiente, y lo presentado ──
  select p.provisional || '|' || p.tipo || '|' || p.de into v from public._conta_prorrata(emp, 2032) p;
  if v is distinct from '66.00|E|la definitiva de 2031' then raise exception 'PRUEBA PRO1 · g: 2032 empieza con %', v; end if;
  update public.tax_return set status = 'filed', filed_at = now(), filed_via = 'outside', aeat_csv = 'PRO1PRUEBA' where company_id = emp and form_code = '303' and fiscal_year = 2031 and period = '4T';
  begin
    perform public.conta_prorrata_poner(emp, 2031, 'G', null, 70); raise exception 'PRUEBA PRO1 · g: ha cambiado la prorrata de un año presentado.';
  exception when sqlstate '22023' then null; end;
  if not (public.conta_prorrata_de(emp, 2031)->>'cerrado')::boolean then raise exception 'PRUEBA PRO1 · g: no dice que está cerrado.'; end if;
  select value into n from public.conta_impuesto_390_casillas(emp, 2031) where box = '522';
  if n is distinct from 5 then raise exception 'PRUEBA PRO1 · g: la [522] no es la [44] presentada: %', n; end if;
  -- lo presentado no se mueve: ni quitando la prorrata de Parámetros ni cambiándole el %…
  select jsonb_object_agg(box, value) into x from public.conta_impuesto_390_casillas(emp, 2031);
  if (x->>'64')::numeric is distinct from 57.64 then raise exception 'PRUEBA PRO1 · g: el 390 de lo presentado: %', x; end if;
  update public.company_tax_profile set vat_prorata = false, vat_prorata_pct = null where company_id = emp;
  if x is distinct from (select jsonb_object_agg(box, value) from public.conta_impuesto_390_casillas(emp, 2031)) then raise exception 'PRUEBA PRO1 · g: quitar la prorrata mueve un año presentado.'; end if;
  update public.company_tax_profile set vat_prorata = true, vat_prorata_pct = 25 where company_id = emp;
  if x is distinct from (select jsonb_object_agg(box, value) from public.conta_impuesto_390_casillas(emp, 2031)) then raise exception 'PRUEBA PRO1 · g: cambiar el %% mueve un año presentado.'; end if;
  -- … ni poniéndola después: un año presentado sin prorrata sigue sin ella (y el siguiente sí la lleva)
  update public.tax_return_check set detail = detail - 'tipo' where company_id = emp and check_key = 'prorrata';
  if exists (select 1 from public._conta_prorrata(emp, 2031)) or not exists (select 1 from public._conta_prorrata(emp, 2032)) then raise exception 'PRUEBA PRO1 · g: ponerla después llega a un año presentado sin ella.'; end if;
  if (select value from public.conta_impuesto_390_casillas(emp, 2031) where box = '49') is distinct from 87.33 then raise exception 'PRUEBA PRO1 · g: el 390 de un año sin prorrata cambia al ponerla.'; end if;
  -- quien no lleva la empresa, ni mira ni toca
  perform set_config('request.jwt.claims', '{"sub":"c0e2ffff-0000-4000-8000-0000000000ff","role":"authenticated"}', true);
  begin
    perform public.conta_prorrata_de(emp, 2031); raise exception 'PRUEBA PRO1 · g: la ve quien no debe.';
  exception when sqlstate '42501' then null; end;
  begin
    perform public.conta_prorrata_poner(emp, 2032, 'G', 10, null); raise exception 'PRUEBA PRO1 · g: la cambia quien no debe.';
  exception when sqlstate '42501' then null; end;
  raise notice 'PRO1 · g · el año siguiente, lo presentado y quien no debe ✓';
end $$;

-- ── h · Como usuario: los permisos de verdad ──
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; v_n int;
begin
  perform public.conta_prorrata_poner(emp, 2032, 'G', 40, null);
  if (public.conta_prorrata_de(emp, 2032)->>'provisional')::numeric is distinct from 40 then raise exception 'PRUEBA PRO1 · h: lo guardado no se lee.'; end if;
  perform public.conta_impuesto_303_desde_libro(emp, 2031, '4T');
  begin
    select count(*) into v_n from public.conta_prorrata_ejercicio; raise exception 'PRUEBA PRO1 · h: la tabla se lee sin pasar por su función.';
  exception when insufficient_privilege then null; end;
  begin
    perform public._conta_prorrata(emp, 2031); raise exception 'PRUEBA PRO1 · h: la función de dentro se puede llamar desde fuera.';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
  raise notice 'PRUEBA PRO1: en verde (a, b, c, d, e, f, g y h).';
end $$;
rollback;
