-- supabase/migrations/20261231T0030_hiqnkj_var2_lectura_mezclada.sql
--
-- VAR2 (Julio, 31/12: «Sí, las 89») · Un PDF de Drive con varias facturas que se leyó entero antes de VAR1 pudo dejar UNA factura en revisión con los datos de varias
-- mezclados. Mientras esté, _conta_drive_reparto_activar no lo separa: no sabe cuál es la ya leída.
-- NUEVO: _conta_drive_reparto_retirar_mezclada(id): descarta esa lectura, cierra su llegada y separa el PDF. Solo si nadie la ha tocado y no hay nada hecho con ella:
-- ni asiento, ni pago, ni banco, ni envío a Cegid, ni un cambio de una persona. Si algo no cumple, no toca nada y dice por qué.
-- Al aplicarse no cambia ninguna fila: solo añade la función. Descartar se puede deshacer desde Documentos.
-- Vuelta atrás: supabase/vuelta-atras/20261231T0030_hiqnkj_var2_lectura_mezclada.down.sql
set local lock_timeout = '4s';

create or replace function public._conta_drive_reparto_retirar_mezclada(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r public.conta_drive_reparto; f public.conta_drive_fichero; i public.document_inbox; s public.supplier_invoice; l record; v_no text; v_porque text; v_x jsonb;
begin
  select * into r from public.conta_drive_reparto where id = p_id for update;
  if r.id is null then raise exception 'Ese PDF no está.' using errcode = 'P0002'; end if;
  if r.estado not in ('propuesto', 'a_mano') then return jsonb_build_object('estado', r.estado, 'retirada', false, 'texto', 'No hay ninguna lectura mezclada que retirar.'); end if;
  select * into f from public.conta_drive_fichero x where x.carpeta_id = r.carpeta_id and x.drive_id = r.drive_id and x.md5 = r.md5 for update;
  select * into i from public.document_inbox x where x.id = f.inbox_id for update;
  select * into s from public.supplier_invoice x where x.id = i.supplier_invoice_id for update;
  select * into l from public._conta_drive_reparto_leida(r.id);
  v_no := case
    when s.id is null or f.estado <> 'factura' or i.email_id is distinct from 'drive:' || r.drive_id then 'De este PDF no salió ninguna factura leída entera.'
    -- Si se sabe cuál es, no está mezclada: es una de las suyas, quizá con otro total. Eso lo mira una persona.
    when l.pieza is not null or l.motivo is null then 'Esa lectura es la de una de sus facturas, no una mezcla.'
    when s.status <> 'en_revision' or s.source <> 'ocr' then format('La factura leída ya no está por revisar (%s).', s.status)
    when exists (select 1 from public.supplier_invoice_change x where x.supplier_invoice_id = s.id) then 'Alguien ha cambiado esa factura.'
    when exists (select 1 from public.journal_entry x where x.account_id = s.account_id and x.source_type = 'supplier_invoice' and x.source_id = s.id) then 'Esa factura tiene un asiento.'
    when exists (select 1 from public.supplier_invoice_payment x where x.invoice_id = s.id) then 'Esa factura tiene un pago.'
    when exists (select 1 from public.bank_match_item x where x.supplier_invoice_id = s.id) then 'Esa factura está casada en Bancos.'
    when exists (select 1 from public.conta_erp10_recibida_cola x where x.invoice_id = s.id) then 'Esa factura está en la cola de Cegid.'
    when exists (select 1 from public.document_inbox x where x.id <> i.id and s.id in (x.supplier_invoice_id, x.duplicate_of_invoice_id)) then 'Otro documento ha llevado a esa misma factura.'
  end;
  if v_no is not null then return jsonb_build_object('estado', r.estado, 'retirada', false, 'texto', v_no); end if;

  v_porque := format('Mezclaba las %s facturas del PDF: cada una entra por separado', jsonb_array_length(r.partes));
  update public.supplier_invoice set status_before_discard = status, status = 'descartada', discarded_at = now(), discarded_by_name = 'Sumied', discard_reason = v_porque, updated_at = now() where id = s.id;
  update public.document_inbox set status = 'descartado', reason = v_porque || '.', updated_at = now() where id = i.id;
  insert into public.document_activity (account_id, company_id, inbox_id, supplier_invoice_id, actor, actor_name, action, text, detail)
  values (s.account_id, s.company_id, i.id, s.id, 'folvy', 'Sumied', 'descartada', v_porque || '.', jsonb_build_object('antes', s.status, 'reparto', r.id));
  -- El fichero se queda sin aquella lectura: para _leida es como si no se hubiera leído nunca.
  update public.conta_drive_fichero set estado = 'error', inbox_id = null, texto = v_porque || '.' where id = f.id;
  v_x := public._conta_drive_reparto_activar(r.id, i.sha256);
  -- Si no se ha podido separar (otra copia leyéndose, u otra lectura del mismo PDF), que no quede a medias.
  if v_x->>'estado' <> 'varias' then raise exception 'No se ha separado: %', v_x->>'texto' using errcode = '22023'; end if;
  return v_x || jsonb_build_object('retirada', true, 'factura', s.id);
end $$;
revoke all on function public._conta_drive_reparto_retirar_mezclada(uuid) from public, anon, authenticated;
grant execute on function public._conta_drive_reparto_retirar_mezclada(uuid) to service_role;
