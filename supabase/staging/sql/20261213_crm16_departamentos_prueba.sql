-- supabase/staging/sql/20261213_crm16_departamentos_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba del CRM16 (20261213T0905_crm16_departamentos), que el ensayo pone
-- delante en la misma sesión. Todo en una transacción con ROLLBACK. Nombra lo nuevo: las tablas
-- public.conta_crm_departamento y public.conta_crm_departamento_bitrix, la columna conta_crm_persona.departamento_id y
-- public._conta_crm_persona_de_clave(uuid,text), public.conta_crm_departamentos(uuid),
-- public.conta_crm_persona_departamentos(uuid), public.conta_crm_departamento_guardar(uuid,uuid,jsonb),
-- public.conta_crm_departamento_borrar(uuid,uuid,uuid), public.conta_crm_departamento_deshacer_borrar(uuid,uuid),
-- public.conta_crm_persona_departamento(uuid,text,uuid), public.conta_crm_departamento_bitrix(uuid,text,uuid) y
-- public.conta_crm_departamentos_empezar(uuid,text).
--
-- En la cuenta A de la semilla C01 (a1 administrador, a7 trabajador) y la B (b1), con un árbol de Bitrix24 inventado
-- (T11). Por sus CAMINOS: quien no es administrador no monta departamentos; copiar el árbol de Bitrix24 (sin la raíz,
-- con su gente y su jefe de responsable); empezar dos veces no vale; crear, cambiar el nombre, mover (y no dentro de sí
-- mismo), nombre repetido en el mismo sitio; el departamento propio de una persona manda sobre el de Bitrix24; borrar
-- con gente pide adónde pasa, sube a los hijos y se deshace; la plantilla de asesoría; la otra cuenta no ve nada.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CRM16: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_departamentos_empezar(uuid,text)') is null then raise exception 'PRUEBA CRM16 · 0: falta la 0905 delante.'; end if;
end $$;

-- 0 · Lo de partida (como postgres): un árbol de Bitrix24 con raíz (la empresa), dos departamentos y uno dentro, y
-- tres personas de Bitrix24 (una, jefa de Uno; otra, desactivada).
create temporary table crm16 (k text primary key, ref uuid) on commit drop;
grant all on crm16 to authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
begin
  delete from public.conta_crm_rol where account_id = a;
  delete from public.conta_crm_bitrix_departamento where account_id = a;
  insert into public.conta_crm_bitrix_departamento (account_id, bitrix_id, nombre, padre, jefe, orden) values
    (a, '1', 'Empresa Inventada', null, null, 500),
    (a, '2', 'Uno Inventado', '1', '9201', 100),
    (a, '3', 'Dos Inventado', '1', null, 200),
    (a, '4', 'Dentro de Uno', '2', null, 500);
  insert into public.conta_crm_bitrix_usuario (account_id, bitrix_id, nombre, correo, activo, tipo, departamentos)
  values (a, '9201', 'Jefa Inventada', 'jefa.inventada@ejemplo.invalid', true, 'employee', '{2}'),
         (a, '9202', 'Empleado Inventado', 'empleado.inventado@ejemplo.invalid', true, 'employee', '{4}'),
         (a, '9203', 'Desactivado Inventado', 'desactivado.inventado@ejemplo.invalid', false, 'employee', '{3}')
  on conflict (account_id, bitrix_id) do update set nombre = excluded.nombre, correo = excluded.correo, user_id = null,
     activo = excluded.activo, departamentos = excluded.departamentos;
end $$;

set local role authenticated;

