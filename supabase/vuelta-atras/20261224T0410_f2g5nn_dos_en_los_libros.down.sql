-- supabase/vuelta-atras/20261224T0410_f2g5nn_dos_en_los_libros.down.sql
-- cambia: public.supplier_invoice · prueba: supabase/staging/sql/20261224_f2g5nn_dos_en_los_libros_prueba.sql
-- cambia: public.conta_estimacion_linea · prueba: supabase/staging/sql/20261224_f2g5nn_dos_en_los_libros_prueba.sql
-- cambia: public.conta_emitida_a_cliente · prueba: supabase/staging/sql/20261224_f2g5nn_dos_en_los_libros_prueba.sql
--
-- EMC4 · Deja las dos facturas como llegaron de ERP10. El PDF que ya tengan se queda.
do $$
declare c record;
begin
  for c in select h.*, s.company_id, h.cambios->0->>'campo' campo from public.supplier_invoice_change h join public.supplier_invoice s on s.id = h.supplier_invoice_id
            where h.cambios @> '[{"tanda": "EMC4"}]' and h.supplier_invoice_id in ('a9fd6c04-2b50-4fa6-8aa3-69dfe7257add', 'b019645d-a35f-42b7-bb68-cd5656d7c9bd') loop
    if c.campo = 'numero' then
      update public.supplier_invoice set invoice_number = c.cambios->0->>'antes', updated_at = now() where id = c.supplier_invoice_id;
    else
      delete from public.supplier_invoice_tax where supplier_invoice_id = c.supplier_invoice_id;
      update public.supplier_invoice set tax_base_total = 0, tax_total = 0, grand_total = 0, updated_at = now() where id = c.supplier_invoice_id;
      update public.conta_estimacion_linea l set base = 0, iva = 0 from public.conta_estimacion_grupo g where g.id = l.grupo_id and g.documento = 'recibida' and g.documento_id = c.supplier_invoice_id;
    end if;
    insert into public.conta_emitida_a_cliente (emitida_id, recibida_id, account_id, company_id, estado, motivo)
    select i.id, c.supplier_invoice_id, c.account_id, c.company_id, 'duda', 'El cliente tiene una de este emisor con el mismo número y otro total, o con el mismo importe y fecha y otro número.'
      from public.customer_invoice i where i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and i.number = case when c.campo = 'numero' then 2795 else 2804 end and extract(year from i.issue_date) = 2026
    on conflict (emitida_id) do nothing;
    delete from public.supplier_invoice_change where id = c.id;
  end loop;
end $$;
