-- supabase/staging/sql/20261217_nj2fae_c6_recobro_prueba.sql
--
-- SOLO STAGING. Prueba del C6 (20261217T0700_nj2fae_c6_recobro_con_notas), en la cuenta A de pruebas, con clientes,
-- notas y cargos inventados (T11), y ROLLBACK: staging no cambia.
--   1. La 0700, dos veces.
--   2. Una nota de cargo devuelta con la cuenta real: se puede volver a pasar; dice su número, el día del cargo y los
--      días con otro cargo vivo del mismo mandato (para elegir otro).
--   3. Un recibo real que no es nota: no se vuelve a pasar (como estaba). Uno de pruebas sí (como estaba).
--   4. La nota pagada por transferencia («pagado por otra vía» con su movimiento): ni se vuelve a pasar ni enlace.
--   5. «Facturar el mes» factura ese cobro del banco («mov:<movimiento>»): la nota queda atada a esa factura, con su
--      evento; un cobro de otro movimiento o un cargo de GoCardless no tocan nada.
--   6. La vuelta atrás (la función de antes, byte a byte) y otra vez la 0700.
-- sin usuario: _conta_recibo_devuelto_opciones es del servidor (service_role; la de la sesión, conta_recibo_devuelto_opciones, no
-- cambia y solo la llama) y el disparador lo dispara «Facturar el mes» con su propia comprobación de permisos.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA C6: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
set local lock_timeout = '120s';

create temp table _g (clave text primary key, v text) on commit drop;

-- 1 · La 0700, dos veces.
\i supabase/migrations/20261217T0700_nj2fae_c6_recobro_con_notas.sql
\i supabase/migrations/20261217T0700_nj2fae_c6_recobro_con_notas.sql
do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_conta_gc_cobro_factura_c6_nota') then raise exception 'C6 · 1: falta el disparador.'; end if;
  raise notice 'C6 · 1: la 0700 carga dos veces. OK';
end $$;

-- 2 · Dos clientes inventados, una nota devuelta (real), otro cargo vivo del mismo mandato y un recibo real sin nota.
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid; v_p1 uuid := gen_random_uuid(); v_p2 uuid := gen_random_uuid();
  v_hoy date := (now() at time zone 'Europe/Madrid')::date; o jsonb;
