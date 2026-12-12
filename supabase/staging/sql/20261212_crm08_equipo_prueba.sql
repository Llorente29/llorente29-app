-- supabase/staging/sql/20261212_crm08_equipo_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba del CRM08 (20261212T1905_crm08_equipo), que el ensayo pone delante en
-- la misma sesión. Todo en una transacción con ROLLBACK. Nombra lo nuevo:
-- public.conta_crm_bitrix_equipo(uuid,jsonb,jsonb), public.conta_crm_bitrix_fotos_pendientes(uuid,integer),
-- public.conta_crm_bitrix_foto_guardada(uuid,text,text,text), public.conta_crm_equipo(uuid) y la tabla
-- public.conta_crm_bitrix_departamento.
--
-- En la cuenta A de la semilla C01, con tres usuarios de Bitrix24 inventados (T11): 9001 persona con foto que casa por
-- correo con el usuario a1, 9002 un conector de canal y 9003 una persona desactivada. Por sus CAMINOS: guardar el
-- equipo no toca nombre, correo, activo ni el emparejamiento; la foto nueva sale pendiente; si falla no se reintenta
-- hasta el día siguiente, salvo que cambie la dirección; bajada, deja de estar pendiente y un aviso viejo no la pisa;
-- los departamentos sin permiso (null) no se tocan y el que ya no viene se quita; quien no es de la cuenta no ve el
-- equipo y quien es de la cuenta lo ve con cara, cargo, departamento y grupo; el cliente no puede guardar el equipo.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CRM08: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_equipo(uuid)') is null then raise exception 'PRUEBA CRM08 · 0: falta la 1905 delante.'; end if;
end $$;

-- 1 · Los usuarios, como los deja la copia (conta_crm_bitrix_usuarios), y su equipo.
do $$
declare v jsonb; a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_correo text; v_n int;
begin
  select lower(u.email::text) into v_correo from auth.users u where u.id = 'c01a0000-0000-4000-8000-0000000000a1';
  if v_correo is null then raise exception 'PRUEBA CRM08 · 1: la semilla C01 no tiene el usuario a1.'; end if;
  perform public.conta_crm_bitrix_usuarios(a, jsonb_build_array(
    jsonb_build_object('id', '9001', 'nombre', 'Persona Inventada Uno', 'correo', v_correo, 'activo', true),
    jsonb_build_object('id', '9002', 'nombre', 'Conector Inventado', 'correo', null, 'activo', true),
    jsonb_build_object('id', '9003', 'nombre', 'Persona Inventada Tres', 'correo', 'tres@ejemplo.invalid', 'activo', false)));
  v := public.conta_crm_bitrix_equipo(a, jsonb_build_array(
    jsonb_build_object('id', '9001', 'cargo', 'Asesora fiscal', 'departamentos', jsonb_build_array('11', '10'), 'telefono', 'ext. 101',
                       'movil', '600000000', 'tipo', 'employee', 'foto', 'https://bitrix.ejemplo.es/upload/main/aaa/uno.jpg', 'ultima', '2026-12-12T10:00:00+01:00'),
    jsonb_build_object('id', '9002', 'tipo', 'imconnector', 'departamentos', '[]'::jsonb),
    jsonb_build_object('id', '9003', 'cargo', 'Antigua', 'tipo', 'employee', 'departamentos', jsonb_build_array('10')),
    jsonb_build_object('id', '9999', 'cargo', 'No existe')),
    jsonb_build_array(jsonb_build_object('id', '10', 'nombre', 'Asesoría', 'jefe', '9001', 'orden', 1),
                      jsonb_build_object('id', '11', 'nombre', 'Renta', 'padre', '10', 'orden', 2)));
  if (v ->> 'usuarios')::int <> 3 or (v ->> 'departamentos')::int <> 2 or (v ->> 'fotos_pendientes')::int <> 1 then
    raise exception 'PRUEBA CRM08 · 1: guardar el equipo (%)', v;
  end if;
  select count(*) into v_n from public.conta_crm_bitrix_usuario
   where account_id = a and bitrix_id = '9001' and nombre = 'Persona Inventada Uno' and correo = v_correo and activo
     and user_id = 'c01a0000-0000-4000-8000-0000000000a1' and cargo = 'Asesora fiscal' and departamentos = array['11', '10'];
  if v_n <> 1 then raise exception 'PRUEBA CRM08 · 1: el equipo pisó nombre, correo, activo o emparejamiento, o no guardó el cargo.'; end if;
end $$;

