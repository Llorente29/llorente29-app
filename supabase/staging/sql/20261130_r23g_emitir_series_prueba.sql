-- supabase/staging/sql/20261130_r23g_emitir_series_prueba.sql
--
-- SOLO STAGING. Prueba del R23g (20261130T0745_r23g_emitir_series), que el ensayo de staging pone delante en la misma sesión,
-- sobre el R23e ya aplicado. Todo en una transacción con ROLLBACK: staging no cambia y no se emite ninguna factura de verdad.
-- En una empresa NUEVA de la cuenta A («Prueba R23g»), con todo INVENTADO y del tamaño de noviembre de QBO:
--   · serie 1: 187 clientes (1001 a 1187) con 276 cobros de 72,60 € (los 89 primeros, dos cobros), mandados y retirados de
--     Cegid, cada uno con su línea «deshecha» detrás (como en producción), y un cliente más (1188) que queda fuera con su porqué;
--     el visto bueno de QBO de la serie 1 (188 facturas). Cegid va por la 2026/1/2749.
--   · Contasimple: 9 clientes (2001 a 2009) con un cobro de GoCardless de «CONTASIMPLE SOFTWARE» (el 2001, de 157,30 €; los
--     demás, de 36,30 €), sin mandar a Cegid; uno más sin atar a una ficha (queda fuera); uno devuelto (no cuenta) y una cuota de
--     gestoría del 2001 sin mandar (no es Contasimple). Cegid va por la 2026/3/134.
-- Como el administrador a1. Los caminos:
--   1. Contasimple: 9 facturas por 447,70 € (8 × 36,30 + 157,30) y una fuera (sin atar), con su línea «Contasimple · <mes>».
--   2. La numeración: si Cegid va por delante, no se emite; si el contador va por delante (un hueco), tampoco. Un mes de otro
--      año, tampoco (respuesta 6, punto 13). Ni una factura suelta fuera del trabajo del mes (Julio, 30/11).
--   3. Pedir: sin Cegid leído ahora, no; con él, sí; pedirlo dos veces es el mismo trabajo.
--   4. Sin que cuadre la relación del mes, el trabajo para sin emitir nada; «Seguir emitiendo» vuelve a pedirlo.
--   5. El trabajo, por tandas: la comprobación en seco guardada y después tandas de 50. A mitad, una ficha sin NIF para el
--      trabajo: lo emitido se queda y «Seguir emitiendo» sigue con los números siguientes, sin huecos. Se mide cuánto tarda.
--   6. Al acabar: 2026/1/2750 a 2026/1/2936 y 2026/3/135 a 2026/3/143, sin huecos ni repetidos; cada factura con lo que pinta su
--      PDF; conta_qbo_pdf_de_emitidas lo da.
--   7. Una factura emitida ya no cambia: ni su corrección, ni su suplido, ni su revisión.
--   8. La vuelta atrás.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA R23g: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_qbo_emision_pedir(uuid,text,jsonb,boolean,text)') is null then raise exception 'PRUEBA R23g · 0: falta la 20261130T0745 delante.'; end if;
end $$;
set local statement_timeout = '600s';
create temp table _r23g (k text primary key, v text) on commit drop;
grant all on _r23g to authenticated;

-- Preparar (como postgres) ---------------------------------------------------------------------------------------------------
do $$
declare
  v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid; v_plan text; v_p uuid; v_mes text := to_char(now() at time zone 'Europe/Madrid', 'YYYY-MM');
  v_anio int := extract(year from (now() at time zone 'Europe/Madrid'))::int; n int; k int;
