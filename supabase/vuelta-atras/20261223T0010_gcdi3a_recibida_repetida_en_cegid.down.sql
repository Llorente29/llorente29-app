-- Vuelta atrás de la 20261223T0010: la función como estaba (solo facturas de Sumied con asiento validado).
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
begin
  select * into v_f from public.supplier_invoice where id = p_invoice;
  if v_f.id is null or (auth.uid() is not null and not public.belongs_to_account(v_f.account_id)) then
    raise exception 'Esa factura no es de tu cuenta.' using errcode = '42501';
  end if;
  if public._conta_numero_clave(v_f.invoice_number) is null then return null; end if;
  select public._conta_nif_clave(s.tax_id) into v_nif from public.supplier s where s.id = v_f.supplier_id and s.account_id = v_f.account_id;
  select o.id, o.invoice_number, coalesce(s.name, o.issuer_name, 'su proveedor') as proveedor, e.series, e.number
    into v_r
    from public.supplier_invoice o
    join public.journal_entry e on e.account_id = o.account_id and e.source_type = 'supplier_invoice' and e.source_id = o.id and e.status = 'validado'
    left join public.supplier s on s.id = o.supplier_id and s.account_id = o.account_id
   where o.account_id = v_f.account_id and o.company_id is not distinct from v_f.company_id and o.id <> v_f.id
     and o.status not in ('anulada', 'descartada')
     and public._conta_numero_clave(o.invoice_number) = public._conta_numero_clave(v_f.invoice_number)
     and ((v_f.supplier_id is not null and o.supplier_id = v_f.supplier_id)
          or (v_nif is not null and public._conta_nif_clave(s.tax_id) = v_nif))
     and not exists (select 1 from public.supplier_invoice_no_es_la_misma m where m.supplier_invoice_id = v_f.id and m.otra_id = o.id)
     and v_f.not_duplicate_confirmed_at is null
   order by e.validated_at nulls last, o.id
   limit 1;
  if v_r.id is null then return null; end if;
  return jsonb_build_object('id', v_r.id, 'numero', v_r.invoice_number, 'proveedor', v_r.proveedor,
    'asiento', v_r.series || '/' || coalesce(v_r.number::text, '—'),
    'texto', format('Ya está la %s de %s, asiento %s.', v_r.invoice_number, v_r.proveedor, v_r.series || '/' || coalesce(v_r.number::text, '—')));
end
$fn$;

-- Y «No es la misma» como estaba (solo otra factura de Sumied).
create or replace function public.conta_recibida_no_es_la_misma(p_invoice uuid, p_otra uuid, p_motivo text, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_f public.supplier_invoice;
  v_o public.supplier_invoice;
  v_quien text := coalesce(nullif(trim(p_quien_nombre), ''), public.conta_nombre_actor(), 'una persona');
  v_motivo text := nullif(trim(p_motivo), '');
begin
  select * into v_f from public.supplier_invoice where id = p_invoice for update;
  if v_f.id is null or not public.belongs_to_account(v_f.account_id) then
    raise exception 'Esa factura no es de tu cuenta.' using errcode = '42501';
  end if;
  select * into v_o from public.supplier_invoice where id = p_otra and account_id = v_f.account_id;
  if v_o.id is null then raise exception 'La otra factura no está.' using errcode = 'P0002'; end if;
  if v_motivo is null then raise exception 'Para decir que no es la misma, di por qué.' using errcode = '22023'; end if;
  insert into public.supplier_invoice_no_es_la_misma (supplier_invoice_id, otra_id, account_id, motivo, by_user, by_name)
  values (v_f.id, v_o.id, v_f.account_id, v_motivo, auth.uid(), v_quien)
  on conflict (supplier_invoice_id, otra_id) do update set motivo = excluded.motivo, by_user = excluded.by_user, by_name = excluded.by_name, at = now();
  update public.supplier_invoice
     set not_duplicate_confirmed_at = now(), not_duplicate_confirmed_by = auth.uid(), not_duplicate_confirmed_by_name = v_quien
   where id = v_f.id;
  insert into public.supplier_invoice_change (account_id, supplier_invoice_id, by_name, what, cambios)
  values (v_f.account_id, v_f.id, v_quien, 'no_es_la_misma',
          jsonb_build_array(jsonb_build_object('campo', 'no_es_la_misma', 'otra', v_o.id, 'numero', v_o.invoice_number, 'motivo', v_motivo)));
  return jsonb_build_object('texto', format('Anotado: no es la misma que la %s («%s»). Ya se puede validar.', v_o.invoice_number, v_motivo));
end $$;
