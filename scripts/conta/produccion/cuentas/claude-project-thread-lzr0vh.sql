-- scripts/conta/produccion/cuentas/claude-project-thread-lzr0vh.sql
--
-- BTAR · LO QUE CUENTA LA TANDA, antes y después, y cómo van las copias espejo. SOLO LEE y solo números. La 1130 no cambia ninguna fila.
-- Las copias van solas cada minuto: sus cuentas llevan corte de fecha donde lo hay, y lo demás se dice en cada una.
with e as (
  select e.*, t.externo_id, t.responsable_id, t.archivado_at from public.conta_crm_tarea_espejo e join public.conta_crm_tarea t on t.id = e.tarea_id
), fuera as (
  select t.id from public.conta_crm_tarea t where t.externo_crm = 'bitrix24' and t.archivado_at is null
     and not exists (select 1 from public.conta_crm_tarea_espejo x where x.tarea_id = t.id)
), quien as (
  -- BTAR · Por qué quien lleva una tarea en Bitrix24 no sale de responsable en Sumied. Solo sí o no, por su número de Bitrix24.
  select x.n, b.bitrix_id is not null copiado, coalesce(b.activo, false) activo, coalesce(b.tipo = 'employee', false) empleado, b.user_id is not null unido,
    exists (select 1 from public.conta_crm_persona p where p.account_id = x.c and p.bitrix_id = x.n) ficha,
    exists (select 1 from public.conta_crm_persona p where p.account_id = x.c and p.bitrix_id = x.n and p.user_id is not null) ficha_unida,
    exists (select 1 from public.user_profiles p join auth.users u on u.id = p.user_id where p.account_id = x.c and lower(u.email) = lower(b.correo)) correo_con_usuario,
    exists (select 1 from public.user_profiles p where p.account_id = x.c and public._conta_crm_nombre_norma(p.display_name) = public._conta_crm_nombre_norma(b.nombre)) nombre_con_usuario,
    b.ultima_conexion > now() - interval '60 days' entra
  from (select 'f4e8032d-510a-4e57-914c-4b67732d8655'::uuid c, unnest(array['1', '11', '12', '38', '40', '41', '42', '2672', '2673', '2674']) n) x
  left join public.conta_crm_bitrix_usuario b on b.account_id = x.c and b.bitrix_id = x.n
), equipo as (
  select b.*, public._conta_crm_usuario_de_bitrix(b.account_id, b.bitrix_id) u from public.conta_crm_bitrix_usuario b where b.account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
)
select clave, valor from (
  select 1 o, 'tareas de antes del 26/12' clave, count(*) valor from public.conta_crm_tarea where creado_at < '2026-12-26T00:00:00+01:00'
  union all select 2, 'mensajes de antes del 26/12', count(*) from public.conta_crm_comentario where creado_at < '2026-12-26T00:00:00+01:00'
  union all select 3, 'copias espejo de antes del 26/12', count(*) from public.conta_crm_tarea_espejo where creado_at < '2026-12-26T00:00:00+01:00'
  union all select 4, 'traidas y sin espejo', count(*) from fuera -- quieta: solo la mueve el workflow de traer, que lanza esta misma sesion
  union all select 5, 'traidas sin espejo · mensajes escritos en Sumied', count(*) from public.conta_crm_comentario c join fuera f on f.id = c.objeto_id -- quieta: es un aviso, y solo crece si alguien escribe en una de esas cinco en ese minuto
     where c.objeto = 'tarea' and c.tipo = 'mensaje' and c.borrado_at is null and coalesce(c.datos ->> 'bitrix_id', '') = ''
  union all select 6, 'traidas sin espejo · archivos puestos en Sumied', count(*) from public.conta_crm_archivo a join fuera f on f.id = a.objeto_id -- quieta: como la anterior
     where a.objeto = 'tarea' and a.borrado_at is null and a.ruta !~ '/b24-[0-9]+-'
  union all select 7, 'espejo traidas de Bitrix24', count(*) from e where externo_id is not null -- quieta: solo la mueve el workflow de traer
  union all select 8, 'espejo nacidas en Sumied', count(*) from e where externo_id is null -- quieta: se ponen a mano
  union all select 9, 'espejo paradas a mano', count(*) from e where not encendido -- quieta: se paran a mano, de una en una
  -- Un fallo suelto va y viene en segundos con 283 copias (un corte de Bitrix24) y se arregla en la vuelta siguiente: cuentan los que duran.
  union all select 10, 'espejo con error y sin una vuelta buena en mas de una hora', count(*) from e where encendido and error is not null and coalesce(ultimo_ok_at, creado_at) < date_trunc('hour', now()) - interval '1 hour' -- quieta: con corte
  union all select 11, 'espejo sin ninguna vuelta buena en mas de una hora', count(*) from e where encendido and ultimo_ok_at is null and creado_at < date_trunc('hour', now()) - interval '1 hour' -- quieta: con corte
  union all select 12, 'espejo de Bitrix24 sin responsable', count(*) from e where externo_id is not null and responsable_id is null -- quieta: solo cambia si se crea un usuario
  union all select 13, 'mensajes de Sumied a Bitrix24 en las traidas', count(*) from public.conta_crm_tarea_espejo_par p join e on e.tarea_id = p.tarea_id -- quieta: con corte
     join public.conta_crm_comentario c on c.id::text = p.sumied_id where e.externo_id is not null and p.tipo = 'comentario' and p.estado = 'copiado'
       and coalesce(c.datos ->> 'bitrix_id', '') = '' and c.creado_at < date_trunc('hour', now())
  union all select 14, 'mensajes de Bitrix24 a Sumied despues del espejo', count(*) from public.conta_crm_tarea_espejo_par p join e on e.tarea_id = p.tarea_id -- quieta: con corte
     join public.conta_crm_comentario c on c.id::text = p.sumied_id where e.externo_id is not null and p.tipo = 'comentario' and p.estado = 'copiado'
       and c.datos ->> 'bitrix_id' ~ '^[0-9]+$' and c.creado_at > e.creado_at and c.creado_at < date_trunc('hour', now())
  union all select 15, 'envios a medias de hace mas de una hora', count(*) from public.conta_crm_tarea_espejo_par p where p.estado = 'enviando' and p.enviado_at < now() - interval '1 hour' -- quieta: lo normal es cero
  -- Cada cifra: 1 sí, 0 no, de izquierda a derecha: 1 delante, copiado, activo, empleado, unido, con ficha, ficha unida, su correo tiene usuario, su nombre tiene usuario, ha entrado en 60 días.
  union all select 50 + row_number() over (order by n::int), 'quien lleva · ' || n, ('1' || copiado::int || activo::int || empleado::int || unido::int || ficha::int || ficha_unida::int
     || correo_con_usuario::int || nombre_con_usuario::int || coalesce(entra, false)::int)::bigint from quien -- quieta: solo cambia si se crea o se une un usuario
  -- Las abiertas en espejo que en Sumied no lleva nadie, por el número de quien las lleva en Bitrix24.
  union all select 100 + row_number() over (order by count(*) desc, e.base -> 'responsable_id' ->> 'b'), 'sin responsable, de · ' || coalesce(e.base -> 'responsable_id' ->> 'b', '?'), count(*)
     from e join public.conta_crm_tarea t on t.id = e.tarea_id where e.externo_id is not null and e.responsable_id is null and t.hecha_at is null and e.archivado_at is null group by e.base -> 'responsable_id' ->> 'b' -- quieta: solo cambia si se pone responsable
  -- La persona a la que Julio ha dado esas tareas, por su número de Bitrix24 y sin su nombre: la única del equipo con esas iniciales.
  union all select 28, 'A. Z. · cuántas hay en el equipo', count(*) from equipo where activo and u is not null and public._conta_crm_nombre_norma(nombre) ~ '^a[a-z]+ z' -- quieta: solo cambia si cambia el equipo
  union all select 29, 'A. Z. · su número de Bitrix24', coalesce(max(bitrix_id::bigint), 0) from equipo where activo and u is not null and public._conta_crm_nombre_norma(nombre) ~ '^a[a-z]+ z' -- quieta: como la anterior
  union all select 30, 'Bitrix24 · empleados copiados', count(*) from equipo where tipo = 'employee' -- quieta: la copia de usuarios es de noche
  union all select 31, 'Bitrix24 · empleados activos', count(*) from equipo where tipo = 'employee' and activo -- quieta: como la anterior
  union all select 32, 'Bitrix24 · empleados activos con usuario en Sumied', count(*) from equipo where tipo = 'employee' and activo and u is not null -- quieta: como la anterior
  union all select 33, 'Bitrix24 · empleados activos sin usuario', count(*) from equipo where tipo = 'employee' and activo and u is null -- quieta: como la anterior
  union all select 34, 'Bitrix24 · empleados de baja', count(*) from equipo where tipo = 'employee' and activo is not true -- quieta: como la anterior
  union all select 35, 'usuarios de Sumied en la cuenta', count(*) from public.user_profiles where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655' -- quieta: solo cambia si se crea uno
  union all select 36, 'usuarios de Sumied sin unir a Bitrix24', count(*) from public.user_profiles p where p.account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655' and not exists (select 1 from equipo e where e.u = p.user_id) -- quieta: como la anterior
  union all select 37, 'usuarios de Sumied creados desde el 22/12', count(*) from public.user_profiles p join auth.users u on u.id = p.user_id where p.account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655' and u.created_at > '2026-12-22' -- quieta: como la anterior
) x order by o;
