-- supabase/staging/sql/20261227_bne1_baja_antes_de_empezar_prueba.sql
--
-- SOLO STAGING. Prueba de la tanda 20261227T1900 (BNE1), como el administrador de la cuenta A de pruebas. Todo en una transacción con ROLLBACK.
-- La cuota que empieza el mes que viene se quita si GoCardless ya no la cobra; con la suscripción viva, no; las demás bajas, como siempre; con el
-- mes aprobado, solo quien aprueba; y otra cuenta, nada.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA bne1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
create temp table _b (clave text primary key, v uuid) on commit drop;
grant all on _b to authenticated;
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; e uuid := gen_random_uuid(); s uuid; p uuid; l uuid;
  este date := date_trunc('month', now() at time zone 'Europe/Madrid')::date; que_viene date; x record;
begin
  que_viene := (este + interval '1 month')::date;
  insert into public.company (id, account_id, legal_name, trade_name, tax_id) values (e, v_acc, 'Prueba BNE1, S.L.', 'Prueba BNE1', 'B00000289');
  insert into public.party (account_id, name) values (v_acc, 'Cliente BNE1') returning id into p;
  insert into public.conta_servicio (account_id, company_id, clave, nombre, forma) values (v_acc, e, 'bne1', 'Servicio BNE1', 'fijo_mes') returning id into s;
  insert into public.conta_gc_cliente (company_id, gc_id, account_id, nombre) values (e, 'CUBNE1', v_acc, 'Cliente GoCardless BNE1');
  insert into public.conta_gc_suscripcion (company_id, gc_id, account_id, gc_cliente_id, nombre, importe, estado) values
    (e, 'SBBNE1A', v_acc, 'CUBNE1', 'A', 24.20, 'active'), (e, 'SBBNE1B', v_acc, 'CUBNE1', 'B', 24.20, 'cancelled'), (e, 'SBBNE1C', v_acc, 'CUBNE1', 'C', 24.20, 'cancelled');
  insert into _b values ('empresa', e), ('cliente', p);
  for x in select * from (values ('nueva', que_viene, 'SBBNE1A'), ('aprobada', que_viene, 'SBBNE1B'), ('dos_meses', (este + interval '2 months')::date, 'SBBNE1C'), ('sin_gc', que_viene, null::text),
                                 ('este_mes', este, null), ('vieja', (este - interval '6 months')::date, null)) t(clave, desde, sb) loop
    insert into public.conta_linea (account_id, company_id, party_id, servicio_id, tipo, origen, periodo, desde, importe_propio, suscripcion_gc_id, detalle, created_by_name)
    values (v_acc, e, p, s, 'cuota', 'gocardless', 'mes', x.desde, 24.20, x.sb, x.clave, 'GoCardless') returning id into l;
    insert into _b values (x.clave, l);
  end loop;
end $$;
\i supabase/migrations/20261227T1900_x0jylo_bne1_baja_antes_de_empezar.sql
create or replace function pg_temp.baja(p_clave text, p_meses int) returns text language plpgsql as $$
begin
  return public.conta_gestoria_baja_linea((select v from _b where clave = p_clave), (date_trunc('month', now() at time zone 'Europe/Madrid') + p_meses * interval '1 month')::date)->>'frase';
exception when others then return 'ERROR ' || sqlstate || ' ' || sqlerrm;
end $$;
grant execute on function pg_temp.baja(text, int) to authenticated;

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
select set_config('request.jwt.claim.sub', 'c01b0000-0000-4000-8000-0000000000b1', true);
do $$ begin if pg_temp.baja('dos_meses', 1) not like 'ERROR 42501%' then raise exception 'PRUEBA bne1 · 1: otra cuenta la quita.'; end if; end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select set_config('request.jwt.claim.sub', 'c01a0000-0000-4000-8000-0000000000a1', true);

-- 2 · Con la suscripción viva, no; cancelada, se quita y queda en el historial con quién.
do $$ declare f text := pg_temp.baja('nueva', 0); begin
  if f not like 'ERROR 23514 GoCardless todavía la cobra%' then raise exception 'PRUEBA bne1 · 2: con la suscripción activa dice «%».', f; end if;
end $$;
reset role;
update public.conta_gc_suscripcion set estado = 'cancelled' where gc_id = 'SBBNE1A' and company_id = (select v from _b where clave = 'empresa');
-- Cancelada, pero con un cobro ya creado; anulado el cobro, con un precio de unos meses; sin nada de eso, sí.
insert into public.conta_gc_cobro (company_id, gc_id, account_id, suscripcion_gc_id, estado, fecha, importe, moneda)
select v, 'PMBNE1', 'c01a0000-0000-4000-8000-00000000000a', 'SBBNE1A', 'pending_submission', (select desde + 3 from public.conta_linea where id = (select v from _b where clave = 'nueva')), 24.20, 'EUR'
  from _b where clave = 'empresa';
set local role authenticated;
do $$ declare f text := pg_temp.baja('nueva', 0); begin
  if f not like 'ERROR 23514 GoCardless ya tiene hecho un cobro%' then raise exception 'PRUEBA bne1 · 2: con un cobro vivo dice «%».', f; end if;
end $$;
reset role;
update public.conta_gc_cobro set estado = 'cancelled' where gc_id = 'PMBNE1' and company_id = (select v from _b where clave = 'empresa');
insert into public.conta_linea_precio_mes (account_id, company_id, party_id, linea_id, desde, importe, motivo)
select account_id, company_id, party_id, id, desde, 20, 'prueba' from public.conta_linea where id = (select v from _b where clave = 'nueva');
set local role authenticated;
do $$ declare f text := pg_temp.baja('nueva', 0); begin
  if f not like 'ERROR 23514 Esta cuota tiene apuntado un precio%' then raise exception 'PRUEBA bne1 · 2: con un precio de unos meses dice «%».', f; end if;
