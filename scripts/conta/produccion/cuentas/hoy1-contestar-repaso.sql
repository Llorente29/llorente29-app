-- scripts/conta/produccion/cuentas/hoy1-contestar-repaso.sql
--
-- HOY1 · LO QUE CUENTA LA TANDA (1015), antes y después. SOLO LEE. La tanda no toca filas. Con las mismas reglas que
-- conta_crm_contestar_repaso, a la foto del 26/12 a las 10:00Z (lo de después no cuenta). Asesoría QBO; en staging, 0.
-- Solo números: ni nombres ni textos (el repositorio es público).
-- quieta: todo lleva el corte del 26/12 10:00Z; solo el estado de una conversación podría cambiar a mitad del ensayo.
with k as (select 'f4e8032d-510a-4e57-914c-4b67732d8655'::uuid as cuenta, timestamptz '2026-12-26 10:00:00+00' as corte),
ab as (
  select ta.* from public.conta_crm_tarea ta, k
   where ta.account_id = k.cuenta and ta.creado_at < k.corte
     and (ta.hecha_at is null or ta.hecha_at >= k.corte) and (ta.archivado_at is null or ta.archivado_at >= k.corte)),
ms as (
  select m.* from public.conta_crm_canal_mensaje m, k where m.account_id = k.cuenta and m.momento_at < k.corte),
cv as (
  select c.*, (select max(m.momento_at) from ms m where m.conversacion_id = c.id and m.direccion = 'entrada') as entrada
    from public.conta_crm_canal_conversacion c, k where c.account_id = k.cuenta and c.creado_at < k.corte),
t as (
  select ta.id, ta.creado_at, ta.vence_at, ta.responsable_id, ta.titulo, x.id as conv, x.estado, x.entrada
    from ab ta
    left join lateral (
      select c.* from cv c
       where c.id = ta.conversacion_id or c.aviso_tarea_id = ta.id
          or (ta.conversacion_id is null and c.registro_id = ta.registro_id
              and c.canal = case when ta.titulo like '% (WhatsApp)' then 'whatsapp' else 'correo' end
              and not exists (select 1 from cv d where d.registro_id = c.registro_id and d.canal = c.canal and d.id <> c.id))
       order by (c.aviso_tarea_id = ta.id) desc nulls last, (c.id = ta.conversacion_id) desc nulls last limit 1) x on true
   where ta.origen is distinct from 'automatica' and ta.externo_crm is null and ta.titulo ~ '^Contestar a .* \((correo|WhatsApp)\)$'),
r as (
  select t.*, case
      when t.conv is null then 'sin_conversacion'
      when t.estado <> 'sin_contestar' or exists (select 1 from ms m where m.conversacion_id = t.conv and m.direccion = 'salida'
             and m.estado in ('enviado', 'entregado', 'leido') and m.momento_at >= t.entrada) then 'contestada'
      when exists (select 1 from ms e join ms s on s.hilo = e.hilo and s.buzon_id = e.buzon_id and s.direccion = 'salida'
             and s.estado in ('enviado', 'entregado', 'leido') and s.momento_at >= t.entrada
            where e.conversacion_id = t.conv and e.direccion = 'entrada' and e.hilo is not null and e.momento_at = t.entrada) then 'otra'
      when row_number() over (partition by t.conv order by t.creado_at desc, t.id) > 1 then 'repetida'
      else 'espera' end as clase
    from t),
u as (
  select r.*, (select m.texto from ms m where m.conversacion_id = r.conv and m.direccion = 'entrada' order by m.momento_at desc limit 1) as texto from r),
o as (select ab.* from ab, k where ab.vence_at < k.corte and not exists (select 1 from t where t.id = ab.id))
select '01 tareas abiertas ya vencidas' as clave, count(*)::text as valor from ab, k where ab.vence_at < k.corte
union all select '02 de ellas, Contestar a', count(*)::text from u, k where u.vence_at < k.corte
union all select '03 Contestar a: contestada', count(*)::text from u where clase = 'contestada'
union all select '04 Contestar a: contestada en otra conversacion', count(*)::text from u where clase = 'otra'
union all select '05 Contestar a: repetida', count(*)::text from u where clase = 'repetida'
union all select '06 Contestar a: espera', count(*)::text from u where clase = 'espera'
union all select '07 Contestar a: sin conversacion', count(*)::text from u where clase = 'sin_conversacion'
union all select '08 las que esperan y tambien salen como mensaje', count(*)::text from u join cv on cv.id = u.conv where u.clase = 'espera' and cv.estado = 'sin_contestar' and cv.externo_crm is null
union all select '09 conversaciones sin contestar (de Sumied)', count(*)::text from cv where estado = 'sin_contestar' and entrada is not null and externo_crm is null
union all select '10 las que esperan, con mas de 7 dias', count(*)::text from u, k where clase = 'espera' and u.entrada < k.corte - interval '7 days'
union all select '11 las que esperan y suenan a gracias o recibido (texto corto)', count(*)::text from u where clase = 'espera' and length(btrim(coalesce(texto, ''))) < 200 and texto ~* '(gracias|recibido|perfecto|de acuerdo|\mok\M|\mvale\M)' and texto !~ '\?'
union all select '12 Contestar a sin responsable', count(*)::text from u where responsable_id is null
union all select '13 Contestar a en copia con Bitrix24', count(*)::text from u where exists (select 1 from public.conta_crm_tarea_espejo e where e.tarea_id = u.id)
union all select '14 las que esperan y tienen una respuesta nuestra posterior a la tarea', count(*)::text from u where clase = 'espera' and exists (select 1 from ms m where m.conversacion_id = u.conv and m.direccion = 'salida' and m.momento_at > u.creado_at)
union all select '15 buzones de correo conectados', count(*)::text from public.conta_crm_canal_buzon b, k where b.account_id = k.cuenta and b.estado = 'conectada'
union all select '16 buzones sin conectar o por reconectar', count(*)::text from public.conta_crm_canal_buzon b, k where b.account_id = k.cuenta and b.estado <> 'conectada'
union all select '17 otras vencidas: traidas de Bitrix24', count(*)::text from o where o.externo_crm is not null
union all select '18 otras vencidas: creadas solas de un mensaje', count(*)::text from o where o.externo_crm is null and o.origen = 'automatica'
union all select '19 otras vencidas: de una regla', count(*)::text from o where o.externo_crm is null and o.origen is distinct from 'automatica' and o.regla_id is not null
union all select '20 otras vencidas: las demas', count(*)::text from o where o.externo_crm is null and o.origen is distinct from 'automatica' and o.regla_id is null
union all select '21 otras vencidas sin responsable', count(*)::text from o where o.responsable_id is null
union all select '22 otras vencidas hace mas de 7 dias', count(*)::text from o, k where o.vence_at < k.corte - interval '7 days'
union all select '23 otras vencidas hace mas de 30 dias', count(*)::text from o, k where o.vence_at < k.corte - interval '30 days'
 order by 1;
