-- scripts/conta/produccion/cuentas/crm-org-5b-repetidos.sql
--
-- CRMORG5 B · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE, con un corte fijo (19/12/2026 a las 22:30 de Madrid).
-- La tanda solo añade y cambia funciones: no añade, quita ni cambia ninguna fila. Por cuenta (regla 9).
-- Las tres primeras filas, sin agrupar, salen siempre (también con 0).
select clave, valor from (
  select 0 o, 'total · personas' clave, count(*)::text valor from public.conta_crm_persona p where p.creado_at < timestamptz '2026-12-19 22:30:00+01'
  union all
  select 0, 'total · personas de baja', count(*)::text from public.conta_crm_persona p where p.baja_at is not null and p.creado_at < timestamptz '2026-12-19 22:30:00+01'
  union all
  select 0, 'total · usuarios unidos', count(*)::text from public.conta_crm_usuario_unido x where x.unido_at < timestamptz '2026-12-19 22:30:00+01'
  union all
  select 1, 'cuenta ' || p.account_id || ' · personas', count(*)::text
    from public.conta_crm_persona p where p.creado_at < timestamptz '2026-12-19 22:30:00+01' group by p.account_id
  union all
  select 2, 'cuenta ' || p.account_id || ' · personas de baja', count(*)::text
    from public.conta_crm_persona p where p.baja_at is not null and p.creado_at < timestamptz '2026-12-19 22:30:00+01' group by p.account_id
) x order by o, clave;
