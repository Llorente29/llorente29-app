-- supabase/staging/sql/20261130_r23i_enviar_facturas_prueba.sql
--
-- SOLO STAGING. Prueba del R23i (20261130T2000_r23i_enviar_facturas), que el ensayo de staging pone delante en la misma
-- sesión. Todo en una transacción con ROLLBACK: staging no cambia, y aquí no se llama a ningún proveedor de correo (la base
-- no sabe mandar correos: solo apunta lo que dice la función del servidor). En la primera empresa de la cuenta A, con todo
-- INVENTADO (T11): dos clientes (921 y 922) con su ficha; el 921 con correo en la ficha y el 922 sin él; una factura emitida
-- de cada uno en la serie 8 de 2031-11, con su PDF guardado. Los caminos:
--   1. Recién aplicado, sin ajuste: la lista dice «apagado» y conta_envio_factura_empezar NO apunta nada (lo dice).
--   2. Un encargado no puede encender; el administrador sí. Aplicar la migración no enciende nada (0 ajustes encendidos).
--   3. Encendido: el 921 empieza (el correo lo pone la base, el de la ficha), el resultado lo apunta el servidor (enviada,
--      sent_at y el historial); otra vez sin «Reenviar» no deja; con «Reenviar», sí. El 922, sin correo, no empieza y lo dice.
--   4. Un usuario no puede apuntar el resultado ni un aviso (solo service_role). Un rebote del proveedor queda, y un
--      «entregado» que llegue después no lo tapa.
--   5. El texto: una marca que no existe ({importe}) no se guarda; {cliente}, {numero}, {mes} y {empresa}, sí.
--   6. Apagado otra vez: no empieza nada.
--   7. La vuelta atrás quita las tablas y las funciones (y los permisos de Gmail del Vault).
--   R23s · POR EL GMAIL DE LA EMPRESA (paso 4b): al nacer, la empresa sale por Gmail y, sin conectar, no empieza nada; conectada
--      pero sin comprobar la dirección, tampoco; comprobada (un encargado), empieza y dice desde dónde; si Google retira el
--      permiso, «volver a conectar» y no sale nada; desconectar borra el permiso del Vault. Un usuario no lee la conexión
--      ni el permiso. Los pasos 3 y 4 van por el servicio de correo de Sumied (lo elige el administrador).

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA R23i: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_envio_factura_empezar(uuid,boolean,text)') is null then raise exception 'PRUEBA R23i · 0: falta la 20261130T2000 delante.'; end if;
  if exists (select 1 from public.conta_envio_facturas_ajuste where encendido) then raise exception 'PRUEBA R23i · 0: hay alguna empresa con el envío encendido al aplicar.'; end if;
end $$;
set local statement_timeout = '120s';
create temp table _r23i (k text primary key, v text) on commit drop;
grant all on _r23i to authenticated, service_role;

