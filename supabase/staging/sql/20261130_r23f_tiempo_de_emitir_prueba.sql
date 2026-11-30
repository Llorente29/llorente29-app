-- supabase/staging/sql/20261130_r23f_tiempo_de_emitir_prueba.sql
--
-- SOLO STAGING. Prueba del R23f (20261130T1600_r23f_relacion_del_mes), que el ensayo de staging pone delante en la misma
-- sesión. Todo en una transacción con ROLLBACK: staging no cambia y no se emite ninguna factura de verdad. En la primera
-- empresa de la cuenta A con plan contable, con todo INVENTADO, en el mes 2031-11. Como el administrador a1.
--   1. Con la relación del mes sin cuadrar (un cobro de 100,00 € con una línea mandada de 121,00 €), conta_qbo_emitir no
--      emite nada: lo para el disparador de conta_factura_sumied_emitida, con la línea del cuadre.
--   2. EL TIEMPO: un lote del tamaño de noviembre (276 facturas, una por cliente, serie 7; noviembre son 187) en una sola
--      llamada a conta_qbo_comprobar y otra a conta_qbo_emitir, como las hace la pantalla. Se dice cuánto tarda cada una
--      (el límite de una llamada desde la pantalla es de 8 s), con el disparador puesto. Y después, la relación da cada
--      factura con su número y su fecha.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA R23f: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_qbo_relacion_del_mes(uuid,date)') is null then raise exception 'PRUEBA R23f · 0: falta la 20261130T1600 delante.'; end if;
end $$;
set local statement_timeout = '300s';
create temp table _r23f (k text primary key, v text) on commit drop;
grant all on _r23f to authenticated;

-- Preparar (como postgres).
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid; v_plan text;
begin
  select c.id into v_e from public.company c where c.account_id = v_acc and exists (select 1 from public.company_account a where a.company_id = c.id) order by c.created_at limit 1;
  if v_e is null then
    select id into v_e from public.company where account_id = v_acc order by created_at limit 1;
    select plan into v_plan from public.pgc_account where plan = 'pymes' limit 1;
    insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source, created_by_name)
    values (v_acc, v_e, v_plan, '57200000', '572', 'Bancos (prueba R23f)', 'own', 'manual', 'Prueba R23f');
  end if;
  insert into _r23f values ('empresa', v_e::text);
  delete from public.conta_cegid_incidencia where company_id = v_e and mes = '2031-11';
  delete from public.conta_gc_cobro where company_id = v_e and fecha >= '2031-11-01' and fecha < '2031-12-01';
  delete from public.conta_banco_cobro where company_id = v_e and mes = '2031-11-01';
  delete from public.conta_banco_cobro_tarjeta where company_id = v_e and pagado_en >= '2031-10-31' and pagado_en < '2031-12-01';
  delete from public.conta_factura_pendiente where company_id = v_e and (mes >= '2031-01-01' or resuelto_mes >= '2031-01-01');
end $$;

create function pg_temp.para(sql text, como text) returns boolean language plpgsql as $$
begin
  begin execute sql; exception when others then
    if sqlerrm not like como then raise notice 'PRUEBA R23f · dijo: %', sqlerrm; end if;
    return sqlerrm like como;
  end;
  return false;
end $$;
grant execute on function pg_temp.para(text, text) to authenticated;

-- Preparar el lote del tamaño de noviembre (como postgres) ---------------------------------------------------------------------------
do $$
declare
  v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; e uuid := (select v::uuid from _r23f where k = 'empresa'); v_p uuid; i int; v_lote jsonb := '[]'::jsonb;
begin
  if not exists (select 1 from public.fiscal_year where company_id = e and (now() at time zone 'Europe/Madrid')::date between starts_on and ends_on) then
    insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on)
    values (v_acc, e, extract(year from now())::text, date_trunc('year', now())::date, (date_trunc('year', now()) + interval '1 year - 1 day')::date);
  end if;
  update public.company set tax_id = coalesce(tax_id, 'B00000000') where id = e;
  insert into public.conta_gestoria_ajustes (company_id, account_id, factura_sumied_desde) values (e, v_acc, '2031-11-01')
  on conflict (company_id) do update set factura_sumied_desde = '2031-11-01';
  insert into public.invoice_series (account_id, company_id, code, name, doc_type, digits, reset_yearly, starts_at, is_active, formato)
  values (v_acc, e, '7', 'Serie 7 (prueba R23f)', 'invoice', 6, true, 2750, true, '{año}/{serie}/{número}')
  on conflict (company_id, code) do update set formato = '{año}/{serie}/{número}', is_active = true, reset_yearly = true;
  insert into public.customer_invoice_counter (company_id, account_id, series_code, fiscal_year, last_number)
  values (e, v_acc, '7', extract(year from (now() at time zone 'Europe/Madrid'))::int, 2749)
  on conflict (company_id, series_code, fiscal_year) do update set last_number = 2749;
  delete from public.conta_cegid_factura where company_id = e and serie = '7';
  for i in 1..276 loop
    insert into public.party (account_id, name, tax_id) values (v_acc, 'Cliente R23f lote ' || i, 'B' || lpad((50000000 + i)::text, 8, '0')) returning id into v_p;
    insert into public.customer_fiscal (party_id, account_id, legal_name, fiscal_street, fiscal_postal_code, fiscal_city)
    values (v_p, v_acc, 'Cliente R23f lote ' || i || ', S.L.', 'Calle Inventada ' || i, '28000', 'Madrid');
    insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente) values (e, v_p, v_acc, 3000 + i);
    insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, incidencia, concepto, serie, texto, base, total, estado, mandada_por, retirada_at, retirada_incidencia)
    values (e, v_acc, 'PR23F-L' || i, '2031-11', 3000 + i, 1000 + i, '0039', '7', 'GESTORIA MENSUAL', 100, 121, 'mandada', 'Prueba R23f', now(), 1000 + i),
           (e, v_acc, 'PR23F-L' || i, '2031-11', 3000 + i, 2000 + i, '0039', '7', 'GESTORIA MENSUAL', 100, 121, 'deshecha', 'Prueba R23f', null, null);
    v_lote := v_lote || jsonb_build_array(jsonb_build_object('cliente', 3000 + i, 'cobros', jsonb_build_array('PR23F-L' || i),
      'lineas', jsonb_build_array(jsonb_build_object('concepto', 'Gestoría mensual', 'base_cent', 10000, 'iva_cent', 2100)), 'suplidos', '[]'::jsonb));
  end loop;
  insert into public.conta_factura_visto_bueno (account_id, company_id, mes, serie, total, facturas, quien) values (v_acc, e, '2031-11-01', '7', 276 * 121, 276, 'Prueba R23f');
  insert into public.conta_factura_sumied_mes (company_id, account_id, mes, retirada_at, retirada_por, retiradas, retirado_cent, quedan_en_cegid)
  values (e, v_acc, '2031-11', now(), 'Prueba R23f', 276, 276 * 12100, 0)
  on conflict (company_id, mes) do update set retirada_at = now(), quedan_en_cegid = 0, emitida_at = null;
  insert into _r23f values ('lote', v_lote::text);
