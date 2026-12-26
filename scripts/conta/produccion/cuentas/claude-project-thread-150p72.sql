-- scripts/conta/produccion/cuentas/claude-project-thread-150p72.sql
--
-- Hoy por cuenta · SOLO LEE. Solo recuentos (T11). La tanda no escribe en ninguna tabla. Las empresas no se cuentan: en staging las crean otras pruebas mientras tanto.
select clave, valor from (
  select 1 o, 'funciones con las que se compara' clave, count(*)::text valor from pg_proc
   where pronamespace = 'public'::regnamespace and proname in ('conta_pendientes', 'conta_documentos_recibidos', 'conta_pasadas_solas', 'conta_motivos_para_validar')
) t order by o;
