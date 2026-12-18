-- supabase/migrations/20261218T2000_sus4_bitrix_chat_comun.sql
--
-- SUS4 · Un solo chat «Cobros» en Bitrix24 con todos los usuarios activos (Julio, 18/12/2026: «que no exista la opción de que
-- no me he enterado»). Solo AÑADE: una columna nueva (nula) en el ajuste de la suspensión y una función para apuntarla.
-- No cambia ninguna fila, función ni disparador que exista. No escribe en Bitrix24 (lo hace la función conta-bitrix-suspension).
-- Vuelta atrás: supabase/vuelta-atras/20261218T2000_sus4_bitrix_chat_comun.down.sql

alter table public.conta_bitrix_suspension_ajuste add column if not exists chat_comun text check (chat_comun is null or chat_comun ~ '^[0-9]{1,18}$');
comment on column public.conta_bitrix_suspension_ajuste.chat_comun is 'SUS4 · Id del chat común «Cobros» en Bitrix24 (lo crea la función la primera vez). Nulo = aún no existe.';

-- Apunta el chat común solo si aún no hay uno (así dos pasadas a la vez no lo pisan). Devuelve el que vale.
create or replace function public.conta_bitrix_suspension_chat_comun_poner(p_cuenta uuid, p_chat text)
returns text language plpgsql volatile security definer set search_path = public as $$
declare v text;
begin
  if p_chat is null or p_chat !~ '^[0-9]{1,18}$' then raise exception 'chat no válido'; end if;
  insert into public.conta_bitrix_suspension_ajuste (account_id, chat_comun) values (p_cuenta, p_chat)
  on conflict (account_id) do update set chat_comun = coalesce(public.conta_bitrix_suspension_ajuste.chat_comun, excluded.chat_comun)
  returning chat_comun into v;
  return v;
end $$;
revoke all on function public.conta_bitrix_suspension_chat_comun_poner(uuid, text) from public, anon, authenticated;
grant execute on function public.conta_bitrix_suspension_chat_comun_poner(uuid, text) to service_role;
