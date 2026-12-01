-- supabase/staging/sql/20261201_r23u_serie3_y_revision_prueba.sql
--
-- SOLO STAGING. Prueba del R23u (20261201T0610), que el ensayo de staging pone delante en la misma sesión. Todo en una
-- transacción con ROLLBACK: staging no cambia. Nombra lo que cambia: public.conta_qbo_contasimple_del_mes,
-- public.conta_qbo_relacion_del_mes, public._conta_factura_decidida y public._conta_factura_revision_decision_tg.
-- En una empresa NUEVA de la cuenta A («Prueba R23u»), con todo INVENTADO (T11), en el mes de hoy:
--   · Contasimple de GoCardless: 3001 (157,30 €) y 3002 (36,30 €), atados a su ficha; 3003 (36,30 €), atado también.
--   · Un cobro del banco de 3004 que QBO dijo que se factura en tres líneas: la de Contasimple (24,20 €) va a la serie 3, mandada
--     (como la 3/54 de QBO); y una de la serie 1 (121,00 €).
-- Como el administrador a1. Los caminos:
--   1. conta_qbo_contasimple_del_mes da 4 facturas (las tres de GoCardless y la 3004 del banco, con «Transferencia bancaria»)
--      por 254,10 €. La línea de la serie 1 no entra.
--   1b. conta_qbo_emitir, en seco (lo que comprueba el trabajo de emitir antes de numerar), da por buenas las 4.
--   2. La relación del mes: las cuotas de GoCardless de Contasimple van en su factura nueva de la serie 3, no en «pendiente»; y
--      la lista de facturas lleva las 4 de la serie 3 por emitir.
--   3. Revisada al decidir: la 3001, atada al código en el mes (una decisión sobre su ficha) → revisada al decidir; la 3002,
--      sin nada decidido → sin revisión; atar la 3003 ahora (el disparador) → revisada al decidir.
--   3b. Solo cuenta una PERSONA (Julio, 01/12): la sincronización de GoCardless («GoCardless») y una tanda sin persona
--      («K14f · …») no revisan nada; una persona que une el GoCardless a la ficha, sí.
--   4. La vuelta atrás: las cuatro funciones como estaban (la serie 3 vuelve a ser solo GoCardless).

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA R23u: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if pg_get_functiondef('public.conta_qbo_contasimple_del_mes(uuid,text)'::regprocedure) not like '%R23u%' then raise exception 'PRUEBA R23u · 0: falta la 20261201T0610 delante.'; end if;
end $$;
set local statement_timeout = '120s';
create temp table _r23u (k text primary key, v text) on commit drop;
grant all on _r23u to authenticated;

-- Preparar (como postgres) ---------------------------------------------------------------------------------------------------
do $$
declare
  v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid; v_p uuid; v_mes text := to_char(now() at time zone 'Europe/Madrid', 'YYYY-MM');
  n int;
