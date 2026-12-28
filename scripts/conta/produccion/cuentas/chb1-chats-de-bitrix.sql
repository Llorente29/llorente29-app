-- scripts/conta/produccion/cuentas/chb1-chats-de-bitrix.sql
--
-- CHB1 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE y solo saca números. Pasa de 0 a 4 tablas; lo demás, 0 siempre: nace apagado.
select clave, valor from (
  -- quieta: del catálogo
  select 1 o, 'Tablas de los chats de Bitrix24' clave, (select count(*) from pg_tables where schemaname = 'public' and tablename in ('conta_bitrix_chats_ajuste', 'conta_bitrix_chat', 'conta_bitrix_chat_par', 'conta_bitrix_chat_archivo'))::text valor
  union all
  -- quieta: del catálogo
  select 2, 'Políticas que dejan entrar a esas tablas', (select count(*) from pg_policies where schemaname = 'public' and permissive = 'PERMISSIVE' and tablename in ('conta_bitrix_chats_ajuste', 'conta_bitrix_chat', 'conta_bitrix_chat_par', 'conta_bitrix_chat_archivo'))::text
) x order by o;
