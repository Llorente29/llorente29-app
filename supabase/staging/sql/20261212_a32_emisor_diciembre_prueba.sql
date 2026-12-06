-- supabase/staging/sql/20261212_a32_emisor_diciembre_prueba.sql
--
-- SOLO STAGING. Prueba del A32 (20261212T0100_a32_varias_facturas_del_mes y 20261212T0110_a32_emisor_diciembre): «Emitir lo
-- nuevo» de diciembre. Todo en una transacción con ROLLBACK: staging no cambia y no se emite nada de verdad. Nombra lo que
-- cambia: public.conta_factura_sumied_emitida, public.conta_qbo_emitir, public.conta_qbo_emision_pedir,
-- public.conta_qbo_simplificadas_emitir, public.conta_qbo_relacion_del_mes, public._conta_qbo_fecha_emision,
-- public._conta_qbo_cobrado_de, public._conta_qbo_ya_emitida, public._conta_qbo_emision_quedan, public._conta_qbo_emision_hechas
-- y public.conta_qbo_emision_avance.
--
-- El día de hoy de la facturación sale de public._conta_qbo_hoy(): aquí, dentro de la transacción (y deshecho al final), se cambia
-- para que lea el día de la prueba (a32.hoy). En la cuenta A de las semillas (K02), con su administrador a1, todo INVENTADO (T11):
-- una empresa nueva, su cliente 901, sus líneas del mes (sin retirar de Cegid) y la serie 1 de QBO en la 2026/1/2749.
-- Los caminos:
--   0. La vuelta atrás de las dos (al principio, sin facturas dobles; deshecha con un punto de guardado): la clave de antes y las
--      funciones de antes.
--   2. Noviembre intacto (antes de emitir diciembre): pedir noviembre sigue pidiendo retirar de Cegid; comprobarlo, el visto
--      bueno; y una segunda factura del mismo cliente en noviembre la sigue parando conta_qbo_emitir.
--   1. Diciembre (hoy, en diciembre): se pide y se emite SIN retirar de Cegid y SIN visto bueno del mes: la 2026/1/2750 del 901.
--   3. Segunda factura del mismo cliente en diciembre: el 901 paga algo más → la 2026/1/2751, otra factura de diciembre. El avance
--      del segundo trabajo cuenta solo la suya.
--   4. Un cobro no se factura dos veces: comprobarlo otra vez lo para; meterlo a mano en otra factura, la base lo impide.
--   5. Revisar: la línea ya facturada no se corrige; la nueva del mismo cliente, sí. «Cobros y facturas del mes» enseña lo por
--      emitir del 901 aunque ya tenga facturas.
--   6. Enero: el 08/01/2027 se emite lo de diciembre con fecha 31/12/2026 y la numeración de 2026 (la 2026/1/2752), aunque en la
--      serie ya haya una factura de 2027; desde el 16/01/2027, no.
--   7. La vuelta atrás de las funciones al final (con facturas dobles ya hechas, la de la clave para: lo dice su fichero).

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA A32: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public._conta_qbo_sin_cegid(text)') is null or to_regprocedure('public._conta_qbo_hoy()') is null then
    raise exception 'PRUEBA A32 · 0: faltan la 20261212T0100 y la 0110 delante.';
  end if;
end $$;
set local statement_timeout = '300s';
create temp table _a32 (k text primary key, v text) on commit drop;
grant all on _a32 to authenticated;

-- 0 · La vuelta atrás, al principio (sin facturas dobles), y deshecha -----------------------------------------------------------
savepoint a32_vuelta;
\i supabase/vuelta-atras/20261212T0110_a32_emisor_diciembre.down.sql
\i supabase/vuelta-atras/20261212T0100_a32_varias_facturas_del_mes.down.sql
do $$ begin
  if to_regprocedure('public._conta_qbo_sin_cegid(text)') is not null or to_regprocedure('public._conta_qbo_hoy()') is not null
     or strpos(pg_get_functiondef('public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)'::regprocedure), 'A32') > 0
     or strpos(pg_get_functiondef('public.conta_qbo_relacion_del_mes(uuid,date)'::regprocedure), 'A32') > 0
     or strpos(pg_get_functiondef('public.conta_qbo_emision_avance(uuid,text)'::regprocedure), 'A32') > 0
     or (select pg_get_constraintdef(oid) from pg_constraint where conname = 'conta_factura_sumied_emitida_pkey') <> 'PRIMARY KEY (company_id, mes, serie, cliente)'
     or not exists (select 1 from pg_constraint where conname = 'conta_factura_sumied_emitida_invoice_id_key') then
    raise exception 'PRUEBA A32 · 0: la vuelta atrás no deja la clave y las funciones de antes.';
  end if;
  raise notice 'PRUEBA A32 · 0: la vuelta atrás deja la clave (empresa, mes, serie, cliente) y las diez funciones de antes.';
