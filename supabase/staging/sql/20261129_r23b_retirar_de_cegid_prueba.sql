-- supabase/staging/sql/20261129_r23b_retirar_de_cegid_prueba.sql
--
-- SOLO STAGING. Prueba del R23 · respuesta 2 (20261129T0810_r23b_retirar_de_cegid), que el ensayo de staging pone delante en
-- la misma sesión. Todo en una transacción con ROLLBACK: staging no cambia. Lo nuevo: conta_cegid_incidencia.retirada_at,
-- retirada_por y retirada_incidencia, la tabla conta_factura_sumied_mes y conta_factura_sumied_puede_volver. Borrar en Cegid
-- y volver a mandar lo prueba la unitaria (tests/unit/modules/conta/r23/retirarDeCegid.test.ts), con un Cegid de mentira:
-- aquí, lo que guarda la base. En la primera empresa de la cuenta A, con un mes INVENTADO (2031-11) y tres líneas
-- inventadas mandadas a Cegid. Los caminos:
--   1. Nada retirado: no se puede volver a mandar, y lo dice.
--   2. Retiradas las tres (como lo apunta conta-cegid-mandar): siguen «mandada» (las mismas filas: la revisión de QBO se
--      construye igual, con las mismas líneas y el mismo total), y se puede volver a mandar con 3 líneas y sus céntimos.
--   3. Con una factura de Sumied emitida del mes, ya no se puede volver, y lo dice.
--   4. El administrador de otra cuenta no ve el mes ni puede preguntar.
--   5. La vuelta atrás, con líneas retiradas: para. Sin ellas: quita lo nuevo.
-- sin usuario: las líneas mandadas y el mes solo los escribe conta-cegid-mandar (con la clave de servicio); se ponen como
-- postgres. La función nueva y las lecturas se hacen siempre como usuario (set local role authenticated, con su sesión).

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA R23b: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regclass('public.conta_factura_sumied_mes') is null then raise exception 'PRUEBA R23b · 0: falta la 20261129T0810 delante.'; end if;
end $$;
set local statement_timeout = '120s';
create temp table _r23b (k text primary key, v text) on commit drop;
grant all on _r23b to authenticated;
insert into _r23b select 'empresa', id::text from public.company where account_id = 'c01a0000-0000-4000-8000-00000000000a' order by created_at limit 1;
insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, incidencia, concepto, serie, texto, base, total, estado, mandada_por)
select (select v::uuid from _r23b where k = 'empresa'), 'c01a0000-0000-4000-8000-00000000000a', 'PR23B-' || n, '2031-11', 100 + n, 10 + n, '00001', '1',
       'GESTORIA MENSUAL CLIENTE INVENTADO ' || n, b, round(b * 1.21, 2), 'mandada', 'Prueba R23b'
  from (values (1, 100.00), (2, 50.00), (3, 33.06)) x(n, b);

-- 1 · Nada retirado ------------------------------------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare r jsonb := public.conta_factura_sumied_puede_volver((select v::uuid from _r23b where k = 'empresa'), '2031-11');
begin
  if (r->>'puede')::boolean or r->>'porque' not like 'No hay nada de 2031-11 retirado de Cegid%' then raise exception 'PRUEBA R23b · 1: sin nada retirado dice que se puede volver (%).', r; end if;
  raise notice 'PRUEBA R23b · 1: sin nada retirado, no se puede volver a mandar, y lo dice.';
end $$;
reset role;

-- 2 · Retiradas: siguen «mandada» y se puede volver con lo mismo ----------------------------------------------------------------
update public.conta_cegid_incidencia set retirada_at = now(), retirada_por = 'Prueba R23b', retirada_incidencia = incidencia
 where company_id = (select v::uuid from _r23b where k = 'empresa') and mes = '2031-11';
