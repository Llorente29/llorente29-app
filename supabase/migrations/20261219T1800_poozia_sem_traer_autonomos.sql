-- cambia: public.conta_semaforo_desde_lista · prueba: supabase/staging/sql/20261219_sem_traer_autonomos_prueba.sql
-- supabase/migrations/20261219T1800_poozia_sem_traer_autonomos.sql
--
-- SEM · «Traer de la lista del despacho» trae TODOS los autónomos de la lista, no solo a Anny.
-- Medido en producción 19/12 (solo lectura): conta_despacho_empresa tiene 11 filas (1, 22, 78, 1000, 1557-1559 y 4 sin código) y la lista de
-- ERP10 (1.564 empresas) NUNCA se ha guardado (conta_despacho_erp10_lectura vacía, erp10 nula en todas): el botón no tenía qué traer. La
-- pantalla ahora lee primero la lista (edge conta-erp10-empresas) y esta función decide quién es autónomo:
--   · con ficha de empresa en Sumied: company.entity_kind ('company' no entra);
--   · solo en ERP10 (sin ficha): por su NIF. Un NIF con forma de sociedad (letra de sociedad + 7 cifras + control) no entra; persona física
--     (DNI, NIE, K/L/M), NIF raro o sin NIF entran (no se esconde lo que no se sabe que es sociedad);
--   · no entran las dadas de baja en ERP10 (baja pasada) ni las que ya no salen de la lista (erp10_falta_desde).
-- Devuelve lo de siempre más cuántas saltó y por qué (sociedades, de_baja, fuera_de_erp10), para decirlo en pantalla.
-- No cambia la firma, no toca datos. Vuelta atrás: supabase/vuelta-atras/20261219T1800_poozia_sem_traer_autonomos.down.sql

select public._respaldar_funcion('public.conta_semaforo_desde_lista(uuid)', '20261219T1800_poozia_sem_traer_autonomos');

create or replace function public.conta_semaforo_desde_lista(p_despacho uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_codigos text[];
  v_soc int; v_baja int; v_fuera int;
  r jsonb;
begin
  if not public._conta_semaforo_es_despacho(p_despacho) then
    raise exception 'Solo las personas del despacho usan el semáforo de autónomos.' using errcode = '42501';
  end if;
  with x as (
    select d.codigo,
           (d.erp10_falta_desde is not null) fuera,
           case when d.erp10 ->> 'baja' ~ '^\d{4}-\d{2}-\d{2}$' then (d.erp10 ->> 'baja')::date end baja,
           coalesce(case
             when c.id is not null then c.entity_kind = 'company'
             else upper(regexp_replace(coalesce(d.erp10 ->> 'nif', p.tax_id, ''), '[\s.\-]', '', 'g')) ~ '^[ABCDEFGHJNPQRSUVW][0-9]{7}[0-9A-J]$'
           end, false) sociedad
      from public.conta_despacho_empresa d
      left join public.company c on c.id = d.company_id
      left join public.party p on p.id = d.party_id
     where d.account_id = p_despacho and d.codigo is not null
  )
  select coalesce(array_agg(codigo order by codigo) filter (where not fuera and not sociedad and not (baja is not null and baja <= current_date)), '{}'),
         count(*) filter (where not fuera and sociedad),
         count(*) filter (where not fuera and not sociedad and baja is not null and baja <= current_date),
         count(*) filter (where fuera)
    into v_codigos, v_soc, v_baja, v_fuera
    from x;
  r := public._conta_semaforo_anadir_codigos(p_despacho, v_codigos, 'lista_despacho', auth.uid());
  return r || jsonb_build_object('sociedades', v_soc, 'de_baja', v_baja, 'fuera_de_erp10', v_fuera);
end $$;
comment on function public.conta_semaforo_desde_lista(uuid) is
  'SEM · Añade al semáforo los autónomos de la lista de empresas del despacho (ficha: entity_kind; solo ERP10: por su NIF), sin las de baja ni las que ya no salen de ERP10. Dice cuántas saltó.';
