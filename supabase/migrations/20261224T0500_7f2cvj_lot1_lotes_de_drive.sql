-- supabase/migrations/20261224T0500_7f2cvj_lot1_lotes_de_drive.sql
--
-- LOT1 (Julio, 23/12: abaratar la lectura al máximo) · Lo que conta-drive-gastos ha mandado a leer por lotes y aún no ha vuelto. Solo añade: una
-- tabla y una función, las dos para la clave de servicio. Una fila por llegada: mientras está, el fichero cuenta como visto y no se manda otra vez.
-- Cuando se sabe cómo acaba, la fila se borra y el fichero queda en conta_drive_fichero, como siempre. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261224T0500_7f2cvj_lot1_lotes_de_drive.down.sql
create table if not exists public.conta_drive_lote (
  inbox_id uuid primary key references public.document_inbox(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  carpeta_id uuid not null references public.conta_drive_carpeta(id) on delete cascade,
  fichero jsonb not null,
  estado jsonb not null,
  mandado_at timestamptz not null default now(),
  mirado_at timestamptz not null default now()
);
comment on table public.conta_drive_lote is
  'LOT1 · Ficheros de Drive mandados a leer por lotes, a mitad de precio, que aún no han vuelto. estado: el lote que se espera y lo ya contestado. Se borra al acabar.';
create index if not exists conta_drive_lote_carpeta on public.conta_drive_lote (carpeta_id);
create index if not exists conta_drive_lote_mirado on public.conta_drive_lote (mirado_at);
alter table public.conta_drive_lote enable row level security;
revoke all on table public.conta_drive_lote from public, anon, authenticated;
grant select, insert, update, delete on table public.conta_drive_lote to service_role;

-- Los que toca mirar, el que más lleva sin mirarse primero. Quedan tomados: dos vueltas a la vez no cogen el mismo.
create or replace function public._conta_drive_lotes_tomar(p_limite integer, p_descanso_ms integer default 600000)
returns table (inbox_id uuid, carpeta_id uuid, fichero jsonb, estado jsonb)
language sql volatile security definer set search_path = public as $$
  update public.conta_drive_lote l set mirado_at = clock_timestamp()
   where l.inbox_id in (
     select x.inbox_id from public.conta_drive_lote x
      where x.mirado_at < clock_timestamp() - make_interval(secs => p_descanso_ms / 1000.0)
      order by x.mirado_at limit greatest(p_limite, 0) for update skip locked)
  returning l.inbox_id, l.carpeta_id, l.fichero, l.estado
$$;
revoke all on function public._conta_drive_lotes_tomar(integer, integer) from public, anon, authenticated;
grant execute on function public._conta_drive_lotes_tomar(integer, integer) to service_role;
