-- supabase/migrations/20270101T2000_wno3xh_hoy_cartera.sql
--
-- HOY3 · LO DE CADA PERSONA, TAMBIÉN POR SU CARTERA · Julio, 01/01/2027: «por el acceso de cada usuario y las tareas y clientes asignados se le
-- manda a esa pantalla sus pendientes» y «cada usuario tiene su cartera de clientes». Lo que no tiene responsable propio y es de un cliente que
-- alguien lleva, es de quien lo lleva: en un mensaje, el responsable general; en una tarea, el de su área y, si no, el general (la regla de
-- conta_crm_responsable_de). NO REPARTE NI ESCRIBE NADA: solo dice de quién es.
--
--   conta_crm_pendientes_cartera(cuenta)   nueva, solo lee: (clase 'tarea' | 'mensaje', id, user_id).
--
-- SECURITY INVOKER: cada persona solo ve aquí las tareas, conversaciones y fichas que ya puede ver (su RLS y los límites de su acceso).
-- SOLO AÑADE. No toca conta_crm_canal_bandeja ni ninguna tabla.
-- Vuelta atrás: supabase/vuelta-atras/20270101T2000_wno3xh_hoy_cartera.down.sql
create or replace function public.conta_crm_pendientes_cartera(p_cuenta uuid)
returns table (clase text, id uuid, user_id uuid)
language sql stable security invoker set search_path = public as $$
  with sueltos as materialized (
    select 'tarea'::text as clase, t.id, coalesce(t.party_id, r.party_id) as party_id,
           case when t.area in ('fiscal', 'contable', 'laboral', 'renta') then t.area else 'general' end as area
      from public.conta_crm_tarea t
      left join public.conta_crm_registro r on r.id = t.registro_id
     where t.account_id = p_cuenta and t.responsable_id is null
       and public._conta_crm_tarea_estado(t.estado, t.hecha_at, t.archivado_at) not in ('hecha', 'cancelada')
    union all
    -- La conversación sin responsable propio ni en su ficha. La ficha tiene que verse: si no, no se sabe de qué cliente es.
    select 'mensaje'::text, c.id, r.party_id, 'general'
      from public.conta_crm_canal_conversacion c
      join public.conta_crm_registro r on r.id = c.registro_id
     where c.account_id = p_cuenta and c.responsable is null and r.responsable_id is null and c.estado <> 'cerrada'
  ), quien as materialized (
    -- Una pregunta por cliente y área, no por pendiente.
    select d.party_id, d.area, q.user_id
      from (select distinct s.party_id, s.area from sueltos s where s.party_id is not null) d
      join public.party pa on pa.id = d.party_id and pa.account_id = p_cuenta
     cross join lateral public.conta_crm_responsable_de(p_cuenta, d.party_id, d.area) q
     where q.user_id is not null
  )
  select s.clase, s.id, q.user_id from sueltos s join quien q on q.party_id = s.party_id and q.area = s.area
$$;
comment on function public.conta_crm_pendientes_cartera(uuid) is
  'HOY3 · De quién es, por su cartera, cada tarea o conversación abierta que no tiene responsable propio. Solo lee; con la RLS de quien llama.';
revoke all on function public.conta_crm_pendientes_cartera(uuid) from public, anon;
grant execute on function public.conta_crm_pendientes_cartera(uuid) to authenticated, service_role;
