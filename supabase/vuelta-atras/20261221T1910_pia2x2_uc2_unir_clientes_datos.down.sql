-- supabase/vuelta-atras/20261221T1910_pia2x2_uc2_unir_clientes_datos.down.sql
-- Vuelta atrás de la 1910 (UC2): deshace, con el registro conta_union_cliente_log (origen «20261221T1910»), lo que hizo la
-- unión, en orden inverso: quita las filas del despacho que creó, devuelve a NULL el party_id de las que enlazó, y borra de
-- las fichas que creó o hizo cliente su nota de sistema, su estado en el CRM, su papel de cliente y (si la creó) la party.
-- Antes de la 1910 nada de eso existía, así que queda como estaba. Los disparadores de la 1900 no estorban: quitar un
-- party_id o borrar filas no los dispara.
do $$
begin
  if to_regclass('public.conta_union_cliente_log') is null then
    raise notice 'UC2 1910 vuelta atrás: no hay registro: nada que deshacer.';
    return;
  end if;

  delete from public.conta_despacho_empresa d using public.conta_union_cliente_log l
   where l.origen = '20261221T1910' and l.accion = 'crea_fila' and d.id = l.fila_id;

  update public.conta_despacho_empresa d set party_id = null
    from public.conta_union_cliente_log l
   where l.origen = '20261221T1910' and l.accion in ('enlaza', 'enlaza_y_hace_cliente', 'crea_cliente') and d.id = l.fila_id;

  delete from public.conta_crm_cliente_nota n using public.conta_union_cliente_log l
   where l.origen = '20261221T1910' and l.accion in ('enlaza_y_hace_cliente', 'crea_cliente') and n.party_id = l.party_id and n.tipo = 'sistema'
     and n.texto like '%desde Sumied (empresa del despacho%';
  delete from public.conta_crm_cliente_estado s using public.conta_union_cliente_log l
   where l.origen = '20261221T1910' and l.accion in ('enlaza_y_hace_cliente', 'crea_cliente') and s.party_id = l.party_id;
  -- El papel de cliente: solo el que no tenía antes (las que creó, o las que hizo cliente sin papel). Se reconoce por haberse
  -- creado dentro de la 1910 (created_at no es anterior a su apunte en el registro).
  delete from public.party_role r using public.conta_union_cliente_log l
   where l.origen = '20261221T1910' and l.accion in ('enlaza_y_hace_cliente', 'crea_cliente') and r.party_id = l.party_id
     and r.role = 'customer' and r.created_at >= (select min(x.creado_en) from public.conta_union_cliente_log x where x.origen = '20261221T1910');
  delete from public.party p using public.conta_union_cliente_log l
   where l.origen = '20261221T1910' and l.accion = 'crea_cliente' and p.id = l.party_id;

  delete from public.conta_union_cliente_log where origen = '20261221T1910';
end $$;