insert into public.conta_factura_sumied_mes (company_id, account_id, mes, retirada_at, retirada_por, retiradas, retirado_cent, quedan_en_cegid)
values ((select v::uuid from _r23b where k = 'empresa'), 'c01a0000-0000-4000-8000-00000000000a', '2031-11', now(), 'Prueba R23b', 3, 22150, 0);
set local role authenticated;
do $$
declare v_e uuid := (select v::uuid from _r23b where k = 'empresa'); r jsonb; n int; t numeric;
begin
  -- Lo que lee la revisión de QBO (las vivas del mes): las mismas tres líneas, con el mismo total.
  select count(*), sum(total) into n, t from public.conta_cegid_incidencia where company_id = v_e and mes = '2031-11' and estado in ('mandando', 'mandada', 'facturada');
  if n <> 3 or t <> 221.50 then raise exception 'PRUEBA R23b · 2: al retirar, la revisión ya no ve sus 3 líneas y 221,50 € (% y %).', n, t; end if;
  r := public.conta_factura_sumied_puede_volver(v_e, '2031-11');
  if not (r->>'puede')::boolean or (r->>'retiradas')::int <> 3 or (r->>'retirado_cent')::bigint <> 22150 then
    raise exception 'PRUEBA R23b · 2: con tres retiradas no se puede volver con lo mismo (%).', r;
  end if;
  if (select count(*) from public.conta_factura_sumied_mes where company_id = v_e and mes = '2031-11') <> 1 then raise exception 'PRUEBA R23b · 2: el administrador no ve el mes.'; end if;
  raise notice 'PRUEBA R23b · 2: retiradas, las 3 líneas siguen «mandada» con sus 221,50 € (la revisión de QBO, igual), y se puede volver a mandar con 3 líneas y 22.150 céntimos.';
end $$;
reset role;

-- 3 · Con una factura de Sumied emitida, ya no ----------------------------------------------------------------------------------
update public.conta_factura_sumied_mes set emitida_at = now(), emitida_por = 'Prueba R23b' where company_id = (select v::uuid from _r23b where k = 'empresa') and mes = '2031-11';
set local role authenticated;
do $$
declare r jsonb := public.conta_factura_sumied_puede_volver((select v::uuid from _r23b where k = 'empresa'), '2031-11');
begin
  if (r->>'puede')::boolean or r->>'porque' not like 'Sumied ya ha emitido facturas de 2031-11%' then raise exception 'PRUEBA R23b · 3: emitido, dice que se puede volver (%).', r; end if;
  raise notice 'PRUEBA R23b · 3: con una factura de Sumied emitida del mes, ya no se puede volver a mandar a Cegid, y lo dice.';
end $$;

-- 4 · Otra cuenta ---------------------------------------------------------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
do $$
declare ok boolean := false;
begin
  begin perform public.conta_factura_sumied_puede_volver((select v::uuid from _r23b where k = 'empresa'), '2031-11'); exception when no_data_found then ok := true; end;
  if not ok or exists (select 1 from public.conta_factura_sumied_mes where mes = '2031-11') then raise exception 'PRUEBA R23b · 4: otra cuenta ve el mes de A.'; end if;
  raise notice 'PRUEBA R23b · 4: el administrador de otra cuenta no ve el mes ni puede preguntar (P0002).';
end $$;
reset role;

-- 5 · La vuelta atrás ------------------------------------------------------------------------------------------------------------
do $$
declare ok boolean := false;
begin
  begin
    if exists (select 1 from public.conta_cegid_incidencia where retirada_at is not null) then
      raise exception 'R23: hay líneas retiradas de Cegid: vuelve a mandarlas antes («Volver a mandar a Cegid»). No se deshace.';
    end if;
  exception when raise_exception then ok := true;
  end;
  if not ok then raise exception 'PRUEBA R23b · 5: la vuelta atrás no para con líneas retiradas.'; end if;
end $$;
update public.conta_cegid_incidencia set retirada_at = null where retirada_at is not null;
\i supabase/vuelta-atras/20261129T0810_r23b_retirar_de_cegid.down.sql
do $$ begin
  if to_regclass('public.conta_factura_sumied_mes') is not null
     or exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_cegid_incidencia' and column_name like 'retirada%') then
    raise exception 'PRUEBA R23b · 5: la vuelta atrás no lo deja como antes.';
  end if;
  raise notice 'PRUEBA R23b · 5: con líneas retiradas, la vuelta atrás para; sin ellas, quita el mes y las columnas de retirada.';
end $$;

rollback;
