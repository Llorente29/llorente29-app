-- scripts/conta/produccion/cuentas/crm24-ficha-escribir.sql
--
-- CRM24 · Escribir en la ficha (2012) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La tanda añade una tabla,
-- una columna que admite nulos y funciones: no cambia ninguna fila. Se mide que los clientes, las tareas y las uniones
-- con Bitrix24 no se mueven, en toda la base (etiquetado así, regla 9) y por cuenta. Corte fijo: lo creado antes del
-- 14/12/2026 a las 20:00 de Madrid.
select clave, valor from (
  select 1 o, 'toda la base (todas las cuentas) · clientes (party) sin archivar' clave, count(*)::text valor
    from public.party where archived_at is null and created_at < timestamptz '2026-12-14 20:00:00+01'
  union all
  select 2, 'toda la base (todas las cuentas) · tareas del CRM', count(*)::text
    from public.conta_crm_tarea where creado_at < timestamptz '2026-12-14 20:00:00+01'
  union all
  select 3, 'toda la base (todas las cuentas) · fichas de Bitrix24 unidas a un cliente', count(*)::text
    from public.conta_crm_fuente where party_id is not null and visto_at < timestamptz '2026-12-14 20:00:00+01'
  union all
  select 4, 'cuenta ' || f.account_id || ' · fichas de Bitrix24 unidas a un cliente', count(*)::text
    from public.conta_crm_fuente f where f.party_id is not null and f.visto_at < timestamptz '2026-12-14 20:00:00+01'
   group by f.account_id
) t order by o, clave;
