-- supabase/staging/sql/20261220_w3k7pe_te1_trabajo_extra_prueba.sql
--
-- SOLO STAGING / LOCAL. Prueba de TE1 (20261220T0900_w3k7pe_te1_trabajo_extra), cuenta A de pruebas, clientes inventados (T11), y ROLLBACK.
--   1. Las migraciones, dos veces (C7b3 y TE1; de CUO2 solo lo que TE1 lee, si falta).
--   2. 3 plazos cuadran al céntimo (583,00 = 194,33 + 194,33 + 194,34), un mes cada uno, y entran en sus notas; la función vieja sigue igual.
--   3. Negaciones: aparte, enlace, plazos mal, sin mandato.
--   4. Con aprobadores: «otro trabajo» y más del umbral quedan pendientes y NO entran en la nota; un encargado no aprobador no puede aprobar (42501);
--      aprobar los mete; rechazar pide motivo y los quita; el umbral es configurable.
--   5. Anular un trabajo anula sus plazos no emitidos.
--   6. Un plazo devuelto pausa los siguientes; reanudar los devuelve.
--   7. Medios: domiciliación con mandato; el enlace no se ofrece hasta TE3.
-- Objetos que la 0900 cambia en caliente y que esta prueba ejercita: public._conta_cargo_extra_fusionar() (el disparador de la nota, en los bloques 2, 4 y 6),
-- public._conta_cargo_extra_tras_borrar() (se ejerce al preparar y borrar notas) y public.conta_cargo_extra_anadir(uuid,uuid,text,integer,numeric,boolean,text) (bloque 2).
-- También cambia, declarado en la cabecera: public.conta_cargo_extra (restricción conta_cargo_extra_te1_ck, probada con el reparto y las negaciones)
-- y public.conta_recibo (disparador conta_recibo_trabajo_extra_pausa, probado en el bloque 6).
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA TE1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
set local lock_timeout = '120s';
create temp table _g (clave text primary key, v text) on commit drop;
grant all on _g to public;

-- 1 · Las migraciones, dos veces.
\i supabase/migrations/20261217T1500_t5sz4q_c7b3_cargo_extra.sql
-- La base de staging local puede ser anterior a CUO2 (20/12): solo lo que TE1 lee de él (la tabla de aprobadores y su ayuda) se pone aquí si falta.
-- En producción y en staging de verdad ya está la migración entera de CUO2.
do $$ begin
  if to_regclass('public.conta_cobro_aprobador') is null then
    create table public.conta_cobro_aprobador (company_id uuid not null references public.company(id) on delete cascade, account_id uuid not null references public.accounts(id) on delete cascade,
      user_id uuid not null, puesto_por uuid, puesto_por_name text, puesto_at timestamptz not null default now(), primary key (company_id, user_id));
    create function public._conta_cuota_es_aprobador_de(p_company uuid, p_user uuid) returns boolean language sql stable security definer set search_path = public as
      $f$ select p_user is not null and exists (select 1 from public.conta_cobro_aprobador a join public.user_profiles up on up.user_id = a.user_id and up.account_id = a.account_id and up.active where a.company_id = p_company and a.user_id = p_user) $f$;
    create function public._conta_cuota_es_aprobador(p_company uuid) returns boolean language sql stable security definer set search_path = public as
      $f$ select public._conta_cuota_es_aprobador_de(p_company, auth.uid()) $f$;
    grant execute on function public._conta_cuota_es_aprobador(uuid) to authenticated, service_role;
  end if;
end $$;
\i supabase/migrations/20261220T0900_w3k7pe_te1_trabajo_extra.sql
\i supabase/migrations/20261220T0900_w3k7pe_te1_trabajo_extra.sql
do $$ begin
  if to_regprocedure('public.conta_trabajo_extra_anadir(uuid,uuid,uuid,text,integer,text,integer,text,text,text,numeric,boolean)') is null then raise exception 'TE1 · 1: falta la función.'; end if;
  raise notice 'TE1 · 1: la 0900 carga dos veces. OK';
end $$;

-- Datos
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid; v_s uuid := gen_random_uuid();
  v_pa uuid := gen_random_uuid(); v_pb uuid := gen_random_uuid(); v_pc uuid := gen_random_uuid(); v_pd uuid := gen_random_uuid();
