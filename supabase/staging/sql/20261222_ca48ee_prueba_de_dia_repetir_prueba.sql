-- supabase/staging/sql/20261222_ca48ee_prueba_de_dia_repetir_prueba.sql
--
-- SOLO STAGING (y una base local). Todo en una transacción con ROLLBACK, con datos INVENTADOS (T11). Prueba de 20261222T1530_ca48ee_prueba_de_dia_repetir
-- sobre public.conta_alta_bloque_prueba_dia_vuelta y public.conta_alta_bloque_prueba_dia: la prueba se reabre una vez; siete rechazos pasajeros
-- no la paran, ocho sí, y tres fallos del todo también; pasada dos veces no reabre nada, y la vuelta atrás la para.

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
create temp table _h as select md5(pg_get_functiondef(to_regprocedure('public.conta_alta_bloque_prueba_dia_vuelta()'))) h;
update public.conta_alta_bloque_prueba_dia set parada_en = now(), parada_motivo = 'ERP10 o la base fallan';
\i supabase/migrations/20261222T1530_ca48ee_prueba_de_dia_repetir.sql
set local statement_timeout = '120s';

insert into public.conta_semaforo_autonomo (account_id, codigo, nombre, nif, tipo_contabilidad, lectura, leido_en)
select 'd5ac0000-0000-4000-8000-0000000000a0', g::text, 'PRUEBA DE DIA ' || g, 'X00' || g || 'Z', 1,
       jsonb_build_object('actividad', jsonb_build_object('ejercicio', 2026, 'tramo', 2, 'movimientos', g - 9400)), now() - interval '1 day'
  from generate_series(9401, 9408) g;
set local request.jwt.claims = '{"sub":"d5ac0000-0000-4000-8000-0000000000a1","role":"authenticated"}';
do $$ begin
  perform public.conta_alta_bloque_crear('d5ac0000-0000-4000-8000-0000000000a0',
    (select jsonb_agg(jsonb_build_object('codigo', g::text, 'regimen', 'simplificada')) from generate_series(9401, 9408) g), 'prueba de día');
end $$;
do $$
declare v_m text; v_d public.conta_alta_bloque_prueba_dia;
begin
  select * into v_d from public.conta_alta_bloque_prueba_dia;
  if v_d.parada_en is not null or v_d.desde <> now() + interval '4 minutes' or v_d.hasta <> now() + interval '94 minutes' then raise exception 'no se reabrió como debía: %', v_d; end if;
  update public.conta_alta_bloque_prueba_dia set antes_desde = now() - interval '2 hours', desde = now() - interval '1 hour';
  insert into public.conta_alta_bloque_prueba_medida values (now() - interval '9 minutes', 'antes', null, null, 40, 5, 0, 0, 0);

  -- siete pasajeros (con su reintento más tarde: despertar no llama a nadie): sigue
  update public.conta_alta_bloque_item set causa = 'erp10_5xx', siguiente_intento = now() + interval '1 day', actualizado_en = now();
  update public.conta_alta_bloque_item set causa = null where codigo = '9408';
  perform public.conta_alta_bloque_prueba_dia_vuelta();
  -- La carga real de la base de pruebas (conexiones y cierres) también para, y no es lo que se mira aquí.
  update public.conta_alta_bloque_prueba_dia set parada_en = null, parada_motivo = null where parada_motivo in ('demasiadas conexiones', 'consultas esperando un cierre');
  if (select parada_en from public.conta_alta_bloque_prueba_dia) is not null then raise exception 'siete pasajeros la pararon.'; end if;
  -- ocho: se para
  update public.conta_alta_bloque_item set causa = 'erp10_5xx' where codigo = '9408';
  perform public.conta_alta_bloque_prueba_dia_vuelta();
  select parada_motivo into v_m from public.conta_alta_bloque_prueba_dia;
  if coalesce(v_m, '') not in ('ERP10 o la base fallan', 'demasiadas conexiones', 'consultas esperando un cierre') then raise exception 'ocho pasajeros debían pararla: %', v_m; end if;
  -- tres del todo: se para
  update public.conta_alta_bloque_prueba_dia set parada_en = null, parada_motivo = null;
  update public.conta_alta_bloque_item set estado = 'fallo' where codigo in ('9401', '9402', '9403');
  perform public.conta_alta_bloque_prueba_dia_vuelta();
  select parada_motivo into v_m from public.conta_alta_bloque_prueba_dia;
  if coalesce(v_m, '') not in ('ERP10 o la base fallan', 'demasiadas conexiones', 'consultas esperando un cierre') then raise exception 'tres fallos del todo debían pararla: %', v_m; end if;
end $$;
\i supabase/migrations/20261222T1530_ca48ee_prueba_de_dia_repetir.sql
do $$ begin if (select parada_en from public.conta_alta_bloque_prueba_dia) is null then raise exception 'la segunda pasada la reabrió.'; end if; end $$;
\i supabase/vuelta-atras/20261222T1530_ca48ee_prueba_de_dia_repetir.down.sql
do $$ begin
  if (select h from _h) <> md5(pg_get_functiondef(to_regprocedure('public.conta_alta_bloque_prueba_dia_vuelta()'))) then raise exception 'la vuelta atrás no deja la función como estaba.'; end if;
end $$;
select 'PRUEBA de repetir: bien' as resultado;
rollback;
