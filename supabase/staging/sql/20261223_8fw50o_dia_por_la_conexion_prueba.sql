-- supabase/staging/sql/20261223_8fw50o_dia_por_la_conexion_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261223T2100_8fw50o_dia_por_la_conexion (R16b), que el ensayo de staging pone delante en la misma
-- sesión. Todo en una transacción con ROLLBACK: staging no cambia. Todo inventado.
--
-- Monta lo mismo que la prueba del R16 (la empresa T sube el día del ejemplo INVENTADO de Revo, con dos series, dos facturas con
-- NIF y una devolución), con una cuenta de ventas para Glovo y otra para Uber Eats, y comprueba:
--   1. Lo que crea, los permisos, y que las once funciones llevan lo suyo.
--   2. El día, contabilizado.
--   3. conta_erp10_dias_tpv_ventas: lo que vende cada factura por cuenta suma lo de su fila del libro y lo del asiento.
--   4. conta_erp10_por_salir: un día con más de cuatro cuentas de ventas y una recibida con tres de gasto dejan de estar parados.
--   4b. Un día atrasado, desde el mes siguiente: con su mismo libro, ventas y clientes (sin él saldría como una sola factura).
--   5. Un envío a medias, con una factura ya en ERP10: el día sale como «a medias», no se borra, no se anula, no va en el Excel, y su
--      factura no se vuelve a traer.
--   6. Con el día entero en ERP10, los cambios de ERP10 no lo comparan y el cuadre da la clave de todas sus facturas.
--   7. La vuelta atrás.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA R16b: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '180s';

-- 0 · La cuenta, su administrador y las tres empresas ------------------------------------
do $$
declare
  u constant uuid := 'ae16b000-0000-4000-8000-000000000001';
  x constant uuid := 'ae16b000-0000-4000-8000-000000000010';
  f constant uuid := 'ae16b000-0000-4000-8000-000000000011';
  t constant uuid := 'ae16b000-0000-4000-8000-000000000012';
  d constant uuid := 'ae16b000-0000-4000-8000-000000000013';
  lf constant uuid := 'ae16b000-0000-4000-8000-000000000021';
  lt constant uuid := 'ae16b000-0000-4000-8000-000000000022';
  ch constant uuid := 'ae16b000-0000-4000-8000-000000000031';
  pg constant uuid := 'ae16b000-0000-4000-8000-000000000041';
  e uuid; c uuid;
  r10 uuid := (select id from public.tax_rate where code = 'iva_reducido' and is_system and valid_to is null limit 1);
  r21 uuid := (select id from public.tax_rate where code = 'iva_general' and is_system and valid_to is null limit 1);
