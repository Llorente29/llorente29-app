-- supabase/migrations/20261226T0830_c47bxi_ren25_tarea_guia_al_dia.sql
--
-- REN25 · La tarea «Guía de Renta» cuenta el recorrido nuevo: qué cambia al poner el certificado del despacho y qué se hace mientras tanto.
-- Cambia el final de su detalle y tres pasos, solo si siguen como se crearon: lo que alguien haya escrito encima se respeta. No marca ni desmarca nada.
-- La copia de Bitrix24 lo lleva sola. Donde no está la tarea (staging, local), no hace nada. Pasarla dos veces no cambia nada más.
-- autorizo: 20261226T0830_c47bxi_ren25_tarea_guia_al_dia.sql (Julio, 26/12 08:23: «ok actualiza crm sumied»).
-- cambia: el detalle y tres pasos de una tarea del despacho · prueba: supabase/staging/sql/20261226_ren25_tarea_guia_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20261226T0830_c47bxi_ren25_tarea_guia_al_dia.down.sql

do $$
declare t constant uuid := '5e18a000-0000-4000-8000-000000000018'; v_n integer;
begin
  if not exists (select 1 from public.conta_crm_tarea where id = t) then raise notice 'REN25 · aquí no está la tarea de la guía: no se cambia nada.'; return; end if;
  update public.conta_crm_tarea set detalle = replace(detalle,
'Lo que Sumied no hace:
- No presenta la renta en Hacienda. Se presenta en Renta WEB y en Sumied se apunta.
- No trae los datos fiscales de Hacienda. Hay que contrastarlos allí.
- No cobra desde el enlace del cliente. Solo enseña el precio para que lo apruebe.
- No manda nada solo. El enlace lo envía una persona y los recordatorios están apagados.',
'Lo que Sumied no hace:
- Todavía no se conecta con Hacienda. Hasta poner el certificado del despacho, los datos fiscales se miran en su web y la renta se presenta en Renta WEB.
- Con el certificado puesto, no presentará nada sin que lo apruebe el cliente y sin que una persona del despacho pulse el botón.
- No escribe todos los casos: si una renta lleva algo que el fichero no recoge, la lista lo dice y esa se presenta en Renta WEB.
- No cobra desde el enlace del cliente. Solo enseña el precio para que lo apruebe.
- No manda nada solo. El enlace lo envía una persona y los recordatorios están apagados.') where id = t;
  update public.conta_crm_tarea_punto p set texto = n.nuevo, donde_texto = n.donde, donde_ruta = n.ruta
    from (values
    (4, 'Traer los PDF de las rentas de 2025 y preparar las pre-rentas (Renta › Declaraciones, botones de arriba)', 'Traer los PDF de las rentas de 2025 y preparar las pre-rentas. Con el certificado puesto, traen también los datos de Hacienda (Renta › Declaraciones, botones de arriba)', 'Renta › Declaraciones', '/conta/renta/declaraciones'),
    (7, 'Contrastar el resultado con Renta WEB y con los datos fiscales de Hacienda', 'Aclarar lo que la pre-renta diga que falta: sin el certificado, contrastarlo con los datos fiscales de Hacienda (panel de la renta › Pre-renta)', 'Panel de la renta › Pre-renta', '/conta/renta/declaraciones'),
    (9, 'Presentarla en Renta WEB y apuntar en Sumied el día, el resultado y el justificante (panel de la renta › Presentada)', 'Presentar las aprobadas: con el certificado, todas de una vez desde Renta › Declaraciones; sin él, en Renta WEB, y apuntarla en su panel como «Presentada»', 'Renta › Declaraciones', '/conta/renta/declaraciones')) n(orden, viejo, nuevo, donde, ruta)
   where p.tarea_id = t and p.orden = n.orden and p.texto = n.viejo;
  get diagnostics v_n = row_count;
  raise notice 'REN25 · pasos cambiados: %.', v_n;
end $$;
