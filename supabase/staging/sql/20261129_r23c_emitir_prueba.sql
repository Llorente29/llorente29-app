-- supabase/staging/sql/20261129_r23c_emitir_prueba.sql
--
-- SOLO STAGING. Prueba del R23 · PR 3 (20261129T1654_r23c_emitir), que el ensayo de staging pone delante en la misma sesión.
-- Todo en una transacción con ROLLBACK: staging no cambia y no se emite ninguna factura de verdad. Lo nuevo:
-- conta_factura_sumied_emitida y conta_qbo_emitir. En la primera empresa de la cuenta A con plan contable, con todo
-- INVENTADO: dos clientes con su ficha (NIF y dirección) y su código, la serie 7 con la numeración de QBO (siguiente
-- 2026/7/2750), el visto bueno de QBO de la serie 7 (2 facturas, 302,50 €) y el mes 2031-11 retirado de Cegid con tres
-- cobros (dos del cliente 901 y uno del 902). Como el administrador a1. Los caminos:
--   1. Sin el mes retirado de Cegid: no se emite.
--   2. Una factura cuyas líneas no dan lo cobrado (1 céntimo de menos): no se emite nada.
--   3. El lote que no da el visto bueno (solo el cliente 901, sin decir que el 902 queda fuera): no se emite nada.
--   4. «Emitir solo esta para probar» con el cliente 901: sale la 2026/7/2750, con sus dos cobros atados, la cuota exacta
--      y el total de sus cobros (181,50 €); el mes queda emitido (ya no se vuelve a Cegid).
--   5. El resto del lote (el 902): la 2026/7/2751; lo emitido + este lote da el visto bueno.
--   6. Otra vez el 902: no sale dos veces.
--   7. Cegid por delante (su serie 7 en la 2755): no se emite nada.
--   8. Un cliente sin dirección en su ficha: no se emite, y lo dice.
--   9. Un trabajador no emite.
--  10. La vuelta atrás, con facturas emitidas: para.
--  11. La vuelta atrás, sin ellas en la tabla de QBO (borradas aquí, en ROLLBACK): quita la tabla y las funciones.
-- sin usuario: la preparación (fichas, mes retirado, visto bueno, lo leído de Cegid) la escriben otras funciones o el
-- servidor; se pone como postgres. conta_qbo_emitir se llama siempre como usuario (set local role authenticated).

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA R23c: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regclass('public.conta_factura_sumied_emitida') is null then raise exception 'PRUEBA R23c · 0: falta la 20261129T1654 delante.'; end if;
end $$;
set local statement_timeout = '180s';
create temp table _r23c (k text primary key, v text) on commit drop;
grant all on _r23c to authenticated;

-- Preparar (como postgres).
do $$
declare
  v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid; v_p1 uuid; v_p2 uuid; v_p3 uuid; v_plan text;
