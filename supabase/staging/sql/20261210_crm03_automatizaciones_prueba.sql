-- supabase/staging/sql/20261210_crm03_automatizaciones_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba del CRM03 (20261210T1955_crm03_automatizaciones), que el ensayo pone
-- delante en la misma sesión. Todo en una transacción con ROLLBACK. Nombra lo nuevo: public.conta_crm_regla,
-- public.conta_crm_ejecucion, public.conta_crm_ajuste, public.conta_crm_aviso, public.conta_crm_trabajar(int),
-- public.conta_crm_barrer(), public.conta_crm_probar_regla(uuid,jsonb), public.conta_crm_reintentar(uuid).
--
-- En la cuenta A de la semilla C01 con sus usuarios de prueba (a1 admin, a6 encargado, a7 empleado), con la plantilla
-- de asesoría y fichas inventadas (T11). El trabajador y el barrido, como el servidor (como los lanza pg_cron). Por sus
-- CAMINOS:
--   1. Las reglas: un empleado no las crea; una acción desconocida o un paso de otro objeto no entran.
--   2. Probar con una ficha no escribe nada.
--   3. «Se crea una ficha» → asignar y mover: una sola vez aunque el trabajador pase dos veces, sin dispararse a sí
--      misma, con el rastro en el historial (origen automatización y la regla).
--   4. «Entra en un paso» con condición → tarea, esperar 2 días (despierta cuando toca) y avisar al responsable.
--   5. «Cambia un campo» → mandar mensaje con el interruptor apagado: no envía y lo dice.
--   6. «N días sin actividad»: una vez por racha.
--   7. Un fallo: reintentos con espera creciente y, al quinto, «Pendiente de revisar»; reintentar, solo quien puede.
--   8. Pausar la cuenta: los eventos esperan; al quitar la pausa, siguen. El trabajador no lo lanza un usuario.
--   9. La vuelta atrás, con datos dentro.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CRM03: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_trabajar(int)') is null then raise exception 'PRUEBA CRM03 · 0: falta la 1955 delante.'; end if;
  if to_regprocedure('public.conta_crm_aplicar_plantilla(uuid,text)') is null then raise exception 'PRUEBA CRM03 · 0: falta el núcleo (1830 y 1832).'; end if;
end $$;

create temp table _p (clave text primary key, id uuid) on commit drop;
grant all on _p to authenticated;

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select public.conta_crm_aplicar_plantilla('c01a0000-0000-4000-8000-00000000000a', 'asesoria');
insert into public.conta_crm_rol (account_id, user_id, rol, equipo) values
  ('c01a0000-0000-4000-8000-00000000000a', 'c01a0000-0000-4000-8000-0000000000a6', 'encargado', 'norte'),
  ('c01a0000-0000-4000-8000-00000000000a', 'c01a0000-0000-4000-8000-0000000000a7', 'empleado', 'norte')
on conflict (account_id, user_id) do update set rol = excluded.rol, equipo = excluded.equipo;
insert into _p select 'objeto', id from public.conta_crm_objeto where account_id = 'c01a0000-0000-4000-8000-00000000000a' and clave = 'prospecto';
insert into _p select 'p_' || p.clave, p.id from public.conta_crm_paso p join public.conta_crm_embudo e on e.id = p.embudo_id
 where e.account_id = 'c01a0000-0000-4000-8000-00000000000a' and e.clave = 'ventas';

