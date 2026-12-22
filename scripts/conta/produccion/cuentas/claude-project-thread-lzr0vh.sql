-- scripts/conta/produccion/cuentas/claude-project-thread-lzr0vh.sql
--
-- Permisos · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE: números y nombres de tablas. La tanda pone el cron; las
-- políticas las pone el cron después, así que «sin su límite» baja a 0 en los minutos siguientes, no en la tanda.
select clave, valor from (
  select 1 o, 'tablas propias de Sumied' clave, count(*)::text valor from public.conta_acceso_recurso r where r.tipo = 'tabla' and r.propia
    -- quieta: solo la escribe _acc_clasificar, dentro de una tanda, y las tandas van de una en una
  union all select 2, 'tablas con su límite (acc_limite)', count(*)::text from pg_policies where schemaname = 'public' and policyname = 'acc_limite'
  union all select 3, 'tablas sin su límite', count(*)::text || coalesce(' · ' || left(string_agg(r.recurso, ' ' order by r.recurso), 1500), '')
    from public.conta_acceso_recurso r where r.tipo = 'tabla' and r.propia and to_regclass('public.' || quote_ident(r.recurso)) is not null
     and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = r.recurso and p.policyname = 'acc_limite')
    -- quieta: solo la escribe _acc_clasificar, dentro de una tanda, y las tandas van de una en una
  union all select 4, 'personas con un perfil con límites', count(*)::text from public.conta_acceso where perfil <> 'administrador' and cambiado_at < timestamptz '2026-12-22 21:00:00+01'
  union all select 5, 'cron conta-acceso-politicas', count(*)::text from cron.job where jobname = 'conta-acceso-politicas'
) x order by o;
