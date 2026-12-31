-- supabase/staging/sql/20261231_yivowr_dir1_clientes_del_despacho_prueba.sql
--
-- SOLO STAGING (y la base local). Prueba del DIR1 (20261231T1130_yivowr_dir1_clientes_del_despacho), en una transacción con ROLLBACK. Nombra lo que
-- añade o cambia: public._conta_despacho_empresas_que_facturan(uuid), public._conta_clientes_del_despacho(uuid),
-- public.conta_crm_identidad_calcular(uuid), public.conta_crm_agente_clientes(uuid), public.conta_crm_agente_fiscal_base(uuid) y
-- public.conta_crm_conector_buscar(uuid,text).
--
-- La cuenta A de la semilla, convertida en despacho, con su empresa (Mia) y la de un cliente suyo (Bar). Todo inventado.
--   1 · Quién es cliente del despacho: el que factura Mia, el de la lista de Cegid, el de la nota, el de la cuota, el de la renta, el que lleva los libros y el dado de alta a mano. No, el
--       cliente del Bar ni el que solo tiene el papel de cliente.
--   2 · El tercero que ya estaba en el Directorio y en la lista de empresas sale de los dos; su ficha y su factura se quedan. La fila con código, también.
--   3 · Activo: la suscripción activa, la de pausa con cuota en vigor y la que solo está unida por la cuota. No, la de pausa sin cuota ni con la cuota
--       acabada. En su último mes, sí. Si paga otro, es del que tiene la cuota.
--   4 · La segunda pasada no cambia nada. Los agentes y el buscador ven los mismos clientes que el Directorio.
--   5 · Una cuenta que no es despacho se queda como estaba. Nadie llama a las funciones de dentro.
--   6 · La vuelta atrás repone lo quitado en la siguiente pasada.

\set ON_ERROR_STOP on
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA DIR1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public._conta_clientes_del_despacho(uuid)') is null then raise exception 'PRUEBA DIR1 · 0: falta la 1130 delante.'; end if;
end $$;
create temp table _d (k text primary key, ref uuid) on commit drop;
grant select on _d to authenticated;

do $$
declare a uuid := 'c01a0000-0000-4000-8000-00000000000a'; b uuid := 'c01b0000-0000-4000-8000-00000000000b';
        mia uuid; bar uuid; sv uuid; v_k text; v uuid; m date := date_trunc('month', now() at time zone 'Europe/Madrid')::date;
