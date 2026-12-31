-- supabase/staging/sql/20261231_ygm108_sub1_subvenciones_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de SUB1 (20261231T0020_ygm108_sub1_subvenciones), que el ensayo pone delante en la misma sesión, con SIM1.
-- Todo en una transacción con ROLLBACK. Nombra lo que añade: public.conta_cyn_bdns, public.conta_cyn_subv_decision, public.conta_cyn_bdns_desde(),
-- public.conta_cyn_bdns_indice(jsonb), public.conta_cyn_bdns_toca(integer), public.conta_cyn_bdns_apuntar(text, jsonb, text), public.conta_cyn_bdns_despertar(),
-- public._conta_cyn_municipio_llano(text), public._conta_cyn_nuts(text), public._conta_cyn_seccion(text), public._conta_cyn_seccion_iae(text, text), public._conta_cyn_subv_perfiles(uuid),
-- public._conta_cyn_bdns_vivas(), public._conta_cyn_subv_pares(uuid, text, uuid), public._conta_cyn_bdns_json(public.conta_cyn_bdns, text),
-- public.conta_cyn_subv_lista(uuid), public.conta_cyn_subv_clientes(uuid, text), public.conta_cyn_subv_cliente(uuid, uuid) y
-- public.conta_cyn_subv_decidir(uuid, text, uuid, text, text).
--
-- Cuenta A de la semilla C01 (administradora a1) y la B (b1). Datos inventados. Por sus CAMINOS:
--   1 · La lista del día entra una vez; el detalle, lo útil y lo que queda fuera; un fallo espera.
--   2 · El cruce: bar de Madrid, taller de Sevilla, asociación de Madrid y uno sin código postal ni actividad. Por comunidad, por provincia, por municipio,
--       por actividad y por quién la puede pedir. Lo que no se sabe sale como duda, no se quita.
--   3 · Las cerradas no salen; las próximas y las que no dicen fecha, sí.
--   4 · Decidir: para un cliente y para todos, sin duplicar, y quitarlo.
--   5 · Quien tiene modelos sin presentar o una deuda sale con su aviso.
--   6 · B no ve lo decidido por A, y una persona no escribe convocatorias.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA SUB1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_cyn_subv_lista(uuid)') is null then raise exception 'PRUEBA SUB1 · 0: falta la 0020 delante.'; end if;
  if public._conta_cyn_nuts('28001') <> array['ES', 'ES3', 'ES30', 'ES300'] or public._conta_cyn_nuts('07001') <> array['ES', 'ES5', 'ES53', 'ES530', 'ES531', 'ES532', 'ES533'] or public._conta_cyn_nuts('99001') is not null
     or public._conta_cyn_nuts(null) is not null then raise exception 'PRUEBA SUB1 · 0b: %', public._conta_cyn_nuts('07001'); end if;
  if (select count(distinct (public._conta_cyn_nuts(lpad(n::text, 2, '0') || '001'))[4]) from generate_series(1, 52) n) <> 52 then raise exception 'PRUEBA SUB1 · 0c: dos provincias con el mismo código'; end if;
  if public._conta_cyn_municipio_llano('Rozas de Madrid, Las') <> public._conta_cyn_municipio_llano('LAS ROZAS DE MADRID') or public._conta_cyn_seccion('5610') <> 'I' or public._conta_cyn_seccion('86') <> 'R' or public._conta_cyn_municipio_llano('Alicante/Alacant') <> array['alicante', 'alacant'] or public._conta_cyn_seccion('') is not null or public._conta_cyn_seccion_iae('2_731', 'business') <> array['N'] or public._conta_cyn_seccion_iae('671.5', 'business') <> array['I'] or public._conta_cyn_seccion_iae(null, 'business') <> '{}' then raise exception 'PRUEBA SUB1 · 0d'; end if;
end $$;
delete from public.conta_cyn_bdns;

