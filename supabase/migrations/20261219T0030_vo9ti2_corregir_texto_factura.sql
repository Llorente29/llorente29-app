-- supabase/migrations/20261219T0030_vo9ti2_corregir_texto_factura.sql
--
-- TXT1 · Corregir el TEXTO de una factura emitida, aunque ya se haya enviado, sin rectificativa (Julio, 19/12).
-- Caso real: 2026/1/3132, el concepto de una línea estaba mal. Importes, IVA, cliente, NIF, fechas y huella NO cambian:
-- solo el concepto de las líneas. Por eso no vale la regla de «ya enviada» de «Modificar» (que cambia cifras y asientos).
-- Solo AÑADE dos funciones; no toca ninguna existente.
--   · conta_venta_se_puede_corregir_texto(id): si se puede y, si no, por qué. Bloquea solo lo que de verdad lo impide:
--     no es suya, no es admin/encargado, no está emitida, está anulada, o ya está en VeriFactu (su registro la lleva
--     firmada: ahí sí rectificativa).
--   · conta_venta_corregir_texto(id, lineas[{posicion, concepto}], motivo, quien): cambia el concepto, deja el PDF por
--     rehacer (la huella no incluye las líneas), y apunta quién, cuándo, el motivo y el antes y el después en el historial.
-- Vuelta atrás: supabase/vuelta-atras/20261219T0030_vo9ti2_corregir_texto_factura.down.sql