begin
  insert into public.company (account_id, legal_name, trade_name, tax_id) values (v_acc, 'Prueba R23g, S.L.', 'Prueba R23g', 'B00000023') returning id into v_e;
  select plan into v_plan from public.pgc_account where plan = 'pymes' limit 1;
  insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source, created_by_name)
  values (v_acc, v_e, v_plan, '57200000', '572', 'Bancos (prueba R23g)', 'own', 'manual', 'Prueba R23g');
  insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on)
  values (v_acc, v_e, v_anio::text, make_date(v_anio, 1, 1), make_date(v_anio, 12, 31));
  insert into _r23g values ('empresa', v_e::text), ('mes', v_mes), ('anio', v_anio::text);
  insert into public.conta_gestoria_ajustes (company_id, account_id, factura_sumied_desde) values (v_e, v_acc, make_date(v_anio, 1, 1));
  insert into public.invoice_series (account_id, company_id, code, name, doc_type, digits, reset_yearly, starts_at, is_active, formato)
  values (v_acc, v_e, '1', 'Serie 1', 'invoice', 6, true, 2750, true, '{año}/{serie}/{número}'), (v_acc, v_e, '3', 'Serie 3', 'invoice', 6, true, 135, true, '{año}/{serie}/{número}');
  insert into public.customer_invoice_counter (company_id, account_id, series_code, fiscal_year, last_number) values (v_e, v_acc, '1', v_anio, 2749), (v_e, v_acc, '3', v_anio, 134);
  insert into public.conta_cegid_factura (company_id, account_id, ejercicio, serie, codigo, cliente, total, leido_at)
  values (v_e, v_acc, v_anio, '1', 2749, 1001, 48.40, now() - interval '3 days'), (v_e, v_acc, v_anio, '3', 134, 2001, 157.30, now() - interval '3 days');
  -- La serie 1: 187 clientes, 276 cobros, cada uno con su deshecha detrás; y el 1188, que queda fuera.
  for n in 1001..1188 loop
    insert into public.party (account_id, name, tax_id) values (v_acc, 'Cliente R23g ' || n, 'B023' || lpad(n::text, 5, '0')) returning id into v_p;
    insert into public.customer_fiscal (party_id, account_id, legal_name, fiscal_street, fiscal_postal_code, fiscal_city) values (v_p, v_acc, 'Cliente R23g ' || n || ', S.L.', 'Calle Inventada ' || n, '28000', 'Madrid');
    insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente) values (v_e, v_p, v_acc, n);
    continue when n = 1188;
    for k in 1..(case when n <= 1089 then 2 else 1 end) loop
      insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, incidencia, concepto, serie, texto, base, total, estado, mandada_por, retirada_at, retirada_incidencia)
      values (v_e, v_acc, 'PR23G-' || n || '-' || k, v_mes, n, n * 10 + k, '00001', '1', 'GESTORIA MENSUAL', 60, 72.60, 'mandada', 'Prueba R23g', now(), n * 10 + k),
             (v_e, v_acc, 'PR23G-' || n || '-' || k, v_mes, n, 90000 + n * 10 + k, '00001', '1', 'GESTORIA MENSUAL', 60, 72.60, 'deshecha', 'Prueba R23g', null, null);
    end loop;
  end loop;
  insert into public.conta_factura_visto_bueno (account_id, company_id, mes, serie, total, facturas, quien) values (v_acc, v_e, (v_mes || '-01')::date, '1', 276 * 72.60 + 121, 188, 'Prueba R23g');
  insert into public.conta_factura_sumied_mes (company_id, account_id, mes, retirada_at, retirada_por, retiradas, retirado_cent, quedan_en_cegid)
  values (v_e, v_acc, v_mes, now(), 'Prueba R23g', 276, 276 * 7260, 0);
  -- Contasimple: 2001 a 2009 atados; 2010 sin atar; un devuelto; una cuota de gestoría del 2001 sin mandar.
  for n in 2001..2010 loop
    insert into public.conta_gc_cliente (company_id, gc_id, account_id, nombre) values (v_e, 'CLR23G-' || n, v_acc, 'Cliente GoCardless ' || n);
    insert into public.conta_gc_mandato (company_id, gc_id, account_id, gc_cliente_id, estado, cuenta_final, cuenta_pais) values (v_e, 'MDR23G-' || n, v_acc, 'CLR23G-' || n, 'active', lpad((n - 2000)::text, 4, '0'), 'ES');
    insert into public.conta_gc_suscripcion (company_id, gc_id, account_id, gc_cliente_id, mandato_gc_id, nombre, importe, estado)
    values (v_e, 'SBR23G-' || n, v_acc, 'CLR23G-' || n, 'MDR23G-' || n, 'CONTASIMPLE SOFTWARE', case when n = 2001 then 157.30 else 36.30 end, 'active');
    insert into public.conta_gc_cobro (company_id, gc_id, account_id, mandato_gc_id, suscripcion_gc_id, estado, fecha, importe)
    values (v_e, 'PMR23G-' || n, v_acc, 'MDR23G-' || n, 'SBR23G-' || n, 'paid_out', (v_mes || '-04')::date, case when n = 2001 then 157.30 else 36.30 end);
    continue when n = 2010;
    insert into public.party (account_id, name, tax_id) values (v_acc, 'Cliente R23g ' || n, 'B023' || lpad(n::text, 5, '0')) returning id into v_p;
    insert into public.customer_fiscal (party_id, account_id, legal_name, fiscal_street, fiscal_postal_code, fiscal_city) values (v_p, v_acc, 'Cliente R23g ' || n || ', S.L.', 'Calle Inventada ' || n, '28000', 'Madrid');
    insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente, gc_cliente_id) values (v_e, v_p, v_acc, n, 'CLR23G-' || n);
  end loop;
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, mandato_gc_id, suscripcion_gc_id, estado, fecha, importe)
  values (v_e, 'PMR23G-DEV', v_acc, 'MDR23G-2002', 'SBR23G-2002', 'charged_back', (v_mes || '-04')::date, 36.30);
  insert into public.conta_gc_suscripcion (company_id, gc_id, account_id, gc_cliente_id, mandato_gc_id, nombre, importe, estado)
  values (v_e, 'SBR23G-GM', v_acc, 'CLR23G-2001', 'MDR23G-2001', 'GESTORIA MENSUAL', 72.60, 'active');
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, mandato_gc_id, suscripcion_gc_id, estado, fecha, importe)
  values (v_e, 'PMR23G-GM', v_acc, 'MDR23G-2001', 'SBR23G-GM', 'paid_out', (v_mes || '-04')::date, 72.60);
  if to_regprocedure('public._conta_qbo_emitir_si_cuadra()') is null then raise exception 'PRUEBA R23g · 0: falta la 20261130T1600 (R23f, la relación del mes) aplicada.'; end if;
  insert into _r23g values ('clave_cuadra', 'conta_r23f.cuadra_' || replace(v_e::text, '-', '') || '_' || replace(v_mes, '-', ''));
