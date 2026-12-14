-- supabase/staging/sql/20261214_num1_numero_libre_prueba.sql
--
-- SOLO STAGING. Prueba del NUM1 (20261214T1348_num1_contadores_autonoma y 20261214T1349_num1_numero_libre), que el ensayo de
-- staging pone delante en la misma sesión. Todo en una transacción con ROLLBACK: staging no cambia. Nombra lo que cambia y lo
-- nuevo: public.conta_venta_emitir(uuid,text) y public.conta_estimacion_emitida (cambian: la función y un disparador nuevo en
-- la tabla); public._conta_num1_leer_numero(text,text,text), public._conta_num1_formato(text,boolean),
-- public._conta_num1_subir_contador(uuid,text), public._conta_num1_ocupado(uuid,text,text,boolean,int,int,text) y
-- public.tg_conta_num1_emitida_contador() (nuevas).
--
-- En la empresa A de la cuenta de prueba (la de la V01, con sus 477 enlazadas), como su administrador a1. Los casos de la
-- autónoma del 14/12, con sus series («{año}/{serie}/{número}») inventadas dentro de la transacción (T11). Por sus CAMINOS:
--   1. Contador de la serie 1 en 631 y una emitida de ERP10 con la 632: el contador sube a 632 al guardarla; se emite la 633.
--   2. Lo mismo SIN el disparador (contador devuelto a 631 a mano, la 632 de ERP10 ya guardada): emitir salta la 632 y saca
--      la 633; el contador queda en 633 y el historial de la factura lo dice.
--   3. Serie 2 en 9, rectificativas de ERP10 10–19 (en negativo) y anuladas 8–9 (a 0 €): el contador va a 19; se emite la 20.
--      Y con el contador devuelto a 9 a mano: también la 20 (salta por arriba, no rellena el 8 ni el 9).
--   4. Una de ERP10 de otra serie (2026/7/900, la empresa no tiene serie 7) o de otro año (2025/1/900): el contador de la serie
--      1 de este año no se toca (la de 2025 sube el de 2025, el de su serie y año).
--   5. Una emitida en Sumied (no de ERP10) con el número que va a salir: también se salta («ya emitido en Sumied»).
--   6. Sin ningún libre en los mil siguientes: no emite, lo dice en pantalla («El número … ya existe (traído de ERP10)…») y la
--      factura sigue en borrador.
--   7. El ensayo de una traída de ERP10 (conta_estimacion_traer_erp10_ingresos con ensayo) no deja el contador subido.
--   8. La vuelta atrás de la 1349, con datos: emitir como estaba, sin disparador ni funciones nuevas, contadores sin tocar.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA NUM1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public._conta_num1_ocupado(uuid,text,text,boolean,int,int,text)') is null then raise exception 'PRUEBA NUM1 · 0: falta la 1349 delante.'; end if;
  if strpos(pg_get_functiondef('public.conta_venta_emitir(uuid,text)'::regprocedure), '_conta_num1_ocupado') = 0 then raise exception 'PRUEBA NUM1 · 0: conta_venta_emitir no es la de la 1349.'; end if;
end $$;
create temp table _num1 (k text primary key, v text) on commit drop;
grant all on _num1 to authenticated;

