-- TAR1 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. Se mide, por cuenta (regla 9), los pasos de las dos tareas guía que aún
-- llevan «Dónde:» dentro del texto (antes: 18; después de la 0040: 0) y los ya partidos (quien_texto relleno; si falta la columna, 0).
select 'cuenta ' || p.account_id || ' · pasos con «Dónde:» en el texto' as clave, count(*)::text as valor
  from public.conta_crm_tarea_punto p
 where p.tarea_id in ('bdd354ce-2c4d-42e5-90b4-1ccc334d8d88', '21eb9718-3f93-49b4-ae83-3222a9dbc403')
   and p.creado_at < timestamptz '2026-12-20 01:30:00+01' and p.texto like '%Dónde: %'
 group by p.account_id order by 1;