end $$;
rollback to savepoint a32_vuelta;
do $$ begin
  if (select pg_get_constraintdef(oid) from pg_constraint where conname = 'conta_factura_sumied_emitida_pkey') <> 'PRIMARY KEY (invoice_id)' then
    raise exception 'PRUEBA A32 · 0: la clave de la A32 no es la factura.';
  end if;
end $$;

-- El día de hoy de la facturación, el de la prueba (solo en esta transacción).
create or replace function public._conta_qbo_hoy() returns date language sql stable set search_path = public as $$
  select coalesce(nullif(current_setting('a32.hoy', true), '')::date, (now() at time zone 'Europe/Madrid')::date)
$$;
-- Diciembre: hoy, si estamos en diciembre de 2026; si no, el 10/12/2026.
select set_config('a32.hoy', (case when (now() at time zone 'Europe/Madrid')::date between date '2026-12-01' and date '2026-12-15'
  then (now() at time zone 'Europe/Madrid')::date else date '2026-12-10' end)::text, true);

-- Preparar (como postgres) ---------------------------------------------------------------------------------------------------
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_q uuid; v_plan text; v_p uuid;
begin
  insert into public.company (account_id, legal_name, trade_name, tax_id) values (v_acc, 'Prueba A32, S.L.', 'Prueba A32', 'B00000932') returning id into v_q;
  select plan into v_plan from public.pgc_account where plan = 'pymes' limit 1;
  insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source, created_by_name)
  values (v_acc, v_q, v_plan, '57200000', '572', 'Bancos (prueba A32)', 'own', 'manual', 'Prueba A32');
  insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on) values (v_acc, v_q, '2026', date '2026-01-01', date '2026-12-31');
  insert into public.conta_gestoria_ajustes (company_id, account_id, factura_sumied_desde) values (v_q, v_acc, date '2026-01-01');
  perform public._conta_cobro_cuenta(v_q, public._conta_cobro_ajustes(v_q)->>'cuenta_ingresos', 'Prestaciones de servicios', 'Prueba A32');
  insert into public.invoice_series (account_id, company_id, code, name, doc_type, digits, reset_yearly, starts_at, is_active, formato)
  values (v_acc, v_q, '1', 'Serie 1', 'invoice', 6, true, 2750, true, '{año}/{serie}/{número}');
  insert into public.customer_invoice_counter (company_id, account_id, series_code, fiscal_year, last_number) values (v_q, v_acc, '1', 2026, 2749);
  insert into public.conta_cegid_factura (company_id, account_id, ejercicio, serie, codigo, cliente, total, fecha_cegid, leido_at)
  values (v_q, v_acc, 2026, '1', 2749, 901, 60.50, 20261130, now() - interval '3 days');
  insert into public.conta_cegid_serie_leida (company_id, account_id, ejercicio, serie, ultimo, leido_at) values (v_q, v_acc, 2026, '1', 2749, now());
  insert into public.party (account_id, name, tax_id) values (v_acc, 'Cliente A32 901', '00000001R') returning id into v_p;
  insert into public.customer_fiscal (party_id, account_id, legal_name, fiscal_street, fiscal_postal_code, fiscal_city) values (v_p, v_acc, 'Cliente A32 901', 'Calle Inventada 901', '28000', 'Madrid');
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente, gc_cliente_id) values (v_q, v_p, v_acc, 901, 'CLA32-901');
  -- Diciembre: la primera línea del 901, mandada y SIN retirar de Cegid.
  insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, incidencia, concepto, serie, texto, base, total, estado, mandada_por)
  values (v_q, v_acc, 'tpv:a32-1', '2026-12', 901, 9321, '0039', '1', 'Asesoria', 50, 60.50, 'mandada', 'Prueba A32');
  -- Noviembre: una línea del 901, sin retirar y sin visto bueno.
  insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, incidencia, concepto, serie, texto, base, total, estado, mandada_por)
  values (v_q, v_acc, 'tpv:a32-n1', '2026-11', 901, 9320, '0039', '1', 'Asesoria', 50, 60.50, 'mandada', 'Prueba A32');
  insert into _a32 values ('q', v_q::text), ('acc', v_acc::text), ('party', v_p::text);
