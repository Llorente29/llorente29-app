-- supabase/staging/sql/20261219_ficha_v4_quitar_recibos_staging.sql
--
-- SOLO STAGING. Deshace un fallo de la semilla de la ficha v4 (seed_ficha_v4_staging.sql, aplicada de verdad desde la
-- rama crm/ficha-v4-esqueleto el 19/12 a las 11:20): metió dos notas de cargo (conta_recibo) y un evento en la plantilla de
-- la cuenta A, y la clonación de los carriles de las e2e (scripts/e2e/carril/clonar.sql) cambia el party_id del recibo
-- pero no el texto de su «clave»: salta conta_recibo_clave_de_verdad y NINGUNA e2e llega a correr (run 50481525131).
-- Borra solo esas tres filas, por su id (todas inventadas, prefijo f4e00000-…), y lo comprueba con su recuento.
-- Las dos notas tienen número y un disparador impide borrar notas emitidas: dentro de esta transacción, sin disparadores
-- (session_replication_role = replica). Va en UNA transacción; si el recuento no cuadra, no se borra nada.
begin;
set local session_replication_role = replica;
do $$
declare
  antes_r int; antes_e int; r int; e int;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'QUITAR RECIBOS FICHA V4: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  select count(*) into antes_r from public.conta_recibo where id in ('f4e00000-0000-4000-8000-000000000301', 'f4e00000-0000-4000-8000-000000000302');
  select count(*) into antes_e from public.conta_recibo_evento where id = 'f4e00000-0000-4000-8000-000000000311';
  raise notice 'Antes: % notas de cargo y % evento de la semilla de la ficha v4.', antes_r, antes_e;
  delete from public.conta_recibo_evento where id = 'f4e00000-0000-4000-8000-000000000311';
  get diagnostics e = row_count;
  delete from public.conta_recibo where id in ('f4e00000-0000-4000-8000-000000000301', 'f4e00000-0000-4000-8000-000000000302')
    and account_id = 'c01a0000-0000-4000-8000-00000000000a';
  get diagnostics r = row_count;
  if r <> antes_r or e <> antes_e then raise exception 'QUITAR RECIBOS FICHA V4: esperaba borrar % y %, y han sido % y %.', antes_r, antes_e, r, e; end if;
  if exists (select 1 from public.conta_recibo where id::text like 'f4e00000-%') then raise exception 'QUITAR RECIBOS FICHA V4: queda alguna nota de cargo de la semilla.'; end if;
  raise notice 'Borradas % notas de cargo y % evento. Después: 0.', r, e;
end $$;
commit;
