-- scripts/conta/produccion/cuentas/crm-ficha-v4-completa.sql
--
-- Ficha v4 · PR 2 (1500) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1500 no cambia datos al aplicarse: no tiene que moverse nada. Por cuenta (regla 9) y con un corte fijo (el 19/12/2026
-- a las 15:00 de Madrid): los descartes de avisos de la ficha (FD9, que la 1500 lee y no toca) y las tareas abiertas en
-- pausa por impago; y el total de clientes de toda la base, que sale aunque el CRM esté vacío. Lo pospuesto (la tabla
-- nueva) se cuenta si existe: antes no está, y después debe salir 0.
select clave, valor from (
  select 1 o, 'cuenta ' || d.account_id || ' · descartes de avisos de la ficha' clave, count(*)::text valor
    from public.conta_crm_ficha_aviso_descarte d where d.at < timestamptz '2026-12-19 15:00:00+01'
   group by d.account_id
  union all
  select 2, 'cuenta ' || t.account_id || ' · tareas abiertas en pausa por impago', count(*)::text
    from public.conta_crm_tarea t
   where t.pausa_suspension_id is not null and t.hecha_at is null and t.archivado_at is null and t.creado_at < timestamptz '2026-12-19 15:00:00+01'
   group by t.account_id
  union all
  select 3, 'todas las cuentas · clientes (party)', count(*)::text from public.party where created_at < timestamptz '2026-12-19 15:00:00+01'
  union all
  select 4, 'todas las cuentas · avisos pospuestos (tabla nueva)',
         coalesce((xpath('/row/n/text()', query_to_xml('select count(*) n from public.conta_crm_ficha_aviso_pospuesto', false, true, '')))[1]::text, '0')
   where to_regclass('public.conta_crm_ficha_aviso_pospuesto') is not null
) x order by o, clave;
