-- supabase/migrations/20261226T1830_fpf90x_crmp1_respuestas.sql
--
-- CRMP1 · LAS RESPUESTAS DEL DESPACHO (Julio, 26/12: «hacer las plantillas… es decir todo»): textos que se repiten al contestar un correo o un
-- WhatsApp, con el nombre del cliente puesto. Se eligen con «/» en la Bandeja y en la ficha, se retocan y se mandan a mano.
--   · AÑADE la tabla conta_crm_respuesta, con los mismos permisos que las plantillas de tarea: las lee el despacho y las cambian
--     administradores y encargados.
-- Aplicar esto no manda nada ni pone ninguna respuesta. No cambia ninguna función ni ninguna fila. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261226T1830_fpf90x_crmp1_respuestas.down.sql

create table if not exists public.conta_crm_respuesta (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  nombre text not null check (length(btrim(nombre)) between 1 and 80),
  area text check (length(area) <= 60),
  -- Con {nombre}, {despacho} y {yo}, que se rellenan solos, y [lo que hay que escribir] entre corchetes.
  texto text not null check (length(btrim(texto)) between 1 and 4000),
  creado_por uuid default auth.uid(),
  creado_at timestamptz not null default now(),
  cambiado_at timestamptz not null default now(),
  archivado_at timestamptz
);
create unique index if not exists conta_crm_respuesta_nombre on public.conta_crm_respuesta (account_id, lower(btrim(nombre))) where archivado_at is null;
comment on table public.conta_crm_respuesta is 'CRMP1 · Las respuestas que el despacho repite al contestar un correo o un WhatsApp. Se ponen a mano en el mensaje: ninguna sale sola.';

alter table public.conta_crm_respuesta enable row level security;
drop policy if exists conta_crm_respuesta_leer on public.conta_crm_respuesta;
create policy conta_crm_respuesta_leer on public.conta_crm_respuesta for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
drop policy if exists conta_crm_respuesta_crear on public.conta_crm_respuesta;
create policy conta_crm_respuesta_crear on public.conta_crm_respuesta for insert to authenticated
  with check (account_id = any ((select public.current_user_account_ids())::uuid[]) and (select public._conta_crm_mi_rol()) in ('administrador', 'encargado'));
drop policy if exists conta_crm_respuesta_cambiar on public.conta_crm_respuesta;
create policy conta_crm_respuesta_cambiar on public.conta_crm_respuesta for update to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]) and (select public._conta_crm_mi_rol()) in ('administrador', 'encargado'))
  with check (account_id = any ((select public.current_user_account_ids())::uuid[]) and (select public._conta_crm_mi_rol()) in ('administrador', 'encargado'));
revoke all on public.conta_crm_respuesta from public, anon, authenticated;
grant select, insert, update on public.conta_crm_respuesta to authenticated;
grant all on public.conta_crm_respuesta to service_role;

do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
