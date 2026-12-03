-- supabase/staging/sql/20261203_a16_nombre_remitente_prueba.sql
--
-- SOLO STAGING. Prueba del A16 (20261203T0145_a16_nombre_remitente). Todo en una transacción con ROLLBACK: staging no
-- cambia. Nombra los objetos que cambia: public.conta_envio_facturas_del_mes(uuid,text) y
-- public.conta_envio_factura_empezar(uuid,boolean,text).
--
-- En la primera empresa de la cuenta A, con todo INVENTADO (T11): un cliente con correo en su ficha y una factura emitida
-- en la serie 8 de 2031-11 con su PDF guardado (como la prueba del R23i), el envío encendido y el Gmail conectado y
-- comprobado. Los caminos:
--   0. La forma: una sola firma de cada una, sus permisos (anon no; authenticated sí).
--   1. Sin nombre: la pantalla no trae ninguno y la puerta del envío da «gmail_nombre» null (sale el de la empresa).
--   2. Un encargado pone «Asesoría Inventada, S.L.» (con coma y acento): la pantalla lo trae con quién y cuándo, y la
--      puerta del envío lo da. El nombre de la empresa («empresa») no cambia.
--   3. Lo que no vale: 71 letras, un salto de línea, un carácter de control; 70 letras, sí. Los espacios de más se quitan.
--   4. Vacío: vuelve a null (sale el de la empresa), con su traza.
--   5. Un usuario de otra cuenta no lo cambia.
--   6. La vuelta atrás: las dos funciones de antes, sin la función nueva ni las columnas.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA A16: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
create temp table _a16 (k text primary key, v text) on commit drop;
grant all on _a16 to authenticated, service_role;

-- 0 · La forma ---------------------------------------------------------------------------------
do $$
declare f text;
begin
  foreach f in array array['public.conta_envio_facturas_del_mes(uuid,text)', 'public.conta_envio_factura_empezar(uuid,boolean,text)', 'public.conta_envio_gmail_nombre(uuid,text,text)'] loop
    if to_regprocedure(f) is null then raise exception 'PRUEBA A16 · 0: falta %.', f; end if;
    if has_function_privilege('anon', f, 'execute') then raise exception 'PRUEBA A16 · 0: anon puede ejecutar %.', f; end if;
    if not has_function_privilege('authenticated', f, 'execute') then raise exception 'PRUEBA A16 · 0: authenticated no puede ejecutar %.', f; end if;
  end loop;
  if (select count(*) from pg_proc where proname in ('conta_envio_facturas_del_mes', 'conta_envio_factura_empezar', 'conta_envio_gmail_nombre')) <> 3 then
    raise exception 'PRUEBA A16 · 0: más de una firma (regla 2).';
  end if;
  if strpos(pg_get_functiondef('public.conta_envio_factura_empezar(uuid,boolean,text)'::regprocedure), 'gmail_nombre') = 0 then raise exception 'PRUEBA A16 · 0: falta la 20261203T0145.'; end if;
  raise notice 'PRUEBA A16 · 0 bien: una sola firma de cada una y sus permisos.';
end $$;

-- Preparar (como postgres): la empresa, la ficha y la serie 8 (como la prueba del R23i).
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid; v_p1 uuid; v_plan text;
begin
  select c.id into v_e from public.company c where c.account_id = v_acc and exists (select 1 from public.company_account a where a.company_id = c.id) order by c.created_at limit 1;
  if v_e is null then
    select id into v_e from public.company where account_id = v_acc order by created_at limit 1;
    select plan into v_plan from public.pgc_account where plan = 'pymes' limit 1;
    insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source, created_by_name)
    values (v_acc, v_e, v_plan, '57200000', '572', 'Bancos (prueba A16)', 'own', 'manual', 'Prueba A16');
  end if;
  insert into _a16 values ('empresa', v_e::text);
  if not exists (select 1 from public.fiscal_year where company_id = v_e and (now() at time zone 'Europe/Madrid')::date between starts_on and ends_on) then
    insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on)
    values (v_acc, v_e, extract(year from now())::text, date_trunc('year', now())::date, (date_trunc('year', now()) + interval '1 year - 1 day')::date);
  end if;
  update public.company set tax_id = coalesce(tax_id, 'B00000000') where id = v_e;
  insert into public.invoice_series (account_id, company_id, code, name, doc_type, digits, reset_yearly, starts_at, is_active)
  values (v_acc, v_e, '8', 'Serie 8 (prueba A16)', 'invoice', 6, true, 1, true)
  on conflict (company_id, code) do update set is_active = true;
  insert into public.party (account_id, name, tax_id) values (v_acc, 'Cliente A16 Uno', 'B00000931') returning id into v_p1;
  insert into public.customer_fiscal (party_id, account_id, legal_name, fiscal_street, fiscal_postal_code, fiscal_city, email)
  values (v_p1, v_acc, 'Cliente A16 Uno, S.L.', 'Calle Inventada 1', '28000', 'Madrid', 'uno@ejemplo.test');
  insert into _a16 values ('p1', v_p1::text);
  insert into _a16 values ('705', public._conta_cobro_cuenta(v_e, '70500000', 'Prestaciones de servicios', 'Prueba A16')::text);
  insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
  select v_acc, v_e, public._conta_cobro_cuenta(v_e, '47700000', 'IVA repercutido 21 %', 'Prueba A16'), 'tax_rate', t.id::text, 'repercutido', 'manual'
    from public.tax_rate t where t.is_system and t.code = 'iva_general' and t.rate = 21
  on conflict (company_id, entity, entity_id, role) do nothing;
  perform public._conta_cobro_cuenta_cliente(v_e, v_p1, 'Prueba A16');
