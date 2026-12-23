-- supabase/staging/sql/20261221_alta_bloque_sin_tope_prueba.sql
--
-- SOLO STAGING (y una base local). Todo en una transacción con ROLLBACK. Datos INVENTADOS (T11). Prueba de 20261221T2340_9wg07y_alta_bloque_sin_tope: sobre
-- public.conta_alta_bloque, public.conta_alta_bloque_crear admite un lote de 40 (antes, 30 como mucho) y rechaza uno de 2.001.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA sin tope: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if not exists (select 1 from public.accounts where id = 'd5ac0000-0000-4000-8000-0000000000a0' and tax_advisor_since is not null) then
    raise exception 'PRUEBA sin tope: falta la asesoría de la semilla P01 (despacho). Pasa la semilla antes.';
  end if;
end $$;

-- El semáforo (SEM1a) todavía no está en la estructura de staging: se pone aquí, dentro de la transacción.
do $$ begin if to_regclass('public.conta_semaforo_autonomo') is null then perform 1; end if; end $$;
\i supabase/migrations/20261219T1200_nawpxz_sem1a_semaforo_autonomos.sql
\i supabase/migrations/20261219T1850_pehk3v_alt7a_alta_en_bloque.sql
\i supabase/migrations/20261221T2340_9wg07y_alta_bloque_sin_tope.sql
set local statement_timeout = '120s';

insert into public.conta_semaforo_autonomo (account_id, codigo, nombre, nif, tipo_contabilidad, lectura, leido_en)
select 'd5ac0000-0000-4000-8000-0000000000a0', g::text, 'PRUEBA SIN TOPE ' || g, 'X00' || g || 'Z', 1,
       jsonb_build_object('actividad', jsonb_build_object('ejercicio', 2026, 'tramo', 2, 'movimientos', g - 9100)), now() - interval '1 day'
  from generate_series(9101, 9140) g;
set local request.jwt.claims = '{"sub":"d5ac0000-0000-4000-8000-0000000000a1","role":"authenticated"}';
do $$
declare v_d constant uuid := 'd5ac0000-0000-4000-8000-0000000000a0'; v_items jsonb; v_r jsonb;
begin
  select jsonb_agg(jsonb_build_object('codigo', g::text, 'regimen', 'simplificada')) into v_items from generate_series(1, 2001) g;
  begin perform public.conta_alta_bloque_crear(v_d, v_items, 'x'); raise exception 'PRUEBA sin tope: 2.001 pasaron.';
  exception when sqlstate '22023' then
    if sqlerrm not like 'Como mucho 2.000%' then raise; end if;
  end;
  select jsonb_agg(jsonb_build_object('codigo', g::text, 'regimen', 'simplificada')) into v_items from generate_series(9101, 9140) g;
  v_r := public.conta_alta_bloque_crear(v_d, v_items, 'lote de 40');
  if (v_r ->> 'n')::int <> 40 then raise exception 'PRUEBA sin tope: no eran 40: %', v_r; end if;
  if (select count(*) from public.conta_alta_bloque_item where lote_id = (v_r ->> 'lote_id')::uuid and estado = 'pendiente') <> 40 then
    raise exception 'PRUEBA sin tope: no quedaron 40 pendientes.'; end if;
end $$;
select 'PRUEBA sin tope: bien' as resultado;
rollback;
