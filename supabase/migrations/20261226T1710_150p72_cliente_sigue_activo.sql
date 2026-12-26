-- supabase/migrations/20261226T1710_150p72_cliente_sigue_activo.sql
-- cambia: public.conta_crm_cliente_estado · prueba: supabase/staging/sql/20261226_150p72_cliente_sigue_activo_prueba.sql
--
-- Nexo (Julio, 26/12) · Un cliente «Por confirmar» (sin cobro en GoCardless, pero activo en Bitrix24) lo decide una persona
-- desde su ficha: «Sigue activo» o «Ya no es cliente». AÑADE una tabla vacía y una función, y pone un
-- disparador en conta_crm_cliente_estado que solo actúa si alguien ha decidido.
--
-- El estado lo calcula conta_crm_identidad_calcular, que se repite sola y lo pisaría. Por eso la decisión va en su tabla y la
-- pone encima un disparador de conta_crm_cliente_estado, sin tocar el cálculo. Si se dijo «ya no es cliente» y después
-- aparece un cobro activo, vuelve a salir para mirar: el dinero manda.
-- Vuelta atrás: supabase/vuelta-atras/20261226T1710_150p72_cliente_sigue_activo.down.sql

create table if not exists public.conta_crm_cliente_decision (
  party_id uuid primary key references public.party(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  decision text not null check (decision in ('sigue', 'ya_no')),
  antes jsonb not null,
  decidido_at timestamptz not null default now(),
  decidido_por uuid default auth.uid(),
  decidido_nombre text
);
create index if not exists conta_crm_cliente_decision_cuenta on public.conta_crm_cliente_decision (account_id);
comment on table public.conta_crm_cliente_decision is
  'Nexo (26/12): lo que una persona dijo de un cliente por confirmar (sigue o ya no). «antes»: el estado calculado, para deshacerlo. Solo por conta_crm_cliente_decidir.';
alter table public.conta_crm_cliente_decision enable row level security;
revoke all on public.conta_crm_cliente_decision from public, anon, authenticated;
grant all on public.conta_crm_cliente_decision to service_role;

create or replace function public._conta_crm_cliente_decision_pone()
returns trigger language plpgsql security definer set search_path = public as $$
declare d public.conta_crm_cliente_decision; v_quien text;
begin
  select * into d from public.conta_crm_cliente_decision x where x.party_id = new.party_id and x.account_id = new.account_id;
  if d.party_id is null then return new; end if;
  v_quien := format('Lo confirmó %s el %s', coalesce(d.decidido_nombre, 'una persona del despacho'), to_char(d.decidido_at at time zone 'Europe/Madrid', 'DD/MM/YYYY'));
  if d.decision = 'ya_no' and new.estado = 'activo' then
    new.revisar := true;
    new.porque := format('%s que ya no era cliente, pero tiene cobro activo. ', v_quien) || new.porque;
  else
    new.estado := case d.decision when 'sigue' then 'activo' else 'inactivo' end;
    new.revisar := false; new.estimado := false;
    new.porque := format('%s: %s. ', v_quien, case d.decision when 'sigue' then 'sigue activo' else 'ya no es cliente' end) || new.porque;
  end if;
  return new;
end $$;
revoke all on function public._conta_crm_cliente_decision_pone() from public, anon, authenticated;
drop trigger if exists conta_crm_cliente_decision_pone on public.conta_crm_cliente_estado;
create trigger conta_crm_cliente_decision_pone before insert or update of estado, revisar, porque on public.conta_crm_cliente_estado
  for each row execute function public._conta_crm_cliente_decision_pone();

-- p_decision: 'sigue', 'ya_no' o null (deshacerlo: vuelve a lo calculado).
create or replace function public.conta_crm_cliente_decidir(p_cuenta uuid, p_party uuid, p_decision text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare e public.conta_crm_cliente_estado; d public.conta_crm_cliente_decision; v_nombre text;
begin
  if p_cuenta is null or not public.belongs_to_account(p_cuenta) then raise exception 'No eres de esta cuenta.' using errcode = '42501'; end if;
  if auth.uid() is not null and coalesce((select public._conta_crm_mi_rol()), 'lectura') = 'lectura' then
    raise exception 'Tu rol es de solo lectura: no puedes cambiar el estado de un cliente.' using errcode = '42501';
  end if;
  if p_decision is not null and p_decision not in ('sigue', 'ya_no') then raise exception 'Esa decisión no existe.' using errcode = '22023'; end if;
  select * into e from public.conta_crm_cliente_estado where party_id = p_party and account_id = p_cuenta for update;
  if e.party_id is null then raise exception 'Ese cliente no es de esta cuenta.' using errcode = 'P0002'; end if;
  select name into v_nombre from public.party where id = p_party and account_id = p_cuenta;
  -- Primero se vuelve a lo calculado, para no decidir encima de otra decisión.
  delete from public.conta_crm_cliente_decision where party_id = p_party and account_id = p_cuenta returning * into d;
  if d.party_id is not null then
    update public.conta_crm_cliente_estado set estado = d.antes->>'estado', revisar = (d.antes->>'revisar')::boolean, porque = d.antes->>'porque', estimado = (d.antes->>'estimado')::boolean
     where party_id = p_party returning * into e;
  end if;
  if p_decision is null then
    if d.party_id is null then raise exception 'Nadie había confirmado el estado de este cliente.' using errcode = 'P0001'; end if;
    return jsonb_build_object('estado', e.estado, 'frase', format('%s vuelve a lo que dicen sus datos.', v_nombre));
  end if;
  if p_decision = 'ya_no' and e.estado = 'activo' then
    raise exception 'Tiene cobro activo en GoCardless: primero se cancela su cobro.' using errcode = 'P0001';
  end if;
  insert into public.conta_crm_cliente_decision (party_id, account_id, decision, antes, decidido_nombre)
  values (p_party, p_cuenta, p_decision, jsonb_build_object('estado', e.estado, 'revisar', e.revisar, 'porque', e.porque, 'estimado', e.estimado), public.conta_nombre_actor());
  update public.conta_crm_cliente_estado set estado = estado where party_id = p_party returning * into e;
  return jsonb_build_object('estado', e.estado, 'frase', format(case p_decision when 'sigue' then '%s sigue activo.' else '%s ya no es cliente.' end, v_nombre));
end $$;
revoke all on function public.conta_crm_cliente_decidir(uuid, uuid, text) from public, anon;
grant execute on function public.conta_crm_cliente_decidir(uuid, uuid, text) to authenticated, service_role;
