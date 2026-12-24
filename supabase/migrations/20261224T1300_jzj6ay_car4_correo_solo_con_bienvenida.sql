-- supabase/migrations/20261224T1300_jzj6ay_car4_correo_solo_con_bienvenida.sql
-- cambia: public._conta_crm_correo_poner(uuid,uuid,text,text,text,text) · prueba: supabase/staging/sql/20261224_jzj6ay_car4_correo_solo_con_bienvenida_prueba.sql
--
-- CAR4 · Los usuarios del equipo se crean sin invitar (Julio decide cuándo se les manda el enlace). Hasta que cada uno termine su bienvenida no
-- le sale ningún correo del CRM: ni el resumen de la mañana, ni el aviso al vencer, ni el de «te han incluido». Todos entran a la cola por
-- _conta_crm_correo_poner, así que basta con mirarlo ahí. Los avisos dentro de Sumied se guardan igual, salvo el de «ha vencido un paso», que
-- conta_crm_correo_ciclo solo apunta cuando el correo entra en la cola: a quien no ha hecho la bienvenida le falta también (ciclo de 48 h).
-- CAMBIA EN CALIENTE una función (misma firma, respaldada). No toca ninguna fila. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261224T1300_jzj6ay_car4_correo_solo_con_bienvenida.down.sql

select public._respaldar_funcion('public._conta_crm_correo_poner(uuid,uuid,text,text,text,text)', '20261224T1300_jzj6ay_car4_correo_solo_con_bienvenida');
create or replace function public._conta_crm_correo_poner(p_cuenta uuid, p_user uuid, p_tipo text, p_asunto text, p_texto text, p_clave text)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_a record; v_p record; v_n int;
begin
  if p_user is null then return false; end if;
  select coalesce(a.resumen_activo, true) resumen_activo, coalesce(a.vencida_inmediata, true) vencida_inmediata, coalesce(a.alta_inmediata, true) alta_inmediata
    into v_a from (select 1) x left join public.conta_crm_correo_ajuste a on a.account_id = p_cuenta;
  select coalesce(bool_and(coalesce(r.resumen, true)), true) resumen, coalesce(bool_and(coalesce(r.vencida, true)), true) vencida, coalesce(bool_and(coalesce(r.alta, true)), true) alta
    into v_p from (select 1) x left join public.conta_crm_correo_pref r on r.user_id = p_user and r.account_id = p_cuenta;
  if p_tipo = 'resumen' and not (v_a.resumen_activo and v_p.resumen) then return false; end if;
  if p_tipo = 'vencida' and not (v_a.vencida_inmediata and v_p.vencida) then return false; end if;
  if p_tipo = 'alta' and not (v_a.alta_inmediata and v_p.alta) then return false; end if;
  if not public.cuenta_puede_salir(p_cuenta) then return false; end if;
  if not exists (select 1 from public.user_profiles up join auth.users u on u.id = up.user_id
                  where up.user_id = p_user and up.account_id = p_cuenta and up.active and up.suspended_at is null and up.welcome_completed_at is not null and nullif(btrim(u.email::text), '') is not null) then
    return false;
  end if;
  insert into public.conta_crm_correo_cola (account_id, user_id, tipo, asunto, texto, clave)
  values (p_cuenta, p_user, p_tipo, left(p_asunto, 200), p_texto, p_clave) on conflict (clave) do nothing;
  get diagnostics v_n = row_count;
  return v_n > 0;
end $$;

