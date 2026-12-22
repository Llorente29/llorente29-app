-- supabase/staging/sql/20261222_ca48ee_alta_bloque_prueba_de_dia_prueba.sql
--
-- SOLO STAGING (y una base local). Todo en una transacción con ROLLBACK, con datos INVENTADOS (T11). Prueba de
-- 20261222T1400_ca48ee_alta_bloque_prueba_de_dia sobre public.conta_alta_bloque_reservar y public.conta_alta_bloque_despertar:
--   a · la noche sigue igual; de día solo dentro de la prueba; de 02:45 a 07:30 nunca, aunque la prueba lo cubriera; parada, nada
--   b · la vuelta mide «antes» sin subir nada, y se para sola si no hay con qué comparar o si va a más del doble dos veces seguidas
--   c · pasada dos veces no mueve la ventana, y la vuelta atrás deja las dos funciones como estaban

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
create temp table _h as select f, md5(pg_get_functiondef(to_regprocedure(f))) h
  from unnest(array['public.conta_alta_bloque_reservar(timestamptz)', 'public.conta_alta_bloque_despertar()']) f;
\i supabase/migrations/20261222T1400_ca48ee_alta_bloque_prueba_de_dia.sql
set local statement_timeout = '120s';

insert into public.conta_semaforo_autonomo (account_id, codigo, nombre, nif, tipo_contabilidad, lectura, leido_en)
select 'd5ac0000-0000-4000-8000-0000000000a0', g::text, 'PRUEBA DE DIA ' || g, 'X00' || g || 'Z', 1,
       jsonb_build_object('actividad', jsonb_build_object('ejercicio', 2026, 'tramo', 2, 'movimientos', g - 9400)), now() - interval '1 day'
  from generate_series(9401, 9404) g;
set local request.jwt.claims = '{"sub":"d5ac0000-0000-4000-8000-0000000000a1","role":"authenticated"}';
do $$ begin
  perform public.conta_alta_bloque_crear('d5ac0000-0000-4000-8000-0000000000a0',
    (select jsonb_agg(jsonb_build_object('codigo', g::text, 'regimen', 'simplificada')) from generate_series(9401, 9404) g), 'prueba de día');
end $$;
set local request.jwt.claims = '{"role":"service_role"}';

-- a · la ventana, con horas fijas
do $$
declare v_r jsonb;
begin
  update public.conta_alta_bloque_prueba_dia set antes_desde = '2026-12-22 14:50+01', desde = '2026-12-22 15:00+01', hasta = '2026-12-23 12:00+01';
  if public.conta_alta_bloque_reservar('2026-12-22 14:59+01') is not null then raise exception 'a: reservó antes de la prueba.'; end if;
  v_r := public.conta_alta_bloque_reservar('2026-12-22 15:01+01');
  if v_r ->> 'codigo' is distinct from '9401' then raise exception 'a: no reservó dentro de la prueba: %', v_r; end if;
  update public.conta_alta_bloque_item set estado = 'saltado' where codigo = '9401' and estado = 'en_curso';
  if public.conta_alta_bloque_reservar('2026-12-23 03:30+01') is not null then raise exception 'a: reservó en la hora del cuadre.'; end if;
  if public.conta_alta_bloque_reservar('2026-12-23 07:15+01') is not null then raise exception 'a: reservó en la revisión del cuadre.'; end if;
  if public.conta_alta_bloque_reservar('2026-12-23 12:00+01') is not null then raise exception 'a: reservó acabada la prueba.'; end if;
  update public.conta_alta_bloque_prueba_dia set parada_en = '2026-12-22 15:30+01', parada_motivo = 'x';
  if public.conta_alta_bloque_reservar('2026-12-22 16:00+01') is not null then raise exception 'a: reservó con la prueba parada.'; end if;
  v_r := public.conta_alta_bloque_reservar('2026-12-23 00:30+01');
  if v_r ->> 'codigo' is distinct from '9402' then raise exception 'a: la noche ya no reserva: %', v_r; end if;
end $$;

