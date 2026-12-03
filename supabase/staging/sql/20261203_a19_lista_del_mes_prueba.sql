-- supabase/staging/sql/20261203_a19_lista_del_mes_prueba.sql
--
-- SOLO STAGING. Prueba del A19 (20261203T0500_a19_lista_del_mes), que el ensayo de staging pone delante en la misma
-- sesión. Todo en una transacción con ROLLBACK: staging no cambia. Lo que cambia: public.conta_recibo_control (cinco
-- columnas y el CHECK del estado), public.conta_recibo_control_evento (el CHECK) y public.conta_recibos_control_igualar;
-- lo que añade: public.conta_recibo_estado_en_palabras y public.conta_lista_del_mes.
--
-- En la gestoría de ejemplo del núcleo (semillas K02, K04 y K05). Todo inventado (T11). Por sus caminos:
--   1. Diciembre: dos cuotas previstas (gestoría y laboral) → previsto, GoCardless, dos líneas. Una devuelta en noviembre
--      sin pagar y la de diciembre prevista → devuelto, con lo arrastrado (su mes y su recargo de 2,00 €) que NO suma a lo
--      previsto. Una devuelta en noviembre pagada por otra vía en noviembre → no se arrastra. Una devuelta en octubre → no
--      se arrastra (la lista arrastra desde el 01/11). Solo lo arrastrado → devuelto. Lo arrastrado pagado dentro del mes
--      → pagado, con su día y su vía. Una cobrada → cobrado con su día. Un recibo sin nada ya → anulado, con su motivo.
--      Noviembre se iguala como hasta hoy: sin arrastrar y con las líneas de antes.
--   2. Igualar otra vez no cambia nada.
--   3. GoCardless cobra (→ cobrado) y devuelve (→ devuelto, con su motivo): el estado se actualiza solo.
--   4. Reclamado no lo cambia GoCardless.
--   5. conta_lista_del_mes: el usuario de la cuenta ve sus recibos con nombre, los activos en Bitrix24 sin cuota este mes
--      y las cuotas sin cliente; otra cuenta, no; y nadie iguala a mano.
--   6. La vuelta atrás (el fichero de verdad): sin las columnas ni las funciones nuevas, y la de igualar, la de antes.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA A19: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_lista_del_mes(uuid,text)') is null or to_regprocedure('public.conta_recibo_estado_en_palabras(text)') is null then
    raise exception 'PRUEBA A19 · 0: falta la 20261203T0500 delante.';
  end if;
end $$;
set local statement_timeout = '120s';

