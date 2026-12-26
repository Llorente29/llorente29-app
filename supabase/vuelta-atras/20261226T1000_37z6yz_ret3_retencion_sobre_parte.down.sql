-- supabase/vuelta-atras/20261226T1000_37z6yz_ret3_retencion_sobre_parte.down.sql
--
-- La función vuelve a como estaba, y con ella la base de la retención y el turno de subida que cambió la tanda. Lo que ya haya subido a Cegid, o
-- haya cambiado después, se queda como esté: allí no se corrige y es lo correcto.
do $$ begin
  if to_regclass('public.conta_ret3_respaldo') is null then return; end if;
  update public.supplier_invoice v set withholding_base = r.base_antes
    from public.conta_ret3_respaldo r where r.invoice_id = v.id and r.que = 'base' and v.withholding_base = r.base_ahora and v.journal_entry_id is null
     and not exists (select 1 from public.conta_erp10_vinculo k where k.doc_id = v.id and k.company_id = v.company_id);
  update public.conta_erp10_recibida_cola q set cambiado_en = r.cola_antes
    from public.conta_ret3_respaldo r where r.invoice_id = q.invoice_id and r.que = 'cola' and q.estado = 'parada' and q.cambiado_en = r.cola_ahora;
  drop table public.conta_ret3_respaldo;
end $$;
select public._restaurar_funcion('public.conta_emitida_a_cliente_apuntar(uuid,uuid,text,integer,text)', '20261226T1000_37z6yz_ret3_retencion_sobre_parte');
drop function if exists public._conta_emitida_base_retencion(uuid);
