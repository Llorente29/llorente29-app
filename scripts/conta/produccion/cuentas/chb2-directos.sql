-- scripts/conta/produccion/cuentas/chb2-directos.sql
--
-- CHB2 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE y solo saca números. Las columnas pasan de 0 a 2; lo demás no se mueve.
select clave, valor from (
  -- quieta: del catálogo
  select 1 o, 'Columnas de los directos de Bitrix24' clave, (select count(*) from information_schema.columns where table_schema = 'public'
    and (table_name, column_name) in (('conta_bitrix_chats_ajuste', 'directos_de'), ('conta_bitrix_chat', 'directo_con')))::text valor
  union all
  -- quieta: de una franja ya pasada, entre la CHG1 y esta tanda
  select 2, 'Avisos «te ha puesto en el chat» de la copia del 28/12', (select count(*) from public.conta_crm_aviso where texto like 'Sumied te ha puesto en %'
    and creado_at >= '2026-12-28 19:45+00' and creado_at < '2026-12-29 07:40+00')::text
  union all
  -- quieta: de la misma franja
  select 3, 'Personas que los recibieron', (select count(distinct user_id) from public.conta_crm_aviso where texto like 'Sumied te ha puesto en %'
    and creado_at >= '2026-12-28 19:45+00' and creado_at < '2026-12-29 07:40+00')::text
) x order by o;
