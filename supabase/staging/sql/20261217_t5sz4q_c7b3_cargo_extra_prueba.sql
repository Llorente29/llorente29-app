-- supabase/staging/sql/20261217_t5sz4q_c7b3_cargo_extra_prueba.sql
--
-- SOLO STAGING / LOCAL. Prueba del C7b3 (20261217T1500_t5sz4q_c7b3_cargo_extra), en la cuenta A de pruebas, con clientes inventados (T11), y ROLLBACK.
--   1. La 1500, dos veces.
--   2. Añadir un cargo: sin mandato vivo no; con él, la nota del mes sale con la línea, su IVA y su retención; el total y lo que se cobra suben.
--   3. Preparar el cobro (conta_cobro_guardar) NO se come el cargo; y una nota que no se prepara y se borra, se vuelve a poner con el cargo.
--   4. Una nota emitida (con número) no cambia: el cargo siguiente va al mes siguiente; un mes con nota emitida pedido a mano se niega.
--   5. Quitar el cargo lo saca de la nota; con la nota emitida, no.
--   6. Alguien de otra cuenta no añade cargos. (Una nota sin cargos no cambia: la prueba del cliente 3 antes de su cargo y los recibos de producción, medidos en la cuenta de la tanda.)
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA C7b3: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
set local lock_timeout = '120s';
create temp table _g (clave text primary key, v text) on commit drop;
grant all on _g to public;

-- 1 · La 1500, dos veces.
\i supabase/migrations/20261217T1500_t5sz4q_c7b3_cargo_extra.sql
\i supabase/migrations/20261217T1500_t5sz4q_c7b3_cargo_extra.sql
do $$ begin
  if to_regprocedure('public.conta_cargo_extra_anadir(uuid,uuid,text,integer,numeric,boolean,text)') is null or to_regclass('public.conta_cargo_extra') is null then
    raise exception 'C7b3 · 1: falta la tabla o la función.';
  end if;
  raise notice 'C7b3 · 1: la 1500 carga dos veces. OK';
end $$;

-- Datos: una empresa autónoma en base sin IVA, un cliente con retención y mandato, otro sin mandato, otro sin cargos.
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid; v_p1 uuid := gen_random_uuid(); v_p2 uuid := gen_random_uuid(); v_p3 uuid := gen_random_uuid();
  v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_mes text := to_char((now() at time zone 'Europe/Madrid')::date, 'YYYY-MM');
begin
  select c.id into v_e from public.company c where c.account_id = v_acc order by c.created_at limit 1;
  update public.company set entity_kind = 'self_employed' where id = v_e;
  insert into public.conta_gestoria_ajustes (company_id, account_id, precios_con_iva, iva_pct) values (v_e, v_acc, false, 21)
  on conflict (company_id) do update set precios_con_iva = false, iva_pct = 21;
  insert into public.party (id, account_id, name) values (v_p1, v_acc, 'Cliente Inventado C7b3 Uno'), (v_p2, v_acc, 'Cliente Inventado C7b3 Dos'), (v_p3, v_acc, 'Cliente Inventado C7b3 Tres');
  insert into public.customer_fiscal (party_id, account_id, legal_name, withholding_rate_id)
  values (v_p1, v_acc, 'Cliente Inventado C7b3 Uno', (select id from public.withholding_rate where code = 'profesional')),
         (v_p2, v_acc, 'Cliente Inventado C7b3 Dos', null), (v_p3, v_acc, 'Cliente Inventado C7b3 Tres', null);
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente, gc_cliente_id) values (v_e, v_p1, v_acc, 9001, 'CU_INV1'), (v_e, v_p2, v_acc, 9002, null), (v_e, v_p3, v_acc, 9003, 'CU_INV3');
  insert into public.conta_gc_mandato (company_id, gc_id, account_id, gc_cliente_id, estado) values (v_e, 'MD_INV1', v_acc, 'CU_INV1', 'active'), (v_e, 'MD_INV3', v_acc, 'CU_INV3', 'active');
  -- El cliente 3 tiene su nota normal del mes (preparada, 53 €) para ver que no cambia.
  insert into public.conta_recibo (account_id, company_id, party_id, mes, clave, lineas, total_cent, cobrar_cent, factura)
  values (v_acc, v_e, v_p3, v_mes, 'recibo:' || v_e || ':' || v_p3 || ':' || v_mes, '[{"texto":"Gestoría","importeCent":5300,"fiscal":{"ivaPct":21,"ivaCent":918,"baseCent":4382,"retencionPct":0,"retencionCent":0},"asignacionId":"linea:x"}]'::jsonb, 5300, 5300,
          '{"hoja":[],"lineas":[{"ivaPct":21,"ivaCent":918,"baseCent":4382,"cantidad":1,"concepto":"Gestoría","precioCent":4382,"asignacionId":"linea:x","retencionPct":0,"retencionCent":0}],"ivaCent":918,"baseCent":4382,"totalCent":5300,"retencionCent":0}'::jsonb);
  insert into _g values ('e', v_e::text), ('p1', v_p1::text), ('p2', v_p2::text), ('p3', v_p3::text), ('mes', v_mes);
