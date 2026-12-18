-- scripts/conta/produccion/cuentas/crm-fd15-renta-certificados.sql
--
-- FD15 · Renta en la ficha (2000) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 2000 solo añade una función de lectura: no se mueve nada. Se miden, con un corte fijo (18/12/2026 a las 12:00 de
-- Madrid) y por cuenta (regla 9), las declaraciones de renta y las relaciones del CRM, y los totales de toda la base.
select clave, valor from (
  select 1 o, 'cuenta ' || d.account_id || ' · declaraciones de renta' clave, count(*)::text valor
    from public.conta_renta_declaracion d where d.creado_at < timestamptz '2026-12-18 12:00:00+01' group by d.account_id
  union all
  select 2, 'cuenta ' || r.account_id || ' · relaciones del CRM', count(*)::text
    from public.conta_crm_relacion r where r.creado_at < timestamptz '2026-12-18 12:00:00+01' group by r.account_id
  union all
  select 3, 'todas las cuentas · declaraciones de renta', count(*)::text from public.conta_renta_declaracion where creado_at < timestamptz '2026-12-18 12:00:00+01'
  union all
  select 4, 'todas las cuentas · relaciones del CRM', count(*)::text from public.conta_crm_relacion where creado_at < timestamptz '2026-12-18 12:00:00+01'
) x order by o, clave;
