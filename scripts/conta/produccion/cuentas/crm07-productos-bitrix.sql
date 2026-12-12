-- scripts/conta/produccion/cuentas/crm07-productos-bitrix.sql
--
-- CRM07 · El origen del cobro en las negociaciones de Bitrix24 (1808) · LO QUE CUENTA LA TANDA, antes y después.
-- SOLO LEE. La tanda solo añade funciones: no cambia ninguna fila. Se mide que los tipos de ficha del CRM no se mueven,
-- en toda la base (etiquetado así, regla 9) y por cuenta. Corte fijo: lo creado antes del 12/12/2026 a las 00:00 de
-- Madrid. (El crudo de la copia no sirve: cada pasada le cambia la hora de lectura.)
select clave, valor from (
  select 0 o, 'toda la base (todas las cuentas) · tipos de ficha del CRM' clave,
         (select count(*) from public.conta_crm_objeto where creado_at < timestamptz '2026-12-12 00:00:00+01')::text valor
  union all
  select 1, 'cuenta ' || o.account_id || ' · tipos de ficha del CRM', count(*)::text
    from public.conta_crm_objeto o where o.creado_at < timestamptz '2026-12-12 00:00:00+01' group by o.account_id
) t order by o, clave;
