-- scripts/conta/produccion/cuentas/crm25-relaciones.sql
--
-- CRM25 · Relaciones y bandeja de duplicados (2135 + 2136) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 2135
-- no cambia ninguna fila; la 2136 cambia el motor, que corre después (pg_cron, cada 10 minutos), no al aplicar. Se mide
-- que los clientes, las juntas y las uniones con Bitrix24 no se mueven al aplicar (las propuestas y las fichas de una archivada las cambia el motor después, no la tanda: no se cuentan aquí), en toda la base (etiquetado así,
-- regla 9) y por cuenta. Corte fijo: lo creado antes del 14/12/2026 a las 22:30 de Madrid.
select clave, valor from (
  select 1 o, 'toda la base (todas las cuentas) · clientes (party) sin archivar' clave, count(*)::text valor
    from public.party where archived_at is null and created_at < timestamptz '2026-12-14 22:30:00+01'
  union all
  select 2, 'toda la base (todas las cuentas) · juntas de fichas hechas (conta_cliente_union)', count(*)::text
    from public.conta_cliente_union where hecho_at < timestamptz '2026-12-14 22:30:00+01'
  union all
  select 3, 'cuenta ' || f.account_id || ' · fichas de Bitrix24 unidas a un cliente', count(*)::text
    from public.conta_crm_fuente f where f.party_id is not null and f.visto_at < timestamptz '2026-12-14 22:30:00+01'
   group by f.account_id
) t order by o, clave;
