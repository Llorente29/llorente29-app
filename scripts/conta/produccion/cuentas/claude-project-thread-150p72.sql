-- scripts/conta/produccion/cuentas/claude-project-thread-150p72.sql
--
-- Hoy por cuenta · SOLO LEE. Solo recuentos (T11). La tanda no escribe en ninguna tabla: salen igual antes y después.
select clave, valor from (
  select 1 o, 'empresas' clave, count(*)::text valor from public.company where created_at < timestamptz '2026-12-26 06:00:00+00'
  union all select 2, 'funciones con las que se compara', count(*)::text from pg_proc
   where pronamespace = 'public'::regnamespace and proname in ('conta_pendientes', 'conta_documentos_recibidos', 'conta_pasadas_solas', 'conta_motivos_para_validar')
) t order by o;
