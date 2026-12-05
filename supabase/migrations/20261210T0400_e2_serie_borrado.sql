-- supabase/migrations/20261210T0400_e2_serie_borrado.sql
--
-- E2 · Serie, documento, flechas y Borrado, como ERP10 (maqueta 18e2, aprobada por Julio el 05/12 a las 19:46). Auditoría
-- del 05/12 (claude/auditoria_contabilidad_erp10_vs_sumied_05-12.md, §2) y decisiones de Julio (19:28): el número que se ve
-- es el de ERP10 si la empresa sale a ERP10; el Borrado de asientos entra ya, «con las precauciones correspondientes».
--   · conta_serie_documentos (nueva, solo lee): los documentos de una serie de un ejercicio, por número, con el número de
--     ERP10 si salieron (conta_erp10_envio en_erp10). Para «Localización de registros» y para las flechas ← →.
--   · conta_asiento_borrar (nueva): «Borrado de documentos contables». Pide el motivo y la palabra «borrar». No borra:
--       - un mes cerrado (conta_mes_cerrado) ni un trimestre con el 303 presentado (conta_iva_presentado);
--       - lo que ya está en ERP10 (conta_erp10_envio en_erp10, external_send enviado/enlazado): se borra antes allí;
--       - el asiento de una factura emitida (se corrige desde la factura) ni un contraasiento.
--     Una propuesta o un borrador se descarta (como journal_entry_descartar); lo validado se anula con su contraasiento
--     (journal_entry_anular): la cadena de huellas no se rompe. El borrado de verdad, con renumeración de la serie y la
--     cadena recalculada (S01q, _conta_asientos_borrar, tabla conta_asiento_borrado), sigue solo para las tandas. Queda en conta_documento_borrado, con quién, cuándo, el
--     motivo y una copia del asiento.
--   · conta_documento_borrado_deshacer (nueva): la propuesta vuelve como estaba (mismo id); lo anulado vuelve como un asiento
--     nuevo, igual, validado con el número siguiente de su serie.
--   · conta_factura_descartar: una recibida cuyo asiento solo es una propuesta (o un borrador) ya se puede descartar: la
--     propuesta se descarta con ella, en el mismo paso, y queda dicho en su historial. Lo validado sigue sin descartarse
--     («anúlalo antes»). Cuerpo de partida: el de PRODUCCIÓN (md5 de prosrc 98793672…). Misma firma; su respaldo, antes.
-- Nada en el camino del pedido.
--
-- cambia: public.conta_factura_descartar(uuid,text,text) · prueba: supabase/staging/sql/20261210_e2_serie_borrado_prueba.sql
--
-- Vuelta atrás: supabase/vuelta-atras/20261210T0400_e2_serie_borrado.down.sql

select public._respaldar_funcion('public.conta_factura_descartar(uuid,text,text)', '20261210T0400_e2_serie_borrado');

-- 1 · Lo borrado, con quién, cuándo, el motivo y la copia del asiento (para deshacerlo).
create table if not exists public.conta_documento_borrado (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  entry_id uuid not null,
  serie smallint not null,
  numero integer,
  fecha date not null,
  que text not null check (que in ('descartado', 'anulado')),
  contraasiento_id uuid references public.journal_entry(id) on delete set null,
  motivo text not null check (length(trim(motivo)) > 0),
  copia jsonb not null,
  borrado_en timestamptz not null default now(),
  borrado_por uuid,
  borrado_por_nombre text,
  deshecho_en timestamptz,
  deshecho_por_nombre text,
  rehecho_entry_id uuid references public.journal_entry(id) on delete set null
);
create index if not exists conta_documento_borrado_empresa on public.conta_documento_borrado (company_id, borrado_en desc);
alter table public.conta_documento_borrado enable row level security;
drop policy if exists conta_documento_borrado_leer on public.conta_documento_borrado;
create policy conta_documento_borrado_leer on public.conta_documento_borrado for select to authenticated
  using (public.belongs_to_account(account_id));
