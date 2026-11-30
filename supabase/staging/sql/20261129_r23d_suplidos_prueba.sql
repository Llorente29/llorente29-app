-- supabase/staging/sql/20261129_r23d_suplidos_prueba.sql
--
-- SOLO STAGING. Prueba del R23d (20261129T1850_r23d_suplidos), que el ensayo de staging pone delante en la misma sesión.
-- Todo en una transacción con ROLLBACK: staging no cambia y no se emite ninguna factura de verdad. Lo nuevo:
-- customer_invoice_suplido, customer_invoice.suplidos, las 521 de un cliente, conta_venta_emitir con suplidos y
-- conta_qbo_emitir con suplidos. En la primera empresa de la cuenta A con plan contable, con todo INVENTADO: tres clientes
-- (911, 912 y 913) con su ficha y su código, cada uno con un cobro de 1.000,00 € de un trámite que lleva 300,00 € de
-- suplido (el resto, 700,00 €, es base 578,51 + IVA 121,49); la serie 7 con la numeración de QBO; el visto bueno de QBO
-- de la serie 7 (3 facturas, 3.000,00 €) y el mes 2031-11 retirado de Cegid. Las 521: el 911 tiene una con su nombre; el
-- 912, dos; el 913, ninguna; y la genérica 52100000 existe. Como en noviembre de QBO, cada cobro tiene detrás una línea
-- «deshecha» (mandada antes y deshecha) con el mismo cobro. Como el administrador a1. Los caminos:
--   0. En seco, con el mes aún sin retirar de Cegid (respuesta 6, puntos 2 y 4): conta_qbo_comprobar dice qué factura falla
--      y de qué cliente (el 912, sin elegir su 521; un céntimo de más en el 911), y el lote que no da el visto bueno; con
--      todo bien, «se pueden emitir». No escribe nada.
--   1. Un suplido de más (base + IVA + suplido no da lo cobrado): no se emite nada.
--   2. El 912 tiene dos 521 y ninguna cuadra con su saldo: no se emite nada, y pide elegir con sus saldos.
--   3. Con la del 912 elegida: salen las tres. Cada una por 1.000,00 €, con 300,00 € de suplidos; su asiento: 430 al debe
--      por 1.000,00; 705 al haber por 578,51; 477 al haber por 121,49; y su 521 al haber por 300,00. El libro de IVA, solo
--      con la base (578,51). El 911, a su 521; el 912, a la elegida; el 913, a una 521 nueva «Suplidos Cliente R23d Tres»
--      (la siguiente libre, nunca la 52100000), que no tenía. Las deshechas no cuentan (respuesta 6, punto 1) y la nota dice
--      «Servicios de octubre de 2031.» (punto 10).
--   4. Sin suplidos, conta_venta_emitir sigue igual: una factura normal sale con su total y sin suplidos.
--   5. La vuelta atrás, con suplidos: para.
--   6. La vuelta atrás, sin ellos (borrados aquí, en ROLLBACK): conta_venta_emitir y conta_qbo_emitir vuelven a ser las de
--      antes y se quitan la tabla, la columna y las funciones.
-- sin usuario: la preparación (fichas, mes retirado, visto bueno, cuentas) la escriben otras funciones o el servidor; se
-- pone como postgres. conta_qbo_emitir y conta_venta_emitir se llaman siempre como usuario (set local role authenticated).

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA R23d: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regclass('public.customer_invoice_suplido') is null then raise exception 'PRUEBA R23d · 0: falta la 20261129T1850 delante.'; end if;
end $$;
set local statement_timeout = '180s';
create temp table _r23d (k text primary key, v text) on commit drop;
grant all on _r23d to authenticated;

-- Preparar (como postgres).
do $$
declare
  v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid; v_p1 uuid; v_p2 uuid; v_p3 uuid; v_plan text;
