-- supabase/vuelta-atras/20261210T0210_a24_tipo_de_gasto_traido_datos.down.sql
-- A24 · vuelta atrás de la 0210: lo que puso la tanda («A24 · de lo traído»), fuera. Solo lo suyo, y solo si sigue como lo
-- dejó: la «Subcuenta de gasto» que puso (si nadie la ha cambiado), el tipo de gasto que puso (si nadie lo ha cambiado),
-- sus líneas del historial del plan y sus filas de conta_gasto_traido y conta_gasto_traido_vez.
do $$
begin
  if to_regclass('public.conta_gasto_traido') is null then return; end if;
  delete from public.company_account_link k
   using public.conta_gasto_traido g
   where g.quien = 'A24 · de lo traído' and k.id = g.link_id and k.role = 'gasto' and k.company_account_id = g.company_account_id;
  update public.supplier s set expense_category_id = null
    from public.conta_gasto_traido g
   where g.quien = 'A24 · de lo traído' and g.expense_category_id is not null and s.id = g.supplier_id
     and s.expense_category_id = g.expense_category_id;
  delete from public.company_account_log
   where que = 'enlace_cambiado' and source = 'migrated' and done_by_name = 'A24 · de lo traído' and despues->>'de' = 'a24_lo_traido';
  delete from public.conta_gasto_traido where quien = 'A24 · de lo traído';
  delete from public.conta_gasto_traido_vez where quien = 'A24 · de lo traído';
end $$;