end $$;

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare e uuid := (select v::uuid from _a16 where k = 'empresa'); v_tipo uuid; v_g jsonb;
begin
  select id into v_tipo from public.tax_rate where is_system and code = 'iva_general' and rate = 21 limit 1;
  v_g := public.conta_venta_guardar(e, null, jsonb_build_object('cliente_id', (select v from _a16 where k = 'p1'), 'fecha', (now() at time zone 'Europe/Madrid')::date, 'serie', '8'),
    jsonb_build_array(jsonb_build_object('concepto', 'Gestoría', 'cantidad', 1, 'precio', 100, 'descuento', 0, 'tipo_id', v_tipo, 'cuenta_id', (select v::uuid from _a16 where k = '705'))), 'Prueba A16');
  perform public.conta_venta_emitir((v_g->>'id')::uuid, 'Prueba A16');
  insert into _a16 values ('f1', v_g->>'id');
  perform public.conta_envio_facturas_encender(e, true, 'Prueba A16');
  perform public.conta_envio_facturas_via(e, 'gmail', 'Prueba A16');
end $$;
reset role;
do $$
declare e uuid := (select v::uuid from _a16 where k = 'empresa'); f uuid := (select v::uuid from _a16 where k = 'f1');
begin
  update public.customer_invoice set pdf_path = account_id || '/ventas/' || id || '/0000000000000000.pdf', pdf_sha256 = repeat('0', 64), pdf_bytes = 1000 where id = f;
  set local session_replication_role = replica;
  insert into public.conta_factura_sumied_emitida (company_id, account_id, mes, serie, cliente, invoice_id, prueba, emitida_por)
  values (e, 'c01a0000-0000-4000-8000-00000000000a', '2031-11', '8', 931, f, false, 'Prueba A16');
  set local session_replication_role = origin;
  -- Lo que deja conta-envio-gmail al volver de Google y comprobar la dirección.
  insert into public.conta_envio_gmail (company_id, account_id, estado, desde, prueba_para, prueba_at, desde_comprobado_at, desde_comprobado_por, conectado_at, conectado_por)
  values (e, 'c01a0000-0000-4000-8000-00000000000a', 'conectada', 'facturas@ejemplo.test', 'contacto@ejemplo.test', now(), now(), 'Prueba A16', now(), 'Prueba A16')
  on conflict (company_id) do update set estado = 'conectada', desde = excluded.desde, desde_comprobado_at = now(), nombre_remitente = null;
end $$;

create function pg_temp.para(sql text, como text) returns boolean language plpgsql as $$
begin
  begin execute sql; exception when others then
    if sqlerrm not like como then raise notice 'PRUEBA A16 · dijo: %', sqlerrm; end if;
    return sqlerrm like como;
  end;
  return false;
end $$;
grant execute on function pg_temp.para(text, text) to authenticated, service_role;

-- 1 a 4 · Como encargado (a6) -------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a6', 'role', 'authenticated')::text, true);
do $$
declare e uuid := (select v::uuid from _a16 where k = 'empresa'); f1 uuid := (select v::uuid from _a16 where k = 'f1'); g jsonb; r jsonb; v_emp text;
begin
  -- 1 · Sin nombre.
  g := public.conta_envio_facturas_del_mes(e, '2031-11')->'ajuste'->'gmail';
  if not (g ? 'nombre_remitente') or g->>'nombre_remitente' is not null then raise exception 'PRUEBA A16 · 1: sin nombre, la pantalla trae uno (%).', g; end if;
  r := public.conta_envio_factura_empezar(f1, true, 'Prueba A16');
  if r->>'via' <> 'gmail' or not (r ? 'gmail_nombre') or r->>'gmail_nombre' is not null then raise exception 'PRUEBA A16 · 1: sin nombre, la puerta da uno (%).', r; end if;
  v_emp := r->>'empresa';
  insert into _a16 values ('empresa_nombre', v_emp);
  raise notice 'PRUEBA A16 · 1 bien: sin nombre, sale el de la empresa (%).', v_emp;
end $$;
-- El envío de antes queda «enviando»: se echa una hora atrás (como postgres) para poder empezar otro.
reset role;
update public.conta_factura_envio set creado_at = creado_at - interval '1 hour' where invoice_id = (select v::uuid from _a16 where k = 'f1');
set local role authenticated;
do $$
declare e uuid := (select v::uuid from _a16 where k = 'empresa'); f1 uuid := (select v::uuid from _a16 where k = 'f1'); g jsonb; r jsonb;
  v_emp text := (select v from _a16 where k = 'empresa_nombre');
