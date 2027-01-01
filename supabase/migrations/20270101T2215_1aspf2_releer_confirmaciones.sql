-- supabase/migrations/20270101T2215_1aspf2_releer_confirmaciones.sql
--
-- MSJ1 · Quien acepta un servicio («sí, presentad mis declaraciones») espera un trabajo, y se leía como «gracias y confirmaciones».
-- Corregidas las instrucciones, los «gracias» leídos por la IA antes del cambio se leen otra vez, una sola vez, y los que aún no se han
-- leído esperan a la vez: 25 minutos, lo que tarda en publicarse la función corregida. Mientras, esperan respuesta.
-- Solo toca public.conta_crm_mensaje_grupo, que no ve ninguna pantalla. Ninguna conversación ni mensaje cambia.
-- cambia: public.conta_crm_mensaje_grupo · prueba: supabase/staging/sql/20270101_releer_confirmaciones_prueba.sql
update public.conta_crm_mensaje_grupo
   set grupo = null, por = null, motivo = null, leido_at = null, intentos = 0, proximo_at = now() + interval '25 minutes'
 where grupo is null or (grupo = 'gracias' and por = 'ia' and leido_at < timestamptz '2027-01-01 23:59:00+01');
