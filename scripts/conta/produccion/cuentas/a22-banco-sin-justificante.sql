-- scripts/conta/produccion/cuentas/a22-banco-sin-justificante.sql
-- A22 (0100) · LO QUE CUENTA LA TANDA. SOLO LEE. Solo añade: lo que cuenta es si está lo nuevo, que la tarea de QBO
-- queda apagada y que no se ha escrito nada en Bitrix24 ni se ha apuntado nada a mano.
select clave, valor from (
  -- quieta: solo la crea esta tanda
  select 1 o, 'conta_banco_justificantes_datos' clave,
         case when to_regprocedure('public.conta_banco_justificantes_datos(uuid,date,date)') is null then 'no está' else 'está' end valor
  union all
  -- quieta: solo las crea esta tanda
  select 2, 'Tablas de la A22 (de 4)',
         ((to_regclass('public.conta_justificante_decision') is not null)::int + (to_regclass('public.conta_justificante_regla') is not null)::int
          + (to_regclass('public.conta_justificante_tarea') is not null)::int + (to_regclass('public.conta_justificante_parte') is not null)::int)::text
  union all
  -- quieta: la tanda da de alta solo la de QBO, apagada; encenderla es de Julio, después
  select 3, 'Tareas de Bitrix24 encendidas',
         case when to_regclass('public.conta_justificante_tarea') is null then 'sin tabla'
              else (xpath('/row/n/text()', query_to_xml('select count(*) n from public.conta_justificante_tarea where encendido', false, true, '')))[1]::text end
  union all
  -- quieta: el parte lo hace la función de cada mañana, después de aplicar y desplegar
  select 4, 'Partes escritos en Bitrix24',
         case when to_regclass('public.conta_justificante_parte') is null then 'sin tabla'
              else (xpath('/row/n/text()', query_to_xml('select count(*) n from public.conta_justificante_parte where escrito', false, true, '')))[1]::text end
  union all
  -- quieta: solo la escribe esta tanda (la tarea de QBO: responsable 2736, apagada, con su dirección de facturas)
  select 6, 'Tarea de QBO',
         case when to_regclass('public.conta_justificante_tarea') is null then 'sin tabla'
              else (xpath('/row/t/text()', query_to_xml('select coalesce((select coalesce(responsable_id, ''sin responsable'') || '' · '' || case when encendido then ''encendida'' else ''apagada'' end || '' · '' || coalesce(correo_facturas, ''sin dirección'') from public.conta_justificante_tarea where company_id = ''58e574ec-012a-4483-9f5b-3501cc023ba4''), ''no está'') t', false, true, '')))[1]::text end
  union all
  -- quieta: solo las escribe esta tanda (los dos anticipos de QBO)
  select 7, 'Reglas de la empresa de QBO',
         case when to_regclass('public.conta_justificante_regla') is null then 'sin tabla'
              else (xpath('/row/n/text()', query_to_xml('select count(*) n from public.conta_justificante_regla where company_id = ''58e574ec-012a-4483-9f5b-3501cc023ba4''', false, true, '')))[1]::text end
  union all
  -- quieta: nadie cambia «Actualizar Bitrix24» de QBO en esta tanda
  select 8, '«Actualizar Bitrix24» de QBO',
         coalesce((select case when c.actualizar then 'encendido' else 'apagado' end from public.conta_crm c
                    where c.account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655' and c.crm = 'bitrix24'), 'sin conexión')
) q order by o;
