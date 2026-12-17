-- supabase/migrations/20261217T2050_dy45z0_recibidas_ue.sql
-- cambia: public.supplier · prueba: supabase/staging/sql/20261217_dy45z0_recibidas_ue_prueba.sql
-- cambia: public.supplier_invoice · prueba: supabase/staging/sql/20261217_dy45z0_recibidas_ue_prueba.sql
--
-- UE1 · Proveedores de la UE y sus recibidas, como las lleva ERP10 (Julio, 17/12: «Si, hazlo»).
--
-- Lo que pasaba: las fichas de GoCardless SAS (FR…), TeamViewer Germany (DE…) y Google Cloud EMEA (IE…) que vinieron de
-- ERP10 tienen país ES y ningún tipo de NIF: Sumied las trataba como «Operaciones interiores». Y sus recibidas leídas del
-- PDF de un autónomo (Drive o correo) entraban con lo que dice el papel: GoCardless sin IVA (fuera del 303) y TeamViewer y
-- Google con un 21 % «español» que se deducía como soportado interior. ERP10 las lleva (medido en las traídas de Anny
-- de 2025 y 2026) como adquisición intracomunitaria de servicios con autoliquidación: la base es el total de la factura y
-- el IVA al 21 % se devenga y se deduce ([10]/[11] y [36]/[37]); el 303 de autónomos ya las reconoce así (IVA1b, 0800).
--
-- Esta tanda:
--   1. _conta_pais_ue_del_nif: el país de la UE (distinto de España) que dicen las dos letras de un NIF-IVA.
--   2. Disparador en supplier: un NIF-IVA de otro país de la UE con país vacío o ES pone el país y «NIF-IVA europeo».
--      Corrige las fichas que hoy están mal (4 en producción: medido el 17/12), con su rastro para la vuelta atrás.
--   3. _conta_recibida_ue + disparador diferido en supplier_invoice: una recibida de un autónomo en estimación, de un
--      proveedor de la UE, sin guardar en los libros, no traída y sin tipo de operación, queda como intracomunitaria de
--      servicios autoliquidada (como ERP10). Lo leído del papel se guarda en conta_recibida_ue (su porqué y la vuelta
--      atrás). Corrige las 5 de Anny que están por revisar (ninguna guardada en los libros ni validada).
-- Sociedades: no cambia nada de sus recibidas; su asiento ya autoliquida por la ficha (ahora bien puesta).
--
-- Cambia filas de lo que existe (4 proveedores y 5 recibidas): va con «autorizo». Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261217T2050_dy45z0_recibidas_ue.down.sql
-- Prueba: supabase/staging/sql/20261217_dy45z0_recibidas_ue_prueba.sql

-- 1 · El país de la UE de un NIF-IVA -------------------------------------------------------------------------------------
create or replace function public._conta_pais_ue_del_nif(p_nif text) returns text
language sql immutable set search_path = public as $$
  -- Dos letras de un Estado de la UE (no España) y detrás de 2 a 13 cifras o letras. Grecia firma EL y su país es GR.
  -- Un NIF español nunca empieza por dos letras (B12345678, X1234567L), así que no se confunde.
  select case when x ~ '^(AT|BE|BG|CY|CZ|DE|DK|EE|EL|GR|FI|FR|HR|HU|IE|IT|LT|LU|LV|MT|NL|PL|PT|RO|SE|SI|SK)[0-9A-Z]{2,13}$'
              then case left(x, 2) when 'EL' then 'GR' else left(x, 2) end end
    from (select upper(regexp_replace(coalesce(p_nif, ''), '[^A-Za-z0-9]', '', 'g')) as x) n
$$;
revoke all on function public._conta_pais_ue_del_nif(text) from public, anon;
grant execute on function public._conta_pais_ue_del_nif(text) to authenticated;

-- 2 · La ficha del proveedor -----------------------------------------------------------------------------------------------
create table if not exists public.conta_proveedor_ue_puesto (
  supplier_id uuid primary key,
  account_id uuid not null,
  country_code_antes text,
  tax_id_type_antes text,
  puesto_at timestamptz not null default now()
);
alter table public.conta_proveedor_ue_puesto enable row level security;
revoke all on public.conta_proveedor_ue_puesto from public, anon, authenticated;

