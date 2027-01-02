-- supabase/migrations/20270102T1200_b8ucmc_eng1_unir_a_cegid_todo_2026.sql
-- cambia: public._conta_recibida_en_cegid(uuid) · prueba: supabase/staging/sql/20270102_b8ucmc_eng1_unir_a_cegid_todo_2026_prueba.sql
-- cambia: public._conta_recibidas_unir_a_cegid(uuid) · prueba: supabase/staging/sql/20270102_b8ucmc_eng1_unir_a_cegid_todo_2026_prueba.sql
--
-- ENG1 (Julio, 02/01: «¿estás trayendo todo el año o solo lo no contabilizado?») · EL DOCUMENTO QUE LLEGA TARDE SE UNE A SU APUNTE, EN TODO 2026.
-- La DRV5 une cada hora la factura leída con la que ya está contabilizada en Cegid, pero solo desde el 01/10/2026. Un cliente manda en diciembre un ZIP con todo el
-- año, y lo de enero a septiembre se quedaba «Por revisar» aunque ya estuviera en Cegid. Aquí solo cambia esa fecha, al 01/01/2026. La regla es la misma.
-- No toca ningún dato al aplicarse: une la pasada de cada hora (conta-unir-a-cegid), sin crear ni cambiar ningún asiento, importe, fecha ni número.
-- Vuelta atrás: supabase/vuelta-atras/20270102T1200_b8ucmc_eng1_unir_a_cegid_todo_2026.down.sql

select public._respaldar_funcion('public._conta_recibida_en_cegid(uuid)', '20270102T1200_b8ucmc_eng1_unir_a_cegid_todo_2026');
select public._respaldar_funcion('public._conta_recibidas_unir_a_cegid(uuid)', '20270102T1200_b8ucmc_eng1_unir_a_cegid_todo_2026');

CREATE OR REPLACE FUNCTION public._conta_recibida_en_cegid(p_invoice uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v public.supplier_invoice; v_nif text; v_cifras text; v_ids uuid[];
begin
  select * into v from public.supplier_invoice where id = p_invoice;
  if v.id is null or v.company_id is null or v.status <> 'en_revision' or v.discarded_at is not null or v.source = 'traida' or v.raw_document_url is null
     or v.invoice_date is null or v.invoice_date < date '2026-01-01' or coalesce(v.grand_total, 0) = 0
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
end $function$;

CREATE OR REPLACE FUNCTION public._conta_recibidas_unir_a_cegid(p_company uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_id uuid; v public.supplier_invoice; o public.supplier_invoice; e public.journal_entry; v_otra uuid; n int := 0; v_motivo text; v_asiento text;
  v_quien constant text := 'Sumied (unida a Cegid)';
begin
  for v_id in
    select si.id from public.supplier_invoice si
     where si.company_id = p_company and si.status = 'en_revision' and si.discarded_at is null and si.raw_document_url is not null and si.invoice_date >= date '2026-01-01'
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
end $function$;

-- Lo que unirá la pasada siguiente. Solo lo dice: números, ni nombres ni importes.
do $$
declare v_pend int; v_une int; v_asiento int;
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  select count(*), count(*) filter (where public._conta_recibida_en_cegid(i.id) is not null),
         count(*) filter (where public._conta_recibida_en_cegid(i.id) is null and public.conta_recibida_repetida(i.id) is not null)
    into v_pend, v_une, v_asiento
    from public.supplier_invoice i
   where i.company_id in (select s.company_id from public.conta_alta_sociedad s) and i.status = 'en_revision' and i.discarded_at is null and i.raw_document_url is not null
     and i.invoice_date >= date '2026-01-01' and i.invoice_date < date '2026-10-01';
  raise notice 'ENG1: de enero a septiembre hay % por revisar con documento; % se unen a la suya de Cegid; % más chocan con un asiento y las mira una persona.', v_pend, v_une, v_asiento;
end $$;
