-- supabase/staging/sql/20261225_3870ds_reponer_en_cegid_prueba.sql
--
-- SOLO STAGING (y una base local). Prueba de la 20261225T2230 de 3870ds, con \i dentro de la transacción y ROLLBACK. En la gestoría del núcleo (semilla K02),
-- todo inventado (T11): dos asientos traídos de ERP10, uno de ellos borrado allí por error, y uno de Sumied.
--   1. Con la tabla vacía, todo como antes: sale el de Sumied y no los traídos (la cola, la pantalla y lo que se manda).
--   2. Con uno en la tabla, sale ese también, con su fecha y sus líneas; el otro traído, no.
--   3. Una vez: en ERP10, en duda o apuntado como salido, la cola no lo vuelve a coger.
--   4. Un usuario no lee la tabla. Se puede pasar dos veces. Y la vuelta atrás.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655'))
     or exists (select 1 from public.company where id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065') then
    raise exception 'PRUEBA 3870ds: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2'; v_y uuid; v_572 uuid; v_626 uuid; r record;
begin
  update public.conta_erp10_salida_empresa set encendida = false where company_id <> emp;
  insert into public.conta_erp10_salida_empresa (company_id, account_id, encendida, codigo_erp10, largo_subcuenta, desde, cambiado_por_nombre)
  values (emp, a, true, '99999', 8, '2026-12-01', 'prueba 3870ds') on conflict (company_id) do update set encendida = true, desde = '2026-12-01';
  delete from public.conta_erp10_facturas_fuera where company_id = emp;
  delete from public.account_connector where account_id = a and company_id = emp and connector_id = (select id from public.connector where code = 'erp10');
  insert into public.account_connector (account_id, connector_id, scope, company_id, status, external_account_id) select a, id, 'company', emp, 'connected', '99999' from public.connector where code = 'erp10';
  select id into v_y from public.fiscal_year where company_id = emp and date '2026-12-04' between starts_on and ends_on;
  v_572 := public._conta_cobro_cuenta(emp, '57200009', 'Banco de prueba', 'prueba 3870ds');
  v_626 := public._conta_cobro_cuenta(emp, '62600000', 'Servicios bancarios', 'prueba 3870ds');
  for r in select * from (values (1, 'migrated', 'diez', '2008'), (2, 'migrated', 'diez', '2009'), (3, 'manual', null, null)) t(n, tipo, prog, num) loop
    insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, status, confidence, reason, external_program, external_year, external_series, external_number)
    values (('e3870000-0000-4000-8000-0000000000e' || r.n)::uuid, a, emp, v_y, 3, date '2026-12-03' + r.n, 'REPONER/' || r.n, r.tipo, 'propuesto', 'seguro', 'Prueba 3870ds', r.prog,
            case when r.prog is not null then '2026' end, case when r.prog is not null then '3' end, r.num);
    insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, concept) values
      (a, emp, ('e3870000-0000-4000-8000-0000000000e' || r.n)::uuid, 1, v_626, r.n, 0, 'REPONER/' || r.n),
      (a, emp, ('e3870000-0000-4000-8000-0000000000e' || r.n)::uuid, 2, v_572, 0, r.n, 'REPONER/' || r.n);
    update public.journal_entry set status = 'validado', number = 9700 + r.n, validated_at = now() - interval '5 hours', hash = md5('rep' || r.n), chain_seq = 97000 + r.n
     where id = ('e3870000-0000-4000-8000-0000000000e' || r.n)::uuid;
  end loop;
  -- La primera salida y su igualado: sin ellos la cola no coge nada.
  insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, status, confidence, reason)
  values ('e3870000-0000-4000-8000-0000000000e9', a, emp, v_y, 3, '2026-12-02', 'EL PRIMERO', 'manual', 'propuesto', 'seguro', 'Prueba 3870ds');
  insert into public.conta_erp10_envio (account_id, company_id, entry_id, clase, estado, erp10_ejercicio, erp10_serie, erp10_documento, creado_en, cambiado_en)
  values (a, emp, 'e3870000-0000-4000-8000-0000000000e9', 'asiento', 'en_erp10', '2026', '1', 9701, now() - interval '4 hours', now() - interval '4 hours');
  insert into public.conta_erp10_igualado (account_id, company_id, mes, fichero, fecha_saldos, cuentas, con_diferencia, igualado_en) values (a, emp, '2026-12-01', 'prueba 3870ds', '2026-12-31', 1, 0, now());
end $$;

create function pg_temp.espera(p_paso text, p_es text, p_que text) returns void language plpgsql as $$
begin
  if p_es is distinct from p_que then raise exception 'PRUEBA 3870ds · %: sale «%», y se esperaba «%».', p_paso, p_es, p_que; end if;
  raise notice 'PRUEBA 3870ds · %: %. OK', p_paso, coalesce(p_que, 'nada');