create temporary table sub1 (k text primary key, ref uuid) on commit drop;
grant all on sub1 to authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; p uuid; c uuid; r record; hoy date := (now() at time zone 'Europe/Madrid')::date; n int;
begin
  delete from public.conta_crm_cliente_estado where account_id = a;
  for r in select * from (values ('bar', 'B00000001', '28001', 'Madrid', '5611'), ('taller', 'B00000002', '41001', 'Sevilla', '691.2'), ('asociacion', 'G00000003', '28801', 'Alcalá de Henares', '94'), ('nada', 'B00000004', null, null, null)) x(k, nif, cp, ciudad, cnae) loop
    insert into public.party (account_id, name, source) values (a, 'Inventado ' || r.k, 'manual') returning id into p;
    set local session_replication_role = replica;
    update public.party set tax_id = r.nif where id = p;
    set local session_replication_role = origin;
    insert into public.company (account_id, legal_name, fiscal_postal_code, fiscal_city) values (a, 'Inventado ' || r.k, r.cp, r.ciudad) returning id into c;
    if r.cnae is not null then insert into public.company_activity (account_id, company_id, kind, cnae_version, cnae_code, erp10_epigrafe, description, is_main) values (a, c, 'business', '2025', case when r.k <> 'taller' then r.cnae end, case when r.k = 'taller' then r.cnae end, 'Inventada', true); end if;
    insert into public.conta_despacho_empresa (account_id, company_id, party_id) values (a, c, p);
    insert into public.conta_crm_cliente_estado (party_id, account_id, estado, porque) values (p, a, 'activo', 'prueba');
    insert into sub1 values (r.k, p);
  end loop;

  if public.conta_cyn_bdns_desde() <> hoy - 45 then raise exception 'PRUEBA SUB1 · 1: %', public.conta_cyn_bdns_desde(); end if;
  n := public.conta_cyn_bdns_indice((select jsonb_agg(jsonb_build_object('numero', g::text, 'titulo', 'Convocatoria inventada ' || g, 'nivel1', 'INVENTADA', 'recibida_el', hoy - 1)) from generate_series(1, 11) g));
  if n <> 11 or public.conta_cyn_bdns_indice('[{"numero": "1", "titulo": "otra vez", "recibida_el": "2026-01-01"}, {"numero": "x", "recibida_el": "2026-01-01"}]') <> 0 then raise exception 'PRUEBA SUB1 · 1b: %', n; end if;
  if public.conta_cyn_bdns_desde() <> hoy - 4 or (select count(*) from public.conta_cyn_bdns_toca()) <> 11 then raise exception 'PRUEBA SUB1 · 1c'; end if;

  -- 1 Madrid para pymes · 2 todo el Estado, hostelería · 3 Sevilla provincia · 4 ayuntamiento de Madrid · 5 entidades · 6 cerrada · 7 próxima · 8 sin fecha · 9 fuera · 10 falla · 11 solo grandes
  perform public.conta_cyn_bdns_apuntar(x.n::text, jsonb_build_object('para', x.para, 'regiones', x.reg, 'municipio', x.mun, 'secciones', x.sec, 'inicio', x.ini, 'fin', x.fin, 'abierta', true))
    from (values (1, '["pyme"]'::jsonb, '["ES30"]'::jsonb, null, '[]'::jsonb, hoy - 5, hoy + 20), (2, '["pyme"]', '["ES"]', null, '["I"]', hoy - 5, hoy + 5), (3, '["pyme"]', '["ES618"]', null, '[]', hoy - 5, hoy + 9),
                 (4, '["pyme", "entidad"]', '["ES300"]', 'Madrid', '[]', hoy - 5, hoy + 9), (5, '["entidad"]', '["ES3"]', null, '[]', hoy - 5, hoy + 9), (6, '["pyme"]', '["ES"]', null, '[]', hoy - 50, hoy - 1),
                 (7, '["pyme"]', '["ES30"]', null, '[]', hoy + 5, hoy + 30), (8, '["pyme"]', '["ES30"]', null, '[]', null, null), (11, '["gran_empresa"]', '["ES"]', null, '[]', hoy - 5, hoy + 9)) x(n, para, reg, mun, sec, ini, fin);
  perform public.conta_cyn_bdns_apuntar('9', '{"fuera_por": "Es para personas sin actividad"}');
  perform public.conta_cyn_bdns_apuntar('10', null, 'no contesta');
  if exists (select 1 from public.conta_cyn_bdns_toca()) then raise exception 'PRUEBA SUB1 · 1d: %', (select string_agg(numero, ',') from public.conta_cyn_bdns_toca()); end if;
  update public.conta_cyn_bdns set intento_at = now() - interval '1 day' where numero = '10';
  update public.conta_cyn_bdns set leida_at = now() - interval '8 days' where numero in ('1', '6');
  if (select array_agg(numero order by numero) from public.conta_cyn_bdns_toca()) <> array['1', '10'] then raise exception 'PRUEBA SUB1 · 1e'; end if;
  insert into public.conta_cyn_simulacro (party_id, account_id, huecos) select ref, a, '{"modelos": {"n": 2}}' from sub1 where k = 'bar';
  insert into public.conta_cyn_notificacion (account_id, party_id, organismo, tipo, asunto, puesta_at, abrir_hasta) select a, ref, 'Inventado', 'embargo', 'Inventado', now(), now() + interval '9 days' from sub1 where k = 'bar';
