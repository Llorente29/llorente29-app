-- supabase/staging/sql/20261214_bie1_bienes_prueba.sql
--
-- SOLO STAGING. Prueba del BIE1 (20261214T1730), que el ensayo de staging pone delante en la misma sesión. Todo en una
-- transacción con ROLLBACK: staging no cambia. La 1730 solo añade: public.conta_estimacion_bien,
-- public.conta_estimacion_bien_amortizacion, public.conta_estimacion_personal y public.conta_estimacion_actividad_meses, y las
-- funciones public.conta_importar_empresa_erp10_bienes, public.conta_importar_empresa_erp10_bienes_recuento,
-- public.conta_estimacion_bien_guardar, public.conta_estimacion_bien_baja y public.conta_estimacion_bien_borrar.
--
-- En la gestoría de ejemplo del núcleo (semillas K02, K04 y K05), como su usuario. Todo inventado (T11). Por sus caminos:
--   1. Traer de ERP10 (la importación): 2 bienes, 3 amortizaciones, 1 mes de personal y 1 año de meses; uno de una actividad que
--      no está entra sin actividad y lo dice; el personal de una actividad que no está no entra y lo dice. Otra vez lo mismo:
--      nada nuevo, todo «ya».
--   2. El recuento de la comprobación: filas y cifras iguales a lo mandado.
--   3. Inmovilizado: dar de alta (coge el siguiente código), cambiar, vender (con su importe), deshacer, dar de baja y borrar;
--      lo que no vale (residual mayor que el precio, sin fecha, una venta antes de la puesta en funcionamiento, el bien de otra
--      empresa) para con su frase.
--   4. Lo que ve el usuario (las reglas de acceso): sus filas, y las de otra cuenta no.
--   5. La vuelta atrás (el fichero de verdad), con datos dentro.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA BIE1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regclass('public.conta_estimacion_bien') is null or to_regprocedure('public.conta_importar_empresa_erp10_bienes(uuid,jsonb,jsonb,jsonb,jsonb)') is null then
    raise exception 'PRUEBA BIE1 · 0: falta la 20261214T1730 delante.';
  end if;
end $$;
set local statement_timeout = '60s';

-- 0 · Un autónomo de prueba en estimación directa, con sus actividades 1 y 2 de ERP10; y otra empresa suya.
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0';
  emp constant uuid := 'b1e1a4a4-0000-4000-8000-0000000000e9'; otra constant uuid := 'b1e1a4a4-0000-4000-8000-0000000000ea';
begin
  insert into public.company (id, account_id, legal_name, tax_id, tax_id_type, entity_kind, is_active)
  values (emp, a, 'AUTONOMO DE PRUEBA BIE1', '00000000T', 'nif_es', 'self_employed', true),
         (otra, a, 'OTRO AUTONOMO DE PRUEBA BIE1', 'B00000000', 'nif_es', 'self_employed', true);
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (emp, a, 'directa_simplificada'), (otra, a, 'directa_simplificada');
  insert into public.company_activity (id, account_id, company_id, kind, description, is_main, erp10_number, started_on) values
    ('b1e1a4a4-0000-4000-8000-0000000000a1', a, emp, 'professional', 'ACTIVIDAD 1 DE PRUEBA BIE1', false, 1, '2019-01-01'),
    ('b1e1a4a4-0000-4000-8000-0000000000a2', a, emp, 'professional', 'ACTIVIDAD 2 DE PRUEBA BIE1', true, 2, '2023-01-01');
end $$;
create temporary table bie1 (clave text primary key, valor text);
grant all on bie1 to authenticated;

select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;

-- 1 · Traer de ERP10, y otra vez
do $$
declare emp constant uuid := 'b1e1a4a4-0000-4000-8000-0000000000e9'; r jsonb; r2 jsonb;
  b jsonb := '[{"codigo":1,"descripcion":"EQUIPO DE PRUEBA","actividad":2,"fecha_funcionamiento":"2024-02-20","precio":1000,"valor_residual":0,"porcentaje":26,"grupo_tabla":5,"inmaterial":false,"erp10":{"TIP":1,"TIPINM":1}},
               {"codigo":2,"descripcion":"PROGRAMA DE PRUEBA","actividad":9,"fecha_funcionamiento":"2025-01-20","precio":500,"valor_residual":100,"porcentaje":26,"inmaterial":true,"erp10":{"TIP":1,"TIPINM":2}}]';
  am jsonb := '[{"codigo":1,"ejercicio":2024,"importe":224.48,"porcentaje":26},{"codigo":1,"ejercicio":2025,"importe":260,"porcentaje":26},{"codigo":2,"ejercicio":2025,"importe":98.6,"porcentaje":26}]';
  pe jsonb := '[{"ejercicio":2024,"mes":1,"actividad":2,"linea":1,"trabajadores":1,"sueldo":1000,"seguridad_social":330,"cuota_irpf":150},{"ejercicio":2024,"mes":2,"actividad":9,"linea":1,"sueldo":5}]';
  me jsonb := '[{"ejercicio":2024,"actividad":2,"meses":[1,2,3],"cerrado":"*"}]';