begin
  update public.accounts set tax_advisor_since = now() where id = a;
  update public.accounts set tax_advisor_since = null where id = b;
  insert into public.company (account_id, legal_name) values (a, 'Asesoría Inventada DIR1 SL') returning id into mia;
  insert into public.company (account_id, legal_name) values (a, 'Bar Inventado DIR1 SL') returning id into bar;
  insert into public.conta_servicio (account_id, company_id, clave, nombre, forma) values (a, mia, 'dir1_cuota', 'Cuota DIR1', 'fijo_mes') returning id into sv;
  insert into _d values ('mia', mia), ('bar', bar);

  foreach v_k in array array['facturado', 'cegid', 'nota', 'linea', 'acabada', 'activa', 'pausada', 'pausada_sin', 'papel', 'responsable', 'renta', 'empresa', 'ultimo_mes', 'pagador', 'tercero', 'tercero_codigo'] loop
    insert into public.party (account_id, name, source, tax_id) values (a, 'Dirprueba ' || v_k, 'migrated', case v_k when 'tercero' then 'X0000000T' when 'empresa' then 'A00000000' end) returning id into v;
    insert into public.party_role (account_id, party_id, role) values (a, v, 'customer');
    insert into _d values (v_k, v);
  end loop;
  insert into public.party (account_id, name, source) values (a, 'Dirprueba manual', 'manual') returning id into v;
  insert into public.party_role (account_id, party_id, role) values (a, v, 'customer');
  insert into _d values ('manual', v);
  insert into public.party (account_id, name, source) values (a, 'Dirprueba manual del bar', 'manual') returning id into v;
  insert into public.party_role (account_id, party_id, role) values (a, v, 'customer');
  insert into _d values ('manual_bar', v);
  insert into public.party (account_id, name, source) values (b, 'Dirprueba de la otra cuenta', 'migrated') returning id into v;
  insert into public.party_role (account_id, party_id, role) values (b, v, 'customer');
  insert into _d values ('otra', v);
  insert into public.party (account_id, name, source) values (b, 'Dirprueba sin papel de la otra cuenta', 'crm') returning id into v;
  insert into public.conta_crm_cliente_estado (party_id, account_id, estado, porque) values (v, b, 'inactivo', 'Sin cobro activo en GoCardless');
  insert into _d values ('otra_sin_papel', v);
  -- «empresa»: el despacho le lleva los libros y su fila quedó sin unir.
  insert into public.company (account_id, legal_name, tax_id) values (a, 'Dirprueba empresa', 'A00000000');

  insert into public.customer_invoice (account_id, company_id, party_id)
  select a, case when d.k = 'facturado' then mia else bar end, d.ref from _d d where d.k in ('facturado', 'tercero', 'tercero_codigo', 'manual_bar');
  insert into public.conta_crm_cliente_nota (account_id, party_id, texto) select a, d.ref, 'Llamó para preguntar.' from _d d where d.k = 'nota';

  insert into public.conta_crm_cliente_responsable (account_id, party_id, user_id, area, estado, origen) select a, ref, 'c01a0000-0000-4000-8000-0000000000a1', 'fiscal', 'vigente', 'sumied' from _d where k = 'responsable';

  insert into public.conta_renta_declaracion (account_id, titular_party_id, ejercicio) select a, ref, 2026 from _d where k = 'renta';

  -- La lista de empresas del despacho: una con código de Cegid (cliente) y lo que dejaba el motor de antes por cada tercero.
  delete from public.conta_despacho_empresa where party_id in (select ref from _d);
  insert into public.conta_despacho_empresa (account_id, origen, party_id, codigo) select a, 'erp10', ref, '99' || (case k when 'cegid' then '1' else '2' end) from _d where k in ('cegid', 'tercero_codigo');
  insert into public.conta_crm_cliente_estado (party_id, account_id, estado, porque) select ref, a, 'inactivo', 'Sin cobro activo en GoCardless' from _d where k in ('tercero', 'papel', 'manual_bar');
  if (select count(*) from public.conta_despacho_empresa where party_id = (select ref from _d where _d.k = 'tercero')) <> 1 then raise exception 'PRUEBA DIR1 · la semilla no deja la fila del tercero'; end if;

  -- Cobros. «linea»: el cliente de GoCardless sin ficha, unido solo por la cuota.
  insert into public.conta_gc_cliente (company_id, gc_id, account_id, party_id, mandatos_vivos, suscripciones_activas)
  select mia, 'CU_DIR1_' || d.k, a, case when d.k <> 'linea' then d.ref end, 1, 0 from _d d where d.k in ('linea', 'acabada', 'activa', 'pausada', 'pausada_sin', 'ultimo_mes', 'pagador');
  insert into public.conta_gc_suscripcion (company_id, gc_id, account_id, gc_cliente_id, estado, al_mes) values
    (mia, 'SB_DIR1_linea', a, 'CU_DIR1_linea', 'active', 10), (mia, 'SB_DIR1_acabada', a, 'CU_DIR1_acabada', 'paused', 20),
    (mia, 'SB_DIR1_activa', a, 'CU_DIR1_activa', 'active', 40), (mia, 'SB_DIR1_pausada', a, 'CU_DIR1_pausada', 'paused', 63.60),
    (mia, 'SB_DIR1_pausada2', a, 'CU_DIR1_pausada', 'active', 6.40), (mia, 'SB_DIR1_sin', a, 'CU_DIR1_pausada_sin', 'paused', 80),
    (mia, 'SB_DIR1_ultimo', a, 'CU_DIR1_ultimo_mes', 'paused', 15), (mia, 'SB_DIR1_pagador', a, 'CU_DIR1_pagador', 'active', 5);
  -- «pagador» paga la cuota de «linea»: la cuota es de «linea».
  insert into public.conta_linea (account_id, company_id, party_id, servicio_id, origen, desde, hasta, suscripcion_gc_id)
  select a, mia, d.ref, sv, 'gocardless', (m - interval '6 months')::date, x.hasta, x.gc
    from (values ('linea', 'SB_DIR1_linea', null::date), ('acabada', 'SB_DIR1_acabada', (m - interval '1 month')::date),
                 ('pausada', 'SB_DIR1_pausada', null), ('ultimo_mes', 'SB_DIR1_ultimo', m), ('linea', 'SB_DIR1_pagador', null)) x(k, gc, hasta) join _d d on d.k = x.k;