begin
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  values ('00000000-0000-0000-0000-000000000000', u, 'authenticated', 'authenticated', 'tpv@r16b-prueba.test',
    extensions.crypt(gen_random_uuid()::text, extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');
  insert into public.accounts (id, name, slug, status, business_type, product_brand) values (x, 'Prueba R16b', 'r16b-prueba', 'active', 'otra_actividad', 'contabilidad');
  insert into public.user_profiles (user_id, account_id, role, active, display_name, terms_accepted_at, welcome_completed_at)
  values (u, x, 'admin', true, 'Prueba R16b', now(), now());
  insert into public.company (id, account_id, legal_name, tax_id, setup_step) values
    (f, x, 'Prueba R16b Folvy, S.L.', 'A00000000', 'nombre'), (t, x, 'Prueba R16b TPV, S.L.', 'B00000000', 'nombre'), (d, x, 'Prueba R16b Diez, S.L.', 'E00000000', 'nombre');
  insert into public.locations (id, account_id, name) values (lf, x, 'Local de prueba F'), (lt, x, 'Local de prueba T');
  insert into public.location_company (location_id, company_id, account_id) values (lf, f, x), (lt, t, x);
  foreach e in array array[f, t, d] loop
    insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on) values (x, e, '2026', date '2026-01-01', date '2026-12-31');
    insert into public.company_tax_profile (company_id, account_id, chart_kind, account_digits, sales_tax_rate_code) values (e, x, 'pymes', 8, 'iva_reducido');
    insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source) values
      (x, e, 'pymes', '70000000', '700', 'Ventas', 'template', 'serie'),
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
    select x, e, v.forma, v.canal, a.id, 'Prueba R16b'
      from (values ('Efectivo', null, '57000000'), ('Tarjeta', null, '57200001'), ('Deliverect', 'Glovo', '43000001'), ('Deliverect', 'UberEats', '43000002')) v(forma, canal, cuenta)
      join public.company_account a on a.company_id = e and a.code = v.cuenta;
  end loop;
  insert into public.conta_diez_envio_empresa (company_id, account_id, enviar) values (d, x, true);
  -- T, con la salida a ERP10 encendida desde el 01/11 (para el 6).
  insert into public.conta_erp10_salida_empresa (company_id, account_id, encendida, codigo_erp10, largo_subcuenta, desde) values (t, x, true, '001', 8, date '2026-11-01');
  -- F vende con Folvy: Glovo, con su 430 por la plataforma, y dos ventas cerradas del 09/11, una del 10/11 y otra del 11/11.
  insert into public.sales_channel (id, account_id, name, slug) values (ch, x, 'Glovo', 'glovo');
  insert into public.party (id, account_id, name) values (pg, x, 'Glovo (prueba R16b)');
  insert into public.party_role (account_id, party_id, role, channel_id) values (x, pg, 'platform', ch);
  insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
  select x, f, a.id, 'customer', pg::text, 'principal', 'manual' from public.company_account a where a.company_id = f and a.code = '43000001';
  insert into public.sale (account_id, location_id, channel_id, source, external_ref, sold_at, total, taxable_base, tax, status, platform_order_code) values
    (x, lf, ch, 'manual', 'r16b-prueba-1', timestamptz '2026-11-09 13:00:00+01', 22.00, 20.00, 2.00, 'closed', 'R07-1'),
    (x, lf, ch, 'manual', 'r16b-prueba-2', timestamptz '2026-11-09 14:00:00+01', 11.00, 10.00, 1.00, 'closed', 'R07-2'),
    (x, lf, ch, 'manual', 'r16b-prueba-3', timestamptz '2026-11-10 13:00:00+01', 33.00, 30.00, 3.00, 'closed', 'R07-3'),
    (x, lf, ch, 'manual', 'r16b-prueba-4', timestamptz '2026-11-11 13:00:00+01', 44.00, 40.00, 4.00, 'closed', 'R07-4');
end $$;

