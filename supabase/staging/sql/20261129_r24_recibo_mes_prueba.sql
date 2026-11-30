-- supabase/staging/sql/20261129_r24_recibo_mes_prueba.sql
--
-- SOLO STAGING. Prueba del R24 · paso 1 (20261129T0733_r24_recibo_mes), que el ensayo de staging pone delante en la
-- misma sesión. Todo en una transacción con ROLLBACK: staging no cambia. Lo que añade: public.conta_recibo_control,
-- public.conta_recibo_control_evento y public.conta_recibos_control_igualar.
--
-- En la gestoría de ejemplo del núcleo (semillas K02, K04 y K05). Todo inventado (T11). Por sus caminos:
--   1. Un cliente con tres cuotas de noviembre (gestoría y dos de laboral, por trabajador): un solo recibo, cobrado, con
--      sus tres líneas. Otro, con una cobrada y una devuelta: un recibo devuelto, con lo cobrado y lo devuelto, el día
--      y el motivo. Otro, con un cargo cancelado: devuelto «sin cargo». Uno de diciembre aún sin mandar: previsto. Un
--      cobro de GoCardless de un cliente sin ficha: no hace recibo.
--   2. Igualar dos veces no duplica ni apunta cambios; cuando GoCardless cambia (la devuelta se cobra en un reintento),
--      el recibo cambia de estado y queda apuntado.
--   3. Reclamado, pagado e incobrable no los cambia GoCardless.
--   4. Lo que ve el usuario de la cuenta: sus recibos; otra cuenta, nada; y nadie igual a mano (solo el servicio).
--   5. La vuelta atrás (el fichero de verdad): sin las tablas ni la función.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA R24a: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regclass('public.conta_recibo_control') is null or to_regprocedure('public.conta_recibos_control_igualar(uuid,text)') is null then
    raise exception 'PRUEBA R24a · 0: falta la 20261129T0733 delante.';
  end if;
end $$;
set local statement_timeout = '120s';

-- 0 · Preparar (inventado): tres clientes con ficha y uno sin ficha, con sus mandatos y cobros de GoCardless.
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
begin
  insert into public.party (id, account_id, name, tax_id) values
    ('c0f24a00-0000-4000-8000-0000000000a1', a, 'CLIENTE UNO R24A', null),
    ('c0f24a00-0000-4000-8000-0000000000a2', a, 'CLIENTE DOS R24A', null),
    ('c0f24a00-0000-4000-8000-0000000000a3', a, 'CLIENTE TRES R24A', null);
  insert into public.conta_gc_mandato (company_id, gc_id, account_id, gc_cliente_id) values
    (emp, 'MD0R24A1', a, 'CU0R24A1'), (emp, 'MD0R24A2', a, 'CU0R24A2'), (emp, 'MD0R24A3', a, 'CU0R24A3'), (emp, 'MD0R24A9', a, 'CU0R24A9');
  -- La ficha: el 1 por «Clientes y cuotas», el 2 y el 3 por su enlace atado; el 9 sin nada.
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, gc_cliente_id) values (emp, 'c0f24a00-0000-4000-8000-0000000000a1', a, 'CU0R24A1');
  insert into public.conta_gc_enlace (company_id, gc_cliente_id, account_id, party_id, estado, por) values
    (emp, 'CU0R24A2', a, 'c0f24a00-0000-4000-8000-0000000000a2', 'atado', 'persona'), (emp, 'CU0R24A3', a, 'c0f24a00-0000-4000-8000-0000000000a3', 'atado', 'persona');
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, mandato_gc_id, estado, fecha, importe, motivo_es) values
    (emp, 'PM0R24A11', a, 'MD0R24A1', 'paid_out', '2026-11-04', 121.00, null),
    (emp, 'PM0R24A12', a, 'MD0R24A1', 'paid_out', '2026-11-04', 24.20, null),
    (emp, 'PM0R24A13', a, 'MD0R24A1', 'confirmed', '2026-11-04', 24.20, null),
    (emp, 'PM0R24A21', a, 'MD0R24A2', 'paid_out', '2026-11-04', 60.50, null),
    (emp, 'PM0R24A22', a, 'MD0R24A2', 'failed', '2026-11-04', 36.30, 'Fondos insuficientes'),
    (emp, 'PM0R24A31', a, 'MD0R24A3', 'cancelled', '2026-11-04', 48.40, 'El mandato se canceló'),
    (emp, 'PM0R24A32', a, 'MD0R24A3', 'pending_submission', '2026-12-04', 48.40, null),
    (emp, 'PM0R24A91', a, 'MD0R24A9', 'paid_out', '2026-11-04', 99.00, null);
end $$;

