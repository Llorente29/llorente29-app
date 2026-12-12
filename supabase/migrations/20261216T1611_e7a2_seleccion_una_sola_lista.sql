-- supabase/migrations/20261216T1611_e7a2_seleccion_una_sola_lista.sql
-- cambia: public.conta_seleccion_empresas · prueba: supabase/staging/sql/20261216_e7a2_seleccion_por_despacho_prueba.sql
-- cambia: public._conta_empresa_en_mi_lista · prueba: supabase/staging/sql/20261216_e7a2_seleccion_por_despacho_prueba.sql
--
-- E7a2 · Lo que cambia en caliente, con la misma firma y su respaldo (la 1610 solo añade):
--   · conta_seleccion_empresas() llama a conta_seleccion_empresas_de(null): una sola lista en la base. El front deja de
--     llamarla en esta rama; se quita en otra tanda, cuando el front publicado ya no la lea (borrar va en dos pasos).
--   · _conta_empresa_en_mi_lista: la estrella y «la he abierto» valen en la lista de CUALQUIER despacho de quien entra, no
--     solo en el de la cuenta abierta (antes, fijar una empresa de QBO con Foodint abierta daba 42501).
-- No cambia ninguna fila. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261216T1611_e7a2_seleccion_una_sola_lista.down.sql

-- 1 · La de antes, sin parámetro: llama a la nueva (una sola lista en la base) ─────────────────────────────────────────
select public._respaldar_funcion('public.conta_seleccion_empresas()', '20261216T1611_e7a2_seleccion_una_sola_lista');
create or replace function public.conta_seleccion_empresas()
returns jsonb language sql stable security definer set search_path = public as $$
  select public.conta_seleccion_empresas_de(null)
$$;
comment on function public.conta_seleccion_empresas() is
  'E7a · La lista de «Selección de empresa» del despacho de la cuenta abierta (o el primero de los suyos). Desde la E7a2, conta_seleccion_empresas_de(null): el front ya no la llama y se quita en otra tanda.';
revoke all on function public.conta_seleccion_empresas() from public, anon;
grant execute on function public.conta_seleccion_empresas() to authenticated;

-- 2 · La estrella y «la he abierto», en la lista de cualquier despacho suyo ─────────────────────────────────────────────
select public._respaldar_funcion('public._conta_empresa_en_mi_lista(uuid)', '20261216T1611_e7a2_seleccion_una_sola_lista');
create or replace function public._conta_empresa_en_mi_lista(p_company uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.company c where c.id = p_company and public._conta_es_de_la_cuenta(c.account_id))
      or exists (select 1 from public.conta_despacho_empresa d where d.company_id = p_company and public._conta_es_mi_despacho(d.account_id))
$$;
comment on function public._conta_empresa_en_mi_lista(uuid) is
  'E7a2 · ¿Puede quien entra ver esta empresa en su lista? De una de sus cuentas, o de la lista de cualquier despacho suyo.';
revoke all on function public._conta_empresa_en_mi_lista(uuid) from public, anon;
grant execute on function public._conta_empresa_en_mi_lista(uuid) to authenticated;
