-- supabase/staging/sql/20270101_b8ucmc_dsp1_carpetas_compartidas_del_despacho_prueba.sql
--
-- SOLO STAGING O LOCAL. Prueba de la DSP1 (20270101T2340) en una transacción con ROLLBACK, en la cuenta del núcleo (semilla K02) y con empresas
-- inventadas (T11). Nombra lo que cambia: public.conta_drive_carpeta y public._conta_drive_avisar().
--   1. Al pasarla (dos veces) no cambia ninguna carpeta.
--   2. Poner las de varias empresas: encendidas y colgadas de la compartida. A la que ya tiene no la toca, y una carpeta no es de dos.
--   3. Permisos: otra cuenta, no; una empresa de otra cuenta, no.
--   4. El aviso del tope mira también a un despacho sin permiso de Google.
--   5. La vuelta atrás: el aviso como estaba, y las nuevas apagadas.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA DSP1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
lock table public.conta_drive_carpeta in access exclusive mode;
create temp table _dsp1_antes on commit drop as select id, company_id, folder_id, activa, automatica from public.conta_drive_carpeta;
create temp table _dsp1_def on commit drop as select coalesce(
  (select huella from public.funcion_respaldo where firma = 'public._conta_drive_avisar()' and migracion = '20270101T2340_b8ucmc_dsp1_carpetas_compartidas_del_despacho'),
  md5(pg_get_functiondef('public._conta_drive_avisar()'::regprocedure))) h;
\i supabase/migrations/20270101T2340_b8ucmc_dsp1_carpetas_compartidas_del_despacho.sql
\i supabase/migrations/20270101T2340_b8ucmc_dsp1_carpetas_compartidas_del_despacho.sql
do $$ begin
  if exists (select 1 from public.conta_drive_carpeta c full join _dsp1_antes a using (id)
              where (c.company_id, c.folder_id, c.activa, c.automatica) is distinct from (a.company_id, a.folder_id, a.activa, a.automatica) or c.madre_compartida is not null) then
    raise exception 'PRUEBA DSP1 · 1: ha cambiado alguna carpeta';
  end if;
  if has_function_privilege('anon', 'public.conta_drive_carpetas_poner(uuid,text,jsonb,date,text)', 'execute') or has_function_privilege('authenticated', 'public._conta_drive_avisar()', 'execute') then
    raise exception 'PRUEBA DSP1 · 3: se puede llamar sin permiso';
  end if;
end $$;

insert into public.company (id, account_id, legal_name, entity_kind) values
  ('d5910000-0000-4000-8000-000000000001', 'c0e20000-0000-4000-8000-0000000000e0', 'Sociedad Inventada Uno, S.L.', 'company'),
  ('d5910000-0000-4000-8000-000000000002', 'c0e20000-0000-4000-8000-0000000000e0', 'Sociedad Inventada Dos, S.L.', 'company'),
  ('d5910000-0000-4000-8000-000000000003', 'c0e20000-0000-4000-8000-0000000000e0', 'Sociedad Inventada Tres, S.L.', 'company');
insert into public.conta_drive_carpeta (account_id, company_id, folder_id, desde, activa) values
  ('c0e20000-0000-4000-8000-0000000000e0', 'd5910000-0000-4000-8000-000000000003', 'inventada-la-suya', date '2026-12-01', false);

create function pg_temp.falla(p_sql text, p_que text) returns void language plpgsql as $$
begin
  begin execute p_sql; exception when others then
    if sqlerrm !~ p_que then raise exception 'PRUEBA DSP1: falla por otra cosa: %', sqlerrm; end if;
    return;
  end;
  raise exception 'PRUEBA DSP1: tenía que fallar: %', p_sql;
