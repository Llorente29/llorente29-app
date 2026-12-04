-- supabase/staging/sql/20261209_a17c_revision_54_serie_3_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261209T0600 (A17c · la revisión de la factura de Contasimple del 54, que ya no existe, queda
-- sustituida), con \i dentro de la transacción y ROLLBACK: staging no cambia. Se crea DENTRO de la transacción lo mismo que la
-- prueba de la A17b (la cuenta y la empresa de QBO, el cobro del 13/11 del 54 con sus tres líneas mandadas, la 3/123 y la 1/2534,
-- inventados, T11) y se aplica la 1010 de la A17b: queda la revisión viva «bien» de la serie 3 del 54 que da el fallo.
--
--   1. Sin la empresa de QBO, la 0600 no hace nada.
--   2. Con la 1010 aplicada: la serie 3 del 54 tiene una revisión viva «bien» (el fallo del 03/12).
--   3. La guarda: con la corrección de la A17b deshecha (el 54 vuelve a tener factura de Contasimple), PARA sin tocar nada.
--   4. La 0600: la serie 3 del 54 sin revisión viva (una sustituida por la A17c); nada más cambia (correcciones, líneas,
--      decisiones, facturas, pendientes, las otras revisiones).
--   5. Otra vez: PARA (ya no hay revisión viva) sin tocar nada.
--   6. La vuelta atrás: todo EXACTAMENTE como en el paso 2, fila a fila.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA A17c: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
create function pg_temp.foto() returns table (t text, k text, v text) language sql as $$
  select 'dec', clave, to_jsonb(d)::text from public.conta_banco_decision d where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
  union all select 'parte', clave || '=' || factura, to_jsonb(p)::text from public.conta_banco_decision_parte p where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
  union all select 'fac', serie || '/' || codigo, to_jsonb(f)::text from public.conta_cegid_factura f where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
  union all select 'inc', id::text, to_jsonb(i)::text from public.conta_cegid_incidencia i where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
  union all select 'corr', id::text, to_jsonb(c)::text from public.conta_factura_correccion c where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
  union all select 'rev', id::text, to_jsonb(r)::text from public.conta_factura_revision r where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
  union all select 'pend', id::text, to_jsonb(p)::text from public.conta_factura_pendiente p where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
$$;

-- 1 · Sin la empresa de QBO, nada.
create temp table _cuenta1 on commit drop as select (select count(*) from public.conta_factura_revision where sustituido_at is null) r;
\i supabase/migrations/20261209T0600_a17c_revision_54_serie_3.sql
do $$ begin
  if (select r from _cuenta1) <> (select count(*) from public.conta_factura_revision where sustituido_at is null) then
    raise exception 'PRUEBA A17c · 1: la 0600 ha escrito algo sin la empresa de QBO.'; end if;
  raise notice 'PRUEBA A17c · 1: sin la empresa de QBO, la 0600 no hace nada. OK';
end $$;

-- 0 · Como en producción el 03/12, con datos inventados.
do $$
declare
  v_acc constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655'; v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_mov constant uuid := 'd026732c-0bdf-49ed-a3ab-9b8ccef46931'; v_k constant text := 'mov:d026732c-0bdf-49ed-a3ab-9b8ccef46931';
  v_ta uuid; v_st uuid; v_p uuid;
