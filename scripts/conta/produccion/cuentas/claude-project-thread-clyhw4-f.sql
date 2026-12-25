-- Medida que se quita después. SOLO LEE. Solo recuentos (T11).
-- quieta: es una medida de un momento, no una comprobación.
with g as materialized (select public._conta_drive_gasto(c.account_id) j from public.conta_drive_conexion c where c.activa limit 1),
f as materialized (select f.*, b.read_failure rf, b.read_failure_cause rc from public.conta_drive_fichero f join public.conta_drive_carpeta k on k.id = f.carpeta_id left join public.document_inbox b on b.id = f.inbox_id)
select x.n::text clave, x.v valor from (values
 (1, (select round((j->>'gastado')::numeric * 100) from g)), -- quieta: medida de un momento
 (2, (select (j->>'lecturas')::numeric from g)),
 (3, (select (j->>'en_lote')::numeric from g)),
 (4, (select (j->>'tope')::numeric from g)),
 (5, (select (j->>'frenado')::boolean::int::numeric from g)),
 (6, (select count(*)::numeric from f where estado = 'error')),
 (7, (select count(*)::numeric from f where estado = 'error' and rf = 'documento')),
 (8, (select count(*)::numeric from f where estado = 'error' and rf = 'caida')),
 (9, (select count(*)::numeric from f where estado = 'error' and rf is null)),
 (10, (select count(*)::numeric from f where estado = 'error' and public._conta_drive_agotado(intentos_documento, intentos, rf, rc))),
 (11, (select count(*)::numeric from f where avisado_at is not null)),
 (12, (select coalesce(max(intentos), 0)::numeric from f where estado = 'error')),
 (13, (select count(*)::numeric from public.conta_drive_carpeta where activa and ultima_pasada_at > now() - interval '70 minutes')),
 (14, (select count(*)::numeric from public.conta_drive_carpeta where activa and ultimo_fallo is not null)),
 (15, (select count(*)::numeric from public.system_alert_queue where kind like 'conta_drive_%')),
 (16, (select count(*)::numeric from f where estado = 'factura')),
 (17, (select count(*)::numeric from f where estado = 'error' and exists (select 1 from public.conta_drive_carpeta k where k.id = f.carpeta_id and not k.automatica))),
 (18, (select round(extract(epoch from now() - max(visto_at)) / 60)::numeric from f))
) x(n, v) order by clave;
