-- supabase/migrations/20261217T1615_crmp2_firma_despacho.sql
--
-- CRM P2 · La firma del despacho en los correos de la bandeja (estudio de la bandeja frente a Gmail, recomendación 8,
-- aprobada por Julio el 17/12/2026): UNA firma para todo el despacho, con el nombre (y el cargo) de quien escribe.
-- Se configura en Ajustes del correo. Hoy los correos salen sin firma.
--
--   conta_crm_canal_firma: la firma de cada cuenta (una fila), si está puesta, quién la cambió y cuándo. La plantilla
--     lleva {nombre} y {cargo}: la pantalla los cambia por los de quien escribe (los del equipo del CRM).
--   conta_crm_canal_firma_leer(cuenta): la firma, si quien llama puede cambiarla y su nombre y cargo (quien es de la
--     cuenta; si no, null).
--   conta_crm_canal_firma_guardar(cuenta, texto, activa): la guarda quien puede «Cambiar ajustes» del CRM
--     (_conta_crm_admin_de, CRM17); a quien no, se lo dice. Devuelve el aviso con cuántas personas la usarán.
--
-- Solo AÑADE: una tabla nueva con su RLS (lee quien es de la cuenta; nadie escribe a mano) y dos funciones nuevas. No
-- cambia ni borra nada. Nada en el camino del pedido. Sin permisos nuevos de Google: la firma va en el texto.

create table if not exists public.conta_crm_canal_firma (
  account_id uuid primary key references public.accounts(id) on delete cascade,
  texto text not null default '' check (length(texto) <= 1000),
  activa boolean not null default true,
  actualizado_por uuid references auth.users(id) on delete set null,
  actualizado_at timestamptz not null default now()
);
comment on table public.conta_crm_canal_firma is
  'CRM P2 · La firma del despacho en los correos que salen de la bandeja: una por cuenta, con {nombre} y {cargo} de quien escribe.';

alter table public.conta_crm_canal_firma enable row level security;
revoke all on public.conta_crm_canal_firma from anon, authenticated;
grant select on public.conta_crm_canal_firma to authenticated;
grant all on public.conta_crm_canal_firma to service_role;

drop policy if exists conta_crm_canal_firma_leer on public.conta_crm_canal_firma;
create policy conta_crm_canal_firma_leer on public.conta_crm_canal_firma for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));

-- La firma, si puedo cambiarla, y mi nombre y cargo en el equipo del CRM (para ponerlos en {nombre} y {cargo}).
create or replace function public.conta_crm_canal_firma_leer(p_cuenta uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_yo uuid := auth.uid(); f public.conta_crm_canal_firma; v_nombre text; v_cargo text;
begin
  if v_yo is null or not (p_cuenta = any (public.current_user_account_ids()::uuid[])) then return null; end if;
  select * into f from public.conta_crm_canal_firma where account_id = p_cuenta;
  select p.nombre, p.cargo into v_nombre, v_cargo from public.conta_crm_personas(p_cuenta) p where p.user_id = v_yo limit 1;
  if v_nombre is null then
    select coalesce(nullif(btrim(u.display_name), ''), (select a.email::text from auth.users a where a.id = v_yo))
      into v_nombre from public.user_profiles u where u.user_id = v_yo and u.account_id = p_cuenta limit 1;
  end if;
  return jsonb_build_object(
    'texto', coalesce(f.texto, ''), 'activa', coalesce(f.activa, false), 'actualizado_at', f.actualizado_at,
    'puedo', public._conta_crm_admin_de(p_cuenta), 'nombre', v_nombre, 'cargo', v_cargo);
end $$;
revoke all on function public.conta_crm_canal_firma_leer(uuid) from public, anon;
grant execute on function public.conta_crm_canal_firma_leer(uuid) to authenticated, service_role;

-- Guardarla (quien puede «Cambiar ajustes» del CRM). El aviso dice cuántas personas del despacho la usarán.
create or replace function public.conta_crm_canal_firma_guardar(p_cuenta uuid, p_texto text, p_activa boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_texto text := btrim(coalesce(p_texto, '')); v_n integer;
begin
  if not public._conta_crm_admin_de(p_cuenta) then
    raise exception 'Solo quien puede cambiar los ajustes del CRM cambia la firma del despacho.' using errcode = 'insufficient_privilege';
  end if;
  if length(v_texto) > 1000 then raise exception 'La firma es demasiado larga: como mucho 1.000 caracteres.' using errcode = 'check_violation'; end if;
  if coalesce(p_activa, false) and v_texto = '' then raise exception 'Escribe la firma antes de ponerla.' using errcode = 'check_violation'; end if;
  insert into public.conta_crm_canal_firma as f (account_id, texto, activa, actualizado_por, actualizado_at)
  values (p_cuenta, v_texto, coalesce(p_activa, false), auth.uid(), now())
  on conflict (account_id) do update
    set texto = excluded.texto, activa = excluded.activa, actualizado_por = excluded.actualizado_por, actualizado_at = now();
  select count(*)::integer into v_n from public.conta_crm_canal_personas(p_cuenta);
  return jsonb_build_object('ok', true, 'personas', v_n, 'texto',
    case when coalesce(p_activa, false)
      then format('Firma guardada. Saldrá al final de los correos que escriba cualquiera de las %s personas del despacho, con su nombre.', v_n)
      else 'Firma guardada y quitada: los correos salen sin firma.' end);
end $$;
revoke all on function public.conta_crm_canal_firma_guardar(uuid, text, boolean) from public, anon;
grant execute on function public.conta_crm_canal_firma_guardar(uuid, text, boolean) to authenticated, service_role;
