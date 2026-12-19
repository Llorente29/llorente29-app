-- supabase/staging/sql/20261219_rs1_camino_por_motivo_prueba.sql
--
-- SOLO STAGING. Prueba de RS1 (20261219T1130_rs1_camino_por_motivo), cuenta A de pruebas, clientes inventados (T11), ROLLBACK.
--   1. La 1130, dos veces. Cada causa de GoCardless cae en su camino.
--   2. Reclamado, con el ajuste APAGADO: el primer aviso solo no dice nada de «reclamó» (todo como estaba). Encendido: no sale solo.
--      Despiste y cuenta, encendido: no lo frena el camino. conta_recobro_camino: null apagado; el camino, encendido.
--   3. «Volver a pasar»: apagado, la cuenta cerrada se puede volver a pasar (como estaba); encendido, no, con el porqué; con despiste, sí.
--   4. La vuelta atrás y otra vez la 1130.
-- sin usuario: prueba las funciones internas (de servicio) y la negativa de encender sin sesión; las de pantalla no cambian de dueño.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA RS1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
set local lock_timeout = '120s';

\i supabase/migrations/20261219T1130_rs1_camino_por_motivo.sql
\i supabase/migrations/20261219T1130_rs1_camino_por_motivo.sql

-- 1 · Cada causa, en su camino.
do $$
declare c text;
begin
  foreach c in array array['insufficient_funds', 'refer_to_payer', 'reason_not_specified'] loop
    if public._conta_recobro_camino_de_causa(c) is distinct from 'despiste' then raise exception 'RS1 · 1: % no es despiste.', c; end if;
  end loop;
  foreach c in array array['bank_account_closed', 'bank_account_disabled', 'account_blocked_for_any_financial_transaction', 'invalid_bank_details', 'mandate_expired', 'direct_debit_not_enabled'] loop
    if public._conta_recobro_camino_de_causa(c) is distinct from 'cuenta' then raise exception 'RS1 · 1: % no es cuenta.', c; end if;
  end loop;
  foreach c in array array['authorisation_disputed', 'refund_requested', 'mandate_cancelled'] loop
    if public._conta_recobro_camino_de_causa(c) is distinct from 'reclamado' then raise exception 'RS1 · 1: % no es reclamado.', c; end if;
  end loop;
  if public._conta_recobro_camino_de_causa('payment_cancelled') is not null or public._conta_recobro_camino_de_causa(null) is not null then
    raise exception 'RS1 · 1: una causa que no es de ningún camino debe dar null.';
  end if;
end $$;

-- 2 · El primer aviso solo.
create temp table _g (clave text primary key, v text) on commit drop;
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid; v_p uuid := gen_random_uuid(); v_c uuid;
  v_hoy date := (now() at time zone 'Europe/Madrid')::date; m text;
