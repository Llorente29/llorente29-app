-- supabase/staging/sql/20261128_r23_facturar_con_sumied_prueba.sql
--
-- SOLO STAGING. Prueba del R23 · PR 1 (20261128T1756_r23_facturar_con_sumied), que el ensayo de staging pone delante en la
-- misma sesión. Todo en una transacción con ROLLBACK: staging no cambia. Lo nuevo: el interruptor
-- (conta_gestoria_ajustes.factura_sumied_desde), _conta_cegid_ultimo, conta_numeracion_sumied y conta_facturar_con_sumied.
-- En la primera empresa de la cuenta A, con un ejercicio INVENTADO (2031) para no pisar nada, y facturas de Cegid inventadas:
-- serie 1 hasta la 2749 y serie 2 hasta la 36. Como el administrador a1, salvo donde se dice. Los caminos:
--   1. Sin facturas de Cegid leídas de ese año, encender para y lo dice.
--   2. Un trabajador (a7) no lo enciende; el administrador de otra cuenta (b1) no ve la empresa.
--   3. Encender el 28/11/2031: las series 1 y 2 quedan con el formato de QBO, y el siguiente es el de Cegid + 1: 2031/1/2750 y
--      2031/2/37. Cegid no va por delante.
--   4. El contador da 2750 y después 2751, como lo mueve la emisión (el mismo «insert … on conflict»): sin huecos ni repetidos.
--   5. Cegid emite una más que Sumied (la 2752 leída): la serie 1 sale con Cegid por delante; la 2 no.
--   6. Volver a encender no baja el contador de Sumied si ya va por delante (2760 se queda).
--   7. Apagar: «encendido» pasa a no, y la numeración se queda como estaba.
--   8. La vuelta atrás, encendido: para. Apagado: quita el interruptor y las tres funciones.
-- sin usuario: las facturas de Cegid y el contador solo los escriben el servidor (conta-cegid-leer) y la emisión; se ponen como
-- postgres. Las funciones nuevas se llaman siempre como usuario (set local role authenticated, con su sesión).

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA R23: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_facturar_con_sumied(uuid,boolean,date,text)') is null then raise exception 'PRUEBA R23 · 0: falta la 20261128T1756 delante.'; end if;
end $$;
set local statement_timeout = '120s';
create temp table _r23 (k text primary key, v text) on commit drop;
grant all on _r23 to authenticated;
insert into _r23 select 'empresa', id::text from public.company where account_id = 'c01a0000-0000-4000-8000-00000000000a' order by created_at limit 1;
do $$ begin if not exists (select 1 from _r23) then raise exception 'PRUEBA R23 · 0: la cuenta A no tiene empresa.'; end if; end $$;

-- 1 · Sin facturas de Cegid de 2031, no se enciende -----------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare v_e uuid := (select v::uuid from _r23 where k = 'empresa'); ok boolean := false;
begin
  begin
    perform public.conta_facturar_con_sumied(v_e, true, '2031-11-28');
  exception when invalid_parameter_value then ok := sqlerrm like 'No hay facturas de Cegid leídas del 2031%';
  end;
  if not ok then raise exception 'PRUEBA R23 · 1: sin facturas de Cegid leídas, encender no para.'; end if;
  raise notice 'PRUEBA R23 · 1: sin facturas de Cegid leídas del 2031, encender para y dice que se lea Cegid antes.';
end $$;
reset role;

-- Las facturas de Cegid inventadas (como las deja conta-cegid-leer).
insert into public.conta_cegid_factura (company_id, account_id, ejercicio, serie, codigo, nombre_fiscal, base, iva, total)
select (select v::uuid from _r23 where k = 'empresa'), 'c01a0000-0000-4000-8000-00000000000a', 2031, s, c, 'Cliente inventado', 100, 21, 121
  from (values ('1', 2747), ('1', 2748), ('1', 2749), ('2', 35), ('2', 36)) x(s, c);