-- El día del ejemplo, como lo da el lector (R04).
create temp table _prueba_r16b (clave text primary key, j jsonb) on commit drop;
insert into _prueba_r16b values ('ejemplo', $ejemplo$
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
grant select, insert on _prueba_r16b to authenticated;

-- Simula la subida de un PDF al bucket (como 20261021_conta_documentos_prueba.sql).
create function pg_temp.r16b_pdf(p_cuenta uuid, p_entry uuid, p_sha text, p_bytes int) returns text language plpgsql security definer as $f$
declare r text := p_cuenta || '/' || p_entry || '/' || left(p_sha, 16) || '.pdf';
begin
  insert into storage.objects (bucket_id, name, metadata) values ('conta-documentos', r, jsonb_build_object('size', p_bytes, 'mimetype', 'application/pdf'));
  return r;
end $f$;
-- El asiento en líneas, para pegarlo.
create function pg_temp.r16b_asiento(p_entry uuid) returns text language sql as $f$
  select e.number || ' · ' || e.status || ' · ' || e.concept || E'\n' || string_agg(
           format('    %s %-22s %10s %10s  %s', a.code, left(a.name, 22), case when l.debit <> 0 then to_char(l.debit, 'FM999990.00') else '' end,
                  case when l.credit <> 0 then to_char(l.credit, 'FM999990.00') else '' end, l.concept), E'\n' order by l.position)
    from public.journal_entry e join public.journal_line l on l.entry_id = e.id join public.company_account a on a.id = l.company_account_id
   where e.id = p_entry group by e.number, e.status, e.concept
$f$;
grant execute on function pg_temp.r16b_pdf(uuid, uuid, text, int) to authenticated;
grant execute on function pg_temp.r16b_asiento(uuid) to authenticated;
-- Los saldos de unos asientos, cuenta a cuenta (la vara de la regla 31, la misma a los dos lados).
create function pg_temp.r16b_saldos(p_ids uuid[], p_sin text default null) returns text language sql as $f$
  select coalesce(string_agg(x.code || ' ' || to_char(x.neto, 'FM999990.00'), ' · ' order by x.code), '')
    from (select a.code, sum(l.debit - l.credit) as neto from public.journal_line l join public.company_account a on a.id = l.company_account_id
           where l.entry_id = any (p_ids) and a.code is distinct from p_sin group by a.code having sum(l.debit - l.credit) <> 0) x
$f$;
grant execute on function pg_temp.r16b_saldos(uuid[], text) to authenticated;


-- 1 · Lo que crea, y los permisos -----------------------------------------------------------------
do $$ declare n int; begin
  if to_regprocedure('public.conta_erp10_dias_tpv_ventas(uuid, date)') is null or to_regprocedure('public._conta_erp10_es_parte(uuid, text)') is null then
    raise exception 'PRUEBA R16b · 1: falta lo que crea la 2100.';
  end if;
  if has_function_privilege('anon', 'public.conta_erp10_dias_tpv_ventas(uuid, date)', 'execute') or has_function_privilege('authenticated', 'public._conta_erp10_es_parte(uuid, text)', 'execute')
     or not has_function_privilege('authenticated', 'public.conta_erp10_dias_tpv_ventas(uuid, date)', 'execute') then raise exception 'PRUEBA R16b · 1: los permisos no son los esperados.'; end if;
  select count(*) into n from pg_proc where pronamespace = 'public'::regnamespace and prosrc like '%R16b%'
    and proname in ('conta_erp10_por_salir', '_conta_traer_lo_nuevo_conocidos', '_conta_traer_lo_nuevo', '_conta_erp10_traida_sola_esta', 'conta_erp10_cambios_comparar', 'conta_erp10_cuadre_sociedad_asientos', 'conta_asiento_por_que_no_borrar',
                    'journal_entry_anular', 'conta_erp10_lote_apuntar', 'conta_erp10_dias_tpv_libro', 'conta_erp10_clientes_tpv');
  if n <> 11 then raise exception 'PRUEBA R16b · 1: cambian % de las once funciones.', n; end if;
  raise notice '1 OK: lo que crea, los permisos y las once funciones.';
end $$;
update public.company set sector = 'hosteleria' where id = 'ae16b000-0000-4000-8000-000000000012';
-- Una cuenta de ventas para cada canal.
insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source)
select 'ae16b000-0000-4000-8000-000000000010', 'ae16b000-0000-4000-8000-000000000012', 'pymes', v.code, '705', v.name, 'own', 'manual'
  from (values ('70500002', 'Ventas Glovo'), ('70500003', 'Ventas Uber Eats')) v(code, name);
insert into public.conta_tpv_canal_cuenta (account_id, company_id, canal, company_account_id, created_by_name)
select a.account_id, a.company_id, v.canal, a.id, 'Prueba R16b'
  from (values ('Glovo', '70500002'), ('UberEats', '70500003')) v(canal, cuenta)   -- lo demás, sin cuenta: a la 700 de la hoja
  join public.company_account a on a.company_id = 'ae16b000-0000-4000-8000-000000000012' and a.code = v.cuenta;

select set_config('request.jwt.claims', json_build_object('sub', 'ae16b000-0000-4000-8000-000000000001', 'role', 'authenticated')::text, true);
set local role authenticated;

-- 2 · Un día con dos series, dos facturas con NIF y una devolución, contabilizado ------------------------------
do $$
declare
  t constant uuid := 'ae16b000-0000-4000-8000-000000000012';
  v_entry constant uuid := 'ae16b000-0000-4000-8000-0000000000e2'; v_sha text := repeat('cd', 32);
  j jsonb; d9 uuid; p jsonb; n int;
begin
  perform public.conta_tpv_factura_guardar(t, '43000099', 'Prueba R16b');
  j := (select x.j from _prueba_r16b x where clave = 'ejemplo');
  j := jsonb_set(j, '{documentos}', (select jsonb_agg(case when (e ->> 'numero')::int > 5030 then jsonb_set(e, '{contador}', '"Barra"') else e end)
                                       from jsonb_array_elements(j -> 'documentos') e));
  d9 := (public.conta_tpv_dia_guardar(t, date '2026-11-09', 'revo', j, 'Prueba R16b') ->> 'id')::uuid;
  p := public.conta_tpv_dia_para_validar(d9);
  perform public.conta_tpv_dia_validar(d9, v_entry, (p ->> 'numero_previsto')::int, pg_temp.r16b_pdf('ae16b000-0000-4000-8000-000000000010', v_entry, v_sha, 4321),
                                       'ResumenDeVentas_TPV_2026-11-09.pdf', v_sha, 4321, 'Prueba R16b');
  select count(*) into n from public.vat_book_entry where entry_id = v_entry and book = 'issued' and voided_at is null;
  if n <> 5 then raise exception 'PRUEBA R16b · 2: el libro del día no está repartido (% filas).', n; end if;
  raise notice '2 OK: el 09/11 contabilizado, con su libro en 5 filas (dos series, dos F1 y una R5).';
