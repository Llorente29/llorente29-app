-- scripts/crm/informes-carga-local.sql
--
-- CRM04 · Prueba de rapidez de los informes del CRM, SOLO EN LA BASE LOCAL del W09 (scripts/staging/base-local.sh)
-- con la 1830, la 1832, la 1955 y la 1440 aplicadas. Nunca en staging ni en producción: mete 50.000 fichas con su
-- historial (en una transacción con ROLLBACK).
--
--   psql -X -d staging_local -f scripts/crm/informes-carga-local.sql
--
-- En la cuenta A de la semilla C01, con fichas inventadas (T11), repartidas en 12 meses por el embudo de ventas de la
-- plantilla de asesoría: cada una con su camino de pasos, dos mensajes del cliente y una respuesta, precio en la
-- mitad y tareas en una de cada cinco. Mide:
--   · el cálculo entero (el de la noche) y el de cada 2 minutos con 200 fichas tocadas;
--   · como a1 (administrador) y a7 (empleado, con RLS), 10 veces, cada tablero (los 5 informes) y el detalle de un
--     número: un tablero tiene que abrir en menos de 1 s (el encargo 3) y para si no.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'CARGA CRM04: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select public.conta_crm_aplicar_plantilla('c01a0000-0000-4000-8000-00000000000a', 'asesoria');
create temp table _pasos on commit drop as
select p.id, p.clave, p.orden, e.id as embudo_id, e.objeto_id from public.conta_crm_paso p join public.conta_crm_embudo e on e.id = p.embudo_id
 where e.account_id = 'c01a0000-0000-4000-8000-00000000000a' and e.clave = 'ventas';

-- Cada ficha n: su destino (0-2 nuevos, 3-4 en conversación, 5 propuesta, 6-7 pagado, 8-9 descartado) y su camino.
create temp table _f on commit drop as
select n, gen_random_uuid() as id,
       now() - make_interval(days => 5 + (n % 360), hours => (n % 24)) as creado,
       (array['nuevos', 'nuevos', 'nuevos', 'en_conversacion', 'en_conversacion', 'propuesta_enviada', 'pagado', 'pagado',
              'descartado', 'descartado'])[1 + n % 10] as destino
  from generate_series(1, 50000) n;
insert into public.conta_crm_registro (id, account_id, objeto_id, embudo_id, paso_id, titulo, telefono, correo, importe,
                                       responsable_id, origen, datos, creado_at)
select f.id, 'c01a0000-0000-4000-8000-00000000000a', p.objeto_id, p.embudo_id, p.id, 'Prospecto Inventado ' || f.n,
       '6' || lpad(f.n::text, 8, '0'), 'prospecto' || f.n || '@ejemplo.test',
       case when f.n % 2 = 0 then (array[48.40, 78.65, 24.20, 60.50])[1 + f.n % 4] end,
       case f.n % 3 when 0 then 'c01a0000-0000-4000-8000-0000000000a7'::uuid when 1 then 'c01a0000-0000-4000-8000-0000000000a1'::uuid end,
       'whatsapp',
       jsonb_build_object('servicio', (array['alta_autonomo', 'renta', 'certificado', 'asesoria_online'])[1 + f.n % 4],
                          'canal', (array['whatsapp', 'whatsapp', 'web', 'llamada', 'recomendacion'])[1 + f.n % 5]),
       f.creado
  from _f f join _pasos p on p.clave = f.destino;
