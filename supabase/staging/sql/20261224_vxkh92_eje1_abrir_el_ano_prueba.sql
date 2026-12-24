-- supabase/staging/sql/20261224_vxkh92_eje1_abrir_el_ano_prueba.sql
--
-- SOLO STAGING. Prueba de la EJE1 (20261224T1010), que el ensayo de staging pone delante en la misma sesión. Todo en una transacción con ROLLBACK.
-- Nombra lo que toca: public.fiscal_year, public.invoice_series, public.customer_invoice_counter y public.conta_venta_emitir(uuid,text).
-- En la empresa A de la cuenta de prueba, como su administrador a1, con las series 1 (relevo de ERP10 en la 2750) y 2 inventadas y «Facturar con
-- Sumied» encendido; la 3, con el contador (90) por debajo de su «Empieza en» (500): no se salta ninguno. El año que acaba y el que viene se calculan sobre hoy; la fecha de la noche se pasa a mano (el 20 de diciembre).
--   1. Sin abrir el año, la factura del 4 de enero no se emite: «No hay ejercicio».
--   2. Fuera de fecha (30 de junio) no se abre ni se cambia nada.
--   3. La noche del 20 de diciembre: el ejercicio que sigue, con su código, sus fechas y colgado del anterior; las series, en el 1.
--   4. Lo de este año sigue en su número (la 2953) y lo del 4 de enero sale con el 1; «Facturar el mes» también anuncia la 1, sin «hueco».
--   5. Pasada otra vez, no hace nada. Una empresa desactivada no se abre.
--   6. Nadie de fuera puede llamarlas.
--   7. La vuelta atrás, sin nada emitido en el año nuevo: quita el ejercicio y los contadores que abrió y devuelve los «Empieza en».
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA eje1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_ano_nuevo()') is null then raise exception 'PRUEBA eje1 · 0: falta la 1010 delante.'; end if;
end $$;
create temp table _ej (k text primary key, v text) on commit drop;
grant all on _ej to authenticated;
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid; v_anio int := extract(year from (now() at time zone 'Europe/Madrid'))::int; v_y uuid;
begin
  select c.id into v_e from public.company c where c.account_id = v_acc and c.is_active
     and exists (select 1 from public.company_account_link k where k.company_id = c.id and k.entity = 'tax_rate' and k.role = 'repercutido')
   order by c.created_at limit 1;
  if v_e is null then raise exception 'PRUEBA eje1 · 0: la cuenta A no tiene una empresa con sus 477 enlazadas.'; end if;
  -- El año de hoy existe y el siguiente no (al aplicar la 1010 en diciembre ya se ha podido abrir).
  delete from public.conta_ano_nuevo_hecho where company_id = v_e;
  delete from public.fiscal_year where company_id = v_e and starts_on > make_date(v_anio, 12, 31);
  select id into v_y from public.fiscal_year where company_id = v_e and ends_on = make_date(v_anio, 12, 31);
  if v_y is null then
    insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on) values (v_acc, v_e, v_anio::text, make_date(v_anio, 1, 1), make_date(v_anio, 12, 31)) returning id into v_y;
  end if;
  update public.invoice_series set is_active = false where company_id = v_e;
  delete from public.invoice_series where company_id = v_e and code in ('1', '2', '3');
  insert into public.invoice_series (account_id, company_id, code, name, doc_type, digits, reset_yearly, starts_at, is_active, formato)
  values (v_acc, v_e, '1', 'Serie 1', 'invoice', 6, true, 2750, true, '{año}/{serie}/{número}'), (v_acc, v_e, '2', 'Serie 2', 'invoice', 6, true, 37, true, '{año}/{serie}/{número}'),
    (v_acc, v_e, '3', 'Serie 3', 'invoice', 6, true, 500, true, '{año}/{serie}/{número}');
  delete from public.customer_invoice_counter where company_id = v_e and series_code in ('1', '2', '3');
  insert into public.customer_invoice_counter (company_id, account_id, series_code, fiscal_year, last_number) values (v_e, v_acc, '1', v_anio, 2952), (v_e, v_acc, '3', v_anio, 90);
  delete from public.conta_estimacion_emitida where company_id = v_e;
  delete from public.conta_cegid_factura where company_id = v_e;
  delete from public.conta_cegid_serie_leida where company_id = v_e;
  insert into public.conta_gestoria_ajustes (company_id, account_id, factura_sumied_desde) values (v_e, v_acc, make_date(v_anio, 1, 1))
  on conflict (company_id) do update set factura_sumied_desde = excluded.factura_sumied_desde;
  if exists (select 1 from public.customer_invoice where company_id = v_e and series_code in ('1', v_anio || '1') and status <> 'borrador') then raise exception 'PRUEBA eje1 · 0: la empresa A ya tiene emitidas en la serie 1.'; end if;
  insert into _ej values ('empresa', v_e::text), ('anio', v_anio::text), ('ejercicio', v_y::text),
    ('t21', (select id::text from public.tax_rate where code = 'iva_general' and company_id is null)),
    ('c705', (select id::text from public.company_account where company_id = v_e and code = '70500000'));
  if exists (select 1 from _ej where v is null) then raise exception 'PRUEBA eje1 · 0: falta algo de la empresa A (%).', (select string_agg(k, ', ') from _ej where v is null); end if;
