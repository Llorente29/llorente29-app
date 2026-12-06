-- supabase/migrations/20261211T0930_a01b_activar_empresa.sql
--
-- A01b · Las empresas inactivas se ven y se activan (Julio, 05/12 22:15, con SIHANA LAEL SL recién importada:
-- «¿y dónde puedo verlo?»). La empresa traída con «Importación empresa» entra INACTIVA (A01); hasta hoy no salía en
-- ningún sitio. Ahora sale en el selector de empresa («Inactivas»), en Clientes del despacho y en Importación
-- empresa; se abre para mirarla y se activa desde allí.
--   · conta_activar_empresa(p_company): pone is_active = true, con confirmación en pantalla; solo un administrador
--     o encargado de la cuenta de la empresa. Deja quién y cuándo en conta_empresa_activada. No activa una que aún se
--     está importando ni una cuya importación falló (esa se vuelve a importar o se elimina).
--   · Una empresa inactiva no entra en nada que se facture ni en la pasada de la noche (ya filtraban is_active).
-- Solo AÑADE: una tabla y una función. No cambia nada de lo que hay.
--
-- Vuelta atrás: supabase/vuelta-atras/20261211T0930_a01b_activar_empresa.down.sql

create table if not exists public.conta_empresa_activada (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  activada_en timestamptz not null default now(),
  activada_por uuid,
  activada_por_nombre text
);
create index if not exists conta_empresa_activada_empresa on public.conta_empresa_activada (company_id, activada_en desc);
alter table public.conta_empresa_activada enable row level security;
drop policy if exists conta_empresa_activada_leer on public.conta_empresa_activada;
create policy conta_empresa_activada_leer on public.conta_empresa_activada for select to authenticated
  using (public.belongs_to_account(account_id));
comment on table public.conta_empresa_activada is
  'A01b: quién activó una empresa inactiva (la traída de ERP10 con «Importación empresa») y cuándo.';

create or replace function public.conta_activar_empresa(p_company uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_acc uuid; v_activa boolean; v_nombre text; v_quien text; v_cuando timestamptz := now();
begin
  select c.account_id, coalesce(c.is_active, true), coalesce(nullif(btrim(c.legal_name), ''), c.trade_name)
    into v_acc, v_activa, v_nombre
    from public.company c where c.id = p_company for update;
  if v_acc is null then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if auth.uid() is not null and not public.current_user_is_admin_or_manager_of(v_acc) then
    raise exception 'Solo un administrador o un encargado del despacho puede activar una empresa.' using errcode = '42501';
  end if;
  if v_activa then
    return jsonb_build_object('company_id', p_company, 'nombre', v_nombre, 'ya', true);
  end if;
  if exists (select 1 from public.conta_erp10_empresa_importada r where r.company_id = p_company and r.estado = 'importando') then
    raise exception '% aún se está importando: se activa cuando termine.', v_nombre using errcode = '55000';
  end if;
  if exists (select 1 from public.conta_erp10_empresa_importada r where r.company_id = p_company and r.estado = 'fallida')
     and not exists (select 1 from public.conta_erp10_empresa_importada r where r.company_id = p_company and r.estado = 'importada') then
    raise exception 'La importación de % falló: vuelve a importarla o elimínala antes de activarla.', v_nombre using errcode = '55000';
  end if;
  v_quien := public.conta_nombre_actor();
  update public.company set is_active = true where id = p_company;
  insert into public.conta_empresa_activada (account_id, company_id, activada_en, activada_por, activada_por_nombre)
  values (v_acc, p_company, v_cuando, auth.uid(), v_quien);
  return jsonb_build_object('company_id', p_company, 'nombre', v_nombre, 'ya', false, 'activada_en', v_cuando, 'activada_por_nombre', v_quien);
end $$;
revoke all on function public.conta_activar_empresa(uuid) from public, anon;
grant execute on function public.conta_activar_empresa(uuid) to authenticated;