-- Preparar (como postgres): la empresa, dos fichas y la serie 8.
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid; v_p1 uuid; v_p2 uuid; v_plan text;
begin
  select c.id into v_e from public.company c where c.account_id = v_acc and exists (select 1 from public.company_account a where a.company_id = c.id) order by c.created_at limit 1;
  if v_e is null then
    select id into v_e from public.company where account_id = v_acc order by created_at limit 1;
    select plan into v_plan from public.pgc_account where plan = 'pymes' limit 1;
    insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source, created_by_name)
    values (v_acc, v_e, v_plan, '57200000', '572', 'Bancos (prueba R23i)', 'own', 'manual', 'Prueba R23i');
  end if;
  insert into _r23i values ('empresa', v_e::text);
  if not exists (select 1 from public.fiscal_year where company_id = v_e and (now() at time zone 'Europe/Madrid')::date between starts_on and ends_on) then
    insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on)
    values (v_acc, v_e, extract(year from now())::text, date_trunc('year', now())::date, (date_trunc('year', now()) + interval '1 year - 1 day')::date);
  end if;
  update public.company set tax_id = coalesce(tax_id, 'B00000000') where id = v_e;
  insert into public.invoice_series (account_id, company_id, code, name, doc_type, digits, reset_yearly, starts_at, is_active)
  values (v_acc, v_e, '8', 'Serie 8 (prueba R23i)', 'invoice', 6, true, 1, true)
  on conflict (company_id, code) do update set is_active = true;
  insert into public.party (account_id, name, tax_id) values (v_acc, 'Cliente R23i Uno', 'B00000921') returning id into v_p1;
  insert into public.party (account_id, name, tax_id) values (v_acc, 'Cliente R23i Dos', 'B00000922') returning id into v_p2;
  insert into public.customer_fiscal (party_id, account_id, legal_name, fiscal_street, fiscal_postal_code, fiscal_city, email)
  values (v_p1, v_acc, 'Cliente R23i Uno, S.L.', 'Calle Inventada 1', '28000', 'Madrid', ' Uno@Ejemplo.TEST '),
         (v_p2, v_acc, 'Cliente R23i Dos, S.L.', 'Calle Inventada 2', '28000', 'Madrid', null);
  insert into _r23i values ('p1', v_p1::text), ('p2', v_p2::text);
  insert into _r23i values ('705', public._conta_cobro_cuenta(v_e, '70500000', 'Prestaciones de servicios', 'Prueba R23i')::text);
  -- Lo que pone conta_qbo_emitir antes de emitir: la 477 del 21 % y la 430 de cada cliente.
  insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
  select v_acc, v_e, public._conta_cobro_cuenta(v_e, '47700000', 'IVA repercutido 21 %', 'Prueba R23i'), 'tax_rate', t.id::text, 'repercutido', 'manual'
    from public.tax_rate t where t.is_system and t.code = 'iva_general' and t.rate = 21
  on conflict (company_id, entity, entity_id, role) do nothing;
  perform public._conta_cobro_cuenta_cliente(v_e, v_p1, 'Prueba R23i');
  perform public._conta_cobro_cuenta_cliente(v_e, v_p2, 'Prueba R23i');
end $$;

-- Las dos facturas, emitidas como usuario (a1) con las piezas de siempre.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare e uuid := (select v::uuid from _r23i where k = 'empresa'); v_tipo uuid; v_705 uuid; v_g jsonb; p text;
begin
  select id into v_tipo from public.tax_rate where is_system and code = 'iva_general' and rate = 21 limit 1;
  v_705 := (select v::uuid from _r23i where k = '705');
  foreach p in array array['p1', 'p2'] loop
    v_g := public.conta_venta_guardar(e, null, jsonb_build_object('cliente_id', (select v from _r23i where k = p), 'fecha', (now() at time zone 'Europe/Madrid')::date, 'serie', '8'),
      jsonb_build_array(jsonb_build_object('concepto', 'Gestoría', 'cantidad', 1, 'precio', 100, 'descuento', 0, 'tipo_id', v_tipo, 'cuenta_id', v_705)), 'Prueba R23i');
    perform public.conta_venta_emitir((v_g->>'id')::uuid, 'Prueba R23i');
    insert into _r23i values ('f' || p, v_g->>'id');
  end loop;
end $$;
reset role;
-- Su PDF guardado y su sitio en las emitidas del mes (como postgres: lo escriben otras funciones; el disparador de la
-- relación del R23f es de la emisión, no de esto).
do $$
declare e uuid := (select v::uuid from _r23i where k = 'empresa'); f uuid; c int := 921; p text;
begin
  foreach p in array array['p1', 'p2'] loop
    f := (select v::uuid from _r23i where k = 'f' || p);
    update public.customer_invoice set pdf_path = account_id || '/ventas/' || id || '/0000000000000000.pdf', pdf_sha256 = repeat('0', 64), pdf_bytes = 1000 where id = f;
    set local session_replication_role = replica;
    insert into public.conta_factura_sumied_emitida (company_id, account_id, mes, serie, cliente, invoice_id, prueba, emitida_por)
    values (e, 'c01a0000-0000-4000-8000-00000000000a', '2031-11', '8', c, f, false, 'Prueba R23i');
    set local session_replication_role = origin;
    c := c + 1;
  end loop;
