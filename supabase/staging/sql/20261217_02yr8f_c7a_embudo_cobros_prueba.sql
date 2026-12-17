-- supabase/staging/sql/20261217_02yr8f_c7a_embudo_cobros_prueba.sql
--
-- SOLO STAGING. Prueba del C7a (20261217T0920_02yr8f_c7a_embudo_cobros), en la cuenta A de pruebas, con clientes y notas
-- inventados (T11), y ROLLBACK: staging no cambia.
--   1. La 0920, dos veces.
--   2. Apagado (de serie): una nota no crea tarjeta ni objeto.
--   3. Encendido: la nota emitida entra en «Por cargar»; el objeto «Cobro», su embudo y sus 10 pasos nacen una vez.
--   4. Cargo en GoCardless → «Cargado». Devuelto → «Devuelto» y una tarea con 3 pasos, sin asignar y con vencimiento.
--   5. Aviso 1 enviado al cliente → «Aviso 1»; suspensión → «Suspendido»; levantada → «Aviso 1» otra vez.
--   6. Vuelta a pasar → «Vuelto a pasar» (la tarea sigue abierta). Cobrada → «Cerrado» y las 4 tareas hechas.
--   7. A mano: mover la tarjeta, no; cambiar quién la lleva, sí. Una nota que se cobra a la primera → «Cobrado»; una
--      anulada → «Anulada». Un recibo sin número no entra.
--   8. Si el CRM falla, el cobro sigue (la nota cambia igual).
--   9. La vuelta atrás (fuera todo lo del C7a; las notas, intactas) y otra vez la 0920.
-- sin usuario: los disparadores los lanza el cobro (servidor o una persona); el ajuste se escribe aquí directamente porque
-- conta_crm_cobro_ajuste_guardar pide un administrador con sesión (se prueba que sin sesión no deja).
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA C7a: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
set local lock_timeout = '120s';

create temp table _g (clave text primary key, v text) on commit drop;

-- 1 · La 0920, dos veces.
\i supabase/migrations/20261217T0920_02yr8f_c7a_embudo_cobros.sql
\i supabase/migrations/20261217T0920_02yr8f_c7a_embudo_cobros.sql
do $$ begin
  if (select count(*) from pg_trigger where tgname in ('conta_recibo_crm_cobros', 'conta_recibo_evento_crm_cobros', 'conta_recobro_aviso_crm_cobros',
                                                       'conta_cliente_suspension_crm_cobros', 'conta_crm_registro_cobros_guarda')) <> 5 then
    raise exception 'C7a · 1: faltan disparadores.';
  end if;
  raise notice 'C7a · 1: la 0920 carga dos veces. OK';
end $$;

-- Lo que se mira en cada paso.
create or replace function pg_temp.paso(p_recibo uuid) returns text language sql as $$
  select p.clave from public.conta_crm_registro r join public.conta_crm_paso p on p.id = r.paso_id
   where r.externo_crm = 'sumied_cobros' and r.datos ->> 'recibo_id' = p_recibo::text
$$;
create or replace function pg_temp.tareas(p_recibo uuid, p_estado text) returns int language sql as $$
  select count(*)::int from public.conta_crm_tarea t join public.conta_crm_registro r on r.id = t.registro_id
   where r.datos ->> 'recibo_id' = p_recibo::text and 'cobro_devuelto' = any (t.etiquetas)
     and coalesce(t.estado, 'pendiente') = p_estado
$$;

-- 2 · Apagado: nada.
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid; v_p1 uuid := gen_random_uuid(); v_p2 uuid := gen_random_uuid();
  v_p3 uuid := gen_random_uuid(); v_r uuid;
