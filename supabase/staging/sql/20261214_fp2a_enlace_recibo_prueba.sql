-- supabase/staging/sql/20261214_fp2a_enlace_recibo_prueba.sql
--
-- SOLO STAGING. Prueba del FP2a (20261214T1100_fp2a_enlace_recibo), que el ensayo de staging pone delante en la misma
-- sesión. Todo en una transacción con ROLLBACK: staging no cambia. Nombra lo que cambia y lo nuevo:
-- public.conta_enlace_pago_ver(text), public.conta_enlace_pago_datos(text), public._s01_enlace_cobrar(uuid,numeric,text,text,text,date),
-- public.conta_enlace_pago_recibo(uuid,integer), public._fp2a_enlace_recibo_cobrado(uuid,numeric,text,text,text) y las
-- columnas public.conta_enlace_pago.recibo_id e importe_cent.
--
-- En la gestoría de la cuenta del núcleo (semilla K02). TPV de pruebas público de Redsys (999008881); el cliente, la factura
-- y el recibo, inventados (T11). Por sus CAMINOS:
--   1. Un enlace de FACTURA sigue como antes: ver y datos dicen «factura», y su cobro apunta el pago a la factura.
--   2. El enlace de un RECIBO: se crea; pedirlo otra vez con el mismo importe da el mismo; con otro, anula el viejo y da uno nuevo;
--      un importe que se pasa de lo que debe, o un recibo pagado, se rechaza con su frase.
--   3. La página (ver) y la sesión de pago (datos) lo dicen «Recibo 12/2026», con lo que pide el enlace.
--   4. Lo cobra la pasarela (_s01_enlace_cobrar): el enlace queda pagado, el recibo en «dice que ha pagado» con su historial,
--      sin ningún cobro ni asiento apuntado; un segundo aviso no hace nada.
--   5. La vuelta atrás deja la tabla y las funciones como estaban.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA FP2a: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_enlace_pago_recibo(uuid,integer)') is null then raise exception 'PRUEBA FP2a · 0: falta la 1100 delante.'; end if;
  if not exists (select 1 from public.company where id = 'c0e20000-0000-4000-8000-0000000000e3') then
    raise exception 'PRUEBA FP2a · 0: falta la gestoría del núcleo (seed_k02_nucleo_staging.sql).';
  end if;
end $$;
set local statement_timeout = '120s';
set local lock_timeout = '120s';

create temp table _fp (clave text primary key, v text) on commit drop;
grant select, insert, update on _fp to authenticated, anon, service_role;

-- El TPV de pruebas, el recibo y la factura (inventados).
delete from public.conta_cobro_redsys where company_id = 'c0e20000-0000-4000-8000-0000000000e3';
delete from public.conta_cobro_stripe where company_id = 'c0e20000-0000-4000-8000-0000000000e3';
insert into public.conta_cobro_redsys (company_id, account_id, comercio, terminal, clave_ref, bizum, en_enlace, modo, cobra, updated_by_name)
values ('c0e20000-0000-4000-8000-0000000000e3', 'c0e20000-0000-4000-8000-0000000000e0', '999008881', '1', gen_random_uuid(), true, true, 'prueba', true, 'Prueba FP2a');
do $$
declare a uuid := 'c0e20000-0000-4000-8000-0000000000e0'; e uuid := 'c0e20000-0000-4000-8000-0000000000e3';
        tra uuid := (select id from public.payment_method where code = 'transferencia' and account_id is null limit 1); s uuid; f uuid; r uuid;
begin
  insert into public.party (account_id, name, tax_id) values (a, 'Cliente FP2a Recibo', 'B00000562') returning id into s;
  insert into public.customer_invoice (account_id, company_id, status, origin, series_code, fiscal_year, number, number_text, issue_date, due_date,
                                       party_id, customer, payment_method_id, email_to, base, tax, total)
  values (a, e, 'emitida', 'a_mano', 'FP2A', 2026, 1, 'FP2A-1', public.conta_hoy() - 5, public.conta_hoy() + 10, s,
          jsonb_build_object('nombre', 'Cliente FP2a Recibo'), tra, 'pagos@cliente-fp2a.example', 100.00, 21.00, 121.00)
  returning id into f;
  insert into public.conta_recibo_control (account_id, company_id, party_id, mes, estado, devuelto_cent, recargo_cent)
  values (a, e, s, '2026-12', 'devuelto', 8030, 200) returning id into r;
  insert into _fp values ('factura', f::text), ('recibo', r::text), ('empresa', e::text);
