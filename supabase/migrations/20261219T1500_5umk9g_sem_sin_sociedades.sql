-- cambia: public.conta_semaforo_desde_lista · prueba: supabase/staging/sql/20261219_sem_sin_sociedades_prueba.sql
-- (y el update de las filas de conta_semaforo_autonomo que son sociedad: cambia datos, va con «autorizo»)
-- supabase/migrations/20261219T1500_5umk9g_sem_sin_sociedades.sql
--
-- SEM · El semáforo lista SOLO autónomos. Julio veía en la pantalla las sociedades de la lista del despacho (1000, 1557, 1558, 1559)
-- con «ERP10 no ha contestado bien (400)»: conta_semaforo_desde_lista añadía todos los códigos de conta_despacho_empresa.
-- El dato fiable es company.entity_kind ('company' | 'self_employed', medido en producción 19/12: las 4 son 'company', Anny 'self_employed').
--   1 · conta_semaforo_desde_lista salta las empresas con entity_kind = 'company'. Sin ficha de empresa o sin tipo, entran (no se esconde nada
--       que no se sepa que es sociedad).
--   2 · Las filas ya añadidas que son sociedad pasan a «quitado · no_es_autonomo» (no se borra nada; añadir ese código a mano las reabre).
-- No toca marcas, lecturas ni el camino del pedido. Vuelta atrás: supabase/vuelta-atras/20261219T1500_5umk9g_sem_sin_sociedades.down.sql

select public._respaldar_funcion('public.conta_semaforo_desde_lista(uuid)', '20261219T1500_5umk9g_sem_sin_sociedades');

create or replace function public.conta_semaforo_desde_lista(p_despacho uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_codigos text[];
begin
  if not public._conta_semaforo_es_despacho(p_despacho) then
    raise exception 'Solo las personas del despacho usan el semáforo de autónomos.' using errcode = '42501';
  end if;
  select coalesce(array_agg(d.codigo order by d.codigo), '{}') into v_codigos
    from public.conta_despacho_empresa d
    left join public.company c on c.id = d.company_id and c.account_id = d.account_id
   where d.account_id = p_despacho and d.codigo is not null
     and coalesce(c.entity_kind, 'self_employed') <> 'company';
  return public._conta_semaforo_anadir_codigos(p_despacho, v_codigos, 'lista_despacho', auth.uid());
end $$;
comment on function public.conta_semaforo_desde_lista(uuid) is
  'SEM1a · Añade al semáforo los códigos de la lista de empresas del despacho (conta_despacho_empresa) que no son sociedades (company.entity_kind = company).';

update public.conta_semaforo_autonomo s
   set quitado_en = now(), quitado_motivo = 'no_es_autonomo'
 where s.quitado_en is null
   and exists (select 1 from public.conta_despacho_empresa d
                 join public.company c on c.id = d.company_id and c.account_id = d.account_id
                where d.account_id = s.account_id and d.codigo = s.codigo and c.entity_kind = 'company');