end $$;
reset role;
delete from public.conta_linea_precio_mes where linea_id = (select v from _b where clave = 'nueva');
set local role authenticated;
do $$ declare f text := pg_temp.baja('nueva', 0); begin
  if f not like 'Baja de nueva en servicio bne1 de Cliente BNE1: empezaba en %, así que no se cobra ningún mes.%' then raise exception 'PRUEBA bne1 · 2: la frase es «%».', f; end if;
end $$;
reset role;
do $$ begin
  if exists (select 1 from public.conta_linea where id = (select v from _b where clave = 'nueva')) then raise exception 'PRUEBA bne1 · 2: la cuota sigue.'; end if;
  if (select count(*) from public.conta_gestoria_cambio where registro_id = (select v from _b where clave = 'nueva') and accion = 'borrado'
        and antes->>'importe_propio' = '24.20' and quien = 'c01a0000-0000-4000-8000-0000000000a1' and quien_name <> 'GoCardless') <> 1 then
    raise exception 'PRUEBA bne1 · 2: no queda en el historial con quién la quitó.'; end if;
  raise notice 'PRUEBA bne1 · 2: con un cobro vivo o un precio de unos meses, no; con la suscripción cancelada y nada más, se quita y queda guardada con quién.';
end $$;

-- 3 · Lo demás, como siempre.
set local role authenticated;
do $$ begin
  if pg_temp.baja('dos_meses', 0) not like 'ERROR 22023 La baja no puede ser antes del alta%' then raise exception 'PRUEBA bne1 · 3: dos meses antes, deja.'; end if;
  if pg_temp.baja('sin_gc', 0) not like 'ERROR 22023 La baja no puede ser antes del alta%' then raise exception 'PRUEBA bne1 · 3: sin suscripción de GoCardless, la quita.'; end if;
  if pg_temp.baja('este_mes', -1) not like 'ERROR 22023 La baja no puede ser antes del alta%' then raise exception 'PRUEBA bne1 · 3: una que ya ha empezado, la quita.'; end if;
  if pg_temp.baja('vieja', 0) not like 'Baja de vieja en servicio bne1 de Cliente BNE1: % se cobra entero y ya no se cobra desde %.' then raise exception 'PRUEBA bne1 · 3: la baja normal cambia.'; end if;
end $$;
reset role;
do $$ begin
  if (select hasta from public.conta_linea where id = (select v from _b where clave = 'vieja')) <> date_trunc('month', now() at time zone 'Europe/Madrid')::date
     or (select count(*) from public.conta_linea where company_id = (select v from _b where clave = 'empresa')) <> 5 then raise exception 'PRUEBA bne1 · 3: las demás no quedan como deben.'; end if;
  raise notice 'PRUEBA bne1 · 3: las demás bajas, igual que antes.';
end $$;

-- 4 · Con el mes que viene aprobado, el candado: quien no aprueba no la quita; quien aprueba, sí, y queda apuntado.
insert into public.conta_cuota_aprobacion (account_id, company_id, mes, aprobada_por_name, clientes, huella, total_cent, n, n_cuotas, estado)
select 'c01a0000-0000-4000-8000-00000000000a', (select v from _b where clave = 'empresa'), to_char(now() at time zone 'Europe/Madrid' + interval '1 month', 'YYYY-MM'), 'Prueba',
  jsonb_build_array(jsonb_build_object('party_id', (select v from _b where clave = 'cliente'))), '[]', 2420, 1, 1, 'vigente';
set local role authenticated;
do $$ declare f text := pg_temp.baja('aprobada', 0); begin
  if f not like 'ERROR 42501 Cuota aprobada%' then raise exception 'PRUEBA bne1 · 4: sin permiso para aprobar dice «%».', f; end if;
end $$;
reset role;
insert into public.conta_cobro_aprobador (account_id, company_id, user_id) values ('c01a0000-0000-4000-8000-00000000000a', (select v from _b where clave = 'empresa'), 'c01a0000-0000-4000-8000-0000000000a1');
set local role authenticated;
do $$ declare f text := pg_temp.baja('aprobada', 0); begin
  if f not like 'Baja de aprobada en %' then raise exception 'PRUEBA bne1 · 4: quien aprueba no puede: «%».', f; end if;
end $$;
reset role;
do $$ begin
  if not exists (select 1 from public.conta_cuota_cambio_tras_aprobar where linea_id = (select v from _b where clave = 'aprobada') and origen = 'persona' and despues is null) then
    raise exception 'PRUEBA bne1 · 4: no queda como cambio tras aprobar.'; end if;
  raise notice 'PRUEBA bne1 · 4: con el mes aprobado, solo quien aprueba.';
end $$;

-- 5 · La vuelta atrás.
\i supabase/vuelta-atras/20261227T1900_x0jylo_bne1_baja_antes_de_empezar.down.sql
set local role authenticated;
do $$ begin
  if pg_temp.baja('dos_meses', 1) not like 'ERROR 22023 La baja no puede ser antes del alta%' then raise exception 'PRUEBA bne1 · 5: la vuelta atrás no la deja como estaba.'; end if;
end $$;
reset role;
do $$ begin
  if pg_get_functiondef('public.conta_gestoria_baja_linea(uuid,date)'::regprocedure) like '%v_no_empieza%' then raise exception 'PRUEBA bne1 · 5: la función nueva sigue.'; end if;
  raise notice 'PRUEBA bne1 · 5: la vuelta atrás deja la función de antes.';
end $$;
rollback;
