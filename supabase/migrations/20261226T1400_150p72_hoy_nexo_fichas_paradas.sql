-- supabase/migrations/20261226T1400_150p72_hoy_nexo_fichas_paradas.sql
-- cambia: public.conta_crm_hoy_fichas · prueba: supabase/staging/sql/20261226_150p72_hoy_nexo_fichas_paradas_prueba.sql
--
-- Hoy de Nexo salía con «No se han podido leer las fichas paradas (Está tardando más de lo normal)» (Julio, 26/12). La
-- función recorría la copia entera de Bitrix24 por cada ficha abierta: con 5.000 fichas abiertas y 20.000 en la copia,
-- 36 segundos, y la base corta antes. Ahora lee cada ficha por su clave: 0,08 segundos, y devuelve lo mismo.
--
-- Misma firma, mismo retorno y misma RLS (security invoker). Solo lee. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261226T1400_150p72_hoy_nexo_fichas_paradas.down.sql

select public._respaldar_funcion('public.conta_crm_hoy_fichas(uuid, text, integer, integer)', '20261226T1400_150p72_hoy_nexo_fichas_paradas');

create or replace function public.conta_crm_hoy_fichas(p_cuenta uuid, p_quien text default 'yo', p_desde integer default 0,
                                                        p_limite integer default 50)
returns jsonb
language sql stable security invoker set search_path = public as $$
  with abiertas as materialized (
    select r.id, r.titulo, r.importe, r.responsable_id, r.externo_crm, r.externo_url, r.objeto_id, r.embudo_id, r.paso_id,
           r.paso_desde, p.nombre as paso, p.dias_max, r.externo_id,
           split_part(r.externo_id, ':', 1) as bx_tipo, substr(r.externo_id, strpos(r.externo_id, ':') + 1) as bx_id
      from public.conta_crm_registro r
      join public.conta_crm_paso p on p.id = r.paso_id
     where r.account_id = p_cuenta and r.archivado_at is null and r.externo_borrado_at is null and p.cierre is null
       and (p_quien = 'todos' or r.responsable_id = (select auth.uid()))
  ),
  con_reloj as (
    select a.*, c.n ->> 'responsable' as bx_responsable,
           coalesce(nullif(coalesce(c.datos ->> 'MOVED_TIME', c.datos ->> 'movedTime'), '')::timestamptz, a.paso_desde) as parada_desde
      from abiertas a
      -- Una ficha, una lectura por su clave (cuenta, tipo, id). Con `tipo || ':' || bitrix_id` el índice no servía y se
      -- recorría la copia entera por cada ficha; y con la RLS, el índice solo vale si el tipo y el id llegan ya partidos.
      left join lateral (
        select k.n, k.datos from public.conta_crm_bitrix_crudo k
         where a.externo_crm = 'bitrix24' and k.account_id = p_cuenta and k.tipo = a.bx_tipo and k.bitrix_id = a.bx_id
         limit 1) c on true
  ),
  paradas as (
    select x.* from con_reloj x
     where x.parada_desde < now() - make_interval(days => coalesce(x.dias_max, 7))
       -- Las que ya tienen una tarea abierta, de una vez (no ficha a ficha).
       and x.id not in (select t.registro_id from public.conta_crm_tarea t
                         where t.registro_id is not null and t.archivado_at is null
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