begin
  insert into public.company (account_id, legal_name, trade_name, tax_id) values (v_acc, 'Prueba R23u, S.L.', 'Prueba R23u', 'B00000230') returning id into v_e;
  insert into _r23u values ('empresa', v_e::text), ('mes', v_mes);
  for n in 3001..3004 loop
    insert into public.party (account_id, name, tax_id) values (v_acc, 'Cliente R23u ' || n, 'B0230' || n) returning id into v_p;
    insert into public.customer_fiscal (party_id, account_id, legal_name, fiscal_street, fiscal_postal_code, fiscal_city) values (v_p, v_acc, 'Cliente R23u ' || n || ', S.L.', 'Calle Inventada ' || n, '28000', 'Madrid');
    insert into _r23u values ('party' || n, v_p::text);
    continue when n = 3004;
    insert into public.conta_gc_cliente (company_id, gc_id, account_id, nombre) values (v_e, 'CLR23U-' || n, v_acc, 'Cliente GoCardless ' || n);
    insert into public.conta_gc_mandato (company_id, gc_id, account_id, gc_cliente_id, estado, cuenta_final, cuenta_pais) values (v_e, 'MDR23U-' || n, v_acc, 'CLR23U-' || n, 'active', lpad((n - 3000)::text, 4, '0'), 'ES');
    insert into public.conta_gc_suscripcion (company_id, gc_id, account_id, gc_cliente_id, mandato_gc_id, nombre, importe, estado)
    values (v_e, 'SBR23U-' || n, v_acc, 'CLR23U-' || n, 'MDR23U-' || n, 'CONTASIMPLE SOFTWARE', case when n = 3001 then 157.30 else 36.30 end, 'active');
    insert into public.conta_gc_cobro (company_id, gc_id, account_id, mandato_gc_id, suscripcion_gc_id, estado, fecha, importe)
    values (v_e, 'PMR23U-' || n, v_acc, 'MDR23U-' || n, 'SBR23U-' || n, 'paid_out', (v_mes || '-01')::date, case when n = 3001 then 157.30 else 36.30 end);
  end loop;
  -- Las fichas (sin disparar nada aún): 3001 atada al código en el mes; 3002 y 3003, sin decisión.
  alter table public.conta_cobro_cliente disable trigger conta_r23r_revisada_al_decidir;
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente, gc_cliente_id)
  select v_e, (select v::uuid from _r23u where k = 'party' || g.c), v_acc, g.c, case when g.c < 3004 then 'CLR23U-' || g.c end from generate_series(3001, 3004) g(c);
  alter table public.conta_cobro_cliente enable trigger conta_r23r_revisada_al_decidir;
  alter table public.conta_cegid_atado disable trigger conta_r23r_revisada_al_decidir;
  insert into public.conta_cegid_atado (company_id, account_id, party_id, codigo, como, quien, at)
  values (v_e, v_acc, (select v::uuid from _r23u where k = 'party3001'), 3001, 'a_mano', 'Persona de Prueba', now() - interval '1 minute');
  alter table public.conta_cegid_atado enable trigger conta_r23r_revisada_al_decidir;
  -- El cobro del banco de la 3004, en dos líneas mandadas: la serie 1 y la de Contasimple, en la serie 3 (como la 3/54).
  alter table public.conta_cegid_incidencia disable trigger conta_r23r_revisada_al_decidir;
  insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, concepto, serie, texto, base, total, estado, parte, origen_clave, mandada_at, mandada_por) values
    (v_e, v_acc, 'mov:00000000-0000-4000-8000-0000000023a4', v_mes, 3004, '00001', '1', 'Gestoría mensual', 100, 121, 'mandada', 'decision', 'mov:00000000-0000-4000-8000-0000000023a4', now(), 'prueba-r23u@example.invalid'),
    (v_e, v_acc, 'mov:00000000-0000-4000-8000-0000000023a4:l3', v_mes, 3004, '0016', '3', 'Contasimple', 20, 24.2, 'mandada', 'decision', 'mov:00000000-0000-4000-8000-0000000023a4', now(), 'prueba-r23u@example.invalid');
  alter table public.conta_cegid_incidencia enable trigger conta_r23r_revisada_al_decidir;
  -- Para comprobar en seco la emisión de la serie 3 (1b): facturar con Sumied, la serie 3 con su contador y su visto bueno.
  insert into public.conta_gestoria_ajustes (company_id, account_id, factura_sumied_desde) values (v_e, v_acc, (v_mes || '-01')::date);
  insert into public.invoice_series (account_id, company_id, code, name, doc_type, digits, reset_yearly, starts_at, is_active, formato)
  values (v_acc, v_e, '3', 'Serie 3', 'invoice', 6, true, 135, true, '{año}/{serie}/{número}');
  insert into public.customer_invoice_counter (company_id, account_id, series_code, fiscal_year, last_number) values (v_e, v_acc, '3', left(v_mes, 4)::int, 134);
  insert into public.conta_cegid_factura (company_id, account_id, ejercicio, serie, codigo, cliente, total, leido_at) values (v_e, v_acc, left(v_mes, 4)::int, '3', 134, 3001, 157.30, now());
  insert into public.conta_factura_visto_bueno (account_id, company_id, mes, serie, total, facturas, quien) values (v_acc, v_e, (v_mes || '-01')::date, '3', 254.10, 4, 'Prueba R23u');
end $$;

