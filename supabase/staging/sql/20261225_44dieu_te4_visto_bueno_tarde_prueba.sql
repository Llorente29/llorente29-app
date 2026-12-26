-- supabase/staging/sql/20261225_44dieu_te4_visto_bueno_tarde_prueba.sql
--
-- SOLO STAGING / LOCAL. Prueba de TE4 (20261225T0900_44dieu_te4_visto_bueno_tarde), cuenta A de pruebas, clientes inventados (T11), y ROLLBACK. Los días de cargo se ponen
-- respecto a hoy, así que da lo mismo qué día corra.
--   1. La migración carga dos veces.
--   2. A tiempo: el mes no se mueve y la frase es la de antes.
--   3. Tarde: el cargo de su mes ya ha pasado → pasa al siguiente; ninguna nota en el mes viejo; la frase, el registro de la nota y su línea lo dicen.
--   4. Mañana (sin los dos días hábiles) → pasa; el siguiente con la nota emitida y el otro «fuera este mes» → se los salta; si el cobro de destino está aprobado, lo dice.
--   5. En plazos: en orden y uno por mes, también si solo falla el de en medio. Un mes ya pasado (antes era un error) también pasa.
--   6. El día de cargo propio del cliente manda sobre el del mes.
--   7. Rechazar, «por enlace» de un mes pasado y quien no es autorizado, como antes. La vuelta atrás deja la función como estaba.
-- Objeto que la migración cambia en caliente: conta_trabajo_extra_aprobar (bloques 2 a 7). Añade: _conta_extra_mes_cargo y _conta_extra_mes_porque.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA TE4: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
set local lock_timeout = '120s';
create temp table _g (clave text primary key, v text) on commit drop;
insert into _g values ('huella', md5(pg_get_functiondef('public.conta_trabajo_extra_aprobar(uuid,boolean,text)'::regprocedure)));

\i supabase/migrations/20261225T0900_44dieu_te4_visto_bueno_tarde.sql
\i supabase/migrations/20261225T0900_44dieu_te4_visto_bueno_tarde.sql
do $$ begin
  if to_regprocedure('public._conta_extra_mes_cargo(uuid,uuid,text)') is null or to_regprocedure('public._conta_extra_mes_porque(uuid,uuid,text)') is null then raise exception 'TE4 · 1: falta una función.'; end if;
  if has_function_privilege('authenticated', 'public._conta_extra_mes_porque(uuid,uuid,text)', 'execute') then raise exception 'TE4 · 1: la ayuda está abierta.'; end if;
  raise notice 'TE4 · 1: la migración carga dos veces. OK';
end $$;

create function pg_temp.mes(n int) returns text language sql as $$ select to_char(date_trunc('month', (now() at time zone 'Europe/Madrid')::date) + make_interval(months => n), 'YYYY-MM') $$;
create function pg_temp.ultimo(m text) returns date language sql as $$ select (to_date(m, 'YYYY-MM') + interval '1 month - 1 day')::date $$;
-- Un trabajo que espera visto bueno, apuntado en su día: un plazo por mes de la lista.
create function pg_temp.pone(p text, meses text[], medio text default 'domiciliacion') returns uuid language plpgsql as $$
declare v_t uuid := gen_random_uuid(); i int; v_n int := cardinality(meses);
begin
  for i in 1 .. v_n loop
    insert into public.conta_cargo_extra (account_id, company_id, party_id, mes, concepto, base_cent, iva_pct, iva_cent, retencion_pct, retencion_cent, total_cent, trabajo_id, plazo, plazos, forma, medio, estado_aprobacion)
    select 'c01a0000-0000-4000-8000-00000000000a', (select v::uuid from _g where clave = 'e'), (select v::uuid from _g where clave = p), meses[i], 'Trabajo inventado', 1000, 21, 210, 0, 0, 1210, v_t, i, v_n,
           case when v_n > 1 then 'plazos' else 'cuota' end, medio, 'pendiente';
  end loop;
  return v_t;
