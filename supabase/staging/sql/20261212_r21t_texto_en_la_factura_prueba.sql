-- supabase/staging/sql/20261212_r21t_texto_en_la_factura_prueba.sql
--
-- SOLO STAGING. Prueba del R21t (20261212T0506_r21t_texto_en_la_factura), que el ensayo de staging pone delante en la misma
-- sesión. Todo en una transacción con ROLLBACK: staging no cambia. Nombra lo que cambia y lo nuevo:
-- public.conta_cegid_elegir_concepto(uuid,text,text,text,text) (un parámetro más, p_texto; DROP + CREATE, regla 2),
-- public.conta_cegid_concepto_elegido.texto_factura y public.conta_cegid_incidencia.texto_factura.
--
-- En la cuenta A de pruebas, como su persona (la de la semilla C01). El cobro es inventado, dentro de la transacción (T11):
--   1. Una sola firma (la de cinco); la de cuatro ya no existe.
--   2. Confirmar con texto: se guarda limpio (sin espacios de más) y la frase lo dice. Confirmar sin texto (con los cuatro
--      de antes, por nombre, como PostgREST): el texto vuelve a null (el nombre del concepto). Vacío = null.
--   3. Más de 250 letras, no (su frase); el concepto sigue siendo obligatorio y con su forma.
--   4. La vuelta atrás: vuelve la de cuatro (byte a byte, de su respaldo) y se van las dos columnas; los elegidos se quedan.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA R21t: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_cegid_elegir_concepto(uuid,text,text,text,text)') is null then raise exception 'PRUEBA R21t · 0: falta la 0506 delante.'; end if;
end $$;
set local statement_timeout = '60s';

-- 1 · Una sola firma ---------------------------------------------------------------------------------------------------
do $$ begin
  if to_regprocedure('public.conta_cegid_elegir_concepto(uuid,text,text,text)') is not null then raise exception 'PRUEBA R21t · 1: sigue la firma de cuatro (regla 2).'; end if;
  if (select count(*) from pg_proc where proname = 'conta_cegid_elegir_concepto' and pronamespace = 'public'::regnamespace) <> 1 then
    raise exception 'PRUEBA R21t · 1: hay más de una conta_cegid_elegir_concepto.';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_cegid_concepto_elegido' and column_name = 'texto_factura' and is_nullable = 'YES')
     or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_cegid_incidencia' and column_name = 'texto_factura' and is_nullable = 'YES') then
    raise exception 'PRUEBA R21t · 1: faltan las columnas texto_factura (que admiten nulos).';
  end if;
  raise notice 'PRUEBA R21t · 1: una sola firma (la de cinco) y las dos columnas, que admiten nulos. OK';
end $$;

create temp table _r21t (clave text primary key, v text) on commit drop;
grant select on _r21t to authenticated;
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid;
begin
  select id into v_e from public.company where account_id = v_acc order by created_at limit 1;
  if v_e is null then raise exception 'PRUEBA R21t · 0: falta la empresa de la cuenta A (seed C01).'; end if;
  insert into _r21t values ('empresa', v_e::text);
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, estado, fecha, importe, descripcion, leido_at)
  values (v_e, 'PM000PRUEBAR21T', v_acc, 'paid_out', '2026-12-04', 60.50, 'APLAZAMIENTO DE DEUDA DE PRUEBA 17 11 26', now());
end $$;

