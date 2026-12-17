-- supabase/staging/sql/20261217_fd12a_obligaciones_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de la FD12a (20261217T1340_fd12a_obligaciones, que solo añade), que el
-- ensayo pone delante en la misma sesión. Todo en una transacción con ROLLBACK. Nombra lo que añade:
-- public.conta_crm_plazo_regla, public.conta_crm_plazo_aeat, public.conta_crm_cliente_modelo,
-- public.conta_crm_cliente_modelo_periodo, public._conta_crm_plazo_por_regla(text, text, int, text),
-- public.conta_crm_plazo(text, text, int, text), public._conta_crm_periodos(text),
-- public.conta_crm_obligaciones_vencen(uuid, uuid[], date, int), public.conta_crm_obligaciones_cliente(uuid, uuid, int, date),
-- public.conta_crm_cartera_de(uuid, uuid), public.conta_crm_obligaciones_cartera(uuid, uuid, int, date),
-- public.conta_crm_cliente_modelo_poner(uuid, uuid, text, text, date, text, text),
-- public.conta_crm_cliente_modelo_quitar(uuid, uuid, date, text) y
-- public.conta_crm_obligacion_marcar(uuid, uuid, text, int, text, text, text, date, uuid).
--
-- Cuenta A de la semilla C01 (su administradora, a1) y la B. Datos inventados.
--   1 · El calendario: la regla del 130 da las cuatro fechas leídas en la sede (misma vara); sábado y domingo pasan al
--       lunes (303 4T de 2026: 30/01/2027 → 01/02/2027; 202 3P: domingo 20/12/2026 → 21/12); un festivo nacional
--       (inventado aquí, dentro del ROLLBACK) pasa al siguiente hábil; la renta de 2025, confirmada; la de 2026 y un año
--       sin festivos, «por confirmar», sin fecha.
--   2 · El modelo: apuntar, el mismo otra vez no duplica, cambiar de periodicidad cierra el de antes, sin plazo no se
--       apunta; marcar estados (no procede pide motivo; presentada, con su día), quién y cuándo.
--   3 · Qué vence: la ventana de un cliente, lo atrasado, lo presentado deja de salir, la cartera por el enganche.
--   4 · Permisos: la cuenta B no apunta ni ve lo de la A; nadie escribe las tablas a mano.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA FD12a: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_obligaciones_vencen(uuid,uuid[],date,int)') is null then raise exception 'PRUEBA FD12a · 0: falta la 1340 delante.'; end if;
end $$;

create temporary table fd12a (k text primary key, ref uuid) on commit drop;
grant all on fd12a to authenticated, anon;

