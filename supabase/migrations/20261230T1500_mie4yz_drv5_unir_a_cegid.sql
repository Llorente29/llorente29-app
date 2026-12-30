-- supabase/migrations/20261230T1500_mie4yz_drv5_unir_a_cegid.sql
--
-- DRV5 (Julio, 30/12: «veo en el resto de clientes facturas sin procesar, y eso me preocupa») · LA COMPRA QUE YA ESTÁ EN CEGID SE UNE A SU PAPEL.
-- El papel de un cliente llega a su carpeta de Drive, Sumied lo lee y lo deja «Por revisar». Si esa compra ya se había tecleado en Cegid, en Sumied está dos veces: la
-- traída de Cegid, contabilizada y sin papel, y la leída, con papel y sin contabilizar. Aquí se juntan: el documento pasa a la contabilizada y la leída se aparta con su
-- motivo («Ya está en Cegid: el asiento …»), que es lo que hace que su fichero de Drive diga [CONTABILIZADA].
--
-- Cuándo se unen, y solo entonces: la misma empresa, el mismo total al céntimo, no más de 7 días entre las fechas y, además, o el número de Cegid (tres cifras o más) es el
-- final del de la factura, o son la misma fecha y el mismo N.I.F. sin otra igual ese día. Si hay dos que valen, ninguna: lo mira una persona.
-- NO crea ni cambia ningún asiento, importe, fecha ni número. Nada va a Cegid ni a ningún cliente. Solo desde el 01/10/2026.
--
-- Crea dos funciones, solo del servicio, y las pasa por UNA sociedad (la 677 de Cegid; medido el 30/12: 12 de 12 casan sin duda). Las demás, en la tanda siguiente,
-- cuando se haya comprobado esta. Para sin tocar nada si une otra cosa que lo medido, o si cambia el libro o el total de compras de esa sociedad.
-- Vuelta atrás: supabase/vuelta-atras/20261230T1500_mie4yz_drv5_unir_a_cegid.down.sql

-- La compra traída de Cegid que es esta factura leída, o null. Solo lee.
create or replace function public._conta_recibida_en_cegid(p_invoice uuid)
returns uuid language plpgsql stable security definer set search_path = public as $$
declare v public.supplier_invoice; v_nif text; v_cifras text; v_ids uuid[];
begin
  select * into v from public.supplier_invoice where id = p_invoice;
  if v.id is null or v.company_id is null or v.status <> 'en_revision' or v.discarded_at is not null or v.source = 'traida' or v.raw_document_url is null
     or v.invoice_date is null or v.invoice_date < date '2026-10-01' or coalesce(v.grand_total, 0) = 0
     or v.not_duplicate_confirmed_at is not null then return null; end if;   -- «No es repetida» lo ha dicho una persona
  -- La que una persona ha recuperado de «Apartadas» no se vuelve a apartar.
  if exists (select 1 from public.document_activity a where a.supplier_invoice_id = v.id and a.action = 'deshecha' and a.detail ? 'vuelve_a') then return null; end if;
  v_nif := public._conta_nif_clave(coalesce((select s.tax_id from public.supplier s where s.id = v.supplier_id and s.account_id = v.account_id), v.issuer_tax_id));
  v_cifras := regexp_replace(coalesce(v.invoice_number, ''), '[^0-9]', '', 'g');
  with traidas as (
    select o.id, o.invoice_date, ltrim(regexp_replace(coalesce(o.invoice_number, ''), '[^0-9]', '', 'g'), '0') as cifras,
           public._conta_nif_clave(coalesce(s.tax_id, o.issuer_tax_id)) as nif
      from public.supplier_invoice o
      join public.journal_entry e on e.id = o.journal_entry_id and e.account_id = o.account_id and e.company_id = o.company_id and e.status = 'validado'
                                 and e.source_type = 'migrated' and e.voided_at is null
      left join public.supplier s on s.id = o.supplier_id and s.account_id = o.account_id
     where o.company_id = v.company_id and o.account_id = v.account_id and o.source = 'traida' and o.status in ('aprobada', 'pagada') and o.raw_document_url is null
       and o.invoice_date between v.invoice_date - 7 and v.invoice_date + 7 and round(o.grand_total * 100) = round(v.grand_total * 100)
       and not exists (select 1 from public.supplier_invoice_no_es_la_misma m where m.supplier_invoice_id = v.id and m.otra_id = o.id)),
  por_numero as (select t.id from traidas t where length(t.cifras) >= 3 and right(v_cifras, length(t.cifras)) = t.cifras),
  por_nif as (
    select t.id from traidas t
     where not exists (select 1 from por_numero) and t.invoice_date = v.invoice_date and v_nif is not null and t.nif = v_nif
       and not exists (select 1 from public.supplier_invoice g left join public.supplier s on s.id = g.supplier_id and s.account_id = g.account_id
                        where g.company_id = v.company_id and g.id <> v.id and g.status = 'en_revision' and g.discarded_at is null and g.invoice_date = v.invoice_date
                          and round(g.grand_total * 100) = round(v.grand_total * 100) and public._conta_nif_clave(coalesce(s.tax_id, g.issuer_tax_id)) = v_nif))
  select array_agg(x.id) into v_ids from (select id from por_numero union select id from por_nif) x;
  return case when cardinality(v_ids) = 1 then v_ids[1] end;
end $$;