end $$;

create function pg_temp.para(sql text, como text) returns boolean language plpgsql as $$
begin
  begin execute sql; exception when others then
    if sqlerrm not like como then raise notice 'PRUEBA R23i · dijo: %', sqlerrm; end if;
    return sqlerrm like como;
  end;
  return false;
end $$;
grant execute on function pg_temp.para(text, text) to authenticated, service_role;

-- 1 · Recién aplicado: apagado, y no se apunta nada ------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare e uuid := (select v::uuid from _r23i where k = 'empresa'); r jsonb; f1 uuid := (select v::uuid from _r23i where k = 'fp1');
begin
  r := public.conta_envio_facturas_del_mes(e, '2031-11');
  if (r->'ajuste'->>'encendido')::boolean or jsonb_array_length(r->'facturas') <> 2 then raise exception 'PRUEBA R23i · 1: la lista no dice apagado o no tiene las dos (%).', r; end if;
  if r->'facturas'->0->>'correo' <> 'Uno@Ejemplo.TEST' or not (r->'facturas'->0->>'correo_vale')::boolean or r->'facturas'->1->>'correo' is not null
     or not (r->'facturas'->0->>'con_pdf')::boolean then
    raise exception 'PRUEBA R23i · 1: la lista no trae el correo de la ficha o el PDF (%).', r->'facturas';
  end if;
  if not pg_temp.para(format('select public.conta_envio_factura_empezar(%L)', f1), '%está apagado en esta empresa%') then raise exception 'PRUEBA R23i · 1: apagado, empieza un envío.'; end if;
  if exists (select 1 from public.conta_factura_envio) then raise exception 'PRUEBA R23i · 1: apagado, ha apuntado algo.'; end if;
  raise notice 'PRUEBA R23i · 1: recién aplicado, la lista dice apagado (2 facturas, el correo de la ficha y su PDF) y no se puede empezar ningún envío.';
end $$;

-- 2 · Encender: el encargado no; el administrador sí ----------------------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a6', 'role', 'authenticated')::text, true);
do $$
declare e uuid := (select v::uuid from _r23i where k = 'empresa');
begin
  if not pg_temp.para(format('select public.conta_envio_facturas_encender(%L, true)', e), '%Solo un administrador%') then raise exception 'PRUEBA R23i · 2: un encargado enciende el envío.'; end if;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare e uuid := (select v::uuid from _r23i where k = 'empresa'); r jsonb;
begin
  r := public.conta_envio_facturas_encender(e, true, 'Prueba R23i');
  if not (r->>'encendido')::boolean or not (public.conta_envio_facturas_del_mes(e, '2031-11')->'ajuste'->>'encendido')::boolean then raise exception 'PRUEBA R23i · 2: no se enciende (%).', r; end if;
  raise notice 'PRUEBA R23i · 2: un encargado no puede encender; el administrador, sí: «%».', r->>'frase';
  -- R23s · Al nacer sale por Gmail y, sin conectar, no empieza nada.
  if public.conta_envio_facturas_del_mes(e, '2031-11')->'ajuste'->>'via' <> 'gmail'
     or public.conta_envio_facturas_del_mes(e, '2031-11')->'ajuste'->'gmail'->>'estado' <> 'sin_conectar' then
    raise exception 'PRUEBA R23s · 2: al nacer no sale por Gmail sin conectar (%).', public.conta_envio_facturas_del_mes(e, '2031-11')->'ajuste';
  end if;
  if not pg_temp.para(format('select public.conta_envio_factura_empezar(%L)', (select v from _r23i where k = 'fp1')), '%Gmail de la empresa no está conectado%') then
    raise exception 'PRUEBA R23s · 2: por Gmail sin conectar, empieza un envío.';
  end if;
  if exists (select 1 from public.conta_factura_envio) then raise exception 'PRUEBA R23s · 2: sin Gmail, ha apuntado algo.'; end if;
  r := public.conta_envio_facturas_via(e, 'resend', 'Prueba R23i');
  raise notice 'PRUEBA R23s · 2: al nacer sale por el Gmail de la empresa y, sin conectar, no se apunta nada. Para los pasos 3 y 4: «%».', r->>'frase';
