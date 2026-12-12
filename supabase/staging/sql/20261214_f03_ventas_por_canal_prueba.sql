-- supabase/staging/sql/20261214_f03_ventas_por_canal_prueba.sql
--
-- SOLO STAGING. Prueba del F03 (20261214T0100_f03_ventas_por_canal y 20261214T0101_f03_frango_ventas_por_canal), que el
-- ensayo pone delante en la misma sesión. Todo en una transacción con ROLLBACK: staging no cambia. Nombra lo que cambia:
-- public._conta_tpv_propuesta y public.conta_tpv_dia_ejemplo (ahora también con las cuentas de canal que se eligen); y lo nuevo: public.conta_tpv_canal_cuenta,
-- public.conta_tpv_ventas_rehecha, public.conta_tpv_canales, public.conta_tpv_canales_guardar,
-- public._conta_tpv_canal_cuenta_de, public._conta_tpv_canal_cuenta_valida y public._conta_tpv_ventas_canal_rehacer.
--
-- Monta lo mismo que la prueba del R15 (una cuenta inventada, su administrador u y la empresa T, que sube el día del
-- TPV de ejemplo, INVENTADO: 48 facturas, 999,99 sin IVA: en el local 545,44, Glovo 272,72 y UberEats 181,83). Por sus
-- caminos (regla 10):
--   1. Sin cuentas por canal, la factura del día es la de siempre: una línea a la 70000000 por 999,99, «Ventas del día · TPV Revo».
--   2. El ejemplo con cuentas de canal que se eligen (Glovo a la 70500002) parte las ventas y no guarda nada.
--   3. Como el cliente: guardar las cuentas de canal (local 70500000, Glovo 70500002, UberEats 70500003); una cuenta
--      que no es de ventas, no; conta_tpv_canales las lee con lo del mes.
--   4. El 09/11, validado antes con la 70000000, se rehace: tres líneas de ventas que suman lo mismo, el resto igual,
--      la cadena íntegra y el respaldo; otra vez, no cambia nada.
--   5. Si el resto de la factura del día ya no es el que propone la base (otra cuenta de la factura del día), no se toca.
--   6. La 0101 en staging no hace nada (FRANGO no está).
--   7. La vuelta atrás: la de la 0100 no quita nada mientras haya rehechos; sin ellos, todo como antes.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA F03: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public._conta_tpv_ventas_canal_rehacer(uuid,date,date,text,text)') is null then raise exception 'PRUEBA F03 · 0: falta la 0100 delante.'; end if;
end $$;
set local statement_timeout = '180s';

-- 0 · La cuenta, su administrador y las tres empresas ------------------------------------
do $$
declare
  u constant uuid := 'af030000-0000-4000-8000-000000000001';
  x constant uuid := 'af030000-0000-4000-8000-000000000010';
  f constant uuid := 'af030000-0000-4000-8000-000000000011';
  t constant uuid := 'af030000-0000-4000-8000-000000000012';
  d constant uuid := 'af030000-0000-4000-8000-000000000013';
  lf constant uuid := 'af030000-0000-4000-8000-000000000021';
  lt constant uuid := 'af030000-0000-4000-8000-000000000022';
  ch constant uuid := 'af030000-0000-4000-8000-000000000031';
  pg constant uuid := 'af030000-0000-4000-8000-000000000041';
  e uuid; c uuid;
  r10 uuid := (select id from public.tax_rate where code = 'iva_reducido' and is_system and valid_to is null limit 1);
  r21 uuid := (select id from public.tax_rate where code = 'iva_general' and is_system and valid_to is null limit 1);