end $$;

create function pg_temp.v(k text) returns text language sql as $$ select v from _a32 where _a32.k = $1 $$;
create function pg_temp.para(sql text, como text) returns boolean language plpgsql as $$
begin
  begin execute sql; exception when others then
    if sqlerrm not like como then raise notice 'PRUEBA A32 · dijo: %', sqlerrm; end if;
    return sqlerrm like como;
  end;
  return false;
end $$;
-- Una factura del 901 con un cobro: base al 21 % que da el total al céntimo (6050 = 5000 + 1050; 12100 = 10000 + 2100…).
create function pg_temp.factura(cobro text, base_cent bigint) returns jsonb language sql as $$
  select jsonb_build_object('cliente', 901, 'nombre', 'Cliente A32 901', 'total_cent', base_cent + round(base_cent * 0.21)::bigint, 'cobros', jsonb_build_array(cobro),
    'lineas', jsonb_build_array(jsonb_build_object('concepto', 'Asesoría', 'base_cent', base_cent, 'iva_cent', round(base_cent * 0.21)::bigint)), 'suplidos', '[]'::jsonb,
    'pdf', jsonb_build_object('filas', jsonb_build_array(jsonb_build_object('tipo', 'linea', 'nombre', 'Asesoría', 'mes', null, 'explicacion', null, 'cantidad', 1,
      'precioCent', base_cent, 'importeCent', base_cent)), 'pago', jsonb_build_object('forma', 'Tarjeta', 'detalle', null), 'pagado', null)) $$;
-- Trabajar el trabajo pedido hasta acabar (como el cron): comprobar, emitir y cerrar.
create function pg_temp.trabajar() returns text language plpgsql as $$
declare v_id uuid; v_r text; v_n int := 0;
begin
  select id into v_id from public.conta_qbo_emision where company_id = pg_temp.v('q')::uuid and estado = 'pedido';
  if v_id is null then return 'nada pedido'; end if;
  loop
    v_r := public.conta_qbo_emision_trabajar(v_id);
    v_n := v_n + 1;
    exit when (select estado from public.conta_qbo_emision where id = v_id) <> 'pedido' or v_n >= 6;
  end loop;
  return (select estado || ' · ' || coalesce(mensaje, '') from public.conta_qbo_emision where id = v_id);
end $$;
grant execute on function pg_temp.v(text), pg_temp.para(text, text), pg_temp.factura(text, bigint) to authenticated;

-- 2 · Noviembre, como estaba (antes de emitir nada de diciembre: si no, la fecha posterior ya lo pararía) -------------------------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare c jsonb;
begin
  if not pg_temp.para(format($q$select public.conta_qbo_emision_pedir(%L, '2026-11', %L::jsonb, false, 'Prueba A32')$q$, pg_temp.v('q'),
       jsonb_build_object('facturas', jsonb_build_array(pg_temp.factura('tpv:a32-n1', 5000)), 'fuera', '[]'::jsonb)), 'Antes de emitir, se retira de Cegid lo mandado de 2026-11%') then
    raise exception 'PRUEBA A32 · 2: noviembre se pide sin retirar de Cegid.';
  end if;
  if extract(day from current_setting('a32.hoy')::date) <= 15 then
    c := public.conta_qbo_comprobar(pg_temp.v('q')::uuid, '2026-11', '1', jsonb_build_array(pg_temp.factura('tpv:a32-n1', 5000)), '[]', 'Prueba A32');
    if (c->>'ok')::boolean or coalesce(c->'fallos'->0->>'porque', '') not like 'Falta el visto bueno de QBO de la serie 1 de 2026-11%' then
      raise exception 'PRUEBA A32 · 2: comprobar noviembre no pide el visto bueno del mes (%).', c;
    end if;
  end if;
  raise notice 'PRUEBA A32 · 2: noviembre sigue pidiendo retirar de Cegid y el visto bueno del mes.';
