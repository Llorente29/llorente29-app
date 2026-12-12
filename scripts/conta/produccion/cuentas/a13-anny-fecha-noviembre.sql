-- scripts/conta/produccion/cuentas/a13-anny-fecha-noviembre.sql
--
-- A13 · Las facturas de noviembre de la autónoma, con fecha 30/11 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- Sin valores: solo cuántas y huellas. La 1731 cambia la fecha de 59 facturas de la empresa (dc43e21d-…), la de sus asientos
-- y su libro de IVA, rehace las dos cadenas de huellas, quita su PDF y apunta su historial. Se mide: sus facturas, sus
-- asientos, su libro de IVA, los documentos de sus asientos y su historial, y que lo demás de la cuenta no se mueve (regla 9).
select clave, valor from (
  select 0 o, 'autónoma · sus facturas: cuántas, cuántas del 02/12, cuántas del 30/11, cuántas sin PDF · huella' clave,
         count(*) || ' · ' || count(*) filter (where issue_date = '2026-12-02') || ' · ' || count(*) filter (where issue_date = '2026-11-30')
         || ' · ' || count(*) filter (where pdf_path is null) || ' · '
         || coalesce(left(md5(string_agg(id || '|' || issue_date || '|' || coalesce(due_date::text, '') || '|' || coalesce(hash, '') || '|' || coalesce(prev_hash, '')
                    || '|' || coalesce(pdf_path, '') || '|' || coalesce(pdf_sha256, '') || '|' || coalesce(pdf_bytes::text, '') || '|' || number_text || '|' || total, ';' order by id)), 12), 'ninguna') valor
    from public.customer_invoice where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644'
    -- quieta: las facturas de la autónoma no se emiten ni se les hace el PDF mientras se ensaya su tanda; si alguien lo hace, el ensayo para y se repite
  union all
  select 0, 'autónoma · sus asientos: cuántos · huella (fecha, documento y cadena)',
         count(*) || ' · ' || coalesce(left(md5(string_agg(id || '|' || entry_date || '|' || coalesce(document_date::text, '') || '|' || coalesce(chain_seq::text, '')
                    || '|' || coalesce(prev_hash, '') || '|' || coalesce(hash, '') || '|' || status, ';' order by id)), 12), 'ninguno')
    from public.journal_entry where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644'
    -- quieta: la contabilidad de la autónoma no se trabaja mientras se ensaya su tanda
  union all
  select 0, 'autónoma · su libro de IVA: líneas · huella',
         count(*) || ' · ' || coalesce(left(md5(string_agg(id || '|' || coalesce(issue_date::text, '') || '|' || coalesce(tax_amount::text, '') || '|' || coalesce(voided_at::text, ''), ';' order by id)), 12), 'ninguna')
    from public.vat_book_entry where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644'
    -- quieta: la contabilidad de la autónoma no se trabaja mientras se ensaya su tanda
  union all
  select 0, 'autónoma · documentos de sus asientos: cuántos · huella',
         count(*) || ' · ' || coalesce(left(md5(string_agg(id || '|' || entry_id || '|' || kind || '|' || storage_path, ';' order by id)), 12), 'ninguno')
    from public.journal_entry_document where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644'
    -- quieta: a la autónoma no se le hacen PDF mientras se ensaya su tanda
  union all
  select 0, 'autónoma · historial de sus facturas: apuntes · «Fecha cambiada»',
         count(*) || ' · ' || count(*) filter (where kind = 'fecha_cambiada')
    from public.customer_invoice_event where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644'
    -- quieta: las facturas de la autónoma no se emiten ni se corrigen mientras se ensaya su tanda
  union all
  select 1, 'la cuenta · las facturas de las demás empresas: cuántas · huella',
         count(*) || ' · ' || coalesce(left(md5(string_agg(id || '|' || coalesce(issue_date::text, '') || '|' || coalesce(hash, '') || '|' || coalesce(pdf_path, '') || '|' || status, ';' order by id)), 12), 'ninguna')
    from public.customer_invoice
   where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655' and company_id <> 'dc43e21d-2992-4eb3-a378-c867f86d6644'
    -- quieta: esta tanda no toca las demás empresas; si QBO emite o hace un PDF a mitad del ensayo, para y se repite
) t order by o, clave;
