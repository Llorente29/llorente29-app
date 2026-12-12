-- supabase/migrations/20261211T1110_b_tarjetas_y_anny_agregador.sql
--
-- B·Tarjetas (06/12) · Julio: «en QBO hay cuenta y tarjeta, imagino que igual que en Anny». Va DESPUÉS de la 1100
-- (conta-b-qbo-caixabank-agregador: la columna read_from); sin ella, para.
--   1. treasury_account.card_last4 (NUEVA, admite nulos): los 4 últimos números de una tarjeta, solo en una tarjeta.
--      Con ellos la lectura de cada noche reconoce la tarjeta que llega de open-banking.io (sin IBAN) y la mete en
--      su tarjeta de Sumied. Sin ellos no se trae: nunca se supone.
--   2. bank_agregador_apuntar: también una tarjeta se conecta (antes, «Solo un banco se conecta»). Nada más cambia.
--   3. Anny Zerpa: su conexión (open-banking.io, CaixaBank, el mismo secreto), encendida, desde el 26/11/2026: su
--      último extracto subido (CaixaBank, 01/11–25/11) acaba el 25/11 y su último movimiento es de ese día.
--   4. QBO Integrity: su tarjeta de crédito CaixaBank (VISA Negocios, la que liquida el día 1 «V.NEGOCIOS CRED.»),
--      enlazada a su 57200001 «TARJETA DE CREDITO CAIXABANK» (la de ERP10: cada compra al haber de la 57200001; cada
--      día 1, el cargo de la liquidación en el banco). Sin los 4 últimos: no se saben (pregunta a Julio).
--      La de Anny NO entra: en Sumied su 57200001 es su CaixaBank y no hay subcuenta de tarjeta (pregunta a Julio).
-- Nada se cambia ni se borra: dos filas y un enlace nuevos, una columna nueva y una función con su respaldo.
-- En staging no entra nada de 3 y 4 (no existen esas empresas).
--
-- cambia: public.bank_agregador_apuntar(uuid,text,text,text,text,timestamptz,text,text,text,numeric,date,integer,integer,date,date) · prueba: supabase/staging/sql/20261211_b_tarjetas_y_anny_agregador_prueba.sql
--
-- Vuelta atrás: supabase/vuelta-atras/20261211T1110_b_tarjetas_y_anny_agregador.down.sql

do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'bank_aggregator_connection' and column_name = 'read_from') then
    raise exception 'B·Tarjetas: falta bank_aggregator_connection.read_from. Aplica antes la tanda conta-b-qbo-caixabank-agregador (1100).';
  end if;
end $$;

-- ── 1 · Los 4 últimos de una tarjeta ───────────────────────────────────────
alter table public.treasury_account add column if not exists card_last4 text
  constraint treasury_account_card_last4_check check (card_last4 is null or (kind = 'card' and card_last4 ~ '^[0-9]{4}$'));
comment on column public.treasury_account.card_last4 is
  'B·Tarjetas. Los 4 últimos números de una tarjeta (solo kind = card). Con ellos la lectura de cada noche reconoce la tarjeta que llega del banco sin IBAN. Null: no se sabe, y no se trae.';

-- ── 2 · También una tarjeta se conecta ─────────────────────────────────────
select public._respaldar_funcion('public.bank_agregador_apuntar(uuid,text,text,text,text,timestamptz,text,text,text,numeric,date,integer,integer,date,date)', '20261211T1110_b_tarjetas_y_anny_agregador');

create or replace function public.bank_agregador_apuntar(p_treasury uuid, p_proveedor text, p_cuenta_proveedor text, p_conexion text, p_banco text, p_caduca timestamptz,
                                                         p_renovar text, p_estado text, p_mensaje text, p_saldo_banco numeric, p_saldo_fecha date,
                                                         p_nuevos integer, p_repetidos integer, p_desde date, p_hasta date)
returns void language plpgsql security definer set search_path = public as $$
declare v_t public.treasury_account; v_cuenta uuid; v_prov text := replace(coalesce(p_proveedor, ''), '-', '_'); v_bien boolean := p_estado in ('al_dia', 'sin_movimientos');
        v_caduca timestamptz;
