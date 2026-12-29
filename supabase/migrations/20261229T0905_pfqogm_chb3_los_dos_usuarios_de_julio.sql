-- cambia: public.conta_bitrix_directos_de · prueba: supabase/staging/sql/20261229_chb3_dos_usuarios_prueba.sql
--
-- CHB3 · Julio tiene dos usuarios en Sumied y los dos son suyos (29/12). Rama claude/project-thread-pfqogm.
--   · conta_bitrix_directos_de (misma firma, guardada antes): la conexión puede ser de cualquiera de los dos, y sus directos van al que se
--     queda en «Unir usuarios» del CRM (conta_crm_usuario_unido). Si no están unidos, no se enciende: habría que elegir por él.
--   · conta_bitrix_julios_medir (nueva, solo del servidor, solo lee): qué cuelga de cada uno, en números, para que decida con cuál quedarse.
-- No une, no desactiva y no borra ningún usuario. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261229T0905_pfqogm_chb3_los_dos_usuarios_de_julio.down.sql

select public._respaldar_funcion('public.conta_bitrix_directos_de(uuid,text,boolean)', '20261229T0905_pfqogm_chb3_los_dos_usuarios_de_julio');
create or replace function public.conta_bitrix_directos_de(p_cuenta uuid, p_dueno text, p_encender boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_user uuid; v_final uuid; v_julio boolean; v_julios integer; v_finales integer; v_vale boolean;
begin
  select up.user_id into v_user from public.user_profiles up
   where up.user_id = public._conta_crm_usuario_de_bitrix(p_cuenta, p_dueno) and up.account_id = p_cuenta and up.active;
  select count(*), count(distinct public._conta_crm_unido_final(p_cuenta, up.user_id)), coalesce(bool_or(up.user_id = v_user), false)
    into v_julios, v_finales, v_julio from public.user_profiles up
   where up.account_id = p_cuenta and up.active and up.role = 'admin' and public._conta_crm_persona_nombre(p_cuenta, up.user_id) ~* '^\s*julio\M';
  v_final := public._conta_crm_unido_final(p_cuenta, v_user);
  v_vale := v_julio and v_finales = 1 and exists (select 1 from public.user_profiles up where up.account_id = p_cuenta and up.user_id = v_final and up.active);
  if p_encender and v_vale then
    update public.conta_bitrix_chats_ajuste a set directos_de = v_final, cambiado_at = now() where a.account_id = p_cuenta;
  end if;
  return jsonb_build_object('la_conexion_tiene_usuario_en_sumied', (v_user is not null)::int, 'la_conexion_es_de_un_julio', v_julio::int,
    'la_conexion_es_de_julio', v_vale::int, 'cuantos_julios', v_julios, 'cuantos_julios_sin_unir', v_finales);
end $$;

create or replace function public.conta_bitrix_julios_medir(p_cuenta uuid, p_dueno text)
returns jsonb language sql stable security definer set search_path = public as $$
  with j as (
    select up.user_id u, up.created_at, row_number() over (order by up.created_at, up.user_id) n from public.user_profiles up
     where up.account_id = p_cuenta and up.active and up.role = 'admin' and public._conta_crm_persona_nombre(p_cuenta, up.user_id) ~* '^\s*julio\M')
  select coalesce(jsonb_object_agg('julio' || j.n || '_' || x.clave, x.valor), '{}') from j cross join lateral (values
    ('es_el_de_la_conexion', (j.u = public._conta_crm_usuario_de_bitrix(p_cuenta, p_dueno))::int::bigint),
    ('unido_a_otro', (select count(*) from public.conta_crm_usuario_unido x where x.account_id = p_cuenta and x.user_id = j.u)),
    ('otro_unido_a_este', (select count(*) from public.conta_crm_usuario_unido x where x.account_id = p_cuenta and x.unido_a = j.u)),
    ('dias_desde_que_entro', coalesce((select extract(day from now() - s.last_sign_in_at)::bigint from auth.users s where s.id = j.u), -1)),
    ('dias_desde_que_se_creo', extract(day from now() - j.created_at)::bigint),
    ('cuentas_en_las_que_esta', (select count(*) from public.user_profiles p where p.user_id = j.u and p.active)),
    ('fichas_del_equipo', (select count(*) from public.conta_crm_persona p where p.account_id = p_cuenta and p.user_id = j.u and p.baja_at is null)),
    ('tareas_abiertas', (select count(*) from public.conta_crm_tarea t where t.account_id = p_cuenta and t.responsable_id = j.u and t.hecha_at is null and t.archivado_at is null)),
    ('tareas_hechas', (select count(*) from public.conta_crm_tarea t where t.account_id = p_cuenta and t.responsable_id = j.u and t.hecha_at is not null)),
    ('clientes', (select count(distinct c.party_id) from public.conta_crm_cliente_responsable c where c.account_id = p_cuenta and c.user_id = j.u and c.estado = 'vigente')),
    ('fichas_del_crm', (select count(*) from public.conta_crm_registro r where r.account_id = p_cuenta and r.responsable_id = j.u)),
    ('chats', (select count(*) from public.conta_crm_chat_miembro m where m.account_id = p_cuenta and m.user_id = j.u)),
    ('mensajes_y_comentarios', (select count(*) from public.conta_crm_comentario c where c.account_id = p_cuenta and c.autor_id = j.u)),
    ('avisos_sin_leer', (select count(*) from public.conta_crm_aviso a where a.account_id = p_cuenta and a.user_id = j.u and a.leido_at is null)),
    ('dispositivos_con_avisos', (select count(*) from public.conta_crm_push_suscripcion s where s.user_id = j.u)),
    ('asientos_validados', (select count(*) from public.journal_entry e where e.account_id = p_cuenta and e.validated_by = j.u))
  ) x(clave, valor)
$$;
revoke all on function public.conta_bitrix_julios_medir(uuid, text) from public, anon, authenticated;
grant execute on function public.conta_bitrix_julios_medir(uuid, text) to service_role;

do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
