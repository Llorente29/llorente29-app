-- supabase/staging/sql/20261230_kp16o3_qbo_drive_repaso_prueba.sql
--
-- SOLO STAGING (y una base local). Prueba de la 20261230T0940 en ROLLBACK. Son datos de producción: aquí se comprueba que, sin la empresa de QBO, no hace nada, dos veces, y que
-- su vuelta atrás tampoco. Lo demás (los ficheros, los asientos y las guardas) lo mira el ensayo de producción.
-- sin usuario: son datos que se ponen como dueño de la base; no crea nada que use una persona.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.company where id = '58e574ec-012a-4483-9f5b-3501cc023ba4') then raise exception 'PRUEBA kp16o3: esta base tiene la empresa de QBO. No se toca nada.'; end if;
end $$;
create temp table qr_antes as select (select count(*) from public.conta_drive_fichero) as f, (select count(*) from public.supplier_invoice where status = 'descartada') as s, (select count(*) from public.document_inbox where status = 'descartado') as i;
\i supabase/migrations/20261230T0940_kp16o3_qbo_drive_repaso.sql
\i supabase/migrations/20261230T0940_kp16o3_qbo_drive_repaso.sql
do $$ begin
  if exists (select 1 from public.conta_respaldo_kp16o3_drive) or exists (select 1 from qr_antes where f <> (select count(*) from public.conta_drive_fichero)
     or s <> (select count(*) from public.supplier_invoice where status = 'descartada') or i <> (select count(*) from public.document_inbox where status = 'descartado')) then
    raise exception 'PRUEBA kp16o3: sin la empresa de QBO ha tocado algo.';
  end if;
end $$;
\i supabase/vuelta-atras/20261230T0940_kp16o3_qbo_drive_repaso.down.sql
do $$ begin
  if to_regclass('public.conta_respaldo_kp16o3_drive') is not null then raise exception 'PRUEBA kp16o3: la vuelta atrás deja su respaldo.'; end if;
  raise notice 'PRUEBA kp16o3 · OK';
end $$;
rollback;
