-- scripts/conta/produccion/cuentas/e7b-lista-erp10.sql
--
-- E7b · La lista de ERP10 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 0900 añade columnas, una tabla, una función y una fila al catálogo de conectores; la 0901 reemplaza una función. No
-- cambian ninguna fila que exista: se mide que las filas de antes no se mueven.
-- Corte fijo: lo creado antes del 09/12/2026 a las 00:00 de Madrid.
select clave, valor from (
  select 1 o, 'despachos · cuántos' clave, count(*)::text valor from public.accounts
   where tax_advisor_since is not null and deleted_at is null and created_at < timestamptz '2026-12-09 00:00:00+01'
  union all
  -- quieta: nadie borra filas de conta_despacho_empresa; se cuentan las de antes del corte, por despacho y origen.
  select 2, 'empresas del despacho · filas, por despacho y origen',
         coalesce((select string_agg(x, ' ; ' order by x) from (
           select d.account_id || ' ' || d.origen || ': ' || count(*) x from public.conta_despacho_empresa d
            where d.creado_en < timestamptz '2026-12-09 00:00:00+01' group by d.account_id, d.origen) s), 'ninguna')
  union all
  -- quieta: los conectores de antes (la 0900 añade uno nuevo, que no cuenta: otro código).
  select 3, 'conectores · los de antes', count(*)::text from public.connector where code <> 'erp10_empresas'
) t order by o, clave;
