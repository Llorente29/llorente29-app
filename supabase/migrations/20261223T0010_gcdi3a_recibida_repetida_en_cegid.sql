-- supabase/migrations/20261223T0010_gcdi3a_recibida_repetida_en_cegid.sql
-- cambia: public.conta_recibida_repetida · prueba: supabase/staging/sql/20261223_gcdi3a_recibida_repetida_en_cegid_prueba.sql
-- cambia: public.conta_recibida_no_es_la_misma · prueba: supabase/staging/sql/20261223_gcdi3a_recibida_repetida_en_cegid_prueba.sql
--
-- Regla de oro de Julio (22/12/2026): «antes de contabilizar una, comprobar que no existe en Cegid ni en Sumied».
-- Hoy la repetida solo mira otras FACTURAS de Sumied con asiento validado. Un gasto que se tecleó en Cegid y llegó a Sumied
-- solo como asiento (sin factura: source_type 'migrated') no se veía, y la misma factura leída de Drive se podía validar dos veces.
-- Ahora, si no hay repetida entre las facturas, se mira también el libro: un asiento vivo de la empresa, en su proveedor (40/41),
-- con el mismo total (en valor absoluto), fecha a ±7 días. El nombre del proveedor NO se exige: Cegid pone en el concepto el cliente al que se repercute un suplido (medido: las Uber de QBO
-- salen en el libro como «ARES CAPITAL»). Un falso aviso se quita con «No es la misma»; una repetida que pasa, no.
-- Sigue valiendo «No es la misma» (not_duplicate_confirmed_at). Solo lee; el único cambio es el cuerpo de la función (mismos parámetros).
select public._respaldar_funcion('public.conta_recibida_repetida(uuid)', '20261223T0010_gcdi3a_recibida_repetida_en_cegid');
create or replace function public.conta_recibida_repetida(p_invoice uuid)
returns jsonb
language plpgsql stable
security definer
set search_path = public
as $fn$
declare
  v_f public.supplier_invoice;
  v_nif text;
  v_r record;
  v_c record;
  v_nom text;
  v_clave text;
begin
  select * into v_f from public.supplier_invoice where id = p_invoice;
  if v_f.id is null or (auth.uid() is not null and not public.belongs_to_account(v_f.account_id)) then
    raise exception 'Esa factura no es de tu cuenta.' using errcode = '42501';
  end if;
  select public._conta_nif_clave(s.tax_id), s.name into v_nif, v_nom from public.supplier s where s.id = v_f.supplier_id and s.account_id = v_f.account_id;
  select o.id, o.invoice_number, coalesce(s.name, o.issuer_name, 'su proveedor') as proveedor, e.series, e.number
    into v_r
    from public.supplier_invoice o
    join public.journal_entry e on e.account_id = o.account_id and e.source_type = 'supplier_invoice' and e.source_id = o.id and e.status = 'validado'
    left join public.supplier s on s.id = o.supplier_id and s.account_id = o.account_id
   where o.account_id = v_f.account_id and o.company_id is not distinct from v_f.company_id and o.id <> v_f.id
     and o.status not in ('anulada', 'descartada')
     and public._conta_numero_clave(v_f.invoice_number) is not null
     and public._conta_numero_clave(o.invoice_number) = public._conta_numero_clave(v_f.invoice_number)
     and ((v_f.supplier_id is not null and o.supplier_id = v_f.supplier_id)
          or (v_nif is not null and public._conta_nif_clave(s.tax_id) = v_nif))
     and not exists (select 1 from public.supplier_invoice_no_es_la_misma m where m.supplier_invoice_id = v_f.id and m.otra_id = o.id)
     -- La confirmación de siempre («No es repetida», C01b), la de antes de esta: también vale.
     and v_f.not_duplicate_confirmed_at is null
   order by e.validated_at nulls last, o.id
   limit 1;
  if v_r.id is not null then
    return jsonb_build_object('id', v_r.id, 'tipo', 'factura', 'numero', v_r.invoice_number, 'proveedor', v_r.proveedor,
      'asiento', v_r.series || '/' || coalesce(v_r.number::text, '—'),
      'texto', format('Ya está la %s de %s, asiento %s.', v_r.invoice_number, v_r.proveedor, v_r.series || '/' || coalesce(v_r.number::text, '—')));
  end if;

  -- Regla de oro (22/12): lo que está en el libro de Cegid sin ser factura de Sumied. Solo asientos validados, tecleados o traídos
  -- (migrated / manual), sin los que anulan a otro ni los anulados. El importe es el NETO de las cuentas 40/41 del asiento (haber − debe):
  -- así un pago (debe) o un contraasiento no cuentan, y un abono (negativo) casa con su abono. Por importe, ±7 días; por número de
  -- documento (el de la factura en el asiento), ±60 días, sea cual sea el importe.
  if v_f.not_duplicate_confirmed_at is null and v_f.invoice_date is not null and coalesce(v_f.grand_total, 0) <> 0 then
    v_nom := coalesce(nullif(v_nom, ''), nullif(v_f.issuer_name, ''));
    v_clave := public._conta_numero_clave(v_f.invoice_number);
    select e.id, e.series, e.number, e.entry_date, e.concept, e.external_series, e.external_number
      into v_c
      from public.journal_entry e
     where e.account_id = v_f.account_id and e.company_id is not distinct from v_f.company_id
       and e.status = 'validado' and e.voided_at is null and e.reverses_entry_id is null
       and e.source_type in ('migrated', 'manual')
       and e.id is distinct from v_f.journal_entry_id
       and ((e.entry_date between v_f.invoice_date - 7 and v_f.invoice_date + 7
             and exists (select 1 from public.journal_line l join public.company_account a on a.id = l.company_account_id
                          where l.entry_id = e.id and a.code ~ '^(40|41)'
                          group by a.id
                         having abs(round(sum(l.credit - l.debit) * 100) - round(v_f.grand_total * 100)) <= 1
                             or abs(round(sum(l.credit - l.debit) * 100) - round((v_f.grand_total + coalesce(v_f.withholding_amount, 0)) * 100)) <= 1))
            or (v_clave is not null and e.entry_date between v_f.invoice_date - 60 and v_f.invoice_date + 60
                and public._conta_numero_clave(e.document_ref) = v_clave))
     order by abs(e.entry_date - v_f.invoice_date), e.id
     limit 1;
    if v_c.id is not null then
      return jsonb_build_object('id', v_c.id, 'tipo', 'asiento', 'numero', v_f.invoice_number, 'proveedor', coalesce(v_nom, 'su proveedor'),
        'asiento', coalesce(v_c.external_series || '/' || v_c.external_number, v_c.series || '/' || coalesce(v_c.number::text, '—')),
        'texto', format('Ya está en Cegid: el asiento %s del %s («%s») por el mismo total.',
          coalesce(v_c.external_series || '/' || v_c.external_number, v_c.series || '/' || coalesce(v_c.number::text, '—')),
          to_char(v_c.entry_date, 'DD/MM/YYYY'), left(coalesce(v_c.concept, ''), 40)));
    end if;
  end if;
  return null;
