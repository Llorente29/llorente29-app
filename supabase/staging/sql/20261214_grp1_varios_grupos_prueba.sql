-- supabase/staging/sql/20261214_grp1_varios_grupos_prueba.sql
--
-- SOLO STAGING. Prueba del GRP1 (20261214T0850_grp1_lineas y 20261214T0851_grp1_leer_lineas), que el ensayo de staging pone
-- delante en la misma sesión. Todo en una transacción con ROLLBACK: staging no cambia.
-- Lo que añade la 0850: la tabla public.conta_estimacion_linea y las funciones public._conta_estimacion_totales,
-- public._conta_estimacion_lineas_escribir y public.conta_estimacion_guardar_lineas. Lo que cambia la 0851: los disparadores
-- de la primera línea en public.conta_estimacion_grupo y public.conta_estimacion_emitida, y las funciones
-- public.conta_estimacion_traer_erp10 y public.conta_estimacion_traer_erp10_ingresos (traen las repartidas).
--
-- En la gestoría de ejemplo del núcleo (semillas K02, K04 y K05), como su usuario. Todo inventado (T11). Por sus caminos
-- (regla 10: guardar, borrar, traer y deshacer):
--   1. Lo que ya estaba guardado tiene su línea única como primera (la que guardó la 0851 o el disparador).
--   2. Guardar con un grupo (el de siempre): la primera línea es la factura entera; cambiar su grupo cambia la línea.
--   3. Guardar repartida en dos grupos: dos líneas que suman la factura (base, I.V.A., retención y total); si no suman la
--      base, para con su frase y no deja nada a medias; volver a un grupo, una línea.
--   4. Borrar (quitarla de los libros) y Deshacer de «Guardar las marcadas»: sus líneas se van con ella.
--   5. Traer de ERP10: la que esperaba en una traída anterior entra en la siguiente con sus dos líneas, sin duplicar; la
--      que no suma su base no entra y se dice; el ensayo no escribe nada; otra vez, «ya estaba». Un otro gasto repartido,
--      con sus dos líneas.
--   6. Las emitidas de ERP10 repartidas (con sus líneas) y un otro ingreso repartido.
--   7. «Revisar el banco» (su deshacer quita la guardada): las líneas se van con ella; la comprobación del IMP2 da el mismo
--      total de antes.
--   8. Las vueltas atrás (los ficheros de verdad), con datos dentro.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA GRP1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regclass('public.conta_estimacion_linea') is null or to_regprocedure('public._conta_estimacion_linea_primera()') is null then
    raise exception 'PRUEBA GRP1 · 0: faltan la 20261214T0850 y la 20261214T0851 delante.';
  end if;
end $$;
set local statement_timeout = '60s';

-- 0 · La empresa en estimación, su actividad 1 de ERP10, un proveedor y tres facturas recibidas propuestas (inventadas)
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
begin
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (emp, a, 'directa_simplificada')
  on conflict (company_id) do update set tax_regime = 'directa_simplificada';
  update public.company_activity set erp10_number = null where company_id = emp and erp10_number = 1;
  insert into public.company_activity (id, account_id, company_id, kind, cnae_version, description, is_main, erp10_number, vat_regime, income_group, expense_group)
  values ('c0e2ec09-0000-4000-8000-0000000000a1', a, emp, 'professional', '2025', 'ACTIVIDAD DE PRUEBA GRP1',
          not exists (select 1 from public.company_activity where company_id = emp and is_main), 1, 'general', '01', '18');
  insert into public.supplier (id, account_id, name, tax_id) values ('c0e2ec09-0000-4000-8000-0000000000b1', a, 'PROVEEDOR DE PRUEBA GRP1', 'B00000909');
  insert into public.supplier_invoice (id, account_id, company_id, supplier_id, doc_kind, invoice_number, invoice_date, status, source,
    tax_base_total, tax_total, withholding_amount, withholding_rate_id, grand_total, needs_review, created_by_name)
  values ('c0e2ec09-0000-4000-8000-0000000000f1', a, emp, 'c0e2ec09-0000-4000-8000-0000000000b1', 'invoice', 'GRP-1', '2026-11-02', 'en_revision', 'ocr', 100, 21, 15,
          (select w.id from public.withholding_rate w where w.is_system and w.code = 'profesional' and w.rate = 15 order by w.valid_from desc nulls last limit 1), 106, false, 'Folvy'),
         ('c0e2ec09-0000-4000-8000-0000000000f2', a, emp, 'c0e2ec09-0000-4000-8000-0000000000b1', 'invoice', 'GRP-2', '2026-11-03', 'en_revision', 'ocr', 33.33, 7, null, null, 40.33, false, 'Folvy'),
         ('c0e2ec09-0000-4000-8000-0000000000f3', a, emp, 'c0e2ec09-0000-4000-8000-0000000000b1', 'invoice', 'GRP-3', '2026-11-04', 'en_revision', 'ocr', 10, 2.1, null, null, 12.1, false, 'Folvy');
