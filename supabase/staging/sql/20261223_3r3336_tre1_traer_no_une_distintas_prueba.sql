-- supabase/staging/sql/20261223_3r3336_tre1_traer_no_une_distintas_prueba.sql
--
-- SOLO STAGING. Prueba del TRE1 (20261223T1300): ROLLBACK, en la gestoría de ejemplo del núcleo, como su usuario. Todo inventado (T11).
-- En Sumied, antes de traer (de un PDF, no creadas por la traída), y lo que ERP10 trae:
--   a. la «7» de 2030, aprobada; ERP10, la «7» de 2031: son dos y entra aparte. La de 2030 no se toca;
--   b. una del 4/09, y ERP10 dos iguales, del 20/08 y del 4/09: la de septiembre se une a la suya, la de agosto entra;
--   c. una, y ERP10 dos veces la misma (también la fecha): la primera se une, la segunda entra, y se dice;
--   d. una sin aprobar con otra fecha del mismo año: no entra y se dice qué hacer; cuando ERP10 también tiene esa, son dos y entran;
--   e. una con cinco días de diferencia: es la misma;
--   f. una que salió de Sumied con su vínculo (n.º 60) y otra igual en ERP10 (n.º 61): la 60 se une, la 61 entra;
--   g. un abono de ERP10 no se confunde con su factura, tampoco el mismo día; una sin fecha no se une;
--   h. aprobada del 31/12 y en ERP10 del 2/01: parece la misma, no entra. Con «No es repetida» en Sumied, entra aparte.
-- Una segunda vez, nada nuevo. Y con «iguales» (lo que ERP10 tiene fuera de su lote):
--   i. la de otro lote con la fecha justa se queda con la suya, llegue antes o después;
--   j. ERP10 cambia el número de una unida: se une, no entra otra vez; el de una creada por la traída: no entra y se dice;
--   k. dos de ERP10 y una de Sumied más cerca de la segunda: entran bien a la primera, en cualquier orden;
--   l. renumerada y con otro día, no entra otra vez; si la vieja sigue en ERP10 (corregida), es otra y entra;
--   m. por fichero, sin «iguales», la que ya es de otra clave no hace esperar.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA TRE1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if strpos(pg_get_functiondef('public.conta_estimacion_traer_erp10(uuid,jsonb,jsonb,jsonb,boolean,text)'::regprocedure), 'TRE1') = 0 then
    raise exception 'PRUEBA TRE1 · 0: falta la 20261223T1300 delante.';
  end if;
end $$;
set local statement_timeout = '60s';

insert into public.conta_grupo_estimacion (tipo, codigo, descripcion, tipo_oficial) values ('gastos', '14', 'GASTO DE PRUEBA', 'Otros gastos') on conflict do nothing;

create function pg_temp.doc(p_num int, p_factura text, p_fecha date, p_base numeric) returns jsonb language sql as $f$
  select jsonb_build_object('ejercicio', extract(year from p_fecha)::int, 'actividad', 1, 'numero', p_num, 'fecha', p_fecha, 'proveedor', 'PROVEEDOR DE PRUEBA TRE1',
    'nif', 'B00000440', 'factura', p_factura, 'grupo', '14', 'tramos', jsonb_build_array(jsonb_build_object('base', p_base, 'pct', 21, 'cuota', round(p_base * 0.21, 2))),
    'recargo', 0, 'retencion', null, 'total', p_base + round(p_base * 0.21, 2)) $f$;

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e27e10-0000-4000-8000-0000000000e9'; r record;
begin
  insert into public.company (id, account_id, legal_name, tax_id, tax_id_type, entity_kind, is_active)
  values (emp, a, 'AUTONOMO DE PRUEBA TRE1', '00000000T', 'nif_es', 'self_employed', true);
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (emp, a, 'directa_simplificada');
  insert into public.company_activity (id, account_id, company_id, kind, description, is_main, erp10_number, started_on, income_group, expense_group)
  values ('c0e27e10-0000-4000-8000-0000000000a1', a, emp, 'professional', 'ACTIVIDAD DE PRUEBA TRE1', true, 1, '2030-01-01', '01', '14');
  for r in select * from (values
    ('7', date '2030-03-07', 100, 'aprobada'), ('CUOTA', date '2031-09-04', 41.28, 'aprobada'), ('DOS', date '2031-05-05', 30, 'aprobada'),
    ('DUDA', date '2031-01-10', 50, 'en_revision'), ('CERCA', date '2031-06-10', 60, 'aprobada'), ('SALE', date '2031-07-01', 70, 'aprobada'),
    ('ABONO', date '2031-02-01', 80, 'aprobada'), ('SINFECHA', null, 90, 'en_revision'), ('BORDE', date '2030-12-31', 25, 'aprobada'),
    ('LOTE', date '2031-10-05', 33, 'aprobada'), ('ORDEN', date '2031-01-10', 44, 'aprobada')) as x(num, fecha, base, estado) loop
    insert into public.supplier_invoice (account_id, company_id, invoice_number, invoice_date, issuer_tax_id, tax_base_total, tax_total, grand_total, status, doc_kind)
    values (a, emp, r.num, r.fecha, 'B00000440', r.base, round(r.base * 0.21, 2), r.base + round(r.base * 0.21, 2), r.estado, 'invoice');
  end loop;
  insert into public.conta_erp10_vinculo (account_id, company_id, modo, clase, doc_tabla, doc_id, ejercicio, actividad, numero, origen, estado)
  select a, emp, 'estimacion', 'recibida', 'supplier_invoice', i.id, 2031, 1, 60, 'sumied', 'vinculado' from public.supplier_invoice i where i.company_id = emp and i.invoice_number = 'SALE';
