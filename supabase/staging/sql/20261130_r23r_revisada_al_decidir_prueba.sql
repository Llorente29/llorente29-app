-- supabase/staging/sql/20261130_r23r_revisada_al_decidir_prueba.sql
--
-- SOLO STAGING. Prueba del R23r (20261130T2340): una factura cuyo cambio viene de una decisión de una persona cuenta como
-- revisada por ella («Revisada al decidir: …»); la que cambia sola, no. Todo en una transacción con ROLLBACK. Nombra lo
-- que cambia: public.conta_cegid_incidencia, public.conta_factura_correccion, public.conta_factura_suplido y
-- public.conta_qbo_cambio_cliente (sus disparadores nuevos) y public.conta_factura_revision (dos columnas nuevas).
--
-- En la gestoría del núcleo (semilla K02), todo inventado (T11), noviembre de 2026, serie 1:
--   1. 9101: «Está bien» con 72,60 €; después entra una línea de una decisión del banco → revisada al decidir, 133,10 €,
--      con la fecha de la decisión. Y otra vez: nada nuevo (no se repite).
--   2. 9102: nadie la ha mirado y su cobro entra solo → sin revisión.
--   3. 9103: nadie la ha mirado; sus líneas llegan con «Cambiar el cliente» desde la 9113 → revisada al decidir.
--   4. 9104: «Está bien» con 72,60 €; entra un cobro de GoCardless sin decisión → se queda la revisión de antes (en la
--      pantalla, «Ha cambiado»).
--   5. 9105: «Está bien»; después una corrección de una persona → revisada al decidir, el mismo total.
--   6. 9106: «Hay un error»; una corrección después → sigue con su error (sale en Pendientes).
--   6b. 9107: nadie la ha mirado y su cobro de GoCardless entra solo → sin revisión; una persona une su GoCardless a la
--      ficha (public.conta_cobro_cliente) → revisada al decidir. 9108: atada al código (public.conta_cegid_atado) en octubre,
--      antes del mes que se factura → no cuenta. 9109: «Juntar fichas» (public.conta_cliente_union) → revisada al decidir.
--   7. La vuelta atrás de la 2340 (sin disparadores ni funciones; las columnas se quedan) y la de la 2338 (las quita).
--   8. La 2350: public.conta_qbo_emitir pide el IVA de cada línea exacto (sin el céntimo de margen), y su vuelta atrás lo
--      devuelve. Emitir de verdad con la 2350 lo prueba otra vez 20261130_r23g_emitir_series_prueba.sql (en la lista de staging).
-- sin usuario: lo nuevo son disparadores y funciones internas (sin permiso para nadie): corren con lo que escriben los
-- botones y conta-cegid-mandar; aquí se escribe directo en las tablas para probar la regla.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA R23r: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_factura_revision' and column_name = 'por_decision') then
    raise exception 'PRUEBA R23r · 0: falta la 20261130T2340 (conta_factura_revision sin por_decision).';
  end if;
end $$;
set local statement_timeout = '120s';

do $$
declare
  v_acc constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2';
  r record; v_n int; v_ok boolean;