-- b · la vuelta (sin ítems pendientes: despertar no llama a nadie)
do $$
declare v_m text;
begin
  delete from public.conta_alta_bloque_prueba_medida;   -- lo que ya hubiera en esta base (el cron de la prueba también mide aquí)
  update public.conta_alta_bloque_item set estado = 'saltado', actualizado_en = now() - interval '1 day' where estado in ('pendiente', 'en_curso');
  update public.conta_alta_bloque_prueba_dia set antes_desde = now() - interval '1 minute', desde = now() + interval '1 hour', hasta = now() + interval '2 hours', parada_en = null, parada_motivo = null;
  perform public.conta_alta_bloque_prueba_dia_vuelta();
  if (select count(*) from public.conta_alta_bloque_prueba_medida where fase = 'antes') <> 1 then raise exception 'b: no apuntó la medida de antes.'; end if;
  if (select parada_en from public.conta_alta_bloque_prueba_dia) is not null then raise exception 'b: se paró midiendo antes.'; end if;

  -- dentro, sin vara: se para
  update public.conta_alta_bloque_prueba_medida set media_ms = null;
  update public.conta_alta_bloque_prueba_dia set antes_desde = now() - interval '2 hours', desde = now() - interval '1 hour';
  perform public.conta_alta_bloque_prueba_dia_vuelta();
  select parada_motivo into v_m from public.conta_alta_bloque_prueba_dia;
  if v_m is distinct from 'sin medida de antes' then raise exception 'b: sin vara debía pararse: %', v_m; end if;

  -- una lenta no para; la medida nueva de esta base no trae media (nula): tampoco
  delete from public.conta_alta_bloque_prueba_medida;
  insert into public.conta_alta_bloque_prueba_medida values (now() - interval '9 minutes', 'antes', null, null, 40, 5, 0, 0, 0), (now() - interval '3 minutes', 'durante', null, null, 200, 5, 0, 1, 0);
  update public.conta_alta_bloque_prueba_dia set parada_en = null, parada_motivo = null;
  perform public.conta_alta_bloque_prueba_dia_vuelta();
  -- La carga real de la base de pruebas (conexiones y cierres) también para, y no es lo que se mira aquí.
  update public.conta_alta_bloque_prueba_dia set parada_en = null, parada_motivo = null where parada_motivo in ('demasiadas conexiones', 'consultas esperando un cierre');
  if (select parada_en from public.conta_alta_bloque_prueba_dia) is not null then raise exception 'b: se paró con una sola lenta: %', (select parada_motivo from public.conta_alta_bloque_prueba_dia); end if;
  -- tres fallos de ERP10: se para
  update public.conta_alta_bloque_item set causa = 'erp10_tarde', actualizado_en = now() where codigo in ('9402', '9403', '9404');
  perform public.conta_alta_bloque_prueba_dia_vuelta();
  select parada_motivo into v_m from public.conta_alta_bloque_prueba_dia;
  if coalesce(v_m, '') not in ('ERP10 o la base fallan', 'demasiadas conexiones', 'consultas esperando un cierre') then raise exception 'b: con tres fallos debía pararse: %', v_m; end if;
end $$;
set local request.jwt.claims = '{"sub":"d5ac0000-0000-4000-8000-0000000000a1","role":"authenticated"}';
set local role authenticated;
do $$ begin
  begin perform public.conta_alta_bloque_prueba_dia_vuelta(); raise exception 'b: un usuario no debía poder llamarla.'; exception when insufficient_privilege then null; end;
  begin perform 1 from public.conta_alta_bloque_prueba_medida; raise exception 'b: un usuario no debía poder leerla.'; exception when insufficient_privilege then null; end;
end $$;
reset role;

-- c · dos veces, y la vuelta atrás
create temp table _v as select desde, hasta from public.conta_alta_bloque_prueba_dia;
\i supabase/migrations/20261222T1400_ca48ee_alta_bloque_prueba_de_dia.sql
do $$ begin
  if not exists (select 1 from public.conta_alta_bloque_prueba_dia d join _v using (desde, hasta)) then raise exception 'c: la segunda pasada movió la ventana.'; end if;
end $$;
\i supabase/vuelta-atras/20261222T1400_ca48ee_alta_bloque_prueba_de_dia.down.sql
do $$ begin
  if exists (select 1 from _h where h <> md5(pg_get_functiondef(to_regprocedure(f)))) then raise exception 'c: la vuelta atrás no deja las funciones como estaban.'; end if;
  if to_regclass('public.conta_alta_bloque_prueba_dia') is not null then raise exception 'c: queda la tabla.'; end if;
end $$;
select 'PRUEBA de día: bien' as resultado;
rollback;