end $$;

-- El lote de la serie 1, como lo arma la pantalla (loteAEmitir y lo que pinta cada PDF).
create function pg_temp.serie1() returns jsonb language sql as $$
  with e as (select v::uuid e from _r23g where k = 'empresa'), m as (select v mes from _r23g where k = 'mes')
  select jsonb_build_object('facturas', jsonb_agg(f order by (f->>'cliente')::int), 'fuera', jsonb_build_array(jsonb_build_object('cliente', 1188, 'nombre', 'Cliente R23g 1188', 'total_cent', 12100, 'porque', 'Lleva retención: aún no se emite desde aquí.')))
    from (select jsonb_build_object('cliente', i.cliente, 'nombre', 'Cliente R23g ' || i.cliente, 'total_cent', sum(round(i.total * 100)),
            'cobros', jsonb_agg(i.gc_cobro_id order by i.gc_cobro_id),
            'lineas', jsonb_agg(jsonb_build_object('concepto', 'Gestoría mensual · octubre', 'base_cent', 6000, 'iva_cent', 1260) order by i.gc_cobro_id),
            'suplidos', '[]'::jsonb,
            'pdf', jsonb_build_object('filas', jsonb_agg(jsonb_build_object('tipo', 'linea', 'nombre', 'Gestoría mensual', 'mes', 'octubre', 'explicacion', null, 'cantidad', 1, 'precioCent', 6000, 'importeCent', 6000) order by i.gc_cobro_id),
                                      'pago', jsonb_build_object('forma', 'Domiciliación bancaria SEPA', 'detalle', null), 'pagado', null)) f
            from public.conta_cegid_incidencia i, e, m where i.company_id = e.e and i.mes = m.mes and i.estado = 'mandada' group by i.cliente) t $$;
