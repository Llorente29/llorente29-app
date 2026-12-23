-- EMC2 · vuelta atrás: quita la tabla, si no se ha escrito ninguna en ERP10 (sin ella se podrían escribir otra vez).
do $$ begin
  if exists (select 1 from public.conta_emitida_a_erp10 where estado = 'escrita') then raise exception 'EMC2: ya hay facturas escritas en ERP10; no se quita.'; end if;
end $$;
drop table public.conta_emitida_a_erp10;