end $$;


-- 3 · Cuánto vende cada factura en cada cuenta -----------------------------------------------------------------
do $$
declare
  t constant uuid := 'ae16b000-0000-4000-8000-000000000012'; v_entry constant uuid := 'ae16b000-0000-4000-8000-0000000000e2';
  r jsonb; f jsonb; v_mal text;
begin
  r := public.conta_erp10_dias_tpv_ventas(t, date '2026-11-01');
  f := r -> 'dias' -> v_entry::text;
  -- Cada factura del libro, con la suma de sus ventas (las sueltas, por su número; los tickets de una serie, juntos).
  select string_agg(format('%s %s: %s y %s', l.invoice_type, l.number, l.base, v.base), ' | ') into v_mal
    from (select invoice_type, series, number, sum(tax_base) as base from public.vat_book_entry where entry_id = v_entry and book = 'issued' and voided_at is null group by 1, 2, 3) l
    left join lateral (select sum((x ->> 'base')::numeric) as base from jsonb_array_elements(f) x
                        where x ->> 'serie' = l.series and case when l.invoice_type = 'F1' or l.invoice_type like 'R%' then x ->> 'numero' = l.number else x ->> 'numero' is null end) v on true
   where v.base is distinct from l.base;
  if v_mal is not null then raise exception 'PRUEBA R16b · 3: no suman lo de su fila del libro: %', v_mal; end if;
  -- Y cada cuenta, lo del asiento del día.
  select string_agg(format('%s: %s y %s', coalesce(a.code, b.code), a.neto, b.base), ' | ') into v_mal
    from (select ca.code, sum(l.credit - l.debit) as neto from public.journal_line l join public.company_account ca on ca.id = l.company_account_id
           where l.entry_id = v_entry and ca.code like '7%' group by 1) a
    full join (select x ->> 'cuenta' as code, sum((x ->> 'base')::numeric) as base from jsonb_array_elements(f) x group by 1) b on b.code = a.code
   where a.neto is distinct from b.base;
  if v_mal is not null then raise exception 'PRUEBA R16b · 3: no dan las cuentas de ventas del asiento: %', v_mal; end if;
  if (select count(distinct x ->> 'cuenta') from jsonb_array_elements(f) x) <> 3 then raise exception 'PRUEBA R16b · 3: no son las tres cuentas de los canales: %', f; end if;
  if (select string_agg(x ->> 'tipo' || ' ' || (x ->> 'numero') || ' ' || (x ->> 'cuenta') || ' ' || (x ->> 'base'), ' | ' order by x ->> 'numero') from jsonb_array_elements(f) x where x ->> 'numero' is not null)
     <> 'F1 5007 70000000 36.44 | F1 5020 70000000 15.57 | R5 5047 70500002 -10.00' then raise exception 'PRUEBA R16b · 3: las sueltas: %', f; end if;
  if r -> 'aMedias' <> '[]'::jsonb then raise exception 'PRUEBA R16b · 3: no hay ningún día a medias: %', r -> 'aMedias'; end if;
  raise notice '3 OK: cada factura del libro y cada cuenta del asiento dan lo mismo; la F1 5007 y la 5020, del local; la devolución 5047, de Glovo.';
end $$;

reset role;
select set_config('request.jwt.claims', '', true);

-- 4 · Lo que deja de estar parado --------------------------------------------------------------------------------
-- El mismo día, con sus ventas repartidas en cinco cuentas; y una recibida con tres de gasto, con su libro.
do $$
declare
  x constant uuid := 'ae16b000-0000-4000-8000-000000000010'; t constant uuid := 'ae16b000-0000-4000-8000-000000000012';
  v_dia constant uuid := 'ae16b000-0000-4000-8000-0000000000e2'; v_rec constant uuid := 'ae16b000-0000-4000-8000-0000000000e3'; v_emi constant uuid := 'ae16b000-0000-4000-8000-0000000000e4';
  r jsonb;
