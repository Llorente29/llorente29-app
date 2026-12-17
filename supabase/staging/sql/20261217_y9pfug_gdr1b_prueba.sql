-- supabase/staging/sql/20261217_y9pfug_gdr1b_prueba.sql
--
-- GDR1b · Prueba de la 20261217T2240 (y de GDR1 sin la parte que exige una persona con sesión). Todo en una transacción que
-- se revierte; datos inventados. Nombra: public.conta_drive_guardar y public.conta_drive_conexion_ajustar.
begin;
do $$
declare v_acc uuid; v_otra uuid; v_p uuid; v_p2 uuid; v_r jsonb; v_id uuid; v_n int;
begin
  select id into v_acc from public.accounts limit 1;
  select id into v_otra from public.accounts where id <> v_acc limit 1;
  insert into public.party (account_id, name, tax_id) values (v_acc, 'CLIENTE INVENTADO SL', 'B00000000') returning id into v_p;
  insert into public.party (account_id, name, tax_id) values (v_acc, 'OTRO INVENTADO SL', 'B00000001') returning id into v_p2;

  -- Encolar: entra, el mismo contenido no entra dos veces, y la ruta tiene que ser de la cuenta
  v_r := public.conta_drive_guardar(v_acc, v_p, 'whatsapp', v_acc::text || '/uno.pdf', 'factura uno.pdf', 'application/pdf', 'aaa111');
  assert (v_r->>'ya_estaba')::boolean = false, 'la primera vez entra';
  v_id := (v_r->>'id')::uuid;
  v_r := public.conta_drive_guardar(v_acc, v_p, 'whatsapp', v_acc::text || '/dos.pdf', 'otra vez.pdf', 'application/pdf', 'aaa111');
  assert (v_r->>'ya_estaba')::boolean = true and (v_r->>'id')::uuid = v_id, 'el mismo contenido no se encola dos veces y devuelve el mismo id';
  begin
    perform public.conta_drive_guardar(v_acc, v_p, 'whatsapp', 'otra-cuenta/x.pdf', 'x.pdf', 'application/pdf', 'bbb');
    raise exception 'debía fallar';
  exception when sqlstate '22023' then null; end;
  if v_otra is not null then
    begin
      perform public.conta_drive_guardar(v_otra, v_p, 'whatsapp', v_otra::text || '/x.pdf', 'x.pdf', 'application/pdf', 'ccc');
      raise exception 'debía fallar';
    exception when sqlstate 'P0002' then null; end;
  end if;

  -- Carpetas: una por cliente y una carpeta de Drive, un cliente
  perform public._conta_drive_cliente_apuntar(v_acc, v_p, 'carpetaInventada0001', 'CLIENTE INVENTADO (B00000000)', 'creada', 'prueba');
  perform public._conta_drive_cliente_apuntar(v_acc, v_p, 'otraCarpetaInventada2', 'otra', 'nif', 'prueba');
  select count(*) into v_n from public.conta_drive_cliente where party_id = v_p;
  assert v_n = 1, 'un cliente, una carpeta';
  begin
    perform public._conta_drive_cliente_apuntar(v_acc, v_p2, 'carpetaInventada0001', 'repetida', 'nombre', 'prueba');
    raise exception 'debía fallar';
  exception when unique_violation then null; end;

  -- Guardar: la cola pasa a guardado; el mismo contenido en la misma carpeta, repetido (y sin segunda fila guardada)
  v_r := public._conta_drive_guardado_apuntar(jsonb_build_object('cuenta', v_acc, 'party', v_p, 'origen', 'whatsapp', 'nombre', 'factura uno.pdf',
         'sha256', 'aaa111', 'folder_id', 'carpetaInventada0001', 'drive_id', 'drive1', 'md5', 'm1', 'ruta_drive', 'RECIBIDO DEL CLIENTE/2026-12/x', 'id', v_id));
  assert v_r->>'estado' = 'guardado', 'se guarda';
  v_r := public._conta_drive_guardado_apuntar(jsonb_build_object('cuenta', v_acc, 'party', v_p, 'origen', 'correo', 'nombre', 'misma.pdf',
         'sha256', 'aaa111', 'folder_id', 'carpetaInventada0001'));
  assert v_r->>'estado' = 'repetido', 'el mismo contenido en la misma carpeta no se guarda dos veces';
  select count(*) into v_n from public.conta_drive_guardado where folder_id = 'carpetaInventada0001' and sha256 = 'aaa111' and estado = 'guardado';
  assert v_n = 1, 'una sola copia guardada';

  -- La conexión nace apagada y sin conectar; «guardar_desde» solo se reinicia al encender por primera vez
  insert into public.conta_drive_conexion (account_id, guardar_desde) values (v_acc, now() - interval '5 days');
  assert (select activa from public.conta_drive_conexion where account_id = v_acc) = false, 'nace apagada';
  assert (select estado from public.conta_drive_conexion where account_id = v_acc) = 'sin_conectar', 'nace sin conectar';
  update public.conta_drive_conexion set activa = true, ultima_pasada_at = now() where account_id = v_acc;
  update public.conta_drive_conexion set activa = false where account_id = v_acc;
  update public.conta_drive_conexion set guardar_desde = now() - interval '5 days' where account_id = v_acc;
  raise notice 'GDR1b · prueba en verde';
end $$;
rollback;
