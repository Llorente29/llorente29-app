-- supabase/staging/sql/20261219_crmt2_comunidad_despacho_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de la 0015 (20261219T0015_crmt2_comunidad_despacho) y la 0020
-- (20261219T0020_crmt2_habiles_comunidad), que el ensayo pone delante en la misma sesión. Todo en una transacción con
-- ROLLBACK. Nombra lo que añade y lo que cambia: public.conta_despacho_festivos, public._conta_despacho_comunidades(),
-- public._conta_crm_comunidad_de(uuid), public.conta_despacho_comunidad(uuid),
-- public.conta_despacho_comunidad_poner(uuid, text), public._conta_crm_plantilla_vence(jsonb, integer, jsonb) y
-- public.conta_crm_tarea_lanzar(uuid, uuid, jsonb).
--
-- Cuenta A de la semilla C01 (administradora a1, a6 sin administrar el despacho) y la B (b1). Datos inventados (el festivo
-- de Cataluña del 24/12 es inventado y solo vive en esta transacción).
--   1 · Sin elegir, ES-MD. Elegir Madrid la primera vez dice «Festivos de Comunidad de Madrid.»; otra vez, «Sin cambios».
--   2 · Solo el administrador del despacho la cambia (42501); la B, ni leerla ni cambiarla (42501); un código que no
--       existe, 22023. Una comunidad sin festivos cargados lo dice al guardar.
--   3 · El cálculo lee la comunidad: 3 hábiles antes del 28/12 → 22/12 en Madrid y 21/12 en Cataluña (con su 24/12).
--       Un ancla que trae su «ambito» manda sobre la del despacho.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA T2 J4: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_despacho_comunidad_poner(uuid,text)') is null then raise exception 'PRUEBA T2 J4 · 0: falta la 0015 delante.'; end if;
end $$;

create temporary table j4 (k text primary key, ref uuid) on commit drop;
grant all on j4 to authenticated, anon;

-- Preparación (como dueño): ninguna elegida en A, el festivo inventado de Cataluña y una plantilla con días hábiles.
delete from public.conta_despacho_festivos where account_id = 'c01a0000-0000-4000-8000-00000000000a';
insert into public.tax_holiday_year (year, scope, source_key) values (2026, 'ES-CT', 'boe-fiestas-laborales-2026'), (2027, 'ES-CT', 'boe-fiestas-laborales-2027') on conflict do nothing;
insert into public.tax_holiday (day, scope, name, source_key) values ('2026-12-24', 'ES-CT', 'Festivo inventado de prueba', 'boe-fiestas-laborales-2026') on conflict do nothing;
with x as (
  insert into public.conta_crm_tarea_plantilla (account_id, nombre, titulo, ancla)
  values ('c01a0000-0000-4000-8000-00000000000a', 'Prueba T2 J4 · Hábiles', 'Revisar el plazo inventado', '{"desde":"plazo","dias":-3,"habiles":true}')
  returning id)
insert into j4 select 'pl', id from x;

-- ── 1 y 2 · Elegir la comunidad ──────────────────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; r jsonb;
begin
  r := public.conta_despacho_comunidad(a);
  if r ->> 'comunidad' <> 'ES-MD' or (r ->> 'elegida')::boolean or jsonb_array_length(r -> 'opciones') <> 19 then
    raise exception 'PRUEBA T2 J4 · 1a: sin elegir, ES-MD y las 19. Sale %', r;
  end if;
  r := public.conta_despacho_comunidad_poner(a, 'ES-MD');
  if r ->> 'texto' <> 'Festivos de Comunidad de Madrid. Cargados: 2026, 2027.' then raise exception 'PRUEBA T2 J4 · 1b: Sale %', r; end if;
  r := public.conta_despacho_comunidad_poner(a, 'ES-MD');
  if r ->> 'texto' not like 'Sin cambios: siguen los festivos de Comunidad de Madrid.%' or (r ->> 'cambiada')::boolean then
    raise exception 'PRUEBA T2 J4 · 1c: dos veces, sin cambios. Sale %', r;
  end if;
  r := public.conta_despacho_comunidad_poner(a, 'ES-GA');
  if r ->> 'texto' <> 'Festivos de Galicia. Aún no hay festivos de Galicia cargados: las plantillas con días hábiles darán error hasta que se carguen.' then
    raise exception 'PRUEBA T2 J4 · 2a: sin festivos cargados, lo dice. Sale %', r;
  end if;
  begin perform public.conta_despacho_comunidad_poner(a, 'ES-XX'); raise exception 'PRUEBA T2 J4 · 2b: no existe';
  exception when sqlstate '22023' then null; end;
  r := public.conta_despacho_comunidad_poner(a, 'ES-CT');
  if r ->> 'texto' <> 'Festivos de Cataluña. Cargados: 2026, 2027.' then raise exception 'PRUEBA T2 J4 · 2c: Sale %', r; end if;
