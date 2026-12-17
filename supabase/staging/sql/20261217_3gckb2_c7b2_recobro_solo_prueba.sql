-- supabase/staging/sql/20261217_3gckb2_c7b2_recobro_solo_prueba.sql
--
-- SOLO STAGING. Prueba del C7b2 (20261217T1330_3gckb2_c7b2_recobro_solo), en la cuenta A de pruebas, con clientes inventados (T11), y ROLLBACK.
--   1. La 1330, dos veces.
--   2. El aviso 1 solo: apagado = lo manda una persona; encendido = sale solo si el recibo se devolvió desde la fecha; antes de la fecha, no;
--      el 2.º lo deja salir aunque el 1.º fuera de Sumied; si el 1.º lo mandó otro sin nombre de persona, no.
--   3. La tarea del devuelto llega también al responsable del cliente (colaborador + aviso).
--   4. «Factura pendiente»: marca, «tarde» tras un día hábil, un solo aviso; con la nota facturada, la marca se quita.
--   5. La vuelta atrás y otra vez la 1330.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA C7b2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
set local lock_timeout = '120s';
create temp table _g (clave text primary key, v text) on commit drop;

-- 1 · La 1330, dos veces (sobre la 0920 del C7a, que staging aún puede no tener).
\i supabase/migrations/20261217T0920_02yr8f_c7a_embudo_cobros.sql
\i supabase/migrations/20261217T1330_3gckb2_c7b2_recobro_solo.sql
\i supabase/migrations/20261217T1330_3gckb2_c7b2_recobro_solo.sql
do $$ begin
  if to_regprocedure('public.conta_recobro_primer_aviso_solo(uuid,boolean)') is null
     or not exists (select 1 from information_schema.columns where table_name = 'conta_recobro_ajuste' and column_name = 'primer_aviso_desde') then
    raise exception 'C7b2 · 1: falta la columna o la función.';
  end if;
  -- conta_recobro_auto_estado (la lee la pantalla con sesión de administrador) ahora dice desde cuándo sale solo el aviso 1.
  if pg_get_functiondef('public.conta_recobro_auto_estado(uuid)'::regprocedure) not like '%primer_aviso_desde%' then raise exception 'C7b2 · 1: conta_recobro_auto_estado no dice primer_aviso_desde.'; end if;
  raise notice 'C7b2 · 1: la 1330 carga dos veces. OK';
end $$;

-- Un cliente con correo, un recibo del mes devuelto hoy y una nota devuelta.
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid; v_p uuid := gen_random_uuid(); v_c uuid; v_obj uuid; v_hoy date := (now() at time zone 'Europe/Madrid')::date;
begin
  select c.id into v_e from public.company c where c.account_id = v_acc order by c.created_at limit 1;
  insert into public.party (id, account_id, name) values (v_p, v_acc, 'Cliente Inventado C7b Uno');
  insert into public.customer_fiscal (party_id, account_id, legal_name, email) values (v_p, v_acc, 'Cliente Inventado C7b Uno', 'cliente-inventado@ejemplo.invalid');
  insert into public.conta_recobro_ajuste (company_id, account_id, avisos_solos, reclamar_solo) values (v_e, v_acc, true, true)
  on conflict (company_id) do update set avisos_solos = true, reclamar_solo = true, primer_aviso_desde = null;
  insert into public.conta_recibo_control (account_id, company_id, party_id, mes, estado, devuelto_cent, devuelto_el)
  values (v_acc, v_e, v_p, '2027-01', 'devuelto', 5300, v_hoy) returning id into v_c;
  insert into _g values ('e', v_e::text), ('p', v_p::text), ('c', v_c::text);
end $$;

-- 2 · El aviso 1 solo.
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid := (select v::uuid from _g where clave = 'e'); v_c uuid := (select v::uuid from _g where clave = 'c');
  v_hoy date := (now() at time zone 'Europe/Madrid')::date; m text; v_a uuid; v_o uuid;