begin
  select c.id into v_e from public.company c where c.account_id = v_acc order by c.created_at limit 1;
  update public.company set entity_kind = 'self_employed' where id = v_e;
  insert into public.conta_gestoria_ajustes (company_id, account_id, precios_con_iva, iva_pct) values (v_e, v_acc, false, 21)
  on conflict (company_id) do update set precios_con_iva = false, iva_pct = 21;
  insert into public.conta_servicio (id, account_id, company_id, clave, nombre, forma) values (v_s, v_acc, v_e, 'te1-inventado', 'Servicio Inventado TE1', 'fijo_mes');
  insert into public.party (id, account_id, name) values (v_pa, v_acc, 'Cliente Inventado TE1 A'), (v_pb, v_acc, 'Cliente Inventado TE1 B'), (v_pc, v_acc, 'Cliente Inventado TE1 C'), (v_pd, v_acc, 'Cliente Inventado TE1 D');
  insert into public.customer_fiscal (party_id, account_id, legal_name, withholding_rate_id)
  values (v_pa, v_acc, 'Cliente Inventado TE1 A', (select id from public.withholding_rate where code = 'profesional')),
         (v_pb, v_acc, 'Cliente Inventado TE1 B', null), (v_pc, v_acc, 'Cliente Inventado TE1 C', null), (v_pd, v_acc, 'Cliente Inventado TE1 D', null);
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente, gc_cliente_id)
  values (v_e, v_pa, v_acc, 9101, 'CU_TE1A'), (v_e, v_pb, v_acc, 9102, 'CU_TE1B'), (v_e, v_pc, v_acc, 9103, 'CU_TE1C'), (v_e, v_pd, v_acc, 9104, null);
  insert into public.conta_gc_mandato (company_id, gc_id, account_id, gc_cliente_id, estado)
  values (v_e, 'MD_TE1A', v_acc, 'CU_TE1A', 'active'), (v_e, 'MD_TE1B', v_acc, 'CU_TE1B', 'active'), (v_e, 'MD_TE1C', v_acc, 'CU_TE1C', 'active');
  insert into _g values ('e', v_e::text), ('s', v_s::text), ('pa', v_pa::text), ('pb', v_pb::text), ('pc', v_pc::text), ('pd', v_pd::text),
    ('mes', to_char((now() at time zone 'Europe/Madrid')::date, 'YYYY-MM'));
end $$;

-- 2 y 3 · como administrador A1 (sin aprobadores en la empresa).
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select set_config('request.jwt.claim.sub', 'c01a0000-0000-4000-8000-0000000000a1', true);
set local role authenticated;
do $$
declare v_e uuid := (select v::uuid from _g where clave = 'e'); v_s uuid := (select v::uuid from _g where clave = 's'); v_pa uuid := (select v::uuid from _g where clave = 'pa');
  v_pd uuid := (select v::uuid from _g where clave = 'pd'); v_mes text := (select v from _g where clave = 'mes'); r jsonb; n public.conta_recibo; ok boolean; b int[]; m text[]; i int;