-- 2 · Quién puede ----------------------------------------------------------------------------------------------------------------
set local role authenticated;
do $$
declare v_e uuid := (select v::uuid from _r23 where k = 'empresa'); ok1 boolean := false; ok2 boolean := false;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a7', 'role', 'authenticated')::text, true);
  begin perform public.conta_facturar_con_sumied(v_e, true, '2031-11-28'); exception when insufficient_privilege then ok1 := true; end;
  perform set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
  begin perform public.conta_numeracion_sumied(v_e); exception when no_data_found then ok2 := true; end;
  if not ok1 then raise exception 'PRUEBA R23 · 2: un trabajador lo enciende.'; end if;
  if not ok2 then raise exception 'PRUEBA R23 · 2: el administrador de otra cuenta ve la numeración.'; end if;
  raise notice 'PRUEBA R23 · 2: un trabajador no lo enciende (42501) y el administrador de otra cuenta no ve la empresa (P0002).';
end $$;

-- 3 · Encender ---------------------------------------------------------------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare v_e uuid := (select v::uuid from _r23 where k = 'empresa'); r jsonb; s1 jsonb; s2 jsonb;
begin
  r := public.conta_facturar_con_sumied(v_e, true, '2031-11-28');
  select x into s1 from jsonb_array_elements(r->'series') x where x->>'serie' = '1';
  select x into s2 from jsonb_array_elements(r->'series') x where x->>'serie' = '2';
  if not (r->>'encendido')::boolean or r->>'desde' <> '2031-11-28' then raise exception 'PRUEBA R23 · 3: no queda encendido desde el 28/11/2031 (%).', r; end if;
  if s1->>'siguiente_texto' <> '2031/1/2750' or s2->>'siguiente_texto' <> '2031/2/37' then raise exception 'PRUEBA R23 · 3: el siguiente no es el de Cegid + 1 (%).', r; end if;
  if (s1->>'cegid_por_delante')::boolean or (s2->>'cegid_por_delante')::boolean then raise exception 'PRUEBA R23 · 3: dice que Cegid va por delante (%).', r; end if;
  if (select count(*) from public.invoice_series where company_id = v_e and code in ('1', '2') and formato = '{año}/{serie}/{número}' and reset_yearly) <> 2 then
    raise exception 'PRUEBA R23 · 3: las series 1 y 2 no quedan con el formato de QBO.';
  end if;
  raise notice 'PRUEBA R23 · 3: encendido el 28/11/2031; el siguiente es 2031/1/2750 y 2031/2/37, con el formato de QBO, y Cegid no va por delante.';
end $$;
reset role;

-- 4 · El contador, como lo mueve la emisión ----------------------------------------------------------------------------------
do $$
declare v_e uuid := (select v::uuid from _r23 where k = 'empresa'); a int; b int;
begin
  insert into public.customer_invoice_counter (company_id, account_id, series_code, fiscal_year, last_number)
  values (v_e, 'c01a0000-0000-4000-8000-00000000000a', '1', 2031, 1)
  on conflict (company_id, series_code, fiscal_year) do update set last_number = public.customer_invoice_counter.last_number + 1
  returning last_number into a;
  insert into public.customer_invoice_counter (company_id, account_id, series_code, fiscal_year, last_number)
  values (v_e, 'c01a0000-0000-4000-8000-00000000000a', '1', 2031, 1)
  on conflict (company_id, series_code, fiscal_year) do update set last_number = public.customer_invoice_counter.last_number + 1
  returning last_number into b;
  if a <> 2750 or b <> 2751 then raise exception 'PRUEBA R23 · 4: el contador da % y % (esperaba 2750 y 2751).', a, b; end if;
  raise notice 'PRUEBA R23 · 4: dos emisiones seguidas cogen la 2750 y la 2751: sin huecos ni repetidos.';
end $$;

