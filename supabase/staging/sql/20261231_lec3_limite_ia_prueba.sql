-- supabase/staging/sql/20261231_lec3_limite_ia_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de LEC3 (20261231T1050_fw01mj_lec3_limite_ia), en ROLLBACK. Todo inventado.
-- Nombra lo que cambia: public.conta_cyn_correo_mirados(uuid, text[]) y public.conta_cyn_correo_sin_cliente(uuid, integer).
--   1 · Un correo que falla: tres intentos seguidos, otro cada día y, al quinto, se deja. El leído no se repite.
--   2 · La carta sin cliente parada por el límite de la IA sigue en la cola; la que falla por otra cosa, a la tercera sale.
--   3 · Una persona no llama a ninguna de las dos. La vuelta atrás, limpia.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA LEC3: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
delete from public.conta_cyn_notificacion where account_id = 'c01a0000-0000-4000-8000-00000000000a';
delete from public.conta_crm_canal_buzon where account_id = 'c01a0000-0000-4000-8000-00000000000a' and compartido;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_b uuid; v_limite uuid; v_otra uuid; v_ids text[];
begin
  insert into public.conta_crm_canal_buzon (account_id, user_id, correo, estado, compartido) values (a, 'c01a0000-0000-4000-8000-0000000000a1', 'contacto@inventado.test', 'conectada', true) returning id into v_b;
  insert into public.conta_cyn_correo (buzon_id, account_id, activa) values (v_b, a, true);
  insert into public.conta_cyn_correo_mirado (buzon_id, gmail_id, account_id, resultado, intentos, mirado_at) values
    (v_b, 'dos', a, 'error', 2, now()), (v_b, 'tres-hoy', a, 'error', 3, now()), (v_b, 'tres-ayer', a, 'error', 3, now() - interval '21 hours'), (v_b, 'cinco', a, 'error', 5, now() - interval '3 days'), (v_b, 'leido', a, 'traida', 1, now() - interval '3 days');
  select array_agg(x order by x) into v_ids from unnest(public.conta_cyn_correo_mirados(v_b, array['dos', 'tres-hoy', 'tres-ayer', 'cinco', 'leido', 'nuevo'])) x;
  if v_ids is distinct from array['cinco', 'leido', 'tres-hoy'] then raise exception 'PRUEBA LEC3 · 1: %', v_ids; end if;

  insert into public.conta_cyn_notificacion (account_id, organismo, via, tipo, asunto, puesta_at, abrir_hasta, origen, propuesta)
  values (a, 'Agencia Tributaria', 'otra', 'otra', 'Inventada', now(), now() + interval '10 days', 'correo', '{"repaso_intentos": 3, "repaso_fallo": "400 You have reached your specified API usage limits."}') returning id into v_limite;
  insert into public.conta_cyn_notificacion (account_id, organismo, via, tipo, asunto, puesta_at, abrir_hasta, origen, propuesta)
  values (a, 'Agencia Tributaria', 'otra', 'otra', 'Inventada', now(), now() + interval '10 days', 'correo', '{"repaso_intentos": 3, "repaso_fallo": "otra cosa"}') returning id into v_otra;
  insert into public.conta_crm_archivo (account_id, objeto, objeto_id, ruta, nombre, tipo_mime, bytes)
  select a, 'notificacion', x, a || '/correo/' || x || '/1-a.pdf', 'a.pdf', 'application/pdf', 1 from unnest(array[v_limite, v_otra]) x;
  if (select array_agg(id) from public.conta_cyn_correo_sin_cliente(a)) is distinct from array[v_limite] then raise exception 'PRUEBA LEC3 · 2: no sigue solo la del límite'; end if;
end $$;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "c01a0000-0000-4000-8000-0000000000a1", "role": "authenticated"}', true);
do $$ begin
  begin perform public.conta_cyn_correo_mirados(gen_random_uuid(), '{}'); raise exception 'PRUEBA LEC3 · 3a'; exception when insufficient_privilege then null; end;
  begin perform public.conta_cyn_correo_sin_cliente(gen_random_uuid()); raise exception 'PRUEBA LEC3 · 3b'; exception when insufficient_privilege then null; end;
end $$;
reset role;

\i supabase/vuelta-atras/20261231T1050_fw01mj_lec3_limite_ia.down.sql
do $$ begin
  if pg_get_functiondef('public.conta_cyn_correo_mirados(uuid,text[])'::regprocedure) ~ '20 hours' or pg_get_functiondef('public.conta_cyn_correo_sin_cliente(uuid,integer)'::regprocedure) ~ 'usage' then raise exception 'PRUEBA LEC3 · 3c: quedan cosas tras la vuelta atrás'; end if;
end $$;
select 'PRUEBA LEC3: bien' resultado;
rollback;