end $$;
set constraints all immediate;

-- Lo que lee ERP10 (API o fichero), ya en la forma corta (inventado). La 1 va repartida en dos grupos (60 + 40 = su base);
-- la 2, repartida y mal (sus grupos suman 90 y su base 100).
create temporary table grp1_datos as select
  '[{"ejercicio":2026,"actividad":1,"numero":1,"fecha":"2026-10-02","proveedor":"PROVEEDOR DE PRUEBA GRP1 DOS","nif":"B00000910","factura":"GRP-E1","grupo":"14","grupos":[{"grupo":"14","importe":60},{"grupo":"13","importe":40}],"tramos":[{"base":100,"pct":21,"cuota":21}],"recargo":0,"retencion":{"base":100,"pct":15,"cuota":15},"total":106,"pagada":null,"importe_pagado":null},
    {"ejercicio":2026,"actividad":1,"numero":2,"fecha":"2026-10-04","proveedor":"PROVEEDOR DE PRUEBA GRP1 DOS","nif":"B00000910","factura":"GRP-E2","grupo":"14","grupos":[{"grupo":"14","importe":50},{"grupo":"13","importe":40}],"tramos":[{"base":100,"pct":21,"cuota":21}],"recargo":0,"retencion":null,"total":121,"pagada":null,"importe_pagado":null}]'::jsonb recibidas,
  '[{"ejercicio":2026,"actividad":1,"numero":1,"fecha":"2026-10-30","proveedor":"MUTUA DE PRUEBA","nif":"","grupo":"08","lineas":[{"grupo":"08","importe":50},{"grupo":"17","importe":10.5}],"concepto":"Cuota y seguro de prueba","importe":60.5,"pagada":"2026-10-30"}]'::jsonb otros,
  '[{"ejercicio":2026,"actividad":1,"numero":1,"fecha":"2026-10-15","cliente":"CLIENTE DE PRUEBA GRP1","nif":"A00000003","factura":"GRP-A1","grupo":"01","grupos":[{"grupo":"01","importe":150},{"grupo":"07","importe":50}],"concepto":"Servicios de prueba","tramos":[{"base":200,"pct":21,"cuota":42}],"recargo":0,"retencion":{"base":200,"pct":15,"cuota":30},"total":212,"cobrada":null,"importe_cobrado":null}]'::jsonb emitidas,
  '[{"ejercicio":2026,"actividad":1,"numero":1,"fecha":"2026-10-20","cliente":"","nif":"","grupo":"03","lineas":[{"grupo":"03","importe":200},{"grupo":"07","importe":100}],"concepto":"Subvención de prueba","importe":300,"cobrada":null}]'::jsonb otros_ingresos;
grant select on grp1_datos to authenticated;
create temporary table grp1_antes (n_sin_lineas int);
grant all on grp1_antes to authenticated;

select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;

-- 1 · Lo ya guardado tiene su primera línea
do $$ begin
  if exists (select 1 from public.conta_estimacion_grupo g where not exists (select 1 from public.conta_estimacion_linea l where l.grupo_id = g.id))
     or exists (select 1 from public.conta_estimacion_emitida e where not exists (select 1 from public.conta_estimacion_linea l where l.emitida_id = e.id)) then
    raise exception 'PRUEBA GRP1 · 1: hay facturas guardadas sin su primera línea.';
  end if;
  if exists (select 1 from public.conta_estimacion_grupo g join public.conta_estimacion_linea l on l.grupo_id = g.id and l.posicion = 1 where l.grupo <> g.grupo) then
    raise exception 'PRUEBA GRP1 · 1: alguna primera línea no lleva el grupo de su factura.';
  end if;
  raise notice 'GRP1 · 1 · lo ya guardado: su línea única es la primera ✓';
end $$;

