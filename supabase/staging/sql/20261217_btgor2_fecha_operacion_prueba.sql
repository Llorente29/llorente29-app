-- supabase/staging/sql/20261217_btgor2_fecha_operacion_prueba.sql
--
-- SOLO STAGING. Prueba de la btgor2 (20261217T2100_btgor2_fecha_operacion), que el ensayo de staging pone delante en la misma
-- sesión. Todo en una transacción con ROLLBACK: staging no cambia. Nombra lo que cambia: public.conta_venta_guardar,
-- public.conta_venta_emitir, public.conta_vat_book_desde_asiento, public._verifactu_alta_de_factura,
-- public._verifactu_carga_de_factura y public.conta_erp10_emitidas_por_salir (cambian), y customer_invoice.operation_date (nueva).
--
-- En la empresa A de la cuenta de prueba (la de la V01, con sus 477 enlazadas), como su administrador a1, por el CAMINO de
-- Nueva factura (conta_venta_guardar + conta_venta_emitir), con un cliente inventado (T11):
--   1. Guardar: la fecha de operación igual a la de la factura no se guarda (null); distinta, sí; sin mandarla, se conserva;
--      posterior a la de la factura, no («no puede ser posterior»).
--   2. Emitir con fecha de operación de ayer: sale; la anotación del libro de IVA lleva operation_date = ayer (el 303 la cuenta
--      por ella); si VeriFactu está encendido en A, su registro lleva fecha_operacion; ya emitida, no se puede cambiar.
--   3. Con la fecha de operación en un periodo del 303 ya presentado (el 4T del año pasado, presentado dentro de la
--      transacción): no se emite («fecha_operacion»), sigue en borrador y el contador no se mueve.
--   4. Una sin fecha de operación: como siempre (la anotación, sin operation_date).
--   5. La vuelta atrás: las seis funciones, las de antes byte a byte (lo compara _restaurar_funcion); sin disparador ni CHECK.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA btgor2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'customer_invoice' and column_name = 'operation_date') then
    raise exception 'PRUEBA btgor2 · 0: falta la 2100 delante.';
  end if;
  if strpos(pg_get_functiondef('public.conta_venta_emitir(uuid,text)'::regprocedure), 'btgor2') = 0 then raise exception 'PRUEBA btgor2 · 0: conta_venta_emitir no es la de la 2100.'; end if;
end $$;
create temp table _bo (k text primary key, v text) on commit drop;
grant all on _bo to authenticated;

-- Preparar (como postgres): la empresa A y el 303 del 4T del año pasado, presentado.
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid; v_anio int := extract(year from (now() at time zone 'Europe/Madrid'))::int;
begin
  select c.id into v_e from public.company c where c.account_id = v_acc
     and exists (select 1 from public.company_account_link k where k.company_id = c.id and k.entity = 'tax_rate' and k.role = 'repercutido')
   order by c.created_at limit 1;
  if v_e is null then raise exception 'PRUEBA btgor2 · 0: la cuenta A no tiene una empresa con sus 477 enlazadas.'; end if;
  insert into _bo values ('empresa', v_e::text), ('anio', v_anio::text), ('hoy', (now() at time zone 'Europe/Madrid')::date::text),
    ('t21', (select id::text from public.tax_rate where code = 'iva_general' and company_id is null)),
    ('c705', (select id::text from public.company_account where company_id = v_e and code = '70500000'));
  if exists (select 1 from _bo where v is null) then raise exception 'PRUEBA btgor2 · 0: falta algo de la empresa A (%).', (select string_agg(k, ', ') from _bo where v is null); end if;
  delete from public.tax_return where company_id = v_e and form_code = '303' and fiscal_year = v_anio - 1 and period = '4T';
  -- Presentado (tax_return_check5/6: con su fecha, por dónde, su CSV inventado y su resultado).
  insert into public.tax_return (account_id, company_id, form_code, fiscal_year, cadence, period, due_date, status, filed_at, filed_via, aeat_csv, result_kind, amount)
  values (v_acc, v_e, '303', v_anio - 1, 'quarterly', '4T', make_date(v_anio, 1, 30), 'filed', now(), 'outside', 'PRUEBABTGOR2', 'zero', 0);
  -- Ayer (la fecha de operación del paso 2) no puede caer en un periodo ya declarado (conta_iva_presentado no es del usuario).
  if public.conta_iva_presentado(v_e, (now() at time zone 'Europe/Madrid')::date - 1) is not null
     or public.conta_mes_cerrado(v_e, (now() at time zone 'Europe/Madrid')::date - 1) then
    raise exception 'PRUEBA btgor2 · 0: ayer cae en un periodo de IVA presentado o cerrado de la empresa A.';
  end if;
end $$;

