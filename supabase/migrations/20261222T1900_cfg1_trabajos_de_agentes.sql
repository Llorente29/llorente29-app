-- supabase/migrations/20261222T1900_cfg1_trabajos_de_agentes.sql
--
-- CFG1 · QUÉ HACE CADA AGENTE SOLO Y QUÉ PREGUNTA ANTES (Julio, 22/12: «seguimos con los agentes y su configuración»). Cada trabajo de
-- «Para hoy» se puede dejar en «pregunta» (como nace, sin fila), «solo» o «no». Lo cambia un administrador; vale para todo el despacho.
-- Solo pueden ir solos los trabajos que se quedan dentro del despacho (crear o repartir tareas, y quién lleva a un cliente). Lo que escribe
-- a un cliente, apunta dinero o marca un impuesto pregunta siempre, y eso lo guarda la tabla, no la pantalla.
-- Lo que va solo lo hace la pantalla de la primera persona que abre al agente cada día, con sus permisos: el turno evita que lo hagan dos.
-- Solo AÑADE: dos tablas y tres funciones. Nada en el camino del pedido. Se puede pasar dos veces.
-- Vuelta atrás: supabase/vuelta-atras/20261222T1900_cfg1_trabajos_de_agentes.down.sql

create table if not exists public.conta_crm_agente_trabajo (
  account_id uuid not null references public.accounts(id) on delete cascade,
  trabajo text not null check (trabajo ~ '^[a-z]{2,20}\.[a-z]{2,20}$'),
  modo text not null check (modo in ('solo', 'no')),
  cambiado_por uuid,
  cambiado_at timestamptz not null default now(),
  primary key (account_id, trabajo),
  constraint conta_crm_agente_trabajo_solo check (modo <> 'solo' or trabajo in (
    'cobros.personas', 'tramites.repartir', 'tramites.parados', 'fiscal.notificaciones', 'fiscal.tarde', 'fiscal.vencen',
    'clientes.responsables', 'clientes.llamar', 'clientes.callados'))
);
comment on table public.conta_crm_agente_trabajo is 'CFG1 · Los trabajos de un agente que el despacho ha cambiado: «solo» o «no». Sin fila: pregunta antes.';

create table if not exists public.conta_crm_agente_turno (
  account_id uuid not null references public.accounts(id) on delete cascade,
  clave text not null check (length(clave) between 3 and 120),
  dia date not null,
  user_id uuid not null,
  creado_at timestamptz not null default now(),
  primary key (account_id, clave, dia)
);
comment on table public.conta_crm_agente_turno is 'CFG1 · Qué trabajo ha hecho solo un agente cada día y desde la sesión de quién. Una vez al día.';

do $$
declare t text;
begin
  foreach t in array array['conta_crm_agente_trabajo', 'conta_crm_agente_turno'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
    execute format('drop policy if exists %I on public.%I', t || '_leer', t);
    execute format('create policy %I on public.%I for select to authenticated using (account_id = public._cuenta_activa())', t || '_leer', t);
  end loop;
end $$;

-- Lo que el despacho ha cambiado y si quien pregunta puede cambiarlo.
create or replace function public.conta_crm_agente_trabajos(p_cuenta uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or p_cuenta is null or p_cuenta is distinct from public._cuenta_activa() then raise exception 'CFG1: ese despacho no es el que tienes abierto.' using errcode = '42501'; end if;
  return jsonb_build_object('puede', public.conta_conector_es_admin(auth.uid(), p_cuenta), 'modos', coalesce((
    select jsonb_object_agg(t.trabajo, t.modo) from public.conta_crm_agente_trabajo t where t.account_id = p_cuenta), '{}'));
end $$;

create or replace function public.conta_crm_agente_trabajo_poner(p_cuenta uuid, p_trabajo text, p_modo text) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  if auth.uid() is null or p_cuenta is null or p_cuenta is distinct from public._cuenta_activa() then raise exception 'CFG1: ese despacho no es el que tienes abierto.' using errcode = '42501'; end if;
  if not public.conta_conector_es_admin(auth.uid(), p_cuenta) then raise exception 'Solo un administrador del despacho cambia el trabajo de los agentes.' using errcode = '42501'; end if;
  if p_modo is null or p_modo not in ('pregunta', 'solo', 'no') then raise exception 'Ese modo no existe.' using errcode = '22023'; end if;
  if p_modo = 'pregunta' then
    delete from public.conta_crm_agente_trabajo t where t.account_id = p_cuenta and t.trabajo = p_trabajo;
    return;
  end if;
  insert into public.conta_crm_agente_trabajo (account_id, trabajo, modo, cambiado_por) values (p_cuenta, p_trabajo, p_modo, auth.uid())
  on conflict (account_id, trabajo) do update set modo = excluded.modo, cambiado_por = excluded.cambiado_por, cambiado_at = now();
exception when check_violation then raise exception 'Ese trabajo pregunta siempre antes de hacerse.' using errcode = '22023';
end $$;

-- Pide el turno de hoy de un trabajo que va solo. true: le toca a esta sesión. p_parte separa el mismo trabajo por empresa.
create or replace function public.conta_crm_agente_turno_pedir(p_cuenta uuid, p_trabajo text, p_parte text default '') returns boolean
language plpgsql volatile security definer set search_path = public as $$
begin
  if auth.uid() is null or p_cuenta is null or p_cuenta is distinct from public._cuenta_activa() then raise exception 'CFG1: ese despacho no es el que tienes abierto.' using errcode = '42501'; end if;
  if not exists (select 1 from public.conta_crm_agente_trabajo t where t.account_id = p_cuenta and t.trabajo = p_trabajo and t.modo = 'solo') then return false; end if;
  insert into public.conta_crm_agente_turno (account_id, clave, dia, user_id)
  values (p_cuenta, p_trabajo || ':' || coalesce(p_parte, ''), (now() at time zone 'Europe/Madrid')::date, auth.uid()) on conflict do nothing;
  return found;
end $$;
revoke all on function public.conta_crm_agente_trabajos(uuid), public.conta_crm_agente_trabajo_poner(uuid, text, text), public.conta_crm_agente_turno_pedir(uuid, text, text) from public, anon;
grant execute on function public.conta_crm_agente_trabajos(uuid), public.conta_crm_agente_trabajo_poner(uuid, text, text), public.conta_crm_agente_turno_pedir(uuid, text, text) to authenticated;

-- Encaje con los permisos (la puerta de la API), como las demás tandas.
do $$
declare t text;
begin
  if to_regprocedure('public._acc_clasificar()') is null or to_regprocedure('public._acc_politica_poner(text)') is null then return; end if;
  perform public._acc_clasificar();
  foreach t in array array['conta_crm_agente_trabajo', 'conta_crm_agente_turno'] loop
    if exists (select 1 from public.conta_acceso_recurso r where r.tipo = 'tabla' and r.propia and r.recurso = t) then perform public._acc_politica_poner(t); end if;
  end loop;
end $$;