begin
  select c.id into v_e from public.company c where c.account_id = v_acc order by c.created_at limit 1;
  if v_e is null then raise exception 'PRUEBA C7a: la cuenta A no tiene empresa.'; end if;
  delete from public.conta_crm_cobro_ajuste where company_id = v_e;
  insert into _g values ('empresa', v_e::text), ('p1', v_p1::text), ('p2', v_p2::text), ('p3', v_p3::text);
  insert into public.party (id, account_id, name) values (v_p1, v_acc, 'Cliente Inventado C7 Uno'), (v_p2, v_acc, 'Cliente Inventado C7 Dos'),
                                                         (v_p3, v_acc, 'Cliente Inventado C7 Tres');
  insert into public.conta_recibo (account_id, company_id, party_id, mes, clave, lineas, total_cent, factura, cobrar_cent, decision, estado, entorno,
    mandato_gc_id, cargo_el, numero, emitida_at, emitida_por_name)
  values (v_acc, v_e, v_p1, '2027-01', 'recibo:' || v_e || ':' || v_p1 || ':2027-01', '[]'::jsonb, 5300, '{}'::jsonb, 5300, 'aprobado', 'preparado', 'real',
          'MD0000C71', date '2027-01-04', 'NC-2027-00071', now(), 'Persona Prueba A'),
         (v_acc, v_e, v_p2, '2027-01', 'recibo:' || v_e || ':' || v_p2 || ':2027-01', '[]'::jsonb, 12100, '{}'::jsonb, 12100, 'aprobado', 'preparado', 'real',
          'MD0000C72', date '2027-01-05', 'NC-2027-00072', now(), 'Persona Prueba A'),
         (v_acc, v_e, v_p3, '2027-01', 'recibo:' || v_e || ':' || v_p3 || ':2027-01', '[]'::jsonb, 2000, '{}'::jsonb, 2000, 'aprobado', 'preparado', 'real',
          'MD0000C73', date '2027-01-06', null, null, null);
  insert into _g select 'r' || substr(numero, 13, 1), id::text from public.conta_recibo where company_id = v_e and numero in ('NC-2027-00071', 'NC-2027-00072');
  insert into _g select 'r3', id::text from public.conta_recibo where company_id = v_e and party_id = v_p3;
  update public.conta_recibo set gc_estado = 'pending_submission' where id = (select v::uuid from _g where clave = 'r1');
  if exists (select 1 from public.conta_crm_registro where externo_crm = 'sumied_cobros' and account_id = v_acc) then
    raise exception 'C7a · 2: apagado y ha creado tarjetas.';
  end if;
  begin
    perform public.conta_crm_cobro_ajuste_guardar(v_e, '{"encendido": true}');
    raise exception 'C7a · 2: sin sesión ha dejado encender.';
  exception when sqlstate 'P0002' or sqlstate '42501' then null;
  end;
  raise notice 'C7a · 2: apagado, nada; sin sesión no se enciende. OK';
end $$;

-- 3 · Encendido: «Por cargar».
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid := (select v::uuid from _g where clave = 'empresa');
  v_r1 uuid := (select v::uuid from _g where clave = 'r1'); v_r2 uuid := (select v::uuid from _g where clave = 'r2'); v_r3 uuid := (select v::uuid from _g where clave = 'r3');
  v uuid;
begin
  insert into public.conta_crm_cobro_ajuste (company_id, account_id, encendido, tarea_dias) values (v_e, v_acc, true, 2);
  -- Lo que hace «guardar» al encender: traer las notas que ya hay.
  for v in select id from public.conta_recibo where company_id = v_e and numero is not null loop perform public._conta_crm_cobro_sincronizar(v); end loop;
  perform public._conta_crm_cobro_sincronizar(v_r3);
  if pg_temp.paso(v_r1) is distinct from 'por_cargar' or pg_temp.paso(v_r2) is distinct from 'por_cargar' then
    raise exception 'C7a · 3: las notas están en % y %.', pg_temp.paso(v_r1), pg_temp.paso(v_r2);
  end if;
  if pg_temp.paso(v_r3) is not null then raise exception 'C7a · 3: un recibo sin número ha entrado.'; end if;
  if (select count(*) from public.conta_crm_objeto where account_id = v_acc and clave = 'cobro') <> 1
     or (select count(*) from public.conta_crm_paso p join public.conta_crm_embudo e on e.id = p.embudo_id join public.conta_crm_objeto o on o.id = e.objeto_id
          where o.account_id = v_acc and o.clave = 'cobro') <> 10 then
    raise exception 'C7a · 3: el objeto, el embudo o los pasos no están una vez.';
  end if;
  if (select titulo from public.conta_crm_registro where datos ->> 'recibo_id' = v_r1::text) <> 'NC-2027-00071 · Cliente Inventado C7 Uno'
     or (select importe from public.conta_crm_registro where datos ->> 'recibo_id' = v_r1::text) <> 53.00 then
    raise exception 'C7a · 3: título o importe mal.';
  end if;
  raise notice 'C7a · 3: encendido: las notas en «Por cargar», el recibo sin número fuera, objeto y 10 pasos una vez. OK';
