-- supabase/migrations/20261224T0410_f2g5nn_dos_en_los_libros.sql
-- cambia: public.supplier_invoice · prueba: supabase/staging/sql/20261224_f2g5nn_dos_en_los_libros_prueba.sql
-- cambia: public.conta_estimacion_linea · prueba: supabase/staging/sql/20261224_f2g5nn_dos_en_los_libros_prueba.sql
-- cambia: public.conta_emitida_a_cliente · prueba: supabase/staging/sql/20261224_f2g5nn_dos_en_los_libros_prueba.sql
--
-- EMC4 · Dos facturas del despacho que llegaron mal de ERP10 a los libros de su cliente. Julio, el 23/12: «esto hazlo tú». La 2795 lleva allí el
-- número de otra; la 2804, el total a 0. Se dejan como la que emitió el despacho, con su cambio apuntado. Al quitar la duda, el pase de EMC1 les pone el PDF.
-- Las dos son traídas, sin asiento, sin pagar y con el trimestre abierto. ERP10 no deja corregir por la conexión: allí se cambian a mano. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261224T0410_f2g5nn_dos_en_los_libros.down.sql
do $$
declare
  v_cuenta constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655';
  r record; i public.customer_invoice; s public.supplier_invoice; g uuid; l public.conta_estimacion_linea; v_cambios jsonb;
begin
  for r in select * from (values (2795, 'a9fd6c04-2b50-4fa6-8aa3-69dfe7257add'::uuid), (2804, 'b019645d-a35f-42b7-bb68-cd5656d7c9bd')) x(numero, recibida) loop
    select * into s from public.supplier_invoice where id = r.recibida and account_id = v_cuenta for update;
    -- En una base sin estas facturas (staging) no hay nada que hacer.
    continue when s.id is null;
    continue when exists (select 1 from public.supplier_invoice_change c where c.supplier_invoice_id = s.id and c.cambios @> '[{"tanda": "EMC4"}]');
    select o.* into strict i from public.conta_emitida_a_cliente h join public.customer_invoice o on o.id = h.emitida_id where h.recibida_id = s.id and h.estado = 'duda' and o.number = r.numero;
    if s.source <> 'traida' or s.status <> 'aprobada' or s.journal_entry_id is not null or s.paid_at is not null or public.conta_mes_cerrado(s.company_id, s.invoice_date)
       or public._conta_iva_trimestre_cerrado(s.company_id, s.invoice_date) is not null then raise exception 'EMC4: la % ya no está como se midió', r.numero; end if;
    if r.numero = 2795 then
      if s.grand_total <> i.total or s.invoice_number = i.number_text then raise exception 'EMC4: la % ya no está como se midió', r.numero; end if;
      v_cambios := jsonb_build_array(jsonb_build_object('campo', 'numero', 'antes', s.invoice_number, 'ahora', i.number_text, 'tanda', 'EMC4'));
      update public.supplier_invoice set invoice_number = i.number_text, updated_at = now() where id = s.id;
    else
      if s.grand_total <> 0 or s.withholding_amount is not null and s.withholding_amount <> 0 or coalesce(i.withholding_amount, 0) <> 0 or exists (select 1 from public.supplier_invoice_tax t where t.supplier_invoice_id = s.id) then
        raise exception 'EMC4: la % ya no está como se midió', r.numero;
      end if;
      insert into public.supplier_invoice_tax (account_id, supplier_invoice_id, vat_pct, base, vat_amount, surcharge_amount)
      select v_cuenta, s.id, coalesce(x.tax_pct, 0), sum(x.amount), sum(x.tax_amount), 0 from public.customer_invoice_line x where x.invoice_id = i.id group by 1, 2, 3;
      if (select (sum(t.base), sum(t.vat_amount)) from public.supplier_invoice_tax t where t.supplier_invoice_id = s.id) is distinct from (i.base, i.tax) then raise exception 'EMC4: las líneas de la % no suman la factura', r.numero; end if;
      update public.supplier_invoice set tax_base_total = i.base, tax_total = i.tax, grand_total = i.total, updated_at = now() where id = s.id;
      -- Su línea en el libro de gastos, que nació a cero.
      select k.id into strict g from public.conta_estimacion_grupo k where k.documento = 'recibida' and k.documento_id = s.id;
      select * into strict l from public.conta_estimacion_linea where grupo_id = g;
      if l.base <> 0 or l.iva <> 0 then raise exception 'EMC4: la línea de la % ya no está a cero', r.numero; end if;
      update public.conta_estimacion_linea set base = i.base, iva = i.tax where id = l.id;
      v_cambios := jsonb_build_array(jsonb_build_object('campo', 'iva', 'antes', '[]'::jsonb, 'ahora', jsonb_build_array(jsonb_build_object('base', i.base, 'cuota', i.tax)), 'tanda', 'EMC4'),
                                     jsonb_build_object('campo', 'total', 'antes', s.grand_total, 'ahora', i.total));
    end if;
    insert into public.supplier_invoice_change (account_id, supplier_invoice_id, by_name, what, cambios) values (v_cuenta, s.id, 'Sumied', 'guardar', v_cambios);
    -- Sin la duda, el pase de cada 10 minutos la vuelve a mirar: ya coincide, y le pone el PDF.
    delete from public.conta_emitida_a_cliente where emitida_id = i.id and estado = 'duda';
  end loop;
end $$;
