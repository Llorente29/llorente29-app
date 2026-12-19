-- scripts/conta/produccion/cuentas/crm-org-2-mercantil-y-aceptar.sql
--
-- CRMORG2 · Organigrama PR 2 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE, con un corte fijo (19/12/2026 a las 18:30 de Madrid).
-- La tanda cambia dos check, tres funciones y la columna descartada_por de las descartadas; no añade ni quita ninguna fila ni
-- cambia ningún estado. Por cuenta (regla 9): los mismos números antes y después, por estado.
select clave, valor from (
  select 1 o, 'cuenta ' || r.account_id || ' · responsables · ' || r.estado clave, count(*)::text valor
    from public.conta_crm_cliente_responsable r where r.creado_at < timestamptz '2026-12-19 18:30:00+01' group by r.account_id, r.estado
  union all
  select 2, 'cuenta ' || m.account_id || ' · mapa de campos de Bitrix24 · ' || m.estado, count(*)::text
    from public.conta_crm_bitrix_campo_area m where m.cambiado_at < timestamptz '2026-12-19 18:30:00+01' group by m.account_id, m.estado
  union all
  select 3, 'cuenta ' || p.account_id || ' · personas', count(*)::text
    from public.conta_crm_persona p where p.creado_at < timestamptz '2026-12-19 18:30:00+01' group by p.account_id
) x order by o, clave;
