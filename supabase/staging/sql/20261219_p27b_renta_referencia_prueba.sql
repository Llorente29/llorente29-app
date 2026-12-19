-- supabase/staging/sql/20261219_p27b_renta_referencia_prueba.sql
--
-- SOLO STAGING. Prueba de P27b (20261219T1600_24n8lg_p27b_renta_referencia). Todo en una transacción con ROLLBACK: staging no
-- cambia. Datos INVENTADOS (T11). Se comprueba: guardar la Renta de 2025 de una autónoma (fila nueva), cambiarla (misma fila, el
-- rendimiento_anterior no se toca), los errores (decimales, negativos, días fuera de 1–366) y que alguien de fuera no puede.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA P27b: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_estimacion_renta_referencia(uuid,integer,numeric,integer,boolean,numeric,numeric)') is null then raise exception 'PRUEBA P27b · 0: falta la 1600 delante.'; end if;
end $$;
set local statement_timeout = '60s';

create temp table _p27 (k text primary key, v text);
grant all on _p27 to public;
do $$
declare
  a uuid := 'b2700000-0000-4000-8000-000000000001';
  e uuid := 'b2700000-0000-4000-8000-000000000002';
  u uuid := 'b2700000-0000-4000-8000-000000000003';
  x uuid := 'b2700000-0000-4000-8000-000000000004';
begin
  insert into public.accounts (id, name, slug) values (a, 'Cuenta de prueba P27b', 'prueba-p27b');
  insert into public.company (id, account_id, legal_name, entity_kind) values (e, a, 'Autónoma de Prueba P27b', 'self_employed');
  insert into auth.users (id, email) values (u, 'p27b-admin@prueba.invalid'), (x, 'p27b-fuera@prueba.invalid');
  insert into public.user_profiles (user_id, account_id, display_name, role, active) values (u, a, 'Persona Inventada P27b', 'admin', true);
  insert into public.conta_estimacion_ejercicio (account_id, company_id, ejercicio, rendimiento_anterior) values (a, e, 2025, 12345.67);
end $$;

-- 1. Como administradora de la cuenta: guardar y cambiar.
select set_config('request.jwt.claims', '{"sub":"b2700000-0000-4000-8000-000000000003","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'b2700000-0000-4000-8000-000000000003', true);
set local role authenticated;
insert into _p27 select '1 texto', public.conta_estimacion_renta_referencia('b2700000-0000-4000-8000-000000000002', 2025, 60000.00, null, false, -500.00, 0) ->> 'texto';
insert into _p27 select '2 texto', public.conta_estimacion_renta_referencia('b2700000-0000-4000-8000-000000000002', 2025, 15000.00, 146, false, -120.50, 100.00) ->> 'texto';
do $$ begin
  begin perform public.conta_estimacion_renta_referencia('b2700000-0000-4000-8000-000000000002', 2025, 1.005, null, false, null, null); raise exception 'P27b · 3: tres decimales pasaron';
  exception when sqlstate '22023' then insert into _p27 values ('3 decimales', 'rechazado'); end;
  begin perform public.conta_estimacion_renta_referencia('b2700000-0000-4000-8000-000000000002', 2025, -1, null, false, null, null); raise exception 'P27b · 4: cifra negativa pasó';
  exception when sqlstate '22023' then insert into _p27 values ('4 negativa', 'rechazado'); end;
  begin perform public.conta_estimacion_renta_referencia('b2700000-0000-4000-8000-000000000002', 2025, 1, 367, false, null, null); raise exception 'P27b · 5: 367 días pasaron';
  exception when sqlstate '22023' then insert into _p27 values ('5 dias', 'rechazado'); end;
end $$;
reset role;

-- 6. Alguien de fuera de la cuenta.
select set_config('request.jwt.claims', '{"sub":"b2700000-0000-4000-8000-000000000004","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'b2700000-0000-4000-8000-000000000004', true);
set local role authenticated;
do $$ begin
  begin perform public.conta_estimacion_renta_referencia('b2700000-0000-4000-8000-000000000002', 2025, 1, null, false, null, null); raise exception 'P27b · 6: alguien de fuera guardó';
  exception when sqlstate 'P0002' or sqlstate '42501' then insert into _p27 values ('6 fuera', 'rechazado'); end;
end $$;
reset role;

do $$
declare f record; n int;
begin
  select count(*) into n from public.conta_estimacion_ejercicio where company_id = 'b2700000-0000-4000-8000-000000000002';
  if n <> 1 then raise exception 'P27b · 7: % filas, se esperaba 1', n; end if;
  select * into f from public.conta_estimacion_ejercicio where company_id = 'b2700000-0000-4000-8000-000000000002' and ejercicio = 2025;
  if f.renta_cifra_negocios <> 15000.00 or f.renta_dias_actividad <> 146 or f.renta_cuota_diferencial <> -120.50 or f.renta_pagos_fraccionados <> 100.00 or f.renta_sin_actividad then
    raise exception 'P27b · 8: lo guardado no es lo último: %', row_to_json(f);
  end if;
  if f.rendimiento_anterior <> 12345.67 then raise exception 'P27b · 9: tocó el rendimiento_anterior'; end if;
  insert into _p27 values ('7-9 fila', 'una, con lo último y el rendimiento intacto');
end $$;
select k, v from _p27 order by k;
rollback;
