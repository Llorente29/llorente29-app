-- supabase/staging/sql/20261129_r22g_texto_en_la_linea_prueba.sql
--
-- SOLO STAGING. Prueba del R22g (20261129T1725_r22g_texto_en_la_linea), que el ensayo de staging pone delante en la
-- misma sesión. Todo en una transacción con ROLLBACK: staging no cambia. Lo que cambia: public.conta_factura_correccion_guardar
-- (misma firma), que acepta «Añadir un texto» (datos.texto) en la corrección de tipo «servicio».
--
-- En la gestoría de ejemplo del núcleo (semillas K02, K04 y K05), como el usuario del núcleo. Todo inventado (T11). Por
-- sus caminos, con dos líneas mandadas de noviembre del cliente 101, las dos de vigilancia de notificaciones de 15,00 €:
--   1. Un texto de más de 80 letras, o con un salto de línea: no; nada queda apuntado.
--   2. Un texto solo (sin cambiar el servicio ni el mes): se guarda limpio (sin espacios de más), quién y cuándo.
--   3. Con el servicio y el mes: van los tres juntos; la de antes queda deshecha (una viva por línea y tipo).
--   4. Un texto vacío y nada más: «No has cambiado nada» (no borra lo que hay).
--   5. «Deshacer»: la corrección, con su texto, queda deshecha, sin borrarse.
--   6. Lo de antes sigue igual: el mes, los trabajadores que suman la base y «no se factura».
--   7. Lo que ve otra cuenta: nada, y no corrige.
--   8. La vuelta atrás (el fichero de verdad): la función de antes, que no guarda el texto.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA R22g: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_factura_correccion_guardar(uuid,date,text,int,text,text,jsonb)') is null then
    raise exception 'PRUEBA R22g · 0: falta conta_factura_correccion_guardar (R22f) en esta base.';
  end if;
end $$;
set local statement_timeout = '120s';

-- Las dos líneas mandadas (inventadas) del cliente 101: dos vigilancias de notificaciones de 15,00 €.
insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, incidencia, concepto, serie, texto, base, total, estado, origen_clave)
select c.id, c.account_id, 'PM000PRUEBA0G01', '2026-11', 101, 9201, '0021', '1', 'Vigilancia de Notificaciones', 15.00, 18.15, 'mandada', 'PM000PRUEBA0G01'
  from public.company c where c.id = 'c0e20000-0000-4000-8000-0000000000e3';
insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, incidencia, concepto, serie, texto, base, total, estado, origen_clave)
select c.id, c.account_id, 'PM000PRUEBA0G02', '2026-11', 101, 9202, '0021', '1', 'Vigilancia de Notificaciones EMPRESA DE EJEMPLO SL', 15.00, 18.15, 'mandada', 'PM000PRUEBA0G02'
  from public.company c where c.id = 'c0e20000-0000-4000-8000-0000000000e3';

select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;

-- 1 · Lo que no se acepta
do $$ begin
  begin
    perform public.conta_factura_correccion_guardar('c0e20000-0000-4000-8000-0000000000e3', date '2026-11-01', '1', 101, 'PM000PRUEBA0G02', 'servicio',
      jsonb_build_object('texto', repeat('x', 81)));
    raise exception 'PRUEBA R22g · 1: un texto de 81 letras';
  exception when sqlstate '22023' then null; end;
  begin
    perform public.conta_factura_correccion_guardar('c0e20000-0000-4000-8000-0000000000e3', date '2026-11-01', '1', 101, 'PM000PRUEBA0G02', 'servicio',
      jsonb_build_object('texto', 'Empresa de Ejemplo' || chr(10) || 'S.L.'));
    raise exception 'PRUEBA R22g · 1: un texto con un salto de línea';
  exception when sqlstate '22023' then null; end;
  if exists (select 1 from public.conta_factura_correccion where clave like 'PM000PRUEBA0G%') then raise exception 'PRUEBA R22g · 1: quedó algo apuntado'; end if;
  raise notice 'PRUEBA R22g · 1 OK: más de 80 letras o con un salto de línea, no';
end $$;

