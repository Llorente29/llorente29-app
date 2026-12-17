-- supabase/staging/sql/20261217_ha8in7_serie_al_emitir_prueba.sql
--
-- SOLO STAGING. Prueba de la ha8in7 (20261217T1900_ha8in7_serie_al_emitir), que el ensayo de staging pone delante en la misma
-- sesión. Todo en una transacción con ROLLBACK: staging no cambia. Nombra lo que cambia y lo nuevo:
-- public.conta_venta_emitir(uuid,text) (cambia) y public.conta_venta_series_para_emitir(uuid,int) (nueva).
--
-- En la empresa A de la cuenta de prueba (la de la V01, con sus 477 enlazadas), como su administrador a1, con las series 1 y 3
-- de QBO («{año}/{serie}/{número}») inventadas dentro de la transacción (T11) y «Facturar con Sumied» encendido. Por sus CAMINOS
-- (Nueva factura y «Facturar el mes» acaban en conta_venta_emitir):
--   1. La lista de series: la 1 y la 3, con el número que saldría (la 3, con el contador en 144: la 145) y «releer ERP10».
--   2. Emitir en la serie 3 con fecha de hoy: la 145; el contador, en 145.
--   3. Otra de la serie 3 con fecha anterior a la de la 145: no se emite («fecha_anterior»), sigue en borrador y el contador
--      sigue en 145. Con la misma fecha que la 145: sale la 146.
--   4. ERP10 por delante (leído por la API en la 160): la siguiente sale la 161, nunca una que ya tenga ERP10; la lista lo
--      anunciaba; y «Facturar el mes» (_conta_qbo_numeracion_ok) sigue en la 162, sin «hueco» ni «por delante».
--   5. Una empresa que no factura con Sumied: lo de ERP10 por la API no cuenta (como antes) y la lista no pide releer ERP10.
--   6. La vuelta atrás: conta_venta_emitir, la de antes byte a byte (_restaurar_funcion compara su huella); la lista, fuera.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA ha8in7: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_venta_series_para_emitir(uuid,int)') is null then raise exception 'PRUEBA ha8in7 · 0: falta la 1900 delante.'; end if;
  if strpos(pg_get_functiondef('public.conta_venta_emitir(uuid,text)'::regprocedure), 'fecha_anterior') = 0 then raise exception 'PRUEBA ha8in7 · 0: conta_venta_emitir no es la de la 1900.'; end if;
end $$;
create temp table _ha (k text primary key, v text) on commit drop;
grant all on _ha to authenticated;

-- Preparar (como postgres): la empresa A con las series 1 y 3 de QBO, contadores 2952 y 144, y «Facturar con Sumied» encendido.
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid; v_anio int := extract(year from (now() at time zone 'Europe/Madrid'))::int;
begin
  select c.id into v_e from public.company c where c.account_id = v_acc
     and exists (select 1 from public.company_account_link k where k.company_id = c.id and k.entity = 'tax_rate' and k.role = 'repercutido')
   order by c.created_at limit 1;
  if v_e is null then raise exception 'PRUEBA ha8in7 · 0: la cuenta A no tiene una empresa con sus 477 enlazadas.'; end if;
  update public.invoice_series set is_active = false where company_id = v_e;
  delete from public.invoice_series where company_id = v_e and code in ('1', '3');
  insert into public.invoice_series (account_id, company_id, code, name, doc_type, digits, reset_yearly, starts_at, is_active, formato)
  values (v_acc, v_e, '1', 'Serie 1', 'invoice', 6, true, 2750, true, '{año}/{serie}/{número}'),
         (v_acc, v_e, '3', 'Serie 3', 'invoice', 6, true, 135, true, '{año}/{serie}/{número}');
  delete from public.customer_invoice_counter where company_id = v_e and series_code in ('1', '3');
  insert into public.customer_invoice_counter (company_id, account_id, series_code, fiscal_year, last_number)
  values (v_e, v_acc, '1', v_anio, 2952), (v_e, v_acc, '3', v_anio, 144);
  delete from public.conta_estimacion_emitida where company_id = v_e;
  delete from public.conta_cegid_factura where company_id = v_e;
  delete from public.conta_cegid_serie_leida where company_id = v_e;
  insert into public.conta_gestoria_ajustes (company_id, account_id, factura_sumied_desde) values (v_e, v_acc, make_date(v_anio, 1, 1))
  on conflict (company_id) do update set factura_sumied_desde = excluded.factura_sumied_desde;
  if exists (select 1 from public.customer_invoice where company_id = v_e and series_code in ('1', '3', v_anio || '1', v_anio || '3') and status <> 'borrador') then
    raise exception 'PRUEBA ha8in7 · 0: la empresa A ya tiene emitidas en las series 1 o 3.';
  end if;
  insert into _ha values ('empresa', v_e::text), ('anio', v_anio::text), ('hoy', (now() at time zone 'Europe/Madrid')::date::text),
    ('t21', (select id::text from public.tax_rate where code = 'iva_general' and company_id is null)),
    ('c705', (select id::text from public.company_account where company_id = v_e and code = '70500000'));
  if exists (select 1 from _ha where v is null) then raise exception 'PRUEBA ha8in7 · 0: falta algo de la empresa A (%).', (select string_agg(k, ', ') from _ha where v is null); end if;