end $$;

-- 3 · Encendido: empezar, resultado, reenviar; sin correo, no -------------------------------------------------------------------
do $$
declare f1 uuid := (select v::uuid from _r23i where k = 'fp1'); f2 uuid := (select v::uuid from _r23i where k = 'fp2'); r jsonb;
begin
  r := public.conta_envio_factura_empezar(f1, false, 'Prueba R23i');
  if r->>'para' <> 'uno@ejemplo.test' or r->>'pdf_path' not like '%/0000000000000000.pdf' or r->>'mes' <> '2031-11' then raise exception 'PRUEBA R23i · 3: empezar no da el correo de la ficha y el PDF guardado (%).', r; end if;
  insert into _r23i values ('envio1', r->>'envio');
  if not pg_temp.para(format('select public.conta_envio_factura_empezar(%L)', f1), '%ya se está enviando%') then raise exception 'PRUEBA R23i · 3: dos envíos a la vez de la misma factura.'; end if;
  if not pg_temp.para(format('select public.conta_envio_factura_empezar(%L)', f2), '%no tiene correo en su ficha%') then raise exception 'PRUEBA R23i · 3: sin correo en la ficha, empieza.'; end if;
end $$;
-- 4 · Lo del servidor, solo con service_role.
do $$
begin
  if not pg_temp.para(format('select public.conta_envio_factura_resultado(%L, true, %L, null, null, null)', (select v from _r23i where k = 'envio1'), 'id-prov-1'), '%permission denied%') then
    raise exception 'PRUEBA R23i · 4: un usuario apunta el resultado de un envío.';
  end if;
  if not pg_temp.para('select public.conta_envio_factura_aviso(''id-prov-1'', ''email.delivered'')', '%permission denied%') then raise exception 'PRUEBA R23i · 4: un usuario apunta un aviso.'; end if;
end $$;
reset role;
set local role service_role;
do $$
declare v_id uuid := (select x.v::uuid from _r23i x where x.k = 'envio1');
begin
  perform public.conta_envio_factura_resultado(v_id, true, 'id-prov-1', null, '"Prueba vía Sumied" <facturas@sumied.com>', 'Factura 2031/8/1 · noviembre de 2031', 'resend');
end $$;
reset role;
do $$
declare f1 uuid := (select v::uuid from _r23i where k = 'fp1'); x record;
begin
  select estado, proveedor_id, remitente into x from public.conta_factura_envio where invoice_id = f1;
  if x.estado <> 'enviada' or x.proveedor_id <> 'id-prov-1' or (select sent_at from public.customer_invoice where id = f1) is null
     or not exists (select 1 from public.customer_invoice_event where invoice_id = f1 and kind = 'enviada') then
    raise exception 'PRUEBA R23i · 3: el resultado no queda apuntado (%).', row_to_json(x);
  end if;
