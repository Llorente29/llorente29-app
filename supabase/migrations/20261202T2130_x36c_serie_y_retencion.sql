-- supabase/migrations/20261202T2130_x36c_serie_y_retencion.sql
--
-- X36c (02/12) · LAS FACTURAS DE LA AUTÓNOMA A ERP10, CADA UNA EN SU SERIE Y CON SU RETENCIÓN. Lo que lee la salida a ERP10
-- de cada factura emitida (conta_erp10_emitidas_por_salir) trae, además de lo de siempre:
--   · «serie»: la serie de la factura en Sumied (customer_invoice.series_code: 1, 2, 3, 4, S…), la misma que en Cegid
--     (decisión de Julio, 30/11: cada factura en su serie, no todas en la 1);
--   · «retencionBase»: la base de las líneas que llevan retención (la autónoma la pone línea a línea, el 15 %);
--   · «retencionPct»: el % de la retención, el de su libro de IVA (vat_book_entry.withholding_rate).
-- La cuota de la retención ya venía («retencion»). Con eso, la fila de expedidas lleva la retención en sus columnas
-- (tipo, base, %, cuota y subcuenta) y el total es base + IVA − retención.
--
-- cambia: public.conta_erp10_emitidas_por_salir(uuid,date) · prueba: supabase/staging/sql/20261202_x36c_serie_y_retencion_prueba.sql
--
-- MISMA firma y su respaldo antes (md5 de prosrc en producción el 02/12 = 33917e98…, el de la 20261117T2231). Solo lee. No
-- escribe en ninguna fila. Nada en el camino del pedido. El real lo lanza Julio.
-- Vuelta atrás: supabase/vuelta-atras/20261202T2130_x36c_serie_y_retencion.down.sql

select public._respaldar_funcion('public.conta_erp10_emitidas_por_salir(uuid,date)', '20261202T2130_x36c_serie_y_retencion');

