-- supabase/migrations/20261223T1500_1udvoo_esp7d_303_en_borrador.sql
--
-- ESP7d · LO QUE ESTÁ EN UN 303 EN BORRADOR TAMBIÉN SE IGUALA (23/12). Al igualar con ERP10 un asiento que ya estaba en el 303 calculado del trimestre, el
-- borrador se quedaba con una línea sin apunte y la base no dejaba: le pasó a la 1/2916 de QBO, y le pasaría a cualquiera con IVA del trimestre en curso.
-- Ahora el borrador suelta sus líneas de ese asiento y se recalcula al final, como al modificar una factura emitida (DESB1). Uno presentado, una
-- complementaria u otro modelo siguen parando, y lo dicen.
-- Y la 1/2916 de QBO se vuelve a pedir (el sí de Julio del 22/12, en la 1310). Es lo único que escribe.
--
-- cambia: public.conta_erp10_cambio_igualar · prueba: supabase/staging/sql/20261223_1udvoo_esp7d_303_en_borrador_prueba.sql
-- destruye: update en conta_erp10_cambio de una fila. Por eso pide autorizo.
-- Vuelta atrás: supabase/vuelta-atras/20261223T1500_1udvoo_esp7d_303_en_borrador.down.sql

select public._respaldar_funcion('public.conta_erp10_cambio_igualar(uuid, text, jsonb, text)', '20261223T1500_1udvoo_esp7d_303_en_borrador');

