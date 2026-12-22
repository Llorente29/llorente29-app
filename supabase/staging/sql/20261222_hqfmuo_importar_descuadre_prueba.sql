-- supabase/staging/sql/20261222_hqfmuo_importar_descuadre_prueba.sql
--
-- SOLO STAGING / BASE LOCAL. Prueba de la 20261222T0700 (conta_diez_importar admite el descuadre de céntimos que ya viene de ERP10).
-- Todo en una transacción con ROLLBACK. Por sus caminos (regla 10): 1) cuadrado, como siempre y sin marca; 2) descuadrado 0,01 € y
-- 0,09 €: entra tal cual (importes intactos), validado, con la marca «descuadre-de-diez» y su diferencia; 3) descuadrado 0,50 €:
-- rechazado como antes; 4) una sola línea: rechazado; 5) la foto de Diez y la clave llevan los importes de Diez; 6) dos veces
-- lo mismo no duplica; 7) el límite (0,10 entra, 0,11 no); 8) la cadena de huellas; 9) el cierre mensual no se pone rojo por ellos. Todo inventado (T11).

begin;
do $$
declare
  a constant uuid := 'c0700000-0000-4000-8000-0000000000e1';
  c constant uuid := 'c0700000-0000-4000-8000-0000000000e2';
  v_run uuid; r jsonb; v_n int; v_d numeric; v_h numeric; v_ok boolean; b jsonb;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA descuadre: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  insert into public.accounts (id, name, slug, status, business_type, product_brand) values (a, 'Prueba descuadre', 'hqfmuo-descuadre', 'active', 'otra_actividad', 'sumied');
  insert into public.company (id, account_id, legal_name, setup_step) values (c, a, 'Prueba Descuadre, S.L.', 'hecho');
  insert into public.company_tax_profile (company_id, account_id, chart_kind, account_digits) values (c, a, 'pymes', 8);
  insert into public.import_run (account_id, company_id, program, kind, period_from, period_to)
  values (a, c, 'diez', 'historico', '2026-01-01', '2026-09-30') returning id into v_run;
  perform public.conta_diez_ejercicio(c, '2026', '2026-01-01', '2026-09-30');
  perform public.conta_diez_subcuentas(c, v_run, '[{"code":"40000901","nombre":"PROVEEDOR INVENTADO"},{"code":"60000000","nombre":"COMPRAS INVENTADAS"}]');

  r := public.conta_diez_importar(c, v_run, jsonb_build_array(
    jsonb_build_object('ejercicio','2026','serie',2,'numero',1,'fecha','2026-03-01','concepto','Cuadrado','tipoAsiento',2,'huella','h1','lineas',
      '[{"posicion":1,"cuenta":"60000000","debe":10000,"haber":0},{"posicion":2,"cuenta":"40000901","debe":0,"haber":10000}]'::jsonb),
    jsonb_build_object('ejercicio','2026','serie',2,'numero',2,'fecha','2026-03-02','concepto','Un céntimo','tipoAsiento',2,'huella','h2','lineas',
      '[{"posicion":1,"cuenta":"60000000","debe":10001,"haber":0},{"posicion":2,"cuenta":"40000901","debe":0,"haber":10000}]'::jsonb),
    jsonb_build_object('ejercicio','2026','serie',2,'numero',3,'fecha','2026-03-03','concepto','Nueve céntimos','tipoAsiento',2,'huella','h3','lineas',
      '[{"posicion":1,"cuenta":"60000000","debe":10000,"haber":0},{"posicion":2,"cuenta":"40000901","debe":0,"haber":10009}]'::jsonb),
    jsonb_build_object('ejercicio','2026','serie',2,'numero',4,'fecha','2026-03-04','concepto','Cincuenta céntimos','tipoAsiento',2,'huella','h4','lineas',
      '[{"posicion":1,"cuenta":"60000000","debe":10050,"haber":0},{"posicion":2,"cuenta":"40000901","debe":0,"haber":10000}]'::jsonb),
    jsonb_build_object('ejercicio','2026','serie',2,'numero',5,'fecha','2026-03-05','concepto','Una línea','tipoAsiento',2,'huella','h5','lineas',
      '[{"posicion":1,"cuenta":"60000000","debe":1,"haber":0}]'::jsonb)));
  if (r ->> 'traidos')::int <> 3 or jsonb_array_length(r -> 'rechazados') <> 2 then raise exception 'PRUEBA 1-4: %', r; end if;

  -- 1 · el cuadrado no lleva marca
  if exists (select 1 from public.journal_entry where company_id = c and external_number = '1' and reasons @> '[{"decision":"descuadre-de-diez"}]') then
    raise exception 'PRUEBA 1: el cuadrado no debe llevar marca.';
  end if;
  -- 2 · los dos de céntimos: validados, marca y diferencia, importes intactos
  select count(*) into v_n from public.journal_entry where company_id = c and external_number in ('2', '3') and status = 'validado'
     and reasons @> '[{"decision":"descuadre-de-diez"}]';
  if v_n <> 2 then raise exception 'PRUEBA 2: los dos de céntimos deben entrar validados y marcados (%).', v_n; end if;
  select sum(l.debit), sum(l.credit) into v_d, v_h from public.journal_line l join public.journal_entry e on e.id = l.entry_id where e.company_id = c and e.external_number = '3';
  if v_d <> 100.00 or v_h <> 100.09 then raise exception 'PRUEBA 2: importes tocados (% / %).', v_d, v_h; end if;
  if not exists (select 1 from public.journal_entry where company_id = c and external_number = '2' and reasons @> '[{"decision":"descuadre-de-diez","diferencia":0.01}]') then
    raise exception 'PRUEBA 2: falta la diferencia en la marca.';
  end if;
  -- 3 y 4 · rechazados con su motivo
  if not (r -> 'rechazados' @> '[{"clave":"2026/2/4"}]' and r -> 'rechazados' @> '[{"clave":"2026/2/5"}]') then raise exception 'PRUEBA 3-4: %', r; end if;
  if exists (select 1 from public.journal_entry where company_id = c and external_number in ('4', '5')) then raise exception 'PRUEBA 3-4: quedó algún rechazado.'; end if;
  -- 5 · la foto de Diez lleva los importes de Diez
  if (select total_credit from public.external_entry_snapshot where company_id = c and ext_number = 3) <> 100.09 then raise exception 'PRUEBA 5: foto.'; end if;
  -- 6 · otra vez lo mismo
  r := public.conta_diez_importar(c, v_run, jsonb_build_array(
    jsonb_build_object('ejercicio','2026','serie',2,'numero',3,'fecha','2026-03-03','concepto','Nueve céntimos','tipoAsiento',2,'huella','h3','lineas',
      '[{"posicion":1,"cuenta":"60000000","debe":10000,"haber":0},{"posicion":2,"cuenta":"40000901","debe":0,"haber":10009}]'::jsonb)));
  if (r ->> 'yaEstaban')::int <> 1 then raise exception 'PRUEBA 6: %', r; end if;

  -- 7 · El límite: 0,10 € entra, 0,11 € no
  r := public.conta_diez_importar(c, v_run, jsonb_build_array(
    jsonb_build_object('ejercicio','2026','serie',2,'numero',6,'fecha','2026-03-06','concepto','Diez céntimos','tipoAsiento',2,'huella','h6','lineas',
      '[{"posicion":1,"cuenta":"60000000","debe":10010,"haber":0},{"posicion":2,"cuenta":"40000901","debe":0,"haber":10000}]'::jsonb),
    jsonb_build_object('ejercicio','2026','serie',2,'numero',7,'fecha','2026-03-07','concepto','Once céntimos','tipoAsiento',2,'huella','h7','lineas',
      '[{"posicion":1,"cuenta":"60000000","debe":10011,"haber":0},{"posicion":2,"cuenta":"40000901","debe":0,"haber":10000}]'::jsonb)));
  if (r ->> 'traidos')::int <> 1 or not (r -> 'rechazados' @> '[{"clave":"2026/2/7"}]') then raise exception 'PRUEBA 7: %', r; end if;

  -- 8 · Cadena de huellas de lo traído (a mano: journal_cadena_comprobar pide usuario)
  select bool_and(x.prev_hash is not distinct from x.anterior and x.hash = public.journal_huella(x.prev_hash, public.journal_entry_canonico(x.id))) into v_ok
    from (select j.id, j.prev_hash, j.hash, lag(j.hash) over (order by j.chain_seq) as anterior
            from public.journal_entry j where j.company_id = c and j.chain_seq is not null) x;
  if not coalesce(v_ok, false) then raise exception 'PRUEBA 8: la cadena de huellas no es buena.'; end if;

  -- 9 · Cierre mensual: marzo no sale en rojo por los traídos con descuadre de origen; los cuenta aparte
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  b := public.conta_cierre_bloque_asientos(c, date '2026-03-01');
  if b::text like '%el libro no cuadra%' then raise exception 'PRUEBA 9: el cierre mensual se pone rojo: %', b; end if;
  if b::text not like '%traídos de ERP10 con descuadre de origen%' then raise exception 'PRUEBA 9: falta el aviso aparte: %', b; end if;
  raise notice 'PRUEBA descuadre: TODO BIEN';
end $$;
rollback;