begin
  insert into public.accounts (id, name, slug) values (v_acc, 'Cuenta de prueba A17c', 'prueba-a17c-' || substr(md5(random()::text), 1, 8));
  insert into public.company (id, account_id, legal_name, tax_id) values (v_e, v_acc, 'Empresa de prueba A17b', 'B00000172');
  insert into public.user_profiles (user_id, account_id, role, active) values ('c01a0000-0000-4000-8000-0000000000a1', v_acc, 'admin', true);
  insert into public.conta_gestoria_ajustes (company_id, account_id, factura_sumied_desde) values (v_e, v_acc, date '2026-01-01');
  insert into public.invoice_series (account_id, company_id, code, name, doc_type, digits, reset_yearly, starts_at, is_active, formato)
  values (v_acc, v_e, '1', 'Serie 1', 'invoice', 6, true, 2535, true, '{año}/{serie}/{número}'), (v_acc, v_e, '3', 'Serie 3', 'invoice', 6, true, 124, true, '{año}/{serie}/{número}');
  insert into public.customer_invoice_counter (company_id, account_id, series_code, fiscal_year, last_number) values (v_e, v_acc, '1', 2026, 2534), (v_e, v_acc, '3', 2026, 123);
  -- El cliente 54 en Cegid y en Sumied (ficha con NIF y dirección), y sus dos facturas de Cegid del 14/10.
  insert into public.conta_cegid_cliente (company_id, account_id, codigo, nombre_fiscal, nif) values (v_e, v_acc, 54, 'CLIENTE DE PRUEBA A17B', 'B00000054');
  insert into public.party (account_id, name, tax_id) values (v_acc, 'Ficha de prueba A17b 54', 'B00000054') returning id into v_p;
  insert into public.customer_fiscal (party_id, account_id, legal_name, fiscal_street, fiscal_postal_code, fiscal_city) values (v_p, v_acc, 'Cliente de prueba A17b, S.L.', 'Calle Inventada 54', '28000', 'Madrid');
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente) values (v_e, v_p, v_acc, 54);
  insert into public.conta_cegid_factura (company_id, account_id, ejercicio, serie, codigo, cliente, fecha_cegid, base, iva, total, nombre_fiscal) values
    (v_e, v_acc, 2026, '1', 2534, 54, 20261014, 260.00, 54.60, 314.60, 'CLIENTE DE PRUEBA A17B'),
    (v_e, v_acc, 2026, '3', 123, 54, 20261014, 20.00, 4.20, 24.20, 'CLIENTE DE PRUEBA A17B');
  -- El cobro del banco del 13/11 (338,80 €), casado con la ficha, su decisión «facturar» y sus tres líneas mandadas el 30/11.
  insert into public.treasury_account (account_id, company_id, kind, name) values (v_acc, v_e, 'cash', 'Banco (prueba A17b)') returning id into v_ta;
  insert into public.bank_statement (account_id, company_id, treasury_account_id, source, format, period_from, period_to, movements_count, new_count, repeated_count, continuity, unchecked_reason)
  values (v_acc, v_e, v_ta, 'fichero', 'csv', '2026-11-01', '2026-11-30', 1, 1, 0, 'sin_saldo', 'Prueba A17b') returning id into v_st;
  insert into public.bank_movement (id, account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, fingerprint, soft_fingerprint)
  values (v_mov, v_acc, v_e, v_ta, v_st, '2026-11-13', '2026-11-13', 338.80, 'pa17b-' || v_mov, 'pa17b-' || v_mov);
  insert into public.conta_banco_cobro (movement_id, account_id, company_id, fecha, importe, via, estado, porque, mes, motor, party_id)
  values (v_mov, v_acc, v_e, '2026-11-13', 338.80, 'transferencia', 'casado', 'Prueba A17b', '2026-11-01', 'prueba', v_p);
  insert into public.conta_banco_decision (company_id, account_id, clave, decision, concepto, cliente, texto, factura, quien, at)
  values (v_e, v_acc, v_k, 'facturar', '00001', 54, null, null, 'Prueba A17b', timestamptz '2026-12-02 22:00:00+00');
  insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, incidencia, concepto, serie, texto, base, total, estado, mandada_por, mandada_at, origen_clave, movement_id, parte) values
    (v_e, v_acc, v_k, '2026-11', 54, 2, '00001', '1', 'Gestoría mensual (prueba)', 100.00, 121.00, 'mandada', 'Prueba', timestamptz '2026-11-30 18:24:44+00', v_k, v_mov, 'decision'),
    (v_e, v_acc, v_k || ':l2', '2026-11', 54, 3, '0008', '1', 'Laboral (prueba)', 160.00, 193.60, 'mandada', 'Prueba', timestamptz '2026-11-30 18:24:44+00', v_k, v_mov, 'decision'),
    (v_e, v_acc, v_k || ':l3', '2026-11', 54, 4, '0016', '3', 'Contasimple (prueba)', 20.00, 24.20, 'mandada', 'Prueba', timestamptz '2026-11-30 18:24:44+00', v_k, v_mov, 'decision');
  -- Sus revisiones de la serie 1 y la 3, «bien» (como en producción): las que no haya puesto ya el disparador al mandar.
  insert into public.conta_factura_revision (account_id, company_id, mes, serie, cliente, total, estado, frase, quien, at)
  select v_acc, v_e, date '2026-11-01', x.serie, 54, x.total, 'bien', null, 'Prueba A17b', timestamptz '2026-12-01 04:47:12+00'
    from (values ('1', 314.60), ('3', 24.20)) x(serie, total)
   where not exists (select 1 from public.conta_factura_revision r where r.company_id = v_e and r.mes = date '2026-11-01' and r.serie = x.serie and r.cliente = 54 and r.sustituido_at is null);
  -- Del 01/12, como en producción (las que puso el disparador llevan la hora de esta transacción).
  update public.conta_factura_revision set at = timestamptz '2026-12-01 04:47:12+00' where company_id = v_e and cliente = 54 and sustituido_at is null;
  if (select count(*) from public.conta_factura_revision where company_id = v_e and cliente = 54 and sustituido_at is null and estado = 'bien') <> 2 then
    raise exception 'PRUEBA A17c · 0: el 54 no tiene sus dos revisiones vivas «bien».'; end if;
  -- El visto bueno de la serie 1 (para «Emitir» en seco): una factura de 314,60 €.
  insert into public.conta_factura_visto_bueno (account_id, company_id, mes, serie, total, facturas, quien) values (v_acc, v_e, date '2026-11-01', '1', 314.60, 1, 'Prueba A17b');
  raise notice 'PRUEBA A17c · 0: como en producción el 03/12, con datos inventados';
