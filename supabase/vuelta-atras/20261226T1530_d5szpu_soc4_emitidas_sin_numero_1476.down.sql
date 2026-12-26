-- supabase/vuelta-atras/20261226T1530_d5szpu_soc4_emitidas_sin_numero_1476.down.sql
-- SOC4 · Fuera las cinco emitidas que añadió la 20261226T1530 (por su id). Sus asientos y su I.V.A. no se tocan. Si alguna ya tiene un cobro, para.
do $$
begin
  if exists (select 1 from public.customer_invoice_payment p where p.invoice_id::text like '50c40000-0000-4000-8000-00000000020_') then raise exception 'SOC4: alguna de las cinco ya tiene un cobro: no se quita.'; end if;
end $$;
alter table public.customer_invoice disable trigger trg_customer_invoice_inalterable;
delete from public.customer_invoice where company_id = 'e32eebba-66dd-436d-b4d5-7f7f7b33f914' and id::text like '50c40000-0000-4000-8000-00000000020_';
alter table public.customer_invoice enable trigger trg_customer_invoice_inalterable;
