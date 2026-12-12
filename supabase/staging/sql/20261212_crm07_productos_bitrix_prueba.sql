-- supabase/staging/sql/20261212_crm07_productos_bitrix_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba del CRM07 (20261212T1808_crm07_productos_bitrix), que el ensayo pone
-- delante en la misma sesión. Todo en una transacción con ROLLBACK. Nombra lo nuevo:
-- public.conta_crm_bitrix_guardar_dato(uuid,text,jsonb), public.conta_crm_bitrix_productos_pendientes(uuid,integer),
-- public._conta_crm_bitrix_enlaces(uuid,text,jsonb) y public.conta_crm_bitrix_cobro_origen(uuid,timestamptz).
--
-- En la cuenta A de la semilla C01, con una negociación copiada de Bitrix inventada (T11, deal:9001) y sus fichas
-- enlazadas (contact:9101, lead:9201, t1032:9301). Por sus CAMINOS: la negociación sale como pendiente de leer sus
-- líneas; guardadas, deja de salir y no cuenta como pendiente de proyectar; el origen del cobro trae referencia,
-- servicio, importe, cliente y enlaces; si la negociación cambia, vuelve a pendiente y sus líneas dejan de estar al
-- día; guardar_dato no acepta fichas; quien no es de la cuenta no lee el origen y quien es de la cuenta, sí.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CRM07: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_bitrix_cobro_origen(uuid,timestamptz)') is null then raise exception 'PRUEBA CRM07 · 0: falta la 1808 delante.'; end if;
end $$;

-- 0 · Una negociación copiada de Bitrix y sus fichas enlazadas (como las dejaría la copia).
do $$
declare v_deal uuid; v_otro uuid; v_emb uuid; v_paso uuid; a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
begin
  perform set_config('conta_crm.origen', 'copia_bitrix', true);
  insert into public.conta_crm_objeto (account_id, clave, nombre, nombre_plural, externo_crm, externo_id)
  values (a, 'bx_p07d', 'Negociación de Bitrix', 'Negociaciones de Bitrix', 'bitrix24', 'deal_p07') returning id into v_deal;
  insert into public.conta_crm_objeto (account_id, clave, nombre, nombre_plural, externo_crm, externo_id)
  values (a, 'bx_p07o', 'Otra de Bitrix', 'Otras de Bitrix', 'bitrix24', 'otro_p07') returning id into v_otro;
  insert into public.conta_crm_embudo (account_id, objeto_id, clave, nombre, externo_crm, externo_id)
  values (a, v_deal, 'pago_p07', 'Pago prospecto', 'bitrix24', 'deal:p07') returning id into v_emb;
  insert into public.conta_crm_paso (account_id, embudo_id, clave, nombre, cierre, externo_crm, externo_id)
  values (a, v_emb, 'pagado_p07', 'Pagado', 'ganado', 'bitrix24', 'deal:C7:WON_P07') returning id into v_paso;
  insert into public.conta_crm_registro (account_id, objeto_id, embudo_id, paso_id, titulo, importe, externo_crm, externo_id, externo_url) values
    (a, v_deal, v_emb, v_paso, 'Pago prospecto tipo - Alta Autónomo - Cliente Inventado', 72.6, 'bitrix24', 'deal:9001', 'https://bitrix.ejemplo.es/crm/deal/details/9001/');
  insert into public.conta_crm_registro (account_id, objeto_id, titulo, externo_crm, externo_id) values
    (a, v_otro, 'Contacto Inventado CRM07', 'bitrix24', 'contact:9101'),
    (a, v_otro, 'Prospecto Inventado CRM07', 'bitrix24', 'lead:9201'),
    (a, v_otro, 'Renta Inventada CRM07', 'bitrix24', 't1032:9301');
  perform set_config('conta_crm.origen', '', true);
  -- La fila de la negociación en el crudo, ya proyectada. T408 = 1032 en hexadecimal.
  insert into public.conta_crm_bitrix_crudo (account_id, tipo, bitrix_id, n, datos, huella, proyectado_huella, modificado_bitrix)
  values (a, 'deal', '9001', '{"titulo": "Pago prospecto tipo - Alta Autónomo - Cliente Inventado"}',
          '{"ID": "9001", "OPPORTUNITY": "72.60000000", "CURRENCY_ID": "EUR", "CONTACT_ID": "9101", "LEAD_ID": "0",
            "UF_CRM_P07A": "9201", "UF_CRM_P07B": "T408_9301", "UF_CRM_P07C": ["C_9101"], "UF_CRM_P07D": "texto suelto"}',
          'h1', 'h1', now());