-- ── 1 · El calendario ────────────────────────────────────────────────────────────────────────────────────────────
do $$
declare r record; n int;
begin
  -- La regla del 130 contra lo leído en la sede: las cuatro iguales.
  select count(*) into n from public.conta_crm_plazo_aeat a
    cross join lateral public._conta_crm_plazo_por_regla(a.form_code, a.cadence, a.fiscal_year, a.period) x
   where a.form_code = '130' and x.presentacion = a.due_on and x.domiciliacion is not distinct from a.direct_debit_on;
  if n <> 4 then raise exception 'PRUEBA FD12a · 1: la regla del 130 cuadra en % de 4 trimestres con la sede.', n; end if;

  -- Sábado 30/01/2027 → lunes 01/02/2027 (303 del 4T de 2026, calculado; domiciliación 27/01 como en la sede para el 130).
  select * into r from public.conta_crm_plazo('303', 'quarterly', 2026, '4T');
  if r.presentacion <> date '2027-02-01' or r.estado <> 'calculado' or r.domiciliacion <> date '2027-01-27' then
    raise exception 'PRUEBA FD12a · 1: 303 4T 2026 da % / % (%).', r.presentacion, r.domiciliacion, r.estado;
  end if;
  -- Domingo 20/12/2026 → lunes 21/12 (202 3P).
  select * into r from public.conta_crm_plazo('202', 'instalments_202', 2026, '3P');
  if r.presentacion <> date '2026-12-21' then raise exception 'PRUEBA FD12a · 1: 202 3P 2026 da %.', r.presentacion; end if;
  -- Un día normal no se mueve: 111 del 1T, lunes 20/04/2026.
  select * into r from public.conta_crm_plazo('111', 'quarterly', 2026, '1T');
  if r.presentacion <> date '2026-04-20' then raise exception 'PRUEBA FD12a · 1: 111 1T 2026 da %.', r.presentacion; end if;

  -- Un festivo nacional (inventado, solo en esta transacción) el lunes 20/04/2026: el 111 pasa al martes 21.
  insert into public.tax_holiday (day, scope, name, source_key)
  select date '2026-04-20', 'ES', 'Festivo inventado de la prueba FD12a', source_key from public.tax_holiday_year where year = 2026 and scope = 'ES';
  select * into r from public.conta_crm_plazo('111', 'quarterly', 2026, '1T');
  if r.presentacion <> date '2026-04-21' then raise exception 'PRUEBA FD12a · 1: con el festivo, el 111 1T da %.', r.presentacion; end if;
  -- … y el 130, con la misma regla por la tabla nueva (sin la fila de la sede, que manda): también al 21.
  select * into r from public._conta_crm_plazo_por_regla('130', 'quarterly', 2026, '1T');
  if r.presentacion <> date '2026-04-21' then raise exception 'PRUEBA FD12a · 1: con el festivo, el 130 1T por la regla da %.', r.presentacion; end if;
  -- La fila de la sede manda: el 130 1T sigue confirmado el 20.
  select * into r from public.conta_crm_plazo('130', 'quarterly', 2026, '1T');
  if r.presentacion <> date '2026-04-20' or r.estado <> 'confirmado' or r.fuente not like 'https://sede.agenciatributaria.gob.es/%' then
    raise exception 'PRUEBA FD12a · 1: el 130 1T confirmado da % (%).', r.presentacion, r.estado;
  end if;
  delete from public.tax_holiday where name = 'Festivo inventado de la prueba FD12a';

  -- Renta 2025 confirmada; renta 2026 y un año sin festivos, por confirmar y sin fecha.
  select * into r from public.conta_crm_plazo('100', 'annual', 2025, '0A');
  if r.presentacion <> date '2026-06-30' or r.domiciliacion <> date '2026-06-25' or r.inicio <> date '2026-04-08' or r.estado <> 'confirmado' then
    raise exception 'PRUEBA FD12a · 1: renta 2025 da % / % / % (%).', r.inicio, r.presentacion, r.domiciliacion, r.estado;
  end if;
  select * into r from public.conta_crm_plazo('100', 'annual', 2026, '0A');
  if r.presentacion is not null or r.estado <> 'por_confirmar' then raise exception 'PRUEBA FD12a · 1: renta 2026 no sale por confirmar.'; end if;
  select * into r from public.conta_crm_plazo('303', 'quarterly', 2027, '4T');
  if r.presentacion is not null or r.estado <> 'por_confirmar' or r.regla not like '%festivos de 2028%' then
    raise exception 'PRUEBA FD12a · 1: 303 4T 2027 (festivos de 2028 sin cargar) da % (%).', r.presentacion, r.regla;
  end if;
end $$;

-- ── Semilla: dos clientes de la A, uno de la B, un trámite de la A con responsable ────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; b constant uuid := 'c01b0000-0000-4000-8000-00000000000b';
        p1 uuid; p2 uuid; pb uuid; o uuid; reg uuid;
begin
  insert into public.party (account_id, name) values (a, 'Cliente Inventado Uno FD12a') returning id into p1;
  insert into public.party (account_id, name) values (a, 'Cliente Inventado Dos FD12a') returning id into p2;
  insert into public.party (account_id, name) values (b, 'Cliente Inventado B FD12a') returning id into pb;
  insert into public.conta_crm_objeto (account_id, clave, nombre, nombre_plural) values (a, 'fd12a_prueba', 'Prueba', 'Pruebas') returning id into o;
  insert into public.conta_crm_registro (account_id, objeto_id, titulo, responsable_id, party_id)
  values (a, o, 'Trámite inventado FD12a', 'c01a0000-0000-4000-8000-0000000000a1', p2) returning id into reg;
  insert into fd12a values ('p1', p1), ('p2', p2), ('pb', pb), ('reg', reg);
