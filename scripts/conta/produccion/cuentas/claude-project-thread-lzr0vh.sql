-- scripts/conta/produccion/cuentas/claude-project-thread-lzr0vh.sql
--
-- BTAR · LO QUE CUENTA LA TANDA, antes y después, y cómo van las copias espejo. SOLO LEE y solo números. La tanda no cambia ninguna fila.
-- Las copias van solas cada minuto: sus cuentas llevan corte de fecha donde lo hay, y lo demás se dice en cada una.
with e as (
  select e.*, t.externo_id, t.responsable_id, t.archivado_at from public.conta_crm_tarea_espejo e join public.conta_crm_tarea t on t.id = e.tarea_id
), fuera as (
  select t.id from public.conta_crm_tarea t where t.externo_crm = 'bitrix24' and t.archivado_at is null
     and not exists (select 1 from public.conta_crm_tarea_espejo x where x.tarea_id = t.id)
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
  -- Las abiertas en espejo que en Sumied no lleva nadie, por el número de quien las lleva en Bitrix24.
  union all select 100 + row_number() over (order by count(*) desc, e.base -> 'responsable_id' ->> 'b'), 'sin responsable, de · ' || coalesce(e.base -> 'responsable_id' ->> 'b', '?'), count(*)
     from e join public.conta_crm_tarea t on t.id = e.tarea_id where e.externo_id is not null and e.responsable_id is null and t.hecha_at is null and e.archivado_at is null group by e.base -> 'responsable_id' ->> 'b' -- quieta: solo cambia si se pone responsable
  -- BCOP · Al aplicarla no se marca ninguna ficha como borrada ni entra ningún comentario: eso lo hace después la copia.
  union all select 20, 'fichas de Bitrix24 dadas por borradas', count(*) from public.conta_crm_bitrix_crudo where borrado_bitrix_at is not null and borrado_bitrix_at < date_trunc('hour', now()) -- quieta: con corte
) x order by o;