begin
  r := public.conta_erp10_por_salir(t, date '2026-11-01');
  raise notice '4 · por salir: %', (select string_agg(format('%s %s cuentas=%s sale=%s %s', p ->> 'origen', p ->> 'clase', p ->> 'cuentas_base', p ->> 'sale', p ->> 'avisos'), E'\n     ') from jsonb_array_elements(r -> 'partidas') p);
  if (select (p ->> 'sale')::boolean from jsonb_array_elements(r -> 'partidas') p where p ->> 'entry_id' = v_dia::text) is not true then raise exception 'PRUEBA R16b · 4: el día no sale.'; end if;
end $$;
-- Las dos condiciones, en el cuerpo de la función: la de las recibidas ya no está, y la de las emitidas no mira los días del TPV.
do $$
declare v text := (select prosrc from pg_proc where oid = 'public.conta_erp10_por_salir(uuid,date)'::regprocedure);
begin
  if v like '%reparte el gasto en%' then raise exception 'PRUEBA R16b · 4: una recibida con más de dos cuentas sigue parada.'; end if;
  if v not like '%not lb.rec and b.source_type <> ''sales_day'' and li.cuentas_base > 4%' then raise exception 'PRUEBA R16b · 4: un día con más de cuatro cuentas sigue parado.'; end if;
  if v not like '%Esta factura reparte el ingreso en %' then raise exception 'PRUEBA R16b · 4: se ha perdido el tope de las emitidas.'; end if;
  raise notice '4 OK: el día sale, y los topes del Excel no paran ni las recibidas ni los días (las emitidas, igual que antes).';
end $$;

-- 4b · Un día atrasado, visto desde el mes siguiente: sale con su libro, sus ventas y sus clientes, igual que en el suyo ---------------------------
select set_config('request.jwt.claims', json_build_object('sub', 'ae16b000-0000-4000-8000-000000000001', 'role', 'authenticated')::text, true);
do $$
declare
  t constant uuid := 'ae16b000-0000-4000-8000-000000000012'; k constant text := 'ae16b000-0000-4000-8000-0000000000e2'; a jsonb; b jsonb; f text;
begin
  if not exists (select 1 from jsonb_array_elements(public.conta_erp10_por_salir(t, date '2026-12-01') -> 'partidas') p where p ->> 'entry_id' = k and (p ->> 'de_otro_mes')::boolean) then
    raise exception 'PRUEBA R16b · 4b: el día de noviembre no sale en diciembre, y la prueba no prueba nada.';
  end if;
  foreach f in array array['conta_erp10_dias_tpv_libro', 'conta_erp10_dias_tpv_ventas'] loop
    execute format('select public.%I($1, $2) -> ''dias'' -> $3', f) into a using t, date '2026-11-01', k;
    execute format('select public.%I($1, $2) -> ''dias'' -> $3', f) into b using t, date '2026-12-01', k;
    if a is null or b is distinct from a then raise exception 'PRUEBA R16b · 4b: %, desde el mes siguiente: % y no %', f, b, a; end if;
  end loop;
  if jsonb_array_length(public.conta_erp10_clientes_tpv(t, date '2026-12-01')) <> jsonb_array_length(public.conta_erp10_clientes_tpv(t, date '2026-11-01')) then
    raise exception 'PRUEBA R16b · 4b: desde el mes siguiente no da los mismos clientes.';
  end if;
  if public.conta_erp10_dias_tpv_libro(t, date '2026-10-01') -> 'dias' ? k then raise exception 'PRUEBA R16b · 4b: un mes no trae los días de después.'; end if;
  -- Los tickets de cada serie: los del libro.
  a := public.conta_erp10_dias_tpv_ventas(t, date '2026-11-01') -> 'tickets' -> k;
  if a is null or exists (select 1 from public.vat_book_entry v where v.entry_id = k::uuid and v.invoice_type = 'F4' and v.voided_at is null
                           and not exists (select 1 from jsonb_array_elements(a) x where x ->> 'serie' = v.series and (x ->> 'tickets')::int >= v.documents_count)) then
    raise exception 'PRUEBA R16b · 4b: los tickets de cada serie no son los del libro: %', a;
  end if;
  raise notice '4b OK: un día atrasado llega con su libro y sus ventas; tickets por serie: %', a;
end $$;
select set_config('request.jwt.claims', '', true);

