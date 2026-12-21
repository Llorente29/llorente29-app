-- supabase/migrations/20261221T0830_i4obyj_te3c_seguir_facturar_extra.sql
--
-- TE3c · Seguir, facturar y devolver la nota de un trabajo extra (spec: TE3_especificacion.md). SOLO AÑADE funciones; no cambia ninguna existente
-- ni ninguna fila. Con 0 notas extra con cargo en GoCardless (hoy son 0), no hace nada.
--
--   · conta_extra_nota_seguir(empresa)         · como conta_cobro_seguir pero sobre conta_extra_nota: estados, «visto cobrado», factura un día hábil SEPA
--                                                 después, liquidado-y-devuelto y devolución. Cada nota en su begin/exception, con evento «fallo».
--   · _conta_extra_nota_facturar(nota)         · la factura con el patrón de _conta_cobro_facturar (mismos ayudantes); nunca una factura que no cuadre con lo
--                                                 cobrado; ata la factura al cargo (conta_gc_cobro_factura) con el ajuste conta.te3_factura_de_nota de la guardia de TE3a.
--   · _conta_extra_nota_devolver(nota)         · el asiento de devolución (430 / plataforma) como _conta_cobro_devolver.
--   · _conta_extra_nota_tarea_devuelta(nota)   · la tarea en el CRM (embudo Cobros): «Trabajo extra NC-… devuelto: X €». No toca _conta_crm_cobro_sincronizar.
--   · conta_envio_factura_extra_empezar(fact)  · el envío de esa factura por el camino de siempre (conta_envio_factura_empezar), en nombre de quien mandó el cargo.
-- NO toca conta_recibo, conta_cobro_seguir, _conta_cobro_facturar ni _conta_cobro_devolver. Lo devuelto de un extra NO entra aún en «Debe» (G04) ni en
-- recobro (leen conta_recibo): se ve en la ficha (TE3e) y en TE4.
-- Vuelta atrás: supabase/vuelta-atras/20261221T0830_i4obyj_te3c_seguir_facturar_extra.down.sql

