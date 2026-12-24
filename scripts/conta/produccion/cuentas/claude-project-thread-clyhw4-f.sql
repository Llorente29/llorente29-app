-- scripts/conta/produccion/cuentas/claude-project-thread-clyhw4-f.sql
--
-- DRV2 · La lectura de Drive con todos los clientes: fallos por causa, marcas de las facturas, repetidas y gasto. SOLO LEE. Solo recuentos (T11).
with k as materialized (select * from public.conta_drive_carpeta where automatica),
f as materialized (select x.*, b.status b_status, b.read_failure clase, b.read_failure_cause causa, b.read_failure_at fallo_at
                     from public.conta_drive_fichero x join k on k.id = x.carpeta_id left join public.document_inbox b on b.id = x.inbox_id),
e as materialized (select * from f where estado = 'error'),
i as materialized (select b.* from public.document_inbox b where b.id in (select inbox_id from f where inbox_id is not null and estado <> 'repetido')),
s as materialized (select x.* from public.supplier_invoice x where x.inbox_id in (select id from i) and x.discarded_at is null and x.status not in ('anulada', 'descartada')),
u as materialized (
  select g.created_at, c->>'modelo' m, coalesce((c->'usage'->>'input_tokens')::numeric, 0) ent, coalesce((c->'usage'->>'output_tokens')::numeric, 0) sal
    from i join public.goods_receipt_ai_session g on g.id = i.ai_session_id
   cross join lateral jsonb_array_elements(case when jsonb_typeof(g.raw_response->'lecturas'->'llamadas') = 'array' then g.raw_response->'lecturas'->'llamadas' else '[]'::jsonb end) c),
