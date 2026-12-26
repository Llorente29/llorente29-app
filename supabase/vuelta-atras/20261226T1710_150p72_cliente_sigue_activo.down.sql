-- supabase/vuelta-atras/20261226T1710_150p72_cliente_sigue_activo.down.sql
-- Quita la decisión a mano del estado. Los ya decididos se quedan como están hasta la próxima pasada del cálculo, que los
-- vuelve a estimar. La tabla se va solo si está vacía: lo que ha dicho una persona no se tira.
drop trigger if exists conta_crm_cliente_decision_pone on public.conta_crm_cliente_estado;
drop function if exists public._conta_crm_cliente_decision_pone();
drop function if exists public.conta_crm_cliente_decidir(uuid, uuid, text);
do $$ begin
  if to_regclass('public.conta_crm_cliente_decision') is not null and not exists (select 1 from public.conta_crm_cliente_decision) then
    drop table public.conta_crm_cliente_decision;
  end if;
end $$;
