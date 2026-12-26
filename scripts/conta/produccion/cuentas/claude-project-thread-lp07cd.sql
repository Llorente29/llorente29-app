-- scripts/conta/produccion/cuentas/claude-project-thread-lp07cd.sql
--
-- WAPL · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE y solo números. La tanda no cambia ninguna fila. Con corte de fecha.
select clave, valor from (
  select 1 o, 'números de WhatsApp conectados' clave, count(*) valor from public.conta_crm_canal_wa where estado = 'conectado' -- quieta: se conectan a mano
  union all select 2, 'números de WhatsApp de pruebas', count(*) from public.conta_crm_canal_wa where estado = 'prueba' -- quieta: se conectan a mano
  union all select 3, 'números de WhatsApp apagados', count(*) from public.conta_crm_canal_wa where estado = 'apagado' -- quieta: se apagan a mano
  union all select 4, 'conversaciones de WhatsApp de antes del 26/12', count(*) from public.conta_crm_canal_conversacion where canal = 'whatsapp' and creado_at < '2026-12-26T00:00:00+01:00'
  union all select 5, 'de ellas, copiadas de Bitrix24', count(*) from public.conta_crm_canal_conversacion where canal = 'whatsapp' and externo_crm is not null and creado_at < '2026-12-26T00:00:00+01:00'
  union all select 6, 'mensajes de WhatsApp de antes del 26/12', count(*) from public.conta_crm_canal_mensaje m join public.conta_crm_canal_conversacion c on c.id = m.conversacion_id
     where c.canal = 'whatsapp' and m.momento_at < '2026-12-26T00:00:00+01:00'
) x order by o;