-- 5 · Cegid por delante ---------------------------------------------------------------------------------------------------------
insert into public.conta_cegid_factura (company_id, account_id, ejercicio, serie, codigo, nombre_fiscal, base, iva, total)
values ((select v::uuid from _r23 where k = 'empresa'), 'c01a0000-0000-4000-8000-00000000000a', 2031, '1', 2752, 'Cliente inventado', 100, 21, 121);
set local role authenticated;
do $$
declare v_e uuid := (select v::uuid from _r23 where k = 'empresa'); r jsonb; s1 jsonb; s2 jsonb;
begin
  r := public.conta_numeracion_sumied(v_e, 2031);
  select x into s1 from jsonb_array_elements(r->'series') x where x->>'serie' = '1';
  select x into s2 from jsonb_array_elements(r->'series') x where x->>'serie' = '2';
  if not (s1->>'cegid_por_delante')::boolean or (s1->>'ultimo_cegid')::int <> 2752 or (s1->>'ultimo_sumied')::int <> 2751 then
    raise exception 'PRUEBA R23 · 5: con la 2752 en Cegid y la 2751 en Sumied, no dice que Cegid va por delante (%).', s1;
  end if;
  if (s2->>'cegid_por_delante')::boolean then raise exception 'PRUEBA R23 · 5: la serie 2 sale por delante sin serlo.'; end if;
  raise notice 'PRUEBA R23 · 5: Cegid con la 2752 y Sumied con la 2751: la serie 1 sale con Cegid por delante (no se emite); la 2, no.';
end $$;
reset role;

-- 6 · Volver a encender no baja a Sumied ----------------------------------------------------------------------------------
update public.customer_invoice_counter set last_number = 2760
 where company_id = (select v::uuid from _r23 where k = 'empresa') and series_code = '1' and fiscal_year = 2031;
set local role authenticated;
do $$
declare v_e uuid := (select v::uuid from _r23 where k = 'empresa'); r jsonb; s1 jsonb;
begin
  r := public.conta_facturar_con_sumied(v_e, true, '2031-11-28');
  select x into s1 from jsonb_array_elements(r->'series') x where x->>'serie' = '1';
  if s1->>'siguiente_texto' <> '2031/1/2761' then raise exception 'PRUEBA R23 · 6: volver a encender cambia el contador de Sumied (%).', s1; end if;
  raise notice 'PRUEBA R23 · 6: con Sumied en la 2760, volver a encender la deja: el siguiente es 2031/1/2761.';
end $$;

-- 7 · Apagar ---------------------------------------------------------------------------------------------------------------------
do $$
declare v_e uuid := (select v::uuid from _r23 where k = 'empresa'); r jsonb;
begin
  r := public.conta_facturar_con_sumied(v_e, false);
  if (r->>'encendido')::boolean or r->>'desde' is not null or r->>'quien' is null then raise exception 'PRUEBA R23 · 7: apagar no lo deja apagado (%).', r; end if;
  r := public.conta_numeracion_sumied(v_e, 2031);
  if not exists (select 1 from jsonb_array_elements(r->'series') x where x->>'siguiente_texto' = '2031/1/2761') then
    raise exception 'PRUEBA R23 · 7: apagar cambia la numeración (%).', r;
  end if;
  raise notice 'PRUEBA R23 · 7: apagado, con quién lo hizo; la numeración se queda como estaba.';
end $$;
reset role;

-- 8 · La vuelta atrás ------------------------------------------------------------------------------------------------------------
update public.conta_gestoria_ajustes set factura_sumied_desde = '2031-11-28' where company_id = (select v::uuid from _r23 where k = 'empresa');
do $$
declare ok boolean := false;
begin
  begin
    if exists (select 1 from public.conta_gestoria_ajustes where factura_sumied_desde is not null) then
      raise exception 'R23: hay empresas con «Facturar con Sumied» encendido: apágalo antes en su ficha. No se deshace.';
    end if;
  exception when raise_exception then ok := true;
  end;
  if not ok then raise exception 'PRUEBA R23 · 8: la vuelta atrás no para con una empresa encendida.'; end if;
end $$;
update public.conta_gestoria_ajustes set factura_sumied_desde = null where factura_sumied_desde is not null;
\i supabase/vuelta-atras/20261128T1756_r23_facturar_con_sumied.down.sql
do $$ begin
  if to_regprocedure('public.conta_facturar_con_sumied(uuid,boolean,date,text)') is not null
     or to_regprocedure('public.conta_numeracion_sumied(uuid,integer)') is not null
     or exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_gestoria_ajustes' and column_name like 'factura_sumied%') then
    raise exception 'PRUEBA R23 · 8: la vuelta atrás no lo deja como antes.';
  end if;
  raise notice 'PRUEBA R23 · 8: encendido, la vuelta atrás para; apagado, quita el interruptor y las tres funciones.';
end $$;

rollback;