-- El camino: de nuevos al destino, un paso cada día (descartado sale de conversación o de propuesta).
insert into public.conta_crm_actividad (account_id, registro_id, tipo, datos, origen, at)
select 'c01a0000-0000-4000-8000-00000000000a', f.id, 'cambio',
       jsonb_build_object('cambios', jsonb_build_object('paso_id', jsonb_build_object('antes', a.id, 'despues', b.id))),
       'pantalla', f.creado + make_interval(days => c.i::int)
  from _f f
  join lateral (select * from unnest(case f.destino
          when 'en_conversacion' then array['nuevos', 'en_conversacion']
          when 'propuesta_enviada' then array['nuevos', 'en_conversacion', 'propuesta_enviada']
          when 'pagado' then array['nuevos', 'en_conversacion', 'propuesta_enviada', 'pagado']
          when 'descartado' then case when f.n % 4 = 0 then array['nuevos', 'en_conversacion', 'descartado']
                                      else array['nuevos', 'en_conversacion', 'propuesta_enviada', 'descartado'] end
          else array['nuevos'] end) with ordinality c(clave, i)) c on c.i > 1
  join _pasos b on b.clave = c.clave
  join lateral (select x.clave from unnest(case f.destino
          when 'descartado' then case when f.n % 4 = 0 then array['nuevos', 'en_conversacion', 'descartado']
                                      else array['nuevos', 'en_conversacion', 'propuesta_enviada', 'descartado'] end
          else array['nuevos', 'en_conversacion', 'propuesta_enviada', 'pagado'] end) with ordinality x(clave, j)
         where x.j = c.i - 1) ant on true
  join _pasos a on a.clave = ant.clave;
-- Los mensajes: el cliente escribe dos veces seguidas, alguien contesta (en una de cada siete, nadie).
insert into public.conta_crm_actividad (account_id, registro_id, tipo, datos, origen, autor_id, at)
select 'c01a0000-0000-4000-8000-00000000000a', f.id, m.tipo, '{"texto": "Mensaje inventado"}', 'whatsapp', m.autor,
       f.creado + m.despues
  from _f f
  cross join lateral (values ('wa_entrada', null::uuid, interval '1 minute'), ('wa_entrada', null::uuid, interval '3 minutes'),
                             ('wa_salida', case f.n % 2 when 0 then 'c01a0000-0000-4000-8000-0000000000a7'::uuid
                                                        else 'c01a0000-0000-4000-8000-0000000000a1'::uuid end,
                              make_interval(mins => 5 + (f.n % 600)))) m(tipo, autor, despues)
 where m.tipo = 'wa_entrada' or f.n % 7 <> 0;
insert into public.conta_crm_tarea (account_id, registro_id, titulo, vence_at, responsable_id)
select 'c01a0000-0000-4000-8000-00000000000a', f.id, 'Llamar', now() + make_interval(days => (f.n % 11) - 5),
       case f.n % 3 when 0 then 'c01a0000-0000-4000-8000-0000000000a7'::uuid when 1 then 'c01a0000-0000-4000-8000-0000000000a1'::uuid end
  from _f f where f.n % 5 = 0;
analyze public.conta_crm_registro;
analyze public.conta_crm_actividad;
analyze public.conta_crm_tarea;

create temp table _medida (quien text, que text, ms numeric, filas int) on commit drop;
grant all on _medida to authenticated;
grant select on _pasos to authenticated;

-- El cálculo entero y el de cada 2 minutos (como pg_cron).
do $$
declare
  t0 timestamptz := clock_timestamp();
  r jsonb;
begin
  r := public.conta_crm_inf_refrescar(true, 'c01a0000-0000-4000-8000-00000000000a');
  insert into _medida values ('servidor', 'cálculo entero', extract(epoch from clock_timestamp() - t0) * 1000,
    (select count(*) from public.conta_crm_inf_ficha where account_id = 'c01a0000-0000-4000-8000-00000000000a'));
  -- 200 fichas con algo nuevo (un mensaje): el de cada 2 minutos solo las mira a ellas. En esta transacción todo lo
  -- que escriben los disparadores lleva la misma hora (now()), así que el último cálculo se pone más allá de ella y del
  -- solape de 5 minutos, y los 200 mensajes, después.
  update public.conta_crm_inf_estado set hasta = now() + interval '6 minutes' where account_id = 'c01a0000-0000-4000-8000-00000000000a';
  insert into public.conta_crm_actividad (account_id, registro_id, tipo, datos, origen, at)
  select 'c01a0000-0000-4000-8000-00000000000a', f.id, 'wa_entrada', '{"texto": "Otro"}', 'whatsapp', now() + interval '2 minutes'
    from _f f where f.n <= 200;
  t0 := clock_timestamp();
  r := public.conta_crm_inf_refrescar(false, 'c01a0000-0000-4000-8000-00000000000a');
  insert into _medida values ('servidor', 'cálculo de 2 minutos', extract(epoch from clock_timestamp() - t0) * 1000,
    (r -> 'cuentas' -> 0 ->> 'fichas')::int);
