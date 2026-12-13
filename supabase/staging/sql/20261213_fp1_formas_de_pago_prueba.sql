-- supabase/staging/sql/20261213_fp1_formas_de_pago_prueba.sql
--
-- SOLO STAGING. Prueba del FP1 (20261213T0805_fp1_formas_de_pago y 20261213T0806_fp1_prefijo_pedido), que el ensayo de
-- staging pone delante en la misma sesión. Todo en una transacción con ROLLBACK: staging no cambia. Nombra lo que
-- cambia y lo nuevo: public.conta_enlace_pago_pedido(text,numeric) (cambia: el prefijo), public.conta_formas_pago(uuid),
-- public.conta_forma_pago_guardar(uuid,text,boolean,boolean,integer,text), public.conta_cobro_redsys_prefijo_guardar(uuid,text,text),
-- la tabla public.conta_forma_pago y la columna public.conta_cobro_redsys.pedido_prefijo.
--
-- En la gestoría de la cuenta del núcleo (semilla K02), como su usuario. El TPV es el de pruebas
-- público de Redsys (999008881); el cliente y la factura, inventados (T11). Por sus CAMINOS:
--   1. Sin TPV: tarjeta y Bizum «falta»; efectivo «a_mano»; Apple Pay, PayPal y plazos «sin_hacer». Ninguna clave a la vista.
--   2. Con el TPV guardado en pruebas: tarjeta «pruebas»; Bizum marcado en el TPV, «pruebas».
--   3. Lo que decide la empresa: encender PayPal no se puede (sin hacer); la tarjeta en pruebas no sale en el aviso;
--      apagar el efectivo se guarda y se lee (con su frase).
--   4. El prefijo: «12a» no; «7» sí, con su frase, y se lee en el catálogo.
--   5. El número de pedido (conta_enlace_pago_pedido, como conta-pago): con prefijo «7», 12 cifras que empiezan por 7;
--      sin prefijo, 12 cifras que empiezan por la fecha y la hora de Madrid (como antes: la vara de antes, regla 31).
--   6. La vuelta atrás: el pedido vuelve al del S01 y se quitan la tabla, la columna y las funciones nuevas.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA FP1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_formas_pago(uuid)') is null then raise exception 'PRUEBA FP1 · 0: falta la 0805 delante.'; end if;
  if strpos(pg_get_functiondef('public.conta_enlace_pago_pedido(text,numeric)'::regprocedure), 'pedido_prefijo') = 0 then
    raise exception 'PRUEBA FP1 · 0: falta la 0806 delante.';
  end if;
  if not exists (select 1 from public.company where id = 'c0e20000-0000-4000-8000-0000000000e3') then
    raise exception 'PRUEBA FP1 · 0: falta la gestoría del núcleo (seed_k02_nucleo_staging.sql).';
  end if;
end $$;
set local statement_timeout = '120s';
set local lock_timeout = '120s';

create temp table _fp (clave text primary key, v text) on commit drop;
grant select, insert, update on _fp to authenticated, anon, service_role;
insert into _fp values ('cuenta', 'c0e20000-0000-4000-8000-0000000000e0'), ('empresa', 'c0e20000-0000-4000-8000-0000000000e3');

-- Empezar sin TPV ni decisiones de esa empresa (dentro de la transacción: el ROLLBACK lo devuelve).
delete from public.conta_cobro_redsys where company_id = 'c0e20000-0000-4000-8000-0000000000e3';
delete from public.conta_cobro_stripe where company_id = 'c0e20000-0000-4000-8000-0000000000e3';

create or replace function pg_temp.forma(p jsonb, f text) returns jsonb language sql as $$
  select x from jsonb_array_elements(p -> 'formas') x where x ->> 'forma' = f
$$;

-- ── 1 · Sin TPV ──────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', json_build_object('sub', 'c0e20000-0000-4000-8000-0000000000e1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare x jsonb := public.conta_formas_pago((select v::uuid from _fp where clave = 'empresa'));
begin
  if jsonb_array_length(x -> 'formas') <> 9 then raise exception 'PRUEBA FP1 · 1: el catálogo tiene % formas.', jsonb_array_length(x -> 'formas'); end if;
  if pg_temp.forma(x, 'tarjeta') ->> 'estado' <> 'falta' or pg_temp.forma(x, 'bizum') ->> 'estado' <> 'falta' then
    raise exception 'PRUEBA FP1 · 1: sin TPV, tarjeta y Bizum dan % y %.', pg_temp.forma(x, 'tarjeta'), pg_temp.forma(x, 'bizum');
  end if;
  if pg_temp.forma(x, 'efectivo') ->> 'estado' <> 'a_mano' or (pg_temp.forma(x, 'efectivo') ->> 'encendida')::boolean is not true then
    raise exception 'PRUEBA FP1 · 1: el efectivo da %.', pg_temp.forma(x, 'efectivo');
  end if;
  if pg_temp.forma(x, 'apple_google') ->> 'estado' <> 'sin_hacer' or pg_temp.forma(x, 'paypal') ->> 'estado' <> 'sin_hacer'
     or pg_temp.forma(x, 'plazos') ->> 'estado' <> 'sin_hacer' or (pg_temp.forma(x, 'paypal') ->> 'encendida')::boolean then
    raise exception 'PRUEBA FP1 · 1: lo que no está hecho da %.', x;
  end if;
  raise notice 'PRUEBA FP1 · 1: sin TPV, tarjeta y Bizum «falta»; efectivo a mano y encendido; Apple Pay, PayPal y plazos sin hacer.';
