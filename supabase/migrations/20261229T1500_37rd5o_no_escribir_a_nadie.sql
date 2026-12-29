-- supabase/migrations/20261229T1500_37rd5o_no_escribir_a_nadie.sql
--
-- NOE1 · «PROHIBIDO ENVIARLE NADA DESDE SUMIED» (Julio, 29/12/2026): quien pide no recibir más, no recibe nada.
--   Hasta hoy, conta_crm_no_escribir solo valía para los envíos masivos del CRM (EMB10). Ahora es la lista de «no escribir» de Sumied:
--   · un contacto es un correo (minúsculas) o un teléfono (solo cifras, con el 34 delante): conta_clave_contacto();
--   · conta_puede_escribir(cuenta, contacto) responde si se le puede escribir; vale la lista de la cuenta y, si «todas», la de cualquier cuenta;
--   · TODO mensaje del CRM que sale (correo, WhatsApp, recordatorios, papeles, envíos, a mano) pasa por conta_crm_canal_mensaje: un disparador lo
--     frena en la base, aunque alguien lo intente a mano. Los que ya están hechos o copiados de Bitrix (enviado, entregado…) no se tocan;
--   · los envíos que no pasan por el CRM (facturas, recordatorios de cobro, mandatos, portal) lo preguntan con conta_puede_escribir desde
--     _shared/puerta.ts (contactoPuedeRecibir);
--   · poner y quitar a alguien lo hace un administrador del CRM con conta_no_escribir_poner / _quitar. No borra nada de la persona.
-- No cambia ninguna fila existente. Añade columnas con valor por defecto, funciones nuevas y un disparador en los mensajes que salen.
-- cambia: public.conta_crm_no_escribir · prueba: supabase/staging/sql/20261229_noe1_no_escribir_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20261229T1500_37rd5o_no_escribir_a_nadie.down.sql

alter table public.conta_crm_no_escribir add column if not exists motivo text;
alter table public.conta_crm_no_escribir add column if not exists todas boolean not null default false;
alter table public.conta_crm_no_escribir add column if not exists pedido_por uuid;
comment on column public.conta_crm_no_escribir.todas is 'NOE1 · true: no se le escribe desde ninguna cuenta de Sumied (la pidió él al despacho, y Sumied es un solo programa).';

-- Un contacto, siempre escrito igual: correo en minúsculas; teléfono con solo cifras y con el 34 si es de nueve cifras.
create or replace function public.conta_clave_contacto(p text) returns text
language sql immutable set search_path = public as $$
  select case
    when p is null then null
    when position('@' in p) > 0 then nullif(lower(btrim(p)), '')
    else (select case when d = '' then null
                      when d like '00%' then substr(d, 3)
                      when length(d) = 9 and d ~ '^[6-9]' then '34' || d
                      else d end
            from (select regexp_replace(p, '[^0-9]', '', 'g') as d) q)
  end
$$;

create or replace function public.conta_puede_escribir(p_cuenta uuid, p_contacto text) returns boolean
language sql stable security definer set search_path = public as $$
  select p_contacto is null or public.conta_clave_contacto(p_contacto) is null or not exists (
    select 1 from public.conta_crm_no_escribir x
     where x.contacto = public.conta_clave_contacto(p_contacto) and (x.account_id = p_cuenta or x.todas))
$$;
revoke all on function public.conta_clave_contacto(text) from public, anon;
revoke all on function public.conta_puede_escribir(uuid, text) from public, anon, authenticated;
grant execute on function public.conta_clave_contacto(text) to authenticated, service_role;
grant execute on function public.conta_puede_escribir(uuid, text) to service_role;

-- Poner a alguien en la lista (uno o varios contactos: su correo y su teléfono). Solo un administrador del CRM.
create or replace function public.conta_no_escribir_poner(p_cuenta uuid, p_contactos text[], p_motivo text default null, p_todas boolean default true) returns integer
language plpgsql security definer set search_path = public as $$
declare c text; n int := 0; k text;
begin
  if coalesce(auth.role(), '') <> 'service_role' and not public._conta_crm_es_admin(p_cuenta) then
    raise exception 'Solo un administrador del CRM cambia la lista de a quién no se escribe.' using errcode = '42501';
  end if;
  foreach c in array coalesce(p_contactos, '{}') loop
    k := public.conta_clave_contacto(c);
    if k is null then continue; end if;
    insert into public.conta_crm_no_escribir (account_id, contacto, motivo, todas, pedido_por)
    values (p_cuenta, k, left(p_motivo, 300), coalesce(p_todas, true), auth.uid())
    on conflict (account_id, contacto) do update set motivo = coalesce(excluded.motivo, public.conta_crm_no_escribir.motivo), todas = excluded.todas or public.conta_crm_no_escribir.todas;
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.conta_no_escribir_quitar(p_cuenta uuid, p_contactos text[]) returns integer
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if coalesce(auth.role(), '') <> 'service_role' and not public._conta_crm_es_admin(p_cuenta) then
    raise exception 'Solo un administrador del CRM cambia la lista de a quién no se escribe.' using errcode = '42501';
  end if;
  delete from public.conta_crm_no_escribir where account_id = p_cuenta and contacto in (select public.conta_clave_contacto(c) from unnest(coalesce(p_contactos, '{}')) c);
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.conta_no_escribir_poner(uuid, text[], text, boolean), public.conta_no_escribir_quitar(uuid, text[]) from public, anon;
grant execute on function public.conta_no_escribir_poner(uuid, text[], text, boolean), public.conta_no_escribir_quitar(uuid, text[]) to authenticated, service_role;

-- El freno: ningún mensaje del CRM sale a quien está en la lista.
--   · Al crear uno que sale (pendiente o enviando): se niega, y quien lo pidió ve el porqué.
--   · Al pasar a pendiente/enviando uno que ya existía: queda «fallido» con el porqué, para no atascar la cola.
create or replace function public._noe1_t_mensaje() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_contacto text;
begin
  if new.direccion <> 'salida' or new.estado not in ('pendiente', 'enviando') then return new; end if;
  if tg_op = 'UPDATE' and old.estado = new.estado then return new; end if;
  select c.contacto into v_contacto from public.conta_crm_canal_conversacion c where c.id = new.conversacion_id;
  if public.conta_puede_escribir(new.account_id, v_contacto) then return new; end if;
  if tg_op = 'INSERT' then
    raise exception 'No se le escribe: ha pedido no recibir nada de Sumied.' using errcode = '22023';
  end if;
  new.estado := 'fallido'; new.error := 'No se le escribe: ha pedido no recibir nada de Sumied.'; new.proximo_intento_at := null;
  return new;
end $$;
revoke all on function public._noe1_t_mensaje() from public, anon, authenticated;
drop trigger if exists conta_crm_canal_mensaje_noe1 on public.conta_crm_canal_mensaje;
create trigger conta_crm_canal_mensaje_noe1 before insert or update of estado on public.conta_crm_canal_mensaje
  for each row execute function public._noe1_t_mensaje();

-- La baja desde el enlace de un envío (EMB10) ahora vale para todo Sumied en esa cuenta, y se escribe igual que los demás contactos.
create or replace function public._emb10_t_clave() returns trigger language plpgsql set search_path = public as $$
begin new.contacto := coalesce(public.conta_clave_contacto(new.contacto), new.contacto); return new; end $$;
drop trigger if exists conta_crm_no_escribir_clave on public.conta_crm_no_escribir;
create trigger conta_crm_no_escribir_clave before insert or update of contacto on public.conta_crm_no_escribir
  for each row execute function public._emb10_t_clave();

do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
