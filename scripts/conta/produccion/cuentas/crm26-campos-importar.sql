-- scripts/conta/produccion/cuentas/crm26-campos-importar.sql
--
-- CRM26 · Campos del cliente por sector e importar (1400) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 1400
-- solo añade tablas y funciones (y las filas de su catálogo nuevo): no cambia ninguna fila que exista. Se mide que los
-- clientes y los tipos de ficha del CRM no se mueven al aplicar, en toda la base (etiquetado así, regla 9) y por cuenta.
-- Corte fijo: lo creado antes del 15/12/2026 a las 15:00 de Madrid.
select clave, valor from (
  select 1 o, 'toda la base (todas las cuentas) · clientes (party) sin archivar' clave, count(*)::text valor
    from public.party where archived_at is null and created_at < timestamptz '2026-12-15 15:00:00+01'
  union all
  select 2, 'cuenta ' || o.account_id || ' · tipos de ficha del CRM (conta_crm_objeto)', count(*)::text
    from public.conta_crm_objeto o where o.creado_at < timestamptz '2026-12-15 15:00:00+01'
   group by o.account_id
  union all
  select 3, 'cuenta ' || a.account_id || ' · campos de los tipos de ficha (conta_crm_atributo)', count(*)::text
    from public.conta_crm_atributo a where a.creado_at < timestamptz '2026-12-15 15:00:00+01'
   group by a.account_id
) t order by o, clave;
