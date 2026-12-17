-- supabase/staging/sql/20261217_syn1_vinculo_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de SYN1 (20261217T1700_y7i1ah_syn1_vinculo_erp10), que el ensayo pone delante en
-- la misma sesión. Todo en una transacción con ROLLBACK. Nombra lo nuevo: public.conta_erp10_vinculo,
-- public.conta_erp10_vinculo_apuntar(...) y public.conta_erp10_vinculo_rellenar(uuid).
--
-- Con una sociedad cualquiera de staging y documentos inventados (uuid al azar): el upsert es idempotente y no pierde lo sabido; el
-- origen no cambia; no caben dos vínculos para un documento ni dos documentos para una clave; cada modo exige lo suyo (sociedad: serie y
-- sin actividad; estimación: actividad y sin serie); y rellenar dos veces da lo mismo.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA SYN1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_erp10_vinculo_rellenar(uuid)') is null then raise exception 'PRUEBA SYN1 · 0: falta la 1700 delante.'; end if;
end $$;

do $$
declare
  c uuid; d1 uuid := gen_random_uuid(); d2 uuid := gen_random_uuid(); d3 uuid := gen_random_uuid(); e1 uuid := gen_random_uuid();
  v1 uuid; v2 uuid; r1 jsonb; r2 jsonb; n int; x record; fallo boolean;
begin
  select id into c from public.company order by id limit 1;
  if c is null then raise exception 'PRUEBA SYN1 · 1: no hay ninguna sociedad.'; end if;

  -- 1 · Estimación: se apunta sin número y después con él; el upsert no duplica ni pierde la huella de Sumied; el origen no cambia.
  v1 := public.conta_erp10_vinculo_apuntar(c, 'estimacion', 'emitida', 'customer_invoice', d1, 'sumied', 2026, null, 2, null, 'hs', null);
  select * into x from public.conta_erp10_vinculo where id = v1;
  if x.estado <> 'sin_numero' or x.numero is not null then raise exception 'PRUEBA SYN1 · 2: sin número debe quedar sin_numero (%)', x.estado; end if;
  v2 := public.conta_erp10_vinculo_apuntar(c, 'estimacion', 'emitida', 'customer_invoice', d1, 'erp10', 2026, null, 2, 2000000668, null, 'he');
  if v1 <> v2 then raise exception 'PRUEBA SYN1 · 3: el upsert debe devolver el mismo vínculo'; end if;
  select * into x from public.conta_erp10_vinculo where id = v1;
  if x.estado <> 'vinculado' or x.numero <> 2000000668 or x.origen <> 'sumied' or x.huella_sumied <> 'hs' or x.huella_erp10 <> 'he' then
    raise exception 'PRUEBA SYN1 · 4: tras el número debe quedar vinculado, con el origen y las dos huellas (%)', row_to_json(x);
  end if;
  select count(*) into n from public.conta_erp10_vinculo where company_id = c and doc_id = d1;
  if n <> 1 then raise exception 'PRUEBA SYN1 · 5: un documento, un vínculo (hay %)', n; end if;

  -- 2 · Una clave, un documento.
  fallo := false;
  begin perform public.conta_erp10_vinculo_apuntar(c, 'estimacion', 'emitida', 'customer_invoice', d2, 'sumied', 2026, null, 2, 2000000668, null, null);
  exception when unique_violation then fallo := true; end;
  if not fallo then raise exception 'PRUEBA SYN1 · 6: dos documentos con la misma clave deben fallar'; end if;

  -- 3 · Cada modo, con lo suyo.
  fallo := false;
  begin perform public.conta_erp10_vinculo_apuntar(c, 'sociedad', 'asiento', 'journal_entry', e1, 'sumied', 2026, '1', 3, 2000000005, null, null);
  exception when check_violation then fallo := true; end;
  if not fallo then raise exception 'PRUEBA SYN1 · 7: una sociedad no lleva actividad'; end if;
  fallo := false;
  begin perform public.conta_erp10_vinculo_apuntar(c, 'estimacion', 'emitida', 'customer_invoice', d3, 'sumied', 2026, '1', 2, 2000000006, null, null);
  exception when check_violation then fallo := true; end;
  if not fallo then raise exception 'PRUEBA SYN1 · 8: una estimación no lleva serie'; end if;
  fallo := false;
  begin perform public.conta_erp10_vinculo_apuntar(c, 'sociedad', 'asiento', 'journal_entry', e1, 'sumied', 2026, null, null, 2000000005, null, null);
  exception when check_violation then fallo := true; end;
  if not fallo then raise exception 'PRUEBA SYN1 · 9: una sociedad con número lleva serie'; end if;
  perform public.conta_erp10_vinculo_apuntar(c, 'sociedad', 'asiento', 'journal_entry', e1, 'sumied', 2026, '1', null, 2000000005, 'hs', null);

  -- 4 · Rellenar dos veces da lo mismo.
  r1 := public.conta_erp10_vinculo_rellenar(null);
  select count(*) into n from public.conta_erp10_vinculo;
  r2 := public.conta_erp10_vinculo_rellenar(null);
  if (r2 ->> 'nuevas')::int <> 0 then raise exception 'PRUEBA SYN1 · 10: rellenar por segunda vez no añade nada (%)', r2; end if;
  if (select count(*) from public.conta_erp10_vinculo) <> n then raise exception 'PRUEBA SYN1 · 11: rellenar dos veces debe dar las mismas filas'; end if;
  if r1 ->> 'documentos' <> r2 ->> 'documentos' or r1 ->> 'choques_de_clave' <> r2 ->> 'choques_de_clave' then raise exception 'PRUEBA SYN1 · 12: las dos pasadas deben contar igual (% / %)', r1, r2; end if;
  if exists (select 1 from public.conta_erp10_vinculo where id = v1 and (numero <> 2000000668 or origen <> 'sumied')) then raise exception 'PRUEBA SYN1 · 13: rellenar no debe tocar un vínculo con número'; end if;
  raise notice 'PRUEBA SYN1 · rellenar: %', r1;
end $$;

rollback;
