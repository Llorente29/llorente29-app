-- scripts/conta/produccion/cuentas/correo-turno-cursor.sql
--
-- LO QUE CUENTA LA TANDA, antes y después de deshacerla. SOLO LEE. Mira si están las tres columnas y las dos funciones, y en qué estado están los buzones
-- (sin nombres ni correos): cuántos hay conectados, cuántos sin historyId, cuántos con un turno tomado ahora.
select clave, valor from (
  select 1 o, 'columna sincro_cursor' clave, case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_crm_canal_buzon' and column_name = 'sincro_cursor') then 'está' else 'no está' end valor
  union all
  select 2, 'columna sincro_hasta', case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_crm_canal_buzon' and column_name = 'sincro_hasta') then 'está' else 'no está' end
  union all
  select 2, 'columna sincro_turno_hasta', case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_crm_canal_buzon' and column_name = 'sincro_turno_hasta') then 'está' else 'no está' end
  union all
  select 3, 'función conta_crm_canal_buzon_turno', case when to_regprocedure('public.conta_crm_canal_buzon_turno(uuid,integer)') is null then 'no está' else 'está' end
  union all
  select 4, 'función conta_crm_canal_buzon_soltar', case when to_regprocedure('public.conta_crm_canal_buzon_soltar(uuid,timestamptz)') is null then 'no está' else 'está' end
  union all
  select 5, 'buzones conectados', count(*)::text from public.conta_crm_canal_buzon where estado = 'conectada'
  union all
  select 6, 'buzones conectados sin historyId', count(*)::text from public.conta_crm_canal_buzon where estado = 'conectada' and history_id is null
) z order by o;