end $$;
set local role authenticated;
do $$
declare f1 uuid := (select v::uuid from _r23i where k = 'fp1'); r jsonb;
begin
  if not pg_temp.para(format('select public.conta_envio_factura_empezar(%L)', f1), '%ya se envió%') then raise exception 'PRUEBA R23i · 3: ya enviada, se vuelve a enviar sin «Reenviar».'; end if;
  r := public.conta_envio_factura_empezar(f1, true, 'Prueba R23i');
  insert into _r23i values ('envio2', r->>'envio');
  raise notice 'PRUEBA R23i · 3: encendido, la 921 empieza con el correo de la ficha (%) y su PDF guardado, queda enviada con su id del proveedor; sin «Reenviar» no se repite, con él sí; la 922, sin correo, no empieza.', r->>'para';
end $$;
reset role;
set local role service_role;
do $$
declare v_id uuid := (select y.v::uuid from _r23i y where y.k = 'envio2');
begin
  perform public.conta_envio_factura_resultado(v_id, true, 'id-prov-2', null, 'r', 'a');
  if not public.conta_envio_factura_aviso('id-prov-2', 'email.bounced', '{"motivo": "El buzón no existe"}') then raise exception 'PRUEBA R23i · 4: el rebote no encuentra su envío.'; end if;
  perform public.conta_envio_factura_aviso('id-prov-2', 'email.delivered', '{}');
  if public.conta_envio_factura_aviso('id-de-nadie', 'email.bounced', '{}') then raise exception 'PRUEBA R23i · 4: un aviso de otro correo encuentra envío.'; end if;
end $$;
reset role;

do $$
declare x record;
begin
  select estado, motivo, jsonb_array_length(avisos) n into x from public.conta_factura_envio where id = (select y.v::uuid from _r23i y where y.k = 'envio2');
  if x.estado is distinct from 'rebotada' or x.motivo is distinct from 'El buzón no existe' or x.n is distinct from 2 then raise exception 'PRUEBA R23i · 4: el rebote no queda o lo tapa el entregado (%).', row_to_json(x); end if;
  raise notice 'PRUEBA R23i · 4: el resultado y los avisos, solo con service_role; el rebote queda («%») y el «entregado» de después no lo tapa.', x.motivo;
end $$;

-- 4b · R23s · Por el Gmail de la empresa -----------------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a6', 'role', 'authenticated')::text, true);
do $$
declare e uuid := (select v::uuid from _r23i where k = 'empresa');
begin
  if not pg_temp.para(format('select public.conta_envio_facturas_via(%L, %L)', e, 'gmail'), '%Solo un administrador%') then raise exception 'PRUEBA R23s · 4b: un encargado cambia por dónde sale.'; end if;
  if not pg_temp.para('select count(*) from public.conta_envio_gmail', '%permission denied%') then raise exception 'PRUEBA R23s · 4b: un usuario lee la conexión con Gmail.'; end if;
  if not pg_temp.para(format('select public.conta_envio_gmail_secreto(%L)', e), '%permission denied%') then raise exception 'PRUEBA R23s · 4b: un usuario lee el permiso de Google.'; end if;
  if not pg_temp.para(format('select public.conta_envio_gmail_secreto_poner(%L, %L)', e, 'x'), '%permission denied%') then raise exception 'PRUEBA R23s · 4b: un usuario guarda un permiso de Google.'; end if;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select public.conta_envio_facturas_via((select v::uuid from _r23i where k = 'empresa'), 'gmail', 'Prueba R23i');