end
$fn$;

-- «No es la misma» también vale cuando la «otra» es un asiento del libro (tipo 'asiento'): se anota en el historial y se confirma la factura.
select public._respaldar_funcion('public.conta_recibida_no_es_la_misma(uuid,uuid,text,text)', '20261223T0010_gcdi3a_recibida_repetida_en_cegid');
create or replace function public.conta_recibida_no_es_la_misma(p_invoice uuid, p_otra uuid, p_motivo text, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_f public.supplier_invoice;
  v_o public.supplier_invoice;
  v_e public.journal_entry;
  v_quien text := coalesce(nullif(trim(p_quien_nombre), ''), public.conta_nombre_actor(), 'una persona');
  v_motivo text := nullif(trim(p_motivo), '');
  v_num text;
begin
  select * into v_f from public.supplier_invoice where id = p_invoice for update;
  if v_f.id is null or not public.belongs_to_account(v_f.account_id) then
    raise exception 'Esa factura no es de tu cuenta.' using errcode = '42501';
  end if;
  if v_motivo is null then raise exception 'Para decir que no es la misma, di por qué.' using errcode = '22023'; end if;
  select * into v_o from public.supplier_invoice where id = p_otra and account_id = v_f.account_id;
  if v_o.id is not null then
    v_num := v_o.invoice_number;
    insert into public.supplier_invoice_no_es_la_misma (supplier_invoice_id, otra_id, account_id, motivo, by_user, by_name)
    values (v_f.id, v_o.id, v_f.account_id, v_motivo, auth.uid(), v_quien)
    on conflict (supplier_invoice_id, otra_id) do update set motivo = excluded.motivo, by_user = excluded.by_user, by_name = excluded.by_name, at = now();
  else
    select * into v_e from public.journal_entry where id = p_otra and account_id = v_f.account_id;
    if v_e.id is null then raise exception 'La otra factura no está.' using errcode = 'P0002'; end if;
    v_num := coalesce(v_e.external_series || '/' || v_e.external_number, v_e.series || '/' || coalesce(v_e.number::text, '—'));
  end if;
  update public.supplier_invoice
     set not_duplicate_confirmed_at = now(), not_duplicate_confirmed_by = auth.uid(), not_duplicate_confirmed_by_name = v_quien
   where id = v_f.id;
  insert into public.supplier_invoice_change (account_id, supplier_invoice_id, by_name, what, cambios)
  values (v_f.account_id, v_f.id, v_quien, 'no_es_la_misma',
          jsonb_build_array(jsonb_build_object('campo', 'no_es_la_misma', 'otra', p_otra, 'numero', v_num, 'motivo', v_motivo)));
  return jsonb_build_object('texto', format('Anotado: no es la misma que la %s («%s»). Ya se puede validar.', v_num, v_motivo));
end $$;