end $$;

-- ── 2 · El modelo (como la administradora de la A) ───────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;

do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
        p1 uuid := (select ref from fd12a where k = 'p1'); p2 uuid := (select ref from fd12a where k = 'p2');
        m1 uuid; m2 uuid; n int; s record;
begin
  m1 := public.conta_crm_cliente_modelo_poner(a, p1, '303', 'quarterly', date '2026-01-01');
  if public.conta_crm_cliente_modelo_poner(a, p1, '303', 'quarterly') <> m1 then raise exception 'PRUEBA FD12a · 2: el mismo modelo otra vez duplica.'; end if;
  perform public.conta_crm_cliente_modelo_poner(a, p1, '130', 'quarterly', date '2026-01-01');
  perform public.conta_crm_cliente_modelo_poner(a, p1, '100', 'annual', date '2025-01-01');
  perform public.conta_crm_cliente_modelo_poner(a, p2, '111', 'quarterly', date '2026-01-01');
  -- Cambiar de periodicidad: el trimestral se cierra el 30/06 y el mensual empieza el 01/07.
  m2 := public.conta_crm_cliente_modelo_poner(a, p2, '111', 'monthly', date '2026-07-01');
  select count(*) into n from public.conta_crm_cliente_modelo where party_id = p2 and form_code = '111' and valid_to = date '2026-06-30' and quitado_por_nombre is not null;
  if n <> 1 or m2 is null then raise exception 'PRUEBA FD12a · 2: cambiar la periodicidad no cierra el de antes.'; end if;
  -- Sin plazo, no se apunta.
  begin
    perform public.conta_crm_cliente_modelo_poner(a, p1, '349', 'monthly');
    raise exception 'PRUEBA FD12a · 2: apuntó un 349 mensual sin plazo.';
  exception when sqlstate '22023' then null; end;
  -- No procede pide motivo.
  begin
    perform public.conta_crm_obligacion_marcar(a, p1, '303', 2026, '3T', 'no_procede');
    raise exception 'PRUEBA FD12a · 2: «no procede» sin motivo pasó.';
  exception when check_violation then null; end;
  -- Un periodo que no es de su periodicidad.
  begin
    perform public.conta_crm_obligacion_marcar(a, p1, '303', 2026, '07', 'presentada');
    raise exception 'PRUEBA FD12a · 2: marcó el mes 07 de un 303 trimestral.';
  exception when sqlstate '22023' then null; end;
  perform public.conta_crm_obligacion_marcar(a, p1, '303', 2026, '3T', 'presentada', null, date '2026-10-19');
  perform public.conta_crm_obligacion_marcar(a, p1, '130', 2026, '4T', 'preparada');
  select * into s from public.conta_crm_cliente_modelo_periodo where party_id = p1 and form_code = '303' and periodo = '3T';
  if s.estado <> 'presentada' or s.presentada_el <> date '2026-10-19' or s.hecho_por <> 'c01a0000-0000-4000-8000-0000000000a1' or s.hecho_por_nombre is null then
    raise exception 'PRUEBA FD12a · 2: el 303 3T presentado quedó %.', row_to_json(s);
  end if;
end $$;

-- ── 3 · Qué vence ────────────────────────────────────────────────────────────────────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
        p1 uuid := (select ref from fd12a where k = 'p1'); p2 uuid := (select ref from fd12a where k = 'p2');
        v text; n int;
