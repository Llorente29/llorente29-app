-- supabase/migrations/20261222T1230_ian5_caras.sql
--
-- IAN5 · LA CARA DE CADA AGENTE (Julio, 22/12: «ponerlos como trabajadores, personalizarlos, con avatares o con fotos realistas, y con una
-- tarjeta de presentación»). Cada agente nace con su nombre y su retrato (_shared/agentes/agentes.ts). Aquí va solo lo que el despacho
-- cambia: el nombre, la frase, otro avatar de la casa o una foto. Lo cambia un administrador; lo ve todo el despacho.
-- Solo AÑADE: una tabla y dos funciones. Nada en el camino del pedido. Se puede pasar dos veces.
-- Vuelta atrás: supabase/vuelta-atras/20261222T1230_ian5_caras.down.sql

create table if not exists public.conta_crm_agente_cara (
  account_id uuid not null references public.accounts(id) on delete cascade,
  agente text not null check (agente ~ '^[a-z_]{2,30}$'),
  nombre text check (nombre ~ '^[[:alpha:]][[:alpha:] .''-]{0,23}$'),
  frase text check (length(btrim(frase)) between 1 and 140),
  avatar text check (avatar ~ '^[a-z]{2,20}$'),
  -- La foto, ya encogida por la pantalla (JPEG de 480 × 528), dentro de la fila: son cinco por despacho.
  foto text check (foto ~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+=*$' and length(foto) <= 200000),
  cambiado_por uuid,
  cambiado_at timestamptz not null default now(),
  primary key (account_id, agente)
);
comment on table public.conta_crm_agente_cara is 'IAN5 · Lo que el despacho cambia de la cara de un agente: nombre, frase, avatar o foto. Sin fila o en NULL: lo de la casa.';
alter table public.conta_crm_agente_cara enable row level security;
revoke all on public.conta_crm_agente_cara from anon, authenticated;
grant select on public.conta_crm_agente_cara to authenticated;
grant select, insert, update, delete on public.conta_crm_agente_cara to service_role;
drop policy if exists conta_crm_agente_cara_leer on public.conta_crm_agente_cara;
create policy conta_crm_agente_cara_leer on public.conta_crm_agente_cara for select to authenticated using (account_id = public._cuenta_activa());

-- Las caras cambiadas y si quien pregunta puede cambiarlas.
create or replace function public.conta_crm_agente_caras(p_cuenta uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or p_cuenta is null or p_cuenta is distinct from public._cuenta_activa() then raise exception 'IAN5: ese despacho no es el que tienes abierto.' using errcode = '42501'; end if;
  return jsonb_build_object('puede', public.conta_conector_es_admin(auth.uid(), p_cuenta), 'caras', coalesce((
    select jsonb_agg(jsonb_build_object('agente', c.agente, 'nombre', c.nombre, 'frase', c.frase, 'avatar', c.avatar, 'foto', c.foto) order by c.agente)
      from public.conta_crm_agente_cara c where c.account_id = p_cuenta), '[]'));
end $$;

-- Cambiar una cara. Todo en NULL: vuelve a la de la casa. La foto manda sobre el avatar, y por eso van una u otro.
create or replace function public.conta_crm_agente_cara_poner(p_cuenta uuid, p_agente text, p_nombre text, p_frase text, p_avatar text, p_foto text) returns void
language plpgsql volatile security definer set search_path = public as $$
declare v_nombre text := nullif(regexp_replace(btrim(p_nombre), '\s+', ' ', 'g'), ''); v_frase text := nullif(regexp_replace(btrim(p_frase), '\s+', ' ', 'g'), '');
begin
  if auth.uid() is null or p_cuenta is null or p_cuenta is distinct from public._cuenta_activa() then raise exception 'IAN5: ese despacho no es el que tienes abierto.' using errcode = '42501'; end if;
  if not public.conta_conector_es_admin(auth.uid(), p_cuenta) then raise exception 'Solo un administrador del despacho cambia a los agentes.' using errcode = '42501'; end if;
  if v_nombre !~ '^[[:alpha:]][[:alpha:] .''-]{0,23}$' then raise exception 'El nombre lleva solo letras, hasta 24.' using errcode = '22023'; end if;
  if length(v_frase) > 140 then raise exception 'La frase tiene más de 140 letras.' using errcode = '22023'; end if;
  if length(p_foto) > 200000 then raise exception 'La foto pesa demasiado.' using errcode = '22023'; end if;
  if v_nombre is null and v_frase is null and p_avatar is null and p_foto is null then
    delete from public.conta_crm_agente_cara c where c.account_id = p_cuenta and c.agente = p_agente;
    return;
  end if;
  insert into public.conta_crm_agente_cara (account_id, agente, nombre, frase, avatar, foto, cambiado_por)
  values (p_cuenta, p_agente, v_nombre, v_frase, case when p_foto is null then p_avatar end, p_foto, auth.uid())
  on conflict (account_id, agente) do update set nombre = excluded.nombre, frase = excluded.frase, avatar = excluded.avatar, foto = excluded.foto,
    cambiado_por = excluded.cambiado_por, cambiado_at = now();
end $$;
revoke all on function public.conta_crm_agente_caras(uuid), public.conta_crm_agente_cara_poner(uuid, text, text, text, text, text) from public, anon;
grant execute on function public.conta_crm_agente_caras(uuid), public.conta_crm_agente_cara_poner(uuid, text, text, text, text, text) to authenticated;

-- Encaje con los permisos (la puerta de la API), como las demás tandas.
do $$
begin
  if to_regprocedure('public._acc_clasificar()') is null or to_regprocedure('public._acc_politica_poner(text)') is null then return; end if;
  perform public._acc_clasificar();
  if exists (select 1 from public.conta_acceso_recurso r where r.tipo = 'tabla' and r.propia and r.recurso = 'conta_crm_agente_cara') then
    perform public._acc_politica_poner('conta_crm_agente_cara');
  end if;
end $$;
