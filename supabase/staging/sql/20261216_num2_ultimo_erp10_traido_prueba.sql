-- supabase/staging/sql/20261216_num2_ultimo_erp10_traido_prueba.sql
--
-- SOLO STAGING. Prueba del NUM2 (20261216T0500_num2_ultimo_erp10_traido), que el ensayo de staging pone delante en la misma
-- sesión. Todo en una transacción con ROLLBACK: staging no cambia. Nombra lo que cambia: public._conta_qbo_ultimo_cegid(uuid,
-- integer,text); y lo que la usa: public._conta_qbo_numeracion_ok(uuid,text,integer) («Facturar el mes») y
-- public._conta_qbo_numerar_leido(uuid,text,integer) (rectificativas de la serie 2).
--
-- En la empresa A de la cuenta de prueba (la de la V01), como postgres (son funciones internas, security definer). El caso de la
-- autónoma del 16/12, con sus series («{año}/{serie}/{número}») inventadas dentro de la transacción (T11):
--   1. Contador de la serie 1 en 632, la última lectura de ERP10 por la API en la 573 y la 632 emitida en ERP10 y traída:
--      «lo último» es la 632 y «Facturar el mes» numera desde la 633 (antes: «quedaría un hueco»).
--   2. Una «anulada», una de otra serie (7) y una de otro año no cuentan: sigue en la 632.
--   3. Si en ERP10 se ha facturado por delante del contador (la 640 traída y el contador devuelto a 632 a mano): no se emite
--      («cegid_por_delante»). Con el contador subido por el disparador del NUM1 (a 640): numera desde la 641.
--   4. Un hueco de verdad (contador en 645 y lo último en 640): sigue sin emitir («hueco»).
--   5. Rectificativas (serie 2, _conta_qbo_numerar_leido): con la 2/19 traída, la lectura fresca en la 9 y el contador en 19,
--      sale la 20.
--   6. La vuelta atrás de la 0500: la función, byte a byte la de antes; y con ella vuelve la falsa alarma del 16/12 («hueco»),
--      que es lo que esta migración arregla.

-- sin usuario: las tres funciones son internas (revoke a authenticated) y solo las llaman, como su dueño, «Facturar el mes» y
-- las rectificativas; un usuario no puede llamarlas, y su permiso no cambia.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA NUM2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if strpos(pg_get_functiondef('public._conta_qbo_ultimo_cegid(uuid,integer,text)'::regprocedure), 'conta_estimacion_emitida') = 0 then
    raise exception 'PRUEBA NUM2 · 0: _conta_qbo_ultimo_cegid no es la de la 0500.';
  end if;
end $$;
create temp table _num2 (k text primary key, v text) on commit drop;

-- Preparar: la empresa A con las series 1, 2 y 3 de la autónoma, sus contadores (632, 19, 17) de este año y la última lectura
-- de ERP10 por la API (serie 1 en la 573, hace dos semanas).
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid; v_anio int := extract(year from (now() at time zone 'Europe/Madrid'))::int;
begin
  select c.id into v_e from public.company c where c.account_id = v_acc order by c.created_at limit 1;
  if v_e is null then raise exception 'PRUEBA NUM2 · 0: la cuenta A no tiene empresa.'; end if;
  delete from public.invoice_series where company_id = v_e and code in ('1', '2', '3', '7');
  insert into public.invoice_series (account_id, company_id, code, name, doc_type, digits, reset_yearly, starts_at, is_active, formato)
  values (v_acc, v_e, '1', 'Serie 1', 'invoice', 4, true, 574, true, '{año}/{serie}/{número}'),
         (v_acc, v_e, '2', 'Serie 2', 'invoice', 4, true, 10, true, '{año}/{serie}/{número}'),
         (v_acc, v_e, '3', 'Serie 3', 'invoice', 4, true, 17, true, '{año}/{serie}/{número}');
  delete from public.customer_invoice_counter where company_id = v_e and series_code in ('1', '2', '3', '7');
  insert into public.customer_invoice_counter (company_id, account_id, series_code, fiscal_year, last_number)
  values (v_e, v_acc, '1', v_anio, 632), (v_e, v_acc, '2', v_anio, 19), (v_e, v_acc, '3', v_anio, 17);
  delete from public.conta_estimacion_emitida where company_id = v_e;
  delete from public.conta_cegid_factura where company_id = v_e;
  delete from public.conta_cegid_serie_leida where company_id = v_e;
  insert into public.conta_cegid_serie_leida (company_id, account_id, ejercicio, serie, ultimo, leido_at)
  values (v_e, v_acc, v_anio, '1', 573, now() - interval '14 days');
  if exists (select 1 from public.customer_invoice where company_id = v_e and series_code in ('1', '2') and fiscal_year = v_anio and status <> 'borrador') then
    raise exception 'PRUEBA NUM2 · 0: la empresa A ya tiene emitidas en las series 1 o 2 de este año.';
  end if;
  insert into _num2 values ('empresa', v_e::text), ('anio', v_anio::text);