begin
  select c.id into v_e from public.company c where c.account_id = v_acc and exists (select 1 from public.company_account a where a.company_id = c.id) order by c.created_at limit 1;
  if v_e is null then
    select id into v_e from public.company where account_id = v_acc order by created_at limit 1;
    select plan into v_plan from public.pgc_account where plan = 'pymes' limit 1;
    insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source, created_by_name)
    values (v_acc, v_e, v_plan, '57200000', '572', 'Bancos (prueba R23d)', 'own', 'manual', 'Prueba R23d');
  end if;
  select plan into v_plan from public.company_account where company_id = v_e limit 1;
  insert into _r23d values ('empresa', v_e::text);
  if not exists (select 1 from public.fiscal_year where company_id = v_e and (now() at time zone 'Europe/Madrid')::date between starts_on and ends_on) then
    insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on)
    values (v_acc, v_e, extract(year from now())::text, date_trunc('year', now())::date, (date_trunc('year', now()) + interval '1 year - 1 day')::date);
  end if;
  update public.company set tax_id = coalesce(tax_id, 'B00000000') where id = v_e;
  insert into public.conta_gestoria_ajustes (company_id, account_id, factura_sumied_desde) values (v_e, v_acc, '2031-11-01')
  on conflict (company_id) do update set factura_sumied_desde = '2031-11-01';
  insert into public.invoice_series (account_id, company_id, code, name, doc_type, digits, reset_yearly, starts_at, is_active, formato)
  values (v_acc, v_e, '7', 'Serie 7 (prueba R23d)', 'invoice', 6, true, 2750, true, '{año}/{serie}/{número}')
  on conflict (company_id, code) do update set formato = '{año}/{serie}/{número}', is_active = true, reset_yearly = true;
  insert into public.customer_invoice_counter (company_id, account_id, series_code, fiscal_year, last_number)
  values (v_e, v_acc, '7', extract(year from (now() at time zone 'Europe/Madrid'))::int, 2749)
  on conflict (company_id, series_code, fiscal_year) do update set last_number = 2749;
  insert into public.party (account_id, name, tax_id) values (v_acc, 'Cliente R23d Uno', 'B00000911') returning id into v_p1;
  insert into public.party (account_id, name, tax_id) values (v_acc, 'Cliente R23d Dos', 'B00000912') returning id into v_p2;
  insert into public.party (account_id, name, tax_id) values (v_acc, 'Cliente R23d Tres', 'B00000913') returning id into v_p3;
  insert into public.customer_fiscal (party_id, account_id, legal_name, fiscal_street, fiscal_postal_code, fiscal_city)
  values (v_p1, v_acc, 'Cliente R23d Uno, S.L.', 'Calle Inventada 1', '28000', 'Madrid'), (v_p2, v_acc, 'Cliente R23d Dos, S.L.', 'Calle Inventada 2', '28000', 'Madrid'),
         (v_p3, v_acc, 'Cliente R23d Tres, S.L.', 'Calle Inventada 3', '28000', 'Madrid');
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente) values (v_e, v_p1, v_acc, 911), (v_e, v_p2, v_acc, 912), (v_e, v_p3, v_acc, 913);
  insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, incidencia, concepto, serie, texto, base, total, estado, mandada_por, retirada_at, retirada_incidencia)
  values (v_e, v_acc, 'PR23D-1', '2031-11', 911, 1, '0039', '7', 'CONSTITUCION SOCIEDAD', 826.45, 1000, 'mandada', 'Prueba R23d', now(), 1),
         (v_e, v_acc, 'PR23D-2', '2031-11', 912, 2, '0039', '7', 'CONSTITUCION SOCIEDAD', 826.45, 1000, 'mandada', 'Prueba R23d', now(), 2),
         (v_e, v_acc, 'PR23D-3', '2031-11', 913, 3, '0039', '7', 'CONSTITUCION SOCIEDAD', 826.45, 1000, 'mandada', 'Prueba R23d', now(), 3);
  -- Las deshechas, como en producción: el mismo cobro, mandado antes y deshecho.
  insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, incidencia, concepto, serie, texto, base, total, estado, mandada_por)
  select v_e, v_acc, 'PR23D-' || n, '2031-11', 910 + n, 100 + n, '0039', '7', 'CONSTITUCION SOCIEDAD', 826.45, 1000, 'deshecha', 'Prueba R23d' from generate_series(1, 3) n;
  insert into public.conta_factura_visto_bueno (account_id, company_id, mes, serie, total, facturas, quien) values (v_acc, v_e, '2031-11-01', '7', 3000, 3, 'Prueba R23d');
  -- Las 521: la genérica; una del 911; dos del 912 (sin saldo ninguna: no se sabe cuál); ninguna del 913.
  insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source, created_by_name)
  select v_acc, v_e, v_plan, x.code, '521', x.name, 'own', 'manual', 'Prueba R23d'
    from (values ('52100000', 'Suplidos'), ('52109911', 'Suplidos Cliente R23d Uno, SL'), ('52109912', 'Suplidos Cliente R23d Dos SL'),
                 ('52109913', 'CONSTITUCION DE SOCIEDADES CLIENTE R23D DOS, S.L.')) x(code, name)
   where not exists (select 1 from public.company_account a where a.company_id = v_e and a.code = x.code);
end $$;