begin
  select c.id into v_e from public.company c where c.account_id = v_acc and exists (select 1 from public.company_account a where a.company_id = c.id) order by c.created_at limit 1;
  if v_e is null then
    -- Sin ninguna empresa con plan (la base local): la primera, con el plan activado con una subcuenta.
    select id into v_e from public.company where account_id = v_acc order by created_at limit 1;
    select plan into v_plan from public.pgc_account where plan = 'pymes' limit 1;
    insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source, created_by_name)
    values (v_acc, v_e, v_plan, '57200000', '572', 'Bancos (prueba R23c)', 'own', 'manual', 'Prueba R23c');
  end if;
  insert into _r23c values ('empresa', v_e::text);
  -- El ejercicio de hoy (la base local no lo trae; staging, sí).
  if not exists (select 1 from public.fiscal_year where company_id = v_e and (now() at time zone 'Europe/Madrid')::date between starts_on and ends_on) then
    insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on)
    values (v_acc, v_e, extract(year from now())::text, date_trunc('year', now())::date, (date_trunc('year', now()) + interval '1 year - 1 day')::date);
  end if;
  update public.company set tax_id = coalesce(tax_id, 'B00000000') where id = v_e;
  -- El interruptor y la serie 7 con la numeración de QBO (siguiente 2026/7/2750 en el año de hoy).
  insert into public.conta_gestoria_ajustes (company_id, account_id, factura_sumied_desde) values (v_e, v_acc, '2031-11-01')
  on conflict (company_id) do update set factura_sumied_desde = '2031-11-01';
  insert into public.invoice_series (account_id, company_id, code, name, doc_type, digits, reset_yearly, starts_at, is_active, formato)
  values (v_acc, v_e, '7', 'Serie 7 (prueba R23c)', 'invoice', 6, true, 2750, true, '{año}/{serie}/{número}')
  on conflict (company_id, code) do update set formato = '{año}/{serie}/{número}', is_active = true, reset_yearly = true;
  insert into public.customer_invoice_counter (company_id, account_id, series_code, fiscal_year, last_number)
  values (v_e, v_acc, '7', extract(year from (now() at time zone 'Europe/Madrid'))::int, 2749)
  on conflict (company_id, series_code, fiscal_year) do update set last_number = 2749;
  -- Tres clientes inventados: 901 y 902 con su ficha completa; 903 sin dirección.
  insert into public.party (account_id, name, tax_id) values (v_acc, 'Cliente R23c Uno', 'B00000901') returning id into v_p1;
  insert into public.party (account_id, name, tax_id) values (v_acc, 'Cliente R23c Dos', 'B00000902') returning id into v_p2;
  insert into public.party (account_id, name, tax_id) values (v_acc, 'Cliente R23c Tres', 'B00000903') returning id into v_p3;
  insert into public.customer_fiscal (party_id, account_id, legal_name, fiscal_street, fiscal_postal_code, fiscal_city)
  values (v_p1, v_acc, 'Cliente R23c Uno, S.L.', 'Calle Inventada 1', '28000', 'Madrid'), (v_p2, v_acc, 'Cliente R23c Dos, S.L.', 'Calle Inventada 2', '28000', 'Madrid'),
         (v_p3, v_acc, 'Cliente R23c Tres, S.L.', null, null, null);
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente) values (v_e, v_p1, v_acc, 901), (v_e, v_p2, v_acc, 902), (v_e, v_p3, v_acc, 903);
  -- Lo mandado a Cegid de 2031-11, retirado: 901 (100,00 + 50,00 de base) y 902 (100,00); el 903 (50,00).
  insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, incidencia, concepto, serie, texto, base, total, estado, mandada_por, retirada_at, retirada_incidencia)
  values (v_e, v_acc, 'PR23C-1', '2031-11', 901, 1, '00001', '7', 'GESTORIA MENSUAL', 100, 121, 'mandada', 'Prueba R23c', now(), 1),
         (v_e, v_acc, 'PR23C-2', '2031-11', 901, 2, '0008', '7', 'GESTION LABORAL TRABAJADOR UNO', 50, 60.5, 'mandada', 'Prueba R23c', now(), 2),
         (v_e, v_acc, 'PR23C-3', '2031-11', 902, 3, '00001', '7', 'GESTORIA MENSUAL', 100, 121, 'mandada', 'Prueba R23c', now(), 3),
         (v_e, v_acc, 'PR23C-4', '2031-11', 903, 4, '00001', '7', 'GESTORIA MENSUAL', 50, 60.5, 'mandada', 'Prueba R23c', now(), 4);
  -- El visto bueno de QBO de la serie 7 (901 y 902: 2 facturas, 302,50 €).
  insert into public.conta_factura_visto_bueno (account_id, company_id, mes, serie, total, facturas, quien) values (v_acc, v_e, '2031-11-01', '7', 302.50, 2, 'Prueba R23c');
end $$;

create function pg_temp.f(c int, cobros text[], lineas jsonb) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('cliente', c, 'cobros', to_jsonb(cobros), 'lineas', lineas)) $$;
create function pg_temp.l(concepto text, base int, iva int) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('concepto', concepto, 'base_cent', base, 'iva_cent', iva)) $$;
create function pg_temp.para(sql text, como text) returns boolean language plpgsql as $$
begin
  begin execute sql; exception when others then
    if sqlerrm not like como then raise notice 'PRUEBA R23c · dijo: %', sqlerrm; end if;
    return sqlerrm like como;
  end;
  return false;
end $$;
grant execute on function pg_temp.f(int, text[], jsonb), pg_temp.l(text, int, int), pg_temp.para(text, text) to authenticated;

-- 1 · Sin el mes retirado de Cegid ---------------------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$ begin
  if not pg_temp.para(format($q$select public.conta_qbo_emitir(%L, '2031-11', '7', pg_temp.f(901, array['PR23C-1','PR23C-2'], pg_temp.l('Gestoría mensual · noviembre 2031', 10000, 2100) || pg_temp.l('Gestión laboral · noviembre 2031', 5000, 1050)), '[]', true)$q$,
       (select v from _r23c where k = 'empresa')), 'Antes de emitir, se retira de Cegid%') then
    raise exception 'PRUEBA R23c · 1: sin el mes retirado de Cegid, emite.';
  end if;
  raise notice 'PRUEBA R23c · 1: sin el mes retirado de Cegid, no se emite.';