end $$;

-- Lo que en producción escribe la traída de ERP10 (conta_estimacion_traer_erp10_ingresos).
create function pg_temp.de_erp10(p_ejercicio int, p_numero int, p_factura text, p_total numeric) returns void language sql as $$
  insert into public.conta_estimacion_emitida (account_id, company_id, ejercicio, numero, factura, fecha, actividad_erp10, cliente_nombre, grupo, concepto, tramos, base, iva, total)
  values ('c01a0000-0000-4000-8000-00000000000a', (select v::uuid from _num2 where k = 'empresa'), p_ejercicio, p_numero, p_factura,
          make_date(p_ejercicio, 12, 1), 1, 'Cliente Prueba NUM2', '01', 'Prueba NUM2', '[]'::jsonb, round(p_total / 1.21, 2), p_total - round(p_total / 1.21, 2), p_total) $$;
create function pg_temp.poner_contador(p_serie text, p_n int) returns void language sql as $$
  update public.customer_invoice_counter set last_number = p_n
   where company_id = (select v::uuid from _num2 where k = 'empresa') and series_code = p_serie and fiscal_year = (select v::int from _num2 where k = 'anio') $$;
create function pg_temp.contador(p_serie text) returns int language sql as $$
  select last_number from public.customer_invoice_counter
   where company_id = (select v::uuid from _num2 where k = 'empresa') and series_code = p_serie and fiscal_year = (select v::int from _num2 where k = 'anio') $$;
-- El siguiente número de «Facturar el mes» en una serie, o el hint con el que no se emite.
create function pg_temp.facturar(p_serie text) returns text language plpgsql as $$
declare r int; v_h text;
begin
  r := public._conta_qbo_numeracion_ok((select v::uuid from _num2 where k = 'empresa'), p_serie, (select v::int from _num2 where k = 'anio'));
  return r::text;
exception when sqlstate '23514' then
  get stacked diagnostics v_h = pg_exception_hint;
  return 'no:' || coalesce(v_h, '');
end $$;

-- 1 · La falsa alarma del 16/12: con la 632 traída de ERP10, «Facturar el mes» numera desde la 633.
do $$
declare v_anio int := (select v::int from _num2 where k = 'anio'); v_e uuid := (select v::uuid from _num2 where k = 'empresa'); r text;
begin
  perform pg_temp.de_erp10(v_anio, 573, v_anio || '/1/573', 63.60);
  perform pg_temp.de_erp10(v_anio, 632, v_anio || '/1/632', 1093.55);
  if public._conta_qbo_ultimo_cegid(v_e, v_anio, '1') is distinct from 632 then
    raise exception 'PRUEBA NUM2 · 1: lo último de la serie 1 es % y no la 632.', public._conta_qbo_ultimo_cegid(v_e, v_anio, '1');
  end if;
  r := pg_temp.facturar('1');
  if r <> '633' then raise exception 'PRUEBA NUM2 · 1: «Facturar el mes» da «%» y no la 633.', r; end if;
  if pg_temp.contador('1') <> 632 then raise exception 'PRUEBA NUM2 · 1: la comprobación ha movido el contador (%).', pg_temp.contador('1'); end if;
  raise notice '1 · con la 632 traída de ERP10, lo último es la 632 y se numera desde la 633 (contador sin tocar)';
end $$;

-- 2 · Lo que no es de la serie 1 de este año no cuenta.
do $$
declare v_anio int := (select v::int from _num2 where k = 'anio'); v_e uuid := (select v::uuid from _num2 where k = 'empresa');
begin
  perform pg_temp.de_erp10(v_anio, 900, v_anio || '/1/900 anulada', 0);
  perform pg_temp.de_erp10(v_anio, 901, v_anio || '/7/901', 10);
  perform pg_temp.de_erp10(v_anio - 1, 902, (v_anio - 1) || '/1/902', 10);
  perform pg_temp.de_erp10(v_anio, 903, 'F-' || v_anio || '/903', 10);
  if public._conta_qbo_ultimo_cegid(v_e, v_anio, '1') is distinct from 632 then
    raise exception 'PRUEBA NUM2 · 2: lo último de la serie 1 es % y no la 632.', public._conta_qbo_ultimo_cegid(v_e, v_anio, '1');
  end if;
  if pg_temp.facturar('1') <> '633' then raise exception 'PRUEBA NUM2 · 2: «Facturar el mes» da «%».', pg_temp.facturar('1'); end if;
  raise notice '2 · una anulada, otra serie, otro año u otro formato no cuentan (sigue la 633)';
