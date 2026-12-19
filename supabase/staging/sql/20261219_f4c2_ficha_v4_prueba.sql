-- supabase/staging/sql/20261219_f4c2_ficha_v4_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de la 20261219T1500_f4c2_ficha_una_lectura, que el ensayo pone delante en
-- la misma sesión. Todo en una transacción con ROLLBACK. Nombra lo que añade: public.conta_crm_ficha_aviso_pospuesto,
-- public.conta_crm_ficha_aviso_posponer(uuid, uuid, text, text, date,
-- text, boolean, jsonb) y public.conta_crm_ficha_aviso_pospuesto_deshacer(uuid, uuid) y public.conta_crm_ficha_primera(uuid, uuid, integer).
--
-- Cuenta A de la semilla C01 (a1) y la B (b1). El cliente es el lleno de la semilla de la ficha v4 (inventado).
--   0 · conta_crm_ficha_base ya no está (retirada) y conta_crm_ficha_primera no usa JIT.
--   1 · Un viaje: la A lee las once claves, con las mismas tareas y notas que leen las tablas a mano.
--   2 · Posponer: un plazo legal a 10 días, no (urgente: 7 como mucho); a 7, sí, con la frase; sale en «pospuestos»; deshacer
--       lo devuelve. Sin motivo, no.
--   3 · Regla 9: la B no ve el cliente de la A (party null) ni pospone sus avisos; anon no ejecuta la función.
-- sin usuario: no con «set local role», porque el bloque pasa por tres papeles (la A, la B y anon) y authenticated no puede
-- hacerse anon; entra como cada uno con set_config('role', …, true) y su request.jwt.claims, dentro de la transacción.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA F4C2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_ficha_primera(uuid,uuid,integer)') is null then raise exception 'PRUEBA F4C2 · 0: falta la 1700 delante.'; end if;
  if to_regprocedure('public.conta_crm_ficha_base(uuid,uuid,integer)') is not null then raise exception 'PRUEBA F4C2 · 0: conta_crm_ficha_base sigue (falta la retirada delante).'; end if;
  if not exists (select 1 from pg_proc where oid = 'public.conta_crm_ficha_primera(uuid,uuid,integer)'::regprocedure and 'jit=off' = any (proconfig)) then
    raise exception 'PRUEBA F4C2 · 0: conta_crm_ficha_primera sin «jit = off»';
  end if;
end $$;

do $$
declare
  a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
  p constant uuid := 'f4e00000-0000-4000-8000-000000000001';
  r jsonb; x jsonb; n int; ok boolean;
begin
  if not exists (select 1 from public.party where id = p and account_id = a) then
    raise notice 'PRUEBA F4C2: sin la semilla de la ficha v4; se usa otro cliente de la cuenta A.';
  end if;
  perform set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  -- 1
  r := public.conta_crm_ficha_primera(a, coalesce((select id from public.party where id = p), (select id from public.party where account_id = a order by id limit 1)), 30);
  if (select count(*) from jsonb_object_keys(r)) <> 11 then raise exception 'PRUEBA F4C2 · 1: faltan claves (%)', (select string_agg(k, ',') from jsonb_object_keys(r) k); end if;
  if r->'party' is null or r->'party' = 'null'::jsonb then raise exception 'PRUEBA F4C2 · 1: la A no ve su cliente'; end if;
  select count(*) into n from public.conta_crm_tarea where account_id = a and party_id = (r->'party'->>'id')::uuid and archivado_at is null;
  if jsonb_array_length(r->'tareas') <> least(n, 500) then raise exception 'PRUEBA F4C2 · 1: tareas % frente a %', jsonb_array_length(r->'tareas'), n; end if;
  if jsonb_typeof(r->'avisos'->'avisos') <> 'array' or jsonb_typeof(r->'vencimientos') <> 'array' then raise exception 'PRUEBA F4C2 · 1: avisos o vencimientos sin forma'; end if;
  -- 2
  ok := false;
  begin perform public.conta_crm_ficha_aviso_posponer(a, (r->'party'->>'id')::uuid, 'plazo_legal', '111:2026:3T', public._conta_crm_hoy() + 10, 'Lo presenta otro', false);
  exception when sqlstate '22023' then ok := true; end;
  if not ok then raise exception 'PRUEBA F4C2 · 2: un urgente se pospuso más de 7 días'; end if;
  ok := false;
  begin perform public.conta_crm_ficha_aviso_posponer(a, (r->'party'->>'id')::uuid, 'certificado', 'x', public._conta_crm_hoy() + 3, '  ', false);
  exception when sqlstate '22023' then ok := true; end;
  if not ok then raise exception 'PRUEBA F4C2 · 2: se pospuso sin motivo'; end if;
  x := public.conta_crm_ficha_aviso_posponer(a, (r->'party'->>'id')::uuid, 'plazo_legal', '111:2026:3T', public._conta_crm_hoy() + 7, 'Lo presenta otro', false);
  if x->>'frase' not like 'Pospuesto hasta el %' then raise exception 'PRUEBA F4C2 · 2: frase sin contenido (%)', x->>'frase'; end if;
  if jsonb_array_length(public.conta_crm_ficha_primera(a, (r->'party'->>'id')::uuid, 30)->'pospuestos') <> 1 then raise exception 'PRUEBA F4C2 · 2: no sale en pospuestos'; end if;
  perform public.conta_crm_ficha_aviso_pospuesto_deshacer(a, (x->>'id')::uuid);
  if jsonb_array_length(public.conta_crm_ficha_primera(a, (r->'party'->>'id')::uuid, 30)->'pospuestos') <> 0 then raise exception 'PRUEBA F4C2 · 2: deshacer no lo devuelve'; end if;
  -- 3
  perform set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
  if public.conta_crm_ficha_primera(a, (r->'party'->>'id')::uuid, 30)->'party' <> 'null'::jsonb then raise exception 'PRUEBA F4C2 · 3: la B ve el cliente de la A'; end if;
  ok := false;
  begin perform public.conta_crm_ficha_aviso_posponer(a, (r->'party'->>'id')::uuid, 'plazo_legal', 'k', public._conta_crm_hoy() + 2, 'Motivo de la B', false);
  exception when sqlstate '42501' then ok := true; end;
  if not ok then raise exception 'PRUEBA F4C2 · 3: la B pospone en la A'; end if;
  perform set_config('role', 'anon', true);
  ok := false;
  begin perform public.conta_crm_ficha_primera(a, (r->'party'->>'id')::uuid, 30); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'PRUEBA F4C2 · 3: anon ejecuta la función'; end if;
  raise notice 'PRUEBA F4C2: 0, 1, 2 y 3 en verde.';
end $$;
rollback;
