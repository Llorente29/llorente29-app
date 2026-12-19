-- Copia con otro nombre: #1348 no llegó a aplicarse porque la tanda ya listaba el fichero de #1347 y el push «no añadía ficheros».
-- supabase/staging/sql/20261219_ficha_v4_quitar_recibos_staging_2.sql
--
-- SOLO STAGING. Deshace un fallo de la semilla de la ficha v4 (supabase/seeds/conta/seed_ficha_v4_staging.sql, aplicada de
-- verdad desde la rama crm/ficha-v4-esqueleto el 19/12 a las 11:20). Metió dos notas de cargo (conta_recibo) y un evento
-- en la plantilla de la cuenta A. La clonación de los carriles de las e2e (scripts/e2e/carril/clonar.sql) cambia el
-- party_id del recibo pero no el texto de su «clave», salta conta_recibo_clave_de_verdad y NINGUNA e2e llega a correr
-- (run 50481525131). Cobros y recibos son de la cuenta A: la semilla no debió tocarlos (ya no lo hace).
--
-- Borra solo esas tres filas, por su id y su cuenta, todas inventadas (prefijo f4e00000-). Un solo bloque, una sola
-- transacción: si el recuento no cuadra, no se borra nada. Se puede pasar dos veces: si ya no están, no hace nada.
-- Las dos notas tienen número y un disparador impide borrar notas emitidas: sin ese disparador SOLO dentro de esta
-- transacción (disable/enable trigger), y al acabar queda como estaba.
do $$
declare
  a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
  recibos constant uuid[] := array['f4e00000-0000-4000-8000-000000000301', 'f4e00000-0000-4000-8000-000000000302']::uuid[];
  evento constant uuid := 'f4e00000-0000-4000-8000-000000000311';
  antes_r int; antes_e int; r int; e int; despues int;
begin
  -- Las guardas de staging: ni Foodint ni la plantilla Folvy Interno (producción).
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'QUITAR RECIBOS FICHA V4: esta base tiene Foodint o Folvy Interno (producción). No se toca nada.';
  end if;
  select count(*) into antes_r from public.conta_recibo where id = any (recibos) and account_id = a;
  select count(*) into antes_e from public.conta_recibo_evento where id = evento and account_id = a;
  raise notice 'Antes: % notas de cargo y % evento de la semilla de la ficha v4.', antes_r, antes_e;
  if antes_r = 0 and antes_e = 0 then
    raise notice 'Nada que quitar: ya estaban quitadas.';
    return;
  end if;
  -- (El rol de staging no puede tocar session_replication_role: aplicar-staging-conta 50483191035 dio 42501. Se apaga solo el
  -- disparador de la nota fija, en esta transacción, y se vuelve a encender.)
  alter table public.conta_recibo disable trigger conta_recibo_nota_fija;
  delete from public.conta_recibo_evento where id = evento and account_id = a;
  get diagnostics e = row_count;
  delete from public.conta_recibo where id = any (recibos) and account_id = a;
  get diagnostics r = row_count;
  alter table public.conta_recibo enable trigger conta_recibo_nota_fija;
  select count(*) into despues from public.conta_recibo where id = any (recibos);
  if r <> antes_r or e <> antes_e or despues <> 0 then
    raise exception 'QUITAR RECIBOS FICHA V4: esperaba borrar % y %, y han sido % y % (quedan %).', antes_r, antes_e, r, e, despues;
  end if;
  raise notice 'Borradas % notas de cargo y % evento. Después: % notas de cargo de la semilla.', r, e, despues;
end $$;