-- 2 · Guardar con un grupo: la primera línea es la factura entera; cambiar el grupo cambia la línea
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; f1 constant uuid := 'c0e2ec09-0000-4000-8000-0000000000f1'; l record;
begin
  perform public.conta_estimacion_guardar(emp, 'recibida', f1, '14', null, null, 'Prueba GRP1');
  select count(*) n, min(grupo) g, sum(base) b, sum(iva) i, sum(retencion) r into l from public.conta_estimacion_linea where grupo_id = (select id from public.conta_estimacion_grupo where documento_id = f1);
  if l.n <> 1 or l.g <> '14' or l.b <> 100 or l.i <> 21 or l.r <> 15 then raise exception 'PRUEBA GRP1 · 2: la primera línea no es la factura entera: %', row_to_json(l); end if;
  perform public.conta_estimacion_guardar(emp, 'recibida', f1, '18', null, null, 'Prueba GRP1');
  if (select grupo from public.conta_estimacion_linea where grupo_id = (select id from public.conta_estimacion_grupo where documento_id = f1)) <> '18' then
    raise exception 'PRUEBA GRP1 · 2: cambiar el grupo no cambia la primera línea';
  end if;
  raise notice 'GRP1 · 2 · guardar con un grupo: la línea es la factura; cambiar el grupo, la cambia ✓';
end $$;

-- 3 · Guardar repartida en dos grupos; si no suman la base, para; volver a uno
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; f1 constant uuid := 'c0e2ec09-0000-4000-8000-0000000000f1'; f2 constant uuid := 'c0e2ec09-0000-4000-8000-0000000000f2';
  r jsonb; l record; v_num int;
begin
  v_num := (select numero from public.conta_estimacion_grupo where documento_id = f1);
  r := public.conta_estimacion_guardar_lineas(emp, 'recibida', f1, '[{"grupo":"14","importe":"60"},{"grupo":"13","concepto":"Reparación","importe":"40"}]'::jsonb, null, null, 'Prueba GRP1');
  if (r ->> 'lineas')::int <> 2 or (r ->> 'numero')::int <> v_num or position('repartida en 2 grupos' in r ->> 'texto') = 0 then raise exception 'PRUEBA GRP1 · 3: %', r; end if;
  select count(*) n, sum(base) b, sum(iva) i, sum(retencion) rt, sum(base + iva + recargo - retencion) t,
         string_agg(grupo || ':' || base || ':' || iva || ':' || retencion, ' ' order by posicion) d into l
    from public.conta_estimacion_linea where grupo_id = (select id from public.conta_estimacion_grupo where documento_id = f1);
  if l.n <> 2 or l.b <> 100 or l.i <> 21 or l.rt <> 15 or l.t <> 106 or l.d <> '14:60.00:12.60:9.00 13:40.00:8.40:6.00' then
    raise exception 'PRUEBA GRP1 · 3: las dos líneas no suman la factura: %', row_to_json(l);
  end if;
  if (select grupo from public.conta_estimacion_grupo where documento_id = f1) <> '14' then raise exception 'PRUEBA GRP1 · 3: el grupo de la guardada no es el de su primera línea'; end if;
  -- El céntimo que sobra va a la última: 33,33 en tres partes de 11,11 con 7 de I.V.A.
  perform public.conta_estimacion_guardar_lineas(emp, 'recibida', f2, '[{"grupo":"15","importe":"11.11"},{"grupo":"16","importe":"11.11"},{"grupo":"18","importe":"11.11"}]'::jsonb, null, null, null);
  select sum(iva) i, string_agg(iva::text, ' ' order by posicion) d into l from public.conta_estimacion_linea where grupo_id = (select id from public.conta_estimacion_grupo where documento_id = f2);
  if l.i <> 7 or l.d <> '2.33 2.33 2.34' then raise exception 'PRUEBA GRP1 · 3: el I.V.A. repartido no suma el de la factura: %', row_to_json(l); end if;
  -- No suman la base: para, y la factura sigue como estaba (las dos líneas).
  begin
    perform public.conta_estimacion_guardar_lineas(emp, 'recibida', f1, '[{"grupo":"14","importe":"60"},{"grupo":"13","importe":"30"}]'::jsonb, null, null, null);
    raise exception 'PRUEBA GRP1 · 3: ha guardado líneas que no suman la base';
  exception when sqlstate '22023' then
    if position('tienen que sumar lo mismo' in sqlerrm) = 0 then raise; end if;
  end;
  if (select count(*) from public.conta_estimacion_linea where grupo_id = (select id from public.conta_estimacion_grupo where documento_id = f1)) <> 2 then
    raise exception 'PRUEBA GRP1 · 3: el guardar que para ha dejado algo a medias';
  end if;
  -- Un grupo que no existe: para.
  begin
    perform public.conta_estimacion_guardar_lineas(emp, 'recibida', f1, '[{"grupo":"14","importe":"60"},{"grupo":"99","importe":"40"}]'::jsonb, null, null, null);
    raise exception 'PRUEBA GRP1 · 3: ha guardado un grupo que no existe';
  exception when sqlstate '22023' then null;
  end;
  -- Volver a un grupo: una línea, la factura entera.
  perform public.conta_estimacion_guardar_lineas(emp, 'recibida', f1, '[{"grupo":"14","importe":"100"}]'::jsonb, null, null, null);
  if (select count(*) from public.conta_estimacion_linea where grupo_id = (select id from public.conta_estimacion_grupo where documento_id = f1)) <> 1 then
    raise exception 'PRUEBA GRP1 · 3: volver a un grupo no deja una línea';
  end if;
  perform public.conta_estimacion_guardar_lineas(emp, 'recibida', f1, '[{"grupo":"14","importe":"60"},{"grupo":"13","importe":"40"}]'::jsonb, null, null, null);
  raise notice 'GRP1 · 3 · guardar repartida: dos líneas que suman la factura; si no suman, para entera; volver a un grupo ✓';
