-- supabase/staging/sql/20261226_150p72_precio_de_un_mes_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de la 20261226T1700_150p72_precio_de_un_mes, entera en una transacción con
-- ROLLBACK: no queda nada y no se cobra nada. Cuenta A inventada, un cliente inventado y dos cuotas: una con su importe puesto y
-- otra de la tarifa.
--
--   1 · Ensayar no guarda nada. Un mes suelto: vale ese mes y vuelve al de siempre; también con la cuota de la tarifa.
--   2 · Un precio en medio de un descuento parte el descuento sin pisarse; «en adelante» sustituye lo que viene detrás.
--   3 · Quitarlo lo devuelve, y queda apuntado quién lo quitó.
--   4 · La vista lo lleva (precios_mes) y conta_linea_al_mes lo cuenta.
--   5 · Un mes pasado, un mes con la nota emitida, una cuota anual, una por trabajador sin trabajador, sin motivo, otra cuenta y alguien sin permiso: no.
--   6 · La nota solo preparada del mes se quita para rehacerla; la de otro mes, no.
--   7 · Con el mes aprobado, el candado (public._conta_cuota_candado) lo para o lo deja apuntado, para volver a aprobarlo.

\set ON_ERROR_STOP on
begin;
do $$ begin
  if exists (select 1 from public.accounts where id = '00000000-0000-0000-0000-000000000001' and name = 'Folvy Interno')
     and exists (select 1 from public.accounts where id = '51ad1792-6629-4ef7-833a-b57b09a86710') then
    raise exception 'PRUEBA PRECIO: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_linea_precio_guardar(uuid,uuid,date,date,numeric,text,boolean)') is null then raise exception 'PRUEBA PRECIO · 0: falta la 1700 delante.'; end if;
end $$;

create temp table _p (clave text primary key, id uuid) on commit drop;
grant select on _p to authenticated;
do $$
declare a uuid := 'c01a0000-0000-4000-8000-00000000000a'; c uuid; p uuid; s uuid; s2 uuid; x uuid; v_ini date := date_trunc('month', now() at time zone 'Europe/Madrid')::date;
begin
  select id into c from public.company where account_id = a order by id limit 1;
  insert into public.party (account_id, name) values (a, 'Cliente Inventado Precio SL') returning id into p;
  insert into public.conta_servicio (account_id, company_id, clave, nombre, forma) values (a, c, 'prueba_precio_uno', 'Asesoría de prueba', 'fijo_mes') returning id into s;
  insert into public.conta_servicio (account_id, company_id, clave, nombre, forma) values (a, c, 'prueba_precio_dos', 'Laboral de prueba', 'fijo_mes') returning id into s2;
  insert into public.conta_tarifa (account_id, company_id, servicio_id, importe, periodo, desde, origen) values (a, c, s2, 60, 'mes', v_ini - interval '6 months', 'manual');
  insert into _p values ('c', c), ('p', p), ('s', s);
  insert into public.conta_linea (account_id, company_id, party_id, servicio_id, tipo, origen, importe_propio, periodo, desde) values (a, c, p, s, 'cuota', 'manual', 110, 'mes', v_ini - interval '6 months') returning id into x;
  insert into _p values ('propia', x);
  insert into public.conta_linea (account_id, company_id, party_id, servicio_id, tipo, origen, periodo, desde) values (a, c, p, s2, 'cuota', 'manual', 'mes', v_ini - interval '6 months') returning id into x;
  insert into _p values ('tarifa', x);
  insert into public.conta_linea (account_id, company_id, party_id, servicio_id, tipo, origen, importe_propio, periodo, desde) values (a, c, p, s, 'cuota', 'manual', 300, 'anio', v_ini) returning id into x;
  insert into _p values ('anual', x);
  insert into public.conta_servicio (account_id, company_id, clave, nombre, forma) values (a, c, 'prueba_precio_tres', 'Nóminas de prueba', 'por_empleado') returning id into s2;
  insert into public.conta_linea (account_id, company_id, party_id, servicio_id, tipo, origen, importe_propio, periodo, desde) values (a, c, p, s2, 'cuota', 'manual', 20, 'mes', v_ini) returning id into x;
  insert into _p values ('sin_trabajador', x);
end $$;

select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare v_ini date := date_trunc('month', now() at time zone 'Europe/Madrid')::date; m1 date := v_ini + interval '1 month'; m2 date := v_ini + interval '2 months';
        m3 date := v_ini + interval '3 months'; m4 date := v_ini + interval '4 months'; m9 date := v_ini + interval '9 months';
        c uuid := (select id from _p where clave = 'c'); l uuid := (select id from _p where clave = 'propia'); t uuid := (select id from _p where clave = 'tarifa'); r jsonb; n int; v_id uuid;
