-- supabase/staging/sql/20261230_cmp1_comprobar_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de CMP1 (20261230T2345_sthssp_cmp1_comprobar), con esa migración y la lectura completa delante.
-- Todo en una transacción con ROLLBACK. Nombra lo que añade: public.conta_cyn_comprobacion, public.conta_cyn_comprobar(uuid),
-- public.conta_cyn_comprobar_guardar(uuid, jsonb), public._conta_cyn_comprobar_lectura(uuid), public._conta_cyn_comprobar_trabajador(uuid, text) y public.conta_cyn_aplazamientos(uuid).
--
-- Cuenta A de la semilla C01 (administradora a1) y la B (b1). Datos inventados. Por sus CAMINOS:
--   1 · Lo leído sale; lo corregido manda y se puede quitar. Lo presentado, con sus casillas; un borrador, sin darlo por presentado.
--   2 · Lo que se debe a un embargado: pendiente de verdad (con un pago a cuenta), el abono en negativo, y ni lo pagado ni lo de otro NIF.
--   3 · El salario mínimo del año y el trabajador por su NIF, con su última nómina de Cegid sumada y sin el finiquito.
--   4 · Las cuotas: saldo, lo que sale antes, el cargo visto, la que no se ve y la que no tiene cuadro.
--   5 · B no ve ni cambia nada de A. La tarea que se apunta es de quien la pide, solo en Sumied, y no deja ni un aviso ni un correo.
--   6 · La vuelta atrás, con datos.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CMP1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_cyn_comprobar(uuid)') is null then raise exception 'PRUEBA CMP1 · 0: falta la 2345 delante.'; end if;
end $$;

create temporary table cmp1 (k text primary key, ref uuid, n bigint) on commit drop;
grant all on cmp1 to authenticated;
do $$
declare
  a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; hoy date := (now() at time zone 'Europe/Madrid')::date;
  v_party uuid; v_emp uuid; v_not uuid; v_ret uuid; v_sup uuid; v_otro uuid; v_f uuid; v_cta uuid; v_ext uuid; v_c uuid; i int;
