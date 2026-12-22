-- supabase/migrations/20261223T0010_gcdi3a_recibida_repetida_en_cegid.sql
-- cambia: public.conta_recibida_repetida · prueba: supabase/staging/sql/20261223_gcdi3a_recibida_repetida_en_cegid_prueba.sql
--
-- Regla de oro de Julio (22/12/2026): «antes de contabilizar una, comprobar que no existe en Cegid ni en Sumied».
-- Hoy la repetida solo mira otras FACTURAS de Sumied con asiento validado. Un gasto que se tecleó en Cegid y llegó a Sumied
-- solo como asiento (sin factura: source_type 'migrated') no se veía, y la misma factura leída de Drive se podía validar dos veces.
-- Ahora, si no hay repetida entre las facturas, se mira también el libro: un asiento vivo de la empresa, en su proveedor (40/41),
-- con el mismo total (en valor absoluto), fecha a ±7 días. El nombre del proveedor NO se exige: Cegid pone en el concepto el cliente al que se repercute un suplido (medido: las Uber de QBO
-- salen en el libro como «ARES CAPITAL»). Un falso aviso se quita con «No es la misma»; una repetida que pasa, no.
-- Sigue valiendo «No es la misma» (not_duplicate_confirmed_at). Solo lee; el único cambio es el cuerpo de la función (mismos parámetros).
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
    return jsonb_build_object('id', v_r.id, 'numero', v_r.invoice_number, 'proveedor', v_r.proveedor,
      'asiento', v_r.series || '/' || coalesce(v_r.number::text, '—'),
      'texto', format('Ya está la %s de %s, asiento %s.', v_r.invoice_number, v_r.proveedor, v_r.series || '/' || coalesce(v_r.number::text, '—')));
  end if;

  -- Regla de oro (22/12): lo que está en el libro de Cegid sin ser factura de Sumied.
  if v_f.not_duplicate_confirmed_at is null and v_f.invoice_date is not null and coalesce(v_f.grand_total, 0) <> 0 then
    v_nom := coalesce(nullif(v_nom, ''), nullif(v_f.issuer_name, ''));
    select e.id, e.series, e.number, e.entry_date, e.concept, e.external_series, e.external_number
      into v_c
      from public.journal_entry e
     where e.account_id = v_f.account_id and e.company_id is not distinct from v_f.company_id
       and e.voided_at is null
       and not (e.source_type = 'supplier_invoice' and e.source_id = v_f.id)
       and e.entry_date between v_f.invoice_date - 7 and v_f.invoice_date + 7
       and exists (select 1 from public.journal_line l join public.company_account a on a.id = l.company_account_id
                    where l.entry_id = e.id and a.code ~ '^(40|41)'
                      and round(abs(l.credit - l.debit) * 100) = round(abs(v_f.grand_total) * 100))
     order by abs(e.entry_date - v_f.invoice_date), e.id
     limit 1;
    if v_c.id is not null then
      return jsonb_build_object('id', v_c.id, 'numero', v_f.invoice_number, 'proveedor', coalesce(v_nom, 'su proveedor'),
        'asiento', coalesce(v_c.external_series || '/' || v_c.external_number, v_c.series || '/' || coalesce(v_c.number::text, '—')),
        'texto', format('Ya está en Cegid: el asiento %s del %s («%s») por el mismo total.',
          coalesce(v_c.external_series || '/' || v_c.external_number, v_c.series || '/' || coalesce(v_c.number::text, '—')),
          to_char(v_c.entry_date, 'DD/MM/YYYY'), left(coalesce(v_c.concept, ''), 40)));
    end if;
  end if;
  return null;
end
$fn$;