begin
  select c.id into v_e from public.company c where c.account_id = v_acc order by c.created_at limit 1;
  if v_e is null then raise exception 'PRUEBA C6: la cuenta A no tiene empresa.'; end if;
  insert into _g values ('empresa', v_e::text), ('p1', v_p1::text), ('p2', v_p2::text);
  insert into public.party (id, account_id, name) values (v_p1, v_acc, 'Cliente Inventado C6 Uno'), (v_p2, v_acc, 'Cliente Inventado C6 Dos');
  insert into public.conta_recibo (account_id, company_id, party_id, mes, clave, lineas, total_cent, factura, cobrar_cent, decision, estado, entorno,
    mandato_gc_id, gc_cobro_id, gc_estado, cargo_el, enviado_at, enviado_por_name, numero, emitida_at, emitida_por_name, motivo_devolucion)
  values (v_acc, v_e, v_p1, '2027-01', 'recibo:' || v_e || ':' || v_p1 || ':2027-01', '[]'::jsonb, 5300, '{}'::jsonb, 5300, 'aprobado', 'devuelto', 'real',
    'MD0000C61', 'PM0000C61', 'failed', date '2027-01-04', now(), 'Persona Prueba A', 'NC-2027-00061', now(), 'Persona Prueba A', 'Sin fondos'),
         (v_acc, v_e, v_p2, '2027-01', 'recibo:' || v_e || ':' || v_p2 || ':2027-01', '[]'::jsonb, 5300, '{}'::jsonb, 5300, 'aprobado', 'devuelto', 'real',
    'MD0000C62', 'PM0000C62', 'failed', date '2027-01-04', now(), 'Persona Prueba A', null, null, null, null);
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, mandato_gc_id, estado, fecha, importe, moneda) values
    (v_e, 'PM0000C61', v_acc, 'MD0000C61', 'failed', date '2027-01-04', 53, 'EUR'),
    (v_e, 'PM0000C63', v_acc, 'MD0000C61', 'pending_submission', v_hoy + 10, 53, 'EUR'),
    (v_e, 'PM0000C64', v_acc, 'MD0000C61', 'confirmed', v_hoy + 3, 53, 'EUR'),
    (v_e, 'PM0000C62', v_acc, 'MD0000C62', 'failed', date '2027-01-04', 53, 'EUR');
  insert into _g select 'r1', id::text from public.conta_recibo where company_id = v_e and gc_cobro_id = 'PM0000C61';
  insert into _g select 'r2', id::text from public.conta_recibo where company_id = v_e and gc_cobro_id = 'PM0000C62';
  o := public._conta_recibo_devuelto_opciones((select v::uuid from _g where clave = 'r1'));
  if (o->'pasar'->>'puede')::boolean is not true then raise exception 'C6 · 2: la nota real devuelta no se puede volver a pasar: %.', o->'pasar'; end if;
  if o->>'nota' is distinct from 'NC-2027-00061' or o->>'cargado_el' is distinct from '2027-01-04' or o->>'motivo' is distinct from 'Sin fondos' then
    raise exception 'C6 · 2: no dice la nota, el día del cargo o el motivo: %.', o;
  end if;
  if o->'ocupados' is distinct from jsonb_build_array(v_hoy + 10) then raise exception 'C6 · 2: los días ocupados son % (solo el cargo vivo: %).', o->'ocupados', v_hoy + 10; end if;
  raise notice 'C6 · 2: nota real devuelta: se vuelve a pasar; nota, día, motivo y días ocupados. OK';
end $$;

-- 3 · El recibo real sin nota: no (como estaba). El mismo de pruebas: sí.
do $$
declare v_r2 uuid := (select v::uuid from _g where clave = 'r2'); o jsonb;
begin
  o := public._conta_recibo_devuelto_opciones(v_r2);
  if (o->'pasar'->>'puede')::boolean or o->'pasar'->>'porque' <> 'Con la cuenta real de GoCardless solo se vuelve a pasar el cargo de una nota de cargo.' then
    raise exception 'C6 · 3: el real sin nota dice %.', o->'pasar';
  end if;
  update public.conta_recibo set entorno = 'pruebas' where id = v_r2;
  o := public._conta_recibo_devuelto_opciones(v_r2);
  if (o->'pasar'->>'puede')::boolean is not true then raise exception 'C6 · 3: el de pruebas ya no se vuelve a pasar: %.', o->'pasar'; end if;
  raise notice 'C6 · 3: real sin nota, no; de pruebas, sí (como estaba). OK';
end $$;

-- 4 · La nota pagada por transferencia (otra vía, con su movimiento): ni volver a pasar ni enlace.
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid := (select v::uuid from _g where clave = 'empresa');
  v_mov uuid := gen_random_uuid(); o jsonb;
begin
  insert into _g values ('mov', v_mov::text);
  insert into public.conta_gc_cobro_otra_via (company_id, gc_id, account_id, via, fecha, nota, quien_name, movement_id)
  values (v_e, 'PM0000C61', v_acc, 'transferencia', date '2027-01-12', 'Prueba C6', 'Persona Prueba A', v_mov);
  o := public._conta_recibo_devuelto_opciones((select v::uuid from _g where clave = 'r1'));
  if (o->'pasar'->>'puede')::boolean or o->'pasar'->>'porque' <> 'Ya está pagado: 12/01/2027 (transferencia). No se vuelve a pasar.' then raise exception 'C6 · 4: pasar dice %.', o->'pasar'; end if;
  if (o->'enlace'->>'puede')::boolean or o->'enlace'->>'porque' <> 'Ya está pagado: 12/01/2027 (transferencia).' then raise exception 'C6 · 4: enlace dice %.', o->'enlace'; end if;
  if o->'pagado_otra_via'->>'por' is distinct from 'otra_via' then raise exception 'C6 · 4: no dice cómo se pagó: %.', o->'pagado_otra_via'; end if;
  raise notice 'C6 · 4: pagada por transferencia: ni se vuelve a pasar ni enlace. OK';
