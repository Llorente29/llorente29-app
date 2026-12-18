-- scripts/conta/produccion/cuentas/crm-fd16-personalizar-ficha.sql
--
-- FD16 · Personalizar la ficha (2100) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 2100 solo añade una tabla y una función nuevas: no se mueve nada que exista. Se miden, con un corte fijo (18/12/2026 a las
-- 21:00 de Madrid) y por cuenta (regla 9), las relaciones del CRM y los clientes, y los totales de toda la base.
select clave, valor from (
  select 1 o, 'cuenta ' || p.account_id || ' · clientes (party)' clave, count(*)::text valor
    from public.party p where p.created_at < timestamptz '2026-12-18 21:00:00+01' group by p.account_id
  union all
  select 2, 'cuenta ' || r.account_id || ' · relaciones del CRM', count(*)::text
    from public.conta_crm_relacion r where r.creado_at < timestamptz '2026-12-18 21:00:00+01' group by r.account_id
  union all
  select 3, 'todas las cuentas · clientes (party)', count(*)::text from public.party where created_at < timestamptz '2026-12-18 21:00:00+01'
  union all
  select 4, 'todas las cuentas · relaciones del CRM', count(*)::text from public.conta_crm_relacion where creado_at < timestamptz '2026-12-18 21:00:00+01'
) x order by o, clave;
