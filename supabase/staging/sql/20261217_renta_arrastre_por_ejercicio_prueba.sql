-- supabase/staging/sql/20261217_renta_arrastre_por_ejercicio_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de la 20261217T1200_renta_arrastre_por_ejercicio, que el ensayo pone delante.
-- Todo en una transacción con ROLLBACK. Nombra: public.conta_renta_arrastre, public.conta_renta_calculo.
-- Cuenta A de la semilla C01 (c01a0000-…-00000000000a); datos inventados (T11).
--   1. Varios años y varios inmuebles del mismo tipo caben; repetir la misma clave no.
--   2. Los tipos nuevos entran; uno inventado no. ejercicio_origen < ejercicio y ejercicio entre 2000 y 2100.
--   3. conta_renta_calculo tiene su columna arrastres.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA renta_arrastre: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_renta_arrastre' and column_name = 'ejercicio') then
    raise exception 'PRUEBA renta_arrastre · 0: falta la 1200 delante.';
  end if;
end $$;

insert into public.conta_renta_arrastre (account_id, titular_party_id, ejercicio, ejercicio_origen, tipo, clave, pendiente_cents)
values ('c01a0000-0000-4000-8000-00000000000a', gen_random_uuid(), 2025, 2023, 'gasto_inmueble', 'A', 200000),
       ('c01a0000-0000-4000-8000-00000000000a', gen_random_uuid(), 2025, 2023, 'exceso_prevision', '', 50000);
do $$
declare t uuid := gen_random_uuid();
begin
  insert into public.conta_renta_arrastre (account_id, titular_party_id, ejercicio, ejercicio_origen, tipo, clave, pendiente_cents)
  values ('c01a0000-0000-4000-8000-00000000000a', t, 2025, 2023, 'gasto_inmueble', 'A', 1),
         ('c01a0000-0000-4000-8000-00000000000a', t, 2025, 2023, 'gasto_inmueble', 'B', 1),
         ('c01a0000-0000-4000-8000-00000000000a', t, 2026, 2023, 'gasto_inmueble', 'A', 1);
  begin
    insert into public.conta_renta_arrastre (account_id, titular_party_id, ejercicio, ejercicio_origen, tipo, clave, pendiente_cents)
    values ('c01a0000-0000-4000-8000-00000000000a', t, 2025, 2023, 'gasto_inmueble', 'A', 1);
    raise exception 'PRUEBA renta_arrastre · 1: la misma clave debía chocar';
  exception when unique_violation then null; end;
  begin
    insert into public.conta_renta_arrastre (account_id, titular_party_id, ejercicio, ejercicio_origen, tipo, pendiente_cents)
    values ('c01a0000-0000-4000-8000-00000000000a', t, 2025, 2025, 'perdida_ahorro', 1);
    raise exception 'PRUEBA renta_arrastre · 2: el origen no puede ser el mismo año';
  exception when check_violation then null; end;
  begin
    insert into public.conta_renta_arrastre (account_id, titular_party_id, ejercicio, ejercicio_origen, tipo, pendiente_cents)
    values ('c01a0000-0000-4000-8000-00000000000a', t, 2101, 2023, 'perdida_ahorro', 1);
    raise exception 'PRUEBA renta_arrastre · 2: un ejercicio fuera de 2000–2100 debía fallar';
  exception when check_violation then null; end;
  begin
    insert into public.conta_renta_arrastre (account_id, titular_party_id, ejercicio, ejercicio_origen, tipo, pendiente_cents)
    values ('c01a0000-0000-4000-8000-00000000000a', t, 2025, 2023, 'tipo_inventado', 1);
    raise exception 'PRUEBA renta_arrastre · 2: un tipo inventado debía fallar';
  exception when check_violation then null; end;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_renta_calculo' and column_name = 'arrastres') then
    raise exception 'PRUEBA renta_arrastre · 3: falta conta_renta_calculo.arrastres';
  end if;
end $$;
rollback;