end $$;
create function pg_temp.meses(t uuid) returns text[] language sql as $$ select array_agg(mes order by plazo) from public.conta_cargo_extra where trabajo_id = t $$;

do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid; k text; v_p uuid; v_hoy date := (now() at time zone 'Europe/Madrid')::date;
begin
  select c.id into v_e from public.company c where c.account_id = v_acc order by c.created_at limit 1;
  insert into _g values ('e', v_e::text);
  insert into public.conta_gestoria_ajustes (company_id, account_id, precios_con_iva, iva_pct, dia_cargo) values (v_e, v_acc, false, 21, 28)
  on conflict (company_id) do update set precios_con_iva = false, iva_pct = 21, dia_cargo = 28;
  foreach k in array array['tiempo', 'tarde', 'saltos', 'plazos', 'medio', 'viejo', 'propio', 'no', 'enlace'] loop
    v_p := gen_random_uuid();
    insert into public.party (id, account_id, name) values (v_p, v_acc, 'Cliente Inventado TE4 ' || k);
    insert into _g values (k, v_p::text);
  end loop;
  -- Este mes se cargó ayer; el que viene, el último día.
  delete from public.conta_cobro_mes where company_id = v_e;
  insert into public.conta_cobro_mes (company_id, mes, account_id, cargo_el) values (v_e, pg_temp.mes(0), v_acc, v_hoy - 1), (v_e, pg_temp.mes(1), v_acc, pg_temp.ultimo(pg_temp.mes(1)));
  insert into public.conta_cobro_aprobador (company_id, account_id, user_id) values (v_e, v_acc, 'c01a0000-0000-4000-8000-0000000000a1') on conflict do nothing;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select set_config('request.jwt.claim.sub', 'c01a0000-0000-4000-8000-0000000000a1', true);

do $$
declare v_e uuid := (select v::uuid from _g where clave = 'e'); v_p uuid; t uuid; r jsonb; n public.conta_recibo; m0 text := pg_temp.mes(0); m1 text := pg_temp.mes(1);
begin
  v_p := (select v::uuid from _g where clave = 'tiempo'); t := pg_temp.pone('tiempo', array[m1]);
  r := public.conta_trabajo_extra_aprobar(t, true);
  if pg_temp.meses(t) <> array[m1] or r->'movidos' <> '[]'::jsonb or r->>'frase' <> 'Aprobado: ' || public._conta_gestoria_euros(12.10) || ' en 1 plazo. Entra en las notas de sus meses (o, por enlace, en su mes con su enlace).' then
    raise exception 'TE4 · 2: a tiempo, cambió: % %', pg_temp.meses(t), r; end if;
  if exists (select 1 from public.conta_recibo_evento ev join public.conta_recibo x on x.id = ev.recibo_id where x.party_id = v_p and ev.tipo = 'cargo_extra_movido') then raise exception 'TE4 · 2: dice que se movió.'; end if;
  raise notice 'TE4 · 2: a tiempo, igual que antes. OK';

  v_p := (select v::uuid from _g where clave = 'tarde'); t := pg_temp.pone('tarde', array[m0]);
  r := public.conta_trabajo_extra_aprobar(t, true);
  if pg_temp.meses(t) <> array[m1] then raise exception 'TE4 · 3: no pasó al siguiente: %', pg_temp.meses(t); end if;
  if exists (select 1 from public.conta_recibo where company_id = v_e and party_id = v_p and mes = m0) then raise exception 'TE4 · 3: dejó una nota en el mes ya cobrado.'; end if;
  select * into n from public.conta_recibo where company_id = v_e and party_id = v_p and mes = m1;
  if n.id is null or n.total_cent <> 1210 or jsonb_array_length(n.lineas) <> 1 then raise exception 'TE4 · 3: la nota nueva: %', to_jsonb(n); end if;
  if r->>'frase' <> format('Aprobado: %s en 1 plazo. En %s ya no podía entrar (su cargo ya ha pasado): pasa a la nota de %s, que se carga el %s.', public._conta_gestoria_euros(12.10), m0, m1, to_char(pg_temp.ultimo(m1), 'DD/MM')) then
    raise exception 'TE4 · 3: frase: %', r->>'frase'; end if;
  if not exists (select 1 from public.conta_recibo_evento where recibo_id = n.id and tipo = 'cargo_extra_movido' and detalle->>'de' = m0 and detalle->>'a' = m1) then raise exception 'TE4 · 3: sin registro.'; end if;
  begin perform public.conta_trabajo_extra_aprobar(t, true); raise exception 'TE4 · 3: se aprobó dos veces.'; exception when sqlstate '22023' then null; end;
  raise notice 'TE4 · 3: tarde, pasa al siguiente y lo dice. OK';
