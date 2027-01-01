-- scripts/conta/produccion/cuentas/claude-project-thread-7h81uf.sql
--
-- LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 2000 no crea ni cambia ningún 130: solo prepara por dónde entran. De TABLA ENTERA, con corte fijo de fecha.
select clave, valor from (
  select 1 o, 'tabla entera · 130 y 131 hechos antes del 01/01/2027' clave, count(*)::text valor from public.conta_modelo_fraccionado where cambiado_en < timestamptz '2027-01-01 00:00:00+01'
  union all select 2, 'tabla entera · de ellos, presentados', count(*)::text from public.conta_modelo_fraccionado where estado = 'presentado' and cambiado_en < timestamptz '2027-01-01 00:00:00+01'
) t order by o, clave;