end $$;

-- 4 · Borrar y Deshacer: las líneas se van con la factura
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; f1 constant uuid := 'c0e2ec09-0000-4000-8000-0000000000f1'; f2 constant uuid := 'c0e2ec09-0000-4000-8000-0000000000f2'; f3 constant uuid := 'c0e2ec09-0000-4000-8000-0000000000f3';
  r jsonb; v_gid uuid;
begin
  v_gid := (select id from public.conta_estimacion_grupo where documento_id = f1);
  perform public.conta_estimacion_grupo_poner(emp, 'recibida', f1, null, null, null);
  if exists (select 1 from public.conta_estimacion_linea where grupo_id = v_gid) then raise exception 'PRUEBA GRP1 · 4: Borrar deja sus líneas'; end if;
  r := public.conta_estimacion_guardar_varias(emp, 'recibida', jsonb_build_array(jsonb_build_object('id', f1, 'grupo', '14'), jsonb_build_object('id', f3, 'grupo', '15')), null);
  if (select count(*) from public.conta_estimacion_linea l join public.conta_estimacion_grupo g on g.id = l.grupo_id where g.documento_id in (f1, f3)) <> 2 then
    raise exception 'PRUEBA GRP1 · 4: «Guardar las marcadas» no deja la primera línea de cada una';
  end if;
  perform public.conta_estimacion_quitar_varias(emp, 'recibida', array[f1, f3, f2]);
  if exists (select 1 from public.conta_estimacion_linea l where l.company_id = emp and l.grupo_id is not null
              and not exists (select 1 from public.conta_estimacion_grupo g where g.id = l.grupo_id)) then
    raise exception 'PRUEBA GRP1 · 4: el Deshacer deja líneas sueltas';
  end if;
  raise notice 'GRP1 · 4 · borrar y deshacer: las líneas se van con la factura ✓';
end $$;

-- 5 · Traer de ERP10: la que esperaba entra en la siguiente traída, con sus líneas, sin duplicar
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; act constant jsonb := '[{"numero":1,"actividad_id":"c0e2ec09-0000-4000-8000-0000000000a1"}]';
  r jsonb; n_lin int; n_si int; v_inv uuid; l record;
