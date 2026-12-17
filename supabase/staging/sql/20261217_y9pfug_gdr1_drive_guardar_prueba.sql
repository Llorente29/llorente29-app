-- supabase/staging/sql/20261217_y9pfug_gdr1_drive_guardar_prueba.sql
--
-- GDR1 · Prueba de la 20261217T2100: encolar, no repetir, apuntar carpeta, guardar sin duplicar. Todo en una transacción
-- que se revierte; datos inventados.
begin;
do $$
declare v_acc uuid; v_otra uuid; v_p uuid; v_r jsonb; v_id uuid; v_n int;
begin
  select id into v_acc from public.accounts limit 1;
  select id into v_otra from public.accounts where id <> v_acc limit 1;
  insert into public.party (account_id, name, tax_id) values (v_acc, 'CLIENTE INVENTADO SL', 'B00000000') returning id into v_p;

  -- 1 · Encolar: la primera vez entra, la segunda dice que ya estaba
  v_r := public.conta_drive_guardar(v_acc, v_p, 'whatsapp', 'inventado/uno.pdf', 'factura uno.pdf', 'application/pdf', 'aaa111');
  assert (v_r->>'ya_estaba')::boolean = false, 'la primera vez entra';
  v_id := (v_r->>'id')::uuid;
  v_r := public.conta_drive_guardar(v_acc, v_p, 'whatsapp', 'inventado/dos.pdf', 'factura uno otra vez.pdf', 'application/pdf', 'aaa111');
  assert (v_r->>'ya_estaba')::boolean = true, 'el mismo contenido no se encola dos veces';

  -- 2 · Un cliente de otra cuenta no vale (regla 9)
  if v_otra is not null then
    begin
      perform public.conta_drive_guardar(v_otra, v_p, 'whatsapp', 'x.pdf', 'x.pdf', 'application/pdf', 'bbb');
      raise exception 'debía fallar';
    exception when sqlstate 'P0002' then null; end;
  end if;

  -- 3 · Carpeta del cliente
  perform public._conta_drive_cliente_apuntar(v_acc, v_p, 'carpetaInventada0001', 'CLIENTE INVENTADO (B00000000)', 'creada', 'prueba');
  perform public._conta_drive_cliente_apuntar(v_acc, v_p, 'otraCarpetaInventada2', 'otra', 'nif', 'prueba');
  select count(*) into v_n from public.conta_drive_cliente where party_id = v_p;
  assert v_n = 1, 'un cliente, una carpeta';
  assert (public._conta_drive_cliente_de(v_acc, v_p)->>'folder_id') = 'carpetaInventada0001', 'la primera carpeta se queda';

  -- 4 · Guardar: la cola pasa a guardado; el mismo contenido en la misma carpeta, repetido
  v_r := public._conta_drive_guardado_apuntar(jsonb_build_object('cuenta', v_acc, 'party', v_p, 'origen', 'whatsapp', 'nombre', 'factura uno.pdf',
         'sha256', 'aaa111', 'folder_id', 'carpetaInventada0001', 'drive_id', 'drive1', 'md5', 'm1', 'ruta_drive', 'RECIBIDO DEL CLIENTE/2026-12/x', 'id', v_id));
  assert v_r->>'estado' = 'guardado', 'se guarda';
  v_r := public._conta_drive_guardado_apuntar(jsonb_build_object('cuenta', v_acc, 'party', v_p, 'origen', 'correo', 'nombre', 'misma.pdf',
         'sha256', 'aaa111', 'folder_id', 'carpetaInventada0001'));
  assert v_r->>'estado' = 'repetido', 'el mismo contenido en la misma carpeta no se guarda dos veces';
  select count(*) into v_n from public.conta_drive_guardado where folder_id = 'carpetaInventada0001' and sha256 = 'aaa111' and estado = 'guardado';
  assert v_n = 1, 'una sola copia guardada';

  -- 5 · Los ajustes nacen apagados
  insert into public.conta_drive_conexion (account_id) values (v_acc);
  assert (select activa from public.conta_drive_conexion where account_id = v_acc) = false, 'nace apagada';
  assert (select estado from public.conta_drive_conexion where account_id = v_acc) = 'sin_conectar', 'nace sin conectar';
  raise notice 'GDR1 · prueba en verde';
end $$;
rollback;