create or replace function public.conta_erp10_emitidas_por_salir(p_company uuid, p_mes date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_c public.company;
  v_ps jsonb;
  v_ids uuid[];
  v_r jsonb;
begin
  select * into v_c from public.company where id = p_company;
  if v_c.id is null then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if auth.uid() is not null and not public.belongs_to_account(v_c.account_id) then
    raise exception 'Esa empresa no está.' using errcode = 'P0002';
  end if;
  -- Las mismas reglas que enseña la pantalla: solo las emitidas que salen, sin los días del TPV.
  v_ps := public.conta_erp10_por_salir(v_c.id, p_mes);
  select coalesce(array_agg((p ->> 'entry_id')::uuid), '{}') into v_ids
    from jsonb_array_elements(v_ps -> 'partidas') p
   where p ->> 'clase' = 'emitida' and (p ->> 'sale')::boolean and p ->> 'origen' <> 'sales_day';

  with e as (
    select e.* from public.journal_entry e
     where e.id = any (v_ids) and e.company_id = v_c.id and e.account_id = v_c.account_id
  ),
  ci as (
    select distinct on (e.id) e.id as entry_id, f.id, f.number_text, f.issue_date, f.doc_type, f.origin, f.customer, f.party_id,
           f.pdf_path, f.surcharge_amount, f.withholding_amount, f.series_code,
           -- X36c · La base de las líneas que llevan retención (la de la autónoma va línea a línea).
           (select sum(cl.amount) from public.customer_invoice_line cl
             where cl.invoice_id = f.id and cl.account_id = f.account_id and cl.withholding_rate_id is not null) as retencion_base
      from e
      join public.customer_invoice f on f.account_id = e.account_id and f.company_id = e.company_id
                                    and (f.entry_id = e.id or (e.source_type = 'customer_invoice' and f.id = e.source_id))
     order by e.id, (f.entry_id = e.id) desc
  ),
  libro as (
    select v.entry_id, min(v.number) as numero, min(v.issue_date) as fecha, min(v.counterpart_tax_id) as nif, min(v.counterpart_name) as nombre,
           min(v.invoice_type) as tipo, bool_or(v.invoice_type like 'R%') as rect,
           sum(coalesce(v.surcharge_amount, 0)) as recargo, sum(coalesce(v.withholding_amount, 0)) as retencion,
           max(v.withholding_rate) as retencion_pct
      from public.vat_book_entry v join e on e.id = v.entry_id
     where v.account_id = v_c.account_id and v.voided_at is null and v.book = 'issued'
     group by v.entry_id
  ),
  lineas as (
    select l.entry_id, l.position, a.code, a.template_code, l.debit, l.credit, t.rate, t.treatment, l.tax_base, l.vat_book
      from public.journal_line l
      join e on e.id = l.entry_id
      join public.company_account a on a.id = l.company_account_id and a.account_id = l.account_id
      left join public.tax_rate t on t.id = l.tax_rate_id
     where l.account_id = v_c.account_id
  ),
  trato as (
    -- El tratamiento del IVA: el de los tipos del asiento y, si es una factura de venta, el de sus líneas.
    select x.entry_id, array_agg(distinct x.treatment) as tratos
      from (select l.entry_id, l.treatment from lineas l where l.treatment is not null
            union all
            select c.entry_id, t.treatment
              from ci c join public.customer_invoice_line cl on cl.invoice_id = c.id and cl.account_id = v_c.account_id
              join public.tax_rate t on t.id = cl.tax_rate_id) x
     group by x.entry_id
  ),
  doc as (
    select distinct on (d.entry_id) d.entry_id, d.storage_path, d.file_name
      from public.journal_entry_document d join e on e.id = d.entry_id
     where d.account_id = v_c.account_id
     order by d.entry_id, d.created_at desc
  ),
  cuentas as (
    select distinct a.id, a.code, a.template_code, a.name
      from lineas l join public.company_account a on a.company_id = v_c.id and a.account_id = v_c.account_id and a.code = l.code
  ),
  terceros as (
    -- El cliente enlazado a la cuenta: su NIF y su nombre.
    select distinct on (c.id) c.id, p.tax_id, p.name
      from cuentas c
      join public.company_account_link k on k.company_account_id = c.id and k.company_id = v_c.id and k.account_id = v_c.account_id
                                        and k.entity = 'customer' and k.role = 'principal'
      join public.party p on p.id::text = k.entity_id and p.account_id = v_c.account_id
     order by c.id, k.created_at
  )
  select jsonb_build_object(
    'mes', v_ps -> 'mes', 'codigo', v_ps -> 'codigo', 'largo', v_ps -> 'largo',
    'emitidas', coalesce((select jsonb_agg(jsonb_build_object(
        'entryId', e.id, 'fecha', e.entry_date,
        'factura', jsonb_build_object('numero', coalesce(nullif(btrim(ci.number_text), ''), lb.numero, e.document_ref),
                                      'fecha', coalesce(ci.issue_date, lb.fecha, e.document_date, e.entry_date)),
        'cliente', jsonb_build_object(
            'nombre', coalesce(nullif(btrim(ci.customer ->> 'nombre'), ''), lb.nombre, e.concept),
            'nif', coalesce(nullif(btrim(ci.customer ->> 'nif'), ''), lb.nif)),
        'origen', ci.origin,
        'rectificativa', coalesce(ci.doc_type = 'rectificativa', false) or coalesce(lb.rect, false),
        'tipoFactura', lb.tipo,
        'operacion', case
            when 'intra_eu' = any (tr.tratos) then 'intra'
            when 'reverse_charge' = any (tr.tratos) then 'isp'
            when 'exempt' = any (tr.tratos) then 'exenta'
            when 'not_subject' = any (tr.tratos) then 'no_sujeta'
            else 'interior' end,
        'recargo', greatest(coalesce(ci.surcharge_amount, 0), coalesce(lb.recargo, 0)),
        'retencion', greatest(coalesce(ci.withholding_amount, 0), coalesce(lb.retencion, 0)),
        -- X36c · Su serie (la de Sumied, la misma que en Cegid) y la base y el % de su retención.
        'serie', nullif(btrim(ci.series_code), ''),
        'retencionBase', ci.retencion_base,
        'retencionPct', lb.retencion_pct,
        'lineas', (select jsonb_agg(jsonb_build_object('cuenta', l.code, 'plantilla', l.template_code, 'debe', l.debit, 'haber', l.credit,
                      'tipoIva', l.rate, 'baseIva', l.tax_base, 'conLibro', coalesce(l.vat_book = 'issued', false))
                      order by l.position) from lineas l where l.entry_id = e.id),
        'tienePdf', d.entry_id is not null or ci.pdf_path is not null,
        'pdf', case when d.entry_id is not null then jsonb_build_object('ruta', d.storage_path, 'nombre', d.file_name)
                    when ci.pdf_path is not null then jsonb_build_object('ruta', ci.pdf_path, 'nombre', regexp_replace(ci.pdf_path, '^.*/', ''))
               end)
        order by e.entry_date, e.series, e.number)
      from e left join ci on ci.entry_id = e.id left join libro lb on lb.entry_id = e.id
             left join trato tr on tr.entry_id = e.id left join doc d on d.entry_id = e.id), '[]'::jsonb),
    'cuentas', coalesce((select jsonb_agg(jsonb_build_object('codigo', c.code, 'plantilla', c.template_code, 'nombre', c.name,
        'nif', t.tax_id, 'gastoHabitual', null) order by c.code)
      from cuentas c left join terceros t on t.id = c.id), '[]'::jsonb),
    'yaSalidas', coalesce((select jsonb_object_agg(s.codigo_erp10, s.codigo)
      from public.conta_erp10_subcuenta_salida s where s.company_id = v_c.id and s.account_id = v_c.account_id), '{}'::jsonb),
    'corregidas', coalesce((select jsonb_agg(jsonb_build_object(
        'entryId', p.entry_id, 'numero', f.number_text, 'salioEn', l.creado_en,
        'rectificativa', r.number_text, 'fecha', r.issue_date,
        'queHacer', format('Salió a ERP10 y después se corrigió con la %s: métela a mano en ERP10. No se vuelve a mandar.', r.number_text))
        order by r.issue_date, r.number_text)
      from public.conta_erp10_salida_partida p
      join public.conta_erp10_salida_lote l on l.id = p.lote_id
      join public.customer_invoice f on f.entry_id = p.entry_id and f.account_id = p.account_id
      join public.customer_invoice r on r.corrects_id = f.id and r.account_id = f.account_id and r.status <> 'borrador'
     where p.company_id = v_c.id and p.account_id = v_c.account_id and p.estado = 'salida' and p.clase = 'emitida'), '[]'::jsonb)
  ) into v_r;
  return v_r;
end $$;
comment on function public.conta_erp10_emitidas_por_salir(uuid, date) is
  'X05 · X36c (serie, y base y % de la retención) · De cada factura emitida que sale a ERP10 ese mes (las de conta_erp10_por_salir que salen, sin los días del TPV), lo que necesita su fila: factura, cliente, origen, si es rectificativa, la operación decidida, las líneas con su IVA, recargo, retención y su PDF; las cuentas que usan con el NIF de su cliente; las ya salidas; y las que salieron y después se corrigieron. Solo lee.';
revoke all on function public.conta_erp10_emitidas_por_salir(uuid, date) from public, anon;
grant execute on function public.conta_erp10_emitidas_por_salir(uuid, date) to authenticated, service_role;