begin
  select c.id into v_e from public.company c where c.account_id = v_acc order by c.created_at limit 1;
  if v_e is null then raise exception 'PRUEBA RS1: la cuenta A no tiene empresa.'; end if;
  insert into public.party (id, account_id, name) values (v_p, v_acc, 'Cliente Inventado Camino Uno');
  insert into public.customer_fiscal (party_id, account_id, legal_name, email) values (v_p, v_acc, 'Cliente Inventado Camino Uno', 'cliente-inventado@ejemplo.invalid');
  insert into public.conta_recobro_ajuste (company_id, account_id, avisos, cada_dias, suspension_dia, avisos_solos, reclamar_solo, primer_aviso_desde, camino_motivo)
  values (v_e, v_acc, 3, 3, 18, true, true, v_hoy - 30, false)
  on conflict (company_id) do update set avisos = 3, cada_dias = 3, suspension_dia = 18, avisos_solos = true, reclamar_solo = true, primer_aviso_desde = v_hoy - 30, camino_motivo = false;
  insert into public.conta_recibo_control (account_id, company_id, party_id, mes, estado, devuelto_cent, devuelto_el, lineas)
  values (v_acc, v_e, v_p, '2027-01', 'devuelto', 5300, v_hoy - 5,
    jsonb_build_array(jsonb_build_object('via', 'gocardless', 'id', 'PM0000RS11', 'clase', 'devuelto', 'cent', 5300, 'causa', 'authorisation_disputed')))
  returning id into v_c;
  insert into _g values ('empresa', v_e::text), ('recibo', v_c::text);

  -- 2a · Apagado: el camino no existe para el recobro.
  if public.conta_recobro_camino(v_c) is not null then raise exception 'RS1 · 2a: con el ajuste apagado dice un camino.'; end if;
  m := public._conta_recobro_auto_motivo(v_c);
  if m like 'Lo reclamó%' then raise exception 'RS1 · 2a: apagado, el aviso solo se frena por reclamado: %.', m; end if;

  -- 2b · Encendido y reclamado: el primer aviso no sale solo.
  update public.conta_recobro_ajuste set camino_motivo = true where company_id = v_e;
  if public.conta_recobro_camino(v_c) is distinct from 'reclamado' then raise exception 'RS1 · 2b: el camino no es reclamado.'; end if;
  m := public._conta_recobro_auto_motivo(v_c);
  if m is distinct from 'Lo reclamó el cliente a su banco: el primer aviso no sale solo. Llámale una persona.' then raise exception 'RS1 · 2b: dice %.', m; end if;

  -- 2c · Encendido, despiste y cuenta: el camino no lo frena. Una línea sin causa se lee del cobro.
  update public.conta_recibo_control set lineas = jsonb_build_array(jsonb_build_object('via', 'gocardless', 'id', 'PM0000RS11', 'clase', 'devuelto', 'cent', 5300, 'causa', 'insufficient_funds')) where id = v_c;
  m := public._conta_recobro_auto_motivo(v_c);
  if m like 'Lo reclamó%' then raise exception 'RS1 · 2c: el despiste se frena por reclamado: %.', m; end if;
  if public.conta_recobro_camino(v_c) is distinct from 'despiste' then raise exception 'RS1 · 2c: el camino no es despiste.'; end if;
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, mandato_gc_id, estado, fecha, importe, moneda, causa)
  values (v_e, 'PM0000RS11', v_acc, 'MD0000RS11', 'failed', v_hoy - 5, 53, 'EUR', 'bank_account_closed');
  update public.conta_recibo_control set lineas = jsonb_build_array(jsonb_build_object('via', 'gocardless', 'id', 'PM0000RS11', 'clase', 'devuelto', 'cent', 5300)) where id = v_c;
  if public.conta_recobro_camino(v_c) is distinct from 'cuenta' then raise exception 'RS1 · 2c: sin causa en la línea, no lee la del cobro (cuenta).'; end if;

  -- 2d · El más grave manda, también el arrastrado (la misma regla que la pantalla).
  update public.conta_recibo_control set lineas = jsonb_build_array(
    jsonb_build_object('via', 'gocardless', 'id', 'PM0000RS12', 'clase', 'devuelto', 'causa', 'insufficient_funds'),
    jsonb_build_object('via', 'gocardless', 'id', 'PM0000RS13', 'clase', 'devuelto', 'causa', 'mandate_cancelled', 'arrastrado', true),
    jsonb_build_object('via', 'gocardless', 'id', 'PM0000RS14', 'clase', 'devuelto', 'causa', 'invalid_bank_details')) where id = v_c;
  if public.conta_recobro_camino(v_c) is distinct from 'reclamado' then raise exception 'RS1 · 2d: manda reclamado, también el arrastrado.'; end if;
  update public.conta_recibo_control set lineas = jsonb_build_array(
    jsonb_build_object('via', 'gocardless', 'id', 'PM0000RS12', 'clase', 'devuelto', 'causa', 'insufficient_funds'),
    jsonb_build_object('via', 'gocardless', 'id', 'PM0000RS14', 'clase', 'devuelto', 'causa', 'invalid_bank_details')) where id = v_c;
  if public.conta_recobro_camino(v_c) is distinct from 'cuenta' then raise exception 'RS1 · 2d: manda cuenta sobre despiste.'; end if;
end $$;