begin
  r := public.conta_importar_empresa_erp10_bienes(emp, b, am, pe, me);
  if (r->>'bienes')::int <> 2 or (r->>'amortizaciones')::int <> 3 or (r->>'personal')::int <> 1 or (r->>'meses')::int <> 1 then raise exception 'PRUEBA BIE1 · 1: no ha traído lo que tocaba: %', r; end if;
  if r->'avisos' ->> 0 not like 'Bien de inversión 2%entra sin actividad.' or r->'avisos' ->> 1 not like 'Personal de 2/2024%no entra.' then raise exception 'PRUEBA BIE1 · 1: los avisos no son los esperados: %', r->'avisos'; end if;
  if not exists (select 1 from public.conta_estimacion_bien where company_id = emp and codigo = 2 and actividad_id is null and inmaterial and valor_residual = 100 and origen = 'erp10') then raise exception 'PRUEBA BIE1 · 1: el bien 2 no está como se mandó.'; end if;
  if not exists (select 1 from public.conta_estimacion_actividad_meses where company_id = emp and meses = '{1,2,3}'::smallint[] and cerrado = '*') then raise exception 'PRUEBA BIE1 · 1: los meses no están.'; end if;
  r2 := public.conta_importar_empresa_erp10_bienes(emp, b, am, pe, me);
  if (r2->>'bienes')::int <> 0 or (r2->>'bienes_ya')::int <> 2 or (r2->>'amortizaciones_ya')::int <> 3 or (r2->>'personal_ya')::int <> 1 or (r2->>'meses_ya')::int <> 1 then raise exception 'PRUEBA BIE1 · 1: la segunda vez ha traído algo: %', r2; end if;
  raise notice 'BIE1 · 1 · traer de ERP10: 2 bienes, 3 amortizaciones, 1 mes de personal y 1 año de meses; los avisos; otra vez, todo «ya» ✓';
end $$;

-- 2 · El recuento (con la clave de servicio)
reset role;
do $$
declare r jsonb := public.conta_importar_empresa_erp10_bienes_recuento('b1e1a4a4-0000-4000-8000-0000000000e9');
begin
  if r->'016' <> '{"filas": 2, "importe": 1500}'::jsonb or r->'017' <> '{"filas": 3, "importe": 583.08}'::jsonb or r->'018' <> '{"filas": 1, "importe": 1330}'::jsonb or r->'092' <> '{"filas": 1, "importe": 3}'::jsonb then
    raise exception 'PRUEBA BIE1 · 2: el recuento no cuadra con lo mandado: %', r;
  end if;
  raise notice 'BIE1 · 2 · el recuento: 2 bienes / 1.500, 3 amortizaciones / 583,08, 1 mes / 1.330 de gasto (sin la retención), 3 meses ✓';
end $$;
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;