comment on table public.conta_documento_borrado is
  'E2 · El Borrado de documentos contables: qué se borró (descartado o anulado con su contraasiento), quién, cuándo, el motivo y una copia del asiento y sus líneas para deshacerlo.';

-- 2 · Los documentos de una serie de un ejercicio, por número (Localización de registros y las flechas).
create or replace function public.conta_serie_documentos(p_company uuid, p_serie smallint, p_anio int,
                                                         p_desde date default null, p_hasta date default null,
                                                         p_doc_desde int default null, p_doc_hasta int default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', e.id, 'numero', e.number, 'fecha', e.entry_date, 'concepto', e.concept, 'estado', e.status,
             'origen', e.source_type, 'origen_id', e.source_id, 'documento', e.document_ref,
             'total', (select sum(l.debit) from public.journal_line l where l.entry_id = e.id),
             'erp10_serie', v.erp10_serie, 'erp10_documento', v.erp10_documento)
           order by e.number)
      from public.journal_entry e
      join public.fiscal_year y on y.id = e.fiscal_year_id
      left join lateral (select x.erp10_serie, x.erp10_documento from public.conta_erp10_envio x
                          where x.entry_id = e.id and x.estado = 'en_erp10' order by x.creado_en desc limit 1) v on true
     where e.company_id = p_company and e.series = p_serie and e.number is not null
       and extract(year from y.starts_on)::int = p_anio
       and e.status in ('validado', 'anulado')
       and (p_desde is null or e.entry_date >= p_desde) and (p_hasta is null or e.entry_date <= p_hasta)
       and (p_doc_desde is null or e.number >= p_doc_desde) and (p_doc_hasta is null or e.number <= p_doc_hasta)), '[]'::jsonb);
end $$;
revoke all on function public.conta_serie_documentos(uuid, smallint, int, date, date, int, int) from public, anon;
grant execute on function public.conta_serie_documentos(uuid, smallint, int, date, date, int, int) to authenticated;

-- 3 · Por qué no se puede borrar un asiento (null si se puede). La usan conta_asiento_borrar y la pantalla.
create or replace function public.conta_asiento_por_que_no_borrar(p_entry uuid)
returns text language plpgsql stable security definer set search_path = public as $$
declare v_e public.journal_entry; v_iva jsonb; v_erp record; v_factura text;
begin
  select * into v_e from public.journal_entry where id = p_entry;
  if v_e.id is null or not public.belongs_to_account(v_e.account_id) then return 'Ese asiento no está.'; end if;
  if v_e.status in ('anulado') then return 'Ya está anulado.'; end if;
  if v_e.source_type = 'reversal' then return 'Es un contraasiento: no se borra. Si hace falta, se hace el asiento bueno.'; end if;
  select number_text into v_factura from public.customer_invoice where entry_id = v_e.id and status <> 'borrador' limit 1;
  if v_factura is not null then return format('Es el asiento de la factura emitida %s: se corrige desde la factura, no se borra aquí.', v_factura); end if;
  if public.conta_mes_cerrado(v_e.company_id, v_e.entry_date) then
    return format('El mes de %s está cerrado (por el corte o por un impuesto presentado): no se borra.', to_char(v_e.entry_date, 'MM/YYYY'));
  end if;
  v_iva := public.conta_iva_presentado(v_e.company_id, v_e.entry_date);
  if v_iva is not null and v_e.status = 'validado' then
    return format('El %s de %s ya tiene el IVA presentado: no se borra. Si hay que corregir, se hace en el periodo abierto.', v_iva->>'periodo', v_iva->>'ejercicio');
  end if;
  select x.erp10_serie, x.erp10_documento into v_erp from public.conta_erp10_envio x
   where x.entry_id = v_e.id and x.estado = 'en_erp10' order by x.creado_en desc limit 1;
  if found then
    return format('Ya está en ERP10 (%s/%s): bórralo primero en ERP10 y después aquí, para que los dos sigan iguales.',
                  coalesce(v_erp.erp10_serie::text, '?'), coalesce(v_erp.erp10_documento::text, '?'));
  end if;
  if exists (select 1 from public.external_send s where s.entry_id = v_e.id and s.status in ('enviado', 'enlazado')) then
    return 'Ya salió a Diez: bórralo primero allí y después aquí, para que los dos sigan iguales.';
  end if;
  if v_e.status = 'validado' and not public.current_user_is_admin_of(v_e.account_id) then
    return 'Solo un administrador de la cuenta borra un asiento validado.';
  end if;
  if v_e.status in ('propuesto', 'borrador') and not public.current_user_is_admin_or_manager_of(v_e.account_id) then
    return 'Solo un administrador o un encargado de la cuenta borra una propuesta.';
  end if;
  return null;
