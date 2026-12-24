-- scripts/conta/produccion/cuentas/chat433.sql
--
-- CHAT433 · LO QUE CUENTA LA TANDA (2350), antes y después. SOLO LEE.
--   1. La tabla existe (0 antes, 1 después).
--   2. Políticas que dejan entrar a alguien que no sea el servicio (0 siempre).
select clave, valor from (
  -- quieta: del catálogo
  select 1 o, 'Tabla del chat' clave, (select count(*) from pg_tables where schemaname = 'public' and tablename = 'conta_bitrix_chat_mensaje')::text valor
  union all
  -- quieta: del catálogo
  select 2, 'Políticas en la tabla del chat', (select count(*) from pg_policies where schemaname = 'public' and tablename = 'conta_bitrix_chat_mensaje')::text
) x order by o;