end $$;

-- 2 · La 1010 de la A17b: deja viva la revisión «bien» de una factura de Contasimple que ya no existe.
\i supabase/migrations/20261203T1010_a17b_contasimple_54.sql
do $$ begin
  if (select count(*) from public.conta_factura_revision where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and mes = date '2026-11-01'
        and serie = '3' and cliente = 54 and sustituido_at is null and estado = 'bien') <> 1 then
    raise exception 'PRUEBA A17c · 2: después de la 1010, la serie 3 del 54 no tiene su revisión viva «bien».'; end if;
  raise notice 'PRUEBA A17c · 2: con la 1010, la serie 3 del 54 tiene una revisión viva «bien» sin factura (el fallo del 03/12). OK';
end $$;
create temp table _foto on commit drop as select * from pg_temp.foto();

-- 3 · La guarda: con la corrección de la A17b deshecha, PARA y no toca nada.
update public.conta_factura_correccion set deshecho_at = now() where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and clave = 'mov:d026732c-0bdf-49ed-a3ab-9b8ccef46931:l3';
savepoint guarda;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261209T0600_a17c_revision_54_serie_3.sql
\set guarda_fallo :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
\if :guarda_fallo
\echo 'PRUEBA A17c · 3: sin la corrección de la A17b, la 0600 para y no toca nada. OK'
\else
do $$ begin raise exception 'PRUEBA A17c · 3: sin la corrección de la A17b, la 0600 no ha parado.'; end $$;
\endif
update public.conta_factura_correccion set deshecho_at = null where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and clave = 'mov:d026732c-0bdf-49ed-a3ab-9b8ccef46931:l3';
do $$ begin
  if exists ((select * from pg_temp.foto() except select * from _foto) union all (select * from _foto except select * from pg_temp.foto())) then
    raise exception 'PRUEBA A17c · 3: la guarda ha dejado algo escrito.'; end if;
end $$;

-- 4 · La 0600.
\i supabase/migrations/20261209T0600_a17c_revision_54_serie_3.sql
do $$
declare v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
begin
  if exists (select 1 from public.conta_factura_revision where company_id = v_e and mes = date '2026-11-01' and serie = '3' and cliente = 54 and sustituido_at is null) then
    raise exception 'PRUEBA A17c · 4: la serie 3 del 54 sigue con una revisión viva.'; end if;
  if (select count(*) from public.conta_factura_revision where company_id = v_e and mes = date '2026-11-01' and serie = '3' and cliente = 54
        and sustituido_por = 'Ya no hay factura: su línea está en la 2026/3/123 (tanda A17c)' and sustituido_at is not null) <> 1 then
    raise exception 'PRUEBA A17c · 4: no hay exactamente una revisión sustituida por la A17c.'; end if;
  if exists (select * from pg_temp.foto() a where a.t <> 'rev' except select * from _foto where t <> 'rev')
     or exists (select * from _foto where t <> 'rev' except select * from pg_temp.foto() a where a.t <> 'rev') then
    raise exception 'PRUEBA A17c · 4: la 0600 ha tocado algo más que las revisiones.'; end if;
  if (select count(*) from ((select * from pg_temp.foto() where t = 'rev' except select * from _foto where t = 'rev')) d) <> 1 then
    raise exception 'PRUEBA A17c · 4: la 0600 ha cambiado más de una revisión.'; end if;
  raise notice 'PRUEBA A17c · 4: la revisión de la serie 3 del 54 queda sustituida; nada más cambia. OK';
end $$;

-- 5 · Otra vez: PARA.
savepoint otra_vez;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261209T0600_a17c_revision_54_serie_3.sql
\set otra_fallo :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint otra_vez;
\if :otra_fallo
\echo 'PRUEBA A17c · 5: otra vez, la 0600 para y no toca nada. OK'
\else
do $$ begin raise exception 'PRUEBA A17c · 5: la 0600 se ha aplicado dos veces.'; end $$;
\endif

-- 6 · La vuelta atrás: todo EXACTAMENTE como en el paso 2.
\i supabase/vuelta-atras/20261209T0600_a17c_revision_54_serie_3.down.sql
do $$
declare v_n int;
begin
  select count(*) into v_n from ((select * from pg_temp.foto() except select * from _foto) union all (select * from _foto except select * from pg_temp.foto())) d;
  if v_n <> 0 then raise exception 'PRUEBA A17c · 6: después de la vuelta atrás, % filas no son como antes.', v_n; end if;
  raise notice 'PRUEBA A17c · 6: la vuelta atrás lo deja todo exactamente como estaba, fila a fila. OK';
end $$;

rollback;
