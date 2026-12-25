-- supabase/staging/sql/20261224_ren3_mesa_de_rentas_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261224T0600 (REN3). Todo en una transacción con ROLLBACK, con la cuenta A de las semillas (c01a…).
--    1. quien no lleva Renta no lee, no abre y no ve; con el área «Renta» en Equipo, sí;
--    2. abrir varias: declarante, ficha del CRM en el primer paso, con quien lleva la Renta del cliente; una sociedad no; repetir no duplica;
--       no avisa a nadie; un cliente de otra cuenta para todo;
--    3. los candidatos: sin sociedades, con sus marcas y si ya está abierta;
--    4. la familia: un declarante, un cónyuge, conjunta con alguien, fechas del ejercicio, y no se quita a quien ya tiene datos;
--    5. mover: «Presentada» pide día y resultado y sella; al salir, se quita el sello; un paso de otro embudo no vale;
--    6. quitar: solo las vacías; su ficha del CRM se archiva;
--    7. los libros: quien no lleva Renta sigue pasándolos, y la declaración nace con su ficha; otra cuenta no puede;
--    8. la RLS de las nueve tablas, como usuario;
--    9. la vuelta atrás, con datos.
begin;
do $$
declare
  c constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; yo constant uuid := 'c01a0000-0000-4000-8000-0000000000a1'; otro constant uuid := 'c01a0000-0000-4000-8000-0000000000a6';
  ella text; el text; pe uuid; p1 uuid; p2 uuid; s uuid; aj uuid; ajena uuid; j jsonb; d1 uuid; d2 uuid; r record; fam jsonb; paso uuid; pasop uuid; co uuid; n int; k uuid;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA REN3: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  ella := jsonb_build_object('sub', yo, 'role', 'authenticated')::text; el := jsonb_build_object('sub', otro, 'role', 'authenticated')::text;
  update public.conta_crm_regla set activa = false where account_id = c;
  delete from public.conta_renta_declaracion where account_id = c;
  delete from public.conta_crm_rol where account_id = c and user_id = otro;
  insert into public.conta_crm_rol (account_id, user_id, rol) values (c, otro, 'empleado');
  delete from public.conta_crm_persona_area where account_id = c and area = 'renta';
  select id into pe from public.conta_crm_persona where account_id = c and user_id = otro;
  if pe is null then insert into public.conta_crm_persona (account_id, nombre, user_id) values (c, 'Persona Inventada', otro) returning id into pe; end if;
  update public.conta_crm_persona set baja_at = null where id = pe;
  insert into public.party (account_id, name, tax_id, source) values (c, 'Ana Prueba Ren', '00000000T', 'manual') returning id into p1;
  insert into public.party (account_id, name, tax_id, source) values (c, 'Bruno Ejemplo Ren', null, 'manual') returning id into p2;
  insert into public.party (account_id, name, tax_id, source) values (c, 'Sociedad Inventada Ren SL', 'B00000000', 'manual') returning id into s;
  insert into public.conta_crm_cliente_estado (party_id, account_id, estado, porque, solo_renta) values (p1, c, 'activo', 'prueba', true), (s, c, 'activo', 'prueba', false) on conflict (party_id) do update set solo_renta = excluded.solo_renta, estado = excluded.estado;
  insert into public.conta_crm_relacion (account_id, party_id, con_party, papel) values (c, s, p2, 'socio');
  insert into public.conta_crm_cliente_responsable (account_id, party_id, area, user_id, estado, origen) values (c, p1, 'renta', otro, 'vigente', 'sumied');
  select a.id into aj from public.accounts a where a.id <> c limit 1;
  insert into public.party (account_id, name, source) values (aj, 'Persona Ajena Ren', 'manual') returning id into ajena;

  -- 1
  perform set_config('request.jwt.claims', el, true);
  if public.conta_renta_puedo(c) then raise exception 'PRUEBA REN3 · 1: entra sin llevar Renta.'; end if;
  begin perform public.conta_renta_abrir(c, 2025, array[p1]); raise exception 'PRUEBA REN3 · 1: abre sin llevar Renta.'; exception when others then if sqlerrm not like '%no llevas Renta%' then raise; end if; end;
  begin perform * from public.conta_renta_lista(c, 2025); raise exception 'PRUEBA REN3 · 1: ve la lista.'; exception when others then if sqlerrm not like '%no llevas Renta%' then raise; end if; end;
  begin perform * from public.conta_renta_candidatos(c, 2025); raise exception 'PRUEBA REN3 · 1: ve los candidatos.'; exception when others then if sqlerrm not like '%no llevas Renta%' then raise; end if; end;

  -- 2
  perform set_config('request.jwt.claims', ella, true);
  select count(*) into n from public.conta_crm_alta_pendiente where account_id = c;
  j := public.conta_renta_abrir(c, 2025, array[p1, p2, s, p1]);
  if jsonb_array_length(j -> 'abiertas') <> 2 or (j ->> 'ya_estaban')::int <> 0 or j -> 'no' -> 0 ->> 'porque' <> 'es una sociedad' then raise exception 'PRUEBA REN3 · 2: %', j; end if;
  if (select count(*) from public.conta_crm_alta_pendiente where account_id = c) <> n then raise exception 'PRUEBA REN3 · 2: abrir en bloque avisa a alguien.'; end if;
  j := public.conta_renta_abrir(c, 2025, array[p1, p2]);
  if jsonb_array_length(j -> 'abiertas') <> 0 or (j ->> 'ya_estaban')::int <> 2 then raise exception 'PRUEBA REN3 · 2: se repite: %', j; end if;
  select x.id into d1 from public.conta_renta_declaracion x where x.titular_party_id = p1; select x.id into d2 from public.conta_renta_declaracion x where x.titular_party_id = p2;
  select l.quien, l.responsable_id, l.paso_id, l.registro_id, z.clave, g.titulo, g.importe, g.datos into r from public.conta_renta_lista(c, 2025) l
    join public.conta_crm_paso z on z.id = l.paso_id join public.conta_crm_registro g on g.id = l.registro_id where l.id = d1;
  if r.quien is distinct from 'Ana Prueba Ren' or r.responsable_id is distinct from otro or r.clave <> 'por_pedir' or r.titulo <> 'Ana Prueba Ren · Renta 2025' or r.importe is not null then raise exception 'PRUEBA REN3 · 2: %', r; end if;
  if (select l.responsable_id from public.conta_renta_lista(c, 2025) l where l.id = d2) is not null then raise exception 'PRUEBA REN3 · 2: le ha puesto responsable a quien no tiene.'; end if;
  begin perform public.conta_renta_abrir(c, 2025, array[ajena]); raise exception 'PRUEBA REN3 · 2: abre la de otra cuenta.'; exception when others then if sqlerrm not like '%no es de este despacho%' then raise; end if; end;
  begin perform public.conta_renta_abrir(aj, 2025, array[ajena]); raise exception 'PRUEBA REN3 · 2: abre en otra cuenta.'; exception when others then if sqlerrm not like '%no llevas Renta%' then raise; end if; end;
  begin perform public.conta_renta_abrir(c, 2999, array[p1]); raise exception 'PRUEBA REN3 · 2: vale cualquier año.'; exception when others then if sqlerrm not like '%no se puede abrir%' then raise; end if; end;

  -- 1 bis · la RLS: sin Renta, ni una fila; con el área, todas; y sin poder escribir en otra cuenta
  perform set_config('request.jwt.claims', el, true); set local role authenticated;
  if exists (select 1 from public.conta_renta_declaracion) or exists (select 1 from public.conta_renta_persona) then raise exception 'PRUEBA REN3 · 1: la RLS deja leer sin llevar Renta.'; end if;
  begin insert into public.conta_renta_declaracion (account_id, ejercicio) values (c, 2025); raise exception 'PRUEBA REN3 · 1: escribe sin llevar Renta.'; exception when insufficient_privilege then null; end;
  reset role;
  insert into public.conta_crm_persona_area (account_id, persona_id, area, papel) values (c, pe, 'renta', 'miembro');
  set local role authenticated;
  if (select count(*) from public.conta_renta_declaracion) <> 2 then raise exception 'PRUEBA REN3 · 1: con el área Renta no ve las dos.'; end if;
  reset role;

  -- 3 (ya con quien lleva Renta)
  if exists (select 1 from public.conta_renta_candidatos(c, 2026) x where x.cliente = s) then raise exception 'PRUEBA REN3 · 3: sale una sociedad.'; end if;
  select * into r from public.conta_renta_candidatos(c, 2026) x where x.cliente = p1;
  if not (r.solo_renta and r.activo and r.el_ano_antes) or r.abierta or r.responsable_id <> otro then raise exception 'PRUEBA REN3 · 3: %', r; end if;
  select * into r from public.conta_renta_candidatos(c, 2025) x where x.cliente = p2;
  if not (r.socio and r.abierta) or r.el_ano_antes then raise exception 'PRUEBA REN3 · 3 b: %', r; end if;

  -- 4
  select jsonb_build_array(jsonb_build_object('id', x.id, 'papel', 'declarante', 'nombre', x.nombre, 'nacimiento', '1980-05-01', 'datos', jsonb_build_object('comunidad', 'MADRID'))) into fam from public.conta_renta_persona x where x.declaracion_id = d1;
  begin perform public.conta_renta_familia_guardar(d1, 'conjunta', fam); raise exception 'PRUEBA REN3 · 4: conjunta de uno solo.'; exception when others then if sqlerrm not like '%hace falta el cónyuge%' then raise; end if; end;
  begin perform public.conta_renta_familia_guardar(d1, 'individual', '[]'); raise exception 'PRUEBA REN3 · 4: sin declarante.'; exception when others then if sqlerrm not like '%un declarante%' then raise; end if; end;
  begin perform public.conta_renta_familia_guardar(d1, 'individual', fam || '[{"papel": "descendiente", "nombre": "Hija", "nacimiento": "2026-02-01"}]'); raise exception 'PRUEBA REN3 · 4: nacida después.'; exception when others then if sqlerrm not like '%no vale para la renta%' then raise; end if; end;
  fam := fam || '[{"papel": "conyuge", "nombre": "Pareja Prueba"}, {"papel": "descendiente", "nombre": "Hija Prueba", "nacimiento": "2015-02-01"}]';
  perform public.conta_renta_familia_guardar(d1, 'conjunta', fam);
  select * into r from public.conta_renta_lista(c, 2025) l where l.id = d1;
  if r.conyuge <> 'Pareja Prueba' or r.hijos <> 1 or r.modalidad <> 'conjunta' or r.comunidad <> 'MADRID' then raise exception 'PRUEBA REN3 · 4: %', r; end if;
  select x.id into k from public.conta_renta_persona x where x.declaracion_id = d1 and x.papel = 'conyuge';
  insert into public.conta_renta_dato (account_id, declaracion_id, persona_id, fuente, casilla, importe_cents, origen) values (c, d1, k, 'trabajo', '0003', 100, 'manual');
  select jsonb_agg(jsonb_build_object('id', x.id, 'papel', x.papel, 'nombre', x.nombre)) into fam from public.conta_renta_persona x where x.declaracion_id = d1 and x.papel <> 'conyuge';
  begin perform public.conta_renta_familia_guardar(d1, 'conjunta', fam); raise exception 'PRUEBA REN3 · 4: quita a quien tiene datos.'; exception when others then if sqlerrm not like '%ya tiene datos en esta renta%' then raise; end if; end;

  -- 5
  select z.id into pasop from public.conta_crm_paso z join public.conta_crm_embudo e on e.id = z.embudo_id where e.account_id = c and e.clave = 'renta' and z.clave = 'presentada';
  select z.id into paso from public.conta_crm_paso z join public.conta_crm_embudo e on e.id = z.embudo_id where e.account_id = c and e.clave = 'renta' and z.clave = 'preparar';
  begin perform public.conta_renta_mover(d1, pasop); raise exception 'PRUEBA REN3 · 5: presentada sin día.'; exception when others then if sqlerrm not like '%el día y el resultado%' then raise; end if; end;
  begin perform public.conta_renta_mover(d1, pasop, date '2025-06-01', 0); raise exception 'PRUEBA REN3 · 5: presentada antes de acabar el año.'; exception when others then if sqlerrm not like '%no vale para la renta%' then raise; end if; end;
  begin perform public.conta_renta_mover(d1, gen_random_uuid()); raise exception 'PRUEBA REN3 · 5: vale cualquier paso.'; exception when others then if sqlerrm not like '%no es del embudo%' then raise; end if; end;
  perform public.conta_renta_presentar(d1, pasop, date '2026-05-10', -41237, 'CSV inventado', 'Prueba');
  select * into r from public.conta_renta_lista(c, 2025) l where l.id = d1;
  if r.estado <> 'presentada' or r.resultado_cents <> -41237 or (r.presentada_at at time zone 'Europe/Madrid')::date <> date '2026-05-10' or r.paso_id <> pasop then raise exception 'PRUEBA REN3 · 5: %', r; end if;
  begin perform public.conta_renta_familia_guardar(d1, 'individual', '[]'); raise exception 'PRUEBA REN3 · 5: cambia una presentada.'; exception when others then if sqlerrm not like '%ya está presentada%' then raise; end if; end;
  perform public.conta_renta_mover(d1, paso);
  select * into r from public.conta_renta_lista(c, 2025) l where l.id = d1;
  if r.estado <> 'borrador' or r.resultado_cents is not null or r.presentada_at is not null or r.paso_id <> paso then raise exception 'PRUEBA REN3 · 5: al volver: %', r; end if;
  perform public.conta_renta_responsable(d2, yo);
  if (select l.responsable_id from public.conta_renta_lista(c, 2025) l where l.id = d2) <> yo then raise exception 'PRUEBA REN3 · 5: no cambia quién la lleva.'; end if;
  update public.conta_crm_registro set archivado_at = now() where id = (select x.crm_registro_id from public.conta_renta_declaracion x where x.id = d2);
  perform public.conta_renta_responsable(d2, yo);
  if (select l.registro_id from public.conta_renta_lista(c, 2025) l where l.id = d2) is null then raise exception 'PRUEBA REN3 · 5: quitada desde el CRM, no vuelve.'; end if;

  -- 6
  begin perform public.conta_renta_quitar(c, array[d1]); raise exception 'PRUEBA REN3 · 6: quita una con datos.'; exception when others then if sqlerrm not like '%ya tiene datos%' then raise; end if; end;
  select l.registro_id into k from public.conta_renta_lista(c, 2025) l where l.id = d2;
  if public.conta_renta_quitar(c, array[d2]) <> 1 then raise exception 'PRUEBA REN3 · 6: no dice cuántas quita.'; end if;
  if exists (select 1 from public.conta_renta_declaracion x where x.id = d2) or (select archivado_at from public.conta_crm_registro where id = k) is null then raise exception 'PRUEBA REN3 · 6: no se quita.'; end if;
  if (select sum(e.n) from public.conta_renta_ejercicios(c) e) <> 1 then raise exception 'PRUEBA REN3 · 6: los ejercicios no cuadran.'; end if;

  -- 7
  delete from public.conta_crm_persona_area where persona_id = pe and area = 'renta';
  select x.id into co from public.company x where x.account_id = c limit 1;
  delete from public.conta_despacho_empresa where account_id = c and (company_id = co or party_id = p2);
  insert into public.conta_despacho_empresa (account_id, origen, company_id, party_id) values (c, 'sumied', co, p2);
  j := public.conta_renta_pasar_libros(c, co, 2025, '[{"actividad_id": null, "nombre": "Actividad", "modalidad": "simplificada", "casillas": {"0171": 12345}}]');
  if not (j ->> 'creada')::boolean or (j ->> 'casillas')::int <> 1 then raise exception 'PRUEBA REN3 · 7: %', j; end if;
  if not exists (select 1 from public.conta_renta_declaracion x join public.conta_renta_persona q on q.declaracion_id = x.id and q.papel = 'declarante' where x.id = (j ->> 'declaracion_id')::uuid and x.crm_registro_id is not null) then
    raise exception 'PRUEBA REN3 · 7: la de los libros nace sin su ficha.'; end if;
  begin perform public.conta_renta_pasar_libros(aj, co, 2025, '[]'); raise exception 'PRUEBA REN3 · 7: pasa a otra cuenta.'; exception when insufficient_privilege then null; end;
  if has_function_privilege('anon', 'public.conta_renta_lista(uuid, integer)', 'execute') or has_function_privilege('authenticated', 'public._conta_renta_montar(uuid)', 'execute') then raise exception 'PRUEBA REN3 · 7: permisos de más.'; end if;