begin
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  values ('00000000-0000-0000-0000-000000000000', u, 'authenticated', 'authenticated', 'tpv@f03-prueba.test',
    extensions.crypt(gen_random_uuid()::text, extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');
  insert into public.accounts (id, name, slug, status, business_type, product_brand) values (x, 'Prueba F03', 'f03-prueba', 'active', 'otra_actividad', 'contabilidad');
  insert into public.user_profiles (user_id, account_id, role, active, display_name, terms_accepted_at, welcome_completed_at)
  values (u, x, 'admin', true, 'Prueba F03', now(), now());
  insert into public.company (id, account_id, legal_name, tax_id, setup_step) values
    (f, x, 'Prueba F03 Folvy, S.L.', 'A00000000', 'nombre'), (t, x, 'Prueba F03 TPV, S.L.', 'B00000000', 'nombre'), (d, x, 'Prueba F03 Diez, S.L.', 'E00000000', 'nombre');
  insert into public.locations (id, account_id, name) values (lf, x, 'Local de prueba F'), (lt, x, 'Local de prueba T');
  insert into public.location_company (location_id, company_id, account_id) values (lf, f, x), (lt, t, x);
  foreach e in array array[f, t, d] loop
    insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on) values (x, e, '2026', date '2026-01-01', date '2026-12-31');
    insert into public.company_tax_profile (company_id, account_id, chart_kind, account_digits, sales_tax_rate_code) values (e, x, 'pymes', 8, 'iva_reducido');
    insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source) values
      (x, e, 'pymes', '70000000', '700', 'Ventas', 'template', 'serie'),
      (x, e, 'pymes', '70500000', '705', 'Prestaciones de servicios', 'template', 'serie'),
      (x, e, 'pymes', '70500002', '705', 'Ingresos Glovo', 'own', 'manual'),
      (x, e, 'pymes', '70500003', '705', 'Ingresos Uber', 'own', 'manual'),
      (x, e, 'pymes', '47700000', '477', 'IVA repercutido', 'template', 'serie'),
      (x, e, 'pymes', '57000000', '570', 'Caja, efectivo', 'template', 'serie'),
      (x, e, 'pymes', '57200001', '572', 'Banco, tarjeta', 'own', 'manual'),
      (x, e, 'pymes', '43000001', '4300', 'Glovo', 'own', 'manual'),
      (x, e, 'pymes', '43000002', '4300', 'Uber Eats', 'own', 'manual'),
      (x, e, 'pymes', '43000003', '4300', 'Too Good To Go', 'own', 'manual'),
      (x, e, 'pymes', '43000099', '4300', 'Clientes de contado', 'own', 'manual');
    select id into c from public.company_account where company_id = e and code = '47700000';
    insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source) values
      (x, e, c, 'tax_rate', r10::text, 'repercutido', 'manual'), (x, e, c, 'tax_rate', r21::text, 'repercutido', 'manual');
  end loop;
  -- T y D: a qué cuenta va cada forma de pago (Deliverect, por el canal de cada orden).
  foreach e in array array[t, d] loop
    insert into public.conta_tpv_forma_cuenta (account_id, company_id, forma, canal, company_account_id, created_by_name)
    select x, e, v.forma, v.canal, a.id, 'Prueba F03'
      from (values ('Efectivo', null, '57000000'), ('Tarjeta', null, '57200001'), ('Deliverect', 'Glovo', '43000001'), ('Deliverect', 'UberEats', '43000002')) v(forma, canal, cuenta)
      join public.company_account a on a.company_id = e and a.code = v.cuenta;
  end loop;
  insert into public.conta_diez_envio_empresa (company_id, account_id, enviar) values (d, x, true);
  -- T, con la salida a ERP10 encendida desde el 01/11 (para el 6).
  insert into public.conta_erp10_salida_empresa (company_id, account_id, encendida, codigo_erp10, largo_subcuenta, desde) values (t, x, true, '001', 8, date '2026-11-01');
  -- F vende con Folvy: Glovo, con su 430 por la plataforma, y dos ventas cerradas del 09/11, una del 10/11 y otra del 11/11.
  insert into public.sales_channel (id, account_id, name, slug) values (ch, x, 'Glovo', 'glovo');
  insert into public.party (id, account_id, name) values (pg, x, 'Glovo (prueba F03)');
  insert into public.party_role (account_id, party_id, role, channel_id) values (x, pg, 'platform', ch);
  insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
  select x, f, a.id, 'customer', pg::text, 'principal', 'manual' from public.company_account a where a.company_id = f and a.code = '43000001';
  insert into public.sale (account_id, location_id, channel_id, source, external_ref, sold_at, total, taxable_base, tax, status, platform_order_code) values
    (x, lf, ch, 'manual', 'f03-prueba-1', timestamptz '2026-11-09 13:00:00+01', 22.00, 20.00, 2.00, 'closed', 'R07-1'),
    (x, lf, ch, 'manual', 'f03-prueba-2', timestamptz '2026-11-09 14:00:00+01', 11.00, 10.00, 1.00, 'closed', 'R07-2'),
    (x, lf, ch, 'manual', 'f03-prueba-3', timestamptz '2026-11-10 13:00:00+01', 33.00, 30.00, 3.00, 'closed', 'R07-3'),
    (x, lf, ch, 'manual', 'f03-prueba-4', timestamptz '2026-11-11 13:00:00+01', 44.00, 40.00, 4.00, 'closed', 'R07-4');
end $$;

