-- scripts/conta/produccion/cuentas/claude-project-thread-n67nbz.sql
--
-- IAN1 · El conector de la IA (0030) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 0030 solo añade tablas y funciones nuevas: no se mueve nada que exista. Se miden, con un corte fijo (22/12/2026 a las
-- 00:30 de Madrid) y por cuenta (regla 9), los clientes y sus notas del CRM, y los totales de toda la base.
select clave, valor from (
  select 1 o, 'cuenta ' || p.account_id || ' · clientes (party)' clave, count(*)::text valor
    from public.party p where p.created_at < timestamptz '2026-12-22 00:30:00+01' group by p.account_id
  union all
  select 2, 'cuenta ' || n.account_id || ' · notas de la ficha', count(*)::text
    from public.conta_crm_cliente_nota n where n.creado_at < timestamptz '2026-12-22 00:30:00+01' group by n.account_id
  union all
  select 3, 'todas las cuentas · clientes (party)', count(*)::text from public.party where created_at < timestamptz '2026-12-22 00:30:00+01'
  union all
  select 4, 'todas las cuentas · notas de la ficha', count(*)::text from public.conta_crm_cliente_nota where creado_at < timestamptz '2026-12-22 00:30:00+01'
) x order by o, clave;
