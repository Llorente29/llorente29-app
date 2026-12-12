-- Vuelta atrás de 20261211T1110_b_tarjetas_y_anny_agregador.sql: bank_agregador_apuntar, la de antes (desde su
-- respaldo); la conexión de Anny, fuera; la tarjeta de QBO y su enlace a la 57200001, fuera si no tienen nada
-- (si la noche ya ha traído movimientos o extractos a la tarjeta, se queda y se dice); y la columna card_last4, fuera.
select public._restaurar_funcion('public.bank_agregador_apuntar(uuid,text,text,text,text,timestamptz,text,text,text,numeric,date,integer,integer,date,date)', '20261211T1110_b_tarjetas_y_anny_agregador');
delete from public.bank_aggregator_connection
 where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and provider = 'open-banking-io';
do $$
begin
  if exists (select 1 from public.bank_movement where treasury_account_id = 'd3d695e6-4fec-4ccf-a39a-92074c80ac23')
     or exists (select 1 from public.bank_statement where treasury_account_id = 'd3d695e6-4fec-4ccf-a39a-92074c80ac23') then
    raise notice 'B·Tarjetas · vuelta atrás: la tarjeta de QBO ya tiene movimientos o extractos: se queda (y su enlace).';
  else
    delete from public.bank_aggregator_link where treasury_account_id = 'd3d695e6-4fec-4ccf-a39a-92074c80ac23';
    delete from public.company_account_link where entity = 'bank_account' and entity_id = 'd3d695e6-4fec-4ccf-a39a-92074c80ac23';
    delete from public.treasury_account where id = 'd3d695e6-4fec-4ccf-a39a-92074c80ac23';
  end if;
end $$;
alter table public.treasury_account drop column if exists card_last4;
