-- supabase/vuelta-atras/20261225T0030_yg4p2r_rev2_nuevos_y_tickets.down.sql
--
-- REV2 · Las nueve funciones, como estaban, y fuera el disparador y las nuevas. Antes, los tickets que Sumied guardó solo salen de los libros y vuelven a «Por revisar» (como
-- «Deshacer»), sin la marca: el 303 de antes no la mira y deduciría su I.V.A. Los de la UE vuelven a autoliquidarse. Se quedan donde están, y se cuentan, los de un
-- trimestre presentado, los que ya están en Cegid y los que tienen su pago puesto. Las demás ya guardadas (proveedor nuevo) se quedan en los libros.
do $$
declare x record; n int := 0; q int := 0;
begin
  for x in
    select v.id, g.id gid, v.company_id, v.invoice_date, g.cobro_fecha is null and g.cobro_vence is null and g.cobro_medio is null and g.cobro_datos is null and g.cobro_importe is null and g.cobro_movimiento_id is null sin_pago
      from public.supplier_invoice_auto a join public.supplier_invoice v on v.id = a.invoice_id
      join public.conta_estimacion_grupo g on g.documento = 'recibida' and g.documento_id = v.id
     where a.estado = 'apuntada' and a.regla = 'estimacion' and v.vat_non_deductible and v.vat_non_deductible_reason = 'ticket_sin_nif' and coalesce(v.source, '') <> 'traida'
     order by v.id
  loop
    if not x.sin_pago or public.conta_mes_cerrado(x.company_id, x.invoice_date) or public.conta_iva_presentado(x.company_id, x.invoice_date) is not null
       or public._conta_traida_libros_presentado(x.company_id, x.invoice_date) is not null
       or exists (select 1 from public.conta_estimacion_erp10 k where k.company_id = x.company_id and k.tipo = 'recibida' and k.documento_id = x.id)
       or exists (select 1 from public.conta_erp10_vinculo k where k.company_id = x.company_id and k.modo = 'estimacion' and k.clase = 'recibida' and k.doc_id = x.id) then
      q := q + 1; continue;
    end if;
    delete from public.conta_estimacion_linea where grupo_id = x.gid;
    delete from public.conta_estimacion_grupo where id = x.gid;
    update public.supplier_invoice set status = 'en_revision', approved_at = null, approved_by_name = null, vat_non_deductible = false, vat_non_deductible_reason = null, updated_at = now() where id = x.id;
    update public.supplier_invoice_auto set estado = 'deshecha', porque = 'Devuelta a «Por revisar»: es un ticket sin el N.I.F. del cliente.', at = now() where invoice_id = x.id;
    n := n + 1;
  end loop;
  raise notice 'REV2 · vuelta atrás: % tickets a «Por revisar» y % se quedan en los libros (presentados, en Cegid o con su pago): míralos.', n, q;
end $$;
drop trigger if exists rev2_iva_al_gasto on public.supplier_invoice;
select public._restaurar_funcion('public._conta_estimacion_recibidas_solas(uuid)', '20261225T0030_yg4p2r_rev2_nuevos_y_tickets');
select public._restaurar_funcion('public._conta_estimacion_recibida_segura(uuid)', '20261225T0030_yg4p2r_rev2_nuevos_y_tickets');
select public._restaurar_funcion('public._conta_lectura_vale(uuid)', '20261225T0030_yg4p2r_rev2_nuevos_y_tickets');
select public._restaurar_funcion('public._conta_erp10_gastos_sin_entrar(interval)', '20261225T0030_yg4p2r_rev2_nuevos_y_tickets');
select public._restaurar_funcion('public.conta_erp10_recibidas_pendientes(integer)', '20261225T0030_yg4p2r_rev2_nuevos_y_tickets');
select public._restaurar_funcion('public._conta_recibida_ue(uuid)', '20261225T0030_yg4p2r_rev2_nuevos_y_tickets');
select public._restaurar_funcion('public.conta_impuesto_303_apuntes(uuid,integer,text)', '20261225T0030_yg4p2r_rev2_nuevos_y_tickets');
select public._restaurar_funcion('public.conta_estimacion_iva_al_gasto_erp10(uuid)', '20261225T0030_yg4p2r_rev2_nuevos_y_tickets');
select public._restaurar_funcion('public.conta_estimacion_gasto_erp10(uuid)', '20261225T0030_yg4p2r_rev2_nuevos_y_tickets');
drop function if exists public.tg_conta_iva_al_gasto();
drop function if exists public._conta_ticket_al_gasto(uuid, text);
drop function if exists public._conta_recibida_papel(uuid);
drop function if exists public._conta_actividad_de_las_compras(uuid, date);
drop function if exists public._conta_grupo_proveedor_nuevo(uuid, boolean);
drop function if exists public._conta_recibida_para_quien(uuid);
drop function if exists public._conta_palabras_nombre(text);
drop function if exists public._conta_iva_al_gasto(uuid);
