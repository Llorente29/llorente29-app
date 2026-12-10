-- scripts/conta/produccion/cuentas/r02-renta-tablas.sql
--
-- R02 · Las tablas de Renta (2150) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La tanda solo añade tablas y funciones conta_renta_* nuevas: no cambia ninguna fila que exista. Se mide que lo de al
-- lado no se mueve: por cuenta (regla 9), las fichas del CRM (de donde cuelga cada declaración) y los clientes del
-- despacho (party).
-- Corte fijo: lo creado antes del 10/12/2026 a las 00:00 de Madrid.
select clave, valor from (
  select 1 o, 'cuenta ' || r.account_id || ' · fichas del CRM' clave, count(*)::text valor
    from public.conta_crm_registro r where r.creado_at < timestamptz '2026-12-10 00:00:00+01' group by r.account_id
  union all
  select 2, 'cuenta ' || p.account_id || ' · fichas de cliente (party)', count(*)::text
    from public.party p where p.created_at < timestamptz '2026-12-10 00:00:00+01' group by p.account_id
) t order by o, clave;