create or replace function public.conta_erp10_cambio_igualar(p_company uuid, p_clave text, p_datos jsonb, p_no text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_c public.conta_erp10_cambio; v_e public.journal_entry; v_n public.journal_entry; v_a jsonb := p_datos->'asientos'->0; v_fecha date := (p_datos->'asientos'->0->>'fecha')::date;
  v_motivo text; v_antes jsonb; v_r jsonb; v_rec public.supplier_invoice; v_emi public.customer_invoice; v_rec2 public.supplier_invoice; v_emi2 public.customer_invoice;
  v_pagado numeric := 0; v_con_factura boolean; v_despues jsonb; r record; v_permiso boolean; v_modelos uuid[];
begin
  -- Quien contabiliza escribe y luego pide número. Aquí, en el mismo orden (las tablas, y luego el número) y sin esperar: si hay alguien, otra vez será.
  -- 800 ms es menos de lo que Postgres tarda en ver un abrazo (1 s): el que cede es siempre este.
  perform set_config('lock_timeout', '800ms', true);
  begin
    perform pg_advisory_xact_lock(hashtextextended('conta_traer:' || p_company::text, 0));
    lock table public.journal_entry, public.journal_line, public.customer_invoice in share row exclusive mode;
    perform pg_advisory_xact_lock(hashtextextended('journal_entry_numero:' || p_company, 0));
  exception when lock_not_available then
    return jsonb_build_object('estado', 'espera', 'motivo', null);
  end;
  if not exists (select 1 from public._conta_erp10_cambios_vivas() t where t.company_id = p_company) then
    raise exception 'En esa empresa solo se miran los cambios de ERP10: no se cambia nada.' using errcode = '23514';
  end if;
  select * into v_c from public.conta_erp10_cambio where company_id = p_company and clave = p_clave for update;
  if v_c.company_id is null or v_c.estado not in ('visto', 'consultar') or not (v_c.se_puede or (v_c.pedido_en is not null and v_c.con_permiso)) or v_c.buscar or v_c.primero_en > now() - interval '8 minutes' or (v_c.frenado and v_c.pedido_en is null) then
    -- Acaba de cambiar otra vez, o ya no toca: se verá en otra pasada.
    return jsonb_build_object('estado', 'espera', 'motivo', null);
  end if;
  -- Alguien ha dicho que sí a algo que solo tenía pega por su fecha.
  v_permiso := not v_c.se_puede;
  if p_datos is not null and (jsonb_array_length(p_datos->'asientos') is distinct from 1 or jsonb_array_length(coalesce(p_datos->'facturas', '[]'::jsonb)) > 1
     or (left(v_a->>'fecha', 4) || '|' || btrim(v_a->>'serie') || '|' || (v_a->>'documento')) is distinct from p_clave) then
    raise exception 'Lo leído de ERP10 no es el documento %.', p_clave using errcode = '22023';
  end if;
  if (p_datos is null and p_no is null) <> (v_c.tipo = 'borrado') or (p_datos is not null and p_no is not null) then return jsonb_build_object('estado', 'espera', 'motivo', null); end if;
  select * into v_e from public.journal_entry j where j.company_id = p_company and j.external_program = 'ERP10' and j.external_year = split_part(p_clave, '|', 1)
     and btrim(j.external_series) = split_part(p_clave, '|', 2) and j.external_number = split_part(p_clave, '|', 3) and j.status = 'validado' for update;
  if v_e.id is null and v_c.tipo = 'nuevo' then return public._conta_erp10_cambio_meter(v_c, p_datos, p_no); end if;
  if v_e.id is null or v_c.tipo = 'nuevo' then
    update public.conta_erp10_cambio set estado = 'resuelto', motivo = null, pedido_en = null where company_id = p_company and clave = p_clave;
    return jsonb_build_object('estado', 'resuelto', 'motivo', null);
  end if;
  -- Los de detrás se vuelven a encadenar uno a uno: con demasiados no cabe en una llamada (8 s) y pararía a quien esté contabilizando.
  if p_no is null and (select count(*) from public.journal_entry e where e.company_id = p_company and e.chain_seq > v_e.chain_seq) > 3000 then
    p_no := 'Hay más de 3.000 asientos contabilizados después: hay que cambiarlo a mano.';
  end if;
  -- Al borrarlo, los de detrás de su serie bajan un número: si alguno es de un mes que no se toca, tampoco este (salvo con ese sí).
  if p_no is null and p_datos is null and not v_permiso and exists (
    select 1 from (select distinct e.entry_date from public.journal_entry e where e.company_id = p_company and e.fiscal_year_id = v_e.fiscal_year_id and e.series = v_e.series and e.number > v_e.number) q
     where public._conta_erp10_cambio_fecha_cerrada(p_company, q.entry_date) is not null) then
    p_no := 'Si se borra, cambia de número algún asiento de un mes cerrado o presentado: hay que decidirlo a mano.';
  end if;
  -- Una factura traída que no está enlazada a su asiento se quedaría en Sumied sin él.
  if p_no is null and p_datos is null and v_e.source_type = 'migrated' and exists (
    select 1 from (select sum(l.credit - l.debit) filter (where a.code ~ '^4[01]') as recibida, sum(l.debit - l.credit) filter (where a.code ~ '^4[34]') as emitida
                     from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = v_e.id) t
     where (t.recibida > 0 and not exists (select 1 from public.supplier_invoice s where s.journal_entry_id = v_e.id)
            and exists (select 1 from public.supplier_invoice s where s.company_id = p_company and s.source = 'traida' and s.journal_entry_id is null and s.grand_total = t.recibida))
        or (t.emitida > 0 and not exists (select 1 from public.customer_invoice c where c.entry_id = v_e.id)
            and exists (select 1 from public.customer_invoice c where c.company_id = p_company and c.origin = 'traida' and c.entry_id is null and c.total = t.emitida))) then
    p_no := 'Su factura está en Sumied sin enlazar a este asiento, y se quedaría suelta: hay que enlazarla antes.';
  end if;
  v_motivo := coalesce(p_no, case when v_permiso then public._conta_erp10_cambio_enganche(p_company, v_e.id, v_e.entry_date, v_fecha)
                                    else public._conta_erp10_cambio_por_que(p_company, v_e.id, false, false, v_e.entry_date, v_fecha) end,
                            case when v_permiso then public._conta_erp10_cambio_iva_cerrado(p_company, v_e.id, v_e.entry_date, v_fecha, p_datos) end);
  if v_motivo is null then
    begin
      v_antes := public._conta_erp10_cambio_copia(v_e.id);
      select * into v_rec from public.supplier_invoice s where s.journal_entry_id = v_e.id;
      select * into v_emi from public.customer_invoice c where c.entry_id = v_e.id;
      v_con_factura := v_rec.id is not null or v_emi.id is not null;
      v_pagado := coalesce(v_rec.grand_total - coalesce(v_rec.import_pending, v_rec.grand_total), v_emi.total - coalesce(v_emi.import_pending, v_emi.total), 0);
      if not v_con_factura then perform public._conta_traida_sola_descasar(p_company, v_e.id); end if;

      -- Solo en esta transacción, sin los candados de «inalterable» (como al modificar un asiento, K12 y X26).
      set constraints public.trg_journal_entry_valida_con_pdf immediate;
      alter table public.journal_entry disable trigger trg_journal_entry_inalterable;
      alter table public.journal_line disable trigger trg_journal_line_inalterable;
      alter table public.customer_invoice disable trigger trg_customer_invoice_inalterable;
      -- Los 303 sin presentar que lo llevan sueltan sus líneas de este asiento y se recalculan al final (como DESB1 al modificar una emitida).
      select coalesce(array_agg(distinct t.tax_return_id), '{}') into v_modelos from public.tax_return_line t
       where t.journal_line_id in (select l.id from public.journal_line l where l.entry_id = v_e.id) or t.vat_book_entry_id in (select b.id from public.vat_book_entry b where b.entry_id = v_e.id);
      select format('Está en el %s del %s de %s, ya calculado: hay que mirarlo antes.', q.form_code, q.period, q.fiscal_year) into v_motivo
        from public.tax_return q where q.id = any (v_modelos) and (q.form_code <> '303' or q.sequence <> 1 or q.status not in ('pending', 'draft', 'reviewed')) limit 1;
      if v_motivo is not null then raise exception '%', v_motivo using errcode = '23514'; end if;
      delete from public.tax_return_line t where t.tax_return_id = any (v_modelos)
         and (t.journal_line_id in (select l.id from public.journal_line l where l.entry_id = v_e.id) or t.vat_book_entry_id in (select b.id from public.vat_book_entry b where b.entry_id = v_e.id));
      delete from public.vat_book_entry where entry_id = v_e.id;

      if p_datos is null then
        delete from public.supplier_invoice where id = v_rec.id;
        delete from public.customer_invoice where id = v_emi.id;
        delete from public.journal_entry_document where entry_id = v_e.id;
        delete from public.journal_entry where id = v_e.id;   -- sus líneas, en cascada
        -- Su serie, seguida: los de detrás bajan uno.
        for r in select e.id from public.journal_entry e where e.company_id = p_company and e.fiscal_year_id = v_e.fiscal_year_id and e.series = v_e.series and e.number > v_e.number order by e.number loop
          update public.journal_entry set number = number - 1 where id = r.id;
        end loop;
      else
        -- El de antes, apartado un momento, para que el nuevo entre por el camino de siempre sin chocar con él.
        update public.journal_entry set external_number = external_number || '~' where id = v_e.id;
        update public.supplier_invoice set invoice_number = '~' || id where id = v_rec.id;
        update public.customer_invoice set number = number + 1000000000 where id = v_emi.id;
        alter table public.customer_invoice enable trigger trg_customer_invoice_inalterable;
        alter table public.journal_line enable trigger trg_journal_line_inalterable;
        alter table public.journal_entry enable trigger trg_journal_entry_inalterable;
        perform set_config('folvy.erp10_con_permiso', case when v_permiso then p_company::text else '' end, true);
        v_r := public._conta_traer_lo_nuevo(p_company, v_fecha, v_fecha, p_datos, 'Sumied (cambio en ERP10)', true);
        perform set_config('folvy.erp10_con_permiso', '', true);
        select * into v_n from public.journal_entry j where j.import_run_id = (v_r->>'carga')::uuid;
        if v_n.id is null then raise exception 'ERP10 no ha dado el asiento entero.' using errcode = '23514'; end if;
        select * into v_rec2 from public.supplier_invoice s where s.journal_entry_id = v_n.id;
        select * into v_emi2 from public.customer_invoice c where c.entry_id = v_n.id;
        if v_pagado > 0 and ((v_rec2.id is null and v_emi2.id is null) or v_rec2.supplier_id is distinct from v_rec.supplier_id or v_emi2.party_id is distinct from v_emi.party_id
                             or v_pagado > coalesce(v_rec2.grand_total, v_emi2.total)) then
          raise exception 'Su factura ya tenía % pagados y no encajan con lo que dice ahora ERP10.', public._conta_traer_euros(round(v_pagado * 100)) using errcode = '23514';
        end if;

        set constraints public.trg_journal_entry_valida_con_pdf immediate;
        alter table public.journal_entry disable trigger trg_journal_entry_inalterable;
        alter table public.journal_line disable trigger trg_journal_line_inalterable;
        alter table public.customer_invoice disable trigger trg_customer_invoice_inalterable;
        -- La factura: la misma ficha, con lo de ERP10.
        if v_rec.id is not null and v_rec2.id is not null then
          delete from public.supplier_invoice_tax where supplier_invoice_id = v_rec.id;
          update public.supplier_invoice_tax set supplier_invoice_id = v_rec.id where supplier_invoice_id = v_rec2.id;
          delete from public.supplier_invoice where id = v_rec2.id;
          update public.supplier_invoice s set supplier_id = v_rec2.supplier_id, invoice_number = v_rec2.invoice_number, invoice_date = v_rec2.invoice_date, tax_base_total = v_rec2.tax_base_total,
                 tax_total = v_rec2.tax_total, grand_total = v_rec2.grand_total, withholding_rate_id = v_rec2.withholding_rate_id, withholding_amount = v_rec2.withholding_amount, withholding_base = v_rec2.withholding_base,
                 issuer_name = v_rec2.issuer_name, issuer_tax_id = v_rec2.issuer_tax_id, import_pending = v_rec2.grand_total - v_pagado,
                 status = case when v_rec2.grand_total - v_pagado = 0 then 'pagada' when s.status = 'pagada' then 'aprobada' else s.status end
           where s.id = v_rec.id;
        else
          delete from public.supplier_invoice where id = v_rec.id;
          update public.supplier_invoice set journal_entry_id = v_e.id where id = v_rec2.id;
        end if;
        if v_emi.id is not null and v_emi2.id is not null then
          delete from public.customer_invoice where id = v_emi2.id;
          update public.customer_invoice set series_code = v_emi2.series_code, fiscal_year = v_emi2.fiscal_year, number = v_emi2.number, number_text = v_emi2.number_text, issue_date = v_emi2.issue_date,
                 party_id = v_emi2.party_id, customer = v_emi2.customer, base = v_emi2.base, tax = v_emi2.tax, withholding_amount = v_emi2.withholding_amount, total = v_emi2.total, import_pending = v_emi2.total - v_pagado
           where id = v_emi.id;
        else
          delete from public.customer_invoice where id = v_emi.id;
          update public.customer_invoice set entry_id = v_e.id where id = v_emi2.id;
        end if;
        -- El asiento: el mismo, con las líneas y el IVA del recién traído, que se va.
        delete from public.journal_line where entry_id = v_e.id;
        update public.journal_line set entry_id = v_e.id where entry_id = v_n.id;
        update public.vat_book_entry set entry_id = v_e.id where entry_id = v_n.id;
        delete from public.journal_entry where id = v_n.id;
        update public.journal_entry set external_number = v_n.external_number, entry_date = v_n.entry_date, concept = v_n.concept, party_id = v_n.party_id, document_ref = v_n.document_ref, document_date = v_n.document_date where id = v_e.id;
      end if;
      perform public._conta_erp10_cambio_encadenar(p_company, v_e.chain_seq);
      alter table public.customer_invoice enable trigger trg_customer_invoice_inalterable;
      alter table public.journal_line enable trigger trg_journal_line_inalterable;
      alter table public.journal_entry enable trigger trg_journal_entry_inalterable;
      set constraints public.trg_journal_entry_valida_con_pdf deferred;
      if p_datos is not null and v_pagado = 0 then perform public._conta_traida_sola_casar(p_company, v_e.id); end if;
      -- La cadena, del eslabón de antes al último (la entera la mira su vigía: aquí no cabría en los 8 s).
      if exists (select 1 from (select e.chain_seq, e.prev_hash, e.hash, e.id, lag(e.hash) over w as suya, lag(e.chain_seq) over w as seq
                                  from public.journal_entry e where e.company_id = p_company and e.chain_seq >= v_e.chain_seq - 1 window w as (order by e.chain_seq)) q
                  where q.seq is not null and (q.prev_hash is distinct from q.suya or q.chain_seq <> q.seq + 1)) then
        raise exception 'La cadena de huellas de la empresa no cuadra.' using errcode = '23514';
      end if;

      -- Los 303 que lo llevaban, y el de su fecha nueva si ya estaba calculado.
      if v_fecha is distinct from v_e.entry_date and exists (select 1 from public.vat_book_entry b where b.entry_id = v_e.id) then
        v_modelos := v_modelos || array(select q.id from public.tax_return q cross join lateral public.conta_impuesto_periodo_fechas(q.fiscal_year, q.period) pf
          where q.company_id = p_company and q.form_code = '303' and q.sequence = 1 and q.status in ('pending', 'draft', 'reviewed') and v_fecha between pf.desde and pf.hasta);
      end if;
      for r in select q.fiscal_year, q.period from public.tax_return q where q.id = any (v_modelos) order by 1, 2 loop
        perform public.conta_impuesto_303_calcular(p_company, r.fiscal_year, r.period);
      end loop;

      v_despues := case when p_datos is not null then public._conta_erp10_cambio_copia(v_e.id) end;
      insert into public.conta_erp10_cambio_hecho (company_id, account_id, clave, tipo, fecha, numero, que, importe_antes, importe_despues, antes, despues, pedido_por)
      values (p_company, v_c.account_id, p_clave, v_c.tipo, coalesce(v_fecha, v_e.entry_date), v_c.numero, v_c.que, v_c.importe_sumied,
              case when p_datos is not null then (select coalesce(sum(greatest(q.n, 0)), 0) from (select sum(l.debit - l.credit) as n from public.journal_line l where l.entry_id = v_e.id group by l.company_account_id) q) end,
              v_antes, v_despues, v_c.pedido_por);
      -- Lo apartado de esa empresa puede entrar ya: quizá solo le habían cambiado el número.
      if p_datos is null then
        update public.conta_erp10_traida_sola_doc set estado = 'resuelto', motivo = null, retenido_en = null where company_id = p_company and clave = p_clave;
        update public.conta_erp10_traida_sola_doc set mirado_en = null where company_id = p_company and estado = 'retenido';
      end if;
    exception when sqlstate '23514' or sqlstate 'P0001' or sqlstate '23505' or sqlstate '22023' or sqlstate '23503' or sqlstate '23001' or sqlstate '42501' then
      v_motivo := left(regexp_replace(sqlerrm, '^No se ha traído nada: |: no se ha traído nada\.$', '', 'g'), 300);
      if sqlstate in ('23503', '23001') then v_motivo := 'En Sumied tiene algo enganchado que no deja cambiarlo solo.'; end if;
    end;
  end if;
  update public.conta_erp10_cambio set mirado_en = now(), estado = case when v_motivo is null then 'igualado' else 'consultar' end, motivo = v_motivo,
         igualado_en = case when v_motivo is null then now() end, consultado_en = case when v_motivo is not null then coalesce(consultado_en, now()) end,
         frenado = false, pedido_en = null
   where company_id = p_company and clave = p_clave;
  return jsonb_build_object('estado', case when v_motivo is null then 'igualado' else 'consultar' end, 'motivo', v_motivo);
end $$;
revoke all on function public.conta_erp10_cambio_igualar(uuid, text, jsonb, text) from public, anon, authenticated;
grant execute on function public.conta_erp10_cambio_igualar(uuid, text, jsonb, text) to service_role;

update public.conta_erp10_cambio set pedido_en = now(), pedido_por = 'Claude (aprobado por Julio, 22/12)', mirado_en = null
 where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and clave = '2026|1|2916' and tipo = 'cambiado' and estado = 'consultar' and con_permiso and pedido_en is null;
