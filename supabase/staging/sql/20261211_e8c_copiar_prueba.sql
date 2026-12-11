-- supabase/staging/sql/20261211_e8c_copiar_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261211T1810 (E8c · public.conta_venta_copiar(uuid,text)), en ROLLBACK. En la gestoría del
-- núcleo (semilla K02), como su usuario; todo inventado (T11). Por sus caminos: se emite una factura con dos conceptos, uno
-- exento con su porqué, retención y un suplido (conta_venta_guardar y conta_venta_emitir); se copia; la copia es un
-- borrador sin número, con fecha de hoy, el mismo cliente, las mismas líneas, retención, suplido y porqué; se emite con
-- conta_venta_emitir y su asiento da los mismos apuntes que el de la original (salvo el número y la fecha). Y la vuelta atrás.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA E8c: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_venta_copiar(uuid,text)') is null or to_regprocedure('public.conta_venta_suplidos_poner(uuid,jsonb)') is null then raise exception 'PRUEBA E8c · 0: faltan la 1810 y la 1850 delante.'; end if;
end $$;
set local statement_timeout = '120s';
create temp table _e8c (clave text primary key, valor text) on commit drop;
grant all on _e8c to authenticated;
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; v_p uuid := gen_random_uuid();
begin
  insert into public.party (id, account_id, name, tax_id) values (v_p, a, 'Cliente Inventado E8c S.L.', '00000003A');
  insert into public.customer_fiscal (party_id, account_id, legal_name, fiscal_street, fiscal_postal_code, fiscal_city, country_code) values (v_p, a, 'Cliente Inventado E8c S.L.', 'Calle Inventada 3', '28001', 'Madrid', 'ES');
  if not exists (select 1 from public.company_account where company_id = emp and coalesce(template_code, code) like '473%') then
    insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source)
    select a, emp, c.plan, '47300001', '473', 'Retenciones de prueba E8c', 'own', 'manual' from public.company_account c where c.company_id = emp and c.code = '57200001';
  end if;
  insert into _e8c values ('p', v_p),
    ('705', (select id::text from public.company_account where company_id = emp and code like '70%' and status = 'activa' order by code limit 1)),
    ('iva', (select id::text from public.tax_rate where code = 'iva_general' and rate = 21 and company_id is null order by valid_from desc limit 1)),
    ('exento', (select id::text from public.tax_rate where treatment = 'exempt' and company_id is null order by valid_from desc limit 1)),
    ('ret', (select id::text from public.withholding_rate where rate = 15 and company_id is null order by id limit 1)),
    ('sup', (select id::text from public.company_account where company_id = emp and code like '55%' order by code limit 1));
end $$;
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; v_f uuid;
  k jsonb := (select jsonb_object_agg(clave, valor) from _e8c);
begin
  v_f := (public.conta_venta_guardar(emp, null, jsonb_build_object('cliente_id', k->>'p', 'fecha', '2026-12-01', 'retencion_id', k->>'ret', 'tipo_venta', jsonb_build_object('exenta', 'E1')),
    jsonb_build_array(jsonb_build_object('concepto', 'Asesoría', 'precio', 300, 'tipo_id', k->>'iva', 'cuenta_id', k->>'705'),
                      jsonb_build_object('concepto', 'Formación', 'precio', 100, 'tipo_id', k->>'exento', 'cuenta_id', k->>'705')), 'Prueba E8c')->>'id')::uuid;
  reset role;
  insert into public.customer_invoice_suplido (account_id, company_id, invoice_id, position, concept, amount, company_account_id)
  values ('c0e20000-0000-4000-8000-0000000000e0', emp, v_f, 1, 'Tasas de prueba', 30, (k->>'sup')::uuid);
  set role authenticated;
  perform public.conta_venta_emitir(v_f, 'Prueba E8c');
  insert into _e8c values ('f', v_f);
