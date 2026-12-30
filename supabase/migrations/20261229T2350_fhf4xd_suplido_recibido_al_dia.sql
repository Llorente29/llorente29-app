-- supabase/migrations/20261229T2350_fhf4xd_suplido_recibido_al_dia.sql
--
-- Cerrar noviembre de QBO (Julio, 29/12) · Un suplido recibido no llega nunca a ERP10. El de 1.000,00 del 06/11 (de la 521 a la 555 de su cliente) espera a
-- que cuadre «Facturas del mes» de noviembre, y ese cuadre ya no se usa: desde ESP7 (22/12) los cobros salen cada día, uno a uno, y QBO lo tiene encendido.
-- Esta tanda: con «cobros al día» encendido, el suplido recibido tampoco espera. Apagado, todo como estaba. Misma firma.
-- Medido en producción el 29/12: solo cambia para ese asiento. Su respaldo, antes. No escribe en ninguna fila. Nada en el camino del pedido.
--
-- cambia: public._conta_erp10_factura_frenada(uuid,uuid) · prueba: supabase/staging/sql/20261229_fhf4xd_suplido_recibido_al_dia_prueba.sql
--
-- Vuelta atrás: supabase/vuelta-atras/20261229T2350_fhf4xd_suplido_recibido_al_dia.down.sql

select public._respaldar_funcion('public._conta_erp10_factura_frenada(uuid,uuid)', '20261229T2350_fhf4xd_suplido_recibido_al_dia');

create or replace function public._conta_erp10_factura_frenada(p_company uuid, p_entry uuid)
returns boolean
language plpgsql
stable security definer
set search_path to 'public'
as $function$
declare v_mes date; v_prueba boolean; v_sin_pdf boolean;
begin
  -- ESP3 · Lo que ya salió a ERP10 no está frenado (y no hay que calcular nada de su mes).
  if exists (select 1 from public.conta_erp10_salida_partida p where p.entry_id = p_entry and p.company_id = p_company and p.estado = 'salida') then return false; end if;
  -- ESP7 · Con «cobros al día», el cobro que soltó la pasada de cada hora no espera a nadie.
  if exists (select 1 from public.conta_erp10_salida_empresa z where z.company_id = p_company and z.cobros_al_dia)
     and (exists (select 1 from public.conta_gc_asiento g where g.entry_id = p_entry and g.company_id = p_company and g.al_dia)
       or exists (select 1 from public.conta_erp10_cobro_asiento a where a.entry_id = p_entry and a.company_id = p_company and a.al_dia)) then return false; end if;
  -- Una factura de Sumied de «Facturar el mes» (de noviembre de 2026 en adelante). La de prueba no sale nunca.
  select (e.mes || '-01')::date, e.prueba into v_mes, v_prueba
    from public.customer_invoice ci join public.conta_factura_sumied_emitida e on e.invoice_id = ci.id and e.company_id = ci.company_id
   where ci.entry_id = p_entry and ci.company_id = p_company and e.mes >= '2026-11' limit 1;
  if v_prueba then return true; end if;
  if v_mes is null then   -- una simplificada (serie S)
    select (s.mes || '-01')::date into v_mes
      from public.customer_invoice ci join public.conta_qbo_simplificada_emitida s on s.invoice_id = ci.id and s.company_id = ci.company_id
     where ci.entry_id = p_entry and ci.company_id = p_company and s.mes >= '2026-11' limit 1;
  end if;
  -- ESP1 · Con «facturas al emitir», la factura espera a su PDF y a nada más. Los cobros siguen esperando al cuadre (abajo).
  select ci.pdf_path is null into v_sin_pdf
    from public.customer_invoice ci
    join public.conta_erp10_salida_empresa z on z.company_id = ci.company_id and z.facturas_al_emitir
   where ci.entry_id = p_entry and ci.company_id = p_company limit 1;
  if v_sin_pdf then return true; end if;
  if v_sin_pdf is not null and v_mes is not null then return false; end if;
  if v_mes is null then
    select date_trunc('month', a.fecha)::date into v_mes from public.conta_erp10_cobro_asiento a where a.entry_id = p_entry and a.company_id = p_company limit 1;
  end if;
  if v_mes is null then   -- un suplido recibido (R23m)
    select date_trunc('month', e.entry_date)::date into v_mes from public.journal_entry e
     where e.id = p_entry and e.company_id = p_company and e.entry_date >= date '2026-11-01'
       and exists (select 1 from public._conta_x36_suplidos(p_company, e.entry_date) s where s.entry_id = e.id);
    -- Con «cobros al día», el suplido recibido por el banco o el TPV tampoco espera al cuadre del mes: es de su cliente y no lleva factura.
    if v_mes is not null and exists (select 1 from public.conta_erp10_salida_empresa z where z.company_id = p_company and z.cobros_al_dia) then return false; end if;
  end if;
  if v_mes is null then
    select date_trunc('month', g.fecha)::date into v_mes from public.conta_gc_asiento g
     where g.entry_id = p_entry and g.company_id = p_company and g.fecha >= date '2026-11-01'
       and exists (select 1 from public._conta_x36_facturas(g.company_id, g.fecha) f)
     limit 1;
  end if;
  if v_mes is not null then return not public._conta_x36_cuadra(p_company, v_mes); end if;
  return exists (select 1 from public.conta_erp10_facturas_fuera f where f.company_id = p_company and f.encendido)
     and (exists (select 1 from public.supplier_invoice si where si.journal_entry_id = p_entry and si.company_id = p_company)
       or exists (select 1 from public.customer_invoice ci where ci.entry_id = p_entry and ci.company_id = p_company));
end $function$;
