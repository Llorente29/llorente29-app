-- supabase/staging/sql/20261226_fkssnv_frc1_asiento_visto_y_fianzas_prueba.sql
--
-- SOLO STAGING (y una base local). Prueba de la 20261226T1300 y la 1310 de fkssnv (FRC1), con \i dentro de la transacción y ROLLBACK. En la gestoría del
-- núcleo (semilla K02), todo inventado (T11): cinco asientos de factura sin registro de I.V.A.
--   1. Antes, ninguno sale: «no tiene su registro de IVA».
--   2. Con la 1300 sale como asiento la fianza (400 contra 260, y 410 contra 565), y nada más: siguen parados el que lleva un gasto, el que solo tiene cuentas
--      de tercero (sin fianza) y la fianza de una factura de venta. Se puede pasar dos veces.
--   3. La columna asiento_visto_en está, vacía, y un usuario no puede escribirla.
--   4. La 1310, sin la empresa de Frango, no hace nada. Y la vuelta atrás.
-- sin usuario: la cola lee conta_erp10_por_salir con el servicio; el permiso de la cuenta no cambia (belongs_to_account, el mismo texto que antes).
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655'))
     or exists (select 1 from public.company where id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065') then
    raise exception 'PRUEBA FRC1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2'; v_y uuid; r record; v_id uuid;
begin
  insert into public.conta_erp10_salida_empresa (company_id, account_id, encendida, codigo_erp10, largo_subcuenta, desde, cambiado_por_nombre)
  values (emp, a, true, '99999', 8, '2026-12-01', 'prueba FRC1') on conflict (company_id) do update set encendida = true, desde = '2026-12-01';
  select id into v_y from public.fiscal_year where company_id = emp and date '2026-12-04' between starts_on and ends_on;
  for r in select * from (values
      (1, 'supplier_invoice', '40000091', '26000091'), (2, 'supplier_invoice', '41000091', '56500091'), (3, 'supplier_invoice', '40000091', '62600091'),
      (4, 'supplier_invoice', '40000091', '41000091'), (5, 'customer_invoice', '43000091', '56500091')) t(n, tipo, debe, haber) loop
    v_id := ('e3f10000-0000-4000-8000-0000000000e' || r.n)::uuid;
    insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, status, confidence, reason)
    values (v_id, a, emp, v_y, 2, date '2026-12-03' + r.n, 'FRC1/' || r.n, r.tipo, 'propuesto', 'seguro', 'Prueba FRC1');
    insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, concept) values
      (a, emp, v_id, 1, public._conta_cobro_cuenta(emp, r.debe, 'Inventada ' || r.debe, 'prueba FRC1'), r.n, 0, 'FRC1/' || r.n),
      (a, emp, v_id, 2, public._conta_cobro_cuenta(emp, r.haber, 'Inventada ' || r.haber, 'prueba FRC1'), 0, r.n, 'FRC1/' || r.n);
    update public.journal_entry set status = 'validado', number = 9710 + r.n, validated_at = now() - interval '5 hours', hash = md5('frc1' || r.n), chain_seq = 97100 + r.n where id = v_id;
  end loop;
end $$;

create function pg_temp.espera(p_paso text, p_es text, p_que text) returns void language plpgsql as $$
begin
  if p_es is distinct from p_que then raise exception 'PRUEBA FRC1 · %: sale «%», y se esperaba «%».', p_paso, p_es, p_que; end if;
  raise notice 'PRUEBA FRC1 · %: %. OK', p_paso, coalesce(p_que, 'nada');
end $$;
-- Lo que sale (y como qué) y lo que se queda por no tener su registro.
create function pg_temp.salen() returns text language sql as $$
  select concat('sale ', coalesce(string_agg(concat(p ->> 'concepto', ' ', p ->> 'clase'), '|' order by p ->> 'concepto') filter (where (p ->> 'sale')::boolean), 'nada'),
                ' · parados ', count(*) filter (where p -> 'avisos' ? 'Es una factura y no tiene su registro de IVA: no sale hasta que lo tenga.'))
    from jsonb_array_elements(public.conta_erp10_por_salir('c0e20000-0000-4000-8000-0000000000e2', '2026-12-01') -> 'partidas') p where p ->> 'concepto' like 'FRC1/%' $$;
create function pg_temp.mandan() returns text language sql as $$
  select coalesce(string_agg(concat_ws(' ', x ->> 'concepto', x ->> 'fecha', x #>> '{lineas,0,debe}'), '|' order by x ->> 'concepto'), 'nada')
    from jsonb_array_elements(public.conta_erp10_asientos_por_salir('c0e20000-0000-4000-8000-0000000000e2', '2026-12-01') -> 'asientos') x where x ->> 'concepto' like 'FRC1/%' $$;

select pg_temp.espera('1 · antes', pg_temp.salen(), 'sale nada · parados 5');
\i supabase/migrations/20261226T1300_fkssnv_frc1_asiento_visto_y_fianzas.sql
\i supabase/migrations/20261226T1300_fkssnv_frc1_asiento_visto_y_fianzas.sql
select pg_temp.espera('2 · las fianzas', pg_temp.salen(), 'sale FRC1/1 asiento|FRC1/2 asiento · parados 3');
select pg_temp.espera('2 · lo que se manda', pg_temp.mandan(), 'FRC1/1 2026-12-04 1.00|FRC1/2 2026-12-05 2.00');
select pg_temp.espera('3 · la columna, vacía', count(*) filter (where asiento_visto_en is not null)::text, '0') from public.conta_erp10_envio;
select pg_temp.espera('3 · un usuario no la escribe', has_column_privilege('authenticated', 'public.conta_erp10_envio', 'asiento_visto_en', 'update')::text, 'false');
\i supabase/migrations/20261226T1310_fkssnv_frc1_frango_soltar_dos.sql
\i supabase/vuelta-atras/20261226T1310_fkssnv_frc1_frango_soltar_dos.down.sql
\i supabase/vuelta-atras/20261226T1300_fkssnv_frc1_asiento_visto_y_fianzas.down.sql
select pg_temp.espera('4 · vuelta atrás', pg_temp.salen(), 'sale nada · parados 5');
rollback;