end $$;

create function pg_temp.contador(p_serie text) returns int language sql security definer as $$
  select last_number from public.customer_invoice_counter where company_id = (select v::uuid from _ha where k = 'empresa')
     and series_code = p_serie and fiscal_year = (select v::int from _ha where k = 'anio') $$;
grant execute on function pg_temp.contador(text) to authenticated;
-- Lo que deja la lectura de ERP10 por la API antes de emitir (leerErp10AntesDeEmitir): aquí, como postgres.
create function pg_temp.erp10_leido(p_serie text, p_ultimo int) returns void language sql security definer as $$
  insert into public.conta_cegid_serie_leida (company_id, account_id, ejercicio, serie, ultimo, leido_at)
  values ((select v::uuid from _ha where k = 'empresa'), 'c01a0000-0000-4000-8000-00000000000a', (select v::int from _ha where k = 'anio'), p_serie, p_ultimo, now())
  on conflict (company_id, ejercicio, serie) do update set ultimo = excluded.ultimo, leido_at = excluded.leido_at $$;
grant execute on function pg_temp.erp10_leido(text, int) to authenticated;
create function pg_temp.sin_sumied() returns void language sql security definer as $$
  update public.conta_gestoria_ajustes set factura_sumied_desde = null where company_id = (select v::uuid from _ha where k = 'empresa') $$;
grant execute on function pg_temp.sin_sumied() to authenticated;
create function pg_temp.facturar_el_mes(p_serie text) returns text language plpgsql security definer as $$
declare r int; v_h text;
begin
  r := public._conta_qbo_numeracion_ok((select v::uuid from _ha where k = 'empresa'), p_serie, (select v::int from _ha where k = 'anio'));
  return r::text;
exception when sqlstate '23514' then
  get stacked diagnostics v_h = pg_exception_hint;
  return 'no:' || coalesce(v_h, '');
end $$;
grant execute on function pg_temp.facturar_el_mes(text) to authenticated;
-- Una factura nueva en borrador (Nueva factura: conta_venta_guardar) de la serie y fecha dadas.
create function pg_temp.borrador(p_serie text, p_fecha date, p_cli uuid) returns uuid language sql as $$
  select (public.conta_venta_guardar((select v::uuid from _ha where k = 'empresa'), null,
    jsonb_build_object('cliente_id', p_cli, 'fecha', p_fecha, 'serie', p_serie),
    jsonb_build_array(jsonb_build_object('concepto', 'Prueba ha8in7', 'cantidad', 1, 'precio', 50, 'descuento', 0,
      'tipo_id', (select v::uuid from _ha where k = 't21'), 'cuenta_id', (select v::uuid from _ha where k = 'c705'))), 'Prueba ha8in7')->>'id')::uuid $$;
-- Emitir; si no se emite, «no:<hint>».
create function pg_temp.emitir(p_id uuid) returns text language plpgsql as $$
declare v_h text;
begin
  return public.conta_venta_emitir(p_id, 'Prueba ha8in7')->>'numero';
exception when sqlstate '23514' then
  get stacked diagnostics v_h = pg_exception_hint;
  return 'no:' || coalesce(v_h, '');
end $$;
create function pg_temp.de_la_serie(p_serie text) returns jsonb language sql as $$
  select x from jsonb_array_elements(public.conta_venta_series_para_emitir((select v::uuid from _ha where k = 'empresa'), (select v::int from _ha where k = 'anio'))) x
   where x->>'serie' = p_serie $$;

-- Como el administrador a1.
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare
  v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
  v_anio int := (select v::int from _ha where k = 'anio'); v_hoy date := (select v::date from _ha where k = 'hoy');
  v_cli uuid; v_x jsonb; v_f uuid; r text;