-- 2 · Un texto solo
do $$
declare r jsonb; v public.conta_factura_correccion;
begin
  r := public.conta_factura_correccion_guardar('c0e20000-0000-4000-8000-0000000000e3', date '2026-11-01', '1', 101, 'PM000PRUEBA0G02', 'servicio',
    jsonb_build_object('texto', '  Empresa   de Ejemplo, S.L.  '));
  select * into v from public.conta_factura_correccion where clave = 'PM000PRUEBA0G02' and deshecho_at is null;
  if v.datos is distinct from '{"texto":"Empresa de Ejemplo, S.L."}'::jsonb then raise exception 'PRUEBA R22g · 2: guardó %', v.datos; end if;
  if v.quien is null or v.at is null or v.tipo <> 'servicio' then raise exception 'PRUEBA R22g · 2: sin quién, cuándo o tipo'; end if;
  if r->>'frase' is null then raise exception 'PRUEBA R22g · 2: sin frase'; end if;
  -- 80 letras justas, sí.
  perform public.conta_factura_correccion_guardar('c0e20000-0000-4000-8000-0000000000e3', date '2026-11-01', '1', 101, 'PM000PRUEBA0G01', 'servicio',
    jsonb_build_object('texto', repeat('y', 80)));
  if (select length(datos->>'texto') from public.conta_factura_correccion where clave = 'PM000PRUEBA0G01' and deshecho_at is null) <> 80 then
    raise exception 'PRUEBA R22g · 2: 80 letras no se guardaron';
  end if;
  raise notice 'PRUEBA R22g · 2 OK: un texto solo se guarda limpio, con quién y cuándo; 80 letras, sí';
end $$;

-- 3 · Con el servicio y el mes
do $$
declare v public.conta_factura_correccion;
begin
  perform public.conta_factura_correccion_guardar('c0e20000-0000-4000-8000-0000000000e3', date '2026-11-01', '1', 101, 'PM000PRUEBA0G02', 'servicio',
    '{"concepto":"0021","mes":"2026-09","texto":"Empresa de Ejemplo, S.L."}'::jsonb);
  select * into v from public.conta_factura_correccion where clave = 'PM000PRUEBA0G02' and deshecho_at is null;
  if v.datos is distinct from '{"concepto":"0021","mes":"2026-09","texto":"Empresa de Ejemplo, S.L."}'::jsonb then raise exception 'PRUEBA R22g · 3: guardó %', v.datos; end if;
  if (select count(*) from public.conta_factura_correccion where clave = 'PM000PRUEBA0G02') <> 2
     or (select count(*) from public.conta_factura_correccion where clave = 'PM000PRUEBA0G02' and deshecho_at is null) <> 1 then
    raise exception 'PRUEBA R22g · 3: no quedó una sola viva con la de antes deshecha';
  end if;
  raise notice 'PRUEBA R22g · 3 OK: el texto va con el servicio y el mes; una viva, la de antes deshecha';
end $$;

-- 4 · Un texto vacío y nada más
do $$ begin
  begin
    perform public.conta_factura_correccion_guardar('c0e20000-0000-4000-8000-0000000000e3', date '2026-11-01', '1', 101, 'PM000PRUEBA0G02', 'servicio', '{"texto":"   "}'::jsonb);
    raise exception 'PRUEBA R22g · 4: un texto vacío se guardó';
  exception when sqlstate '22023' then
    if sqlerrm not like 'No has cambiado nada%texto%' then raise exception 'PRUEBA R22g · 4: dijo «%»', sqlerrm; end if;
  end;
  if (select datos->>'texto' from public.conta_factura_correccion where clave = 'PM000PRUEBA0G02' and deshecho_at is null) <> 'Empresa de Ejemplo, S.L.' then
    raise exception 'PRUEBA R22g · 4: se perdió lo de antes';
  end if;
  raise notice 'PRUEBA R22g · 4 OK: un texto vacío solo dice «No has cambiado nada» y no borra lo que hay';
end $$;