-- El día del ejemplo, como lo da el lector (R04).
create temp table _prueba_f03 (clave text primary key, j jsonb) on commit drop;
insert into _prueba_f03 values ('ejemplo', $ejemplo$
  {"documentos": [
    {"numero":5001,"contador":"Facturas","fecha":"2026-11-09 12:40:30","orden":"700001","canal":"UberEats","nif":null,"cliente":null,"base":30.23,"cuota":3.02,"total":33.25},
    {"numero":5002,"contador":"Facturas","fecha":"2026-11-09 12:53:30","orden":"700002","canal":"UberEats","nif":null,"cliente":null,"base":18.12,"cuota":1.81,"total":19.93},
    {"numero":5003,"contador":"Facturas","fecha":"2026-11-09 13:06:30","orden":"700003","canal":"Glovo","nif":null,"cliente":null,"base":15.78,"cuota":1.58,"total":17.36},
    {"numero":5004,"contador":"Facturas","fecha":"2026-11-09 13:19:30","orden":"700004","canal":"Glovo","nif":null,"cliente":null,"base":32.05,"cuota":3.21,"total":35.26},
    {"numero":5005,"contador":"Facturas","fecha":"2026-11-09 13:32:30","orden":"700005","canal":"--","nif":null,"cliente":null,"base":15.67,"cuota":1.57,"total":17.24},
    {"numero":5006,"contador":"Facturas","fecha":"2026-11-09 13:45:30","orden":"700006","canal":"--","nif":null,"cliente":null,"base":16.19,"cuota":1.62,"total":17.81},
    {"numero":5007,"contador":"Facturas","fecha":"2026-11-09 13:58:30","orden":"700007","canal":"--","nif":"B00000000","cliente":"Cliente de ejemplo 7","base":36.44,"cuota":3.64,"total":40.08},
    {"numero":5008,"contador":"Facturas","fecha":"2026-11-09 14:11:30","orden":"700008","canal":"--","nif":null,"cliente":null,"base":11.22,"cuota":1.12,"total":12.34},
    {"numero":5009,"contador":"Facturas","fecha":"2026-11-09 14:24:30","orden":"700009","canal":"UberEats","nif":null,"cliente":null,"base":19.59,"cuota":1.96,"total":21.55},
    {"numero":5010,"contador":"Facturas","fecha":"2026-11-09 14:37:30","orden":"700010","canal":"--","nif":null,"cliente":null,"base":25.77,"cuota":2.58,"total":28.35},
    {"numero":5011,"contador":"Facturas","fecha":"2026-11-09 14:50:30","orden":"700011","canal":"Glovo","nif":null,"cliente":null,"base":28.1,"cuota":2.81,"total":30.91},
    {"numero":5012,"contador":"Facturas","fecha":"2026-11-09 15:03:30","orden":"700012","canal":"--","nif":null,"cliente":null,"base":35.89,"cuota":3.59,"total":39.48},
    {"numero":5013,"contador":"Facturas","fecha":"2026-11-09 15:16:30","orden":"700013","canal":"UberEats","nif":null,"cliente":null,"base":12.73,"cuota":1.27,"total":14},
    {"numero":5014,"contador":"Facturas","fecha":"2026-11-09 15:29:30","orden":"700014","canal":"--","nif":null,"cliente":null,"base":29.13,"cuota":2.91,"total":32.04},
    {"numero":5015,"contador":"Facturas","fecha":"2026-11-09 15:42:30","orden":"700015","canal":"--","nif":null,"cliente":null,"base":17.75,"cuota":1.77,"total":19.52},
    {"numero":5016,"contador":"Facturas","fecha":"2026-11-09 15:55:30","orden":"700016","canal":"--","nif":null,"cliente":null,"base":23.4,"cuota":2.34,"total":25.74},
    {"numero":5017,"contador":"Facturas","fecha":"2026-11-09 16:08:30","orden":"700017","canal":"--","nif":null,"cliente":null,"base":26.95,"cuota":2.7,"total":29.65},
    {"numero":5018,"contador":"Facturas","fecha":"2026-11-09 16:21:30","orden":"700018","canal":"UberEats","nif":null,"cliente":null,"base":9.84,"cuota":0.98,"total":10.82},
    {"numero":5019,"contador":"Facturas","fecha":"2026-11-09 16:34:30","orden":"700019","canal":"Glovo","nif":null,"cliente":null,"base":34.85,"cuota":3.49,"total":38.34},
    {"numero":5020,"contador":"Facturas","fecha":"2026-11-09 16:47:30","orden":"700020","canal":"--","nif":"B00000000","cliente":"Cliente de ejemplo 20","base":15.57,"cuota":1.56,"total":17.13},
    {"numero":5021,"contador":"Facturas","fecha":"2026-11-09 17:00:30","orden":"700021","canal":"--","nif":null,"cliente":null,"base":17.04,"cuota":1.7,"total":18.74},
    {"numero":5022,"contador":"Facturas","fecha":"2026-11-09 17:13:30","orden":"700022","canal":"UberEats","nif":null,"cliente":null,"base":8.53,"cuota":0.85,"total":9.38},
    {"numero":5023,"contador":"Facturas","fecha":"2026-11-09 17:26:30","orden":"700023","canal":"--","nif":null,"cliente":null,"base":20.5,"cuota":2.05,"total":22.55},
    {"numero":5024,"contador":"Facturas","fecha":"2026-11-09 17:39:30","orden":"700024","canal":"UberEats","nif":null,"cliente":null,"base":27.36,"cuota":2.74,"total":30.1},
    {"numero":5025,"contador":"Facturas","fecha":"2026-11-09 17:52:30","orden":"700025","canal":"--","nif":null,"cliente":null,"base":14.13,"cuota":1.41,"total":15.54},
    {"numero":5026,"contador":"Facturas","fecha":"2026-11-09 18:05:30","orden":"700026","canal":"UberEats","nif":null,"cliente":null,"base":30.1,"cuota":3.01,"total":33.11},
    {"numero":5027,"contador":"Facturas","fecha":"2026-11-09 18:18:30","orden":"700027","canal":"Glovo","nif":null,"cliente":null,"base":13.93,"cuota":1.39,"total":15.32},
    {"numero":5028,"contador":"Facturas","fecha":"2026-11-09 18:31:30","orden":"700028","canal":"--","nif":null,"cliente":null,"base":40,"cuota":4,"total":44},
    {"numero":5029,"contador":"Facturas","fecha":"2026-11-09 18:44:30","orden":"700029","canal":"--","nif":null,"cliente":null,"base":13.26,"cuota":1.33,"total":14.59},
    {"numero":5030,"contador":"Facturas","fecha":"2026-11-09 18:57:30","orden":"700030","canal":"--","nif":null,"cliente":null,"base":24.21,"cuota":2.42,"total":26.63},
    {"numero":5031,"contador":"Facturas","fecha":"2026-11-09 19:10:30","orden":"700031","canal":"Glovo","nif":null,"cliente":null,"base":26.58,"cuota":2.66,"total":29.24},
    {"numero":5032,"contador":"Facturas","fecha":"2026-11-09 19:23:30","orden":"700032","canal":"--","nif":null,"cliente":null,"base":11.35,"cuota":1.14,"total":12.49},
    {"numero":5033,"contador":"Facturas","fecha":"2026-11-09 19:36:30","orden":"700033","canal":"--","nif":null,"cliente":null,"base":20.47,"cuota":2.05,"total":22.52},
    {"numero":5034,"contador":"Facturas","fecha":"2026-11-09 19:49:30","orden":"700034","canal":"--","nif":null,"cliente":null,"base":12.89,"cuota":1.29,"total":14.18},
    {"numero":5035,"contador":"Facturas","fecha":"2026-11-09 20:02:30","orden":"700035","canal":"--","nif":null,"cliente":null,"base":22.48,"cuota":2.25,"total":24.73},
    {"numero":5036,"contador":"Facturas","fecha":"2026-11-09 20:15:30","orden":"700036","canal":"Glovo","nif":null,"cliente":null,"base":8.79,"cuota":0.88,"total":9.67},
    {"numero":5037,"contador":"Facturas","fecha":"2026-11-09 20:28:30","orden":"700037","canal":"--","nif":null,"cliente":null,"base":10.87,"cuota":1.09,"total":11.96},
    {"numero":5038,"contador":"Facturas","fecha":"2026-11-09 20:41:30","orden":"700038","canal":"UberEats","nif":null,"cliente":null,"base":25.33,"cuota":2.53,"total":27.86},
    {"numero":5039,"contador":"Facturas","fecha":"2026-11-09 20:54:30","orden":"700039","canal":"Glovo","nif":null,"cliente":null,"base":32.39,"cuota":3.24,"total":35.63},
    {"numero":5040,"contador":"Facturas","fecha":"2026-11-09 21:07:30","orden":"700040","canal":"Glovo","nif":null,"cliente":null,"base":21.7,"cuota":2.17,"total":23.87},
    {"numero":5041,"contador":"Facturas","fecha":"2026-11-09 21:20:30","orden":"700041","canal":"--","nif":null,"cliente":null,"base":32.51,"cuota":3.25,"total":35.76},
    {"numero":5042,"contador":"Facturas","fecha":"2026-11-09 21:33:30","orden":"700042","canal":"--","nif":null,"cliente":null,"base":15.12,"cuota":1.51,"total":16.63},
    {"numero":5043,"contador":"Facturas","fecha":"2026-11-09 21:46:30","orden":"700043","canal":"Glovo","nif":null,"cliente":null,"base":18.94,"cuota":1.89,"total":20.83},
    {"numero":5044,"contador":"Facturas","fecha":"2026-11-09 21:59:30","orden":"700044","canal":"--","nif":null,"cliente":null,"base":18.36,"cuota":1.84,"total":20.2},
    {"numero":5045,"contador":"Facturas","fecha":"2026-11-09 22:12:30","orden":"700045","canal":"Glovo","nif":null,"cliente":null,"base":26.55,"cuota":2.65,"total":29.2},
    {"numero":5046,"contador":"Facturas","fecha":"2026-11-09 22:25:30","orden":"700046","canal":"--","nif":null,"cliente":null,"base":18.27,"cuota":1.83,"total":20.1},
    {"numero":5047,"contador":"Facturas","fecha":"2026-11-09 22:38:30","orden":"700047","canal":"Glovo","nif":null,"cliente":null,"base":-10,"cuota":-1,"total":-11},
    {"numero":5048,"contador":"Facturas","fecha":"2026-11-09 22:51:30","orden":"700048","canal":"Glovo","nif":null,"cliente":null,"base":23.06,"cuota":2.31,"total":25.37}
  ],
  "impuestos": [
    {"orden":"700001","tipo":10,"base":30.23,"cuota":3.02},
    {"orden":"700002","tipo":10,"base":18.12,"cuota":1.81},
    {"orden":"700003","tipo":10,"base":15.78,"cuota":1.58},
    {"orden":"700004","tipo":10,"base":32.05,"cuota":3.21},
    {"orden":"700005","tipo":10,"base":15.67,"cuota":1.57},
    {"orden":"700006","tipo":10,"base":16.19,"cuota":1.62},
    {"orden":"700007","tipo":10,"base":36.44,"cuota":3.64},
    {"orden":"700008","tipo":10,"base":11.22,"cuota":1.12},
    {"orden":"700009","tipo":10,"base":19.59,"cuota":1.96},
    {"orden":"700010","tipo":10,"base":25.77,"cuota":2.58},
    {"orden":"700011","tipo":10,"base":28.1,"cuota":2.81},
    {"orden":"700012","tipo":10,"base":35.89,"cuota":3.59},
    {"orden":"700013","tipo":10,"base":12.73,"cuota":1.27},
    {"orden":"700014","tipo":10,"base":29.13,"cuota":2.91},
    {"orden":"700015","tipo":10,"base":17.75,"cuota":1.77},
    {"orden":"700016","tipo":10,"base":23.4,"cuota":2.34},
    {"orden":"700017","tipo":10,"base":26.95,"cuota":2.7},
    {"orden":"700018","tipo":10,"base":9.84,"cuota":0.98},
    {"orden":"700019","tipo":10,"base":34.85,"cuota":3.49},
    {"orden":"700020","tipo":10,"base":15.57,"cuota":1.56},
    {"orden":"700021","tipo":10,"base":17.04,"cuota":1.7},
    {"orden":"700022","tipo":10,"base":8.53,"cuota":0.85},
    {"orden":"700023","tipo":10,"base":20.5,"cuota":2.05},
    {"orden":"700024","tipo":10,"base":27.36,"cuota":2.74},
    {"orden":"700025","tipo":10,"base":14.13,"cuota":1.41},
    {"orden":"700026","tipo":10,"base":30.1,"cuota":3.01},
    {"orden":"700027","tipo":10,"base":13.93,"cuota":1.39},
    {"orden":"700028","tipo":10,"base":40,"cuota":4},
    {"orden":"700029","tipo":10,"base":13.26,"cuota":1.33},
    {"orden":"700030","tipo":10,"base":24.21,"cuota":2.42},
    {"orden":"700031","tipo":10,"base":26.58,"cuota":2.66},
    {"orden":"700032","tipo":10,"base":11.35,"cuota":1.14},
    {"orden":"700033","tipo":10,"base":20.47,"cuota":2.05},
    {"orden":"700034","tipo":10,"base":12.89,"cuota":1.29},
    {"orden":"700035","tipo":10,"base":22.48,"cuota":2.25},
    {"orden":"700036","tipo":10,"base":8.79,"cuota":0.88},
    {"orden":"700037","tipo":10,"base":10.87,"cuota":1.09},
    {"orden":"700038","tipo":10,"base":25.33,"cuota":2.53},
    {"orden":"700039","tipo":10,"base":32.39,"cuota":3.24},
    {"orden":"700040","tipo":10,"base":21.7,"cuota":2.17},
    {"orden":"700041","tipo":10,"base":32.51,"cuota":3.25},
    {"orden":"700042","tipo":10,"base":15.12,"cuota":1.51},
    {"orden":"700043","tipo":10,"base":18.94,"cuota":1.89},
    {"orden":"700044","tipo":10,"base":18.36,"cuota":1.84},
    {"orden":"700045","tipo":10,"base":26.55,"cuota":2.65},
    {"orden":"700046","tipo":10,"base":18.27,"cuota":1.83},
    {"orden":"700047","tipo":10,"base":-10,"cuota":-1},
    {"orden":"700048","tipo":10,"base":23.06,"cuota":2.31}
  ],
  "cobros": [
    {"fila":2,"orden":"700001","forma":"Deliverect","importe":33.25},
    {"fila":3,"orden":"700002","forma":"Deliverect","importe":19.93},
    {"fila":4,"orden":"700003","forma":"Deliverect","importe":17.36},
    {"fila":5,"orden":"700004","forma":"Deliverect","importe":35.26},
    {"fila":6,"orden":"700005","forma":"Efectivo","importe":17.24},
    {"fila":7,"orden":"700006","forma":"Efectivo","importe":17.81},
    {"fila":8,"orden":"700007","forma":"Tarjeta","importe":40.08},
    {"fila":9,"orden":"700008","forma":"Efectivo","importe":12.34},
    {"fila":10,"orden":"700009","forma":"Deliverect","importe":21.55},
    {"fila":11,"orden":"700010","forma":"Tarjeta","importe":28.35},
    {"fila":12,"orden":"700011","forma":"Deliverect","importe":30.91},
    {"fila":13,"orden":"700012","forma":"Tarjeta","importe":39.48},
    {"fila":14,"orden":"700013","forma":"Deliverect","importe":14},
    {"fila":15,"orden":"700014","forma":"Tarjeta","importe":32.04},
    {"fila":16,"orden":"700015","forma":"Efectivo","importe":19.52},
    {"fila":17,"orden":"700016","forma":"Efectivo","importe":25.74},
    {"fila":18,"orden":"700017","forma":"Tarjeta","importe":29.65},
    {"fila":19,"orden":"700018","forma":"Deliverect","importe":10.82},
    {"fila":20,"orden":"700019","forma":"Deliverect","importe":38.34},
    {"fila":21,"orden":"700020","forma":"Tarjeta","importe":17.13},
    {"fila":22,"orden":"700021","forma":"Tarjeta","importe":18.74},
    {"fila":23,"orden":"700022","forma":"Deliverect","importe":9.38},
    {"fila":24,"orden":"700023","forma":"Tarjeta","importe":22.55},
    {"fila":25,"orden":"700024","forma":"Deliverect","importe":30.1},
    {"fila":26,"orden":"700025","forma":"Tarjeta","importe":15.54},
    {"fila":27,"orden":"700026","forma":"Deliverect","importe":33.11},
    {"fila":28,"orden":"700027","forma":"Deliverect","importe":15.32},
    {"fila":29,"orden":"700028","forma":"Efectivo","importe":20},
    {"fila":30,"orden":"700028","forma":"Tarjeta","importe":24},
    {"fila":31,"orden":"700029","forma":"Tarjeta","importe":14.59},
    {"fila":32,"orden":"700030","forma":"Tarjeta","importe":26.63},
    {"fila":33,"orden":"700031","forma":"Deliverect","importe":29.24},
    {"fila":34,"orden":"700032","forma":"Tarjeta","importe":12.49},
    {"fila":35,"orden":"700033","forma":"Efectivo","importe":22.52},
    {"fila":36,"orden":"700034","forma":"Tarjeta","importe":14.18},
    {"fila":37,"orden":"700035","forma":"Efectivo","importe":24.73},
    {"fila":38,"orden":"700036","forma":"Deliverect","importe":9.67},
    {"fila":39,"orden":"700037","forma":"Tarjeta","importe":11.96},
    {"fila":40,"orden":"700038","forma":"Deliverect","importe":27.86},
    {"fila":41,"orden":"700039","forma":"Deliverect","importe":35.63},
    {"fila":42,"orden":"700040","forma":"Deliverect","importe":23.87},
    {"fila":43,"orden":"700041","forma":"Tarjeta","importe":35.76},
    {"fila":44,"orden":"700042","forma":"Tarjeta","importe":16.63},
    {"fila":45,"orden":"700043","forma":"Deliverect","importe":20.83},
    {"fila":46,"orden":"700044","forma":"Tarjeta","importe":20.2},
    {"fila":47,"orden":"700045","forma":"Deliverect","importe":29.2},
    {"fila":48,"orden":"700046","forma":"Efectivo","importe":20.1},
    {"fila":49,"orden":"700047","forma":"Deliverect","importe":-11},
    {"fila":50,"orden":"700048","forma":"Deliverect","importe":25.37}
  ]}
$ejemplo$::jsonb);
grant select, insert on _prueba_f03 to authenticated;