end $$;

-- 5 · «Facturar el mes» factura ese cobro del banco: la nota queda atada.
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid := (select v::uuid from _g where clave = 'empresa');
  v_mov uuid := (select v::uuid from _g where clave = 'mov'); v_f uuid; v_f2 uuid; v_r public.conta_recibo; v_t text;
begin
  insert into public.customer_invoice (account_id, company_id) values (v_acc, v_e) returning id into v_f;
  insert into public.customer_invoice (account_id, company_id) values (v_acc, v_e) returning id into v_f2;
  -- Otro movimiento y un cargo de GoCardless: no tocan la nota.
  insert into public.conta_gc_cobro_factura (company_id, account_id, gc_id, invoice_id) values (v_e, v_acc, 'mov:' || gen_random_uuid(), v_f2), (v_e, v_acc, 'PM0000C64', v_f2);
  select * into v_r from public.conta_recibo where id = (select v::uuid from _g where clave = 'r1');
  if v_r.invoice_id is not null or v_r.estado <> 'devuelto' then raise exception 'C6 · 5: otro cobro ha tocado la nota (%).', v_r.estado; end if;
  -- El suyo, como línea de un cobro repartido («:l2»).
  insert into public.conta_gc_cobro_factura (company_id, account_id, gc_id, invoice_id) values (v_e, v_acc, 'mov:' || v_mov || ':l2', v_f);
  select * into v_r from public.conta_recibo where id = (select v::uuid from _g where clave = 'r1');
  if v_r.invoice_id is distinct from v_f or v_r.estado <> 'facturado' or v_r.numero <> 'NC-2027-00061' or v_r.cobrar_cent <> 5300 then
    raise exception 'C6 · 5: la nota no está atada a su factura (%, %).', v_r.estado, v_r.invoice_id;
  end if;
  select texto into v_t from public.conta_recibo_evento where recibo_id = v_r.id and tipo = 'facturado';
  if v_t is distinct from 'Pagada por transferencia y facturada en «Facturar el mes»: sin número. La nota no hace otra factura.' then raise exception 'C6 · 5: el evento dice «%».', v_t; end if;
  -- Ya facturada: seguir no hace otra factura ni la toca.
  perform public.conta_cobro_seguir(v_e);
  if (select invoice_id from public.conta_recibo where id = v_r.id) is distinct from v_f then raise exception 'C6 · 5: seguir ha cambiado la factura de la nota.'; end if;
  raise notice 'C6 · 5: «Facturar el mes» factura la transferencia y la nota queda atada (sin otra factura). OK';
end $$;

-- 6 · La vuelta atrás y otra vez la 0700.
\i supabase/vuelta-atras/20261217T0700_nj2fae_c6_recobro_con_notas.down.sql
do $$ begin
  -- _restaurar_funcion comprueba la huella del respaldo; aquí, que ya no es la del C6 (la 0700 puede estar ya aplicada antes
  -- de la prueba, como en el manifiesto de staging: el respaldo es siempre el de antes de la primera vez).
  if pg_get_functiondef('public._conta_recibo_devuelto_opciones(uuid)'::regprocedure) ~ 'C6 ·' then
    raise exception 'C6 · 6: la vuelta atrás no deja la función como estaba.';
  end if;
  if exists (select 1 from pg_trigger where tgname = 'trg_conta_gc_cobro_factura_c6_nota') then raise exception 'C6 · 6: el disparador sigue.'; end if;
end $$;
\i supabase/migrations/20261217T0700_nj2fae_c6_recobro_con_notas.sql
do $$ begin raise notice 'C6 · 6: vuelta atrás byte a byte y otra vez la 0700. OK'; end $$;

rollback;