reset role;
-- Lo que deja la función conta-envio-gmail al volver de Google (con la clave de servicio): conectada, el permiso en el Vault,
-- la dirección escrita y el correo de prueba mandado.
set local role service_role;
do $$
declare e uuid := (select v::uuid from _r23i where k = 'empresa');
begin
  insert into public.conta_envio_gmail (company_id, account_id, estado, desde, prueba_para, prueba_at, conectado_at, conectado_por)
  values (e, 'c01a0000-0000-4000-8000-00000000000a', 'conectada', 'facturas@ejemplo.test', 'contacto@ejemplo.test', now(), now(), 'Prueba R23i');
  perform public.conta_envio_gmail_secreto_poner(e, 'permiso-inventado-r23s');
  if public.conta_envio_gmail_secreto(e) <> 'permiso-inventado-r23s' then raise exception 'PRUEBA R23s · 4b: el permiso no queda en el Vault.'; end if;
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a6', 'role', 'authenticated')::text, true);
do $$
declare e uuid := (select v::uuid from _r23i where k = 'empresa'); f1 uuid := (select v::uuid from _r23i where k = 'fp1'); r jsonb;
begin
  if not pg_temp.para(format('select public.conta_envio_factura_empezar(%L, true)', f1), '%Falta comprobar desde qué dirección%') then raise exception 'PRUEBA R23s · 4b: sin comprobar la dirección, empieza.'; end if;
  r := public.conta_envio_gmail_comprobar(e, true, 'Prueba R23i');
  r := public.conta_envio_facturas_del_mes(e, '2031-11')->'ajuste'->'gmail';
  if r->>'estado' <> 'conectada' or r->>'desde' <> 'facturas@ejemplo.test' or r->>'comprobado_at' is null or r::text like '%permiso-inventado%' then
    raise exception 'PRUEBA R23s · 4b: la pantalla no ve la conexión comprobada, o ve el permiso (%).', r;
  end if;
  r := public.conta_envio_factura_empezar(f1, true, 'Prueba R23i');
  if r->>'via' <> 'gmail' or r->>'gmail_desde' <> 'facturas@ejemplo.test' then raise exception 'PRUEBA R23s · 4b: empezar no dice que sale por Gmail y desde dónde (%).', r; end if;
  insert into _r23i values ('envio3', r->>'envio');
end $$;
reset role;
set local role service_role;
do $$
declare e uuid := (select v::uuid from _r23i where k = 'empresa'); v_id uuid := (select y.v::uuid from _r23i y where y.k = 'envio3');
begin
  perform public.conta_envio_factura_resultado(v_id, true, 'id-gmail-1', null, '"Prueba" <facturas@ejemplo.test>', 'a', 'gmail');
  if (select proveedor from public.conta_factura_envio where id = v_id) <> 'gmail' then raise exception 'PRUEBA R23s · 4b: el envío no dice que salió por Gmail.'; end if;
  -- Google retira el permiso: volver a conectar, y el permiso fuera del Vault.
  if not public.conta_envio_gmail_quitar(e, 'reconectar', 'Google ya no deja') then raise exception 'PRUEBA R23s · 4b: no había permiso que quitar.'; end if;
  if public.conta_envio_gmail_secreto(e) is not null then raise exception 'PRUEBA R23s · 4b: el permiso retirado sigue en el Vault.'; end if;
end $$;
reset role;
set local role authenticated;
do $$
declare e uuid := (select v::uuid from _r23i where k = 'empresa'); f1 uuid := (select v::uuid from _r23i where k = 'fp1'); n int := (select count(*) from public.conta_factura_envio);
begin
  if public.conta_envio_facturas_del_mes(e, '2031-11')->'ajuste'->'gmail'->>'estado' <> 'reconectar' then raise exception 'PRUEBA R23s · 4b: la pantalla no dice «volver a conectar».'; end if;
  if not pg_temp.para(format('select public.conta_envio_factura_empezar(%L, true)', f1), '%Vuelve a conectar%') then raise exception 'PRUEBA R23s · 4b: con el permiso retirado, empieza.'; end if;
  if (select count(*) from public.conta_factura_envio) <> n then raise exception 'PRUEBA R23s · 4b: con el permiso retirado, ha apuntado algo.'; end if;