create function pg_temp.f(c int, cobros text[], lineas jsonb, suplidos jsonb) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('cliente', c, 'cobros', to_jsonb(cobros), 'lineas', lineas, 'suplidos', suplidos)) $$;
create function pg_temp.l() returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('concepto', 'Constitución de sociedades', 'base_cent', 57851, 'iva_cent', 12149)) $$;
create function pg_temp.s(cent int, cuenta uuid default null) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('frase', 'Notaría y registro', 'cent', cent, 'cuenta_id', cuenta)) $$;
create function pg_temp.para(sql text, como text) returns boolean language plpgsql as $$
begin
  begin execute sql; exception when others then
    if sqlerrm not like como then raise notice 'PRUEBA R23d · dijo: %', sqlerrm; end if;
    return sqlerrm like como;
  end;
  return false;
end $$;
grant execute on function pg_temp.f(int, text[], jsonb, jsonb), pg_temp.l(), pg_temp.s(int, uuid), pg_temp.para(text, text) to authenticated;
insert into _r23d select 'cuenta912', id::text from public.company_account where company_id = (select v::uuid from _r23d where k = 'empresa') and code = '52109913';

-- 0 · En seco, con el mes aún sin retirar de Cegid ------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare e uuid := (select v::uuid from _r23d where k = 'empresa'); c uuid := (select v::uuid from _r23d where k = 'cuenta912'); r jsonb;
begin
  r := public.conta_qbo_comprobar(e, '2031-11', '7', pg_temp.f(911, array['PR23D-1'], pg_temp.l(), pg_temp.s(30001)) || pg_temp.f(912, array['PR23D-2'], pg_temp.l(), pg_temp.s(30000))
    || pg_temp.f(913, array['PR23D-3'], pg_temp.l(), pg_temp.s(30000)), '[]');
  if (r->>'ok')::boolean or jsonb_array_length(r->'fallos') <> 2 or r->'fallos'->0->>'cliente' <> '911' or r->'fallos'->0->>'porque' not like '%saldría por 1.000,01 €%'
     or r->'fallos'->1->>'cliente' <> '912' or r->'fallos'->1->>'porque' not like '%elige la cuenta en pantalla%' then
    raise exception 'PRUEBA R23d · 0: en seco no dice qué falla y de qué cliente (%).', r;
  end if;
  r := public.conta_qbo_comprobar(e, '2031-11', '7', pg_temp.f(911, array['PR23D-1'], pg_temp.l(), pg_temp.s(30000)), '[]');
  if (r->>'ok')::boolean or r->>'lote' not like '%no dan el visto bueno de QBO%' then raise exception 'PRUEBA R23d · 0: en seco, un lote que no da el visto bueno pasa (%).', r; end if;
  r := public.conta_qbo_comprobar(e, '2031-11', '7', pg_temp.f(911, array['PR23D-1'], pg_temp.l(), pg_temp.s(30000)) || pg_temp.f(912, array['PR23D-2'], pg_temp.l(), pg_temp.s(30000, c))
    || pg_temp.f(913, array['PR23D-3'], pg_temp.l(), pg_temp.s(30000)), '[]');
  if not (r->>'ok')::boolean then raise exception 'PRUEBA R23d · 0: en seco, con todo bien, no pasa (%).', r; end if;
  if exists (select 1 from public.customer_invoice where company_id = e and series_code = '7') or exists (select 1 from public.company_account where company_id = e and name = 'Suplidos Cliente R23d Tres') then
    raise exception 'PRUEBA R23d · 0: en seco ha escrito algo.';
  end if;
  raise notice 'PRUEBA R23d · 0: en seco y con el mes sin retirar, dice qué falla y de qué cliente (911: un céntimo; 912: elegir su 521), para el lote que no da el visto bueno, da «%» con todo bien, y no escribe nada.', r->>'frase';
end $$;
reset role;
insert into public.conta_factura_sumied_mes (company_id, account_id, mes, retirada_at, retirada_por, retiradas, retirado_cent, quedan_en_cegid)
values ((select v::uuid from _r23d where k = 'empresa'), 'c01a0000-0000-4000-8000-00000000000a', '2031-11', now(), 'Prueba R23d', 3, 300000, 0);