-- Preparar (como postgres): la empresa A con las series 1, 2 y 3 de la autónoma y sus contadores (631, 9, 17) de este año.
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid; v_anio int := extract(year from (now() at time zone 'Europe/Madrid'))::int;
begin
  select c.id into v_e from public.company c where c.account_id = v_acc
     and exists (select 1 from public.company_account_link k where k.company_id = c.id and k.entity = 'tax_rate' and k.role = 'repercutido')
   order by c.created_at limit 1;
  if v_e is null then raise exception 'PRUEBA NUM1 · 0: la cuenta A no tiene una empresa con sus 477 enlazadas.'; end if;
  delete from public.invoice_series where company_id = v_e and code in ('1', '2', '3', '7');
  insert into public.invoice_series (account_id, company_id, code, name, doc_type, digits, reset_yearly, starts_at, is_active, formato)
  values (v_acc, v_e, '1', 'Serie 1', 'invoice', 4, true, 574, true, '{año}/{serie}/{número}'),
         (v_acc, v_e, '2', 'Serie 2', 'invoice', 4, true, 10, true, '{año}/{serie}/{número}'),
         (v_acc, v_e, '3', 'Serie 3', 'invoice', 4, true, 17, true, '{año}/{serie}/{número}');
  delete from public.customer_invoice_counter where company_id = v_e and series_code in ('1', '2', '3', '7');
  insert into public.customer_invoice_counter (company_id, account_id, series_code, fiscal_year, last_number)
  values (v_e, v_acc, '1', v_anio, 631), (v_e, v_acc, '2', v_anio, 9), (v_e, v_acc, '3', v_anio, 17);
  -- Lo que ya hubiera en la empresa A con esos números (de otras pruebas), fuera de en medio.
  delete from public.conta_estimacion_emitida where company_id = v_e;
  insert into _num1 values ('empresa', v_e::text), ('anio', v_anio::text),
    ('t21', (select id::text from public.tax_rate where code = 'iva_general' and company_id is null)),
    ('c705', (select id::text from public.company_account where company_id = v_e and code = '70500000'));
  if exists (select 1 from _num1 where v is null) then raise exception 'PRUEBA NUM1 · 0: falta algo de la empresa A (%).', (select string_agg(k, ', ') from _num1 where v is null); end if;
  if exists (select 1 from public.customer_invoice where company_id = v_e and status <> 'borrador'
              and number_text in (v_anio || '/1/632', v_anio || '/1/633', v_anio || '/2/20', v_anio || '/2/21')) then
    raise exception 'PRUEBA NUM1 · 0: la empresa A ya tiene emitidas con los números de la prueba.';
  end if;
end $$;

-- Lo que en producción escribe la traída de ERP10 (conta_estimacion_traer_erp10_ingresos): aquí, como postgres (security definer).
create function pg_temp.de_erp10(p_ejercicio int, p_numero int, p_factura text, p_total numeric) returns void language sql security definer as $$
  insert into public.conta_estimacion_emitida (account_id, company_id, ejercicio, numero, factura, fecha, actividad_erp10, cliente_nombre, grupo, concepto, tramos, base, iva, total)
  values ('c01a0000-0000-4000-8000-00000000000a', (select v::uuid from _num1 where k = 'empresa'), p_ejercicio, p_numero, p_factura,
          make_date(p_ejercicio, 12, 1), 1, 'Cliente Prueba NUM1', '01', 'Prueba NUM1', '[]'::jsonb, round(p_total / 1.21, 2), p_total - round(p_total / 1.21, 2), p_total) $$;
grant execute on function pg_temp.de_erp10(int, int, text, numeric) to authenticated;
create function pg_temp.contador(p_serie text, p_anio int) returns int language sql security definer as $$
  select last_number from public.customer_invoice_counter where company_id = (select v::uuid from _num1 where k = 'empresa') and series_code = p_serie and fiscal_year = p_anio $$;
grant execute on function pg_temp.contador(text, int) to authenticated;
create function pg_temp.poner_contador(p_serie text, p_n int) returns void language sql security definer as $$
  update public.customer_invoice_counter set last_number = p_n
   where company_id = (select v::uuid from _num1 where k = 'empresa') and series_code = p_serie and fiscal_year = (select v::int from _num1 where k = 'anio') $$;
grant execute on function pg_temp.poner_contador(text, int) to authenticated;
create function pg_temp.sin_disparador(p_si boolean) returns void language plpgsql security definer as $$
begin
  if p_si then alter table public.conta_estimacion_emitida disable trigger conta_estimacion_emitida_num1_contador;
  else alter table public.conta_estimacion_emitida enable trigger conta_estimacion_emitida_num1_contador; end if;
end $$;
grant execute on function pg_temp.sin_disparador(boolean) to authenticated;

-- Como el administrador a1.
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare
  v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
  v_e uuid := (select v::uuid from _num1 where k = 'empresa'); v_anio int := (select v::int from _num1 where k = 'anio');
  v_t21 uuid := (select v::uuid from _num1 where k = 't21'); v_c705 uuid := (select v::uuid from _num1 where k = 'c705');
  v_cli uuid; r jsonb; v_f uuid; i int; v_ok boolean; v_txt text;
