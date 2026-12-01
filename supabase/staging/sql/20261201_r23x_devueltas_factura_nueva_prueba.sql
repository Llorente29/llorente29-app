-- supabase/staging/sql/20261201_r23x_devueltas_factura_nueva_prueba.sql
--
-- SOLO STAGING. Prueba del R23x (20261201T1625), que el ensayo de staging pone delante en la misma sesión. Todo en una
-- transacción con ROLLBACK: staging no cambia. Nombra lo que cambia: public.conta_qbo_relacion_del_mes.
-- LA REGLA (QBO, 01/12): una cuota de GoCardless devuelta no se factura al devolverse; cuando el cliente la paga después, se
-- factura en el mes en que paga: no es el pago de una factura anterior. Las decisiones explícitas de QBO mandan siempre.
-- En una empresa NUEVA de la cuenta A («Prueba R23x»), con todo INVENTADO (T11), en el mes 2031-12. Como el administrador a1:
--   1. Paga un recibo DEVUELTO (agosto) y su cliente tiene en Cegid una factura de agosto de lo mismo que pagó (como la
--      1/2035 de QBO) → ya no paga esa factura: pendiente de añadir a la factura del mes, «Pago de una cuota devuelta…»,
--      sin proponer una factura de antes.
--   2. Paga un recibo COBRADO de un mes ya facturado → sigue pagando esa factura (la regla 1 de siempre no cambia).
--   3. Paga un recibo devuelto, pero QBO dijo qué factura paga → la paga (la decisión manda).
--   4. Paga un recibo devuelto y su recargo, con sus dos líneas mandadas → en su factura nueva, con el motivo y «devuelta».
--   El cuadre: cobrado 342,80 = nueva 123,00 + existente 145,20 + pendiente 74,60, diferencia 0.
--   5. La vuelta atrás: la 1 vuelve a pagar la factura de agosto (lo de antes), y la función de ayuda ya no está.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA R23x: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if pg_get_functiondef('public.conta_qbo_relacion_del_mes(uuid,date)'::regprocedure) not like '%R23x%' then raise exception 'PRUEBA R23x · 0: falta la 20261201T1625 delante.'; end if;
end $$;
set local statement_timeout = '120s';
create temp table _r23x (k text primary key, v text) on commit drop;
grant all on _r23x to authenticated;

-- Preparar (como postgres) ---------------------------------------------------------------------------------------------------
do $$
declare
  v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid; v_p uuid; v_ta uuid; v_st uuid; v_m uuid; n int;
