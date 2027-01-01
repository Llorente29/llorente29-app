-- supabase/staging/sql/20270101_hoy_cartera_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de 20270101T2000_wno3xh_hoy_cartera, que el ensayo pone delante en la misma sesión. Todo en
-- ROLLBACK y con datos inventados. Cuenta A de la semilla C01 (administradora a1, empleadas a6 y a7) y la B (b1).
-- Nombra lo que añade: public.conta_crm_pendientes_cartera(uuid).
--   1. Un mensaje sin responsable de un cliente con general es del general; una tarea, del de su área y, si no, del general.
--   2. Lo que ya tiene responsable (propio o de la ficha), lo cerrado, lo hecho y lo que no tiene cliente, no sale.
--   3. Una empleada ve lo que su acceso deja ver; otra cuenta, nada de esta.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA HOY cartera: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_pendientes_cartera(uuid)') is null then raise exception 'PRUEBA HOY cartera · 0: falta la 20270101T2000 delante.'; end if;
end $$;
set local statement_timeout = '60s';
create temporary table hc (k text primary key, ref uuid) on commit drop;
grant all on hc to authenticated, anon;

set local session_replication_role = replica;  -- sin colas ni avisos: se escribe lo justo
do $$
declare
  a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
  a6 constant uuid := 'c01a0000-0000-4000-8000-0000000000a6'; a7 constant uuid := 'c01a0000-0000-4000-8000-0000000000a7';
  p uuid; o uuid; ficha uuid; con_resp uuid; v uuid;
begin
  insert into public.party (account_id, name, tax_id, source) values (a, 'Cliente Inventado Cartera SL', public.party_nif('B00000012'), 'manual') returning id into p;
  insert into public.conta_crm_objeto (account_id, clave, nombre, nombre_plural) values (a, 'hoyc_cliente', 'Cliente HOYC', 'Clientes HOYC') returning id into o;
  insert into public.conta_crm_cliente_responsable (account_id, party_id, area, user_id, estado, origen) values
    (a, p, 'general', a7, 'vigente', 'sumied'), (a, p, 'fiscal', a6, 'vigente', 'sumied');
  insert into public.conta_crm_registro (account_id, objeto_id, titulo, party_id) values (a, o, 'Ficha sin responsable', p) returning id into ficha;
  insert into public.conta_crm_registro (account_id, objeto_id, titulo, party_id, responsable_id) values (a, o, 'Ficha con responsable', p, a6) returning id into con_resp;

  insert into public.conta_crm_canal_conversacion (account_id, canal, contacto, estado, registro_id) values (a, 'correo', 'm1@ejemplo.test', 'sin_contestar', ficha) returning id into v;
  insert into hc values ('m1', v);
  insert into public.conta_crm_canal_conversacion (account_id, canal, contacto, estado, registro_id) values (a, 'correo', 'm2@ejemplo.test', 'sin_contestar', con_resp) returning id into v;
  insert into hc values ('no_ficha_con_resp', v);
  insert into public.conta_crm_canal_conversacion (account_id, canal, contacto, estado, registro_id, responsable) values (a, 'correo', 'm3@ejemplo.test', 'sin_contestar', ficha, a6) returning id into v;
  insert into hc values ('no_conv_con_resp', v);
  insert into public.conta_crm_canal_conversacion (account_id, canal, contacto, estado, registro_id) values (a, 'correo', 'm4@ejemplo.test', 'cerrada', ficha) returning id into v;
  insert into hc values ('no_cerrada', v);
  insert into public.conta_crm_canal_conversacion (account_id, canal, contacto, estado, cliente_party_id) values (a, 'correo', 'm6@ejemplo.test', 'sin_contestar', p) returning id into v;
  insert into hc values ('m2', v);
  insert into public.conta_crm_tarea (account_id, titulo, conversacion_id) values (a, 'De su correo', v) returning id into v;
  insert into hc values ('t3', v);
  insert into public.conta_crm_canal_conversacion (account_id, canal, contacto, estado) values (a, 'correo', 'm5@ejemplo.test', 'sin_contestar') returning id into v;
  insert into hc values ('no_sin_ficha', v);

  insert into public.conta_crm_tarea (account_id, titulo, party_id) values (a, 'Tarea del general', p) returning id into v;
  insert into hc values ('t1', v);
  insert into public.conta_crm_tarea (account_id, titulo, registro_id, area) values (a, 'Tarea fiscal, por su ficha', ficha, 'fiscal') returning id into v;
  insert into hc values ('t2', v);
  insert into public.conta_crm_tarea (account_id, titulo, party_id, responsable_id) values (a, 'Con responsable', p, a6) returning id into v;
  insert into hc values ('no_t_resp', v);
  insert into public.conta_crm_tarea (account_id, titulo, party_id, estado) values (a, 'Hecha', p, 'hecha') returning id into v;
  insert into hc values ('no_t_hecha', v);
  insert into public.conta_crm_tarea (account_id, titulo) values (a, 'Sin cliente') returning id into v;
  insert into hc values ('no_t_sin', v);
end $$;
set local session_replication_role = origin;

create function pg_temp.mirar(p_quien text) returns text language sql as $$
  select coalesce(string_agg(h.k || '=' || right(x.user_id::text, 2), ' ' order by h.k), '')
    from public.conta_crm_pendientes_cartera('c01a0000-0000-4000-8000-00000000000a') x join hc h on h.ref = x.id
$$;

select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ declare s text := pg_temp.mirar('a1'); begin
  if s is distinct from 'm1=a7 m2=a7 t1=a7 t2=a6 t3=a7' then raise exception 'PRUEBA HOY cartera · 1 y 2: esperaba «m1=a7 m2=a7 t1=a7 t2=a6 t3=a7» y sale «%».', s; end if;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a7', 'role', 'authenticated')::text, true);
do $$ declare s text := pg_temp.mirar('a7'); begin
  if s is distinct from 'm1=a7 m2=a7 t1=a7 t2=a6 t3=a7' then raise exception 'PRUEBA HOY cartera · 3: a la empleada le sale «%».', s; end if;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
do $$ declare s text := pg_temp.mirar('b1'); begin
  if s <> '' then raise exception 'PRUEBA HOY cartera · 3: otra cuenta ve «%».', s; end if;
end $$;
reset role;
do $$ begin
  if has_function_privilege('anon', 'public.conta_crm_pendientes_cartera(uuid)', 'execute') then raise exception 'PRUEBA HOY cartera · 3: anon puede ejecutarla.'; end if;
end $$;
rollback;
