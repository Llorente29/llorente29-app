-- supabase/migrations/20261230T0931_8ojc8e_qbo_soltar_la_primera.sql
--
-- QBO · LA PRIMERA INTRACOMUNITARIA POR LA CONEXIÓN (30/12). Suelta UN envío a ERP10, el de la compra 2/51 (281,04 €), que Sumied paraba con «es intracomunitaria, y por
-- aquí todavía no sale». Desde ESP9 sale. No manda nada: lo hace la cola, que antes de escribir mira en ERP10 si la factura ya está. Las otras seis paradas, en la 0932,
-- cuando esta se haya leído en ERP10. Solo QBO (58e574ec-…). Si el envío ya no está parado, se deja como esté. PARA si no es la medida el 30/12. Se puede pasar dos veces.
--
-- autorizo: 20261230T0931_8ojc8e_qbo_soltar_la_primera.sql (Julio, 30/12 7:57: «que pase a cegid por la api»; 19/12 17:58: los hilos aplican solos).
-- destruye: update en conta_erp10_envio (el estado de ese envío). Nada en el camino del pedido. Nada se envía a clientes.
-- Vuelta atrás: supabase/vuelta-atras/20261230T0931_8ojc8e_qbo_soltar_la_primera.down.sql (si la cola aún no lo ha cogido, parado como estaba).

do $$
declare v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; v_n int;
begin
  if not exists (select 1 from public.company where id = v_e) then raise notice 'QBO: aquí no está la empresa: nada que hacer.'; return; end if;
  if not exists (select 1 from public.conta_erp10_envio v
                   join public.journal_entry j on j.id = v.entry_id and j.company_id = v_e and j.status = 'validado' and j.voided_at is null and j.series = 2 and j.number = 51
                   join public.supplier_invoice i on i.journal_entry_id = j.id and i.company_id = v_e
                  where v.id = 'ebf4eac2-2a02-466f-a33b-559672fc83c8' and v.company_id = v_e and v.clase = 'recibida' and i.grand_total = 281.04) then
    raise exception 'QBO: la 2/51 no es la medida el 30/12. No se toca nada.' using errcode = 'P0001';
  end if;
  update public.conta_erp10_envio
     set intentos = 1, como = 'sola', cambiado_en = now() - interval '6 minutes', motivo = 'Ya sale por la conexión (ESP9). Espera su turno.'
   where id = 'ebf4eac2-2a02-466f-a33b-559672fc83c8' and estado = 'no_pudo' and como = 'excel' and erp10_documento is null and alta_pedida_en is null and lote_id is null and duda is null;
  get diagnostics v_n = row_count;
  raise notice 'QBO: % envío suelto.', v_n;
end $$;
