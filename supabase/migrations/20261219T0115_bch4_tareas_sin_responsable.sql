-- supabase/migrations/20261219T0115_bch4_tareas_sin_responsable.sql
--
-- BCH · Las tareas AUTOMÁTICAS ya creadas que siguen abiertas y sin responsable: se reparten con el respaldo entero de la
-- 0100 (_conta_crm_bch_responsable: el del cliente, la persona de la conversación, el de la regla del buzón por el que
-- entró), y las que no tienen a nadie pasan a la cola de la bandeja (cola = 'bandeja', vista en Tareas). CAMBIA DATOS
-- (pide «autorizo»).
--   · Corte fijo: tareas creadas antes del 19/12/2026 a las 12:00 de Madrid (= 11:00 UTC).
--   · Solo origen = 'automatica'. Las manuales sin responsable no se tocan (alguien las dejó así).
--   · Cada fila cambiada queda en conta_crm_bch_cambio (responsable y detalle de antes) para la vuelta atrás.
--   · ANTES, la simulación (RAISE WARNING): por cuenta, cuántas van a una persona y por qué camino, y cuántas a la cola.
-- Nada se envía a clientes. Vuelta atrás: supabase/vuelta-atras/20261219T0115_bch4_tareas_sin_responsable.down.sql

set local lock_timeout = '5s';

drop table if exists bch4_cand;
create temporary table bch4_cand on commit drop as
select t.id, t.account_id, k.user_id, k.fuente, k.buzon
  from public.conta_crm_tarea t
  cross join lateral public._conta_crm_bch_responsable(t.account_id, t.party_id, t.conversacion_id, t.origen_mensaje_id) k
 where t.origen = 'automatica' and t.responsable_id is null and t.hecha_at is null and t.archivado_at is null
   and t.cola is null and t.creado_at < timestamptz '2026-12-19 11:00:00+00';

do $$
declare r record;
begin
  for r in select account_id, fuente, count(*) n from bch4_cand group by 1, 2 order by 1, 2 loop
    raise warning 'BCH4 · cuenta % · % · % tareas', r.account_id, r.fuente, r.n;
  end loop;
end $$;

insert into public.conta_crm_bch_cambio (que, id, account_id, responsable_id, detalle)
select 'tarea', t.id, t.account_id, t.responsable_id, t.detalle
  from public.conta_crm_tarea t join bch4_cand k on k.id = t.id
on conflict (que, id) do nothing;

update public.conta_crm_tarea t
   set responsable_id = k.user_id,
       detalle = concat_ws(E'\n\n', nullif(btrim(regexp_replace(coalesce(t.detalle, ''), E'\n*Sin responsable: [^\n]*', '', 'g')), ''),
                 case k.fuente when 'regla_buzon' then 'Asignada al responsable del buzón ' || coalesce(k.buzon, '') || ': nadie lleva todavía a este cliente.'
                               when 'conversacion' then 'Asignada a quien lleva la conversación en la Bandeja.'
                               else 'Asignada a quien lleva al cliente.' end)
  from bch4_cand k
 where k.id = t.id and k.account_id = t.account_id and k.user_id is not null;

update public.conta_crm_tarea t
   set cola = 'bandeja',
       detalle = concat_ws(E'\n\n', t.detalle, 'En la cola de la bandeja: nadie lleva a este cliente ni el buzón tiene responsable.')
  from bch4_cand k
 where k.id = t.id and k.account_id = t.account_id and k.user_id is null;
