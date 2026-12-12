-- scripts/conta/produccion/cuentas/crm08-equipo.sql
--
-- CRM08 · El equipo con cara (1905) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La tanda añade columnas que
-- admiten nulos a conta_crm_bitrix_usuario, una tabla, funciones y una política: no cambia ninguna fila. Los usuarios
-- copiados no sirven de medida (la copia los escribe cada 5 minutos y no llevan fecha de alta): se mide que los tipos de
-- ficha y los embudos del CRM no se mueven, en toda la base (etiquetado así, regla 9) y por cuenta. Corte fijo: lo creado
-- antes del 12/12/2026 a las 00:00 de Madrid.
select clave, valor from (
  select 0 o, 'toda la base (todas las cuentas) · tipos de ficha · embudos del CRM' clave,
         (select count(*) from public.conta_crm_objeto where creado_at < timestamptz '2026-12-12 00:00:00+01') || ' · ' ||
         (select count(*) from public.conta_crm_embudo where creado_at < timestamptz '2026-12-12 00:00:00+01') valor
  union all
  select 1, 'cuenta ' || o.account_id || ' · tipos de ficha del CRM', count(*)::text
    from public.conta_crm_objeto o where o.creado_at < timestamptz '2026-12-12 00:00:00+01' group by o.account_id
) t order by o, clave;