-- 3 · Inmovilizado: alta, cambio, venta, deshacer, baja, borrar; y lo que no vale
do $$
declare emp constant uuid := 'b1e1a4a4-0000-4000-8000-0000000000e9'; otra constant uuid := 'b1e1a4a4-0000-4000-8000-0000000000ea'; r jsonb; v_id uuid; v_ok boolean;
begin
  r := public.conta_estimacion_bien_guardar(emp, '{"descripcion":"PORTATIL DE PRUEBA","fecha_funcionamiento":"2026-03-01","precio":"1299.00","valor_residual":"0","porcentaje":"26","grupo_tabla":5,"actividad_id":"b1e1a4a4-0000-4000-8000-0000000000a2"}');
  v_id := (r->>'id')::uuid;
  if (r->>'codigo')::int <> 3 or r->>'texto' not like 'Guardado: bien n.º 3, «PORTATIL DE PRUEBA», 1.299,00 € al 26%' then raise exception 'PRUEBA BIE1 · 3: el alta no dice lo que tocaba: %', r; end if;
  r := public.conta_estimacion_bien_guardar(emp, jsonb_build_object('id', v_id, 'descripcion', 'PORTATIL DE PRUEBA 2', 'fecha_funcionamiento', '2026-03-01', 'precio', '1300', 'porcentaje', '20'));
  if not exists (select 1 from public.conta_estimacion_bien where id = v_id and descripcion = 'PORTATIL DE PRUEBA 2' and precio = 1300 and porcentaje = 20 and actividad_id is null) then raise exception 'PRUEBA BIE1 · 3: el cambio no se ha guardado.'; end if;
  r := public.conta_estimacion_bien_baja(emp, v_id, '2026-10-15', 'venta', 700);
  if r->>'texto' <> 'Vendido: el bien n.º 3 deja de amortizarse el 15/10/2026 (vendido por 700,00 €).' then raise exception 'PRUEBA BIE1 · 3: la venta dice %', r->>'texto'; end if;
  r := public.conta_estimacion_bien_baja(emp, v_id, null, 'baja', null);
  if exists (select 1 from public.conta_estimacion_bien where id = v_id and (fecha_baja is not null or importe_venta is not null)) then raise exception 'PRUEBA BIE1 · 3: deshacer no ha quitado la venta.'; end if;
  r := public.conta_estimacion_bien_baja(emp, v_id, '2026-11-30', 'baja', null);
  if not exists (select 1 from public.conta_estimacion_bien where id = v_id and motivo_baja = 'baja' and importe_venta is null) then raise exception 'PRUEBA BIE1 · 3: la baja no está.'; end if;
  -- Lo que no vale
  v_ok := false; begin perform public.conta_estimacion_bien_guardar(emp, '{"descripcion":"X","fecha_funcionamiento":"2026-01-01","precio":"100","valor_residual":"200"}'); exception when others then v_ok := sqlerrm like 'El valor residual va de 0 al precio%'; end;
  if not v_ok then raise exception 'PRUEBA BIE1 · 3: un residual mayor que el precio ha pasado.'; end if;
  v_ok := false; begin perform public.conta_estimacion_bien_guardar(emp, '{"descripcion":"X","precio":"100"}'); exception when others then v_ok := sqlerrm like 'Pon la fecha de puesta en funcionamiento%'; end;
  if not v_ok then raise exception 'PRUEBA BIE1 · 3: un bien sin fecha ha pasado.'; end if;
  v_ok := false; begin perform public.conta_estimacion_bien_baja(emp, v_id, '2020-01-01', 'venta', 1); exception when others then v_ok := sqlerrm like 'La fecha de la venta no puede ser anterior%'; end;
  if not v_ok then raise exception 'PRUEBA BIE1 · 3: una venta anterior a la puesta en funcionamiento ha pasado.'; end if;
  v_ok := false; begin perform public.conta_estimacion_bien_borrar(otra, v_id); exception when others then v_ok := sqlerrm = 'Ese bien no es de esta empresa.'; end;
  if not v_ok then raise exception 'PRUEBA BIE1 · 3: se ha podido borrar el bien desde otra empresa.'; end if;
  r := public.conta_estimacion_bien_borrar(emp, v_id);
  if r->>'texto' <> 'Borrado: bien n.º 3, «PORTATIL DE PRUEBA 2», con su amortización.' or exists (select 1 from public.conta_estimacion_bien where id = v_id) then raise exception 'PRUEBA BIE1 · 3: borrar dice %', r->>'texto'; end if;
  raise notice 'BIE1 · 3 · Inmovilizado: alta (n.º 3), cambio, venta, deshacer, baja y borrar, cada uno con su frase; lo que no vale, parado ✓';
end $$;

-- 4 · Lo que ve el usuario: lo suyo sí; con otra cuenta, nada
do $$ begin
  if (select count(*) from public.conta_estimacion_bien where company_id = 'b1e1a4a4-0000-4000-8000-0000000000e9') <> 2
     or (select count(*) from public.conta_estimacion_bien_amortizacion where company_id = 'b1e1a4a4-0000-4000-8000-0000000000e9') <> 3 then
    raise exception 'PRUEBA BIE1 · 4: el usuario de la cuenta no ve sus bienes.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000dead","role":"authenticated"}', true);
do $$ begin
  if exists (select 1 from public.conta_estimacion_bien) or exists (select 1 from public.conta_estimacion_personal) or exists (select 1 from public.conta_estimacion_actividad_meses) then
    raise exception 'PRUEBA BIE1 · 4: alguien de fuera de la cuenta ve los bienes o el personal.';
  end if;
  raise notice 'BIE1 · 4 · las reglas de acceso: la cuenta ve lo suyo y nadie de fuera ve nada ✓';
end $$;
reset role;

-- 5 · La vuelta atrás, con datos dentro
\i supabase/vuelta-atras/20261214T1730_bie1_bienes_de_inversion.down.sql
do $$ begin
  if to_regclass('public.conta_estimacion_bien') is not null or to_regclass('public.conta_estimacion_personal') is not null
     or to_regprocedure('public.conta_importar_empresa_erp10_bienes(uuid,jsonb,jsonb,jsonb,jsonb)') is not null then
    raise exception 'PRUEBA BIE1 · 5: la vuelta atrás ha dejado algo.';
  end if;
  raise notice 'BIE1 · 5 · la vuelta atrás con datos: fuera las cuatro tablas y las cinco funciones ✓';
end $$;
select 'PRUEBA BIE1: todo en verde' as resultado;

rollback;
