-- scripts/conta/produccion/cuentas/claude-project-thread-clyhw4-c.sql
--
-- MIG1c · Lo que cuesta leer una factura (por modelo) y cuántas se parecen a otra. SOLO LEE. Solo recuentos (T11), siempre las mismas filas.
-- quieta: todo se cuenta hasta una hora fija, ya pasada.
with corte as (select timestamptz '2026-12-23 21:00+00' t),
l as materialized (
  select s.ai_model m, s.created_at c, s.status st,
         coalesce((s.raw_response->'usage'->>'input_tokens')::numeric, 0) + coalesce((s.raw_response->'e10_primera'->'usage'->>'input_tokens')::numeric, 0) ent,
         coalesce((s.raw_response->'usage'->>'output_tokens')::numeric, 0) + coalesce((s.raw_response->'e10_primera'->'usage'->>'output_tokens')::numeric, 0) sal
    from public.goods_receipt_ai_session s, corte
   where s.created_at < corte.t and s.created_at >= corte.t - interval '30 days'
     and (exists (select 1 from public.document_inbox b where b.ai_session_id = s.id) or exists (select 1 from public.supplier_invoice i where i.ai_session_id = s.id))),
m(o, m) as (values (1, 'claude-opus-4-8'), (2, 'claude-sonnet-5-5'), (3, 'claude-haiku-5-5')),
z as materialized (
  select c.id, c.account_id from public.company c join public.company_tax_profile p on p.company_id = c.id and p.tax_regime in ('directa_normal', 'directa_simplificada') where c.is_active),
r as materialized (
  select i.id, i.company_id co, i.source, i.supplier_id s, coalesce(public._conta_nif_clave(i.issuer_tax_id), public._conta_nif_clave(p.tax_id)) nif, public.conta_clave_numero(i.invoice_number) n,
         i.invoice_date f, round(i.grand_total * 100) t, i.not_duplicate_confirmed_at is not null ok,
         exists (select 1 from public.conta_estimacion_grupo g where g.documento = 'recibida' and g.documento_id = i.id) gu,
         exists (select 1 from public.supplier_invoice_auto a where a.invoice_id = i.id and a.estado = 'apuntada' and a.regla = 'estimacion') au
    from public.supplier_invoice i join z on z.id = i.company_id left join public.supplier p on p.id = i.supplier_id, corte
   where i.status not in ('anulada', 'descartada') and i.discarded_at is null and i.created_at < corte.t),
p as materialized (
  select a.*, b.source source2, b.n n2, b.f f2, b.t t2, b.gu gu2 from r a join r b on b.co = a.co and b.id > a.id and not a.ok and not b.ok
     and (a.s = b.s or a.nif = b.nif) and a.t = b.t and a.t <> 0 and a.f between b.f - 5 and b.f + 5),
v(o, clave, valor) as (
  select 10 + m.o, 'leídas 30 días ' || m.m, (select count(*) from l where l.m = m.m) from m
  union all select 14, 'leídas otro modelo', (select count(*) from l where l.m not in (select m from m) or l.m is null)
  union all select 20 + m.o, 'leídas 3 días ' || m.m, (select count(*) from l, corte where l.m = m.m and l.c >= corte.t - interval '3 days') from m
  union all select 30 + m.o, 'tokens de entrada, media ' || m.m, (select coalesce(round(avg(ent)), 0) from l where l.m = m.m and ent > 0) from m
  union all select 40 + m.o, 'tokens de salida, media ' || m.m, (select coalesce(round(avg(sal)), 0) from l where l.m = m.m and ent > 0) from m
  union all select 50 + m.o, 'tokens de salida, el 95 % ' || m.m, (select coalesce(round(percentile_cont(0.95) within group (order by sal)), 0) from l where l.m = m.m and ent > 0) from m
  union all select 60, 'autónomos activos', (select count(*) from z)
  union all select 61, 'recibidas suyas de 2026, todas', (select count(*) from r where f between '2026-01-01' and '2026-12-31')
  union all select 62, 'de ellas, traídas de ERP10', (select count(*) from r where f between '2026-01-01' and '2026-12-31' and source = 'traida')
  union all select 63, 'autónomos con alguna de 2026', (select count(distinct co) from r where f between '2026-01-01' and '2026-12-31')
  union all select 64, 'recibidas del 3T de 2026', (select count(*) from r where f between '2026-07-01' and '2026-09-30')
  union all select 65, 'recibidas del 4T de 2026', (select count(*) from r where f between '2026-10-01' and '2026-12-31')
  union all select 70, 'ficheros vistos en Drive', (select count(*) from public.conta_drive_fichero where visto_at < timestamptz '2026-12-23 21:00+00')
  union all select 71, 'guardados en Drive', (select count(*) from public.conta_drive_guardado where creado_at < timestamptz '2026-12-23 21:00+00')
  union all select 72, 'de ellos, últimos 30 días', (select count(*) from public.conta_drive_guardado where creado_at < timestamptz '2026-12-23 21:00+00' and creado_at >= timestamptz '2026-11-23 21:00+00')
  union all select 73, 'clientes con algo guardado', (select count(distinct party_id) from public.conta_drive_guardado where creado_at < timestamptz '2026-12-23 21:00+00')
  union all select 80, 'recibidas guardadas solas', (select count(*) from r where au)
  union all select 81, 'recibidas por guardar que no son de ERP10', (select count(*) from r where not gu and coalesce(source, '') <> 'traida')
  union all select 82, 'parejas parecidas', (select count(*) from p)
  union all select 83, 'parecidas, mismo número', (select count(*) from p where n = n2)
  union all select 84, 'parecidas, las dos guardadas', (select count(*) from p where gu and gu2)
  union all select 85, 'parecidas, guardadas, las dos de ERP10', (select count(*) from p where gu and gu2 and source = 'traida' and source2 = 'traida')
  union all select 86, 'parecidas, el mismo día', (select count(*) from p where f = f2)
  union all select 87, 'guardada sola con pareja', (select count(*) from r x where x.au and exists (select 1 from p where x.id in (p.id) or (p.co = x.co and p.t = x.t and p.f2 = x.f)))
  union all select 88, 'sin número', (select count(*) from r where n is null)
  union all select 89, 'sin proveedor ni NIF', (select count(*) from r where s is null and nif is null)
  union all select 90, 'recibida y otro gasto iguales', (select count(*) from r join public.conta_otro_movimiento o on o.company_id = r.co and o.creado_en < timestamptz '2026-12-23 21:00+00' and o.tipo = 'gasto' and o.fecha between r.f - 3 and r.f + 3
                                              and round((select sum(q.importe) from public.conta_otro_movimiento_linea q where q.movimiento_id = o.id) * 100) = r.t and r.t <> 0)
  union all select 91, 'mismo proveedor y número, otro total', (select count(*) from r a join r b on b.co = a.co and b.id > a.id and (a.s = b.s or a.nif = b.nif) and a.n = b.n and a.t <> b.t and abs(a.f - b.f) <= 5))
select clave, valor from v order by o;