-- ── 1 · La tarea del CRM de un extra devuelto ───────────────────────────────────────────────────────────────────
create or replace function public._conta_extra_nota_tarea_devuelta(p_nota uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  n public.conta_extra_nota; v_aj public.conta_crm_cobro_ajuste; v_emb uuid; v_obj uuid; v_paso uuid; v_reg uuid; v_cliente text; v_importe numeric; v_titulo text;
  v_origen text; v_tarea uuid;
begin
  select * into n from public.conta_extra_nota where id = p_nota;
  if n.id is null or n.numero is null then return; end if;
  select * into v_aj from public.conta_crm_cobro_ajuste where company_id = n.company_id;
  if v_aj.company_id is null or not v_aj.encendido then return; end if;
  v_emb := public._conta_crm_cobros_preparar(n.account_id);
  select objeto_id into v_obj from public.conta_crm_embudo where id = v_emb;
  select id into v_paso from public.conta_crm_paso where embudo_id = v_emb and clave = 'devuelto';
  if v_paso is null then raise exception 'Al embudo de Cobros le falta el paso «devuelto».'; end if;
  select name into v_cliente from public.party where id = n.party_id;
  v_importe := round(n.total_cent / 100.0, 2);
  v_titulo := left('Trabajo extra ' || n.numero || ' · ' || coalesce(nullif(trim(v_cliente), ''), 'Cliente'), 200);
  v_origen := current_setting('conta_crm.origen', true);
  perform set_config('conta_crm.origen', 'cobros', true);
  begin
    select id into v_reg from public.conta_crm_registro where externo_crm = 'sumied_cobros' and datos ->> 'extra_nota_id' = n.id::text;
    if v_reg is null then
      insert into public.conta_crm_registro (account_id, objeto_id, embudo_id, paso_id, titulo, responsable_id, importe, origen, party_id, externo_crm, datos)
      values (n.account_id, v_obj, v_emb, v_paso, v_titulo, v_aj.tarea_para, v_importe, 'cobros', n.party_id, 'sumied_cobros',
              jsonb_build_object('extra_nota_id', n.id, 'company_id', n.company_id, 'numero', n.numero, 'cargo_el', n.cargo_el, 'motivo', n.motivo_devolucion))
      returning id into v_reg;
    else
      update public.conta_crm_registro set paso_id = v_paso, titulo = v_titulo, importe = v_importe,
             datos = datos || jsonb_build_object('numero', n.numero, 'cargo_el', n.cargo_el, 'motivo', n.motivo_devolucion)
       where id = v_reg and (paso_id is distinct from v_paso or datos ->> 'motivo' is distinct from n.motivo_devolucion);
    end if;
    if not exists (select 1 from public.conta_crm_tarea t where t.registro_id = v_reg and 'cobro_devuelto' = any (t.etiquetas)
                    and t.padre_id is null and coalesce(t.estado, 'pendiente') not in ('hecha', 'cancelada')) then
      insert into public.conta_crm_tarea (account_id, registro_id, party_id, titulo, detalle, vence_at, responsable_id, etiquetas, prioridad)
      values (n.account_id, v_reg, n.party_id,
              left('Trabajo extra ' || n.numero || ' devuelto: ' || replace(to_char(v_importe, 'FM999999990.00'), '.', ',') || ' € · '
                   || coalesce(nullif(trim(v_cliente), ''), 'Cliente'), 200),
              'El banco ha devuelto el cargo de la nota de trabajo extra ' || n.numero || coalesce(' (motivo ' || nullif(n.motivo_devolucion, '') || ')', '')
                || '. Vuelve a deberse; no pasa por la nota del mes.',
              public._conta_crm_cobro_vence(v_aj.tarea_dias), v_aj.tarea_para, array['cobro_devuelto'], 3)
      returning id into v_tarea;
    end if;
    perform set_config('conta_crm.origen', coalesce(v_origen, ''), true);
  exception when others then
    perform set_config('conta_crm.origen', coalesce(v_origen, ''), true);
    raise;
  end;
end $$;
revoke all on function public._conta_extra_nota_tarea_devuelta(uuid) from public, anon, authenticated;

-- ── 2 · La factura ──────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public._conta_extra_nota_facturar(p_nota uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  n public.conta_extra_nota; e public.conta_cargo_extra; v_aj jsonb; v_antes jsonb; v_id uuid; v_g jsonb; v_ev jsonb; v_numero text; v_fecha date; v_cobro date; v_tipo uuid;
  v_705 uuid; v_lin jsonb := '[]'::jsonb; v_fact jsonb; v_x jsonb; v_cli text; v_nombre text; v_pago uuid; v_entry uuid; v_total numeric; v_wl uuid; v_ya uuid;
  v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_con_ret boolean;
begin
  select * into n from public.conta_extra_nota where id = p_nota for update;
  if n.invoice_id is not null then return jsonb_build_object('ya', true, 'factura', n.invoice_id); end if;
  if n.gc_cobro_id is null then raise exception 'Esa nota no tiene cargo en GoCardless: no hay factura.' using errcode = '23514'; end if;
  -- O ya no confirmado, pero GoCardless lo liquidó (llegó al banco): también se factura (como el nº 79 del mes).
  if n.gc_estado not in ('confirmed', 'paid_out')
     and not exists (select 1 from public.conta_gc_cobro b where b.company_id = n.company_id and b.gc_id = n.gc_cobro_id and b.payout_gc_id is not null) then
    raise exception 'Sin el cobro confirmado no hay factura.' using errcode = '23514';
  end if;
  -- Nunca dos facturas de un cobro: si el cargo ya tiene una atada, la nota se ata a ella.
  select k.invoice_id into v_ya from public.conta_gc_cobro_factura k where k.company_id = n.company_id and k.gc_id = n.gc_cobro_id;
  if v_ya is not null then
    select number_text into v_numero from public.customer_invoice where id = v_ya;
    update public.conta_extra_nota set invoice_id = v_ya, estado = 'facturada', updated_at = now() where id = n.id;
    perform public._conta_extra_nota_evento(n.id, 'facturada', format('Este cobro ya tenía su factura, la %s: no se hace otra.', coalesce(v_numero, 'sin número')),
      jsonb_build_object('factura', v_ya, 'numero', v_numero, 'ya', true), null);
    return jsonb_build_object('factura', v_ya, 'numero', v_numero, 'ya', true);
  end if;
  if n.enviado_por is null then raise exception 'No se sabe quién envió el cargo: la factura se emite en su nombre.' using errcode = '23514'; end if;
  select * into e from public.conta_cargo_extra where id = n.cargo_extra_id;
  v_aj := public._conta_cobro_ajustes(n.company_id);
  if round(coalesce(e.iva_pct, 0), 2) <> round((v_aj->>'iva_pct')::numeric, 2) then
    raise exception 'El trabajo extra lleva IVA al % %% y la empresa factura al % %%: no se emite sola; se factura a mano.', e.iva_pct, v_aj->>'iva_pct' using errcode = '23514';
  end if;
  v_fecha := v_hoy;
  v_cobro := least(coalesce(n.confirmado_el, n.cargo_el, v_hoy), v_hoy);
  v_con_ret := exists (select 1 from jsonb_array_elements(n.lineas) x where coalesce((x->>'retencionPct')::numeric, 0) > 0);
  v_antes := public._conta_cobro_como(n.enviado_por, n.account_id);
  begin
    v_705 := public._conta_cobro_cuenta(n.company_id, v_aj->>'cuenta_ingresos', 'Prestaciones de servicios', n.enviado_por_name);
    select id into v_tipo from public.tax_rate where is_system and code = 'iva_general' and rate = (v_aj->>'iva_pct')::numeric limit 1;
    if v_tipo is null then raise exception 'No encuentro el IVA general al % %%.', v_aj->>'iva_pct' using errcode = '23514'; end if;
    insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
    values (n.account_id, n.company_id, public._conta_cobro_cuenta(n.company_id, v_aj->>'cuenta_iva', 'IVA repercutido ' || (v_aj->>'iva_pct') || ' %', n.enviado_por_name),
            'tax_rate', v_tipo::text, 'repercutido', 'manual')
    on conflict (company_id, entity, entity_id, role) do nothing;
    v_cli := public._conta_cobro_cuenta_cliente(n.company_id, n.party_id, n.enviado_por_name);
    perform public._conta_cobro_cuenta(n.company_id, v_aj->>'cuenta_plataforma', 'Plataforma GoCardless', n.enviado_por_name);
    if v_con_ret then
      perform public._conta_cobro_cuenta(n.company_id, v_aj->>'cuenta_retencion', 'Hacienda Pública, retenciones y pagos a cuenta', n.enviado_por_name);
    end if;
    for v_x in select * from jsonb_array_elements(n.lineas) loop
      v_wl := null;
      if coalesce((v_x->>'retencionPct')::numeric, 0) > 0 then
        select id into v_wl from public.withholding_rate where is_system and rate = (v_x->>'retencionPct')::numeric
           and code = case when (v_x->>'retencionPct')::numeric = 7 then 'profesional_inicio' else 'profesional' end limit 1;
        if v_wl is null then raise exception 'No encuentro la retención del % %% de «%».', v_x->>'retencionPct', v_x->>'concepto' using errcode = '23514'; end if;
      end if;
      v_lin := v_lin || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('concepto', v_x->>'concepto', 'cantidad', (v_x->>'cantidad')::numeric,
        'precio', (v_x->>'precioCent')::numeric / 100, 'descuento', 0, 'tipo_id', v_tipo, 'cuenta_id', v_705, 'retencion_id', v_wl)));
    end loop;
    -- La cuota de IVA de la línea, la del cargo (una sola línea por nota extra): el total sale justo el cobrado.
    v_fact := jsonb_build_object('lineas', (select jsonb_agg(x || jsonb_build_object('ivaCent', e.iva_cent)) from jsonb_array_elements(n.lineas) x));
    v_g := public.conta_venta_guardar(n.company_id, null, jsonb_build_object('cliente_id', n.party_id, 'fecha', v_fecha, 'serie', v_aj->>'serie',
      'notas', 'Nota de cargo ' || n.numero || ' · Trabajo extra, cobrado por domiciliación SEPA (GoCardless).'), v_lin, n.enviado_por_name);
    v_id := (v_g->>'id')::uuid;
    v_total := public._conta_cobro_cuota_exacta(v_id, v_fact, (v_g->>'total')::numeric);
    -- Nunca una factura que no cuadra con su cobro.
    if round(v_total * 100) <> n.total_cent then
      raise exception 'La factura saldría por % € y el cobro fue de % €: no se emite.', v_total, n.total_cent / 100.0 using errcode = '23514';
    end if;
    v_ev := public.conta_venta_emitir(v_id, n.enviado_por_name);
    select number_text into v_numero from public.customer_invoice where id = v_id;
    perform public.conta_venta_cobrar(v_id, v_cobro, n.total_cent / 100.0, 'GoCardless', 'Domiciliación SEPA ' || coalesce(n.gc_cobro_id, '') || ' · ' || n.numero, n.enviado_por_name);
    select id into v_pago from public.customer_invoice_payment where invoice_id = v_id order by created_at desc limit 1;
    select name into v_nombre from public.party where id = n.party_id;
    v_entry := public._conta_cobro_asiento(n.company_id, v_cobro, v_numero || '-' || coalesce(v_nombre, 'Cliente'), v_numero, n.party_id, v_pago,
      jsonb_build_array(
        jsonb_build_object('cuenta', v_aj->>'cuenta_plataforma', 'concepto', v_numero || '-' || coalesce(v_nombre, 'Cliente'), 'debe', n.total_cent / 100.0, 'haber', 0),
        jsonb_build_object('cuenta', v_cli, 'tercero_id', n.party_id, 'concepto', v_numero || '-' || coalesce(v_nombre, 'Cliente'), 'debe', 0, 'haber', n.total_cent / 100.0)),
      n.enviado_por_name, n.enviado_por);
    update public.customer_invoice_payment set entry_id = v_entry where id = v_pago;
    -- La factura, atada a su cargo (la guardia de TE3a la deja pasar solo con este ajuste).
    perform set_config('conta.te3_factura_de_nota', v_id::text, true);
    insert into public.conta_gc_cobro_factura (company_id, account_id, gc_id, invoice_id) values (n.company_id, n.account_id, n.gc_cobro_id, v_id);
    perform set_config('conta.te3_factura_de_nota', '', true);
  exception when others then
    perform set_config('conta.te3_factura_de_nota', '', true);
    perform public._conta_cobro_dejar(v_antes);
    raise;
  end;
  perform public._conta_cobro_dejar(v_antes);
  update public.conta_extra_nota set invoice_id = v_id, asiento_cobro = v_entry, confirmado_el = v_cobro, estado = 'facturada', updated_at = now() where id = n.id;
  perform public._conta_extra_nota_evento(n.id, 'facturada', format('Cobrado el %s y facturado: %s.', to_char(v_cobro, 'DD/MM/YYYY'), v_numero),
    jsonb_build_object('factura', v_id, 'numero', v_numero, 'asiento', v_entry, 'nota', n.numero), n.enviado_por_name);
  return jsonb_build_object('factura', v_id, 'numero', v_numero, 'asiento', v_entry);
