-- supabase/staging/sql/20261221_hqfmuo_importar_renumera_prueba.sql
--
-- SOLO STAGING / BASE LOCAL. Prueba de la 20261221T1700 (conta_diez_importar renumera si choca). Todo en una transacción con ROLLBACK.
-- Por sus caminos (regla 10): 1) sin asientos de Sumied en la serie, entra con el número de Diez (igual que antes); 2) con asientos
-- de Sumied validados en la serie 1 (hasta el 61) y en la 2 (hasta el 22), el de Diez 1/1 entra como 62 y el 2/1 como 23, con su
-- clave de Diez intacta y el motivo «renumerado»; 3) otra serie sin asientos de Sumied no se desplaza; 4) traerlo otra vez no
-- duplica ni renumera; 5) los asientos de Sumied no cambian; 6) la cadena de huellas sigue buena; 7) el desplazamiento es estable aunque Sumied valide entre dos llamadas; 8) lo traído con su número (0) sigue con 0. Todo inventado (T11).

begin;
do $$
declare
  a constant uuid := 'c0700000-0000-4000-8000-0000000000b1';
  c constant uuid := 'c0700000-0000-4000-8000-0000000000b2';
  v_run uuid; v_y uuid; r jsonb; v_n int; v_num int; v_ok boolean;
  v_seq int := 0; v_prev text; v_id uuid; v_hash text; i int; s int;
  l1 jsonb := '[{"posicion":1,"cuenta":"60000000","debe":10000,"haber":0},{"posicion":2,"cuenta":"40000901","debe":0,"haber":10000}]';
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA renumera: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  insert into public.accounts (id, name, slug, status, business_type, product_brand) values (a, 'Prueba renumera', 'hqfmuo-renumera', 'active', 'otra_actividad', 'sumied');
  insert into public.company (id, account_id, legal_name, setup_step) values (c, a, 'Prueba Renumera, S.L.', 'hecho');
  insert into public.company_tax_profile (company_id, account_id, chart_kind, account_digits) values (c, a, 'pymes', 8);
  insert into public.import_run (account_id, company_id, program, kind, period_from, period_to)
  values (a, c, 'diez', 'historico', '2026-01-01', '2026-09-30') returning id into v_run;
  perform public.conta_diez_subcuentas(c, v_run, '[{"code":"40000901","nombre":"PROVEEDOR INVENTADO"},{"code":"60000000","nombre":"COMPRAS INVENTADAS"}]');
  -- Ejercicio mixto 2026 con corte 30/09 (como la ficha real)
  insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on, status, origin, origin_program, imported_until)
  values (a, c, '2026', '2026-01-01', '2026-12-31', 'open', 'mixed', 'diez', '2026-09-30') returning id into v_y;

  -- Asientos de Sumied ya validados: serie 1 del 1 al 61, serie 2 del 1 al 22
  for s in 1..2 loop
    for i in 1..(case when s = 1 then 61 else 22 end) loop
      insert into public.journal_entry (account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, status, created_by_name)
      values (a, c, v_y, s, date '2026-10-01' + (i % 28), 'Asiento inventado ' || s || '/' || i, 'manual', 'borrador', 'prueba') returning id into v_id;
      insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit)
      select a, c, v_id, p, (select id from public.company_account where company_id = c and code = '40000901'), case when p = 1 then 10 else 0 end, case when p = 2 then 10 else 0 end from generate_series(1, 2) p;
      select chain_seq, hash into v_seq, v_prev from public.journal_entry where company_id = c and chain_seq is not null order by chain_seq desc limit 1;
      update public.journal_entry set number = i, status = 'validado', validated_at = now(), validated_by_name = 'prueba',
             chain_seq = coalesce(v_seq, 0) + 1, prev_hash = v_prev, hash = 'pendiente' where id = v_id;
      v_hash := public.journal_huella(v_prev, public.journal_entry_canonico(v_id));
      perform set_config('folvy.journal_huella', v_id::text, true);
      update public.journal_entry set hash = v_hash where id = v_id;
      perform set_config('folvy.journal_huella', '', true);
    end loop;
  end loop;

  -- 1 · Serie 3 sin asientos de Sumied: entra con su número (3/5)
  r := public.conta_diez_importar(c, v_run, jsonb_build_array(jsonb_build_object('ejercicio','2026','serie',3,'numero',5,'fecha','2026-03-01','concepto','Inventado 3/5','tipoAsiento',1,'huella','h-35','lineas',l1)));
  if (r ->> 'traidos')::int <> 1 then raise exception 'PRUEBA 1: %', r; end if;
  select number into v_num from public.journal_entry where company_id = c and external_series = '3' and external_number = '5';
  if v_num <> 5 then raise exception 'PRUEBA 1: debía entrar con el 5 y entró con %', v_num; end if;
  if exists (select 1 from public.journal_entry where company_id = c and external_series = '3' and reasons @> '[{"decision":"renumerado"}]') then
    raise exception 'PRUEBA 1: no debía llevar motivo renumerado.';
  end if;

  -- 2 · Series 1 y 2 con asientos de Sumied: se desplazan
  r := public.conta_diez_importar(c, v_run, jsonb_build_array(
    jsonb_build_object('ejercicio','2026','serie',1,'numero',1,'fecha','2026-01-02','concepto','Inventado 1/1','tipoAsiento',1,'huella','h-11','lineas',l1),
    jsonb_build_object('ejercicio','2026','serie',1,'numero',2,'fecha','2026-01-03','concepto','Inventado 1/2','tipoAsiento',1,'huella','h-12','lineas',l1),
    jsonb_build_object('ejercicio','2026','serie',2,'numero',1,'fecha','2026-01-04','concepto','Inventado 2/1','tipoAsiento',2,'huella','h-21','lineas',l1)));
  if (r ->> 'traidos')::int <> 3 or jsonb_array_length(r -> 'rechazados') <> 0 then raise exception 'PRUEBA 2: %', r; end if;
  select number into v_num from public.journal_entry where company_id = c and external_series = '1' and external_number = '1';
  if v_num <> 62 then raise exception 'PRUEBA 2: 1/1 debía ser 62 y es %', v_num; end if;
  select number into v_num from public.journal_entry where company_id = c and external_series = '1' and external_number = '2';
  if v_num <> 63 then raise exception 'PRUEBA 2: 1/2 debía ser 63 y es %', v_num; end if;
  select number into v_num from public.journal_entry where company_id = c and external_series = '2' and external_number = '1';
  if v_num <> 23 then raise exception 'PRUEBA 2: 2/1 debía ser 23 y es %', v_num; end if;
  if not exists (select 1 from public.journal_entry where company_id = c and external_series = '1' and external_number = '1'
                    and reasons @> '[{"decision":"renumerado","numero_diez":1,"numero_sumied":62}]' and status = 'validado') then
    raise exception 'PRUEBA 2: falta el motivo renumerado o no está validado.';
  end if;
  if not exists (select 1 from public.external_entry_snapshot where company_id = c and ext_series = '1' and ext_number = 1) then
    raise exception 'PRUEBA 2: la foto de Diez debe llevar el número de Diez (1).';
  end if;

  -- 3 · Dos veces lo mismo: no duplica ni renumera
  r := public.conta_diez_importar(c, v_run, jsonb_build_array(
    jsonb_build_object('ejercicio','2026','serie',1,'numero',1,'fecha','2026-01-02','concepto','Inventado 1/1','tipoAsiento',1,'huella','h-11','lineas',l1)));
  if (r ->> 'yaEstaban')::int <> 1 or (r ->> 'traidos')::int <> 0 then raise exception 'PRUEBA 3: %', r; end if;

  -- 4 · Los de Sumied, intactos (61 y 22) y sin duplicados de número
  select count(*) into v_n from public.journal_entry where company_id = c and source_type = 'manual' and number between 1 and 61 and series = 1;
  if v_n <> 61 then raise exception 'PRUEBA 4: los de Sumied cambiaron (%)', v_n; end if;
  select count(*) into v_n from (select series, number from public.journal_entry where company_id = c and number is not null group by 1, 2 having count(*) > 1) x;
  if v_n <> 0 then raise exception 'PRUEBA 4: números repetidos.'; end if;

  -- 5 · Una nueva de Sumied sigue con el mayor + 1
  select coalesce(max(number), 0) + 1 into v_num from public.journal_entry where company_id = c and series = 1;
  if v_num <> 64 then raise exception 'PRUEBA 5: el siguiente de Sumied sería %', v_num; end if;

  -- 7 · Estable: Sumied valida otro (el 64) entre dos llamadas; el de Diez 1/10 sigue con el mismo desplazamiento (71), no con +64
  insert into public.journal_entry (account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, status, created_by_name)
  values (a, c, v_y, 1, '2026-10-30', 'Asiento inventado nuevo', 'manual', 'borrador', 'prueba') returning id into v_id;
  insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit)
  select a, c, v_id, p, (select id from public.company_account where company_id = c and code = '40000901'), case when p = 1 then 10 else 0 end, case when p = 2 then 10 else 0 end from generate_series(1, 2) p;
  select chain_seq, hash into v_seq, v_prev from public.journal_entry where company_id = c and chain_seq is not null order by chain_seq desc limit 1;
  update public.journal_entry set number = 64, status = 'validado', validated_at = now(), validated_by_name = 'prueba',
         chain_seq = v_seq + 1, prev_hash = v_prev, hash = 'pendiente' where id = v_id;
  v_hash := public.journal_huella(v_prev, public.journal_entry_canonico(v_id));
  perform set_config('folvy.journal_huella', v_id::text, true);
  update public.journal_entry set hash = v_hash where id = v_id;
  perform set_config('folvy.journal_huella', '', true);
  r := public.conta_diez_importar(c, v_run, jsonb_build_array(
    jsonb_build_object('ejercicio','2026','serie',1,'numero',10,'fecha','2026-01-05','concepto','Inventado 1/10','tipoAsiento',1,'huella','h-110','lineas',l1)));
  select number into v_num from public.journal_entry where company_id = c and external_series = '1' and external_number = '10';
  if v_num is distinct from 71 then raise exception 'PRUEBA 7: 1/10 debía ser 71 y es % (%)', v_num, r; end if;

  -- 8 · Histórico traído con su número (desplazamiento 0), luego Sumied valida, luego otro de Diez que no choca: sigue con 0
  r := public.conta_diez_importar(c, v_run, jsonb_build_array(
    jsonb_build_object('ejercicio','2026','serie',4,'numero',1,'fecha','2026-01-06','concepto','Inventado 4/1','tipoAsiento',3,'huella','h-41','lineas',l1)));
  insert into public.journal_entry (account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, status, created_by_name)
  values (a, c, v_y, 4, '2026-10-31', 'Asiento inventado serie 4', 'manual', 'borrador', 'prueba') returning id into v_id;
  insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit)
  select a, c, v_id, p, (select id from public.company_account where company_id = c and code = '40000901'), case when p = 1 then 10 else 0 end, case when p = 2 then 10 else 0 end from generate_series(1, 2) p;
  select chain_seq, hash into v_seq, v_prev from public.journal_entry where company_id = c and chain_seq is not null order by chain_seq desc limit 1;
  update public.journal_entry set number = 2, status = 'validado', validated_at = now(), validated_by_name = 'prueba',
         chain_seq = v_seq + 1, prev_hash = v_prev, hash = 'pendiente' where id = v_id;
  v_hash := public.journal_huella(v_prev, public.journal_entry_canonico(v_id));
  perform set_config('folvy.journal_huella', v_id::text, true);
  update public.journal_entry set hash = v_hash where id = v_id;
  perform set_config('folvy.journal_huella', '', true);
  r := public.conta_diez_importar(c, v_run, jsonb_build_array(
    jsonb_build_object('ejercicio','2026','serie',4,'numero',9,'fecha','2026-01-07','concepto','Inventado 4/9','tipoAsiento',3,'huella','h-49','lineas',l1)));
  select number into v_num from public.journal_entry where company_id = c and external_series = '4' and external_number = '9';
  if v_num is distinct from 9 then raise exception 'PRUEBA 8: 4/9 debía seguir con su número (9) y es % (%)', v_num, r; end if;

  -- 6 · Cadena de huellas
  -- (journal_cadena_comprobar pide un usuario de la cuenta: se rehace a mano)
  select bool_and(x.prev_hash is not distinct from x.anterior and x.hash = public.journal_huella(x.prev_hash, public.journal_entry_canonico(x.id))) into v_ok
    from (select j.id, j.prev_hash, j.hash, lag(j.hash) over (order by j.chain_seq) as anterior
            from public.journal_entry j where j.company_id = c and j.chain_seq is not null) x;
  if not coalesce(v_ok, false) then raise exception 'PRUEBA 6: la cadena de huellas no es buena.'; end if;
  raise notice 'PRUEBA renumera: TODO BIEN';
end $$;
rollback;
