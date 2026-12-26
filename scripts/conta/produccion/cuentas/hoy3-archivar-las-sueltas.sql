-- scripts/conta/produccion/cuentas/hoy3-archivar-las-sueltas.sql
--
-- HOY3 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE y solo saca números (el repositorio es público). Asesoría QBO; en staging, 0.
-- La 01 y la 02 bajan lo mismo que sube la 03; la 04 es 0 siempre; las 05 y 06 no se mueven; la 07 pasa a «no».
-- No se cuentan las de Bitrix24: BTAR las va trayendo con su fecha de allí y la cifra se mueve sola (el ensayo 51940468107 paró por eso).
-- quieta: todo lleva el corte del 26/12 10:00Z; entre medias solo podría cambiar que alguien cierre una a mano.
with k as (select 'f4e8032d-510a-4e57-914c-4b67732d8655'::uuid as cuenta, timestamptz '2026-12-26 10:00:00+00' as corte),
t as (select ta.*, (ta.origen = 'automatica' or ta.titulo ~ '^Contestar a .* \((correo|WhatsApp)\)$') as suelta,
             exists (select 1 from public.conta_crm_tarea_espejo e where e.tarea_id = ta.id) as espejo
        from public.conta_crm_tarea ta, k where ta.account_id = k.cuenta and ta.creado_at < k.corte),
ab as (select * from t where hecha_at is null and archivado_at is null)
select '01 abiertas nacidas en Sumied ya vencidas al corte' as clave, count(*)::text as valor from ab, k where vence_at < corte and externo_crm is null and not espejo
union all select '02 de ellas, las que se archivan', count(*)::text from ab, k where vence_at < corte and suelta and externo_crm is null and not espejo
union all select '03 archivadas con la marca de HOY3', count(*)::text from t where archivado_at = '2026-12-26 10:00:00.155+00'
union all select '04 de Bitrix24 o en su espejo, tocadas por la tanda', count(*)::text from t where (externo_crm is not null or espejo) and archivado_at = '2026-12-26 10:00:00.155+00'
union all select '05 abiertas escritas a mano o de una regla', count(*)::text from ab where suelta is not true and externo_crm is null and not espejo
union all select '06 creadas solas que aun no vencian (no se tocan)', count(*)::text from ab, k where suelta and externo_crm is null and not espejo and (vence_at is null or vence_at >= corte)
union all select '07 analisis de mensajes encendido',
  -- quieta: es un ajuste de una sola fila; solo lo cambia un administrador a mano o esta tanda
  case when activo then 'si' else 'no' end from public.conta_crm_analisis_ajuste
 order by 1;