end $$;

-- ── 1 · Un enlace de factura, como antes ─────────────────────────────────────
do $$
declare f uuid := (select v::uuid from _fp where clave = 'factura'); t text; x jsonb; y jsonb;
begin
  t := public.conta_enlace_pago_para(f);
  if t is null then raise exception 'PRUEBA FP2a · 1: la factura no tiene enlace.'; end if;
  x := public.conta_enlace_pago_ver(t);
  if x ->> 'factura' <> 'FP2A-1' or x ->> 'tipo' is not null or (x ->> 'pendiente')::numeric <> 121.00 or x ->> 'estado' <> 'abierto' then
    raise exception 'PRUEBA FP2a · 1: ver, de una factura, da %.', x;
  end if;
  y := public.conta_enlace_pago_datos(t);
  if y ->> 'tipo' <> 'factura' or y ->> 'factura' <> 'FP2A-1' or (y ->> 'pendiente')::numeric <> 121.00 or y ->> 'proveedor' <> 'redsys' then
    raise exception 'PRUEBA FP2a · 1: datos, de una factura, da %.', y;
  end if;
  x := public._s01_enlace_cobrar((y ->> 'enlace')::uuid, 21.00, 'tarjeta', 'prueba-fp2a-f', 'redsys', null);
  if (x ->> 'hecho')::boolean is not true or (x ->> 'apuntado')::numeric <> 21.00 then raise exception 'PRUEBA FP2a · 1: el cobro de la factura da %.', x; end if;
  if (select sum(amount) from public.customer_invoice_payment where invoice_id = f) <> 21.00 then raise exception 'PRUEBA FP2a · 1: el cobro no queda en la factura.'; end if;
  raise notice 'PRUEBA FP2a · 1: el enlace de una factura sigue igual (ver, datos y cobro).';
end $$;

-- ── 2 · El enlace de un recibo ───────────────────────────────────────────────
do $$
declare r uuid := (select v::uuid from _fp where clave = 'recibo'); t1 text; t2 text; t3 text; v_msg text;
begin
  t1 := public.conta_enlace_pago_recibo(r, 8230);
  if t1 is null or t1 !~ '^[0-9a-f]{64}$' then raise exception 'PRUEBA FP2a · 2: el recibo no tiene enlace (%).', t1; end if;
  t2 := public.conta_enlace_pago_recibo(r, 8230);
  if t2 <> t1 then raise exception 'PRUEBA FP2a · 2: el mismo importe debe dar el mismo enlace.'; end if;
  t3 := public.conta_enlace_pago_recibo(r, 8030);
  if t3 = t1 then raise exception 'PRUEBA FP2a · 2: otro importe debe dar un enlace nuevo.'; end if;
  if (select status from public.conta_enlace_pago where token = t1) <> 'anulado' then raise exception 'PRUEBA FP2a · 2: el enlace viejo debe quedar anulado.'; end if;
  if (select count(*) from public.conta_enlace_pago where recibo_id = r and status = 'abierto') <> 1 then raise exception 'PRUEBA FP2a · 2: debe haber un solo enlace abierto.'; end if;
  begin
    perform public.conta_enlace_pago_recibo(r, 99999);
    raise exception 'PRUEBA FP2a · 2: un importe de más debió rechazarse.';
  exception when sqlstate '22023' then v_msg := sqlerrm; end;
  if v_msg not like '%no cuadra%' then raise exception 'PRUEBA FP2a · 2: la frase del importe da «%».', v_msg; end if;
  insert into _fp values ('token', t3);
  raise notice 'PRUEBA FP2a · 2: el enlace de un recibo se crea, se reutiliza, se renueva con otro importe y rechaza lo que no cuadra.';
end $$;

