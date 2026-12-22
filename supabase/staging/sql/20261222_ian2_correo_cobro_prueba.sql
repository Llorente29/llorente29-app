-- supabase/staging/sql/20261222_ian2_correo_cobro_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de IAN2 (20261222T0330_ian2_correo_cobro): el correo de cobro pendiente y las
-- entregas a cuenta. Todo en una transacción con ROLLBACK y con datos inventados. Cuenta A de la semilla C01 (administradora a1) y la B (b1).
--   1 · Apuntar: con su frase; la misma clave no apunta dos veces; sin concepto, con importe cero o con un día futuro, no.
--   2 · Los datos del correo: trámites con sus puntos para el cliente, factura con suplido, borrador, cobro parcial, deuda y entrega.
--   3 · Lo que ya se cobra por su recibo va marcado. Una entrega cerrada deja de salir, y no se cierra dos veces.
--   4 · B no apunta, no cierra ni lee nada de A; nadie escribe la tabla a mano; sin sesión, nada.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA IAN2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_cobro_conector_correo(uuid,uuid)') is null then raise exception 'PRUEBA IAN2 · 0: falta la 0330 delante.'; end if;
end $$;

do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; ua constant uuid := 'c01a0000-0000-4000-8000-0000000000a1'; c constant uuid := '1a020000-0000-4000-8000-000000000001';
        e uuid := (select id from public.company where account_id = a order by id limit 1); o uuid; em uuid; p1 uuid; p2 uuid; r uuid; t uuid; f uuid; cta uuid; iva uuid;
begin
  insert into public.party (id, account_id, name, source) values (c, a, 'Sociedad Inventada IAN2 SL', 'manual');
  -- Un trámite a medias, con dos puntos para el cliente y uno de dentro.
  insert into public.conta_crm_objeto (account_id, clave, nombre, nombre_plural) values (a, 'ian2', 'Trámite', 'Trámites') returning id into o;
  insert into public.conta_crm_embudo (account_id, objeto_id, clave, nombre, orden) values (a, o, 'ian2', 'Constitución IAN2', 1) returning id into em;
  insert into public.conta_crm_paso (account_id, embudo_id, clave, nombre, orden) values (a, em, 'notaria', 'Notaría', 1) returning id into p1;
  insert into public.conta_crm_paso (account_id, embudo_id, clave, nombre, orden, cierre) values (a, em, 'acabado', 'Acabado', 2, 'ganado') returning id into p2;
  insert into public.conta_crm_registro (account_id, objeto_id, embudo_id, paso_id, titulo, party_id, externo_id) values (a, o, em, p1, 'Constitución', c, 't999:1') returning id into r;
  insert into public.conta_crm_registro (account_id, objeto_id, embudo_id, paso_id, titulo, party_id, externo_id) values (a, o, em, p2, 'Alta censal', c, 't999:2');
  insert into public.conta_crm_tarea (account_id, registro_id, titulo) values (a, r, 'Pasos') returning id into t;
  insert into public.conta_crm_tarea_punto (account_id, tarea_id, lista, orden, texto, hecho_at, a_clientes) values
    (a, t, 'Pasos', 1, 'Reserva del nombre', now(), true), (a, t, 'Pasos', 2, 'Firma en la notaría', null, true), (a, t, 'Pasos', 3, 'Solo de dentro', null, false);
  -- Un borrador con su suplido (base 100, IVA 21, suplido 40).
  select id into iva from public.tax_rate where is_system and code = 'iva_general' limit 1;
  insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source) values (a, e, 'pymes', '70599999', '705', 'Cuenta inventada IAN2', 'own', 'manual') returning id into cta;
  insert into public.customer_invoice (account_id, company_id, status, origin, party_id, base, tax, suplidos, total) values (a, e, 'borrador', 'a_mano', c, 100, 21, 40, 161) returning id into f;
  insert into public.customer_invoice_line (account_id, company_id, invoice_id, position, concept, quantity, unit_price, discount_pct, tax_rate_id, tax_pct, revenue_account_id, amount, tax_amount)
  values (a, e, f, 1, 'Honorarios inventados', 1, 100, 0, iva, 21, cta, 100, 21);
  insert into public.customer_invoice_suplido (account_id, company_id, invoice_id, position, concept, amount, company_account_id) values (a, e, f, 1, 'Notaría inventada', 40, cta);
  -- Un borrador que hace solo el cobro del mes: no se pide.
  insert into public.customer_invoice (account_id, company_id, status, origin, party_id, base, tax, total) values (a, e, 'borrador', 'automatica', c, 10, 0, 10);
  insert into public.conta_deuda_anterior (account_id, company_id, party_id, concepto, origen, cent, creado_por_nombre) values (a, e, c, 'Cuota inventada IAN2', date '2026-06-01', 5000, 'Prueba IAN2');
  update public.user_active_account set account_id = a where user_id = ua;
