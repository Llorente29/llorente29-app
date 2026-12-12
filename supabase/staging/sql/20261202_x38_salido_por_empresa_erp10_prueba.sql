-- supabase/staging/sql/20261202_x38_salido_por_empresa_erp10_prueba.sql
--
-- SOLO STAGING. Prueba del X38 (20261202T2310_x38_salido_por_empresa_erp10). Todo en una transacción con ROLLBACK: staging
-- no cambia. Nombra el objeto que cambia: public.conta_erp10_salida_poner(uuid,boolean,text,integer,date,text).
--
-- Con una empresa inventada (cuenta A del X05), creada aquí, y una factura de venta por el camino de verdad
-- (conta_venta_guardar y conta_venta_emitir), como el administrador de A:
--   0. La forma: las dos columnas admiten nulos, la tabla de lo apartado, los dos disparadores y una sola firma.
--   1. Con la empresa de pruebas (código 0901): el envío (conta_erp10_envio_tomar) y el lote (conta_erp10_lote_apuntar)
--      se apuntan con el código 0901, solos.
--   2. Al poner el código de la buena (0902) en Ajustes: el envío, la partida y la subcuenta de la 0901 se apartan (a
--      conta_erp10_salido_en_otra), la partida queda «retirada» (vuelve a lo que sale) y la factura no cuenta como
--      salida en la 0902. Lo dice en palabras.
--   3. Un envío en marcha (menos de 3 minutos) no deja cambiar el código.
--   4. La vuelta atrás (con lo apartado, para; sin nada apartado, deja lo de antes).
--
-- Sin datos reales (T11): nombres y NIF inventados, que se ven inventados.
-- sin usuario: la factura y la salida se hacen como el usuario a1 de la cuenta A (request.jwt.claims), por las funciones
-- de verdad; dar de alta la empresa inventada y su plan no lo puede hacer un usuario y lo hace la prueba por debajo.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA X38: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';

-- 0 · La forma ---------------------------------------------------------------------------------
do $$
declare f constant text := 'public.conta_erp10_salida_poner(uuid, boolean, text, integer, date, text)';
begin
  if (select count(*) from information_schema.columns where table_schema = 'public' and column_name = 'codigo_erp10' and is_nullable = 'YES'
        and table_name in ('conta_erp10_envio', 'conta_erp10_salida_lote')) <> 2 then
    raise exception 'PRUEBA X38 · 0: faltan las columnas del código (que admiten nulos).';
  end if;
  if to_regclass('public.conta_erp10_salido_en_otra') is null then raise exception 'PRUEBA X38 · 0: falta la tabla de lo apartado.'; end if;
  if (select count(*) from pg_trigger where tgname in ('conta_erp10_envio_codigo', 'conta_erp10_salida_lote_codigo') and not tgisinternal) <> 2 then
    raise exception 'PRUEBA X38 · 0: faltan los disparadores del código.';
  end if;
  if (select count(*) from pg_proc where proname = 'conta_erp10_salida_poner') <> 1 then raise exception 'PRUEBA X38 · 0: más de una firma (regla 2).'; end if;
  if has_function_privilege('anon', f, 'execute') then raise exception 'PRUEBA X38 · 0: anon puede ejecutar %.', f; end if;
  if not has_function_privilege('authenticated', f, 'execute') then raise exception 'PRUEBA X38 · 0: authenticated no puede ejecutar %.', f; end if;
  if has_table_privilege('authenticated', 'public.conta_erp10_salido_en_otra', 'insert') then raise exception 'PRUEBA X38 · 0: authenticated puede escribir lo apartado.'; end if;
  raise notice 'PRUEBA X38 · 0 bien: columnas, tabla, disparadores, una sola firma y sus permisos.';
end $$;

-- La empresa inventada ------------------------------------------------------------------------
do $$
declare
  a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
  c uuid; x record; p uuid;