begin
  -- 1
  r := public.conta_linea_precio_guardar(c, l, m1, m1, 80, 'Un mes flojo');
  if (select count(*) from public.conta_linea_precio_mes where linea_id = l) <> 0 or r->>'frase' not like '%80,00 € en vez de 110,00 €%vuelve a 110,00 €%' then raise exception 'PRUEBA PRECIO · 1: el ensayo guarda o no lo dice bien: %', r; end if;
  perform public.conta_linea_precio_guardar(c, l, m1, m1, 80, 'Un mes flojo', false);
  perform public.conta_linea_precio_guardar(c, t, m1, m1, 0, 'Regalo de bienvenida', false);
  if (public.conta_linea_al_mes(l, v_ini), public.conta_linea_al_mes(l, m1), public.conta_linea_al_mes(l, m2)) is distinct from (110::numeric, 80::numeric, 110::numeric)
     or (public.conta_linea_al_mes(t, v_ini), public.conta_linea_al_mes(t, m1), public.conta_linea_al_mes(t, m2)) is distinct from (60::numeric, 0::numeric, 60::numeric) then
    raise exception 'PRUEBA PRECIO · 1: % % % / % %', public.conta_linea_al_mes(l, v_ini), public.conta_linea_al_mes(l, m1), public.conta_linea_al_mes(l, m2), public.conta_linea_al_mes(t, m1), public.conta_linea_al_mes(t, m2);
  end if;
  -- 2
  perform public.conta_linea_precio_guardar(c, l, m1, m4, 90, 'Descuento de cuatro meses', false);
  perform public.conta_linea_precio_guardar(c, l, m2, m2, 50, 'Solo ese mes', false);
  if (select array_agg(public.conta_linea_al_mes(l, (v_ini + make_interval(months => g))::date) order by g) from generate_series(0, 5) g) is distinct from array[110, 90, 50, 90, 90, 110]::numeric[] then
    raise exception 'PRUEBA PRECIO · 2: el descuento partido no sale bien: %', (select array_agg(public.conta_linea_al_mes(l, (v_ini + make_interval(months => g))::date) order by g) from generate_series(0, 5) g);
  end if;
  perform public.conta_linea_precio_guardar(c, l, m3, null, 130, 'Más trabajo', false);
  if (select array_agg(public.conta_linea_al_mes(l, (v_ini + make_interval(months => g))::date) order by g) from generate_series(0, 5) g) is distinct from array[110, 90, 50, 130, 130, 130]::numeric[] then raise exception 'PRUEBA PRECIO · 2: en adelante'; end if;
  select count(*) into n from public.conta_linea_precio_mes a join public.conta_linea_precio_mes b on a.linea_id = b.linea_id and a.id < b.id and a.quitado_at is null and b.quitado_at is null
     and a.desde <= coalesce(b.hasta, 'infinity') and b.desde <= coalesce(a.hasta, 'infinity');
  if n > 0 then raise exception 'PRUEBA PRECIO · 2: hay precios que se pisan (%)', n; end if;
  -- 4
  if (select jsonb_array_length(precios_mes) from public.conta_consulta_asignacion where id = 'linea:' || l) <> 3 then raise exception 'PRUEBA PRECIO · 4: la vista'; end if;
  -- 3
  select id into v_id from public.conta_linea_precio_mes where linea_id = l and quitado_at is null and desde = m3;
  r := public.conta_linea_precio_quitar(c, v_id);
  if public.conta_linea_al_mes(l, m9) <> 130 then raise exception 'PRUEBA PRECIO · 3: ensayar ya lo quita'; end if;
  perform public.conta_linea_precio_quitar(c, v_id, false);
  if public.conta_linea_al_mes(l, m9) <> 110 or (select quitado_por_name from public.conta_linea_precio_mes where id = v_id) is null then raise exception 'PRUEBA PRECIO · 3: no lo quita o no dice quién'; end if;
  -- 5
  begin perform public.conta_linea_precio_guardar(c, l, (v_ini - interval '1 month')::date, v_ini, 1, 'Pasado'); raise exception 'PRUEBA PRECIO · 5: un mes pasado'; exception when sqlstate '22023' then null; end;
  begin perform public.conta_linea_precio_guardar(c, l, m1, m1, 1, '  '); raise exception 'PRUEBA PRECIO · 5: sin motivo'; exception when sqlstate '22023' then null; end;
  begin perform public.conta_linea_precio_guardar(c, (select id from _p where clave = 'anual'), m1, m1, 1, 'Anual'); raise exception 'PRUEBA PRECIO · 5 anual' using errcode = 'XX001';
  exception when sqlstate 'P0001' then null; end;
  begin perform public.conta_linea_precio_guardar(c, (select id from _p where clave = 'sin_trabajador'), m1, m1, 1, 'Sin trabajador'); raise exception 'PRUEBA PRECIO · 5 sin trabajador' using errcode = 'XX001';
  exception when sqlstate 'P0001' then null; end;
  begin insert into public.conta_linea_precio_mes (account_id, company_id, party_id, linea_id, desde, importe, motivo) values ('c01a0000-0000-4000-8000-00000000000a', c, (select id from _p where clave = 'p'), l, m9, 1, 'A mano');
    raise exception 'PRUEBA PRECIO · 5: se escribe a mano'; exception when insufficient_privilege then null; end;