-- 0 · Preparar (inventado): siete fichas, un cliente de GoCardless sin ficha y un recibo de diciembre que ya no tiene nada.
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
begin
  insert into public.party (id, account_id, name, tax_id) values
    ('c0f2a190-0000-4000-8000-0000000000a1', a, 'CLIENTE UNO A19', null), ('c0f2a190-0000-4000-8000-0000000000a2', a, 'CLIENTE DOS A19', null),
    ('c0f2a190-0000-4000-8000-0000000000a3', a, 'CLIENTE TRES A19', null), ('c0f2a190-0000-4000-8000-0000000000a4', a, 'CLIENTE CUATRO A19', null),
    ('c0f2a190-0000-4000-8000-0000000000a5', a, 'CLIENTE CINCO A19', null), ('c0f2a190-0000-4000-8000-0000000000a6', a, 'CLIENTE SEIS A19', null),
    ('c0f2a190-0000-4000-8000-0000000000a7', a, 'CLIENTE SIETE A19', null), ('c0f2a190-0000-4000-8000-0000000000a9', a, 'CLIENTE NUEVE A19', null);
  insert into public.conta_gc_mandato (company_id, gc_id, account_id, gc_cliente_id) values
    (emp, 'MD0A191', a, 'CU0A191'), (emp, 'MD0A192', a, 'CU0A192'), (emp, 'MD0A193', a, 'CU0A193'), (emp, 'MD0A194', a, 'CU0A194'),
    (emp, 'MD0A195', a, 'CU0A195'), (emp, 'MD0A196', a, 'CU0A196'), (emp, 'MD0A198', a, 'CU0A198');
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, gc_cliente_id, codigo_cliente) values
    (emp, 'c0f2a190-0000-4000-8000-0000000000a1', a, 'CU0A191', 90001), (emp, 'c0f2a190-0000-4000-8000-0000000000a2', a, 'CU0A192', 90002),
    (emp, 'c0f2a190-0000-4000-8000-0000000000a3', a, 'CU0A193', 90003), (emp, 'c0f2a190-0000-4000-8000-0000000000a4', a, 'CU0A194', 90004),
    (emp, 'c0f2a190-0000-4000-8000-0000000000a5', a, 'CU0A195', 90005);
  -- El 6, por su enlace atado; el 8 de GoCardless, sin ficha.
  insert into public.conta_gc_enlace (company_id, gc_cliente_id, account_id, party_id, estado, por) values (emp, 'CU0A196', a, 'c0f2a190-0000-4000-8000-0000000000a6', 'atado', 'persona');
  insert into public.conta_gc_suscripcion (company_id, gc_id, account_id, gc_cliente_id, mandato_gc_id, nombre, estado) values
    (emp, 'SB0A1911', a, 'CU0A191', 'MD0A191', 'GESTORIA MENSUAL', 'active'), (emp, 'SB0A1912', a, 'CU0A191', 'MD0A191', 'GESTION LABORAL TRABAJADOR INVENTADO', 'active'),
    (emp, 'SB0A192', a, 'CU0A192', 'MD0A192', 'GESTORIA MENSUAL', 'active'), (emp, 'SB0A193', a, 'CU0A193', 'MD0A193', 'GESTORIA MENSUAL', 'active');
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, mandato_gc_id, suscripcion_gc_id, estado, fecha, importe, motivo_es, causa) values
    (emp, 'PM0A1910', a, 'MD0A191', 'SB0A1911', 'failed', '2026-10-04', 121.00, 'Sin saldo en la cuenta', 'insufficient_funds'),
    (emp, 'PM0A1911', a, 'MD0A191', 'SB0A1911', 'pending_submission', '2026-12-04', 121.00, null, null),
    (emp, 'PM0A1912', a, 'MD0A191', 'SB0A1912', 'pending_submission', '2026-12-04', 24.20, null, null),
    (emp, 'PM0A1921', a, 'MD0A192', 'SB0A192', 'failed', '2026-11-04', 36.30, 'Sin saldo en la cuenta', 'insufficient_funds'),
    (emp, 'PM0A1922', a, 'MD0A192', 'SB0A192', 'pending_submission', '2026-12-04', 60.50, null, null),
    (emp, 'PM0A1931', a, 'MD0A193', 'SB0A193', 'failed', '2026-11-04', 48.40, 'Sin saldo en la cuenta', 'insufficient_funds'),
    (emp, 'PM0A1932', a, 'MD0A193', 'SB0A193', 'submitted', '2026-12-04', 48.40, null, null),
    (emp, 'PM0A1941', a, 'MD0A194', null, 'charged_back', '2026-11-04', 30.25, 'La cuenta está bloqueada', 'account_blocked_for_any_financial_transaction'),
    (emp, 'PM0A1951', a, 'MD0A195', null, 'paid_out', '2026-12-02', 50.00, null, null),
    (emp, 'PM0A1961', a, 'MD0A196', null, 'failed', '2026-11-04', 20.00, 'Sin saldo en la cuenta', 'insufficient_funds'),
    (emp, 'PM0A1981', a, 'MD0A198', null, 'pending_submission', '2026-12-04', 99.00, null, null);
  -- La del 3, pagada por otra vía en noviembre (no se arrastra); la del 6, en diciembre (pagada dentro del mes).
  insert into public.conta_gc_cobro_otra_via (company_id, gc_id, account_id, via, fecha) values
    (emp, 'PM0A1931', a, 'transferencia', '2026-11-20'), (emp, 'PM0A1961', a, 'transferencia', '2026-12-10');
  -- El 7, activo en Bitrix24 con esta empresa y sin ninguna cuota: «sin cargo este mes».
  insert into public.conta_gestoria_cliente (party_id, account_id, situacion, emisor_segun_crm) values
    ('c0f2a190-0000-4000-8000-0000000000a7', a, 'activo', emp);
  -- Un recibo de diciembre que ya no tiene nada (la ficha se unió a otra).
  insert into public.conta_recibo_control (account_id, company_id, party_id, mes, estado, previsto_cent, lineas) values
    (a, emp, 'c0f2a190-0000-4000-8000-0000000000a9', '2026-12', 'previsto', 7777, '[{"via":"gocardless","id":"PM0VIEJO","clase":"previsto","cent":7777}]'::jsonb);
