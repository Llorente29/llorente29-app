-- scripts/conta/produccion/cuentas/x14n-asiento-a-cero.sql
--
-- X14n · Un asiento de ERP10 a cero entra tal cual (20261130T0025) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. SOLO
-- NÚMEROS (T11). Al aplicarse no cambia ningún dato: una columna nueva (vacía), una restricción que amplía, una guarda nueva
-- y cuatro funciones cambiadas (misma firma). Corte fijo (W06): lo creado antes del 30/11/2026 a las 00:30 de Madrid.
--   1. Por cuenta (regla 9): las cargas por estado, los asientos traídos (migrated) por estado y sus líneas.
--   2. Tabla entera, con el mismo corte: las líneas a cero traídas tal cual (la columna, mirada en el catálogo): ninguna.
select clave, valor from (
  select 1 o, 'cuenta ' || r.account_id || ' · cargas · ' || r.status clave, count(*)::text valor
    from public.import_run r where r.kind = 'carga' and r.started_at < timestamptz '2026-11-30 00:30:00+01'
   group by r.account_id, r.status
  union all
  select 1, 'cuenta ' || j.account_id || ' · asientos traídos · ' || j.status, count(*)::text
    from public.journal_entry j where j.source_type = 'migrated' and j.created_at < timestamptz '2026-11-30 00:30:00+01'
   group by j.account_id, j.status
  union all
  select 1, 'cuenta ' || l.account_id || ' · líneas de asientos traídos', count(*)::text
    from public.journal_line l join public.journal_entry j on j.id = l.entry_id
   where j.source_type = 'migrated' and j.created_at < timestamptz '2026-11-30 00:30:00+01'
   group by l.account_id
  union all
  select 2, 'tabla entera · líneas a cero traídas tal cual',
         (case when not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'journal_line' and column_name = 'external_zero') then 0
               else (xpath('/row/n/text()', query_to_xml($q$select count(*) n from public.journal_line where external_zero is true and created_at < timestamptz '2026-11-30 00:30:00+01'$q$, false, true, '')))[1]::text::int end)::text
) t order by o, clave;
