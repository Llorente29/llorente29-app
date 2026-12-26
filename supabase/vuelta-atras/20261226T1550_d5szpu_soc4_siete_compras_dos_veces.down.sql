-- supabase/vuelta-atras/20261226T1550_d5szpu_soc4_siete_compras_dos_veces.down.sql
-- SOC4 · Fuera las siete facturas que añadió la 20261226T1550 (por su id), con sus tipos de I.V.A. Sus asientos no se tocan. Si alguna ya tiene un pago o está en una remesa, para.
do $$
begin
  if exists (select 1 from public.supplier_invoice_payment p where p.invoice_id::text like '50c40000-0000-4000-8000-00000000030_') then raise exception 'SOC4: alguna de las siete ya tiene un pago: no se quita.'; end if;
  if exists (select 1 from public.conta_pago_remesa_linea r where to_jsonb(r)::text like '%50c40000-0000-4000-8000-00000000030_%') then raise exception 'SOC4: alguna de las siete está en una remesa: no se quita.'; end if;
end $$;
delete from public.supplier_invoice_tax where supplier_invoice_id::text like '50c40000-0000-4000-8000-00000000030_';
delete from public.supplier_invoice where id::text like '50c40000-0000-4000-8000-00000000030_' and source = 'traida';