-- 5 · A medias -----------------------------------------------------------------------------------------------------
insert into public.conta_erp10_envio (account_id, company_id, entry_id, clase, estado, dia, partes)
values ('ae16b000-0000-4000-8000-000000000010', 'ae16b000-0000-4000-8000-000000000012', 'ae16b000-0000-4000-8000-0000000000e2', 'emitida', 'no_pudo', true,
        '[{"clase":"serie","numero":"5001-5030","pedida_en":"2026-11-20T10:00:00Z","ejercicio":"2026","serie":"1","documento":901},{"clase":"nif","numero":"5007","pedida_en":"2026-11-20T10:00:05Z"}]');
do $$
declare t constant uuid := 'ae16b000-0000-4000-8000-000000000012'; v_dia constant uuid := 'ae16b000-0000-4000-8000-0000000000e2'; j jsonb;
begin
  j := public.conta_erp10_dias_tpv_ventas(t, date '2026-11-01') -> 'aMedias';
  if j <> jsonb_build_array(v_dia) then raise exception 'PRUEBA R16b · 5: el día a medias no se dice: %', j; end if;
  if not public._conta_erp10_es_parte(t, '2026|1|901') or public._conta_erp10_es_parte(t, '2026|1|902') or public._conta_erp10_es_parte(t, '2025|1|901')
     or public._conta_erp10_es_parte('ae16b000-0000-4000-8000-000000000013', '2026|1|901') then raise exception 'PRUEBA R16b · 5: no reconoce bien las facturas del día.'; end if;
  if not public._conta_erp10_traida_sola_esta(t, '2026|1|901') or public._conta_erp10_traida_sola_esta(t, '2026|1|902') then raise exception 'PRUEBA R16b · 5: la traída sola no la reconoce.'; end if;
  j := public._conta_traer_lo_nuevo_conocidos(t, date '2026-11-01', date '2026-11-30') -> 'de_sumied';
  if j <> '["2026|1|901"]'::jsonb then raise exception 'PRUEBA R16b · 5: «traer lo nuevo» no la conoce: %', j; end if;
  raise notice '5 OK: a medias, y la 1/901 no se vuelve a traer de ERP10.';
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'ae16b000-0000-4000-8000-000000000001', 'role', 'authenticated')::text, true);
do $$ declare v text := public.conta_asiento_por_que_no_borrar('ae16b000-0000-4000-8000-0000000000e2'); begin
  if v is null or v not like 'Este día de ventas se ha empezado a pasar a ERP10%' then raise exception 'PRUEBA R16b · 5: deja borrar un día a medias: %', v; end if;
  raise notice '5 OK: un día a medias no se borra: «%»', v;
end $$;
do $$ begin
  perform public.journal_entry_anular('ae16b000-0000-4000-8000-0000000000e2', 'Prueba');
  raise exception 'PRUEBA R16b · 5: deja anular un día con facturas en ERP10.';
exception when check_violation then
  if sqlerrm not like 'Este día de ventas se ha empezado a pasar a ERP10%' then raise; end if;
  raise notice '5 OK: tampoco se anula: «%»', sqlerrm;
end $$;
do $$ begin
  perform public.conta_erp10_lote_apuntar('ae16b000-0000-4000-8000-000000000012', date '2026-11-01', '[{"nombre":"x","huella":"x","filas":1}]',
    '[{"entry_id":"ae16b000-0000-4000-8000-0000000000e2","clase":"emitida","huella":"x"}]');
  raise exception 'PRUEBA R16b · 5: deja apuntar en el Excel un día a medias por la conexión.';
exception when unique_violation then
  if sqlerrm not like 'El día de ventas % se está pasando a ERP10 por la conexión%' then raise; end if;
  raise notice '5 OK: y no va en el Excel: «%»', sqlerrm;
end $$;
select set_config('request.jwt.claims', '', true);

-- 6 · Entero -------------------------------------------------------------------------------------------------------
update public.conta_erp10_envio set estado = 'en_erp10', erp10_ejercicio = '2026', erp10_serie = '1', erp10_documento = 901, cambiado_en = now() - interval '2 hours',
       partes = jsonb_set(partes, '{1}', partes -> 1 || '{"ejercicio":"2026","serie":"1","documento":902}')
 where entry_id = 'ae16b000-0000-4000-8000-0000000000e2';