-- 1 · Las reglas, como a1. Se crean apagadas.
insert into public.conta_crm_regla (id, account_id, objeto_id, nombre, disparador, condiciones, acciones) values
  ('c3000000-0000-4000-8000-000000000002', 'c01a0000-0000-4000-8000-00000000000a', (select id from _p where clave = 'objeto'),
   'Prospecto nuevo: a Marta y a conversación', '{"tipo": "se_crea"}', '[]',
   jsonb_build_array(jsonb_build_object('tipo', 'asignar', 'user_id', 'c01a0000-0000-4000-8000-0000000000a7'),
                     jsonb_build_object('tipo', 'mover', 'paso_id', (select id from _p where clave = 'p_en_conversacion')))),
  ('c3000000-0000-4000-8000-000000000001', 'c01a0000-0000-4000-8000-00000000000a', (select id from _p where clave = 'objeto'),
   'Propuesta de alta sin pagar', jsonb_build_object('tipo', 'entra_paso', 'paso_id', (select id from _p where clave = 'p_propuesta_enviada')),
   '[{"campo": "datos.servicio", "op": "igual", "valor": "alta_autonomo"}]',
   '[{"tipo": "crear_tarea", "titulo": "Recordar el pago", "dias_vence": 1}, {"tipo": "esperar", "dias": 2},
     {"tipo": "avisar", "texto": "Lleva 2 días sin pagar el alta"}]'),
  ('c3000000-0000-4000-8000-000000000003', 'c01a0000-0000-4000-8000-00000000000a', (select id from _p where clave = 'objeto'),
   'Tres días sin actividad', '{"tipo": "dias_sin_actividad", "dias": 3}', '[]',
   '[{"tipo": "crear_tarea", "titulo": "Volver a escribir"}]'),
  ('c3000000-0000-4000-8000-000000000004', 'c01a0000-0000-4000-8000-00000000000a', (select id from _p where clave = 'objeto'),
   'Cambia el precio: mandar WhatsApp', '{"tipo": "cambia_campo", "campo": "importe"}', '[]',
   '[{"tipo": "mandar_mensaje", "canal": "whatsapp", "texto": "Te paso el precio nuevo"}]');
do $$
begin
  begin
    insert into public.conta_crm_regla (account_id, objeto_id, nombre, disparador, acciones)
    values ('c01a0000-0000-4000-8000-00000000000a', (select id from _p where clave = 'objeto'), 'Mala', '{"tipo": "se_crea"}', '[{"tipo": "volar"}]');
    raise exception 'PRUEBA CRM03 · 1: entró una acción desconocida.';
  exception when invalid_parameter_value then null;
  end;
  begin
    insert into public.conta_crm_regla (account_id, objeto_id, nombre, disparador, acciones)
    values ('c01a0000-0000-4000-8000-00000000000a', (select id from _p where clave = 'objeto'), 'Mala', '{"tipo": "se_crea"}',
            '[{"tipo": "mover", "paso_id": "00000000-0000-4000-8000-000000000000"}]');
    raise exception 'PRUEBA CRM03 · 1: entró «mover» a un paso que no es de este objeto.';
  exception when invalid_parameter_value then null;
  end;
  if exists (select 1 from public.conta_crm_regla where activa) then raise exception 'PRUEBA CRM03 · 1: una regla nació encendida.'; end if;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a7', 'role', 'authenticated')::text, true);
do $$
begin
  insert into public.conta_crm_regla (account_id, objeto_id, nombre, disparador, acciones)
  values ('c01a0000-0000-4000-8000-00000000000a', (select id from _p where clave = 'objeto'), 'Del empleado', '{"tipo": "se_crea"}',
          '[{"tipo": "crear_tarea", "titulo": "x"}]');
  raise exception 'PRUEBA CRM03 · 1: un empleado ha creado una regla.';
exception when insufficient_privilege then null;
end $$;

-- 2 · Probar con una ficha, como a7, sin efectos. La ficha se crea con las reglas apagadas.
insert into _p select 'f1', public.conta_crm_crear_registro('c01a0000-0000-4000-8000-00000000000a', 'prospecto',
  '{"titulo": "Prospecto Inventado Uno", "telefono": "600000001", "importe": 48.40, "datos": {"servicio": "alta_autonomo"}}', 'whatsapp');
do $$
declare
  v jsonb;
  n_antes bigint;
begin
  select (select count(*) from public.conta_crm_tarea) + (select count(*) from public.conta_crm_ejecucion) + (select count(*) from public.conta_crm_actividad)
    into n_antes;
  v := public.conta_crm_probar_regla((select id from _p where clave = 'f1'), '{"id": "c3000000-0000-4000-8000-000000000001"}');
  if (v ->> 'cumple')::boolean is not true or v #>> '{acciones,0,haria}' <> 'Crearía la tarea «Recordar el pago» para dentro de 1 días'
     or v #>> '{acciones,2,haria}' <> 'No avisaría a nadie: la ficha no tiene responsable' then
    raise exception 'PRUEBA CRM03 · 2: probar no dice lo que haría: %', v;
  end if;
  v := public.conta_crm_probar_regla((select id from _p where clave = 'f1'),
         '{"condiciones": [{"campo": "importe", "op": "mayor", "valor": 100}], "acciones": [{"tipo": "mandar_mensaje", "canal": "whatsapp", "texto": "Hola"}]}');
  if (v ->> 'cumple')::boolean is not false or v #>> '{acciones,0,haria}' not like 'No mandaría nada%' then
    raise exception 'PRUEBA CRM03 · 2: probar una regla sin guardar no cuadra: %', v;
  end if;
  if (select count(*) from public.conta_crm_tarea) + (select count(*) from public.conta_crm_ejecucion) + (select count(*) from public.conta_crm_actividad) <> n_antes then
    raise exception 'PRUEBA CRM03 · 2: probar ha escrito algo.';
  end if;