-- Simula la subida de un PDF al bucket (como 20261021_conta_documentos_prueba.sql).
create function pg_temp.f03_pdf(p_cuenta uuid, p_entry uuid, p_sha text, p_bytes int) returns text language plpgsql security definer as $f$
declare r text := p_cuenta || '/' || p_entry || '/' || left(p_sha, 16) || '.pdf';
begin
  insert into storage.objects (bucket_id, name, metadata) values ('conta-documentos', r, jsonb_build_object('size', p_bytes, 'mimetype', 'application/pdf'));
  return r;
end $f$;
-- El asiento en líneas, para pegarlo.
create function pg_temp.f03_asiento(p_entry uuid) returns text language sql as $f$
  select e.number || ' · ' || e.status || ' · ' || e.concept || E'\n' || string_agg(
           format('    %s %-22s %10s %10s  %s', a.code, left(a.name, 22), case when l.debit <> 0 then to_char(l.debit, 'FM999990.00') else '' end,
                  case when l.credit <> 0 then to_char(l.credit, 'FM999990.00') else '' end, l.concept), E'\n' order by l.position)
    from public.journal_entry e join public.journal_line l on l.entry_id = e.id join public.company_account a on a.id = l.company_account_id
   where e.id = p_entry group by e.number, e.status, e.concept