begin
  insert into public.party (account_id, name, tax_id, source) values (a, 'Cliente Inventado CMP1 SL', 'B00000777', 'manual') returning id into v_party;
  insert into public.company (account_id, legal_name, tax_id) values (a, 'Cliente Inventado CMP1 SL', 'B00000777') returning id into v_emp;
  insert into public.conta_despacho_empresa (account_id, codigo, origen, company_id, party_id) values (a, '99777', 'sumied', v_emp, v_party)
    on conflict do nothing;
  update public.conta_despacho_empresa set party_id = v_party where account_id = a and company_id = v_emp;
  insert into public.conta_cyn_notificacion (account_id, party_id, organismo, tipo, asunto, puesta_at, abrir_hasta) values
    (a, v_party, 'Organismo inventado', 'propuesta_liquidacion', 'Propuesta inventada', now(), now() + interval '10 days') returning id into v_not;
  insert into public.conta_cyn_lectura (notificacion_id, account_id, estado, datos) values (v_not, a, 'lista',
    '{"modelo": "303", "ejercicio": "2026", "periodos": ["2T"], "importes": [{"concepto": "Cuota soportada", "casilla": "29", "declarado": 1050, "comprobado": 840}], "embargo": null}');
  insert into cmp1 values ('party', v_party), ('emp', v_emp), ('not', v_not);

  -- Presentado, y un borrador del trimestre siguiente.
  insert into public.tax_return (account_id, company_id, form_code, fiscal_year, cadence, period, due_date, status, result_kind, amount, filed_at, filed_via, aeat_csv)
    values (a, v_emp, '303', 2026, 'quarterly', '2T', '2026-07-20', 'filed', 'to_pay', 900, '2026-07-18 10:00+02', 'outside', 'INVENTADO0000001') returning id into v_ret;
  insert into public.tax_return_box (tax_return_id, account_id, company_id, box, value) values (v_ret, a, v_emp, '28', 5000), (v_ret, a, v_emp, '29', 1050);
  insert into public.tax_return (account_id, company_id, form_code, fiscal_year, cadence, period, due_date, status) values (a, v_emp, '303', 2026, 'quarterly', '3T', '2026-10-20', 'draft');

  -- El embargado: una factura con 40 pagados, un abono y una pagada. Y otro proveedor.
  insert into public.supplier (account_id, name, tax_id) values (a, 'Proveedor Inventado CMP1', 'B-00000888') returning id into v_sup;
  insert into public.supplier (account_id, name, tax_id) values (a, 'Otro Inventado CMP1', 'B00000999') returning id into v_otro;
  insert into public.supplier_invoice (account_id, company_id, supplier_id, invoice_number, invoice_date, due_date, status, grand_total) values (a, v_emp, v_sup, 'CMP1-1', hoy - 40, hoy - 10, 'aprobada', 121) returning id into v_f;
  insert into public.supplier_invoice_payment (account_id, company_id, invoice_id, paid_on, amount, method) values (a, v_emp, v_f, hoy - 5, 40, 'transferencia');
  insert into public.supplier_invoice (account_id, company_id, supplier_id, invoice_number, invoice_date, status, grand_total) values
    (a, v_emp, v_sup, 'CMP1-2', hoy - 3, 'aprobada', -21), (a, v_emp, v_otro, 'CMP1-3', hoy - 3, 'aprobada', 500);
  insert into public.supplier_invoice (account_id, company_id, supplier_id, invoice_number, invoice_date, status, grand_total, paid_at) values (a, v_emp, v_sup, 'CMP1-4', hoy - 3, 'pagada', 77, hoy - 1);

  -- El trabajador y sus nóminas de Cegid: dos recibos en noviembre y un finiquito después.
  insert into public.employees (account_id, company_id, name, dni) values (a, v_emp, 'Persona Inventada CMP1', '00000000T');
  insert into public.lab_nomina_cegid (account_id, company_id, anio, mes, trabajador, contrato, recibo, liquidacion, nif, liquido) values
    (a, v_emp, 2026, 10, 1, 1, 1, false, '00000000T', 1500), (a, v_emp, 2026, 11, 1, 1, 1, false, '00000000T', 1400), (a, v_emp, 2026, 11, 1, 1, 2, false, '00000000T', 200),
    (a, v_emp, 2026, 12, 1, 1, 1, true, '00000000T', 9999);

  -- El banco: 1.000 € hace dos días. Cuotas: pagada, no vista, dos por venir. Y un contrato sin cuadro.
  insert into public.treasury_account (account_id, company_id, kind, name, iban) values (a, v_emp, 'bank', 'Banco inventado CMP1', 'ES9121000418450200051332') returning id into v_cta;
  insert into public.bank_statement (account_id, company_id, treasury_account_id, source, format, period_from, period_to, opening_balance, closing_balance, movements_count, new_count, repeated_count, balanced, continuity)
    values (a, v_emp, v_cta, 'fichero', 'n43', hoy - 60, hoy - 2, 1700, 1000, 1, 1, 0, true, 'primero') returning id into v_ext;
  insert into public.bank_movement (account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, fingerprint, soft_fingerprint) values (a, v_emp, v_cta, v_ext, hoy - 29, hoy - 29, -700, 'cmp1', 'cmp1');
  insert into public.recurring_contract (account_id, company_id, kind, name, concept_contains, amount, capital_account, interest_account, treasury_account_id, schedule) values
    (a, v_emp, 'aplazamiento', 'Aplazamiento inventado', 'aplaz', 700, '4750', '6690', v_cta, jsonb_build_array(
       jsonb_build_object('fecha', hoy - 30, 'cuota', 700, 'capital', 690, 'intereses', 10), jsonb_build_object('fecha', hoy - 15, 'cuota', 650, 'capital', 640, 'intereses', 10),
       jsonb_build_object('fecha', hoy + 5, 'cuota', 700, 'capital', 690, 'intereses', 10), jsonb_build_object('fecha', hoy + 20, 'capital', 390, 'intereses', 10), jsonb_build_object('fecha', hoy + 200, 'cuota', 700))),
    (a, v_emp, 'aplazamiento', 'Sin cuadro inventado', 'aplaz2', 50, '4750', '6690', null, null);
  -- La base local no trae las reglas de Laboral: si falta el salario mínimo de hoy, uno inventado.
  insert into public.lab_regla (clave, ambito, valor, unidad, desde, hasta, norma, consultado, estado)
    select 'salario_minimo_mes', '{}', 1111, 'eur_mes', date_trunc('year', hoy), date_trunc('year', hoy) + interval '1 year - 1 day', 'Norma inventada', hoy, 'publicado'
     where not exists (select 1 from public.lab_regla where clave = 'salario_minimo_mes' and hoy between desde and coalesce(hasta, hoy));
  insert into cmp1 (k, n) values ('avisos', (select count(*) from public.conta_crm_aviso)), ('correos', (select count(*) from public.conta_crm_correo_cola));