create function pg_temp.para(sql text, como text) returns boolean language plpgsql as $$
begin
  begin execute sql; exception when others then
    if sqlerrm not like como then raise notice 'PRUEBA R23g · dijo: %', sqlerrm; end if;
    return sqlerrm like como;
  end;
  return false;
end $$;
create function pg_temp.leer_cegid(serie text, ultimo int) returns void language sql as $$
  insert into public.conta_cegid_serie_leida (company_id, account_id, ejercicio, serie, ultimo, leido_at)
  select (select v::uuid from _r23g where k = 'empresa'), 'c01a0000-0000-4000-8000-00000000000a', (select v::int from _r23g where k = 'anio'), serie, ultimo, now()
  on conflict (company_id, ejercicio, serie) do update set ultimo = excluded.ultimo, leido_at = excluded.leido_at $$;
-- El trabajo, como lo llama el cron (sin usuario); cómo va, como lo lee la pantalla (el administrador a1).
create function pg_temp.trabajar(t uuid) returns text language plpgsql as $$
begin perform set_config('request.jwt.claims', '', true); return public.conta_qbo_emision_trabajar(t); end $$;
create function pg_temp.avance() returns jsonb language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
  return public.conta_qbo_emision_avance((select v::uuid from _r23g where k = 'empresa'), (select v from _r23g where k = 'mes'));
end $$;
grant execute on function pg_temp.serie1(), pg_temp.para(text, text) to authenticated;

-- 1 · Contasimple --------------------------------------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare e uuid := (select v::uuid from _r23g where k = 'empresa'); m text := (select v from _r23g where k = 'mes'); r jsonb;
begin
  r := public.conta_qbo_contasimple_del_mes(e, m);
  if (r->>'n')::int <> 9 or (r->>'cent')::bigint <> 8 * 3630 + 15730 or jsonb_array_length(r->'fuera') <> 1 or r->'fuera'->0->>'gc_id' <> 'PMR23G-2010'
     or r->'facturas'->0->>'cliente' <> '2001' or (r->'facturas'->0->'lineas'->0->>'base_cent')::int <> 13000 or (r->'facturas'->0->'lineas'->0->>'iva_cent')::int <> 2730
     or r->'facturas'->0->'lineas'->0->>'concepto' not like 'Contasimple · %' or r->'facturas'->1->'pdf'->'pago'->>'detalle' not like 'IBAN ES•• •••• •••• •••• •••• 0002' then
    raise exception 'PRUEBA R23g · 1: Contasimple no da 9 facturas por 447,70 € y una fuera (%).', r;
  end if;
  raise notice 'PRUEBA R23g · 1: Contasimple, % facturas por % céntimos (la 2001, 130,00 + 27,30), con «%»; fuera: % («%»). Ni el devuelto ni la cuota de gestoría cuentan.',
    r->>'n', r->>'cent', r->'facturas'->0->'lineas'->0->>'concepto', r->'fuera'->0->>'nombre', r->'fuera'->0->>'porque';
end $$;
reset role;

-- 2 · La numeración --------------------------------------------------------------------------------------------------------------
select pg_temp.leer_cegid('1', 2750);
set local role authenticated;
do $$
declare e text := (select v from _r23g where k = 'empresa'); m text := (select v from _r23g where k = 'mes');
begin
  if (public.conta_qbo_comprobar(e::uuid, m, '1', jsonb_build_array(pg_temp.serie1()->'facturas'->0), '[]')->'fallos'->0->>'porque') not like '%En Cegid la serie 1 ya va por la %/1/2750 y Sumied iba a seguir en la %/1/2750%' then
    raise exception 'PRUEBA R23g · 2: con Cegid por delante (2750), se puede emitir.';
  end if;
  raise notice 'PRUEBA R23g · 2: Cegid leído ahora va por la 2750 y el contador por la 2749: no se emite y lo dice.';