end $$;

-- Con la sesión de la administradora de A
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; c constant uuid := '1a020000-0000-4000-8000-000000000001';
        e uuid := (select id from public.company where account_id = a order by id limit 1); j jsonb; x jsonb; v uuid;
begin
  -- 1 · apuntar
  j := public.conta_cobro_entrega_cuenta_guardar(e, c, ' Constitución ', public.conta_hoy() - 3, 6000, 'transferencia', 'clave-ian2-1');
  v := (j ->> 'id')::uuid;
  if j ->> 'frase' not like 'Apuntado: Sociedad Inventada IAN2 SL entregó 60,00 € a cuenta el %' then raise exception 'PRUEBA IAN2 · 1: la frase no dice lo que ha pasado: %', j; end if;
  j := public.conta_cobro_entrega_cuenta_guardar(e, c, 'Constitución', public.conta_hoy() - 3, 6000, 'transferencia', 'clave-ian2-1');
  if not (j ->> 'repetido')::boolean or (j ->> 'id')::uuid <> v or (select count(*) from public.conta_cobro_entrega_cuenta where party_id = c) <> 1 then raise exception 'PRUEBA IAN2 · 1: ¡un doble clic apunta dos veces!'; end if;
  begin perform public.conta_cobro_entrega_cuenta_guardar(e, c, ' ', public.conta_hoy(), 1, 'bizum', 'clave-ian2-2'); raise exception 'PRUEBA IAN2 · 1: ¡sin concepto!'; exception when invalid_parameter_value then null; end;
  begin perform public.conta_cobro_entrega_cuenta_guardar(e, c, 'x', public.conta_hoy(), 0, 'bizum', 'clave-ian2-2'); raise exception 'PRUEBA IAN2 · 1: ¡importe cero!'; exception when invalid_parameter_value then null; end;
  begin perform public.conta_cobro_entrega_cuenta_guardar(e, c, 'x', public.conta_hoy() + 1, 1, 'bizum', 'clave-ian2-2'); raise exception 'PRUEBA IAN2 · 1: ¡día futuro!'; exception when invalid_parameter_value then null; end;
  begin perform public.conta_cobro_entrega_cuenta_guardar(e, c, 'x', public.conta_hoy(), 1, 'cheque', 'clave-ian2-2'); raise exception 'PRUEBA IAN2 · 1: ¡forma que no existe!'; exception when invalid_parameter_value then null; end;

  -- 2 · los datos del correo
  j := public.conta_cobro_conector_correo(a, c);
  if j ->> 'cliente' <> 'Sociedad Inventada IAN2 SL' or jsonb_array_length(j -> 'empresas') <> 1 then raise exception 'PRUEBA IAN2 · 2: no es su cliente: %', left(j::text, 500); end if;
  if jsonb_array_length(j -> 'tramites') <> 2 or not (j -> 'tramites' -> 0 ->> 'hecho')::boolean or j -> 'tramites' -> 1 ->> 'paso' <> 'Notaría' then raise exception 'PRUEBA IAN2 · 2: los trámites: %', j -> 'tramites'; end if;
  if jsonb_array_length(j -> 'tramites' -> 1 -> 'puntos') <> 2 or (j -> 'tramites')::text like '%Solo de dentro%' then raise exception 'PRUEBA IAN2 · 2: ¡sale un punto que no es para el cliente!'; end if;
  x := j -> 'empresas' -> 0;
  if jsonb_array_length(x -> 'facturas') <> 1 then raise exception 'PRUEBA IAN2 · 2: las facturas: %', x -> 'facturas'; end if;
  if (x -> 'facturas' -> 0 ->> 'pendiente_cent')::int <> 16100 or not (x -> 'facturas' -> 0 ->> 'borrador')::boolean or x -> 'facturas' -> 0 ->> 'por' is not null
     or (x -> 'facturas' -> 0 -> 'lineas' -> 0 ->> 'cent')::int <> 12100 or (x -> 'facturas' -> 0 -> 'suplidos' -> 0 ->> 'cent')::int <> 4000 then raise exception 'PRUEBA IAN2 · 2: la factura no cuadra: %', x -> 'facturas'; end if;
  if (x -> 'cuotas' -> 0 ->> 'cent')::int <> 5000 or (x -> 'entregas' -> 0 ->> 'cent')::int <> 6000 then raise exception 'PRUEBA IAN2 · 2: la deuda o la entrega: %', left(x::text, 800); end if;

  -- 3 · cerrar
  j := public.conta_cobro_entrega_cuenta_cerrar(e, v, 'descontada');
  if j ->> 'frase' not like 'Marcados como descontados los 60,00 €%' then raise exception 'PRUEBA IAN2 · 3: la frase: %', j; end if;
  if jsonb_array_length(public.conta_cobro_conector_correo(a, c) -> 'empresas' -> 0 -> 'entregas') <> 0 then raise exception 'PRUEBA IAN2 · 3: ¡cerrada, sigue restando!'; end if;
  begin perform public.conta_cobro_entrega_cuenta_cerrar(e, v, 'error'); raise exception 'PRUEBA IAN2 · 3: ¡se cierra dos veces!'; exception when no_data_found then null; end;
  -- 4 · a mano, no
  begin insert into public.conta_cobro_entrega_cuenta (account_id, company_id, party_id, concepto, fecha, cent, via, clave) values (a, e, c, 'x', public.conta_hoy(), 1, 'bizum', 'clave-ian2-9'); raise exception 'PRUEBA IAN2 · 4: ¡se escribe a mano!'; exception when insufficient_privilege then null; end;
