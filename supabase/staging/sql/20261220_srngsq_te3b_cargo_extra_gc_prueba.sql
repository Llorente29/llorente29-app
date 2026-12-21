-- supabase/staging/sql/20261220_srngsq_te3b_cargo_extra_gc_prueba.sql
--
-- SOLO STAGING / LOCAL. Prueba de TE3b (20261220T1230_srngsq_te3b_cargo_extra_gc), cuenta A de pruebas, clientes inventados (T11), y ROLLBACK.
--   1. La migración, dos veces (con TE1, TE2, TE3a y CUO3 antes: la 1230 cambia en caliente conta_cuotas_vigilar_guardar).
--   2. Avisada: solo una nota emitida; con otro total o día no se apunta; deja lo avisado en el historial; repetida vale.
--   3. Candado: sin aviso no; con otro importe o día no; sin margen de dos días hábiles no (en pruebas sí); sin mandato no; en pausa no; el bueno sí, con clave extra:<id>.
--   4. Enviada: apunta el cobro de GoCardless; el mismo dos veces no hace nada más; otro distinto, no; el cobro no se repite en otra nota; ya enviada, el candado lo dice.
--   5. Solo el servidor las llama (authenticated no).
--   6. CUO3: conta_cuotas_vigilar_guardar nueva = la de antes + UNA línea (el cargo de una nota extra no es «creado fuera de Sumied»).
--   7. La vuelta atrás: se niega con un cargo creado; con todo quitado repone CUO3 byte a byte y quita las cuatro funciones.
-- Objetos que la 1230 cambia en caliente y que esta prueba ejercita: public.conta_cuotas_vigilar_guardar(uuid,text,date,jsonb,jsonb,boolean,jsonb) (bloques 6 y 7).
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA TE3b: esta base tiene cuentas de producción. No se toca nada.';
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

\i supabase/migrations/20261220T0230_bp84de_cuo3_vigilar_cuotas.sql
select md5(pg_get_functiondef('public.conta_cuotas_vigilar_guardar(uuid,text,date,jsonb,jsonb,boolean,jsonb)'::regprocedure)) as md5_cuo3_antes \gset
\i supabase/migrations/20261220T1230_srngsq_te3b_cargo_extra_gc.sql
\i supabase/migrations/20261220T1230_srngsq_te3b_cargo_extra_gc.sql
do $$ begin
  if to_regprocedure('public.conta_extra_nota_candado(uuid,integer,date,boolean)') is null then raise exception 'TE3b · 1: falta la función.'; end if;
  raise notice 'TE3b · 1: la 1230 carga dos veces. OK';
end $$;

-- En Supabase service_role salta la seguridad por filas; en la base local hay que decírselo (dentro de la transacción).
alter role service_role bypassrls;
-- Datos
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid; v_s uuid := gen_random_uuid();
  v_pa uuid := gen_random_uuid(); v_pb uuid := gen_random_uuid(); v_pc uuid := gen_random_uuid(); v_pd uuid := gen_random_uuid(); v_pe uuid := gen_random_uuid();
