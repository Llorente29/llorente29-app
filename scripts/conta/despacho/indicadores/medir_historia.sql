-- scripts/conta/despacho/indicadores/medir_historia.sql
--
-- IND0 · Fase 0, paso 1 (indicadores_diseno_v2.md §8, §2.5 y §5.3): MEDIR la historia que hay. SOLO LEE: ni una
-- escritura, ni una función que escriba. Corte de fecha fijo: 19/12/2026 a las 12:00 de Madrid (lo que entre después
-- no cambia la medida). Regla 9: todo por la cuenta que se pase, antes que nada.
--
--   psql "$URL_LECTURA" -v cuenta="'<uuid de la cuenta del despacho>'" -f scripts/conta/despacho/indicadores/medir_historia.sql
--
-- Cinco medidas: 1 volumen contable por fuente y mes (§2.5); 2 ejercicios de DiezREC (§5.3); 3 meses de GoCardless y
-- devoluciones (§5.3); 4 tipos de la copia de Bitrix24 y desde cuándo (§5.3); 5 desde cuándo hay modelos y recibos.
\set ON_ERROR_STOP on
begin transaction read only;

-- 1 · Volumen contable por fuente en los 12 meses anteriores al corte (§2.5).
select case when je.source_type = 'migrated' or je.external_program is not null
            then coalesce(je.external_program, 'migrado') else 'sumied' end as fuente,
       date_trunc('month', je.entry_date)::date                           as mes,
       count(distinct je.company_id)                                       as empresas,
       count(*)                                                            as asientos
  from public.journal_entry je
  join public.conta_despacho_empresa d on d.company_id = je.company_id and d.account_id = :cuenta
 where je.entry_date >= date '2025-12-01' and je.entry_date < date '2026-12-01'
   and je.created_at < timestamptz '2026-12-19 12:00:00+01'
 group by 1, 2 order by 2, 1;

-- 2 · DiezREC: ejercicios leídos, facturas y fechas (fecha_cegid es AAAAMMDD).
select f.ejercicio, count(*) facturas, count(distinct f.cliente) clientes,
       min(f.fecha_cegid) desde, max(f.fecha_cegid) hasta
  from public.conta_cegid_factura f
 where f.account_id = :cuenta and f.leido_at < timestamptz '2026-12-19 12:00:00+01'
 group by 1 order by 1;

-- 3 · GoCardless: meses de cobros y devoluciones (el lector pide 6 meses; para K2 de 12 meses hacen falta 13).
select min(g.fecha) desde, max(g.fecha) hasta,
       count(distinct date_trunc('month', g.fecha)) meses, count(*) cobros,
       count(*) filter (where g.devuelto_el is not null or g.estado in ('failed', 'charged_back')) devueltos
  from public.conta_gc_cobro g
 where g.account_id = :cuenta and g.leido_at < timestamptz '2026-12-19 12:00:00+01';

-- 4 · Copia de Bitrix24: qué tipos hay y desde cuándo.
select b.tipo, count(*), min((b.n->>'creado')::timestamptz) creado_desde, max(b.leido_at) leido_hasta
  from public.conta_crm_bitrix_crudo b
 where b.account_id = :cuenta and b.leido_at < timestamptz '2026-12-19 12:00:00+01'
 group by 1 order by 2 desc;

-- 5 · Desde cuándo hay modelos (S1) y recibos (K3).
select 'modelos (tax_return)' que, min(t.created_at) desde, count(*) filas
  from public.tax_return t where t.account_id = :cuenta and t.created_at < timestamptz '2026-12-19 12:00:00+01'
union all
select 'recibos (conta_recibo_control)', min(to_date(r.mes || '-01', 'YYYY-MM-DD'))::timestamptz, count(*)
  from public.conta_recibo_control r where r.account_id = :cuenta and r.cambiado_at < timestamptz '2026-12-19 12:00:00+01';

rollback;