end $$;
reset role;
do $$ begin
  -- Y una sola factura por cliente, serie y mes hasta noviembre: lo dice conta_qbo_emitir (la clave ya no).
  if strpos(pg_get_functiondef('public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)'::regprocedure),
            'if not public._conta_qbo_sin_cegid(p_mes)
       and exists (select 1 from public.conta_factura_sumied_emitida where company_id = p_company and mes = p_mes and serie = p_serie and cliente = v_cli) then') = 0
     or public._conta_qbo_sin_cegid('2026-11') or not public._conta_qbo_sin_cegid('2026-12') or not public._conta_qbo_sin_cegid('2027-01') then
    raise exception 'PRUEBA A32 · 2: noviembre ya no para la segunda factura de un cliente, o el mes de corte no es diciembre de 2026.';
  end if;
end $$;

-- 1 · Diciembre: pedir sin retirar de Cegid y sin visto bueno, y emitir -----------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare a jsonb;
begin
  a := public.conta_qbo_emision_pedir(pg_temp.v('q')::uuid, '2026-12', jsonb_build_object('facturas', jsonb_build_array(pg_temp.factura('tpv:a32-1', 5000)), 'fuera', '[]'::jsonb), false, 'Prueba A32');
  if a->>'estado' <> 'comprobando' or (a->>'n')::int <> 1 then raise exception 'PRUEBA A32 · 1: pedir diciembre no queda pedido (%).', a; end if;
end $$;
reset role;
do $$
declare r text; i public.customer_invoice;
begin
  r := pg_temp.trabajar();
  if r not like 'hecho%' then raise exception 'PRUEBA A32 · 1: el trabajo de diciembre no acaba (%).', r; end if;
  select ci.* into i from public.conta_factura_sumied_emitida e join public.customer_invoice ci on ci.id = e.invoice_id
   where e.company_id = pg_temp.v('q')::uuid and e.mes = '2026-12' and e.cliente = 901;
  if i.number_text <> '2026/1/2750' or i.total <> 60.50 or i.issue_date <> current_setting('a32.hoy')::date then
    raise exception 'PRUEBA A32 · 1: la de diciembre no es la 2026/1/2750 de 60,50 € con fecha % (%, %, %).', current_setting('a32.hoy'), i.number_text, i.total, i.issue_date;
  end if;
  if exists (select 1 from public.conta_factura_sumied_mes where company_id = pg_temp.v('q')::uuid) or exists (select 1 from public.conta_factura_visto_bueno where company_id = pg_temp.v('q')::uuid) then
    raise exception 'PRUEBA A32 · 1: diciembre ha necesitado retirar de Cegid o un visto bueno.';
  end if;
  raise notice 'PRUEBA A32 · 1: diciembre, sin retirar de Cegid ni visto bueno: % de % € con fecha %.', i.number_text, i.total, i.issue_date;
end $$;

-- 3 · Segunda factura del mismo cliente en diciembre ------------------------------------------------------------------------
-- En una transacción now() no avanza: el trabajo de antes, pedido «antes» (como sería de verdad), para que el último sea el nuevo.
update public.conta_qbo_emision set pedido_en = pedido_en - interval '1 hour' where company_id = pg_temp.v('q')::uuid;
insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, incidencia, concepto, serie, texto, base, total, estado, mandada_por)
select pg_temp.v('q')::uuid, pg_temp.v('acc')::uuid, 'tpv:a32-2', '2026-12', 901, 9322, '0039', '1', 'Asesoria', 100, 121.00, 'mandada', 'Prueba A32';
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select public.conta_qbo_emision_pedir(pg_temp.v('q')::uuid, '2026-12', jsonb_build_object('facturas', jsonb_build_array(pg_temp.factura('tpv:a32-2', 10000)), 'fuera', '[]'::jsonb), false, 'Prueba A32');
reset role;
do $$
declare r text; v_n int; v_nums text; a jsonb;
begin
  r := pg_temp.trabajar();
  if r not like 'hecho%' then raise exception 'PRUEBA A32 · 3: el segundo trabajo de diciembre no acaba (%).', r; end if;
  select count(*), string_agg(ci.number_text || ' ' || round(ci.total * 100)::bigint, ', ' order by ci.number) into v_n, v_nums
    from public.conta_factura_sumied_emitida e join public.customer_invoice ci on ci.id = e.invoice_id
   where e.company_id = pg_temp.v('q')::uuid and e.mes = '2026-12' and e.serie = '1' and e.cliente = 901;
  if v_n <> 2 or v_nums <> '2026/1/2750 6050, 2026/1/2751 12100' then
    raise exception 'PRUEBA A32 · 3: el 901 no tiene sus dos facturas de diciembre (%).', v_nums;
  end if;
  perform set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
  a := public.conta_qbo_emision_avance(pg_temp.v('q')::uuid, '2026-12');
  if (a->>'hechas')::int <> 1 or a->'series'->0->>'primera' <> '2026/1/2751' or a->'series'->0->>'ultima' <> '2026/1/2751' then
    raise exception 'PRUEBA A32 · 3: el avance del segundo trabajo cuenta lo del primero (%).', a;
  end if;
  raise notice 'PRUEBA A32 · 3: el 901 tiene dos facturas de diciembre (%); el segundo trabajo cuenta solo la suya.', v_nums;
