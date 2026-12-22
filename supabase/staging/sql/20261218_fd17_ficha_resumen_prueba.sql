-- supabase/staging/sql/20261218_fd17_ficha_resumen_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de FD17 (20261218T2315_fd17_ficha_resumen): el material del «Resumen IA»,
-- guardar y leer. Todo en una transacción con ROLLBACK y con datos inventados (cliente «Resumen Inventado FD17 SL»).
-- Cuenta A de la semilla C01 (administradora a1) y la B (b1).
--   1 · El material de ESE cliente: su nombre, la forma jurídica, el campo normal, el servicio de alta, el modelo, la tarea
--       abierta y la nota. NUNCA el campo «sensible», ni el servicio dado de baja, ni la nota borrada, ni la tarea hecha,
--       ni nada de otro cliente de la misma cuenta.
--   2 · La huella no baila (dos lecturas, la misma) y cambia cuando cambia la ficha.
--   3 · Guardar y leer: se lee mi último resumen, con la huella de ahora; tras el cambio, ya no coinciden.
--   4 · Seguridad: B no lee el material ni guarda ni lee resúmenes en la cuenta de A; un cliente de otra cuenta, fuera.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA FD17: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_ficha_resumen_material(uuid,uuid)') is null then raise exception 'PRUEBA FD17 · 0: falta la 2315 delante.'; end if;
end $$;

-- Los datos inventados (como postgres, sin RLS).
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
        c constant uuid := 'fd170000-0000-4000-8000-000000000001'; otro constant uuid := 'fd170000-0000-4000-8000-000000000002';
        v_obj uuid; v_emp uuid; v_srv uuid; v_srv2 uuid;
begin
  insert into public.party (id, account_id, name, source) values (c, a, 'Resumen Inventado FD17 SL', 'manual'), (otro, a, 'Otro Cliente Inventado FD17', 'manual');
  insert into public.customer_fiscal (party_id, account_id, entity_kind, fiscal_city, iban) values (c, a, 'company', 'Villaejemplo', 'ES9121000418450200051332');
  insert into public.conta_crm_cliente_estado (party_id, account_id, estado, porque, cobro_al_mes) values (c, a, 'activo', 'tiene cuota', 120);
  select id into v_obj from public.conta_crm_objeto where account_id = a and clave = 'cliente';
  if v_obj is null then
    insert into public.conta_crm_objeto (account_id, clave, nombre, nombre_plural) values (a, 'cliente', 'Cliente', 'Clientes') returning id into v_obj;
  end if;
  insert into public.conta_crm_atributo (account_id, objeto_id, clave, nombre, tipo, sensible) values
    (a, v_obj, 'fd17_sector', 'Sector FD17', 'texto', false), (a, v_obj, 'fd17_salud', 'Salud FD17', 'texto', true);
  insert into public.conta_crm_cliente_dato (party_id, account_id, datos) values
    (c, a, '{"fd17_sector": "Panadería inventada", "fd17_salud": "DATO SENSIBLE INVENTADO"}'::jsonb);
  select id into v_emp from public.company where account_id = a order by id limit 1;
  insert into public.conta_servicio (account_id, company_id, clave, nombre, forma) values (a, v_emp, 'fd17_conta', 'Contabilidad FD17', 'fijo_mes') returning id into v_srv;
  insert into public.conta_servicio (account_id, company_id, clave, nombre, forma) values (a, v_emp, 'fd17_baja', 'Servicio Dado De Baja FD17', 'fijo_mes') returning id into v_srv2;
  insert into public.conta_linea (account_id, company_id, party_id, servicio_id, origen, importe_propio, desde) values
    (a, v_emp, c, v_srv, 'manual', 90, date '2025-03-01');
  insert into public.conta_linea (account_id, company_id, party_id, servicio_id, origen, importe_propio, desde, hasta, baja_el) values
    (a, v_emp, c, v_srv2, 'manual', 30, date '2024-01-01', date '2024-06-01', date '2024-06-15');
  insert into public.conta_crm_cliente_modelo (account_id, party_id, form_code, cadence, valid_from, origen, creado_por_nombre)
    values (a, c, '303', 'quarterly', date '2025-01-01', 'manual', 'Prueba FD17');
  insert into public.conta_crm_tarea (account_id, party_id, titulo, vence_at, estado) values
    (a, c, 'Pedir facturas del trimestre FD17', timestamptz '2027-01-20 10:00+01', 'pendiente'),
    (a, c, 'Tarea Ya Hecha FD17', null, 'hecha'),
    (a, otro, 'Tarea De Otro Cliente FD17', null, 'pendiente');
  insert into public.conta_crm_cliente_nota (account_id, party_id, tipo, texto, creado_at) values
    (a, c, 'llamada', 'Llama por el 303; su DNI 12345678Z va en la nota (inventado)', timestamptz '2026-12-10 12:00+01');
  insert into public.conta_crm_cliente_nota (account_id, party_id, tipo, texto, borrado_at) values
    (a, c, 'nota', 'Nota Borrada FD17', now()),
    (a, otro, 'nota', 'Nota De Otro Cliente FD17', null);