end $$;

do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid := (select v::uuid from _g where clave = 'e'); v_p uuid := (select v::uuid from _g where clave = 'saltos'); t uuid; r jsonb;
  v_hoy date := (now() at time zone 'Europe/Madrid')::date; m0 text := pg_temp.mes(0); m1 text := pg_temp.mes(1); m2 text := pg_temp.mes(2); m3 text := pg_temp.mes(3);
begin
  update public.conta_cobro_mes set cargo_el = v_hoy + 1 where company_id = v_e and mes = m0;
  insert into public.conta_recibo (account_id, company_id, party_id, mes, clave, lineas, total_cent, numero, emitida_at) values (v_acc, v_e, v_p, m1, 'recibo:' || v_e || ':' || v_p || ':' || m1, '[]', 0, 'NC-' || left(m1, 4) || '-99999', now());
  insert into public.conta_cobro_fuera_mes (account_id, company_id, party_id, mes, motivo) values (v_acc, v_e, v_p, m2, 'inventado');
  insert into public.conta_cuota_aprobacion (account_id, company_id, mes, clientes, huella, total_cent, n, n_cuotas) values (v_acc, v_e, m3, '[]', '{}', 0, 0, 0);
  t := pg_temp.pone('saltos', array[m0]);
  r := public.conta_trabajo_extra_aprobar(t, true);
  if pg_temp.meses(t) <> array[m3] then raise exception 'TE4 · 4: %', pg_temp.meses(t); end if;
  if r->>'frase' not like '%(ya no da tiempo a cargarlo): pasa a la nota de ' || m3 || ', que se carga el 28/%. El cobro de ' || m3 || ' ya estaba aprobado: hay que volver a aprobarlo.' then raise exception 'TE4 · 4: frase: %', r->>'frase'; end if;
  if (select decision from public.conta_recibo where company_id = v_e and party_id = v_p and mes = m3) <> 'pendiente' then raise exception 'TE4 · 4: la nota no queda por aprobar.'; end if;
  update public.conta_cobro_mes set cargo_el = v_hoy - 1 where company_id = v_e and mes = m0;
  raise notice 'TE4 · 4: sin margen, nota emitida y fuera ese mes, se los salta. OK';

  t := pg_temp.pone('plazos', array[m0, m1, m2]);
  r := public.conta_trabajo_extra_aprobar(t, true);
  if pg_temp.meses(t) <> array[m1, m2, m3] or r->>'frase' not like 'Aprobado: % en 3 plazos. En ' || m0 || ' ya no podía entrar (su cargo ya ha pasado): sus plazos quedan en ' || array_to_string(array[m1, m2, m3], ', ') || '.%' then raise exception 'TE4 · 5: % %', pg_temp.meses(t), r; end if;
  if (select count(*) from public.conta_recibo where company_id = v_e and party_id = (select v::uuid from _g where clave = 'plazos') and jsonb_array_length(lineas) = 1) <> 3 then raise exception 'TE4 · 5: no hay una línea por nota.'; end if;
  insert into public.conta_cobro_fuera_mes (account_id, company_id, party_id, mes, motivo) select v_acc, v_e, v::uuid, m2, 'inventado' from _g where clave = 'medio';
  t := pg_temp.pone('medio', array[m1, m2, m3]);
  r := public.conta_trabajo_extra_aprobar(t, true);
  if pg_temp.meses(t) <> array[m1, m3, pg_temp.mes(4)] or r->'movidos'->0->>'de' <> m2 or jsonb_array_length(r->'movidos') <> 2 then raise exception 'TE4 · 5: el de en medio: % %', pg_temp.meses(t), r; end if;
  t := pg_temp.pone('viejo', array[m3]);
  r := public.conta_trabajo_extra_aprobar(t, true);
  if pg_temp.meses(t) <> array[m3] or r->>'frase' not like '%Entra en las notas de sus meses%. El cobro de ' || m3 || ' ya estaba aprobado: hay que volver a aprobarlo.' then raise exception 'TE4 · 5: a tiempo y con el cobro aprobado: %', r; end if;
  t := pg_temp.pone('viejo', array[pg_temp.mes(-2)]);
  r := public.conta_trabajo_extra_aprobar(t, true);
  if pg_temp.meses(t) <> array[m1] then raise exception 'TE4 · 5: el mes pasado: %', pg_temp.meses(t); end if;
  raise notice 'TE4 · 5: plazos en orden y mes pasado. OK';

  -- El suyo se carga el 1: el mes que viene (o, si no hay margen, el otro), aunque el de la empresa sea el último día.
  insert into public.conta_cobro_dia_cargo (account_id, company_id, party_id, dia, origen) select v_acc, v_e, v::uuid, 1, 'mano' from _g where clave = 'propio';
  if public._conta_extra_mes_cargo(v_e, (select v::uuid from _g where clave = 'propio'), m1) <> to_date(m1, 'YYYY-MM') then raise exception 'TE4 · 6: no manda su día.'; end if;
  t := pg_temp.pone('propio', array[m0]);
  r := public.conta_trabajo_extra_aprobar(t, true);
  if (pg_temp.meses(t))[1] not in (m1, m2) or r->>'frase' not like '%se carga el 01/%' then raise exception 'TE4 · 6: % %', pg_temp.meses(t), r; end if;
  raise notice 'TE4 · 6: el día propio manda. OK';

  t := pg_temp.pone('no', array[m0]);
  r := public.conta_trabajo_extra_aprobar(t, false, 'No procede');
  if pg_temp.meses(t) <> array[m0] or r->>'frase' not like 'Rechazado: %' or exists (select 1 from public.conta_recibo where party_id = (select v::uuid from _g where clave = 'no')) then raise exception 'TE4 · 7: rechazar: %', r; end if;
  t := pg_temp.pone('enlace', array[pg_temp.mes(-1)], 'enlace');
  begin perform public.conta_trabajo_extra_aprobar(t, true); raise exception 'TE4 · 7: el enlace de un mes pasado se aprobó.'; exception when sqlstate '22023' then if sqlerrm not like '%ya pasó%' then raise; end if; end;
  t := pg_temp.pone('no', array[m1]);
  perform set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a6', 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', 'c01a0000-0000-4000-8000-0000000000a6', true);
  begin perform public.conta_trabajo_extra_aprobar(t, true); raise exception 'TE4 · 7: aprobó quien no puede.'; exception when sqlstate '42501' then null; end;
end $$;
\i supabase/vuelta-atras/20261225T0900_44dieu_te4_visto_bueno_tarde.down.sql
do $$ begin
  if md5(pg_get_functiondef('public.conta_trabajo_extra_aprobar(uuid,boolean,text)'::regprocedure)) <> (select v from _g where clave = 'huella') or to_regprocedure('public._conta_extra_mes_porque(uuid,uuid,text)') is not null then
    raise exception 'TE4 · 7: la vuelta atrás no deja lo que había.'; end if;
  raise notice 'TE4 · 7: rechazar, enlace, permiso y vuelta atrás. OK';
end $$;
rollback;
