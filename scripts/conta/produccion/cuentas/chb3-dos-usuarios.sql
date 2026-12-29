-- scripts/conta/produccion/cuentas/chb3-dos-usuarios.sql
--
-- CHB3 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE y solo saca números. Pasa de 0 a 1 función; lo demás no se mueve.
select clave, valor from (
  -- quieta: del catálogo
  select 1 o, 'Función que mide los dos usuarios' clave, (select count(*) from pg_proc where proname = 'conta_bitrix_julios_medir')::text valor
  union all
  -- quieta: nada enciende los directos mientras se aplica
  select 2, 'Cuentas con los directos encendidos', (select count(*) from public.conta_bitrix_chats_ajuste where directos_de is not null)::text
) x order by o;
