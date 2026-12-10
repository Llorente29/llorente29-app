-- supabase/staging/sql/20261210_a19c_anulada_no_es_deuda_prueba.sql
--
-- SOLO STAGING. Prueba del A19c (20261210T0624_a19c_anulada_no_es_deuda), que el ensayo de staging pone delante en la misma
-- sesión. Todo en una transacción con ROLLBACK: staging no cambia. Lo que cambia: public.conta_recibo_control y su historial
-- (public.conta_recibo_control_evento), public.conta_recibos_control_igualar y public.conta_impagados.
--
-- En la gestoría de ejemplo del núcleo (semillas K02, K04 y K05). Todo inventado (T11). Por sus caminos:
--   1. Una cobrada y dos anuladas en GoCardless («cancelled», el caso del 10/12) → el recibo de diciembre está COBRADO,
--      sin nada devuelto ni «sin cargo»; las dos anuladas siguen en sus líneas como «anulada».
--   2. Solo una anulada → el recibo está ANULADO, sin cifras, con su motivo y su línea anulada.
--   3. Una fallida y una rechazada por el cliente → siguen siendo deuda (devuelto, 72,60 €).
--   4. Una anulada en noviembre → noviembre como estaba («sin cargo») y no se arrastra.
--   5. Igualar otra vez no cambia nada ni apunta nada.
--   6. conta_impagados: las anuladas con ficha (también la del recibo anulado) llegan al motor con su estado («cancelled»:
--      el motor las cuenta como «Anulada», sin deuda); «sin ficha» ya no las lleva; las anuladas sin ficha, aparte. Como
--      usuario: lee, no iguala.
--   7. La vuelta atrás (el fichero de verdad): las dos funciones de antes, byte a byte (las de la 20261210T0533), y sin
--      los respaldos.
-- La vuelta atrás de los DATOS (los recibos rehechos, desde su respaldo) se probó en la base local con un recibo de
-- antes: devuelto 71,15 € «sin cargo» → cobrado 0 € → otra vez devuelto 71,15 € (lo cuenta el PR).

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA A19c: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regclass('public.conta_recibo_control_a19c_respaldo') is null
     or (select prosrc from pg_proc where oid = 'public.conta_recibos_control_igualar(uuid,text)'::regprocedure) not like '%''anulada''%' then
    raise exception 'PRUEBA A19c · 0: falta la 20261210T0624 delante.';
  end if;
end $$;
set local statement_timeout = '120s';

-- 0 · Preparar (inventado): cuatro fichas con su cliente de GoCardless y sus cuotas, y dos cuotas sin ficha.
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
  p constant text := 'c0f2a19c-0000-4000-8000-0000000000a';
begin
  insert into public.party (id, account_id, name, tax_id) values
    ((p || '1')::uuid, a, 'CLIENTE UNO A19C', null), ((p || '2')::uuid, a, 'CLIENTE DOS A19C', null), ((p || '3')::uuid, a, 'CLIENTE TRES A19C', null),
    ((p || '4')::uuid, a, 'CLIENTE CUATRO A19C', null);
  insert into public.conta_gc_mandato (company_id, gc_id, account_id, gc_cliente_id) values
    (emp, 'MD19C1', a, 'CU19C1'), (emp, 'MD19C2', a, 'CU19C2'), (emp, 'MD19C3', a, 'CU19C3'), (emp, 'MD19C4', a, 'CU19C4'), (emp, 'MD19C9', a, 'CU19C9');
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, gc_cliente_id, codigo_cliente) values
    (emp, (p || '1')::uuid, a, 'CU19C1', 91911), (emp, (p || '2')::uuid, a, 'CU19C2', 91912), (emp, (p || '3')::uuid, a, 'CU19C3', 91913),
    (emp, (p || '4')::uuid, a, 'CU19C4', 91914);
  insert into public.conta_gc_suscripcion (company_id, gc_id, account_id, gc_cliente_id, mandato_gc_id, nombre, estado) values
    (emp, 'SB19C1', a, 'CU19C1', 'MD19C1', 'SERVICIOS MENSUALES', 'active'), (emp, 'SB19C2', a, 'CU19C2', 'MD19C2', 'SERVICIOS MENSUALES', 'active'),
    (emp, 'SB19C3', a, 'CU19C3', 'MD19C3', 'SERVICIOS MENSUALES', 'active'), (emp, 'SB19C4', a, 'CU19C4', 'MD19C4', 'SERVICIOS MENSUALES', 'active');
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, mandato_gc_id, suscripcion_gc_id, estado, fecha, importe, motivo_es, causa, descripcion) values
    -- 1 (el caso del 10/12): una cobrada y dos anuladas antes de cobrarse (una de la suscripción y una suelta)
    (emp, 'PM19C11', a, 'MD19C1', null, 'paid_out', '2026-12-04', 53.00, null, null, 'SERVICIOS EXTRA'),
    (emp, 'PM19C12', a, 'MD19C1', 'SB19C1', 'cancelled', '2026-12-04', 53.00, 'Cancelado antes de cobrarse', 'payment_cancelled', null),
    (emp, 'PM19C13', a, 'MD19C1', null, 'cancelled', '2026-12-04', 18.15, 'Cancelado antes de cobrarse', 'payment_cancelled', 'BAJA DE AUTONOMO'),
    -- 2: solo una anulada en diciembre
    (emp, 'PM19C21', a, 'MD19C2', 'SB19C2', 'cancelled', '2026-12-04', 24.20, 'Cancelado antes de cobrarse', 'payment_cancelled', null),
    -- 3: una fallida y una rechazada por el cliente (las dos siguen siendo deuda)
    (emp, 'PM19C31', a, 'MD19C3', 'SB19C3', 'failed', '2026-12-04', 60.50, 'Sin saldo en la cuenta', 'insufficient_funds', null),
    (emp, 'PM19C32', a, 'MD19C3', null, 'customer_approval_denied', '2026-12-04', 12.10, 'El cliente no lo aprobó', 'customer_approval_denied', 'ALTA'),
    -- 4: anulada en noviembre (noviembre no se toca)
    (emp, 'PM19C41', a, 'MD19C4', 'SB19C4', 'cancelled', '2026-11-04', 36.30, 'Cancelado antes de cobrarse', 'payment_cancelled', null),
    -- 9: sin ficha, una fallida y una anulada
    (emp, 'PM19C91', a, 'MD19C9', null, 'failed', '2026-12-04', 9.68, 'Sin saldo en la cuenta', 'insufficient_funds', 'SUELTA'),
    (emp, 'PM19C92', a, 'MD19C9', null, 'cancelled', '2026-12-04', 7.26, 'Cancelado antes de cobrarse', 'payment_cancelled', 'SUELTA');
