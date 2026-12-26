-- supabase/migrations/20261226T1310_fkssnv_frc1_frango_soltar_dos.sql
--
-- FRC1 · DOS DOCUMENTOS DE FRANGO DE OCTUBRE QUE YA PUEDEN IR A CEGID POR LA CONEXIÓN. Solo Frango (bd73d3ae-…). Ni nombres ni NIF (T11).
--   · La fianza de 700,51 € (asiento 2/462, 09/10/2026): la 1300 la deja salir como asiento. La cola la coge en su pasada siguiente.
--   · La factura con retención de 848,00 € (asiento 2/440, 01/10/2026): la primera de esta sociedad. La coge la cola a los 45 minutos de esta tanda, para que
--     ya esté desplegada la función que comprueba su asiento al entrar. Si no lo estuviera, la de ahora la vuelve a dejar parada, sin mandarla.
-- No manda nada: solo suelta los dos envíos. La cola mira antes en Cegid que no estén ya; si están, no los repite.
-- PARA, sin tocar nada, si no son los medidos el 26/12 (importe, fecha, estado, y sin haber pedido nunca su alta en Cegid).
--
-- autorizo: 20261226T1310_fkssnv_frc1_frango_soltar_dos.sql (Julio, 26/12 7:58: «no se pueden quedar pendientes»; 19/12 17:58: los hilos aplican solos).
-- destruye: update en conta_erp10_envio (el estado de esos dos envíos). Nada en el camino del pedido. Se puede pasar dos veces.
-- Vuelta atrás: supabase/vuelta-atras/20261226T1310_fkssnv_frc1_frango_soltar_dos.down.sql (los que aún no hayan salido, como estaban).

do $$
declare v_e constant uuid := 'bd73d3ae-2a43-4896-a70a-73f92b62c065'; r record; v_n int;
begin
  if not exists (select 1 from public.company where id = v_e) then raise notice 'FRC1 · 1310: aquí no está la empresa: nada que hacer.'; return; end if;
  for r in select * from (values
      ('01b03ecb-bdcc-40cd-b889-c5ba5e6f8e7a'::uuid, 'asiento',  date '2026-10-09', 700.51, interval '-6 minutes'),
      ('50ae030c-a8a5-46b7-bfbd-9b5876b8733a'::uuid, 'recibida', date '2026-10-01', 968.00, interval '45 minutes')) t(id, clase, dia, debe, cuando) loop
    if exists (select 1 from public.conta_erp10_envio v where v.id = r.id and v.company_id = v_e
                 and (v.estado in ('enviando', 'en_erp10') or v.motivo like 'FRC1 · %')) then
      raise notice 'FRC1 · 1310: el envío de % ya está suelto o ya ha entrado.', r.debe; continue;
    end if;
    update public.conta_erp10_envio v
       set intentos = 1, como = 'sola', cambiado_en = now() + r.cuando,
           motivo = 'FRC1 · Se vuelve a mirar: ya puede salir por la conexión.'
     where v.id = r.id and v.company_id = v_e and v.clase = r.clase and v.estado = 'no_pudo'
       and v.alta_pedida_en is null and v.erp10_documento is null and v.lote_id is null and v.duda is null
       and exists (select 1 from public.journal_entry j where j.id = v.entry_id and j.company_id = v_e and j.status = 'validado' and j.entry_date = r.dia
                     and (select sum(l.debit) from public.journal_line l where l.entry_id = j.id) = r.debe);
    get diagnostics v_n = row_count;
    if v_n <> 1 then raise exception 'FRC1 · 1310: el envío de % no es el medido el 26/12. No se toca nada.', r.debe; end if;
  end loop;
end $$;
