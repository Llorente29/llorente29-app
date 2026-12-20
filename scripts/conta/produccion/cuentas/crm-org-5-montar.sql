-- scripts/conta/produccion/cuentas/crm-org-5-montar.sql
--
-- CRMORG5 · Organigrama PR 5 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE, con un corte fijo (19/12/2026 a las 21:30 de Madrid).
-- La tanda solo añade una tabla vacía y funciones: no añade, quita ni cambia ninguna fila. Por cuenta (regla 9): los mismos números antes y después.
-- Las tres primeras filas, sin agrupar, salen siempre (también con 0).
select clave, valor from (
  select 0 o, 'total · personas' clave, count(*)::text valor from public.conta_crm_persona p where p.creado_at < timestamptz '2026-12-19 21:30:00+01'
  union all
  select 0, 'total · personas en áreas', count(*)::text from public.conta_crm_persona_area pa where pa.cambiado_at < timestamptz '2026-12-19 21:30:00+01'
  union all
  select 0, 'total · equipos', count(*)::text from public.conta_crm_departamento d where d.creado_at < timestamptz '2026-12-19 21:30:00+01'
  union all
  select 1, 'cuenta ' || p.account_id || ' · personas', count(*)::text
    from public.conta_crm_persona p where p.creado_at < timestamptz '2026-12-19 21:30:00+01' group by p.account_id
  union all
  select 2, 'cuenta ' || pa.account_id || ' · personas en áreas · ' || pa.area, count(*)::text
    from public.conta_crm_persona_area pa where pa.cambiado_at < timestamptz '2026-12-19 21:30:00+01' group by pa.account_id, pa.area
  union all
  select 3, 'cuenta ' || d.account_id || ' · equipos', count(*)::text
    from public.conta_crm_departamento d where d.creado_at < timestamptz '2026-12-19 21:30:00+01' group by d.account_id
) x order by o, clave;