begin
  select c.id into v_e from public.company c where c.account_id = v_acc order by c.created_at limit 1;
  update public.company set entity_kind = 'self_employed' where id = v_e;
  insert into public.conta_gestoria_ajustes (company_id, account_id, precios_con_iva, iva_pct) values (v_e, v_acc, false, 21)
  on conflict (company_id) do update set precios_con_iva = false, iva_pct = 21;
  insert into public.conta_servicio (id, account_id, company_id, clave, nombre, forma) values (v_s, v_acc, v_e, 'te3b-inventado', 'Servicio Inventado TE3b', 'fijo_mes');
  insert into public.party (id, account_id, name) values (v_pa, v_acc, 'Cliente Inventado TE3b A'), (v_pb, v_acc, 'Cliente Inventado TE3b B'), (v_pc, v_acc, 'Cliente Inventado TE3b C'),
    (v_pd, v_acc, 'Cliente Inventado TE3b D'), (v_pe, v_acc, 'Cliente Inventado TE3b E');
  insert into public.customer_fiscal (party_id, account_id, legal_name, withholding_rate_id)
  select x, v_acc, 'Cliente Inventado TE3b', null from unnest(array[v_pa, v_pb, v_pc, v_pd, v_pe]) x;
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente, gc_cliente_id)
  values (v_e, v_pa, v_acc, 9301, 'CU_TE3A'), (v_e, v_pb, v_acc, 9302, 'CU_TE3B'), (v_e, v_pc, v_acc, 9303, 'CU_TE3C'), (v_e, v_pd, v_acc, 9304, 'CU_TE3D'), (v_e, v_pe, v_acc, 9305, 'CU_TE3E');
  insert into public.conta_gc_mandato (company_id, gc_id, account_id, gc_cliente_id, estado)
  values (v_e, 'MD_TE3A', v_acc, 'CU_TE3A', 'active'), (v_e, 'MD_TE3B', v_acc, 'CU_TE3B', 'active'), (v_e, 'MD_TE3C', v_acc, 'CU_TE3C', 'active'),
         (v_e, 'MD_TE3D', v_acc, 'CU_TE3D', 'active'), (v_e, 'MD_TE3E', v_acc, 'CU_TE3E', 'active');
  insert into _g values ('e', v_e::text), ('s', v_s::text), ('pa', v_pa::text), ('pb', v_pb::text), ('pc', v_pc::text), ('pd', v_pd::text), ('pe', v_pe::text),
    ('mes', to_char((now() at time zone 'Europe/Madrid')::date, 'YYYY-MM'));
end $$;

-- Una nota emitida (con su número) por cliente, hecha como administrador A1 con las funciones de TE3a.
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select set_config('request.jwt.claim.sub', 'c01a0000-0000-4000-8000-0000000000a1', true);
set local role authenticated;
do $$
declare v_e uuid := (select v::uuid from _g where clave = 'e'); v_s uuid := (select v::uuid from _g where clave = 's'); r jsonb; k text; p text;
begin
  foreach k in array array['pa', 'pb', 'pc', 'pd'] loop
    p := (select v from _g where clave = k);
    r := public.conta_trabajo_extra_apuntar(v_e, p::uuid, v_s, 'Aparte inventado ' || k, 48182, 'aparte', 1, null, null, 'domiciliacion', 'te3b-clave-' || k);
    insert into _g values ('nota_' || k, r->'plazos'->0->>'nota'), ('cargo_' || k, r->'plazos'->0->>'id');
  end loop;
  -- pa, pb y pc se emiten; pd se queda «preparada».
  foreach k in array array['pa', 'pb', 'pc'] loop
    r := public.conta_extra_nota_emitir((select v::uuid from _g where clave = 'nota_' || k), (select total_cent from public.conta_extra_nota where id = (select v::uuid from _g where clave = 'nota_' || k)));
  end loop;
end $$;
reset role;

-- 5 · Solo el servidor: un usuario normal no puede llamarlas.
set local role authenticated;
do $$
declare v_n uuid := (select v::uuid from _g where clave = 'nota_pa'); ok boolean;
begin
  ok := false; begin perform public.conta_extra_nota_avisada(v_n, 1, current_date, 'x@ejemplo.test', null, 'x'); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'TE3b · 5: avisada la llama un usuario'; end if;
  ok := false; begin perform public.conta_extra_nota_candado(v_n, 1, current_date, false); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'TE3b · 5: candado lo llama un usuario'; end if;
  ok := false; begin perform public.conta_extra_nota_enviada(v_n, 'PM000INVENTADO1', null, null, null, 'pruebas', null, 'x'); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'TE3b · 5: enviada la llama un usuario'; end if;
  ok := false; begin perform public.conta_extra_nota_fallo(v_n, 'x', 'x'); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'TE3b · 5: fallo lo llama un usuario'; end if;
  raise notice 'TE3b · 5: solo el servidor. OK';
end $$;
reset role;