begin
  if not exists (select 1 from public.company where id = emp) then raise exception 'PRUEBA R23r: falta la empresa del núcleo (semilla K02).'; end if;

  -- Lo de antes: líneas mandadas hace dos horas y revisiones de hace una.
  alter table public.conta_cegid_incidencia disable trigger conta_r23r_revisada_al_decidir;
  insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, concepto, serie, texto, base, total, estado, mandada_at, mandada_por) values
    (emp, v_acc, 'PM0R23R0000000000000000001', '2026-11', 9101, '00001', '1', 'GESTORIA MENSUAL', 60, 72.6, 'mandada', now() - interval '2 hours', 'prueba-r23r@example.invalid'),
    (emp, v_acc, 'PM0R23R0000000000000000004', '2026-11', 9104, '00001', '1', 'GESTORIA MENSUAL', 60, 72.6, 'mandada', now() - interval '2 hours', 'prueba-r23r@example.invalid'),
    (emp, v_acc, 'PM0R23R0000000000000000005', '2026-11', 9105, '00001', '1', 'GESTORIA MENSUAL', 60, 72.6, 'mandada', now() - interval '2 hours', 'prueba-r23r@example.invalid'),
    (emp, v_acc, 'PM0R23R0000000000000000006', '2026-11', 9106, '00001', '1', 'GESTORIA MENSUAL', 60, 72.6, 'mandada', now() - interval '2 hours', 'prueba-r23r@example.invalid'),
    (emp, v_acc, 'PM0R23R0000000000000000003', '2026-11', 9103, '00001', '1', 'GESTORIA MENSUAL', 60, 72.6, 'mandada', now() - interval '2 hours', 'prueba-r23r@example.invalid');
  alter table public.conta_cegid_incidencia enable trigger conta_r23r_revisada_al_decidir;
  insert into public.conta_factura_revision (account_id, company_id, mes, serie, cliente, total, estado, frase, quien, at) values
    (v_acc, emp, '2026-11-01', '1', 9101, 72.6, 'bien', null, 'Persona de Prueba', now() - interval '1 hour'),
    (v_acc, emp, '2026-11-01', '1', 9104, 72.6, 'bien', null, 'Persona de Prueba', now() - interval '1 hour'),
    (v_acc, emp, '2026-11-01', '1', 9105, 72.6, 'bien', null, 'Persona de Prueba', now() - interval '1 hour'),
    (v_acc, emp, '2026-11-01', '1', 9106, 72.6, 'error', 'Mal', 'Persona de Prueba', now() - interval '1 hour');

  -- 1 · Una decisión del banco (escrita por una tanda) y su línea, mandada después.
  insert into public.conta_banco_decision (company_id, account_id, clave, decision, concepto, cliente, texto, quien, at)
  values (emp, v_acc, 'mov:00000000-0000-4000-8000-000000009101', 'facturar', '00001', 9101, 'Gestoría mensual', 'Prueba vía tanda (30/11)', now() - interval '30 minutes');
  insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, concepto, serie, texto, base, total, estado, origen_clave, parte, mandada_por)
  values (emp, v_acc, 'mov:00000000-0000-4000-8000-000000009101', '2026-11', 9101, '00001', '1', 'Gestoría mensual', 50, 60.5, 'mandada', 'mov:00000000-0000-4000-8000-000000009101', 'decision', 'prueba-r23r@example.invalid');
  select * into r from public.conta_factura_revision where company_id = emp and cliente = 9101 and sustituido_at is null;
  if r.por_decision is distinct from 'Revisada al decidir: un cobro del banco' or r.total <> 133.1 or r.estado <> 'bien'
     or r.decision_at <> (select at from public.conta_banco_decision where company_id = emp and clave = 'mov:00000000-0000-4000-8000-000000009101') then
    raise exception 'PRUEBA R23r · 1: la 9101 tenía que quedar revisada al decidir con 133,10 € y la fecha de la decisión, y es «%» con % (%).', r.por_decision, r.total, r.decision_at;
  end if;
  if r.quien is null or r.quien !~ 'Prueba vía tanda' then raise exception 'PRUEBA R23r · 1: quien es «%» (sin persona de la tanda se deja el de la decisión).', r.quien; end if;
  select count(*) into v_n from public.conta_factura_revision where company_id = emp and cliente = 9101;
  if v_n <> 2 then raise exception 'PRUEBA R23r · 1: tenía que haber 2 revisiones de la 9101 (la de antes, sustituida, y la nueva), y hay %.', v_n; end if;
  v_ok := public._conta_factura_revisar_por_decision(emp, '2026-11', '1', 9101);
  if v_ok then raise exception 'PRUEBA R23r · 1: sin nada nuevo, no se vuelve a escribir.'; end if;

  -- 2 · Un cobro que entra solo en una factura que nadie ha mirado.
  insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, concepto, serie, texto, base, total, estado)
  values (emp, v_acc, 'PM0R23R0000000000000000002', '2026-11', 9102, '00001', '1', 'GESTORIA MENSUAL', 60, 72.6, 'mandada');
  if exists (select 1 from public.conta_factura_revision where company_id = emp and cliente = 9102) then raise exception 'PRUEBA R23r · 2: la 9102 no la ha decidido nadie.'; end if;

  -- 3 · «Cambiar el cliente» de la 9113 a la 9103 (la línea ya estaba en la 9103 cuando se apunta el cambio).
  insert into public.conta_qbo_cambio_cliente (company_id, account_id, mes, serie, tipo, de, a, claves, cent, quien)
  values (emp, v_acc, '2026-11', '1', 'cambiar', 9113, 9103, array['PM0R23R0000000000000000003'], 7260, 'Persona de Prueba');
  select * into r from public.conta_factura_revision where company_id = emp and cliente = 9103 and sustituido_at is null;
  if r.por_decision is distinct from 'Revisada al decidir: pasar la factura del cliente 9113 al 9103' or r.total <> 72.6 or r.quien <> 'Persona de Prueba' then
    raise exception 'PRUEBA R23r · 3: la 9103 tenía que quedar revisada al decidir por la persona del cambio, y es «%» (%).', r.por_decision, r.quien;
  end if;

  -- 4 · Un cobro de GoCardless que entra solo en una factura revisada.
  insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, concepto, serie, texto, base, total, estado)
  values (emp, v_acc, 'PM0R23R0000000000000000014', '2026-11', 9104, '00001', '1', 'GESTORIA MENSUAL', 10, 12.1, 'mandada');
  select * into r from public.conta_factura_revision where company_id = emp and cliente = 9104 and sustituido_at is null;
  if r.por_decision is not null or r.total <> 72.6 then raise exception 'PRUEBA R23r · 4: la 9104 cambió sola y tenía que seguir con su revisión de 72,60 €.'; end if;

  -- 5 · Una corrección de una persona después de «Está bien».
  insert into public.conta_factura_correccion (account_id, company_id, mes, cliente, serie, clave, tipo, datos, quien)
  values (v_acc, emp, '2026-11-01', 9105, '1', 'PM0R23R0000000000000000005', 'servicio', '{"servicio": "gestoria", "mes": "2026-11"}', 'Persona de Prueba');
  select * into r from public.conta_factura_revision where company_id = emp and cliente = 9105 and sustituido_at is null;
  if r.por_decision is distinct from 'Revisada al decidir: corregir el servicio o el mes' or r.total <> 72.6 then
    raise exception 'PRUEBA R23r · 5: la 9105 tenía que quedar revisada al decidir por la corrección, y es «%».', r.por_decision;
  end if;

  -- 6 · Con «Hay un error», una corrección no la da por buena.
  insert into public.conta_factura_correccion (account_id, company_id, mes, cliente, serie, clave, tipo, datos, quien)
  values (v_acc, emp, '2026-11-01', 9106, '1', 'PM0R23R0000000000000000006', 'servicio', '{"servicio": "gestoria", "mes": "2026-11"}', 'Persona de Prueba');
  if (select estado from public.conta_factura_revision where company_id = emp and cliente = 9106 and sustituido_at is null) <> 'error' then
    raise exception 'PRUEBA R23r · 6: la 9106 tenía «Hay un error» y tenía que seguir así.';
  end if;

  -- 6b · Las decisiones sobre la ficha.
  insert into public.party (id, account_id, name) values
    ('c0f23e00-0000-4000-8000-000000009107', v_acc, 'Cliente de Prueba R23r Siete, S.L.'),
    ('c0f23e00-0000-4000-8000-000000009108', v_acc, 'Cliente de Prueba R23r Ocho, S.L.'),
    ('c0f23e00-0000-4000-8000-000000009109', v_acc, 'Cliente de Prueba R23r Nueve, S.L.'),
    ('c0f23e00-0000-4000-8000-000000009199', v_acc, 'Cliente de Prueba R23r Nueve (otra ficha), S.L.');
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente, forma_cobro) values
    (emp, 'c0f23e00-0000-4000-8000-000000009107', v_acc, 9107, 'gocardless'),
    (emp, 'c0f23e00-0000-4000-8000-000000009108', v_acc, 9108, 'gocardless'),
    (emp, 'c0f23e00-0000-4000-8000-000000009109', v_acc, 9109, 'gocardless');
  insert into public.conta_cegid_atado (company_id, account_id, party_id, codigo, como, quien, at)
  values (emp, v_acc, 'c0f23e00-0000-4000-8000-000000009108', 9108, 'a_mano', 'Persona de Prueba', '2026-10-15T10:00:00Z');
  insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, concepto, serie, texto, base, total, estado) values
    (emp, v_acc, 'PM0R23R0000000000000000007', '2026-11', 9107, '00001', '1', 'GESTORIA MENSUAL', 60, 72.6, 'mandada'),
    (emp, v_acc, 'PM0R23R0000000000000000008', '2026-11', 9108, '00001', '1', 'GESTORIA MENSUAL', 60, 72.6, 'mandada'),
    (emp, v_acc, 'PM0R23R0000000000000000009', '2026-11', 9109, '00001', '1', 'GESTORIA MENSUAL', 60, 72.6, 'mandada');
  if exists (select 1 from public.conta_factura_revision where company_id = emp and cliente in (9107, 9108, 9109)) then
    raise exception 'PRUEBA R23r · 6b: un cobro que entra solo no deja la factura revisada.';
  end if;
  update public.conta_cobro_cliente set gc_cliente_id = 'CU0R23R7', gc_casado_por = 'persona', updated_at = now(), updated_by_name = 'Persona de Prueba'
   where company_id = emp and codigo_cliente = 9107;
  select * into r from public.conta_factura_revision where company_id = emp and cliente = 9107 and sustituido_at is null;
  if r.por_decision is distinct from 'Revisada al decidir: unir su GoCardless a la ficha' or r.quien <> 'Persona de Prueba' then
    raise exception 'PRUEBA R23r · 6b: la 9107 tenía que quedar revisada al unir su GoCardless a la ficha, y es «%».', r.por_decision;
  end if;
  if exists (select 1 from public.conta_factura_revision where company_id = emp and cliente = 9108) then
    raise exception 'PRUEBA R23r · 6b: la 9108 se ató en octubre, antes del mes que se factura: no cuenta.';
  end if;
  insert into public.conta_cliente_union (account_id, company_id, kept_party_id, gone_party_id, motivo, porque_queda, antes, resumen, hecho_por_nombre)
  values (v_acc, emp, 'c0f23e00-0000-4000-8000-000000009109', 'c0f23e00-0000-4000-8000-000000009199', 'Prueba', 'Prueba', '{}', 'Prueba', 'Persona de Prueba');
  select * into r from public.conta_factura_revision where company_id = emp and cliente = 9109 and sustituido_at is null;
  if r.por_decision is distinct from 'Revisada al decidir: juntar dos fichas del cliente' then
    raise exception 'PRUEBA R23r · 6b: la 9109 tenía que quedar revisada al juntar sus fichas, y es «%».', r.por_decision;
  end if;

  raise notice 'PRUEBA R23r: las 6 en verde.';
