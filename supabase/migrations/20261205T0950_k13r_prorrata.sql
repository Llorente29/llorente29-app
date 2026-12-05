-- supabase/migrations/20261205T0950_k13r_prorrata.sql
--
-- K13r · La prorrata del IVA, como ERP10 (Julio, 05/12: «QBO deduce todo su IVA, pero otros clientes aplicarán
-- prorrata»). SOLO AÑADE: dos columnas vacías y dos funciones nuevas.
--
--   1. company.vat_prorrata_pct («% de prorrata» de la empresa, en su configuración: el sitio de ERP10 en Definiciones ›
--      Parámetros). Vacío = sin prorrata: se deduce el 100 %. De 0 a 100.
--   2. supplier_invoice.vat_prorrata (la casilla «Prorrata I.V.A.» de la recibida, maqueta 17c). Vacío = sin marcar.
--      Marcada, la factura deduce de su IVA el % de prorrata de su empresa; lo no deducible va a la cuenta de gasto,
--      igual que hoy con vat_deductible_pct (K11a). El % de IVA deducible propio de la factura («Otros datos», el coche
--      al 50 %) manda sobre la prorrata. Sin prorrata en la empresa, la casilla no cambia nada. Lo calcula la propuesta
--      del asiento (propuestasLibroService), como el % deducible.
--   3. conta_empresa_prorrata(empresa, %): pone o quita el % de la empresa (quien administra la cuenta). Vacío: sin
--      prorrata. Lo dice con contenido (regla 8).
--   4. conta_recibida_prorrata(factura, sí/no, quién): marca o desmarca la casilla de una recibida sin contabilizar, con
--      las mismas puertas que «Otros datos» (de tu cuenta, ni anulada ni descartada, sin contabilizar), su rastro en
--      supplier_invoice_change y el asiento propuesto quitado para proponerlo otra vez.
--
-- No escribe en ninguna fila que exista: las columnas salen vacías (ninguna empresa con prorrata, ninguna recibida
-- marcada), así que ningún asiento ni ningún 303 cambia. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261205T0950_k13r_prorrata.down.sql

alter table public.company add column if not exists vat_prorrata_pct numeric(5,2)
  constraint company_vat_prorrata_pct_check check (vat_prorrata_pct between 0 and 100);
comment on column public.company.vat_prorrata_pct is
  'K13r · % de prorrata del IVA de la empresa (de 0 a 100). Vacío = sin prorrata (se deduce el 100 %). Lo aplica cada recibida con «Prorrata I.V.A.» marcada (supplier_invoice.vat_prorrata), salvo que tenga su propio % deducible.';
alter table public.supplier_invoice add column if not exists vat_prorrata boolean;
comment on column public.supplier_invoice.vat_prorrata is
  'K13r · La casilla «Prorrata I.V.A.» (como ERP10): marcada, la factura deduce el % de prorrata de su empresa (company.vat_prorrata_pct). Su propio vat_deductible_pct manda. Vacío = sin marcar.';

create or replace function public.conta_empresa_prorrata(p_company uuid, p_pct numeric)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_c public.company;
  v_pct numeric := round(p_pct, 2);
begin
  select * into v_c from public.company where id = p_company for update;
  if v_c.id is null or not public.belongs_to_account(v_c.account_id) then
    raise exception 'Esa empresa no es de tu cuenta.' using errcode = '42501';
  end if;
  if not public.current_user_is_admin_or_manager_of(v_c.account_id) then
    raise exception 'La prorrata de la empresa la cambia quien administra la cuenta.' using errcode = '42501';
  end if;
  if v_pct is not null and (v_pct < 0 or v_pct > 100) then
    raise exception 'La prorrata va de 0 a 100 (es %).', replace(rtrim(rtrim(v_pct::text, '0'), '.'), '.', ',') using errcode = '22023';
  end if;
  if v_pct = 100 then v_pct := null; end if;   -- el 100 % es no tener prorrata
  if v_pct is not distinct from v_c.vat_prorrata_pct then
    return jsonb_build_object('pct', v_pct, 'texto', 'No había nada que guardar: la prorrata ya estaba así.');
  end if;
  update public.company set vat_prorrata_pct = v_pct where id = v_c.id;
  return jsonb_build_object('pct', v_pct, 'texto',
    case when v_pct is null then format('Sin prorrata en %s: sus recibidas deducen todo su IVA.', coalesce(v_c.legal_name, 'la empresa'))
         else format('Prorrata del %s %% en %s: las recibidas con «Prorrata I.V.A.» marcada deducen ese %% de su IVA; lo demás va a su cuenta de gasto.',
                     replace(rtrim(rtrim(v_pct::text, '0'), '.'), '.', ','), coalesce(v_c.legal_name, 'la empresa')) end
    || ' Las ya contabilizadas no cambian.');