-- ── 3 · La página y la sesión de pago ────────────────────────────────────────
do $$
declare t text := (select v from _fp where clave = 'token'); x jsonb := public.conta_enlace_pago_ver((select v from _fp where clave = 'token')); y jsonb;
begin
  if x ->> 'tipo' <> 'recibo' or x ->> 'factura' <> 'Recibo 12/2026' or (x ->> 'pendiente')::numeric <> 80.30 or x ->> 'estado' <> 'abierto' then
    raise exception 'PRUEBA FP2a · 3: ver, de un recibo, da %.', x;
  end if;
  y := public.conta_enlace_pago_datos(t);
  if y ->> 'tipo' <> 'recibo' or y ->> 'factura' <> 'Recibo 12/2026' or (y ->> 'pendiente')::numeric <> 80.30 or y ->> 'factura_id' is not null then
    raise exception 'PRUEBA FP2a · 3: datos, de un recibo, da %.', y;
  end if;
  raise notice 'PRUEBA FP2a · 3: la página y la sesión de pago dicen «Recibo 12/2026» y piden 80,30 €.';
end $$;

-- ── 4 · Lo cobra la pasarela ─────────────────────────────────────────────────
do $$
declare t text := (select v from _fp where clave = 'token'); r uuid := (select v::uuid from _fp where clave = 'recibo'); e uuid; x jsonb; pagos_antes int;
begin
  select count(*) into pagos_antes from public.customer_invoice_payment where company_id = (select v::uuid from _fp where clave = 'empresa');
  e := (public.conta_enlace_pago_datos(t) ->> 'enlace')::uuid;
  x := public._s01_enlace_cobrar(e, 80.30, 'tarjeta', 'prueba-fp2a-r', 'redsys', null);
  if (x ->> 'hecho')::boolean is not true or x ->> 'recibo' <> r::text then raise exception 'PRUEBA FP2a · 4: el cobro del recibo da %.', x; end if;
  if (select status from public.conta_enlace_pago where id = e) <> 'pagado' then raise exception 'PRUEBA FP2a · 4: el enlace no queda pagado.'; end if;
  if (select parada from public.conta_recobro_parada where recibo_id = r) <> 'dice_que_ha_pagado' then raise exception 'PRUEBA FP2a · 4: el recibo no queda en «dice que ha pagado».'; end if;
  if not exists (select 1 from public.conta_recibo_control_evento where recibo_id = r and texto like 'Pago de %enlace de pago%') then raise exception 'PRUEBA FP2a · 4: falta el historial.'; end if;
  if (select count(*) from public.customer_invoice_payment where company_id = (select v::uuid from _fp where clave = 'empresa')) <> pagos_antes then
    raise exception 'PRUEBA FP2a · 4: el cobro de un recibo no debe apuntar cobro de factura.';
  end if;
  x := public._s01_enlace_cobrar(e, 80.30, 'tarjeta', 'prueba-fp2a-r', 'redsys', null);
  if (x ->> 'hecho')::boolean is not false or x ->> 'motivo' <> 'ya_cobrado' then raise exception 'PRUEBA FP2a · 4: el segundo aviso da %.', x; end if;
  if public.conta_enlace_pago_ver(t) ->> 'estado' <> 'pagado' then raise exception 'PRUEBA FP2a · 4: la página no dice «pagado».'; end if;
  raise notice 'PRUEBA FP2a · 4: el cobro para los avisos del recibo y deja el historial, sin cobro ni asiento; el segundo aviso no hace nada.';
end $$;

-- ── 5 · La vuelta atrás ──────────────────────────────────────────────────────
\i supabase/vuelta-atras/20261214T1100_fp2a_enlace_recibo.down.sql
do $$ begin
  if to_regprocedure('public.conta_enlace_pago_recibo(uuid,integer)') is not null
     or exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_enlace_pago' and column_name in ('recibo_id', 'importe_cent')) then
    raise exception 'PRUEBA FP2a · 5: la vuelta atrás no quita lo nuevo.';
  end if;
  if strpos(pg_get_functiondef('public.conta_enlace_pago_ver(text)'::regprocedure), 'recibo') > 0 then raise exception 'PRUEBA FP2a · 5: ver no ha vuelto al de antes.'; end if;
  raise notice 'PRUEBA FP2a · 5: la vuelta atrás deja las funciones y la tabla como estaban.';
end $$;

rollback;
