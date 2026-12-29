-- scripts/conta/produccion/cuentas/chb4-conexion-unida.sql
--
-- CHB4 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE y solo saca números. No se mueve ninguno: solo cambia una comprobación.
select clave, valor from (
  -- quieta: nada enciende los directos mientras se aplica
  select 1 o, 'Cuentas con los directos encendidos' clave, (select count(*) from public.conta_bitrix_chats_ajuste where directos_de is not null)::text valor
) x order by o;