end $$;
revoke all on function public.conta_empresa_prorrata(uuid, numeric) from public, anon;
grant execute on function public.conta_empresa_prorrata(uuid, numeric) to authenticated;
comment on function public.conta_empresa_prorrata(uuid, numeric) is
  'K13r · Pone (o quita, con vacío o 100) el % de prorrata del IVA de una empresa de tu cuenta. Solo quien administra la cuenta.';

create or replace function public.conta_recibida_prorrata(p_invoice uuid, p_si boolean, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_f public.supplier_invoice;
  v_quien text := coalesce(nullif(trim(p_quien_nombre), ''), public.conta_nombre_actor(), 'una persona');
  v_si boolean := coalesce(p_si, false);
  v_pct numeric;
  v_quitados int := 0;
begin
  select * into v_f from public.supplier_invoice where id = p_invoice for update;
  if v_f.id is null or not public.belongs_to_account(v_f.account_id) then
    raise exception 'Esa factura no es de tu cuenta.' using errcode = '42501';
  end if;
  if v_f.status in ('anulada', 'descartada') then
    raise exception 'Está %: no se cambia.', v_f.status using errcode = '22023';
  end if;
  if exists (select 1 from public.journal_entry e where e.account_id = v_f.account_id and e.source_type = 'supplier_invoice'
                and e.source_id = v_f.id and e.status = 'validado') then
    raise exception 'Ya está contabilizada: para cambiarla, anula su asiento.' using errcode = '22023';
  end if;
  if v_si = coalesce(v_f.vat_prorrata, false) then
    return jsonb_build_object('guardado', false, 'texto', 'No había nada que guardar: la casilla ya estaba así.', 'asiento_quitado', false);
  end if;
  update public.supplier_invoice set vat_prorrata = case when v_si then true else null end, updated_at = now() where id = v_f.id;
  delete from public.journal_entry e
   where e.account_id = v_f.account_id and e.source_type = 'supplier_invoice' and e.source_id = v_f.id and e.status in ('propuesto', 'borrador');
  get diagnostics v_quitados = row_count;
  insert into public.supplier_invoice_change (account_id, supplier_invoice_id, by_name, what, cambios)
  values (v_f.account_id, v_f.id, v_quien, 'guardar',
          jsonb_build_array(jsonb_build_object('campo', 'prorrata', 'antes', coalesce(v_f.vat_prorrata, false), 'ahora', v_si)));
  select c.vat_prorrata_pct into v_pct from public.company c where c.id = v_f.company_id;
  return jsonb_build_object('guardado', true, 'asiento_quitado', v_quitados > 0, 'texto',
    case when not v_si then 'Guardado: sin prorrata en esta factura.'
         when v_pct is null then 'Guardado: «Prorrata I.V.A.» marcada. Tu empresa no tiene prorrata, así que se deduce todo el IVA.'
         when v_f.vat_deductible_pct is not null then format('Guardado: «Prorrata I.V.A.» marcada. Manda su propio %% deducible (%s %%), no la prorrata.', replace(rtrim(rtrim(v_f.vat_deductible_pct::text, '0'), '.'), '.', ','))
         else format('Guardado: «Prorrata I.V.A.» marcada: se deduce el %s %% de su IVA y lo demás va a su cuenta de gasto.', replace(rtrim(rtrim(v_pct::text, '0'), '.'), '.', ',')) end
    || case when v_quitados > 0 then ' Su asiento propuesto se ha quitado para proponerlo otra vez con lo nuevo.' else '' end);
end $$;
revoke all on function public.conta_recibida_prorrata(uuid, boolean, text) from public, anon;
grant execute on function public.conta_recibida_prorrata(uuid, boolean, text) to authenticated;
comment on function public.conta_recibida_prorrata(uuid, boolean, text) is
  'K13r · Marca o desmarca «Prorrata I.V.A.» en una recibida sin contabilizar de tu cuenta; deja su rastro y quita el asiento propuesto.';
