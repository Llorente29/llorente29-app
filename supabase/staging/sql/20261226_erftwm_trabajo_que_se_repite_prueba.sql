-- supabase/staging/sql/20261226_erftwm_trabajo_que_se_repite_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261226T2200 (TRR1, el trabajo que se repite). Todo en ROLLBACK, con la cuenta A de las semillas y clientes inventados.
--    1. nace en «propone»: el reloj no crea nada, y solo la toca un administrador o encargado;
--    2. quién toca: el modelo apuntado y el servicio contratado; no el inactivo, el suspendido, el apartado, ni el que ya tiene tarea;
--    3. crear: una por cliente y periodo, con sus pasos, su fecha y su responsable; dos veces no duplica; un aviso por persona, no uno por tarea;
--    4. no van a Bitrix24, tampoco si una persona las reasigna;
--    5. marcar el modelo como presentado cierra la suya, y desmarcarlo la devuelve;
--    6. deshacer quita las que nadie ha empezado y deja las empezadas; y cancelar una no hace que vuelva;
--    7. el reloj crea solo las de «sola», y si Hacienda alarga el plazo mueve las que nadie ha tocado;
--    8. otra cuenta no ve ni toca nada.
begin;
do $$
declare
  c constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; yo constant uuid := 'c01a0000-0000-4000-8000-0000000000a1';
  otro uuid; pl uuid; pl2 uuid; r uuid; r2 uuid; ps uuid[] := '{}'; p uuid; i int; j jsonb; j2 jsonb; n int; v text; t uuid; v_lote uuid; emp uuid; serv uuid;
  hoy date := (now() at time zone 'Europe/Madrid')::date; pz date; ej int; per text; fila record;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA TRR1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  select user_id into otro from public.user_profiles where account_id = c and user_id <> yo and active order by user_id limit 1;
  update public.conta_crm_regla set activa = false where account_id = c;
  update public.conta_crm_cliente_modelo set valid_to = greatest(valid_from, hoy), quitado_at = now() where account_id = c and valid_to is null;
  delete from public.conta_crm_ausencia where account_id = c;
  -- El calendario no depende del día en que corra: un plazo inventado del 303, dentro de 10 días.
  ej := extract(year from hoy)::int; per := '2T'; pz := hoy + 10;
  delete from public.conta_crm_plazo_aeat where form_code = '303';
  insert into public.conta_crm_plazo_aeat (form_code, cadence, fiscal_year, period, due_on, source_url, quote, consulted_on)
  select '303', 'quarterly', a, q, case when a = ej and q = per then pz else hoy - 400 end, 'https://sede.agenciatributaria.gob.es/inventada', 'Inventado para la prueba', hoy
    from generate_series(ej - 1, ej + 1) a, unnest(array['1T', '2T', '3T', '4T']) q;
  insert into public.conta_crm_tarea_plantilla (account_id, nombre, titulo, detalle, etiquetas, listas)
  values (c, 'IVA inventado (303)', 'IVA inventado (303)', 'Detalle inventado', '{Fiscal}', '[{"nombre":"Pasos","puntos":["Pedir","Revisar","Presentar"]}]') returning id into pl;
  insert into public.conta_crm_tarea_plantilla (account_id, nombre, titulo, subtareas) values (c, 'Nominillas del mes', 'Nominillas del mes', '[{"titulo":"Archivar","dias_vence":400}]') returning id into pl2;
  for i in 1..7 loop
    insert into public.party (account_id, name) values (c, 'Cliente Inventado ' || i) returning id into p;
    ps := ps || p;
    insert into public.conta_crm_cliente_estado (party_id, account_id, estado, porque) values (p, c, case i when 4 then 'inactivo' else 'activo' end, 'prueba') on conflict (party_id) do update set estado = excluded.estado;
    if i <= 6 then
      insert into public.conta_crm_cliente_modelo (account_id, party_id, form_code, cadence, valid_from, origen, creado_por_nombre)
      values (c, p, '303', 'quarterly', make_date(ej - 1, 1, 1), 'manual', 'Prueba');
    end if;
  end loop;
  insert into public.conta_crm_cliente_responsable (account_id, party_id, area, user_id, estado, origen)
  select c, ps[x], 'fiscal', otro, 'vigente', 'sumied' from unnest(array[1, 2]) x;
  select id into emp from public.company where account_id = c order by id limit 1;
  insert into public.conta_cliente_suspension (account_id, company_id, party_id) values (c, emp, ps[5]);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', yo, 'role', 'authenticated')::text, true);
  -- El 6 ya tiene la tarea de Justo.
  insert into public.conta_crm_tarea (account_id, party_id, titulo, vence_at) values (c, ps[6], 'Fiscal · Presentar 111 ' || per || ' ' || ej || ', 303 ' || per || ' ' || ej, now());

  -- 1
  r := public.conta_crm_trabajo_guardar(c, null, jsonb_build_object('plantilla_id', pl, 'toca', 'modelo', 'modelo', '303', 'area', 'fiscal'));
  if (select modo from public.conta_crm_trabajo where id = r) <> 'propone' then raise exception 'PRUEBA · 1: no nace en «propone».'; end if;
  begin perform public.conta_crm_trabajo_guardar(c, null, jsonb_build_object('plantilla_id', pl, 'toca', 'modelo', 'modelo', '303')); raise exception 'PRUEBA · 1: la misma plantilla, dos veces.';
  exception when others then if sqlerrm not like '%ya se repite%' then raise; end if; end;
  begin perform public.conta_crm_trabajo_pasar(); raise exception 'PRUEBA · 1: el reloj lo llama una persona.'; exception when others then if sqlerrm not like '%lo hace el servidor%' then raise; end if; end;
  perform set_config('request.jwt.claims', '', true); j := public.conta_crm_trabajo_pasar();
  if (j ->> 'creadas')::int <> 0 then raise exception 'PRUEBA · 1: el reloj ha creado sin permiso: %', j; end if;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', yo, 'role', 'authenticated')::text, true);

  -- 2
  j := public.conta_crm_trabajos(c, 0);
  select string_agg(right(f ->> 'cliente', 1) || ':' || (f ->> 'situacion'), ' ' order by f ->> 'cliente') into v from jsonb_array_elements(j -> 'filas') f;
  if v <> '1:toca 2:toca 3:toca 5:suspendido 6:ya_tiene' then raise exception 'PRUEBA · 2: %', v; end if;
  perform public.conta_crm_trabajo_cliente(c, r, ps[3], true);
  select f ->> 'situacion' into v from jsonb_array_elements(public.conta_crm_trabajos(c, 0) -> 'filas') f where f ->> 'party_id' = ps[3]::text;
  if v <> 'fuera' then raise exception 'PRUEBA · 2: el apartado sale %', v; end if;
  perform public.conta_crm_trabajo_cliente(c, r, ps[3], false);

  -- 3
  delete from public.conta_crm_aviso where account_id = c;
  j := public.conta_crm_trabajo_crear(c, r, jsonb_build_array(jsonb_build_object('party_id', ps[1], 'clave', '303 ' || per || ' ' || ej)));
  if (j ->> 'creadas')::int <> 1 then raise exception 'PRUEBA · 3: elegida una, crea %', j; end if;
  j := public.conta_crm_trabajo_crear(c, r); v_lote := (j ->> 'lote')::uuid;
  if (j ->> 'creadas')::int <> 2 or (j ->> 'sin_nadie')::int <> 1 or jsonb_array_length(j -> 'fallos') <> 0 then raise exception 'PRUEBA · 3: %', j; end if;
  j2 := public.conta_crm_trabajo_crear(c, r);
  if (j2 ->> 'creadas')::int <> 0 then raise exception 'PRUEBA · 3: repite: %', j2; end if;
  select x.* into fila from public.conta_crm_tarea x join public.conta_crm_trabajo_tarea h on h.tarea_id = x.id where h.party_id = ps[1];
  t := fila.id;
  if fila.titulo <> 'Fiscal · IVA inventado: 303 ' || per || ' ' || ej or fila.responsable_id is distinct from otro or fila.area <> 'fiscal' or fila.creada_por is not null
     or (fila.vence_at at time zone 'Europe/Madrid')::date not between hoy and pz - 3 then raise exception 'PRUEBA · 3: la tarea sale mal: %', to_jsonb(fila); end if;
  if (select count(*) from public.conta_crm_tarea_punto where tarea_id = t) <> 3 then raise exception 'PRUEBA · 3: sin sus pasos.'; end if;
  select count(*), max(texto) into n, v from public.conta_crm_aviso where account_id = c and user_id = otro;
  if n <> 2 or v <> 'Tienes 1 tarea nueva: 1 de IVA inventado (303).' then raise exception 'PRUEBA · 3: avisos % · %', n, v; end if;
  if auth.uid() is distinct from yo then raise exception 'PRUEBA · 3: la sesión no ha vuelto.'; end if;

  -- 4
  if exists (select 1 from public.conta_crm_trabajo_tarea h join public.conta_crm_tarea x on x.id = h.tarea_id where x.de_persona or not x.solo_sumied) then raise exception 'PRUEBA · 4: cuentan como puestas por una persona.'; end if;
  update public.conta_crm_tarea set responsable_id = yo where id = t;
  update public.conta_crm set tareas_todas_desde = now() - interval '1 day' where account_id = c and crm = 'bitrix24';
  perform set_config('request.jwt.claims', '', true);
  perform public.conta_crm_tarea_espejo_nuevas(c, '99003');
  if exists (select 1 from public.conta_crm_tarea_espejo e join public.conta_crm_trabajo_tarea h on h.tarea_id = e.tarea_id) then raise exception 'PRUEBA · 4: van a Bitrix24.'; end if;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', yo, 'role', 'authenticated')::text, true);

  -- 5
  perform public.conta_crm_obligacion_marcar(c, ps[1], '303', ej, per, 'presentada');
  if (select hecha_at from public.conta_crm_tarea where id = t) is null then raise exception 'PRUEBA · 5: presentada y la tarea sigue abierta.'; end if;
  perform public.conta_crm_obligacion_marcar(c, ps[1], '303', ej, per, 'pendiente');
  if (select hecha_at from public.conta_crm_tarea where id = t) is not null then raise exception 'PRUEBA · 5: desmarcada y la tarea sigue cerrada.'; end if;

  -- 6
  select h.tarea_id into t from public.conta_crm_trabajo_tarea h where h.lote = v_lote order by h.party_id limit 1;
  update public.conta_crm_tarea_punto set hecho_at = now() where id = (select id from public.conta_crm_tarea_punto where tarea_id = t order by orden limit 1);
  j := public.conta_crm_trabajo_deshacer(c, v_lote);
  if (j ->> 'quitadas')::int <> 1 or (j ->> 'siguen')::int <> 1 then raise exception 'PRUEBA · 6: %', j; end if;
  select count(*) into n from jsonb_array_elements(public.conta_crm_trabajos(c, 0) -> 'filas') f where f ->> 'situacion' = 'toca';
  if n <> 1 then raise exception 'PRUEBA · 6: la deshecha no vuelve a tocar (%).', n; end if;
  update public.conta_crm_tarea set estado = 'cancelada' where id = t;
  select count(*) into n from jsonb_array_elements(public.conta_crm_trabajos(c, 0) -> 'filas') f where f ->> 'situacion' = 'toca';
  if n <> 1 then raise exception 'PRUEBA · 6: la cancelada vuelve (%).', n; end if;

  -- 7
  perform public.conta_crm_trabajo_modo(c, r, 'sola');
  insert into public.conta_servicio (account_id, company_id, clave, nombre, forma) values (c, emp, 'prueba_trr1', 'Nóminas inventadas', 'fijo_mes') returning id into serv;
  insert into public.conta_linea (account_id, company_id, party_id, servicio_id, origen, desde, importe_propio) values (c, emp, ps[7], serv, 'manual', date_trunc('month', hoy - 60)::date, 10);
  r2 := public.conta_crm_trabajo_guardar(c, null, jsonb_build_object('plantilla_id', pl2, 'toca', 'servicio', 'servicios', jsonb_build_array(serv), 'cada', 'mes', 'dia', 31, 'mes_despues', 1, 'nace_dias', 120, 'area', 'laboral'));
  perform set_config('request.jwt.claims', '', true);
  j := public.conta_crm_trabajo_pasar();
  if (j ->> 'creadas')::int <> 1 then raise exception 'PRUEBA · 7: el reloj crea %', j; end if;
  if exists (select 1 from public.conta_crm_trabajo_tarea where trabajo_id = r2) then raise exception 'PRUEBA · 7: crea las de «propone».'; end if;
  select h.tarea_id into t from public.conta_crm_trabajo_tarea h where h.party_id = ps[1];
  update public.conta_crm_tarea x set vence_at = x.vence_at + interval '1 hour' from public.conta_crm_trabajo_tarea h where h.tarea_id = x.id and h.party_id = ps[2];
  update public.conta_crm_plazo_aeat set due_on = pz + 14 where form_code = '303' and fiscal_year = ej and period = per;
  j := public.conta_crm_trabajo_pasar();
  if (select (vence_at at time zone 'Europe/Madrid')::date from public.conta_crm_tarea where id = t) <= pz then raise exception 'PRUEBA · 7: no se mueve con el plazo: %', j; end if;
  if (select (x.vence_at at time zone 'Europe/Madrid')::date from public.conta_crm_tarea x join public.conta_crm_trabajo_tarea h on h.tarea_id = x.id where h.party_id = ps[2]) > pz then raise exception 'PRUEBA · 7: mueve una puesta a mano.'; end if;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', yo, 'role', 'authenticated')::text, true);
  j := public.conta_crm_trabajo_crear(c, r2);
  if (j ->> 'creadas')::int < 1 or jsonb_array_length(j -> 'fallos') > 0 then raise exception 'PRUEBA · 7: el servicio contratado no crea: %', j; end if;
  if exists (select 1 from public.conta_crm_trabajo_tarea h join public.conta_crm_tarea x on x.id = h.tarea_id where h.trabajo_id = r2 and extract(isodow from x.vence_at at time zone 'Europe/Madrid') > 5) then raise exception 'PRUEBA · 7: vence en fin de semana.'; end if;
  if not exists (select 1 from public.conta_crm_trabajo_tarea h join public.conta_crm_tarea s on s.padre_id = h.tarea_id join public.conta_crm_tarea m on m.id = h.tarea_id where h.trabajo_id = r2 and s.vence_at <= m.vence_at and not s.de_persona) then raise exception 'PRUEBA · 7: sin su subtarea.'; end if;

  -- 8
  if to_regclass('public.conta_crm_trabajo') is null then raise exception 'PRUEBA · 8'; end if;
  select up.user_id into otro from public.user_profiles up where up.account_id <> c and up.active and not exists (select 1 from public.user_profiles z where z.user_id = up.user_id and z.account_id = c) limit 1;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', otro, 'role', 'authenticated')::text, true);
  begin perform public.conta_crm_trabajos(c, 0); raise exception 'PRUEBA · 8: la ve otra cuenta.'; exception when insufficient_privilege then null; end;
  begin perform public.conta_crm_trabajo_crear(c, r); raise exception 'PRUEBA · 8: la crea otra cuenta.'; exception when insufficient_privilege then null; end;