end $$;

create temporary table tre1_datos as select
  jsonb_build_array(pg_temp.doc(7, '7', '2031-03-07', 100),
    pg_temp.doc(20, 'CUOTA', '2031-08-20', 41.28), pg_temp.doc(21, 'CUOTA', '2031-09-04', 41.28),
    pg_temp.doc(30, 'DOS', '2031-05-05', 30), pg_temp.doc(31, 'DOS', '2031-05-05', 30),
    pg_temp.doc(40, 'DUDA', '2031-10-01', 50), pg_temp.doc(50, 'CERCA', '2031-06-15', 60),
    pg_temp.doc(61, 'SALE', '2031-07-01', 70), pg_temp.doc(60, 'SALE', '2031-07-01', 70),
    pg_temp.doc(80, 'ABONO', '2031-02-01', -80), pg_temp.doc(100, 'BORDE', '2031-01-02', 25), pg_temp.doc(90, 'SINFECHA', '2031-11-02', 90)) recibidas,
  '[{"numero":1,"actividad_id":"c0e27e10-0000-4000-8000-0000000000a1"}]'::jsonb actividades;
grant select on tre1_datos to authenticated;
-- La de cada n.º de ERP10: su fecha en Sumied y cómo entró.
create function pg_temp.de(p_num int) returns text language sql as $f$
  select k.como || ' ' || to_char(i.invoice_date, 'YYYY-MM-DD') from public.conta_estimacion_erp10 k join public.supplier_invoice i on i.id = k.documento_id
   where k.company_id = 'c0e27e10-0000-4000-8000-0000000000e9' and k.tipo = 'recibida' and k.numero = p_num $f$;