end $$;

-- 4 · Cargado y devuelto (con su tarea).
do $$
declare v_r1 uuid := (select v::uuid from _g where clave = 'r1'); v_t public.conta_crm_tarea;
begin
  update public.conta_recibo set estado = 'enviado', gc_cobro_id = 'PM0000C71', gc_estado = 'pending_submission' where id = v_r1;
  if pg_temp.paso(v_r1) is distinct from 'cargado' then raise exception 'C7a · 4: tras el cargo está en %.', pg_temp.paso(v_r1); end if;
  update public.conta_recibo set estado = 'devuelto', gc_estado = 'failed', motivo_devolucion = 'Sin fondos' where id = v_r1;
  perform public._conta_cobro_evento(v_r1, 'devuelto', 'Devuelto por el banco.', '{}'::jsonb, 'GoCardless');
  if not exists (select 1 from public.conta_recibo_evento e where e.recibo_id = v_r1 and e.tipo = 'devuelto') then raise exception 'C7a · 4: falta el evento del devuelto.'; end if;
  if pg_temp.paso(v_r1) is distinct from 'devuelto' then raise exception 'C7a · 4: tras devolverse está en %.', pg_temp.paso(v_r1); end if;
  if pg_temp.tareas(v_r1, 'pendiente') <> 4 then raise exception 'C7a · 4: hay % tareas pendientes (1 + 3 pasos).', pg_temp.tareas(v_r1, 'pendiente'); end if;
  select t.* into v_t from public.conta_crm_tarea t join public.conta_crm_registro r on r.id = t.registro_id
   where r.datos ->> 'recibo_id' = v_r1::text and t.padre_id is null;
  if v_t.titulo <> 'Devuelto NC-2027-00071 · Cliente Inventado C7 Uno · 53,00 €' or v_t.vence_at is null or v_t.vence_at < now()
     or v_t.responsable_id is not null or v_t.party_id is null then
    raise exception 'C7a · 4: la tarea no es la que toca: % · %.', v_t.titulo, v_t.vence_at;
  end if;
  -- Otra vez el mismo evento: no hay otra tarea.
  perform public._conta_cobro_evento(v_r1, 'devuelto', 'Devuelto por el banco.', '{}'::jsonb, 'GoCardless');
  if pg_temp.tareas(v_r1, 'pendiente') <> 4 then raise exception 'C7a · 4: el segundo aviso de devuelto ha creado otra tarea.'; end if;
  raise notice 'C7a · 4: «Cargado», «Devuelto» y una tarea con 3 pasos, una sola vez. OK';
end $$;

-- 5 · Aviso 1, suspensión y levantada.
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid := (select v::uuid from _g where clave = 'empresa');
  v_p1 uuid := (select v::uuid from _g where clave = 'p1'); v_r1 uuid := (select v::uuid from _g where clave = 'r1'); v_c uuid; v_s uuid;