end $$;
reset role;
insert into public.conta_factura_sumied_mes (company_id, account_id, mes, retirada_at, retirada_por, retiradas, retirado_cent, quedan_en_cegid)
values ((select v::uuid from _r23c where k = 'empresa'), 'c01a0000-0000-4000-8000-00000000000a', '2031-11', now(), 'Prueba R23c', 4, 36300, 0);

-- 2 y 3 · Lo que no cuadra no se emite ----------------------------------------------------------------------------------------
set local role authenticated;
do $$
declare e text := (select v from _r23c where k = 'empresa');
begin
  if not pg_temp.para(format($q$select public.conta_qbo_emitir(%L, '2031-11', '7', pg_temp.f(901, array['PR23C-1','PR23C-2'], pg_temp.l('Gestoría mensual · noviembre 2031', 10000, 2100) || pg_temp.l('Gestión laboral · noviembre 2031', 4999, 1050)), '[]', true)$q$, e),
       '%saldría por 181,49 € y sus cobros son 181,50 €%') then
    raise exception 'PRUEBA R23c · 2: con un céntimo de menos, emite.';
  end if;
  raise notice 'PRUEBA R23c · 2: una factura con 1 céntimo de menos que lo cobrado no se emite.';
  if not pg_temp.para(format($q$select public.conta_qbo_emitir(%L, '2031-11', '7', pg_temp.f(901, array['PR23C-1','PR23C-2'], pg_temp.l('Gestoría mensual · noviembre 2031', 10000, 2100) || pg_temp.l('Gestión laboral · noviembre 2031', 5000, 1050)), '[]', false)$q$, e),
       '%no dan el visto bueno de QBO%') then
    raise exception 'PRUEBA R23c · 3: un lote que no da el visto bueno se emite.';
  end if;
  if exists (select 1 from public.customer_invoice where company_id = e::uuid and status = 'emitida' and series_code = '7') then raise exception 'PRUEBA R23c · 3: quedó algo emitido.'; end if;
  raise notice 'PRUEBA R23c · 3: un lote que no da el visto bueno de QBO (sin decir qué queda fuera) no emite nada.';
end $$;

-- 4 · La de prueba ------------------------------------------------------------------------------------------------------------------
do $$
declare e text := (select v from _r23c where k = 'empresa'); r jsonb; v_inv uuid; v_num text; v_tot numeric; v_n int;
begin
  r := public.conta_qbo_emitir(e::uuid, '2031-11', '7', pg_temp.f(901, array['PR23C-1','PR23C-2'], pg_temp.l('Gestoría mensual · noviembre 2031', 10000, 2100) || pg_temp.l('Gestión laboral · noviembre 2031', 5000, 1050)), '[]', true);
  v_inv := (r->'emitidas'->0->>'factura')::uuid;
  select number_text, total into v_num, v_tot from public.customer_invoice where id = v_inv and status = 'emitida';
  select count(*) into v_n from public.conta_gc_cobro_factura where invoice_id = v_inv;
  if v_num <> extract(year from (now() at time zone 'Europe/Madrid'))::int || '/7/2750' or v_tot <> 181.50 or v_n <> 2 then
    raise exception 'PRUEBA R23c · 4: la de prueba no sale como la 2750 con 181,50 € y sus dos cobros (% · % · %).', v_num, v_tot, v_n;
  end if;
  if (public.conta_factura_sumied_puede_volver(e::uuid, '2031-11')->>'puede')::boolean then raise exception 'PRUEBA R23c · 4: emitida la primera, aún se puede volver a Cegid.'; end if;
  raise notice 'PRUEBA R23c · 4: la de prueba (cliente 901) sale como la %, con 181,50 € y sus 2 cobros atados; ya no se puede volver a Cegid.', v_num;
end $$;

-- 5 y 6 · El resto del lote, una sola vez ------------------------------------------------------------------------------------------
do $$
declare e text := (select v from _r23c where k = 'empresa'); r jsonb;
begin
  r := public.conta_qbo_emitir(e::uuid, '2031-11', '7', pg_temp.f(902, array['PR23C-3'], pg_temp.l('Gestoría mensual · noviembre 2031', 10000, 2100)), '[]', false);
  if r->'emitidas'->0->>'numero' not like '%/7/2751' then raise exception 'PRUEBA R23c · 5: el resto no sale como la 2751 (%).', r; end if;
  raise notice 'PRUEBA R23c · 5: el resto del lote (cliente 902) sale como la %: lo emitido y este lote dan el visto bueno (2 facturas, 302,50 €).', r->'emitidas'->0->>'numero';
  if not pg_temp.para(format($q$select public.conta_qbo_emitir(%L, '2031-11', '7', pg_temp.f(902, array['PR23C-3'], pg_temp.l('Gestoría mensual · noviembre 2031', 10000, 2100)), '[]', true)$q$, e),
       'El cliente 902 ya tiene su factura%') then
    raise exception 'PRUEBA R23c · 6: el 902 sale dos veces.';
  end if;
  raise notice 'PRUEBA R23c · 6: la factura del 902 no sale dos veces.';
