-- Medida que se quita después. SOLO LEE. Solo recuentos (T11).
-- quieta: es una medida de un momento, no una comprobación.
with s as materialized (select g.created_at c, g.supplier_invoice_ids x, g.fichero p, g.r, g.v from (
   select created_at, null::int supplier_invoice_ids, split_part(input_files->0->>'path', '/', 4) fichero, raw_response r, validation v from public.goods_receipt_ai_session
    where created_at > '2026-12-01' and split_part(input_files->0->>'path', '/', 2) = 'drive'
      and split_part(input_files->0->>'path', '/', 3) in (select id::text from public.conta_drive_carpeta where automatica)) g),
pf as materialized (select p, count(*) n, max(c) u from s group by p),
l as materialized (select l.*, b.status st, b.supplier_invoice_id si from public.conta_drive_lote l join public.document_inbox b on b.id = l.inbox_id)
select to_char(x.n, 'FM000') clave, x.v valor from (values
 (1, (select count(*)::numeric from s)), -- quieta: medida de un momento
 (2, (select count(*)::numeric from pf)),
 (3, (select max(n)::numeric from pf)),
 (4, (select count(*)::numeric from pf where n > 5)),
 (5, (select count(*)::numeric from pf where n between 2 and 5)),
 (6, (select sum(n)::numeric from pf where n > 5)),
 (7, (select count(*)::numeric from s where c > now() - interval '24 hours')),
 (8, (select count(*)::numeric from s where c > now() - interval '1 hour')),
 (9, (select count(*)::numeric from s where jsonb_typeof(r->'lecturas'->'llamadas') = 'array')),
 (10, (select count(*)::numeric from s where jsonb_typeof(r->'lecturas'->'llamadas') is distinct from 'array' and r->'usage' is null)),
 (11, (select count(*)::numeric from s where v->'fallo' is not null)),
 (12, (select round(extract(epoch from now() - min(created_at)) / 3600)::numeric from public.conta_drive_lote)),
 (13, (select round(extract(epoch from now() - max(created_at)) / 3600)::numeric from public.conta_drive_lote)),
 (14, (select count(*)::numeric from l where estado->>'lote' is not null)),
 (15, (select max(jsonb_array_length(estado->'hechas'))::numeric from l)),
 (16, (select max(jsonb_array_length(estado->'lotes'))::numeric from l)),
 (17, (select count(*)::numeric from l where si is not null)),
 (18, (select count(*)::numeric from l where st in ('recibido', 'leyendo', 'leido'))),
 (19, (select sum(pf.n)::numeric from pf where p in (select fichero->>'driveId' from l))),
 (20, (select count(*)::numeric from s where r->'lecturas'->'llamadas' = '[]'::jsonb)),
 (21, (select count(*)::numeric from s, lateral jsonb_array_elements(case when jsonb_typeof(r->'lecturas'->'llamadas') = 'array' then r->'lecturas'->'llamadas' else '[]'::jsonb end) k where k->'usage'->>'service_tier' = 'batch')),
 (22, (select count(*)::numeric from s, lateral jsonb_array_elements(case when jsonb_typeof(r->'lecturas'->'llamadas') = 'array' then r->'lecturas'->'llamadas' else '[]'::jsonb end) k)),
 (23, (select count(*)::numeric from s, lateral jsonb_array_elements(case when jsonb_typeof(r->'lecturas'->'llamadas') = 'array' then r->'lecturas'->'llamadas' else '[]'::jsonb end) k where jsonb_typeof(k->'usage') = 'object'))
) x(n, v) order by clave;
