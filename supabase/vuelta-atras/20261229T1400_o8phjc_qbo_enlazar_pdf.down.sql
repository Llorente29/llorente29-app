-- supabase/vuelta-atras/20261229T1400_o8phjc_qbo_enlazar_pdf.down.sql
--
-- Vuelta atrás de la 1400: los 7 de octubre, sin enlazar y como estaban, y fuera lo que se dijo del documento de los 12.
-- Los enlaces no se borran: quedan «deshecho», con su motivo, como los deja Bancos. Ningún asiento se toca. Lo que una persona haya cambiado después, se queda.
-- sin prueba con datos: staging no tiene la empresa de QBO y sale sin hacer nada; la ida y la vuelta las mira el ensayo de producción.
do $$
declare v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; v_quien constant text := 'Claude (encargo de Julio, 29/12)'; v_doc uuid[]; v_mov uuid[];
begin
  if not exists (select 1 from public.company where id = v_e) then return; end if;
  with x as (delete from public.conta_justificante_revision where company_id = v_e and quien = v_quien and movement_id = any(array[
    '3f5996c3-afeb-4077-91ba-c184290601aa', '0fd89b79-f7e3-4567-b5ba-bc948de82794', 'cb3cf86d-2702-4310-89eb-4a831a76c50a', 'a0203c1f-264a-4eeb-bc78-0bfeb15aed9f',
    'a7fdd6ce-5877-4c69-a7d2-81a8213e8dd7', '40f7f192-38d0-498d-94af-aada05265ba1', '6bda31fa-75b4-49e0-828a-4545898cba0a', '93cfd480-7745-49dd-a37d-afd33c0e76bf',
    '6770acdc-3131-4ba8-8b76-5d15472266f2', '9ac039b9-a8e4-4f8b-8d90-60610a8adc37', '27686f37-cdab-42ab-b048-8e1b05b7e611', '35d76212-c03d-446d-ae3b-1a199622e136']::uuid[]) returning movement_id)
  select array_agg(movement_id) into v_doc from x;
  with x as (update public.bank_match set status = 'deshecho', undone_at = now(), undone_by_name = v_quien, undo_reason = 'Vuelta atrás de la tanda del 29/12 (documentos)'
              where company_id = v_e and status = 'vivo' and kind = 'asiento' and not entry_created and by_who = 'folvy' and movement_id = any(v_doc) and movement_id = any(array[
    '3f5996c3-afeb-4077-91ba-c184290601aa', '0fd89b79-f7e3-4567-b5ba-bc948de82794', 'cb3cf86d-2702-4310-89eb-4a831a76c50a', 'a0203c1f-264a-4eeb-bc78-0bfeb15aed9f',
    'a7fdd6ce-5877-4c69-a7d2-81a8213e8dd7', '40f7f192-38d0-498d-94af-aada05265ba1', '6bda31fa-75b4-49e0-828a-4545898cba0a']::uuid[]) returning movement_id)
  select array_agg(movement_id) into v_mov from x;
  update public.bank_movement set status = 'antes_corte_sin_pareja', confidence = 'duda', updated_at = now(),
         reason = 'No hay ningún apunte del banco en el libro con este importe esos días. Solo informativo.' where id = any(v_mov);
end $$;