end $$;

-- 1 · Si la relación no cuadra, no se emite nada (lo para la base) ----------------------------------------------------------------
reset role;
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; e uuid := (select v::uuid from _r23f where k = 'empresa');
begin
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, estado, fecha, importe, moneda) values (e, 'PR23F-L1', v_acc, 'paid_out', '2031-11-04', 100.00, 'EUR');
end $$;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare e uuid := (select v::uuid from _r23f where k = 'empresa'); v_lote jsonb := (select v::jsonb from _r23f where k = 'lote'); r jsonb;
begin
  r := public.conta_qbo_relacion_del_mes(e, '2031-11-01');
  if (r->>'cuadra')::boolean then raise exception 'PRUEBA R23f · 1: la relación cuadra y no debía (%).', r->>'frase'; end if;
  if not pg_temp.para(format($q$select public.conta_qbo_emitir(%L, '2031-11', '7', %L::jsonb, '[]'::jsonb, false, 'Prueba R23f')$q$, e, v_lote),
       'Los cobros y las facturas de 2031-11 no cuadran (Cobrado%diferencia -21,00 €)%no se emite nada%') then
    raise exception 'PRUEBA R23f · 1: con la relación sin cuadrar, emite.';
  end if;
  if exists (select 1 from public.conta_factura_sumied_emitida where company_id = e and mes = '2031-11') then raise exception 'PRUEBA R23f · 1: quedó algo emitido.'; end if;
  raise notice 'PRUEBA R23f · 1: con la relación sin cuadrar (diferencia -21,00 €), conta_qbo_emitir no emite nada: lo para la base.';
end $$;
reset role;
delete from public.conta_gc_cobro where company_id = (select v::uuid from _r23f where k = 'empresa') and gc_id = 'PR23F-L1';

-- 2 · El tiempo -------------------------------------------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare e uuid := (select v::uuid from _r23f where k = 'empresa'); v_lote jsonb := (select v::jsonb from _r23f where k = 'lote'); t0 timestamptz; ms_c numeric; ms_e numeric; ms_r numeric; r jsonb; f jsonb;
begin
  t0 := clock_timestamp();
  r := public.conta_qbo_comprobar(e, '2031-11', '7', v_lote, '[]'::jsonb, 'Prueba R23f');
  ms_c := round(extract(epoch from clock_timestamp() - t0) * 1000);
  t0 := clock_timestamp();
  r := public.conta_qbo_emitir(e, '2031-11', '7', v_lote, '[]'::jsonb, false, 'Prueba R23f');
  ms_e := round(extract(epoch from clock_timestamp() - t0) * 1000);
  if (r->>'n')::int <> 276 then raise exception 'PRUEBA R23f · 2: no salen las 276 (%).', r->>'frase'; end if;
  t0 := clock_timestamp();
  r := public.conta_qbo_relacion_del_mes(e, '2031-11-01');
  ms_r := round(extract(epoch from clock_timestamp() - t0) * 1000);
  raise notice 'PRUEBA R23f · 2 · TIEMPO: comprobar en seco 276 facturas: % ms; emitirlas en una llamada: % ms (% ms por factura); la relación del mes después: % ms. Límite de una llamada desde la pantalla: 8.000 ms.',
    ms_c, ms_e, round(ms_e / 276, 1), ms_r;
  if exists (select 1 from jsonb_array_elements(r->'facturas') x where x->>'serie' = '7' and (x->>'estado' <> 'emitida' or x->>'numero' is null or x->>'fecha' is null)) then
    raise exception 'PRUEBA R23f · 2: después de emitir, alguna factura sale sin su número o su fecha.';
  end if;
  if (select count(*) from jsonb_array_elements(r->'facturas') x where x->>'serie' = '7') <> 276 then raise exception 'PRUEBA R23f · 2: la relación no da las 276 emitidas.'; end if;
  select x into f from jsonb_array_elements(r->'facturas') x where x->>'serie' = '7' order by x->>'numero' limit 1;
  raise notice 'PRUEBA R23f · 2: después de emitir, cada una sale en la relación con su número y su fecha (la primera, la % del %).', f->>'numero', f->>'fecha';
end $$;
reset role;


rollback;