end $$;

select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; c constant uuid := 'fd170000-0000-4000-8000-000000000001';
        m jsonb; t text; h1 text; h2 text; v_id uuid; l jsonb;
begin
  -- 1 · el material
  m := public.conta_crm_ficha_resumen_material(a, c);
  t := (m -> 'material')::text;
  if m -> 'material' ->> 'cliente' <> 'Resumen Inventado FD17 SL' then raise exception 'PRUEBA FD17 · 1: el nombre no sale: %', m -> 'material' ->> 'cliente'; end if;
  if t not like '%Sociedad%' then raise exception 'PRUEBA FD17 · 1: falta la forma jurídica'; end if;
  if t not like '%Panadería inventada%' then raise exception 'PRUEBA FD17 · 1: falta el campo normal'; end if;
  if t like '%SENSIBLE%' or t like '%Salud FD17%' then raise exception 'PRUEBA FD17 · 1: ¡el campo sensible entra en el material!'; end if;
  if t like '%ES9121%' then raise exception 'PRUEBA FD17 · 1: ¡el IBAN entra en el material!'; end if;
  if t not like '%Contabilidad FD17%' or t not like '%90,00 €%' then raise exception 'PRUEBA FD17 · 1: falta el servicio de alta con su importe: %', t; end if;
  if t like '%Dado De Baja%' then raise exception 'PRUEBA FD17 · 1: entra el servicio dado de baja'; end if;
  if t not like '%Modelo 303%' or t not like '%trimestral%' then raise exception 'PRUEBA FD17 · 1: falta el modelo 303'; end if;
  if t not like '%Pedir facturas del trimestre FD17 · vence el 20/01/2027%' then raise exception 'PRUEBA FD17 · 1: falta la tarea abierta con su fecha'; end if;
  if t like '%Ya Hecha%' then raise exception 'PRUEBA FD17 · 1: entra la tarea hecha'; end if;
  if t not like '%Llamada del 10/12/2026%' then raise exception 'PRUEBA FD17 · 1: falta la llamada'; end if;
  if t like '%Borrada%' then raise exception 'PRUEBA FD17 · 1: entra la nota borrada'; end if;
  if t like '%Otro Cliente%' then raise exception 'PRUEBA FD17 · 1: ¡entra un dato de OTRO cliente!'; end if;
  if t not like '%120,00 €%' then raise exception 'PRUEBA FD17 · 1: falta el cobro al mes'; end if;
  if exists (select 1 from jsonb_array_elements(m -> 'material' -> 'filas') f
              where f ->> 'seccion' not in ('datos', 'contratado', 'cobros', 'obligaciones', 'tramites', 'siguiente', 'actividad')
                 or f ->> 'id' !~ '^[a-z]+-[0-9]+$') then
    raise exception 'PRUEBA FD17 · 1: una fila con sección o id raros';
  end if;
  if (select count(distinct f ->> 'id') from jsonb_array_elements(m -> 'material' -> 'filas') f) <> jsonb_array_length(m -> 'material' -> 'filas') then
    raise exception 'PRUEBA FD17 · 1: ids repetidos en el material';
  end if;

  -- 2 · la huella
  h1 := m ->> 'huella';
  h2 := public.conta_crm_ficha_resumen_material(a, c) ->> 'huella';
  if h1 is distinct from h2 or h1 !~ '^[0-9a-f]{32}$' then raise exception 'PRUEBA FD17 · 2: la huella baila (% / %)', h1, h2; end if;

  -- 3 · guardar y leer
  v_id := public.conta_crm_ficha_resumen_guardar(a, c, '{"frases":[{"texto":"Tiene Contabilidad FD17.","fuentes":[{"id":"contratado-1"}]}],"descartadas":0,"vacio":false}'::jsonb,
                                                 h1, m -> 'material', 'claude-haiku-5-5', 900, 120, 0);
  l := public.conta_crm_ficha_resumen_leer(a, c);
  if (l -> 'ultimo' ->> 'id')::uuid is distinct from v_id then raise exception 'PRUEBA FD17 · 3: no lee el resumen guardado'; end if;
  if l ->> 'huella' <> h1 or l -> 'ultimo' ->> 'huella' <> h1 then raise exception 'PRUEBA FD17 · 3: recién guardado, la huella debía coincidir'; end if;
  if (select count(*) from public.conta_crm_ficha_resumen_hoy(a)) < 1 then raise exception 'PRUEBA FD17 · 3: el tope no lo cuenta'; end if;