end $$;
do $$
declare v_f uuid := (select valor::uuid from _e8c where clave = 'f'); v_r jsonb; v_c uuid; o public.customer_invoice; n public.customer_invoice; v_a text; v_b text;
begin
  v_r := public.conta_venta_copiar(v_f, 'Prueba E8c');
  v_c := (v_r->>'id')::uuid;
  select * into o from public.customer_invoice where id = v_f;
  select * into n from public.customer_invoice where id = v_c;
  if n.status <> 'borrador' or n.number_text is not null or n.entry_id is not null or n.issue_date <> (now() at time zone 'Europe/Madrid')::date then
    raise exception 'PRUEBA E8c · 1: la copia no es un borrador sin número con fecha de hoy';
  end if;
  if n.party_id <> o.party_id or n.withholding_rate_id is distinct from o.withholding_rate_id or n.series_code <> o.series_code or n.total <> o.total - 30 then
    raise exception 'PRUEBA E8c · 1: la copia no tiene el cliente, la serie, la retención o las cifras de la original (% y %)', n.total, o.total;
  end if;
  if (select string_agg(concept || amount || tax_rate_id || revenue_account_id, ',' order by position) from public.customer_invoice_line where invoice_id = v_c)
     is distinct from (select string_agg(concept || amount || tax_rate_id || revenue_account_id, ',' order by position) from public.customer_invoice_line where invoice_id = v_f)
     or (select count(*) from public.customer_invoice_suplido where invoice_id = v_c) <> 1
     or (select exenta from public.verifactu_operacion where invoice_id = v_c) is distinct from 'E1' then
    raise exception 'PRUEBA E8c · 1: las líneas, el suplido o el porqué no son los de la original';
  end if;
  perform public.conta_venta_emitir(v_c, 'Prueba E8c');
  select total into n.total from public.customer_invoice where id = v_c;
  select string_agg(concat_ws('|', a.code, l.debit, l.credit), ' ; ' order by l.position) into v_a from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = o.entry_id;
  select string_agg(concat_ws('|', a.code, l.debit, l.credit), ' ; ' order by l.position) into v_b from public.journal_line l join public.company_account a on a.id = l.company_account_id
   where l.entry_id = (select entry_id from public.customer_invoice where id = v_c);
  if v_a is distinct from v_b or n.total <> o.total then raise exception 'PRUEBA E8c · 2: emitida, la copia no da los mismos apuntes: «%» y «%»', v_a, v_b; end if;
  -- E8d · Los suplidos de un borrador: se ponen, se cambian y se quitan; en la emitida, no.
  v_c := (public.conta_venta_copiar(v_f, 'Prueba E8c')->>'id')::uuid;
  perform public.conta_venta_suplidos_poner(v_c, jsonb_build_array(jsonb_build_object('concepto', 'Notaría', 'importe', 12.5, 'cuenta_id', (select company_account_id from public.customer_invoice_suplido where invoice_id = v_f limit 1)),
                                                                   jsonb_build_object('concepto', 'Registro', 'importe', 7, 'cuenta_id', (select company_account_id from public.customer_invoice_suplido where invoice_id = v_f limit 1))));
  if (select string_agg(concept || amount, ',' order by position) from public.customer_invoice_suplido where invoice_id = v_c) <> 'Notaría12.50,Registro7.00' then raise exception 'PRUEBA E8c · 2b: no ha puesto los suplidos'; end if;
  perform public.conta_venta_suplidos_poner(v_c, '[]'::jsonb);
  if exists (select 1 from public.customer_invoice_suplido where invoice_id = v_c) then raise exception 'PRUEBA E8c · 2b: no los ha quitado'; end if;
  begin
    perform public.conta_venta_suplidos_poner(v_f, '[]'::jsonb);
    raise exception 'PRUEBA E8c · 2b: ha dejado cambiar los suplidos de una emitida';
  exception when sqlstate '23514' then null;
  end;
  raise notice 'PRUEBA E8c · 1 y 2: %; emitida, los mismos apuntes que la original (%).', v_r->>'texto', v_a;
end $$;
reset role;
\i supabase/vuelta-atras/20261211T1850_e8d_suplidos_borrador.down.sql
\i supabase/vuelta-atras/20261211T1810_e8c_copiar_emitida.down.sql
do $$ begin
  if to_regprocedure('public.conta_venta_copiar(uuid,text)') is not null or to_regprocedure('public.conta_venta_suplidos_poner(uuid,jsonb)') is not null then raise exception 'PRUEBA E8c · 3: la vuelta atrás no las quita'; end if;
  raise notice 'PRUEBA E8c · 3: la vuelta atrás la quita.';
end $$;
rollback;
