-- scripts/conta/produccion/cuentas/e7a2-seleccion-por-despacho.sql
--
-- E7a2 · Selección de empresa por despacho · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1610 solo añade y reemplaza funciones: no cambia ninguna fila. Se mide que las tablas que leen no se mueven.
-- Corte fijo: lo creado antes del 08/12/2026 a las 00:00 de Madrid (una empresa o una fila nueva no entra en la medida).
select clave, valor from (
  select 1 o, 'todas · cuentas' clave, count(*)::text valor from public.accounts where created_at < timestamptz '2026-12-08 00:00:00+01'
  union all
  select 2, 'despachos · cuántos', count(*)::text from public.accounts
   where tax_advisor_since is not null and deleted_at is null and created_at < timestamptz '2026-12-08 00:00:00+01'
  union all
  -- quieta: conta_despacho_empresa solo la escriben las funciones de la pantalla (responsable, enlazar) y la E7a; ninguna
  -- borra filas: se cuentan las filas por despacho, creadas antes del corte.
  select 3, 'empresas del despacho · filas, por despacho',
         coalesce((select string_agg(x, ' ; ' order by x) from (
           select d.account_id || ': ' || count(*) x from public.conta_despacho_empresa d
            where d.creado_en < timestamptz '2026-12-08 00:00:00+01' group by d.account_id) s), 'ninguna')
) t order by o, clave;