end $$;

-- 4 · Un cobro no se factura dos veces ----------------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare c jsonb;
begin
  c := public.conta_qbo_comprobar(pg_temp.v('q')::uuid, '2026-12', '1', jsonb_build_array(pg_temp.factura('tpv:a32-1', 5000)), '[]', 'Prueba A32');
  if (c->>'ok')::boolean or coalesce(c->'fallos'->0->>'porque', '') not like 'Algún cobro de la factura del cliente 901 ya tiene factura%' then
    raise exception 'PRUEBA A32 · 4: un cobro ya facturado se puede volver a facturar (%).', c;
  end if;
end $$;
reset role;
do $$ begin
  if not pg_temp.para(format($q$insert into public.conta_gc_cobro_factura (company_id, account_id, gc_id, invoice_id)
       select %L, %L, 'tpv:a32-1', e.invoice_id from public.conta_factura_sumied_emitida e join public.customer_invoice ci on ci.id = e.invoice_id
        where e.company_id = %L and ci.number_text = '2026/1/2751'$q$, pg_temp.v('q'), pg_temp.v('acc'), pg_temp.v('q')), '%duplicate key%') then
    raise exception 'PRUEBA A32 · 4: la base deja meter un cobro en dos facturas.';
  end if;
  raise notice 'PRUEBA A32 · 4: un cobro ya facturado no se vuelve a facturar (comprobar lo para y la base lo impide).';
end $$;

-- 5 · Revisar y «Cobros y facturas del mes» con lo nuevo de un cliente ya facturado ------------------------------------------
insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, incidencia, concepto, serie, texto, base, total, estado, mandada_por)
select pg_temp.v('q')::uuid, pg_temp.v('acc')::uuid, 'tpv:a32-3', '2026-12', 901, 9323, '0039', '1', 'Asesoria', 25, 30.25, 'mandada', 'Prueba A32';
do $$
declare r jsonb;
begin
  if not pg_temp.para(format($q$insert into public.conta_factura_correccion (account_id, company_id, mes, cliente, serie, clave, tipo, datos, quien)
       values (%L, %L, '2026-12-01', 901, '1', 'tpv:a32-1', 'servicio', '{}'::jsonb, 'Prueba A32')$q$, pg_temp.v('acc'), pg_temp.v('q')), 'Esa línea ya está en una factura emitida (la 2026/1/2750)%') then
    raise exception 'PRUEBA A32 · 5: se corrige una línea ya facturada.';
  end if;
  insert into public.conta_factura_correccion (account_id, company_id, mes, cliente, serie, clave, tipo, datos, quien)
  values (pg_temp.v('acc')::uuid, pg_temp.v('q')::uuid, '2026-12-01', 901, '1', 'tpv:a32-3', 'servicio', '{}'::jsonb, 'Prueba A32');
  delete from public.conta_factura_correccion where company_id = pg_temp.v('q')::uuid and clave = 'tpv:a32-3';
  perform set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
  r := public.conta_qbo_relacion_del_mes(pg_temp.v('q')::uuid, date '2026-12-01');
  if not exists (select 1 from jsonb_array_elements(r->'facturas') f where f->>'estado' = 'por_emitir' and (f->>'cliente')::int = 901 and (f->>'total_cent')::bigint = 3025) then
    raise exception 'PRUEBA A32 · 5: «Cobros y facturas del mes» no enseña lo por emitir del 901 (%).', r->'facturas';
  end if;
  raise notice 'PRUEBA A32 · 5: la línea facturada no se corrige; la nueva del 901 sí, y sale por emitir (30,25 €).';
