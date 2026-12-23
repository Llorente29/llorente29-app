-- supabase/staging/sql/20261223_5mwsfb_suplido_que_no_computa_prueba.sql
--
-- SOLO STAGING. Prueba del DIF10 (las 20261223T2200 y 2210 de 5mwsfb): dos veces dentro de la transacción y ROLLBACK. Con la asesoría de
-- la semilla P01 (…a0; su administradora …a1) y datos INVENTADOS (T11). Nombra lo cambiado: public.conta_estimacion_traer_erp10_ingresos.
--   a. la emitida cuyo suplido no computa entra con su grupo de la base, el suplido y la marca; la de siempre (07), sin la marca;
--   b. la marca sin suplido no marca nada; un grupo que no existe sigue sin entrar;
--   c. la segunda vez no deja nada nuevo; la vuelta atrás devuelve la función a como estaba.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA DIF10: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if not exists (select 1 from public.accounts where id = 'd5ac0000-0000-4000-8000-0000000000a0' and tax_advisor_since is not null) then
    raise exception 'PRUEBA DIF10: falta la asesoría de la semilla P01 (despacho). Pasa la semilla antes.';
  end if;
end $$;
set local statement_timeout = '120s';
create temporary table dif10_antes as select md5(pg_get_functiondef(p.oid)) huella, strpos(p.prosrc, 'DIF10') > 0 ya from pg_proc p
 where p.oid = 'public.conta_estimacion_traer_erp10_ingresos(uuid,jsonb,jsonb,jsonb,boolean,text)'::regprocedure;
\i supabase/migrations/20261223T2200_5mwsfb_suplido_que_no_computa.sql
\i supabase/migrations/20261223T2210_5mwsfb_traer_suplido_que_no_computa.sql
\i supabase/migrations/20261223T2200_5mwsfb_suplido_que_no_computa.sql
\i supabase/migrations/20261223T2210_5mwsfb_traer_suplido_que_no_computa.sql

insert into public.conta_grupo_estimacion (tipo, codigo, descripcion, tipo_oficial) values ('ingresos', '01', 'VENTAS', 'Ingresos'), ('ingresos', '07', 'OTROS', 'Otros ingresos') on conflict do nothing;

create function pg_temp.emitida(p_n int, p_mas jsonb) returns jsonb language sql as $f$
  select jsonb_build_object('ejercicio', 2026, 'actividad', 1, 'numero', p_n, 'fecha', '2026-10-28', 'cliente', 'CLIENTE INVENTADO', 'nif', 'B00000432', 'factura', 'D-' || p_n, 'grupo', '01',
    'concepto', 'Prueba', 'tramos', '[{"base":100,"pct":21,"cuota":21}]'::jsonb, 'recargo', 0, 'retencion', null, 'total', 151, 'suplido', 30, 'cobrada', null, 'importe_cobrado', null) || p_mas $f$;

do $$
declare
  d constant uuid := 'd5ac0000-0000-4000-8000-0000000000a0';
  x jsonb; emp uuid; act uuid; acts jsonb; lista jsonb; t text;
begin
  insert into public.company (account_id, legal_name, tax_id, tax_id_type, entity_kind, is_active) values (d, 'PRUEBA DIF10', 'X0000010D', 'nif_es', 'self_employed', true) returning id into emp;
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (emp, d, 'directa_simplificada')
    on conflict (company_id) do update set tax_regime = 'directa_simplificada';
  insert into public.company_activity (account_id, company_id, description, kind, is_main, erp10_number) values (d, emp, 'Actividad de prueba', 'business', true, 1) returning id into act;
  acts := jsonb_build_array(jsonb_build_object('numero', 1, 'actividad_id', act));
  lista := jsonb_build_array(
    pg_temp.emitida(1, '{"suplido_no_computa": true}'),
    pg_temp.emitida(2, '{"grupos": [{"grupo":"01","importe":100},{"grupo":"07","importe":30}]}'),
    pg_temp.emitida(3, '{"suplido": 0, "total": 121, "suplido_no_computa": true}'),
    pg_temp.emitida(4, '{"grupos": [{"grupo":"01","importe":100},{"grupo":"10","importe":30}]}'));
  perform set_config('request.jwt.claims', '{"sub":"d5ac0000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
  set local role authenticated;   -- como el botón, con su sesión
  x := public.conta_estimacion_traer_erp10_ingresos(emp, lista, '[]'::jsonb, acts, false, 'Prueba DIF10');
  reset role;
  select string_agg(format('%s:%s:%s:%s', numero, grupo, coalesce(suplido, 0)::numeric(12,2), suplido_no_computa), ' ' order by numero) into t from public.conta_estimacion_emitida where company_id = emp;
  if t is distinct from '1:01:30.00:t 2:01:30.00:f 3:01:0.00:f' then raise exception 'PRUEBA DIF10 · a y b: ha quedado «%»: %', t, x; end if;
  if (x->'emitidas'->>'nuevas')::int <> 3 or (x->'emitidas'->>'no_entran')::int <> 1 then raise exception 'PRUEBA DIF10 · b: el grupo que no existe: %', x; end if;
  set local role authenticated;
  x := public.conta_estimacion_traer_erp10_ingresos(emp, lista, '[]'::jsonb, acts, false, 'Prueba DIF10');
  reset role;
  if (x->'emitidas'->>'nuevas')::int <> 0 or (select count(*) from public.conta_estimacion_emitida where company_id = emp) <> 3 then raise exception 'PRUEBA DIF10 · c: la segunda vez: %', x; end if;
end $$;

\i supabase/vuelta-atras/20261223T2210_5mwsfb_traer_suplido_que_no_computa.down.sql
do $$ begin
  if (select not a.ya and a.huella <> md5(pg_get_functiondef('public.conta_estimacion_traer_erp10_ingresos(uuid,jsonb,jsonb,jsonb,boolean,text)'::regprocedure)) from dif10_antes a) then
    raise exception 'PRUEBA DIF10 · c: la vuelta atrás no deja la función como estaba.'; end if;
  raise notice 'PRUEBA DIF10: bien.';
end $$;
rollback;
