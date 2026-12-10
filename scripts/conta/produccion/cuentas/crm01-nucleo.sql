-- scripts/conta/produccion/cuentas/crm01-nucleo.sql
--
-- CRM01 · El núcleo del CRM (1830 y 1832) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La tanda solo añade tablas y funciones conta_crm_* nuevas: no cambia ninguna fila que exista. Se mide que lo de al
-- lado no se mueve: por cuenta (regla 9), las conexiones con un CRM externo (conta_crm) y los clientes del despacho
-- (party).
-- Corte fijo: lo creado antes del 10/12/2026 a las 00:00 de Madrid.
select clave, valor from (
  select 1 o, 'cuenta ' || c.account_id || ' · conexiones con un CRM externo' clave, count(*)::text valor
    from public.conta_crm c where c.created_at < timestamptz '2026-12-10 00:00:00+01' group by c.account_id
  union all
  select 2, 'cuenta ' || p.account_id || ' · fichas de cliente (party)', count(*)::text
    from public.party p where p.created_at < timestamptz '2026-12-10 00:00:00+01' group by p.account_id

) t order by o, clave;
