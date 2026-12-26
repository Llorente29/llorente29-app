-- scripts/conta/produccion/cuentas/claude-project-thread-unymtp.sql
--
-- RECL1 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE y solo números. La tanda no cambia ninguna fila. Con corte de fecha.
select clave, valor from (
  select 1 o, 'peticiones de documentos de antes del 26/12' clave, count(*) valor from public.conta_crm_documento_peticion where creada_at < '2026-12-26T00:00:00+01:00'
  union all select 2, 'documentos requeridos de antes del 26/12', count(*) from public.conta_crm_documento_requerido where creado_at < '2026-12-26T00:00:00+01:00'
  union all select 3, 'documentos guardados de antes del 26/12', count(*) from public.conta_crm_archivo where creado_at < '2026-12-26T00:00:00+01:00'
) x order by o;