begin
  r := public.party_save_customer(v_acc, null, 'Cliente Prueba NUM1', '12345678Z', '{}'::jsonb, 'Prueba NUM1');
  v_cli := (r->>'party_id')::uuid;

  -- 1 · Serie 1 en 631; ERP10 trae la 632: el contador sube y se emite la 633.
  perform pg_temp.de_erp10(v_anio, 900001, v_anio || '/1/632', 1093.55);
  if pg_temp.contador('1', v_anio) <> 632 then raise exception 'PRUEBA NUM1 · 1: al guardar la 632 de ERP10 el contador está en % y no en 632.', pg_temp.contador('1', v_anio); end if;
  r := public.conta_venta_guardar(v_e, null, jsonb_build_object('cliente_id', v_cli, 'fecha', (now() at time zone 'Europe/Madrid')::date, 'serie', '1'),
    jsonb_build_array(jsonb_build_object('concepto', 'Prueba NUM1', 'cantidad', 1, 'precio', 40, 'descuento', 0, 'tipo_id', v_t21, 'cuenta_id', v_c705)), 'Prueba NUM1');
  r := public.conta_venta_emitir((r->>'id')::uuid, 'Prueba NUM1');
  if r->>'numero' <> v_anio || '/1/633' then raise exception 'PRUEBA NUM1 · 1: salió la % y no la %/1/633.', r->>'numero', v_anio; end if;
  raise notice '1 · contador 631 + la 632 de ERP10 → %', r->>'numero';

  -- 2 · Sin el disparador: contador a 631 a mano y la 632 de ERP10 guardada; emitir salta la 632 (y la 633, ya emitida) → 634.
  perform pg_temp.sin_disparador(true);
  perform pg_temp.poner_contador('1', 631);
  r := public.conta_venta_guardar(v_e, null, jsonb_build_object('cliente_id', v_cli, 'fecha', (now() at time zone 'Europe/Madrid')::date, 'serie', '1'),
    jsonb_build_array(jsonb_build_object('concepto', 'Prueba NUM1 (2)', 'cantidad', 1, 'precio', 40, 'descuento', 0, 'tipo_id', v_t21, 'cuenta_id', v_c705)), 'Prueba NUM1');
  v_f := (r->>'id')::uuid;
  r := public.conta_venta_emitir(v_f, 'Prueba NUM1');
  if r->>'numero' <> v_anio || '/1/634' then raise exception 'PRUEBA NUM1 · 2: salió la % y no la %/1/634.', r->>'numero', v_anio; end if;
  if pg_temp.contador('1', v_anio) <> 634 then raise exception 'PRUEBA NUM1 · 2: el contador queda en % y no en 634.', pg_temp.contador('1', v_anio); end if;
  select text into v_txt from public.customer_invoice_event where invoice_id = v_f and kind = 'emitida' order by at desc limit 1;
  if v_txt not like '%La ' || v_anio || '/1/632 ya existía (traído de ERP10): se saltó al siguiente libre.%' then
    raise exception 'PRUEBA NUM1 · 2: el historial dice «%».', v_txt;
  end if;
  perform pg_temp.sin_disparador(false);
  raise notice '2 · sin el disparador, emitir salta la 632 y la 633 → % (historial: %)', r->>'numero', v_txt;

  -- 3 · Serie 2 en 9; ERP10: anuladas 8–9 (0 €) y rectificativas 10–19 (en negativo). El contador va a 19; se emite la 20.
  perform pg_temp.de_erp10(v_anio, 900100 + g.n, v_anio || '/2/' || g.n, 0) from generate_series(8, 9) g(n);
  perform pg_temp.de_erp10(v_anio, 900100 + g.n, v_anio || '/2/' || g.n, -12.10 * g.n) from generate_series(10, 19) g(n);
  if pg_temp.contador('2', v_anio) <> 19 then raise exception 'PRUEBA NUM1 · 3: el contador de la serie 2 está en % y no en 19.', pg_temp.contador('2', v_anio); end if;
  r := public.conta_venta_guardar(v_e, null, jsonb_build_object('cliente_id', v_cli, 'fecha', (now() at time zone 'Europe/Madrid')::date, 'serie', '2'),
    jsonb_build_array(jsonb_build_object('concepto', 'Prueba NUM1 (3)', 'cantidad', 1, 'precio', 40, 'descuento', 0, 'tipo_id', v_t21, 'cuenta_id', v_c705)), 'Prueba NUM1');
  r := public.conta_venta_emitir((r->>'id')::uuid, 'Prueba NUM1');
  if r->>'numero' <> v_anio || '/2/20' then raise exception 'PRUEBA NUM1 · 3: salió la % y no la %/2/20.', r->>'numero', v_anio; end if;
  -- Y con el contador devuelto a 9 a mano: salta por arriba (10–20 ocupadas), no rellena el 8 ni el 9 → 21.
  perform pg_temp.poner_contador('2', 9);
  r := public.conta_venta_guardar(v_e, null, jsonb_build_object('cliente_id', v_cli, 'fecha', (now() at time zone 'Europe/Madrid')::date, 'serie', '2'),
    jsonb_build_array(jsonb_build_object('concepto', 'Prueba NUM1 (3b)', 'cantidad', 1, 'precio', 40, 'descuento', 0, 'tipo_id', v_t21, 'cuenta_id', v_c705)), 'Prueba NUM1');
  r := public.conta_venta_emitir((r->>'id')::uuid, 'Prueba NUM1');
  if r->>'numero' <> v_anio || '/2/21' then raise exception 'PRUEBA NUM1 · 3: con el contador en 9 salió la % y no la %/2/21.', r->>'numero', v_anio; end if;
  raise notice '3 · serie 2: con las 8–19 de ERP10 → %/2/20; con el contador a 9 a mano → %', v_anio, r->>'numero';

  -- 4 · Otra serie u otro año: el contador de la serie 1 de este año no se toca.
  perform pg_temp.de_erp10(v_anio, 900201, v_anio || '/7/900', 50);
  perform pg_temp.de_erp10(v_anio - 1, 900202, (v_anio - 1) || '/1/900', 50);
  perform pg_temp.de_erp10(v_anio, 900203, 'FAC-900', 50);
  if pg_temp.contador('1', v_anio) <> 634 then raise exception 'PRUEBA NUM1 · 4: el contador de la serie 1 de % se ha movido a %.', v_anio, pg_temp.contador('1', v_anio); end if;
  if pg_temp.contador('2', v_anio) <> 21 or pg_temp.contador('3', v_anio) <> 17 then raise exception 'PRUEBA NUM1 · 4: se ha movido otro contador (2: %, 3: %).', pg_temp.contador('2', v_anio), pg_temp.contador('3', v_anio); end if;
  if pg_temp.contador('7', v_anio) is not null then raise exception 'PRUEBA NUM1 · 4: ha nacido un contador de la serie 7, que la empresa no tiene.'; end if;
  if pg_temp.contador('1', v_anio - 1) is distinct from 900 then raise exception 'PRUEBA NUM1 · 4: la de % no ha subido el contador de su año (está en %).', v_anio - 1, pg_temp.contador('1', v_anio - 1); end if;
  raise notice '4 · otra serie, otro año o un número sin serie: el contador de la serie 1 de % sigue en 634', v_anio;

  -- 5 · Una emitida en Sumied con el número que va a salir: también se salta. La serie 3 va por la 17: la 18, emitida antes a
  -- mano (contador en 18 y vuelto a 17, como si se hubiera tocado), no se repite.
  r := public.conta_venta_guardar(v_e, null, jsonb_build_object('cliente_id', v_cli, 'fecha', (now() at time zone 'Europe/Madrid')::date, 'serie', '3'),
    jsonb_build_array(jsonb_build_object('concepto', 'Prueba NUM1 (5)', 'cantidad', 1, 'precio', 40, 'descuento', 0, 'tipo_id', v_t21, 'cuenta_id', v_c705)), 'Prueba NUM1');
  r := public.conta_venta_emitir((r->>'id')::uuid, 'Prueba NUM1');
  if r->>'numero' <> v_anio || '/3/18' then raise exception 'PRUEBA NUM1 · 5: salió la % y no la %/3/18.', r->>'numero', v_anio; end if;
  perform pg_temp.poner_contador('3', 17);
  r := public.conta_venta_guardar(v_e, null, jsonb_build_object('cliente_id', v_cli, 'fecha', (now() at time zone 'Europe/Madrid')::date, 'serie', '3'),
    jsonb_build_array(jsonb_build_object('concepto', 'Prueba NUM1 (5b)', 'cantidad', 1, 'precio', 40, 'descuento', 0, 'tipo_id', v_t21, 'cuenta_id', v_c705)), 'Prueba NUM1');
  v_f := (r->>'id')::uuid;
  r := public.conta_venta_emitir(v_f, 'Prueba NUM1');
  if r->>'numero' <> v_anio || '/3/19' then raise exception 'PRUEBA NUM1 · 5: salió la % y no la %/3/19.', r->>'numero', v_anio; end if;
  select text into v_txt from public.customer_invoice_event where invoice_id = v_f and kind = 'emitida' order by at desc limit 1;
  if v_txt not like '%(ya emitido en Sumied)%' then raise exception 'PRUEBA NUM1 · 5: el historial dice «%».', v_txt; end if;
  raise notice '5 · la 18 ya emitida en Sumied → %', r->>'numero';

  -- 6 · Sin ningún libre en los mil siguientes: no emite y lo dice; la factura sigue en borrador.
  perform pg_temp.sin_disparador(true);
  perform pg_temp.de_erp10(v_anio, 910000 + g.n, v_anio || '/2/' || g.n, 1) from generate_series(22, 1030) g(n);
  perform pg_temp.sin_disparador(false);
  r := public.conta_venta_guardar(v_e, null, jsonb_build_object('cliente_id', v_cli, 'fecha', (now() at time zone 'Europe/Madrid')::date, 'serie', '2'),
    jsonb_build_array(jsonb_build_object('concepto', 'Prueba NUM1 (6)', 'cantidad', 1, 'precio', 40, 'descuento', 0, 'tipo_id', v_t21, 'cuenta_id', v_c705)), 'Prueba NUM1');
  v_f := (r->>'id')::uuid;
  v_ok := false;
  begin
    perform public.conta_venta_emitir(v_f, 'Prueba NUM1');
  exception when check_violation then
    v_ok := sqlerrm like 'El número ' || v_anio || '/2/22 ya existe (traído de ERP10), y los mil siguientes también.%';
    if not v_ok then raise exception 'PRUEBA NUM1 · 6: dijo «%».', sqlerrm; end if;
  end;
  if not v_ok then raise exception 'PRUEBA NUM1 · 6: se ha emitido sin un número libre.'; end if;
  if (select status from public.customer_invoice where id = v_f) <> 'borrador' then raise exception 'PRUEBA NUM1 · 6: la factura no sigue en borrador.'; end if;
  if pg_temp.contador('2', v_anio) <> 21 then raise exception 'PRUEBA NUM1 · 6: el contador de la serie 2 se ha movido a % sin emitir.', pg_temp.contador('2', v_anio); end if;
  raise notice '6 · sin libre en los mil siguientes: no emite y lo dice';