begin
  select * into v_t from public.treasury_account where id = p_treasury;
  if v_t.id is null then raise exception 'Esa cuenta del banco no existe.' using errcode = 'P0002'; end if;
  v_cuenta := public._bank_cuenta_de_empresa(v_t.company_id);
  -- B·Tarjetas (06/12): un banco o una tarjeta (la de QBO llega por la misma conexión que su CaixaBank).
  if v_t.kind not in ('bank', 'card') then raise exception 'Solo un banco o una tarjeta se conectan: «%» no lo es.', v_t.name using errcode = '23514'; end if;
  if p_estado in ('fallo', 'permiso_caducado') and coalesce(trim(p_mensaje), '') = '' then
    raise exception 'Un fallo o un permiso caducado se apuntan con su porqué.' using errcode = '23514';
  end if;
  -- Sin fecha nueva, la que ya tenía (el NOT NULL se mira antes del «on conflict»: hay que dársela aquí).
  v_caduca := coalesce(p_caduca, (select consent_valid_until from public.bank_aggregator_link where provider = v_prov and external_account_id = p_cuenta_proveedor));
  if v_caduca is null then
    raise exception 'El banco no dice hasta cuándo vale el permiso de «%»: no se puede apuntar la conexión.', v_t.name using errcode = '23502';
  end if;
  insert into public.bank_aggregator_link as l (account_id, company_id, treasury_account_id, provider, external_account_id, consent_id, consent_valid_until, status,
                                                last_sync_at, created_by, created_by_name, bank_name, renew_url, last_run_at, last_status, last_message,
                                                bank_balance, bank_balance_date, last_new, last_repeated, last_from, last_to)
  values (v_cuenta, v_t.company_id, p_treasury, v_prov, p_cuenta_proveedor, coalesce(nullif(trim(p_conexion), ''), p_cuenta_proveedor), v_caduca,
          case when p_estado = 'permiso_caducado' then 'caducado' else 'activo' end,
          case when v_bien then now() end, auth.uid(), public.conta_nombre_actor(), nullif(trim(p_banco), ''), p_renovar, now(), p_estado, nullif(trim(p_mensaje), ''),
          p_saldo_banco, p_saldo_fecha, p_nuevos, p_repetidos, p_desde, p_hasta)
  on conflict (provider, external_account_id) do update set
    treasury_account_id = excluded.treasury_account_id, consent_id = excluded.consent_id,
    consent_valid_until = excluded.consent_valid_until, status = excluded.status,
    last_sync_at = coalesce(excluded.last_sync_at, l.last_sync_at), bank_name = coalesce(excluded.bank_name, l.bank_name), renew_url = excluded.renew_url, last_run_at = excluded.last_run_at,
    last_status = excluded.last_status, last_message = excluded.last_message,
    bank_balance = coalesce(excluded.bank_balance, l.bank_balance), bank_balance_date = coalesce(excluded.bank_balance_date, l.bank_balance_date),
    last_new = excluded.last_new, last_repeated = excluded.last_repeated, last_from = excluded.last_from, last_to = excluded.last_to;
end $$;
comment on function public.bank_agregador_apuntar(uuid, text, text, text, text, timestamptz, text, text, text, numeric, date, integer, integer, date, date) is
  'B01c. Cómo ha ido la pasada de una cuenta conectada, banco o tarjeta (la escribe conta-banco-agregador cada noche). Un fallo o un permiso caducado llevan siempre su porqué.';

-- ── 3 · Anny Zerpa: su CaixaBank, desde el 26/11/2026 ──────────────────────
insert into public.bank_aggregator_connection (account_id, company_id, provider, bank_name, secret_name, renew_url, enabled, read_from)
select c.account_id, c.id, 'open-banking-io', 'CaixaBank', 'OPEN_BANKING_IO_CREDENTIALS', 'https://open-banking.io/app', true, date '2026-11-26'
  from public.company c
 where c.id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and c.account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
on conflict (company_id, provider) do nothing;

-- ── 4 · QBO Integrity: su tarjeta de crédito CaixaBank, con su 57200001 ─────
-- Id fijo (la vuelta atrás la encuentra sin buscar por nombre). Solo si la 57200001 está en su plan y no es ya de otro banco.
insert into public.treasury_account (id, account_id, company_id, kind, name, iban, pgc_hint, is_default, is_active, location_id)
select 'd3d695e6-4fec-4ccf-a39a-92074c80ac23', c.account_id, c.id, 'card', 'Tarjeta de crédito CaixaBank', null, '572', false, true, null
  from public.company c
  join public.company_account ca on ca.company_id = c.id and ca.code = '57200001'
 where c.id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and c.account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
   and not exists (select 1 from public.company_account_link l where l.company_account_id = ca.id and l.entity = 'bank_account')
on conflict (id) do nothing;

insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
select t.account_id, t.company_id, ca.id, 'bank_account', t.id::text, 'principal', 'manual'
  from public.treasury_account t
  join public.company_account ca on ca.company_id = t.company_id and ca.code = '57200001'
 where t.id = 'd3d695e6-4fec-4ccf-a39a-92074c80ac23'
on conflict (company_id, entity, entity_id, role) do nothing;