begin
  m := public._conta_recobro_auto_motivo(v_c);
  if m is distinct from 'El primer aviso lo manda una persona.' then raise exception 'C7b2 · 2: apagado y dice: %.', m; end if;
  if exists (select 1 from public._conta_recobro_auto_pendientes() p where p.recibo_id = v_c) then raise exception 'C7b2 · 2: apagado y sale en la lista.'; end if;
  -- Encendido desde hoy: sale.
  update public.conta_recobro_ajuste set primer_aviso_desde = v_hoy where company_id = v_e;
  m := public._conta_recobro_auto_motivo(v_c);
  if m is not null then raise exception 'C7b2 · 2: encendido y el motivo es: %.', m; end if;
  if not exists (select 1 from public._conta_recobro_auto_pendientes() p where p.recibo_id = v_c and p.n = 1 and p.motivo is null) then
    raise exception 'C7b2 · 2: encendido y no sale como aviso 1.';
  end if;
  -- Devuelto antes de encender: no.
  update public.conta_recobro_ajuste set primer_aviso_desde = v_hoy + 1 where company_id = v_e;
  m := public._conta_recobro_auto_motivo(v_c);
  if m is null or m not like 'Se devolvió el %' then raise exception 'C7b2 · 2: devuelto antes de la fecha y dice: %.', m; end if;
  if exists (select 1 from public._conta_recobro_auto_pendientes() p where p.recibo_id = v_c) then raise exception 'C7b2 · 2: antes de la fecha y sale en la lista.'; end if;
  update public.conta_recobro_ajuste set primer_aviso_desde = v_hoy where company_id = v_e;
  -- Un pago del cliente por GoCardless desde el día de la devolución: lo mira una persona.
  update public.conta_recibo_control set cobrado_cent = 100, cobrado_el = v_hoy where id = v_c;
  m := public._conta_recobro_auto_motivo(v_c);
  if m is null or m not like 'GoCardless le ha cobrado algo%' then raise exception 'C7b2 · 2: con un cobro dice: %.', m; end if;
  update public.conta_recibo_control set cobrado_cent = 0, cobrado_el = null where id = v_c;
  -- Otro recibo del mismo cliente con un aviso de hace un día: el aviso 1 de éste no sale solo.
  update public.conta_recibo_control set devuelto_el = null where id = v_c;
  m := public._conta_recobro_auto_motivo(v_c);
  if m is null or m not like 'Se devolvió el sin fecha%' then raise exception 'C7b2 · 2: sin fecha de devolución dice: %.', m; end if;
  update public.conta_recibo_control set devuelto_el = v_hoy where id = v_c;
  insert into public.conta_recibo_control (account_id, company_id, party_id, mes, estado, devuelto_cent, devuelto_el)
  values (v_acc, v_e, (select party_id from public.conta_recibo_control where id = v_c), '2026-12', 'devuelto', 1000, v_hoy - 5) returning id into v_o;
  insert into public.conta_recobro_aviso (account_id, company_id, recibo_id, n, de, para, a_mano, quien_nombre, estado, creado_at)
  values (v_acc, v_e, v_o, 1, 3, 'cliente-inventado@ejemplo.invalid', true, 'Persona Prueba A', 'enviado', now() - interval '1 day');
  m := public._conta_recobro_auto_motivo(v_c);
  if m is distinct from 'Este cliente ya tiene otro recobro con un aviso reciente: lo manda una persona.' then raise exception 'C7b2 · 2: con otro recobro vivo dice: %.', m; end if;
  delete from public.conta_recobro_aviso where recibo_id = v_o;
  delete from public.conta_recibo_control where id = v_o;
  -- El aviso 1 lo manda Sumied; el 2.º con su calendario (devuelto hace 10 días, aviso 1 hace 4).
  update public.conta_recibo_control set devuelto_el = v_hoy - 10 where id = v_c;
  insert into public.conta_recobro_aviso (account_id, company_id, recibo_id, n, de, para, a_mano, quien_id, quien_nombre, estado, creado_at)
  values (v_acc, v_e, v_c, 1, 3, 'cliente-inventado@ejemplo.invalid', false, null, 'Sumied · aviso automático', 'enviado', now() - interval '4 days') returning id into v_a;
  m := public._conta_recobro_auto_motivo(v_c);
  if m is not null then raise exception 'C7b2 · 2: el 2.º tras un 1.º automático dice: %.', m; end if;
  if not exists (select 1 from public._conta_recobro_auto_pendientes() p where p.recibo_id = v_c and p.n = 2 and p.motivo is null) then raise exception 'C7b2 · 2: el 2.º no sale.'; end if;
  -- Apagado el primer aviso solo: un 1.º sin persona vuelve a pararlo.
  update public.conta_recobro_ajuste set primer_aviso_desde = null where company_id = v_e;
  m := public._conta_recobro_auto_motivo(v_c);
  if m is distinct from 'El primer aviso no lo mandó una persona.' then raise exception 'C7b2 · 2: apagado con 1.º automático dice: %.', m; end if;
  -- Un 1.º de un nombre cualquiera sin persona tampoco vale.
  update public.conta_recobro_ajuste set primer_aviso_desde = v_hoy where company_id = v_e;
  update public.conta_recobro_aviso set quien_nombre = 'Otro proceso' where id = v_a;
  m := public._conta_recobro_auto_motivo(v_c);
  if m is distinct from 'El primer aviso no lo mandó una persona.' then raise exception 'C7b2 · 2: 1.º ajeno dice: %.', m; end if;
  delete from public.conta_recobro_aviso where id = v_a;
  update public.conta_recibo_control set devuelto_el = v_hoy where id = v_c;
  raise notice 'C7b2 · 2: aviso 1 solo (apagado, encendido, antes de la fecha, con cobro, 2.º y 1.º ajeno). OK';
