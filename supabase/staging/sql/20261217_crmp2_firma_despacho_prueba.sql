-- supabase/staging/sql/20261217_crmp2_firma_despacho_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba del CRM P2 (20261217T1615_crmp2_firma_despacho), que el ensayo pone
-- delante en la misma sesión. Todo en una transacción con ROLLBACK. Nombra lo nuevo: la tabla
-- public.conta_crm_canal_firma y public.conta_crm_canal_firma_leer(uuid) y
-- public.conta_crm_canal_firma_guardar(uuid,text,boolean).
--
-- En la cuenta A de la semilla C01 (a1 administrador, a7 trabajador) y la B (b1). Por sus CAMINOS: sin firma, se lee
-- vacía y quitada; el trabajador no la cambia (y se le dice por qué); el administrador la pone y el aviso dice a cuántas
-- personas llega; el trabajador la lee con su nombre para {nombre}; una firma vacía no se pone y una larga no entra;
-- quitarla la deja guardada; la otra cuenta ni la lee ni la cambia; el anónimo no llega.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CRM P2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_canal_firma_guardar(uuid,text,boolean)') is null then raise exception 'PRUEBA CRM P2 · 0: falta la 1615 delante.'; end if;
end $$;
delete from public.conta_crm_canal_firma where account_id = 'c01a0000-0000-4000-8000-00000000000a';

set local role authenticated;

-- 1 · a7 (trabajador): la lee vacía y no la cambia.
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a7', 'role', 'authenticated')::text, true);
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; j jsonb;
begin
  j := public.conta_crm_canal_firma_leer(a);
  if j is null or j->>'texto' <> '' or (j->>'activa')::boolean or (j->>'puedo')::boolean then raise exception 'PRUEBA CRM P2 · 1a: a7 sin firma lee %', j; end if;
  if coalesce(j->>'nombre', '') = '' then raise exception 'PRUEBA CRM P2 · 1b: a7 no tiene nombre para {nombre}: %', j; end if;
  begin
    perform public.conta_crm_canal_firma_guardar(a, '{nombre} · Despacho Inventado', true);
    raise exception 'PRUEBA CRM P2 · 1c: un trabajador ha cambiado la firma.';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 2 · a1 (administrador): la pone, el aviso dice cuántas personas; vacía no; larga no; quitarla la guarda.
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; j jsonb;
begin
  if not (public.conta_crm_canal_firma_leer(a)->>'puedo')::boolean then raise exception 'PRUEBA CRM P2 · 2a: el administrador no puede cambiarla.'; end if;
  j := public.conta_crm_canal_firma_guardar(a, E'  {nombre}\n{cargo}\nDespacho Inventado · 900 000 000  ', true);
  if not (j->>'ok')::boolean or (j->>'personas')::int < 1 or j->>'texto' not like 'Firma guardada. Saldrá al final de los correos que escriba cualquiera de las % personas del despacho, con su nombre.' then
    raise exception 'PRUEBA CRM P2 · 2b: el aviso no dice a cuántas llega: %', j;
  end if;
  if (select texto from public.conta_crm_canal_firma where account_id = a) <> E'{nombre}\n{cargo}\nDespacho Inventado · 900 000 000' then
    raise exception 'PRUEBA CRM P2 · 2c: no guarda la firma recortada.';
  end if;
  begin
    perform public.conta_crm_canal_firma_guardar(a, '   ', true);
    raise exception 'PRUEBA CRM P2 · 2d: ha puesto una firma vacía.';
  exception when check_violation then null;
  end;
  begin
    perform public.conta_crm_canal_firma_guardar(a, repeat('x', 1001), true);
    raise exception 'PRUEBA CRM P2 · 2e: ha guardado una firma de 1001 caracteres.';
  exception when check_violation then null;
  end;
  j := public.conta_crm_canal_firma_guardar(a, '{nombre} · Despacho Inventado', false);
  if j->>'texto' <> 'Firma guardada y quitada: los correos salen sin firma.' then raise exception 'PRUEBA CRM P2 · 2f: quitarla dice %', j; end if;
  perform public.conta_crm_canal_firma_guardar(a, '{nombre} · Despacho Inventado', true);
  begin
    insert into public.conta_crm_canal_firma (account_id, texto) values ('c01b0000-0000-4000-8000-00000000000b', 'a mano');
    raise exception 'PRUEBA CRM P2 · 2g: se escribe en la tabla a mano.';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 3 · a7 la lee puesta, con su nombre.
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a7', 'role', 'authenticated')::text, true);
do $$
declare j jsonb := public.conta_crm_canal_firma_leer('c01a0000-0000-4000-8000-00000000000a');
begin
  if j->>'texto' <> '{nombre} · Despacho Inventado' or not (j->>'activa')::boolean then raise exception 'PRUEBA CRM P2 · 3a: a7 lee %', j; end if;
end $$;

-- 4 · La otra cuenta (b1) ni la lee ni la cambia; el anónimo no llega.
select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_n int;
begin
  if public.conta_crm_canal_firma_leer(a) is not null then raise exception 'PRUEBA CRM P2 · 4a: la otra cuenta lee la firma de la A.'; end if;
  select count(*) into v_n from public.conta_crm_canal_firma where account_id = a;
  if v_n <> 0 then raise exception 'PRUEBA CRM P2 · 4b: la otra cuenta lee la tabla de la A.'; end if;
  begin
    perform public.conta_crm_canal_firma_guardar(a, 'Intrusa Inventada', true);
    raise exception 'PRUEBA CRM P2 · 4c: la otra cuenta ha cambiado la firma de la A.';
  exception when insufficient_privilege then null;
  end;
  if has_table_privilege('anon', 'public.conta_crm_canal_firma', 'select') then raise exception 'PRUEBA CRM P2 · 4d: el anónimo puede leer la tabla.'; end if;
  if has_function_privilege('anon', 'public.conta_crm_canal_firma_guardar(uuid,text,boolean)', 'execute') then raise exception 'PRUEBA CRM P2 · 4e: el anónimo puede guardar.'; end if;
end $$;
select set_config('request.jwt.claims', '', true);
reset role;

rollback;
