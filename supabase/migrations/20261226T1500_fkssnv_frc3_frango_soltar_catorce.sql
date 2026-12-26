-- supabase/migrations/20261226T1500_fkssnv_frc3_frango_soltar_catorce.sql
--
-- FRC3 · LOS 14 DOCUMENTOS DE FRANGO QUE FALTAN EN CEGID, POR LA CONEXIÓN. Solo Frango (bd73d3ae-…), todos con fecha del 4T de 2026. Ni nombres ni NIF (T11).
--   · 3 abonos de proveedor de octubre (190,41 · 835,19 · 274,26).
--   · 5 anulaciones del 01/10 (1.009,58 · 977,60 · 901,68 · 94,82 · 9,22), en negativo y con el número de la factura que anulan.
--   · 6 facturas con inversión del sujeto pasivo de fuera de la UE (con su I.V.A.: 186,16 · 55,19 · 183,09 · 56,56 · 45,08 · 174,58).
-- Enciende los abonos de proveedor por la conexión, solo en Frango, y suelta los 14 envíos. No manda nada: lo hace la cola, que mira antes en Cegid que no estén
-- ya, corrige el asiento que ERP10 hace mal (FRC2, #1775) y lo vuelve a leer. La primera inversión del sujeto pasivo sale sola; las demás, detrás.
-- SOLO SE APLICA CON LAS FUNCIONES DE FRC2 YA DESPLEGADAS: con las de antes, los abonos entrarían con el asiento mal.
-- PARA, sin tocar nada, si no son los medidos el 26/12 (importe, fecha, estado, y sin haber pedido nunca su alta en Cegid).
--
-- autorizo: 20261226T1500_fkssnv_frc3_frango_soltar_catorce.sql (Julio, 26/12 7:58: «no se pueden quedar pendientes»; 19/12 17:58: los hilos aplican solos).
-- destruye: update en conta_erp10_envio (el estado de esos 14 envíos) y en conta_erp10_salida_empresa (abonos_solos de Frango). Nada en el camino del pedido. Se puede pasar dos veces.
-- Vuelta atrás: supabase/vuelta-atras/20261226T1500_fkssnv_frc3_frango_soltar_catorce.down.sql (los que aún no hayan salido, como estaban; los abonos, apagados).

do $$
declare v_e constant uuid := 'bd73d3ae-2a43-4896-a70a-73f92b62c065'; r record; v_n int;
begin
  if not exists (select 1 from public.company where id = v_e) then raise notice 'FRC3: aquí no está la empresa: nada que hacer.'; return; end if;
  update public.conta_erp10_salida_empresa set abonos_solos = true where company_id = v_e and encendida and not abonos_solos;
  if not exists (select 1 from public.conta_erp10_salida_empresa where company_id = v_e and encendida and abonos_solos) then
    raise exception 'FRC3: la salida a ERP10 de Frango no está encendida. No se toca nada.';
  end if;
  for r in select * from (values
      ('870af8a2-dd7d-4453-984c-bfc2bc801a9e'::uuid, date '2026-10-09', 190.41),
      ('af6ddc22-c96e-44c2-8307-ff30e0dde667'::uuid, date '2026-10-09', 835.19),
      ('b5b5d192-575e-4b5b-96d7-5e3b39686d3c'::uuid, date '2026-10-15', 274.26),
      ('cbd6173a-3882-4f5b-a559-c170332e61fd'::uuid, date '2026-10-01', 1009.58),
      ('762bd4d6-7b46-40fd-acdc-c18db7c2d8c3'::uuid, date '2026-10-01', 977.60),
      ('407168a4-03cf-4ca5-a691-0af0b000a6e0'::uuid, date '2026-10-01', 901.68),
      ('d64f9880-0cc2-48ef-a8b9-c441b1c369a1'::uuid, date '2026-10-01', 94.82),
      ('1b456e18-2e60-4f65-af9a-f7d28360979d'::uuid, date '2026-10-01', 9.22),
      ('b656a7a7-6f16-4495-86af-5253cd293ef0'::uuid, date '2026-10-01', 186.16),
      ('da4fc296-c197-4b30-9aa8-568d03cf8632'::uuid, date '2026-10-01', 55.19),
      ('ac58be32-e6a6-4ab3-bb22-6ef03c03233b'::uuid, date '2026-10-30', 183.09),
      ('b8281d7a-e09d-47d3-b267-4f0faf8bb665'::uuid, date '2026-10-31', 56.56),
      ('15988ace-a906-4a7e-b9f3-67f3dd4e6471'::uuid, date '2026-11-30', 45.08),
      ('c33fa001-d510-4af7-8334-c892c3e13022'::uuid, date '2026-11-30', 174.58)) t(id, dia, debe) loop
    if exists (select 1 from public.conta_erp10_envio v where v.id = r.id and v.company_id = v_e
                 and (v.estado in ('enviando', 'en_erp10') or v.motivo like 'FRC3 · %')) then
      raise notice 'FRC3: el envío de % ya está suelto o ya ha entrado.', r.debe; continue;
    end if;
    update public.conta_erp10_envio v
       set intentos = 1, como = 'sola', cambiado_en = now() - interval '6 minutes', motivo = 'FRC3 · Se vuelve a mirar: ya puede salir por la conexión.'
     where v.id = r.id and v.company_id = v_e and v.clase = 'recibida' and v.estado = 'no_pudo'
       and v.alta_pedida_en is null and v.erp10_documento is null and v.lote_id is null and v.duda is null
       and exists (select 1 from public.journal_entry j where j.id = v.entry_id and j.company_id = v_e and j.status = 'validado' and j.entry_date = r.dia
                     and (select sum(l.debit) from public.journal_line l where l.entry_id = j.id) = r.debe);
    get diagnostics v_n = row_count;
    if v_n <> 1 then raise exception 'FRC3: el envío de % no es el medido el 26/12. No se toca nada.', r.debe; end if;
  end loop;
end $$;