end $$;
reset role;
select pg_temp.leer_cegid('1', 2749);
update public.customer_invoice_counter set last_number = 2751 where company_id = (select v::uuid from _r23g where k = 'empresa') and series_code = '1';
set local role authenticated;
do $$
declare e uuid := (select v::uuid from _r23g where k = 'empresa'); m text := (select v from _r23g where k = 'mes');
begin
  if (public.conta_qbo_comprobar(e, m, '1', jsonb_build_array(pg_temp.serie1()->'facturas'->0), '[]')->'fallos'->0->>'porque') not like '%quedaría un hueco%' then
    raise exception 'PRUEBA R23g · 2: con el contador por delante (2751, lo último 2749), se puede emitir.';
  end if;
  if not pg_temp.para(format($q$select public.conta_qbo_emitir(%L, '2031-11', '1', %L::jsonb, '[]', true)$q$, e, jsonb_build_array(pg_temp.serie1()->'facturas'->0)),
                      '%Hoy es de % y el mes que se factura, de 2031%') then
    raise exception 'PRUEBA R23g · 2: un mes de otro año se emite.';
  end if;
  -- Julio (30/11): ni «la de prueba» ni una factura suelta, fuera del trabajo del mes entero.
  if not pg_temp.para(format($q$select public.conta_qbo_emitir(%L, %L, '1', %L::jsonb, '[]', true)$q$, e, m, jsonb_build_array(pg_temp.serie1()->'facturas'->0)),
                      '%No se emite una factura suelta%') then raise exception 'PRUEBA R23g · 2: se emite una factura suelta (la de prueba).'; end if;
  if not pg_temp.para(format($q$select public.conta_qbo_emitir(%L, %L, '1', %L::jsonb, '[]', false)$q$, e, m, jsonb_build_array(pg_temp.serie1()->'facturas'->0)),
                      '%No se emite una factura suelta%') then raise exception 'PRUEBA R23g · 2: se emite fuera del trabajo.'; end if;
  raise notice 'PRUEBA R23g · 2: con un hueco (contador 2751, lo último 2749) no se emite; un mes de otro año, tampoco; y una factura suelta (la de prueba o fuera del trabajo), tampoco.';
end $$;
reset role;
update public.customer_invoice_counter set last_number = 2749 where company_id = (select v::uuid from _r23g where k = 'empresa') and series_code = '1';

-- 3 · Pedir ---------------------------------------------------------------------------------------------------------------------
update public.conta_cegid_serie_leida set leido_at = now() - interval '2 hours' where company_id = (select v::uuid from _r23g where k = 'empresa');
set local role authenticated;
do $$
declare e text := (select v from _r23g where k = 'empresa'); m text := (select v from _r23g where k = 'mes');
begin
  if not pg_temp.para(format($q$select public.conta_qbo_emision_pedir(%L, %L, pg_temp.serie1(), true, 'Prueba R23g')$q$, e, m), '%vuelve a leer de Cegid la última factura de la serie 1%') then
    raise exception 'PRUEBA R23g · 3: sin Cegid leído ahora, se pide emitir.';
  end if;
