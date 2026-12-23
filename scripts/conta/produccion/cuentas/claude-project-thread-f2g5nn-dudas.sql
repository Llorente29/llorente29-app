-- scripts/conta/produccion/cuentas/claude-project-thread-f2g5nn-dudas.sql
--
-- EMC2 · SOLO LEE. Las que EMC1 dejó en duda, por qué. Sin nombres ni N.I.F. (T11): el número de la emitida, la ficha del cliente y cifras.
with du as (
  select row_number() over (order by i.number, i.id) n, h.motivo, i.number, i.total, i.issue_date, i.party_id, s.id rid, s.invoice_number snum, s.grand_total stot, s.invoice_date sfecha, s.raw_document_url sdoc, s.status sst
    from public.conta_emitida_a_cliente h join public.customer_invoice i on i.id = h.emitida_id left join public.supplier_invoice s on s.id = h.recibida_id
   where h.account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655' and h.estado = 'duda')
select clave, valor from (
  select 0 n, 0 k, 'dudas' clave, (select count(*) from du)::text valor
  union all
  select n, k, 'duda ' || n || ' · ' || que, case k
      when 1 then number::text when 2 then replace(party_id::text, '-', '')
      when 3 then case when motivo like 'El cliente tiene%' then '1' when motivo like 'Está en su libro%' then '2' when motivo like 'Ese mismo PDF%' then '3' else '0' end
      when 4 then total::text when 5 then coalesce(stot, 0)::text when 6 then to_char(issue_date, 'YYYYMMDD') when 7 then coalesce(to_char(sfecha, 'YYYYMMDD'), '0')
      when 8 then coalesce(nullif(regexp_replace(snum, '\D', '', 'g'), ''), '0') when 9 then (sdoc is not null)::int::text when 10 then coalesce(public._conta_numero_final(snum), 0)::text
      else case sst when 'en_revision' then '1' when 'borrador' then '2' else case when sst is null then '0' else '3' end end end
    from du cross join (values (1, 'número'), (2, 'cliente'), (3, 'motivo: 1 parecida, 2 en el libro, 3 mismo PDF'), (4, 'total'), (5, 'total de la otra'), (6, 'fecha'), (7, 'fecha de la otra'),
      (8, 'número de la otra, solo cifras'), (9, 'la otra tiene PDF'), (10, 'número final de la otra'), (11, 'la otra: 1 por revisar, 2 borrador, 3 más allá')) m(k, que)
  union all
  -- La otra factura, ¿la emitió también QBO? 1 al mismo cliente, 2 a otro, 0 no existe; su estado (1 emitida) y si el total es el mismo que el de la dudosa. Importes en céntimos.
  select du.n, 20 + m.k, 'duda ' || du.n || ' · ' || m.que, (case m.k when 1 then case when o.id is null then 0 when o.party_id = du.party_id then 1 else 2 end when 2 then (coalesce(o.status, '') = 'emitida')::int
      when 3 then round(coalesce(o.total, 0) * 100) when 4 then round(du.total * 100) when 5 then round(coalesce(du.stot, 0) * 100)
      when 6 then (select count(*) from public.customer_invoice c where c.party_id = du.party_id and c.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and c.status = 'emitida' and c.issue_date = du.issue_date)
      when 7 then (select count(*) from public.supplier_invoice s join public.supplier_invoice t on t.id = du.rid and s.company_id = t.company_id and s.supplier_id = t.supplier_id and s.discarded_at is null and s.invoice_date = t.invoice_date) end)::text
    from du left join lateral (select c.* from public.customer_invoice c where c.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and c.number = public._conta_numero_final(du.snum) and extract(year from c.issue_date) = 2026 order by (c.party_id = du.party_id) desc limit 1) o on true
    cross join (values (1, 'la otra: 1 al mismo cliente, 2 a otro'), (2, 'la otra está emitida'), (3, 'total de la otra emitida'), (4, 'total de la dudosa'), (5, 'total de la del cliente'), (6, 'emitidas al cliente ese día'), (7, 'recibidas del cliente ese día')) m(k, que)
) t order by n, k;
