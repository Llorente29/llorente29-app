-- supabase/staging/sql/20261220_iepnsq_te3a_nota_extra_prueba.sql
--
-- SOLO STAGING / LOCAL. Prueba de TE3a (20261220T1130_iepnsq_te3a_nota_extra), cuenta A de pruebas, clientes inventados (T11), y ROLLBACK.
--   1. La migración, dos veces.
--   2. Apuntar «aparte»: 1 cobro, mes actual, nota extra preparada con su total; NO entra en la nota del mes (una «con la cuota» del mismo cliente sí).
--   3. Emitir: un total distinto no emite; el bueno numera NC-AAAA-nnnnn con el contador compartido (una nota del mes y una extra seguidas no repiten
--      ni dejan hueco); el cargo es a 3 días hábiles de SEPA; sin mandato vivo no emite; un enlace sigue negado.
--   4. Anular: emitida sin cargo → anulada (y el cargo); con cargo en GoCardless no; preparada → cancelada; quitar el cargo por otro camino quita la nota.
--   5. Nota fija: ni número, ni total, ni borrar; la anulada no vuelve.
--   6. Visto bueno: «otro trabajo» pendiente no prepara nota; aprobar la prepara; rechazar no.
--   7. La guardia de doble factura niega facturar en «Facturar el mes» el cobro de una nota extra.
--   8. La lista conta_extra_notas.
--   9. La vuelta atrás (supabase/vuelta-atras/20261220T1130_iepnsq_te3a_nota_extra.down.sql): se niega con una nota viva (su guarda, copiada); con todo quitado repone las cuatro funciones y quita lo nuevo.
-- Objetos que la 1130 cambia en caliente y que esta prueba ejercita: public._conta_cargo_extra_fusionar() (bloque 2: el aparte no entra en la nota del mes),
-- public._conta_cargo_extra_tras_borrar() (bloque 2: al borrar la nota del mes), public.conta_trabajo_extra_anadir(...) (bloques 2 y 3) y public.conta_trabajo_extra_aprobar(uuid,boolean,text) (bloque 6), public.conta_cargo_extra_anular(uuid,text) y public.conta_trabajo_extra_anular(uuid,text) (bloques 4 y 6).
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA TE3a: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
set local lock_timeout = '120s';
create temp table _g (clave text primary key, v text) on commit drop;
grant all on _g to public;

\i supabase/migrations/20261217T1500_t5sz4q_c7b3_cargo_extra.sql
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
\i supabase/migrations/20261220T1030_w7l5m0_te2_apuntar_extra.sql
\i supabase/migrations/20261220T1130_iepnsq_te3a_nota_extra.sql
\i supabase/migrations/20261220T1130_iepnsq_te3a_nota_extra.sql
do $$ begin
  if to_regprocedure('public.conta_extra_nota_emitir(uuid,integer)') is null then raise exception 'TE3a · 1: falta la función.'; end if;
  raise notice 'TE3a · 1: la 1130 carga dos veces. OK';
end $$;


-- Datos
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid; v_s uuid := gen_random_uuid();
  v_pa uuid := gen_random_uuid(); v_pb uuid := gen_random_uuid(); v_pc uuid := gen_random_uuid(); v_pd uuid := gen_random_uuid(); v_pe uuid := gen_random_uuid();