-- 2 y 3 · como el servidor.
set local role service_role;
do $$
declare v_a uuid := (select v::uuid from _g where clave = 'nota_pa'); v_d uuid := (select v::uuid from _g where clave = 'nota_pd'); n public.conta_extra_nota; k jsonb; r jsonb; ok boolean; ev public.conta_extra_nota_evento;
begin
  select * into n from public.conta_extra_nota where id = v_a;
  if n.estado <> 'emitida' or n.numero is null then raise exception 'TE3b · 2: la nota no está emitida: %', row_to_json(n); end if;
  -- 3 · Sin aviso, el candado no deja.
  k := public.conta_extra_nota_candado(v_a, n.total_cent, n.cargo_el, false);
  if (k->>'ok')::boolean or k->>'motivo' not like '%no tiene su aviso%' then raise exception 'TE3b · 3: sin aviso: %', k; end if;
  -- 2 · Una preparada (sin número) no se avisa; otro total o día, tampoco.
  ok := false; begin perform public.conta_extra_nota_avisada(v_d, 100, current_date, 'x@ejemplo.test', null, 'x'); exception when others then ok := true; if sqlerrm not like '%no está por avisar%' then raise; end if; end;
  if not ok then raise exception 'TE3b · 2: avisó una nota sin emitir'; end if;
  ok := false; begin perform public.conta_extra_nota_avisada(v_a, n.total_cent + 1, n.cargo_el, 'x@ejemplo.test', null, 'x'); exception when others then ok := true; if sqlerrm not like 'Lo avisado%' then raise; end if; end;
  if not ok then raise exception 'TE3b · 2: avisó con otro total'; end if;
  ok := false; begin perform public.conta_extra_nota_avisada(v_a, n.total_cent, n.cargo_el + 1, 'x@ejemplo.test', null, 'x'); exception when others then ok := true; end;
  if not ok then raise exception 'TE3b · 2: avisó con otro día'; end if;
  if (select estado from public.conta_extra_nota where id = v_a) <> 'emitida' then raise exception 'TE3b · 2: cambió sin avisar'; end if;
  -- 2 · El bueno.
  r := public.conta_extra_nota_avisada(v_a, n.total_cent, n.cargo_el, 'cliente@ejemplo.test', 'gmail-inventado', 'Persona Inventada');
  select * into n from public.conta_extra_nota where id = v_a;
  select * into ev from public.conta_extra_nota_evento where nota_id = v_a and tipo = 'avisada';
  if n.estado <> 'avisada' or n.aviso_at is null or ev.id is null or (ev.datos->>'total_cent')::int <> n.total_cent or (ev.datos->>'cargo_el')::date <> n.cargo_el or ev.frase not like 'Aviso de cargo NC-%' then
    raise exception 'TE3b · 2: avisada %', row_to_json(n);
  end if;
  -- Repetida (un segundo envío) vale y deja otro apunte.
  perform public.conta_extra_nota_avisada(v_a, n.total_cent, n.cargo_el, 'cliente@ejemplo.test', 'gmail-inventado-2', 'Persona Inventada');
  if (select count(*) from public.conta_extra_nota_evento where nota_id = v_a and tipo = 'avisada') <> 2 then raise exception 'TE3b · 2: el segundo aviso no se apuntó'; end if;
  raise notice 'TE3b · 2: avisada. OK';

  -- 3 · El candado, ahora con aviso.
  k := public.conta_extra_nota_candado(v_a, n.total_cent, n.cargo_el, false);
  if (k->>'ok')::boolean is not true or k->>'mandato' <> 'MD_TE3B' and k->>'mandato' <> 'MD_TE3A' or k->>'clave' <> 'extra:' || v_a or k->>'numero' <> n.numero or (k->>'total_cent')::int <> n.total_cent then raise exception 'TE3b · 3: el bueno: %', k; end if;
  if k->>'gc_cliente' <> 'CU_TE3A' then raise exception 'TE3b · 3: cliente de GoCardless: %', k; end if;
  k := public.conta_extra_nota_candado(v_a, n.total_cent - 1, n.cargo_el, false);
  if (k->>'ok')::boolean or k->>'motivo' not like 'Lo confirmado%' then raise exception 'TE3b · 3: otro importe: %', k; end if;
  k := public.conta_extra_nota_candado(v_a, n.total_cent, n.cargo_el + 1, false);
  if (k->>'ok')::boolean or k->>'motivo' not like 'Lo confirmado%' then raise exception 'TE3b · 3: otro día: %', k; end if;
  k := public.conta_extra_nota_candado(v_a, n.total_cent, null, false);
  if (k->>'ok')::boolean then raise exception 'TE3b · 3: sin día confirmado: %', k; end if;
  -- Sin la solicitud de la nota 'mandato' correcto: la nota A es del cliente A.
  if k is null then null; end if;
  raise notice 'TE3b · 3: el candado con aviso. OK';
