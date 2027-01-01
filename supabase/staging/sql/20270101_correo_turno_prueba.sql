-- supabase/staging/sql/20270101_correo_turno_prueba.sql
--
-- SOLO STAGING / LOCAL, todo en ROLLBACK. El turno por buzón del correo del CRM (conta_crm_canal_buzon_turno / conta_crm_canal_buzon_soltar):
--   1. el primero que lo pide lo toma; el segundo, mientras no caduque, no;
--   2. si el dueño se cae, el turno caduca solo y el siguiente lo toma;
--   3. soltarlo lo deja libre al momento;
--   4. un buzón que no existe no da turno;
--   5. el cliente de la aplicación no puede llamarlas (solo el servidor).
begin;
do $$
declare v_buzon uuid; v_ok boolean;
begin
  select id into v_buzon from public.conta_crm_canal_buzon limit 1;
  if v_buzon is null then raise notice 'PRUEBA correo turno · no hay ningún buzón en esta base: solo se prueba que un buzón que no existe no da turno.'; end if;
  if public.conta_crm_canal_buzon_turno('00000000-0000-4000-8000-00000000dead', 60) then raise exception 'PRUEBA correo turno · dio turno de un buzón que no existe.'; end if;
  if v_buzon is not null then
    update public.conta_crm_canal_buzon set sincro_turno_hasta = null where id = v_buzon;
    if not public.conta_crm_canal_buzon_turno(v_buzon, 60) then raise exception 'PRUEBA correo turno · no dio el turno a quien lo pidió primero.'; end if;
    if public.conta_crm_canal_buzon_turno(v_buzon, 60) then raise exception 'PRUEBA correo turno · dio el turno dos veces a la vez.'; end if;
    update public.conta_crm_canal_buzon set sincro_turno_hasta = now() - interval '1 second' where id = v_buzon;   -- «se cayó»: ya caducó
    if not public.conta_crm_canal_buzon_turno(v_buzon, 60) then raise exception 'PRUEBA correo turno · el turno caducado no se pudo tomar.'; end if;
    perform public.conta_crm_canal_buzon_soltar(v_buzon);
    if not public.conta_crm_canal_buzon_turno(v_buzon, 60) then raise exception 'PRUEBA correo turno · soltar no lo dejó libre.'; end if;
  end if;
  if has_function_privilege('authenticated', 'public.conta_crm_canal_buzon_turno(uuid,integer)', 'execute')
     or has_function_privilege('anon', 'public.conta_crm_canal_buzon_soltar(uuid)', 'execute') then
    raise exception 'PRUEBA correo turno · el cliente de la aplicación puede llamar a las funciones del turno.';
  end if;
  raise notice 'PRUEBA correo turno · bien (buzón de prueba: %).', coalesce(v_buzon::text, 'ninguno');
end $$;
rollback;
