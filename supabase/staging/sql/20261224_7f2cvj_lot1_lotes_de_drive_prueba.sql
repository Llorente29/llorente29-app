-- LOT1 · Lo mandado a leer por lotes. Todo inventado, en ROLLBACK.
do $$
declare a uuid := gen_random_uuid(); c uuid := gen_random_uuid(); k uuid := gen_random_uuid(); i uuid[] := array[gen_random_uuid(), gen_random_uuid(), gen_random_uuid()]; n int; j int;
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  insert into public.accounts (id, name, slug) values (a, 'Despacho inventado', 'lot1-' || left(a::text, 8));
  insert into public.company (id, account_id, legal_name, tax_id, is_active) values (c, a, 'Inventada Prueba', 'B00000001', true);
  insert into public.conta_drive_carpeta (id, account_id, company_id, folder_id, desde) values (k, a, c, 'carpetaInventadaLote01', '2026-10-01');
  for j in 1..3 loop
    insert into public.document_inbox (id, account_id, company_id, channel, email_id, status, file_path, file_name, mime_type, sha256)
    values (i[j], a, c, 'correo', 'drive:lot1-' || j, 'leyendo', a || '/drive/x' || j || '.pdf', 'x' || j || '.pdf', 'application/pdf', md5(a::text || j) || md5(j || a::text));
    insert into public.conta_drive_lote (inbox_id, account_id, carpeta_id, fichero, estado, mirado_at)
    values (i[j], a, k, jsonb_build_object('driveId', 'x' || j), '{"lote":"b","pedidas":[],"hechas":[],"lotes":["b"]}', case when j = 3 then now() else now() - interval '2 years' - make_interval(mins => j) end);
  end loop;
  -- La más antigua primero, y tomada no vuelve a salir; la recién mirada descansa.
  if (select t.inbox_id from public._conta_drive_lotes_tomar(1) t) <> i[2] then raise exception 'LOT1: no sale la más antigua'; end if;
  select count(*) into n from public._conta_drive_lotes_tomar(500) t where t.inbox_id = any (i);
  if n <> 1 then raise exception 'LOT1: salen % y era 1', n; end if;
  if exists (select 1 from public._conta_drive_lotes_tomar(500) t where t.inbox_id = any (i)) then raise exception 'LOT1: una tomada vuelve a salir'; end if;
  -- Una sola vez por llegada.
  begin
    insert into public.conta_drive_lote (inbox_id, account_id, carpeta_id, fichero, estado) values (i[1], a, k, '{}', '{}');
    raise exception 'LOT1: deja mandar dos veces la misma';
  exception when unique_violation then null; end;
  if has_table_privilege('authenticated', 'public.conta_drive_lote', 'select') or has_function_privilege('authenticated', 'public._conta_drive_lotes_tomar(integer,integer)', 'execute') then
    raise exception 'LOT1: se ve desde fuera'; end if;
  raise notice 'LOT1: bien.';
end $$;
