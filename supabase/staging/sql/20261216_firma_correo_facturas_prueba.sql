-- supabase/staging/sql/20261216_firma_correo_facturas_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261216T0600 (firma del correo de facturas), con ROLLBACK: staging no cambia. Usa la cuenta y
-- la administradora de la semilla de la R23i (c01a…0a / …a1).
--   1. Sin fila: la firma sale apagada y vacía. 2. Guardar (administradora): queda activa con su logo; leer la devuelve igual.
--   3. Guardar sin logo no borra el del anterior; «quitar_logo» sí. 4. Un logo que no es png/jpeg, un correo malo y un
--   salto de línea en el nombre se rechazan. 5. Un usuario de otra cuenta no la lee ni la guarda.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA FIRMA: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_envio_firma_guardar(uuid,jsonb,text)') is null then raise exception 'PRUEBA FIRMA · 0: falta la 20261216T0600 delante.'; end if;
end $$;
create temp table _firma (k text primary key, v text) on commit drop;
grant all on _firma to authenticated, service_role;
do $$ begin
  insert into _firma select 'empresa', id::text from public.company where account_id = 'c01a0000-0000-4000-8000-00000000000a' order by created_at limit 1;
  if not exists (select 1 from _firma) then raise exception 'PRUEBA FIRMA · 0: la cuenta de la semilla R23i no tiene empresa.'; end if;
end $$;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare e uuid := (select v::uuid from _firma where k = 'empresa'); r jsonb; ok boolean;
begin
  r := public.conta_envio_firma_leer(e);
  if (r->>'activa')::boolean or r->>'nombre' is not null then raise exception 'PRUEBA FIRMA · 1: sin fila debía salir apagada y vacía: %', r; end if;
  perform public.conta_envio_firma_guardar(e, jsonb_build_object('activa', true, 'nombre', ' Anny Zerpa ', 'empresa', 'QBO INTEGRITY, S.L.', 'lema', 'Tu asesoría',
    'direccion', E'Avenida X\nMadrid', 'telefonos', '600 000 000', 'correo', 'contacto@ejemplo.es', 'logo_tipo', 'image/png', 'logo_b64', 'iVBORw0KGgo='), 'Prueba');
  r := public.conta_envio_firma_leer(e);
  if not (r->>'activa')::boolean or r->>'nombre' <> 'Anny Zerpa' or r->>'logo_b64' <> 'iVBORw0KGgo=' or r->>'direccion' <> E'Avenida X\nMadrid' then raise exception 'PRUEBA FIRMA · 2: %', r; end if;
  perform public.conta_envio_firma_guardar(e, jsonb_build_object('activa', true, 'nombre', 'Anny Zerpa'), 'Prueba');
  if public.conta_envio_firma_leer(e)->>'logo_b64' is distinct from 'iVBORw0KGgo=' then raise exception 'PRUEBA FIRMA · 3a: guardar sin logo lo ha borrado.'; end if;
  perform public.conta_envio_firma_guardar(e, jsonb_build_object('activa', false, 'quitar_logo', true), 'Prueba');
  if public.conta_envio_firma_leer(e)->>'logo_b64' is not null or (public.conta_envio_firma_leer(e)->>'activa')::boolean then raise exception 'PRUEBA FIRMA · 3b.'; end if;
  begin perform public.conta_envio_firma_guardar(e, jsonb_build_object('logo_tipo', 'image/gif', 'logo_b64', 'AAAA')); ok := false; exception when sqlstate '22023' then ok := true; end;
  if not ok then raise exception 'PRUEBA FIRMA · 4a: aceptó un gif.'; end if;
  begin perform public.conta_envio_firma_guardar(e, jsonb_build_object('correo', 'malo')); ok := false; exception when sqlstate '22023' then ok := true; end;
  if not ok then raise exception 'PRUEBA FIRMA · 4b: aceptó un correo malo.'; end if;
  begin perform public.conta_envio_firma_guardar(e, jsonb_build_object('nombre', E'A\nBcc: x')); ok := false; exception when sqlstate '22023' then ok := true; end;
  if not ok then raise exception 'PRUEBA FIRMA · 4c: aceptó un salto de línea.'; end if;
  raise notice 'PRUEBA FIRMA · 1-4 bien.';
end $$;
-- 5. Por empresa: la tabla no se lee directa, y alguien de fuera de la cuenta ni la lee ni la guarda.
do $$
declare e uuid := (select v::uuid from _firma where k = 'empresa'); ok boolean;
begin
  begin perform 1 from public.conta_envio_firma limit 1; ok := false; exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'PRUEBA FIRMA · 5a: la tabla se lee sin pasar por la función.'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', 'f1f1f1f1-0000-4000-8000-0000000000f1', 'role', 'authenticated')::text, true);
  begin perform public.conta_envio_firma_leer(e); ok := false; exception when sqlstate 'P0002' then ok := true; end;
  if not ok then raise exception 'PRUEBA FIRMA · 5b: alguien de fuera de la cuenta ha leído la firma.'; end if;
  begin perform public.conta_envio_firma_guardar(e, jsonb_build_object('activa', true)); ok := false; exception when sqlstate 'P0002' then ok := true; end;
  if not ok then raise exception 'PRUEBA FIRMA · 5c: alguien de fuera de la cuenta ha guardado la firma.'; end if;
  raise notice 'PRUEBA FIRMA · 5 bien.';
end $$;
rollback;