begin
  v_cli := (public.party_save_customer(v_acc, null, 'Cliente Prueba ha8in7', '12345678Z', '{}'::jsonb, 'Prueba ha8in7')->>'party_id')::uuid;

  -- 1 · La lista de series.
  if (select count(*) from jsonb_array_elements(public.conta_venta_series_para_emitir((select v::uuid from _ha where k = 'empresa'), v_anio))) <> 2 then
    raise exception 'PRUEBA ha8in7 · 1: la lista no trae las dos series activas: %.', public.conta_venta_series_para_emitir((select v::uuid from _ha where k = 'empresa'), v_anio);
  end if;
  v_x := pg_temp.de_la_serie('3');
  if (v_x->>'siguiente')::int <> 145 or v_x->>'siguiente_texto' <> v_anio || '/3/145' or not (v_x->>'leer_erp10')::boolean or (v_x->>'rectificativas')::boolean then
    raise exception 'PRUEBA ha8in7 · 1: la serie 3 en la lista es %.', v_x;
  end if;
  raise notice '1 · lista: serie 3 → % (releer ERP10: %)', v_x->>'siguiente_texto', v_x->>'leer_erp10';

  -- 2 · Emitir en la serie 3 con fecha de hoy: la 145.
  r := pg_temp.emitir(pg_temp.borrador('3', v_hoy, v_cli));
  if r <> v_anio || '/3/145' then raise exception 'PRUEBA ha8in7 · 2: salió «%» y no la %/3/145.', r, v_anio; end if;
  if pg_temp.contador('3') <> 145 then raise exception 'PRUEBA ha8in7 · 2: el contador de la 3 queda en %.', pg_temp.contador('3'); end if;
  raise notice '2 · serie 3, hoy → %', r;

  -- 3 · Fecha anterior a la de la 145: no se emite; con la misma fecha, la 146.
  if extract(doy from v_hoy) > 1 then
    v_f := pg_temp.borrador('3', v_hoy - 1, v_cli);
    r := pg_temp.emitir(v_f);
    if r <> 'no:fecha_anterior' then raise exception 'PRUEBA ha8in7 · 3: con fecha anterior a la 145 se da «%».', r; end if;
    if (select status from public.customer_invoice where id = v_f) <> 'borrador' then raise exception 'PRUEBA ha8in7 · 3: la factura no sigue en borrador.'; end if;
    if pg_temp.contador('3') <> 145 then raise exception 'PRUEBA ha8in7 · 3: el contador se ha movido a %.', pg_temp.contador('3'); end if;
    raise notice '3 · fecha anterior a la 145: no se emite, sigue en borrador y el contador en 145';
  else
    raise notice '3 · hoy es 1 de enero: no hay fecha anterior del año que probar';
  end if;
  r := pg_temp.emitir(pg_temp.borrador('3', v_hoy, v_cli));
  if r <> v_anio || '/3/146' then raise exception 'PRUEBA ha8in7 · 3: con la misma fecha salió «%» y no la 146.', r; end if;
  raise notice '3 · con la misma fecha que la 145 → %', r;

  -- 4 · ERP10 por delante (leído por la API en la 160): la 161; la lista lo anunciaba; «Facturar el mes», en la 162.
  perform pg_temp.erp10_leido('3', 160);
  v_x := pg_temp.de_la_serie('3');
  if (v_x->>'siguiente')::int <> 161 then raise exception 'PRUEBA ha8in7 · 4: la lista anuncia la % y no la 161.', v_x->>'siguiente'; end if;
  r := pg_temp.emitir(pg_temp.borrador('3', v_hoy, v_cli));
  if r <> v_anio || '/3/161' then raise exception 'PRUEBA ha8in7 · 4: con ERP10 en la 160 salió «%» y no la 161.', r; end if;
  if pg_temp.contador('3') <> 161 then raise exception 'PRUEBA ha8in7 · 4: el contador queda en % y no en 161.', pg_temp.contador('3'); end if;
  r := pg_temp.facturar_el_mes('3');
  if r <> '162' then raise exception 'PRUEBA ha8in7 · 4: «Facturar el mes» da «%» y no la 162.', r; end if;
  raise notice '4 · ERP10 en la 160 → la %/3/161 (contador 161); «Facturar el mes» sigue en la %', v_anio, r;

  -- 5 · Sin «Facturar con Sumied»: lo de ERP10 por la API no cuenta (como antes) y la lista no pide releer.
  perform pg_temp.sin_sumied();
  perform pg_temp.erp10_leido('3', 200);
  v_x := pg_temp.de_la_serie('3');
  if (v_x->>'leer_erp10')::boolean or (v_x->>'siguiente')::int <> 162 then raise exception 'PRUEBA ha8in7 · 5: la lista da %.', v_x; end if;
  r := pg_temp.emitir(pg_temp.borrador('3', v_hoy, v_cli));
  if r <> v_anio || '/3/162' then raise exception 'PRUEBA ha8in7 · 5: sin «Facturar con Sumied» salió «%» y no la 162.', r; end if;
  raise notice '5 · sin «Facturar con Sumied»: la lectura de ERP10 no cuenta → %', r;
end $$;
reset role;

-- 6 · La vuelta atrás: conta_venta_emitir, la de antes byte a byte (lo compara _restaurar_funcion); la lista, fuera.
\i supabase/vuelta-atras/20261217T1900_ha8in7_serie_al_emitir.down.sql
do $$ begin
  if strpos(pg_get_functiondef('public.conta_venta_emitir(uuid,text)'::regprocedure), 'ha8in7') > 0 then raise exception 'PRUEBA ha8in7 · 6: emitir sigue siendo la nueva.'; end if;
  if to_regprocedure('public.conta_venta_series_para_emitir(uuid,int)') is not null then raise exception 'PRUEBA ha8in7 · 6: la lista sigue.'; end if;
  raise notice '6 · la vuelta atrás deja emitir como estaba y quita la lista';
end $$;
rollback;
