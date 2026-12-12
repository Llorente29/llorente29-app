-- supabase/staging/sql/20261211_crm05_copia_bitrix_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba del CRM05 (20261211T1915_crm05_copia_bitrix), que el ensayo pone
-- delante en la misma sesión. Todo en una transacción con ROLLBACK. Nombra lo nuevo: public.conta_crm_bitrix_copia,
-- public.conta_crm_bitrix_crudo, public.conta_crm_bitrix_usuario, public.conta_crm_registro (externo_id), public.conta_crm_embudo, public.conta_crm_paso,
-- public._conta_crm_externo_solo_lectura(), public.conta_crm_bitrix_guardar(uuid,text,jsonb),
-- public.conta_crm_bitrix_proyectar(uuid,int), public.conta_crm_bitrix_estado(uuid),
-- public.conta_crm_bitrix_encender(uuid,boolean), public.conta_crm_bitrix_empezar(uuid,int),
-- public.conta_crm_bitrix_terminar(uuid,jsonb,jsonb,text,boolean), public.conta_crm_bitrix_usuarios(uuid,jsonb).
--
-- En la cuenta A de la semilla C01 (a1 administrador, a7 empleado), con un Bitrix24 inventado (T11) guardado como lo
-- guardaría la función: un tipo «deal», un embudo con dos etapas (nueva › ganada) y tres negociaciones. Por sus
-- CAMINOS: guardar (nuevo, igual, cambiado), proyectar (crear, unir con una ficha hecha a mano por correo, dos que
-- casan = revisar), cambiar en Bitrix (paso nuevo), borrar en Bitrix (se marca, no se borra), que en Sumied no se
-- pueda cambiar lo copiado pero sí apuntarle historial, la pasada (empezar y terminar), el estado y el interruptor.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CRM05: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_bitrix_proyectar(uuid,int)') is null then raise exception 'PRUEBA CRM05 · 0: falta la 1915 delante.'; end if;
end $$;

create temp table _r (clave text primary key, j jsonb) on commit drop;
grant all on _r to authenticated;

-- 0 · La preparación: a1 administrador del CRM y dos fichas hechas a mano (una casa por correo; dos casan por NIF).
insert into public.conta_crm_rol (account_id, user_id, rol, equipo) values
  ('c01a0000-0000-4000-8000-00000000000a', 'c01a0000-0000-4000-8000-0000000000a1', 'administrador', null)
on conflict (account_id, user_id) do update set rol = excluded.rol;
do $$
declare v_obj uuid;
begin
  select id into v_obj from public.conta_crm_objeto where account_id = 'c01a0000-0000-4000-8000-00000000000a' limit 1;
  if v_obj is null then
    insert into public.conta_crm_objeto (account_id, clave, nombre, nombre_plural) values ('c01a0000-0000-4000-8000-00000000000a', 'p_crm05', 'Prueba', 'Pruebas')
    returning id into v_obj;
  end if;
  insert into public.conta_crm_registro (account_id, objeto_id, titulo, correo) values
    ('c01a0000-0000-4000-8000-00000000000a', v_obj, 'Hecha a mano CRM05', 'mano.crm05@ejemplo.es');
  insert into public.conta_crm_registro (account_id, objeto_id, titulo, nif) values
    ('c01a0000-0000-4000-8000-00000000000a', v_obj, 'Doble A CRM05', '00000005Z'),
    ('c01a0000-0000-4000-8000-00000000000a', v_obj, 'Doble B CRM05', '00000005Z');
end $$;

-- 1 · Guardar como la función: tipo, embudo, etapas y fichas.
select public.conta_crm_bitrix_guardar('c01a0000-0000-4000-8000-00000000000a', 'tipo',
  '[{"id": "deal", "n": {"nombre": "Negociación de Bitrix", "nombre_plural": "Negociaciones de Bitrix", "orden": 901}, "datos": {}}]');
select public.conta_crm_bitrix_guardar('c01a0000-0000-4000-8000-00000000000a', 'categoria',
  '[{"id": "deal:3", "n": {"tipo": "deal", "nombre": "Pagos por enlace (prueba)", "orden": 1}, "datos": {}}]');
select public.conta_crm_bitrix_guardar('c01a0000-0000-4000-8000-00000000000a', 'etapa',
  '[{"id": "deal:C3:NEW", "n": {"tipo": "deal", "categoria": "3", "nombre": "Enlace enviado", "orden": 10, "cierre": null}, "datos": {}},
    {"id": "deal:C3:WON", "n": {"tipo": "deal", "categoria": "3", "nombre": "Pagado", "orden": 20, "cierre": "ganado"}, "datos": {}}]');
