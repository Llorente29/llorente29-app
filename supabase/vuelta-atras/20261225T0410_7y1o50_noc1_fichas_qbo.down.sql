-- supabase/vuelta-atras/20261225T0410_7y1o50_noc1_fichas_qbo.down.sql
--
-- NOC1 · Las fichas y las lecturas de QBO, como estaban. Lo creado se quita si nadie lo ha usado. ANTES que la vuelta atrás de la 0400.
do $$
declare b record;
begin
  if to_regclass('public.conta_respaldo_7y1o50_noc1') is null then return; end if;
  for b in select * from public.conta_respaldo_7y1o50_noc1 where antes is not null loop
    if b.tabla = 'supplier_invoice' then
      update public.supplier_invoice set reading = b.antes -> 'reading', supplier_id = (b.antes ->> 'supplier_id')::uuid, updated_at = now() where id = b.id and journal_entry_id is null;
    elsif b.tabla = 'company_account_link' then
      update public.company_account_link set entity_id = b.antes ->> 'entity_id' where id = b.id;
    elsif b.antes ? 'legal_name' then
      update public.supplier set legal_name = b.antes ->> 'legal_name', updated_at = now() where id = b.id;
    else
      update public.supplier set fiscal_street = b.antes ->> 'fiscal_street', fiscal_postal_code = b.antes ->> 'fiscal_postal_code', fiscal_city = b.antes ->> 'fiscal_city',
             fiscal_province = b.antes ->> 'fiscal_province', updated_at = now() where id = b.id;
    end if;
  end loop;
  -- Lo creado: los enlaces, y la subcuenta que no tenga ni un apunte.
  delete from public.company_account_link k using public.conta_respaldo_7y1o50_noc1 z
   where z.tabla = 'company_account_link' and z.antes is null and k.id = z.id
     and not exists (select 1 from public.journal_line l join public.conta_respaldo_7y1o50_noc1 c on c.tabla = 'company_account' and c.id = l.company_account_id where l.company_account_id = k.company_account_id);
  delete from public.company_account a using public.conta_respaldo_7y1o50_noc1 z
   where z.tabla = 'company_account' and a.id = z.id and not exists (select 1 from public.journal_line l where l.company_account_id = a.id);
end $$;
drop table if exists public.conta_respaldo_7y1o50_noc1;
