-- scripts/conta/produccion/cuentas/claude-project-thread-lzr0vh.sql
--
-- Permisos · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE: números. La tanda pone el cron; las
-- políticas las pone el cron después, así que «sin su límite» baja a 0 en los minutos siguientes, no en la tanda.
select clave, valor from (
  with falta as (
    select r.recurso, r.origen, c.oid, c.relkind in ('r', 'p') and c.relrowsecurity and not c.relispartition as se_puede
      from public.conta_acceso_recurso r join pg_class c on c.oid = to_regclass('public.' || quote_ident(r.recurso))
      -- quieta: solo la escribe _acc_clasificar, dentro de una tanda, y las tandas van de una en una
     where r.tipo = 'tabla' and r.propia
       and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = r.recurso and p.policyname = 'acc_limite'))
  select 1 o, 'tablas propias de Sumied' clave, count(*)::text valor from public.conta_acceso_recurso r where r.tipo = 'tabla' and r.propia
    -- quieta: solo la escribe _acc_clasificar, dentro de una tanda, y las tandas van de una en una
  union all select 2, 'tablas con su límite (acc_limite)', count(*)::text from pg_policies where schemaname = 'public' and policyname = 'acc_limite'
  union all select 3, 'tablas sin su límite', count(*)::text from falta
  union all select 4, 'personas con un perfil con límites', count(*)::text from public.conta_acceso where perfil <> 'administrador' and cambiado_at < timestamptz '2026-12-22 21:00:00+01'
  union all select 5, 'cron conta-acceso-politicas', count(*)::text from cron.job where jobname = 'conta-acceso-politicas'
  union all select 6, 'sin su límite y que el cron NO puede poner (sin RLS, vista o partición)', count(*)::text from falta where not se_puede
  union all select 7, 'sin su límite, del CRM', count(*)::text from falta where recurso like 'conta\_crm\_%'
  union all select 8, 'sin su límite, de lo laboral', count(*)::text from falta where recurso like 'lab\_%'
  union all select 9, 'sin su límite, apuntadas a mano', count(*)::text from falta where origen = 'mano'
  union all select 10, 'tablas creadas después de la más nueva sin su límite', count(*)::text from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and c.oid > (select max(oid) from falta)
) x order by o;
