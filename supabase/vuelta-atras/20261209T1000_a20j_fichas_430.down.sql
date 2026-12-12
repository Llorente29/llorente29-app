-- supabase/vuelta-atras/20261209T1000_a20j_fichas_430.down.sql
--
-- Vuelta atrás de la 1000 (A20j): los enlaces de 430, las filas de cobro del 220 y del 1013 y sus fichas fiscales, EXACTAMENTE
-- como estaban (de conta_respaldo_a20j); fuera los «Atar» y los cambios de datos apuntados. Si ya hay facturas de noviembre
-- emitidas de alguno de los 8, PARA. Sin la empresa de QBO o sin respaldo, no hace nada.

do $vuelta$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_quien constant text := 'Julio Gª Colón (03/12, A20j)';
  x record; v_lote uuid; l public.company_account_link; c public.conta_cobro_cliente; f public.customer_fiscal;
begin
  if not exists (select 1 from public.company where id = v_e) then return; end if;
  if to_regclass('public.conta_respaldo_a20j') is null or not exists (select 1 from public.conta_respaldo_a20j) then
    raise notice 'A20j · 1000 vuelta atrás: nada que deshacer.'; return;
  end if;
  if exists (select 1 from public.conta_factura_sumied_emitida e join public.customer_invoice i on i.id = e.invoice_id
              where e.company_id = v_e and e.mes = '2026-11'
                and i.party_id::text in (select fila from public.conta_respaldo_a20j where tabla in ('conta_cobro_cliente', 'customer_fiscal')
                                         union select antes->>'entity_id' from public.conta_respaldo_a20j where tabla = 'company_account_link')) then
    raise exception 'A20j · 1000 vuelta atrás: ya hay facturas de noviembre emitidas de estos clientes: PARA.';
  end if;
  select fila::uuid into v_lote from public.conta_respaldo_a20j where tabla = 'lote';
  for x in select * from public.conta_respaldo_a20j where tabla = 'company_account_link' loop
    l := jsonb_populate_record(null::public.company_account_link, x.antes);
    update public.company_account_link set entity_id = l.entity_id where id = l.id;
  end loop;
  for x in select * from public.conta_respaldo_a20j where tabla = 'conta_cobro_cliente' loop
    c := jsonb_populate_record(null::public.conta_cobro_cliente, x.antes);
    update public.conta_cobro_cliente set party_id = c.party_id, updated_at = c.updated_at, updated_by_name = c.updated_by_name
     where company_id = v_e and codigo_cliente = c.codigo_cliente;
  end loop;
  for x in select * from public.conta_respaldo_a20j where tabla = 'customer_fiscal' loop
    f := jsonb_populate_record(null::public.customer_fiscal, x.antes);
    update public.customer_fiscal set legal_name = f.legal_name, fiscal_street = f.fiscal_street, fiscal_postal_code = f.fiscal_postal_code,
           fiscal_city = f.fiscal_city, fiscal_province = f.fiscal_province, ciudad_confirmada_at = f.ciudad_confirmada_at, ciudad_confirmada_por = f.ciudad_confirmada_por
     where party_id = f.party_id;
  end loop;
  delete from public.conta_cegid_atado where company_id = v_e and quien = v_quien;
  delete from public.conta_cliente_dato_cambio where lote = v_lote;
  delete from public.conta_respaldo_a20j;
  raise notice 'A20j · 1000 vuelta atrás: los 8 clientes, como estaban.';
end $vuelta$;
-- La tabla de respaldo la creó la tanda: fuera, para que todo quede como estaba.
drop table if exists public.conta_respaldo_a20j;
