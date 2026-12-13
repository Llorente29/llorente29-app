-- scripts/conta/pdf1/comprobar-54.sql
--
-- PDF1 · LA COMPROBACIÓN DESPUÉS de rehacer los PDF de las 54 facturas con retención de la autónoma (la 1222 y, con Vercel en
-- READY, «Hacer los 54 PDF que faltan» en «Facturar el mes» de noviembre de 2026). SOLO LEE: se puede pasar las veces que
-- haga falta, con `conta_lectura` o desde el editor de SQL.
--
-- Mide, contra el respaldo de la 1222 (conta_respaldo_pdf1_pdf, que guardó cómo estaba cada una):
--   · cuántas de las 54 tienen PDF otra vez, y cuántas un PDF NUEVO (otra huella que la de antes);
--   · cuántas tienen el resto de sus datos IGUALES que antes: número, fecha, base, IVA, retención, total, huella de la cadena,
--     la anterior, el cliente, el asiento y el estado;
--   · cuántas tienen en su asiento el documento «factura_expedida» que es su PDF nuevo (y ninguno más);
--   · cuántas siguen sin enviar;
--   · y que ninguna otra factura de la empresa se ha quedado sin PDF.
-- Lo que esto no puede leer es el TEXTO de dentro del PDF: eso lo mira scripts/conta/pdf1/comprobar-texto.mjs con las rutas
-- que da la segunda consulta (cada una con «-<importe> €» en la retención).
-- Todo bien: la primera fila dice 54 en cada columna y 0 en «otras_sin_pdf».

select count(*)                                                                                  as de_la_tanda,
       count(*) filter (where i.pdf_path is not null and i.pdf_sha256 is not null)               as con_pdf,
       count(*) filter (where i.pdf_sha256 is distinct from x.antes->>'pdf_sha256' and i.pdf_sha256 is not null) as con_pdf_nuevo,
       count(*) filter (where i.number_text = x.antes->>'number_text' and i.issue_date = (x.antes->>'issue_date')::date
                          and i.base = (x.antes->>'base')::numeric and i.tax = (x.antes->>'tax')::numeric
                          and i.withholding_amount = (x.antes->>'withholding_amount')::numeric and i.total = (x.antes->>'total')::numeric
                          and i.hash is not distinct from x.antes->>'hash' and i.prev_hash is not distinct from x.antes->>'prev_hash'
                          and i.customer = x.antes->'customer' and i.entry_id::text = x.antes->>'entry_id' and i.status = x.antes->>'status') as datos_iguales,
       count(*) filter (where (select count(*) from public.journal_entry_document d where d.entry_id = i.entry_id and d.kind = 'factura_expedida') = 1
                          and exists (select 1 from public.journal_entry_document d where d.entry_id = i.entry_id and d.kind = 'factura_expedida'
                                        and d.storage_path = i.pdf_path and d.sha256 = i.pdf_sha256))      as asiento_con_su_pdf,
       count(*) filter (where i.sent_at is null)                                                  as sin_enviar,
       (select count(*) from public.customer_invoice o where o.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644'
           and o.status <> 'borrador' and o.pdf_path is null
           and not exists (select 1 from public.conta_respaldo_pdf1_pdf y where y.tabla = 'customer_invoice' and y.fila = o.id)) as otras_sin_pdf
  from public.conta_respaldo_pdf1_pdf x
  join public.customer_invoice i on i.id = x.fila
 where x.tabla = 'customer_invoice';

-- Las rutas de los PDF nuevos, para comprobar-texto.mjs (cópialas tal cual a un fichero: ruta;número;retención en céntimos).
select i.pdf_path || ';' || i.number_text || ';' || round(i.withholding_amount * 100)::bigint as linea
  from public.conta_respaldo_pdf1_pdf x
  join public.customer_invoice i on i.id = x.fila
 where x.tabla = 'customer_invoice' and i.pdf_path is not null
 order by i.number;