v(o, clave, valor) as (values
  (1, 'encontrada', (select count(*) from public.conta_cliente_a_punto where drive = 'encontrada')),
  (2, 'sin carpeta', (select count(*) from public.conta_cliente_a_punto where drive = 'sin_carpeta')),
  (3, 'dudosa', (select count(*) from public.conta_cliente_a_punto where drive = 'dudosa')),
  (4, 'por buscar', (select count(*) from public.conta_cliente_a_punto where drive = 'por_buscar')),
  (5, 'carpetas automáticas', (select count(*) from k)),
  (6, 'carpetas con fallo entero', (select count(*) from k where ultimo_fallo is not null)),
  (7, 'carpetas ya pasadas', (select count(*) from k where ultima_pasada_at is not null)),
  (8, 'ficheros vistos', (select count(*) from f)),
  (9, 'quedan por mandar', (select coalesce(sum((select p.quedan from public.conta_drive_pasada p where p.carpeta_id = k.id and p.acabada_at is not null order by p.acabada_at desc limit 1)), 0) from k)),
  (10, 'factura', (select count(*) from f where estado = 'factura')), (11, 'repetida', (select count(*) from f where estado = 'repetida')),
  (12, 'el mismo fichero', (select count(*) from f where estado = 'repetido')), (13, 'fuera', (select count(*) from f where estado = 'fuera')),
  (14, 'no es factura', (select count(*) from f where estado = 'no_es_factura')), (15, 'antiguo', (select count(*) from f where estado = 'antiguo')),
  (16, 'no se lee', (select count(*) from f where estado = 'no_se_lee')),
  (17, 'esperan en un lote', (select count(*) from public.conta_drive_lote)),
  (18, 'esperan más de 24 h', (select count(*) from public.conta_drive_lote where mandado_at < now() - interval '24 hours')),
  (20, 'error', (select count(*) from e)), (21, 'error: carpetas', (select count(distinct carpeta_id) from e)),
  (22, 'error: caída', (select count(*) from e where clase = 'caida')), (23, 'error: este documento', (select count(*) from e where clase = 'documento')),
  (24, 'error: antes de leer', (select count(*) from e where clase is null)),
  (25, 'caída: tope de gasto', (select count(*) from e where causa = 'tope_gasto')), (26, 'caída: clave', (select count(*) from e where causa = 'clave')),
  (27, 'caída: demasiadas peticiones', (select count(*) from e where causa = 'limite')), (28, 'caída: proveedor', (select count(*) from e where causa = 'proveedor')),
  (29, 'caída: tiempo', (select count(*) from e where causa = 'tiempo')),
  (30, 'error: 1 intento', (select count(*) from e where intentos = 1)), (31, 'error: 2 intentos', (select count(*) from e where intentos = 2)),
  (32, 'error: agotados', (select count(*) from e where intentos >= 3)), (33, 'error agotado y caída', (select count(*) from e where intentos >= 3 and clase = 'caida')),
  (34, 'error: primera hora (AAMMDDHHMM UTC)', (select coalesce(to_char(min(visto_at) at time zone 'UTC', 'YYMMDDHH24MI')::bigint, 0) from e)),
  (35, 'error: última hora', (select coalesce(to_char(max(visto_at) at time zone 'UTC', 'YYMMDDHH24MI')::bigint, 0) from e)),
  (36, 'fallaron y ya están leídos', (select count(*) from f where estado <> 'error' and intentos > 1)),
  (37, 'con el texto de la caída', (select count(*) from e where texto like '%no se podía leer ninguna factura%')),
  (38, 'última factura leída', (select coalesce(to_char(max(visto_at) at time zone 'UTC', 'YYMMDDHH24MI')::bigint, 0) from f where estado = 'factura')),
  (39, 'caída fuera de Drive, 48 h', (select count(*) from public.document_inbox d where d.read_failure = 'caida' and d.status = 'error' and d.read_failure_at > now() - interval '48 hours' and not exists (select 1 from f where f.inbox_id = d.id))),
  (40, 'facturas creadas', (select count(*) from s)), (41, 'seguras', (select count(*) from s where reading_confidence = 'seguro')),
  (42, 'probables', (select count(*) from s where reading_confidence = 'probable')), (43, 'en duda', (select count(*) from s where reading_confidence = 'duda')),
  (44, 'sin marca', (select count(*) from s where reading_confidence is null)), (45, 'guardadas solas', (select count(*) from s join public.supplier_invoice_auto a on a.invoice_id = s.id and a.estado = 'apuntada')),
  (46, 'se parecen a otra, por revisar', (select count(*) from s join public.supplier_invoice_auto a on a.invoice_id = s.id and a.estado = 'no' and a.porque ~ '(parece a otra|mismo número|su recibo)')),
  (47, 'guardadas solas con otra igual', (select count(*) from s join public.supplier_invoice_auto a on a.invoice_id = s.id and a.estado = 'apuntada'
     where exists (select 1 from public.supplier_invoice o where o.company_id = s.company_id and o.id <> s.id and o.discarded_at is null and o.status not in ('anulada', 'descartada')
                      and round(o.grand_total, 2) = round(s.grand_total, 2) and abs(o.invoice_date - s.invoice_date) <= 5))),
  (48, 'llegadas con más de una factura', (select count(*) from (select inbox_id from s group by 1 having count(*) > 1) q)),
  (50, 'Haiku: llamadas', (select count(*) from u where m like '%haiku%')), (51, 'Haiku: entrada', (select coalesce(sum(ent), 0) from u where m like '%haiku%')),
  (52, 'Haiku: salida', (select coalesce(sum(sal), 0) from u where m like '%haiku%')),
  (53, 'Sonnet: llamadas', (select count(*) from u where m like '%sonnet%')), (54, 'Sonnet: entrada', (select coalesce(sum(ent), 0) from u where m like '%sonnet%')),
  (55, 'Sonnet: salida', (select coalesce(sum(sal), 0) from u where m like '%sonnet%')),
  (56, 'otros modelos: llamadas', (select count(*) from u where m not like '%sonnet%' and m not like '%haiku%')),
  (57, 'leídas sin detalle de gasto', (select count(*) from i join public.goods_receipt_ai_session g on g.id = i.ai_session_id where jsonb_typeof(g.raw_response->'lecturas'->'llamadas') is distinct from 'array')))
select clave, valor from v order by o;