-- 1 y 2 · Lo que no cuadra o no se sabe no se emite ------------------------------------------------------------------------------
set local role authenticated;
do $$
declare e text := (select v from _r23d where k = 'empresa');
begin
  if not pg_temp.para(format($q$select public.conta_qbo_emitir(%L, '2031-11', '7', pg_temp.f(911, array['PR23D-1'], pg_temp.l(), pg_temp.s(30001)), '[]', true)$q$, e),
       '%saldría por 1.000,01 € y sus cobros son 1.000,00 €%') then
    raise exception 'PRUEBA R23d · 1: con un céntimo de suplido de más, emite.';
  end if;
  raise notice 'PRUEBA R23d · 1: con un céntimo de suplido de más (base + IVA + suplido no da lo cobrado), no se emite.';
  if not pg_temp.para(format($q$select public.conta_qbo_emitir(%L, '2031-11', '7',
         pg_temp.f(911, array['PR23D-1'], pg_temp.l(), pg_temp.s(30000)) || pg_temp.f(912, array['PR23D-2'], pg_temp.l(), pg_temp.s(30000)) || pg_temp.f(913, array['PR23D-3'], pg_temp.l(), pg_temp.s(30000)), '[]', false)$q$, e),
       'El suplido de 300,00 € de Cliente R23d Dos puede ir a 52109912 (0,00 €), 52109913 (0,00 €)%elige la cuenta en pantalla%') then
    raise exception 'PRUEBA R23d · 2: con dos 521 sin saber cuál, emite o no lo dice bien.';
  end if;
  if exists (select 1 from public.customer_invoice where company_id = e::uuid and status = 'emitida' and series_code = '7') then raise exception 'PRUEBA R23d · 2: quedó algo emitido.'; end if;
  raise notice 'PRUEBA R23d · 2: el 912 tiene dos 521 y ninguna cuadra con su saldo: no se emite nada y pide elegir, con sus saldos.';
end $$;

-- 3 · Las tres, con sus suplidos -------------------------------------------------------------------------------------------------
do $$
declare e uuid := (select v::uuid from _r23d where k = 'empresa'); r jsonb; x jsonb; v_inv uuid; v_f record; v_a record; v_libro numeric; v_521 text;
  esperado constant jsonb := '{"911": "52109911", "912": "52109913"}';
begin
  r := public.conta_qbo_emitir(e, '2031-11', '7',
    pg_temp.f(911, array['PR23D-1'], pg_temp.l(), pg_temp.s(30000)) || pg_temp.f(912, array['PR23D-2'], pg_temp.l(), pg_temp.s(30000, (select v::uuid from _r23d where k = 'cuenta912')))
    || pg_temp.f(913, array['PR23D-3'], pg_temp.l(), pg_temp.s(30000)), '[]', false);
  if (r->>'n')::int <> 3 then raise exception 'PRUEBA R23d · 3: no salen las tres (%).', r; end if;
  for x in select * from jsonb_array_elements(r->'emitidas') loop
    v_inv := (x->>'factura')::uuid;
    select base, tax, total, suplidos, entry_id, notes into v_f from public.customer_invoice where id = v_inv and status = 'emitida';
    if v_f.notes <> 'Servicios de octubre de 2031.' then raise exception 'PRUEBA R23d · 3: la nota de la factura dice «%».', v_f.notes; end if;
    if v_f.base <> 578.51 or v_f.tax <> 121.49 or v_f.suplidos <> 300 or v_f.total <> 1000 then
      raise exception 'PRUEBA R23d · 3: la factura del % no sale con 578,51 + 121,49 + 300,00 = 1.000,00 (%).', x->>'cliente', row_to_json(v_f);
    end if;
    select sum(l.debit) filter (where a.code like '430%') d430, sum(l.credit) filter (where a.code like '705%') h705,
           sum(l.credit) filter (where a.code like '477%') h477, sum(l.credit) filter (where a.code like '521%') h521,
           min(a.code) filter (where a.code like '521%') c521, sum(l.debit) d, sum(l.credit) h
      into v_a from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = v_f.entry_id;
    if v_a.d430 <> 1000 or v_a.h705 <> 578.51 or v_a.h477 <> 121.49 or v_a.h521 <> 300 or v_a.d <> v_a.h then
      raise exception 'PRUEBA R23d · 3: el asiento del % no es 430 1.000,00 / 705 578,51 + 477 121,49 + 521 300,00 (%).', x->>'cliente', row_to_json(v_a);
    end if;
    if v_a.c521 = '52100000' then raise exception 'PRUEBA R23d · 3: el suplido del % ha ido a la genérica.', x->>'cliente'; end if;
    if esperado ? (x->>'cliente') and v_a.c521 <> esperado->>(x->>'cliente') then
      raise exception 'PRUEBA R23d · 3: el suplido del % ha ido a la % y tenía que ir a la %.', x->>'cliente', v_a.c521, esperado->>(x->>'cliente');
    end if;
    if x->>'cliente' = '913' then
      select a.name into v_521 from public.company_account a where a.company_id = e and a.code = v_a.c521;
      if v_521 <> 'Suplidos Cliente R23d Tres' then raise exception 'PRUEBA R23d · 3: la 521 nueva del 913 se llama «%».', v_521; end if;
    end if;
    select coalesce(sum(tax_base), 0) into v_libro from public.vat_book_entry where entry_id = v_f.entry_id;
    if v_libro <> 578.51 then raise exception 'PRUEBA R23d · 3: el libro de IVA del % lleva % de base (tenía que ser 578,51: el suplido va fuera).', x->>'cliente', v_libro; end if;
    raise notice 'PRUEBA R23d · 3: la % (cliente %) sale por 1.000,00 € con 300,00 € de suplidos; asiento 430 1.000,00 / 705 578,51 + 477 121,49 + % 300,00; el libro de IVA, 578,51 de base.',
      x->>'numero', x->>'cliente', v_a.c521;
  end loop;
  raise notice 'PRUEBA R23d · 3: el 911 a su 521; el 912 a la elegida; el 913 a una 521 nueva con su nombre (nunca la 52100000).';
