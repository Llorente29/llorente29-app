-- supabase/vuelta-atras/20261225T0400_7y1o50_noc1_no_es_compra.down.sql
--
-- NOC1 · Las tres pasadas, como estaban, y fuera las dos funciones nuevas. Lo que apartó Sumied sola y sigue apartado vuelve a donde estaba (por revisar).
select public._restaurar_funcion('public._conta_facturas_apuntar_todas()', '20261225T0400_7y1o50_noc1_no_es_compra');
select public._restaurar_funcion('public._conta_estimacion_recibidas_solas(uuid)', '20261225T0400_7y1o50_noc1_no_es_compra');
select public._restaurar_funcion('public._conta_factura_apuntar(uuid)', '20261225T0400_7y1o50_noc1_no_es_compra');
do $$
declare x record;
begin
  for x in select id from public.supplier_invoice where status = 'descartada' and discarded_by_name = 'Sumied (apartada sola)' loop
    begin
      update public.supplier_invoice set status = coalesce(status_before_discard, 'en_revision'), status_before_discard = null, discarded_at = null, discarded_by = null,
             discarded_by_name = null, discard_reason = null, updated_at = now() where id = x.id;
    exception when unique_violation then null;  -- ya hay otra igual: se queda apartada
    end;
  end loop;
end $$;
drop function if exists public._conta_no_compra_apartar(uuid);
drop function if exists public._conta_no_es_compra(uuid);
drop index if exists public.document_activity_deshecha_idx;