end $$;

-- 1 · Igualar noviembre y diciembre (como el servicio)
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; r jsonb; v public.conta_recibo_control;
  p constant text := 'c0f2a190-0000-4000-8000-0000000000a';
begin
  perform public.conta_recibos_control_igualar(emp, '2026-11');
  r := public.conta_recibos_control_igualar(emp, '2026-12');
  -- Noviembre, como hasta hoy: el 2 devuelto, sin forma de pago ni arrastre, y sus líneas sin las claves nuevas.
  select * into v from public.conta_recibo_control where company_id = emp and party_id = (p || '2')::uuid and mes = '2026-11';
  if v.estado <> 'devuelto' or v.devuelto_cent <> 3630 or v.forma_pago is not null or v.arrastrado_cent is not null or v.lineas->0 ? 'causa' then
    raise exception 'PRUEBA A19 · 1: noviembre ha cambiado: %', to_jsonb(v); end if;
  -- 1: dos cuotas previstas.
  select * into v from public.conta_recibo_control where company_id = emp and party_id = (p || '1')::uuid and mes = '2026-12';
  if v.estado <> 'previsto' or v.previsto_cent <> 14520 or v.forma_pago <> 'gocardless' or jsonb_array_length(v.lineas) <> 2 or v.arrastrado_cent <> 0
     or not exists (select 1 from jsonb_array_elements(v.lineas) l where l->>'suscripcion' = 'SB0A1912' and l->>'concepto' = 'GESTION LABORAL TRABAJADOR INVENTADO') then
    raise exception 'PRUEBA A19 · 1: el de las dos previstas (la de octubre no se arrastra): %', to_jsonb(v); end if;
  -- 2: devuelto por lo arrastrado; lo previsto sigue siendo solo la de diciembre.
  select * into v from public.conta_recibo_control where company_id = emp and party_id = (p || '2')::uuid and mes = '2026-12';
  if v.estado <> 'devuelto' or v.previsto_cent <> 6050 or v.devuelto_cent <> 0 or v.arrastrado_cent <> 3630 or v.recargo_cent <> 200
     or not exists (select 1 from jsonb_array_elements(v.lineas) l where l->>'id' = 'PM0A1921' and l->>'origen' = '2026-11' and (l->>'arrastrado')::boolean and l->>'clase' = 'devuelto' and (l->>'recargo')::int = 200) then
    raise exception 'PRUEBA A19 · 1: el arrastrado: %', to_jsonb(v); end if;
  -- 3: la de noviembre ya pagada no se arrastra; la de diciembre, en curso.
  select * into v from public.conta_recibo_control where company_id = emp and party_id = (p || '3')::uuid and mes = '2026-12';
  if v.estado <> 'mandado' or v.mandado_cent <> 4840 or v.arrastrado_cent <> 0 or jsonb_array_length(v.lineas) <> 1 then raise exception 'PRUEBA A19 · 1: el pagado antes: %', to_jsonb(v); end if;
  -- 4: solo lo arrastrado.
  select * into v from public.conta_recibo_control where company_id = emp and party_id = (p || '4')::uuid and mes = '2026-12';
  if v.estado <> 'devuelto' or v.previsto_cent + v.mandado_cent + v.cobrado_cent + v.devuelto_cent <> 0 or v.arrastrado_cent <> 3025 or v.recargo_cent <> 200
     or v.motivo_devuelto <> 'La cuenta está bloqueada' then raise exception 'PRUEBA A19 · 1: solo arrastrado: %', to_jsonb(v); end if;
  -- 5: cobrado, con su día.
  select * into v from public.conta_recibo_control where company_id = emp and party_id = (p || '5')::uuid and mes = '2026-12';
  if v.estado <> 'cobrado' or v.cobrado_cent <> 5000 or v.cobrado_el <> date '2026-12-02' then raise exception 'PRUEBA A19 · 1: el cobrado: %', to_jsonb(v); end if;
  -- 6: lo arrastrado, pagado dentro del mes.
  select * into v from public.conta_recibo_control where company_id = emp and party_id = (p || '6')::uuid and mes = '2026-12';
  if v.estado <> 'pagado' or v.arrastrado_cent <> 0 or v.recargo_cent <> 0
     or not exists (select 1 from jsonb_array_elements(v.lineas) l where l->>'clase' = 'pagado' and l->>'pagado_el' = '2026-12-10' and l->>'pagado_via' = 'transferencia') then
    raise exception 'PRUEBA A19 · 1: el pagado en el mes: %', to_jsonb(v); end if;
  -- 9: ya no tiene nada → anulado, con su motivo y su historial.
  select * into v from public.conta_recibo_control where company_id = emp and party_id = (p || '9')::uuid and mes = '2026-12';
  if v.estado <> 'anulado' or v.anulado_motivo is null or not exists (select 1 from public.conta_recibo_control_evento where recibo_id = v.id and de = 'previsto' and a = 'anulado') then
    raise exception 'PRUEBA A19 · 1: el anulado: %', to_jsonb(v); end if;
  if (r->>'anulados')::int <> 1 or (r->>'nuevos')::int <> 6 then raise exception 'PRUEBA A19 · 1: la cuenta del igualar: %', r; end if;
  -- El 7 (sin cuota) y el 8 (sin ficha) no hacen recibo.
  if exists (select 1 from public.conta_recibo_control where company_id = emp and mes = '2026-12' and party_id = (p || '7')::uuid) then raise exception 'PRUEBA A19 · 1: el sin cuota hace recibo'; end if;
  if exists (select 1 from public.conta_recibo_control_evento e join public.conta_recibo_control m on m.id = e.recibo_id
             where m.party_id = (p || '2')::uuid and m.mes = '2026-12' and e.texto not like 'Recibo de 2026-12: Devuelto%') then
    raise exception 'PRUEBA A19 · 1: el historial no habla en palabras'; end if;
