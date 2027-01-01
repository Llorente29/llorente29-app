-- scripts/conta/produccion/cuentas/claude-project-thread-173p4y.sql
--
-- LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 1600 solo añade dos funciones: no aparece ni desaparece ninguna declaración. De TABLA ENTERA, con corte fijo de fecha.
select clave, valor from (
  select 1 o, 'tabla entera · declaraciones del 111 y del 115 creadas antes del 01/01/2027' clave, count(*)::text valor from public.tax_return where form_code in ('111', '115') and created_at < timestamptz '2027-01-01 00:00:00+01'
  union all select 2, 'tabla entera · sus casillas', count(*)::text from public.tax_return_box b join public.tax_return t on t.id = b.tax_return_id where t.form_code in ('111', '115') and t.created_at < timestamptz '2027-01-01 00:00:00+01'
) t order by o, clave;