end $$;
analyze public.conta_crm_inf_ficha;
analyze public.conta_crm_inf_respuesta;

set local role authenticated;
do $$
declare
  u record;
  i int;
  t0 timestamptz;
  n int;
  j jsonb;
  v_cuenta uuid := 'c01a0000-0000-4000-8000-00000000000a';
  v_embudo uuid := (select embudo_id from _pasos limit 1);
  v_objeto uuid := (select objeto_id from _pasos limit 1);
  v_paso uuid := (select id from _pasos where clave = 'en_conversacion');
begin
  for u in select * from (values ('a1 administrador', 'c01a0000-0000-4000-8000-0000000000a1'), ('a7 empleado', 'c01a0000-0000-4000-8000-0000000000a7')) x(quien, id) loop
    perform set_config('request.jwt.claims', json_build_object('sub', u.id, 'role', 'authenticated')::text, true);
    for i in 1..10 loop
      t0 := clock_timestamp();
      j := public.conta_crm_inf_embudo(v_cuenta, v_embudo, null, null);
      insert into _medida values (u.quien, '1 embudo', extract(epoch from clock_timestamp() - t0) * 1000, (j ->> 'total')::int);
      t0 := clock_timestamp();
      j := public.conta_crm_inf_origen(v_cuenta, v_objeto, null, null);
      insert into _medida values (u.quien, '2 origen', extract(epoch from clock_timestamp() - t0) * 1000, jsonb_array_length(j -> 'filas'));
      t0 := clock_timestamp();
      j := public.conta_crm_inf_respuesta(v_cuenta, null, null);
      insert into _medida values (u.quien, '3 respuesta', extract(epoch from clock_timestamp() - t0) * 1000, (j ->> 'total')::int);
      t0 := clock_timestamp();
      j := public.conta_crm_inf_ingresos(v_cuenta, v_objeto, null, null);
      insert into _medida values (u.quien, '4 ingresos', extract(epoch from clock_timestamp() - t0) * 1000, jsonb_array_length(j -> 'filas'));
      t0 := clock_timestamp();
      j := public.conta_crm_inf_carga(v_cuenta);
      insert into _medida values (u.quien, '5 carga', extract(epoch from clock_timestamp() - t0) * 1000, jsonb_array_length(j -> 'filas'));
      t0 := clock_timestamp();
      j := public.conta_crm_inf_fichas(v_cuenta, jsonb_build_object('informe', 'embudo', 'embudo_id', v_embudo, 'paso_id', v_paso, 'que', 'llegaron'), 200);
      insert into _medida values (u.quien, '6 detalle (llegaron a conversación)', extract(epoch from clock_timestamp() - t0) * 1000, (j ->> 'total')::int);
    end loop;
  end loop;
end $$;
reset role;
-- El tablero entero = los 5 informes de una vez (lo que pide la pantalla al abrir).
insert into _medida
select quien, 'tablero (los 5, media)', sum(ms) / 10, null from _medida where que ~ '^[1-5] ' group by quien;
select quien, que, round(max(ms), 1) as peor_ms, round(percentile_cont(0.5) within group (order by ms)::numeric, 1) as mediana_ms,
       max(filas) as filas
  from _medida group by 1, 2 order by 1, 2;
do $$ begin
  if exists (select 1 from _medida where que = 'tablero (los 5, media)' and ms >= 1000) then raise exception 'CARGA CRM04: un tablero pasa de 1 s.'; end if;
  if exists (select 1 from _medida where que ~ '^[1-6] ' and ms >= 1000) then raise exception 'CARGA CRM04: un informe pasa de 1 s.'; end if;
  if (select max(filas) from _medida where que = 'cálculo entero') <> 50000 then raise exception 'CARGA CRM04: el cálculo no tiene las 50.000 fichas.'; end if;
  if (select max(filas) from _medida where que = 'cálculo de 2 minutos') <> 200 then raise exception 'CARGA CRM04: el cálculo de 2 minutos no mira solo las 200 tocadas.'; end if;
end $$;
select 'CARGA CRM04: en verde' as resultado;
rollback;