end $$;

-- 2 · Añadir un cargo, como administrador de la cuenta A.
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select set_config('request.jwt.claim.sub', 'c01a0000-0000-4000-8000-0000000000a1', true);
set local role authenticated;
do $$
declare v_e uuid := (select v::uuid from _g where clave = 'e'); v_p1 uuid := (select v::uuid from _g where clave = 'p1'); v_p2 uuid := (select v::uuid from _g where clave = 'p2');
  v_p3 uuid := (select v::uuid from _g where clave = 'p3'); v_mes text := (select v from _g where clave = 'mes'); r jsonb; n public.conta_recibo; ok boolean := false;
begin
  -- Sin mandato vivo, no.
  begin perform public.conta_cargo_extra_anadir(v_e, v_p2, 'Trámite suelto', 5000); exception when others then ok := true; if sqlerrm not like '%mandato%' then raise; end if; end;
  if not ok then raise exception 'C7b3 · 2: dejó añadir un cargo sin mandato.'; end if;
  -- Concepto vacío y base cero, no.
  ok := false; begin perform public.conta_cargo_extra_anadir(v_e, v_p1, '  ', 5000); exception when others then ok := true; end; if not ok then raise exception 'C7b3 · 2: concepto vacío.'; end if;
  ok := false; begin perform public.conta_cargo_extra_anadir(v_e, v_p1, 'x', 0); exception when others then ok := true; end; if not ok then raise exception 'C7b3 · 2: base cero.'; end if;
  -- Con mandato: 50,00 + 21 % − 15 % = 50 + 10,50 − 7,50 = 53,00. El cliente 1 aún no tiene nota del mes: nace.
  r := public.conta_cargo_extra_anadir(v_e, v_p1, 'Trámite suelto', 5000);
  if (r->>'mes') is distinct from v_mes or (r->>'total_cent')::int <> 5300 or (r->>'retencion_cent')::int <> 750 then raise exception 'C7b3 · 2: cifras: %', r; end if;
  select * into n from public.conta_recibo where company_id = v_e and party_id = v_p1 and mes = v_mes;
  if n.id is null or n.total_cent <> 5300 or n.cobrar_cent <> 5300 or jsonb_array_length(n.lineas) <> 1 or n.decision <> 'pendiente' or n.numero is not null then
    raise exception 'C7b3 · 2: la nota no quedó bien: % %', n.total_cent, n.lineas;
  end if;
  if (n.factura->>'totalCent')::int <> 5300 or (n.factura->>'baseCent')::int <> 5000 or (n.factura->>'retencionCent')::int <> 750 or (n.factura->'lineas'->0->>'concepto') <> 'Trámite suelto' then
    raise exception 'C7b3 · 2: la factura de la nota no cuadra: %', n.factura;
  end if;
  if not exists (select 1 from public.conta_recibo_evento where recibo_id = n.id and tipo = 'cargo_extra') then raise exception 'C7b3 · 2: sin evento.'; end if;
  -- Un IVA distinto del de la empresa, no.
  ok := false; begin perform public.conta_cargo_extra_anadir(v_e, v_p3, 'Informe', 2000, 10); exception when others then ok := true; if sqlerrm not like '%IVA de la empresa%' then raise; end if; end;
  if not ok then raise exception 'C7b3 · 2: dejó un IVA distinto.'; end if;
  -- Una nota normal con otro cargo extra (sin retención: cliente 3): 20 + 4,20 = 24,20 más 53 = 77,20.
  r := public.conta_cargo_extra_anadir(v_e, v_p3, 'Informe', 2000);
  select * into n from public.conta_recibo where company_id = v_e and party_id = v_p3 and mes = v_mes;
  if n.total_cent <> 7720 or n.cobrar_cent <> 7720 or jsonb_array_length(n.lineas) <> 2 or (n.factura->>'totalCent')::int <> 7720 or jsonb_array_length(n.factura->'lineas') <> 2 then
    raise exception 'C7b3 · 2: nota normal + cargo: % % %', n.total_cent, n.cobrar_cent, n.factura;
  end if;
  if n.pide_clic is null then raise exception 'C7b3 · 2: la nota con cargo no pide mirarla (la aprobarían los iguales).'; end if;
  raise notice 'C7b3 · 2: añadir un cargo. OK';
