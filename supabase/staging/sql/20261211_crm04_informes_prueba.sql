-- supabase/staging/sql/20261211_crm04_informes_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba del CRM04 (20261211T1440_crm04_informes), que el ensayo pone delante
-- en la misma sesión. Todo en una transacción con ROLLBACK. Nombra lo nuevo: public.conta_crm_inf_ficha,
-- public.conta_crm_inf_respuesta, public.conta_crm_inf_estado, public.conta_crm_inf_ajuste,
-- public.conta_crm_inf_refrescar(boolean,uuid), public.conta_crm_inf_embudo(uuid,uuid,date,date),
-- public.conta_crm_inf_origen(uuid,uuid,date,date), public.conta_crm_inf_respuesta(uuid,date,date),
-- public.conta_crm_inf_ingresos(uuid,uuid,date,date), public.conta_crm_inf_carga(uuid),
-- public.conta_crm_inf_fichas(uuid,jsonb,int).
--
-- En la cuenta A de la semilla C01 (a1 administrador, a7 empleado), en un embudo propio de la prueba (uno › dos ›
-- tres › gana | pierde) para que nada de lo que ya haya en la cuenta cambie las cuentas. Cuatro fichas inventadas
-- (T11) con su historial escrito a mano, y los números esperados contados a mano:
--   F1 (a7)   uno › dos › tres › gana; 100 € de renta; canal web; el cliente escribe dos veces, a7 contesta a los 30
--             min, una respuesta automática y otra vez el cliente, sin contestar.
--   F2 (a1)   uno › dos › pierde; sin precio; origen llamada.
--   F3 (nadie) uno › dos, cinco días en «dos» (el paso dice 2): atascada; 30 € pendientes; canal whatsapp.
--   F4 (a1)   en uno; 20 € de renta con un pago apuntado; canal whatsapp.
-- Por sus CAMINOS: el cálculo entero (el de la noche), los 5 informes como administrador y como empleado (con RLS), el
-- detalle de un número, el cálculo de cada 2 minutos tras mover y archivar una ficha, quién puede recalcular y la
-- vuelta atrás.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CRM04: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_inf_refrescar(boolean,uuid)') is null then raise exception 'PRUEBA CRM04 · 0: falta la 1440 delante.'; end if;
  if to_regprocedure('public.conta_crm_aplicar_plantilla(uuid,text)') is null then raise exception 'PRUEBA CRM04 · 0: falta el núcleo (1830 y 1832).'; end if;
end $$;

create temp table _p (clave text primary key, id uuid) on commit drop;
create temp table _r (clave text primary key, j jsonb) on commit drop;
grant all on _p, _r to authenticated;

-- 0 · La preparación, como el servidor.
select public.conta_crm_aplicar_plantilla('c01a0000-0000-4000-8000-00000000000a', 'asesoria');
insert into public.conta_crm_rol (account_id, user_id, rol, equipo) values
  ('c01a0000-0000-4000-8000-00000000000a', 'c01a0000-0000-4000-8000-0000000000a1', 'administrador', null),
  ('c01a0000-0000-4000-8000-00000000000a', 'c01a0000-0000-4000-8000-0000000000a7', 'empleado', 'norte')
