-- supabase/staging/sql/20261218_nckrhm_gdr1c_prueba.sql
--
-- GDR1c · Prueba de la 20261218T2015: un repetido no se apunta dos veces y los intentos de un correo se devuelven.
-- Todo en una transacción que se revierte; datos inventados. Nombra: public._conta_drive_guardado_apuntar.
begin;
do $$
declare v_acc uuid; v_p uuid; v_r jsonb; v_n int; v_m uuid; v_i int;
begin
  select id into v_acc from public.accounts limit 1;
  insert into public.party (account_id, name, tax_id) values (v_acc, 'CLIENTE INVENTADO SL', 'B00000000') returning id into v_p;
  v_r := public._conta_drive_guardado_apuntar(jsonb_build_object('cuenta', v_acc, 'party', v_p, 'origen', 'correo', 'nombre', 'a.pdf', 'tipo', 'application/pdf',
          'bytes', 10, 'sha256', 'hash-gdr1c', 'folder_id', 'carpetaInventadaGDR1c', 'drive_id', 'drv1', 'ruta_drive', 'x/a.pdf'));
  assert v_r->>'estado' = 'guardado', 'el primero se guarda';
  for i in 1..3 loop
    v_r := public._conta_drive_guardado_apuntar(jsonb_build_object('cuenta', v_acc, 'party', v_p, 'origen', 'correo', 'nombre', 'a.pdf', 'tipo', 'application/pdf',
            'bytes', 10, 'sha256', 'hash-gdr1c', 'folder_id', 'carpetaInventadaGDR1c'));
    assert v_r->>'estado' = 'repetido', 'los siguientes son repetidos';
  end loop;
  select count(*) into v_n from public.conta_drive_guardado where folder_id = 'carpetaInventadaGDR1c' and estado = 'repetido';
  assert v_n = 1, 'un repetido idéntico se apunta UNA vez (hay ' || v_n || ')';

  -- Otro nombre con el mismo contenido sí es otro apunte
  perform public._conta_drive_guardado_apuntar(jsonb_build_object('cuenta', v_acc, 'party', v_p, 'origen', 'correo', 'nombre', 'b.pdf', 'tipo', 'application/pdf',
            'bytes', 10, 'sha256', 'hash-gdr1c', 'folder_id', 'carpetaInventadaGDR1c'));
  select count(*) into v_n from public.conta_drive_guardado where folder_id = 'carpetaInventadaGDR1c' and estado = 'repetido';
  assert v_n = 2, 'otro nombre, otro apunte';

  -- Intentos: apuntar, devolver (1 → se borra la fila), apuntar dos veces y devolver (2 → 1)
  select id into v_m from public.conta_crm_canal_mensaje where account_id = v_acc limit 1;
  if v_m is null then
    raise notice 'GDR1c · sin mensajes del CRM en esta base: se omite la prueba de intentos';
  else
    delete from public.conta_drive_mensaje where mensaje_id = v_m;
    perform public._conta_drive_mensaje_hecho(v_m, 'error', 0);
    perform public._conta_drive_mensaje_devolver_intento(v_m);
    assert not exists (select 1 from public.conta_drive_mensaje where mensaje_id = v_m), 'el primer intento devuelto borra la fila';
    perform public._conta_drive_mensaje_hecho(v_m, 'error', 0);
    perform public._conta_drive_mensaje_hecho(v_m, 'error', 0);
    perform public._conta_drive_mensaje_devolver_intento(v_m);
    select intentos into v_i from public.conta_drive_mensaje where mensaje_id = v_m;
    assert v_i = 1, 'dos intentos, uno devuelto: queda 1';
    perform public._conta_drive_mensaje_hecho(v_m, 'hecho', 1);
    perform public._conta_drive_mensaje_devolver_intento(v_m);
    assert (select resultado from public.conta_drive_mensaje where mensaje_id = v_m) = 'hecho', 'un correo hecho no se toca';
  end if;
  raise notice 'GDR1c · prueba en verde';
end $$;
rollback;
