-- supabase/staging/sql/20261202_a05_cobros_de_antes_prueba.sql
--
-- SOLO STAGING. Prueba del A05 (20261202T1325, 20261202T1330 y 20261202T1340), que el ensayo
-- de staging pone delante en la misma sesión (la 1325 y la 1330; la 1340 no hace nada en staging: la aplica aquí sobre una autónoma
-- inventada). Todo en una transacción con ROLLBACK: staging no cambia. Nombra lo que cambia: public.conta_qbo_relacion_del_mes y
-- public.conta_factura_correccion_guardar.
-- En una empresa NUEVA de la cuenta A («Prueba A05»), con todo INVENTADO (T11), en noviembre de 2026:
--   · PMA05-A: 53,00 € del 27/10 en la remesa del 06/11, sin factura → se factura en noviembre.
--   · PMA05-B: 60,50 € del 20/10 en la remesa del 06/11, con factura de Cegid de su cliente (5001) de 60,50 € del 31/10 → no.
--   · PMA05-C: 53,00 € del 25/10 en una remesa de octubre → no.
--   · PMA05-D: 53,00 € del 26/10 en la remesa del 06/11, mandado ya en octubre → no.
--   · PMA05-E: 53,00 € del 26/10 en la remesa del 06/11, mandado en noviembre → sí (es de noviembre).
--   · PMA05-N: 21,20 € del 04/11 → de noviembre, como siempre.
-- Como el administrador a1. Los caminos:
--   1. _conta_gc_cobros_de_antes y conta_gc_cobros_de_antes dan A y E. Otra cuenta, no.
--   2. La relación del mes: A, E y N en sus cobros (A pendiente con su porqué; E en su factura nueva); ni B, ni C, ni D.
--   3. «Añadir un texto» en lugar del nombre: se guarda con su marca; la marca sin texto, no; sin marca, como antes.
--   4. Los datos de la autónoma (la 1340) sobre una autónoma inventada con los ids de producción: la ficha, la corrección y
--      la ficha del cobro de 53,00 € del 04/11 atada al 1508 (su NIF no se toca); y su vuelta atrás lo deja como estaba.
--   5. La vuelta atrás de la 1330: las dos funciones como estaban, sin las nuevas.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA A05: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public._conta_gc_cobros_de_antes(uuid,date)') is null then raise exception 'PRUEBA A05 · 0: falta la 20261202T1325 delante.'; end if;
  if exists (select 1 from public.company where id in ('dc43e21d-2992-4eb3-a378-c867f86d6644', '58e574ec-012a-4483-9f5b-3501cc023ba4')) then
    raise exception 'PRUEBA A05 · 0: en esta base ya existe la empresa de la autónoma o la de QBO: la prueba no las pisa.';
  end if;
end $$;
set local statement_timeout = '120s';
create temp table _a05 (k text primary key, v text) on commit drop;
grant all on _a05 to authenticated;

-- Preparar (como postgres) ---------------------------------------------------------------------------------------------------
do $$
declare
  v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid; v_p uuid; x record;