-- 3 · «Volver a pasar».
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid := (select v::uuid from _g where clave = 'empresa'); v_p uuid := gen_random_uuid(); o jsonb; v_r uuid;
begin
  insert into public.party (id, account_id, name) values (v_p, v_acc, 'Cliente Inventado Camino Dos');
  insert into public.conta_recibo (account_id, company_id, party_id, mes, clave, lineas, total_cent, factura, cobrar_cent, decision, estado, entorno,
    mandato_gc_id, gc_cobro_id, gc_estado, cargo_el, enviado_at, enviado_por_name, numero, emitida_at, emitida_por_name, motivo_devolucion)
  values (v_acc, v_e, v_p, '2027-01', 'recibo:' || v_e || ':' || v_p || ':2027-01', '[]'::jsonb, 5300, '{}'::jsonb, 5300, 'aprobado', 'devuelto', 'real',
    'MD0000RS21', 'PM0000RS21', 'failed', date '2027-01-04', now(), 'Persona Prueba A', 'NC-2027-00091', now(), 'Persona Prueba A', 'La cuenta está cerrada')
  returning id into v_r;
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, mandato_gc_id, estado, fecha, importe, moneda, causa)
  values (v_e, 'PM0000RS21', v_acc, 'MD0000RS21', 'failed', date '2027-01-04', 53, 'EUR', 'bank_account_closed');

  -- 3a · Encendido y cuenta cerrada: no se vuelve a pasar, y lo dice.
  o := public._conta_recibo_devuelto_opciones(v_r);
  if (o->'pasar'->>'puede')::boolean or o->'pasar'->>'porque' not like 'La cuenta de este cliente ya no vale (La cuenta está cerrada)%' or o->>'camino' is distinct from 'cuenta' then
    raise exception 'RS1 · 3a: cuenta cerrada encendido: %.', o->'pasar';
  end if;
  -- 3b · Apagado: como estaba (se puede, es una nota de cargo).
  update public.conta_recobro_ajuste set camino_motivo = false where company_id = v_e;
  o := public._conta_recibo_devuelto_opciones(v_r);
  if (o->'pasar'->>'puede')::boolean is not true or o->>'camino' is not null then raise exception 'RS1 · 3b: apagado cambia «Volver a pasar»: %.', o->'pasar'; end if;
  -- 3c · Encendido y despiste: se puede.
  update public.conta_recobro_ajuste set camino_motivo = true where company_id = v_e;
  update public.conta_gc_cobro set causa = 'insufficient_funds' where company_id = v_e and gc_id = 'PM0000RS21';
  o := public._conta_recibo_devuelto_opciones(v_r);
  if (o->'pasar'->>'puede')::boolean is not true or o->>'camino' is distinct from 'despiste' then raise exception 'RS1 · 3c: despiste encendido: %.', o->'pasar'; end if;
end $$;

-- 3d · Reclamado (mandato cancelado): tampoco se vuelve a pasar.
do $$
declare v_e uuid := (select v::uuid from _g where clave = 'empresa'); o jsonb; v_r uuid;
begin
  update public.conta_gc_cobro set causa = 'mandate_cancelled' where company_id = v_e and gc_id = 'PM0000RS21';
  select id into v_r from public.conta_recibo where company_id = v_e and gc_cobro_id = 'PM0000RS21';
  o := public._conta_recibo_devuelto_opciones(v_r);
  if (o->'pasar'->>'puede')::boolean or o->>'camino' is distinct from 'reclamado' then raise exception 'RS1 · 3d: reclamado se puede volver a pasar: %.', o->'pasar'; end if;
end $$;

-- 4 · Solo un administrador enciende (sin sesión, no) y el estado se lee.
do $$
declare v_e uuid := (select v::uuid from _g where clave = 'empresa'); s jsonb;
begin
  begin perform public.conta_recobro_camino_motivo(v_e, true, 'Prueba'); raise exception 'RS1 · 4: sin sesión de administrador encendió.';
  exception when sqlstate '42501' or sqlstate 'P0002' then null; end;
end $$;

-- 5 · La vuelta atrás y otra vez la 1130.
\i supabase/vuelta-atras/20261219T1130_rs1_camino_por_motivo.down.sql
do $$ begin
  if pg_get_functiondef('public._conta_recobro_auto_motivo(uuid)'::regprocedure) like '%RS1%'
     or pg_get_functiondef('public._conta_recibo_devuelto_opciones(uuid)'::regprocedure) like '%RS1%' then
    raise exception 'RS1 · 5: la vuelta atrás no restauró las funciones.';
  end if;
end $$;
\i supabase/migrations/20261219T1130_rs1_camino_por_motivo.sql
rollback;
select 'RS1 · prueba en verde (ROLLBACK)' as resultado;