end $$;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "c01a0000-0000-4000-8000-0000000000a1", "role": "authenticated"}', true);

do $$
declare
  a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; yo constant uuid := 'c01a0000-0000-4000-8000-0000000000a1'; hoy date := (now() at time zone 'Europe/Madrid')::date;
  v_not uuid := (select ref from cmp1 where k = 'not'); v_emp uuid := (select ref from cmp1 where k = 'emp'); v_party uuid := (select ref from cmp1 where k = 'party'); j jsonb; q jsonb; v_tarea uuid; t record;
begin
  -- 1
  j := public.conta_cyn_comprobar(v_not);
  if j #>> '{empresa,id}' is distinct from v_emp::text or j -> 'corregido' is distinct from 'null' or j #>> '{lectura,datos,modelo}' is distinct from '303' then raise exception 'PRUEBA CMP1 · 1a: %', j; end if;
  if jsonb_array_length(j -> 'declaraciones') <> 1 or (j #>> '{declaraciones,0,casillas,29}')::numeric <> 1050 or not (j #>> '{declaraciones,0,presentada}')::boolean
     or j #>> '{declaraciones,0,presentada_el}' is distinct from '2026-07-18' then raise exception 'PRUEBA CMP1 · 1b: %', j -> 'declaraciones'; end if;
  perform public.conta_cyn_comprobar_guardar(v_not, '{"clase": "liquidacion", "modelo": "303", "ejercicio": 2026, "periodos": []}');
  j := public.conta_cyn_comprobar(v_not);
  if jsonb_array_length(j -> 'declaraciones') is distinct from 2 or (j #>> '{declaraciones,1,presentada}')::boolean or j ->> 'corregido_por' is null then raise exception 'PRUEBA CMP1 · 1c: %', j; end if;

  -- 2 y 3
  perform public.conta_cyn_comprobar_guardar(v_not, '{"clase": "creditos", "embargo": {"que": "creditos", "deudor_nif": "b 00000888", "importe": 500}}');
  j := public.conta_cyn_comprobar(v_not);
  if (select jsonb_object_agg(f ->> 'numero', (f ->> 'pendiente')::numeric) from jsonb_array_elements(j -> 'facturas') f) is distinct from '{"CMP1-1": 81.00, "CMP1-2": -21.00}'::jsonb
     or j #>> '{proveedores,0,nombre}' is distinct from 'Proveedor Inventado CMP1' or j -> 'trabajador' is distinct from 'null' then raise exception 'PRUEBA CMP1 · 2: %', j; end if;
  perform public.conta_cyn_comprobar_guardar(v_not, '{"clase": "sueldo", "embargo": {"que": "sueldo", "deudor_nif": "00000000T"}}');
  j := public.conta_cyn_comprobar(v_not);
  if j #>> '{trabajador,nombre}' is distinct from 'Persona Inventada CMP1' or jsonb_array_length(j -> 'facturas') is distinct from 0 then raise exception 'PRUEBA CMP1 · 3a: %', j; end if;
  -- Noviembre sumado y sin el finiquito.
  if ((j #>> '{trabajador,nomina,liquido}')::numeric is distinct from 1600 or j #>> '{trabajador,nomina,mes}' is distinct from '11') then raise exception 'PRUEBA CMP1 · 3b: %', j; end if;
  if (j #>> '{smi,anio}')::int is distinct from extract(year from hoy) or (j #>> '{smi,valor}')::numeric < 1000 then raise exception 'PRUEBA CMP1 · 3c: %', j -> 'smi'; end if;
  perform public.conta_cyn_comprobar_guardar(v_not, null);
  if public.conta_cyn_comprobar(v_not) -> 'corregido' <> 'null' then raise exception 'PRUEBA CMP1 · 3d: no se ha quitado lo corregido'; end if;

  -- 4
  j := public.conta_cyn_aplazamientos(a);
  select jsonb_agg(c order by c ->> 'fecha') into q from jsonb_array_elements(j -> 'cuotas') c where c ->> 'empresa' = v_emp::text;
  if jsonb_array_length(q) <> 4 or q #>> '{0,cargo}' <> (hoy - 29)::text or q #>> '{1,cargo}' is not null or not (q #>> '{1,mirado}')::boolean
     or (q #>> '{2,saldo}')::numeric is distinct from 1000 or (q #>> '{2,antes}')::numeric is distinct from 0 or (q #>> '{3,antes}')::numeric is distinct from 700 or (q #>> '{3,importe}')::numeric is distinct from 400
     or q #>> '{2,party_id}' is distinct from v_party::text then raise exception 'PRUEBA CMP1 · 4a: %', q; end if;
  if not exists (select 1 from jsonb_array_elements(j -> 'sin_cuadro') s where s ->> 'nombre' = 'Sin cuadro inventado') then raise exception 'PRUEBA CMP1 · 4b: %', j -> 'sin_cuadro'; end if;

  -- 5 · La tarea, como la apunta la pantalla.
  v_tarea := public.conta_crm_tarea_crear(a, jsonb_build_object('titulo', 'Embargo inventado CMP1', 'responsable_id', yo, 'vence_at', now() + interval '1 day', 'prioridad', 3, 'solo_sumied', true));
  update public.conta_crm_tarea set party_id = v_party where id = v_tarea;
  select responsable_id, solo_sumied, party_id into t from public.conta_crm_tarea where id = v_tarea;
  if t.responsable_id is distinct from yo or not t.solo_sumied or t.party_id is distinct from v_party then raise exception 'PRUEBA CMP1 · 5a: %', t; end if;
end $$;

select set_config('request.jwt.claims', '{"sub": "c01b0000-0000-4000-8000-0000000000b1", "role": "authenticated"}', true);
do $$
declare v_not uuid := (select ref from cmp1 where k = 'not'); f text;
begin
  foreach f in array array['select public.conta_cyn_comprobar(%L)', 'select public.conta_cyn_comprobar_guardar(%L, ''{}'')'] loop
    begin execute format(f, v_not); raise exception 'PRUEBA CMP1 · 5b: B entra en %', f; exception when no_data_found then null; end;
  end loop;
  begin perform public.conta_cyn_aplazamientos('c01a0000-0000-4000-8000-00000000000a'); raise exception 'PRUEBA CMP1 · 5c: B ve los aplazamientos de A'; exception when insufficient_privilege then null; end;
  if public._conta_cyn_comprobar_lectura(v_not) is not null then raise exception 'PRUEBA CMP1 · 5d: B lee la lectura de A'; end if;
  if public._conta_cyn_comprobar_trabajador((select ref from cmp1 where k = 'emp'), '00000000T') is not null then raise exception 'PRUEBA CMP1 · 5f: B ve la nómina de A'; end if;
end $$;
-- Quien es de A pero no lleva Laboral ve la comprobación, y no la nómina ni que esa persona trabaja allí.
select set_config('request.jwt.claims', '{"sub": "c01a0000-0000-4000-8000-0000000000a6", "role": "authenticated"}', true);
do $$ begin
  if public._conta_cyn_comprobar_trabajador((select ref from cmp1 where k = 'emp'), '00000000T') is not null then raise exception 'PRUEBA CMP1 · 5g: una empleada sin Laboral ve la nómina'; end if;
end $$;
reset role;
do $$ begin
  if (select count(*) from public.conta_crm_aviso) <> (select n from cmp1 where k = 'avisos') or (select count(*) from public.conta_crm_correo_cola) <> (select n from cmp1 where k = 'correos') then
    raise exception 'PRUEBA CMP1 · 5e: ha salido un aviso o un correo';
  end if;
end $$;
-- 6 · La vuelta atrás quita lo suyo y nada más.
\i supabase/vuelta-atras/20261230T2345_sthssp_cmp1_comprobar.down.sql
do $$ begin
  if to_regclass('public.conta_cyn_comprobacion') is not null or to_regprocedure('public.conta_cyn_comprobar(uuid)') is not null or to_regprocedure('public.conta_cyn_aplazamientos(uuid)') is not null
     or not exists (select 1 from public.conta_cyn_lectura where notificacion_id = (select ref from cmp1 where k = 'not')) then raise exception 'PRUEBA CMP1 · 6: la vuelta atrás'; end if;
  raise notice 'PRUEBA CMP1: bien.';
end $$;
rollback;