end $$;

reset role;
do $$
declare v_ini date := date_trunc('month', now() at time zone 'Europe/Madrid')::date; m1 date := v_ini + interval '1 month'; m2 date := v_ini + interval '2 months'; a uuid := 'c01a0000-0000-4000-8000-00000000000a';
        c uuid := (select id from _p where clave = 'c'); p uuid := (select id from _p where clave = 'p'); l uuid := (select id from _p where clave = 'propia');
begin
  insert into public.conta_recibo (account_id, company_id, party_id, mes, clave, total_cent) values (a, c, p, to_char(m1, 'YYYY-MM'), 'recibo:' || c || ':' || p || ':' || to_char(m1, 'YYYY-MM'), 100);
  insert into public.conta_recibo (account_id, company_id, party_id, mes, clave, total_cent, estado, numero, emitida_at)
    values (a, c, p, to_char(m2, 'YYYY-MM'), 'recibo:' || c || ':' || p || ':' || to_char(m2, 'YYYY-MM'), 100, 'preparado', 'NC-' || to_char(m2, 'YYYY') || '-99999', now());
end $$;
set local role authenticated;
do $$
declare v_ini date := date_trunc('month', now() at time zone 'Europe/Madrid')::date; m1 date := v_ini + interval '1 month'; m2 date := v_ini + interval '2 months';
        c uuid := (select id from _p where clave = 'c'); l uuid := (select id from _p where clave = 'propia'); r jsonb;
begin
  begin perform public.conta_linea_precio_guardar(c, l, m1, null, 1, 'Con nota emitida'); raise exception 'PRUEBA PRECIO · 5 nota emitida' using errcode = 'XX001'; exception when sqlstate 'P0001' then null; end;
  r := public.conta_linea_precio_guardar(c, l, m1, m1, 70, 'Otro mes flojo', false);
  if r->>'frase' not like '%vuelve a preparar el cobro%' then raise exception 'PRUEBA PRECIO · 6: no avisa de la nota preparada: %', r; end if;
end $$;
reset role;
do $$ begin
  if (select array_agg(numero is not null) from public.conta_recibo where party_id = (select id from _p where clave = 'p')) is distinct from array[true] then raise exception 'PRUEBA PRECIO · 6: las notas'; end if;
end $$;

-- 7 · Con el mes aprobado: lo cambia quien aprueba, y queda apuntado; el servidor solo no puede quitarlo.
do $$
declare m1 date := date_trunc('month', now() at time zone 'Europe/Madrid')::date + interval '1 month'; c uuid := (select id from _p where clave = 'c'); l uuid := (select id from _p where clave = 'propia'); n int;
begin
  update public.conta_cuota_aprobacion set estado = 'sustituida' where company_id = c and mes = to_char(m1, 'YYYY-MM') and estado = 'vigente';
  insert into public.conta_cuota_aprobacion (account_id, company_id, mes, clientes, huella, total_cent, n, n_cuotas)
    values ('c01a0000-0000-4000-8000-00000000000a', c, to_char(m1, 'YYYY-MM'), jsonb_build_array(jsonb_build_object('party_id', (select id from _p where clave = 'p'))), '{}', 0, 1, 1);
  perform set_config('request.jwt.claims', '', true);
  begin update public.conta_linea_precio_mes set quitado_at = now() where linea_id = l and quitado_at is null and desde = m1; raise exception 'PRUEBA PRECIO · 7: el servidor lo cambia sin motivo' using errcode = 'XX001';
  exception when insufficient_privilege then null; end;
  perform set_config('conta.cuota_tanda', 'prueba', true);
  update public.conta_linea_precio_mes set quitado_at = now() where linea_id = l and quitado_at is null and desde = m1;
  select count(*) into n from public.conta_cuota_cambio_tras_aprobar where tabla = 'conta_linea_precio_mes' and linea_id = l and mes = to_char(m1, 'YYYY-MM');
  if n <> 1 then raise exception 'PRUEBA PRECIO · 7: el cambio tras aprobar no queda apuntado (%)', n; end if;
end $$;

-- 5 · Otra cuenta: ni lee ni escribe.
select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ begin
  if exists (select 1 from public.conta_linea_precio_mes where linea_id = (select id from _p where clave = 'propia')) then raise exception 'PRUEBA PRECIO · 5: otra cuenta lo lee'; end if;
  begin perform public.conta_linea_precio_guardar((select id from _p where clave = 'c'), (select id from _p where clave = 'propia'), current_date, null, 1, 'Ajeno'); raise exception 'PRUEBA PRECIO · 5: otra cuenta'; exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
\echo 'PRUEBA PRECIO DE UN MES: OK'