end $$;
reset role;
select pg_temp.leer_cegid('1', 2749), pg_temp.leer_cegid('3', 134);
set local role authenticated;
do $$
declare e uuid := (select v::uuid from _r23g where k = 'empresa'); m text := (select v from _r23g where k = 'mes'); r jsonb; r2 jsonb;
begin
  r := public.conta_qbo_emision_pedir(e, m, pg_temp.serie1(), true, 'Prueba R23g');
  r2 := public.conta_qbo_emision_pedir(e, m, pg_temp.serie1(), true, 'Prueba R23g');
  if r->>'estado' <> 'comprobando' or (r->>'n')::int <> 196 or r2->>'id' <> r->>'id' then raise exception 'PRUEBA R23g · 3: pedir no deja un trabajo de 196 facturas, o pedirlo dos veces hace dos (% · %).', r, r2; end if;
  if not exists (select 1 from public.conta_factura_visto_bueno where company_id = e and serie = '3' and sustituido_at is null and facturas = 9 and total = 447.70) then
    raise exception 'PRUEBA R23g · 3: el visto bueno de Contasimple no queda apuntado.';
  end if;
  raise notice 'PRUEBA R23g · 3: sin Cegid leído ahora no se pide; con él, un trabajo de % facturas (% céntimos) y el visto bueno de Contasimple; pedirlo dos veces es el mismo.', r->>'n', r->>'cent';
end $$;
reset role;
insert into _r23g select 'trabajo', id::text from public.conta_qbo_emision where company_id = (select v::uuid from _r23g where k = 'empresa');

