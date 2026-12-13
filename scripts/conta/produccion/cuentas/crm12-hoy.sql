-- scripts/conta/produccion/cuentas/crm12-hoy.sql
--
-- CRM12 · La pantalla Hoy (0645) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La tanda añade una función que
-- solo lee: no cambia ninguna fila. Se mide que las fichas, los pasos y las tareas del CRM creados antes del corte no
-- se mueven, en toda la base (etiquetado así, regla 9) y por cuenta. Corte fijo: lo creado antes del 13/12/2026 a las
-- 00:00 de Madrid (la copia de Bitrix24 escribe fichas cada 5 minutos: las de después no sirven de medida).
select clave, valor from (
  select 0 o, 'toda la base (todas las cuentas) · fichas · pasos · tareas del CRM' clave,
         (select count(*) from public.conta_crm_registro where creado_at < timestamptz '2026-12-13 00:00:00+01') || ' · ' ||
         (select count(*) from public.conta_crm_paso where creado_at < timestamptz '2026-12-13 00:00:00+01') || ' · ' ||
         (select count(*) from public.conta_crm_tarea where creado_at < timestamptz '2026-12-13 00:00:00+01') valor
  union all
  select 1, 'cuenta ' || r.account_id || ' · fichas del CRM', count(*)::text
    from public.conta_crm_registro r where r.creado_at < timestamptz '2026-12-13 00:00:00+01' group by r.account_id
) t order by o, clave;
