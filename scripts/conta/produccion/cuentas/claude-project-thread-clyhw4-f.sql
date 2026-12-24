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
e2 as materialized (select e.*, k.ultima_pasada_at, exists (select 1 from public.conta_drive_lote l where l.inbox_id = e.inbox_id) en_lote from e join k on k.id = e.carpeta_id),
g as materialized (
  select s.id, s.created_at c1, o.id oid, o.created_at c2, o.source osource, o.supplier_id is not distinct from s.supplier_id mismo_prov, o.number_key is not distinct from s.number_key mismo_num,
         abs(o.invoice_date - s.invoice_date) dias, o.inbox_id in (select id from i) otra_drive, a.at auto_at, (select x.estado from public.supplier_invoice_auto x where x.invoice_id = o.id) oauto,
         o.status ostatus, s.journal_entry_id is not null asiento, o.journal_entry_id is not null oasiento, o.arrival_channel ocanal, s.grand_total total
    from s join public.supplier_invoice_auto a on a.invoice_id = s.id and a.estado = 'apuntada'
    join public.supplier_invoice o on o.company_id = s.company_id and o.id <> s.id and o.discarded_at is null and o.status not in ('anulada', 'descartada')
     and round(o.grand_total, 2) = round(s.grand_total, 2) and abs(o.invoice_date - s.invoice_date) <= 5),
v(o, clave, valor) as (values
  (1, 'errores que están en un lote', (select count(*) from e2 where en_lote)), (2, 'errores sin lote, carpeta pasada después', (select count(*) from e2 where not en_lote and ultima_pasada_at > visto_at + interval '5 minutes')),
  (3, 'parejas', (select count(*) from g)), (4, 'misma proveedor', (select count(*) from g where mismo_prov)), (5, 'mismo número', (select count(*) from g where mismo_num)),
  (6, 'días entre las dos', (select coalesce(max(dias), 0) from g)), (7, 'la otra también de Drive', (select count(*) from g where otra_drive)),
  (8, 'la otra viene de ERP10', (select count(*) from g where osource = 'traida')), (9, 'la otra ya estaba al guardarse sola', (select count(*) from g where c2 < auto_at)),
  (10, 'la otra, guardada sola', (select count(*) from g where oauto = 'apuntada')), (11, 'la otra tiene asiento', (select count(*) from g where oasiento)),
  (12, 'esta tiene asiento', (select count(*) from g where asiento)), (13, 'la otra, por revisar', (select count(*) from g where ostatus in ('borrador', 'pendiente', 'recibida', 'con_discrepancias'))),
  (14, 'total por debajo de 50 €', (select count(*) from g where total < 50)),
  (15, 'tienen carpeta apuntada en su ficha', (select count(*) from public.conta_cliente_a_punto z where z.drive = 'encontrada' and exists (select 1 from public.conta_despacho_empresa d join public.conta_drive_cliente c on c.account_id = d.account_id and c.party_id = d.party_id and c.activa where d.company_id = z.company_id and d.account_id = z.account_id))),
  (16, 'sin carpeta: con NIF', (select count(*) from public.conta_cliente_a_punto z join public.company c on c.id = z.company_id where z.drive = 'sin_carpeta' and length(regexp_replace(coalesce(c.tax_id, ''), '[^A-Za-z0-9]', '', 'g')) >= 8)),
  (17, 'sin carpeta: con cliente en el despacho', (select count(*) from public.conta_cliente_a_punto z where z.drive = 'sin_carpeta' and exists (select 1 from public.conta_despacho_empresa d where d.company_id = z.company_id and d.party_id is not null))),
  (18, 'sin carpeta: horas desde la última búsqueda, máximo', (select coalesce(floor(max(extract(epoch from now() - z.drive_mirado_en)) / 3600), 0) from public.conta_cliente_a_punto z where z.drive = 'sin_carpeta')))
select clave, valor from v order by o;
