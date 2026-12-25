-- Medida que se quita después. SOLO LEE. Solo recuentos (T11).
-- quieta: es una medida de un momento, no una comprobación.
with f as materialized (select g.validation->'fallo' f, g.ai_model m, split_part(input_files->0->>'path', '/', 4) p from public.goods_receipt_ai_session g
    where created_at > '2026-12-20' and split_part(input_files->0->>'path', '/', 2) = 'drive' and validation->'fallo' is not null),
l as materialized (select l.*, b.size_bytes sb from public.conta_drive_lote l join public.document_inbox b on b.id = l.inbox_id),
h as materialized (select l.inbox_id, x from l, lateral jsonb_array_elements(l.estado->'hechas') x)
select to_char(x.n, 'FM000') clave, x.v valor from (values
 (1, (select count(*)::numeric from f where f->>'clase' = 'documento')), -- quieta: medida de un momento
 (2, (select count(*)::numeric from f where f->>'causa' = 'fichero')),
 (3, (select count(*)::numeric from f where f->>'causa' = 'proveedor')),
 (4, (select count(*)::numeric from f where f->>'causa' = 'tiempo')),
 (5, (select count(*)::numeric from f where f->>'causa' = 'limite')),
 (6, (select count(*)::numeric from f where f->>'causa' = 'tope_gasto')),
 (7, (select count(*)::numeric from f where f->>'causa' in ('no_json', 'cortada', 'sin_minimo', 'rechazo'))),
 (8, (select max((f->>'http')::int)::numeric from f)),
 (9, (select min((f->>'http')::int)::numeric from f)),
 (10, (select count(*)::numeric from f where f->>'inicio' ilike '%password%' or f->>'inicio' ilike '%encrypt%')),
 (11, (select count(*)::numeric from f where f->>'inicio' ilike '%pages%')),
 (12, (select count(*)::numeric from f where f->>'inicio' ilike '%not valid%' or f->>'inicio' ilike '%invalid%' or f->>'inicio' ilike '%could not process%')),
 (13, (select count(*)::numeric from f where f->>'inicio' ilike '%error%:%')),
 (14, (select count(*)::numeric from f where m like 'claude-haiku%')),
 (15, (select count(*)::numeric from f where m like 'claude-sonnet%')),
 (16, (select count(*)::numeric from h where x ? 'raw')),
 (17, (select count(*)::numeric from h where x ? 'error')),
 (18, (select count(*)::numeric from h where not x ? 'raw' and not x ? 'error')),
 (19, (select round(max(sb) / 1000)::numeric from l)),
 (20, (select count(distinct p)::numeric from f)),
 (21, (select count(*)::numeric from f where f->>'inicio' ilike 'TypeError%')),
 (22, (select count(*)::numeric from f where f->>'inicio' ilike '%signal%' or f->>'inicio' ilike '%abort%')),
 (23, (select count(*)::numeric from f where f->'usage'->>'output_tokens' is not null))
) x(n, v) order by clave;