-- Las une, empresa a empresa. Devuelve cuántas ha unido. Una que no se deja unir se queda por revisar, como estaba.
create or replace function public._conta_recibidas_unir_a_cegid(p_company uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare v_id uuid; v public.supplier_invoice; o public.supplier_invoice; e public.journal_entry; v_otra uuid; n int := 0; v_motivo text; v_asiento text;
  v_quien constant text := 'Sumied (unida a Cegid)';
begin
  for v_id in
    select si.id from public.supplier_invoice si
     where si.company_id = p_company and si.status = 'en_revision' and si.discarded_at is null and si.raw_document_url is not null and si.invoice_date >= date '2026-10-01'
     order by si.created_at, si.id
  loop
    continue when public._conta_recibida_en_cegid(v_id) is null;
    begin
      select * into v from public.supplier_invoice where id = v_id for update;
      v_otra := public._conta_recibida_en_cegid(v_id);   -- otra vez, ya con ella cogida
      continue when v_otra is null;
      select * into o from public.supplier_invoice where id = v_otra and raw_document_url is null for update;
      continue when o.id is null;
      -- Con asiento, en los libros o con un pago casado, no: eso lo deshace una persona.
      continue when v.journal_entry_id is not null
        or exists (select 1 from public.journal_entry j where j.account_id = v.account_id and j.source_type = 'supplier_invoice' and j.source_id = v.id and j.status in ('propuesto', 'borrador', 'validado'))
        or exists (select 1 from public.conta_estimacion_grupo g where g.documento = 'recibida' and g.documento_id = v.id)
        or exists (select 1 from public.bank_match_item i join public.bank_match b on b.id = i.match_id where i.supplier_invoice_id = v.id and b.status = 'vivo');
      select * into e from public.journal_entry where id = o.journal_entry_id;
      v_asiento := coalesce(e.external_series || '/' || e.external_number, e.series || '/' || coalesce(e.number::text, '—'));
      v_motivo := format('Ya está en Cegid: el asiento %s del %s, por el mismo total. Su documento se ha puesto en ella', v_asiento, to_char(e.entry_date, 'DD/MM/YYYY'));
      update public.supplier_invoice set raw_document_url = v.raw_document_url, updated_at = now() where id = o.id;
      update public.supplier_invoice
         set status_before_discard = status, status = 'descartada', discarded_at = now(), discarded_by = null, discarded_by_name = v_quien, discard_reason = v_motivo, updated_at = now()
       where id = v.id;
      insert into public.document_activity (account_id, company_id, inbox_id, supplier_invoice_id, actor, actor_name, action, text, detail)
      values (v.account_id, v.company_id, v.inbox_id, v.id, 'folvy', v_quien, 'descartada', v_motivo || '. Se puede recuperar en «Apartadas».',
              jsonb_build_object('antes', v.status, 'clase', 'unida_a_cegid', 'sola', true, 'unida_a', o.id)),
             (o.account_id, o.company_id, null, o.id, 'folvy', v_quien, 'recibida', format('Su documento es el de la %s, que ha llegado aparte.', coalesce(nullif(v.invoice_number, ''), 'factura leída')),
              jsonb_build_object('clase', 'unida_a_cegid', 'documento_de', v.id));
      n := n + 1;
    exception when others then raise warning 'DRV5 · % no se ha unido: %', v_id, sqlerrm;
    end;
  end loop;
  return n;
end $$;

revoke all on function public._conta_recibida_en_cegid(uuid) from public, anon, authenticated;
revoke all on function public._conta_recibidas_unir_a_cegid(uuid) from public, anon, authenticated;
grant execute on function public._conta_recibida_en_cegid(uuid) to service_role;
grant execute on function public._conta_recibidas_unir_a_cegid(uuid) to service_role;

-- LA PRIMERA PARTE: una sociedad. ------------------------------------------------------------------------------------------
do $$
declare v_e constant uuid := '65a9ee53-cfea-4df8-84dc-8d92ebcb2b08'; v_n int; v_antes text; v_despues text; v_traidas text; v_traidas2 text;
begin
  if not exists (select 1 from public.company where id = v_e) then raise notice 'DRV5: aquí no está esa sociedad: nada que unir.'; return; end if;
  if exists (select 1 from public.document_activity a where a.company_id = v_e and a.detail ->> 'clase' = 'unida_a_cegid') then raise notice 'DRV5: ya se había pasado: nada más que unir.'; return; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  select count(*) || '·' || coalesce(sum(l.debit), 0) || '·' || coalesce(sum(l.credit), 0) into v_antes from public.journal_line l join public.journal_entry j on j.id = l.entry_id where j.company_id = v_e;
  select count(*) || '·' || coalesce(sum(i.grand_total), 0) into v_traidas from public.supplier_invoice i where i.company_id = v_e and i.status in ('aprobada', 'pagada');
  v_n := public._conta_recibidas_unir_a_cegid(v_e);
  -- Con el papel puesto, ninguna de las que queden puede ser menos que lo medido; una más es que ha llegado otra desde entonces.
  if v_n < 12 or v_n > 15 then raise exception 'DRV5: se medían 12 y salen %. No se toca nada.', v_n; end if;
  select count(*) || '·' || coalesce(sum(l.debit), 0) || '·' || coalesce(sum(l.credit), 0) into v_despues from public.journal_line l join public.journal_entry j on j.id = l.entry_id where j.company_id = v_e;
  select count(*) || '·' || coalesce(sum(i.grand_total), 0) into v_traidas2 from public.supplier_invoice i where i.company_id = v_e and i.status in ('aprobada', 'pagada');
  if v_despues <> v_antes or v_traidas2 <> v_traidas then raise exception 'DRV5: ha cambiado el libro o las compras, y no tenían que cambiar.'; end if;
  raise notice 'DRV5: % unidas a su asiento de Cegid.', v_n;
end $$;