insert into _r select 'g1', public.conta_crm_bitrix_guardar('c01a0000-0000-4000-8000-00000000000a', 'deal',
  '[{"id": "1", "n": {"titulo": "Renta inventada 1", "categoria": "3", "etapa": "deal:C3:NEW", "importe": 78.65, "url": "https://p.ejemplo.es/crm/deal/details/1/"}, "datos": {"ID": "1"}, "modificado": "2026-12-01T10:00:00+01:00"},
    {"id": "2", "n": {"titulo": "Renta inventada 2", "categoria": "3", "etapa": "deal:C3:NEW", "correo": "mano.crm05@ejemplo.es", "url": "https://p.ejemplo.es/crm/deal/details/2/"}, "datos": {"ID": "2"}, "modificado": "2026-12-01T10:01:00+01:00"},
    {"id": "3", "n": {"titulo": "Renta inventada 3", "categoria": "3", "etapa": "deal:C3:NEW", "nif": "00000005Z", "url": "https://p.ejemplo.es/crm/deal/details/3/"}, "datos": {"ID": "3"}, "modificado": "2026-12-01T10:02:00+01:00"}]');
insert into _r select 'g2', public.conta_crm_bitrix_guardar('c01a0000-0000-4000-8000-00000000000a', 'deal',
  '[{"id": "1", "n": {"titulo": "Renta inventada 1", "categoria": "3", "etapa": "deal:C3:NEW", "importe": 78.65, "url": "https://p.ejemplo.es/crm/deal/details/1/"}, "datos": {"ID": "1"}, "modificado": "2026-12-01T10:00:00+01:00"}]');
do $$ begin
  if (select j from _r where clave = 'g1') <> '{"nuevas": 3, "cambiadas": 0, "iguales": 0}'::jsonb then raise exception 'PRUEBA CRM05 · 1a: %', (select j from _r where clave = 'g1'); end if;
  if (select j from _r where clave = 'g2') <> '{"nuevas": 0, "cambiadas": 0, "iguales": 1}'::jsonb then raise exception 'PRUEBA CRM05 · 1b: guardar lo mismo no cambia nada: %', (select j from _r where clave = 'g2'); end if;
end $$;

-- 2 · Proyectar: 3 fichas, 1 unida (por correo), 1 a revisar (dos casan por NIF), embudo y pasos creados.
insert into _r select 'p1', public.conta_crm_bitrix_proyectar('c01a0000-0000-4000-8000-00000000000a', 5000);
do $$
declare j jsonb := (select j from _r where clave = 'p1'); v_n int;
begin
  if j ->> 'fichas' <> '3' or j ->> 'unidas' <> '1' or j ->> 'revisar' <> '1' or j ->> 'embudos_y_pasos' <> '4' or j ->> 'quedan' <> '0' then
    raise exception 'PRUEBA CRM05 · 2a: %', j;
  end if;
  select count(*) into v_n from public.conta_crm_registro where account_id = 'c01a0000-0000-4000-8000-00000000000a' and externo_crm = 'bitrix24';
  if v_n <> 3 then raise exception 'PRUEBA CRM05 · 2b: 3 fichas copiadas, hay %', v_n; end if;
  if (select externo_id from public.conta_crm_registro where titulo = 'Renta inventada 2' and account_id = 'c01a0000-0000-4000-8000-00000000000a') <> 'deal:2'
     or exists (select 1 from public.conta_crm_registro where titulo = 'Hecha a mano CRM05') then
    raise exception 'PRUEBA CRM05 · 2c: la ficha hecha a mano no se ha unido a deal:2';
  end if;
  if (select count(*) from public.conta_crm_registro where titulo like 'Doble _ CRM05' and externo_id is null) <> 2 then
    raise exception 'PRUEBA CRM05 · 2d: las dos fichas que casan por NIF no se tocan';
  end if;
  if (select p.nombre from public.conta_crm_registro r join public.conta_crm_paso p on p.id = r.paso_id where r.externo_id = 'deal:1') <> 'Enlace enviado' then
    raise exception 'PRUEBA CRM05 · 2e: deal:1 no está en «Enlace enviado»';
  end if;
  -- Proyectar otra vez no hace nada.
  if (public.conta_crm_bitrix_proyectar('c01a0000-0000-4000-8000-00000000000a', 5000) ->> 'fichas') <> '0' then raise exception 'PRUEBA CRM05 · 2f: proyectar dos veces'; end if;
end $$;

-- 3 · En Bitrix, deal:1 pasa a «Pagado» y deal:3 se borra.
select public.conta_crm_bitrix_guardar('c01a0000-0000-4000-8000-00000000000a', 'deal',
  '[{"id": "1", "n": {"titulo": "Renta inventada 1", "categoria": "3", "etapa": "deal:C3:WON", "importe": 78.65, "url": "https://p.ejemplo.es/crm/deal/details/1/"}, "datos": {"ID": "1", "STAGE_ID": "C3:WON"}, "modificado": "2026-12-02T10:00:00+01:00"},
    {"id": "3", "borrado": true}]');