end $$;

-- Las funciones nuevas de la tarjeta.
create or replace function pg_temp.dato(p_recibo uuid, p_clave text) returns text language sql as $$
  select datos ->> p_clave from public.conta_crm_registro where externo_crm = 'sumied_cobros' and datos ->> 'recibo_id' = p_recibo::text
$$;

-- 3 · La tarea llega también al responsable del cliente.
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid := (select v::uuid from _g where clave = 'e'); v_p uuid := (select v::uuid from _g where clave = 'p');
  u_cobros constant uuid := 'c01a0000-0000-4000-8000-0000000000a1'; u_resp constant uuid := 'c01a0000-0000-4000-8000-0000000000a6'; v_obj uuid; v_r uuid; v_t uuid;
begin
  insert into public.conta_crm_cobro_ajuste (company_id, account_id, encendido, tarea_para, tarea_dias) values (v_e, v_acc, true, u_cobros, 2)
  on conflict (company_id) do update set encendido = true, tarea_para = u_cobros;
  v_obj := public._conta_crm_cobros_preparar(v_acc);
  select objeto_id into v_obj from public.conta_crm_embudo where id = v_obj;
  -- La ficha del cliente en el CRM, con su responsable.
  insert into public.conta_crm_registro (account_id, objeto_id, titulo, responsable_id, party_id) values (v_acc, v_obj, 'Ficha Inventada C7b Uno', u_resp, v_p);
  if public._conta_crm_cobro_responsable(v_acc, v_p) is distinct from u_resp then raise exception 'C7b2 · 3: no encuentra al responsable.'; end if;
  insert into public.conta_recibo (account_id, company_id, party_id, mes, clave, lineas, total_cent, factura, cobrar_cent, decision, estado, entorno, mandato_gc_id, cargo_el, numero, emitida_at, emitida_por_name)
  values (v_acc, v_e, v_p, '2027-01', 'recibo:' || v_e || ':' || v_p || ':2027-01', '[]'::jsonb, 5300, '{}'::jsonb, 5300, 'aprobado', 'preparado', 'real', 'MD0000C7B1', date '2027-01-04', 'NC-2027-00081', now(), 'Persona Prueba A')
  returning id into v_r;
  insert into _g values ('r1', v_r::text);
  update public.conta_recibo set estado = 'enviado', gc_cobro_id = 'PM0000C7B1', gc_estado = 'pending_submission' where id = v_r;
  update public.conta_recibo set estado = 'devuelto', gc_estado = 'failed', motivo_devolucion = 'Sin fondos' where id = v_r;
  perform public._conta_cobro_evento(v_r, 'devuelto', 'Devuelto por el banco.', '{}'::jsonb, 'GoCardless');
  select t.id into v_t from public.conta_crm_tarea t join public.conta_crm_registro r on r.id = t.registro_id where r.datos ->> 'recibo_id' = v_r::text and t.padre_id is null;
  if v_t is null then raise exception 'C7b2 · 3: no hay tarea del devuelto.'; end if;
  if (select responsable_id from public.conta_crm_tarea where id = v_t) is distinct from u_cobros then raise exception 'C7b2 · 3: la tarea ya no es de quien lleva Cobros.'; end if;
  if not exists (select 1 from public.conta_crm_tarea_persona p where p.tarea_id = v_t and p.user_id = u_resp and p.papel = 'colaborador') then raise exception 'C7b2 · 3: el responsable no es colaborador.'; end if;
  if not exists (select 1 from public.conta_crm_aviso a where a.user_id = u_resp and a.objeto_id = v_t) then raise exception 'C7b2 · 3: el responsable no tiene su aviso.'; end if;
  -- Otra vez el mismo evento: ni otra tarea ni otro aviso.
  perform public._conta_cobro_evento(v_r, 'devuelto', 'Devuelto por el banco.', '{}'::jsonb, 'GoCardless');
  if (select count(*) from public.conta_crm_aviso a where a.user_id = u_resp and a.objeto_id = v_t) <> 1 then raise exception 'C7b2 · 3: el aviso se repite.'; end if;
  raise notice 'C7b2 · 3: la tarea del devuelto llega al responsable del cliente, una vez. OK';