end $$;

-- Se encienden (a1) y el trabajador se lleva lo que había (la F1 se creó con las reglas apagadas: no la toca).
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
update public.conta_crm_regla set activa = true where account_id = 'c01a0000-0000-4000-8000-00000000000a';
reset role;
select set_config('request.jwt.claims', '', true);
select public.conta_crm_trabajar();

-- 3 · «Se crea una ficha»: F2, como a1. El trabajador dos veces.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
insert into _p select 'f2', public.conta_crm_crear_registro('c01a0000-0000-4000-8000-00000000000a', 'prospecto',
  '{"titulo": "Prospecto Inventado Dos", "telefono": "600000002", "importe": 48.40, "datos": {"servicio": "alta_autonomo"}}', 'whatsapp');
reset role;
select set_config('request.jwt.claims', '', true);
select public.conta_crm_trabajar();
select public.conta_crm_trabajar();
do $$
declare
  v_f2 uuid := (select id from _p where clave = 'f2');
  v record;
begin
  select g.responsable_id, g.equipo, s.clave as paso into v from public.conta_crm_registro g join public.conta_crm_paso s on s.id = g.paso_id where g.id = v_f2;
  if v.responsable_id is distinct from 'c01a0000-0000-4000-8000-0000000000a7' or v.equipo is distinct from 'norte' or v.paso <> 'en_conversacion' then
    raise exception 'PRUEBA CRM03 · 3: «se crea» dejó la ficha con %, %, %.', v.responsable_id, v.equipo, v.paso;
  end if;
  if (select count(*) from public.conta_crm_ejecucion where registro_id = v_f2 and regla_id = 'c3000000-0000-4000-8000-000000000002') <> 1
     or (select estado from public.conta_crm_ejecucion where registro_id = v_f2 and regla_id = 'c3000000-0000-4000-8000-000000000002') <> 'hecha' then
    raise exception 'PRUEBA CRM03 · 3: «se crea» no corrió exactamente una vez hasta el final.';
  end if;
  if not exists (select 1 from public.conta_crm_actividad a where a.registro_id = v_f2 and a.tipo = 'cambio' and a.origen = 'automatizacion'
                  and a.regla_id = 'c3000000-0000-4000-8000-000000000002' and a.datos -> 'cambios' ? 'paso_id') then
    raise exception 'PRUEBA CRM03 · 3: el movimiento de la automatización no está en el historial con su regla.';
  end if;
  if exists (select 1 from public.conta_crm_ejecucion where registro_id = (select id from _p where clave = 'f1')) then
    raise exception 'PRUEBA CRM03 · 3: una regla actuó sobre una ficha creada cuando estaba apagada.';
  end if;
end $$;

-- 4 · «Entra en un paso» con condición: a7 mueve F2 a «Propuesta enviada».
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a7', 'role', 'authenticated')::text, true);
select public.conta_crm_mover((select id from _p where clave = 'f2'), (select id from _p where clave = 'p_propuesta_enviada'), 'pantalla');
reset role;
select set_config('request.jwt.claims', '', true);
select public.conta_crm_trabajar();
do $$
declare
  v_f2 uuid := (select id from _p where clave = 'f2');
  e public.conta_crm_ejecucion;
