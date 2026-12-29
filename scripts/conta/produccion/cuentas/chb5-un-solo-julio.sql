-- scripts/conta/produccion/cuentas/chb5-un-solo-julio.sql
--
-- CHB4 y CHB5 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE y solo saca números. Los usuarios unidos suben en 1; lo demás no se mueve.
select clave, valor from (
  -- quieta: nada enciende los directos mientras se aplica
  select 1 o, 'Cuentas con los directos encendidos' clave, (select count(*) from public.conta_bitrix_chats_ajuste where directos_de is not null)::text valor
  union all
  -- quieta: solo se unen usuarios a mano, y muy de vez en cuando
  select 2, 'Usuarios unidos a otro en ese despacho', (select count(*) from public.conta_crm_usuario_unido where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655')::text
) x order by o;