begin
  r := public.conta_trabajo_extra_anadir(v_e, v_pa, v_s, 'Trabajo inventado', 58300, 'plazos', 3, null, 'Cliente por teléfono');
  if r->>'estado_aprobacion' <> 'no_hace_falta' or jsonb_array_length(r->'plazos') <> 3 then raise exception 'TE1 · 2: %', r; end if;
  select array_agg((x->>'base_cent')::int order by (x->>'plazo')::int), array_agg(x->>'mes' order by (x->>'plazo')::int) into b, m from jsonb_array_elements(r->'plazos') x;
  if b <> array[19433, 19433, 19434] or m[1] <> v_mes then raise exception 'TE1 · 2: reparto % %', b, m; end if;
  if m[2] <> to_char((to_date(v_mes, 'YYYY-MM') + interval '1 month')::date, 'YYYY-MM') or m[3] <> to_char((to_date(v_mes, 'YYYY-MM') + interval '2 month')::date, 'YYYY-MM') then raise exception 'TE1 · 2: meses %', m; end if;
  -- IVA 21 % y retención 15 % por plazo: 194,33 → 40,81 − 29,15 ; la suma de bases = 583,00.
  if (select sum(base_cent) from public.conta_cargo_extra where trabajo_id = (r->>'trabajo_id')::uuid) <> 58300 then raise exception 'TE1 · 2: la suma no es 583,00'; end if;
  for i in 1 .. 3 loop
    select * into n from public.conta_recibo where company_id = v_e and party_id = v_pa and mes = m[i];
    if n.id is null or jsonb_array_length(n.lineas) <> 1 or n.total_cent <> (r->'plazos'->(i-1)->>'total_cent')::int or (n.factura->>'baseCent')::int <> b[i] then raise exception 'TE1 · 2: la nota % no cuadra: % %', m[i], n.total_cent, n.lineas; end if;
  end loop;
  if r->>'frase' not like 'Apuntado: % en 3 plazos%' then raise exception 'TE1 · 2: frase %', r->>'frase'; end if;
  -- La función de C7b3 sigue igual de cara fuera (50 + 21 % − 15 % = 53,00).
  r := public.conta_cargo_extra_anadir(v_e, v_pa, 'Trámite suelto', 5000);
  if (r->>'total_cent')::int <> 5300 or (r->>'retencion_cent')::int <> 750 or (r->>'mes') <> v_mes or r->>'frase' not like 'Cargo añadido a la nota de%' then raise exception 'TE1 · 2: la vieja cambió: %', r; end if;
  select * into n from public.conta_recibo where company_id = v_e and party_id = v_pa and mes = v_mes;
  if jsonb_array_length(n.lineas) <> 2 then raise exception 'TE1 · 2: la vieja no metió su línea.'; end if;
  raise notice 'TE1 · 2: 3 plazos al céntimo, uno por mes, y la vieja sigue. OK';

  -- 3 · negaciones
  ok := false; begin perform public.conta_trabajo_extra_anadir(v_e, v_pa, v_s, 'x', 1000, 'aparte'); exception when others then ok := true; if sqlerrm not like '%TE3%' then raise; end if; end; if not ok then raise exception 'TE1 · 3: aparte'; end if;
  ok := false; begin perform public.conta_trabajo_extra_anadir(v_e, v_pa, v_s, 'x', 1000, 'cuota', 1, null, null, 'enlace'); exception when others then ok := true; if sqlerrm not like '%TE3%' then raise; end if; end; if not ok then raise exception 'TE1 · 3: enlace'; end if;
  ok := false; begin perform public.conta_trabajo_extra_anadir(v_e, v_pa, v_s, 'x', 1000, 'plazos', 7); exception when others then ok := true; end; if not ok then raise exception 'TE1 · 3: 7 plazos'; end if;
  ok := false; begin perform public.conta_trabajo_extra_anadir(v_e, v_pa, v_s, 'x', 1000, 'plazos', 1); exception when others then ok := true; end; if not ok then raise exception 'TE1 · 3: plazos con 1'; end if;
  ok := false; begin perform public.conta_trabajo_extra_anadir(v_e, v_pa, v_s, 'x', 1000, 'cuota', 3); exception when others then ok := true; end; if not ok then raise exception 'TE1 · 3: cuota con 3'; end if;
  ok := false; begin perform public.conta_trabajo_extra_anadir(v_e, v_pd, v_s, 'x', 1000); exception when others then ok := true; if sqlerrm not like '%mandato%' then raise; end if; end; if not ok then raise exception 'TE1 · 3: sin mandato'; end if;
  ok := false; begin perform public.conta_trabajo_extra_anadir(v_e, v_pa, gen_random_uuid(), 'x', 1000); exception when others then ok := true; end; if not ok then raise exception 'TE1 · 3: servicio ajeno'; end if;
  raise notice 'TE1 · 3: aparte, enlace, plazos mal, sin mandato y servicio ajeno, no. OK';
end $$;
reset role;

-- 4 · Con aprobadores: A1 aprueba; A6 (encargado) apunta pero no aprueba.
insert into public.conta_cobro_aprobador (company_id, account_id, user_id) select v::uuid, 'c01a0000-0000-4000-8000-00000000000a', 'c01a0000-0000-4000-8000-0000000000a1' from _g where clave = 'e';
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a6', 'role', 'authenticated')::text, true);
select set_config('request.jwt.claim.sub', 'c01a0000-0000-4000-8000-0000000000a6', true);
set local role authenticated;
do $$
declare v_e uuid := (select v::uuid from _g where clave = 'e'); v_s uuid := (select v::uuid from _g where clave = 's'); v_pb uuid := (select v::uuid from _g where clave = 'pb');
  v_pc uuid := (select v::uuid from _g where clave = 'pc'); v_mes text := (select v from _g where clave = 'mes'); r jsonb; n public.conta_recibo; ok boolean;