end $$;

-- 8 · La RLS, como usuario, tabla a tabla: quien no lleva Renta no ve ninguna fila; quien la lleva, sí ve las declaraciones y las personas.
set local role authenticated;
do $$
declare
  t text; n int; c constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
  tablas constant text[] := array['conta_renta_declaracion', 'conta_renta_persona', 'conta_renta_dato', 'conta_renta_dato_cambio', 'conta_renta_inmueble',
                                  'conta_renta_valor_operacion', 'conta_renta_arrastre', 'conta_renta_calculo', 'conta_renta_caso_prueba'];
begin
  perform set_config('request.jwt.claims', '{"sub":"c01a0000-0000-4000-8000-0000000000a6","role":"authenticated"}', true);
  foreach t in array tablas loop
    if not exists (select 1 from pg_policies q where q.schemaname = 'public' and q.tablename = t and q.policyname = 'renta_quien' and q.permissive = 'RESTRICTIVE' and q.cmd = 'ALL') then raise exception 'PRUEBA REN3 · 8: % sin su política.', t; end if;
    execute format('select count(*) from public.%I where account_id = $1', t) into n using c;
    if n <> 0 then raise exception 'PRUEBA REN3 · 8: sin llevar Renta se ven % filas de %.', n, t; end if;
  end loop;
  perform set_config('request.jwt.claims', '{"sub":"c01a0000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
  if (select count(*) from public.conta_renta_declaracion where account_id = c) <> 2 or not exists (select 1 from public.conta_renta_persona where account_id = c) then raise exception 'PRUEBA REN3 · 8: quien lleva Renta no ve las suyas.'; end if;
end $$;
reset role;

-- 9 · La vuelta atrás, con datos: las declaraciones y sus fichas se quedan, y los libros siguen pasando.
\i supabase/vuelta-atras/20261224T0600_e3x0ma_ren3_mesa_de_rentas.down.sql
do $$
begin
  if (select count(*) from public.conta_renta_declaracion where account_id = 'c01a0000-0000-4000-8000-00000000000a' and crm_registro_id is not null) <> 2 then raise exception 'PRUEBA REN3 · 9: la vuelta atrás se lleva rentas.'; end if;
  if exists (select 1 from pg_policies where policyname = 'renta_quien') or to_regprocedure('public.conta_renta_lista(uuid,integer)') is not null or to_regprocedure('public.conta_renta_pasar_libros(uuid,uuid,integer,jsonb)') is null then raise exception 'PRUEBA REN3 · 9: la vuelta atrás no deja lo de antes.'; end if;
  raise notice 'PRUEBA REN3: todo bien.';
end $$;
rollback;