end $$;

-- 1 a 4 · Igualar noviembre y diciembre (como el servicio)
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; v public.conta_recibo_control; p constant text := 'c0f2a19c-0000-4000-8000-0000000000a';
begin
  perform public.conta_recibos_control_igualar(emp, '2026-11');
  perform public.conta_recibos_control_igualar(emp, '2026-12');
  -- 1: cobrado, sin nada devuelto ni «sin cargo»; las dos anuladas siguen en sus líneas como «anulada».
  select * into v from public.conta_recibo_control where company_id = emp and party_id = (p || '1')::uuid and mes = '2026-12';
  if v.estado <> 'cobrado' or v.cobrado_cent <> 5300 or v.devuelto_cent <> 0 or v.sin_cargo or v.devuelto_el is not null or v.forma_pago <> 'gocardless'
     or (select string_agg(x->>'id' || '=' || (x->>'clase'), ',' order by x->>'id') from jsonb_array_elements(v.lineas) x) <> 'PM19C11=cobrado,PM19C12=anulada,PM19C13=anulada' then
    raise exception 'PRUEBA A19c · 1: las anuladas cuentan en el recibo: %', to_jsonb(v); end if;
  -- 2: solo anulada → anulado, sin cifras, con su motivo y su línea anulada.
  select * into v from public.conta_recibo_control where company_id = emp and party_id = (p || '2')::uuid and mes = '2026-12';
  if v.estado <> 'anulado' or v.previsto_cent + v.mandado_cent + v.cobrado_cent + v.devuelto_cent + coalesce(v.arrastrado_cent, 0) + coalesce(v.recargo_cent, 0) <> 0
     or v.sin_cargo or v.anulado_motivo <> 'Sus cuotas de este mes están anuladas en GoCardless (canceladas antes de cobrarse): no es deuda.'
     or jsonb_array_length(v.lineas) <> 1 or v.lineas->0->>'clase' <> 'anulada' then
    raise exception 'PRUEBA A19c · 2: el recibo con solo una anulada: %', to_jsonb(v); end if;
  -- 3: la fallida y la rechazada siguen siendo deuda.
  select * into v from public.conta_recibo_control where company_id = emp and party_id = (p || '3')::uuid and mes = '2026-12';
  if v.estado <> 'devuelto' or v.devuelto_cent <> 7260 or v.sin_cargo then raise exception 'PRUEBA A19c · 3: la fallida y la rechazada: %', to_jsonb(v); end if;
  -- 4: noviembre, como estaba: la anulada de noviembre es «sin cargo».
  select * into v from public.conta_recibo_control where company_id = emp and party_id = (p || '4')::uuid and mes = '2026-11';
  if v.estado <> 'devuelto' or not v.sin_cargo or v.devuelto_cent <> 3630 or v.lineas->0->>'clase' <> 'sin_cargo' then
    raise exception 'PRUEBA A19c · 4: noviembre ha cambiado: %', to_jsonb(v); end if;
  if exists (select 1 from public.conta_recibo_control where company_id = emp and party_id = (p || '4')::uuid and mes = '2026-12') then
    raise exception 'PRUEBA A19c · 4: la anulada de noviembre se arrastra a diciembre'; end if;
end $$;

