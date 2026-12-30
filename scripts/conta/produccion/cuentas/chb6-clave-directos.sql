-- scripts/conta/produccion/cuentas/chb6-clave-directos.sql
--
-- CHB6 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE y solo saca números. Las columnas pasan de 0 a 3; lo demás no se mueve.
select clave, valor from (
  -- quieta: del catálogo
  select 1 o, 'Columnas de la clave de los directos' clave, (select count(*) from information_schema.columns where table_schema = 'public'
    and table_name = 'conta_bitrix_chats_ajuste' and column_name in ('directos_ref', 'directos_bitrix', 'directos_at'))::text valor
  union all
  -- quieta: nadie puede encenderlos hasta que se publique la pantalla
  select 2, 'Cuentas con los directos encendidos', (select count(*) from public.conta_bitrix_chats_ajuste where directos_de is not null)::text
) x order by o;
