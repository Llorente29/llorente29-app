-- supabase/vuelta-atras/20261225T2240_3870ds_frango_soltar_28.down.sql
-- Los que la salida todavía no ha vuelto a coger se quedan otra vez en duda. Los que ya han entrado en ERP10 se quedan como están.
do $$
declare v_n int;
begin
  update public.conta_erp10_envio v
     set estado = 'duda', cambiado_en = now(), motivo = 'Ya está en ERP10 (asiento ' || (v.duda ->> 'documento') || ').'
   where v.company_id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065' and v.estado = 'no_pudo' and v.alta_pedida_en is null and v.duda is not null
     and v.motivo = 'Se vuelve a mirar: el de la otra gestoría se ha quitado de ERP10.';
  get diagnostics v_n = row_count;
  raise notice 'Frango · vuelta atrás de la 2240: % en duda otra vez.', v_n;
end $$;