-- 1 y 2 · La serie 3 y la relación del mes (como a1) ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare e uuid := (select v::uuid from _r23u where k = 'empresa'); m text := (select v from _r23u where k = 'mes'); r jsonb; f jsonb; rel jsonb; n int;
begin
  r := public.conta_qbo_contasimple_del_mes(e, m);
  select x into f from jsonb_array_elements(r->'facturas') x where x->>'cliente' = '3004';
  if (r->>'n')::int <> 4 or (r->>'cent')::bigint <> 15730 + 3630 + 3630 + 2420 or f is null or f->'cobros'->>0 <> 'mov:00000000-0000-4000-8000-0000000023a4:l3'
     or (f->'lineas'->0->>'base_cent')::int <> 2000 or (f->'lineas'->0->>'iva_cent')::int <> 420 or f->'pdf'->'pago'->>'forma' <> 'Transferencia bancaria'
     or (f->'pdf'->'filas'->0->>'importeCent')::int <> 2000 or jsonb_array_length(r->'fuera') <> 0 then
    raise exception 'PRUEBA R23u · 1: la serie 3 no da 4 facturas por 254,10 € con la 3004 del banco (%).', r;
  end if;
  raise notice 'PRUEBA R23u · 1: la serie 3, % facturas por % céntimos: las 3 de GoCardless y la 3004 del banco (% · %), con «%».',
    r->>'n', r->>'cent', f->'lineas'->0->>'concepto', f->>'total_cent', f->'pdf'->'pago'->>'forma';
  -- 1b · La emisión de la serie 3, en seco (lo que hace el trabajo de emitir antes de numerar): la 3004 del banco pasa.
  perform set_config('conta.qbo_en_seco', 'si', true);
  rel := public.conta_qbo_emitir(e, m, '3', r->'facturas', '[]'::jsonb, false, 'Prueba R23u');
  perform set_config('conta.qbo_en_seco', '', true);
  if not coalesce((rel->>'ok')::boolean, false) or (rel->>'n')::int <> 4 or (rel->>'cent')::bigint <> 25410 then
    raise exception 'PRUEBA R23u · 1b: la serie 3 con la 3004 del banco no pasa la comprobación en seco de conta_qbo_emitir (%).', rel;
  end if;
  raise notice 'PRUEBA R23u · 1b: conta_qbo_emitir, en seco, da por buenas las 4 facturas de la serie 3 (% céntimos), con la línea del banco de la 3004.', rel->>'cent';
  -- 2 · La relación del mes.
  rel := public.conta_qbo_relacion_del_mes(e, (m || '-01')::date);
  select count(*) into n from jsonb_array_elements(rel->'cobros') c, jsonb_array_elements(c->'partes') p
   where c->>'clave' like 'PMR23U-%' and p->>'que' = 'nueva' and p->>'serie' = '3' and (p->>'contasimple')::boolean;
  if n <> 3 or exists (select 1 from jsonb_array_elements(rel->'cobros') c, jsonb_array_elements(c->'partes') p where c->>'clave' like 'PMR23U-%' and p->>'que' = 'pendiente') then
    raise exception 'PRUEBA R23u · 2: las cuotas de Contasimple de GoCardless no van en su factura de la serie 3 (% de 3).', n;
  end if;
  select count(*) into n from jsonb_array_elements(rel->'facturas') x where x->>'serie' = '3' and x->>'estado' = 'por_emitir';
  if n <> 4 then raise exception 'PRUEBA R23u · 2: la lista de facturas del mes no lleva las 4 de la serie 3 por emitir (%).', n; end if;
  raise notice 'PRUEBA R23u · 2: la relación pone las 3 cuotas de Contasimple de GoCardless en su factura de la serie 3 (ninguna pendiente) y lista las 4 de la serie 3 por emitir.';
end $$;
reset role;