end $$;
create function pg_temp.emitir(p_serie text, p_fecha date, p_cli uuid) returns text language plpgsql as $$
declare v_id uuid;
begin
  v_id := (public.conta_venta_guardar((select v::uuid from _ej where k = 'empresa'), null, jsonb_build_object('cliente_id', p_cli, 'fecha', p_fecha, 'serie', p_serie),
    jsonb_build_array(jsonb_build_object('concepto', 'Prueba eje1', 'cantidad', 1, 'precio', 50, 'descuento', 0, 'tipo_id', (select v::uuid from _ej where k = 't21'), 'cuenta_id', (select v::uuid from _ej where k = 'c705'))), 'Prueba eje1')->>'id')::uuid;
  return public.conta_venta_emitir(v_id, 'Prueba eje1')->>'numero';
exception when sqlstate '23514' then return 'no: ' || sqlerrm;
end $$;

select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare v_anio int := (select v::int from _ej where k = 'anio'); r text; v_cli uuid;
begin
  v_cli := (public.party_save_customer('c01a0000-0000-4000-8000-00000000000a', null, 'Cliente Prueba eje1', '12345678Z', '{}'::jsonb, 'Prueba eje1')->>'party_id')::uuid;
  insert into _ej values ('cliente', v_cli::text);
  r := pg_temp.emitir('1', make_date(v_anio + 1, 1, 4), v_cli);
  if r not like 'no: No hay ejercicio%' then raise exception 'PRUEBA eje1 · 1: sin el año abierto, la del 4 de enero da «%».', r; end if;
  raise notice '1 · sin abrir el año → %', r;
end $$;
reset role;

do $$
declare v_e uuid := (select v::uuid from _ej where k = 'empresa'); v_anio int := (select v::int from _ej where k = 'anio'); y public.fiscal_year; v_id uuid; n int;
begin
  if public.conta_ejercicio_abrir_siguiente(v_e, make_date(v_anio, 6, 30)) is not null or public.conta_series_empezar_de_nuevo(make_date(v_anio, 6, 30)) <> 0 then raise exception 'PRUEBA eje1 · 2: en junio ha hecho algo.'; end if;
  v_id := public.conta_ejercicio_abrir_siguiente(v_e, make_date(v_anio, 12, 20));
  select * into y from public.fiscal_year where id = v_id;
  if y.code is distinct from (v_anio + 1)::text or y.starts_on <> make_date(v_anio + 1, 1, 1) or y.ends_on <> make_date(v_anio + 1, 12, 31) or y.status <> 'open' or y.origin <> 'folvy'
     or y.previous_year_id is distinct from (select v::uuid from _ej where k = 'ejercicio') then raise exception 'PRUEBA eje1 · 3: el ejercicio abierto es %.', to_jsonb(y); end if;
  n := public.conta_series_empezar_de_nuevo(make_date(v_anio, 12, 20));
  if (select jsonb_object_agg(code, starts_at) from public.invoice_series where company_id = v_e and is_active) <> '{"1": 1, "2": 1, "3": 1}' then raise exception 'PRUEBA eje1 · 3: las series no empiezan en el 1.'; end if;
  if (select jsonb_object_agg(series_code || '/' || fiscal_year - v_anio, last_number) from public.customer_invoice_counter where company_id = v_e and series_code in ('1', '2', '3')) <> '{"1/0": 2952, "1/1": 0, "2/0": 36, "2/1": 0, "3/0": 90, "3/1": 0}' then
    raise exception 'PRUEBA eje1 · 3: los contadores quedan en %.', (select jsonb_object_agg(series_code || '/' || fiscal_year, last_number) from public.customer_invoice_counter where company_id = v_e);
  end if;
  raise notice '3 · abierto el % y las series en el 1 (% cambios)', y.code, n;
  if public.conta_ejercicio_abrir_siguiente(v_e, make_date(v_anio, 12, 21)) is not null or public.conta_series_empezar_de_nuevo(make_date(v_anio, 12, 21)) <> 0 then raise exception 'PRUEBA eje1 · 5: la segunda noche ha hecho algo.'; end if;
