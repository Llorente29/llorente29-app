-- scripts/conta/produccion/cuentas/crm28-ficha-secciones.sql
--
-- CRM28 · Ficha de gestoría F2 (secciones de los campos) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 1100 añade una
-- columna nula, un catálogo, una tabla de apuntes y funciones, y cambia dos funciones sin tocar ninguna fila: se mide que los
-- clientes, los tipos de ficha, sus campos y los valores guardados no se mueven, en toda la base y por cuenta (regla 9).
-- Corte fijo: lo creado antes del 17/12/2026 a las 00:00 de Madrid.
select clave, valor from (
  select 1 o, 'toda la base (todas las cuentas) · clientes (party) sin archivar' clave, count(*)::text valor
    from public.party where archived_at is null and created_at < timestamptz '2026-12-17 00:00:00+01'
  union all
  select 2, 'cuenta ' || o.account_id || ' · tipos de ficha del CRM (conta_crm_objeto)', count(*)::text
    from public.conta_crm_objeto o where o.creado_at < timestamptz '2026-12-17 00:00:00+01'
   group by o.account_id
  union all
  select 3, 'cuenta ' || a.account_id || ' · campos de los tipos de ficha (conta_crm_atributo)', count(*)::text
    from public.conta_crm_atributo a where a.creado_at < timestamptz '2026-12-17 00:00:00+01'
   group by a.account_id
  union all
  select 4, 'cuenta ' || d.account_id || ' · clientes con valores en campos propios (conta_crm_cliente_dato)', count(*)::text
    from public.conta_crm_cliente_dato d group by d.account_id
) t order by o, clave;