end $$;
reset role;

-- ── 2 · Con el TPV guardado en pruebas ───────────────────────────────────────
-- La fila, como la deja conta_cobro_redsys_guardar en pruebas (modo prueba, sin cobrar), con una referencia de clave
-- inventada: la clave de verdad va a Vault y aquí no hace falta (el catálogo nunca la lee).
insert into public.conta_cobro_redsys (company_id, account_id, comercio, terminal, clave_ref, bizum, en_enlace, modo, cobra, updated_by_name)
values ('c0e20000-0000-4000-8000-0000000000e3', 'c0e20000-0000-4000-8000-0000000000e0', '999008881', '1', gen_random_uuid(), true, true, 'prueba', false, 'Prueba FP1');
insert into _fp select 'ref', clave_ref::text from public.conta_cobro_redsys where company_id = 'c0e20000-0000-4000-8000-0000000000e3';
select set_config('request.jwt.claims', json_build_object('sub', 'c0e20000-0000-4000-8000-0000000000e1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare x jsonb := public.conta_formas_pago((select v::uuid from _fp where clave = 'empresa'));
begin
  if pg_temp.forma(x, 'tarjeta') ->> 'estado' <> 'pruebas' or pg_temp.forma(x, 'bizum') ->> 'estado' <> 'pruebas'
     or (pg_temp.forma(x, 'tarjeta') ->> 'con_tpv')::boolean is not true then
    raise exception 'PRUEBA FP1 · 2: con el TPV en pruebas, tarjeta y Bizum dan % y %.', pg_temp.forma(x, 'tarjeta'), pg_temp.forma(x, 'bizum');
  end if;
  if (pg_temp.forma(x, 'tarjeta') ->> 'en_aviso')::boolean then raise exception 'PRUEBA FP1 · 2: la tarjeta en pruebas sale en el aviso.'; end if;
  if x::text like '%' || (select v from _fp where clave = 'ref') || '%' then
    raise exception 'PRUEBA FP1 · 2: el catálogo enseña la referencia de la clave.';
  end if;
  raise notice 'PRUEBA FP1 · 2: con el TPV en pruebas, tarjeta y Bizum «pruebas», sin salir en el aviso y sin enseñar la clave.';
end $$;

-- ── 3 · Lo que decide la empresa ─────────────────────────────────────────────
do $$
declare e uuid := (select v::uuid from _fp where clave = 'empresa'); x jsonb; v_err text;
begin
  begin perform public.conta_forma_pago_guardar(e, 'paypal', true, false, null, 'Prueba FP1'); exception when others then v_err := sqlerrm; end;
  if v_err is distinct from 'PayPal aún no está en Sumied: no se puede encender.' then raise exception 'PRUEBA FP1 · 3: encender PayPal dio «%».', v_err; end if;
  v_err := null;
  begin perform public.conta_forma_pago_guardar(e, 'tarjeta', true, true, null, 'Prueba FP1'); exception when others then v_err := sqlerrm; end;
  if v_err not like 'Tarjeta por enlace no sale en el aviso hasta que funcione de verdad:%' then raise exception 'PRUEBA FP1 · 3: la tarjeta en pruebas al aviso dio «%».', v_err; end if;
  x := public.conta_forma_pago_guardar(e, 'efectivo', false, false, 7, 'Prueba FP1');
  if x ->> 'texto' <> 'Guardado. Efectivo o pago en la oficina: apagada.' then raise exception 'PRUEBA FP1 · 3: apagar el efectivo dijo %.', x; end if;
  x := public.conta_formas_pago(e);
  if (pg_temp.forma(x, 'efectivo') ->> 'encendida')::boolean or pg_temp.forma(x, 'efectivo') -> 'decidido' ->> 'por' <> 'Prueba FP1' then
    raise exception 'PRUEBA FP1 · 3: el efectivo apagado se lee %.', pg_temp.forma(x, 'efectivo');
  end if;
  raise notice 'PRUEBA FP1 · 3: PayPal no se enciende, la tarjeta en pruebas no va al aviso y el efectivo apagado se guarda con quién.';
end $$;

-- ── 4 · El prefijo ───────────────────────────────────────────────────────────
do $$
declare e uuid := (select v::uuid from _fp where clave = 'empresa'); x jsonb; v_err text;
begin
  begin perform public.conta_cobro_redsys_prefijo_guardar(e, '12a', 'Prueba FP1'); exception when others then v_err := sqlerrm; end;
  if v_err is distinct from 'El prefijo son de 1 a 4 cifras.' then raise exception 'PRUEBA FP1 · 4: «12a» dio «%».', v_err; end if;
  x := public.conta_cobro_redsys_prefijo_guardar(e, ' 7 ', 'Prueba FP1');
  if x ->> 'texto' <> 'Guardado. Los pedidos de Sumied empiezan por 7.' then raise exception 'PRUEBA FP1 · 4: el prefijo dijo %.', x; end if;
  if pg_temp.forma(public.conta_formas_pago(e), 'tarjeta') ->> 'prefijo' <> '7' then raise exception 'PRUEBA FP1 · 4: el catálogo no lee el prefijo.'; end if;
  raise notice 'PRUEBA FP1 · 4: «12a» no; «7» sí, y se lee en el catálogo.';
end $$;
reset role;

-- ── 5 · El número de pedido ──────────────────────────────────────────────────
do $$
declare a uuid := (select v::uuid from _fp where clave = 'cuenta'); e uuid := (select v::uuid from _fp where clave = 'empresa');
        tra uuid := (select id from public.payment_method where code = 'transferencia' and account_id is null limit 1); s uuid; f uuid;
begin
  insert into public.party (account_id, name, tax_id) values (a, 'Cliente FP1 Prefijo', 'B00000562') returning id into s;
  insert into public.customer_invoice (account_id, company_id, status, origin, series_code, fiscal_year, number, number_text, issue_date, due_date,
                                       party_id, customer, payment_method_id, email_to, base, tax, total)
  values (a, e, 'emitida', 'a_mano', 'FP1P', 2026, 1, 'FP1P-1', public.conta_hoy() - 5, public.conta_hoy() + 10, s,
          jsonb_build_object('nombre', 'Cliente FP1 Prefijo'), tra, 'pagos@cliente-fp1.example', 100.00, 21.00, 121.00)
  returning id into f;
  insert into public.conta_enlace_pago (account_id, company_id, invoice_id, token) values (a, e, f, repeat('fa', 32));
end $$;
set local role service_role;
do $$
declare v_hora text := to_char(now() at time zone 'Europe/Madrid', 'YYMMDDHH24'); p1 text := public.conta_enlace_pago_pedido(repeat('fa', 32), 121.00);
begin
  if p1 !~ '^7[0-9]{11}$' or substr(p1, 2, 7) <> right(v_hora, 7) then raise exception 'PRUEBA FP1 · 5: con prefijo 7, el pedido es %.', p1; end if;
  insert into _fp values ('p1', p1);
end $$;
reset role;
update public.conta_cobro_redsys set pedido_prefijo = null where company_id = (select v::uuid from _fp where clave = 'empresa');
set local role service_role;
do $$
declare v_hora text := to_char(now() at time zone 'Europe/Madrid', 'YYMMDDHH24'); p1 text := (select v from _fp where clave = 'p1');
        p2 text := public.conta_enlace_pago_pedido(repeat('fa', 32), 121.00);
begin
  if p2 !~ '^[0-9]{12}$' or left(p2, 8) <> v_hora then raise exception 'PRUEBA FP1 · 5: sin prefijo, el pedido es % (antes era la hora %).', p2, v_hora; end if;
  insert into _fp values ('p2', p2);
  raise notice 'PRUEBA FP1 · 5: con prefijo 7, %; sin prefijo, % (como antes).', p1, p2;
end $$;
reset role;
do $$ begin
  if (select count(*) from public.conta_enlace_pago_intento where pedido in (select v from _fp where clave in ('p1', 'p2'))) <> 2 then
    raise exception 'PRUEBA FP1 · 5: los intentos no quedan apuntados.';
  end if;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

-- ── 6 · La vuelta atrás ──────────────────────────────────────────────────────
\i supabase/vuelta-atras/20261213T0806_fp1_prefijo_pedido.down.sql
\i supabase/vuelta-atras/20261213T0805_fp1_formas_de_pago.down.sql
do $$ begin
  if strpos(pg_get_functiondef('public.conta_enlace_pago_pedido(text,numeric)'::regprocedure), 'pedido_prefijo') > 0 then
    raise exception 'PRUEBA FP1 · 6: el pedido no ha vuelto al del S01.';
  end if;
  if to_regclass('public.conta_forma_pago') is not null or to_regprocedure('public.conta_formas_pago(uuid)') is not null
     or exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_cobro_redsys' and column_name = 'pedido_prefijo') then
    raise exception 'PRUEBA FP1 · 6: la vuelta atrás no quita lo nuevo.';
  end if;
  raise notice 'PRUEBA FP1 · 6: la vuelta atrás devuelve el pedido al del S01 y quita la tabla, la columna y las funciones.';
end $$;

rollback;