end $$;

-- ── 1 · Quién es cliente del despacho ────────────────────────────────────────────────────────────────────────────────
do $$
declare a uuid := 'c01a0000-0000-4000-8000-00000000000a'; v text;
begin
  if public._conta_despacho_empresas_que_facturan(a) @> array[(select ref from _d where k = 'bar')] then raise exception 'PRUEBA DIR1 · 1: el Bar factura por el despacho'; end if;
  if not public._conta_despacho_empresas_que_facturan(a) @> array[(select ref from _d where k = 'mia')] then raise exception 'PRUEBA DIR1 · 1: falta Mia'; end if;
  select string_agg(d.k, ' ' order by d.k) into v from _d d join public._conta_clientes_del_despacho(a) c on c = d.ref;
  if v is distinct from 'acabada activa cegid empresa facturado linea manual nota pagador pausada pausada_sin renta responsable tercero_codigo ultimo_mes' then raise exception 'PRUEBA DIR1 · 1: %', v; end if;
end $$;

-- ── 2, 3 y 4 · El motor, dos veces ───────────────────────────────────────────────────────────────────────────────────
do $$
declare a uuid := 'c01a0000-0000-4000-8000-00000000000a'; r jsonb; v text; v_p int; v_f int; v_antes text; v_despues text; v_n int;
begin
  select count(*) into v_p from public.party; select count(*) into v_f from public.customer_invoice;
  r := public.conta_crm_identidad_calcular(a);
  if (r ->> 'terceros_fuera')::int < 3 then raise exception 'PRUEBA DIR1 · 2: no salen los terceros: %', r; end if;
  if exists (select 1 from public.conta_crm_cliente_estado e join _d d on d.ref = e.party_id where d.k in ('tercero', 'papel', 'manual_bar')) then raise exception 'PRUEBA DIR1 · 2: un tercero sigue en el Directorio'; end if;
  if exists (select 1 from public.conta_despacho_empresa e join _d d on d.ref = e.party_id where d.k = 'tercero') then raise exception 'PRUEBA DIR1 · 2: un tercero sigue en la lista de empresas'; end if;
  if (select count(*) from public.conta_despacho_empresa e join _d d on d.ref = e.party_id where d.k in ('cegid', 'tercero_codigo')) <> 2 then raise exception 'PRUEBA DIR1 · 2: se ha quitado una con código'; end if;
  if (select count(*) from public.party) <> v_p or (select count(*) from public.customer_invoice) <> v_f then raise exception 'PRUEBA DIR1 · 2: se ha borrado una ficha o una factura'; end if;

  select string_agg(d.k || '=' || e.cobro_al_mes, ' ' order by d.k) into v from public.conta_crm_cliente_estado e join _d d on d.ref = e.party_id where e.estado = 'activo';
  if v is distinct from 'activa=40.00 linea=15.00 pausada=70.00 ultimo_mes=15.00' then raise exception 'PRUEBA DIR1 · 3: %', v; end if;
  if (select porque from public.conta_crm_cliente_estado where party_id = (select ref from _d where k = 'pausada')) <> 'Cuota en marcha de Asesoría Inventada DIR1 SL (70,00 €/mes)' then raise exception 'PRUEBA DIR1 · 3: el porqué de la pausada'; end if;
  if (select porque from public.conta_crm_cliente_estado where party_id = (select ref from _d where k = 'activa')) <> 'Cobro activo en GoCardless de Asesoría Inventada DIR1 SL (40,00 €/mes)' then raise exception 'PRUEBA DIR1 · 3: el porqué de la activa'; end if;

  select md5(string_agg(e::text, '|' order by e.party_id)) into v_antes from public.conta_crm_cliente_estado e where e.account_id = a;
  r := public.conta_crm_identidad_calcular(a);
  select md5(string_agg(e::text, '|' order by e.party_id)) into v_despues from public.conta_crm_cliente_estado e where e.account_id = a;
  if v_antes is distinct from v_despues or (r ->> 'terceros_fuera')::int <> 0 or (r ->> 'estados_cambiados')::int <> 0 then raise exception 'PRUEBA DIR1 · 4: la segunda pasada cambia algo: %', r; end if;

  select count(*) into v_n from public.conta_crm_cliente_estado e join public.party p on p.id = e.party_id where e.account_id = a and p.archived_at is null;
  if (select count(*) from public.conta_crm_agente_clientes(a)) <> v_n then raise exception 'PRUEBA DIR1 · 4: los agentes no ven los del Directorio'; end if;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a uuid := 'c01a0000-0000-4000-8000-00000000000a'; j jsonb;
