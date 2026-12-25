-- supabase/migrations/20261225T2130_wloerj_frango_dias_parados_otra_vez.sql
--
-- FRANGO 2026 · LOS DÍAS DEL TPV QUE LA SALIDA DEJÓ PARADOS POR LA CUENTA DE UN CLIENTE (25/12). Solo Frango (bd73d3ae-…) y solo sus días del 01/11 al
-- 24/12/2026. Ni nombres ni NIF aquí (T11).
--
-- De dónde sale: al contabilizar los 54 días, la salida cogió 24 (del 26/11 al 23/12) antes de que sus clientes con NIF tuvieran su 430. Los dejó parados
-- para una persona («no tiene la cuenta de su cliente») y la cola no los vuelve a coger. Las cuentas ya están: las dio de alta «Salida a ERP10» de diciembre.
-- El botón de esa pantalla no vale aquí: sacaría también lo de Frango que se mete a mano en ERP10.
--
-- Qué hace: a cada día que ya tiene la cuenta de todos sus clientes, le quita la parada para que la cola lo vuelva a coger. No escribe en ERP10: la salida
-- lo mira allí antes de meterlo, como siempre. Solo los que nunca llegaron a pedir nada a ERP10 (ni alta, ni partes, ni número). Su cobro sigue sin salir
-- por su cuenta (sale con su día); solo se le pone su clase, «asiento», que la parada le había apuntado como «emitida».
--
-- destruye: update en conta_erp10_envio (cómo sale, el motivo y la clase del cobro). Por eso pide autorizo. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261225T2130_wloerj_frango_dias_parados_otra_vez.down.sql (los que aún no hayan salido vuelven a quedar parados).

do $$
declare v_e constant uuid := 'bd73d3ae-2a43-4896-a70a-73f92b62c065'; v_dias uuid[]; v_n int; v_c int;
begin
  select array_agg(v.entry_id) into v_dias
    from public.conta_erp10_envio v join public.journal_entry j on j.id = v.entry_id
   where v.company_id = v_e and j.company_id = v_e and j.source_type = 'sales_day' and j.status = 'validado'
     and j.entry_date between date '2026-11-01' and date '2026-12-24'
     and v.estado = 'no_pudo' and v.como = 'excel' and v.motivo like '%no tiene la cuenta de su cliente%'
     and v.alta_pedida_en is null and v.partes is null and v.erp10_documento is null and v.decision is null
     -- Todos sus clientes con NIF tienen ya su cuenta (la misma búsqueda que hace la salida).
     and not exists (
       select 1 from public.vat_book_entry b
        where b.entry_id = v.entry_id and b.book = 'issued' and b.voided_at is null and b.invoice_type = 'F1'
          and nullif(btrim(coalesce(b.counterpart_tax_id, '')), '') is not null
          and not exists (
            select 1 from public.party p
              join public.company_account_link k on k.entity = 'customer' and k.entity_id = p.id::text and k.role = 'principal' and k.company_id = v_e and k.account_id = v.account_id
              join public.company_account a on a.id = k.company_account_id and a.status is distinct from 'cerrada'
             where p.account_id = v.account_id and p.archived_at is null
               and upper(regexp_replace(coalesce(p.tax_id, ''), '[^0-9A-Za-z]', '', 'g')) = upper(regexp_replace(b.counterpart_tax_id, '[^0-9A-Za-z]', '', 'g'))));

  update public.conta_erp10_envio v
     set como = 'sola', intentos = 1, cambiado_en = now() - interval '6 minutes',
         motivo = 'Se vuelve a intentar: sus clientes ya tienen su cuenta.'
   where v.company_id = v_e and v.entry_id = any (coalesce(v_dias, '{}')) and v.estado = 'no_pudo' and v.como = 'excel';
  get diagnostics v_n = row_count;

  update public.conta_erp10_envio v
     set clase = 'asiento'
    from public.conta_dia_cobro k
   where k.company_id = v_e and k.factura_entry_id = any (coalesce(v_dias, '{}')) and v.entry_id = k.cobro_entry_id and v.company_id = v_e
     and v.estado = 'no_pudo' and v.clase = 'emitida' and v.alta_pedida_en is null and v.erp10_documento is null;
  get diagnostics v_c = row_count;
  raise notice 'Frango · 2130: % días vuelven a la cola; % cobros con su clase.', v_n, v_c;
end $$;