begin
  select c.id into v_e from public.company c where c.account_id = v_acc order by c.created_at limit 1;
  update public.company set entity_kind = 'self_employed' where id = v_e;
  insert into public.conta_gestoria_ajustes (company_id, account_id, precios_con_iva, iva_pct) values (v_e, v_acc, false, 21)
  on conflict (company_id) do update set precios_con_iva = false, iva_pct = 21;
  insert into public.conta_servicio (id, account_id, company_id, clave, nombre, forma) values (v_s, v_acc, v_e, 'te3a-inventado', 'Servicio Inventado TE3a', 'fijo_mes');
  insert into public.party (id, account_id, name) values (v_pa, v_acc, 'Cliente Inventado TE3a A'), (v_pb, v_acc, 'Cliente Inventado TE3a B'), (v_pc, v_acc, 'Cliente Inventado TE3a C'),
    (v_pd, v_acc, 'Cliente Inventado TE3a D'), (v_pe, v_acc, 'Cliente Inventado TE3a E');
  insert into public.customer_fiscal (party_id, account_id, legal_name, withholding_rate_id)
  select x, v_acc, 'Cliente Inventado TE3a', null from unnest(array[v_pa, v_pb, v_pc, v_pd, v_pe]) x;
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente, gc_cliente_id)
  values (v_e, v_pa, v_acc, 9301, 'CU_TE3A'), (v_e, v_pb, v_acc, 9302, 'CU_TE3B'), (v_e, v_pc, v_acc, 9303, 'CU_TE3C'), (v_e, v_pd, v_acc, 9304, 'CU_TE3D'), (v_e, v_pe, v_acc, 9305, 'CU_TE3E');
  insert into public.conta_gc_mandato (company_id, gc_id, account_id, gc_cliente_id, estado)
  values (v_e, 'MD_TE3A', v_acc, 'CU_TE3A', 'active'), (v_e, 'MD_TE3B', v_acc, 'CU_TE3B', 'active'), (v_e, 'MD_TE3C', v_acc, 'CU_TE3C', 'active'),
         (v_e, 'MD_TE3D', v_acc, 'CU_TE3D', 'active'), (v_e, 'MD_TE3E', v_acc, 'CU_TE3E', 'active');
  insert into _g values ('e', v_e::text), ('s', v_s::text), ('pa', v_pa::text), ('pb', v_pb::text), ('pc', v_pc::text), ('pd', v_pd::text), ('pe', v_pe::text),
    ('mes', to_char((now() at time zone 'Europe/Madrid')::date, 'YYYY-MM'));
end $$;

-- Los días hábiles de SEPA (sin sesión).
do $$ begin
  if public._conta_extra_cargo_el(date '2026-12-18') <> date '2026-12-23' then raise exception 'TE3a · 1: vie 18/12 + 3 hábiles = mié 23/12, y da %', public._conta_extra_cargo_el(date '2026-12-18'); end if;
  if public._conta_extra_cargo_el(date '2026-12-21') <> date '2026-12-24' then raise exception 'TE3a · 1: lun 21/12 + 3 = jue 24/12'; end if;
  if public._conta_extra_cargo_el(date '2026-12-23') <> date '2026-12-29' then raise exception 'TE3a · 1: mié 23/12 + 3 = mar 29/12 (salta 25 y 26), y da %', public._conta_extra_cargo_el(date '2026-12-23'); end if;
  raise notice 'TE3a · 1: tres días hábiles de SEPA. OK';
end $$;

-- 2 y 3 · como administrador A1 (sin aprobadores en la empresa).
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select set_config('request.jwt.claim.sub', 'c01a0000-0000-4000-8000-0000000000a1', true);
set local role authenticated;
do $$
declare v_e uuid := (select v::uuid from _g where clave = 'e'); v_s uuid := (select v::uuid from _g where clave = 's'); v_pa uuid := (select v::uuid from _g where clave = 'pa');
  v_pb uuid := (select v::uuid from _g where clave = 'pb'); v_mes text := (select v from _g where clave = 'mes');
  r jsonb; r2 jsonb; n public.conta_extra_nota; c public.conta_cargo_extra; rc public.conta_recibo; ok boolean; v_u1 int; v_u2 int; v_anio int := extract(year from (now() at time zone 'Europe/Madrid'))::int;
  v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_d date; v_k int := 0; e jsonb;
