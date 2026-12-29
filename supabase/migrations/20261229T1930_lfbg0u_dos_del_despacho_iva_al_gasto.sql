-- supabase/migrations/20261229T1930_lfbg0u_dos_del_despacho_iva_al_gasto.sql
--
-- LAS DOS DEL DESPACHO DEL 1522, CON SU IVA AL GASTO, COMO EN CEGID (29/12).
-- Ese cliente no se deduce el IVA. Sus documentos 41 y 42 de 2026 (la 2026/1/625 y la 2026/1/675, 60,00 + 12,60 − 9,00 = 63,60 cada una) los apuntó Sumied deduciéndolo.
-- Julio las corrigió en Cegid el 29/12 a las 19:15: gasto 72,60. Sumied no relee las que apuntó él, así que seguía deduciendo 25,20 € en el 303 del 4T.
-- Se guarda aquí lo mismo que guarda la traída de Cegid de una que ya estaba («casada»): su documento de allí y lo que lleva al gasto, igual que tiene su documento 30.
-- El 303, el 130, el 390 y el cuadre de cada noche ya leen de ahí. La factura no cambia: ni su importe, ni su número, ni su cobro.
-- Solo si están como se midieron; si no, falla entera. Donde no existen (staging), no hace nada. Nada anterior al 01/10/2026. Nada se envía a nadie.
--
-- Vuelta atrás: supabase/vuelta-atras/20261229T1930_lfbg0u_dos_del_despacho_iva_al_gasto.down.sql

do $$
declare
  ids constant uuid[] := array['a56041bc-c279-4184-b951-595c76702402', 'd1bedb95-6911-492b-9dc5-c5577b9880b8'];
  n int;
begin
  if not exists (select 1 from public.supplier_invoice v where v.id = any (ids)) then return; end if;

  select count(*) into n
    from public.supplier_invoice v
    join public.conta_erp10_vinculo k on k.company_id = v.company_id and k.doc_id = v.id and k.modo = 'estimacion' and k.clase = 'recibida' and k.ejercicio = 2026 and k.actividad = 1
                                     and k.numero = case v.id when ids[1] then 41 else 42 end
   where v.id = any (ids) and v.status = 'aprobada' and v.discarded_at is null and v.invoice_date >= date '2026-10-01'
     and v.tax_base_total = 60 and v.tax_total = 12.60 and v.grand_total = 63.60 and not coalesce(v.vat_non_deductible, false)
     and public.conta_iva_presentado(v.company_id, v.invoice_date) is null
     and not exists (select 1 from public.conta_estimacion_erp10 x where x.company_id = v.company_id and x.tipo = 'recibida' and (x.documento_id = v.id or (x.ejercicio, x.actividad, x.numero) = (k.ejercicio, k.actividad, k.numero)))
     and not exists (select 1 from public.conta_estimacion_erp10_tipo t where t.company_id = v.company_id and (t.ejercicio, t.actividad, t.numero) = (k.ejercicio, k.actividad, k.numero));
  if n <> 2 then raise exception 'Las dos del despacho no están como se midieron (% de 2): no se toca nada.', n using errcode = 'P0001'; end if;

  insert into public.conta_estimacion_erp10 (account_id, company_id, tipo, ejercicio, actividad, numero, documento_id, como, traida_por_nombre)
  select k.account_id, k.company_id, 'recibida', k.ejercicio, k.actividad, k.numero, k.doc_id, 'casada', 'Corregida en Cegid por Julio el 29/12/2026 (IVA al gasto)'
    from public.conta_erp10_vinculo k where k.doc_id = any (ids) and k.modo = 'estimacion' and k.clase = 'recibida';
  insert into public.conta_estimacion_erp10_tipo (account_id, company_id, ejercicio, actividad, numero, tipo_factura, recargo_eq, gasto, prorrata, criterio_caja, iva_gasto)
  select k.account_id, k.company_id, k.ejercicio, k.actividad, k.numero, 1, false, 72.60, false, false, 12.60
    from public.conta_erp10_vinculo k where k.doc_id = any (ids) and k.modo = 'estimacion' and k.clase = 'recibida';
end $$;