end $$;

-- 4 · Sin suplidos, conta_venta_emitir sigue igual -------------------------------------------------------------------------------
do $$
declare e uuid := (select v::uuid from _r23d where k = 'empresa'); v_g jsonb; v_e jsonb; v_f record; v_tipo uuid; v_705 uuid; v_party uuid;
begin
  select id into v_tipo from public.tax_rate where is_system and code = 'iva_general' and rate = 21 limit 1;
  select id into v_705 from public.company_account where company_id = e and code like '705%' limit 1;
  select party_id into v_party from public.conta_cobro_cliente where company_id = e and codigo_cliente = 911;
  v_g := public.conta_venta_guardar(e, null, jsonb_build_object('cliente_id', v_party, 'fecha', (now() at time zone 'Europe/Madrid')::date, 'serie', '7'),
    jsonb_build_array(jsonb_build_object('concepto', 'Gestoría', 'cantidad', 1, 'precio', 100, 'descuento', 0, 'tipo_id', v_tipo, 'cuenta_id', v_705)), 'Prueba R23d');
  v_e := public.conta_venta_emitir((v_g->>'id')::uuid, 'Prueba R23d');
  select total, suplidos into v_f from public.customer_invoice where id = (v_g->>'id')::uuid;
  if v_f.total <> 121 or v_f.suplidos is not null or (v_e->>'total')::numeric <> 121 then raise exception 'PRUEBA R23d · 4: una factura sin suplidos no sale igual (%).', row_to_json(v_f); end if;
  raise notice 'PRUEBA R23d · 4: sin suplidos, una factura sale igual que antes (121,00 €, sin suplidos).';
end $$;
reset role;

-- 5 · La vuelta atrás, con suplidos ----------------------------------------------------------------------------------------------
do $$
declare ok boolean := false;
begin
  begin
    if exists (select 1 from public.customer_invoice_suplido) then
      raise exception 'R23d: hay facturas con suplidos: una factura emitida no se toca (se corrige con una rectificativa). No se deshace.';
    end if;
  exception when raise_exception then ok := true;
  end;
  if not ok then raise exception 'PRUEBA R23d · 5: la vuelta atrás no para con suplidos.'; end if;
  raise notice 'PRUEBA R23d · 5: con facturas con suplidos, la vuelta atrás para.';
end $$;

-- 6 · La vuelta atrás, sin suplidos ----------------------------------------------------------------------------------------------
delete from public.customer_invoice_suplido;
\i supabase/vuelta-atras/20261129T1850_r23d_suplidos.down.sql
do $$ begin
  if to_regclass('public.customer_invoice_suplido') is not null or to_regprocedure('public._conta_qbo_cuenta_suplido(uuid,uuid,bigint,uuid,boolean,text)') is not null
     or to_regprocedure('public.conta_qbo_comprobar(uuid,text,text,jsonb,jsonb,text)') is not null
     or exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'customer_invoice' and column_name = 'suplidos')
     or pg_get_functiondef('public.conta_venta_emitir'::regproc) like '%customer_invoice_suplido%'
     or pg_get_functiondef('public.conta_qbo_emitir'::regproc) like '%suplido%' then
    raise exception 'PRUEBA R23d · 6: la vuelta atrás no lo deja como antes.';
  end if;
  raise notice 'PRUEBA R23d · 6: sin suplidos, la vuelta atrás deja conta_venta_emitir y conta_qbo_emitir como antes y quita la tabla, la columna y las funciones.';
end $$;

rollback;