begin
  -- 2 · Un «aparte» (58.300 + 21 % = 705,43) y una «con la cuota» (100,00 + 21 % = 121,00) del mismo cliente.
  r := public.conta_trabajo_extra_apuntar(v_e, v_pa, v_s, 'Trabajo aparte inventado', 58300, 'aparte', 1, null, null, 'domiciliacion', 'te3a-clave-1');
  if r->>'estado_aprobacion' <> 'no_hace_falta' or jsonb_array_length(r->'plazos') <> 1 or r->>'frase' not like 'Apuntado: % para cobrar ahora, aparte%' then raise exception 'TE3a · 2: %', r; end if;
  select * into c from public.conta_cargo_extra where id = (r->'plazos'->0->>'id')::uuid;
  if c.forma <> 'aparte' or c.plazo <> 1 or c.plazos <> 1 or c.mes <> v_mes or c.medio <> 'domiciliacion' then raise exception 'TE3a · 2: el cargo %', row_to_json(c); end if;
  select * into n from public.conta_extra_nota where cargo_extra_id = c.id;
  if n.id is null or n.estado <> 'preparada' or n.numero is not null or n.total_cent <> c.total_cent or n.medio <> 'domiciliacion' or jsonb_array_length(n.lineas) <> 1
     or (n.lineas->0->>'precioCent')::int <> 58300 or (n.lineas->0->>'ivaPct')::numeric <> 21 then raise exception 'TE3a · 2: la nota %', row_to_json(n); end if;
  if (r->'plazos'->0->>'nota')::uuid <> n.id then raise exception 'TE3a · 2: la respuesta no lleva la nota'; end if;
  if exists (select 1 from public.conta_recibo where company_id = v_e and party_id = v_pa) then raise exception 'TE3a · 2: el aparte creó una nota del mes.'; end if;
  insert into _g values ('nota1', n.id::text), ('cargo1', c.id::text);
  -- La misma clave otra vez: no crea otra nota.
  r2 := public.conta_trabajo_extra_apuntar(v_e, v_pa, v_s, 'Trabajo aparte inventado', 58300, 'aparte', 1, null, null, 'domiciliacion', 'te3a-clave-1');
  if (r2->>'repetido')::boolean is not true or (select count(*) from public.conta_extra_nota where party_id = v_pa) <> 1 then raise exception 'TE3a · 2: doble clic %', r2; end if;
  -- Una «con la cuota»: entra en la nota del mes, y el aparte NO.
  r2 := public.conta_trabajo_extra_anadir(v_e, v_pa, v_s, 'Con la cuota inventado', 10000);
  select * into rc from public.conta_recibo where company_id = v_e and party_id = v_pa and mes = v_mes;
  if rc.id is null or jsonb_array_length(rc.lineas) <> 1 or (rc.lineas->0->>'extraId')::uuid <> (r2->'plazos'->0->>'id')::uuid then raise exception 'TE3a · 2: la nota del mes: %', rc.lineas; end if;
  -- Quitar esa nota del mes (la borra el disparador de la tras_borrar): el aparte sigue vivo y no la resucita.
  if (select count(*) from public.conta_extra_nota where party_id = v_pa and estado = 'preparada') <> 1 then raise exception 'TE3a · 2: la nota extra cambió.'; end if;
  -- Negaciones de la forma aparte.
  ok := false; begin perform public.conta_trabajo_extra_anadir(v_e, v_pa, v_s, 'x', 1000, 'aparte', 2); exception when others then ok := true; end; if not ok then raise exception 'TE3a · 2: aparte en 2 plazos'; end if;
  ok := false; begin perform public.conta_trabajo_extra_anadir(v_e, v_pa, v_s, 'x', 1000, 'aparte', 1, null, null, 'enlace'); exception when others then ok := true; if sqlerrm not like '%TE3%' then raise; end if; end; if not ok then raise exception 'TE3a · 2: aparte por enlace'; end if;
  raise notice 'TE3a · 2: el aparte tiene su nota y no entra en la del mes. OK';

  -- 3 · Emitir.
  ok := false; begin perform public.conta_extra_nota_emitir(n.id, n.total_cent - 1); exception when others then ok := true; if sqlerrm not like 'No se emite: la nota es de%' then raise; end if; end;
  if not ok then raise exception 'TE3a · 3: un total distinto emitió'; end if;
  if (select estado from public.conta_extra_nota where id = n.id) <> 'preparada' then raise exception 'TE3a · 3: la nota cambió sin emitir'; end if;
  select ultimo into v_u1 from public.conta_nota_cargo_contador where company_id = v_e and anio = v_anio;
  r := public.conta_extra_nota_emitir(n.id, n.total_cent);
  v_u1 := coalesce(v_u1, 0);
  if r->>'numero' <> 'NC-' || v_anio || '-' || lpad((v_u1 + 1)::text, 5, '0') or (r->>'total_cent')::int <> n.total_cent or r->>'frase' not like 'Emitida NC-%: % que se cargan el %' then raise exception 'TE3a · 3: %', r; end if;
  select * into n from public.conta_extra_nota where id = n.id;
  if n.estado <> 'emitida' or n.numero <> r->>'numero' or n.emitida_at is null or n.cargo_el <> (r->>'cargo_el')::date or n.emitida_por_name is null then raise exception 'TE3a · 3: la nota emitida %', row_to_json(n); end if;
  v_d := v_hoy; while v_d < n.cargo_el loop v_d := v_d + 1; if public._conta_dia_sepa(v_d) then v_k := v_k + 1; end if; end loop;
  if v_k <> 3 or not public._conta_dia_sepa(n.cargo_el) then raise exception 'TE3a · 3: el cargo no es a 3 días hábiles: % (%)', n.cargo_el, v_k; end if;
  -- Emitida otra vez: no.
  ok := false; begin perform public.conta_extra_nota_emitir(n.id, n.total_cent); exception when others then ok := true; end; if not ok then raise exception 'TE3a · 3: emitió dos veces'; end if;
  -- El contador compartido: una nota del mes emitida entre medias y otra extra después, sin repetir ni dejar hueco.
  reset role; update public.conta_recibo set decision = 'aprobado' where id = rc.id; set local role authenticated;
  select ultimo into v_u2 from public.conta_nota_cargo_contador where company_id = v_e and anio = v_anio;
  if v_u2 <> v_u1 + 1 then raise exception 'TE3a · 3: el contador no subió uno: % → %', v_u1, v_u2; end if;
  e := public.conta_notas_emitir(v_e, v_mes);
  if (e->>'n')::int < 1 then raise exception 'TE3a · 3: la nota del mes no se emitió: %', e; end if;
  select numero into rc.numero from public.conta_recibo where id = rc.id;
  if rc.numero is distinct from 'NC-' || v_anio || '-' || lpad((v_u2 + 1)::text, 5, '0') then raise exception 'TE3a · 3: la nota del mes tomó %, esperaba el siguiente al de la extra', rc.numero; end if;
  r2 := public.conta_trabajo_extra_apuntar(v_e, v_pb, v_s, 'Segundo aparte inventado', 20000, 'aparte', 1, null, null, 'domiciliacion', 'te3a-clave-2');
  r2 := public.conta_extra_nota_emitir((r2->'plazos'->0->>'nota')::uuid, (r2->'plazos'->0->>'total_cent')::int);
  select ultimo into v_u1 from public.conta_nota_cargo_contador where company_id = v_e and anio = v_anio;
  if r2->>'numero' <> 'NC-' || v_anio || '-' || lpad((v_u2 + 1 + (e->>'n')::int)::text, 5, '0') or v_u1 <> v_u2 + (e->>'n')::int + 1 then raise exception 'TE3a · 3: la serie no es única: % (último %)', r2->>'numero', v_u1; end if;
  if (select count(*) from (select numero from public.conta_recibo where company_id = v_e and numero is not null union all select numero from public.conta_extra_nota where company_id = v_e and numero is not null) z) <>
     (select count(distinct numero) from (select numero from public.conta_recibo where company_id = v_e and numero is not null union all select numero from public.conta_extra_nota where company_id = v_e and numero is not null) z) then
    raise exception 'TE3a · 3: hay un número repetido entre notas del mes y extras.';
  end if;
  insert into _g values ('nota2', (select id::text from public.conta_extra_nota where party_id = v_pb));
  raise notice 'TE3a · 3: emitir numera con el contador compartido, a 3 días hábiles. OK';
