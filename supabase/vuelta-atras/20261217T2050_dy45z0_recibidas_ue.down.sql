-- supabase/vuelta-atras/20261217T2050_dy45z0_recibidas_ue.down.sql
--
-- UE1 · La vuelta atrás: quita los dos disparadores y sus funciones; devuelve a cada recibida puesta lo que decía el papel
-- (cabecera, NIF del emisor y su IVA por tipo) y le quita el tipo de operación, salvo a las que ya se guardaron en los
-- libros (esas se quedan como están: ya cuentan en el 303); y devuelve a cada proveedor tocado su país y su tipo de NIF.
-- Probada en local con la prueba de la 2050: la vuelta atrás y otra vez la 2050, con la prueba en verde después.

drop trigger if exists conta_recibida_ue on public.supplier_invoice;
drop trigger if exists conta_proveedor_ue on public.supplier;

do $$
declare x record;
begin
  if to_regclass('public.conta_recibida_ue') is not null then
    for x in
      select r.* from public.conta_recibida_ue r
       where not exists (select 1 from public.conta_estimacion_grupo g where g.documento = 'recibida' and g.documento_id = r.invoice_id)
    loop
      delete from public.supplier_invoice_tax where supplier_invoice_id = x.invoice_id;
      insert into public.supplier_invoice_tax (account_id, supplier_invoice_id, tax_rate_id, vat_pct, base, vat_amount, surcharge_pct, surcharge_amount, import_position)
      select x.account_id, x.invoice_id, nullif(i->>'tax_rate_id', '')::uuid, (i->>'vat_pct')::numeric, (i->>'base')::numeric, (i->>'vat_amount')::numeric,
             (i->>'surcharge_pct')::numeric, (i->>'surcharge_amount')::numeric, (i->>'import_position')::int
        from jsonb_array_elements(x.impuestos_antes) i;
      update public.supplier_invoice
         set vat_operation = null, tax_base_total = x.base_antes, tax_total = x.cuota_antes, issuer_tax_id = x.issuer_tax_id_antes, updated_at = now()
       where id = x.invoice_id and vat_operation = 'intra_servicios';
    end loop;
  end if;
  if to_regclass('public.conta_proveedor_ue_puesto') is not null then
    update public.supplier s set country_code = coalesce(p.country_code_antes, s.country_code), tax_id_type = p.tax_id_type_antes
      from public.conta_proveedor_ue_puesto p
     where p.supplier_id = s.id and p.account_id = s.account_id;
  end if;
end $$;

drop function if exists public.tg_conta_recibida_ue();
drop function if exists public._conta_recibida_ue(uuid);
drop function if exists public.tg_conta_proveedor_ue();
drop table if exists public.conta_recibida_ue;
drop table if exists public.conta_proveedor_ue_puesto;
drop function if exists public._conta_pais_ue_del_nif(text);
