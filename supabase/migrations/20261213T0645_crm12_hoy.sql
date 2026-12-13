-- supabase/migrations/20261213T0645_crm12_hoy.sql
--
-- CRM12 · La pantalla «Hoy» del CRM (mapa del CRM aprobado por Julio el 12/12/2026, módulo 1, PR 2). Hoy junta en una
-- sola cola, por urgencia, las tareas vencidas y de hoy, los mensajes sin contestar y las fichas paradas sin siguiente
-- paso. Las tareas y los mensajes ya se leen con lo que hay (conta_crm_tareas y conta_crm_canal_bandeja). Faltaba lo de
-- las fichas: cuántas hay abiertas, cuánto dinero hay en juego y cuáles llevan días paradas sin ninguna tarea abierta.
--
--   conta_crm_hoy_fichas(cuenta, quien, desde, limite) (quien es de la cuenta, CON SU RLS: security invoker; cada uno
--     ve las fichas que puede ver). quien: 'yo' (las mías) o 'todos' (todas las que veo). Devuelve un jsonb:
--       abiertas  · fichas abiertas (sin archivar, ni borradas en el otro CRM, ni en un paso de cierre)
--       importe   · lo que suman
--       parados   · cuántas de ellas llevan más de los días de su paso (dias_max, o 7) sin moverse y sin tarea abierta
--       filas     · esas paradas, de la que menos lleva parada a la que más (la que aún se puede salvar, arriba), desde
--                   `desde` y como mucho `limite` (la pantalla pide «50 más»: nunca se esconde ninguna, regla 7)
--     Las copiadas de Bitrix24 cuentan igual (mapa, regla 8): su «parada desde» es cuándo se movió de etapa EN Bitrix24
--     (MOVED_TIME / movedTime del crudo), no cuándo llegó la copia, y su responsable es el de Bitrix24 aunque aún no
--     tenga usuario en Sumied (responsable_bitrix: la pantalla le pone nombre y cara con conta_crm_equipo, que lo ve
--     todo el equipo). Solo se lee: nada se escribe en Bitrix24.
--
-- Solo añade una función nueva. No cambia ni destruye nada. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261213T0645_crm12_hoy.down.sql

create or replace function public.conta_crm_hoy_fichas(p_cuenta uuid, p_quien text default 'yo', p_desde integer default 0,
                                                        p_limite integer default 50)
returns jsonb
language sql stable security invoker set search_path = public as $$
  with abiertas as (
    select r.id, r.titulo, r.importe, r.responsable_id, r.externo_crm, r.externo_url, r.objeto_id, r.embudo_id, r.paso_id,
           r.paso_desde, p.nombre as paso, p.dias_max, r.externo_id
      from public.conta_crm_registro r
      join public.conta_crm_paso p on p.id = r.paso_id
     where r.account_id = p_cuenta and r.archivado_at is null and r.externo_borrado_at is null and p.cierre is null
       and (p_quien = 'todos' or r.responsable_id = (select auth.uid()))
  ),
  con_reloj as (
    select a.*, c.n ->> 'responsable' as bx_responsable,
           coalesce(nullif(coalesce(c.datos ->> 'MOVED_TIME', c.datos ->> 'movedTime'), '')::timestamptz, a.paso_desde) as parada_desde
      from abiertas a
      left join public.conta_crm_bitrix_crudo c
        on a.externo_crm = 'bitrix24' and c.account_id = p_cuenta and c.tipo || ':' || c.bitrix_id = a.externo_id
  ),
  paradas as (
    select x.* from con_reloj x
     where x.parada_desde < now() - make_interval(days => coalesce(x.dias_max, 7))
       and not exists (select 1 from public.conta_crm_tarea t
                        where t.registro_id = x.id and t.archivado_at is null
                          and public._conta_crm_tarea_estado(t.estado, t.hecha_at, t.archivado_at) not in ('hecha', 'cancelada'))
  )
  select jsonb_build_object(
    'abiertas', (select count(*) from abiertas),
    'importe', coalesce((select sum(importe) from abiertas), 0),
    'parados', (select count(*) from paradas),
    'filas', coalesce((
      select jsonb_agg(f order by f.parada_desde desc, f.id) from (
        select y.id, y.titulo, y.importe, y.responsable_id, y.externo_crm, y.externo_url, y.paso, y.parada_desde,
               y.bx_responsable as responsable_bitrix, o.nombre as objeto, e.nombre as embudo
          from paradas y
          left join public.conta_crm_objeto o on o.id = y.objeto_id
          left join public.conta_crm_embudo e on e.id = y.embudo_id
         order by y.parada_desde desc, y.id
         offset greatest(p_desde, 0) limit least(greatest(p_limite, 1), 200)
      ) f), '[]'::jsonb)
  )
$$;
comment on function public.conta_crm_hoy_fichas(uuid, text, integer, integer) is
  'CRM12 · Para «Hoy»: fichas abiertas, importe en juego y las paradas sin tarea abierta (con la RLS de quien llama).';
revoke all on function public.conta_crm_hoy_fichas(uuid, text, integer, integer) from public, anon;
grant execute on function public.conta_crm_hoy_fichas(uuid, text, integer, integer) to authenticated, service_role;