-- 5 · Igualar otra vez no cambia nada ni apunta nada
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; r jsonb; n0 int; n1 int;
begin
  select count(*) into n0 from public.conta_recibo_control_evento where company_id = emp;
  r := public.conta_recibos_control_igualar(emp, '2026-12');
  if (r->>'nuevos')::int <> 0 or (r->>'cambiados')::int <> 0 or (r->>'anulados')::int <> 0 then raise exception 'PRUEBA A19c · 5: igualar dos veces cambia diciembre: %', r; end if;
  select count(*) into n1 from public.conta_recibo_control_evento where company_id = emp;
  if n1 <> n0 then raise exception 'PRUEBA A19c · 5: igualar dos veces apunta % en el historial', n1 - n0; end if;
end $$;

-- 6 · Impagados: las anuladas van al motor (que las cuenta como «Anulada», sin deuda) y no a «sin ficha»
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
do $$
declare j jsonb := public.conta_impagados('c0e20000-0000-4000-8000-0000000000e3', date '2026-12-31'); v text;
begin
  select string_agg(x->>'gc_id' || '=' || (x->>'estado_gc'), ',' order by x->>'gc_id') into v from jsonb_array_elements(j->'cuotas') x where x->>'gc_id' like 'PM19C%';
  if v is distinct from 'PM19C12=cancelled,PM19C13=cancelled,PM19C21=cancelled,PM19C31=failed,PM19C32=customer_approval_denied,PM19C41=cancelled' then
    raise exception 'PRUEBA A19c · 6: las cuotas que llegan al motor: %', v; end if;
  -- Sin ficha: las devueltas o rechazadas sin recibo (la fallida 9,68 €), nunca las anuladas. Las anuladas sin ficha
  -- (7,26 €), aparte. Contra la base, con la misma regla.
  if exists (select 1 from jsonb_array_elements(j->'cuotas') y where y->>'gc_id' in ('PM19C91', 'PM19C92')) then
    raise exception 'PRUEBA A19c · 6: una cuota sin ficha llega como cuota: %', j->'cuotas'; end if;
  if (j->'sin_ficha'->>'cent')::bigint <> (select coalesce(sum(round(x.importe * 100)), 0) from public.conta_gc_cobro x
        where x.company_id = 'c0e20000-0000-4000-8000-0000000000e3' and x.fecha between '2026-11-01' and '2026-12-31'
          and x.estado in ('failed', 'charged_back', 'late_failure_settled', 'chargeback_settled', 'customer_approval_denied')
          and not (x.gc_id = any (select y->>'gc_id' from jsonb_array_elements(j->'cuotas') y))) then
    raise exception 'PRUEBA A19c · 6: «sin ficha» no cuadra: %', j->'sin_ficha'; end if;
  if (j->'anuladas_sin_ficha'->>'cent')::bigint <> (select coalesce(sum(round(x.importe * 100)), 0) from public.conta_gc_cobro x
        where x.company_id = 'c0e20000-0000-4000-8000-0000000000e3' and x.fecha between '2026-11-01' and '2026-12-31' and x.estado = 'cancelled'
          and not (x.gc_id = any (select y->>'gc_id' from jsonb_array_elements(j->'cuotas') y)))
     or (j->'anuladas_sin_ficha'->>'cent')::bigint < 726 then
    raise exception 'PRUEBA A19c · 6: las anuladas sin ficha: %', j->'anuladas_sin_ficha'; end if;
end $$;
-- Y como usuario de la cuenta: lee sus impagados, pero no iguala a mano.
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare j jsonb := public.conta_impagados('c0e20000-0000-4000-8000-0000000000e3', date '2026-12-31');
begin
  if not exists (select 1 from jsonb_array_elements(j->'cuotas') x where x->>'gc_id' = 'PM19C12' and x->>'estado_gc' = 'cancelled') then
    raise exception 'PRUEBA A19c · 6: el usuario no ve la anulada: %', j->'cuotas'; end if;
  begin
    perform public.conta_recibos_control_igualar('c0e20000-0000-4000-8000-0000000000e3', '2026-12');
    raise exception 'PRUEBA A19c · 6: un usuario iguala a mano';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

-- 7 · La vuelta atrás (el fichero de verdad)
\i supabase/vuelta-atras/20261210T0624_a19c_anulada_no_es_deuda.down.sql
do $$ begin
  if to_regclass('public.conta_recibo_control_a19c_respaldo') is not null or to_regclass('public.conta_recibo_control_evento_a19c_respaldo') is not null
     or md5((select prosrc from pg_proc where oid = 'public.conta_recibos_control_igualar(uuid,text)'::regprocedure)) <> '8885ef4a0fbd01290e2f399434cab23e'
     or md5((select prosrc from pg_proc where oid = 'public.conta_impagados(uuid,date)'::regprocedure)) <> '89218fd8b07a9c96656c91339e7f07fd' then
    raise exception 'PRUEBA A19c · 7: la vuelta atrás deja algo';
  end if;
end $$;

select 'PRUEBA A19c: todo en verde' as resultado;
rollback;
