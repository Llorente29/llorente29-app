-- scripts/conta/produccion/cuentas/a14-anny-pdf-retencion.sql
--
-- A14 · Los PDF de las facturas de noviembre de la autónoma, por rehacer · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- Sin valores: solo cuántas y huellas. La 2035 cambia conta_qbo_pdf_de_emitidas (no cambia filas). La 2040 deja sin PDF 59
-- facturas de la empresa (dc43e21d-…), quita el documento de su asiento y apunta su historial. Se mide: sus facturas, los
-- documentos de sus asientos y su historial, y que lo demás de la cuenta no se mueve (regla 9).
select clave, valor from (
  select 0 o, 'autónoma · sus facturas: cuántas, cuántas del 30/11, cuántas sin PDF, cuántas enviadas · huella' clave,
         count(*) || ' · ' || count(*) filter (where issue_date = '2026-11-30') || ' · ' || count(*) filter (where pdf_path is null)
         || ' · ' || count(*) filter (where sent_at is not null) || ' · '
         || coalesce(left(md5(string_agg(id || '|' || issue_date || '|' || coalesce(hash, '') || '|' || coalesce(prev_hash, '')
                    || '|' || coalesce(pdf_path, '') || '|' || coalesce(pdf_sha256, '') || '|' || coalesce(pdf_bytes::text, '') || '|' || number_text || '|' || total, ';' order by id)), 12), 'ninguna') valor
    from public.customer_invoice where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644'
    -- quieta: a las facturas de la autónoma no se les hace el PDF mientras se ensaya su tanda; si alguien lo hace, el ensayo para y se repite
  union all
  select 0, 'autónoma · documentos de sus asientos: cuántos · huella',
         count(*) || ' · ' || coalesce(left(md5(string_agg(id || '|' || entry_id || '|' || kind || '|' || storage_path, ';' order by id)), 12), 'ninguno')
    from public.journal_entry_document where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644'
    -- quieta: a la autónoma no se le hacen PDF mientras se ensaya su tanda
  union all
  select 0, 'autónoma · historial de sus facturas: apuntes · «PDF por rehacer»',
         count(*) || ' · ' || count(*) filter (where kind = 'pdf_por_rehacer')
    from public.customer_invoice_event where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644'
    -- quieta: las facturas de la autónoma no se emiten ni se corrigen mientras se ensaya su tanda
  union all
  select 1, 'la cuenta · las facturas de las demás empresas: cuántas · huella',
         count(*) || ' · ' || coalesce(left(md5(string_agg(id || '|' || coalesce(issue_date::text, '') || '|' || coalesce(hash, '') || '|' || coalesce(pdf_path, '') || '|' || status, ';' order by id)), 12), 'ninguna')
    from public.customer_invoice
   where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655' and company_id <> 'dc43e21d-2992-4eb3-a378-c867f86d6644'
    -- quieta: esta tanda no toca las demás empresas; si QBO emite o hace un PDF a mitad del ensayo, para y se repite
) t order by o, clave;