end $$;

-- 3 · Preparar el cobro de nuevo: el cargo sigue. (Como el servidor, que es quien guarda.)
reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select set_config('request.jwt.claim.role', 'service_role', true);
do $$
declare v_e uuid := (select v::uuid from _g where clave = 'e'); v_p1 uuid := (select v::uuid from _g where clave = 'p1'); v_p3 uuid := (select v::uuid from _g where clave = 'p3'); v_mes text := (select v from _g where clave = 'mes');
  n public.conta_recibo; clave3 text; v_calc jsonb;
begin
  clave3 := 'recibo:' || v_e || ':' || v_p3 || ':' || v_mes;
  -- El cálculo de siempre trae solo la línea normal del cliente 3 (53 €) y ninguna del cliente 1.
  v_calc := jsonb_build_array(jsonb_build_object('clave', clave3, 'party_id', v_p3, 'total_cent', 5300, 'cobrar_cent', 5300,
    'lineas', '[{"texto":"Gestoría","importeCent":5300,"fiscal":{"ivaPct":21,"ivaCent":918,"baseCent":4382,"retencionPct":0,"retencionCent":0},"asignacionId":"linea:x"}]'::jsonb,
    'factura', '{"hoja":[],"lineas":[{"ivaPct":21,"ivaCent":918,"baseCent":4382,"cantidad":1,"concepto":"Gestoría","precioCent":4382,"asignacionId":"linea:x","retencionPct":0,"retencionCent":0}],"ivaCent":918,"baseCent":4382,"totalCent":5300,"retencionCent":0}'::jsonb));
  perform public.conta_cobro_guardar(v_e, v_mes, v_calc, '[]'::jsonb, 'prueba C7b3');
  select * into n from public.conta_recibo where company_id = v_e and party_id = v_p3 and mes = v_mes;
  if n.total_cent <> 7720 or n.cobrar_cent <> 7720 or jsonb_array_length(n.lineas) <> 2 or (n.factura->>'totalCent')::int <> 7720 then
    raise exception 'C7b3 · 3: preparar se comió el cargo del cliente 3: % %', n.total_cent, n.lineas;
  end if;
  -- El cliente 1 no salía en el cálculo: la nota se borra al preparar y el disparador la vuelve a poner con su cargo.
  select * into n from public.conta_recibo where company_id = v_e and party_id = v_p1 and mes = v_mes;
  if n.id is null or n.total_cent <> 5300 or n.cobrar_cent <> 5300 or jsonb_array_length(n.lineas) <> 1 then
    raise exception 'C7b3 · 3: la nota solo de cargo no volvió: % %', n.total_cent, n.lineas;
  end if;
  -- Preparar otra vez no duplica la línea.
  perform public.conta_cobro_guardar(v_e, v_mes, v_calc, '[]'::jsonb, 'prueba C7b3');
  select * into n from public.conta_recibo where company_id = v_e and party_id = v_p1 and mes = v_mes;
  if n.id is null or jsonb_array_length(n.lineas) <> 1 or n.total_cent <> 5300 then raise exception 'C7b3 · 3: segunda preparación: % %', n.total_cent, n.lineas; end if;
  raise notice 'C7b3 · 3: preparar el cobro respeta el cargo. OK';
end $$;

-- 4 · Emitida la nota, no cambia; el siguiente cargo va al mes siguiente.
do $$
declare v_e uuid := (select v::uuid from _g where clave = 'e'); v_p1 uuid := (select v::uuid from _g where clave = 'p1'); v_mes text := (select v from _g where clave = 'mes');
  v_sig text := to_char((to_date((select v from _g where clave = 'mes'), 'YYYY-MM') + interval '1 month')::date, 'YYYY-MM'); r jsonb; n public.conta_recibo; ok boolean := false; v_id uuid;