-- 1 · Un trabajador no monta departamentos (pero los ve).
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a7', 'role', 'authenticated')::text, true);
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
begin
  begin
    perform public.conta_crm_departamentos_empezar(a, 'bitrix');
    raise exception 'PRUEBA CRM16 · 1a: un trabajador ha montado los departamentos.';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.conta_crm_departamento_guardar(a, null, '{"nombre":"Intruso"}');
    raise exception 'PRUEBA CRM16 · 1b: un trabajador ha creado un departamento.';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public._conta_crm_persona_de_clave(a, 'b:9201');
    raise exception 'PRUEBA CRM16 · 1c: un trabajador llama a la función interna.';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 2 · El administrador copia el árbol de Bitrix24.
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v jsonb; v_n int; v_uno uuid; v_dos uuid; v_dentro uuid; r record;
begin
  v := public.conta_crm_departamentos_empezar(a, 'bitrix');
  if (v ->> 'creados')::int <> 3 then raise exception 'PRUEBA CRM16 · 2a: copiados (%)', v; end if;
  select id into v_uno from public.conta_crm_departamentos(a) where nombre = 'Uno Inventado' and padre_id is null;
  select id into v_dos from public.conta_crm_departamentos(a) where nombre = 'Dos Inventado' and padre_id is null;
  select id into v_dentro from public.conta_crm_departamentos(a) where nombre = 'Dentro de Uno' and padre_id = v_uno;
  if v_uno is null or v_dos is null or v_dentro is null then raise exception 'PRUEBA CRM16 · 2b: el árbol copiado sale mal.'; end if;
  insert into crm16 values ('uno', v_uno), ('dos', v_dos), ('dentro', v_dentro);
  select * into r from public.conta_crm_departamentos(a) where id = v_uno;
  if r.bitrix_ids <> '{2}' or r.responsable_clave is null
     or r.responsable_clave <> (select x.clave from public.conta_crm_personas(a) x where x.bitrix_id = '9201') then
    raise exception 'PRUEBA CRM16 · 2c: correspondencia o jefe (%)', row_to_json(r);
  end if;
  -- La gente sale en su departamento propio por la correspondencia; el desactivado también (no se esconde).
  select count(*) into v_n from public.conta_crm_persona_departamentos(a) x
   join public.conta_crm_personas(a) p on p.clave = x.clave
   where (p.bitrix_id = '9201' and x.departamento_id = v_uno and x.por_bitrix)
      or (p.bitrix_id = '9202' and x.departamento_id = v_dentro and x.por_bitrix)
      or (p.bitrix_id = '9203' and x.departamento_id = v_dos);
  if v_n <> 3 then raise exception 'PRUEBA CRM16 · 2d: la gente de Bitrix24 sale en % de 3 departamentos.', v_n; end if;
  begin
    perform public.conta_crm_departamentos_empezar(a, 'sector');
    raise exception 'PRUEBA CRM16 · 2e: empezar dos veces.';
  exception when invalid_parameter_value then null;
  end;
  -- La copia de Bitrix24 no ha cambiado.
  if (select count(*) from public.conta_crm_bitrix_departamento where account_id = a) <> 4 then raise exception 'PRUEBA CRM16 · 2f: la copia de Bitrix24 cambió.'; end if;
end $$;

-- 3 · Crear, cambiar el nombre, mover.
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v jsonb; v_nuevo uuid;
        v_uno uuid := (select ref from crm16 where k = 'uno'); v_dentro uuid := (select ref from crm16 where k = 'dentro');