begin
  insert into public.company (account_id, legal_name, trade_name, tax_id) values (v_acc, 'Prueba R23x, S.L.', 'Prueba R23x', 'B00000231') returning id into v_e;
  insert into _r23x values ('empresa', v_e::text);
  for n in 951..954 loop
    insert into public.party (account_id, name, tax_id) values (v_acc, 'Cliente R23x ' || n, 'B0231' || n) returning id into v_p;
    insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente) values (v_e, v_p, v_acc, n);
    insert into _r23x values ('party' || n, v_p::text);
  end loop;
  -- Los recibos de GoCardless: tres devueltos y uno cobrado.
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, estado, fecha, importe, moneda) values
    (v_e, 'PR23X-D1', v_acc, 'failed', '2031-08-04', 72.60, 'EUR'),
    (v_e, 'PR23X-P1', v_acc, 'paid_out', '2031-09-04', 60.50, 'EUR'),
    (v_e, 'PR23X-D2', v_acc, 'charged_back', '2031-10-04', 84.70, 'EUR'),
    (v_e, 'PR23X-D3', v_acc, 'failed', '2031-07-04', 121.00, 'EUR');
  -- Cegid: la de agosto del 951 de lo mismo que pagó (74,60), la de septiembre del 952, la de octubre del 953.
  insert into public.conta_cegid_factura (company_id, account_id, ejercicio, serie, codigo, cliente, fecha_cegid, base, iva, total) values
    (v_e, v_acc, 2031, '1', 2950, 951, 20310807, 61.65, 12.95, 74.60),
    (v_e, v_acc, 2031, '1', 2951, 952, 20310910, 50.00, 10.50, 60.50),
    (v_e, v_acc, 2031, '1', 2952, 953, 20311004, 70.00, 14.70, 84.70),
    (v_e, v_acc, 2031, '1', 2953, 954, 20310704, 100.00, 21.00, 121.00);
  -- El banco: una caja inventada, su extracto y cuatro cobros casados, cada uno con su recibo.
  insert into public.treasury_account (account_id, company_id, kind, name) values (v_acc, v_e, 'cash', 'Caja (prueba R23x)') returning id into v_ta;
  insert into public.bank_statement (account_id, company_id, treasury_account_id, source, format, period_from, period_to, movements_count, new_count, repeated_count, continuity, unchecked_reason)
  values (v_acc, v_e, v_ta, 'fichero', 'csv', '2031-12-01', '2031-12-31', 4, 4, 0, 'sin_saldo', 'Prueba R23x') returning id into v_st;
  for n in 1..4 loop
    insert into public.bank_movement (account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, fingerprint, soft_fingerprint)
    values (v_acc, v_e, v_ta, v_st, ('2031-12-1' || n)::date, ('2031-12-1' || n)::date, (array[74.60, 60.50, 84.70, 123.00])[n], 'pr23x-' || n, 'pr23x-' || n) returning id into v_m;
    insert into public.conta_banco_cobro (movement_id, account_id, company_id, fecha, importe, via, estado, porque, mes, motor, party_id)
    values (v_m, v_acc, v_e, ('2031-12-1' || n)::date, (array[74.60, 60.50, 84.70, 123.00])[n], 'transferencia', 'casado', 'Prueba R23x', '2031-12-01', 'prueba',
            (select v::uuid from _r23x where k = 'party' || (950 + n)));
    insert into public.conta_banco_cobro_recibo (company_id, gc_id, account_id, movement_id, importe)
    values (v_e, (array['PR23X-D1', 'PR23X-P1', 'PR23X-D2', 'PR23X-D3'])[n], v_acc, v_m, (array[72.60, 60.50, 84.70, 121.00])[n]);
    insert into _r23x values ('mov' || n, 'mov:' || v_m);
  end loop;
  -- 3 · QBO dijo qué factura paga el del 953.
  insert into public.conta_banco_decision (company_id, account_id, clave, decision, cliente, factura, quien)
  values (v_e, v_acc, (select v from _r23x where k = 'mov3'), 'paga_factura', 953, '1/2952', 'Persona de Prueba');
  -- 4 · El del 954, con sus dos líneas mandadas (el recibo y el recargo).
  alter table public.conta_cegid_incidencia disable trigger conta_r23r_revisada_al_decidir;
  insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, incidencia, concepto, serie, texto, base, total, estado, mandada_por, origen_clave, parte) values
    (v_e, v_acc, 'PR23X-D3', '2031-12', 954, 1, '00001', '1', 'Gestoría mensual · Cuota devuelta de julio 2031', 100, 121, 'mandada', 'Prueba R23x', (select v from _r23x where k = 'mov4'), 'recibo'),
    (v_e, v_acc, (select v from _r23x where k = 'mov4') || ':recargo', '2031-12', 954, 2, '0018', '1', 'Recargo por cobro devuelto', 1.65, 2.00, 'mandada', 'Prueba R23x', (select v from _r23x where k = 'mov4'), 'recargo');
  alter table public.conta_cegid_incidencia enable trigger conta_r23r_revisada_al_decidir;
end $$;

