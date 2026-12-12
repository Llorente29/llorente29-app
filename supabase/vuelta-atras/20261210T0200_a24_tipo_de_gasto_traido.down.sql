-- supabase/vuelta-atras/20261210T0200_a24_tipo_de_gasto_traido.down.sql
-- A24 · vuelta atrás de la 0200 (va DESPUÉS de la de la 0210). El disparador de import_run, las tres funciones y las dos
-- tablas, fuera. Antes, lo que el disparador hubiera puesto al dar por buena alguna carga entre medias, como la 0210:
-- solo lo suyo y solo si sigue como lo dejó.
drop trigger if exists a24_gasto_traido_al_dar_por_buena on public.import_run;
do $$
begin
  if to_regclass('public.conta_gasto_traido') is null then return; end if;
  delete from public.company_account_link k
   using public.conta_gasto_traido g
   where k.id = g.link_id and k.role = 'gasto' and k.company_account_id = g.company_account_id;
  update public.supplier s set expense_category_id = null
    from public.conta_gasto_traido g
   where g.expense_category_id is not null and s.id = g.supplier_id and s.expense_category_id = g.expense_category_id;
  delete from public.company_account_log l
   where l.que = 'enlace_cambiado' and l.source = 'migrated' and l.despues->>'de' = 'a24_lo_traido';
end $$;
drop function if exists public._conta_gasto_traido_al_dar_por_buena();
drop function if exists public._conta_gasto_traido_poner(uuid, uuid, text);
drop function if exists public._conta_gasto_traido_de(uuid);
drop table if exists public.conta_gasto_traido_vez;
drop table if exists public.conta_gasto_traido;
