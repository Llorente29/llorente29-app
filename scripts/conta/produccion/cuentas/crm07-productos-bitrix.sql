-- scripts/conta/produccion/cuentas/crm07-productos-bitrix.sql
--
-- CRM07 · El origen del cobro en las negociaciones de Bitrix24 (1808) · LO QUE CUENTA LA TANDA, antes y después.
-- SOLO LEE. La tanda solo añade funciones: no cambia ninguna fila. Se mide que el crudo de la copia no se mueve, en
-- toda la base (etiquetado así, regla 9) y por cuenta. Corte fijo: lo leído antes del 12/12/2026 a las 00:00 de Madrid.
select clave, valor from (
  select 0 o, 'toda la base (todas las cuentas) · filas del crudo de Bitrix24' clave,
         (select count(*) from public.conta_crm_bitrix_crudo where leido_at < timestamptz '2026-12-12 00:00:00+01')::text valor
  union all
  select 1, 'cuenta ' || c.account_id || ' · filas del crudo de Bitrix24', count(*)::text
    from public.conta_crm_bitrix_crudo c where c.leido_at < timestamptz '2026-12-12 00:00:00+01' group by c.account_id
) t order by o, clave;
