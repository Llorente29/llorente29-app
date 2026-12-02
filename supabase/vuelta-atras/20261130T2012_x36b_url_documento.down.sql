-- X36b · vuelta atrás de 20261130T2012: servir y retirar desde su respaldo (los del B01r26), y fuera la función de las
-- llaves, la columna del registro de accesos y la tabla de las llaves de ERP10. Si ya hay llaves de ERP10, para: hay
-- PDF enlazados desde ERP10 que dejarían de verse, y eso se decide antes.
select public._restaurar_funcion('public.conta_pdf_servir(text,text)', '20261130T2012_x36b_url_documento');
select public._restaurar_funcion('public.conta_pdf_retirar(uuid,uuid,text)', '20261130T2012_x36b_url_documento');
drop function if exists public.conta_erp10_pdf_enlaces(uuid, uuid[]);
do $$ begin
  if to_regclass('public.conta_erp10_pdf_llave') is not null and exists (select 1 from public.conta_erp10_pdf_llave) then
    raise exception 'X36b · vuelta atrás: ya hay llaves de PDF de ERP10. No se borran: ERP10 dejaría de ver esos PDF. Míralo antes.';
  end if;
end $$;
drop index if exists public.conta_pdf_acceso_erp10_idx;
alter table public.conta_pdf_acceso drop column if exists erp10_llave_id;
drop table if exists public.conta_erp10_pdf_llave;
