-- supabase/staging/sql/20261228_3qywnx_qbo_espera_devoluciones_prueba.sql
--
-- sin usuario: lo que cambia solo lo llama el servidor (service_role); la prueba entra con ese papel en la sesión y comprueba que authenticated y anon no pueden.
-- SOLO STAGING. Prueba de 20261228T1000_3qywnx_qbo_espera_devoluciones, en la cuenta A de pruebas, con cargos inventados (T11), y ROLLBACK: staging no cambia.
--   1. La 1000, dos veces. De cada cargo, si está cobrado, qué día sale y si espera; sin días de espera, ninguno espera; lo del banco no se pregunta.
--   2. Al pedir, un cargo que espera no se factura y dice su día; uno devuelto sigue sin facturarse por lo suyo (F15). Nadie más que el servidor pregunta.
--   3. «Cobrado sin factura» dice el día, solo con la llave de emitir encendida; el control diario no lo cuenta mientras espera.
--   4. En febrero, con un cargo de enero esperando: no se pide nada de febrero hasta que tiene factura (o el 16), aunque ya no espere: así hay
--      tiempo de arreglarlo. Sin la lectura de GoCardless de hoy, no se pide nada. Lo que no va a salir solo no promete día.
--      El botón «Envío automático» (_conta_envio_solo_pendientes) cuenta lo del mes anterior hasta el día 15.
--   5. La vuelta atrás deja las cuatro funciones byte a byte como estaban, y otra vez la 1000.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA EDQ: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
set local lock_timeout = '120s';
-- Con el día puesto en enero de 2027 (lo anterior no lo emite la vuelta).
create or replace function public._conta_qbo_hoy() returns date language sql stable as $$ select date '2027-01-20' $$;
create temp table _edq (f text primary key, h text) on commit drop;
insert into _edq select p.oid::regprocedure::text, md5(p.prosrc) from pg_proc p
 where p.oid in ('public._conta_cobro_en_espera(uuid,date)'::regprocedure, 'public._conta_cobrado_sin_factura(uuid,date)'::regprocedure, 'public.conta_qbo_solo_como(uuid,text,jsonb)'::regprocedure,
   'public._conta_envio_solo_pendientes(uuid)'::regprocedure);

\i supabase/migrations/20261228T1000_3qywnx_qbo_espera_devoluciones.sql
\i supabase/migrations/20261228T1000_3qywnx_qbo_espera_devoluciones.sql

do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_adm constant uuid := 'c01a0000-0000-4000-8000-0000000000a1';
        e uuid; hoy constant date := '2027-01-20'; r jsonb; v_t text; v_n int; v_err text;