begin
  -- «Otro trabajo» (sin servicio): pendiente, y NO entra en la nota (el cliente B no tiene ni nota).
  r := public.conta_trabajo_extra_anadir(v_e, v_pb, null, 'Otro trabajo inventado', 10000);
  if r->>'estado_aprobacion' <> 'pendiente' or r->>'frase' not like 'Espera el visto bueno de un autorizado%' then raise exception 'TE1 · 4: otro trabajo: %', r; end if;
  if exists (select 1 from public.conta_recibo where company_id = v_e and party_id = v_pb) then raise exception 'TE1 · 4: un pendiente creó nota.'; end if;
  insert into _g values ('t_otro', r->>'trabajo_id');
  -- Con servicio y 10.000 + 21 % = 121,00 €: pasa directo. Con 300,00 € de base (363,00 con IVA, más de 300 €): pendiente.
  r := public.conta_trabajo_extra_anadir(v_e, v_pc, v_s, 'Pequeño inventado', 10000);
  if r->>'estado_aprobacion' <> 'no_hace_falta' then raise exception 'TE1 · 4: pequeño: %', r; end if;
  r := public.conta_trabajo_extra_anadir(v_e, v_pc, v_s, 'Grande inventado', 30000, 'plazos', 3);
  if r->>'estado_aprobacion' <> 'pendiente' then raise exception 'TE1 · 4: grande: %', r; end if;
  insert into _g values ('t_grande', r->>'trabajo_id');
  select * into n from public.conta_recibo where company_id = v_e and party_id = v_pc and mes = v_mes;
  if jsonb_array_length(n.lineas) <> 1 then raise exception 'TE1 · 4: la nota de C debe llevar solo el pequeño: %', n.lineas; end if;
  -- Un encargado que no es aprobador no aprueba.
  ok := false; begin perform public.conta_trabajo_extra_aprobar((select v::uuid from _g where clave = 't_grande'), true); exception when sqlstate '42501' then ok := true; end;
  if not ok then raise exception 'TE1 · 4: un no aprobador aprobó.'; end if;
  -- Ni sube el umbral para saltarse el visto bueno.
  ok := false; begin perform public.conta_trabajo_extra_umbral_guardar(v_e, 99999999); exception when sqlstate '42501' then ok := true; end;
  if not ok then raise exception 'TE1 · 4: un no aprobador cambió el umbral.'; end if;
  -- Anular un trabajo pendiente no toca ninguna nota (el cliente B no tiene).
  r := public.conta_trabajo_extra_anadir(v_e, v_pb, null, 'Pendiente que se quita', 5000);
  perform public.conta_trabajo_extra_anular((r->>'trabajo_id')::uuid, 'prueba');
  if exists (select 1 from public.conta_cargo_extra where trabajo_id = (r->>'trabajo_id')::uuid and anulado_at is null) or exists (select 1 from public.conta_recibo where company_id = v_e and party_id = v_pb) then
    raise exception 'TE1 · 4: anular un pendiente.'; end if;
  ok := true;
  if not ok then raise exception 'TE1 · 4: un no aprobador aprobó.'; end if;
  raise notice 'TE1 · 4: pendientes fuera de la nota y no aprobador, 42501. OK';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select set_config('request.jwt.claim.sub', 'c01a0000-0000-4000-8000-0000000000a1', true);
set local role authenticated;
do $$
declare v_e uuid := (select v::uuid from _g where clave = 'e'); v_s uuid := (select v::uuid from _g where clave = 's'); v_pb uuid := (select v::uuid from _g where clave = 'pb');
  v_pc uuid := (select v::uuid from _g where clave = 'pc'); v_mes text := (select v from _g where clave = 'mes'); r jsonb; n public.conta_recibo; ok boolean;
  t_g uuid := (select v::uuid from _g where clave = 't_grande'); t_o uuid := (select v::uuid from _g where clave = 't_otro');