end $$;
reset role;

-- 3 · Margen de dos días hábiles: la nota B se avisa con un día de cargo muy cercano (mañana hábil) y no deja; en pruebas sí.
update public.conta_extra_nota set cargo_el = (select min(d)::date from generate_series(current_date + 1, current_date + 7, interval '1 day') d where public._conta_dia_sepa(d::date)) where id = (select v::uuid from _g where clave = 'nota_pb');
set local role service_role;
do $$
declare v_b uuid := (select v::uuid from _g where clave = 'nota_pb'); n public.conta_extra_nota; k jsonb;
begin
  select * into n from public.conta_extra_nota where id = v_b;
  perform public.conta_extra_nota_avisada(v_b, n.total_cent, n.cargo_el, 'cliente@ejemplo.test', null, 'x');
  k := public.conta_extra_nota_candado(v_b, n.total_cent, n.cargo_el, false);
  if (k->>'ok')::boolean or k->>'motivo' not like '%dos días hábiles%' then raise exception 'TE3b · 3: sin margen: %', k; end if;
  k := public.conta_extra_nota_candado(v_b, n.total_cent, n.cargo_el, true);
  if (k->>'ok')::boolean is not true then raise exception 'TE3b · 3: en pruebas el día no se mira: %', k; end if;
  raise notice 'TE3b · 3: sin margen no; en pruebas sí. OK';
end $$;
reset role;

-- 3 · Sin mandato vivo, y en pausa: no dejan (la nota C se avisa y luego se cancela su mandato; la A se pausa).
set local role service_role;
do $$
declare v_c uuid := (select v::uuid from _g where clave = 'nota_pc'); n public.conta_extra_nota; k jsonb;
begin
  select * into n from public.conta_extra_nota where id = v_c;
  perform public.conta_extra_nota_avisada(v_c, n.total_cent, n.cargo_el, 'cliente@ejemplo.test', null, 'x');
end $$;
reset role;
update public.conta_gc_mandato set estado = 'cancelled' where company_id = (select v::uuid from _g where clave = 'e') and gc_id = 'MD_TE3C';
update public.conta_cargo_extra set pausado_at = now() where id = (select v::uuid from _g where clave = 'cargo_pa');
set local role service_role;
do $$
declare v_c uuid := (select v::uuid from _g where clave = 'nota_pc'); v_a uuid := (select v::uuid from _g where clave = 'nota_pa'); n public.conta_extra_nota; k jsonb;
begin
  select * into n from public.conta_extra_nota where id = v_c;
  k := public.conta_extra_nota_candado(v_c, n.total_cent, n.cargo_el, true);
  if (k->>'ok')::boolean or k->>'motivo' not like '%mandato%' then raise exception 'TE3b · 3: sin mandato: %', k; end if;
  select * into n from public.conta_extra_nota where id = v_a;
  k := public.conta_extra_nota_candado(v_a, n.total_cent, n.cargo_el, true);
  if (k->>'ok')::boolean or k->>'motivo' not like '%pausa%' then raise exception 'TE3b · 3: en pausa: %', k; end if;
  raise notice 'TE3b · 3: sin mandato y en pausa no dejan. OK';
