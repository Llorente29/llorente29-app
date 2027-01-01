-- 20270101T2330_b8ucmc_cnx1_banco_con_su_credencial.sql
--
-- CNX1 · CADA EMPRESA CONECTA SU BANCO. Hasta hoy la conexión de cada noche
-- (open-banking.io, B01c) solo la daba de alta una migración, con un secreto
-- de las funciones compartido. Ahora cada empresa sube desde Bancos el fichero
-- que le da SU cuenta de open-banking.io, y se guarda en el Vault:
--   1 · bank_aggregator_connection: credencial_ref (el secreto en el Vault),
--       quién y cuándo conectó, y secret_name pasa a poder faltar.
--   2 · Guardar, leer y quitar la credencial: solo con la clave de servicio
--       (la función conta-banco-conectar comprueba antes quién lo pide).
--   3 · Al borrar una conexión se va también su secreto.
-- Las conexiones que ya hay no cambian: siguen con su secreto de siempre.
--
-- cambia: public.bank_aggregator_connection · prueba: supabase/staging/sql/20270101_b8ucmc_cnx1_banco_con_su_credencial_prueba.sql

alter table public.bank_aggregator_connection add column if not exists credencial_ref uuid;
alter table public.bank_aggregator_connection add column if not exists conectada_at timestamptz;
alter table public.bank_aggregator_connection add column if not exists conectada_por_nombre text;
alter table public.bank_aggregator_connection alter column secret_name drop not null;
comment on column public.bank_aggregator_connection.credencial_ref is
  'CNX1. El secreto del Vault con el fichero de open-banking.io de esta empresa. Manda sobre secret_name. Null: la conexión va con el secreto de las funciones.';
comment on column public.bank_aggregator_connection.conectada_por_nombre is 'CNX1. Quién subió el fichero desde Bancos.';

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'bank_aggregator_connection_con_credencial') then
    alter table public.bank_aggregator_connection add constraint bank_aggregator_connection_con_credencial
      check (not enabled or secret_name is not null or credencial_ref is not null);
  end if;
end $$;

-- 3 · Sin conexión, sin secreto: también si se va la empresa o la cuenta entera.
create or replace function public._bank_agregador_borrar_credencial()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.credencial_ref is not null then delete from vault.secrets where id = old.credencial_ref; end if;
  return old;
end $$;
revoke all on function public._bank_agregador_borrar_credencial() from public, anon, authenticated;
drop trigger if exists bank_aggregator_connection_borrar_credencial on public.bank_aggregator_connection;
create trigger bank_aggregator_connection_borrar_credencial after delete on public.bank_aggregator_connection
  for each row execute function public._bank_agregador_borrar_credencial();

-- 2 · Guardar: una por empresa. Con la misma empresa otra vez, cambia el secreto.
create or replace function public.bank_agregador_conexion_guardar(p_company uuid, p_credencial text, p_banco text, p_desde date, p_quien text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_ref uuid; v_id uuid; v_nombre text := 'open_banking_io:' || p_company::text;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'La conexión de un banco se guarda desde Bancos.' using errcode = '42501'; end if;
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null then raise exception 'La empresa no existe.' using errcode = 'P0002'; end if;
  if coalesce(trim(p_credencial), '') = '' then raise exception 'Falta el fichero de open-banking.io.' using errcode = '22023'; end if;
  if coalesce(trim(p_banco), '') = '' then raise exception 'Falta el nombre del banco.' using errcode = '22023'; end if;
  select id into v_ref from vault.secrets where name = v_nombre;
  if v_ref is null then
    v_ref := vault.create_secret(p_credencial, v_nombre, 'Credencial de open-banking.io de una empresa de Sumied (solo lectura del banco)');
  else
    perform vault.update_secret(v_ref, p_credencial, v_nombre, 'Credencial de open-banking.io de una empresa de Sumied (solo lectura del banco)');
  end if;
  insert into public.bank_aggregator_connection as c (account_id, company_id, provider, bank_name, credencial_ref, renew_url, enabled, read_from, conectada_at, conectada_por_nombre)
  values (v_cuenta, p_company, 'open-banking-io', trim(p_banco), v_ref, 'https://open-banking.io/app', true, p_desde, now(), nullif(trim(p_quien), ''))
  on conflict (company_id, provider) do update set bank_name = excluded.bank_name, credencial_ref = excluded.credencial_ref, renew_url = excluded.renew_url, enabled = true,
    read_from = coalesce(excluded.read_from, c.read_from), last_error = null, conectada_at = excluded.conectada_at, conectada_por_nombre = excluded.conectada_por_nombre
  returning id into v_id;
  return v_id;
end $$;
comment on function public.bank_agregador_conexion_guardar(uuid, text, text, date, text) is
  'CNX1. Guarda en el Vault el fichero de open-banking.io de una empresa y enciende su lectura de cada noche. Solo service_role (conta-banco-conectar).';
revoke all on function public.bank_agregador_conexion_guardar(uuid, text, text, date, text) from public, anon, authenticated;
grant execute on function public.bank_agregador_conexion_guardar(uuid, text, text, date, text) to service_role;

create or replace function public.bank_agregador_credencial(p_conexion uuid)
returns text language plpgsql stable security definer set search_path = public as $$
begin
  if auth.role() is distinct from 'service_role' then raise exception 'La credencial del banco no se enseña.' using errcode = '42501'; end if;
  return (select s.decrypted_secret from public.bank_aggregator_connection c join vault.decrypted_secrets s on s.id = c.credencial_ref where c.id = p_conexion);
end $$;
comment on function public.bank_agregador_credencial(uuid) is 'CNX1. El fichero de open-banking.io de una conexión, para leer el banco. Solo service_role.';
revoke all on function public.bank_agregador_credencial(uuid) from public, anon, authenticated;
grant execute on function public.bank_agregador_credencial(uuid) to service_role;

-- Quitar: fuera el secreto y las cuentas enlazadas. Lo que ya entró se queda. Devuelve cuántas cuentas se dejan de leer.
create or replace function public.bank_agregador_conexion_quitar(p_company uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare v_c public.bank_aggregator_connection; v_n integer;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'La conexión de un banco se quita desde Bancos.' using errcode = '42501'; end if;
  select * into v_c from public.bank_aggregator_connection where company_id = p_company and provider = 'open-banking-io' for update;
  if v_c.id is null then raise exception 'Esta empresa no tiene el banco conectado.' using errcode = 'P0002'; end if;
  delete from public.bank_aggregator_link where company_id = p_company and provider = 'open_banking_io';
  get diagnostics v_n = row_count;
  if v_c.secret_name is null then
    delete from public.bank_aggregator_connection where id = v_c.id;
  else
    -- La que dio de alta una migración se queda apagada, con su secreto de las funciones (que es de más empresas).
    if v_c.credencial_ref is not null then delete from vault.secrets where id = v_c.credencial_ref; end if;
    update public.bank_aggregator_connection set enabled = false, credencial_ref = null, last_error = null where id = v_c.id;
  end if;
  return v_n;
end $$;
comment on function public.bank_agregador_conexion_quitar(uuid) is
  'CNX1. Sumied deja de leer el banco de una empresa: borra su credencial del Vault y sus cuentas enlazadas. Los movimientos se quedan. Solo service_role.';
revoke all on function public.bank_agregador_conexion_quitar(uuid) from public, anon, authenticated;
grant execute on function public.bank_agregador_conexion_quitar(uuid) to service_role;
