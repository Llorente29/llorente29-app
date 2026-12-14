-- cambia: public.conta_crm_aviso · prueba: supabase/staging/sql/20261214_crm22_chat3_prueba.sql
--
-- supabase/migrations/20261214T1746_crm22_chat3_comun.sql
--
-- CRM22 · Chat interno, fase 3: la parte que CAMBIA EN CALIENTE. La 1745 (que solo añade) va antes y lo explica.
--   · Un disparador nuevo en public.conta_crm_aviso (después de cada aviso nuevo): si esa persona tiene los avisos
--     encendidos en algún dispositivo, el aviso sale también al móvil (conta_crm_push_cola). Si algo falla, el aviso
--     de siempre se guarda igual: el disparador nunca hace fallar el aviso.
-- No cambia ninguna fila. Nada en el camino del pedido. El real lo lanza Julio.
--
-- Vuelta atrás: supabase/vuelta-atras/20261214T1746_crm22_chat3_comun.down.sql.

create or replace function public._conta_crm_aviso_al_movil() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_titulo text; v_url text;
begin
  begin
    v_titulo := case new.objeto when 'chat' then 'Chat' when 'tarea' then 'Tarea' when 'conversacion' then 'Bandeja'
                                when 'registro' then 'Ficha' else 'CRM' end;
    v_url := case new.objeto when 'chat' then '/conta/crm/chat?chat=' || new.objeto_id
                             when 'tarea' then '/conta/crm/tareas?tarea=' || new.objeto_id
                             else '/conta/crm' end;
    perform public._conta_crm_push_encolar(new.account_id, new.user_id, 'Sumied · ' || v_titulo, new.texto, v_url, new.id);
  exception when others then
    raise log 'CRM22 · el aviso % no ha podido salir al móvil: %', new.id, sqlerrm;
  end;
  return null;
end $$;
revoke all on function public._conta_crm_aviso_al_movil() from public, anon, authenticated;

drop trigger if exists conta_crm_aviso_al_movil on public.conta_crm_aviso;
create trigger conta_crm_aviso_al_movil after insert on public.conta_crm_aviso
  for each row execute function public._conta_crm_aviso_al_movil();