begin
  insert into public.company (account_id, legal_name, trade_name, tax_id) values (v_acc, 'Prueba A05, S.L.', 'Prueba A05', 'B00000250') returning id into v_e;
  insert into _a05 values ('empresa', v_e::text);
  insert into public.party (account_id, name, tax_id) values (v_acc, 'Cliente A05', 'B02505001') returning id into v_p;
  insert into public.conta_gc_cliente (company_id, gc_id, account_id, nombre, party_id) values (v_e, 'CLA05', v_acc, 'Cliente GoCardless A05', v_p);
  insert into public.conta_gc_mandato (company_id, gc_id, account_id, gc_cliente_id, estado) values (v_e, 'MDA05', v_acc, 'CLA05', 'active');
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente, gc_cliente_id) values (v_e, v_p, v_acc, 5001, 'CLA05');
  insert into public.conta_gc_payout (company_id, gc_id, account_id, estado, llegada, importe) values
    (v_e, 'POA05-NOV', v_acc, 'paid', date '2026-11-06', 219.50), (v_e, 'POA05-OCT', v_acc, 'paid', date '2026-10-30', 53.00);
  for x in select * from (values ('PMA05-A', date '2026-10-27', 53.00, 'POA05-NOV'), ('PMA05-B', date '2026-10-20', 60.50, 'POA05-NOV'),
      ('PMA05-C', date '2026-10-25', 53.00, 'POA05-OCT'), ('PMA05-D', date '2026-10-26', 53.00, 'POA05-NOV'), ('PMA05-E', date '2026-10-26', 53.00, 'POA05-NOV'),
      ('PMA05-N', date '2026-11-04', 21.20, null)) v(id, f, imp, po)
  loop
    insert into public.conta_gc_cobro (company_id, gc_id, account_id, mandato_gc_id, estado, fecha, importe, payout_gc_id, descripcion)
    values (v_e, x.id, v_acc, 'MDA05', 'paid_out', x.f, x.imp, x.po, 'GESTORIA MENSUAL');
  end loop;
  insert into public.conta_cegid_factura (company_id, account_id, ejercicio, serie, codigo, cliente, fecha_cegid, total, leido_at) values (v_e, v_acc, 2026, '1', 9001, 5001, 20261031, 60.50, now());
  alter table public.conta_cegid_incidencia disable trigger user;
  insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, concepto, serie, texto, base, total, estado, origen_clave, mandada_at, mandada_por) values
    (v_e, v_acc, 'PMA05-D', '2026-10', 5001, '00026', '1', 'GESTORIA MENSUAL', 50, 53, 'mandada', 'PMA05-D', now(), 'prueba-a05@example.invalid'),
    (v_e, v_acc, 'PMA05-E', '2026-11', 5001, '00026', '1', 'GESTORIA MENSUAL', 50, 53, 'mandada', 'PMA05-E', now(), 'prueba-a05@example.invalid'),
    (v_e, v_acc, 'PMA05-R', '2026-11', 5001, '0017', '1', 'FISCALIZACION IRPF 2025', 50, 60.50, 'mandada', 'PMA05-R', now(), 'prueba-a05@example.invalid');
  alter table public.conta_cegid_incidencia enable trigger user;
end $$;

-- 1 · Los cobros de antes (como postgres y como a1) ------------------------------------------------------------------------------
do $$
declare v_e uuid := (select v::uuid from _a05 where k = 'empresa'); v text;
begin
  select string_agg(gc_id, ',' order by gc_id) into v from public._conta_gc_cobros_de_antes(v_e, date '2026-11-01');
  if v is distinct from 'PMA05-A,PMA05-E' then raise exception 'PRUEBA A05 · 1: los cobros de antes de noviembre son %, y son PMA05-A y PMA05-E', v; end if;
  if exists (select 1 from public._conta_gc_cobros_de_antes(v_e, date '2026-10-01')) then raise exception 'PRUEBA A05 · 1: octubre no tiene cobros de antes'; end if;
  if (select cliente from public._conta_gc_cobros_de_antes(v_e, date '2026-11-01') where gc_id = 'PMA05-A') is distinct from 5001 then raise exception 'PRUEBA A05 · 1: sin su cliente'; end if;
  raise notice 'PRUEBA A05 · 1 OK: noviembre factura PMA05-A (sin factura) y PMA05-E (mandado en noviembre); ni B (factura de Cegid), ni C (remesa de octubre), ni D (mandado en octubre)';
end $$;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare v_e uuid := (select v::uuid from _a05 where k = 'empresa'); v text;
begin
  select string_agg(gc_id, ',' order by gc_id) into v from public.conta_gc_cobros_de_antes(v_e, date '2026-11-01');
  if v is distinct from 'PMA05-A,PMA05-E' then raise exception 'PRUEBA A05 · 1: como a1, %', v; end if;
  begin
    perform public._conta_gc_cobros_de_antes(v_e, date '2026-11-01');
    raise exception 'PRUEBA A05 · 1: la de dentro no la llama una persona';
  exception when insufficient_privilege then null; end;
  raise notice 'PRUEBA A05 · 1 OK: como a1, los mismos; la de dentro, no';
end $$;