-- 3 · Revisada al decidir (como postgres: la regla y su disparador son internos) ----------------------------------------------
do $$
declare e uuid := (select v::uuid from _r23u where k = 'empresa'); m text := (select v from _r23u where k = 'mes'); r public.conta_factura_revision;
begin
  if not public._conta_factura_revisar_por_decision(e, m, '3', 3001) then raise exception 'PRUEBA R23u · 3: la 3001 (atada en el mes) no queda revisada al decidir.'; end if;
  select * into r from public.conta_factura_revision where company_id = e and serie = '3' and cliente = 3001 and sustituido_at is null;
  if r.por_decision is distinct from 'Revisada al decidir: atar la ficha al cliente 3001' or r.total <> 157.30 or r.quien <> 'Persona de Prueba' then
    raise exception 'PRUEBA R23u · 3: la revisión de la 3001 no es la esperada (% · % · %).', r.por_decision, r.total, r.quien;
  end if;
  if public._conta_factura_revisar_por_decision(e, m, '3', 3002) then raise exception 'PRUEBA R23u · 3: la 3002 (nada decidido) queda revisada.'; end if;
  -- El disparador: atar la 3003 ahora.
  insert into public.conta_cegid_atado (company_id, account_id, party_id, codigo, como, quien, at)
  values (e, 'c01a0000-0000-4000-8000-00000000000a', (select v::uuid from _r23u where k = 'party3003'), 3003, 'a_mano', 'Persona de Prueba', now());
  if not exists (select 1 from public.conta_factura_revision where company_id = e and serie = '3' and cliente = 3003 and sustituido_at is null and por_decision like 'Revisada al decidir: atar la ficha%') then
    raise exception 'PRUEBA R23u · 3: atar la 3003 no deja su factura de Contasimple revisada al decidir.';
  end if;
  if exists (select 1 from public.conta_factura_revision where company_id = e and cliente = 3002) then raise exception 'PRUEBA R23u · 3: la 3002 tiene revisión.'; end if;
  -- 3b · Julio (01/12): solo cuenta una PERSONA. La sincronización de GoCardless reescribe la ficha («unir su GoCardless a la
  -- ficha», firmada «GoCardless»): la 3002 sigue sin revisar. Una tanda sin persona («K14f · …») ata la 3002: tampoco.
  update public.conta_cobro_cliente set gc_casado_por = 'persona', updated_at = now(), updated_by_name = 'GoCardless' where company_id = e and codigo_cliente = 3002;
  insert into public.conta_cegid_atado (company_id, account_id, party_id, codigo, como, quien, at)
  values (e, 'c01a0000-0000-4000-8000-00000000000a', (select v::uuid from _r23u where k = 'party3002'), 3002, 'a_mano', 'K14f · códigos de Cegid de prueba', now());
  if exists (select 1 from public.conta_factura_revision where company_id = e and cliente = 3002) then
    raise exception 'PRUEBA R23u · 3b: la sincronización de GoCardless o una tanda sin persona dejan la 3002 revisada al decidir.';
  end if;
  -- Y una persona que une su GoCardless a la ficha, sí.
  update public.conta_cobro_cliente set gc_casado_por = 'persona', updated_at = now(), updated_by_name = 'Persona de Prueba' where company_id = e and codigo_cliente = 3002;
  if not exists (select 1 from public.conta_factura_revision where company_id = e and serie = '3' and cliente = 3002 and sustituido_at is null and por_decision = 'Revisada al decidir: unir su GoCardless a la ficha') then
    raise exception 'PRUEBA R23u · 3b: una persona une el GoCardless de la 3002 a su ficha y no queda revisada al decidir.';
  end if;
  raise notice 'PRUEBA R23u · 3b: la sincronización de GoCardless y una tanda sin persona no revisan nada; una persona, sí.';
  raise notice 'PRUEBA R23u · 3: 3001 revisada al decidir (%), 3002 sin revisar, y atar la 3003 la deja revisada al decidir (el disparador).', r.por_decision;
end $$;

-- 4 · La vuelta atrás --------------------------------------------------------------------------------------------------------
\i supabase/vuelta-atras/20261201T0610_r23u_serie3_y_revision.down.sql
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare e uuid := (select v::uuid from _r23u where k = 'empresa'); m text := (select v from _r23u where k = 'mes'); r jsonb;
begin
  r := public.conta_qbo_contasimple_del_mes(e, m);
  if (r->>'n')::int <> 3 then raise exception 'PRUEBA R23u · 4: tras la vuelta atrás, la serie 3 no es solo GoCardless (%).', r->>'n'; end if;
  raise notice 'PRUEBA R23u · 4: la vuelta atrás deja la serie 3 como antes (% facturas, solo GoCardless).', r->>'n';
end $$;
reset role;
do $$ begin
  if pg_get_functiondef('public._conta_factura_decidida(uuid,text,text,int)'::regprocedure) like '%R23u%'
     or pg_get_functiondef('public._conta_factura_revision_decision_tg()'::regprocedure) like '%R23u%'
     or pg_get_functiondef('public.conta_qbo_relacion_del_mes(uuid,date)'::regprocedure) like '%R23u%' then
    raise exception 'PRUEBA R23u · 4: la vuelta atrás no deja las funciones como estaban.';
  end if;
end $$;

rollback;
