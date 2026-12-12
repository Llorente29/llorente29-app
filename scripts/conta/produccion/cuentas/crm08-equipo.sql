-- scripts/conta/produccion/cuentas/crm08-equipo.sql
--
-- CRM08 · El equipo con cara (1905) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La tanda añade columnas que
-- admiten nulos a conta_crm_bitrix_usuario, una tabla, funciones y una política: no cambia ninguna fila. Se mide que
-- los usuarios copiados de Bitrix24 y su emparejamiento no se mueven, en toda la base (etiquetado así, regla 9) y por
-- cuenta. (leido_at no sirve: cada pasada de la copia lo cambia.)
select clave, valor from (
  select 0 o, 'toda la base (todas las cuentas) · usuarios de Bitrix24 copiados · emparejados con Sumied' clave,
         (select count(*) from public.conta_crm_bitrix_usuario) || ' · ' ||
         (select count(*) from public.conta_crm_bitrix_usuario where user_id is not null) valor
  union all
  select 1, 'cuenta ' || b.account_id || ' · usuarios de Bitrix24 copiados · emparejados',
         count(*) || ' · ' || count(b.user_id)
    from public.conta_crm_bitrix_usuario b group by b.account_id
) t order by o, clave;