end $$;
reset role;

-- 7 · El ensayo de una traída de ERP10 no deja el contador subido (como postgres: la traída pide una empresa en estimación
-- directa, y aquí solo se mira que el disparador va dentro de lo que el ensayo deshace).
do $$
declare v_e uuid := (select v::uuid from _num1 where k = 'empresa'); v_anio int := (select v::int from _num1 where k = 'anio'); v_antes int;
begin
  v_antes := pg_temp.contador('1', v_anio);
  begin
    perform pg_temp.de_erp10(v_anio, 920001, v_anio || '/1/5000', 10);
    if pg_temp.contador('1', v_anio) <> 5000 then raise exception 'PRUEBA NUM1 · 7: dentro del ensayo el contador está en %.', pg_temp.contador('1', v_anio); end if;
    raise exception 'num1: ensayo, se deshace' using errcode = 'RE001';
  exception when sqlstate 'RE001' then null;
  end;
  if pg_temp.contador('1', v_anio) <> v_antes then raise exception 'PRUEBA NUM1 · 7: después del ensayo el contador está en % y no en %.', pg_temp.contador('1', v_anio), v_antes; end if;
  raise notice '7 · el ensayo de una traída no deja el contador subido (sigue en %)', v_antes;
end $$;
-- 8 · La vuelta atrás de la 1349, sobre lo de arriba (con emitidas de ERP10 y contadores subidos): emitir vuelve a la de antes
-- byte a byte (_restaurar_funcion compara su huella) y no queda ni el disparador ni las funciones nuevas. Los contadores se
-- quedan como están.
\i supabase/vuelta-atras/20261214T1349_num1_numero_libre.down.sql
do $$
declare v_anio int := (select v::int from _num1 where k = 'anio');
begin
  if strpos(pg_get_functiondef('public.conta_venta_emitir(uuid,text)'::regprocedure), '_conta_num1_ocupado') > 0 then raise exception 'PRUEBA NUM1 · 8: emitir sigue siendo la de la 1349.'; end if;
  if exists (select 1 from pg_trigger where tgname = 'conta_estimacion_emitida_num1_contador') then raise exception 'PRUEBA NUM1 · 8: queda el disparador.'; end if;
  if exists (select 1 from pg_proc where proname like '\_conta\_num1\_%' or proname = 'tg_conta_num1_emitida_contador') then raise exception 'PRUEBA NUM1 · 8: quedan funciones del NUM1.'; end if;
  if pg_temp.contador('1', v_anio) <> 634 then raise exception 'PRUEBA NUM1 · 8: la vuelta atrás ha movido el contador de la serie 1 (%).', pg_temp.contador('1', v_anio); end if;
  raise notice '8 · la vuelta atrás deja emitir como estaba y no toca los contadores';
end $$;
rollback;