end $$;

savepoint abierto;
set local role authenticated;
do $$
declare v_anio int := (select v::int from _ej where k = 'anio'); v_cli uuid := (select v::uuid from _ej where k = 'cliente'); r text;
begin
  r := pg_temp.emitir('1', make_date(v_anio, 12, 28), v_cli);
  if r <> v_anio || '/1/2953' then raise exception 'PRUEBA eje1 · 4: la de este año sale «%».', r; end if;
  r := pg_temp.emitir('1', make_date(v_anio + 1, 1, 4), v_cli);
  if r <> (v_anio + 1) || '/1/1' then raise exception 'PRUEBA eje1 · 4: la del 4 de enero sale «%».', r; end if;
  raise notice '4 · este año sigue en la 2953 y la del 4 de enero es la %', r;
  if has_function_privilege('authenticated', 'public.conta_ano_nuevo()', 'execute') or has_function_privilege('anon', 'public.conta_ejercicio_abrir_siguiente(uuid,date)', 'execute')
     or has_function_privilege('authenticated', 'public.conta_series_empezar_de_nuevo(date)', 'execute') or has_table_privilege('authenticated', 'public.conta_ano_nuevo_hecho', 'select') then raise exception 'PRUEBA eje1 · 6: se pueden usar desde fuera.'; end if;
end $$;
reset role;
do $$
declare v_e uuid := (select v::uuid from _ej where k = 'empresa'); v_anio int := (select v::int from _ej where k = 'anio'); r int;
begin
  r := public._conta_qbo_numeracion_ok(v_e, '1', v_anio + 1);
  if r <> 2 then raise exception 'PRUEBA eje1 · 4: «Facturar el mes» del año nuevo sigue en la %.', r; end if;
  if public._conta_qbo_numeracion_ok(v_e, '2', v_anio + 1) <> 1 then raise exception 'PRUEBA eje1 · 4: la serie 2 no empieza en el 1.'; end if;
  update public.company set is_active = false where id = v_e;
  if public.conta_ejercicio_abrir_siguiente(v_e, make_date(v_anio + 1, 12, 20)) is not null then raise exception 'PRUEBA eje1 · 5: abre el año de una empresa desactivada.'; end if;
end $$;
rollback to savepoint abierto;
\i supabase/vuelta-atras/20261224T1010_vxkh92_eje1_abrir_el_ano.down.sql
do $$
declare v_e uuid := (select v::uuid from _ej where k = 'empresa'); v_anio int := (select v::int from _ej where k = 'anio');
begin
  if to_regclass('public.conta_ano_nuevo_hecho') is not null or to_regprocedure('public.conta_ano_nuevo()') is not null then raise exception 'PRUEBA eje1 · 7: la vuelta atrás deja algo.'; end if;
  if exists (select 1 from public.fiscal_year where company_id = v_e and starts_on > make_date(v_anio, 12, 31))
     or exists (select 1 from public.customer_invoice_counter where company_id = v_e and fiscal_year = v_anio + 1 and series_code in ('1', '2', '3')) then raise exception 'PRUEBA eje1 · 7: sigue abierto el año nuevo.'; end if;
  if (select jsonb_object_agg(code, starts_at) from public.invoice_series where company_id = v_e and is_active) <> '{"1": 2750, "2": 37, "3": 500}' then raise exception 'PRUEBA eje1 · 7: las series no vuelven a su «Empieza en».'; end if;
  if (select last_number from public.customer_invoice_counter where company_id = v_e and series_code = '1' and fiscal_year = v_anio) <> 2952 then raise exception 'PRUEBA eje1 · 7: el contador de este año ha cambiado.'; end if;
  raise notice 'PRUEBA eje1: bien.';
end $$;
rollback;