end $$;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "c01a0000-0000-4000-8000-0000000000a1", "role": "authenticated"}', true) \g /dev/null
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; j jsonb; t text; bar uuid := (select ref from sub1 where k = 'bar');
begin
  j := public.conta_cyn_subv_lista(a);
  -- numero:encajan/mirar. «nada» sale siempre como duda: sin código postal y sin actividad.
  select string_agg((f ->> 'numero') || ':' || (f ->> 'encajan') || '/' || (f ->> 'mirar') || (case f ->> 'situacion' when 'abierta' then '' else '!' || (f ->> 'situacion') end), ' ' order by (f ->> 'numero')::int) into t from jsonb_array_elements(j -> 'filas') f;
  if t is distinct from '1:1/1 2:1/1 3:1/1 4:1/1 5:1/0 7:1/1!proxima 8:1/1!sin_fecha' then raise exception 'PRUEBA SUB1 · 2: %', t; end if;
  if jsonb_array_length(j -> 'sin_cp') <> 1 or jsonb_array_length(j -> 'sin_actividad') <> 1 or j ->> 'por_leer' <> '1' then raise exception 'PRUEBA SUB1 · 2b: %', j - 'filas'; end if;
  j := public.conta_cyn_subv_clientes(a, '4');
  if j #>> '{0,cliente}' <> 'Inventado bar' or j #> '{0,avisos}' <> '["modelos", "deuda"]' or j #> '{1,dudas}' <> '["codigo_postal", "municipio"]' then raise exception 'PRUEBA SUB1 · 5: %', j; end if;
  if (select string_agg(f ->> 'numero', ' ' order by (f ->> 'numero')::int) from jsonb_array_elements(public.conta_cyn_subv_cliente(a, bar)) f) <> '1 2 4 7 8' then raise exception 'PRUEBA SUB1 · 2c: %', public.conta_cyn_subv_cliente(a, bar); end if;

  t := public.conta_cyn_subv_decidir(a, '1', bar, 'interesa');
  t := public.conta_cyn_subv_decidir(a, '1', bar, 'apartada', 'Ya la pidió');
  t := public.conta_cyn_subv_decidir(a, '2', null, 'apartada');
  t := public.conta_cyn_subv_decidir(a, '2', null, 'apartada');
  if (select count(*) from public.conta_cyn_subv_decision where account_id = a) <> 2 then raise exception 'PRUEBA SUB1 · 4: duplicada'; end if;
  j := public.conta_cyn_subv_lista(a);
  if (select f ->> 'encajan' from jsonb_array_elements(j -> 'filas') f where f ->> 'numero' = '1') <> '0' or (select f ->> 'decision' from jsonb_array_elements(j -> 'filas') f where f ->> 'numero' = '2') <> 'apartada' then raise exception 'PRUEBA SUB1 · 4b'; end if;
  t := public.conta_cyn_subv_decidir(a, '2', null, null);
  if exists (select 1 from public.conta_cyn_subv_decision where account_id = a and numero = '2') then raise exception 'PRUEBA SUB1 · 4c'; end if;
  begin perform public.conta_cyn_bdns_indice('[]'); raise exception 'PRUEBA SUB1 · 6'; exception when insufficient_privilege then null; end;
  begin insert into public.conta_cyn_bdns (numero, titulo, recibida_el) values ('99', 'x', current_date); raise exception 'PRUEBA SUB1 · 6b'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claims', '{"sub": "c01b0000-0000-4000-8000-0000000000b1", "role": "authenticated"}', true) \g /dev/null
do $$ declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; begin
  if exists (select 1 from public.conta_cyn_subv_decision) then raise exception 'PRUEBA SUB1 · 6c: B ve lo de A'; end if;
  begin perform public.conta_cyn_subv_lista(a); raise exception 'PRUEBA SUB1 · 6d'; exception when insufficient_privilege then null; end;
  begin perform public.conta_cyn_subv_decidir(a, '1', null, 'apartada'); raise exception 'PRUEBA SUB1 · 6e'; exception when insufficient_privilege then null; end;
end $$;
reset role;

-- La vuelta atrás, con estos mismos datos: no queda nada suyo.
\i supabase/vuelta-atras/20261231T0020_ygm108_sub1_subvenciones.down.sql
do $$ begin
  if to_regclass('public.conta_cyn_bdns') is not null or to_regclass('public.conta_cyn_subv_decision') is not null or to_regprocedure('public.conta_cyn_subv_lista(uuid)') is not null then raise exception 'PRUEBA SUB1 · la vuelta atrás deja algo'; end if;
end $$;
rollback;