on conflict (account_id, user_id) do update set rol = excluded.rol, equipo = excluded.equipo;
insert into _p values ('embudo', public.conta_crm_crear_embudo('c01a0000-0000-4000-8000-00000000000a', 'prospecto', 'inf_prueba', 'Prueba de informes',
  '[{"clave": "uno", "nombre": "Uno"}, {"clave": "dos", "nombre": "Dos", "dias_max": 2}, {"clave": "tres", "nombre": "Tres"},
    {"clave": "gana", "nombre": "Gana", "cierre": "ganado"}, {"clave": "pierde", "nombre": "Pierde", "cierre": "perdido"}]'));
insert into _p select 'objeto', objeto_id from public.conta_crm_embudo where id = (select id from _p where clave = 'embudo');
insert into _p select p.clave, p.id from public.conta_crm_paso p where p.embudo_id = (select id from _p where clave = 'embudo');

-- Las fichas, en el paso donde acaban, creadas el 10/11/2026 a las 09:00 de Madrid.
insert into _p values ('f1', gen_random_uuid()), ('f2', gen_random_uuid()), ('f3', gen_random_uuid()), ('f4', gen_random_uuid());
insert into public.conta_crm_registro (id, account_id, objeto_id, embudo_id, paso_id, titulo, importe, responsable_id, origen, datos, creado_at)
select (select id from _p where clave = f.f), 'c01a0000-0000-4000-8000-00000000000a', (select id from _p where clave = 'objeto'),
       (select id from _p where clave = 'embudo'), (select id from _p where clave = f.paso), 'Prospecto Inventado ' || f.f, f.importe,
       f.resp, f.origen, f.datos, '2026-11-10 09:00'::timestamp at time zone 'Europe/Madrid'
  from (values ('f1', 'gana', 100.00, 'c01a0000-0000-4000-8000-0000000000a7'::uuid, 'pantalla', '{"servicio": "renta", "canal": "web"}'::jsonb),
               ('f2', 'pierde', null, 'c01a0000-0000-4000-8000-0000000000a1'::uuid, 'llamada', '{}'::jsonb),
               ('f3', 'dos', 30.00, null, 'whatsapp', '{"servicio": "alta_autonomo", "canal": "whatsapp"}'::jsonb),
               ('f4', 'uno', 20.00, 'c01a0000-0000-4000-8000-0000000000a1'::uuid, 'pantalla', '{"servicio": "renta", "canal": "whatsapp"}'::jsonb))
       f(f, paso, importe, resp, origen, datos);
update public.conta_crm_registro set paso_desde = now() - interval '5 days' where id = (select id from _p where clave = 'f3');

-- Su historial (como lo habría escrito la base día a día).
insert into public.conta_crm_actividad (account_id, registro_id, tipo, datos, origen, autor_id, regla_id, at)
select 'c01a0000-0000-4000-8000-00000000000a', (select id from _p where clave = h.f), h.tipo,
       case when h.tipo = 'cambio' then jsonb_build_object('cambios', jsonb_build_object('paso_id', jsonb_build_object(
              'antes', (select id from _p where clave = h.de), 'despues', (select id from _p where clave = h.a))))
            else '{"texto": "Inventado"}'::jsonb end,
       h.origen, h.autor, h.regla, ('2026-11-10 09:00'::timestamp at time zone 'Europe/Madrid') + h.despues
  from (values
    ('f1', 'cambio', 'uno', 'dos', 'pantalla', null::uuid, null::uuid, interval '1 day'),
    ('f1', 'cambio', 'dos', 'tres', 'pantalla', null, null, interval '2 days'),
    ('f1', 'cambio', 'tres', 'gana', 'pantalla', null, null, interval '3 days'),
    ('f1', 'wa_entrada', null, null, 'whatsapp', null, null, interval '15 minutes'),
    ('f1', 'wa_entrada', null, null, 'whatsapp', null, null, interval '16 minutes'),
    ('f1', 'wa_salida', null, null, 'pantalla', 'c01a0000-0000-4000-8000-0000000000a7'::uuid, null, interval '45 minutes'),
    ('f1', 'wa_salida', null, null, 'automatizacion', null, null, interval '55 minutes'),
    ('f1', 'wa_entrada', null, null, 'whatsapp', null, null, interval '75 minutes'),
    ('f2', 'cambio', 'uno', 'dos', 'pantalla', null, null, interval '1 day'),
    ('f2', 'cambio', 'dos', 'pierde', 'pantalla', null, null, interval '2 days'),
    ('f3', 'cambio', 'uno', 'dos', 'pantalla', null, null, interval '1 day'),
    ('f4', 'pago', null, null, 'pantalla', null, null, interval '6 days')) h(f, tipo, de, a, origen, autor, regla, despues);
insert into public.conta_crm_tarea (account_id, registro_id, titulo, vence_at, responsable_id) values
  ('c01a0000-0000-4000-8000-00000000000a', (select id from _p where clave = 'f1'), 'Llamar (vencida)', now() - interval '1 day', 'c01a0000-0000-4000-8000-0000000000a7'),
  ('c01a0000-0000-4000-8000-00000000000a', (select id from _p where clave = 'f2'), 'Llamar (la semana que viene)', now() + interval '7 days', 'c01a0000-0000-4000-8000-0000000000a1');

-- 1 · El cálculo entero, como pg_cron de noche.
do $$
declare
  r jsonb := public.conta_crm_inf_refrescar(true, 'c01a0000-0000-4000-8000-00000000000a');
begin
  if (r ->> 'ocupado')::boolean then raise exception 'PRUEBA CRM04 · 1: el cálculo dice que está ocupado.'; end if;
  if (select count(*) from public.conta_crm_inf_ficha where embudo_id = (select id from _p where clave = 'embudo')) <> 4 then
    raise exception 'PRUEBA CRM04 · 1: tendría que haber 4 fichas resumidas en el embudo de la prueba.';
  end if;
  if (select perdido_en from public.conta_crm_inf_ficha where registro_id = (select id from _p where clave = 'f2')) <> (select id from _p where clave = 'dos') then
    raise exception 'PRUEBA CRM04 · 1: F2 se perdió desde «dos».';
  end if;
  if (select cobrado_at from public.conta_crm_inf_ficha where registro_id = (select id from _p where clave = 'f4'))
     <> ('2026-11-10 09:00'::timestamp at time zone 'Europe/Madrid') + interval '6 days' then
    raise exception 'PRUEBA CRM04 · 1: F4 se cobró con el pago apuntado.';
  end if;
end $$;

-- 2 · Los informes como a1 (administrador).
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
insert into _r select 'a1_embudo', public.conta_crm_inf_embudo('c01a0000-0000-4000-8000-00000000000a', (select id from _p where clave = 'embudo'), '2026-11-01', '2026-11-30');
insert into _r select 'a1_origen', public.conta_crm_inf_origen('c01a0000-0000-4000-8000-00000000000a', (select id from _p where clave = 'objeto'), '2026-11-10', '2026-11-10');
insert into _r select 'a1_respuesta', public.conta_crm_inf_respuesta('c01a0000-0000-4000-8000-00000000000a', '2026-11-10', '2026-11-10');
insert into _r select 'a1_ingresos', public.conta_crm_inf_ingresos('c01a0000-0000-4000-8000-00000000000a', (select id from _p where clave = 'objeto'), '2026-11-10', '2026-11-16');
insert into _r select 'a1_carga', public.conta_crm_inf_carga('c01a0000-0000-4000-8000-00000000000a');
insert into _r select 'a1_llegaron_dos', public.conta_crm_inf_fichas('c01a0000-0000-4000-8000-00000000000a',
  jsonb_build_object('informe', 'embudo', 'embudo_id', (select id from _p where clave = 'embudo'), 'paso_id', (select id from _p where clave = 'dos'), 'que', 'llegaron'), 50);
-- Un periodo sin fichas: todo a cero, sin errores.
insert into _r select 'a1_vacio', public.conta_crm_inf_embudo('c01a0000-0000-4000-8000-00000000000a', (select id from _p where clave = 'embudo'), '2020-01-01', '2020-01-31');
do $$
declare
  e jsonb := (select j from _r where clave = 'a1_embudo');
  paso jsonb;
begin
  if (e ->> 'total')::int <> 4 or (e ->> 'ganadas')::int <> 1 or (e ->> 'perdidas')::int <> 1 or (e ->> 'abiertas')::int <> 2 then
    raise exception 'PRUEBA CRM04 · 2: el embudo da % (esperaba 4 fichas: 1 ganada, 1 perdida, 2 abiertas).', e;
  end if;
  for paso in select x from jsonb_array_elements(e -> 'pasos') x loop
    if (paso ->> 'nombre', (paso ->> 'llegaron')::int, (paso ->> 'estan')::int, (paso ->> 'perdidas_desde')::int, (paso ->> 'atascadas')::int)
       not in (('Uno', 4, 1, 0, 0), ('Dos', 3, 1, 1, 1), ('Tres', 1, 0, 0, 0), ('Gana', 1, 1, 0, 0), ('Pierde', 1, 1, 0, 0)) then
      raise exception 'PRUEBA CRM04 · 2: el paso del embudo no cuadra: %', paso;
    end if;
  end loop;
  if ((select j from _r where clave = 'a1_vacio') ->> 'total')::int <> 0 then raise exception 'PRUEBA CRM04 · 2: un periodo vacío no da 0.'; end if;
  -- Origen: web 1 (ganada, 100 €), whatsapp 2 (F4 ganada por el pago, 20 €; F3 abierta), llamada 1 (perdida).
  if not ((select j from _r where clave = 'a1_origen') -> 'filas') @> '[{"origen": "web", "fichas": 1, "ganadas": 1, "cobrado": 100.00},
        {"origen": "whatsapp", "fichas": 2, "ganadas": 1, "abiertas": 1, "cobrado": 20.00}, {"origen": "llamada", "fichas": 1, "perdidas": 1}]' then
    raise exception 'PRUEBA CRM04 · 2: el origen no cuadra: %', (select j from _r where clave = 'a1_origen');
  end if;
  -- Respuesta: 2 esperas en F1 (la automática no cuenta), 1 respondida a los 30 min por a7, 1 sin responder; a las 9.
  if not (select j from _r where clave = 'a1_respuesta') @> '{"total": 2, "sin_responder": 1, "mediana_min": 30,
        "personas": [{"persona": "c01a0000-0000-4000-8000-0000000000a7", "esperas": 2, "respondidas": 1, "en_una_hora": 1}],
        "horas": [{"hora": 9, "esperas": 1}, {"hora": 10, "esperas": 1, "sin_responder": 1}]}' then
    raise exception 'PRUEBA CRM04 · 2: el tiempo de respuesta no cuadra: %', (select j from _r where clave = 'a1_respuesta');
  end if;
  -- Ingresos de noviembre: renta 120 € enviados (F1 y F4), 120 cobrados; alta 30 € enviados y pendientes.
  if not ((select j from _r where clave = 'a1_ingresos') -> 'filas') @> '[{"mes": "2026-11", "servicio": "renta", "enviadas": 2, "enviado": 120.00, "cobradas": 2, "cobrado": 120.00, "pendientes": 0},
        {"mes": "2026-11", "servicio": "alta_autonomo", "enviadas": 1, "enviado": 30.00, "pendientes": 1, "pendiente": 30.00, "cobradas": 0}]' then
    raise exception 'PRUEBA CRM04 · 2: los ingresos no cuadran: %', (select j from _r where clave = 'a1_ingresos');
  end if;
  -- Carga: a7 una tarea vencida; la ficha atascada (F3) no tiene responsable.
  -- (La carga es de toda la cuenta, sin periodo: puede haber más fichas de otras pruebas; se mira que estén las nuestras.)
  if not exists (select 1 from jsonb_array_elements((select j from _r where clave = 'a1_carga') -> 'filas') x
                  where x ->> 'persona' = 'c01a0000-0000-4000-8000-0000000000a7' and (x ->> 'vencidas')::int >= 1)
     or not exists (select 1 from jsonb_array_elements((select j from _r where clave = 'a1_carga') -> 'filas') x
                     where x -> 'persona' = 'null'::jsonb and (x ->> 'atascadas')::int >= 1) then
    raise exception 'PRUEBA CRM04 · 2: la carga no cuadra: %', (select j from _r where clave = 'a1_carga');
  end if;
  if ((select j from _r where clave = 'a1_llegaron_dos') ->> 'total')::int <> 3
     or jsonb_array_length((select j from _r where clave = 'a1_llegaron_dos') -> 'filas') <> 3 then
    raise exception 'PRUEBA CRM04 · 2: el detalle de «llegaron a dos» tendría que enseñar F1, F2 y F3.';
  end if;
  if (select j from _r where clave = 'a1_embudo') ->> 'calculado_at' is null then
    raise exception 'PRUEBA CRM04 · 2: el informe no dice cuándo se calculó.';
  end if;