create function pg_temp.borrador(p_fecha date, p_op date, p_cli uuid) returns uuid language sql as $$
  select (public.conta_venta_guardar((select v::uuid from _bo where k = 'empresa'), null,
    jsonb_build_object('cliente_id', p_cli, 'fecha', p_fecha) || case when p_op is null then '{}'::jsonb else jsonb_build_object('fecha_operacion', p_op) end,
    jsonb_build_array(jsonb_build_object('concepto', 'Prueba btgor2', 'cantidad', 1, 'precio', 50, 'descuento', 0,
      'tipo_id', (select v::uuid from _bo where k = 't21'), 'cuenta_id', (select v::uuid from _bo where k = 'c705'))), 'Prueba btgor2')->>'id')::uuid $$;
-- Volver a guardar la cabecera de un borrador con lo que se mande; si no se puede, «no:<mensaje>».
create function pg_temp.guardar(p_id uuid, p_datos jsonb) returns text language plpgsql as $$
declare v_m text;
begin
  perform public.conta_venta_guardar((select v::uuid from _bo where k = 'empresa'), p_id,
    jsonb_build_object('cliente_id', (select party_id from public.customer_invoice where id = p_id), 'fecha', (select issue_date from public.customer_invoice where id = p_id)) || p_datos,
    jsonb_build_array(jsonb_build_object('concepto', 'Prueba btgor2', 'cantidad', 1, 'precio', 50, 'descuento', 0,
      'tipo_id', (select v::uuid from _bo where k = 't21'), 'cuenta_id', (select v::uuid from _bo where k = 'c705'))), 'Prueba btgor2');
  return 'ok';
exception when sqlstate '23514' then
  get stacked diagnostics v_m = message_text;
  return 'no:' || v_m;
end $$;
create function pg_temp.emitir(p_id uuid) returns text language plpgsql as $$
declare v_h text;
begin
  return public.conta_venta_emitir(p_id, 'Prueba btgor2')->>'numero';
exception when sqlstate '23514' then
  get stacked diagnostics v_h = pg_exception_hint;
  return 'no:' || coalesce(v_h, '');
end $$;
create function pg_temp.op(p_id uuid) returns date language sql as $$ select operation_date from public.customer_invoice where id = p_id $$;
-- La anotación del libro de IVA de la factura (como postgres: el libro no se lee por la API).
create function pg_temp.libro_op(p_id uuid) returns text language sql security definer as $$
  select coalesce(string_agg(coalesce(v.operation_date::text, 'null'), ','), 'sin anotación') from public.vat_book_entry v
   where v.entry_id = (select entry_id from public.customer_invoice where id = p_id) $$;
grant execute on function pg_temp.libro_op(uuid) to authenticated;
create function pg_temp.vf_op(p_id uuid) returns text language sql security definer as $$
  select coalesce((select coalesce(r.fecha_operacion::text, 'null') from public.verifactu_registro r where r.invoice_id = p_id order by r.generado_at desc limit 1), 'sin registro') $$;
grant execute on function pg_temp.vf_op(uuid) to authenticated;
-- Cambiar a mano la fecha de operación (como postgres, sin RLS): «no» si el disparador no deja.
create function pg_temp.cambiar_op(p_id uuid, p_op date) returns text language plpgsql security definer as $$
begin
  update public.customer_invoice set operation_date = p_op where id = p_id;
  return 'si';
exception when sqlstate '23514' then return 'no';
end $$;
grant execute on function pg_temp.cambiar_op(uuid, date) to authenticated;

-- Como el administrador a1.
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare
  v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
  v_anio int := (select v::int from _bo where k = 'anio'); v_hoy date := (select v::date from _bo where k = 'hoy');
  v_ayer date; v_cli uuid; v_f uuid; r text; v_n int;