begin
  select * into e from public.conta_crm_ejecucion where registro_id = v_f2 and regla_id = 'c3000000-0000-4000-8000-000000000001';
  if e.estado <> 'esperando' or e.paso <> 2 or e.despertar_at < now() + interval '47 hours' or e.despertar_at > now() + interval '49 hours' then
    raise exception 'PRUEBA CRM03 · 4: tras la tarea, la ejecución no espera 2 días: % paso % hasta %.', e.estado, e.paso, e.despertar_at;
  end if;
  if not exists (select 1 from public.conta_crm_tarea t where t.registro_id = v_f2 and t.titulo = 'Recordar el pago'
                  and t.responsable_id = 'c01a0000-0000-4000-8000-0000000000a7' and t.regla_id = 'c3000000-0000-4000-8000-000000000001'
                  and t.vence_at between now() + interval '23 hours' and now() + interval '25 hours') then
    raise exception 'PRUEBA CRM03 · 4: la tarea no se creó para el responsable con su vencimiento.';
  end if;
  -- Pasan los 2 días.
  update public.conta_crm_ejecucion set despertar_at = now() - interval '1 second' where id = e.id;
  perform public.conta_crm_trabajar();
  if (select estado from public.conta_crm_ejecucion where id = e.id) <> 'hecha'
     or not exists (select 1 from public.conta_crm_aviso a where a.registro_id = v_f2 and a.user_id = 'c01a0000-0000-4000-8000-0000000000a7'
                     and a.texto = 'Lleva 2 días sin pagar el alta') then
    raise exception 'PRUEBA CRM03 · 4: al despertar no avisó al responsable o no terminó.';
  end if;
end $$;

-- 5 · «Cambia un campo» → mandar mensaje con el interruptor apagado (de serie).
update public.conta_crm_registro set importe = 60.50 where id = (select id from _p where clave = 'f2');
select public.conta_crm_trabajar();
do $$
declare
  e public.conta_crm_ejecucion;
begin
  select * into e from public.conta_crm_ejecucion where registro_id = (select id from _p where clave = 'f2') and regla_id = 'c3000000-0000-4000-8000-000000000004';
  if e.estado is distinct from 'hecha' or e.rastro #>> '{0,nota}' not like 'no enviado: los mensajes automáticos están apagados%' then
    raise exception 'PRUEBA CRM03 · 5: con el interruptor apagado, «mandar mensaje» no lo dice: % %.', e.estado, e.rastro;
  end if;
end $$;

-- 6 · «Tres días sin actividad»: F2 lleva 4 días callada. El barrido, dos veces: una sola ejecución.
update public.conta_crm_registro set ultima_actividad_at = now() - interval '4 days' where id = (select id from _p where clave = 'f2');
do $$
begin
  if public.conta_crm_barrer() < 1 then raise exception 'PRUEBA CRM03 · 6: el barrido no abrió «sin actividad».'; end if;
  if public.conta_crm_barrer() <> 0 then raise exception 'PRUEBA CRM03 · 6: el barrido repitió la misma racha.'; end if;
  perform public.conta_crm_trabajar();
  if not exists (select 1 from public.conta_crm_tarea where registro_id = (select id from _p where clave = 'f2') and titulo = 'Volver a escribir') then
    raise exception 'PRUEBA CRM03 · 6: «sin actividad» no creó su tarea.';
  end if;
end $$;

-- 7 · Un fallo: una regla mueve a un paso que después se archiva.
insert into public.conta_crm_regla (id, account_id, objeto_id, nombre, activa, disparador, acciones) values
  ('c3000000-0000-4000-8000-000000000005', 'c01a0000-0000-4000-8000-00000000000a', (select id from _p where clave = 'objeto'),
   'Nuevo a descartado', true, '{"tipo": "se_crea"}', jsonb_build_array(jsonb_build_object('tipo', 'mover', 'paso_id', (select id from _p where clave = 'p_descartado'))));
update public.conta_crm_paso set archivado_at = now() where id = (select id from _p where clave = 'p_descartado');
insert into _p select 'f3', public.conta_crm_crear_registro('c01a0000-0000-4000-8000-00000000000a', 'prospecto', '{"titulo": "Prospecto Inventado Tres"}', null);
select public.conta_crm_trabajar();
do $$
declare
  e public.conta_crm_ejecucion;
  i int;