-- 2 · La relación del mes ---------------------------------------------------------------------------------------------------------
do $$
declare v_e uuid := (select v::uuid from _a05 where k = 'empresa'); r jsonb; c jsonb; claves text;
begin
  r := public.conta_qbo_relacion_del_mes(v_e, date '2026-11-01');
  select string_agg(x->>'clave', ',' order by x->>'clave') into claves from jsonb_array_elements(r->'cobros') x where x->>'clave' like 'PMA05-%';
  if claves is distinct from 'PMA05-A,PMA05-E,PMA05-N' then raise exception 'PRUEBA A05 · 2: los cobros de GoCardless de noviembre son %', claves; end if;
  select x into c from jsonb_array_elements(r->'cobros') x where x->>'clave' = 'PMA05-A';
  if c->>'donde' <> 'pendiente' or c->>'de_antes' <> '2026-10-01' or c->'partes'->0->>'porque' not like 'Cobrado el 27/10/2026 y pagado en una remesa de este mes%' then
    raise exception 'PRUEBA A05 · 2: PMA05-A sale %', c;
  end if;
  select x into c from jsonb_array_elements(r->'cobros') x where x->>'clave' = 'PMA05-E';
  if c->>'donde' <> 'nueva' or (c->>'nueva_cent')::int <> 5300 then raise exception 'PRUEBA A05 · 2: PMA05-E sale %', c; end if;
  raise notice 'PRUEBA A05 · 2 OK: la relación de noviembre lleva A (pendiente, con su porqué), E (en su factura nueva) y N; ni B, ni C, ni D';
end $$;

-- 3 · «Añadir un texto» en lugar del nombre ---------------------------------------------------------------------------------------
do $$
declare v_e uuid := (select v::uuid from _a05 where k = 'empresa'); d jsonb;
begin
  begin
    perform public.conta_factura_correccion_guardar(v_e, date '2026-11-01', '1', 5001, 'PMA05-R', 'servicio', '{"en_lugar_del_nombre":true}'::jsonb);
    raise exception 'PRUEBA A05 · 3: la marca sin texto';
  exception when sqlstate '22023' then null; end;
  perform public.conta_factura_correccion_guardar(v_e, date '2026-11-01', '1', 5001, 'PMA05-R', 'servicio', '{"texto":"  Renta anual   2025 ","en_lugar_del_nombre":true}'::jsonb);
  select datos into d from public.conta_factura_correccion where company_id = v_e and clave = 'PMA05-R' and deshecho_at is null;
  if d is distinct from '{"texto":"Renta anual 2025","en_lugar_del_nombre":true}'::jsonb then raise exception 'PRUEBA A05 · 3: guardó %', d; end if;
  perform public.conta_factura_correccion_guardar(v_e, date '2026-11-01', '1', 5001, 'PMA05-R', 'servicio', '{"texto":"Renta anual 2025","en_lugar_del_nombre":false}'::jsonb);
  select datos into d from public.conta_factura_correccion where company_id = v_e and clave = 'PMA05-R' and deshecho_at is null;
  if d is distinct from '{"texto":"Renta anual 2025"}'::jsonb then raise exception 'PRUEBA A05 · 3: sin la marca guardó %', d; end if;
  raise notice 'PRUEBA A05 · 3 OK: el texto en lugar del nombre se guarda con su marca; la marca sin texto, no; sin marca, como antes';
end $$;
reset role;

-- 4 · Los datos de la autónoma (la 1340), sobre una autónoma inventada con los ids que nombra -------------------------------------
set local session_replication_role = replica;
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
  v_e constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644'; v_q constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_p constant uuid := '61a5152c-224c-41e5-931e-b6583a734dcf'; v_p2 uuid;
