-- supabase/staging/sql/20261218_fd16_ficha_disposicion_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de FD16 (20261218T2100_fd16_ficha_disposicion): la tabla
-- conta_crm_ficha_disposicion y conta_crm_ficha_disposicion_guardar(uuid, text, jsonb). Todo en una transacción con ROLLBACK.
-- Cuenta A de la semilla C01 (administradora a1, empleada a7) y la B (b1).
--   1 · La administradora guarda la disposición de «sociedad»: cuenta lo guardado, se lee con su cuenta y su orden.
--   2 · Guardar otra vez sustituye (no duplica); lista vacía = vuelve a lo de serie (sin filas).
--   3 · «datos» y «actividad» no se apagan; una sección repetida o con nombre raro se rechaza, y no queda nada a medias.
--   4 · Seguridad: la empleada no guarda; B no guarda ni lee en la cuenta de A, nombrando la de A ni la suya.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA FD16: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_ficha_disposicion_guardar(uuid,text,jsonb)') is null then raise exception 'PRUEBA FD16 · 0: falta la 2100 delante.'; end if;
end $$;

select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; n int; hecho boolean;
begin
  n := public.conta_crm_ficha_disposicion_guardar(a, 'sociedad', '[
    {"seccion":"datos","visible":true,"plegada":false,"orden":10},
    {"seccion":"renta","visible":false,"plegada":false,"orden":20},
    {"seccion":"obligaciones","visible":true,"plegada":true,"orden":30},
    {"seccion":"actividad","visible":true,"plegada":false,"orden":40}]'::jsonb);
  if n <> 4 then raise exception 'PRUEBA FD16 · 1: guardó % y eran 4', n; end if;
  if (select count(*) from public.conta_crm_ficha_disposicion where account_id = a and tipo_cliente = 'sociedad') <> 4 then raise exception 'PRUEBA FD16 · 1: no se lee lo guardado'; end if;
  if (select visible from public.conta_crm_ficha_disposicion where account_id = a and tipo_cliente = 'sociedad' and seccion = 'renta') then raise exception 'PRUEBA FD16 · 1: renta debía quedar apagada'; end if;
  if not (select plegada from public.conta_crm_ficha_disposicion where account_id = a and tipo_cliente = 'sociedad' and seccion = 'obligaciones') then raise exception 'PRUEBA FD16 · 1: obligaciones debía quedar plegada'; end if;

  -- 2 · pasar dos veces lo mismo no duplica; otra lista sustituye; vacía vuelve a lo de serie
  n := public.conta_crm_ficha_disposicion_guardar(a, 'sociedad', '[{"seccion":"datos","orden":10},{"seccion":"actividad","orden":20}]'::jsonb);
  if (select count(*) from public.conta_crm_ficha_disposicion where account_id = a and tipo_cliente = 'sociedad') <> 2 then raise exception 'PRUEBA FD16 · 2: no sustituyó'; end if;
  perform public.conta_crm_ficha_disposicion_guardar(a, '', '[{"seccion":"datos","orden":10}]'::jsonb);
  perform public.conta_crm_ficha_disposicion_guardar(a, 'sociedad', '[]'::jsonb);
  if exists (select 1 from public.conta_crm_ficha_disposicion where account_id = a and tipo_cliente = 'sociedad') then raise exception 'PRUEBA FD16 · 2: lista vacía debía borrar lo de ese tipo'; end if;
  if (select count(*) from public.conta_crm_ficha_disposicion where account_id = a and tipo_cliente = '') <> 1 then raise exception 'PRUEBA FD16 · 2: tocó el tipo «todos»'; end if;

  -- 3 · fijas, repetidas y nombres raros: se rechazan y no queda nada a medias
  perform public.conta_crm_ficha_disposicion_guardar(a, 'autonomo', '[{"seccion":"datos","orden":10}]'::jsonb);
  hecho := false;
  begin perform public.conta_crm_ficha_disposicion_guardar(a, 'autonomo', '[{"seccion":"datos","visible":false,"orden":10}]'::jsonb); exception when others then hecho := true; end;
  if not hecho then raise exception 'PRUEBA FD16 · 3: dejó apagar «datos»'; end if;
  hecho := false;
  begin perform public.conta_crm_ficha_disposicion_guardar(a, 'autonomo', '[{"seccion":"renta","orden":10},{"seccion":"renta","orden":20}]'::jsonb); exception when others then hecho := true; end;
  if not hecho then raise exception 'PRUEBA FD16 · 3: dejó repetir una sección'; end if;
  hecho := false;
  begin perform public.conta_crm_ficha_disposicion_guardar(a, 'autonomo', '[{"seccion":"Renta; drop","orden":10}]'::jsonb); exception when others then hecho := true; end;
  if not hecho then raise exception 'PRUEBA FD16 · 3: dejó un nombre de sección raro'; end if;
  hecho := false;
  begin perform public.conta_crm_ficha_disposicion_guardar(a, 'Auto Nomo', '[]'::jsonb); exception when others then hecho := true; end;
  if not hecho then raise exception 'PRUEBA FD16 · 3: dejó un tipo raro'; end if;
  if (select count(*) from public.conta_crm_ficha_disposicion where account_id = a and tipo_cliente = 'autonomo') <> 1 then raise exception 'PRUEBA FD16 · 3: algo se guardó a medias'; end if;
end $$;

-- 4 · la empleada (a7) lee pero no guarda
reset role; select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a7', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; hecho boolean := false;
begin
  if (select count(*) from public.conta_crm_ficha_disposicion where account_id = a) <> 2 then raise exception 'PRUEBA FD16 · 4: la empleada debía leer las 2 filas de su cuenta'; end if;
  begin perform public.conta_crm_ficha_disposicion_guardar(a, 'sociedad', '[]'::jsonb); exception when others then hecho := true; end;
  if not hecho then raise exception 'PRUEBA FD16 · 4: la empleada pudo guardar'; end if;
end $$;

-- 4 · B no guarda ni lee en la cuenta de A
reset role; select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; hecho boolean := false;
begin
  if (select count(*) from public.conta_crm_ficha_disposicion) <> 0 then raise exception 'PRUEBA FD16 · 4: B lee filas de A'; end if;
  begin perform public.conta_crm_ficha_disposicion_guardar(a, 'sociedad', '[]'::jsonb); exception when others then hecho := true; end;
  if not hecho then raise exception 'PRUEBA FD16 · 4: B guardó en la cuenta de A'; end if;
end $$;
reset role;
rollback;