begin
  -- Una traída anterior: la repartida no se mandó (esperaba); solo el otro gasto, con un grupo. Así quedó antes del GRP1.
  r := public.conta_estimacion_traer_erp10(emp, '[]'::jsonb, '[{"ejercicio":2026,"actividad":1,"numero":2,"fecha":"2026-10-31","proveedor":"","nif":"","grupo":"21","concepto":"Comisión de prueba","importe":3,"pagada":null}]'::jsonb, act, false, null);
  -- Ensayo de la siguiente: dice lo que entraría y no escribe.
  select count(*) into n_lin from public.conta_estimacion_linea where company_id = emp;
  select count(*) into n_si from public.supplier_invoice where company_id = emp;
  r := public.conta_estimacion_traer_erp10(emp, (select recibidas from grp1_datos), (select otros from grp1_datos), act, true, null);
  if (r -> 'recibidas' ->> 'nuevas')::int <> 1 or (r -> 'recibidas' ->> 'repartidas')::int <> 1 or (r -> 'recibidas' ->> 'no_entran')::int <> 1
     or (r -> 'otros' ->> 'nuevos')::int <> 1 or (r -> 'otros' ->> 'repartidos')::int <> 1 then
    raise exception 'PRUEBA GRP1 · 5: el ensayo no cuenta lo que entraría: %', r;
  end if;
  if (select count(*) from public.conta_estimacion_linea where company_id = emp) <> n_lin or (select count(*) from public.supplier_invoice where company_id = emp) <> n_si then
    raise exception 'PRUEBA GRP1 · 5: el ensayo ha escrito';
  end if;
  if not exists (select 1 from jsonb_array_elements_text(r -> 'avisos') a where a like 'Recibida n.º 2 del 2026 (actividad 1): los importes de sus grupos suman 90 € y su base 100 €; no entra.') then
    raise exception 'PRUEBA GRP1 · 5: no dice por qué no entra la que no suma: %', r -> 'avisos';
  end if;
  -- De verdad.
  r := public.conta_estimacion_traer_erp10(emp, (select recibidas from grp1_datos), (select otros from grp1_datos), act, false, null);
  select k.documento_id into v_inv from public.conta_estimacion_erp10 k where k.company_id = emp and k.tipo = 'recibida' and k.ejercicio = 2026 and k.actividad = 1 and k.numero = 1;
  select count(*) n, sum(base) b, sum(iva) i, sum(retencion) rt, string_agg(grupo || ':' || base, ' ' order by posicion) d into l
    from public.conta_estimacion_linea where grupo_id = (select id from public.conta_estimacion_grupo where documento = 'recibida' and documento_id = v_inv);
  if l.n <> 2 or l.b <> 100 or l.i <> 21 or l.rt <> 15 or l.d <> '14:60.00 13:40.00' or (select grand_total from public.supplier_invoice where id = v_inv) <> 106 then
    raise exception 'PRUEBA GRP1 · 5: la repartida traída no tiene sus dos líneas: %', row_to_json(l);
  end if;
  if (select string_agg(l2.grupo || ':' || l2.importe, ' ' order by l2.posicion) from public.conta_otro_movimiento_linea l2
       join public.conta_estimacion_erp10 k on k.documento_id = l2.movimiento_id where k.company_id = emp and k.tipo = 'otro_gasto' and k.numero = 1) <> '08:50.00 17:10.50' then
    raise exception 'PRUEBA GRP1 · 5: el otro gasto repartido no tiene sus dos líneas';
  end if;
  -- Otra vez: nada nuevo, nada duplicado.
  r := public.conta_estimacion_traer_erp10(emp, (select recibidas from grp1_datos), (select otros from grp1_datos), act, false, null);
  if (r -> 'recibidas' ->> 'nuevas')::int <> 0 or (r -> 'recibidas' ->> 'ya')::int <> 1 or (r -> 'otros' ->> 'ya')::int <> 1
     or (select count(*) from public.conta_estimacion_erp10 where company_id = emp and tipo = 'recibida' and numero = 1 and ejercicio = 2026 and actividad = 1) <> 1 then
    raise exception 'PRUEBA GRP1 · 5: traer otra vez duplica: %', r;
  end if;
  raise notice 'GRP1 · 5 · traer de ERP10: la que esperaba entra con sus líneas, la que no suma no entra y se dice, sin duplicar ✓';
end $$;

-- 6 · Emitidas y otros ingresos de ERP10 repartidos
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; act constant jsonb := '[{"numero":1,"actividad_id":"c0e2ec09-0000-4000-8000-0000000000a1"}]';
  r jsonb; l record; v_e uuid;
