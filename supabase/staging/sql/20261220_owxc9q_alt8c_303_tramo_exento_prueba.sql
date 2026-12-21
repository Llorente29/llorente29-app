-- supabase/staging/sql/20261220_owxc9q_alt8c_303_tramo_exento_prueba.sql
--
-- SOLO STAGING. Prueba del ALT8c (20261220T1045), que el ensayo de staging pone delante en la misma sesión. Todo en una transacción con
-- ROLLBACK: staging no cambia. En la gestoría de ejemplo del núcleo. Todo inventado (T11). Por su camino (los apuntes del 303 de un
-- autónomo, que leen el 303, su cuadre con ERP10 y «Lo comprobado»):
--   1. una recibida con un tramo al 21 % y otro al 0 % sin cuota: base 100 (no 110), cuota 21;
--   2. una sin tramos guardados: su base, como antes (50);
--   3. un abono con un tramo exento: resta sin el exento (-100);
--   4. una de la UE autoliquidada (el total es la base): como antes (25,22, clave 09);
--   5. una con un tramo exento NEGATIVO (un descuento al 0 %): base 100 (no 85,22);
--   6. una traída antes del ALT8 con el descuento exento en positivo (la cabecera sí lo resta): la de su tramo al 21 % (50,97);
--   7. sus casillas: [28] = 100 + 50 - 100 + 100 + 50,97 = 200,97, [29] igual que antes; [36] = 25,22.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA ALT8c: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if strpos(pg_get_functiondef('public.conta_impuesto_303_apuntes(uuid,integer,text)'::regprocedure), 'ALT8c') = 0 then
    raise exception 'PRUEBA ALT8c · 0: falta la 20261220T1045 delante.';
  end if;
end $$;
set local statement_timeout = '60s';

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e2a8c8-0000-4000-8000-0000000000e9';
  v_inv uuid; v text; i int;
  f jsonb := '[
    {"n":"ALT8C-1","nif":"B00000431","kind":"invoice","base":110,"tax":21,"total":131,"tramos":[[21,100,21],[0,10,0]]},
    {"n":"ALT8C-2","nif":"B00000431","kind":"invoice","base":50,"tax":10.5,"total":60.5,"tramos":[]},
    {"n":"ALT8C-3","nif":"B00000431","kind":"credit_note","base":110,"tax":21,"total":131,"tramos":[[21,100,21],[0,10,0]]},
    {"n":"ALT8C-4","nif":"IE0000000LH","kind":"invoice","base":25.22,"tax":5.30,"total":25.22,"tramos":[[21,25.22,5.30]]},
    {"n":"ALT8C-5","nif":"B00000431","kind":"invoice","base":85.22,"tax":21,"total":106.22,"tramos":[[21,100,21],[0,-14.78,0]]},
    {"n":"ALT8C-6","nif":"B00000431","kind":"invoice","base":44.00,"tax":10.70,"total":54.70,"tramos":[[21,50.97,10.70],[0,6.97,0]]}]';
  x jsonb; t jsonb;
begin
  insert into public.company (id, account_id, legal_name, tax_id, tax_id_type, entity_kind, is_active)
  values (emp, a, 'AUTONOMO DE PRUEBA ALT8C', '00000000T', 'nif_es', 'self_employed', true);
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (emp, a, 'directa_simplificada');
  for x in select * from jsonb_array_elements(f) loop
    insert into public.supplier_invoice (account_id, company_id, invoice_number, invoice_date, issuer_tax_id, tax_base_total, tax_total, grand_total, status, doc_kind)
    values (a, emp, x->>'n', '2031-02-10', x->>'nif', (x->>'base')::numeric, (x->>'tax')::numeric, (x->>'total')::numeric, 'aprobada', x->>'kind')
    returning id into v_inv;
    i := 0;
    for t in select * from jsonb_array_elements(x->'tramos') loop
      i := i + 1;
      insert into public.supplier_invoice_tax (account_id, supplier_invoice_id, vat_pct, base, vat_amount, surcharge_amount, import_position)
      values (a, v_inv, (t->>0)::numeric, (t->>1)::numeric, (t->>2)::numeric, 0, i);
    end loop;
    insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, grupo) values (a, emp, 'recibida', v_inv, '14');
    -- Al crearla queda «llegada hoy»: el 303 la lleva al trimestre de hoy. Aquí, por su fecha (como una traída de ERP10).
    delete from public.conta_estimacion_llegada l where l.account_id = a and l.documento_id = v_inv;
  end loop;

  select string_agg(ap.number || '|' || ap.tax_base::numeric(14,2) || '|' || ap.tax_amount::numeric(14,2) || '|' || coalesce(ap.operation_key, ''), ';' order by ap.number)
    into v from public.conta_impuesto_303_apuntes(emp, 2031, '1T') ap where ap.source_type = 'supplier_invoice';
  if v is distinct from 'ALT8C-1|100.00|21.00|01;ALT8C-2|50.00|10.50|01;ALT8C-3|-100.00|-21.00|01;ALT8C-4|25.22|5.30|09;ALT8C-5|100.00|21.00|01;ALT8C-6|50.97|10.70|01' then
    raise exception 'PRUEBA ALT8c · 1–5: los apuntes no son los esperados: %', v;
  end if;

  select string_agg(k || '=' || s::numeric(14,2), ';' order by k) into v from (
    select k, sum(case when k in ('28', '36', '10') then ap.tax_base else ap.tax_amount end) s
      from public.conta_impuesto_303_apuntes(emp, 2031, '1T') ap
      cross join lateral public.conta_impuesto_303_cajas(ap) cj cross join lateral unnest(cj.cajas) k
     where ap.source_type = 'supplier_invoice' group by k) q;
  if v is distinct from '10=25.22;11=5.30;28=200.97;29=42.20;36=25.22;37=5.30' then
    raise exception 'PRUEBA ALT8c · 6: las casillas no son las esperadas: %', v;
  end if;
  raise notice 'PRUEBA ALT8c: verde (%).', v;
end $$;

rollback;