select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare emp constant uuid := 'c0e27e10-0000-4000-8000-0000000000e9'; g jsonb; d tre1_datos; av text;
begin
  select * into d from tre1_datos;
  -- El ensayo cuenta lo mismo y no deja nada.
  g := public.conta_estimacion_traer_erp10(emp, d.recibidas, '[]'::jsonb, d.actividades, true, 'Prueba TRE1');
  if (select count(*) from public.conta_estimacion_erp10 where company_id = emp) <> 0 then raise exception 'PRUEBA TRE1 · el ensayo escribe.'; end if;
  if (g->'recibidas'->>'nuevas')::int <> 5 or (g->'recibidas'->>'casadas')::int <> 4 or (g->'recibidas'->>'no_entran')::int <> 3 then raise exception 'PRUEBA TRE1 · ensayo: %', g; end if;
  g := public.conta_estimacion_traer_erp10(emp, d.recibidas, '[]'::jsonb, d.actividades, false, 'Prueba TRE1');
  if (g->'recibidas'->>'nuevas')::int <> 5 or (g->'recibidas'->>'casadas')::int <> 4 or (g->'recibidas'->>'no_entran')::int <> 3 then raise exception 'PRUEBA TRE1 · traer: %', g; end if;
  av := g->>'avisos';
  if pg_temp.de(7) is distinct from 'nueva 2031-03-07' or av not like '%n.º 7 del 2031%del 07/03/2030: son dos y entra aparte%' then raise exception 'PRUEBA TRE1 · a: % · %', pg_temp.de(7), av; end if;
  if pg_temp.de(20) is distinct from 'nueva 2031-08-20' or pg_temp.de(21) is distinct from 'casada 2031-09-04' then raise exception 'PRUEBA TRE1 · b: % · %', pg_temp.de(20), pg_temp.de(21); end if;
  if pg_temp.de(30) is distinct from 'casada 2031-05-05' or pg_temp.de(31) is distinct from 'nueva 2031-05-05' or av not like '%n.º 31 del 2031%dos veces (igual que la n.º 30 del 2031%' then raise exception 'PRUEBA TRE1 · c: % · % · %', pg_temp.de(30), pg_temp.de(31), av; end if;
  if pg_temp.de(40) is not null or av not like '%n.º 40 del 2031%es del 01/10/2031%pero del 10/01/2031%no entra%tiene que estar también en ERP10%' then raise exception 'PRUEBA TRE1 · d: % · %', pg_temp.de(40), av; end if;
  if pg_temp.de(50) is distinct from 'casada 2031-06-10' then raise exception 'PRUEBA TRE1 · e: %', pg_temp.de(50); end if;
  if pg_temp.de(60) is distinct from 'casada 2031-07-01' or pg_temp.de(61) is distinct from 'nueva 2031-07-01' then raise exception 'PRUEBA TRE1 · f: % · %', pg_temp.de(60), pg_temp.de(61); end if;
  if pg_temp.de(80) is distinct from 'nueva 2031-02-01' or av like '%n.º 80 del 2031%' or pg_temp.de(90) is not null or av not like '%n.º 90 del 2031%sin fecha%' then raise exception 'PRUEBA TRE1 · g: % · % · %', pg_temp.de(80), pg_temp.de(90), av; end if;
  if pg_temp.de(100) is not null or av not like '%n.º 100 del 2031%es del 02/01/2031%pero del 31/12/2030%no entra%' then raise exception 'PRUEBA TRE1 · h: % · %', pg_temp.de(100), av; end if;
  if exists (select 1 from public.conta_estimacion_erp10 where company_id = emp group by documento_id having count(*) > 1) then raise exception 'PRUEBA TRE1 · dos de ERP10 comparten una de Sumied.'; end if;
  raise notice 'TRE1 · a–h ✓';
end $$;

