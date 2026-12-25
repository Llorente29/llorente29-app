-- supabase/staging/sql/20261225_l12g7v_doc4t_prueba.sql
--
-- SOLO STAGING. Prueba de la tanda 20261225T1100 (DOC4T, octubre de Drive de QBO y Anny y el documento de 32 compras). Todo en una transacción con
-- ROLLBACK. Staging no tiene a QBO: la tanda para por su guarda sin tocar nada. Aquí se comprueba que existe lo que toca: public.supplier_invoice,
-- public.document_inbox, public.conta_drive_fichero, public.conta_drive_carpeta, public.conta_recibida_pdf, public.supplier_invoice_change,
-- public.document_activity, public.supplier_invoice_tax y public.supplier_invoice_line, las funciones que llama, y que el respaldo no lo puede leer
-- «anon» ni «authenticated».
-- sin usuario: solo comprueba la estructura y los permisos del respaldo como postgres; la tanda es de datos y no la ejecuta ningún usuario.
begin;
do $$
declare v_c record; v_f text;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA doc4t: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  for v_c in select * from (values
      ('supplier_invoice', 'raw_document_url'), ('supplier_invoice', 'no_document_at'), ('supplier_invoice', 'journal_entry_id'), ('document_inbox', 'duplicate_of_invoice_id'),
      ('document_inbox', 'ai_session_id'), ('conta_drive_fichero', 'estado'), ('conta_drive_fichero', 'visto_at'), ('conta_drive_carpeta', 'desde'), ('conta_drive_carpeta', 'cambiada_por'),
      ('conta_recibida_pdf', 'invoice_id'), ('supplier_invoice_change', 'cambios'), ('document_activity', 'detail'), ('supplier_invoice_tax', 'base'), ('supplier_invoice_line', 'line_amount'),
      ('goods_receipt_ai_session', 'validation')) x (t, c) loop
    if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = v_c.t and column_name = v_c.c) then
      raise exception 'PRUEBA doc4t: falta %.%.', v_c.t, v_c.c;
    end if;
  end loop;
  foreach v_f in array array['public._conta_drive_factura_desde_lectura(uuid,uuid,uuid)', 'public.conta_clave_numero(text)', 'public._conta_nif_clave(text)'] loop
    if to_regprocedure(v_f) is null then raise exception 'PRUEBA doc4t: falta %.', v_f; end if;
  end loop;
  if to_regclass('public.conta_doc4t_respaldo') is null then raise exception 'PRUEBA doc4t: falta el respaldo.'; end if;
  if has_table_privilege('anon', 'public.conta_doc4t_respaldo', 'select') or has_table_privilege('authenticated', 'public.conta_doc4t_respaldo', 'select') then
    raise exception 'PRUEBA doc4t: el respaldo se puede leer desde fuera.';
  end if;
  raise notice 'PRUEBA doc4t: bien.';
end $$;
rollback;