begin
  insert into public.company (account_id, legal_name, tax_id) values (a, 'Empresa Inventada X38, S.L.', 'B00000038') returning id into c;
  perform set_config('x38.c', c::text, true);
  insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on) values (a, c, '2026', '2026-01-01', '2026-12-31');
  for x in select * from (values
      ('70500000', '705', 'Prestaciones de servicios', 'template'), ('47700021', '477', 'IVA repercutido 21 %', 'own'),
      ('43000001', '4300', 'Cliente Inventado X38', 'own')
    ) v(codigo, plantilla, nombre, clase) loop
    insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source) values (a, c, 'pymes', x.codigo, x.plantilla, x.nombre, x.clase, 'manual');
  end loop;
  insert into public.party (account_id, name, tax_id) values (a, 'Cliente Inventado X38, S.L.', 'B00000000') returning id into p;
  perform set_config('x38.p', p::text, true);
  insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
  select a, c, id, 'customer', p::text, 'principal', 'manual' from public.company_account where company_id = c and code = '43000001';
  insert into public.invoice_series (account_id, company_id, code, name, doc_type, digits, reset_yearly, starts_at, is_active, formato)
  values (a, c, '1', 'Serie 1', 'invoice', 6, true, 1, true, '{año}/{serie}/{número}');
end $$;

-- 1 · A la empresa de pruebas (0901) ---------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare
  c constant uuid := current_setting('x38.c')::uuid;
  t21 uuid; cu jsonb; r jsonb; f1 uuid; e uuid; t jsonb; l jsonb; v_lote uuid;
begin
  select id into t21 from public.tax_rate where is_system and code = 'iva_general' and rate = 21 and valid_to is null;
  if t21 is null then raise exception 'PRUEBA X38 · 1: falta el IVA general del sistema.'; end if;
  select jsonb_object_agg(code, id) into cu from public.company_account where company_id = c;
  perform public.conta_erp10_salida_poner(c, true, '0901', 8, '2026-10-01');
  r := public.conta_venta_guardar(c, null, jsonb_build_object('cliente_id', current_setting('x38.p'), 'fecha', '2026-11-30', 'serie', '1'),
         jsonb_build_array(jsonb_build_object('concepto', 'Servicio inventado X38', 'cantidad', 1, 'precio', 100, 'tipo_id', t21, 'cuenta_id', cu ->> '70500000')));
  f1 := (r ->> 'id')::uuid;
  perform public.conta_venta_emitir(f1);
  select entry_id into e from public.customer_invoice where id = f1;
  if e is null then raise exception 'PRUEBA X38 · 1: la factura no tiene asiento.'; end if;
  perform set_config('x38.e', e::text, true);

  -- El envío, como lo coge el servidor, y su número de ERP10 (inventado).
  t := public.conta_erp10_envio_tomar(c, e, 'emitida', 'Prueba X38');
  if (t ->> 'tomado')::boolean is not true or t -> 'envio' ->> 'codigo_erp10' <> '0901' then
    raise exception 'PRUEBA X38 · 1: el envío se apunta con el código de la empresa de pruebas (0901): %', t;
  end if;
  update public.conta_erp10_envio set estado = 'en_erp10', erp10_ejercicio = '2026', erp10_serie = '1', erp10_documento = 1 where entry_id = e;

  -- El lote, como lo apunta la salida (con la huella inventada) y la subcuenta del cliente.
  l := public.conta_erp10_lote_apuntar(c, '2026-11-01', '[{"nombre":"ERP10 (por la conexión)","filas":1,"huella":"x38"}]'::jsonb,
         jsonb_build_array(jsonb_build_object('entry_id', e, 'clase', 'emitida', 'huella', 'x38-fila')), 'Prueba X38');
  v_lote := (l ->> 'lote')::uuid;
  if (select codigo_erp10 from public.conta_erp10_salida_lote where id = v_lote) is distinct from '0901' then
    raise exception 'PRUEBA X38 · 1: el lote se apunta con el código de la empresa de pruebas (0901).';
  end if;
  if not exists (select 1 from public.conta_erp10_salida_partida where entry_id = e and estado = 'salida') then
    raise exception 'PRUEBA X38 · 1: la factura tiene que contar como salida (a la 0901).';
  end if;
  perform set_config('x38.lote', v_lote::text, true);
  raise notice 'PRUEBA X38 · 1 bien: el envío y el lote, con el código 0901 de la empresa de pruebas; la factura cuenta como salida.';