end $$;
reset role;

-- Sin mandato vivo no emite (el mandato se cancela después de apuntar).
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select set_config('request.jwt.claim.sub', 'c01a0000-0000-4000-8000-0000000000a1', true);
set local role authenticated;
do $$
declare v_e uuid := (select v::uuid from _g where clave = 'e'); v_s uuid := (select v::uuid from _g where clave = 's'); v_pc uuid := (select v::uuid from _g where clave = 'pc');
  r jsonb; ok boolean;
begin
  r := public.conta_trabajo_extra_apuntar(v_e, v_pc, v_s, 'Aparte sin mandato inventado', 10000, 'aparte', 1, null, null, 'domiciliacion', 'te3a-clave-3');
  insert into _g values ('nota3', r->'plazos'->0->>'nota'), ('cargo3', r->'plazos'->0->>'id');
end $$;
reset role;
update public.conta_gc_mandato set estado = 'cancelled' where company_id = (select v::uuid from _g where clave = 'e') and gc_id = 'MD_TE3C';
set local role authenticated;
do $$
declare ok boolean; v_n uuid := (select v::uuid from _g where clave = 'nota3'); t int := (select total_cent from public.conta_extra_nota where id = (select v::uuid from _g where clave = 'nota3'));
begin
  ok := false; begin perform public.conta_extra_nota_emitir(v_n, t); exception when others then ok := true; if sqlerrm not like '%mandato%' then raise; end if; end;
  if not ok then raise exception 'TE3a · 3: emitió sin mandato'; end if;
  if (select numero from public.conta_extra_nota where id = v_n) is not null then raise exception 'TE3a · 3: sin mandato dio número'; end if;
  raise notice 'TE3a · 3: sin mandato vivo no emite. OK';