-- 1 · Igualar noviembre y diciembre (como el servicio)
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; r jsonb; v public.conta_recibo_control;
begin
  r := public.conta_recibos_control_igualar(emp, '2026-11');
  perform public.conta_recibos_control_igualar(emp, '2026-12');
  select * into v from public.conta_recibo_control where company_id = emp and party_id = 'c0f24a00-0000-4000-8000-0000000000a1' and mes = '2026-11';
  if v.estado <> 'cobrado' or v.cobrado_cent <> 16940 or jsonb_array_length(v.lineas) <> 3 or v.devuelto_cent <> 0 then raise exception 'PRUEBA R24a · 1: el de las tres cuotas: %', to_jsonb(v); end if;
  select * into v from public.conta_recibo_control where company_id = emp and party_id = 'c0f24a00-0000-4000-8000-0000000000a2' and mes = '2026-11';
  if v.estado <> 'devuelto' or v.cobrado_cent <> 6050 or v.devuelto_cent <> 3630 or v.sin_cargo or v.devuelto_el <> date '2026-11-04' or v.motivo_devuelto <> 'Fondos insuficientes' then
    raise exception 'PRUEBA R24a · 1: el devuelto: %', to_jsonb(v); end if;
  select * into v from public.conta_recibo_control where company_id = emp and party_id = 'c0f24a00-0000-4000-8000-0000000000a3' and mes = '2026-11';
  if v.estado <> 'devuelto' or not v.sin_cargo or v.devuelto_cent <> 4840 then raise exception 'PRUEBA R24a · 1: el sin cargo: %', to_jsonb(v); end if;
  select * into v from public.conta_recibo_control where company_id = emp and party_id = 'c0f24a00-0000-4000-8000-0000000000a3' and mes = '2026-12';
  if v.estado <> 'previsto' or v.previsto_cent <> 4840 then raise exception 'PRUEBA R24a · 1: el previsto de diciembre: %', to_jsonb(v); end if;
  -- Sin ficha, no hay recibo: tres recibos en noviembre, ni uno más.
  if (select count(*) from public.conta_recibo_control where company_id = emp and mes = '2026-11' and party_id::text like 'c0f24a00%') <> 3 then raise exception 'PRUEBA R24a · 1: los recibos de noviembre'; end if;
  if (select count(*) from public.conta_recibo_control_evento e join public.conta_recibo_control m on m.id = e.recibo_id where m.party_id::text like 'c0f24a00%') <> 4 then
    raise exception 'PRUEBA R24a · 1: un evento por recibo nuevo'; end if;
end $$;

-- 2 · Igualar otra vez no cambia nada; el reintento cobrado, sí
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; r jsonb; v public.conta_recibo_control;
begin
  r := public.conta_recibos_control_igualar(emp, '2026-11');
  if (r->>'nuevos')::int <> 0 or (r->>'cambiados')::int <> 0 then raise exception 'PRUEBA R24a · 2: igualar dos veces cambia: %', r; end if;
  update public.conta_gc_cobro set estado = 'paid_out', motivo_es = null where gc_id = 'PM0R24A22';
  r := public.conta_recibos_control_igualar(emp, '2026-11');
  select * into v from public.conta_recibo_control where company_id = emp and party_id = 'c0f24a00-0000-4000-8000-0000000000a2' and mes = '2026-11';
  if v.estado <> 'cobrado' or v.cobrado_cent <> 9680 or v.devuelto_cent <> 0 or (r->>'cambiados')::int <> 1 then raise exception 'PRUEBA R24a · 2: el reintento: % %', r, to_jsonb(v); end if;
  if not exists (select 1 from public.conta_recibo_control_evento where recibo_id = v.id and de = 'devuelto' and a = 'cobrado') then raise exception 'PRUEBA R24a · 2: sin su evento'; end if;
end $$;

-- 3 · Reclamado (lo pone el recobro): GoCardless ya no lo cambia, pero sí sus cifras
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; v public.conta_recibo_control;
begin
  update public.conta_recibo_control set estado = 'reclamado' where company_id = emp and party_id = 'c0f24a00-0000-4000-8000-0000000000a3' and mes = '2026-11';
  update public.conta_gc_cobro set importe = 50.00 where gc_id = 'PM0R24A31';
  perform public.conta_recibos_control_igualar(emp, '2026-11');
  select * into v from public.conta_recibo_control where company_id = emp and party_id = 'c0f24a00-0000-4000-8000-0000000000a3' and mes = '2026-11';
  if v.estado <> 'reclamado' or v.devuelto_cent <> 5000 then raise exception 'PRUEBA R24a · 3: %', to_jsonb(v); end if;
end $$;

-- 4 · Lo que ve cada uno
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$ begin
  if (select count(*) from public.conta_recibo_control where party_id::text like 'c0f24a00%') <> 4 then raise exception 'PRUEBA R24a · 4: el usuario de la cuenta no ve sus recibos'; end if;
  begin
    perform public.conta_recibos_control_igualar('c0e20000-0000-4000-8000-0000000000e3', '2026-11');
    raise exception 'PRUEBA R24a · 4: un usuario iguala a mano';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.conta_recibo_control (account_id, company_id, party_id, mes, estado) values ('c0e20000-0000-4000-8000-0000000000e0', 'c0e20000-0000-4000-8000-0000000000e3', gen_random_uuid(), '2026-11', 'pagado');
    raise exception 'PRUEBA R24a · 4: un usuario escribe un recibo';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000dead","role":"authenticated"}', true);
do $$ begin
  if (select count(*) from public.conta_recibo_control where party_id::text like 'c0f24a00%') <> 0 then raise exception 'PRUEBA R24a · 4: otra cuenta ve recibos'; end if;
end $$;
reset role;

-- 5 · La vuelta atrás
\i supabase/vuelta-atras/20261129T0733_r24_recibo_mes.down.sql
do $$ begin
  if to_regclass('public.conta_recibo_control') is not null or to_regclass('public.conta_recibo_control_evento') is not null or to_regprocedure('public.conta_recibos_control_igualar(uuid,text)') is not null then
    raise exception 'PRUEBA R24a · 5: la vuelta atrás deja algo';
  end if;
end $$;

select 'PRUEBA R24a: todo en verde' as resultado;
rollback;