end $$;

-- 1 · La definición de los campos: dos de enlace (uno a un solo tipo, otro a varios) y uno de texto.
do $$
declare v jsonb;
begin
  v := public.conta_crm_bitrix_guardar_dato('c01a0000-0000-4000-8000-00000000000a', 'campos', jsonb_build_array(jsonb_build_object(
    'id', 'deal', 'n', '{}'::jsonb, 'datos', jsonb_build_object(
      'UF_CRM_P07A', jsonb_build_object('etiqueta', 'Prospecto', 'tipo', 'crm', 'multiple', false, 'enlaza', jsonb_build_array('lead')),
      'UF_CRM_P07B', jsonb_build_object('etiqueta', 'Renta', 'tipo', 'crm', 'multiple', false, 'enlaza', jsonb_build_array('lead', 't1032')),
      'UF_CRM_P07C', jsonb_build_object('etiqueta', 'Contactos', 'tipo', 'crm', 'multiple', true, 'enlaza', jsonb_build_array('contact', 'company')),
      'UF_CRM_P07D', jsonb_build_object('etiqueta', 'Nota', 'tipo', 'string', 'multiple', false)))));
  if (v ->> 'nuevas')::int <> 1 then raise exception 'PRUEBA CRM07 · 1: campos no guardados (%)', v; end if;
end $$;

-- 2 · La negociación sale como pendiente de leer sus líneas.
do $$ begin
  if not exists (select 1 from public.conta_crm_bitrix_productos_pendientes('c01a0000-0000-4000-8000-00000000000a', 50) where id = '9001' and huella = 'h1') then
    raise exception 'PRUEBA CRM07 · 2: la negociación no sale como pendiente';
  end if;
end $$;

-- 3 · Se guardan sus líneas: deja de estar pendiente y no cuenta para proyectar.
do $$
declare v jsonb;
begin
  v := public.conta_crm_bitrix_guardar_dato('c01a0000-0000-4000-8000-00000000000a', 'productos', jsonb_build_array(jsonb_build_object(
    'id', 'deal:9001', 'n', jsonb_build_object('huella_ficha', 'h1', 'lineas', 2), 'datos', jsonb_build_object('lineas', jsonb_build_array(
      jsonb_build_object('id', '2', 'producto_id', '77', 'nombre', 'Certificado electrónico', 'precio', 24.2, 'cantidad', 1, 'orden', 20),
      jsonb_build_object('id', '1', 'producto_id', '76', 'nombre', 'Alta de autónomo', 'precio', 48.4, 'cantidad', 1, 'orden', 10))))));
  if (v ->> 'nuevas')::int <> 1 then raise exception 'PRUEBA CRM07 · 3a: líneas no guardadas (%)', v; end if;
  if exists (select 1 from public.conta_crm_bitrix_productos_pendientes('c01a0000-0000-4000-8000-00000000000a', 50) where id = '9001') then
    raise exception 'PRUEBA CRM07 · 3b: sigue pendiente después de guardar sus líneas';
  end if;
  if exists (select 1 from public.conta_crm_bitrix_crudo where account_id = 'c01a0000-0000-4000-8000-00000000000a'
                and tipo in ('campos', 'productos') and proyectado_huella is distinct from huella) then
    raise exception 'PRUEBA CRM07 · 3c: lo guardado aparte cuenta como pendiente de proyectar';
  end if;
  -- Las mismas líneas otra vez: no cambia nada.
  v := public.conta_crm_bitrix_guardar_dato('c01a0000-0000-4000-8000-00000000000a', 'productos', jsonb_build_array(jsonb_build_object(
    'id', 'deal:9001', 'n', jsonb_build_object('huella_ficha', 'h1', 'lineas', 2), 'datos', jsonb_build_object('lineas', jsonb_build_array(
      jsonb_build_object('id', '2', 'producto_id', '77', 'nombre', 'Certificado electrónico', 'precio', 24.2, 'cantidad', 1, 'orden', 20),
      jsonb_build_object('id', '1', 'producto_id', '76', 'nombre', 'Alta de autónomo', 'precio', 48.4, 'cantidad', 1, 'orden', 10))))));
  if (v ->> 'iguales')::int <> 1 then raise exception 'PRUEBA CRM07 · 3d: la misma lectura ha cambiado algo (%)', v; end if;
end $$;

