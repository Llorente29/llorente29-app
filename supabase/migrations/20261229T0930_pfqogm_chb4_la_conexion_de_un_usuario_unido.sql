-- cambia: public.conta_bitrix_directos_de · prueba: supabase/staging/sql/20261229_chb4_conexion_unida_prueba.sql
--
-- CHB4 · La conexión con Bitrix24 puede ser de un usuario que Julio ya unió al suyo en el CRM (29/12). Rama claude/project-thread-pfqogm.
--   · conta_bitrix_directos_de (misma firma, guardada antes): cuenta como suya, y lo dice aparte (la_conexion_es_de_uno_unido_a_julio).
-- La de cualquier otra persona sigue sin valer. No enciende nada, no une ni desactiva usuarios. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261229T0930_pfqogm_chb4_la_conexion_de_un_usuario_unido.down.sql

select public._respaldar_funcion('public.conta_bitrix_directos_de(uuid,text,boolean)', '20261229T0930_pfqogm_chb4_la_conexion_de_un_usuario_unido');
create or replace function public.conta_bitrix_directos_de(p_cuenta uuid, p_dueno text, p_encender boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_user uuid; v_final uuid; v_julio boolean; v_julios integer; v_finales integer; v_vale boolean; v_unida boolean;
begin
  select up.user_id into v_user from public.user_profiles up
   where up.user_id = public._conta_crm_usuario_de_bitrix(p_cuenta, p_dueno) and up.account_id = p_cuenta and up.active;
  select count(*), count(distinct public._conta_crm_unido_final(p_cuenta, up.user_id)), coalesce(bool_or(up.user_id = v_user), false),
         coalesce(bool_or(up.user_id = public._conta_crm_unido_final(p_cuenta, v_user)), false)
    into v_julios, v_finales, v_julio, v_unida from public.user_profiles up
   where up.account_id = p_cuenta and up.active and up.role = 'admin' and public._conta_crm_persona_nombre(p_cuenta, up.user_id) ~* '^\s*julio\M';
  v_final := public._conta_crm_unido_final(p_cuenta, v_user);
  -- CHB4 · También vale la de un usuario que Julio ya unió al suyo, aunque no se llame «Julio».
  v_vale := (v_julio or v_unida) and v_finales = 1 and exists (select 1 from public.user_profiles up where up.account_id = p_cuenta and up.user_id = v_final and up.active);
  if p_encender and v_vale then
    update public.conta_bitrix_chats_ajuste a set directos_de = v_final, cambiado_at = now() where a.account_id = p_cuenta;
  end if;
  return jsonb_build_object('la_conexion_tiene_usuario_en_sumied', (v_user is not null)::int, 'la_conexion_es_de_un_julio', v_julio::int,
    'la_conexion_es_de_uno_unido_a_julio', (v_unida and not v_julio)::int, 'la_conexion_es_de_julio', v_vale::int, 'cuantos_julios', v_julios, 'cuantos_julios_sin_unir', v_finales);
end $$;
