-- supabase/vuelta-atras/20261225T2130_wloerj_frango_dias_parados_otra_vez.down.sql
--
-- La vuelta atrás de la 20261225T2130: los días que la salida todavía no ha vuelto a coger se quedan otra vez parados para una persona. Los que ya han
-- entrado en ERP10 (o están entrando) se quedan como están: lo escrito en ERP10 no se deshace desde aquí. La clase del cobro se queda en la buena.
do $$
declare v_n int;
begin
  update public.conta_erp10_envio v
     set como = 'excel', cambiado_en = now(), motivo = 'Se paró porque no tiene la cuenta de su cliente. Sácalo desde «Salida a ERP10».'
   where v.company_id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065' and v.estado = 'no_pudo' and v.alta_pedida_en is null
     and v.motivo = 'Se vuelve a intentar: sus clientes ya tienen su cuenta.';
  get diagnostics v_n = row_count;
  raise notice 'Frango · vuelta atrás de la 2130: % días parados otra vez.', v_n;
end $$;
