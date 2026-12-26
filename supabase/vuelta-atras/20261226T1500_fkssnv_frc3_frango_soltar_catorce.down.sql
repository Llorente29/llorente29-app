-- Vuelta atrás de la 1500 (FRC3): los que la cola todavía no ha cogido vuelven a estar parados, como estaban, y los abonos de Frango, apagados. Los que ya han
-- entrado en ERP10 se quedan (por la conexión no se borra).
update public.conta_erp10_envio v
   set intentos = case when x.isp then 3 else 1 end, como = case when x.isp then 'sola' else 'excel' end, cambiado_en = now(),
       motivo = case when x.isp
         then 'Es de inversión del sujeto pasivo y es de las primeras de esta sociedad: no sale sola. Sácala con «Salida a ERP10» (la primera, sola), compruébala en el paso 3 y después saca las demás con el botón; las siguientes ya saldrán solas.'
         else 'Es un abono (total negativo o cero), y por aquí no está medido. Sácalo con el Excel.' end
  from (values
    ('870af8a2-dd7d-4453-984c-bfc2bc801a9e'::uuid, false),
    ('af6ddc22-c96e-44c2-8307-ff30e0dde667'::uuid, false),
    ('b5b5d192-575e-4b5b-96d7-5e3b39686d3c'::uuid, false),
    ('cbd6173a-3882-4f5b-a559-c170332e61fd'::uuid, false),
    ('762bd4d6-7b46-40fd-acdc-c18db7c2d8c3'::uuid, false),
    ('407168a4-03cf-4ca5-a691-0af0b000a6e0'::uuid, false),
    ('d64f9880-0cc2-48ef-a8b9-c441b1c369a1'::uuid, false),
    ('1b456e18-2e60-4f65-af9a-f7d28360979d'::uuid, false),
    ('b656a7a7-6f16-4495-86af-5253cd293ef0'::uuid, true),
    ('da4fc296-c197-4b30-9aa8-568d03cf8632'::uuid, true),
    ('ac58be32-e6a6-4ab3-bb22-6ef03c03233b'::uuid, true),
    ('b8281d7a-e09d-47d3-b267-4f0faf8bb665'::uuid, true),
    ('15988ace-a906-4a7e-b9f3-67f3dd4e6471'::uuid, true),
    ('c33fa001-d510-4af7-8334-c892c3e13022'::uuid, true)) x(id, isp)
 where v.id = x.id and v.company_id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065' and v.estado = 'no_pudo' and v.alta_pedida_en is null
   and v.motivo = 'FRC3 · Se vuelve a mirar: ya puede salir por la conexión.';
update public.conta_erp10_salida_empresa set abonos_solos = false where company_id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065' and abonos_solos;
