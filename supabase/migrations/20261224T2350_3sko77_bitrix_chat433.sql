-- supabase/migrations/20261224T2350_3sko77_bitrix_chat433.sql
--
-- CHAT433 · El chat interno de Bitrix24 donde el equipo de QBO apunta altas y bajas (Julio, 24/12: «si accedes sería
-- perfecto»). SOLO AÑADE una tabla. La escribe la función conta-bitrix-leer (acción «chat_leer») y solo la lee el
-- servicio: lleva datos personales de trabajadores, así que ni anon ni authenticated entran (RLS sin políticas).
-- El número del chat va en un check: de Bitrix24 no se guarda ningún otro chat.
-- Se puede pasar dos veces. Vuelta atrás: supabase/vuelta-atras/20261224T2350_3sko77_bitrix_chat433.down.sql

create table if not exists public.conta_bitrix_chat_mensaje (
  account_id uuid not null references public.accounts(id) on delete cascade,
  chat_id integer not null check (chat_id = 433),
  mensaje_id bigint not null,
  autor text,
  escrito_at timestamptz,
  texto text not null default '',
  archivos text[] not null default '{}',
  leido_at timestamptz not null default now(),
  primary key (account_id, chat_id, mensaje_id)
);
comment on table public.conta_bitrix_chat_mensaje is 'CHAT433 · Copia del chat 433 de Bitrix24 (altas y bajas de QBO). Datos personales: solo service_role.';

alter table public.conta_bitrix_chat_mensaje enable row level security;
revoke all on table public.conta_bitrix_chat_mensaje from public, anon, authenticated;
grant select, insert, update on table public.conta_bitrix_chat_mensaje to service_role;
