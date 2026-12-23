-- supabase/staging/sql/20261223_kk3jeb_compras_qbo_de_drive_prueba.sql
--
-- SOLO STAGING (y una base local). Prueba de la 20261223T2000 en ROLLBACK. Son datos de producción: aquí se comprueba que, sin la empresa de QBO,
-- no hace nada, dos veces, y que su vuelta atrás tampoco. Lo demás (los importes, los asientos y las guardas) lo mira el ensayo de producción.
-- sin usuario: la 2000 son datos que se ponen como dueño de la base; no crea nada que use una persona.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.company where id = '58e574ec-012a-4483-9f5b-3501cc023ba4') then raise exception 'PRUEBA kk3jeb: esta base tiene la empresa de QBO. No se toca nada.'; end if;
end $$;
create temp table kk_antes as select (select count(*) from public.supplier_invoice) as f, (select count(*) from public.journal_entry) as j, (select count(*) from public.document_activity) as a;
\i supabase/migrations/20261223T2000_kk3jeb_compras_qbo_de_drive.sql
\i supabase/migrations/20261223T2000_kk3jeb_compras_qbo_de_drive.sql
do $$ begin
  if exists (select 1 from public.conta_respaldo_kk3jeb_drive)
     or exists (select 1 from kk_antes where f <> (select count(*) from public.supplier_invoice) or j <> (select count(*) from public.journal_entry) or a <> (select count(*) from public.document_activity)) then
    raise exception 'PRUEBA kk3jeb: sin la empresa de QBO ha tocado algo.';
  end if;
end $$;
\i supabase/vuelta-atras/20261223T2000_kk3jeb_compras_qbo_de_drive.down.sql
do $$ begin
  if to_regclass('public.conta_respaldo_kk3jeb_drive') is not null then raise exception 'PRUEBA kk3jeb: la vuelta atrás no quita su respaldo.'; end if;
  raise notice 'PRUEBA kk3jeb · OK';
end $$;
rollback;