begin
  -- Rechazar pide motivo.
  ok := false; begin perform public.conta_trabajo_extra_aprobar(t_o, false); exception when others then ok := true; end; if not ok then raise exception 'TE1 · 4: rechazó sin motivo.'; end if;
  r := public.conta_trabajo_extra_aprobar(t_o, false, 'No se hará');
  if not exists (select 1 from public.conta_cargo_extra where trabajo_id = t_o and estado_aprobacion = 'rechazado' and anulado_at is not null) then raise exception 'TE1 · 4: rechazo.'; end if;
  if exists (select 1 from public.conta_recibo where company_id = v_e and party_id = v_pb) then raise exception 'TE1 · 4: un rechazado creó nota.'; end if;
  -- Aprobar mete los 3 plazos (3 × 100,00 + 21 % = 363,00 en total) en sus notas.
  r := public.conta_trabajo_extra_aprobar(t_g, true);
  if (r->>'plazos')::int <> 3 or (r->>'total_cent')::int <> 36300 or r->>'frase' not like 'Aprobado:%' then raise exception 'TE1 · 4: aprobar: %', r; end if;
  select * into n from public.conta_recibo where company_id = v_e and party_id = v_pc and mes = v_mes;
  if jsonb_array_length(n.lineas) <> 2 then raise exception 'TE1 · 4: aprobar no metió el plazo 1: %', n.lineas; end if;
  if (select count(*) from public.conta_recibo where company_id = v_e and party_id = v_pc) <> 3 then raise exception 'TE1 · 4: aprobar no creó las notas de los 3 meses.'; end if;
  ok := false; begin perform public.conta_trabajo_extra_aprobar(t_g, true); exception when others then ok := true; end; if not ok then raise exception 'TE1 · 4: aprobó dos veces.'; end if;
  -- El umbral se configura: con 121,00 € justos NO es «más de» ; con 121,01, sí.
  perform public.conta_trabajo_extra_umbral_guardar(v_e, 12100);
  r := public.conta_trabajo_extra_anadir(v_e, (select v::uuid from _g where clave = 'pb'), v_s, 'Justo inventado', 10000);
  if r->>'estado_aprobacion' <> 'no_hace_falta' then raise exception 'TE1 · 4: el umbral justo debía pasar: %', r; end if;
  r := public.conta_trabajo_extra_anadir(v_e, (select v::uuid from _g where clave = 'pb'), v_s, 'Pasado inventado', 10001);
  if r->>'estado_aprobacion' <> 'pendiente' then raise exception 'TE1 · 4: un céntimo más debía pedir visto bueno: %', r; end if;
  perform public.conta_trabajo_extra_umbral_guardar(v_e, 30000);
  raise notice 'TE1 · 4: aprobar mete, rechazar quita, el umbral manda. OK';
end $$;

-- 5 · Anular un trabajo anula sus plazos no emitidos (el «Grande» de C, ya aprobado).
do $$
declare v_e uuid := (select v::uuid from _g where clave = 'e'); v_pc uuid := (select v::uuid from _g where clave = 'pc'); v_mes text := (select v from _g where clave = 'mes'); r jsonb; n public.conta_recibo;
  t_g uuid := (select v::uuid from _g where clave = 't_grande');
begin
  r := public.conta_trabajo_extra_anular(t_g, 'prueba');
  if (r->>'quitados')::int <> 3 or (r->>'se_quedan')::int <> 0 then raise exception 'TE1 · 5: %', r; end if;
  if exists (select 1 from public.conta_cargo_extra where trabajo_id = t_g and anulado_at is null) then raise exception 'TE1 · 5: quedan plazos vivos.'; end if;
  select * into n from public.conta_recibo where company_id = v_e and party_id = v_pc and mes = v_mes;
  if jsonb_array_length(n.lineas) <> 1 then raise exception 'TE1 · 5: la nota no soltó la línea: %', n.lineas; end if;
  raise notice 'TE1 · 5: anular un trabajo quita sus plazos. OK';
end $$;
reset role;

-- 6 · Un plazo devuelto pausa los siguientes; reanudar los devuelve (el trabajo de 3 plazos del cliente A).
do $$
declare v_e uuid := (select v::uuid from _g where clave = 'e'); v_pa uuid := (select v::uuid from _g where clave = 'pa'); v_mes text := (select v from _g where clave = 'mes');
  v_t uuid; v_m2 text := to_char((to_date((select v from _g where clave = 'mes'), 'YYYY-MM') + interval '1 month')::date, 'YYYY-MM'); n public.conta_recibo;