create or replace function public.tg_conta_proveedor_ue() returns trigger
language plpgsql set search_path = public as $$
declare v text := public._conta_pais_ue_del_nif(new.tax_id);
begin
  if v is not null and coalesce(nullif(btrim(new.country_code), ''), 'ES') = 'ES' then
    new.country_code := v;
    if new.tax_id_type is null or new.tax_id_type = 'nif_es' then new.tax_id_type := 'vat_eu'; end if;
  end if;
  return new;
end $$;
revoke all on function public.tg_conta_proveedor_ue() from public, anon, authenticated;

drop trigger if exists conta_proveedor_ue on public.supplier;
create trigger conta_proveedor_ue before insert or update of tax_id, country_code on public.supplier
  for each row execute function public.tg_conta_proveedor_ue();

-- Las que hoy están mal: su rastro y, con el disparador, su país y su tipo de NIF.
insert into public.conta_proveedor_ue_puesto (supplier_id, account_id, country_code_antes, tax_id_type_antes)
select s.id, s.account_id, s.country_code, s.tax_id_type
  from public.supplier s
 where public._conta_pais_ue_del_nif(s.tax_id) is not null and coalesce(nullif(btrim(s.country_code), ''), 'ES') = 'ES'
on conflict (supplier_id) do nothing;
update public.supplier s set tax_id = s.tax_id
  from public.conta_proveedor_ue_puesto p
 where p.supplier_id = s.id and p.account_id = s.account_id;

-- 3 · La recibida de un autónomo -------------------------------------------------------------------------------------------
create table if not exists public.conta_recibida_ue (
  invoice_id uuid primary key references public.supplier_invoice(id) on delete cascade,
  account_id uuid not null,
  company_id uuid not null,
  pais text not null,
  -- Lo que decía el papel (cabecera y su IVA por tipo), para decirlo y para la vuelta atrás.
  base_antes numeric not null,
  cuota_antes numeric not null,
  issuer_tax_id_antes text,
  impuestos_antes jsonb not null default '[]'::jsonb,
  base numeric not null,
  cuota numeric not null,
  porque text not null,
  puesto_at timestamptz not null default now()
);
alter table public.conta_recibida_ue enable row level security;
revoke all on public.conta_recibida_ue from public, anon;
grant select on public.conta_recibida_ue to authenticated;
drop policy if exists conta_recibida_ue_ver on public.conta_recibida_ue;
create policy conta_recibida_ue_ver on public.conta_recibida_ue for select to authenticated using (public.belongs_to_account(account_id));