begin

  -- 2 · Con coma y acento.
  r := public.conta_envio_gmail_nombre(e, '  Asesoría   Inventada, S.L. ', 'Prueba A16');
  g := public.conta_envio_facturas_del_mes(e, '2031-11')->'ajuste'->'gmail';
  if g->>'nombre_remitente' <> 'Asesoría Inventada, S.L.' or g->>'nombre_remitente_por' <> 'Prueba A16' or g->>'nombre_remitente_at' is null then
    raise exception 'PRUEBA A16 · 2: la pantalla no trae el nombre con su traza (%).', g;
  end if;
  r := public.conta_envio_factura_empezar(f1, true, 'Prueba A16');
  if r->>'gmail_nombre' <> 'Asesoría Inventada, S.L.' or r->>'empresa' is distinct from v_emp then
    raise exception 'PRUEBA A16 · 2: la puerta no da el nombre, o cambia el de la empresa (%).', r;
  end if;
  raise notice 'PRUEBA A16 · 2 bien: «%», con quién y cuándo; la empresa sigue siendo «%».', g->>'nombre_remitente', r->>'empresa';

  -- 3 · Lo que no vale.
  if not pg_temp.para(format('select public.conta_envio_gmail_nombre(%L, %L)', e, repeat('a', 71)), '%demasiado largo%') then raise exception 'PRUEBA A16 · 3: 71 letras valen.'; end if;
  if not pg_temp.para(format('select public.conta_envio_gmail_nombre(%L, %L)', e, 'Uno' || chr(10) || 'Bcc: otro@ejemplo.test'), '%una sola línea%') then raise exception 'PRUEBA A16 · 3: un salto de línea vale.'; end if;
  if not pg_temp.para(format('select public.conta_envio_gmail_nombre(%L, %L)', e, 'Uno' || chr(13) || 'Dos'), '%una sola línea%') then raise exception 'PRUEBA A16 · 3: un retorno vale.'; end if;
  if not pg_temp.para(format('select public.conta_envio_gmail_nombre(%L, %L)', e, 'Uno' || chr(27) || 'Dos'), '%caracteres%') then raise exception 'PRUEBA A16 · 3: un carácter de control vale.'; end if;
  if (public.conta_envio_facturas_del_mes(e, '2031-11')->'ajuste'->'gmail'->>'nombre_remitente') <> 'Asesoría Inventada, S.L.' then raise exception 'PRUEBA A16 · 3: lo que no vale ha cambiado el nombre.'; end if;
  r := public.conta_envio_gmail_nombre(e, repeat('ñ', 70), 'Prueba A16');
  if char_length(r->>'nombre') <> 70 then raise exception 'PRUEBA A16 · 3: 70 letras no valen (%).', r; end if;
  raise notice 'PRUEBA A16 · 3 bien: 71 letras, un salto de línea, un retorno y un carácter de control no valen; 70 letras, sí.';

  -- 4 · Vacío: el de la empresa.
  r := public.conta_envio_gmail_nombre(e, '   ', 'Prueba A16 vacío');
  g := public.conta_envio_facturas_del_mes(e, '2031-11')->'ajuste'->'gmail';
  if g->>'nombre_remitente' is not null or g->>'nombre_remitente_por' <> 'Prueba A16 vacío' then raise exception 'PRUEBA A16 · 4: vacío no vuelve al de la empresa (%).', g; end if;
  raise notice 'PRUEBA A16 · 4 bien: vacío, sale el de la empresa («%»).', r->>'frase';
end $$;

-- 5 · Otra cuenta no lo cambia --------------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
do $$
declare e uuid := (select v::uuid from _a16 where k = 'empresa');
begin
  if not pg_temp.para(format('select public.conta_envio_gmail_nombre(%L, %L)', e, 'Otro'), '%Esa empresa no está%') then raise exception 'PRUEBA A16 · 5: otra cuenta cambia el nombre.'; end if;
  raise notice 'PRUEBA A16 · 5 bien: otra cuenta no lo cambia.';
end $$;
reset role;

-- 6 · La vuelta atrás ------------------------------------------------------------------------------
\i supabase/vuelta-atras/20261203T0145_a16_nombre_remitente.down.sql
do $$ begin
  if to_regprocedure('public.conta_envio_gmail_nombre(uuid,text,text)') is not null then raise exception 'PRUEBA A16 · 6: sigue la función nueva.'; end if;
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_envio_gmail' and column_name like 'nombre_remitente%') then
    raise exception 'PRUEBA A16 · 6: siguen las columnas.';
  end if;
  if strpos(pg_get_functiondef('public.conta_envio_factura_empezar(uuid,boolean,text)'::regprocedure), 'gmail_nombre') > 0
     or strpos(pg_get_functiondef('public.conta_envio_facturas_del_mes(uuid,text)'::regprocedure), 'nombre_remitente') > 0 then
    raise exception 'PRUEBA A16 · 6: la vuelta atrás tiene que dejar las funciones del R23i.';
  end if;
  raise notice 'PRUEBA A16 · 6 bien: vuelta atrás, las funciones del R23i, sin la nueva ni las columnas.';
end $$;

rollback;