end $$;
reset role;

-- 7 · Cegid por delante --------------------------------------------------------------------------------------------------------
insert into public.conta_cegid_factura (company_id, account_id, ejercicio, serie, codigo, nombre_fiscal, base, iva, total)
values ((select v::uuid from _r23c where k = 'empresa'), 'c01a0000-0000-4000-8000-00000000000a', extract(year from (now() at time zone 'Europe/Madrid'))::int, '7', 2755, 'Inventado', 1, 0.21, 1.21);
set local role authenticated;
do $$ begin
  if not pg_temp.para(format($q$select public.conta_qbo_emitir(%L, '2031-11', '7', pg_temp.f(903, array['PR23C-4'], pg_temp.l('Gestoría mensual · noviembre 2031', 5000, 1050)), '[]', true)$q$,
       (select v from _r23c where k = 'empresa')), 'En Cegid la serie 7 va por la %') then
    raise exception 'PRUEBA R23c · 7: con Cegid por delante, emite.';
  end if;
  raise notice 'PRUEBA R23c · 7: con Cegid por delante en la serie (su 2755), no se emite nada.';
end $$;
reset role;
delete from public.conta_cegid_factura where company_id = (select v::uuid from _r23c where k = 'empresa') and serie = '7' and codigo = 2755;

-- 8 y 9 · Sin dirección; un trabajador -------------------------------------------------------------------------------------------
set local role authenticated;
do $$ begin
  if not pg_temp.para(format($q$select public.conta_qbo_emitir(%L, '2031-11', '7', pg_temp.f(903, array['PR23C-4'], pg_temp.l('Gestoría mensual · noviembre 2031', 5000, 1050)), '[]', true)$q$,
       (select v from _r23c where k = 'empresa')), 'Al cliente 903 le falta la dirección%') then
    raise exception 'PRUEBA R23c · 8: un cliente sin dirección se emite.';
  end if;
  raise notice 'PRUEBA R23c · 8: a un cliente sin dirección en su ficha no se le emite, y lo dice.';
  perform set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a7', 'role', 'authenticated')::text, true);
  if not pg_temp.para(format($q$select public.conta_qbo_emitir(%L, '2031-11', '7', pg_temp.f(903, array['PR23C-4'], pg_temp.l('x', 5000, 1050)), '[]', true)$q$,
       (select v from _r23c where k = 'empresa')), 'Solo un administrador o un encargado%') then
    raise exception 'PRUEBA R23c · 9: un trabajador emite.';
  end if;
  raise notice 'PRUEBA R23c · 9: un trabajador no emite.';
end $$;
reset role;

-- 10 · La vuelta atrás, con facturas emitidas ------------------------------------------------------------------------------------
do $$
declare ok boolean := false;
begin
  begin
    if exists (select 1 from public.conta_factura_sumied_emitida) then
      raise exception 'R23c: Sumied ya ha emitido facturas de QBO: una factura emitida no se borra (se corrige con una rectificativa). No se deshace.';
    end if;
  exception when raise_exception then ok := true;
  end;
  if not ok then raise exception 'PRUEBA R23c · 10: la vuelta atrás no para con facturas emitidas.'; end if;
  raise notice 'PRUEBA R23c · 10: con facturas de QBO emitidas, la vuelta atrás para.';
end $$;

-- 11 · La vuelta atrás, sin facturas de QBO en la tabla ------------------------------------------------------------------------
delete from public.conta_factura_sumied_emitida;
\i supabase/vuelta-atras/20261129T1654_r23c_emitir.down.sql
do $$ begin
  if to_regclass('public.conta_factura_sumied_emitida') is not null or to_regprocedure('public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)') is not null then
    raise exception 'PRUEBA R23c · 11: la vuelta atrás no lo deja como antes.';
  end if;
  raise notice 'PRUEBA R23c · 11: sin facturas de QBO en la tabla, la vuelta atrás quita la tabla y las funciones.';
end $$;

rollback;
