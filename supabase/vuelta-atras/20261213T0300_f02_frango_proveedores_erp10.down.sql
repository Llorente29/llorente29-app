-- supabase/vuelta-atras/20261213T0300_f02_frango_proveedores_erp10.down.sql
--
-- F02 · Vuelta atrás de la 0300: fuera las cuentas de gasto de los proveedores de FRANGO (antes no tenía ninguna), las
-- subcuentas traídas de ERP10 que sigan sin apuntes (con sus enlaces y su historial) y los proveedores nuevos que no use
-- nadie más; y Avícola y Glovo, otra vez a la 40000001 y la 41000033 (del respaldo del lote de la F02).

do $$
declare v_company constant uuid := 'bd73d3ae-2a43-4896-a70a-73f92b62c065'; v_lote uuid; v_cambios jsonb;
begin
  if not exists (select 1 from public.company where id = v_company) then raise notice 'F02 (vuelta atrás): FRANGO no está.'; return; end if;
  delete from public.company_account_link where company_id = v_company and entity = 'supplier' and role = 'gasto';
  delete from public.company_account_link k using public.company_account a
   where k.company_account_id = a.id and a.company_id = v_company and a.created_by_name = 'ERP10 (tanda F02)'
     and not exists (select 1 from public.journal_line l where l.company_account_id = a.id);
  delete from public.company_account_log where company_id = v_company and que = 'importado' and done_by_name = 'Julio Colon (tanda F02)';
  delete from public.company_account a where a.company_id = v_company and a.created_by_name = 'ERP10 (tanda F02)'
     and not exists (select 1 from public.journal_line l where l.company_account_id = a.id);
  delete from public.supplier s where s.created_by_name = 'ERP10 (tanda F02)'
     and not exists (select 1 from public.company_account_link k where k.entity = 'supplier' and k.entity_id = s.id::text)
     and not exists (select 1 from public.supplier_invoice i where i.supplier_id = s.id);
  select lote into v_lote from public.conta_subcuenta_renumerada where company_id = v_company and quien = 'Julio Colon (tanda F02)' order by at desc limit 1;
  if v_lote is not null then
    select jsonb_agg(jsonb_build_object('de', s.a, 'a', s.de, 'nombre', s.fila_antes->>'name')) into v_cambios
      from public.conta_subcuenta_renumerada s where s.lote = v_lote;
    perform public._conta_subcuentas_renumerar(v_company, v_cambios, 'Vuelta atrás de la F02.', 'Vuelta atrás F02');
    delete from public.conta_subcuenta_renumerada where company_id = v_company and (lote = v_lote or quien = 'Vuelta atrás F02');
    delete from public.company_account_log where company_id = v_company and que = 'subcuenta_renumerada' and done_by_name in ('Julio Colon (tanda F02)', 'Vuelta atrás F02');
  end if;
end $$;
