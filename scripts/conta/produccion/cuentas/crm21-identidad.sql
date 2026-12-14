-- scripts/conta/produccion/cuentas/crm21-identidad.sql
--
-- CRM21 · Identidad única (1600) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La tanda añade tablas, funciones
-- y un trabajo de pg_cron: no cambia ninguna fila. Se mide que los clientes, la unión de «Migrar Cegid» y las fichas
-- copiadas de Bitrix24 no se mueven, en toda la base (etiquetado así, regla 9) y por cuenta. Corte fijo: lo creado
-- antes del 14/12/2026 a las 15:00 de Madrid.
select clave, valor from (
  select 1 o, 'toda la base (todas las cuentas) · clientes (party) sin archivar' clave, count(*)::text valor
    from public.party where archived_at is null and created_at < timestamptz '2026-12-14 15:00:00+01'
  union all
  select 2, 'toda la base (todas las cuentas) · uniones de Migrar Cegid (conta_gestoria_cliente)', count(*)::text
    from public.conta_gestoria_cliente where created_at < timestamptz '2026-12-14 15:00:00+01'
  union all
  select 3, 'toda la base (todas las cuentas) · fichas del CRM con cliente', count(*)::text
    from public.conta_crm_registro where party_id is not null and creado_at < timestamptz '2026-12-14 15:00:00+01'
  union all
  select 4, 'cuenta ' || p.account_id || ' · clientes (party) sin archivar', count(*)::text
    from public.party p where p.archived_at is null and p.created_at < timestamptz '2026-12-14 15:00:00+01'
     and exists (select 1 from public.conta_gestoria_cliente g where g.account_id = p.account_id)
   group by p.account_id
) t order by o, clave;