begin
  select * into e from public.conta_crm_ejecucion where registro_id = (select id from _p where clave = 'f3') and regla_id = 'c3000000-0000-4000-8000-000000000005';
  if e.estado <> 'pendiente' or e.intentos <> 1 or e.despertar_at < now() + interval '110 seconds' or e.error not like 'El paso de destino ya no existe%' then
    raise exception 'PRUEBA CRM03 · 7: el primer fallo no espera 2 minutos con su error: % % % %.', e.estado, e.intentos, e.despertar_at, e.error;
  end if;
  for i in 2..5 loop
    update public.conta_crm_ejecucion set despertar_at = now() - interval '1 second' where id = e.id;
    perform public.conta_crm_trabajar();
  end loop;
  select * into e from public.conta_crm_ejecucion where id = e.id;
  if e.estado <> 'revisar' or e.intentos <> 5 then
    raise exception 'PRUEBA CRM03 · 7: al quinto fallo no queda «Pendiente de revisar»: % %.', e.estado, e.intentos;
  end if;
  -- Las demás reglas de esa ficha (se_crea → asignar y mover) sí corrieron: un fallo no para a las otras.
  if (select estado from public.conta_crm_ejecucion where registro_id = (select id from _p where clave = 'f3') and regla_id = 'c3000000-0000-4000-8000-000000000002') <> 'hecha' then
    raise exception 'PRUEBA CRM03 · 7: el fallo de una regla paró a otra.';
  end if;
end $$;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a7', 'role', 'authenticated')::text, true);
do $$
begin
  perform public.conta_crm_reintentar((select id from public.conta_crm_ejecucion where regla_id = 'c3000000-0000-4000-8000-000000000005'));
  raise exception 'PRUEBA CRM03 · 7: un empleado ha reintentado.';
exception when insufficient_privilege then null;
end $$;
do $$
begin
  perform public.conta_crm_trabajar();
  raise exception 'PRUEBA CRM03 · 8: un usuario ha lanzado el trabajador.';
exception when insufficient_privilege then null;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a6', 'role', 'authenticated')::text, true);
select public.conta_crm_reintentar((select id from public.conta_crm_ejecucion where regla_id = 'c3000000-0000-4000-8000-000000000005'));
do $$
begin
  if (select estado from public.conta_crm_ejecucion where regla_id = 'c3000000-0000-4000-8000-000000000005') <> 'pendiente' then
    raise exception 'PRUEBA CRM03 · 7: el encargado no pudo reintentar.';
  end if;
end $$;

-- 8 · La pausa de la cuenta (a1).
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
insert into public.conta_crm_ajuste (account_id, pausadas) values ('c01a0000-0000-4000-8000-00000000000a', true);
insert into _p select 'f4', public.conta_crm_crear_registro('c01a0000-0000-4000-8000-00000000000a', 'prospecto', '{"titulo": "Prospecto Inventado Cuatro"}', null);
reset role;
select set_config('request.jwt.claims', '', true);
select public.conta_crm_trabajar();
do $$
begin
  if exists (select 1 from public.conta_crm_ejecucion where registro_id = (select id from _p where clave = 'f4'))
     or not exists (select 1 from public.conta_crm_evento where registro_id = (select id from _p where clave = 'f4') and procesado_at is null) then
    raise exception 'PRUEBA CRM03 · 8: con la cuenta en pausa, el trabajador actuó o se comió el evento.';
  end if;
  update public.conta_crm_ajuste set pausadas = false where account_id = 'c01a0000-0000-4000-8000-00000000000a';
  perform public.conta_crm_trabajar();
  if (select responsable_id from public.conta_crm_registro where id = (select id from _p where clave = 'f4')) is distinct from 'c01a0000-0000-4000-8000-0000000000a7' then
    raise exception 'PRUEBA CRM03 · 8: al quitar la pausa, el evento guardado no siguió.';
  end if;
end $$;

-- 9 · La vuelta atrás, con datos dentro (como el servidor).
\i supabase/vuelta-atras/20261210T1955_crm03_automatizaciones.down.sql
do $$ begin
  if to_regclass('public.conta_crm_regla') is not null or to_regprocedure('public.conta_crm_trabajar(int)') is not null then
    raise exception 'PRUEBA CRM03 · 9: la vuelta atrás no quita lo nuevo.';
  end if;
  if to_regclass('public.conta_crm_registro') is null
     or not exists (select 1 from public.conta_crm_tarea where registro_id = (select id from _p where clave = 'f2') and titulo = 'Recordar el pago') then
    raise exception 'PRUEBA CRM03 · 9: la vuelta atrás se ha llevado el núcleo o lo que hicieron las reglas.';
  end if;
end $$;

select 'PRUEBA CRM03: todo en verde' as resultado;
rollback;