begin
  select c.id into e from public.company c where c.account_id = v_acc order by c.created_at limit 1;
  if e is null then raise exception 'PRUEBA EDQ: la cuenta A no tiene empresa.'; end if;
  insert into public.conta_gestoria_ajustes (company_id, account_id, factura_espera_dias) values (e, v_acc, 5) on conflict (company_id) do update set factura_espera_dias = 5;
  insert into public.conta_gc_cobro (company_id, account_id, gc_id, estado, fecha, importe) values
    (e, v_acc, 'PMEDQNUEVO', 'confirmed', hoy - 1, 60.50), (e, v_acc, 'PMEDQVIEJO', 'paid_out', hoy - 30, 24.20), (e, v_acc, 'PMEDQDEVUELTO', 'charged_back', hoy - 1, 12.10);

  insert into public.conta_cobro_gocardless (company_id, account_id, entorno, ultima_lectura_at) values (e, v_acc, 'pruebas', '2027-01-20 04:00+01') on conflict (company_id) do update set ultima_lectura_at = excluded.ultima_lectura_at;

  -- 1
  select string_agg(format('%s:%s:%s:%s', s.clave, s.cobrado, s.espera, s.cent), ' ' order by s.clave) into v_t
    from public._conta_qbo_solo_salida(e, array['PMEDQNUEVO', 'PMEDQNUEVO:l2', 'PMEDQVIEJO', 'PMEDQDEVUELTO', 'PMEDQNOESTA', 'mov:x', 'tpv:y']) s;
  if v_t <> 'PMEDQDEVUELTO:f:f:1210 PMEDQNOESTA:f:f: PMEDQNUEVO:t:t:6050 PMEDQNUEVO:l2:t:t:6050 PMEDQVIEJO:t:f:2420' then raise exception 'EDQ · 1: %', v_t; end if;
  if (select s.sale_el from public._conta_qbo_solo_salida(e, array['PMEDQNUEVO']) s) <> public._conta_cobro_factura_dia(e, (hoy - 1)::timestamp at time zone 'Europe/Madrid', hoy - 1) then
    raise exception 'EDQ · 1: el día no es el de Anny.';
  end if;
  update public.conta_gestoria_ajustes set factura_espera_dias = null where company_id = e;
  if exists (select 1 from public._conta_qbo_solo_salida(e, array['PMEDQNUEVO']) s where s.espera or s.sale_el is not null) then raise exception 'EDQ · 1: sin días de espera, no espera.'; end if;
  update public.conta_gestoria_ajustes set factura_espera_dias = 5 where company_id = e;
  if has_function_privilege('authenticated', 'public._conta_qbo_solo_salida(uuid,text[])', 'execute') or has_function_privilege('anon', 'public._conta_qbo_solo_salida(uuid,text[])', 'execute') then
    raise exception 'EDQ · 1: solo el servidor.';
  end if;
  raise notice 'EDQ · 1: carga dos veces y dice qué espera. OK';

  -- 2
  insert into public.conta_qbo_solo (company_id, account_id, emitir, actuar_como) values (e, v_acc, true, v_adm)
  on conflict (company_id) do update set emitir = true, actuar_como = v_adm;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  r := public.conta_qbo_solo_como(e, 'pedir', jsonb_build_object('mes', to_char(hoy, 'YYYY-MM'), 'fuera', '[]'::jsonb, 'facturas', jsonb_build_array(
    jsonb_build_object('cliente', 1, 'total_cent', 8470, 'cobros', jsonb_build_array('PMEDQVIEJO', 'PMEDQNUEVO')), jsonb_build_object('cliente', 2, 'total_cent', 1210, 'cobros', jsonb_build_array('PMEDQDEVUELTO')))));
  if (r->>'pedido')::boolean or jsonb_array_length(r->'quitadas') <> 2 or r->'quitadas'->0->>'porque' not like 'El cargo PMEDQNUEVO espera por si el banco lo devuelve: su factura sale el %'
     or r->'quitadas'->1->>'porque' not like '%charged_back%' then raise exception 'EDQ · 2: %', r; end if;
  -- Lo que ya no espera pasa esta puerta (lo de después, la emisión, tiene su propia prueba).
  begin
    r := public.conta_qbo_solo_como(e, 'pedir', jsonb_build_object('mes', to_char(hoy, 'YYYY-MM'), 'facturas', jsonb_build_array(jsonb_build_object('cliente', 1, 'total_cent', 2420, 'cobros', jsonb_build_array('PMEDQVIEJO')))));
    v_err := r::text;
  exception when others then v_err := sqlerrm; end;
  if v_err like '%espera por si%' then raise exception 'EDQ · 2: el que ya no espera, tampoco sale: %', v_err; end if;
  perform set_config('request.jwt.claims', '', true);
  raise notice 'EDQ · 2: al pedir, lo que espera no se factura. OK';

  -- 3
  insert into public.conta_cobro_emision (company_id, account_id, clave, mes, tipo, entra) values (e, v_acc, 'PMEDQNUEVO', to_char(hoy, 'YYYY-MM'), 'gc', true), (e, v_acc, 'PMEDQVIEJO', to_char(hoy, 'YYYY-MM'), 'gc', true);
  -- Sin su línea de la serie 1 no va a salir sola: no promete día.
  if exists (select 1 from public._conta_cobro_en_espera(e, hoy) x where x.gc_id like 'PMEDQ%') then raise exception 'EDQ · 3: sin línea en la serie 1 no sale sola.'; end if;
  insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, concepto, serie, texto, base, total, estado, solo_sumied) values
    (e, v_acc, 'PMEDQNUEVO', to_char(hoy, 'YYYY-MM'), 1, '00001', '1', 'Cuota inventada', 50, 60.50, 'mandada', true), (e, v_acc, 'PMEDQVIEJO', to_char(hoy, 'YYYY-MM'), 1, '00001', '1', 'Cuota inventada', 20, 24.20, 'mandada', true);
  select x.motivo into v_t from public._conta_cobrado_sin_factura(e, hoy - 40) x where x.clave = 'PMEDQNUEVO';
  if v_t is null or v_t not like 'Espera por si el banco lo devuelve: su factura sale sola el %' then raise exception 'EDQ · 3: el motivo dice «%».', v_t; end if;
  select x.motivo into v_t from public._conta_cobrado_sin_factura(e, hoy - 40) x where x.clave = 'PMEDQVIEJO';
  if v_t is null or v_t like 'Espera%' then raise exception 'EDQ · 3: el viejo ya no espera (%).', v_t; end if;
  select count(*) into v_n from public._conta_cobro_en_espera(e, hoy) x where x.gc_id like 'PMEDQ%';
  if v_n <> 1 then raise exception 'EDQ · 3: esperan % y era 1.', v_n; end if;
  update public.conta_qbo_solo set emitir = false where company_id = e;
  if exists (select 1 from public._conta_cobro_en_espera(e, hoy) x where x.gc_id like 'PMEDQ%') then raise exception 'EDQ · 3: con la llave apagada nadie lo factura solo: tiene que avisar.'; end if;
  raise notice 'EDQ · 3: «Cobrado sin factura» dice el día, solo con la emisión sola encendida. OK';
