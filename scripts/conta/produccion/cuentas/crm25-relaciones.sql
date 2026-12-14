-- scripts/conta/produccion/cuentas/crm25-relaciones.sql
--
-- CRM25 · Relaciones y bandeja de duplicados (2135 + 2136) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 2135
-- no cambia ninguna fila; la 2136 cambia el motor, que corre después (pg_cron, cada 10 minutos), no al aplicar. Se mide
-- que los clientes, las uniones con Bitrix24 y las propuestas no se mueven al aplicar, en toda la base (etiquetado así,
-- regla 9) y por cuenta. Corte fijo: lo creado antes del 14/12/2026 a las 22:30 de Madrid.
select clave, valor from (
  select 1 o, 'toda la base (todas las cuentas) · clientes (party) sin archivar' clave, count(*)::text valor
    from public.party where archived_at is null and created_at < timestamptz '2026-12-14 22:30:00+01'
  union all
  select 2, 'toda la base (todas las cuentas) · juntas de fichas sin deshacer (conta_cliente_union)', count(*)::text
    from public.conta_cliente_union where deshecho_at is null
  union all
  select 3, 'cuenta ' || f.account_id || ' · fichas de Bitrix24 unidas a un cliente', count(*)::text
    from public.conta_crm_fuente f where f.party_id is not null and f.visto_at < timestamptz '2026-12-14 22:30:00+01'
   group by f.account_id
  union all
  select 4, 'cuenta ' || f.account_id || ' · fichas de Bitrix24 que cuelgan de una ficha archivada', count(*)::text
    from public.conta_crm_fuente f join public.party p on p.id = f.party_id where p.archived_at is not null
   group by f.account_id
  union all
  select 5, 'cuenta ' || d.account_id || ' · propuestas de duplicado abiertas (' || d.clase || ')', count(*)::text
    from public.conta_crm_duplicado d where d.estado = 'abierta' and d.ya_no_at is null
   group by d.account_id, d.clase
) t order by o, clave;