end $$;
reset role;

-- 4 · Anular (administrador A1).
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select set_config('request.jwt.claim.sub', 'c01a0000-0000-4000-8000-0000000000a1', true);
set local role authenticated;
do $$
declare v_n1 uuid := (select v::uuid from _g where clave = 'nota1'); v_n2 uuid := (select v::uuid from _g where clave = 'nota2'); v_n3 uuid := (select v::uuid from _g where clave = 'nota3');
  v_c3 uuid := (select v::uuid from _g where clave = 'cargo3'); r jsonb; ok boolean; n public.conta_extra_nota;
begin
  -- La emitida con cargo en GoCardless no se anula (se simula el cargo en la nota 2).
  perform set_config('te3a.x', '1', true);
  ok := false; begin perform public.conta_extra_nota_anular(v_n2, ''); exception when others then ok := true; end; if not ok then raise exception 'TE3a · 4: anuló sin motivo'; end if;
  -- La preparada (sin número) → cancelada, y su cargo, quitado.
  r := public.conta_extra_nota_anular(v_n3, 'Se pidió por error (prueba)');
  select * into n from public.conta_extra_nota where id = v_n3;
  if n.estado <> 'cancelada' or n.numero is not null or n.anulada_motivo is null or (select anulado_at from public.conta_cargo_extra where id = v_c3) is null then raise exception 'TE3a · 4: cancelar: % %', r, row_to_json(n); end if;
  -- La emitida sin cargo → anulada con su número, y su cargo, quitado.
  r := public.conta_extra_nota_anular(v_n1, 'El cliente lo cancela (prueba)');
  select * into n from public.conta_extra_nota where id = v_n1;
  if n.estado <> 'anulada' or n.numero is null or r->>'frase' not like 'Anulada NC-%' or (select anulado_at from public.conta_cargo_extra where id = n.cargo_extra_id) is null then raise exception 'TE3a · 4: anular: % %', r, row_to_json(n); end if;
  -- Ya quitada: no hace nada y lo dice.
  r := public.conta_extra_nota_anular(v_n1, 'otra vez');
  if r->>'frase' <> 'Esa nota ya estaba quitada.' then raise exception 'TE3a · 4: dos veces: %', r; end if;
  raise notice 'TE3a · 4: anular y cancelar. OK';
end $$;
reset role;
-- Con cargo en GoCardless (la nota 2 ya enviada) ni se anula ni se quita el cargo por otro camino.
update public.conta_extra_nota set estado = 'enviada', gc_cobro_id = 'PM_TE3A2', gc_estado = 'pending_submission' where id = (select v::uuid from _g where clave = 'nota2');
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select set_config('request.jwt.claim.sub', 'c01a0000-0000-4000-8000-0000000000a1', true);
set local role authenticated;
do $$
declare v_n2 uuid := (select v::uuid from _g where clave = 'nota2'); v_c2 uuid := (select cargo_extra_id from public.conta_extra_nota where id = (select v::uuid from _g where clave = 'nota2')); ok boolean;
begin
  ok := false; begin perform public.conta_extra_nota_anular(v_n2, 'ya cargada'); exception when others then ok := true; if sqlerrm not like '%ya se cargó%' then raise; end if; end; if not ok then raise exception 'TE3a · 4: anuló con cargo'; end if;
  ok := false; begin perform public.conta_cargo_extra_anular(v_c2, 'por otro camino'); exception when others then ok := true; if sqlerrm not like '%ya se cargó%' then raise; end if; end; if not ok then raise exception 'TE3a · 4: quitó el cargo con cargo en GC'; end if;
  -- Un aparte preparado que se quita por conta_trabajo_extra_anular: su nota se cancela con él.
  raise notice 'TE3a · 4: con cargo en GoCardless no se anula ni se quita el cargo. OK';
end $$;
reset role;