begin
  begin
    perform public.conta_crm_departamento_guardar(a, null, '{"nombre":"   "}');
    raise exception 'PRUEBA CRM16 · 3a: departamento sin nombre.';
  exception when invalid_parameter_value then null;
  end;
  v := public.conta_crm_departamento_guardar(a, null, jsonb_build_object('nombre', 'Nuevo  Inventado', 'padre_id', v_uno));
  v_nuevo := (v ->> 'id')::uuid;
  insert into crm16 values ('nuevo', v_nuevo);
  if not exists (select 1 from public.conta_crm_departamentos(a) where id = v_nuevo and nombre = 'Nuevo Inventado' and padre_id = v_uno) then
    raise exception 'PRUEBA CRM16 · 3b: crear (%)', v;
  end if;
  begin
    perform public.conta_crm_departamento_guardar(a, null, jsonb_build_object('nombre', 'nuevo inventado', 'padre_id', v_uno));
    raise exception 'PRUEBA CRM16 · 3c: nombre repetido en el mismo sitio.';
  exception when unique_violation then null;
  end;
  -- Mismo nombre en otro sitio sí.
  perform public.conta_crm_departamento_guardar(a, null, '{"nombre":"Nuevo Inventado"}');
  begin
    perform public.conta_crm_departamento_guardar(a, v_uno, jsonb_build_object('padre_id', v_dentro));
    raise exception 'PRUEBA CRM16 · 3d: un departamento dentro de uno de los suyos.';
  exception when invalid_parameter_value then null;
  end;
  perform public.conta_crm_departamento_guardar(a, v_dentro, jsonb_build_object('nombre', 'Dentro Renombrado', 'padre_id', ''));
  if not exists (select 1 from public.conta_crm_departamentos(a) where id = v_dentro and nombre = 'Dentro Renombrado' and padre_id is null) then
    raise exception 'PRUEBA CRM16 · 3e: renombrar y subir arriba del todo.';
  end if;
  -- Responsable: un usuario de Sumied sin persona (crea la persona); quitarlo.
  perform public.conta_crm_departamento_guardar(a, v_nuevo, jsonb_build_object('responsable', 'u:c01a0000-0000-4000-8000-0000000000a7'));
  if (select responsable_clave from public.conta_crm_departamentos(a) where id = v_nuevo) <> 'u:c01a0000-0000-4000-8000-0000000000a7' then
    raise exception 'PRUEBA CRM16 · 3f: el responsable sale mal.';
  end if;
  begin
    perform public.conta_crm_departamento_guardar(a, v_nuevo, '{"responsable":"b:9203"}');
    raise exception 'PRUEBA CRM16 · 3g: un desactivado de responsable.';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.conta_crm_departamento_guardar(a, v_nuevo, '{"responsable":"u:c01b0000-0000-4000-8000-0000000000b1"}');
    raise exception 'PRUEBA CRM16 · 3h: alguien de otra cuenta de responsable.';
  exception when invalid_parameter_value then null;
  end;
  perform public.conta_crm_departamento_guardar(a, v_nuevo, '{"responsable":""}');
  if (select responsable_clave from public.conta_crm_departamentos(a) where id = v_nuevo) is not null then raise exception 'PRUEBA CRM16 · 3i: quitar el responsable.'; end if;
end $$;

-- 4 · El departamento propio manda sobre el de Bitrix24; la correspondencia se cambia.
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_clave text; v_dep uuid;
        v_nuevo uuid := (select ref from crm16 where k = 'nuevo'); v_dos uuid := (select ref from crm16 where k = 'dos');
begin
  select clave into v_clave from public.conta_crm_personas(a) where bitrix_id = '9202';
  perform public.conta_crm_persona_departamento(a, v_clave, v_nuevo);
  select clave into v_clave from public.conta_crm_personas(a) where bitrix_id = '9202'; -- ahora 'p:' (tiene persona)
  select departamento_id into v_dep from public.conta_crm_persona_departamentos(a) where clave = v_clave and not por_bitrix;
  if v_dep is distinct from v_nuevo then raise exception 'PRUEBA CRM16 · 4a: el propio no manda (%).', v_dep; end if;
  perform public.conta_crm_persona_departamento(a, 'u:c01a0000-0000-4000-8000-0000000000a1', v_dos);
  if not exists (select 1 from public.conta_crm_persona_departamentos(a) where clave = 'u:c01a0000-0000-4000-8000-0000000000a1' and departamento_id = v_dos) then
    raise exception 'PRUEBA CRM16 · 4b: un usuario de Sumied a un departamento.';
  end if;
  perform public.conta_crm_departamento_bitrix(a, '3', v_nuevo);
  if not exists (select 1 from public.conta_crm_departamentos(a) where id = v_nuevo and '3' = any (bitrix_ids)) then raise exception 'PRUEBA CRM16 · 4c: cambiar la correspondencia.'; end if;
  perform public.conta_crm_departamento_bitrix(a, '3', v_dos);
  begin
    perform public.conta_crm_departamento_bitrix(a, '999', v_dos);
    raise exception 'PRUEBA CRM16 · 4d: correspondencia de uno que no está en la copia.';
  exception when no_data_found then null;
  end;
end $$;

-- 5 · Borrar con gente pide adónde pasa; sube a los hijos; se deshace.
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v jsonb; v_n int;
        v_uno uuid := (select ref from crm16 where k = 'uno'); v_dos uuid := (select ref from crm16 where k = 'dos');
        v_nuevo uuid := (select ref from crm16 where k = 'nuevo');
