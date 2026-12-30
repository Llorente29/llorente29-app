-- supabase/staging/sql/20261230_req2_lectura_y_plazo_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de REQ2 (20261230T2320_4ujgub_req2_lectura_y_plazo), en ROLLBACK. Todo inventado.
--   1 · El plazo con las palabras de la carta: días, meses, quincenas de apremio y de pago voluntario; lo dudoso no se propone.
--   2 · La repesca: solo las que fallaron, una vez por versión, y no la hace una persona.
--   3 · La vuelta atrás, limpia.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA REQ2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_cyn_plazo_carta(text,date)') is null then raise exception 'PRUEBA REQ2 · 0: falta la 2320 delante.'; end if;
end $$;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "c01a0000-0000-4000-8000-0000000000a1", "role": "authenticated"}', true);
do $$
declare x record; v date;
begin
  for x in select * from (values
    ('15 días hábiles, contados a partir del siguiente', date '2026-11-10', public._conta_crm_habiles('2026-11-10', 15)),
    ('Plazo de diez (10) días', date '2026-11-10', public._conta_crm_habiles('2026-11-10', 10)),
    ('30 días naturales', date '2026-11-10', date '2026-12-10'),
    ('Un mes para interponer recurso', date '2026-11-10', date '2026-12-10'),
    ('Un mes desde la recepción', date '2026-10-14', date '2026-11-16'),
    ('Si se recibe en la primera quincena del mes, hasta el día 20 del mismo mes; si entre el 16 y el último día, hasta el día 5 del mes siguiente. Recurso: un mes.', date '2026-11-10', date '2026-11-20'),
    ('Si se recibe en la primera quincena del mes, hasta el día 20 del mismo mes; si entre el 16 y el último día, hasta el día 5 del mes siguiente. Recurso: un mes.', date '2026-10-20', date '2026-11-05'),
    ('Notificada entre los días 1 y 15, hasta el día 20 del mes posterior; entre el 16 y el último, hasta el 5 del segundo mes posterior', date '2026-10-10', date '2026-11-20'),
    ('Notificada en la segunda quincena, según la ley', date '2026-10-20', null),
    ('Lo antes posible', date '2026-10-20', null), ('', date '2026-10-20', null)) t(texto, desde, sale)
  loop
    v := (public.conta_cyn_plazo_carta(x.texto, x.desde) ->> 'hasta')::date;
    if v is distinct from x.sale then raise exception 'PRUEBA REQ2 · 1: «%» desde el % da % y no %', x.texto, x.desde, v, x.sale; end if;
  end loop;
  begin perform public.conta_cyn_lectura_repescar(9); raise exception 'PRUEBA REQ2 · 2a: la repesca la hace una persona';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_mala uuid; v_buena uuid;
begin
  insert into public.conta_cyn_notificacion (account_id, organismo, via, tipo, asunto, puesta_at, abrir_hasta, origen) values (a, 'Agencia Tributaria', 'otra', 'otra', 'Inventada mala', now(), now() + interval '10 days', 'manual') returning id into v_mala;
  insert into public.conta_cyn_notificacion (account_id, organismo, via, tipo, asunto, puesta_at, abrir_hasta, origen) values (a, 'Agencia Tributaria', 'otra', 'otra', 'Inventada buena', now(), now() + interval '10 days', 'manual') returning id into v_buena;
  insert into public.conta_cyn_lectura (notificacion_id, account_id, estado, intentos, fallo) values (v_mala, a, 'error', 3, 'Inventado'), (v_buena, a, 'lista', 1, null);
  if public.conta_cyn_lectura_repescar(2) < 1 then raise exception 'PRUEBA REQ2 · 2b: no repesca ninguna'; end if;
  if (select estado || intentos from public.conta_cyn_lectura where notificacion_id = v_mala) <> 'pendiente0' then raise exception 'PRUEBA REQ2 · 2b: no la repesca'; end if;
  if (select estado from public.conta_cyn_lectura where notificacion_id = v_buena) <> 'lista' then raise exception 'PRUEBA REQ2 · 2c: relee una buena'; end if;
  update public.conta_cyn_lectura set estado = 'error', intentos = 3 where notificacion_id = v_mala;
  perform public.conta_cyn_lectura_repescar(2);
  if (select estado from public.conta_cyn_lectura where notificacion_id = v_mala) <> 'error' then raise exception 'PRUEBA REQ2 · 2d: la misma versión, dos veces'; end if;
end $$;

\i supabase/vuelta-atras/20261230T2320_4ujgub_req2_lectura_y_plazo.down.sql
do $$ begin
  if to_regprocedure('public.conta_cyn_plazo_carta(text,date)') is not null or exists (select 1 from information_schema.columns where table_name = 'conta_cyn_lectura' and column_name = 'version') then raise exception 'PRUEBA REQ2 · 3: quedan cosas tras la vuelta atrás'; end if;
end $$;
select 'PRUEBA REQ2: bien' resultado;
rollback;
