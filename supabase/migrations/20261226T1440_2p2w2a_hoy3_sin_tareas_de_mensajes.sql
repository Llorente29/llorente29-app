-- HOY3 · Sumied deja de crear tareas de los mensajes (Julio, 26/12, en tarjeta: «Sí, y los mensajes siguen en Hoy»). Rama claude/project-thread-2p2w2a.
-- cambia: public.conta_crm_canal_avisar · prueba: supabase/staging/sql/20261226_hoy3_sin_tareas_de_mensajes_prueba.sql
--
--   · conta_crm_canal_avisar (la de cada minuto) ya no crea «Contestar a…»: el mensaje sin contestar sale en Hoy y en la bandeja, una vez.
--     Sigue cerrando las que queden abiertas cuando su conversación deja de esperar.
--   · Dos funciones que solo usa el servidor: archivar las tareas atrasadas que creó Sumied solo, y devolverlas. Aquí no se llaman.
--   · El análisis de los mensajes (TAUTO), que es lo que crea las otras, se apaga en la siguiente (20261226T1441_2p2w2a_hoy3_archivar_las_sueltas).
-- Nada en el camino del pedido. Vuelta atrás: supabase/vuelta-atras/20261226T1440_2p2w2a_hoy3_sin_tareas_de_mensajes.down.sql

select public._respaldar_funcion('public.conta_crm_canal_avisar(interval)', '20261226T1440_2p2w2a_hoy3_sin_tareas_de_mensajes');
create or replace function public.conta_crm_canal_avisar(p_plazo interval default interval '2 hours')
returns int language plpgsql security definer set search_path = public as $$
begin
  update public.conta_crm_tarea t set hecha_at = now()
    from public.conta_crm_canal_conversacion cv
   where cv.aviso_tarea_id = t.id and cv.estado <> 'sin_contestar' and t.hecha_at is null;
  update public.conta_crm_canal_conversacion set aviso_tarea_id = null where aviso_tarea_id is not null and estado <> 'sin_contestar';
  -- HOY3 · No crea ninguna. p_plazo se queda para no cambiar la firma con la que la llama el reloj.
  return 0;
end $$;
revoke all on function public.conta_crm_canal_avisar(interval) from public, anon, authenticated;
grant execute on function public.conta_crm_canal_avisar(interval) to service_role;

-- Las atrasadas que creó Sumied solo: «Contestar a…» y las sacadas de un mensaje. Nunca las traídas de Bitrix24 ni las que están en su espejo.
-- p_marca queda en archivado_at y es lo que permite devolverlas todas, y solo esas.
create or replace function public._conta_crm_sueltas_archivar(p_cuenta uuid, p_corte timestamptz, p_marca timestamptz) returns integer
language plpgsql security definer set search_path = public as $$
declare v_n integer;
begin
  update public.conta_crm_tarea t set archivado_at = p_marca
   where t.account_id = p_cuenta and t.creado_at < p_corte and t.vence_at < p_corte and t.hecha_at is null and t.archivado_at is null
     and t.externo_crm is null and not exists (select 1 from public.conta_crm_tarea_espejo e where e.tarea_id = t.id)
     and (t.origen = 'automatica' or t.titulo ~ '^Contestar a .* \((correo|WhatsApp)\)$');
  get diagnostics v_n = row_count;
  return v_n;
end $$;
comment on function public._conta_crm_sueltas_archivar(uuid, timestamptz, timestamptz) is
  'HOY3 · Archiva las tareas atrasadas que creó Sumied solo (de un mensaje o «Contestar a…»), con esa marca en archivado_at. Se devuelven con _conta_crm_sueltas_devolver.';
create or replace function public._conta_crm_sueltas_devolver(p_cuenta uuid, p_marca timestamptz) returns integer
language plpgsql security definer set search_path = public as $$
declare v_n integer;
begin
  update public.conta_crm_tarea t set archivado_at = null where t.account_id = p_cuenta and t.archivado_at = p_marca;
  get diagnostics v_n = row_count;
  return v_n;
end $$;
comment on function public._conta_crm_sueltas_devolver(uuid, timestamptz) is 'HOY3 · Devuelve, pendientes, las tareas archivadas con esa marca.';
revoke all on function public._conta_crm_sueltas_archivar(uuid, timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public._conta_crm_sueltas_devolver(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public._conta_crm_sueltas_archivar(uuid, timestamptz, timestamptz) to service_role;
grant execute on function public._conta_crm_sueltas_devolver(uuid, timestamptz) to service_role;