select public.conta_crm_bitrix_proyectar('c01a0000-0000-4000-8000-00000000000a', 5000);
do $$ begin
  if (select p.cierre from public.conta_crm_registro r join public.conta_crm_paso p on p.id = r.paso_id
       where r.externo_id = 'deal:1' and r.account_id = 'c01a0000-0000-4000-8000-00000000000a') <> 'ganado' then
    raise exception 'PRUEBA CRM05 · 3a: deal:1 no ha pasado a «Pagado»';
  end if;
  if not exists (select 1 from public.conta_crm_registro where externo_id = 'deal:3' and externo_borrado_at is not null and archivado_at is null) then
    raise exception 'PRUEBA CRM05 · 3b: deal:3 tiene que seguir, marcada «borrado en Bitrix»';
  end if;
  if not exists (select 1 from public.conta_crm_actividad a join public.conta_crm_registro r on r.id = a.registro_id
                  where r.externo_id = 'deal:1' and a.tipo = 'cambio' and a.origen = 'copia_bitrix') then
    raise exception 'PRUEBA CRM05 · 3c: el cambio de paso queda en el historial con origen copia_bitrix';
  end if;
end $$;

-- 4 · En Sumied no se cambia lo copiado (ni el administrador), pero sí se le apunta historial. (El origen de la copia
-- vale hasta el final de su transacción: en el servidor cada llamada es la suya; aquí se quita a mano.)
select set_config('conta_crm.origen', '', true);
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare v_reg uuid;
begin
  select id into v_reg from public.conta_crm_registro where externo_id = 'deal:1' and account_id = 'c01a0000-0000-4000-8000-00000000000a';
  begin
    update public.conta_crm_registro set titulo = 'Cambiado en Sumied' where id = v_reg;
    raise exception 'PRUEBA CRM05 · 4a: se ha podido cambiar una ficha copiada';
  exception when insufficient_privilege then null;
  end;
  perform public.conta_crm_registrar_actividad('c01a0000-0000-4000-8000-00000000000a', v_reg, 'nota', '{"texto": "Nota de Sumied"}', 'pantalla');
  insert into _r select 'estado', public.conta_crm_bitrix_estado('c01a0000-0000-4000-8000-00000000000a');
end $$;
do $$
declare j jsonb := (select j from _r where clave = 'estado');
begin
  if jsonb_array_length(j -> 'tipos') <> 1 or (j -> 'tipos' -> 0 ->> 'en_bitrix') <> '2' or (j -> 'tipos' -> 0 ->> 'en_sumied') <> '2'
     or (j -> 'tipos' -> 0 ->> 'borradas') <> '1' or jsonb_array_length(j -> 'revisar') <> 1 then
    raise exception 'PRUEBA CRM05 · 4b: estado %', j;
  end if;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

-- 5 · La pasada: apagada no empieza; encendida, una sola a la vez; terminar guarda cursores y suelta.
do $$
declare v jsonb;
begin
  insert into public.conta_crm_bitrix_copia (account_id, encendida) values ('c01a0000-0000-4000-8000-00000000000a', false)
  on conflict (account_id) do update set encendida = false;
  if public.conta_crm_bitrix_empezar('c01a0000-0000-4000-8000-00000000000a', 4) is not null then raise exception 'PRUEBA CRM05 · 5a: apagada no empieza'; end if;
  update public.conta_crm_bitrix_copia set encendida = true where account_id = 'c01a0000-0000-4000-8000-00000000000a';
  v := public.conta_crm_bitrix_empezar('c01a0000-0000-4000-8000-00000000000a', 4);
  if v is null or (v ->> 'carga_inicial')::boolean is not true then raise exception 'PRUEBA CRM05 · 5b: %', v; end if;
  if public.conta_crm_bitrix_empezar('c01a0000-0000-4000-8000-00000000000a', 4) is not null then raise exception 'PRUEBA CRM05 · 5c: dos pasadas a la vez'; end if;
  perform public.conta_crm_bitrix_terminar('c01a0000-0000-4000-8000-00000000000a', '{"deal": {"desde": "2026-12-02T10:00:00+01:00"}}', '{"deal": {"leidas": 2}}', null, true);
  if (select cursores #>> '{deal,desde}' from public.conta_crm_bitrix_copia where account_id = 'c01a0000-0000-4000-8000-00000000000a') <> '2026-12-02T10:00:00+01:00'
     or (select carga_inicial_at from public.conta_crm_bitrix_copia where account_id = 'c01a0000-0000-4000-8000-00000000000a') is null
     or public.conta_crm_bitrix_empezar('c01a0000-0000-4000-8000-00000000000a', 4) is null then
    raise exception 'PRUEBA CRM05 · 5d: terminar no ha guardado o no ha soltado';
  end if;
end $$;

-- 6 · El interruptor: un empleado no lo toca.
insert into public.conta_crm_rol (account_id, user_id, rol, equipo) values
  ('c01a0000-0000-4000-8000-00000000000a', 'c01a0000-0000-4000-8000-0000000000a7', 'empleado', null)
on conflict (account_id, user_id) do update set rol = excluded.rol;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a7', 'role', 'authenticated')::text, true);
do $$ begin
  begin
    perform public.conta_crm_bitrix_encender('c01a0000-0000-4000-8000-00000000000a', false);
    raise exception 'PRUEBA CRM05 · 6: un empleado ha apagado la copia';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

do $$ begin raise notice 'PRUEBA CRM05: todo en verde.'; end $$;
rollback;