end $$;

-- 4 · Con la fecha puesta en febrero de 2027.
create or replace function public._conta_qbo_hoy() returns date language sql stable as $$ select date '2027-02-03' $$;
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_adm constant uuid := 'c01a0000-0000-4000-8000-0000000000a1'; e uuid; r jsonb; f jsonb;
begin
  select c.id into e from public.company c where c.account_id = v_acc order by c.created_at limit 1;
  update public.conta_qbo_solo set emitir = true, actuar_como = v_adm where company_id = e;
  update public.conta_cobro_gocardless set ultima_lectura_at = '2027-02-03 04:00+01' where company_id = e;
  delete from public.conta_cegid_incidencia where company_id = e and gc_cobro_id in ('PMEDQNUEVO', 'PMEDQVIEJO');
  insert into public.conta_gc_cobro (company_id, account_id, gc_id, estado, fecha, importe) values (e, v_acc, 'PMEDQENERO', 'confirmed', '2027-01-28', 36.30), (e, v_acc, 'PMEDQOTRAVEZ', 'confirmed', '2027-02-02', 12.10);
  insert into public.conta_cobro_emision (company_id, account_id, clave, mes, tipo, entra) values (e, v_acc, 'PMEDQENERO', '2027-01', 'gc', true), (e, v_acc, 'PMEDQOTRAVEZ', '2027-01', 'gc', true);
  insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, concepto, serie, texto, base, total, estado, solo_sumied) values
    (e, v_acc, 'PMEDQENERO', '2027-01', 1, '00001', '1', 'Cuota inventada', 30, 36.30, 'mandada', true), (e, v_acc, 'PMEDQOTRAVEZ', '2027-01', 1, '00001', '1', 'Cuota inventada', 10, 12.10, 'mandada', true);
  f := jsonb_build_array(jsonb_build_object('cliente', 1, 'total_cent', 1210, 'cobros', jsonb_build_array('mov:inventado')));
  r := public._conta_qbo_solo_frena(e, '2027-02', f);
  if (r->>'espera')::boolean is not true or r->>'porque' not like 'Del mes anterior (2027-01) queda 1 cargo por facturar: 1 espera por si el banco lo devuelve, hasta el 05/02/2027.%' then raise exception 'EDQ · 4: febrero no espera a enero: %', r; end if;
  if public._conta_qbo_solo_frena(e, '2027-01', f) is not null then raise exception 'EDQ · 4: enero no se espera a sí mismo.'; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  r := public.conta_qbo_solo_como(e, 'pedir', jsonb_build_object('mes', '2027-02', 'facturas', f));
  if (r->>'pedido')::boolean or r->'frena'->>'espera' <> 'true' then raise exception 'EDQ · 4: la puerta no para: %', r; end if;
  perform set_config('request.jwt.claims', '', true);
  if (select string_agg(x.gc_id, ',' order by x.gc_id) from public._conta_cobro_en_espera(e, '2027-02-03') x where x.gc_id in ('PMEDQENERO', 'PMEDQOTRAVEZ')) is distinct from 'PMEDQENERO' then raise exception 'EDQ · 4: promete día a quien no sale solo.'; end if;
  -- El día en que ya no espera, sin su factura todavía: febrero sigue detrás, y ahora es para mirarlo.
  create or replace function public._conta_qbo_hoy() returns date language sql stable as 'select date ''2027-02-05''';
  r := public._conta_qbo_solo_frena(e, '2027-02', f);
  if r->>'espera' <> 'false' or r->>'porque' not like 'Del mes anterior (2027-01) queda 1 cargo por facturar: 1 no ha podido salir%' then raise exception 'EDQ · 4: enero sin salir no frena: %', r; end if;
  -- Sin la lectura de hoy, nada que lleve un cargo de GoCardless.
  r := public._conta_qbo_solo_frena(e, '2027-01', jsonb_build_array(jsonb_build_object('cobros', jsonb_build_array('PMEDQENERO'))));
  if r->>'porque' not like 'GoCardless no se ha leído hoy (la última lectura es del 03/02/2027)%' then raise exception 'EDQ · 4: sin lectura de hoy: %', r; end if;
  if has_function_privilege('authenticated', 'public._conta_qbo_solo_frena(uuid,text,jsonb)', 'execute') or has_function_privilege('anon', 'public._conta_qbo_mes_abierto(uuid,text)', 'execute') then raise exception 'EDQ · 4: solo el servidor.'; end if;
  if not public._conta_qbo_mes_abierto(e, '2027-01') then raise exception 'EDQ · 4: enero aún se puede facturar.'; end if;
  -- El que se volvió a pasar en febrero no sale con fecha de enero, aunque ya no espere.
  create or replace function public._conta_qbo_hoy() returns date language sql stable as 'select date ''2027-02-11''';
  update public.conta_cobro_gocardless set ultima_lectura_at = '2027-02-11 04:00+01' where company_id = e;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  r := public.conta_qbo_solo_como(e, 'pedir', jsonb_build_object('mes', '2027-01', 'facturas', jsonb_build_array(jsonb_build_object('cliente', 1, 'total_cent', 1210, 'cobros', jsonb_build_array('PMEDQOTRAVEZ')))));
  if (r->>'pedido')::boolean or r->'quitadas'->0->>'porque' not like 'El cargo PMEDQOTRAVEZ se cobró el 02/02/2027, después de acabar el mes%' then raise exception 'EDQ · 4: vuelto a pasar: %', r; end if;
  perform set_config('request.jwt.claims', '', true);
  -- Dejado aparte por una persona («No se factura»), ya no frena.
  insert into public.conta_factura_correccion (company_id, account_id, mes, cliente, serie, clave, tipo, datos) values (e, v_acc, '2027-01-01', 1, '1', 'PMEDQENERO', 'no_se_factura', '{}'::jsonb);
  if public._conta_qbo_solo_frena(e, '2027-02', f) is not null then raise exception 'EDQ · 4: lo que no se factura no frena.'; end if;
  delete from public.conta_factura_correccion where company_id = e and clave = 'PMEDQENERO';
  create or replace function public._conta_qbo_hoy() returns date language sql stable as 'select date ''2027-02-16''';
  if public._conta_qbo_mes_abierto(e, '2027-01') or public._conta_qbo_solo_frena(e, '2027-02', f) is not null then raise exception 'EDQ · 4: desde el 16, enero ya no frena.'; end if;
  raise notice 'EDQ · 4: lo del mes anterior va delante, y nada sin la lectura de hoy. OK';
end $$;

-- 5
\i supabase/vuelta-atras/20261228T1000_3qywnx_qbo_espera_devoluciones.down.sql
do $$ begin
  if exists (select 1 from _edq q join pg_proc p on p.oid::regprocedure::text = q.f where md5(p.prosrc) <> q.h) or (select count(*) from _edq) <> 4 then raise exception 'EDQ · 5: alguna función no ha vuelto como estaba.'; end if;
  if to_regprocedure('public._conta_qbo_solo_salida(uuid,text[])') is not null or to_regprocedure('public._conta_qbo_solo_frena(uuid,text,jsonb)') is not null or to_regprocedure('public._conta_qbo_mes_abierto(uuid,text)') is not null then raise exception 'EDQ · 5: una función nueva sigue.'; end if;
end $$;
\i supabase/migrations/20261228T1000_3qywnx_qbo_espera_devoluciones.sql
do $$ begin
  if to_regprocedure('public._conta_qbo_solo_salida(uuid,text[])') is null then raise exception 'EDQ · 5: no ha vuelto a entrar.'; end if;
  raise notice 'EDQ · 5: la vuelta atrás y otra vez la 1000. OK';
end $$;
rollback;