end $$;
reset role; select set_config('request.jwt.claims', '', true);

select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a6', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ begin
  begin perform public.conta_despacho_comunidad_poner('c01a0000-0000-4000-8000-00000000000a', 'ES-MD'); raise exception 'PRUEBA T2 J4 · 2d: solo el administrador';
  exception when sqlstate '42501' then null; end;
  if (public.conta_despacho_comunidad('c01a0000-0000-4000-8000-00000000000a') ->> 'comunidad') <> 'ES-CT' then raise exception 'PRUEBA T2 J4 · 2e: la lee cualquiera de la cuenta'; end if;
  begin
    insert into public.conta_despacho_festivos (account_id, comunidad) values ('c01a0000-0000-4000-8000-00000000000a', 'ES-MD');
    raise exception 'PRUEBA T2 J4 · 2f: no se escribe a mano';
  exception when insufficient_privilege then null; end;
end $$;
reset role; select set_config('request.jwt.claims', '', true);

select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ begin
  begin perform public.conta_despacho_comunidad('c01a0000-0000-4000-8000-00000000000a'); raise exception 'PRUEBA T2 J4 · 2g: la B no la lee';
  exception when sqlstate '42501' then null; end;
  begin perform public.conta_despacho_comunidad_poner('c01a0000-0000-4000-8000-00000000000a', 'ES-MD'); raise exception 'PRUEBA T2 J4 · 2h: la B no la cambia';
  exception when sqlstate '42501' then null; end;
  if exists (select 1 from public.conta_despacho_festivos where account_id = 'c01a0000-0000-4000-8000-00000000000a') then raise exception 'PRUEBA T2 J4 · 2i: la B no ve la fila de la A'; end if;
end $$;
reset role; select set_config('request.jwt.claims', '', true);

-- ── 3 · El cálculo lee la comunidad del despacho ────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; r jsonb; v uuid;
begin
  r := public.conta_crm_plantilla_publicar(a, 'tarea', (select ref from j4 where k = 'pl'), null);
  v := (r ->> 'version_id')::uuid;
  r := public.conta_crm_tarea_lanzar(a, v, '{"fecha_base":"2026-12-28"}');
  if (r ->> 'vence_at')::timestamptz <> timestamptz '2026-12-21 18:00:00 Europe/Madrid' or r -> 'vence_regla' ->> 'ambito' <> 'ES-CT' then
    raise exception 'PRUEBA T2 J4 · 3a: en Cataluña, con su 24/12, el 21/12. Sale %', r;
  end if;
  perform public.conta_despacho_comunidad_poner(a, 'ES-MD');
  r := public.conta_crm_tarea_lanzar(a, v, '{"fecha_base":"2026-12-28"}');
  if (r ->> 'vence_at')::timestamptz <> timestamptz '2026-12-22 18:00:00 Europe/Madrid' or r -> 'vence_regla' ->> 'ambito' <> 'ES-MD' then
    raise exception 'PRUEBA T2 J4 · 3b: en Madrid, el 22/12. Sale %', r;
  end if;
  if exists (select 1 from public.conta_crm_tarea where id = (r ->> 'tarea_id')::uuid and titulo <> 'Revisar el plazo inventado') then
    raise exception 'PRUEBA T2 J4 · 3c: la tarea sale normal';
  end if;
end $$;
reset role; select set_config('request.jwt.claims', '', true);
-- Un ancla con su «ambito» manda sobre el del despacho (el despacho en Madrid, el ancla en Cataluña).
update public.conta_crm_tarea_plantilla set ancla = '{"desde":"plazo","dias":-3,"habiles":true,"ambito":"ES-CT"}' where id = (select ref from j4 where k = 'pl');
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; r jsonb;
begin
  r := public.conta_crm_plantilla_publicar(a, 'tarea', (select ref from j4 where k = 'pl'), 'Con su comunidad');
  r := public.conta_crm_tarea_lanzar(a, (r ->> 'version_id')::uuid, '{"fecha_base":"2026-12-28"}');
  if (r ->> 'vence_at')::timestamptz <> timestamptz '2026-12-21 18:00:00 Europe/Madrid' then
    raise exception 'PRUEBA T2 J4 · 3d: el ancla con su ambito manda. Sale %', r;
  end if;
end $$;
reset role; select set_config('request.jwt.claims', '', true);

select 'PRUEBA T2 J4: todo bien' as resultado;
rollback;
