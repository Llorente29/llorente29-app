-- scripts/conta/produccion/cuentas/crm05-copia-bitrix.sql
--
-- CRM05 · La copia de Bitrix24 (1915) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La tanda añade columnas que admiten nulos al núcleo del CRM, un disparador nuevo, tablas y funciones: no cambia
-- ninguna fila que exista (la copia nace APAGADA en todas las cuentas). Se mide que el CRM no se mueve, por cuenta
-- (regla 9), y los totales de toda la base (etiquetados así): el CRM puede estar casi vacío en producción.
-- Corte fijo: lo creado antes del 11/12/2026 a las 00:00 de Madrid.
select clave, valor from (
  select 0 o, 'toda la base (todas las cuentas) · fichas, embudos, pasos e historial del CRM' clave,
         (select count(*) from public.conta_crm_registro where creado_at < timestamptz '2026-12-11 00:00:00+01') || ' · ' ||
         (select count(*) from public.conta_crm_embudo where creado_at < timestamptz '2026-12-11 00:00:00+01') || ' · ' ||
         (select count(*) from public.conta_crm_paso where creado_at < timestamptz '2026-12-11 00:00:00+01') || ' · ' ||
         (select count(*) from public.conta_crm_actividad where at < timestamptz '2026-12-11 00:00:00+01') valor
  union all
  select 0, 'toda la base (todas las cuentas) · conexiones con un CRM', (select count(*) from public.conta_crm where created_at < timestamptz '2026-12-11 00:00:00+01')::text
  union all
  select 1 o, 'cuenta ' || r.account_id || ' · fichas del CRM' clave, count(*)::text valor
    from public.conta_crm_registro r where r.creado_at < timestamptz '2026-12-11 00:00:00+01' group by r.account_id
  union all
  select 2, 'cuenta ' || e.account_id || ' · embudos del CRM', count(*)::text
    from public.conta_crm_embudo e where e.creado_at < timestamptz '2026-12-11 00:00:00+01' group by e.account_id
) t order by o, clave;