begin
  -- Cliente 1 el 17/12/2026, 60 días: 303 4T y 130 4T (preparada) en la ventana; 303 1T y 2T y 130 1T a 3T atrasados
  -- (pendientes); el 303 3T presentado no sale; la renta 2025 vencida y pendiente sale atrasada; la renta 2026, sin fecha.
  select string_agg(form_code || ' ' || ejercicio || ' ' || periodo || ' ' || estado || ' ' || estado_plazo
                    || case when atrasada then ' atrasada' else '' end, ' | ' order by form_code, ejercicio, periodo) into v
    from public.conta_crm_obligaciones_cliente(a, p1, 60, date '2026-12-17');
  if v is distinct from '100 2025 0A pendiente confirmado atrasada | 100 2026 0A pendiente por_confirmar | '
                     || '130 2026 1T pendiente confirmado atrasada | 130 2026 2T pendiente confirmado atrasada | '
                     || '130 2026 3T pendiente confirmado atrasada | 130 2026 4T preparada confirmado | '
                     || '303 2026 1T pendiente calculado atrasada | 303 2026 2T pendiente calculado atrasada | 303 2026 4T pendiente calculado' then
    raise exception 'PRUEBA FD12a · 3: el cliente 1 da «%».', v;
  end if;
  -- Los días hasta el plazo: el 303 4T, 46 (01/02/2027 − 17/12/2026).
  select dias into n from public.conta_crm_obligaciones_cliente(a, p1, 60, date '2026-12-17') where form_code = '303' and periodo = '4T';
  if n <> 46 then raise exception 'PRUEBA FD12a · 3: días al 303 4T: %.', n; end if;

  -- Cartera de a1 por el enganche (sus trámites): solo el cliente 2. El 111 trimestral cerrado el 30/06 no sale; el
  -- mensual, desde julio: de julio a octubre atrasados (pendientes) y noviembre (21/12) en la ventana.
  if (select array_agg(x) from public.conta_crm_cartera_de(a, 'c01a0000-0000-4000-8000-0000000000a1') x) <> array[p2] then
    raise exception 'PRUEBA FD12a · 3: la cartera de a1 no es el cliente 2.';
  end if;
  select string_agg(form_code || ' ' || cadence || ' ' || periodo || case when atrasada then ' atrasada' else '' end, ' | ' order by presentacion) into v
    from public.conta_crm_obligaciones_cartera(a, 'c01a0000-0000-4000-8000-0000000000a1', 10, date '2026-12-17');
  if v is distinct from '111 monthly 07 atrasada | 111 monthly 08 atrasada | 111 monthly 09 atrasada | 111 monthly 10 atrasada | 111 monthly 11' then raise exception 'PRUEBA FD12a · 3: la cartera de a1 a 10 días da «%».', v; end if;
end $$;

-- ── 4 · Permisos ─────────────────────────────────────────────────────────────────────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; b constant uuid := 'c01b0000-0000-4000-8000-00000000000b';
        pb uuid := (select ref from fd12a where k = 'pb'); n int;
begin
  -- a1 no apunta en un cliente de la B, ni con la cuenta B.
  begin
    perform public.conta_crm_cliente_modelo_poner(b, pb, '303', 'quarterly');
    raise exception 'PRUEBA FD12a · 4: a1 apuntó en la cuenta B.';
  exception when insufficient_privilege then null; end;
  begin
    perform public.conta_crm_cliente_modelo_poner(a, pb, '303', 'quarterly');
    raise exception 'PRUEBA FD12a · 4: a1 apuntó en un cliente de la B con su cuenta.';
  exception when sqlstate 'P0002' then null; end;
  -- Nadie escribe las tablas a mano.
  begin
    insert into public.conta_crm_cliente_modelo (account_id, party_id, form_code, cadence, valid_from, origen, creado_por_nombre)
    values (a, pb, '303', 'quarterly', current_date, 'manual', 'x');
    raise exception 'PRUEBA FD12a · 4: se escribió la tabla a mano.';
  exception when insufficient_privilege then null; end;
  -- Los catálogos se leen enteros.
  select count(*) into n from public.conta_crm_plazo_aeat;
  if n < 5 then raise exception 'PRUEBA FD12a · 4: authenticated lee % filas de la sede.', n; end if;
end $$;
reset role;

-- La cuenta B no ve lo de la A.
select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ declare n int; begin
  select count(*) into n from public.conta_crm_cliente_modelo;
  if n <> 0 then raise exception 'PRUEBA FD12a · 4: la cuenta B ve % modelos de la A.', n; end if;
  select count(*) into n from public.conta_crm_obligaciones_cliente('c01a0000-0000-4000-8000-00000000000a', (select ref from fd12a where k = 'p1'), 365, date '2026-12-17');
  if n <> 0 then raise exception 'PRUEBA FD12a · 4: la cuenta B lee % vencimientos de la A.', n; end if;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

select 'PRUEBA FD12a · en verde' as resultado;
rollback;