end $$;
revoke all on function public._conta_extra_nota_facturar(uuid) from public, anon, authenticated;

-- ── 3 · La devolución ───────────────────────────────────────────────────────────────────────────────────────────
create or replace function public._conta_extra_nota_devolver(p_nota uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare n public.conta_extra_nota; v_aj jsonb; v_antes jsonb; v_cli text; v_numero text; v_nombre text; v_entry uuid; v_fecha date := (now() at time zone 'Europe/Madrid')::date; v_que text;
begin
  select * into n from public.conta_extra_nota where id = p_nota for update;
  if n.asiento_cobro is null or n.asiento_devolucion is not null then return jsonb_build_object('nada', true); end if;
  v_aj := public._conta_cobro_ajustes(n.company_id);
  v_que := case when n.gc_estado = 'charged_back' then 'Retrocedido' else 'Devuelto' end;
  select number_text into v_numero from public.customer_invoice where id = n.invoice_id;
  select name into v_nombre from public.party where id = n.party_id;
  v_antes := public._conta_cobro_como(n.enviado_por, n.account_id);
  begin
    v_cli := public._conta_cobro_cuenta_cliente(n.company_id, n.party_id, n.enviado_por_name);
    v_entry := public._conta_cobro_asiento(n.company_id, v_fecha, v_que || ' ' || v_numero || '-' || coalesce(v_nombre, 'Cliente'), v_numero, n.party_id, n.id,
      jsonb_build_array(
        jsonb_build_object('cuenta', v_cli, 'tercero_id', n.party_id, 'concepto', v_que || ' ' || v_numero || '-' || coalesce(v_nombre, 'Cliente'), 'debe', n.total_cent / 100.0, 'haber', 0),
        jsonb_build_object('cuenta', v_aj->>'cuenta_plataforma', 'concepto', v_que || ' ' || v_numero || '-' || coalesce(v_nombre, 'Cliente'), 'debe', 0, 'haber', n.total_cent / 100.0)),
      n.enviado_por_name, n.enviado_por);
  exception when others then
    perform public._conta_cobro_dejar(v_antes);
    raise;
  end;
  perform public._conta_cobro_dejar(v_antes);
  update public.conta_extra_nota set asiento_devolucion = v_entry, updated_at = now() where id = n.id;
  perform public._conta_extra_nota_evento(n.id, case when n.gc_estado = 'charged_back' then 'retrocedida' else 'devuelta' end,
    format('%s después de cobrarse: se deshace el cobro de la %s y vuelve a deberse; la factura se queda.', v_que, v_numero), jsonb_build_object('asiento', v_entry), null);
  return jsonb_build_object('asiento', v_entry);
end $$;
revoke all on function public._conta_extra_nota_devolver(uuid) from public, anon, authenticated;

-- ── 4 · El seguimiento ──────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.conta_extra_nota_seguir(p_company uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_x record; v_nuevo text; v_facturadas int := 0; v_deshechos int := 0; v_cambios int := 0; v_fallos int := 0; v_esperan int := 0;
  v_msg text; v_visto timestamptz; v_el date; v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_motivo text;
begin
  for v_x in
    select n.id, n.estado, n.gc_estado, n.invoice_id, n.asiento_cobro, n.asiento_devolucion, b.estado as gc, b.fecha, n.motivo_devolucion, b.motivo_es as motivo_gc,
           (b.payout_gc_id is not null) as liquidado, n.cobrado_visto_at, n.numero, n.total_cent
      from public.conta_extra_nota n join public.conta_gc_cobro b on b.company_id = n.company_id and b.gc_id = n.gc_cobro_id
     where n.company_id = p_company and n.gc_cobro_id is not null and n.estado not in ('cancelada', 'anulada')
  loop
    -- El estado, el motivo y la tarea van FUERA del bloque de la factura: si facturar falla, lo visto no se deshace.
    begin
      v_visto := v_x.cobrado_visto_at;
      -- La primera vez que se ve cobrado, se apunta cuándo: la factura sale un día hábil de SEPA después.
      if v_x.gc in ('confirmed', 'paid_out') and v_visto is null then
        v_visto := now();
        update public.conta_extra_nota set cobrado_visto_at = v_visto where id = v_x.id;
      end if;
      v_el := case when v_visto is not null then public._conta_cobro_facturable_el(v_visto) end;
      if v_x.gc is distinct from v_x.gc_estado then
        v_nuevo := case public._conta_cobro_estado(v_x.gc, v_x.invoice_id is not null)
          when 'enviado' then 'enviada' when 'en_el_banco' then 'en_el_banco' when 'cobrado' then 'cobrada' when 'facturado' then 'facturada'
          when 'devuelto' then 'devuelta' when 'retrocedido' then 'retrocedida' when 'cancelado' then 'cancelada' else v_x.estado end;
        update public.conta_extra_nota set gc_estado = v_x.gc, estado = v_nuevo,
          confirmado_el = case when v_x.gc in ('confirmed', 'paid_out') then coalesce(confirmado_el, v_x.fecha) else confirmado_el end, updated_at = now()
         where id = v_x.id;
        perform public._conta_extra_nota_evento(v_x.id, v_nuevo, case v_nuevo
          when 'en_el_banco' then 'Cobro en el banco del cliente.'
          when 'cobrada' then 'Cobro confirmado. Si el banco no lo devuelve antes, se factura el ' || to_char(v_el, 'DD/MM/YYYY') || '.'
          when 'devuelta' then case when v_x.asiento_cobro is null then 'Devuelto sin fondos: vuelve a deberse y no tiene factura.' else 'Devuelto.' end
          when 'retrocedida' then 'Retrocedido: el cliente lo reclamó a su banco.'
          when 'cancelada' then 'Cancelado en GoCardless: no se ha cobrado.'
          else 'Enviado.' end, jsonb_build_object('gocardless', v_x.gc), null);
        if v_nuevo in ('devuelta', 'retrocedida') then
          perform public._conta_extra_nota_evento(v_x.id, v_nuevo, 'Vuelve a deberse: ' || public._conta_qbo_eur(v_x.total_cent) || ' €'
            || case when v_x.invoice_id is not null then '. Su factura se queda; lo cobrado se deshace.' else ', y no tiene factura.' end,
            jsonb_build_object('gocardless', v_x.gc, 'antes', v_x.estado), null);
        end if;
        v_cambios := v_cambios + 1;
        -- Entra en devuelto: UNA tarea en el CRM, solo al entrar (si falla, queda dicho y lo demás sigue).
        if v_x.gc in ('failed', 'charged_back', 'customer_approval_denied') then
          begin
            perform public._conta_extra_nota_tarea_devuelta(v_x.id);
          exception when others then
            get stacked diagnostics v_msg = message_text;
            perform public._conta_extra_nota_evento(v_x.id, 'fallo', 'No se ha podido crear la tarea del CRM: ' || v_msg, null, null);
          end;
        end if;
      end if;
      -- El motivo del devuelto o el retrocedido, en la nota, en cuanto la lectura lo trae.
      if v_x.gc in ('failed', 'charged_back', 'customer_approval_denied') and v_x.motivo_gc is not null and v_x.motivo_devolucion is distinct from v_x.motivo_gc then
        update public.conta_extra_nota set motivo_devolucion = v_x.motivo_gc, updated_at = now() where id = v_x.id;
      end if;
    exception when others then
      get stacked diagnostics v_msg = message_text;
      v_fallos := v_fallos + 1;
      perform public._conta_extra_nota_evento(v_x.id, 'fallo', 'No se ha podido terminar: ' || v_msg, null, null);
      continue;
    end;
    -- Solo la factura y la devolución, en su propio bloque.
    begin
      if v_x.gc in ('confirmed', 'paid_out') and v_x.invoice_id is null then
        if v_hoy >= v_el then
          perform public._conta_extra_nota_facturar(v_x.id);
          v_facturadas := v_facturadas + 1;
        else
          v_esperan := v_esperan + 1;
        end if;
      elsif v_x.gc in ('failed', 'charged_back') and v_x.invoice_id is null and v_x.liquidado then
        -- Liquidado y después devuelto o reclamado: su factura y su cobro, y después la devolución.
        perform public._conta_extra_nota_facturar(v_x.id);
        perform public._conta_extra_nota_devolver(v_x.id);
        update public.conta_extra_nota set estado = case when v_x.gc = 'charged_back' then 'retrocedida' else 'devuelta' end, updated_at = now() where id = v_x.id;
        v_facturadas := v_facturadas + 1; v_deshechos := v_deshechos + 1;
      elsif v_x.gc in ('failed', 'charged_back') and v_x.asiento_cobro is not null and v_x.asiento_devolucion is null then
        perform public._conta_extra_nota_devolver(v_x.id);
        v_deshechos := v_deshechos + 1;
      end if;
    exception when others then
      get stacked diagnostics v_msg = message_text;
      v_fallos := v_fallos + 1;
      perform public._conta_extra_nota_evento(v_x.id, 'fallo', 'No se ha podido terminar: ' || v_msg, null, null);
    end;
  end loop;
  return jsonb_build_object('cambios', v_cambios, 'facturadas', v_facturadas, 'esperan', v_esperan, 'deshechos', v_deshechos, 'fallos', v_fallos);
end $$;
revoke all on function public.conta_extra_nota_seguir(uuid) from public, anon, authenticated;
grant execute on function public.conta_extra_nota_seguir(uuid) to service_role;

-- ── 5 · El envío de la factura de una nota extra ────────────────────────────────────────────────────────────────
create or replace function public.conta_envio_factura_extra_empezar(p_invoice uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare n public.conta_extra_nota; v_antes jsonb; v_e jsonb;
begin
  select * into n from public.conta_extra_nota where invoice_id = p_invoice and numero is not null limit 1;
  if n.id is null then raise exception 'Esa factura no es de una nota de trabajo extra.' using errcode = 'P0002'; end if;
  if n.enviado_por is null then raise exception 'No se sabe quién mandó el cargo de la nota %: la factura se envía en su nombre.', n.numero using errcode = '23514'; end if;
  v_antes := public._conta_cobro_como(n.enviado_por, n.account_id);
  begin
    v_e := public.conta_envio_factura_empezar(p_invoice, false, 'Sumied (al cobrarse la ' || n.numero || ')');
  exception when others then
    perform public._conta_cobro_dejar(v_antes);
    raise;
  end;
  perform public._conta_cobro_dejar(v_antes);
  return v_e || jsonb_build_object('nota', n.numero);
end $$;
revoke all on function public.conta_envio_factura_extra_empezar(uuid) from public, anon, authenticated;
grant execute on function public.conta_envio_factura_extra_empezar(uuid) to service_role;