end $$;

-- 4 · «Factura pendiente».
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid := (select v::uuid from _g where clave = 'e'); v_p uuid := (select v::uuid from _g where clave = 'p');
  u_cobros constant uuid := 'c01a0000-0000-4000-8000-0000000000a1'; u_resp constant uuid := 'c01a0000-0000-4000-8000-0000000000a6'; v_r uuid; v_n int;
  v_hoy date := (now() at time zone 'Europe/Madrid')::date;
begin
  insert into public.conta_recibo (account_id, company_id, party_id, mes, clave, lineas, total_cent, factura, cobrar_cent, decision, estado, entorno, mandato_gc_id, cargo_el, numero, emitida_at, emitida_por_name)
  values (v_acc, v_e, v_p, '2027-02', 'recibo:' || v_e || ':' || v_p || ':2027-02', '[]'::jsonb, 5300, '{}'::jsonb, 5300, 'aprobado', 'preparado', 'real', 'MD0000C7B1', date '2027-02-04', 'NC-2027-00082', now(), 'Persona Prueba A')
  returning id into v_r;
  update public.conta_recibo set estado = 'cobrado', gc_estado = 'confirmed', cobrado_visto_at = now() where id = v_r;
  if pg_temp.dato(v_r, 'factura_pendiente') is distinct from 'true' then raise exception 'C7b2 · 4: cobrada sin factura y sin marca.'; end if;
  if pg_temp.dato(v_r, 'factura_tarde') is distinct from 'false' then raise exception 'C7b2 · 4: recién cobrada y ya es tarde.'; end if;
  if pg_temp.dato(v_r, 'factura_debia_salir')::date < v_hoy + 1 then raise exception 'C7b2 · 4: debía salir antes de mañana.'; end if;
  -- Vista cobrada hace 5 días (3 hábiles seguro): tarde.
  update public.conta_recibo set cobrado_visto_at = now() - interval '7 days' where id = v_r;
  perform public._conta_crm_cobro_sincronizar(v_r);
  if pg_temp.dato(v_r, 'factura_tarde') is distinct from 'true' then raise exception 'C7b2 · 4: cobrada hace 7 días y no es tarde.'; end if;
  select public._conta_crm_cobro_factura_vigilar() into v_n;
  if v_n <> 1 then raise exception 'C7b2 · 4: el reloj avisa de % notas (1).', v_n; end if;
  if (select count(*) from public.conta_crm_aviso a where a.texto like 'Factura pendiente: NC-2027-00082%' and a.user_id in (u_cobros, u_resp)) <> 2 then raise exception 'C7b2 · 4: los avisos no son 2 (Cobros y responsable).'; end if;
  select public._conta_crm_cobro_factura_vigilar() into v_n;
  if v_n <> 0 then raise exception 'C7b2 · 4: el segundo pase avisa otra vez.'; end if;
  -- Facturada: la marca se quita.
  update public.conta_recibo set estado = 'facturado' where id = v_r;
  if pg_temp.dato(v_r, 'factura_pendiente') is distinct from 'false' or pg_temp.dato(v_r, 'factura_tarde') is distinct from 'false' then raise exception 'C7b2 · 4: facturada y sigue la marca.'; end if;
  raise notice 'C7b2 · 4: factura pendiente: marca, tarde, un aviso a dos personas, y se quita al facturar. OK';
end $$;

-- 5 · La vuelta atrás y otra vez la 1330.
\i supabase/vuelta-atras/20261217T1330_3gckb2_c7b2_recobro_solo.down.sql
do $$ begin
  if to_regprocedure('public._conta_crm_cobro_marca(uuid)') is not null or exists (select 1 from information_schema.columns where table_name = 'conta_recobro_ajuste' and column_name = 'primer_aviso_desde') then
    raise exception 'C7b2 · 5: la vuelta atrás deja cosas.';
  end if;
  if pg_get_functiondef('public._conta_recobro_auto_motivo(uuid)'::regprocedure) like '%primer_aviso_desde%' then raise exception 'C7b2 · 5: el motivo no vuelve a como estaba.'; end if;
  raise notice 'C7b2 · 5: la vuelta atrás deja la base como estaba. OK';
end $$;
\i supabase/migrations/20261217T1330_3gckb2_c7b2_recobro_solo.sql
rollback;
