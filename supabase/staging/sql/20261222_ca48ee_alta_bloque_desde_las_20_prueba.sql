-- supabase/staging/sql/20261222_ca48ee_alta_bloque_desde_las_20_prueba.sql
--
-- SOLO STAGING (y una base local). Todo en una transacción con ROLLBACK. Prueba de 20261222T1700_ca48ee_alta_bloque_desde_las_20 sobre
-- public._conta_alta_bloque_en_ventana: abierta de 20:00 a 02:45 de Madrid, en invierno y en verano; cerrada el resto (el cuadre y el día).
-- Y public.conta_alta_bloque_crear lo dice con la hora nueva.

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
create temp table _h as select md5(pg_get_functiondef(to_regprocedure('public._conta_alta_bloque_en_ventana(timestamptz)'))) h;
update public.conta_alta_bloque_prueba_dia set parada_en = now();
\i supabase/migrations/20261222T1700_ca48ee_alta_bloque_desde_las_20.sql
do $$
declare r record;
begin
  for r in select * from (values ('2026-12-23 19:59+01', false), ('2026-12-23 20:00+01', true), ('2026-12-23 23:59+01', true), ('2026-12-24 02:44+01', true),
      ('2026-12-24 02:45+01', false), ('2026-12-24 03:30+01', false), ('2026-12-24 07:10+01', false), ('2026-12-24 12:00+01', false),
      ('2027-07-01 19:59+02', false), ('2027-07-01 20:00+02', true), ('2027-07-02 02:45+02', false)) x(t, debe) loop
    if public._conta_alta_bloque_en_ventana(r.t::timestamptz) is distinct from r.debe then raise exception 'a las % debía ser %.', r.t, r.debe; end if;
  end loop;
  if strpos(pg_get_functiondef(to_regprocedure('public.conta_alta_bloque_crear(uuid,jsonb,text)')), '(20:00–02:45)') = 0 then raise exception 'crear no dice la hora nueva.'; end if;
end $$;
\i supabase/migrations/20261222T1700_ca48ee_alta_bloque_desde_las_20.sql
\i supabase/vuelta-atras/20261222T1700_ca48ee_alta_bloque_desde_las_20.down.sql
do $$ begin
  if (select h from _h) <> md5(pg_get_functiondef(to_regprocedure('public._conta_alta_bloque_en_ventana(timestamptz)'))) then raise exception 'la vuelta atrás no la deja como estaba.'; end if;
end $$;
do $$ begin if strpos(pg_get_functiondef(to_regprocedure('public.conta_alta_bloque_crear(uuid,jsonb,text)')), '(00:00–02:45)') = 0 then raise exception 'crear no volvió atrás.'; end if; end $$;
select 'PRUEBA desde las 20: bien' as resultado;
rollback;
