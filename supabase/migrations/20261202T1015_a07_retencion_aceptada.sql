-- supabase/migrations/20261202T1015_a07_retencion_aceptada.sql
--
-- A07 (Julio, 02/12) · «Está bien así, facturar»: cuando lo cobrado da una retención que no es la de sus facturas de 2026 para ese
-- servicio (el aviso de «Cliente que paga sin recibo»), una persona puede decir que está bien así. Se guarda por cobro de GoCardless,
-- con o sin retención y la base que vio al aceptarlo: vale solo mientras lo cobrado siga dando esa misma (si no, vuelve el aviso).
--   · conta_cegid_retencion_aceptada (AÑADE): una fila por cobro.
--   · conta_cegid_aceptar_retencion (AÑADE): la escribe, solo quien puede en la gestoría, y devuelve lo que ha hecho, con sus cifras.
-- SOLO AÑADE. Nada en el camino del pedido. Vuelta atrás: supabase/vuelta-atras/20261202T1015_a07_retencion_aceptada.down.sql

create table if not exists public.conta_cegid_retencion_aceptada (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.company(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  gc_id text not null,
  con_retencion boolean not null,
  base_cent integer not null check (base_cent > 0),
  quien text,
  at timestamptz not null default now(),
  unique (company_id, gc_id)
);
comment on table public.conta_cegid_retencion_aceptada is
  'A07 · «Está bien así, facturar»: la retención de un cobro de GoCardless que aceptó una persona aunque no sea la de sus facturas de 2026. Vale mientras lo cobrado dé la misma.';
alter table public.conta_cegid_retencion_aceptada enable row level security;
drop policy if exists conta_cegid_retencion_aceptada_leer on public.conta_cegid_retencion_aceptada;
create policy conta_cegid_retencion_aceptada_leer on public.conta_cegid_retencion_aceptada for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_cegid_retencion_aceptada from anon;
grant select on public.conta_cegid_retencion_aceptada to authenticated;
grant all on public.conta_cegid_retencion_aceptada to service_role;

create or replace function public.conta_cegid_aceptar_retencion(p_company uuid, p_gc_id text, p_con boolean, p_base_cent integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $aceptar$
declare
  v_cuenta uuid := public._conta_gestoria_puede(p_company);
  v_total integer; v_iva integer; v_ret integer;
begin
  if p_con is null or p_base_cent is null or p_base_cent <= 0 then raise exception 'Falta si va con retención o su base.' using errcode = '22023'; end if;
  select round(importe * 100)::int into v_total from public.conta_gc_cobro where company_id = p_company and gc_id = p_gc_id and estado in ('confirmed', 'paid_out');
  if v_total is null then raise exception 'Ese cobro no está cobrado en lo leído de GoCardless.' using errcode = 'P0002'; end if;
  v_iva := round(p_base_cent * 21 / 100.0)::int;
  v_ret := case when p_con then round(p_base_cent * 15 / 100.0)::int else 0 end;
  if p_base_cent + v_iva - v_ret <> v_total then
    raise exception 'La base % € % retención no da lo cobrado (% €): vuelve a leer y mira el caso.', replace(to_char(p_base_cent / 100.0, 'FM9999990.00'), '.', ','),
      case when p_con then 'con' else 'sin' end, replace(to_char(v_total / 100.0, 'FM9999990.00'), '.', ',') using errcode = '22023';
  end if;
  insert into public.conta_cegid_retencion_aceptada (company_id, account_id, gc_id, con_retencion, base_cent, quien)
  values (p_company, v_cuenta, p_gc_id, p_con, p_base_cent, public.conta_nombre_actor())
  on conflict (company_id, gc_id) do update set con_retencion = excluded.con_retencion, base_cent = excluded.base_cent, quien = excluded.quien, at = now();
  return jsonb_build_object('frase', format('Se factura así: base %s €, %s, total %s €. Ya está en las facturas del mes.',
    replace(to_char(p_base_cent / 100.0, 'FM9999990.00'), '.', ','), case when p_con then format('retención %s €', replace(to_char(v_ret / 100.0, 'FM9999990.00'), '.', ',')) else 'sin retención' end,
    replace(to_char(v_total / 100.0, 'FM9999990.00'), '.', ',')));
end $aceptar$;
comment on function public.conta_cegid_aceptar_retencion(uuid, text, boolean, integer) is
  'A07 · «Está bien así, facturar»: acepta la retención que da lo cobrado de un cobro de GoCardless (comprueba base + IVA − retención = lo cobrado). Solo quien puede en la gestoría.';
revoke all on function public.conta_cegid_aceptar_retencion(uuid, text, boolean, integer) from public, anon;
grant execute on function public.conta_cegid_aceptar_retencion(uuid, text, boolean, integer) to authenticated;