begin
  insert into public.company (id, account_id, legal_name, trade_name, tax_id) values (v_e, v_acc, 'Autónoma de Prueba A05', 'Autónoma A05', '00000000T'),
    (v_q, v_acc, 'Gestoría de Prueba A05, S.L.', 'Gestoría A05', 'B00000251');
  insert into public.party (id, account_id, name, tax_id) values (v_p, v_acc, 'BUBLEDETAIL SL', 'B00000252');
  insert into public.customer_fiscal (party_id, account_id, legal_name, fiscal_street, fiscal_postal_code) values (v_p, v_acc, 'BUBLEDETAIL SL', 'Calle Inventada 1 28703 Pueblo', '28703');
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente) values (v_e, v_p, v_acc, 739);
  insert into public.conta_cegid_cliente (company_id, account_id, codigo, nombre_fiscal) values (v_e, v_acc, 739, 'BUBBLEDETAIL SL');
  insert into public.conta_cegid_cliente (company_id, account_id, codigo, nombre_fiscal, direccion, codigo_postal, poblacion, provincia)
  values (v_q, v_acc, 389, 'BUBBLEDETAIL SL', 'C/ Rodríguez San Pedro 8,Parking Índigo', '28015', 'MADRID', 'MADRID');
  insert into public.party (account_id, name, tax_id) values (v_acc, 'Cliente Renta A05', 'B00000253') returning id into v_p2;
  insert into public.conta_gc_cliente (company_id, gc_id, account_id, nombre, party_id) values (v_e, 'CLA05R', v_acc, 'Cliente Renta A05', v_p2);
  insert into public.conta_gc_mandato (company_id, gc_id, account_id, gc_cliente_id, estado) values (v_e, 'MDA05R', v_acc, 'CLA05R', 'active');
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente, gc_cliente_id) values (v_e, v_p2, v_acc, 1458, 'CLA05R');
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, mandato_gc_id, estado, fecha, importe, descripcion)
  values (v_e, 'PM01Y02PX0XBPAKZ2YGZW7CV4A8C', v_acc, 'MDA05R', 'confirmed', date '2026-11-23', 60.50, 'FISCALIZACION IRPF 2025 CLIENTE DE PRUEBA');
  -- El paso 3: la ficha del cobro de 53,00 € del 04/11 (inventada con su id: un NIE en Sumied, un DNI en Cegid, el mismo
  -- nombre con las palabras en otro orden), su cliente de GoCardless ya atado, sin código.
  insert into public.party (id, account_id, name, tax_id) values ('e479e16c-bc5c-4a69-818e-08e51202f85f', v_acc, 'PERSONA INVENTADA PRUEBA', 'X0000000T');
  insert into public.conta_cegid_cliente (company_id, account_id, codigo, nombre_fiscal, nif) values (v_e, v_acc, 1508, 'PRUEBA, PERSONA INVENTADA', '00000000T');
  insert into public.conta_gc_cliente (company_id, gc_id, account_id, nombre, party_id, casado_por) values (v_e, 'CU002KPS8JC14S', v_acc, 'Persona Inventada Prueba', 'e479e16c-bc5c-4a69-818e-08e51202f85f', 'persona');
  insert into public.conta_gc_enlace (company_id, gc_cliente_id, account_id, party_id, por, estado, candidatas, porque, quien_name, decidido_at, updated_at)
  values (v_e, 'CU002KPS8JC14S', v_acc, 'e479e16c-bc5c-4a69-818e-08e51202f85f', 'persona', 'atado', '{}', 'Prueba A05', 'Prueba A05', now(), now());
  insert into public.conta_gc_mandato (company_id, gc_id, account_id, gc_cliente_id, estado) values (v_e, 'MD0028VN8D5ZWY', v_acc, 'CU002KPS8JC14S', 'active');
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, forma_cobro, gc_cliente_id, gc_casado_por, updated_by_name)
  values (v_e, 'e479e16c-bc5c-4a69-818e-08e51202f85f', v_acc, 'gocardless', 'CU002KPS8JC14S', 'persona', 'Prueba A05');
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, mandato_gc_id, estado, fecha, importe, descripcion)
  values (v_e, 'PM01XYP0C73V6801XBW2H99NYXSX', v_acc, 'MD0028VN8D5ZWY', 'paid_out', date '2026-11-04', 53.00, 'SERVICIOS GESTORIA');
