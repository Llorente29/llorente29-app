-- scripts/conta/produccion/cuentas/claude-project-thread-hj9bzu.sql
--
-- CAR3 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La carga deja todo a la espera: lo vigente, tiene que salir igual. Las propuestas de
-- Bitrix24 cambian al cargar y tienen que volver con la vuelta atrás.
select clave, valor from (
  select 1 o, 'qbo · responsables vigentes (huella de fila y persona)' clave,
         count(*)::text || ' ' || md5(coalesce(string_agg(id::text || coalesce(user_id::text, '-'), '|' order by id), '')) valor
    from public.conta_crm_cliente_responsable where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655' and estado = 'vigente'
  union all
  select 2, 'qbo · propuestas de Bitrix24 pendientes (huella)',
         count(*)::text || ' ' || md5(coalesce(string_agg(id::text, '|' order by id), ''))
    from public.conta_crm_cliente_responsable where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655' and estado = 'propuesta' and origen = 'bitrix'
  union all
  select 3, 'qbo · propuestas de general pendientes de un usuario',
         count(*)::text from public.conta_crm_cliente_responsable
   where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655' and estado = 'propuesta' and area = 'general' and user_id is not null
) t order by o, clave;
