-- supabase/staging/sql/20261224_jzj6ay_car4_correo_solo_con_bienvenida_prueba.sql
--
-- SOLO STAGING. Prueba de CAR4 (la 1300). Todo en una transacción con ROLLBACK, con la cuenta A de las semillas (c01a…):
--    1. sin la bienvenida hecha, ningún tipo de correo entra en la cola;
--    2. con la bienvenida hecha, los tres entran.
begin;
do $$
declare
  c constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; el constant uuid := 'c01a0000-0000-4000-8000-0000000000a6';
  t text;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA CAR4: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  delete from public.conta_crm_correo_ajuste where account_id = c; delete from public.conta_crm_correo_pref where account_id = c;
  update public.user_profiles set active = true, suspended_at = null, welcome_completed_at = null where account_id = c and user_id = el;
  if not found then raise exception 'PRUEBA CAR4: falta el usuario de las semillas.'; end if;
  foreach t in array array['resumen', 'vencida', 'alta'] loop
    if public._conta_crm_correo_poner(c, el, t, 'PRUEBA CAR4', 'texto', 'car4-sin-' || t) then
      raise exception 'PRUEBA CAR4 · 1: ha salido un correo «%» a quien no ha hecho la bienvenida.', t;
    end if;
  end loop;
  update public.user_profiles set terms_accepted_at = now(), welcome_completed_at = now() where account_id = c and user_id = el;
  foreach t in array array['resumen', 'vencida', 'alta'] loop
    if not public._conta_crm_correo_poner(c, el, t, 'PRUEBA CAR4', 'texto', 'car4-con-' || t) then
      raise exception 'PRUEBA CAR4 · 2: con la bienvenida hecha no sale el correo «%».', t;
    end if;
  end loop;
end $$;
rollback;
