-- Medida que se quita después. SOLO LEE. Solo recuentos (T11).
-- quieta: es una medida de un momento, no una comprobación.
with g as materialized (select public._conta_drive_gasto(c.account_id) j from public.conta_drive_conexion c where c.activa limit 1),
f as materialized (select f.*, b.read_failure rf, b.read_failure_cause rc, k.automatica au from public.conta_drive_fichero f join public.conta_drive_carpeta k on k.id = f.carpeta_id left join public.document_inbox b on b.id = f.inbox_id)
select to_char(x.n, 'FM000') clave, x.v valor from (values
 (1, (select count(*)::numeric from public.conta_drive_lote)), -- quieta: medida de un momento
 (2, (select count(*)::numeric from public.conta_drive_lote where mandado_at < '2026-12-25 17:00+00')),
 (3, (select count(*)::numeric from f where estado = 'error')),
 (4, (select count(*)::numeric from f where estado = 'error' and au)),
 (5, (select max(intentos_documento)::numeric from f)),
 (6, (select count(*)::numeric from f where intentos_documento > 0)),
 (7, (select count(*)::numeric from f where estado = 'error' and public._conta_drive_agotado(intentos_documento, intentos, rf, rc))),
 (8, (select count(*)::numeric from f where avisado_at is not null)),
 (9, (select count(*)::numeric from public.system_alert_queue where kind like 'conta_drive_%')),
 (10, (select count(*)::numeric from public.system_alert_queue where kind like 'conta_drive_%' and status = 'sent')),
 (11, (select round((j->>'gastado')::numeric * 100) from g)),
 (12, (select (j->>'frenado')::boolean::int::numeric from g)),
 (13, (select count(*)::numeric from public.goods_receipt_ai_session where created_at > '2026-12-25 17:20+00' and split_part(input_files->0->>'path', '/', 2) = 'drive' and status = 'failed')),
 (14, (select count(*)::numeric from public.conta_drive_carpeta where activa and ultima_pasada_at > now() - interval '70 minutes')),
 (15, (select count(*)::numeric from public.conta_drive_carpeta where activa and ultimo_fallo is not null)),
 (16, (select count(*)::numeric from public.aviso_callado where kind = 'conta_drive_sin_leer')),
 (17, (select count(*)::numeric from public.system_alert_queue where created_at > '2026-12-24 23:00+00' and public._aviso_rango(severity, debounce_kind) < 3)),
 (18, (select count(*)::numeric from public.conta_drive_conexion c where c.activa and public.cuenta_puede_salir(c.account_id))),
 (19, (select round(extract(epoch from now() - max(visto_at)) / 60)::numeric from f where intentos_documento >= 3)),
 (20, (select count(*)::numeric from f where estado = 'error' and avisado_at is null and not exists (select 1 from public.conta_drive_conexion c where c.account_id = f.account_id))),
 (21, (select count(*)::numeric from public.aviso_callado where created_at > '2026-12-24 23:00+00')),
 (22, (select count(*)::numeric from public.system_alert_queue where debounce_kind = 'aviso-techo-diario' and created_at > '2026-12-24 23:00+00'))
) x(n, v) order by clave;