reset role;
update public.supplier_invoice set not_duplicate_confirmed_at = now() where company_id = 'c0e27e10-0000-4000-8000-0000000000e9' and invoice_number = 'BORDE';
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare emp constant uuid := 'c0e27e10-0000-4000-8000-0000000000e9'; g jsonb; d tre1_datos;
begin
  select * into d from tre1_datos;
  -- d · ERP10 ya tiene también la del 10/01 (n.º 41): son dos. h · dicho «No es repetida». Lo demás, ya estaba.
  g := public.conta_estimacion_traer_erp10(emp, d.recibidas || pg_temp.doc(41, 'DUDA', '2031-01-10', 50), '[]'::jsonb, d.actividades, false, 'Prueba TRE1');
  if (g->'recibidas'->>'nuevas')::int <> 2 or (g->'recibidas'->>'casadas')::int <> 1 or (g->'recibidas'->>'ya')::int <> 9
     or pg_temp.de(40) is distinct from 'nueva 2031-10-01' or pg_temp.de(41) is distinct from 'casada 2031-01-10' or pg_temp.de(100) is distinct from 'nueva 2031-01-02' then
    raise exception 'PRUEBA TRE1 · la segunda vez: % · % · % · %', pg_temp.de(40), pg_temp.de(41), pg_temp.de(100), g; end if;
  -- i · la 110 (25/09) llega sola; la suya, la 111 (5/10), va en otro lote.
  g := public.conta_estimacion_traer_erp10(emp, jsonb_build_array(pg_temp.doc(110, 'LOTE', '2031-09-25', 33) || '{"iguales":[{"clave":"2031|1|111","fecha":"2031-10-05"}]}'), '[]'::jsonb, d.actividades, false, 'Prueba TRE1');
  g := public.conta_estimacion_traer_erp10(emp, jsonb_build_array(pg_temp.doc(111, 'LOTE', '2031-10-05', 33) || '{"iguales":[{"clave":"2031|1|110","fecha":"2031-09-25"}]}'), '[]'::jsonb, d.actividades, false, 'Prueba TRE1');
  if pg_temp.de(110) is distinct from 'nueva 2031-09-25' or pg_temp.de(111) is distinct from 'casada 2031-10-05' or g->>'avisos' like '%dos veces%' then raise exception 'PRUEBA TRE1 · i: % · % · %', pg_temp.de(110), pg_temp.de(111), g; end if;
  -- j · la 50 (unida) pasa a ser la 51 en ERP10; la 110 (creada), la 112.
  g := public.conta_estimacion_traer_erp10(emp, jsonb_build_array(pg_temp.doc(51, 'CERCA', '2031-06-15', 60) || '{"iguales":[]}',
    pg_temp.doc(112, 'LOTE', '2031-09-25', 33) || '{"iguales":[{"clave":"2031|1|111","fecha":"2031-10-05"}]}'), '[]'::jsonb, d.actividades, false, 'Prueba TRE1');
  if (g->'recibidas'->>'nuevas')::int <> 0 or pg_temp.de(51) is distinct from 'ya_guardada 2031-06-10' or pg_temp.de(112) is not null or g->>'avisos' not like '%n.º 112 del 2031%como la n.º 110 del 2031, que ERP10 ya no da%' then
    raise exception 'PRUEBA TRE1 · j: % · % · %', pg_temp.de(51), pg_temp.de(112), g; end if;
  -- k · la suya del PDF está más cerca de otra que ERP10 también tiene (12/01): la del 1/10 entra a la primera, aunque llegue antes.
  g := public.conta_estimacion_traer_erp10(emp, jsonb_build_array(pg_temp.doc(120, 'ORDEN', '2031-10-01', 44), pg_temp.doc(121, 'ORDEN', '2031-01-12', 44)), '[]'::jsonb, d.actividades, false, 'Prueba TRE1');
  if pg_temp.de(120) is distinct from 'nueva 2031-10-01' or pg_temp.de(121) is distinct from 'casada 2031-01-10' then raise exception 'PRUEBA TRE1 · k: % · % · %', pg_temp.de(120), pg_temp.de(121), g; end if;
  -- l · a una creada (la 130) ERP10 le cambia el número y un día (131): no entra otra vez. Si la 130 sigue en ERP10, corregida, la 131 es otra.
  g := public.conta_estimacion_traer_erp10(emp, jsonb_build_array(pg_temp.doc(130, 'RENUM', '2031-04-10', 55) || '{"iguales":[]}'), '[]'::jsonb, d.actividades, false, 'Prueba TRE1');
  g := public.conta_estimacion_traer_erp10(emp, jsonb_build_array(pg_temp.doc(131, 'RENUM', '2031-04-11', 55) || '{"iguales":[]}'), '[]'::jsonb, d.actividades, false, 'Prueba TRE1');
  if pg_temp.de(131) is not null or g->>'avisos' not like '%como la n.º 130 del 2031, que ERP10 ya no da%' then raise exception 'PRUEBA TRE1 · l: % · %', pg_temp.de(131), g; end if;
  g := public.conta_estimacion_traer_erp10(emp, jsonb_build_array(pg_temp.doc(131, 'RENUM', '2031-04-11', 55) || '{"iguales":[],"vivas":["2031|1|130"]}'), '[]'::jsonb, d.actividades, false, 'Prueba TRE1');
  if pg_temp.de(131) is distinct from 'nueva 2031-04-11' then raise exception 'PRUEBA TRE1 · l, viva: % · %', pg_temp.de(131), g; end if;
  -- m · por fichero, sin «iguales»: la 21 se unió antes; la de cinco meses antes es otra y entra.
  g := public.conta_estimacion_traer_erp10(emp, jsonb_build_array(pg_temp.doc(140, 'CUOTA', '2031-03-01', 41.28)), '[]'::jsonb, d.actividades, false, 'Prueba TRE1');
  if pg_temp.de(140) is distinct from 'nueva 2031-03-01' then raise exception 'PRUEBA TRE1 · m: % · %', pg_temp.de(140), g; end if;
  raise notice 'PRUEBA TRE1: en verde (a a m).';
end $$;

-- La vuelta atrás: la función de antes, y lo ya traído se queda.
reset role;
create temporary table tre1_antes as select count(*) n from public.conta_estimacion_erp10 where company_id = 'c0e27e10-0000-4000-8000-0000000000e9';
\i supabase/vuelta-atras/20261223T1300_3r3336_tre1_traer_no_une_distintas.down.sql
do $$ begin
  if strpos(pg_get_functiondef('public.conta_estimacion_traer_erp10(uuid,jsonb,jsonb,jsonb,boolean,text)'::regprocedure), 'TRE1') > 0 then raise exception 'PRUEBA TRE1 · la vuelta atrás no la quita.'; end if;
  if (select count(*) from public.conta_estimacion_erp10 where company_id = 'c0e27e10-0000-4000-8000-0000000000e9') <> (select n from tre1_antes) then raise exception 'PRUEBA TRE1 · la vuelta atrás toca filas.'; end if;
  raise notice 'PRUEBA TRE1: la vuelta atrás, en verde.';
end $$;
rollback;