end $$;

-- 6 · Enero: lo de diciembre, con fecha 31/12/2026 y la numeración de 2026 -------------------------------------------------------
select set_config('a32.hoy', '2027-01-08', true);
update public.conta_qbo_emision set pedido_en = pedido_en - interval '1 hour' where company_id = pg_temp.v('q')::uuid;
insert into public.conta_cegid_factura (company_id, account_id, ejercicio, serie, codigo, cliente, total, fecha_cegid, leido_at)
select pg_temp.v('q')::uuid, pg_temp.v('acc')::uuid, 2027, '1', 1, 901, 10, 20270105, now();
update public.conta_cegid_serie_leida set leido_at = now() where company_id = pg_temp.v('q')::uuid and ejercicio = 2026 and serie = '1';
do $$ begin
  if public._conta_qbo_fecha_emision(pg_temp.v('q')::uuid, '2026-12', '1') <> date '2026-12-31' then
    raise exception 'PRUEBA A32 · 6: en enero, lo de diciembre no sale con fecha 31/12/2026.';
  end if;
end $$;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select public.conta_qbo_emision_pedir(pg_temp.v('q')::uuid, '2026-12', jsonb_build_object('facturas', jsonb_build_array(pg_temp.factura('tpv:a32-3', 2500)), 'fuera', '[]'::jsonb), false, 'Prueba A32');
reset role;
do $$
declare r text; i public.customer_invoice;
begin
  r := pg_temp.trabajar();
  if r not like 'hecho%' then raise exception 'PRUEBA A32 · 6: en enero no se emite lo de diciembre (%).', r; end if;
  select ci.* into i from public.conta_gc_cobro_factura cf join public.customer_invoice ci on ci.id = cf.invoice_id
   where cf.company_id = pg_temp.v('q')::uuid and cf.gc_id = 'tpv:a32-3';
  if i.number_text <> '2026/1/2752' or i.issue_date <> date '2026-12-31' or i.fiscal_year <> 2026 or i.total <> 30.25 then
    raise exception 'PRUEBA A32 · 6: lo de diciembre emitido en enero no es la 2026/1/2752 del 31/12/2026 (%, %, %, %).', i.number_text, i.issue_date, i.fiscal_year, i.total;
  end if;
  if exists (select 1 from public.journal_entry e where e.id = i.entry_id and (e.entry_date <> date '2026-12-31' or e.document_date <> date '2026-12-31')) then
    raise exception 'PRUEBA A32 · 6: el asiento no lleva la fecha de la factura.';
  end if;
  raise notice 'PRUEBA A32 · 6: el 08/01/2027, % con fecha % (ejercicio %), con la 2027/1/1 ya en la serie.', i.number_text, i.issue_date, i.fiscal_year;
end $$;
select set_config('a32.hoy', '2027-01-16', true);
do $$ begin
  if not pg_temp.para(format($q$select public._conta_qbo_fecha_emision(%L, '2026-12', '1')$q$, pg_temp.v('q')), 'Desde el 16/01/2027, lo de diciembre 2026 ya no se factura%') then
    raise exception 'PRUEBA A32 · 6: desde el 16/01/2027 se sigue emitiendo diciembre.';
  end if;
  raise notice 'PRUEBA A32 · 6: desde el 16/01/2027, diciembre ya no se emite.';
end $$;

-- 7 · La vuelta atrás de las funciones, al final ---------------------------------------------------------------------------------
\i supabase/vuelta-atras/20261212T0110_a32_emisor_diciembre.down.sql
do $$ begin
  if to_regprocedure('public._conta_qbo_sin_cegid(text)') is not null or to_regprocedure('public._conta_qbo_hoy()') is not null
     or strpos(pg_get_functiondef('public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)'::regprocedure), 'A32') > 0
     or strpos(pg_get_functiondef('public.conta_qbo_emision_pedir(uuid,text,jsonb,boolean,text)'::regprocedure), 'A32') > 0
     or strpos(pg_get_functiondef('public._conta_qbo_ya_emitida()'::regprocedure), 'A32') > 0 then
    raise exception 'PRUEBA A32 · 7: la vuelta atrás tiene que dejar las funciones de antes.';
  end if;
  raise notice 'PRUEBA A32 · 7: vuelta atrás: las funciones de antes, sin _conta_qbo_hoy ni _conta_qbo_sin_cegid.';
end $$;

rollback;