create or replace function public.conta_venta_se_puede_corregir_texto(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_f public.customer_invoice; v_no text; v_motivo text; v_env_cuando timestamptz; v_ult record;
begin
  select * into v_f from public.customer_invoice where id = p_id;
  if v_f.id is null or not public.belongs_to_account(v_f.account_id) then
    return jsonb_build_object('puede', false, 'porque', 'Esa factura no está.', 'motivo', 'no_esta');
  end if;
  select min(x.creado_at) into v_env_cuando from public.conta_factura_envio x where x.invoice_id = p_id and coalesce(x.estado, '') not in ('fallido', 'error', 'rechazado');
  v_env_cuando := coalesce(v_env_cuando, v_f.sent_at);
  if v_f.status <> 'emitida' then
    v_no := case v_f.status when 'anulada' then 'Esta factura está anulada: no se toca.' else 'Esta factura aún no está emitida: se cambia en su borrador.' end; v_motivo := 'estado';
  elsif exists (select 1 from public.verifactu_registro r where r.invoice_id = p_id)
        or exists (select 1 from public.verifactu_factura_estado s where s.invoice_id = p_id and s.estado <> 'no_se_envia') then
    v_no := 'Esta factura ya está en VeriFactu: el texto va firmado. Hay que hacer la rectificativa.'; v_motivo := 'verifactu';
  elsif not public.current_user_is_admin_or_manager_of(v_f.account_id) then
    v_no := 'Solo un administrador o un encargado de la cuenta corrige el texto de una factura emitida.'; v_motivo := 'permiso';
  end if;
  select ev.at, ev.by_name into v_ult from public.customer_invoice_event ev where ev.invoice_id = p_id and ev.kind = 'texto_corregido' order by ev.at desc limit 1;
  return jsonb_build_object('puede', v_no is null, 'porque', v_no, 'motivo', v_motivo,
    'enviada', v_env_cuando is not null, 'enviada_cuando', v_env_cuando,
    'corregida', case when v_ult.at is not null then jsonb_build_object('cuando', v_ult.at, 'quien', v_ult.by_name) end);
end $function$;
revoke all on function public.conta_venta_se_puede_corregir_texto(uuid) from public, anon;
grant execute on function public.conta_venta_se_puede_corregir_texto(uuid) to authenticated;

create or replace function public.conta_venta_corregir_texto(p_id uuid, p_lineas jsonb, p_motivo text, p_quien_nombre text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_f public.customer_invoice; v_se jsonb; v_quien text; x jsonb; v_pos int; v_nuevo text; v_viejo text; v_cambios jsonb := '[]'::jsonb;
  v_textos text[] := '{}'; v_antes jsonb; v_despues jsonb; v_motivo text := nullif(btrim(coalesce(p_motivo, '')), ''); v_enviada boolean;
begin
  if v_motivo is null then raise exception 'Di el motivo de la corrección: queda apuntado en el historial de la factura.' using errcode = '22023'; end if;
  if p_lineas is null or jsonb_typeof(p_lineas) <> 'array' or jsonb_array_length(p_lineas) = 0 then
    raise exception 'No hay ningún concepto que cambiar.' using errcode = '22023';
  end if;
  select * into v_f from public.customer_invoice where id = p_id for update;
  v_se := public.conta_venta_se_puede_corregir_texto(p_id);
  if not coalesce((v_se->>'puede')::boolean, false) then raise exception '%', v_se->>'porque' using errcode = '23514'; end if;
  v_enviada := coalesce((v_se->>'enviada')::boolean, false);
  v_quien := coalesce(nullif(btrim(p_quien_nombre), ''), public.conta_nombre_actor(), 'una persona');

  select coalesce(jsonb_agg(jsonb_build_object('posicion', l.position, 'concepto', l.concept) order by l.position), '[]') into v_antes
    from public.customer_invoice_line l where l.invoice_id = p_id;

  set constraints public.trg_journal_entry_valida_con_pdf immediate;
  alter table public.customer_invoice disable trigger trg_customer_invoice_inalterable;
  alter table public.customer_invoice_line disable trigger trg_customer_invoice_line_inalterable;
  for x in select * from jsonb_array_elements(p_lineas) loop
    v_pos := (x->>'posicion')::int;
    v_nuevo := btrim(coalesce(x->>'concepto', ''));
    if v_nuevo = '' then raise exception 'El concepto de la línea % no puede quedar vacío.', v_pos using errcode = '22023'; end if;
    select l.concept into v_viejo from public.customer_invoice_line l where l.invoice_id = p_id and l.position = v_pos;
    if not found then raise exception 'La factura no tiene la línea %.', v_pos using errcode = '22023'; end if;
    if v_viejo is distinct from v_nuevo then
      update public.customer_invoice_line set concept = v_nuevo where invoice_id = p_id and position = v_pos;
      v_cambios := v_cambios || jsonb_build_object('linea', v_pos, 'antes', v_viejo, 'ahora', v_nuevo);
      v_textos := array_append(v_textos, format('línea %s: «%s» → «%s»', v_pos, v_viejo, v_nuevo));
    end if;
  end loop;
  if jsonb_array_length(v_cambios) = 0 then
    alter table public.customer_invoice_line enable trigger trg_customer_invoice_line_inalterable;
    alter table public.customer_invoice enable trigger trg_customer_invoice_inalterable;
    set constraints public.trg_journal_entry_valida_con_pdf deferred;
    return jsonb_build_object('nada', true, 'texto', 'No había nada que cambiar: los conceptos ya eran esos.');
  end if;
  -- El PDF lleva el texto: se rehace (la huella no incluye las líneas: no cambia).
  update public.customer_invoice set pdf_path = null, pdf_sha256 = null, pdf_bytes = null where id = p_id;
  delete from public.journal_entry_document d where d.entry_id = v_f.entry_id and d.kind = 'factura_expedida';
  alter table public.customer_invoice_line enable trigger trg_customer_invoice_line_inalterable;
  alter table public.customer_invoice enable trigger trg_customer_invoice_inalterable;
  set constraints public.trg_journal_entry_valida_con_pdf deferred;

  select coalesce(jsonb_agg(jsonb_build_object('posicion', l.position, 'concepto', l.concept) order by l.position), '[]') into v_despues
    from public.customer_invoice_line l where l.invoice_id = p_id;
  perform public._conta_venta_evento(p_id, 'texto_corregido',
    format('Texto corregido por %s (misma factura %s, mismos importes): %s. Motivo: %s.%s', v_quien, v_f.number_text, array_to_string(v_textos, '; '), rtrim(v_motivo, '.'),
           case when v_enviada then ' Ya estaba enviada al cliente: hay que reenviarla.' else '' end),
    jsonb_build_object('cambios', v_cambios, 'antes', v_antes, 'despues', v_despues, 'motivo', v_motivo, 'enviada', v_enviada, 'huella', v_f.hash), v_quien);
  return jsonb_build_object('nada', false, 'enviada', v_enviada, 'cambios', v_cambios, 'pdf', 'por_rehacer',
    'texto', format('Texto corregido en la %s: %s cambio%s. Importes y huella, igual.', v_f.number_text, jsonb_array_length(v_cambios), case when jsonb_array_length(v_cambios) = 1 then '' else 's' end));
end $function$;
revoke all on function public.conta_venta_corregir_texto(uuid, jsonb, text, text) from public, anon;
grant execute on function public.conta_venta_corregir_texto(uuid, jsonb, text, text) to authenticated;