create or replace function public._conta_recibida_ue(p_invoice uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  v public.supplier_invoice;
  s public.supplier;
  v_pais text;
  v_base numeric;
  v_cuota numeric;
  v_porque text;
begin
  select * into v from public.supplier_invoice where id = p_invoice for update;
  if v.id is null or v.company_id is null or v.supplier_id is null then return null; end if;
  -- Solo un autónomo en estimación (el 303 de los libros); una sociedad la autoliquida su asiento, por la ficha.
  if not public._conta_303_estimacion(v.company_id) then return null; end if;
  -- Lo decidido no se toca: con tipo de operación, traída de ERP10, guardada en los libros, anulada o descartada.
  if v.vat_operation is not null or v.source = 'traida' or v.discarded_at is not null or v.status in ('anulada', 'descartada') then return null; end if;
  if exists (select 1 from public.conta_estimacion_grupo g where g.account_id = v.account_id and g.company_id = v.company_id
                                                             and g.documento = 'recibida' and g.documento_id = v.id) then return null; end if;
  if exists (select 1 from public.conta_recibida_ue x where x.invoice_id = v.id) then return null; end if;
  select * into s from public.supplier where id = v.supplier_id and account_id = v.account_id;
  if s.id is null then return null; end if;
  v_pais := coalesce(public._conta_pais_ue_del_nif(s.tax_id),
                     case when s.tax_id_type = 'vat_eu' and s.country_code in ('AT', 'BE', 'BG', 'CY', 'CZ', 'DE', 'DK', 'EE', 'GR', 'FI', 'FR', 'HR', 'HU',
                       'IE', 'IT', 'LT', 'LU', 'LV', 'MT', 'NL', 'PL', 'PT', 'RO', 'SE', 'SI', 'SK') then s.country_code end);
  if v_pais is null or v.grand_total is null or v.grand_total = 0 then return null; end if;

  -- Como ERP10: la base es lo que se paga (el total, más la retención si la hubiera) y el IVA autoliquidado, el 21 %.
  v_base := v.grand_total + coalesce(v.withholding_amount, 0);
  v_cuota := round(v_base * 0.21, 2);
  v_porque := format('%s es de %s (NIF-IVA %s): adquisición intracomunitaria de servicios. El IVA lo declaras tú (autoliquidación al 21 %%), como lo lleva ERP10%s.',
    coalesce(s.name, 'El proveedor'), v_pais, s.tax_id,
    case when coalesce(v.tax_total, 0) <> 0
         then format('. El papel traía %s € de IVA español que no se deduce: va a la base', replace(to_char(v.tax_total, 'FM999999990.00'), '.', ','))
         else '' end);

  insert into public.conta_recibida_ue (invoice_id, account_id, company_id, pais, base_antes, cuota_antes, issuer_tax_id_antes, impuestos_antes, base, cuota, porque)
  values (v.id, v.account_id, v.company_id, v_pais, coalesce(v.tax_base_total, 0), coalesce(v.tax_total, 0), v.issuer_tax_id,
          coalesce((select jsonb_agg(jsonb_build_object('tax_rate_id', t.tax_rate_id, 'vat_pct', t.vat_pct, 'base', t.base, 'vat_amount', t.vat_amount,
                                                        'surcharge_pct', t.surcharge_pct, 'surcharge_amount', t.surcharge_amount, 'import_position', t.import_position)
                                     order by t.import_position nulls last, t.created_at)
                      from public.supplier_invoice_tax t where t.supplier_invoice_id = v.id), '[]'::jsonb),
          v_base, v_cuota, v_porque);

  delete from public.supplier_invoice_tax where supplier_invoice_id = v.id;
  insert into public.supplier_invoice_tax (account_id, supplier_invoice_id, vat_pct, base, vat_amount, import_position)
  values (v.account_id, v.id, 21, v_base, v_cuota, 1);
  update public.supplier_invoice
     set vat_operation = 'intra_servicios', tax_base_total = v_base, tax_total = v_cuota,
         issuer_tax_id = coalesce(nullif(btrim(issuer_tax_id), ''), s.tax_id), updated_at = now()
   where id = v.id;
  return v_porque;
end $$;
revoke all on function public._conta_recibida_ue(uuid) from public, anon, authenticated;

create or replace function public.tg_conta_recibida_ue() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.vat_operation is null and new.supplier_id is not null and new.source is distinct from 'traida' then
    begin
      perform public._conta_recibida_ue(new.id);
    exception when others then
      -- Nunca para la llegada: si algo falla, la factura entra como antes y se queda por revisar.
      raise warning 'UE1: la recibida % no se ha podido poner como intracomunitaria: %', new.id, sqlerrm;
    end;
  end if;
  return null;
end $$;
revoke all on function public.tg_conta_recibida_ue() from public, anon, authenticated;

drop trigger if exists conta_recibida_ue on public.supplier_invoice;
create constraint trigger conta_recibida_ue after insert or update of supplier_id on public.supplier_invoice
  deferrable initially deferred for each row execute function public.tg_conta_recibida_ue();

-- Las que hoy esperan (5 de Anny, medidas el 17/12): las mismas reglas.
do $$
declare x record; n int := 0;
begin
  for x in
    select si.id from public.supplier_invoice si
      join public.supplier s on s.id = si.supplier_id and s.account_id = si.account_id
     where si.vat_operation is null and si.source is distinct from 'traida' and si.discarded_at is null
       and si.status not in ('anulada', 'descartada') and public._conta_pais_ue_del_nif(s.tax_id) is not null
  loop
    if public._conta_recibida_ue(x.id) is not null then n := n + 1; end if;
  end loop;
  raise notice 'UE1: % recibidas puestas como intracomunitarias autoliquidadas.', n;
end $$;