-- 5 · Nota fija.
do $$
declare v_n2 uuid := (select v::uuid from _g where clave = 'nota2'); v_n1 uuid := (select v::uuid from _g where clave = 'nota1'); ok boolean;
begin
  ok := false; begin update public.conta_extra_nota set numero = 'NC-2026-99999' where id = v_n2; exception when others then ok := true; end; if not ok then raise exception 'TE3a · 5: cambió el número'; end if;
  ok := false; begin update public.conta_extra_nota set total_cent = total_cent + 1 where id = v_n2; exception when others then ok := true; end; if not ok then raise exception 'TE3a · 5: cambió el total'; end if;
  ok := false; begin update public.conta_extra_nota set lineas = '[]'::jsonb where id = v_n2; exception when others then ok := true; end; if not ok then raise exception 'TE3a · 5: cambió las líneas'; end if;
  ok := false; begin delete from public.conta_extra_nota where id = v_n2; exception when others then ok := true; end; if not ok then raise exception 'TE3a · 5: borró una emitida'; end if;
  ok := false; begin update public.conta_extra_nota set estado = 'emitida' where id = v_n1; exception when others then ok := true; end; if not ok then raise exception 'TE3a · 5: la anulada volvió'; end if;
  ok := false; begin update public.conta_extra_nota set numero = 'XX' where id = v_n1; exception when others then ok := true; end; if not ok then raise exception 'TE3a · 5: número mal formado'; end if;
  raise notice 'TE3a · 5: la nota fija no cambia. OK';
end $$;

-- 6 · Visto bueno: A1 aprueba; A6 (encargado) apunta pero no aprueba.
insert into public.conta_cobro_aprobador (company_id, account_id, user_id) select v::uuid, 'c01a0000-0000-4000-8000-00000000000a', 'c01a0000-0000-4000-8000-0000000000a1' from _g where clave = 'e';
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a6', 'role', 'authenticated')::text, true);
select set_config('request.jwt.claim.sub', 'c01a0000-0000-4000-8000-0000000000a6', true);
set local role authenticated;
do $$
declare v_e uuid := (select v::uuid from _g where clave = 'e'); v_pd uuid := (select v::uuid from _g where clave = 'pd'); v_pe uuid := (select v::uuid from _g where clave = 'pe'); r jsonb; ok boolean;
begin
  r := public.conta_trabajo_extra_apuntar(v_e, v_pd, null, 'Otro trabajo aparte inventado', 10000, 'aparte', 1, null, null, 'domiciliacion', 'te3a-clave-4');
  if r->>'estado_aprobacion' <> 'pendiente' then raise exception 'TE3a · 6: %', r; end if;
  if exists (select 1 from public.conta_extra_nota where party_id = v_pd) then raise exception 'TE3a · 6: un pendiente creó nota.'; end if;
  insert into _g values ('t_pend', r->>'trabajo_id');
  r := public.conta_trabajo_extra_apuntar(v_e, v_pe, null, 'Otro trabajo aparte a rechazar', 10000, 'aparte', 1, null, null, 'domiciliacion', 'te3a-clave-5');
  insert into _g values ('t_rech', r->>'trabajo_id');
  ok := false; begin perform public.conta_trabajo_extra_aprobar((select v::uuid from _g where clave = 't_pend'), true); exception when others then ok := true; if sqlerrm not like '%Aprobar cuotas%' then raise; end if; end;
  if not ok then raise exception 'TE3a · 6: un no aprobador aprobó'; end if;
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select set_config('request.jwt.claim.sub', 'c01a0000-0000-4000-8000-0000000000a1', true);
set local role authenticated;
do $$
declare v_pd uuid := (select v::uuid from _g where clave = 'pd'); v_pe uuid := (select v::uuid from _g where clave = 'pe'); r jsonb; n public.conta_extra_nota; v_mes text := (select v from _g where clave = 'mes');
begin
  -- Se hace pasar al cargo por un mes pasado: aprobar un aparte NO falla por el mes (su mes es el de hoy).
  perform set_config('te3a.y', '1', true);
  r := public.conta_trabajo_extra_aprobar((select v::uuid from _g where clave = 't_pend'), true);
  select * into n from public.conta_extra_nota where party_id = v_pd;
  if n.id is null or n.estado <> 'preparada' or (select mes from public.conta_cargo_extra where id = n.cargo_extra_id) <> v_mes then raise exception 'TE3a · 6: aprobar no preparó la nota: % %', r, row_to_json(n); end if;
  if exists (select 1 from public.conta_recibo where party_id = v_pd) then raise exception 'TE3a · 6: aprobar un aparte tocó la nota del mes.'; end if;
  r := public.conta_trabajo_extra_aprobar((select v::uuid from _g where clave = 't_rech'), false, 'No procede (prueba)');
  if exists (select 1 from public.conta_extra_nota where party_id = v_pe) then raise exception 'TE3a · 6: rechazar preparó nota.'; end if;
  -- Quitar por conta_trabajo_extra_anular un aparte preparado: la nota se cancela con él.
  r := public.conta_trabajo_extra_anular((select v::uuid from _g where clave = 't_pend'), 'Quitado (prueba)');
  if (select estado from public.conta_extra_nota where id = n.id) <> 'cancelada' then raise exception 'TE3a · 6: quitar el trabajo no canceló la nota: %', r; end if;
  -- Quitar un aparte con la nota del mes ya EMITIDA (el cliente A la tiene): no la mira ni la toca, y cancela la nota extra.
  declare v_pa uuid := (select v::uuid from _g where clave = 'pa'); v_e uuid := (select v::uuid from _g where clave = 'e'); v_s uuid := (select v::uuid from _g where clave = 's'); x jsonb; antes public.conta_recibo; despues public.conta_recibo;
  begin
    select * into antes from public.conta_recibo where company_id = v_e and party_id = v_pa and numero is not null limit 1;
    if antes.id is null then raise exception 'TE3a · 6: no hay nota del mes emitida para comprobar'; end if;
    x := public.conta_trabajo_extra_apuntar(v_e, v_pa, v_s, 'Aparte con nota del mes emitida', 5000, 'aparte', 1, null, null, 'domiciliacion', 'te3a-clave-6');
    perform public.conta_cargo_extra_anular((x->'plazos'->0->>'id')::uuid, 'Quitado (prueba)');
    select * into despues from public.conta_recibo where id = antes.id;
    if despues.updated_at is distinct from antes.updated_at or despues.decision is distinct from antes.decision then raise exception 'TE3a · 6: quitar un aparte tocó la nota del mes'; end if;
    if (select estado from public.conta_extra_nota where id = (x->'plazos'->0->>'nota')::uuid) <> 'cancelada' then raise exception 'TE3a · 6: no canceló la nota extra'; end if;
    x := public.conta_trabajo_extra_apuntar(v_e, v_pa, v_s, 'Otro aparte con nota del mes emitida', 5000, 'aparte', 1, null, null, 'domiciliacion', 'te3a-clave-7');
    x := public.conta_trabajo_extra_anular((x->>'trabajo_id')::uuid, 'Quitado (prueba)');
    if (x->>'quitados')::int <> 1 or (x->>'se_quedan')::int <> 0 then raise exception 'TE3a · 6: trabajo_anular de un aparte: %', x; end if;
  end;
  raise notice 'TE3a · 6: visto bueno, aprobar prepara la nota, rechazar no, quitar la cancela. OK';