end $$;

-- 2 · Igualar otra vez no cambia nada
do $$
declare r jsonb;
begin
  r := public.conta_recibos_control_igualar('c0e20000-0000-4000-8000-0000000000e3', '2026-12');
  if (r->>'nuevos')::int <> 0 or (r->>'cambiados')::int <> 0 or (r->>'anulados')::int <> 0 then raise exception 'PRUEBA A19 · 2: igualar dos veces cambia: %', r; end if;
end $$;

-- 3 · GoCardless cobra y devuelve: el estado se actualiza solo
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; v public.conta_recibo_control; p constant text := 'c0f2a190-0000-4000-8000-0000000000a';
begin
  update public.conta_gc_cobro set estado = 'paid_out' where gc_id in ('PM0A1911', 'PM0A1912');
  update public.conta_gc_cobro set estado = 'failed', motivo_es = 'Sin saldo en la cuenta', causa = 'insufficient_funds' where gc_id = 'PM0A1932';
  perform public.conta_recibos_control_igualar(emp, '2026-12');
  select * into v from public.conta_recibo_control where company_id = emp and party_id = (p || '1')::uuid and mes = '2026-12';
  if v.estado <> 'cobrado' or v.cobrado_cent <> 14520 or v.cobrado_el <> date '2026-12-04' then raise exception 'PRUEBA A19 · 3: el cobrado: %', to_jsonb(v); end if;
  if not exists (select 1 from public.conta_recibo_control_evento where recibo_id = v.id and de = 'previsto' and a = 'cobrado' and texto = 'Pasa de Previsto a Cobrado, según GoCardless y el banco.') then
    raise exception 'PRUEBA A19 · 3: sin su historial'; end if;
  select * into v from public.conta_recibo_control where company_id = emp and party_id = (p || '3')::uuid and mes = '2026-12';
  if v.estado <> 'devuelto' or v.devuelto_cent <> 4840 or v.devuelto_el <> date '2026-12-04' or v.motivo_devuelto <> 'Sin saldo en la cuenta' then
    raise exception 'PRUEBA A19 · 3: el devuelto: %', to_jsonb(v); end if;