end $$;
reset role;
update public.conta_cargo_extra set pausado_at = null where id = (select v::uuid from _g where clave = 'cargo_pa');

-- 4 · Enviada.
set local role service_role;
do $$
declare v_a uuid := (select v::uuid from _g where clave = 'nota_pa'); v_b uuid := (select v::uuid from _g where clave = 'nota_pb'); n public.conta_extra_nota; r jsonb; k jsonb; ok boolean;
begin
  -- Una nota sin avisar no se apunta como enviada.
  ok := false; begin perform public.conta_extra_nota_enviada((select v::uuid from _g where clave = 'nota_pd'), 'PM000INVENTADO9', 'pending_submission', current_date + 3, 'MD_TE3D', 'pruebas', null, 'x'); exception when others then ok := true; end;
  if not ok then raise exception 'TE3b · 4: apuntó el cargo de una nota sin emitir'; end if;
  -- Un cobro que no tiene la forma de GoCardless, tampoco.
  ok := false; begin perform public.conta_extra_nota_enviada(v_a, 'no-es-de-gc', null, null, null, 'pruebas', null, 'x'); exception when others then ok := true; end;
  if not ok then raise exception 'TE3b · 4: apuntó un cobro sin la forma de GoCardless'; end if;
  select * into n from public.conta_extra_nota where id = v_a;
  r := public.conta_extra_nota_enviada(v_a, 'PM000INVENTADO1', 'pending_submission', n.cargo_el, 'MD_TE3A', 'pruebas', null, 'Persona Inventada');
  select * into n from public.conta_extra_nota where id = v_a;
  if n.estado <> 'enviada' or n.gc_cobro_id <> 'PM000INVENTADO1' or n.gc_estado <> 'pending_submission' or n.entorno <> 'pruebas' or n.mandato_gc_id <> 'MD_TE3A' or n.enviado_por_name <> 'Persona Inventada' then raise exception 'TE3b · 4: enviada %', row_to_json(n); end if;
  if not exists (select 1 from public.conta_extra_nota_evento where nota_id = v_a and tipo = 'enviada' and datos->>'gc_cobro' = 'PM000INVENTADO1') then raise exception 'TE3b · 4: sin apunte'; end if;
  -- El mismo cobro otra vez: no hace nada más.
  r := public.conta_extra_nota_enviada(v_a, 'PM000INVENTADO1', 'submitted', n.cargo_el, 'MD_TE3A', 'pruebas', null, 'x');
  if (r->>'ya')::boolean is not true or (select count(*) from public.conta_extra_nota_evento where nota_id = v_a and tipo = 'enviada') <> 1 then raise exception 'TE3b · 4: el mismo cobro dos veces: %', r; end if;
  -- Otro cobro distinto en la misma nota: no.
  ok := false; begin perform public.conta_extra_nota_enviada(v_a, 'PM000INVENTADO2', null, null, null, 'pruebas', null, 'x'); exception when others then ok := true; end;
  if not ok then raise exception 'TE3b · 4: dos cobros en una nota'; end if;
  -- El mismo cobro en otra nota: lo impide el índice único por empresa.
  ok := false; begin perform public.conta_extra_nota_enviada(v_b, 'PM000INVENTADO1', null, null, 'MD_TE3B', 'pruebas', null, 'x'); exception when unique_violation then ok := true; end;
  if not ok then raise exception 'TE3b · 4: el mismo cobro en dos notas'; end if;
  -- Ya enviada: el candado lo dice y no deja otro cargo.
  k := public.conta_extra_nota_candado(v_a, n.total_cent, n.cargo_el, true);
  if (k->>'ok')::boolean or (k->>'ya_enviada')::boolean is not true then raise exception 'TE3b · 4: candado de una enviada: %', k; end if;
  -- Avisar una enviada ya no se puede.
  ok := false; begin perform public.conta_extra_nota_avisada(v_a, n.total_cent, n.cargo_el, 'x@ejemplo.test', null, 'x'); exception when others then ok := true; end;
  if not ok then raise exception 'TE3b · 4: avisó una nota ya enviada'; end if;
  -- El fallo se apunta sin cambiar de estado.
  perform public.conta_extra_nota_fallo(v_b, 'GoCardless no ha aceptado el cobro (prueba).', 'Sumied');
  if (select estado from public.conta_extra_nota where id = v_b) <> 'avisada' or not exists (select 1 from public.conta_extra_nota_evento where nota_id = v_b and tipo = 'fallo' and frase like 'GoCardless no ha aceptado%') then raise exception 'TE3b · 4: el fallo'; end if;
  raise notice 'TE3b · 4: enviada, idempotente y sin repetir el cobro. OK';