begin
  update public.conta_recibo set decision = 'aprobado', parado = '{}' where company_id = v_e and party_id = v_p1 and mes = v_mes;
  perform public.conta_notas_emitir(v_e, v_mes, 'prueba');
  select * into n from public.conta_recibo where company_id = v_e and party_id = v_p1 and mes = v_mes;
  if n.numero is null then raise exception 'C7b3 · 4: no se emitió.'; end if;
  select id into v_id from public.conta_cargo_extra where company_id = v_e and party_id = v_p1 and mes = v_mes;
  -- Con la sesión de administrador: añadir sin mes → mes siguiente; añadir a mano al mes emitido → no.
  select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true) into r;
  perform set_config('request.jwt.claim.sub', 'c01a0000-0000-4000-8000-0000000000a1', true);
  set local role authenticated;
  r := public.conta_cargo_extra_anadir(v_e, v_p1, 'Otro trámite', 1000);
  if (r->>'mes') is distinct from v_sig then raise exception 'C7b3 · 4: el cargo iba a % y debía ir a %.', r->>'mes', v_sig; end if;
  begin perform public.conta_cargo_extra_anadir(v_e, v_p1, 'A mano', 1000, null, true, v_mes); exception when others then ok := true; end;
  if not ok then raise exception 'C7b3 · 4: dejó añadir a una nota emitida.'; end if;
  ok := false; begin perform public.conta_cargo_extra_anular(v_id, 'prueba'); exception when others then ok := true; end;
  if not ok then raise exception 'C7b3 · 4: dejó quitar un cargo de una nota emitida.'; end if;
  select * into n from public.conta_recibo where company_id = v_e and party_id = v_p1 and mes = v_mes;
  if n.total_cent <> 5300 or jsonb_array_length(n.lineas) <> 1 then raise exception 'C7b3 · 4: la nota emitida cambió.'; end if;
  reset role;
  raise notice 'C7b3 · 4: la emitida no cambia, el siguiente va al mes siguiente. OK';
end $$;

-- 5 · Quitar un cargo de una nota sin emitir (cliente 3).
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select set_config('request.jwt.claim.sub', 'c01a0000-0000-4000-8000-0000000000a1', true);
set local role authenticated;
do $$
declare v_e uuid := (select v::uuid from _g where clave = 'e'); v_p3 uuid := (select v::uuid from _g where clave = 'p3'); v_mes text := (select v from _g where clave = 'mes'); n public.conta_recibo; v_id uuid;
begin
  select id into v_id from public.conta_cargo_extra where company_id = v_e and party_id = v_p3 and mes = v_mes and anulado_at is null;
  perform public.conta_cargo_extra_anular(v_id, 'se anota mal');
  select * into n from public.conta_recibo where company_id = v_e and party_id = v_p3 and mes = v_mes;
  if n.total_cent <> 5300 or n.cobrar_cent <> 5300 or jsonb_array_length(n.lineas) <> 1 or (n.factura->>'totalCent')::int <> 5300 or jsonb_array_length(n.factura->'lineas') <> 1 then
    raise exception 'C7b3 · 5: quitar el cargo no dejó la nota como era: % % %', n.total_cent, n.lineas, n.factura;
  end if;
  -- Otro administrador de otra cuenta no toca estos cargos.
  raise notice 'C7b3 · 5: quitar un cargo. OK';
end $$;

-- 6 · Alguien de otra cuenta no añade ni quita nada aquí.
select set_config('request.jwt.claims', json_build_object('sub', 'd1e00000-0000-4000-8000-0000000000e1', 'role', 'authenticated')::text, true);
select set_config('request.jwt.claim.sub', 'd1e00000-0000-4000-8000-0000000000e1', true);
do $$
declare v_e uuid := (select v::uuid from _g where clave = 'e'); v_p1 uuid := (select v::uuid from _g where clave = 'p1'); ok boolean := false;
begin
  begin perform public.conta_cargo_extra_anadir(v_e, v_p1, 'Intruso', 1000); exception when others then ok := true; end;
  if not ok then raise exception 'C7b3 · 6: alguien de otra cuenta añadió un cargo.'; end if;
  raise notice 'C7b3 · 6: otra cuenta, no. OK';
end $$;
reset role;

-- 7 · La vuelta atrás y otra vez la 1500.
\i supabase/vuelta-atras/20261217T1500_t5sz4q_c7b3_cargo_extra.down.sql
do $$ begin
  if to_regclass('public.conta_cargo_extra') is not null or to_regprocedure('public.conta_cargo_extra_anadir(uuid,uuid,text,integer,numeric,boolean,text)') is not null then
    raise exception 'C7b3 · 7: la vuelta atrás dejó algo.';
  end if;
  if exists (select 1 from pg_trigger where tgname in ('conta_recibo_cargo_extra', 'conta_recibo_cargo_extra_borrado')) then raise exception 'C7b3 · 7: quedan disparadores.'; end if;
end $$;
\i supabase/migrations/20261217T1500_t5sz4q_c7b3_cargo_extra.sql
do $$ begin raise notice 'C7b3 · 7: vuelta atrás y otra vez. OK'; end $$;
rollback;