end $$;

-- 3 · Como a7 (empleado): solo lo suyo y lo sin dueño (F1 y F3), en el informe y en el detalle; no recalcula ni escribe.
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a7', 'role', 'authenticated')::text, true);
insert into _r select 'a7_embudo', public.conta_crm_inf_embudo('c01a0000-0000-4000-8000-00000000000a', (select id from _p where clave = 'embudo'), null, null);
insert into _r select 'a7_llegaron_dos', public.conta_crm_inf_fichas('c01a0000-0000-4000-8000-00000000000a',
  jsonb_build_object('informe', 'embudo', 'embudo_id', (select id from _p where clave = 'embudo'), 'paso_id', (select id from _p where clave = 'dos'), 'que', 'llegaron'), 50);
insert into _r select 'a7_tareas', public.conta_crm_inf_fichas('c01a0000-0000-4000-8000-00000000000a',
  '{"informe": "carga", "persona": "c01a0000-0000-4000-8000-0000000000a7", "que": "vencidas"}', 50);
do $$
begin
  if ((select j from _r where clave = 'a7_embudo') ->> 'total')::int <> 2 then
    raise exception 'PRUEBA CRM04 · 3: el empleado tendría que ver 2 fichas (F1 y F3): %', (select j from _r where clave = 'a7_embudo');
  end if;
  if ((select j from _r where clave = 'a7_llegaron_dos') ->> 'total')::int <> 2 then
    raise exception 'PRUEBA CRM04 · 3: el detalle del empleado tendría que tener 2 fichas.';
  end if;
  if (select j from _r where clave = 'a7_tareas') ->> 'tipo' <> 'tareas'
     or jsonb_array_length((select j from _r where clave = 'a7_tareas') -> 'filas') <> 1 then
    raise exception 'PRUEBA CRM04 · 3: el detalle de las vencidas de a7 tendría que ser su tarea.';
  end if;
  begin
    perform public.conta_crm_inf_refrescar(true, 'c01a0000-0000-4000-8000-00000000000a');
    raise exception 'PRUEBA CRM04 · 3: un empleado ha recalculado los informes.';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from public.conta_crm_inf_ficha;
    raise exception 'PRUEBA CRM04 · 3: un empleado ha borrado el resumen.';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 4 · El de cada 2 minutos: a1 mueve F4 a «dos» y archiva F3; el cálculo solo mira las fichas con historial nuevo.
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select public.conta_crm_mover((select id from _p where clave = 'f4'), (select id from _p where clave = 'dos'));
select public.conta_crm_archivar((select id from _p where clave = 'f3'));
reset role;
select set_config('request.jwt.claims', '', true);
do $$
declare
  r jsonb := public.conta_crm_inf_refrescar(false, 'c01a0000-0000-4000-8000-00000000000a');
  f4 public.conta_crm_inf_ficha;