begin
  insert into public.conta_recibo_control (account_id, company_id, party_id, mes, estado) values (v_acc, v_e, v_p1, '2027-01', 'devuelto') returning id into v_c;
  insert into public.conta_recobro_aviso (account_id, company_id, recibo_id, n, de, para, estado)
  values (v_acc, v_e, v_c, 1, 3, 'cliente-inventado@ejemplo.invalid', 'enviando');
  if pg_temp.paso(v_r1) is distinct from 'devuelto' then raise exception 'C7a · 5: un aviso sin enviar lo ha movido.'; end if;
  update public.conta_recobro_aviso set estado = 'enviado' where recibo_id = v_c;
  if pg_temp.paso(v_r1) is distinct from 'aviso_1' then raise exception 'C7a · 5: tras el aviso 1 está en %.', pg_temp.paso(v_r1); end if;
  insert into public.conta_cliente_suspension (account_id, company_id, party_id, recibo_id, deuda_cent, quien_nombre)
  values (v_acc, v_e, v_p1, v_c, 5300, 'Persona Prueba A') returning id into v_s;
  if pg_temp.paso(v_r1) is distinct from 'suspendido' then raise exception 'C7a · 5: suspendido está en %.', pg_temp.paso(v_r1); end if;
  update public.conta_cliente_suspension set levantada_at = now(), levantada_como = 'a_mano', levantada_motivo = 'Prueba C7a' where id = v_s;
  if pg_temp.paso(v_r1) is distinct from 'aviso_1' then raise exception 'C7a · 5: levantada está en %.', pg_temp.paso(v_r1); end if;
  if pg_temp.tareas(v_r1, 'pendiente') + pg_temp.tareas(v_r1, 'esperando') <> 4 then raise exception 'C7a · 5: las tareas abiertas no son 4.'; end if;
  raise notice 'C7a · 5: «Aviso 1», «Suspendido» y de vuelta a «Aviso 1» al levantarla; sin tareas nuevas. OK';
end $$;

-- 6 · Vuelta a pasar y cobrada.
do $$
declare v_r1 uuid := (select v::uuid from _g where clave = 'r1');
begin
  update public.conta_recibo set estado = 'enviado', gc_estado = 'pending_submission' where id = v_r1;
  perform public._conta_cobro_evento(v_r1, 'pasado_de_nuevo', 'Pasado de nuevo en GoCardless.', '{}'::jsonb, 'Persona Prueba A');
  if pg_temp.paso(v_r1) is distinct from 'vuelto_a_pasar' then raise exception 'C7a · 6: vuelto a pasar está en %.', pg_temp.paso(v_r1); end if;
  if pg_temp.tareas(v_r1, 'hecha') <> 0 then raise exception 'C7a · 6: al volver a pasar se han cerrado tareas.'; end if;
  update public.conta_recibo set estado = 'cobrado', gc_estado = 'confirmed' where id = v_r1;
  if pg_temp.paso(v_r1) is distinct from 'cerrado' then raise exception 'C7a · 6: cobrada tras devolverse está en %.', pg_temp.paso(v_r1); end if;
  if pg_temp.tareas(v_r1, 'hecha') <> 4 then raise exception 'C7a · 6: hay % tareas hechas (4).', pg_temp.tareas(v_r1, 'hecha'); end if;
  raise notice 'C7a · 6: «Vuelto a pasar» y, cobrada, «Cerrado» con las 4 tareas hechas solas. OK';
end $$;

-- 7 · A mano, cobrada a la primera, anulada.
do $$
declare v_r1 uuid := (select v::uuid from _g where clave = 'r1'); v_r2 uuid := (select v::uuid from _g where clave = 'r2');
  v_reg uuid := (select id from public.conta_crm_registro where datos ->> 'recibo_id' = v_r1::text);
  v_otro uuid := (select p.id from public.conta_crm_paso p join public.conta_crm_registro r on r.embudo_id = p.embudo_id where r.id = v_reg and p.clave = 'por_cargar');
  v_quien uuid := (select user_id from public.user_profiles where account_id = 'c01a0000-0000-4000-8000-00000000000a' and active limit 1);
