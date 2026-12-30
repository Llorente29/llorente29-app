-- supabase/migrations/20261230T1840_nqf35m_gasto_comun_del_despacho.sql
--
-- LA 2026/1/2746 (537,60 €, código 1044), lo que le quedaba después de la 1820: la empresa reparte sus gastos por local y la ficha del despacho como proveedor no decía cuál. Es la
-- gestoría, común a todos: así están, sin local, sus otras de 2026. Ese proveedor solo factura a esa empresa. La apunta sola el proceso de siempre; ensayado en rollback el 30/12.
--
-- cambia: una fila de supplier (default_common) · prueba: supabase/staging/sql/20261230_nqf35m_cuatro_del_despacho_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20261230T1840_nqf35m_gasto_comun_del_despacho.down.sql
do $$
declare n int;
begin
  -- En una base sin esa ficha (staging) no hay nada que hacer.
  if not exists (select 1 from public.supplier where id = '16a82fdd-1e97-4dc9-98ca-c0407aa1b42b') then return; end if;
  if exists (select 1 from public.supplier_invoice v where v.supplier_id = '16a82fdd-1e97-4dc9-98ca-c0407aa1b42b' and v.company_id is distinct from '658728c0-fcd7-46ef-a860-d4e5e6eb21d9') then
    raise exception 'Ese proveedor factura a otra empresa: no se cambia su ficha.' using errcode = 'P0001'; end if;
  update public.supplier set default_common = true where id = '16a82fdd-1e97-4dc9-98ca-c0407aa1b42b' and account_id = '51ad1792-6629-4ef7-833a-b57b09a86710' and default_location_id is null;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'La ficha del despacho como proveedor del 1044 no está como se midió.' using errcode = 'P0001'; end if;
end $$;
