-- cambia: public.conta_venta_corregir_texto · prueba: supabase/staging/sql/20261219_txt1_corregir_texto_prueba.sql
--
-- supabase/migrations/20261219T0830_vo9ti2_corregir_texto_estricto.sql
--
-- TXT1b · Lo que salió de la revisión del #1332 (19/12), sobre la 0030 ya aplicada (su función, solo de este PR; no está en el camino del pedido):
--   1. PDF y libro NUNCA distintos: en una factura de «Facturar el mes» se casan TODAS las filas de pdf_datos sobre lo de antes, ANTES de tocar nada,
--      y si una línea cambiada no tiene su fila, PARA sin guardar nada (antes solo avisaba). Dos líneas iguales cambiadas en la misma llamada
--      (la 3132) ya no se pisan: cada una va a su fila por orden.
--   2. ERP10 y Diez: si la factura ya salió, lo dice (como «Modificar») y lo apunta en el historial (erp10/diez) para cambiarla allí.
--   4. Quién: el del servidor (conta_nombre_actor) antes que el que manda el navegador.
-- (El punto 3, apuntar el mensaje propio del correo, es de la función de borde conta-venta-correo, en el mismo PR.)
-- Vuelta atrás: la 0030 la deja como estaba (su .down borra las dos funciones; esta es solo un CREATE OR REPLACE, misma firma).
select public._respaldar_funcion('public.conta_venta_corregir_texto(uuid,jsonb,text,text)', '20261219T0830_vo9ti2_corregir_texto_estricto');