do $$
declare t constant uuid := 'ae16b000-0000-4000-8000-000000000012'; j jsonb;
begin
  j := (select x -> 'claves' from jsonb_array_elements(public.conta_erp10_cuadre_sociedad_asientos(t, date '2026-11-01', date '2026-11-30')) x where x ->> 'id' = 'ae16b000-0000-4000-8000-0000000000e2');
  if j <> '["2026|1|901", "2026|1|902"]'::jsonb then raise exception 'PRUEBA R16b · 6: las claves del día en el cuadre: %', j; end if;
  -- Dentro, pero sin apuntar (su cobro no ha entrado): ni en el Excel ni apuntado.
  if public.conta_erp10_dias_tpv_ventas(t, date '2026-11-01') -> 'aMedias' <> '["ae16b000-0000-4000-8000-0000000000e2"]'::jsonb then raise exception 'PRUEBA R16b · 6: con el cobro sin entrar, el día iría en el Excel.'; end if;
  begin
    perform public.conta_erp10_lote_apuntar(t, date '2026-11-01', '[{"nombre":"x","huella":"x","filas":1}]', '[{"entry_id":"ae16b000-0000-4000-8000-0000000000e2","clase":"emitida","huella":"x"}]');
    raise exception 'PRUEBA R16b · 6: apunta un día cuyo cobro no ha entrado.';
  exception when unique_violation then
    if sqlerrm not like 'El día de ventas % se está pasando a ERP10 por la conexión%' then raise; end if;
  end;
  -- Con el cobro dentro, se apunta.
  insert into public.conta_erp10_envio (account_id, company_id, entry_id, clase, estado, dia, erp10_ejercicio, erp10_serie, erp10_documento)
  select k.account_id, k.company_id, k.cobro_entry_id, 'asiento', 'en_erp10', true, '2026', '1', 903 from public.conta_dia_cobro k where k.factura_entry_id = 'ae16b000-0000-4000-8000-0000000000e2';
  if not found then raise exception 'PRUEBA R16b · 6: el día no tiene su cobro.'; end if;
  begin
    perform public.conta_erp10_lote_apuntar(t, date '2026-11-01', '[{"nombre":"x","huella":"x","filas":1}]', '[{"entry_id":"ae16b000-0000-4000-8000-0000000000e2","clase":"emitida","huella":"x"}]');
    raise exception 'apuntado' using errcode = 'P0099';
  exception when sqlstate 'P0099' then null;
  end;
  raise notice '6 OK: el cuadre da las dos facturas del día, sin repetir la primera.';
end $$;
create temp table _r16b_cambios on commit drop as
  select public.conta_erp10_cambios_comparar('ae16b000-0000-4000-8000-000000000012', date '2026-11-01', date '2026-11-30',
    '[{"clave":"2026|1|901","fecha":"2026-11-09","numero":"1/901","lineas":[{"c":"43000099","d":"100","h":"0","t":"x"},{"c":"70000000","d":"0","h":"100","t":"x"}]},
      {"clave":"2026|1|902","fecha":"2026-11-09","numero":"1/902","lineas":[{"c":"43000099","d":"100","h":"0","t":"x"},{"c":"70000000","d":"0","h":"100","t":"x"}]}]'::jsonb) as j;
do $$ declare n int := (select count(*) from public.conta_erp10_cambio where company_id = 'ae16b000-0000-4000-8000-000000000012'); begin
  if n <> 0 then raise exception 'PRUEBA R16b · 6: los cambios de ERP10 dan % diferencias con un día repartido.', n; end if;
  raise notice '6 OK: los cambios de ERP10 no toman las facturas del día por cambiadas, borradas ni nuevas (%).', (select j from _r16b_cambios);
end $$;

-- 7 · La vuelta atrás ----------------------------------------------------------------------------------------------
\i supabase/vuelta-atras/20261223T2100_8fw50o_dia_por_la_conexion.down.sql
do $$ begin
  if to_regprocedure('public.conta_erp10_dias_tpv_ventas(uuid, date)') is not null or to_regprocedure('public._conta_erp10_es_parte(uuid, text)') is not null
     or exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and prosrc like '%R16b%') then
    raise exception 'PRUEBA R16b · 7: la vuelta atrás deja algo.';
  end if;
  raise notice '7 OK: la vuelta atrás deja las once funciones como estaban y quita las dos nuevas.';
end $$;

rollback;
