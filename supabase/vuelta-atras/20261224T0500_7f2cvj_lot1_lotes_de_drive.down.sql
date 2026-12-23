-- supabase/vuelta-atras/20261224T0500_7f2cvj_lot1_lotes_de_drive.down.sql
--
-- LOT1 · Quita la tabla y la función. Antes: DRIVE_SIN_LOTES = 1 y la función anterior desplegada. Lo que estuviera esperando se vuelve a mandar a leer.
update public.document_inbox i set status = 'recibido', reason = null, updated_at = now()
  from public.conta_drive_lote l where l.inbox_id = i.id and i.status = 'leyendo';
drop function if exists public._conta_drive_lotes_tomar(integer, integer);
drop table if exists public.conta_drive_lote;
