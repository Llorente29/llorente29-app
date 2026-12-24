-- supabase/vuelta-atras/20261224T1200_lm07nm_banco_falta_el_documento.down.sql
-- Vuelta atrás de la 1200: conta_banco_justificantes_datos, tal cual estaba (la de la 20261210T0100, md5 e673bad17b310899137b0bda142eb4ab).
-- Con la pantalla de después de la 1200, lo que va contra un tercero saldría como «falta el documento»: se vuelve también el front.

create or replace function public.conta_banco_justificantes_datos(p_company uuid, p_desde date default null, p_hasta date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_c public.company;
  v_inicio date;
  v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  v_desde date;
  v_hasta date;
  v_salidas numeric[];
  v_entradas numeric[];
begin
  select * into v_c from public.company where id = p_company;
  if v_c.id is null or not (public.belongs_to_account(v_c.account_id) or coalesce(auth.role(), '') = 'service_role') then
    raise exception 'Esa empresa no está.' using errcode = 'P0002';
  end if;
  v_inicio := public.conta_dia_de_inicio(p_company);
  v_hasta := coalesce(p_hasta, v_hoy);
  -- De serie: desde el día de inicio, y como mucho los cuatro últimos meses (lo de antes ya lo ha visto alguien).
  v_desde := coalesce(p_desde, greatest(coalesce(v_inicio, date '2000-01-01'), (date_trunc('month', v_hasta) - interval '3 months')::date));
  if v_inicio is not null and v_desde < v_inicio then v_desde := v_inicio; end if;
  if v_hasta < v_desde then raise exception 'Las fechas no cuadran: hasta es antes que desde.' using errcode = '22023'; end if;

  select coalesce(array_agg(distinct round(-m.amount, 2)) filter (where m.amount < 0), '{}'),
         coalesce(array_agg(distinct round(m.amount, 2)) filter (where m.amount > 0), '{}')
    into v_salidas, v_entradas
    from public.bank_movement m
   where m.company_id = p_company and m.op_date between v_desde and v_hasta and not coalesce(m.before_cutover, false);

  return jsonb_build_object(
    'empresa', jsonb_build_object('id', v_c.id, 'nombre', coalesce(nullif(btrim(v_c.trade_name), ''), v_c.legal_name), 'inicio', v_inicio,
                                  'correo', (select t.correo_facturas from public.conta_justificante_tarea t where t.company_id = p_company)),
    'desde', v_desde, 'hasta', v_hasta, 'hoy', v_hoy,
    'movimientos', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'banco', m.treasury_account_id, 'banco_nombre', coalesce(t.short_name, t.name),
               'fecha', m.op_date, 'importe', m.amount, 'concepto', coalesce(nullif(btrim(m.clean_concept), ''), m.bank_concept, ''),
               'contraparte', m.counterparty, 'estado', m.status, 'ignorado', m.ignored_reason, 'creado', m.created_at)
             order by m.op_date, m.position nulls last, m.created_at)
        from public.bank_movement m left join public.treasury_account t on t.id = m.treasury_account_id
       where m.company_id = p_company and m.op_date between v_desde and v_hasta and not coalesce(m.before_cutover, false)), '[]'::jsonb),
    -- Lo casado en Bancos (vivo), con qué.
    'casados', coalesce((
      select jsonb_agg(x) from (
        select jsonb_build_object('mov', b.movement_id, 'tipo', b.kind, 'asiento', b.journal_entry_id,
                 'recibida', bool_or(i.supplier_invoice_id is not null), 'emitida', bool_or(i.customer_invoice_id is not null),
                 'liquidacion', bool_or(i.channel_settlement_id is not null), 'otro_mov', bool_or(i.other_movement_id is not null),
                 'impuesto', bool_or(i.tax_return_id is not null),
                 'cuentas', (select coalesce(jsonb_agg(distinct ca.code), '[]'::jsonb) from public.journal_line l
                               join public.company_account ca on ca.id = l.company_account_id
                              where l.entry_id = b.journal_entry_id and ca.code not like '57%')) x
          from public.bank_match b left join public.bank_match_item i on i.match_id = b.id
         where b.company_id = p_company and b.status = 'vivo'
           and b.movement_id in (select m.id from public.bank_movement m where m.company_id = p_company and m.op_date between v_desde and v_hasta)
         group by b.movement_id, b.kind, b.journal_entry_id) q), '[]'::jsonb),
    -- Los apuntes del banco (cuentas 57…) ya contabilizados alrededor del periodo: cada línea, con las contrapartidas de su asiento.
    'apuntes', coalesce((
      select jsonb_agg(jsonb_build_object('asiento', j.id, 'fecha', j.entry_date, 'importe', l.debit - l.credit, 'concepto', coalesce(l.concept, j.concept),
               'cuentas', (select coalesce(jsonb_agg(distinct ca2.code), '[]'::jsonb) from public.journal_line l2
                             join public.company_account ca2 on ca2.id = l2.company_account_id
                            where l2.entry_id = j.id and ca2.code not like '57%'),
               'factura', exists (select 1 from public.supplier_invoice s where s.journal_entry_id = j.id or s.payment_entry_id = j.id)
                       or exists (select 1 from public.customer_invoice c where c.entry_id = j.id))
             order by j.entry_date)
        from public.journal_entry j
        join public.journal_line l on l.entry_id = j.id
        join public.company_account ca on ca.id = l.company_account_id
       where j.company_id = p_company and j.entry_date between v_desde - 5 and v_hasta + 5 and j.voided_at is null
         and (j.status = 'validado' or (j.external_program is not null and j.status = 'borrador'))
         and ca.code like '57%' and l.debit - l.credit <> 0
         and (round(l.credit, 2) = any(v_salidas) or round(l.debit, 2) = any(v_entradas))), '[]'::jsonb),
    -- Facturas recibidas que pueden casar por importe (el total, o el total menos la retención).
    'recibidas', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'fecha', s.invoice_date, 'total', s.grand_total,
               'retencion', coalesce(s.withholding_amount, 0), 'nombre', coalesce(nullif(btrim(s.issuer_name), ''), p.name, ''),
               'numero', s.invoice_number, 'estado', s.status, 'contabilizada', s.journal_entry_id is not null or s.source = 'traida',
               'pagada', s.paid_at is not null or s.status = 'pagada'))
        from public.supplier_invoice s left join public.supplier p on p.id = s.supplier_id
       where s.company_id = p_company and s.status not in ('descartada', 'anulada') and s.discarded_at is null
         and s.invoice_date between v_desde - 60 and v_hasta + 7
         and (round(s.grand_total, 2) = any(v_salidas) or round(s.grand_total - coalesce(s.withholding_amount, 0), 2) = any(v_salidas))), '[]'::jsonb),
    -- Facturas emitidas que pueden casar por importe.
    'emitidas', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'fecha', c.issue_date, 'total', c.total, 'retencion', coalesce(c.withholding_amount, 0),
               'nombre', coalesce(c.customer->>'nombre', ''), 'numero', c.number_text, 'contabilizada', c.entry_id is not null))
        from public.customer_invoice c
       where c.company_id = p_company and c.status = 'emitida' and c.issue_date between v_desde - 60 and v_hasta
         and (round(c.total, 2) = any(v_entradas) or round(c.total - coalesce(c.withholding_amount, 0), 2) = any(v_entradas))), '[]'::jsonb),
    -- Lo recibido y sin contabilizar: facturas que no son de la carga y sin asiento, y lo del correo que no se ha podido leer.
    'documentos', coalesce((
      select jsonb_agg(d order by d->>'llego') from (
        select jsonb_build_object('id', s.id, 'tipo', 'factura', 'llego', s.created_at, 'fecha', s.invoice_date, 'importe', s.grand_total,
                 'nombre', coalesce(nullif(btrim(s.issuer_name), ''), p.name, 'Sin nombre'), 'estado', s.status) d
          from public.supplier_invoice s left join public.supplier p on p.id = s.supplier_id
         where s.company_id = p_company and s.journal_entry_id is null and coalesce(s.source, '') <> 'traida'
           and s.status not in ('descartada', 'anulada') and s.discarded_at is null
        union all
        select jsonb_build_object('id', i.id, 'tipo', 'correo', 'llego', i.created_at, 'fecha', null, 'importe', null,
                 'nombre', coalesce(nullif(btrim(i.file_name), ''), nullif(btrim(i.email_subject), ''), 'Documento sin nombre'), 'estado', i.status)
          from public.document_inbox i
         where i.company_id = p_company and i.supplier_invoice_id is null
           and i.status not in ('factura', 'descartado', 'repetida', 'no_es_factura')) q), '[]'::jsonb),
    -- El historial: qué IVA lleva cada proveedor (año y medio) y su correo.
    'proveedores', coalesce((
      select jsonb_agg(jsonb_build_object('nombre', h.nombre, 'base', h.base, 'iva', h.iva, 'facturas', h.n, 'correo', h.correo))
        from (
          select coalesce(nullif(btrim(s.issuer_name), ''), p.name) nombre, sum(s.tax_base_total) base, sum(s.tax_total) iva, count(*) n,
                 max(p.email) correo
            from public.supplier_invoice s left join public.supplier p on p.id = s.supplier_id
           where s.company_id = p_company and s.status not in ('descartada', 'anulada') and s.discarded_at is null
             and s.invoice_date >= v_hasta - 540
           group by 1) h
       where h.nombre is not null), '[]'::jsonb),
    -- Lo facturado por cada proveedor en el mes de hoy y el de antes (para los fijos: ¿ha llegado la factura del mes?).
    'recientes', coalesce((
      select jsonb_agg(jsonb_build_object('n', h.nombre, 'm', h.mes, 't', h.total))
        from (
          select coalesce(nullif(btrim(s.issuer_name), ''), p.name) nombre, to_char(s.invoice_date, 'YYYY-MM') mes, sum(s.grand_total) total
            from public.supplier_invoice s left join public.supplier p on p.id = s.supplier_id
           where s.company_id = p_company and s.status not in ('descartada', 'anulada') and s.discarded_at is null
             and s.invoice_date >= (date_trunc('month', v_hasta) - interval '1 month')::date
           group by 1, 2) h
       where h.nombre is not null), '[]'::jsonb),
    -- Los cargos del banco de los seis meses de antes (también los de antes del día de inicio): los fijos.
    'historial', coalesce((
      select jsonb_agg(jsonb_build_object('f', m.op_date, 'i', m.amount, 'c', coalesce(nullif(btrim(m.clean_concept), ''), m.bank_concept, '')) order by m.op_date)
        from public.bank_movement m
       where m.company_id = p_company and m.amount < 0
         and m.op_date between (date_trunc('month', v_hasta) - interval '6 months')::date and v_hasta), '[]'::jsonb),
    'decisiones', coalesce((
      select jsonb_agg(jsonb_build_object('mov', d.movement_id, 'motivo', d.motivo, 'quien', d.quien, 'el', d.el))
        from public.conta_justificante_decision d where d.company_id = p_company), '[]'::jsonb),
    'reglas', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'contiene', r.contiene, 'motivo', r.motivo, 'activa', r.activa, 'quien', r.quien, 'el', r.el) order by r.el)
        from public.conta_justificante_regla r where r.company_id = p_company), '[]'::jsonb),
    'tarea', (
      select jsonb_build_object('responsable_id', t.responsable_id, 'responsable_nombre', t.responsable_nombre, 'encendido', t.encendido,
               'encendido_por', t.encendido_por, 'encendido_at', t.encendido_at, 'bitrix_tarea_id', t.bitrix_tarea_id,
               'actualizar_bitrix', coalesce((select c.actualizar from public.conta_crm c where c.account_id = v_c.account_id and c.crm = 'bitrix24'), false),
               'puede_encender', public._conta_es_admin_plataforma(), 'correo_facturas', t.correo_facturas)
        from public.conta_justificante_tarea t where t.company_id = p_company),
    -- El último parte de antes de hoy (con él se sabe qué es nuevo y qué se ha resuelto).
    'ultimo_parte', (
      select jsonb_build_object('dia', p.dia, 'hecho_at', p.hecho_at, 'pendientes', p.pendientes, 'comentario', p.comentario,
               'escrito', p.escrito, 'porque', p.porque, 'checklist', p.checklist)
        from public.conta_justificante_parte p where p.company_id = p_company and p.dia < v_hoy order by p.dia desc limit 1),
    'hoy_escrito', exists (select 1 from public.conta_justificante_parte p where p.company_id = p_company and p.dia = v_hoy and p.escrito)
  );
end $$;
revoke all on function public.conta_banco_justificantes_datos(uuid, date, date) from public, anon;
grant execute on function public.conta_banco_justificantes_datos(uuid, date, date) to authenticated, service_role;