$f$;
grant execute on function pg_temp.f03_pdf(uuid, uuid, text, int) to authenticated;
grant execute on function pg_temp.f03_asiento(uuid) to authenticated;
-- Los saldos de unos asientos, cuenta a cuenta (la vara de la regla 31, la misma a los dos lados).
create function pg_temp.f03_saldos(p_ids uuid[], p_sin text default null) returns text language sql as $f$
  select coalesce(string_agg(x.code || ' ' || to_char(x.neto, 'FM999990.00'), ' · ' order by x.code), '')
    from (select a.code, sum(l.debit - l.credit) as neto from public.journal_line l join public.company_account a on a.id = l.company_account_id
           where l.entry_id = any (p_ids) and a.code is distinct from p_sin group by a.code having sum(l.debit - l.credit) <> 0) x
$f$;
grant execute on function pg_temp.f03_saldos(uuid[], text) to authenticated;



-- El día validado con la 70000000 (antes de cualquier cuenta de canal), como el cliente.
update public.company set sector = 'hosteleria' where id = 'af030000-0000-4000-8000-000000000012';
select set_config('request.jwt.claims', json_build_object('sub', 'af030000-0000-4000-8000-000000000001', 'role', 'authenticated')::text, true);
set local role authenticated;

-- 1 · Sin cuentas por canal, la de siempre: se sube y se valida el 09/11 ---------------------------------
do $$
declare t constant uuid := 'af030000-0000-4000-8000-000000000012'; d9 uuid; p jsonb; r jsonb;
  v_entry uuid := 'af030000-0000-4000-8000-0000000000e2'; v_sha text := repeat('ef', 32);
