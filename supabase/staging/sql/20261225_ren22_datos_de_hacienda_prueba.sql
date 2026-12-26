-- supabase/staging/sql/20261225_ren22_datos_de_hacienda_prueba.sql
--
-- SOLO STAGING. Prueba de las 20261225T2355 y T2358 (REN22). Todo en una transacción con ROLLBACK, con la cuenta A de las semillas (c01a…).
--    1. se pide con el NIF de la ficha; sin NIF válido se dice; el cónyuge, solo si es cliente;
--    2. un fallo se apunta y no borra lo que ya dio Hacienda; al volver a salir bien, el fallo se va;
--    3. la lista no lleva los datos y la de una renta sí; una presentada no se toca; otro despacho no entra, y la tabla no se lee directa.
begin;
do $$
declare
  c constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; yo constant uuid := 'c01a0000-0000-4000-8000-0000000000a1';
  p uuid; d uuid; q uuid; j jsonb; r record; h uuid;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA REN22: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  update public.conta_crm_regla set activa = false where account_id = c;
  insert into public.party (account_id, name, tax_id, source) values (c, 'Persona Inventada Fiscal', '00000000T', 'manual') returning id into p;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', yo, 'role', 'authenticated')::text, true);
  perform public.conta_renta_abrir(c, 2025, array[p]);
  select x.id into d from public.conta_renta_declaracion x where x.titular_party_id = p;
  select x.id into q from public.conta_renta_persona x where x.declaracion_id = d and x.papel = 'declarante';
  insert into public.conta_renta_persona (account_id, declaracion_id, papel, nombre) values (c, d, 'conyuge', 'Cónyuge Inventado'), (c, d, 'descendiente', 'Hijo Inventado');

  -- 1
  j := public.conta_renta_fiscal_pedir(d);
  if j ->> 'cuenta' <> c::text or (j ->> 'ejercicio')::int <> 2025 or jsonb_array_length(j -> 'personas') <> 1 or j #>> '{personas,0,nif}' is distinct from '00000000T' or j #>> '{personas,0,id}' <> q::text then
    raise exception 'PRUEBA REN22 · 1: %', j;
  end if;
  update public.party set tax_id = null where id = p;
  if public.conta_renta_fiscal_pedir(d) #>> '{personas,0,nif}' is not null then raise exception 'PRUEBA REN22 · 1: NIF que no vale.'; end if;

  -- 2
  perform public.conta_renta_fiscal_guardar(d, q, null, 'domicilio', 'Tiene que confirmarlo');
  select f.* into r from public.conta_renta_fiscal f where f.persona_id = q;
  if r.motivo <> 'domicilio' or r.datos is not null or r.pedido_por is distinct from yo then raise exception 'PRUEBA REN22 · 2: %', r; end if;
  perform public.conta_renta_fiscal_guardar(d, q, '{"ejercicio": 2025}');
  perform public.conta_renta_fiscal_guardar(d, q, null, 'no_disponible', 'Más tarde');
  select f.* into r from public.conta_renta_fiscal f where f.persona_id = q;
  if r.motivo <> 'no_disponible' or r.datos is null or r.datos_at is null then raise exception 'PRUEBA REN22 · 2: el fallo borra los datos. %', r; end if;
  perform public.conta_renta_fiscal_guardar(d, q, '{"ejercicio": 2025}');
  if (select f.motivo from public.conta_renta_fiscal f where f.persona_id = q) is not null then raise exception 'PRUEBA REN22 · 2: queda el fallo.'; end if;
  begin perform public.conta_renta_fiscal_guardar(d, q, null); raise exception 'PRUEBA REN22 · 2: sin nada.'; exception when invalid_parameter_value then null; end;
  select x.id into h from public.conta_renta_persona x where x.declaracion_id = d and x.papel = 'descendiente';
  begin perform public.conta_renta_fiscal_guardar(d, h, '{}'); raise exception 'PRUEBA REN22 · 2: un hijo.'; exception when invalid_parameter_value then null; end;

  -- 3
  if (select x.datos from public.conta_renta_fiscales(c, 2025) x where x.persona_id = q) is not null then raise exception 'PRUEBA REN22 · 3: la lista lleva los datos.'; end if;
  if (select x.datos from public.conta_renta_fiscales(c, 2025, d) x) is null then raise exception 'PRUEBA REN22 · 3: la de una no los lleva.'; end if;
  update public.conta_renta_declaracion set estado = 'presentada', presentada_at = now(), resultado_cents = 0 where id = d;
  begin perform public.conta_renta_fiscal_pedir(d); raise exception 'PRUEBA REN22 · 3: presentada.'; exception when invalid_parameter_value then null; end;
  begin perform public.conta_renta_fiscal_guardar(d, q, '{}'); raise exception 'PRUEBA REN22 · 3: presentada, guardar.'; exception when invalid_parameter_value then null; end;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
  begin perform public.conta_renta_fiscal_pedir(d); raise exception 'PRUEBA REN22 · 3: otro, pedir.'; exception when insufficient_privilege then null; end;
  begin perform public.conta_renta_fiscal_guardar(d, q, '{}'); raise exception 'PRUEBA REN22 · 3: otro, guardar.'; exception when insufficient_privilege then null; end;
  begin perform * from public.conta_renta_fiscales(c, 2025); raise exception 'PRUEBA REN22 · 3: otro, leer.'; exception when insufficient_privilege then null; end;
  if has_table_privilege('authenticated', 'public.conta_renta_fiscal', 'select') or has_function_privilege('anon', 'public.conta_renta_fiscal_pedir(uuid)', 'execute') then raise exception 'PRUEBA REN22 · 3: permisos.'; end if;
  raise notice 'PRUEBA REN22: bien.';
end $$;
rollback;