end $$;

-- 7 · La vuelta atrás de la 2340, con revisiones al decidir dentro.
\i supabase/vuelta-atras/20261130T2340_r23r_revisada_al_decidir.down.sql
do $$ begin
  if exists (select 1 from pg_trigger where tgname = 'conta_r23r_revisada_al_decidir') then raise exception 'PRUEBA R23r · 7: la vuelta atrás deja algún disparador.'; end if;
  if to_regprocedure('public._conta_factura_decidida(uuid,text,text,integer)') is not null or to_regprocedure('public._conta_factura_revision_decision_tg()') is not null then
    raise exception 'PRUEBA R23r · 7: la vuelta atrás deja alguna función.';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_factura_revision' and column_name = 'por_decision') then
    raise exception 'PRUEBA R23r · 7: la vuelta atrás de la 2340 no toca las columnas (son de la 2338).';
  end if;
end $$;
-- La de la 2338: con revisiones al decidir, PARA; sin ellas, quita las columnas.
do $$ begin
  begin
    perform 1 from public.conta_factura_revision where por_decision is not null;
    if not found then raise exception 'PRUEBA R23r · 7: tenía que haber revisiones al decidir.'; end if;
  end;
end $$;
delete from public.conta_factura_revision where por_decision is not null;
\i supabase/vuelta-atras/20261130T2338_r23r_revisada_al_decidir_columnas.down.sql
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_factura_revision' and column_name in ('por_decision', 'decision_at')) then
    raise exception 'PRUEBA R23r · 7: la vuelta atrás de la 2338 tenía que quitar las dos columnas.';
  end if;
  raise notice 'PRUEBA R23r · 7: las vueltas atrás de la 2340 y la 2338, en verde.';
end $$;

-- 8 · La 2350: el IVA de cada línea, sin margen; y su vuelta atrás.
do $$ declare v text := (select prosrc from pg_proc where proname = 'conta_qbo_emitir'); begin
  if v is null then raise exception 'PRUEBA R23r · 8: falta public.conta_qbo_emitir.'; end if;
  if position($q$(v_l->>'iva_cent')::bigint <> round((v_l->>'base_cent')::numeric * 0.21)$q$ in v) = 0 or position('0.21)) > 1 then' in v) > 0 then
    raise exception 'PRUEBA R23r · 8: conta_qbo_emitir tenía que pedir el IVA de cada línea exacto (la 2350).';
  end if;
end $$;
\i supabase/vuelta-atras/20261130T2350_r23r_emitir_iva_linea_a_linea.down.sql
do $$ begin
  if position('0.21)) > 1 then' in (select prosrc from pg_proc where proname = 'conta_qbo_emitir')) = 0 then
    raise exception 'PRUEBA R23r · 8: la vuelta atrás de la 2350 tenía que devolver el céntimo de margen.';
  end if;
  raise notice 'PRUEBA R23r · 8: la 2350 y su vuelta atrás, en verde.';
end $$;
rollback;