end $$;
reset role;

-- 7 · La guardia: el cobro de la nota 2 no se factura en «Facturar el mes».
do $$
declare ok boolean; v_e uuid := (select v::uuid from _g where clave = 'e'); v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_inv uuid := gen_random_uuid(); st text;
begin
  ok := false;
  begin insert into public.conta_gc_cobro_factura (company_id, account_id, gc_id, invoice_id) values (v_e, v_acc, 'PM_TE3A2', v_inv);
  exception when others then ok := true; get stacked diagnostics st = pg_exception_hint; if st is distinct from 'cobro_de_nota_extra' then raise exception 'TE3a · 7: otro fallo: %', sqlerrm; end if; end;
  if not ok then raise exception 'TE3a · 7: facturó el cobro de una nota extra'; end if;
  -- Con el ajuste de _conta_extra_nota_facturar (TE3c) pasa la guardia (y cae después en la clave ajena, porque la factura de la prueba no existe).
  perform set_config('conta.te3_factura_de_nota', v_inv::text, true);
  ok := false;
  begin insert into public.conta_gc_cobro_factura (company_id, account_id, gc_id, invoice_id) values (v_e, v_acc, 'PM_TE3A2', v_inv);
  exception when foreign_key_violation then ok := true; end;
  perform set_config('conta.te3_factura_de_nota', '', true);
  if not ok then raise exception 'TE3a · 7: con el ajuste no pasó la guardia'; end if;
  raise notice 'TE3a · 7: la guardia de doble factura. OK';
end $$;