begin
  begin
    update public.conta_crm_registro set paso_id = v_otro where id = v_reg;
    raise exception 'C7a · 7: se ha movido a mano.';
  exception when sqlstate '42501' then null;
  end;
  begin
    delete from public.conta_crm_registro where id = v_reg;
    raise exception 'C7a · 7: se ha borrado a mano.';
  exception when sqlstate '42501' then null;
  end;
  if v_quien is not null then
    update public.conta_crm_registro set responsable_id = v_quien where id = v_reg;
    if (select responsable_id from public.conta_crm_registro where id = v_reg) is distinct from v_quien then raise exception 'C7a · 7: no deja cambiar quién la lleva.'; end if;
  end if;
  update public.conta_recibo set estado = 'enviado', gc_cobro_id = 'PM0000C72', gc_estado = 'pending_submission' where id = v_r2;
  update public.conta_recibo set estado = 'cobrado', gc_estado = 'confirmed' where id = v_r2;
  if pg_temp.paso(v_r2) is distinct from 'cobrado' then raise exception 'C7a · 7: cobrada a la primera está en %.', pg_temp.paso(v_r2); end if;
  if pg_temp.tareas(v_r2, 'pendiente') <> 0 then raise exception 'C7a · 7: una nota cobrada a la primera tiene tareas.'; end if;
  update public.conta_recibo set estado = 'cancelado', anulada_motivo = 'Prueba C7a' where id = v_r2;
  if pg_temp.paso(v_r2) is distinct from 'anulado' then raise exception 'C7a · 7: anulada está en %.', pg_temp.paso(v_r2); end if;
  raise notice 'C7a · 7: a mano no se mueve ni se borra, sí cambia quién la lleva; «Cobrado» a la primera y «Anulada». OK';
end $$;

-- 8 · Si el CRM falla, el cobro sigue.
create or replace function pg_temp.romper() returns trigger language plpgsql as $$ begin raise exception 'CRM roto a propósito'; end $$;
create trigger zz_prueba_c7a_roto before update on public.conta_crm_registro for each row execute function pg_temp.romper();
do $$
declare v_r1 uuid := (select v::uuid from _g where clave = 'r1');
  v_reg public.conta_crm_registro := (select r from public.conta_crm_registro r where r.datos ->> 'recibo_id' = v_r1::text);
begin
  update public.conta_recibo set gc_estado = 'paid_out', motivo_devolucion = 'Otro motivo' where id = v_r1;
  if (select gc_estado from public.conta_recibo where id = v_r1) <> 'paid_out' then raise exception 'C7a · 8: el fallo del CRM ha parado el cobro.'; end if;
  if (select datos ->> 'motivo' from public.conta_crm_registro where id = v_reg.id) is distinct from v_reg.datos ->> 'motivo' then raise exception 'C7a · 8: la tarjeta ha cambiado con el CRM roto.'; end if;
  raise notice 'C7a · 8: con el CRM roto, la nota cambia igual (solo un aviso en el registro). OK';
end $$;
drop trigger zz_prueba_c7a_roto on public.conta_crm_registro;

-- 9 · La vuelta atrás y otra vez la 0920.
\i supabase/vuelta-atras/20261217T0920_02yr8f_c7a_embudo_cobros.down.sql
do $$
declare v_e uuid := (select v::uuid from _g where clave = 'empresa');
begin
  if to_regclass('public.conta_crm_cobro_ajuste') is not null or exists (select 1 from pg_trigger where tgname like '%crm_cobros%')
     or exists (select 1 from public.conta_crm_registro where externo_crm = 'sumied_cobros')
     or exists (select 1 from public.conta_crm_objeto where clave = 'cobro' and modulo = 'cobros') then
    raise exception 'C7a · 9: la vuelta atrás ha dejado algo.';
  end if;
  if (select count(*) from public.conta_recibo where company_id = v_e and numero in ('NC-2027-00071', 'NC-2027-00072')) <> 2 then
    raise exception 'C7a · 9: la vuelta atrás ha tocado las notas.';
  end if;
end $$;
\i supabase/migrations/20261217T0920_02yr8f_c7a_embudo_cobros.sql
do $$ begin raise notice 'C7a · 9: vuelta atrás limpia, notas intactas, y la 0920 otra vez. OK'; end $$;

rollback;