create or replace function public.conta_venta_corregir_texto(p_id uuid, p_lineas jsonb, p_motivo text, p_quien_nombre text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_f public.customer_invoice; v_se jsonb; v_quien text; x jsonb; v_pos int; v_nuevo text; v_viejo text; v_cambios jsonb := '[]'::jsonb;
  v_textos text[] := '{}'; v_antes jsonb; v_despues jsonb; v_motivo text := nullif(btrim(coalesce(p_motivo, '')), ''); v_enviada boolean;
  v_filas jsonb; v_destino jsonb := '{}'::jsonb; v_k int; v_o bigint; v_e public.journal_entry; v_cobros uuid[]; v_erp10 boolean := false; v_diez boolean := false;
begin
  if v_motivo is null then raise exception 'Di el motivo de la corrección: queda apuntado en el historial de la factura.' using errcode = '22023'; end if;
  if p_lineas is null or jsonb_typeof(p_lineas) <> 'array' or jsonb_array_length(p_lineas) = 0 then
    raise exception 'No hay ningún concepto que cambiar.' using errcode = '22023';
  end if;
  select * into v_f from public.customer_invoice where id = p_id for update;
  v_se := public.conta_venta_se_puede_corregir_texto(p_id);
  if not coalesce((v_se->>'puede')::boolean, false) then raise exception '%', v_se->>'porque' using errcode = '23514'; end if;
  v_enviada := coalesce((v_se->>'enviada')::boolean, false);
  v_quien := coalesce(public.conta_nombre_actor(), nullif(btrim(p_quien_nombre), ''), 'una persona');

  select coalesce(jsonb_agg(jsonb_build_object('posicion', l.position, 'concepto', l.concept) order by l.position), '[]') into v_antes
    from public.customer_invoice_line l where l.invoice_id = p_id;
  select m.pdf_datos->'filas' into v_filas from public.conta_factura_sumied_emitida m where m.invoice_id = p_id and m.pdf_datos ? 'filas';

  -- 1 · Primero se casa todo, sobre lo de antes: qué fila de lo que pinta el PDF es de cada línea que cambia. Sin fila, no se guarda nada.
  for x in select * from jsonb_array_elements(p_lineas) loop
    v_pos := (x->>'posicion')::int;
    v_nuevo := btrim(coalesce(x->>'concepto', ''));
    if v_nuevo = '' then raise exception 'El concepto de la línea % no puede quedar vacío.', v_pos using errcode = '22023'; end if;
    select l.concept into v_viejo from public.customer_invoice_line l where l.invoice_id = p_id and l.position = v_pos;
    if not found then raise exception 'La factura no tiene la línea %.', v_pos using errcode = '22023'; end if;
    if v_viejo is distinct from v_nuevo and v_filas is not null then
      v_k := (select count(*) from jsonb_array_elements(v_antes) a where (a->>'posicion')::int < v_pos and lower(btrim(a->>'concepto')) = lower(v_viejo));
      select t.o into v_o from (
        select o, row_number() over (order by o) rn from jsonb_array_elements(v_filas) with ordinality t(f, o)
         where f->>'tipo' = 'linea'
           and (lower(btrim(coalesce(f->>'nombre', ''))) = lower(v_viejo) or lower(btrim(concat_ws(' · ', f->>'nombre', f->>'mes'))) = lower(v_viejo))) t
       where t.rn = v_k + 1;
      if v_o is null then
        raise exception 'No guardo nada: en el PDF de QBO de la % no encuentro la fila de «%» (línea %). El PDF y el libro no pueden quedar distintos: dímelo y se mira a mano.', v_f.number_text, v_viejo, v_pos using errcode = '23514';
      end if;
      v_destino := v_destino || jsonb_build_object(v_o::text, v_nuevo);
    end if;
  end loop;

  set constraints public.trg_journal_entry_valida_con_pdf immediate;
  alter table public.customer_invoice disable trigger trg_customer_invoice_inalterable;
  alter table public.customer_invoice_line disable trigger trg_customer_invoice_line_inalterable;
  for x in select * from jsonb_array_elements(p_lineas) loop
    v_pos := (x->>'posicion')::int;
    v_nuevo := btrim(coalesce(x->>'concepto', ''));
    select l.concept into v_viejo from public.customer_invoice_line l where l.invoice_id = p_id and l.position = v_pos;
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
  -- Lo que pinta el PDF de QBO, con el mismo texto (todas las filas a la vez, sobre lo de antes).
  if v_destino <> '{}'::jsonb then
    update public.conta_factura_sumied_emitida m set pdf_datos = jsonb_set(m.pdf_datos, '{filas}',
      (select jsonb_agg(case when v_destino ? o::text then (f - 'mes') || jsonb_build_object('nombre', v_destino->>(o::text), 'mes', null) else f end order by o)
         from jsonb_array_elements(m.pdf_datos->'filas') with ordinality t(f, o)))
     where m.invoice_id = p_id;
  end if;
  update public.customer_invoice set pdf_path = null, pdf_sha256 = null, pdf_bytes = null where id = p_id;
  delete from public.journal_entry_document d where d.entry_id = v_f.entry_id and d.kind = 'factura_expedida';
  alter table public.customer_invoice_line enable trigger trg_customer_invoice_line_inalterable;
  alter table public.customer_invoice enable trigger trg_customer_invoice_inalterable;
  set constraints public.trg_journal_entry_valida_con_pdf deferred;

  -- 2 · ¿Ya salió a ERP10 o a Diez? Como «Modificar»: lo dice y lo apunta, para cambiarla allí.
  select * into v_e from public.journal_entry where id = v_f.entry_id;
  if v_e.id is not null then
    v_cobros := public._conta_venta_e8_cobros(p_id);
    v_erp10 := public._conta_k10c_en_erp10(v_e.id) or exists (select 1 from unnest(v_cobros) c where public._conta_k10c_en_erp10(c));
    v_diez := exists (select 1 from public.external_send xs where (xs.entry_id = v_e.id or xs.entry_id = any (v_cobros)) and xs.status in ('enviado', 'enlazado'));
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('posicion', l.position, 'concepto', l.concept) order by l.position), '[]') into v_despues
    from public.customer_invoice_line l where l.invoice_id = p_id;
  perform public._conta_venta_evento(p_id, 'texto_corregido',
    format('Texto corregido por %s (misma factura %s, mismos importes): %s. Motivo: %s.%s%s', v_quien, v_f.number_text, array_to_string(v_textos, '; '), rtrim(v_motivo, '.'),
           case when v_enviada then ' Ya estaba enviada al cliente: hay que reenviarla.' else '' end,
           case when v_erp10 then ' Ya salió a ERP10: falta cambiarla allí.' when v_diez then ' Ya salió a Diez: falta cambiarla allí.' else '' end),
    jsonb_build_object('cambios', v_cambios, 'antes', v_antes, 'despues', v_despues, 'motivo', v_motivo, 'enviada', v_enviada, 'huella', v_f.hash,
                       'erp10', v_erp10, 'diez', v_diez), v_quien);
  return jsonb_build_object('nada', false, 'enviada', v_enviada, 'cambios', v_cambios, 'pdf', 'por_rehacer', 'erp10', v_erp10, 'diez', v_diez,
    'texto', format('Texto corregido en la %s: %s cambio%s. Importes y huella, igual.%s', v_f.number_text, jsonb_array_length(v_cambios), case when jsonb_array_length(v_cambios) = 1 then '' else 's' end,
                    case when v_erp10 then ' Ya salió a ERP10: cámbiala también allí.' when v_diez then ' Ya salió a Diez: cámbiala también allí.' else '' end));
end $function$;
revoke all on function public.conta_venta_corregir_texto(uuid, jsonb, text, text) from public, anon;
grant execute on function public.conta_venta_corregir_texto(uuid, jsonb, text, text) to authenticated;
