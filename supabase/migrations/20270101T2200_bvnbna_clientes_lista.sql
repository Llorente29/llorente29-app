-- supabase/migrations/20270101T2200_bvnbna_clientes_lista.sql
--
-- CLI27 · LA LISTA DE «CLIENTES» COMO TABLA DE CRM · Julio, 01/01/2027, al aprobar la imagen nueva («Sí, así»): cada cliente, en una línea, con
-- quién lo lleva, quién le cobra, sus tareas abiertas, su situación en Bitrix24 y su último pago.
--
--   conta_crm_clientes_lista(cuenta)   nueva, solo lee, en un solo JSON (la API corta las listas en 1.000):
--     { cobradoras: [<empresa>], clientes: { <cliente>: { cobra: [<empresa>], contable, tareas, situacion, ultimo_mes, ultimo_cent } } }
--
-- «cobra» es la misma cuenta que decide «activo» (el CTE «cobra» de conta_crm_identidad_calcular). «Debe» NO sale de aquí: sale de
-- conta_impagados y del motor de impagados, como «Te deben» en Recibos y deudas (un solo sitio, regla 9); «cobradoras» dice a qué empresas preguntar.
-- SECURITY INVOKER: cada tabla con su RLS, así que nadie ve aquí nada que no vea ya en otra pantalla. A quien no ve los cobros le llega
-- «cobradoras» vacía y la pantalla no le dice ni quién cobra ni qué se debe.
-- SOLO AÑADE. Vuelta atrás: supabase/vuelta-atras/20270101T2200_bvnbna_clientes_lista.down.sql
create or replace function public.conta_crm_clientes_lista(p_cuenta uuid)
returns jsonb
language sql stable security invoker set search_path = public as $$
  with hoy as (
    select (now() at time zone 'Europe/Madrid')::date as d, date_trunc('month', now() at time zone 'Europe/Madrid')::date as mes
  ), cuota as materialized (
    select l.company_id, l.suscripcion_gc_id as gc_id, l.party_id
      from public.conta_linea l, hoy
     where l.account_id = p_cuenta and l.party_id is not null and l.suscripcion_gc_id is not null
       and (l.hasta is null or l.hasta >= hoy.mes) and (l.baja_el is null or l.baja_el >= hoy.mes)
  ), cobra as (
    select coalesce(q.party_id, k.party_id) as party_id, jsonb_agg(distinct s.company_id) as empresas
      from public.conta_gc_suscripcion s
      join public.conta_gc_cliente k on k.company_id = s.company_id and k.gc_id = s.gc_cliente_id and k.account_id = p_cuenta
      left join cuota q on q.company_id = s.company_id and q.gc_id = s.gc_id
     where s.account_id = p_cuenta and k.mandatos_vivos > 0 and (s.estado = 'active' or (s.estado = 'paused' and q.gc_id is not null))
     group by 1
  ), contable as (
    select distinct on (r.party_id) r.party_id, r.user_id
      from public.conta_crm_cliente_responsable r
     where r.account_id = p_cuenta and r.area = 'contable' and r.estado = 'vigente' and r.hasta_at is null
     order by r.party_id, r.desde_at desc
  ), tareas as (
    select t.party_id, count(*) as n
      from public.conta_crm_tarea t
     where t.account_id = p_cuenta and t.party_id is not null and t.padre_id is null and t.archivado_at is null and t.hecha_at is null
     group by 1
  ), pago as (
    select distinct on (r.party_id) r.party_id, r.mes, sum(r.cobrado_cent) over (partition by r.party_id, r.mes) as cent
      from public.conta_recibo_control r, hoy
     where r.account_id = p_cuenta and r.cobrado_cent > 0 and r.estado <> 'anulado' and r.mes <= to_char(hoy.d, 'YYYY-MM')
     order by r.party_id, r.mes desc
  )
  select jsonb_build_object(
    'cobradoras', (select coalesce(jsonb_agg(distinct s.company_id), '[]'::jsonb) from public.conta_gc_suscripcion s where s.account_id = p_cuenta),
    'clientes', coalesce(jsonb_object_agg(e.party_id, jsonb_build_object(
      'cobra', coalesce(c.empresas, '[]'::jsonb), 'contable', r.user_id, 'tareas', coalesce(t.n, 0), 'situacion', g.situacion,
      'ultimo_mes', p.mes, 'ultimo_cent', p.cent)), '{}'::jsonb))
    from public.conta_crm_cliente_estado e
    left join cobra c on c.party_id = e.party_id
    left join contable r on r.party_id = e.party_id
    left join tareas t on t.party_id = e.party_id
    left join public.conta_gestoria_cliente g on g.party_id = e.party_id and g.account_id = p_cuenta
    left join pago p on p.party_id = e.party_id
   where e.account_id = p_cuenta
$$;
comment on function public.conta_crm_clientes_lista(uuid) is
  'CLI27 · Lo que la lista de Clientes enseña de cada uno: quién le cobra, quién lo lleva, sus tareas abiertas, su situación y su último pago. Solo lee, con la RLS de quien llama.';
revoke all on function public.conta_crm_clientes_lista(uuid) from public, anon;
grant execute on function public.conta_crm_clientes_lista(uuid) to authenticated, service_role;
