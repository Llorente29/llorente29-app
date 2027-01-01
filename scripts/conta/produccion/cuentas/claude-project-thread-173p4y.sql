-- scripts/conta/produccion/cuentas/claude-project-thread-173p4y.sql
--
-- LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 1700 solo cambia qué cuentas se admiten: no aparece ni desaparece ningún certificado. De TABLA ENTERA, con corte fijo de fecha.
select clave, valor from (
  select 1 o, 'tabla entera · certificados subidos antes del 01/01/2027' clave, count(*)::text valor from public.tax_certificate where uploaded_at < timestamptz '2027-01-01 00:00:00+01'
  union all select 2, 'tabla entera · permisos sobre ellos', count(*)::text from public.tax_certificate_grant g join public.tax_certificate t on t.id = g.certificate_id where t.uploaded_at < timestamptz '2027-01-01 00:00:00+01'
) t order by o, clave;
