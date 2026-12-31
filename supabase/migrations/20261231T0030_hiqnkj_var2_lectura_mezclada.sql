-- supabase/migrations/20261231T0030_hiqnkj_var2_lectura_mezclada.sql
--
-- VAR2 (Julio, 31/12: «Sí, las 89») · Un PDF de Drive con varias facturas que se leyó entero antes de VAR1 pudo dejar UNA factura en revisión con los datos de varias
-- mezclados. Mientras esté, _conta_drive_reparto_activar no lo separa: no sabe cuál es la ya leída.
-- NUEVO: _conta_drive_reparto_retirar_mezclada(id): descarta esa lectura, cierra su llegada y separa el PDF. Solo si consta que es una mezcla (su total es la suma de
-- todas, o no trae ni número ni total), nadie la ha tocado y no hay nada hecho con ella: ni en los libros, ni un pago, ni banco, ni envío a Cegid, ni nada que cuelgue de
-- ella. Si algo no cumple, no toca nada y dice por qué. Así la descartada nunca coincide en número y total con una de las suyas, y ninguna sale «repetida» por ella.
-- Al aplicarse no cambia ninguna fila: solo añade la función. Descartar se puede deshacer desde Documentos.
-- Vuelta atrás: supabase/vuelta-atras/20261231T0030_hiqnkj_var2_lectura_mezclada.down.sql
set local lock_timeout = '4s';

create or replace function public._conta_drive_reparto_retirar_mezclada(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r public.conta_drive_reparto; f public.conta_drive_fichero; i public.document_inbox; s public.supplier_invoice; l record; v_no text; v_porque text; v_x jsonb; v_n integer; v_con integer; v_suma numeric; v_igual boolean; v_mezcla boolean;
        t record; v_hay boolean; v_ata text;
begin
  select * into r from public.conta_drive_reparto where id = p_id for update;
  if r.id is null then raise exception 'Ese PDF no está.' using errcode = 'P0002'; end if;
  if r.estado not in ('propuesto', 'a_mano') then return jsonb_build_object('estado', r.estado, 'retirada', false, 'texto', 'No hay ninguna lectura mezclada que retirar.'); end if;
  select * into f from public.conta_drive_fichero x where x.carpeta_id = r.carpeta_id and x.drive_id = r.drive_id and x.md5 = r.md5 for update;
  select * into i from public.document_inbox x where x.id = f.inbox_id for update;
  select * into s from public.supplier_invoice x where x.id = i.supplier_invoice_id for update;
  select * into l from public._conta_drive_reparto_leida(r.id);
  -- ¿Es una mezcla? Solo si se ve: el total es el de todas juntas y no el de ninguna, o no se leyó ni número ni total.
  select count(*), count(x->>'total'), sum((x->>'total')::numeric),
         coalesce(bool_or(abs(abs((x->>'total')::numeric) - abs(s.grand_total)) <= 0.02 or public.conta_clave_numero(x->>'numero') = public.conta_clave_numero(s.invoice_number)), false)
    into v_n, v_con, v_suma, v_igual from jsonb_array_elements(r.partes) x;
  v_mezcla := not v_igual and ((s.grand_total is null and nullif(btrim(s.invoice_number), '') is null) or (v_con = v_n and abs(v_suma - s.grand_total) <= 0.02));
  -- Lo que cuelga de ella, salvo lo que deja sola la lectura. Se mira en todas las tablas que apuntan a una recibida, también en las que vengan.
  for t in select c.conrelid::regclass tabla, a.attname col from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
            where c.contype = 'f' and c.confrelid = 'public.supplier_invoice'::regclass and cardinality(c.conkey) = 1
              and c.conrelid::regclass::text not in ('supplier_invoice_line', 'supplier_invoice_tax', 'supplier_invoice_auto', 'conta_proveedor_solo', 'conta_recibida_ue', 'conta_recibida_pdf', 'document_activity', 'document_inbox') loop
    execute format('select exists (select 1 from %s where %I = $1)', t.tabla, t.col) into v_hay using s.id;
    if v_hay then v_ata := t.tabla::text; exit; end if;
  end loop;
  v_no := case
    when s.id is null or f.estado <> 'factura' or i.email_id is distinct from 'drive:' || r.drive_id then 'De este PDF no salió ninguna factura leída entera.'
    when l.pieza is not null or l.motivo is null or v_mezcla is not true then 'No consta que esa lectura mezcle varias: puede ser una de sus facturas.'
    when s.status <> 'en_revision' or s.source <> 'ocr' then format('La factura leída ya no está por revisar (%s).', s.status)
    when s.not_duplicate_confirmed_at is not null or exists (select 1 from public.document_activity x where s.id = x.supplier_invoice_id and x.actor = 'persona') then 'Una persona ya ha hecho algo con esa factura.'
    when s.journal_entry_id is not null or exists (select 1 from public.journal_entry x where x.account_id = s.account_id and x.source_type = 'supplier_invoice' and x.source_id = s.id) then 'Esa factura tiene un asiento.'
    when exists (select 1 from public.conta_estimacion_grupo x where x.documento = 'recibida' and x.documento_id = s.id)
      or exists (select 1 from public.supplier_invoice_auto x where x.invoice_id = s.id and x.estado in ('apuntada', 'deshecha', 'ya_contabilizada')) then 'Esa factura está en los libros, o lo ha estado.'
    when v_ata is not null or exists (select 1 from public.conta_pago_justificante x where x.invoice_id = s.id) or exists (select 1 from public.conta_banco_comision x where x.factura_id = s.id)
      then format('Esa factura ya se ha usado (%s).', coalesce(v_ata, 'en Bancos o en Pagos'))
    when exists (select 1 from public.document_inbox x where x.id <> i.id and s.id in (x.supplier_invoice_id, x.duplicate_of_invoice_id)) then 'Otro documento ha llevado a esa misma factura.'
    when not exists (select 1 from public.conta_drive_carpeta x where x.id = r.carpeta_id and x.activa) then 'Su carpeta de Drive está apagada: no entraría ninguna.'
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