-- 1 a 4 · La relación del mes (como a1) ------------------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare e uuid := (select v::uuid from _r23x where k = 'empresa'); r jsonb; c jsonb;
begin
  r := public.conta_qbo_relacion_del_mes(e, '2031-12-01');
  -- 1
  select x into c from jsonb_array_elements(r->'cobros') x where x->>'clave' = (select v from _r23x where k = 'mov1');
  if c->>'donde' <> 'pendiente' or (c->>'pendiente_cent')::int <> 7460 or (c->>'existente_cent')::int <> 0 or c->'partes'->0->>'devuelta' <> 'true'
     or c->'partes'->0->>'porque' not like 'Pago de una cuota devuelta: se factura en el mes en que se cobra.%' or c->'partes'->0->>'propuesta' is not null then
    raise exception 'PRUEBA R23x · 1: el pago de un recibo devuelto sigue pagando la factura de antes (%).', c;
  end if;
  raise notice 'PRUEBA R23x · 1: el pago de un recibo devuelto ya no paga la 1/2950 de agosto: pendiente de la factura del mes («%»).', c->'partes'->0->>'porque';
  -- 2
  select x into c from jsonb_array_elements(r->'cobros') x where x->>'clave' = (select v from _r23x where k = 'mov2');
  if c->>'donde' <> 'existente' or c->'partes'->0->>'factura' <> '2031/1/2951' or c->'partes'->0 ? 'devuelta' then
    raise exception 'PRUEBA R23x · 2: el pago de un recibo cobrado de un mes facturado ya no paga su factura (%).', c;
  end if;
  raise notice 'PRUEBA R23x · 2: un recibo cobrado de un mes ya facturado sigue pagando su factura (%).', c->'partes'->0->>'factura';
  -- 3
  select x into c from jsonb_array_elements(r->'cobros') x where x->>'clave' = (select v from _r23x where k = 'mov3');
  if c->>'donde' <> 'existente' or c->'partes'->0->>'factura' <> '2031/1/2952' or c->'partes'->0->>'porque' <> 'QBO dijo qué factura paga.' then
    raise exception 'PRUEBA R23x · 3: la decisión de QBO sobre un recibo devuelto no se respeta (%).', c;
  end if;
  raise notice 'PRUEBA R23x · 3: la decisión de QBO manda: paga la % aunque el recibo saliera devuelto.', c->'partes'->0->>'factura';
  -- 4
  select x into c from jsonb_array_elements(r->'cobros') x where x->>'clave' = (select v from _r23x where k = 'mov4');
  if c->>'donde' <> 'nueva' or (c->>'nueva_cent')::int <> 12300 or jsonb_array_length(c->'partes') <> 2
     or exists (select 1 from jsonb_array_elements(c->'partes') p where p->>'devuelta' is distinct from 'true' or p->>'porque' <> 'Pago de una cuota devuelta: se factura en el mes en que se cobra.') then
    raise exception 'PRUEBA R23x · 4: el recibo devuelto y su recargo, mandados, no van en su factura nueva con su motivo (%).', c;
  end if;
  raise notice 'PRUEBA R23x · 4: el recibo devuelto y su recargo, mandados, en su factura nueva (% céntimos) con su motivo.', c->>'nueva_cent';
  -- El cuadre.
  if (r->>'cobrado_cent')::int <> 34280 or (r->>'con_factura_nueva_cent')::int <> 12300 or (r->>'con_factura_existente_cent')::int <> 14520
     or (r->>'pendiente_cent')::int <> 7460 or (r->>'diferencia_cent')::int <> 0 or not (r->>'cuadra')::boolean then
    raise exception 'PRUEBA R23x · cuadre: %.', r->>'frase';
  end if;
  raise notice 'PRUEBA R23x · cuadre: %.', r->>'frase';
end $$;
reset role;

-- 5 · La vuelta atrás --------------------------------------------------------------------------------------------------------
\i supabase/vuelta-atras/20261201T1625_r23x_devueltas_factura_nueva.down.sql
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare e uuid := (select v::uuid from _r23x where k = 'empresa'); r jsonb; c jsonb;
begin
  r := public.conta_qbo_relacion_del_mes(e, '2031-12-01');
  select x into c from jsonb_array_elements(r->'cobros') x where x->>'clave' = (select v from _r23x where k = 'mov1');
  if c->>'donde' <> 'existente' or c->'partes'->0->>'factura' <> '2031/1/2950' then
    raise exception 'PRUEBA R23x · 5: tras la vuelta atrás, el pago del recibo devuelto no vuelve a pagar la 1/2950 (%).', c;
  end if;
  raise notice 'PRUEBA R23x · 5: la vuelta atrás deja la relación como antes (el recibo devuelto paga la %).', c->'partes'->0->>'factura';
end $$;
reset role;
do $$ begin
  if pg_get_functiondef('public.conta_qbo_relacion_del_mes(uuid,date)'::regprocedure) like '%R23x%' or to_regprocedure('public._conta_qbo_paga_devuelto(uuid,text)') is not null then
    raise exception 'PRUEBA R23x · 5: la vuelta atrás no deja las funciones como estaban.';
  end if;
end $$;

rollback;