-- 2 y 3 · Como la persona de A -----------------------------------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select set_config('request.jwt.claim.sub', 'c01a0000-0000-4000-8000-0000000000a1', true);
set local role authenticated;
do $$
declare v_e uuid := (select v::uuid from _r21t where clave = 'empresa'); r jsonb; v_msg text;
begin
  r := public.conta_cegid_elegir_concepto(v_e, 'cobro', 'PM000PRUEBAR21T', '0039', '  Aplazamiento de deuda   de prueba 17/11/26 ');
  if r->>'texto' <> 'Aplazamiento de deuda de prueba 17/11/26'
     or r->>'frase' <> 'Confirmado: va al concepto 0039 de Cegid, con el texto «Aplazamiento de deuda de prueba 17/11/26».' then
    raise exception 'PRUEBA R21t · 2: con texto, «%» / «%».', r->>'texto', r->>'frase';
  end if;
  -- Con los cuatro de antes, por nombre (como llama PostgREST una pantalla de antes): el texto vuelve a null.
  r := public.conta_cegid_elegir_concepto(p_company => v_e, p_que => 'cobro', p_gc_id => 'PM000PRUEBAR21T', p_concepto => '0039');
  if r->>'frase' <> 'Confirmado: va al concepto 0039 de Cegid.' or r->'texto' <> 'null'::jsonb then raise exception 'PRUEBA R21t · 2: sin texto, «%».', r; end if;
  perform public.conta_cegid_elegir_concepto(v_e, 'cobro', 'PM000PRUEBAR21T', '0039', '   ');
  raise notice 'PRUEBA R21t · 2: con texto se guarda limpio y lo dice; con los cuatro de antes o vacío, el nombre del concepto. OK';
  begin
    perform public.conta_cegid_elegir_concepto(v_e, 'cobro', 'PM000PRUEBAR21T', '0039', repeat('x', 251));
    raise exception 'PRUEBA R21t · 3: dejó un texto de 251 letras.';
  exception when sqlstate '22023' then v_msg := sqlerrm; end;
  if v_msg <> 'El texto en la factura tiene 251 letras: como mucho 250.' then raise exception 'PRUEBA R21t · 3: la frase es «%».', v_msg; end if;
  begin
    perform public.conta_cegid_elegir_concepto(v_e, 'cobro', 'PM000PRUEBAR21T', 'no vale', 'Un texto');
    raise exception 'PRUEBA R21t · 3: dejó un concepto que no es un código.';
  exception when sqlstate '22023' then null; end;
  raise notice 'PRUEBA R21t · 3: más de 250 letras, no («%»); el concepto sigue siendo obligatorio. OK', v_msg;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
do $$
declare v_e uuid := (select v::uuid from _r21t where clave = 'empresa');
begin
  if (select texto_factura from public.conta_cegid_concepto_elegido where company_id = v_e and gc_id = 'PM000PRUEBAR21T') is not null then
    raise exception 'PRUEBA R21t · 2: el texto vacío no ha quedado en null.';
  end if;
  update public.conta_cegid_concepto_elegido set texto_factura = 'Texto que se queda' where company_id = v_e and gc_id = 'PM000PRUEBAR21T';
end $$;

-- 4 · La vuelta atrás --------------------------------------------------------------------------------------------------
\i supabase/vuelta-atras/20261212T0506_r21t_texto_en_la_factura.down.sql
do $$
declare v_e uuid := (select v::uuid from _r21t where clave = 'empresa');
begin
  if to_regprocedure('public.conta_cegid_elegir_concepto(uuid,text,text,text,text)') is not null
     or to_regprocedure('public.conta_cegid_elegir_concepto(uuid,text,text,text)') is null then
    raise exception 'PRUEBA R21t · 4: la vuelta atrás no deja solo la de cuatro.';
  end if;
  if exists (select 1 from information_schema.columns where table_schema = 'public' and column_name = 'texto_factura'
               and table_name in ('conta_cegid_concepto_elegido', 'conta_cegid_incidencia')) then
    raise exception 'PRUEBA R21t · 4: la vuelta atrás no quita las columnas.';
  end if;
  if (select concepto from public.conta_cegid_concepto_elegido where company_id = v_e and gc_id = 'PM000PRUEBAR21T') <> '0039' then
    raise exception 'PRUEBA R21t · 4: la vuelta atrás se ha llevado el concepto elegido.';
  end if;
  if not has_function_privilege('authenticated', 'public.conta_cegid_elegir_concepto(uuid,text,text,text)', 'execute')
     or has_function_privilege('anon', 'public.conta_cegid_elegir_concepto(uuid,text,text,text)', 'execute') then
    raise exception 'PRUEBA R21t · 4: la de cuatro no vuelve con sus permisos.';
  end if;
  raise notice 'PRUEBA R21t · 4: la vuelta atrás deja la de cuatro (de su respaldo, con sus permisos), quita las columnas y los elegidos se quedan. OK';
end $$;

rollback;