end $$;
create function pg_temp.cola() returns text language sql as $$
  select coalesce(string_agg(e.concept, '|' order by e.concept), 'nada') from public.conta_erp10_cola(50) c join public.journal_entry e on e.id = c.entry_id where e.concept like 'REPONER/%' $$;
create function pg_temp.salen() returns text language sql as $$
  select coalesce(string_agg(concat_ws(' ', x ->> 'concepto', x ->> 'fecha', x #>> '{lineas,0,debe}'), '|' order by x ->> 'concepto'), 'nada')
    from jsonb_array_elements(public.conta_erp10_asientos_por_salir('c0e20000-0000-4000-8000-0000000000e2', '2026-12-01') -> 'asientos') x where x ->> 'concepto' like 'REPONER/%' $$;

select pg_temp.espera('0 · antes, la cola', pg_temp.cola(), 'REPONER/3');
\i supabase/migrations/20261225T2230_3870ds_frango_reponer_en_cegid.sql
\i supabase/migrations/20261225T2230_3870ds_frango_reponer_en_cegid.sql
select pg_temp.espera('1 · vacía, la cola', pg_temp.cola(), 'REPONER/3');
select pg_temp.espera('1 · vacía, lo que sale', split_part(pg_temp.salen(), ' ', 1), 'REPONER/3');
insert into public.conta_erp10_reponer (entry_id, account_id, company_id, motivo, pedido_por_nombre)
values ('e3870000-0000-4000-8000-0000000000e1', 'c0e20000-0000-4000-8000-0000000000e0', 'c0e20000-0000-4000-8000-0000000000e2', 'Borrado allí por error', 'prueba 3870ds');
select pg_temp.espera('2 · la cola', pg_temp.cola(), 'REPONER/1|REPONER/3');
select pg_temp.espera('2 · lo que sale', pg_temp.salen(), 'REPONER/1 2026-12-04 1.00|REPONER/3 2026-12-06 3.00');

insert into public.conta_erp10_envio (account_id, company_id, entry_id, clase, estado, creado_en, cambiado_en)
values ('c0e20000-0000-4000-8000-0000000000e0', 'c0e20000-0000-4000-8000-0000000000e2', 'e3870000-0000-4000-8000-0000000000e1', 'asiento', 'duda', now(), now());
select pg_temp.espera('3 · en duda', pg_temp.cola(), 'REPONER/3');
update public.conta_erp10_envio set estado = 'en_erp10', erp10_ejercicio = '2026', erp10_serie = '1', erp10_documento = 9702 where entry_id = 'e3870000-0000-4000-8000-0000000000e1';
select pg_temp.espera('3 · recién metido', pg_temp.cola(), 'REPONER/3');
select pg_temp.espera('3 · se apunta como salido',
  public.conta_erp10_lote_apuntar('c0e20000-0000-4000-8000-0000000000e2', '2026-12-01', '[{"nombre":"x","filas":1,"huella":"rep"}]', '[{"entry_id":"e3870000-0000-4000-8000-0000000000e1","clase":"asiento","huella":"rep"}]', 'prueba') ->> 'asientos', '1');
update public.conta_erp10_envio set cambiado_en = now() - interval '1 hour' where entry_id = 'e3870000-0000-4000-8000-0000000000e1';
select pg_temp.espera('3 · y ya no sale', pg_temp.cola() || ' ' || split_part(pg_temp.salen(), ' ', 1), 'REPONER/3 REPONER/3');

do $$ begin
  if has_table_privilege('authenticated', 'public.conta_erp10_reponer', 'select') or has_table_privilege('anon', 'public.conta_erp10_reponer', 'select')
     or not (select relrowsecurity from pg_class where oid = 'public.conta_erp10_reponer'::regclass) then raise exception 'PRUEBA 3870ds · 4: la tabla se puede leer desde fuera.'; end if;
end $$;
-- 5 · La 2240, sin la empresa de Frango, no hace nada: ni ella ni su vuelta atrás.
\i supabase/migrations/20261225T2240_3870ds_frango_soltar_28.sql
\i supabase/vuelta-atras/20261225T2240_3870ds_frango_soltar_28.down.sql
select pg_temp.espera('5 · la 2240 no toca a otra empresa', pg_temp.cola(), 'REPONER/3');
\i supabase/vuelta-atras/20261225T2230_3870ds_frango_reponer_en_cegid.down.sql
select pg_temp.espera('4 · vuelta atrás', pg_temp.cola() || ' ' || coalesce(to_regclass('public.conta_erp10_reponer')::text, 'sin tabla'), 'REPONER/3 sin tabla');
rollback;
