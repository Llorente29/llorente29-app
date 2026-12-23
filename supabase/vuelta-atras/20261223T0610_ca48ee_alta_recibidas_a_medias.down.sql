-- supabase/vuelta-atras/20261223T0610_ca48ee_alta_recibidas_a_medias.down.sql
-- cambia: public.conta_alta_bloque_item · prueba: supabase/staging/sql/20261223_ca48ee_alta_recibidas_a_medias_prueba.sql
-- cambia: public.conta_alta_bloque · prueba: supabase/staging/sql/20261223_ca48ee_alta_recibidas_a_medias_prueba.sql
-- Los que la subida aún no ha tocado vuelven a su lote y a su fallo. Los que ya ha vuelto a pasar se quedan como estén: deshacerlos perdería facturas.
do $$
declare v_ids uuid[];
begin
  with v as (
    update public.conta_alta_bloque_item i set lote_id = (i.pasos #>> '{_antes,lote}')::uuid, estado = 'fallo', causa = i.pasos #>> '{_antes,causa}',
           causa_texto = i.pasos #>> '{_antes,texto}', intentos = (i.pasos #>> '{_antes,intentos}')::int, cuenta_freno = false, pasos = i.pasos - '_antes', actualizado_en = now()
     where i.estado = 'pendiente' and i.intentos = 0 and i.pasos ? '_antes' returning i.account_id)
  select coalesce(array_agg(distinct account_id), '{}') into v_ids from v;
  update public.conta_alta_bloque b set n_items = greatest(1, (select count(*)::int from public.conta_alta_bloque_item i where i.lote_id = b.id))
   where b.account_id = any (v_ids) and b.n_items <> greatest(1, (select count(*)::int from public.conta_alta_bloque_item i where i.lote_id = b.id));
  -- El que se reabrió, acabado otra vez si no le queda nada.
  update public.conta_alta_bloque b set estado = 'acabado', acabado_en = coalesce(acabado_en, now()) where b.account_id = any (v_ids) and b.estado in ('esperando', 'en_marcha')
     and not exists (select 1 from public.conta_alta_bloque_item i where i.lote_id = b.id and i.estado in ('pendiente', 'en_curso'));
end $$;
drop index if exists public.supplier_invoice_codigo_numero;