end $$;
-- Y como esa persona de otra cuenta, sin funciones de por medio: ni lee las tablas ni toca el reloj.
set local role authenticated;
do $$ declare v_n int; begin
  select count(*) into v_n from public.conta_crm_trabajo where account_id = 'c01a0000-0000-4000-8000-00000000000a';
  if v_n <> 0 then raise exception 'PRUEBA · 8: la RLS deja leer %.', v_n; end if;
  begin perform public.conta_crm_trabajo_pasar(); raise exception 'PRUEBA · 8: el reloj está abierto.'; exception when insufficient_privilege then null; end;
  raise notice 'PRUEBA TRR1 · todo bien.';
end $$;
reset role;
-- 9 · La vuelta atrás, sobre lo que la prueba acaba de crear: con trabajos guardados se niega; sin ellos, no queda nada y los modelos se siguen marcando.
delete from public.conta_crm_trabajo where account_id = 'c01a0000-0000-4000-8000-00000000000a';
\i supabase/vuelta-atras/20261226T2205_erftwm_trabajo_en_su_modulo.down.sql
\i supabase/vuelta-atras/20261226T2200_erftwm_trabajo_que_se_repite.down.sql
do $$ begin
  if to_regclass('public.conta_crm_trabajo') is not null or exists (select 1 from pg_proc where proname like '%conta_crm_trabajo%')
     or exists (select 1 from pg_trigger where tgrelid = 'public.conta_crm_cliente_modelo_periodo'::regclass and tgname = 'conta_crm_cliente_modelo_periodo_trabajo')
     or exists (select 1 from public.conta_acceso_recurso where recurso ~ '^conta_crm_trabajo') then raise exception 'PRUEBA · 9: queda algo.'; end if;
  update public.conta_crm_cliente_modelo_periodo set estado = estado where account_id = 'c01a0000-0000-4000-8000-00000000000a';
  raise notice 'PRUEBA TRR1 · la vuelta atrás, bien.';
end $$;
rollback;