begin
  perform public.conta_tpv_factura_guardar(t, '43000099', 'Prueba F03');
  d9 := (public.conta_tpv_dia_guardar(t, date '2026-11-09', 'revo', (select x.j from _prueba_f03 x where clave = 'ejemplo'), 'Prueba F03') ->> 'id')::uuid;
  insert into _prueba_f03 values ('d9', to_jsonb(d9));
  p := public.conta_tpv_dia_para_validar(d9);
  r := public.conta_tpv_dia_validar(d9, v_entry, (p ->> 'numero_previsto')::int, pg_temp.f03_pdf('af030000-0000-4000-8000-000000000010', v_entry, v_sha, 4321),
                                    'ResumenDeVentas_TPV_2026-11-09.pdf', v_sha, 4321, 'Prueba F03');
end $$;
reset role;
do $$
declare v text;
begin
  select string_agg(a.code || ' ' || l.credit || ' ' || l.concept, ' | ') into v
    from public.journal_line l join public.company_account a on a.id = l.company_account_id
   where l.entry_id = 'af030000-0000-4000-8000-0000000000e2' and a.code like '7%';
  if v is distinct from '70000000 999.99 Ventas del día · TPV Revo' then raise exception 'PRUEBA F03 · 1: las ventas sin cuentas de canal: %', v; end if;
  raise notice '1 OK: sin cuentas por canal, una línea: %.', v;