end $$;

-- 2 · si la ficha cambia (una nota nueva, como postgres), la huella cambia y el resumen queda «de hace X · Rehacer».
reset role;
insert into public.conta_crm_cliente_nota (account_id, party_id, tipo, texto)
  values ('c01a0000-0000-4000-8000-00000000000a', 'fd170000-0000-4000-8000-000000000001', 'nota', 'Nota nueva inventada FD17');
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare l jsonb;
begin
  l := public.conta_crm_ficha_resumen_leer('c01a0000-0000-4000-8000-00000000000a', 'fd170000-0000-4000-8000-000000000001');
  if l ->> 'huella' = l -> 'ultimo' ->> 'huella' then raise exception 'PRUEBA FD17 · 2: la ficha cambió y la huella no'; end if;
end $$;

-- 4 · B no lee ni guarda en la cuenta de A
reset role; select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; c constant uuid := 'fd170000-0000-4000-8000-000000000001'; hecho boolean;
        b uuid;
begin
  if (select count(*) from public.conta_crm_ficha_resumen) <> 0 then raise exception 'PRUEBA FD17 · 4: B lee resúmenes de A'; end if;
  hecho := false; begin perform public.conta_crm_ficha_resumen_material(a, c); exception when others then hecho := sqlstate = '42501'; end;
  if not hecho then raise exception 'PRUEBA FD17 · 4: B leyó el material de un cliente de A'; end if;
  hecho := false; begin perform public.conta_crm_ficha_resumen_leer(a, c); exception when others then hecho := sqlstate = '42501'; end;
  if not hecho then raise exception 'PRUEBA FD17 · 4: B leyó el resumen de A'; end if;
  hecho := false;
  begin perform public.conta_crm_ficha_resumen_guardar(a, c, '{"frases":[]}'::jsonb, md5('x'), '{"filas":[]}'::jsonb, null, null, null, null);
  exception when others then hecho := sqlstate = '42501'; end;
  if not hecho then raise exception 'PRUEBA FD17 · 4: B guardó en la cuenta de A'; end if;
  -- Nombrando su propia cuenta con el cliente de A, tampoco.
  select account_id into b from public.party limit 1;
  hecho := false; begin perform public.conta_crm_ficha_resumen_material(coalesce(b, 'c01b0000-0000-4000-8000-00000000000b'), c); exception when others then hecho := sqlstate = '42501'; end;
  if not hecho then raise exception 'PRUEBA FD17 · 4: B leyó un cliente de A nombrando su cuenta'; end if;
  hecho := false;
  begin perform public.conta_crm_ficha_resumen_guardar(coalesce(b, 'c01b0000-0000-4000-8000-00000000000b'), c, '{"frases":[]}'::jsonb, md5('x'), '{"filas":[]}'::jsonb, null, null, null, null);
  exception when others then hecho := sqlstate = '42501'; end;
  if not hecho then raise exception 'PRUEBA FD17 · 4: B guardó un resumen de un cliente de A nombrando su cuenta'; end if;
end $$;
reset role;
select 'PRUEBA FD17 · todo en verde' as resultado;
rollback;
