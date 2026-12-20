-- supabase/staging/sql/20261220_crmf4_fd9_movido_prueba.sql
--
-- SOLO STAGING. Prueba de la 0750 (20261220T0750_crmf4_fd9_movido): el aviso «Trámite parado» de FD9 cuenta los días desde
-- que el trámite se movió en Bitrix24 (MOVED_TIME de la copia cruda), si no desde paso_desde, como Hoy y la ficha (regla 30).
-- Todo en una transacción con ROLLBACK. Nombra lo que cambia: public._conta_crm_ficha_avisos_calc.
--
-- En la cuenta A de las semillas, todo INVENTADO (T11): un cliente, un embudo con un paso de 10 días y tres trámites
-- copiados AYER (paso_desde = ayer):
--   1. movido en Bitrix24 hace 25 días → aviso, con 25 días y fecha de hace 25 días (antes: ningún aviso, 1 día);
--   2. movido hace 3 días → sin aviso;
--   3. sin copia cruda → cuenta desde paso_desde (1 día) → sin aviso;
--   4. la huella sigue siendo md5(paso_id | paso_desde): un descarte hecho antes de la 0750 sigue valiendo;
--   5. la vuelta atrás (\i de su .down.sql) deja la función como antes: con los mismos datos, ningún aviso.
-- sin usuario: _conta_crm_ficha_avisos_calc es interna (revocada a authenticated; solo service_role y las funciones públicas
-- de FD9 la llaman), así que se prueba como postgres.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA 0750: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if position('MOVED_TIME' in (select prosrc from pg_proc where oid = 'public._conta_crm_ficha_avisos_calc(uuid,uuid,date)'::regprocedure)) = 0 then
    raise exception 'PRUEBA 0750 · 0: falta la 20261220T0750 delante.';
  end if;
end $$;

do $$
declare
  a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
  pa constant uuid := 'f4b00000-0000-4000-8000-000000000001';
  emb constant uuid := 'f4b00000-0000-4000-8000-000000000010';
  paso constant uuid := 'f4b00000-0000-4000-8000-000000000011';
  r1 constant uuid := 'f4b00000-0000-4000-8000-000000000021';
  r2 constant uuid := 'f4b00000-0000-4000-8000-000000000022';
  r3 constant uuid := 'f4b00000-0000-4000-8000-000000000023';
  obj uuid; hoy date := public._conta_crm_hoy(); ayer timestamptz := now() - interval '1 day';
  v_n int; v jsonb; f date; h text;
begin
  select id into obj from public.conta_crm_objeto where account_id = a order by clave limit 1;
  if obj is null then raise exception 'PRUEBA 0750 · 0: la cuenta A no tiene ningún objeto de CRM.'; end if;
  insert into public.party (id, account_id, name, tax_id, source) values (pa, a, 'Cliente Inventado de la 0750, S.L.', 'B00990750', 'manual');
  insert into public.conta_crm_embudo (id, account_id, objeto_id, clave, nombre, orden) values (emb, a, obj, 'f4b_prueba', 'Prueba 0750', 99);
  insert into public.conta_crm_paso (id, account_id, embudo_id, clave, nombre, orden, dias_max, cierre) values (paso, a, emb, 'espera', 'En espera', 1, 10, null);
  insert into public.conta_crm_registro (id, account_id, objeto_id, embudo_id, paso_id, party_id, titulo, origen, externo_crm, externo_id, paso_desde) values
    (r1, a, obj, emb, paso, pa, 'Trámite inventado movido hace 25 días', 'copia_bitrix', 'bitrix24', 't4750:f4b-1', ayer),
    (r2, a, obj, emb, paso, pa, 'Trámite inventado movido hace 3 días', 'copia_bitrix', 'bitrix24', 't4750:f4b-2', ayer),
    (r3, a, obj, emb, paso, pa, 'Trámite inventado sin copia cruda', 'copia_bitrix', 'bitrix24', 't4750:f4b-3', ayer);
  insert into public.conta_crm_bitrix_crudo (account_id, tipo, bitrix_id, n, datos, huella) values
    (a, 't4750', 'f4b-1', '{}', jsonb_build_object('MOVED_TIME', to_char((now() - interval '25 days') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"+00:00"')), 'prueba-0750-1'),
    (a, 't4750', 'f4b-2', '{}', jsonb_build_object('movedTime', to_char((now() - interval '3 days') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"+00:00"')), 'prueba-0750-2');

  -- 1–3
  select count(*) into v_n from public._conta_crm_ficha_avisos_calc(a, pa, hoy) x where x.aviso_id = 'tramite_parado';
  if v_n <> 1 then raise exception 'PRUEBA 0750 · 1–3: % avisos de trámite parado, y es 1 (solo el movido hace 25 días).', v_n; end if;
  select x.datos, x.fecha, x.huella into v, f, h from public._conta_crm_ficha_avisos_calc(a, pa, hoy) x where x.aviso_id = 'tramite_parado';
  if (v ->> 'dias')::int <> 25 then raise exception 'PRUEBA 0750 · 1: % días, y son 25 (desde MOVED_TIME).', v ->> 'dias'; end if;
  if f <> ((now() - interval '25 days') at time zone 'Europe/Madrid')::date then raise exception 'PRUEBA 0750 · 1: entra el %, no hace 25 días.', f; end if;
  -- 4
  if h <> md5(concat_ws('|', paso, (select paso_desde from public.conta_crm_registro where id = r1))) then
    raise exception 'PRUEBA 0750 · 4: la huella ha cambiado: los descartes hechos volverían.';
  end if;
  raise notice 'PRUEBA 0750: bien. 1 aviso, 25 días, entrada el %, huella sin cambiar.', f;
end $$;

-- 5 · La vuelta atrás, con los mismos datos: la función de antes cuenta desde paso_desde (ayer) y no avisa.
\i supabase/vuelta-atras/20261220T0750_crmf4_fd9_movido.down.sql
do $$
declare v_n int;
begin
  if position('MOVED_TIME' in (select prosrc from pg_proc where oid = 'public._conta_crm_ficha_avisos_calc(uuid,uuid,date)'::regprocedure)) > 0 then
    raise exception 'PRUEBA 0750 · 5: la vuelta atrás no ha restaurado la función de antes.';
  end if;
  select count(*) into v_n from public._conta_crm_ficha_avisos_calc('c01a0000-0000-4000-8000-00000000000a', 'f4b00000-0000-4000-8000-000000000001', public._conta_crm_hoy()) x
   where x.aviso_id = 'tramite_parado';
  if v_n <> 0 then raise exception 'PRUEBA 0750 · 5: con la función de antes salen % avisos, y son 0 (cuenta desde paso_desde).', v_n; end if;
  raise notice 'PRUEBA 0750 · 5: bien. La vuelta atrás deja la función de antes (0 avisos con los mismos datos).';
end $$;

rollback;