end $$;

-- 3 (antes que 2) · Un envío en marcha no deja cambiar el código ------------------------------------
do $$
declare c constant uuid := current_setting('x38.c')::uuid; v_ok boolean := false;
begin
  update public.conta_erp10_envio set estado = 'enviando', erp10_ejercicio = null, erp10_serie = null, erp10_documento = null, cambiado_en = now()
   where entry_id = current_setting('x38.e')::uuid;
  begin
    perform public.conta_erp10_salida_poner(c, true, '0902');
  exception when sqlstate '55006' then v_ok := true;
  end;
  if not v_ok then raise exception 'PRUEBA X38 · 3: con un envío en marcha, el código no se cambia.'; end if;
  if (select codigo_erp10 from public.conta_erp10_salida_empresa where company_id = c) <> '0901' then raise exception 'PRUEBA X38 · 3: el código no ha cambiado.'; end if;
  update public.conta_erp10_envio set estado = 'en_erp10', erp10_ejercicio = '2026', erp10_serie = '1', erp10_documento = 1, cambiado_en = now() - interval '1 hour'
   where entry_id = current_setting('x38.e')::uuid;
  raise notice 'PRUEBA X38 · 3 bien: con un envío en marcha no deja cambiar el código, y lo dice.';
end $$;

-- 2 · El código de la buena (0902) -----------------------------------------------------------------
do $$
declare c constant uuid := current_setting('x38.c')::uuid; e constant uuid := current_setting('x38.e')::uuid; r jsonb; t jsonb;
begin
  r := public.conta_erp10_salida_poner(c, true, '0902');
  if r ->> 'codigo' <> '0902' or r -> 'apartado' ->> 'codigo' <> '0901' or (r -> 'apartado' ->> 'envios')::int <> 1 or (r -> 'apartado' ->> 'partidas')::int <> 1 then
    raise exception 'PRUEBA X38 · 2: aparta el envío y la partida de la 0901: %', r;
  end if;
  if strpos(r ->> 'texto', 'empresa 0901 de ERP10 ya no cuenta como salido') = 0 then raise exception 'PRUEBA X38 · 2: lo dice en palabras: %', r ->> 'texto'; end if;
  if exists (select 1 from public.conta_erp10_envio where entry_id = e) then raise exception 'PRUEBA X38 · 2: el envío de la 0901 sigue contando.'; end if;
  if exists (select 1 from public.conta_erp10_salida_partida where entry_id = e and estado = 'salida') then raise exception 'PRUEBA X38 · 2: la partida de la 0901 sigue viva.'; end if;
  if (select count(*) from public.conta_erp10_salido_en_otra where company_id = c and codigo_erp10 = '0901' and entry_id = e) <> 2 then
    raise exception 'PRUEBA X38 · 2: el envío y la partida, apartados con su código.';
  end if;
  if exists (select 1 from public.conta_erp10_salida_partida p where p.entry_id = e and p.estado = 'salida') then raise exception 'PRUEBA X38 · 2: la factura no puede contar como salida en la 0902.'; end if;
  -- En la 0902 se vuelve a coger desde cero, con su código.
  t := public.conta_erp10_envio_tomar(c, e, 'emitida', 'Prueba X38');
  if (t ->> 'tomado')::boolean is not true or t -> 'envio' ->> 'codigo_erp10' <> '0902' or (t -> 'envio' ->> 'intentos')::int <> 1 then
    raise exception 'PRUEBA X38 · 2: en la 0902 el envío empieza de cero, con su código: %', t;
  end if;
  raise notice 'PRUEBA X38 · 2 bien: al poner la 0902, lo de la 0901 se aparta, vuelve a lo que sale y en la 0902 empieza de cero.';