begin
  j := public.conta_crm_conector_buscar(a, 'Dirprueba');
  if (j ->> 'total')::int <> 15 then raise exception 'PRUEBA DIR1 · 4: el buscador ve % en vez de 15', j ->> 'total'; end if;
  if (public.conta_crm_conector_buscar(a, 'Dirprueba papel') ->> 'total')::int <> 0 then raise exception 'PRUEBA DIR1 · 4: el buscador saca un tercero'; end if;
  j := public.conta_crm_agente_fiscal_base(a);
  if j -> 'sin_modelos' @> jsonb_build_array(jsonb_build_object('party_id', (select ref from _d where k = 'tercero'))) then raise exception 'PRUEBA DIR1 · 4: el agente fiscal cuenta un tercero'; end if;
  if not j -> 'sin_modelos' @> jsonb_build_array(jsonb_build_object('party_id', (select ref from _d where k = 'cegid'))) then raise exception 'PRUEBA DIR1 · 4: el agente fiscal no cuenta un cliente'; end if;
  begin perform public._conta_clientes_del_despacho(a); raise exception 'PRUEBA DIR1 · 5: se puede llamar por dentro' using errcode = 'XX001'; exception when insufficient_privilege then null; end;
  begin perform public._conta_despacho_empresas_que_facturan(a); raise exception 'PRUEBA DIR1 · 5: se puede llamar por dentro' using errcode = 'XX001'; exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

-- ── 5 · Quien no es despacho, como estaba ────────────────────────────────────────────────────────────────────────────
do $$
declare b uuid := 'c01b0000-0000-4000-8000-00000000000b';
begin
  if cardinality(public._conta_despacho_empresas_que_facturan(b)) <> 0 then raise exception 'PRUEBA DIR1 · 5: B no es un despacho'; end if;
  perform public.conta_crm_identidad_calcular(b);
  if not exists (select 1 from public.conta_crm_cliente_estado where party_id = (select ref from _d where k = 'otra')) then raise exception 'PRUEBA DIR1 · 5: un cliente de B desaparece'; end if;
  if not exists (select 1 from public.conta_crm_cliente_estado where party_id = (select ref from _d where k = 'otra_sin_papel')) then raise exception 'PRUEBA DIR1 · 5: a B se le quita una fila que tenía'; end if;
end $$;

-- ── 6 · La vuelta atrás: el motor de antes vuelve a poner a los terceros ─────────────────────────────────────────────
\i supabase/vuelta-atras/20261231T1130_yivowr_dir1_clientes_del_despacho.down.sql
do $$ begin
  if to_regprocedure('public._conta_clientes_del_despacho(uuid)') is not null then raise exception 'PRUEBA DIR1 · 6: quedan las nuevas'; end if;
  perform public.conta_crm_identidad_calcular('c01a0000-0000-4000-8000-00000000000a');
  if not exists (select 1 from public.conta_crm_cliente_estado where party_id = (select ref from _d where k = 'tercero'))
     or not exists (select 1 from public.conta_despacho_empresa where party_id = (select ref from _d where k = 'tercero')) then raise exception 'PRUEBA DIR1 · 6: la vuelta atrás no repone al tercero'; end if;
end $$;
do $$ begin raise notice 'PRUEBA DIR1: bien.'; end $$;
rollback;