-- 5 · «Deshacer»
do $$ begin
  perform public.conta_factura_correccion_deshacer('c0e20000-0000-4000-8000-0000000000e3', date '2026-11-01', '1', 101, 'PM000PRUEBA0G02', 'servicio');
  if exists (select 1 from public.conta_factura_correccion where clave = 'PM000PRUEBA0G02' and deshecho_at is null) then raise exception 'PRUEBA R22g · 5: sigue viva'; end if;
  if (select count(*) from public.conta_factura_correccion where clave = 'PM000PRUEBA0G02' and datos ? 'texto') <> 2 then raise exception 'PRUEBA R22g · 5: se borró algo'; end if;
  raise notice 'PRUEBA R22g · 5 OK: deshecha con su texto, sin borrarse';
end $$;

-- 6 · Lo de antes sigue igual
do $$
declare v jsonb;
begin
  perform public.conta_factura_correccion_guardar('c0e20000-0000-4000-8000-0000000000e3', date '2026-11-01', '1', 101, 'PM000PRUEBA0G02', 'servicio', '{"mes":"2026-10"}'::jsonb);
  select datos into v from public.conta_factura_correccion where clave = 'PM000PRUEBA0G02' and deshecho_at is null;
  if v is distinct from '{"mes":"2026-10"}'::jsonb then raise exception 'PRUEBA R22g · 6: el mes solo guardó %', v; end if;
  begin
    perform public.conta_factura_correccion_guardar('c0e20000-0000-4000-8000-0000000000e3', date '2026-11-01', '1', 101, 'PM000PRUEBA0G02', 'servicio',
      '{"trabajadores":[{"nombre":"Ana Prueba","importe":10},{"nombre":"Luis Ejemplo","importe":4}]}'::jsonb);
    raise exception 'PRUEBA R22g · 6: trabajadores que no suman la base';
  exception when sqlstate '22023' then null; end;
  perform public.conta_factura_correccion_guardar('c0e20000-0000-4000-8000-0000000000e3', date '2026-11-01', '1', 101, 'PM000PRUEBA0G01', 'no_se_factura', '{"motivo":"ya_facturado","factura":"2026/1/0001"}'::jsonb);
  if not exists (select 1 from public.conta_factura_correccion where clave = 'PM000PRUEBA0G01' and tipo = 'no_se_factura' and deshecho_at is null) then
    raise exception 'PRUEBA R22g · 6: «no se factura» no se guardó';
  end if;
  raise notice 'PRUEBA R22g · 6 OK: el mes, los trabajadores y «no se factura», como antes';
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

-- 7 · Otra cuenta
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-00000000ffff","role":"authenticated"}', true);
set local role authenticated;
do $$ begin
  if exists (select 1 from public.conta_factura_correccion where clave like 'PM000PRUEBA0G%') then raise exception 'PRUEBA R22g · 7: otra cuenta ve algo'; end if;
  begin
    perform public.conta_factura_correccion_guardar('c0e20000-0000-4000-8000-0000000000e3', date '2026-11-01', '1', 101, 'PM000PRUEBA0G02', 'servicio', '{"texto":"De otra cuenta"}'::jsonb);
    raise exception 'PRUEBA R22g · 7: otra cuenta pone un texto';
  exception when others then
    if sqlerrm like 'PRUEBA R22g%' then raise; end if;
  end;
  raise notice 'PRUEBA R22g · 7 OK: otra cuenta no ve ni pone un texto';
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

-- 8 · La vuelta atrás, el fichero de verdad: la función de antes, que no guarda el texto
\i supabase/vuelta-atras/20261129T1725_r22g_texto_en_la_linea.down.sql
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$ begin
  begin
    perform public.conta_factura_correccion_guardar('c0e20000-0000-4000-8000-0000000000e3', date '2026-11-01', '1', 101, 'PM000PRUEBA0G02', 'servicio', '{"texto":"Empresa de Ejemplo, S.L."}'::jsonb);
    raise exception 'PRUEBA R22g · 8: la función de antes guardó un texto';
  exception when sqlstate '22023' then null; end;
  raise notice 'PRUEBA R22g · 8 OK: con la vuelta atrás, un texto solo vuelve a ser «No has cambiado nada»';
end $$;
reset role;

rollback;