begin
  -- Las de la prueba son 2 (F3 y F4); la cuenta puede tener otras con historial de esta misma transacción.
  if coalesce((r -> 'cuentas' -> 0 ->> 'fichas')::int, 0) < 2 then raise exception 'PRUEBA CRM04 · 4: el cálculo no ha visto los cambios: %', r; end if;
  if exists (select 1 from public.conta_crm_inf_ficha where registro_id = (select id from _p where clave = 'f3')) then
    raise exception 'PRUEBA CRM04 · 4: una ficha archivada sigue en los informes.';
  end if;
  select * into f4 from public.conta_crm_inf_ficha where registro_id = (select id from _p where clave = 'f4');
  if f4.paso_id <> (select id from _p where clave = 'dos') or not ((select id from _p where clave = 'dos') = any(f4.pasos_alcanzados))
     or not ((select id from _p where clave = 'uno') = any(f4.pasos_alcanzados)) then
    raise exception 'PRUEBA CRM04 · 4: F4 tendría que estar en «dos» habiendo pasado por «uno»: %', to_jsonb(f4);
  end if;
  if (select (x ->> 'llegaron')::int from jsonb_array_elements(public.conta_crm_inf_embudo('c01a0000-0000-4000-8000-00000000000a',
        (select id from _p where clave = 'embudo'), null, null) -> 'pasos') x where x ->> 'nombre' = 'Dos') <> 3 then
    raise exception 'PRUEBA CRM04 · 4: tras mover F4 y archivar F3, a «dos» llegaron F1, F2 y F4.';
  end if;
end $$;

-- 5 · La vuelta atrás, con datos dentro (como el servidor).
\i supabase/vuelta-atras/20261211T1440_crm04_informes.down.sql
do $$ begin
  if to_regclass('public.conta_crm_inf_ficha') is not null or to_regprocedure('public.conta_crm_inf_refrescar(boolean,uuid)') is not null then
    raise exception 'PRUEBA CRM04 · 5: la vuelta atrás no quita lo nuevo.';
  end if;
  if to_regclass('public.conta_crm_registro') is null
     or not exists (select 1 from public.conta_crm_registro where id = (select id from _p where clave = 'f1')) then
    raise exception 'PRUEBA CRM04 · 5: la vuelta atrás se ha llevado el núcleo o sus fichas.';
  end if;
end $$;

select 'PRUEBA CRM04: todo en verde' as resultado;
rollback;