end $$;

-- 5 · La empresa de pruebas: se marca y se desmarca, con la salida ya puesta, y solo un administrador ------------
do $$
declare c constant uuid := current_setting('x38.c')::uuid; r jsonb;
begin
  r := public.conta_erp10_salida_pruebas(c, true, 'Prueba X38');
  if (r ->> 'pruebas')::boolean is not true or (select es_pruebas from public.conta_erp10_salida_empresa where company_id = c) is not true
     or strpos(r ->> 'texto', 'es la de pruebas') = 0 then
    raise exception 'PRUEBA X38 · 5: se marca la empresa de pruebas y lo dice: %', r;
  end if;
  r := public.conta_erp10_salida_pruebas(c, false, 'Prueba X38');
  if (r ->> 'pruebas')::boolean is not false then raise exception 'PRUEBA X38 · 5: se desmarca: %', r; end if;
  if has_function_privilege('anon', 'public.conta_erp10_salida_pruebas(uuid, boolean, text)', 'execute') then raise exception 'PRUEBA X38 · 5: anon la puede ejecutar.'; end if;
  raise notice 'PRUEBA X38 · 5 bien: la empresa de pruebas se marca y se desmarca, y lo dice.';
end $$;

-- 4 · La vuelta atrás ----------------------------------------------------------------------------
select set_config('request.jwt.claims', '', true);
do $$ declare v_ok boolean := false; begin
  begin
    -- Con algo apartado, para (sin \i: el mismo bloque que el fichero de la vuelta atrás).
    if exists (select 1 from public.conta_erp10_salido_en_otra) then
      raise exception 'X38 · vuelta atrás: ya hay salidas apartadas de otra empresa de ERP10. No se borran: míralo antes.';
    end if;
  exception when others then v_ok := strpos(sqlerrm, 'apartadas') > 0;
  end;
  if not v_ok then raise exception 'PRUEBA X38 · 4: con algo apartado, la vuelta atrás tiene que parar.'; end if;
end $$;
delete from public.conta_erp10_salido_en_otra where company_id = current_setting('x38.c')::uuid;
delete from public.conta_erp10_envio where company_id = current_setting('x38.c')::uuid;
\i supabase/vuelta-atras/20261202T2310_x38_salido_por_empresa_erp10.down.sql
do $$ begin
  if to_regclass('public.conta_erp10_salido_en_otra') is not null or to_regprocedure('public.conta_erp10_salida_pruebas(uuid,boolean,text)') is not null
     or exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_erp10_salida_empresa' and column_name = 'es_pruebas')
     or exists (select 1 from information_schema.columns where table_schema = 'public' and column_name = 'codigo_erp10' and table_name in ('conta_erp10_envio', 'conta_erp10_salida_lote')) then
    raise exception 'PRUEBA X38 · 4: la vuelta atrás tiene que quitar la tabla y las columnas.';
  end if;
  if strpos(pg_get_functiondef('public.conta_erp10_salida_poner(uuid,boolean,text,integer,date,text)'::regprocedure), 'salido_en_otra') > 0 then
    raise exception 'PRUEBA X38 · 4: la vuelta atrás tiene que dejar la función de antes.';
  end if;
  if (select count(*) from pg_proc where proname = 'conta_erp10_salida_poner') <> 1 then raise exception 'PRUEBA X38 · 4: más de una firma.'; end if;
  raise notice 'PRUEBA X38 · 4 bien: con algo apartado para; sin nada, deja lo de antes.';
end $$;

rollback;
