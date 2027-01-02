-- supabase/migrations/20270102T0800_x04hbn_anny_deuda_cerrada.sql
--
-- CLI30 · La deuda de Anny de antes de noviembre ya se cerró con Julio el 16/12 y se cargó en «deuda anterior» (DA1c). Lo que no está ahí no es
-- deuda: se apunta como «no se debe» para que deje de salir en «Antes de noviembre, sin confirmar». Julio (2/01): «ya se definió la deuda real».
-- Solo marcas: ningún recibo, aviso ni cobro cambia. De QBO no se toca nada. Nada en el camino del pedido. Se puede pasar dos veces.
-- Vuelta atrás: supabase/vuelta-atras/20270102T0800_x04hbn_anny_deuda_cerrada.down.sql

insert into public.conta_gc_cobro_no_debido (company_id, gc_id, account_id, fecha, motivo, quien_name)
select d.empresa_id, d.gc_id, d.cuenta_id, date '2026-12-16', 'Anny: deuda anterior cerrada el 16/12; esto no entró en ella.', 'Julio (16/12/2026)'
  from public.conta_consulta_cargo_devuelto d
 where d.cuenta_id = 'f4e8032d-510a-4e57-914c-4b67732d8655' and d.empresa_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644'
   and d.fecha < date '2026-11-01' and d.otra_via is null and not d.cobrado_despues
   and not exists (select 1 from public.conta_banco_cobro_recibo r where r.company_id = d.empresa_id and r.gc_id = d.gc_id)
   and not exists (select 1 from public.conta_deuda_anterior x where x.company_id = d.empresa_id
                     and x.party_id = case when array_length(d.clientes, 1) = 1 then d.clientes[1] end and x.quitada_at is null)
on conflict do nothing;
