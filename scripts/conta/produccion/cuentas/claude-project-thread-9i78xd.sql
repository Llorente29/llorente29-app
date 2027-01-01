-- scripts/conta/produccion/cuentas/claude-project-thread-9i78xd.sql
--
-- LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 1830 no crea ni cambia ningún 130, 131 ni declaración: solo prepara cómo se mandan. De TABLA ENTERA, con corte fijo de fecha.
select clave, valor from (
  select 1 o, 'tabla entera · 130 y 131 hechos antes del 01/01/2027' clave, count(*)::text valor from public.conta_modelo_fraccionado where cambiado_en < timestamptz '2027-01-01 00:00:00+01'
  union all select 2, 'tabla entera · de ellos, presentados', count(*)::text from public.conta_modelo_fraccionado where estado = 'presentado' and cambiado_en < timestamptz '2027-01-01 00:00:00+01'
  union all select 3, 'tabla entera · declaraciones creadas antes del 01/01/2027', count(*)::text from public.tax_return where created_at < timestamptz '2027-01-01 00:00:00+01'
) t order by o, clave;