begin
  r := public.conta_estimacion_traer_erp10_ingresos(emp, (select emitidas from grp1_datos), (select otros_ingresos from grp1_datos), act, false, null);
  if (r -> 'emitidas' ->> 'repartidas')::int <> 1 or (r -> 'otros' ->> 'repartidos')::int <> 1 then raise exception 'PRUEBA GRP1 · 6: %', r; end if;
  select id into v_e from public.conta_estimacion_emitida where company_id = emp and factura = 'GRP-A1';
  select count(*) n, sum(base) b, sum(iva) i, sum(retencion) rt, string_agg(grupo || ':' || base || ':' || iva || ':' || retencion, ' ' order by posicion) d into l
    from public.conta_estimacion_linea where emitida_id = v_e;
  if l.n <> 2 or l.b <> 200 or l.i <> 42 or l.rt <> 30 or l.d <> '01:150.00:31.50:22.50 07:50.00:10.50:7.50' then
    raise exception 'PRUEBA GRP1 · 6: la emitida repartida no tiene sus dos líneas: %', row_to_json(l);
  end if;
  if (select string_agg(l2.grupo || ':' || l2.importe, ' ' order by l2.posicion) from public.conta_otro_movimiento_linea l2
       join public.conta_estimacion_erp10 k on k.documento_id = l2.movimiento_id where k.company_id = emp and k.tipo = 'otro_ingreso') <> '03:200.00 07:100.00' then
    raise exception 'PRUEBA GRP1 · 6: el otro ingreso repartido no tiene sus dos líneas';
  end if;
  -- La comprobación del IMP2: la emitida, con su total de siempre; el otro ingreso, con la suma de sus líneas.
  if (select total from public.conta_importar_empresa_erp10_comprobar(emp) where tipo = 'emitida' and numero = 1) <> 212
     or (select total from public.conta_importar_empresa_erp10_comprobar(emp) where tipo = 'otro_ingreso' and numero = 1) <> 300 then
    raise exception 'PRUEBA GRP1 · 6: la comprobación del IMP2 cambia el total de una repartida';
  end if;
  raise notice 'GRP1 · 6 · emitidas y otros ingresos de ERP10 repartidos, con sus líneas y su total de siempre ✓';
end $$;

-- 7 · «Revisar el banco» quita una guardada al deshacer (delete de conta_estimacion_grupo): las líneas se van con ella
reset role;
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; v_inv uuid; v_gid uuid;
begin
  select k.documento_id into v_inv from public.conta_estimacion_erp10 k where k.company_id = emp and k.tipo = 'recibida' and k.numero = 1 and k.ejercicio = 2026;
  v_gid := (select id from public.conta_estimacion_grupo where documento = 'recibida' and documento_id = v_inv);
  delete from public.conta_estimacion_grupo where company_id = emp and documento = 'recibida' and documento_id = any(array[v_inv]);
  if exists (select 1 from public.conta_estimacion_linea where grupo_id = v_gid) then raise exception 'PRUEBA GRP1 · 7: el deshacer del banco deja las líneas'; end if;
  -- Y guardar desde el banco (un insert con un grupo) deja su primera línea.
  insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, grupo, cobro_fecha, cobro_medio)
  values ('c0e20000-0000-4000-8000-0000000000e0', emp, 'recibida', v_inv, '14', '2026-10-05', 'Cargo en cuenta');
  if (select count(*) from public.conta_estimacion_linea l join public.conta_estimacion_grupo g on g.id = l.grupo_id where g.documento_id = v_inv) <> 1 then
    raise exception 'PRUEBA GRP1 · 7: guardar desde el banco no deja la primera línea';
  end if;
  raise notice 'GRP1 · 7 · el banco: guardar deja la primera línea y deshacer se lleva las líneas ✓';
end $$;

-- 8 · Las vueltas atrás, con datos dentro (primero la de la 0851, después la de la 0850)
\i supabase/vuelta-atras/20261214T0851_grp1_leer_lineas.down.sql
\i supabase/vuelta-atras/20261214T0850_grp1_lineas.down.sql
do $$ begin
  if to_regclass('public.conta_estimacion_linea') is not null
     or to_regprocedure('public.conta_estimacion_guardar_lineas(uuid,text,uuid,jsonb,uuid,jsonb,text)') is not null
     or to_regprocedure('public._conta_estimacion_linea_primera()') is not null
     or exists (select 1 from pg_trigger where tgname in ('conta_estimacion_grupo_linea_primera', 'conta_estimacion_emitida_linea_primera')) then
    raise exception 'PRUEBA GRP1 · 8: la vuelta atrás deja algo.';
  end if;
  if position('grupos' in pg_get_functiondef('public.conta_estimacion_traer_erp10(uuid,jsonb,jsonb,jsonb,boolean,text)'::regprocedure)) > 0
     or position('repartid' in pg_get_functiondef('public.conta_estimacion_traer_erp10_ingresos(uuid,jsonb,jsonb,jsonb,boolean,text)'::regprocedure)) > 0
     or not exists (select 1 from public.conta_estimacion_emitida where factura = 'GRP-A1') then
    raise exception 'PRUEBA GRP1 · 8: la vuelta atrás no deja las funciones de traer como antes, o se ha llevado lo traído.';
  end if;
  raise notice 'GRP1 · 8 · vueltas atrás con datos: no queda nada de lo añadido y lo traído sigue ✓';
end $$;
select 'PRUEBA GRP1: todo en verde' as resultado;

rollback;