end $$;
set local role authenticated;

-- 2 · El ejemplo con la cuenta de Glovo que se está eligiendo: parte las ventas, no guarda nada ----------
do $$
declare t constant uuid := 'af030000-0000-4000-8000-000000000012'; d9 uuid := (select (j #>> '{}')::uuid from _prueba_f03 where clave = 'd9'); e jsonb; v text;
begin
  e := public.conta_tpv_dia_ejemplo(d9,
         jsonb_build_array(jsonb_build_object('que', 'ventas', 'canal', 'Glovo', 'cuenta_id', (select id from public.company_account where company_id = t and code = '70500002'))), null);
  select string_agg((l ->> 'cuenta') || ' ' || (l ->> 'haber'), ' | ' order by l ->> 'cuenta') into v
    from jsonb_array_elements(e -> 'factura' -> 'lineas') l where l ->> 'cuenta' like '7%';
  if v is distinct from '70000000 727.27 | 70500002 272.72' then raise exception 'PRUEBA F03 · 2: el ejemplo: %', v; end if;
  if exists (select 1 from public.conta_tpv_canal_cuenta where company_id = t) then raise exception 'PRUEBA F03 · 2: el ejemplo ha guardado algo.'; end if;
  raise notice '2 OK: el ejemplo, %; sin guardar nada.', v;
end $$;

-- 3 · Guardar las cuentas de canal, como el cliente ------------------------------------------------------
do $$
declare t constant uuid := 'af030000-0000-4000-8000-000000000012'; r jsonb; c jsonb; v text;
begin
  begin
    perform public.conta_tpv_canales_guardar(t, jsonb_build_array(jsonb_build_object('canal', 'Glovo', 'cuenta_id', (select id from public.company_account where company_id = t and code = '57200001'))), 'Prueba F03');
    raise exception 'PRUEBA F03 · 3: ha dejado llevar las ventas a una cuenta que no es de ventas.';
  exception when sqlstate '22023' then null;
  end;
  r := public.conta_tpv_canales_guardar(t, (select jsonb_agg(jsonb_build_object('canal', v.canal, 'cuenta_id', a.id))
         from (values ('local', '70500000'), ('Glovo', '70500002'), ('UberEats', '70500003')) v(canal, code) join public.company_account a on a.company_id = t and a.code = v.code), 'Prueba F03');
  c := public.conta_tpv_canales(t, date '2026-11-01');
  select string_agg((x ->> 'canal') || ' ' || (x ->> 'cuenta') || ' ' || (x ->> 'en_mes'), ' | ') into v from jsonb_array_elements(c -> 'canales') x;
  if v is distinct from 'local 70500000 545.44 | Glovo 70500002 272.72 | UberEats 70500003 181.83' or c -> 'por_defecto' ->> 'cuenta' <> '70000000' then
    raise exception 'PRUEBA F03 · 3: lo que lee conta_tpv_canales: % · %', v, c -> 'por_defecto';
  end if;
  raise notice '3 OK: %; lee %.', r ->> 'texto', v;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

-- 4 · Rehacer el 09/11 (solo desde una tanda: como dueño) ---------------------------------------------------
do $$
declare t constant uuid := 'af030000-0000-4000-8000-000000000012'; e constant uuid := 'af030000-0000-4000-8000-0000000000e2';
  r jsonb; v text; v_resto_antes text; v_resto text;
begin
  select string_agg(a.code || ' ' || l.debit || ' ' || l.credit, ' | ' order by a.code) into v_resto_antes
    from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = e and a.code not like '7%';
  r := public._conta_tpv_ventas_canal_rehacer(t, date '2026-11-01', date '2026-11-30', 'Prueba F03', 'Prueba F03');
  if (r ->> 'asientos')::int <> 1 or (r ->> 'lineas')::int <> 3 then raise exception 'PRUEBA F03 · 4: lo rehecho: %', r; end if;
  select string_agg(a.code || ' ' || l.credit || ' ' || l.concept, ' | ' order by a.code) into v
    from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = e and a.code like '7%';
  if v is distinct from '70500000 545.44 Ventas del día · en el local · TPV Revo | 70500002 272.72 Ventas del día · Glovo · TPV Revo | 70500003 181.83 Ventas del día · UberEats · TPV Revo' then
    raise exception 'PRUEBA F03 · 4: las ventas rehechas: %', v;
  end if;
  select string_agg(a.code || ' ' || l.debit || ' ' || l.credit, ' | ' order by a.code) into v_resto
    from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = e and a.code not like '7%';
  if v_resto is distinct from v_resto_antes then raise exception 'PRUEBA F03 · 4: el resto ha cambiado: % → %', v_resto_antes, v_resto; end if;
  if public._conta_cadena_rota(t) <> 0 then raise exception 'PRUEBA F03 · 4: la cadena de huellas no cuadra.'; end if;
  if (select status from public.journal_entry where id = e) <> 'validado'
     or (select jsonb_array_length(lineas_antes) from public.conta_tpv_ventas_rehecha where entry_id = e) <> 1
     or (select jsonb_array_length(cadena_antes) from public.conta_tpv_ventas_rehecha where entry_id = e) < 1 then
    raise exception 'PRUEBA F03 · 4: el respaldo o el estado.';
  end if;
  r := public._conta_tpv_ventas_canal_rehacer(t, date '2026-11-01', date '2026-11-30', 'Prueba F03', 'Prueba F03');
  if (r ->> 'asientos')::int <> 0 then raise exception 'PRUEBA F03 · 4: la segunda vez ha cambiado algo: %', r; end if;
  raise notice '4 OK: %; el resto igual, la cadena íntegra, con su respaldo; la segunda vez, nada.', v;
end $$;

-- 5 · Si el resto ya no es el que propone la base, no se toca -------------------------------------------------
do $$
declare t constant uuid := 'af030000-0000-4000-8000-000000000012'; x constant uuid := 'af030000-0000-4000-8000-000000000010';
begin
  delete from public.conta_tpv_canal_cuenta where company_id = t and canal = 'UberEats';   -- otra vez a la 700: cambiaría
  update public.conta_tpv_factura_cuenta set company_account_id = (select id from public.company_account where company_id = t and code = '43000003') where company_id = t;
  begin
    perform public._conta_tpv_ventas_canal_rehacer(t, date '2026-11-01', date '2026-11-30', 'Prueba F03', 'Prueba F03');
    raise exception 'PRUEBA F03 · 5: ha rehecho un día cuya factura ya no es la que propone la base.';
  exception when sqlstate '23514' then
    raise notice '5 OK: no se toca: %', sqlerrm;
  end;
  update public.conta_tpv_factura_cuenta set company_account_id = (select id from public.company_account where company_id = t and code = '43000099') where company_id = t;
end $$;

-- 6 · La 0101 en staging no hace nada --------------------------------------------------------------------
\i supabase/migrations/20261214T0101_f03_frango_ventas_por_canal.sql

-- 7 · La vuelta atrás ---------------------------------------------------------------------------------
--   La de la 0101 solo toca FRANGO (aquí no hace nada); la de la 0100 no quita nada mientras haya rehechos.
\i supabase/vuelta-atras/20261214T0101_f03_frango_ventas_por_canal.down.sql
do $$ begin
  if (select count(*) from public.conta_tpv_ventas_rehecha) <> 1 then raise exception 'PRUEBA F03 · 7: la vuelta atrás de la 0101 ha tocado lo que no es de FRANGO.'; end if;
  begin
    -- La misma comprobación con la que empieza la vuelta atrás de la 0100.
    if exists (select 1 from public.conta_tpv_ventas_rehecha) then raise exception 'quedan rehechos' using errcode = 'RR703'; end if;
  exception when sqlstate 'RR703' then null;
  end;
  delete from public.conta_tpv_ventas_rehecha;   -- solo en la prueba: el día inventado se queda con sus 705
end $$;
\i supabase/vuelta-atras/20261214T0100_f03_ventas_por_canal.down.sql
do $$
declare v text;
begin
  if to_regclass('public.conta_tpv_canal_cuenta') is not null or to_regclass('public.conta_tpv_ventas_rehecha') is not null
     or to_regprocedure('public.conta_tpv_canales(uuid,date)') is not null or to_regprocedure('public._conta_tpv_ventas_canal_rehacer(uuid,date,date,text,text)') is not null
     or position('F03' in pg_get_functiondef('public.conta_tpv_dia_ejemplo(uuid,jsonb,uuid)'::regprocedure)) > 0
     or position('F03' in pg_get_functiondef('public._conta_tpv_propuesta(uuid)'::regprocedure)) > 0 then
    raise exception 'PRUEBA F03 · 7: la vuelta atrás de la 0100 no lo deja como estaba.';
  end if;
  select string_agg((l ->> 'cuenta') || ' ' || (l ->> 'haber'), ' | ') into v
    from jsonb_array_elements(public._conta_tpv_propuesta((select (j #>> '{}')::uuid from _prueba_f03 where clave = 'd9')) -> 'lineas') l where l ->> 'cuenta' like '7%';
  if v is distinct from '70000000 999.99' then raise exception 'PRUEBA F03 · 7: la propuesta después de la vuelta atrás: %', v; end if;
  raise notice '7 OK: la vuelta atrás lo deja como estaba (la propuesta, otra vez a la 70000000).';
end $$;

rollback;
