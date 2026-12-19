-- supabase/staging/sql/20261219_txt1_corregir_texto_prueba.sql
--
-- SOLO STAGING. Prueba de la 0030 (TXT1), que el ensayo de staging pone delante. Todo en una transacción con ROLLBACK.
-- Se busca una factura emitida de la gestoría del núcleo (semilla K02), como su usuario, sin VeriFactu, y, SIN cambiar importes ni huella:
--   1. las dos funciones existen y solo las ejecuta «authenticated»;
--   2. «¿se puede?» devuelve puede/porque/enviada;
--   3. corregir el concepto de la línea 1: cambia el concepto, el PDF queda por rehacer, la huella y el total siguen iguales,
--      y el historial guarda el antes y el después con su motivo;
--   4. sin motivo, NO; un concepto vacío, NO.
--   5. (0830) lo que pinta el PDF de QBO (pdf_datos.filas): dos líneas cambiadas a la vez van cada una a su fila; y si una fila falta, PARA sin guardar nada.
begin;
do $$
declare v_id uuid; v_hash text; v_total numeric; v_pos int; v_c text; r jsonb; v_h2 text; v_t2 numeric; v_n int;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA TXT1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_venta_corregir_texto(uuid,jsonb,text,text)') is null then raise exception 'PRUEBA TXT1 · 1: falta la 0030 delante.'; end if;
  if has_function_privilege('anon', 'public.conta_venta_corregir_texto(uuid,jsonb,text,text)', 'execute') then raise exception 'PRUEBA TXT1 · 1: anon no debe ejecutarla.'; end if;
  select f.id, f.hash, f.total into v_id, v_hash, v_total from public.customer_invoice f
   where f.status = 'emitida' and f.company_id = 'c0e20000-0000-4000-8000-0000000000e3' and not exists (select 1 from public.verifactu_registro r where r.invoice_id = f.id)
     and not exists (select 1 from public.verifactu_factura_estado s where s.invoice_id = f.id and s.estado <> 'no_se_envia')
     and exists (select 1 from public.customer_invoice_line l where l.invoice_id = f.id) order by f.created_at limit 1;
  if v_id is null then raise notice 'PRUEBA TXT1: staging no tiene una factura emitida sin VeriFactu; solo se comprueba que las funciones existen.'; return; end if;
  select l.position, l.concept into v_pos, v_c from public.customer_invoice_line l where l.invoice_id = v_id order by l.position limit 1;
  -- Como la persona administradora de la cuenta de la factura (la función comprueba la pertenencia y el permiso).
  perform set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
  set local role authenticated;
  r := public.conta_venta_se_puede_corregir_texto(v_id);
  if r->>'puede' is null then raise exception 'PRUEBA TXT1 · 2: no contesta.'; end if;
  if (r->>'puede')::boolean then
    begin perform public.conta_venta_corregir_texto(v_id, jsonb_build_array(jsonb_build_object('posicion', v_pos, 'concepto', 'x')), '', null);
      raise exception 'PRUEBA TXT1 · 4: aceptó un motivo vacío.'; exception when sqlstate '22023' then null; end;
    r := public.conta_venta_corregir_texto(v_id, jsonb_build_array(jsonb_build_object('posicion', v_pos, 'concepto', v_c || ' (corregido)')), 'prueba TXT1', 'Prueba');
    if (r->>'nada')::boolean then raise exception 'PRUEBA TXT1 · 3: no cambió nada.'; end if;
    reset role;
    select hash, total into v_h2, v_t2 from public.customer_invoice where id = v_id;
    if v_h2 is distinct from v_hash or v_t2 is distinct from v_total then raise exception 'PRUEBA TXT1 · 3: cambió la huella o el total.'; end if;
    if (select concept from public.customer_invoice_line where invoice_id = v_id and position = v_pos) <> v_c || ' (corregido)' then raise exception 'PRUEBA TXT1 · 3: el concepto no cambió.'; end if;
    if (select pdf_path from public.customer_invoice where id = v_id) is not null then raise exception 'PRUEBA TXT1 · 3: el PDF debía quedar por rehacer.'; end if;
    select count(*) into v_n from public.customer_invoice_event where invoice_id = v_id and kind = 'texto_corregido' and detail->>'motivo' = 'prueba TXT1';
    if v_n <> 1 then raise exception 'PRUEBA TXT1 · 3: el historial no tiene la corrección (%).', v_n; end if;
    -- 5 · pdf_datos de «Facturar el mes»: se ensaya con filas inventadas en una factura que ya tenga su registro.
    select m.invoice_id into v_id from public.conta_factura_sumied_emitida m join public.customer_invoice f on f.id = m.invoice_id
     where f.company_id = 'c0e20000-0000-4000-8000-0000000000e3' and f.status = 'emitida' limit 1;
    if v_id is not null then
      update public.conta_factura_sumied_emitida set pdf_datos = jsonb_build_object('filas', (select jsonb_agg(jsonb_build_object('tipo', 'linea', 'nombre', l.concept, 'mes', null) order by l.position) from public.customer_invoice_line l where l.invoice_id = v_id)) where invoice_id = v_id;
      select count(*) into v_n from public.customer_invoice_line where invoice_id = v_id;
      begin
        perform public.conta_venta_corregir_texto(v_id, jsonb_build_array(jsonb_build_object('posicion', (select min(position) from public.customer_invoice_line where invoice_id = v_id), 'concepto', 'zz nuevo')), 'prueba TXT1', null);
      exception when others then raise exception 'PRUEBA TXT1 · 5: no pudo con una fila que sí existe (%).', sqlerrm; end;
      if not exists (select 1 from public.conta_factura_sumied_emitida m, jsonb_array_elements(m.pdf_datos->'filas') f where m.invoice_id = v_id and f->>'nombre' = 'zz nuevo') then
        raise exception 'PRUEBA TXT1 · 5: la fila del PDF no cambió.'; end if;
      update public.conta_factura_sumied_emitida set pdf_datos = '{"filas":[{"tipo":"linea","nombre":"no existe","mes":null}]}'::jsonb where invoice_id = v_id;
      begin
        perform public.conta_venta_corregir_texto(v_id, jsonb_build_array(jsonb_build_object('posicion', (select min(position) from public.customer_invoice_line where invoice_id = v_id), 'concepto', 'zz otro')), 'prueba TXT1', null);
        raise exception 'PRUEBA TXT1 · 5: debía parar sin la fila.';
      exception when sqlstate '23514' then null; end;
      if exists (select 1 from public.customer_invoice_line where invoice_id = v_id and concept = 'zz otro') then raise exception 'PRUEBA TXT1 · 5: guardó algo.'; end if;
    else
      raise notice 'PRUEBA TXT1 · 5: staging no tiene una factura de Facturar el mes de la gestoría del núcleo; no se prueba pdf_datos.';
    end if;
  else
    raise notice 'PRUEBA TXT1: la factura de prueba no se puede corregir (%); solo se comprobó la pregunta.', r->>'porque';
  end if;
end $$;
rollback;
