-- supabase/staging/sql/20261218_fd15_renta_ficha_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de FD15 (20261218T2000_fd15_renta_ficha): public.conta_renta_ficha_cliente(uuid, uuid).
-- Todo en una transacción con ROLLBACK, datos inventados (T11). Cuenta A de la semilla C01 (a1) y la B (b1).
--   1 · Una sociedad ve su renta y la de su socio y su administrador (con su papel), más recientes primero.
--   2 · Una persona sin relaciones ve solo la suya; una relación propuesta o borrada no cuenta (nada se cuela).
--   3 · Dos llamadas seguidas dan lo mismo (solo lee).
--   4 · Seguridad: B no lee la renta del cliente de A, ni nombrando su cuenta ni la de A.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA FD15: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_renta_ficha_cliente(uuid,uuid)') is null then raise exception 'PRUEBA FD15 · 0: falta la 2000 delante.'; end if;
end $$;

create temporary table fd15 (k text primary key, ref uuid) on commit drop;
grant all on fd15 to authenticated, anon;

do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; sl uuid; socio uuid; admin uuid; solo uuid; fuera uuid;
begin
  insert into public.party (account_id, name, source) values (a, 'Renta Inventada SL', 'manual') returning id into sl;
  insert into public.party (account_id, name, source) values (a, 'Ana Socia Inventada', 'manual') returning id into socio;
  insert into public.party (account_id, name, source) values (a, 'Beto Admin Inventado', 'manual') returning id into admin;
  insert into public.party (account_id, name, source) values (a, 'Carla Sola Inventada', 'manual') returning id into solo;
  insert into public.party (account_id, name, source) values (a, 'Dani Propuesto Inventado', 'manual') returning id into fuera;
  insert into public.conta_crm_relacion (account_id, party_id, con_party, papel, porcentaje, estado) values (a, sl, socio, 'socio', 50, 'confirmada');
  insert into public.conta_crm_relacion (account_id, party_id, con_party, papel, estado) values (a, sl, admin, 'administrador', 'confirmada');
  insert into public.conta_crm_relacion (account_id, party_id, con_party, papel, estado) values (a, sl, fuera, 'socio', 'propuesta');
  insert into public.conta_renta_declaracion (account_id, ejercicio, titular_party_id, estado) values (a, 2025, socio, 'presentada');
  insert into public.conta_renta_declaracion (account_id, ejercicio, titular_party_id, estado) values (a, 2026, socio, 'borrador');
  insert into public.conta_renta_declaracion (account_id, ejercicio, titular_party_id, estado) values (a, 2025, admin, 'calculada');
  insert into public.conta_renta_declaracion (account_id, ejercicio, titular_party_id, estado) values (a, 2025, solo, 'revisada');
  insert into public.conta_renta_declaracion (account_id, ejercicio, titular_party_id, estado) values (a, 2025, fuera, 'borrador');
  insert into fd15 values ('sl', sl), ('solo', solo), ('fuera', fuera);
end $$;

select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;

do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; sl uuid := (select ref from fd15 where k = 'sl'); solo uuid := (select ref from fd15 where k = 'solo');
  n int; l1 jsonb; l2 jsonb;
begin
  select count(*) into n from public.conta_renta_ficha_cliente(a, sl);
  if n <> 3 then raise exception 'PRUEBA FD15 · 1: esperaba 3 filas (2 del socio y 1 del administrador) y salen %', n; end if;
  if (select ejercicio from public.conta_renta_ficha_cliente(a, sl) limit 1) <> 2026 then raise exception 'PRUEBA FD15 · 1: el 2026 va primero'; end if;
  if not exists (select 1 from public.conta_renta_ficha_cliente(a, sl) where quien = 'Beto Admin Inventado' and papel = 'administrador') then raise exception 'PRUEBA FD15 · 1: falta el administrador con su papel'; end if;
  select count(*) into n from public.conta_renta_ficha_cliente(a, solo);
  if n <> 1 then raise exception 'PRUEBA FD15 · 2: la persona sola ve 1 y salen %', n; end if;
  if exists (select 1 from public.conta_renta_ficha_cliente(a, sl) where quien like 'Dani%') then raise exception 'PRUEBA FD15 · 2: la propuesta no es socio todavía'; end if;
  select jsonb_agg(to_jsonb(x)) into l1 from public.conta_renta_ficha_cliente(a, sl) x;
  select jsonb_agg(to_jsonb(x)) into l2 from public.conta_renta_ficha_cliente(a, sl) x;
  if l1 is distinct from l2 then raise exception 'PRUEBA FD15 · 3: dos llamadas dan distinto'; end if;
end $$;

reset role; select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; b constant uuid := 'c01b0000-0000-4000-8000-00000000000b'; sl uuid := (select ref from fd15 where k = 'sl'); n int;
begin
  select count(*) into n from public.conta_renta_ficha_cliente(a, sl);
  if n <> 0 then raise exception 'PRUEBA FD15 · 4: B lee la renta de A nombrando la cuenta de A (%)', n; end if;
  select count(*) into n from public.conta_renta_ficha_cliente(b, sl);
  if n <> 0 then raise exception 'PRUEBA FD15 · 4: B lee la renta de A nombrando la suya (%)', n; end if;
end $$;
reset role;
rollback;
select 'FD15 · prueba superada' as resultado;