end $$;
reset role;

-- Una factura que ya va con el recibo del mes, marcada
insert into public.conta_gc_cobro_factura (company_id, account_id, gc_id, invoice_id)
select company_id, account_id, 'PM-IAN2', id from public.customer_invoice where party_id = '1a020000-0000-4000-8000-000000000001' and origin = 'a_mano';
set local role authenticated;
do $$ begin
  if public.conta_cobro_conector_correo('c01a0000-0000-4000-8000-00000000000a', '1a020000-0000-4000-8000-000000000001') -> 'empresas' -> 0 -> 'facturas' -> 0 ->> 'por' is distinct from 'recibo' then
    raise exception 'PRUEBA IAN2 · 3: ¡se pide dos veces lo que ya se cobra con su recibo!'; end if;
end $$;
reset role;

-- B
select set_config('folvy.cuenta_activa', '', true);
select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
do $$ begin perform set_config('ian2.e', (select company_id::text from public.conta_cobro_entrega_cuenta where clave = 'clave-ian2-1'), true), set_config('ian2.v', (select id::text from public.conta_cobro_entrega_cuenta where clave = 'clave-ian2-1'), true); end $$;
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; c constant uuid := '1a020000-0000-4000-8000-000000000001'; e uuid := current_setting('ian2.e')::uuid;
begin
  if exists (select 1 from public.conta_cobro_entrega_cuenta) then raise exception 'PRUEBA IAN2 · 4: ¡B lee las entregas de A!'; end if;
  begin perform public.conta_cobro_entrega_cuenta_guardar(e, c, 'x', public.conta_hoy(), 1, 'bizum', 'clave-ian2-b'); raise exception 'PRUEBA IAN2 · 4: ¡B apunta en A!'; exception when insufficient_privilege then null; end;
  begin perform public.conta_cobro_entrega_cuenta_cerrar(e, current_setting('ian2.v')::uuid, 'error'); raise exception 'PRUEBA IAN2 · 4: ¡B cierra una de A!'; exception when insufficient_privilege then null; end;
  begin perform public.conta_cobro_conector_correo(a, c); raise exception 'PRUEBA IAN2 · 4: ¡B prepara el correo de A!'; exception when insufficient_privilege then null; end;
  begin perform public.conta_cobro_conector_correo(public._cuenta_activa(), c); raise exception 'PRUEBA IAN2 · 4: ¡B lo prepara desde su cuenta!'; exception when no_data_found then null; end;
end $$;
reset role;
do $$ begin
  if has_function_privilege('anon', 'public.conta_cobro_conector_correo(uuid,uuid)', 'execute') or has_function_privilege('anon', 'public.conta_cobro_entrega_cuenta_guardar(uuid,uuid,text,date,integer,text,text)', 'execute')
     or has_table_privilege('anon', 'public.conta_cobro_entrega_cuenta', 'select') then raise exception 'PRUEBA IAN2 · 4: ¡sin sesión se puede!'; end if;
  raise notice 'PRUEBA IAN2 EN VERDE';
end $$;
rollback;
