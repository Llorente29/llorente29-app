-- scripts/conta/produccion/cuentas/claude-project-thread-clyhw4-d.sql
--
-- MIG1f · Cómo salen las primeras carpetas de Drive que Sumied encuentra y lee solo. SOLO LEE. Solo recuentos (T11), siempre las mismas filas.
-- quieta: son tres empresas y su reloj pasa cada quince minutos.
with k as materialized (select * from public.conta_drive_carpeta where automatica),
f as materialized (select x.* from public.conta_drive_fichero x join k on k.id = x.carpeta_id),
i as materialized (select b.* from public.document_inbox b where b.id in (select inbox_id from f where inbox_id is not null and estado <> 'repetido')),
s as materialized (select x.* from public.supplier_invoice x where x.inbox_id in (select id from i) and x.discarded_at is null and x.status not in ('anulada', 'descartada')),
u as materialized (
  select e->>'modelo' m, coalesce((e->'usage'->>'input_tokens')::numeric, 0) ent, coalesce((e->'usage'->>'output_tokens')::numeric, 0) sal
    from i join public.goods_receipt_ai_session g on g.id = i.ai_session_id
   cross join lateral jsonb_array_elements(case when jsonb_typeof(g.raw_response->'lecturas'->'llamadas') = 'array' then g.raw_response->'lecturas'->'llamadas' else '[]'::jsonb end) e),
v(o, clave, valor) as (values
  (1, 'encontrada', (select count(*) from public.conta_cliente_a_punto where drive = 'encontrada')),
  (2, 'sin carpeta', (select count(*) from public.conta_cliente_a_punto where drive = 'sin_carpeta')),
  (3, 'dudosa', (select count(*) from public.conta_cliente_a_punto where drive = 'dudosa')),
  (4, 'por buscar', (select count(*) from public.conta_cliente_a_punto where drive = 'por_buscar')),
  (5, 'carpetas automáticas', (select count(*) from k)), (6, 'de ellas, con fallo', (select count(*) from k where ultimo_fallo is not null)),
  (7, 'de ellas, ya pasadas', (select count(*) from k where ultima_pasada_at is not null)),
  (8, 'ficheros en Drive, última pasada', (select coalesce(sum((select p.en_drive from public.conta_drive_pasada p where p.carpeta_id = k.id and p.acabada_at is not null order by p.acabada_at desc limit 1)), 0) from k)),
  (9, 'quedan por mandar', (select coalesce(sum((select p.quedan from public.conta_drive_pasada p where p.carpeta_id = k.id and p.acabada_at is not null order by p.acabada_at desc limit 1)), 0) from k)),
  (10, 'factura', (select count(*) from f where estado = 'factura')), (11, 'repetida', (select count(*) from f where estado = 'repetida')),
  (12, 'el mismo fichero', (select count(*) from f where estado = 'repetido')), (13, 'fuera', (select count(*) from f where estado = 'fuera')),
  (14, 'no es factura', (select count(*) from f where estado = 'no_es_factura')), (15, 'error', (select count(*) from f where estado = 'error')),
  (16, 'antiguo', (select count(*) from f where estado = 'antiguo')), (17, 'no se lee', (select count(*) from f where estado = 'no_se_lee')),
  (18, 'esperan en un lote', (select count(*) from public.conta_drive_lote)),
  (19, 'esperan desde hace más de 24 h', (select count(*) from public.conta_drive_lote where mandado_at < now() - interval '24 hours')),
  (20, 'facturas creadas', (select count(*) from s)), (21, 'llegadas con más de una factura', (select count(*) from (select inbox_id from s group by 1 having count(*) > 1) q)),
  (22, 'seguras', (select count(*) from s where reading_confidence = 'seguro')), (23, 'en duda', (select count(*) from s where reading_confidence = 'duda')),
  (24, 'guardadas solas', (select count(*) from s join public.supplier_invoice_auto a on a.invoice_id = s.id and a.estado = 'apuntada')),
  (25, 'se parecen a otra que ya está, por revisar', (select count(*) from s join public.supplier_invoice_auto a on a.invoice_id = s.id and a.estado = 'no' and a.porque ~ '(parece a otra|mismo número|su recibo)')),
  (26, 'guardadas solas con otra igual', (select count(*) from s join public.supplier_invoice_auto a on a.invoice_id = s.id and a.estado = 'apuntada'
     where exists (select 1 from public.supplier_invoice o where o.company_id = s.company_id and o.id <> s.id and o.discarded_at is null and o.status not in ('anulada', 'descartada')
                      and round(o.grand_total, 2) = round(s.grand_total, 2) and abs(o.invoice_date - s.invoice_date) <= 5))),
  (27, 'lecturas de Haiku', (select count(*) from u where m like '%haiku%')), (28, 'lecturas de otro', (select count(*) from u where m not like '%haiku%')),
  (29, 'coste de Haiku, millonésimas de dólar', (select coalesce(round(sum(ent * 0.05 + sal * 0.25)), 0) from u where m like '%haiku%')),
  (30, 'coste de Sonnet, millonésimas de dólar', (select coalesce(round(sum(ent * 1 + sal * 5)), 0) from u where m like '%sonnet%')))
select clave, valor from v order by o;