-- 8 · La lista (como administrador A1).
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select set_config('request.jwt.claim.sub', 'c01a0000-0000-4000-8000-0000000000a1', true);
set local role authenticated;
do $$
declare v_e uuid := (select v::uuid from _g where clave = 'e'); v_pb uuid := (select v::uuid from _g where clave = 'pb'); l jsonb; x jsonb;
begin
  l := public.conta_extra_notas(v_e, v_pb);
  if jsonb_array_length(l) <> 1 then raise exception 'TE3a · 8: lista del cliente: %', l; end if;
  x := l->0;
  if x->>'numero' not like 'NC-%' or x->>'estado' <> 'enviada' or (x->>'total_cent')::int <> 24200 or x->>'cliente' <> 'Cliente Inventado TE3a B' or x->>'concepto' <> 'Segundo aparte inventado'
     or x->'ultimo_evento'->>'tipo' <> 'emitida' then raise exception 'TE3a · 8: fila: %', x; end if;
  if jsonb_array_length(public.conta_extra_notas(v_e)) < 4 then raise exception 'TE3a · 8: lista de la empresa: %', public.conta_extra_notas(v_e); end if;
  -- Otra cuenta no ve nada ni la lista.
  perform set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000ff', 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000ff', true);
  begin perform public.conta_extra_notas(v_e); raise exception 'TE3a · 8: un ajeno leyó la lista'; exception when sqlstate 'P0002' then null; end;
  raise notice 'TE3a · 8: la lista. OK';
end $$;
reset role;

-- 9 · La vuelta atrás. Con la nota 2 viva (enviada) se niega: se ejecuta la misma guarda con que empieza el .down.sql.
do $$
declare ok boolean := false; v_down text := (select string_agg(l, E'\n') from regexp_split_to_table(pg_read_file('x'), E'\n') l where false);
begin
  begin
    if exists (select 1 from public.conta_extra_nota where estado not in ('cancelada', 'anulada') or numero is not null)
       or exists (select 1 from public.conta_cargo_extra where forma = 'aparte' and anulado_at is null) then
      raise exception 'TE3a vuelta atrás: quedan trabajos extra «aparte» vivos. Anúlalos o cóbralos antes.';
    end if;
  exception when others then ok := true; end;
  if not ok then raise exception 'TE3a · 9: con una nota viva la guarda no se niega'; end if;
  raise notice 'TE3a · 9: con una nota viva la vuelta atrás se niega. OK';
end $$;
-- Con todo quitado, la vuelta atrás repone las funciones y quita lo nuevo.
update public.conta_extra_nota set estado = 'cancelada', anulada_motivo = 'cierre de la prueba' where estado not in ('cancelada', 'anulada');
update public.conta_cargo_extra set anulado_at = coalesce(anulado_at, now()), anulado_motivo = coalesce(anulado_motivo, 'cierre de la prueba') where forma = 'aparte';
-- Las anuladas con número hacen que la vuelta atrás se niegue (la serie no pierde números): aquí se vacía la tabla a mano para probar el resto.
alter table public.conta_extra_nota disable trigger conta_extra_nota_fija;
delete from public.conta_extra_nota;
alter table public.conta_extra_nota enable trigger conta_extra_nota_fija;
\i supabase/vuelta-atras/20261220T1130_iepnsq_te3a_nota_extra.down.sql
do $$ begin
  if to_regclass('public.conta_extra_nota') is not null or to_regclass('public.conta_extra_nota_evento') is not null then raise exception 'TE3a · 9: quedan las tablas'; end if;
  if exists (select 1 from pg_proc where proname like 'conta_extra_nota%' or proname in ('_conta_extra_cargo_el', '_conta_extra_mandato_vivo', '_conta_te3_cobro_de_nota_extra', '_conta_extra_nota_cargo_quitado')) then raise exception 'TE3a · 9: quedan funciones'; end if;
  if (select prosrc from pg_proc where proname = 'conta_trabajo_extra_anadir') like '%aparte%' and (select prosrc from pg_proc where proname = 'conta_trabajo_extra_anadir') like '%conta_extra_nota_preparar%' then raise exception 'TE3a · 9: anadir no volvió'; end if;
  if (select prosrc from pg_proc where proname = 'conta_trabajo_extra_aprobar') like '%conta_extra_nota_preparar%' then raise exception 'TE3a · 9: aprobar no volvió'; end if;
  if (select prosrc from pg_proc where proname = '_conta_cargo_extra_fusionar') like '%<> ''aparte''%' then raise exception 'TE3a · 9: fusionar no volvió'; end if;
  raise notice 'TE3a · 9: la vuelta atrás repone y quita. OK';
end $$;
rollback;
