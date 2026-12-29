-- scripts/conta/produccion/cuentas/chg1-grupos-del-equipo.sql
--
-- CHG1 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE y solo saca números (el repositorio es público). Asesoría QBO; en staging, 0.
-- Las 01 a 03 acaban en 1; las 04 a 06, en al menos la 07 (la gente que tiene que estar). Las 08 y 09 no se mueven: la 08 es quién
-- del equipo no podrá entrar porque no tiene usuario activo.
-- quieta: solo cambia si alguien crea un grupo o da de alta a una persona a mano entre medias.
with k as (select 'f4e8032d-510a-4e57-914c-4b67732d8655'::uuid as cuenta),
aj as (select a.chat_id, a.canal_cobros from public.conta_recobro_suspension_ajuste a, k where a.account_id = k.cuenta),
g as (select c.id, case when c.id in (select chat_id from aj where chat_id is not null) then 'cobros' else lower(btrim(c.nombre)) end n
        from public.conta_crm_chat c, k where c.account_id = k.cuenta and c.tipo = 'grupo' and c.archivado_at is null),
gente as (select g.n, count(distinct m.user_id) q from g join public.conta_crm_chat_miembro m on m.chat_id = g.id group by g.n),
pe as (select p.*, exists (select 1 from public.user_profiles up where up.account_id = p.account_id and up.user_id = p.user_id and up.active) as entra
         from public.conta_crm_persona p, k where p.account_id = k.cuenta and p.baja_at is null)
select '01 grupos «Resumen diario»' as clave, count(*)::text as valor from g where n = 'resumen diario'
union all select '02 grupos «General»', count(*)::text from g where n = 'general'
union all select '03 grupos «Cobros»', count(*)::text from g where n = 'cobros'
union all select '04 gente en «Resumen diario»', coalesce((select q from gente where n = 'resumen diario'), 0)::text
union all select '05 gente en «General»', coalesce((select q from gente where n = 'general'), 0)::text
union all select '06 gente en «Cobros»', coalesce((select q from gente where n = 'cobros'), 0)::text
union all select '07 gente que tiene que estar',
  -- quieta: solo la mueve dar de alta o de baja a alguien del equipo a mano
  count(distinct up.user_id)::text from public.user_profiles up, k
  where up.account_id = k.cuenta and up.active
    and not exists (select 1 from public.conta_crm_persona b where b.account_id = k.cuenta and b.user_id = up.user_id and b.baja_at is not null)
    and (up.role = 'admin' or exists (select 1 from pe where pe.user_id = up.user_id))
union all select '08 del equipo, sin usuario activo en Sumied', count(*)::text from pe where not entra
union all select '09 empresas con los avisos en «Cobros» apagados', count(*)::text from aj where not canal_cobros
 order by 1;