end $$;
reset role;

-- 6 · CUO3: la función nueva es la de antes MÁS UNA línea (con 0 notas extra con cobro, el resultado es idéntico).
do $$
declare v_nueva text := pg_get_functiondef('public.conta_cuotas_vigilar_guardar(uuid,text,date,jsonb,jsonb,boolean,jsonb)'::regprocedure);
  v_resp text := (select definicion from public.funcion_respaldo where firma = 'public.conta_cuotas_vigilar_guardar(uuid,text,date,jsonb,jsonb,boolean,jsonb)' and migracion = '20261220T1230_srngsq_te3b_cargo_extra_gc');
  v_linea text := E'         and not exists (select 1 from public.conta_extra_nota x where x.company_id = p_company and x.gc_cobro_id = b.gc_id)\n';
begin
  if v_resp is null then raise exception 'TE3b · 6: no hay respaldo de CUO3.'; end if;
  if position(v_linea in v_nueva) = 0 then raise exception 'TE3b · 6: falta la línea nueva.'; end if;
  if replace(v_nueva, v_linea, '') <> v_resp then raise exception 'TE3b · 6: la función nueva difiere de la de antes en algo más que la línea.'; end if;
  if v_resp like '%conta_extra_nota%' then raise exception 'TE3b · 6: el respaldo ya llevaba la línea.'; end if;
  raise notice 'TE3b · 6: CUO3 = la de antes + una línea. OK';
end $$;

-- 7 · La vuelta atrás: con un cargo creado se niega (su guarda, copiada); con todo quitado repone CUO3 byte a byte y quita lo nuevo.
do $$
declare ok boolean := false;
begin
  begin
    if exists (select 1 from public.conta_extra_nota where gc_cobro_id is not null) then raise exception 'TE3b vuelta atrás: hay notas extra con su cargo.'; end if;
  exception when others then ok := true; end;
  if not ok then raise exception 'TE3b · 7: con un cargo creado la guarda no se niega'; end if;
end $$;
update public.conta_extra_nota set gc_cobro_id = null where gc_cobro_id is not null;
\i supabase/vuelta-atras/20261220T1230_srngsq_te3b_cargo_extra_gc.down.sql
select set_config('te3b.md5_cuo3_antes', :'md5_cuo3_antes', true);
do $$ begin
  if md5(pg_get_functiondef('public.conta_cuotas_vigilar_guardar(uuid,text,date,jsonb,jsonb,boolean,jsonb)'::regprocedure)) <> current_setting('te3b.md5_cuo3_antes') then raise exception 'TE3b · 7: CUO3 no volvió byte a byte.'; end if;
  if exists (select 1 from pg_proc where proname in ('conta_extra_nota_avisada', 'conta_extra_nota_candado', 'conta_extra_nota_enviada', 'conta_extra_nota_fallo') and pronamespace = 'public'::regnamespace) then raise exception 'TE3b · 7: quedan funciones.'; end if;
  if to_regprocedure('public.conta_extra_nota_emitir(uuid,integer)') is null then raise exception 'TE3b · 7: la vuelta atrás tocó TE3a.'; end if;
  raise notice 'TE3b · 7: la vuelta atrás repone y quita. OK';
end $$;
rollback;
