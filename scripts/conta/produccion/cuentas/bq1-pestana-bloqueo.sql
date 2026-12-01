-- scripts/conta/produccion/cuentas/bq1-pestana-bloqueo.sql
--
-- BQ1 · Usuarios bloqueados en la pestaña · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- Sin nombres ni correos: por portal, cuántos usuarios bloqueados y cuántos intentos. Antes de la tanda las tablas no
-- existen (se cuentan como 0); después, 2 bloqueados en crm.asesoriaqbo.es, 1 dirección de aviso y 0 intentos.
select clave, valor from (
  select 1 o, 'tabla entera · usuarios bloqueados' clave,
         case when to_regclass('public.conta_bitrix_pestana_bloqueado') is null then '0'
              else (xpath('/row/n/text()', query_to_xml('select count(*) as n from public.conta_bitrix_pestana_bloqueado', false, true, '')))[1]::text end valor
  union all
  select 2, 'crm.asesoriaqbo.es · usuarios bloqueados',
         case when to_regclass('public.conta_bitrix_pestana_bloqueado') is null then '0'
              else (xpath('/row/n/text()', query_to_xml('select count(*) as n from public.conta_bitrix_pestana_bloqueado where portal = ''crm.asesoriaqbo.es''', false, true, '')))[1]::text end
  union all
  select 3, 'tabla entera · a quién avisar (direcciones puestas)',
         case when to_regclass('public.conta_bitrix_pestana_bloqueo_ajuste') is null then '0'
              else (xpath('/row/n/text()', query_to_xml('select count(*) as n from public.conta_bitrix_pestana_bloqueo_ajuste where clave = ''aviso_para''', false, true, '')))[1]::text end
  union all
  select 4, 'tabla entera · intentos de usuarios bloqueados',
         case when to_regclass('public.conta_bitrix_pestana_bloqueo_intento') is null then '0'
              else (xpath('/row/n/text()', query_to_xml('select count(*) as n from public.conta_bitrix_pestana_bloqueo_intento', false, true, '')))[1]::text end
) t order by o, clave;
