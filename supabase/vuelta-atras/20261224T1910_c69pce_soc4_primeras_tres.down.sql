-- supabase/vuelta-atras/20261224T1910_c69pce_soc4_primeras_tres.down.sql
-- SOC4 · Todo como lo dejó el alta: la factura fuera de la 1567, su papel otra vez por revisar en QBO y lo pendiente de las tres compras, como estaba.
do $$
declare c1567 constant uuid := '8a77b742-f96c-4639-8461-85189f97830d'; v_papel constant uuid := '46d515bc-568c-4a9e-b447-02ad5c52c138'; v_nueva constant uuid := '50c40000-0000-4000-8000-000000000001'; v_run uuid;
begin
  select import_run_id into v_run from public.supplier_invoice where id = v_nueva;
  if v_run is null then return; end if;
  if public._conta_recibida_trabas(v_nueva) is not null then raise exception 'SOC4: la factura nueva ya tiene %: no se quita.', public._conta_recibida_trabas(v_nueva); end if;
  delete from public.supplier_invoice_tax where supplier_invoice_id = v_nueva;
  delete from public.supplier_invoice where id = v_nueva;
  update public.supplier_invoice set status = status_before_discard, status_before_discard = null, discarded_at = null, discarded_by_name = null, discard_reason = null, updated_at = now() where id = v_papel and status = 'descartada';
  delete from public.document_activity where supplier_invoice_id = v_papel and action = 'descartada' and actor_name = 'Claude (encargo de Julio, 24/12)';
  update public.supplier_invoice set import_pending = grand_total - withholding_amount, updated_at = now()
   where id in ('6d0e57ea-c43b-4dee-b1c0-e62d2bb3b7ac', '4d1229b1-882b-45fd-9d20-93fca6b7f025', '5e93c59e-59da-4cfd-a0f7-5920e00f48a2') and import_pending = grand_total;
  update public.import_run set counts = counts || '{"facturas_recibidas": 4, "mirar": 1}', detail = (detail - 'mirar_antes_soc4') || jsonb_build_object('mirar', detail->'mirar_antes_soc4') where id = v_run;
  update public.conta_alta_sociedad set comprobacion = jsonb_set(jsonb_set(comprobacion, '{dentro,facturas}', '4'), '{dentro,facturas_fuera}',
    '[{"n": 1, "motivo": "Es recibida y ya estaba en Sumied con el mismo proveedor, número e importe."}]') where company_id = c1567 and codigo = '1567';
end $$;