end $$;
set local session_replication_role = origin;
\i supabase/migrations/20261202T1340_a05_anny_remates_datos.sql
do $$
declare f record; c record;
begin
  select p.name, cf.legal_name, cf.fiscal_street, cf.fiscal_postal_code, cf.fiscal_city, cf.fiscal_province into f
    from public.party p join public.customer_fiscal cf on cf.party_id = p.id where p.id = '61a5152c-224c-41e5-931e-b6583a734dcf';
  if f.name <> 'BUBBLEDETAIL SL' or f.legal_name <> 'BUBBLEDETAIL SL' or f.fiscal_street <> 'C/ Rodríguez San Pedro 8,Parking Índigo' or f.fiscal_postal_code <> '28015'
     or f.fiscal_city <> 'MADRID' or f.fiscal_province <> 'MADRID' then raise exception 'PRUEBA A05 · 4: la ficha quedó %', f; end if;
  select * into c from public.conta_factura_correccion where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and clave = 'PM01Y02PX0XBPAKZ2YGZW7CV4A8C' and deshecho_at is null;
  if c.datos is distinct from '{"texto":"Renta anual 2025","en_lugar_del_nombre":true}'::jsonb or c.cliente <> 1458 or c.serie <> '1' or c.mes <> date '2026-11-01' or c.tipo <> 'servicio' then
    raise exception 'PRUEBA A05 · 4: la corrección quedó %', to_jsonb(c);
  end if;
  if (select codigo_cliente from public.conta_cobro_cliente where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and party_id = 'e479e16c-bc5c-4a69-818e-08e51202f85f') is distinct from 1508
     or (select gc_cliente_id from public.conta_cobro_cliente where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and party_id = 'e479e16c-bc5c-4a69-818e-08e51202f85f') is distinct from 'CU002KPS8JC14S'
     or (select tax_id from public.party where id = 'e479e16c-bc5c-4a69-818e-08e51202f85f') is distinct from 'X0000000T'
     or (select count(*) from public.conta_cegid_atado where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and party_id = 'e479e16c-bc5c-4a69-818e-08e51202f85f'
           and codigo = 1508 and codigo_antes is null and como = 'a_mano' and quien = 'Julio (02/12, A05)') <> 1 then
    raise exception 'PRUEBA A05 · 4: la ficha del cobro de 53,00 € no quedó atada al 1508 (o se tocó su NIF)';
  end if;
  raise notice 'PRUEBA A05 · 4 OK: BUBBLEDETAIL con su nombre y la dirección de Cegid; «Renta anual 2025» en la línea de 60,50 €; la ficha del cobro de 53,00 € atada al 1508 con su NIF de Sumied';
end $$;
\i supabase/vuelta-atras/20261202T1340_a05_anny_remates_datos.down.sql
do $$ begin
  if (select name from public.party where id = '61a5152c-224c-41e5-931e-b6583a734dcf') <> 'BUBLEDETAIL SL'
     or (select fiscal_street from public.customer_fiscal where party_id = '61a5152c-224c-41e5-931e-b6583a734dcf') <> 'Calle Inventada 1 28703 Pueblo'
     or (select fiscal_city from public.customer_fiscal where party_id = '61a5152c-224c-41e5-931e-b6583a734dcf') is not null
     or exists (select 1 from public.conta_factura_correccion where clave = 'PM01Y02PX0XBPAKZ2YGZW7CV4A8C')
     or (select codigo_cliente from public.conta_cobro_cliente where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and party_id = 'e479e16c-bc5c-4a69-818e-08e51202f85f') is not null
     or (select updated_by_name from public.conta_cobro_cliente where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and party_id = 'e479e16c-bc5c-4a69-818e-08e51202f85f') is distinct from 'Prueba A05'
     or exists (select 1 from public.conta_cegid_atado where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and party_id = 'e479e16c-bc5c-4a69-818e-08e51202f85f')
     or to_regclass('public.conta_respaldo_a05') is not null then
    raise exception 'PRUEBA A05 · 4: la vuelta atrás de la 1340 no lo dejó como estaba';
  end if;
  raise notice 'PRUEBA A05 · 4 OK: la vuelta atrás de la 1340 lo deja como estaba';
end $$;

-- 5 · La vuelta atrás de la 1330 y la 1325 ---------------------------------------------------------------------------------------------------
\i supabase/vuelta-atras/20261202T1330_a05_cobros_de_antes.down.sql
\i supabase/vuelta-atras/20261202T1325_a05_cobros_de_antes_funciones.down.sql
do $$ begin
  if to_regprocedure('public._conta_gc_cobros_de_antes(uuid,date)') is not null or to_regprocedure('public.conta_gc_cobros_de_antes(uuid,date)') is not null
     or pg_get_functiondef('public.conta_qbo_relacion_del_mes(uuid,date)'::regprocedure) like '%A05%'
     or pg_get_functiondef('public.conta_factura_correccion_guardar(uuid,date,text,integer,text,text,jsonb)'::regprocedure) like '%en_lugar_del_nombre%' then
    raise exception 'PRUEBA A05 · 5: la vuelta atrás tiene que dejar las dos funciones de antes, sin las nuevas';
  end if;
  raise notice 'PRUEBA A05 · 5 OK: vuelta atrás: las dos funciones de antes, sin las dos nuevas';
end $$;

rollback;