end $$;

-- 4 · Reclamado (lo pone el recobro): GoCardless ya no lo cambia
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; v public.conta_recibo_control;
begin
  update public.conta_recibo_control set estado = 'reclamado' where company_id = emp and party_id = 'c0f2a190-0000-4000-8000-0000000000a4' and mes = '2026-12';
  perform public.conta_recibos_control_igualar(emp, '2026-12');
  select * into v from public.conta_recibo_control where company_id = emp and party_id = 'c0f2a190-0000-4000-8000-0000000000a4' and mes = '2026-12';
  if v.estado <> 'reclamado' or v.arrastrado_cent <> 3025 then raise exception 'PRUEBA A19 · 4: %', to_jsonb(v); end if;
end $$;

-- 5 · Lo que lee la pantalla, y quién
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare l jsonb := public.conta_lista_del_mes('c0e20000-0000-4000-8000-0000000000e3', '2026-12'); x jsonb;
begin
  select e into x from jsonb_array_elements(l->'recibos') e where e->>'party_id' = 'c0f2a190-0000-4000-8000-0000000000a2';
  if x is null or x->>'nombre' <> 'CLIENTE DOS A19' or (x->>'codigo')::int <> 90002 or (x->>'arrastrado_cent')::int <> 3630 then raise exception 'PRUEBA A19 · 5: el recibo en la lista: %', x; end if;
  if not exists (select 1 from jsonb_array_elements(l->'sin_cargo') e where e->>'party_id' = 'c0f2a190-0000-4000-8000-0000000000a7' and e->>'situacion' = 'activo') then
    raise exception 'PRUEBA A19 · 5: falta el activo sin cuota: %', l->'sin_cargo'; end if;
  if (l->'sin_ficha'->>'cuotas')::int < 1 or (l->'sin_ficha'->>'cent')::int < 9900 then raise exception 'PRUEBA A19 · 5: las cuotas sin cliente: %', l->'sin_ficha'; end if;
  begin
    perform public.conta_recibos_control_igualar('c0e20000-0000-4000-8000-0000000000e3', '2026-12');
    raise exception 'PRUEBA A19 · 5: un usuario iguala a mano';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000dead","role":"authenticated"}', true);
do $$ begin
  begin
    perform public.conta_lista_del_mes('c0e20000-0000-4000-8000-0000000000e3', '2026-12');
    raise exception 'PRUEBA A19 · 5: otra cuenta lee la lista';
  exception when no_data_found then null; end;
end $$;
reset role;

-- 6 · La vuelta atrás. Antes, fuera lo de esta prueba: la vuelta atrás deja diciembre de QBO como estaba y PARA si queda un
-- «anulado» en otro sitio (lo comprueba aquí primero).
do $$ begin
  if not exists (select 1 from public.conta_recibo_control where estado = 'anulado' and party_id::text like 'c0f2a190%') then raise exception 'PRUEBA A19 · 6: falta el anulado de la prueba'; end if;
  delete from public.conta_recibo_control where party_id::text like 'c0f2a190%';
end $$;
\i supabase/vuelta-atras/20261203T0500_a19_lista_del_mes.down.sql
do $$ begin
  if to_regprocedure('public.conta_lista_del_mes(uuid,text)') is not null or to_regprocedure('public.conta_recibo_estado_en_palabras(text)') is not null
     or to_regclass('public.conta_recibo_control_a19_respaldo') is not null
     or exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_recibo_control' and column_name in ('forma_pago', 'arrastrado_cent', 'recargo_cent', 'cobrado_el', 'anulado_motivo'))
     or (select prosrc from pg_proc where oid = 'public.conta_recibos_control_igualar(uuid,text)'::regprocedure) like '%v_lista%' then
    raise exception 'PRUEBA A19 · 6: la vuelta atrás deja algo';
  end if;
end $$;

select 'PRUEBA A19: todo en verde' as resultado;
rollback;
