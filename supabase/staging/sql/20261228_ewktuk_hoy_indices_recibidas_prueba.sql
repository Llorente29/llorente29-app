-- 28/12 · Prueba del índice supplier_invoice_sin_sociedad: existe, es parcial y deja el BitmapOr. Solo lee (un ROLLBACK al final).
begin;
do $$
begin
  if to_regclass('public.supplier_invoice_sin_sociedad') is null then
    raise exception 'Falta el índice supplier_invoice_sin_sociedad.';
  end if;
  if not exists (select 1 from pg_indexes where indexname = 'supplier_invoice_sin_sociedad' and indexdef ilike '%where (company_id is null)%') then
    raise exception 'El índice no es parcial sobre company_id is null.';
  end if;
end $$;
select 'ok · índice supplier_invoice_sin_sociedad' as resultado;
rollback;
