-- supabase/migrations/20261222T1700_lhr7j7_facturas_a_erp10_al_emitir.sql
--
-- ESP1 (Julio, 22/12/2026: «se supone que es un proceso espejo») · Cada factura emitida en Sumied sale sola a ERP10 en cuanto
-- tiene su asiento y su PDF, sin esperar a que estén casados todos los cobros del mes.
--
-- Medido en producción (22/12, solo lectura): las 192 facturas de «Facturar el mes» de diciembre de QBO (22.569,98 €) no
-- habían salido. El freno del X36 (29/11) no suelta NINGUNA factura del mes hasta que la relación de cobros y facturas cuadra
-- entera, y en diciembre quedan cobros por aplicar. Además la cola lee ese cuadre sin sesión, y sin sesión la relación
-- contesta «Esa empresa no está»: para la salida sola, el mes no cuadraba nunca (noviembre salió entero a mano).
--
-- Esta tanda:
--   · AÑADE conta_erp10_salida_empresa.facturas_al_emitir (apagado en todas: aplicarla no manda nada). Se enciende empresa a
--     empresa; quien no lo encienda se queda como estaba;
--   · CAMBIA _conta_erp10_factura_frenada: con el interruptor encendido, la factura (y la simplificada) no espera al cuadre del
--     mes. Espera solo a su PDF: la 2026/1/3136 salió el 21/12 segundos antes de que se guardara y llegó a ERP10 sin él.
-- Lo demás, igual: la de prueba no sale nunca; los cobros, los de GoCardless y los suplidos siguen esperando al cuadre; las que
-- emite Cegid (ajuste del X33) siguen frenadas. Misma firma. Su respaldo, antes. No escribe en ninguna fila. Nada en el camino
-- del pedido.
--
-- cambia: public._conta_erp10_factura_frenada(uuid,uuid) · prueba: supabase/staging/sql/20261222_lhr7j7_facturas_a_erp10_al_emitir_prueba.sql
--
-- Vuelta atrás: supabase/vuelta-atras/20261222T1700_lhr7j7_facturas_a_erp10_al_emitir.down.sql

alter table public.conta_erp10_salida_empresa add column if not exists facturas_al_emitir boolean not null default false;
comment on column public.conta_erp10_salida_empresa.facturas_al_emitir is
  'ESP1: cada factura emitida en Sumied sale a ERP10 en cuanto tiene su PDF, sin esperar a que cuadren los cobros del mes.';

select public._respaldar_funcion('public._conta_erp10_factura_frenada(uuid,uuid)', '20261222T1700_lhr7j7_facturas_a_erp10_al_emitir');

create or replace function public._conta_erp10_factura_frenada(p_company uuid, p_entry uuid)
returns boolean
language plpgsql
stable security definer
set search_path to 'public'
as $function$
declare v_mes date; v_prueba boolean; v_sin_pdf boolean;
begin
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