-- 4 · El origen del cobro (como el servidor).
do $$
declare o record; e jsonb;
begin
  select * into o from public.conta_crm_bitrix_cobro_origen('c01a0000-0000-4000-8000-00000000000a') where referencia = '9001';
  if o.registro_id is null then raise exception 'PRUEBA CRM07 · 4a: la negociación no sale'; end if;
  if o.servicio is distinct from 'Alta de autónomo + Certificado electrónico' then raise exception 'PRUEBA CRM07 · 4b: servicio «%»', o.servicio; end if;
  if o.importe is distinct from 72.6 or o.moneda is distinct from 'EUR' then raise exception 'PRUEBA CRM07 · 4c: importe % %', o.importe, o.moneda; end if;
  if not o.lineas_al_dia or jsonb_array_length(o.productos) <> 2 then raise exception 'PRUEBA CRM07 · 4d: líneas % al día %', o.productos, o.lineas_al_dia; end if;
  if o.embudo is distinct from 'Pago prospecto' or o.etapa is distinct from 'Pagado' or o.cierre is distinct from 'ganado' then
    raise exception 'PRUEBA CRM07 · 4e: embudo % etapa % cierre %', o.embudo, o.etapa, o.cierre;
  end if;
  if o.contacto_id is null or o.prospecto_id is not null or o.empresa_id is not null then
    raise exception 'PRUEBA CRM07 · 4f: contacto % prospecto % empresa %', o.contacto_id, o.prospecto_id, o.empresa_id;
  end if;
  e := o.enlaces;
  if jsonb_array_length(e) <> 3
     or not e @> '[{"campo": "UF_CRM_P07A", "tipo": "lead", "bitrix_id": "9201"}]'
     or not e @> '[{"campo": "UF_CRM_P07B", "tipo": "t1032", "bitrix_id": "9301", "etiqueta": "Renta"}]'
     or not e @> '[{"campo": "UF_CRM_P07C", "tipo": "contact", "bitrix_id": "9101"}]'
     or exists (select 1 from jsonb_array_elements(e) x where x ->> 'registro_id' is null) then
    raise exception 'PRUEBA CRM07 · 4g: enlaces %', e;
  end if;
end $$;

-- 5 · La negociación cambia en Bitrix: vuelve a pendiente y sus líneas dejan de estar al día.
update public.conta_crm_bitrix_crudo set huella = 'h2', proyectado_huella = 'h2'
 where account_id = 'c01a0000-0000-4000-8000-00000000000a' and tipo = 'deal' and bitrix_id = '9001';
do $$ begin
  if not exists (select 1 from public.conta_crm_bitrix_productos_pendientes('c01a0000-0000-4000-8000-00000000000a', 50) where id = '9001' and huella = 'h2') then
    raise exception 'PRUEBA CRM07 · 5a: la negociación cambiada no vuelve a pendiente';
  end if;
  if (select lineas_al_dia from public.conta_crm_bitrix_cobro_origen('c01a0000-0000-4000-8000-00000000000a') where referencia = '9001') then
    raise exception 'PRUEBA CRM07 · 5b: las líneas salen al día con la negociación cambiada';
  end if;
end $$;

-- 6 · guardar_dato no guarda fichas (esas van por conta_crm_bitrix_guardar y se proyectan).
do $$ begin
  begin
    perform public.conta_crm_bitrix_guardar_dato('c01a0000-0000-4000-8000-00000000000a', 'deal', '[]'::jsonb);
    raise exception 'PRUEBA CRM07 · 6: guardar_dato ha aceptado el tipo deal';
  exception when invalid_parameter_value then null;
  end;
end $$;

-- 7 · Quien no es de la cuenta no lee el origen; quien es de la cuenta, sí. Lo de servidor no lo llama nadie más.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000ff', 'role', 'authenticated')::text, true);
do $$ begin
  begin
    perform * from public.conta_crm_bitrix_cobro_origen('c01a0000-0000-4000-8000-00000000000a');
    raise exception 'PRUEBA CRM07 · 7a: alguien de fuera ha leído el origen del cobro';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.conta_crm_bitrix_guardar_dato('c01a0000-0000-4000-8000-00000000000a', 'productos', '[]'::jsonb);
    raise exception 'PRUEBA CRM07 · 7b: un usuario ha llamado a guardar_dato';
  exception when insufficient_privilege then null;
  end;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$ begin
  if not exists (select 1 from public.conta_crm_bitrix_cobro_origen('c01a0000-0000-4000-8000-00000000000a') where referencia = '9001') then
    raise exception 'PRUEBA CRM07 · 7c: alguien de la cuenta no ve el origen del cobro';
  end if;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

do $$ begin raise notice 'PRUEBA CRM07: todo en verde.'; end $$;
rollback;