end $$;
reset role;
set local role service_role;
do $$
declare e uuid := (select v::uuid from _r23i where k = 'empresa');
begin
  perform public.conta_envio_gmail_quitar(e, 'sin_conectar', null, 'Prueba R23i');
  if (select estado || '·' || coalesce(desde, '-') from public.conta_envio_gmail where company_id = e) <> 'sin_conectar·-' then raise exception 'PRUEBA R23s · 4b: desconectar no la deja sin conectar.'; end if;
  raise notice 'PRUEBA R23s · 4b: por Gmail, sin comprobar la dirección no sale; comprobada, empieza «desde facturas@ejemplo.test»; con el permiso retirado, «volver a conectar» y no sale; desconectar lo borra. Un usuario no lee la conexión ni el permiso.';
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select public.conta_envio_facturas_via((select v::uuid from _r23i where k = 'empresa'), 'resend', 'Prueba R23i');
reset role;

-- 5 · El texto ---------------------------------------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a6', 'role', 'authenticated')::text, true);
do $$
declare e uuid := (select v::uuid from _r23i where k = 'empresa'); r jsonb;
begin
  if not pg_temp.para(format('select public.conta_envio_facturas_texto_guardar(%L, %L, %L)', e, 'Factura {numero} por {importe}', 'Hola'), '%{importe}%') then
    raise exception 'PRUEBA R23i · 5: se guarda una marca que no existe.';
  end if;
  if not pg_temp.para(format('select public.conta_envio_facturas_texto_guardar(%L, %L, %L, %L)', e, 'a', 'b', 'no es un correo'), '%remitente no vale%') then
    raise exception 'PRUEBA R23i · 5: se guarda un remitente que no vale.';
  end if;
  r := public.conta_envio_facturas_texto_guardar(e, 'Factura {numero} · {mes}', 'Hola, {cliente}: {empresa}', null, 'Contacto@Ejemplo.test', 'Prueba R23i');
  r := public.conta_envio_facturas_del_mes(e, '2031-11');
  if r->'ajuste'->>'asunto' <> 'Factura {numero} · {mes}' or r->'ajuste'->>'responder_a' <> 'contacto@ejemplo.test' then raise exception 'PRUEBA R23i · 5: el texto no se guarda (%).', r->'ajuste'; end if;
  raise notice 'PRUEBA R23i · 5: una marca que no existe o un remitente que no vale no se guardan; el texto con sus cuatro marcas, sí (un encargado).';
end $$;

-- 6 · Apagado otra vez ------------------------------------------------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare e uuid := (select v::uuid from _r23i where k = 'empresa'); f1 uuid := (select v::uuid from _r23i where k = 'fp1'); n int := (select count(*) from public.conta_factura_envio);
begin
  perform public.conta_envio_facturas_encender(e, false, 'Prueba R23i');
  if not pg_temp.para(format('select public.conta_envio_factura_empezar(%L, true)', f1), '%está apagado en esta empresa%') then raise exception 'PRUEBA R23i · 6: apagado, se reenvía.'; end if;
  if (select count(*) from public.conta_factura_envio) <> n then raise exception 'PRUEBA R23i · 6: apagado, ha apuntado algo.'; end if;
  raise notice 'PRUEBA R23i · 6: apagado otra vez, no se puede enviar ni reenviar nada.';
end $$;
reset role;

-- 7 · La vuelta atrás --------------------------------------------------------------------------------------------------------
\i supabase/vuelta-atras/20261130T2000_r23i_enviar_facturas.down.sql
do $$ begin
  if to_regclass('public.conta_factura_envio') is not null or to_regclass('public.conta_envio_facturas_ajuste') is not null
     or to_regprocedure('public.conta_envio_factura_empezar(uuid,boolean,text)') is not null or to_regclass('public.conta_envio_gmail') is not null
     or exists (select 1 from vault.secrets where name like 'gmail:%:renovacion') then
    raise exception 'PRUEBA R23i · 7: la vuelta atrás no lo quita todo.';
  end if;
  raise notice 'PRUEBA R23i · 7: la vuelta atrás quita las dos tablas y las funciones; las facturas no se tocan.';
end $$;

rollback;
