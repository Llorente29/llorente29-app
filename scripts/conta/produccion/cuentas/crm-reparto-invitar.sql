-- scripts/conta/produccion/cuentas/crm-reparto-invitar.sql
--
-- CRMREP B · Crear e invitar y unir (2330 y 2335) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La tanda no cambia datos al aplicarse (lo hacen los botones, cuando alguien los pulsa): no tiene que moverse nada. Por
-- cuenta (regla 9) y con un corte fijo (el 17/12/2026 a las 23:30 de Madrid): las personas del equipo del CRM unidas a
-- Bitrix24, las personas a las que se asigna en la Bandeja (conta_crm_canal_personas, que cambia en caliente: sin
-- uniones, las mismas) y las tareas abiertas con responsable; y el total de personas del CRM de toda la base, que sale
-- aunque el CRM esté vacío.
select clave, valor from (
  select 1 o, 'cuenta ' || p.account_id || ' · personas del CRM unidas a Bitrix24' clave, count(*)::text valor
    from public.conta_crm_persona p
   where p.bitrix_id is not null and p.creado_at < timestamptz '2026-12-17 23:30:00+01'
   group by p.account_id
  union all
  -- Las de la Bandeja dadas de alta antes del corte (conta_crm_canal_personas, cruzada con user_profiles.created_at).
  select 2, 'cuenta ' || a.id || ' · personas de la Bandeja',
         (select count(*) from public.conta_crm_canal_personas(a.id) x
            join public.user_profiles up on up.account_id = a.id and up.user_id = x.user_id
           where up.created_at < timestamptz '2026-12-17 23:30:00+01')::text
    -- quieta: las cuentas no se crean ni se borran mientras se ensaya la tanda; y además se cortan por su alta
    from public.accounts a
   where a.created_at < timestamptz '2026-12-17 23:30:00+01'
     and exists (select 1 from public.conta_crm_persona p where p.account_id = a.id and p.creado_at < timestamptz '2026-12-17 23:30:00+01')
  union all
  select 3, 'cuenta ' || t.account_id || ' · tareas abiertas con responsable', count(*)::text
    from public.conta_crm_tarea t
   where t.responsable_id is not null and t.hecha_at is null and t.archivado_at is null and t.creado_at < timestamptz '2026-12-17 23:30:00+01'
   group by t.account_id
  union all
  -- Total de toda la base (de todas las cuentas, a propósito): sale siempre, también con el CRM vacío (staging).
  select 4, 'todas las cuentas · personas del CRM', count(*)::text from public.conta_crm_persona where creado_at < timestamptz '2026-12-17 23:30:00+01'
) x order by o, clave;
