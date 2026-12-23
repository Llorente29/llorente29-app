-- supabase/staging/sql/20261222_ca48ee_alta_bloque_de_dia_prueba.sql
--
-- SOLO STAGING (y una base local). Todo en una transacción con ROLLBACK, con datos INVENTADOS (T11). Prueba de 20261222T1800_ca48ee_alta_bloque_de_dia sobre
-- public._conta_alta_bloque_en_ventana y public.conta_alta_bloque_prueba_dia_vuelta: abierta de 07:30 a 02:45; un freno la cierra hasta las
-- 20:00 de ese día y al siguiente vuelve; sin cola no mide; y tres fallos del todo la paran.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA de día: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if not exists (select 1 from public.accounts where id = 'd5ac0000-0000-4000-8000-0000000000a0' and tax_advisor_since is not null) then
    raise exception 'PRUEBA de día: falta la asesoría de la semilla P01 (despacho). Pasa la semilla antes.';
  end if;
end $$;
\i supabase/migrations/20261219T1200_nawpxz_sem1a_semaforo_autonomos.sql
\i supabase/migrations/20261219T1850_pehk3v_alt7a_alta_en_bloque.sql
\i supabase/migrations/20261219T2100_c2x7q4_alt7c2_alta_en_bloque_noche.sql
\i supabase/migrations/20261222T1400_ca48ee_alta_bloque_prueba_de_dia.sql
\i supabase/migrations/20261221T2340_9wg07y_alta_bloque_sin_tope.sql
\i supabase/migrations/20261222T1530_ca48ee_prueba_de_dia_repetir.sql
\i supabase/migrations/20261222T1700_ca48ee_alta_bloque_desde_las_20.sql
create temp table _h as select f, md5(pg_get_functiondef(to_regprocedure(f))) h from unnest(array['public._conta_alta_bloque_en_ventana(timestamptz)', 'public.conta_alta_bloque_prueba_dia_vuelta()', 'public.conta_alta_bloque_crear(uuid,jsonb,text)']) f;
update public.conta_alta_bloque_prueba_dia set parada_en = '2026-12-22 15:45+01', parada_motivo = 'demasiadas conexiones';
\i supabase/migrations/20261222T1800_ca48ee_alta_bloque_de_dia.sql
do $$
declare r record;
begin
  if (select parada_en from public.conta_alta_bloque_prueba_dia) is not null or not public._conta_alta_bloque_en_ventana('2026-12-22 16:30+01') then raise exception 'la parada de la prueba debía levantarse.'; end if;
  for r in select * from (values ('2026-12-23 02:44+01', true), ('2026-12-23 02:45+01', false), ('2026-12-23 07:29+01', false), ('2026-12-23 07:30+01', true),
      ('2026-12-23 12:00+01', true), ('2026-12-23 20:00+01', true), ('2027-07-01 07:29+02', false), ('2027-07-01 07:30+02', true)) x(t, debe) loop
    if public._conta_alta_bloque_en_ventana(r.t::timestamptz) is distinct from r.debe then raise exception 'a las % debía ser %.', r.t, r.debe; end if;
  end loop;
  update public.conta_alta_bloque_prueba_dia set parada_en = '2026-12-23 11:00+01', parada_motivo = 'x';
  for r in select * from (values ('2026-12-23 12:00+01', false), ('2026-12-23 20:00+01', true), ('2026-12-24 07:15+01', false), ('2026-12-24 08:00+01', true)) x(t, debe) loop
    if public._conta_alta_bloque_en_ventana(r.t::timestamptz) is distinct from r.debe then raise exception 'con el freno del 23, a las % debía ser %.', r.t, r.debe; end if;
  end loop;
  update public.conta_alta_bloque_prueba_dia set parada_en = null, parada_motivo = null;
end $$;

insert into public.conta_semaforo_autonomo (account_id, codigo, nombre, nif, tipo_contabilidad, lectura, leido_en)
select 'd5ac0000-0000-4000-8000-0000000000a0', g::text, 'PRUEBA DE DIA ' || g, 'X00' || g || 'Z', 1,
       jsonb_build_object('actividad', jsonb_build_object('ejercicio', 2026, 'tramo', 2, 'movimientos', g - 9400)), now() - interval '1 day'
  from generate_series(9401, 9404) g;
do $$
declare v_n int; v_hora time := (clock_timestamp() at time zone 'Europe/Madrid')::time;
begin
  delete from public.conta_alta_bloque_prueba_medida;   -- lo que ya hubiera en esta base (el cron de la prueba también mide aquí)
  perform public.conta_alta_bloque_prueba_dia_vuelta();
  if exists (select 1 from public.conta_alta_bloque_prueba_medida) then raise exception 'sin cola no debía medir.'; end if;
  if v_hora < time '07:30' or v_hora >= time '19:58' then raise notice 'Fuera del horario de trabajo: la vuelta no se prueba ahora.'; return; end if;
  perform set_config('request.jwt.claims', '{"sub":"d5ac0000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
  if public.conta_alta_bloque_crear('d5ac0000-0000-4000-8000-0000000000a0',
    (select jsonb_agg(jsonb_build_object('codigo', g::text, 'regimen', 'simplificada')) from generate_series(9401, 9404) g), 'prueba de día') ->> 'texto' not like '%de 07:30 a 02:45%' then raise exception 'crear no dice la hora nueva.'; end if;
  update public.conta_alta_bloque_item set siguiente_intento = now() + interval '1 day';
  insert into public.conta_alta_bloque_prueba_medida values (now() - interval '1 day', 'antes', null, null, 40, 5, 0, 0, 0);
  perform public.conta_alta_bloque_prueba_dia_vuelta();
  -- La carga real de la base de pruebas (conexiones y cierres) también para, y no es lo que se mira aquí.
  update public.conta_alta_bloque_prueba_dia set parada_en = null, parada_motivo = null where parada_motivo in ('demasiadas conexiones', 'consultas esperando un cierre');
  if (select parada_en from public.conta_alta_bloque_prueba_dia) is not null then raise exception 'se paró sin motivo: %', (select parada_motivo from public.conta_alta_bloque_prueba_dia); end if;
  if (select count(*) from public.conta_alta_bloque_prueba_medida where fase = 'durante') <> 1 then raise exception 'no midió.'; end if;
  update public.conta_alta_bloque_item set estado = 'fallo', causa = 'erp10_5xx', actualizado_en = clock_timestamp() where codigo in ('9401', '9402', '9403');
  perform public.conta_alta_bloque_prueba_dia_vuelta();
  if coalesce((select parada_motivo from public.conta_alta_bloque_prueba_dia), '') not in ('ERP10 o la base fallan', 'demasiadas conexiones', 'consultas esperando un cierre') then raise exception 'tres fallos debían pararla.'; end if;
  select count(*) into v_n from public.conta_alta_bloque_prueba_medida;
  perform public.conta_alta_bloque_prueba_dia_vuelta();
  if (select count(*) from public.conta_alta_bloque_prueba_medida) <> v_n then raise exception 'parada, siguió.'; end if;
end $$;
\i supabase/migrations/20261222T1800_ca48ee_alta_bloque_de_dia.sql
\i supabase/vuelta-atras/20261222T1800_ca48ee_alta_bloque_de_dia.down.sql
do $$ begin
  if exists (select 1 from _h where h <> md5(pg_get_functiondef(to_regprocedure(f)))) then raise exception 'la vuelta atrás no las deja como estaban.'; end if;
end $$;
select 'PRUEBA de día fija: bien' as resultado;
rollback;
