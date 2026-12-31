-- supabase/staging/sql/20261231_lec2_repaso_y_fecha_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de LEC2 (20261231T1015_fw01mj_lec2_repaso_y_fecha), en ROLLBACK. Todo inventado.
-- Nombra lo que cambia: public._conta_cyn_calculo(jsonb, timestamptz), public.conta_cyn_correo_sin_cliente(uuid, integer) y public.conta_cyn_correo_poner_cliente(uuid, text, text).
--   1 · Dos fechas distintas en la misma carta: la que acaba antes, y no segura. Una sola escrita, segura.
--   2 · El repaso: las de la primera vuelta otra vez; la que falla, tres veces y con su motivo; la que se lee, una. Una persona no lo llama.
--   3 · La vuelta atrás, limpia.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA LEC2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_cyn_correo_repaso_fallo(uuid,text)') is null then raise exception 'PRUEBA LEC2 · 0: falta la 1015 delante.'; end if;
end $$;
delete from public.conta_cyn_notificacion where account_id = 'c01a0000-0000-4000-8000-00000000000a';

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "c01a0000-0000-4000-8000-0000000000a1", "role": "authenticated"}', true);
do $$
declare c jsonb;
begin
  c := public._conta_cyn_calculo('{"hasta": "2027-01-20", "plazo": "Notificadas del 1 al 15, hasta el día 20 de dicho mes; del 16 al último, hasta el día 5 del mes siguiente."}', '2026-12-30 09:00+01');
  if c ->> 'hasta' <> '2027-01-05' or c ->> 'segura' <> 'false' then raise exception 'PRUEBA LEC2 · 1a: %', c; end if;
  c := public._conta_cyn_calculo('{"hasta": "2027-01-11", "plazo": "Hasta la fecha que aparece en la casilla"}', '2026-12-30 09:00+01');
  if c ->> 'hasta' <> '2027-01-11' or c ->> 'segura' <> 'true' then raise exception 'PRUEBA LEC2 · 1b: %', c; end if;
  begin perform public.conta_cyn_correo_repaso_fallo(gen_random_uuid(), 'x'); raise exception 'PRUEBA LEC2 · 2a: lo llama una persona'; exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_id uuid; v_p jsonb;
begin
  insert into public.conta_cyn_notificacion (account_id, organismo, via, tipo, asunto, puesta_at, abrir_hasta, origen, propuesta)
  values (a, 'Agencia Tributaria', 'otra', 'otra', 'Inventada', now(), now() + interval '10 days', 'correo', '{"plazo": "Un mes", "repasada": true}') returning id into v_id;
  insert into public.conta_crm_archivo (account_id, objeto, objeto_id, ruta, nombre, tipo_mime, bytes) values (a, 'notificacion', v_id, a || '/correo/lec2/1-a.pdf', 'a.pdf', 'application/pdf', 1);
  for i in 1..3 loop
    if not exists (select 1 from public.conta_cyn_correo_sin_cliente(a) s where s.id = v_id) then raise exception 'PRUEBA LEC2 · 2b: no la vuelve a mirar (%)', i; end if;
    perform public.conta_cyn_correo_repaso_fallo(v_id, 'motivo inventado');
  end loop;
  if exists (select 1 from public.conta_cyn_correo_sin_cliente(a) s where s.id = v_id) then raise exception 'PRUEBA LEC2 · 2c: más de tres veces'; end if;
  perform public.conta_cyn_correo_poner_cliente(v_id, 'X0000009K', null);
  select propuesta into v_p from public.conta_cyn_notificacion where id = v_id;
  if v_p <> '{"plazo": "Un mes", "repasada": 2, "nif": "X0000009K"}' then raise exception 'PRUEBA LEC2 · 2d: %', v_p; end if;
  if exists (select 1 from public.conta_cyn_correo_sin_cliente(a) s where s.id = v_id) then raise exception 'PRUEBA LEC2 · 2e: la leída, otra vez'; end if;
end $$;

\i supabase/vuelta-atras/20261231T1015_fw01mj_lec2_repaso_y_fecha.down.sql
do $$ begin
  if to_regprocedure('public.conta_cyn_correo_repaso_fallo(uuid,text)') is not null or pg_get_functiondef('public.conta_cyn_correo_sin_cliente(uuid,integer)'::regprocedure) ~ 'repaso_intentos' then raise exception 'PRUEBA LEC2 · 3: quedan cosas tras la vuelta atrás'; end if;
end $$;
select 'PRUEBA LEC2: bien' resultado;
rollback;