begin
  begin
    perform public.conta_crm_departamento_borrar(a, v_uno, null);
    raise exception 'PRUEBA CRM16 · 5a: borrar con gente sin decir adónde pasa.';
  exception when invalid_parameter_value then null;
  end;
  -- Al subir, el hijo «Nuevo Inventado» chocaría con el de arriba del mismo nombre: se dice antes de tocar nada.
  begin
    perform public.conta_crm_departamento_borrar(a, v_uno, v_dos);
    raise exception 'PRUEBA CRM16 · 5a2: el hijo sube y choca con otro del mismo nombre.';
  exception when unique_violation then null;
  end;
  perform public.conta_crm_departamento_guardar(a, d.id, '{"nombre":"Nuevo de Arriba"}')
     from public.conta_crm_departamentos(a) d where d.nombre = 'Nuevo Inventado' and d.padre_id is null;
  v := public.conta_crm_departamento_borrar(a, v_uno, v_dos);
  if (v ->> 'personas')::int <> 1 or (v ->> 'hijos')::int <> 1 then raise exception 'PRUEBA CRM16 · 5b: borrar (%)', v; end if;
  if exists (select 1 from public.conta_crm_departamentos(a) where id = v_uno) then raise exception 'PRUEBA CRM16 · 5c: sigue en el árbol.'; end if;
  if (select padre_id from public.conta_crm_departamentos(a) where id = v_nuevo) is not null then raise exception 'PRUEBA CRM16 · 5d: el hijo no ha subido.'; end if;
  select count(*) into v_n from public.conta_crm_persona_departamentos(a) x join public.conta_crm_personas(a) p on p.clave = x.clave
   where p.bitrix_id = '9201' and x.departamento_id = v_dos;
  if v_n <> 1 then raise exception 'PRUEBA CRM16 · 5e: la gente no ha pasado.'; end if;
  if not exists (select 1 from public.conta_crm_departamento where id = v_uno and borrado_at is not null) then raise exception 'PRUEBA CRM16 · 5f: se ha borrado de verdad.'; end if;
  v := public.conta_crm_departamento_deshacer_borrar(a, v_uno);
  if (select padre_id from public.conta_crm_departamentos(a) where id = v_nuevo) is distinct from v_uno then raise exception 'PRUEBA CRM16 · 5g: el hijo no ha vuelto.'; end if;
  select count(*) into v_n from public.conta_crm_persona_departamentos(a) x join public.conta_crm_personas(a) p on p.clave = x.clave
   where p.bitrix_id = '9201' and x.departamento_id = v_uno;
  if v_n <> 1 then raise exception 'PRUEBA CRM16 · 5h: la gente no ha vuelto (%).', v; end if;
  -- Vacío se borra sin más.
  v := public.conta_crm_departamento_guardar(a, null, '{"nombre":"Vacío Inventado"}');
  perform public.conta_crm_departamento_borrar(a, (v ->> 'id')::uuid, null);
end $$;

-- 6 · La plantilla de asesoría, en un despacho sin departamentos (B, con su administrador).
select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; b constant uuid := 'c01b0000-0000-4000-8000-00000000000b'; v_n int;
begin
  select count(*) into v_n from public.conta_crm_departamentos(a);
  if v_n <> 0 then raise exception 'PRUEBA CRM16 · 6a: la otra cuenta ve % departamentos.', v_n; end if;
  select count(*) into v_n from public.conta_crm_departamento where account_id = a;
  if v_n <> 0 then raise exception 'PRUEBA CRM16 · 6b: la otra cuenta lee % filas.', v_n; end if;
  begin
    perform public.conta_crm_departamento_guardar(a, null, '{"nombre":"Intruso"}');
    raise exception 'PRUEBA CRM16 · 6c: la otra cuenta ha creado un departamento.';
  exception when insufficient_privilege then null;
  end;
  if public._conta_crm_admin_de(b) then
    begin
      perform public.conta_crm_departamentos_empezar(b, 'bitrix');
      raise exception 'PRUEBA CRM16 · 6d: copiar de Bitrix24 sin Bitrix24.';
    exception when no_data_found then null;
    end;
    if (public.conta_crm_departamentos_empezar(b, 'sector') ->> 'creados')::int <> 8 then raise exception 'PRUEBA CRM16 · 6e: la plantilla.'; end if;
  end if;
  if has_table_privilege('anon', 'public.conta_crm_departamento', 'select') then raise exception 'PRUEBA CRM16 · 6f: el anónimo puede leer la tabla.'; end if;
end $$;
select set_config('request.jwt.claims', '', true);
reset role;

rollback;