end $$;

-- 3 · ERP10 por delante: con el contador subido por el disparador del NUM1, sigue; con el contador por detrás, no se emite.
do $$
declare v_anio int := (select v::int from _num2 where k = 'anio');
begin
  perform pg_temp.de_erp10(v_anio, 640, v_anio || '/1/640', 50);
  if pg_temp.facturar('1') <> '641' then raise exception 'PRUEBA NUM2 · 3: con el contador en % se da «%» y no la 641.', pg_temp.contador('1'), pg_temp.facturar('1'); end if;
  perform pg_temp.poner_contador('1', 632);
  if pg_temp.facturar('1') <> 'no:cegid_por_delante' then raise exception 'PRUEBA NUM2 · 3: con ERP10 por delante se da «%».', pg_temp.facturar('1'); end if;
  raise notice '3 · la 640 traída: con el contador en 640 se numera desde la 641; con el contador en 632, no se emite (por delante)';
end $$;

-- 4 · Un hueco de verdad sigue sin emitirse.
do $$
begin
  perform pg_temp.poner_contador('1', 645);
  if pg_temp.facturar('1') <> 'no:hueco' then raise exception 'PRUEBA NUM2 · 4: con el contador en 645 y lo último en 640 se da «%».', pg_temp.facturar('1'); end if;
  perform pg_temp.poner_contador('1', 640);
  raise notice '4 · contador en 645 y lo último en 640: no se emite (hueco)';
end $$;

-- 5 · Rectificativas de la serie 2: lo traído de ERP10 cuenta también al numerar con la lectura fresca.
do $$
declare v_anio int := (select v::int from _num2 where k = 'anio'); v_e uuid := (select v::uuid from _num2 where k = 'empresa'); r int;
begin
  insert into public.conta_cegid_serie_leida (company_id, account_id, ejercicio, serie, ultimo, leido_at)
  values (v_e, 'c01a0000-0000-4000-8000-00000000000a', v_anio, '2', 9, now());
  perform pg_temp.de_erp10(v_anio, 219, v_anio || '/2/19', -24.20);
  if public._conta_qbo_ultimo_cegid(v_e, v_anio, '2') is distinct from 19 then
    raise exception 'PRUEBA NUM2 · 5: lo último de la serie 2 es %.', public._conta_qbo_ultimo_cegid(v_e, v_anio, '2');
  end if;
  r := public._conta_qbo_numerar_leido(v_e, '2', v_anio);
  if r <> 20 then raise exception 'PRUEBA NUM2 · 5: la rectificativa sale con el % y no con el 20.', r; end if;
  raise notice '5 · serie 2: con la 2/19 traída, la rectificativa sale con el 20';
end $$;

-- 6 · La vuelta atrás de la 0500: la de antes, byte a byte (_restaurar_funcion compara su huella); con ella vuelve la falsa
-- alarma del 16/12 (el caso 1 da «hueco»). Los contadores no se tocan.
\i supabase/vuelta-atras/20261216T0500_num2_ultimo_erp10_traido.down.sql
do $$
declare v_anio int := (select v::int from _num2 where k = 'anio'); v_e uuid := (select v::uuid from _num2 where k = 'empresa');
begin
  if strpos(pg_get_functiondef('public._conta_qbo_ultimo_cegid(uuid,integer,text)'::regprocedure), 'conta_estimacion_emitida') > 0 then
    raise exception 'PRUEBA NUM2 · 6: la función sigue siendo la de la 0500.';
  end if;
  delete from public.conta_estimacion_emitida where company_id = v_e and numero in (640);
  perform pg_temp.poner_contador('1', 632);
  if pg_temp.facturar('1') <> 'no:hueco' then raise exception 'PRUEBA NUM2 · 6: sin el arreglo, el caso del 16/12 da «%» y no «hueco».', pg_temp.facturar('1'); end if;
  if pg_temp.contador('2') <> 20 then raise exception 'PRUEBA NUM2 · 6: la vuelta atrás ha movido el contador de la serie 2 (%).', pg_temp.contador('2'); end if;
  raise notice '6 · la vuelta atrás deja la función de antes (y con ella vuelve la falsa alarma: hueco)';
end $$;
rollback;