end $$;
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare r jsonb;
begin
  r := public.conta_drive_carpetas_poner('c0e20000-0000-4000-8000-0000000000e0', 'inventada-madre', '[
    {"empresa":"d5910000-0000-4000-8000-000000000001","carpeta":"inventada-uno","nombre":"UNO"},
    {"empresa":"d5910000-0000-4000-8000-000000000002","carpeta":"inventada-uno","nombre":"UNO"},
    {"empresa":"d5910000-0000-4000-8000-000000000003","carpeta":"inventada-tres","nombre":"TRES"}]'::jsonb, date '2027-01-01', 'Persona Inventada');
  if r <> '{"puestas":1,"ya_tenian":2}'::jsonb then raise exception 'PRUEBA DSP1 · 2: %', r; end if;
end $$;
select pg_temp.falla($$select public.conta_drive_carpetas_poner('c01a0000-0000-4000-8000-00000000000a', 'inventada-madre', '[{}]', current_date)$$, 'administrador o un encargado');
select pg_temp.falla(format('select public.conta_drive_carpetas_poner(%L, %L, %L, current_date)', 'c0e20000-0000-4000-8000-0000000000e0', 'inventada-madre',
  '[{"empresa":"3b34403a-a7d6-4a48-a8d7-737e8cababdc","carpeta":"inventada-otra"}]'), 'no es de este despacho');
select pg_temp.falla($$select public.conta_drive_carpetas_poner('c0e20000-0000-4000-8000-0000000000e0', 'inventada-madre', '[]', current_date)$$, 'ninguna carpeta');
reset role;
do $$ begin
  if not exists (select 1 from public.conta_drive_carpeta where company_id = 'd5910000-0000-4000-8000-000000000001' and folder_id = 'inventada-uno' and activa and automatica
                  and madre_compartida = 'inventada-madre' and desde = date '2027-01-01' and creada_por = 'Persona Inventada')
     or (select count(*) from public.conta_drive_carpeta where company_id::text like 'd5910000-%') <> 2 then
    raise exception 'PRUEBA DSP1 · 2: no han quedado como se pidió';
  end if;
  raise notice 'PRUEBA DSP1 · 1 a 3 OK';
end $$;

-- 4 · El aviso: sin conexión de Google, y con el gasto en el tope (una medida de mentira, dentro de la transacción).
create or replace function public._conta_drive_gasto(p_account uuid) returns jsonb language sql stable as $$
  select jsonb_build_object('gastado', 30, 'lecturas', 1, 'en_lote', 0, 'esperado', 30, 'tope', 30, 'frenado', p_account = 'c0e20000-0000-4000-8000-0000000000e0') $$;
do $$
declare r jsonb;
begin
  delete from public.conta_drive_conexion where account_id = 'c0e20000-0000-4000-8000-0000000000e0';
  r := public._conta_drive_avisar();
  if (r->>'frenados')::int <> 1 then raise exception 'PRUEBA DSP1 · 4: no avisa a un despacho sin permiso de Google: %', r; end if;
  raise notice 'PRUEBA DSP1 · 4 OK: %', r;
end $$;

\i supabase/vuelta-atras/20270101T2340_b8ucmc_dsp1_carpetas_compartidas_del_despacho.down.sql
do $$ begin
  if md5(pg_get_functiondef('public._conta_drive_avisar()'::regprocedure)) <> (select h from _dsp1_def) then raise exception 'PRUEBA DSP1 · 5: el aviso no vuelve a ser el de antes'; end if;
  if exists (select 1 from public.conta_drive_carpeta c join _dsp1_antes a using (id) where c.activa is distinct from a.activa)
     or exists (select 1 from public.conta_drive_carpeta where folder_id = 'inventada-uno' and activa)
     or exists (select 1 from information_schema.columns where table_name = 'conta_drive_carpeta' and column_name = 'madre_compartida') then
    raise exception 'PRUEBA DSP1 · 5: la vuelta atrás no deja lo de antes';
  end if;
  raise notice 'PRUEBA DSP1 · 5 OK: la vuelta atrás';
end $$;
rollback;