begin
  select trabajo_id into v_t from public.conta_cargo_extra where company_id = v_e and party_id = v_pa and plazos = 3 and plazo = 1;
  insert into _g values ('t_pa', v_t::text);
  update public.conta_recibo set gc_estado = 'failed' where company_id = v_e and party_id = v_pa and mes = v_mes;
  if (select count(*) from public.conta_cargo_extra where trabajo_id = v_t and pausado_at is not null) <> 2 then raise exception 'TE1 · 6: no se pausaron los 2 siguientes.'; end if;
  if (select pausado_at from public.conta_cargo_extra where trabajo_id = v_t and plazo = 1) is not null then raise exception 'TE1 · 6: pausó el propio plazo devuelto.'; end if;
  select * into n from public.conta_recibo where company_id = v_e and party_id = v_pa and mes = v_m2;
  if jsonb_array_length(n.lineas) <> 0 or n.total_cent <> 0 then raise exception 'TE1 · 6: la nota del plazo 2 sigue con su línea: %', n.lineas; end if;
  if not exists (select 1 from public.conta_recibo_evento e join public.conta_recibo r on r.id = e.recibo_id where r.company_id = v_e and r.party_id = v_pa and r.mes = v_mes and e.tipo = 'trabajo_extra_pausado') then raise exception 'TE1 · 6: sin evento.'; end if;
  raise notice 'TE1 · 6: devuelto pausa los siguientes. OK';
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select set_config('request.jwt.claim.sub', 'c01a0000-0000-4000-8000-0000000000a1', true);
set local role authenticated;
do $$
declare v_e uuid := (select v::uuid from _g where clave = 'e'); v_pa uuid := (select v::uuid from _g where clave = 'pa'); v_t uuid := (select v::uuid from _g where clave = 't_pa'); r jsonb; n public.conta_recibo;
  v_m2 text := to_char((to_date((select v from _g where clave = 'mes'), 'YYYY-MM') + interval '1 month')::date, 'YYYY-MM');
begin
  r := public.conta_trabajo_extra_reanudar(v_t);
  if (r->>'reanudados')::int <> 2 then raise exception 'TE1 · 6: reanudar: %', r; end if;
  select * into n from public.conta_recibo where company_id = v_e and party_id = v_pa and mes = v_m2;
  if jsonb_array_length(n.lineas) <> 1 then raise exception 'TE1 · 6: reanudar no devolvió la línea: %', n.lineas; end if;
  raise notice 'TE1 · 6: reanudar los devuelve. OK';

  -- 7 · Medios
  r := public.conta_trabajo_extra_medios(v_e, v_pa);
  if r->'por_defecto' <> '"domiciliacion"' or r->>'hay_aprobadores' <> 'true' or (r->>'umbral_visto_bueno_cent')::int <> 30000 then raise exception 'TE1 · 7: %', r; end if;
  if exists (select 1 from jsonb_array_elements(r->'disponibles') d where d->>'medio' = 'domiciliacion' and d->>'ofrecido' <> 'true') then raise exception 'TE1 · 7: domiciliación no ofrecida.'; end if;
  r := public.conta_trabajo_extra_medios(v_e, (select v::uuid from _g where clave = 'pd'));
  if jsonb_array_length(r->'disponibles') <> 0 and exists (select 1 from jsonb_array_elements(r->'disponibles') d where d->>'medio' = 'domiciliacion') then raise exception 'TE1 · 7: domiciliación sin mandato.'; end if;
  perform public.conta_trabajo_extra_medio_preferido(v_e, v_pa, 'enlace');
  if (select medio_extra from public.conta_cobro_cliente where company_id = v_e and party_id = v_pa) <> 'enlace' then raise exception 'TE1 · 7: preferido.'; end if;
  r := public.conta_trabajo_extra_medios(v_e, v_pa);
  if r->'por_defecto' <> '"domiciliacion"' then raise exception 'TE1 · 7: el preferido «enlace» sin enlace listo debía caer en domiciliación: %', r; end if;
  raise notice 'TE1 · 7: medios. OK';
end $$;
reset role;
rollback;