-- 2 · Las fotos: pendiente, fallo, dirección nueva, bajada, aviso viejo.
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_n int; v_ruta text;
begin
  select count(*) into v_n from public.conta_crm_bitrix_fotos_pendientes(a, 6) where bitrix_id = '9001';
  if v_n <> 1 then raise exception 'PRUEBA CRM08 · 2a: la foto nueva no sale pendiente.'; end if;
  perform public.conta_crm_bitrix_foto_guardada(a, '9001', 'https://bitrix.ejemplo.es/upload/main/aaa/uno.jpg', null);
  select count(*) into v_n from public.conta_crm_bitrix_fotos_pendientes(a, 6);
  if v_n <> 0 then raise exception 'PRUEBA CRM08 · 2b: una foto que falló se reintenta el mismo día.'; end if;
  perform public.conta_crm_bitrix_equipo(a, jsonb_build_array(jsonb_build_object('id', '9001', 'cargo', 'Asesora fiscal',
    'departamentos', jsonb_build_array('11', '10'), 'tipo', 'employee', 'foto', 'https://bitrix.ejemplo.es/upload/main/bbb/uno.jpg')), null);
  select count(*) into v_n from public.conta_crm_bitrix_fotos_pendientes(a, 6) where bitrix_id = '9001';
  if v_n <> 1 then raise exception 'PRUEBA CRM08 · 2c: con dirección nueva, la foto no vuelve a pendiente.'; end if;
  perform public.conta_crm_bitrix_foto_guardada(a, '9001', 'https://bitrix.ejemplo.es/upload/main/bbb/uno.jpg', a || '/equipo/9001-x.jpg');
  -- Un aviso con la dirección de antes no pisa lo bajado.
  perform public.conta_crm_bitrix_foto_guardada(a, '9001', 'https://bitrix.ejemplo.es/upload/main/aaa/uno.jpg', a || '/equipo/9001-viejo.jpg');
  select foto_ruta into v_ruta from public.conta_crm_bitrix_usuario where account_id = a and bitrix_id = '9001';
  if v_ruta is distinct from a || '/equipo/9001-x.jpg' then raise exception 'PRUEBA CRM08 · 2d: la foto bajada es «%»', v_ruta; end if;
  select count(*) into v_n from public.conta_crm_bitrix_fotos_pendientes(a, 6);
  if v_n <> 0 then raise exception 'PRUEBA CRM08 · 2e: la foto bajada sigue pendiente.'; end if;
end $$;

-- 3 · Departamentos: sin permiso (null) no se tocan; el que ya no viene, se quita.
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_n int;
begin
  select count(*) into v_n from public.conta_crm_bitrix_departamento where account_id = a and bitrix_id in ('10', '11');
  if v_n <> 2 then raise exception 'PRUEBA CRM08 · 3a: sin permiso (null) se tocaron los departamentos (%).', v_n; end if;
  perform public.conta_crm_bitrix_equipo(a, '[]'::jsonb, jsonb_build_array(jsonb_build_object('id', '10', 'nombre', 'Asesoría', 'jefe', '9001')));
  select count(*) into v_n from public.conta_crm_bitrix_departamento where account_id = a;
  if v_n <> 1 then raise exception 'PRUEBA CRM08 · 3b: el departamento que ya no viene sigue (%).', v_n; end if;
end $$;

-- 4 · Quién ve el equipo.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000ff', 'role', 'authenticated')::text, true);
do $$
declare v_n int;
begin
  select count(*) into v_n from public.conta_crm_equipo('c01a0000-0000-4000-8000-00000000000a');
  if v_n <> 0 then raise exception 'PRUEBA CRM08 · 4a: quien no es de la cuenta ve % personas del equipo.', v_n; end if;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare r record; v_n int;
begin
  select * into r from public.conta_crm_equipo('c01a0000-0000-4000-8000-00000000000a') where bitrix_id = '9001';
  if r is null or r.clave <> 'u:c01a0000-0000-4000-8000-0000000000a1' or not r.con_acceso or r.grupo <> 'equipo'
     or r.cargo <> 'Asesora fiscal' or r.departamento <> 'Asesoría' or not r.es_jefe or r.foto_ruta not like '%/equipo/9001-x.jpg' then
    raise exception 'PRUEBA CRM08 · 4b: la persona 9001 sale mal (%).', row_to_json(r);
  end if;
  select count(*) into v_n from public.conta_crm_equipo('c01a0000-0000-4000-8000-00000000000a')
   where (bitrix_id = '9002' and grupo = 'sistema' and not con_acceso) or (bitrix_id = '9003' and grupo = 'desactivado' and not con_acceso);
  if v_n <> 2 then raise exception 'PRUEBA CRM08 · 4c: el conector o la desactivada no salen en su grupo (%).', v_n; end if;
  begin
    perform public.conta_crm_bitrix_equipo('c01a0000-0000-4000-8000-00000000000a', '[]'::jsonb, null);
    raise exception 'PRUEBA CRM08 · 4d: el cliente ha podido guardar el equipo.';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

select 'PRUEBA CRM08 · el equipo con cara: todo en verde' as resultado;
rollback;
