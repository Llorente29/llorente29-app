-- supabase/vuelta-atras/20261223T1400_ms37h7_cobros_en_duda_que_son_nuestros.down.sql
--
-- La vuelta atrás de la 20261223T1400: los que la salida todavía no ha vuelto a coger vuelven a la duda, con su texto. Los que ya han entrado en ERP10
-- (o los que se están mirando) se quedan como están: lo escrito en ERP10 no se deshace desde aquí.
do $$
declare v_n int;
begin
  update public.conta_erp10_envio e
     set estado = 'duda', cambiado_en = now(),
         motivo = 'Ya está en ERP10 (asiento ' || (e.duda->>'documento') || ')' ||
                  case when (e.duda->>'cuantos')::int > 1 then ' y ' || ((e.duda->>'cuantos')::int - 1) || ' más que encajan' else '' end || '.'
   where e.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and e.estado = 'no_pudo' and e.duda is not null and e.decision is null
     and e.motivo = 'Se vuelve a mirar: lo que se le parecía es de otro cobro de Sumied.';
  get diagnostics v_n = row_count;
  raise notice 'QBO · vuelta atrás de la 1400: % envíos vuelven a la duda.', v_n;
end $$;