begin
  v_ayer := v_hoy - 1;
  v_cli := (public.party_save_customer(v_acc, null, 'Cliente Prueba btgor2', '12345678Z', '{}'::jsonb, 'Prueba btgor2')->>'party_id')::uuid;

  -- 1 · Guardar.
  v_f := pg_temp.borrador(v_hoy, v_hoy, v_cli);
  if pg_temp.op(v_f) is not null then raise exception 'PRUEBA btgor2 · 1: la de la factura se guardó como fecha de operación (%).', pg_temp.op(v_f); end if;
  r := pg_temp.guardar(v_f, jsonb_build_object('fecha_operacion', v_ayer));
  if r <> 'ok' or pg_temp.op(v_f) is distinct from v_ayer then raise exception 'PRUEBA btgor2 · 1: con ayer da «%» y guarda %.', r, pg_temp.op(v_f); end if;
  r := pg_temp.guardar(v_f, '{}'::jsonb);
  if r <> 'ok' or pg_temp.op(v_f) is distinct from v_ayer then raise exception 'PRUEBA btgor2 · 1: sin mandarla no se conserva (%).', pg_temp.op(v_f); end if;
  r := pg_temp.guardar(v_f, jsonb_build_object('fecha_operacion', v_hoy + 1));
  if r not like 'no:%posterior%' then raise exception 'PRUEBA btgor2 · 1: posterior a la factura da «%».', r; end if;
  if pg_temp.op(v_f) is distinct from v_ayer then raise exception 'PRUEBA btgor2 · 1: la posterior la cambió (%).', pg_temp.op(v_f); end if;
  raise notice '1 · guardar: la de la factura → null; ayer → %; sin mandarla, se conserva; mañana → «%»', v_ayer, r;

  -- 2 · Emitir con fecha de operación de ayer.
  r := pg_temp.emitir(v_f);
  if r like 'no:%' then raise exception 'PRUEBA btgor2 · 2: con fecha de operación de ayer no se emite («%»).', r; end if;
  if pg_temp.libro_op(v_f) <> v_ayer::text then raise exception 'PRUEBA btgor2 · 2: el libro de IVA lleva «%» y no %.', pg_temp.libro_op(v_f), v_ayer; end if;
  if pg_temp.vf_op(v_f) not in ('sin registro', v_ayer::text) then raise exception 'PRUEBA btgor2 · 2: VeriFactu lleva «%» y no %.', pg_temp.vf_op(v_f), v_ayer; end if;
  if pg_temp.cambiar_op(v_f, v_ayer - 1) <> 'no' then raise exception 'PRUEBA btgor2 · 2: se pudo cambiar la fecha de operación de una emitida.'; end if;
  raise notice '2 · emitida la % con fecha de operación %: libro %, VeriFactu %, ya no se cambia', r, v_ayer, pg_temp.libro_op(v_f), pg_temp.vf_op(v_f);

  -- 3 · Con la fecha de operación en el 4T del año pasado (presentado): no se emite.
  v_f := pg_temp.borrador(v_hoy, make_date(v_anio - 1, 11, 15), v_cli);
  select count(*) into v_n from public.customer_invoice where company_id = (select v::uuid from _bo where k = 'empresa') and status <> 'borrador';
  r := pg_temp.emitir(v_f);
  if r <> 'no:fecha_operacion' then raise exception 'PRUEBA btgor2 · 3: con la operación en un 303 presentado da «%».', r; end if;
  if (select status from public.customer_invoice where id = v_f) <> 'borrador' then raise exception 'PRUEBA btgor2 · 3: la factura no sigue en borrador.'; end if;
  if (select count(*) from public.customer_invoice where company_id = (select v::uuid from _bo where k = 'empresa') and status <> 'borrador') <> v_n then
    raise exception 'PRUEBA btgor2 · 3: se emitió algo.';
  end if;
  raise notice '3 · operación en el 4T de % (presentado): no se emite, sigue en borrador', v_anio - 1;

  -- 4 · Sin fecha de operación: como siempre.
  v_f := pg_temp.borrador(v_hoy, null, v_cli);
  r := pg_temp.emitir(v_f);
  if r like 'no:%' then raise exception 'PRUEBA btgor2 · 4: sin fecha de operación no se emite («%»).', r; end if;
  if pg_temp.libro_op(v_f) <> 'null' then raise exception 'PRUEBA btgor2 · 4: el libro lleva «%».', pg_temp.libro_op(v_f); end if;
  raise notice '4 · sin fecha de operación → %, libro sin ella', r;
end $$;
reset role;

-- La salida a ERP10 dice la fecha de operación de la factura.
do $$ begin
  if strpos(pg_get_functiondef('public.conta_erp10_emitidas_por_salir(uuid,date)'::regprocedure), '''operacion'', ci.operation_date') = 0 then
    raise exception 'PRUEBA btgor2 · ERP10: la salida no lleva la fecha de operación.';
  end if;
end $$;

-- 5 · La vuelta atrás. Con facturas que ya llevan fecha de operación para sin tocar nada (su guarda); aquí, la de la prueba se
-- vacía antes (como postgres, sin el disparador) para que la vuelta atrás lo deje todo como estaba.
alter table public.customer_invoice disable trigger trg_customer_invoice_fecha_operacion;
update public.customer_invoice set operation_date = null where operation_date is not null;
alter table public.customer_invoice enable trigger trg_customer_invoice_fecha_operacion;
\i supabase/vuelta-atras/20261217T2100_btgor2_fecha_operacion.down.sql
do $$
declare f text;
begin
  foreach f in array array['public.conta_venta_guardar(uuid,uuid,jsonb,jsonb,text)', 'public.conta_venta_emitir(uuid,text)', 'public.conta_vat_book_desde_asiento(uuid)',
                           'public._verifactu_alta_de_factura(uuid,text)', 'public._verifactu_carga_de_factura(uuid,text)', 'public.conta_erp10_emitidas_por_salir(uuid,date)'] loop
    if strpos(pg_get_functiondef(f::regprocedure), 'btgor2') > 0 then raise exception 'PRUEBA btgor2 · 5: % sigue siendo la nueva.', f; end if;
  end loop;
  if exists (select 1 from pg_trigger where tgname = 'trg_customer_invoice_fecha_operacion') then raise exception 'PRUEBA btgor2 · 5: el disparador sigue.'; end if;
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'customer_invoice' and column_name = 'operation_date') then
    raise exception 'PRUEBA btgor2 · 5: la columna sigue.';
  end if;
  raise notice '5 · la vuelta atrás deja las seis funciones como estaban y quita el disparador, el CHECK y la columna (vacía)';
end $$;
rollback;