end $$;
revoke all on function public.conta_asiento_por_que_no_borrar(uuid) from public, anon;
grant execute on function public.conta_asiento_por_que_no_borrar(uuid) to authenticated;

-- 4 · Borrar: propuesta → se descarta; validado → se anula con su contraasiento. Siempre con su registro.
create or replace function public.conta_asiento_borrar(p_entry uuid, p_motivo text, p_confirmo text, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_e public.journal_entry; v_no text; v_copia jsonb; v_quien text; v_r jsonb; v_id uuid; v_clave text;
begin
  if lower(trim(coalesce(p_confirmo, ''))) <> 'borrar' then raise exception 'Para borrar, escribe «borrar».' using errcode = '22023'; end if;
  if length(trim(coalesce(p_motivo, ''))) = 0 then raise exception 'Para borrar hay que decir por qué.' using errcode = '22023'; end if;
  select * into v_e from public.journal_entry where id = p_entry for update;
  v_no := public.conta_asiento_por_que_no_borrar(p_entry);
  if v_no is not null then raise exception '%', v_no using errcode = '23514'; end if;
  v_quien := coalesce(nullif(trim(p_quien_nombre), ''), public.conta_nombre_actor(), 'una persona');
  v_copia := jsonb_build_object('asiento', to_jsonb(v_e),
               'lineas', coalesce((select jsonb_agg(to_jsonb(l) order by l.position) from public.journal_line l where l.entry_id = v_e.id), '[]'::jsonb));
  if v_e.status in ('propuesto', 'borrador') then
    v_clave := v_e.source_id::text;
    if v_clave is not null and v_e.source_type <> 'sales_day' then
      insert into public.journal_dismissal (account_id, company_id, source_type, source_key, reason, created_by, created_by_name)
      values (v_e.account_id, v_e.company_id, v_e.source_type, v_clave, trim(p_motivo), auth.uid(), v_quien)
      on conflict (company_id, source_type, source_key) do update set reason = excluded.reason;
    end if;
    begin
      delete from public.journal_entry where id = v_e.id;
    exception when foreign_key_violation then
      raise exception 'Esta propuesta ya tiene algo atado (su documento o su envío): no se borra aquí.' using errcode = '23514';
    end;
    insert into public.conta_documento_borrado (account_id, company_id, entry_id, serie, numero, fecha, que, motivo, copia, borrado_por, borrado_por_nombre)
    values (v_e.account_id, v_e.company_id, v_e.id, v_e.series, v_e.number, v_e.entry_date, 'descartado', trim(p_motivo), v_copia, auth.uid(), v_quien)
    returning id into v_id;
    return jsonb_build_object('borrado', v_id, 'que', 'descartado',
      'texto', format('Propuesta borrada: %s. Se puede deshacer desde «Borrado».', trim(p_motivo)));
  end if;
  v_r := public.journal_entry_anular(v_e.id, trim(p_motivo), null, v_quien);
  insert into public.conta_documento_borrado (account_id, company_id, entry_id, serie, numero, fecha, que, contraasiento_id, motivo, copia, borrado_por, borrado_por_nombre)
  values (v_e.account_id, v_e.company_id, v_e.id, v_e.series, v_e.number, v_e.entry_date, 'anulado', (v_r->>'contraasiento')::uuid, trim(p_motivo), v_copia, auth.uid(), v_quien)
  returning id into v_id;
  return jsonb_build_object('borrado', v_id, 'que', 'anulado', 'contraasiento', v_r->'contraasiento',
    'texto', format('Asiento %s/%s borrado: queda anulado con su contraasiento %s/%s del %s. Se puede deshacer desde «Borrado».',
                    v_e.series, v_e.number, v_r->>'serie', v_r->>'numero', to_char((v_r->>'fecha')::date, 'DD/MM/YYYY')));
end $$;
revoke all on function public.conta_asiento_borrar(uuid, text, text, text) from public, anon;
grant execute on function public.conta_asiento_borrar(uuid, text, text, text) to authenticated;

-- 5 · Deshacer el borrado.
create or replace function public.conta_documento_borrado_deshacer(p_borrado uuid, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_b public.conta_documento_borrado; v_e public.journal_entry; v_nuevo uuid; v_quien text; v_r jsonb;
begin
  select * into v_b from public.conta_documento_borrado where id = p_borrado for update;
  if v_b.id is null or not public.belongs_to_account(v_b.account_id) then raise exception 'Ese borrado no está.' using errcode = 'P0002'; end if;
  if v_b.deshecho_en is not null then raise exception 'Ya estaba deshecho.' using errcode = '22023'; end if;
  if not public.current_user_is_admin_or_manager_of(v_b.account_id) then
    raise exception 'Solo un administrador o un encargado de la cuenta deshace un borrado.' using errcode = '42501';
  end if;
  v_quien := coalesce(nullif(trim(p_quien_nombre), ''), public.conta_nombre_actor(), 'una persona');
  v_e := jsonb_populate_record(null::public.journal_entry, v_b.copia->'asiento');
  if v_b.que = 'descartado' then
    if exists (select 1 from public.journal_entry where id = v_e.id) then raise exception 'Ese asiento ya existe otra vez.' using errcode = '22023'; end if;
    insert into public.journal_entry select (jsonb_populate_record(null::public.journal_entry, v_b.copia->'asiento')).*;
    insert into public.journal_line select * from jsonb_populate_recordset(null::public.journal_line, v_b.copia->'lineas');
    delete from public.journal_dismissal where company_id = v_e.company_id and source_type = v_e.source_type and source_key = v_e.source_id::text;
    v_nuevo := v_e.id;
  else
    if public.conta_mes_cerrado(v_e.company_id, greatest(v_e.entry_date, current_date)) then
      raise exception 'El mes está cerrado: no se puede rehacer aquí.' using errcode = '23514';
    end if;
    insert into public.journal_entry (account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, source_id,
                                      status, party_id, document_ref, document_date, document_url, created_by, created_by_name, notes)
    values (v_e.account_id, v_e.company_id, v_e.fiscal_year_id, v_e.series, v_e.entry_date, v_e.concept, 'manual', null,
            'borrador', v_e.party_id, v_e.document_ref, v_e.document_date, v_e.document_url, auth.uid(), v_quien,
            format('Rehecho al deshacer el borrado del %s/%s.', v_e.series, v_e.number))
    returning id into v_nuevo;
    insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, concept,
                                     location_id, is_common, brand_id, party_id, document_ref, document_date,
                                     tax_rate_id, tax_base, vat_book, vat_deductible, tax_documents, withholding_rate_id, withholding_base, withholding_model,
                                     channel_id)
    select l.account_id, l.company_id, v_nuevo, l.position, l.company_account_id, l.debit, l.credit, l.concept,
           l.location_id, l.is_common, l.brand_id, l.party_id, l.document_ref, l.document_date,
           l.tax_rate_id, l.tax_base, l.vat_book, l.vat_deductible, l.tax_documents, l.withholding_rate_id, l.withholding_base, l.withholding_model,
           l.channel_id
      from jsonb_populate_recordset(null::public.journal_line, v_b.copia->'lineas') l;
    v_r := public.journal_entry_validar(v_nuevo, v_quien);
  end if;
  update public.conta_documento_borrado set deshecho_en = now(), deshecho_por_nombre = v_quien, rehecho_entry_id = v_nuevo where id = v_b.id;
  return jsonb_build_object('asiento', v_nuevo,
    'texto', case when v_b.que = 'descartado' then 'Deshecho: la propuesta vuelve como estaba.'
                  else format('Deshecho: el asiento vuelve como %s/%s.', v_r->>'serie', v_r->>'numero') end);
end $$;
revoke all on function public.conta_documento_borrado_deshacer(uuid, text) from public, anon;
grant execute on function public.conta_documento_borrado_deshacer(uuid, text) to authenticated;

-- 6 · Descartar una recibida cuyo asiento solo es una propuesta (cuerpo de partida: el de producción).
create or replace function public.conta_factura_descartar(p_invoice uuid, p_motivo text, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $function$
declare v_f public.supplier_invoice; v_act uuid; v_quien text := coalesce(nullif(trim(p_quien_nombre), ''), public.conta_nombre_actor(), 'una persona');
        v_prop public.journal_entry; v_propuestas int := 0;
begin
  select * into v_f from public.supplier_invoice where id = p_invoice for update;
  if v_f.id is null or not public.belongs_to_account(v_f.account_id) then
    raise exception 'Esa factura no está.' using errcode = 'P0002';
  end if;
  if length(trim(coalesce(p_motivo, ''))) = 0 then raise exception 'Dime por qué no es una factura.' using errcode = '22023'; end if;
  if v_f.status = 'descartada' then raise exception 'Ya estaba descartada.' using errcode = '22023'; end if;
  if v_f.status in ('pagada', 'anulada') then
    raise exception 'Está %: no se descarta.', v_f.status using errcode = '22023';
  end if;
  -- E2 · Lo validado no se descarta: se anula antes. Una propuesta (o un borrador) se descarta con la factura.
  if exists (select 1 from public.journal_entry e where e.account_id = v_f.account_id and e.source_type = 'supplier_invoice' and e.source_id = v_f.id
              and e.status = 'validado') then
    raise exception 'Tiene su asiento validado: anúlalo antes («Borrado»).' using errcode = '22023';
  end if;
  if exists (select 1 from public.bank_match_item i join public.bank_match b on b.id = i.match_id
              where i.supplier_invoice_id = v_f.id and b.status = 'vivo') then
    raise exception 'Tiene un pago casado en Bancos: deshazlo allí antes.' using errcode = '22023';
  end if;
  for v_prop in select * from public.journal_entry e where e.account_id = v_f.account_id and e.source_type = 'supplier_invoice'
                   and e.source_id = v_f.id and e.status in ('propuesto', 'borrador') loop
    insert into public.journal_dismissal (account_id, company_id, source_type, source_key, reason, created_by, created_by_name)
    values (v_prop.account_id, v_prop.company_id, v_prop.source_type, v_prop.source_id::text, trim(p_motivo), auth.uid(), v_quien)
    on conflict (company_id, source_type, source_key) do update set reason = excluded.reason;
    begin
      delete from public.journal_entry where id = v_prop.id;
    exception when foreign_key_violation then
      raise exception 'Su propuesta de asiento ya tiene algo atado (su documento o su envío): no se descarta aquí.' using errcode = '23514';
    end;
    v_propuestas := v_propuestas + 1;
  end loop;
  update public.supplier_invoice
     set status_before_discard = status, status = 'descartada', discarded_at = now(), discarded_by = auth.uid(),
         discarded_by_name = v_quien, discard_reason = trim(p_motivo), updated_at = now()
   where id = v_f.id;
  insert into public.document_activity (account_id, company_id, inbox_id, supplier_invoice_id, actor, actor_name, action, text, detail)
  values (v_f.account_id, v_f.company_id, v_f.inbox_id, v_f.id, 'persona', v_quien, 'descartada',
          'No es una factura: ' || trim(p_motivo) || '.' || case when v_propuestas > 0 then ' Su propuesta de asiento se ha descartado con ella.' else '' end,
          jsonb_build_object('antes', v_f.status, 'propuestas_descartadas', v_propuestas))
  returning id into v_act;
  return jsonb_build_object('id', v_f.id, 'antes', v_f.status, 'actividad', v_act, 'propuestas_descartadas', v_propuestas);
end $function$;