-- 4 · La relación del mes: la mira la base al apuntar cada factura (el disparador del R23f, #886) ----------------------------------
-- Si no cuadra, la primera tanda se deshace entera y el trabajo para con su frase, sin nada emitido. Para seguir, la relación
-- de esta empresa inventada se da por cuadrada como lo hace el propio disparador dentro de su transacción (su clave a «si»).
do $$
declare t uuid := (select v::uuid from _r23g where k = 'trabajo'); r text; a jsonb; v_rel jsonb;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
  v_rel := public.conta_qbo_relacion_del_mes((select v::uuid from _r23g where k = 'empresa'), ((select v from _r23g where k = 'mes') || '-01')::date);
  if not (v_rel->>'cuadra')::boolean then
    r := pg_temp.trabajar(t);   -- la comprobación en seco
    r := pg_temp.trabajar(t);   -- la primera tanda: el disparador del R23f la para
    a := pg_temp.avance();
    if a->>'estado' <> 'fallo' or a->>'texto' not like '%no cuadran%' or (a->>'hechas')::int <> 0 then raise exception 'PRUEBA R23g · 4: sin cuadrar la relación, el trabajo sigue (%).', a; end if;
    raise notice 'PRUEBA R23g · 4: la relación no cuadra: «%» y no se emite nada.', a->>'texto';
  else
    raise notice 'PRUEBA R23g · 4: la relación de la empresa inventada ya cuadra (%).', v_rel->>'frase';
  end if;
  perform set_config((select v from _r23g where k = 'clave_cuadra'), 'si', false);
end $$;
set local role authenticated;
select public.conta_qbo_emision_seguir((select v::uuid from _r23g where k = 'empresa'), (select v from _r23g where k = 'mes'))->>'estado' = 'comprobando' as sigue;
reset role;

-- 5 · El trabajo, por tandas, con un fallo a mitad --------------------------------------------------------------------------------
do $$
declare
  t uuid := (select v::uuid from _r23g where k = 'trabajo'); e uuid := (select v::uuid from _r23g where k = 'empresa'); m text := (select v from _r23g where k = 'mes');
  r text; a jsonb; v_t0 timestamptz; v_t1 timestamptz; i int := 0; v_seg numeric; v_tanda numeric[] := '{}';
begin
  v_t0 := clock_timestamp();
  r := pg_temp.trabajar(t);
  a := pg_temp.avance();
  if a->>'estado' <> 'emitiendo' or (a->>'hechas')::int <> 0 then raise exception 'PRUEBA R23g · 5: la primera vuelta no comprueba en seco (% · %).', r, a; end if;
  raise notice 'PRUEBA R23g · 5: la comprobación en seco del lote entero (196 facturas) tarda % s y queda guardada.', round(extract(epoch from clock_timestamp() - v_t0)::numeric, 2);
  -- Una tanda (50) y, antes de la segunda, una ficha sin NIF en ella (el cliente 1060).
  for i in 1..1 loop v_t1 := clock_timestamp(); r := pg_temp.trabajar(t); v_tanda := v_tanda || round(extract(epoch from clock_timestamp() - v_t1)::numeric, 2); end loop;
  update public.party set tax_id = null where id = (select party_id from public.conta_cobro_cliente where company_id = e and codigo_cliente = 1060);
  r := pg_temp.trabajar(t);
  a := pg_temp.avance();
  if a->>'estado' <> 'fallo' or (a->>'hechas')::int <> 50 or a->>'texto' not like '%Al cliente 1060 le falta el NIF%Lo emitido hasta aquí se queda: 50 de 196%' then
    raise exception 'PRUEBA R23g · 5: con una ficha sin NIF a mitad, no para bien (%).', a;
  end if;
  raise notice 'PRUEBA R23g · 5: a mitad, «%»', a->>'texto';
  update public.party set tax_id = 'B02301060' where id = (select party_id from public.conta_cobro_cliente where company_id = e and codigo_cliente = 1060);
  perform set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
  perform public.conta_qbo_emision_seguir(e, m);
  i := 0;
  loop
    i := i + 1; exit when i > 30;
    v_t1 := clock_timestamp();
    r := pg_temp.trabajar(t);
    v_tanda := v_tanda || round(extract(epoch from clock_timestamp() - v_t1)::numeric, 2);
    a := pg_temp.avance();
    exit when a->>'estado' in ('hecho', 'fallo');
  end loop;
  if a->>'estado' <> 'hecho' or (a->>'hechas')::int <> 196 then raise exception 'PRUEBA R23g · 5: al seguir, no acaba (% · %).', r, a; end if;
  v_seg := round(extract(epoch from clock_timestamp() - v_t0)::numeric, 1);
  raise notice 'PRUEBA R23g · 5: emitidas las 196 (187 de la serie 1 con 276 cobros y 9 de Contasimple) en % vueltas; el trabajo entero, % s; cada vuelta (s): %. «%»',
    array_length(v_tanda, 1) + 2, v_seg, v_tanda, a->>'texto';
end $$;

-- 6 · Los números y lo guardado para el PDF ---------------------------------------------------------------------------------------
set local role authenticated;
do $$
declare e uuid := (select v::uuid from _r23g where k = 'empresa'); m text := (select v from _r23g where k = 'mes'); y int := (select v::int from _r23g where k = 'anio');
  a jsonb; s1 jsonb; s3 jsonb; v_r record; p jsonb;
begin
  a := pg_temp.avance();
  select x into s1 from jsonb_array_elements(a->'series') x where x->>'serie' = '1';
  select x into s3 from jsonb_array_elements(a->'series') x where x->>'serie' = '3';
  if s1->>'primera' <> y || '/1/2750' or s1->>'ultima' <> y || '/1/2936' or s3->>'primera' <> y || '/3/135' or s3->>'ultima' <> y || '/3/143' then
    raise exception 'PRUEBA R23g · 6: los números no son 2750-2936 y 135-143 (%).', a;
  end if;
  for v_r in select series_code, count(*) n, count(distinct number) d, max(number) - min(number) + 1 tramo from public.customer_invoice where company_id = e and status = 'emitida' group by 1 loop
    if v_r.n <> v_r.d or v_r.n <> v_r.tramo then raise exception 'PRUEBA R23g · 6: la serie % tiene huecos o repetidos (%).', v_r.series_code, row_to_json(v_r); end if;
  end loop;
  if exists (select 1 from public.conta_factura_sumied_emitida where company_id = e and pdf_datos is null) then raise exception 'PRUEBA R23g · 6: alguna factura sin lo que pinta su PDF.'; end if;
  if (select count(*) from public.conta_gc_cobro_factura where company_id = e) <> 276 + 9 then raise exception 'PRUEBA R23g · 6: no están atados los 285 cobros a su factura.'; end if;
  p := public.conta_qbo_pdf_de_emitidas(e, m);
  if jsonb_array_length(p) <> 196 or (select count(*) from jsonb_array_elements(p) x where x->'datos'->'filas' is null or x->'customer'->>'nif' is null) > 0 then
    raise exception 'PRUEBA R23g · 6: conta_qbo_pdf_de_emitidas no da las 196 con sus filas y su cliente.';
  end if;
  select x into p from jsonb_array_elements(p) x where x->>'serie' = '3' and x->>'cliente' = '2001';
  if (p->>'total_cent')::int <> 15730 or p->'datos'->'filas'->0->>'nombre' <> 'Contasimple' or p->'datos'->>'mes_servicio' is null then
    raise exception 'PRUEBA R23g · 6: la factura de Contasimple del 2001 no es la de 157,30 € (%).', p;
  end if;
  raise notice 'PRUEBA R23g · 6: serie 1 de la % a la %, serie 3 de la % a la %, sin huecos ni repetidos; las 196 con lo que pinta su PDF (la %, % · %).',
    s1->>'primera', s1->>'ultima', s3->>'primera', s3->>'ultima', p->>'numero', p->'datos'->'filas'->0->>'nombre', p->'datos'->>'mes_servicio';
end $$;

-- 7 · Una factura emitida ya no cambia ------------------------------------------------------------------------------------------
reset role;
do $$
declare e uuid := (select v::uuid from _r23g where k = 'empresa'); m date := ((select v from _r23g where k = 'mes') || '-01')::date;
begin
  if not pg_temp.para(format($q$insert into public.conta_factura_correccion (account_id, company_id, mes, cliente, serie, clave, tipo, datos) values ('c01a0000-0000-4000-8000-00000000000a', %L, %L, 1001, '1', 'PR23G-1001-1', 'servicio', '{}')$q$, e, m),
                      '%ya está emitida (la %/1/2750)%') then raise exception 'PRUEBA R23g · 7: se corrige una factura emitida.'; end if;
  if not pg_temp.para(format($q$insert into public.conta_factura_suplido (account_id, company_id, mes, cliente, serie, clave, importe, frase) values ('c01a0000-0000-4000-8000-00000000000a', %L, %L, 1001, '1', 'PR23G-1001-1', 1, 'Tasa')$q$, e, m),
                      '%ya está emitida%') then raise exception 'PRUEBA R23g · 7: se pone un suplido a una factura emitida.'; end if;
  if not pg_temp.para(format($q$insert into public.conta_factura_revision (account_id, company_id, mes, serie, cliente, total, estado) values ('c01a0000-0000-4000-8000-00000000000a', %L, %L, '3', 2001, 157.30, 'bien')$q$, e, m),
                      '%ya está emitida%') then raise exception 'PRUEBA R23g · 7: se revisa una factura emitida.'; end if;
  insert into public.conta_factura_correccion (account_id, company_id, mes, cliente, serie, clave, tipo, datos) values ('c01a0000-0000-4000-8000-00000000000a', e, m, 1188, '1', 'X', 'servicio', '{}');
  raise notice 'PRUEBA R23g · 7: la corrección, el suplido y la revisión de un cliente ya emitido no se guardan; la del 1188 (sin emitir), sí.';
end $$;

-- 8 · La vuelta atrás --------------------------------------------------------------------------------------------------------
\i supabase/vuelta-atras/20261130T0745_r23g_emitir_series.down.sql
do $$ begin
  if to_regprocedure('public.conta_qbo_emision_pedir(uuid,text,jsonb,boolean,text)') is not null or to_regclass('public.conta_qbo_emision') is not null
     or pg_get_functiondef('public.conta_qbo_emitir'::regproc) like '%qbo_trabajo%' or pg_get_functiondef('public.conta_qbo_emitir'::regproc) not like '%qbo_en_seco%' then
    raise exception 'PRUEBA R23g · 8: la vuelta atrás no deja conta_qbo_emitir como la del R23e.';
  end if;
  raise notice 'PRUEBA R23g · 8: la vuelta atrás deja conta_qbo_emitir como la del R23e y quita el trabajo, Contasimple y la numeración nueva.';
end $$;

rollback;
