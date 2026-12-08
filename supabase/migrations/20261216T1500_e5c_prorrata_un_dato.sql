-- supabase/migrations/20261216T1500_e5c_prorrata_un_dato.sql
--
-- E5c · La prorrata del IVA en UN solo dato, como ERP10 (decisión de Julio, 08/12; plan claude/plan_e5_parametros_series_07-12.md).
-- Hasta hoy había dos: company.vat_prorrata_pct (K13r, 0950: el % que aplican las recibidas) y company_tax_profile.vat_prorata
-- con su vat_prorata_pct (C00: lo que mira el 303, el despacho y la ficha del proveedor). Se queda el SEGUNDO, porque:
--   · es el perfil fiscal de la empresa (una fila por empresa), donde están el criterio de caja y el SII, que ya se cambian
--     en Definiciones › Parámetros › Parametrización (E5b): la prorrata va con ellos, como en ERP10;
--   · ya tiene la forma de ERP10: la casilla «Aplicar prorrata I.V.A.» (vat_prorata) y, al marcarla, su % (vat_prorata_pct, lo
--     que añade Sumied);
--   · lo leen ya el 303 (conta_impuesto_303_calcular), el trimestre del despacho y la ficha del proveedor: solo hay que mover
--     las recibidas, no el 303.
--
-- Qué hace:
--   1. Pasa a company_tax_profile los % que haya en company.vat_prorrata_pct. PARA si una empresa los tiene distintos en los
--      dos sitios, o si el perfil tiene la casilla sin % (o un % sin la casilla): eso lo decide Julio, no esta migración.
--      Medido en producción el 08/12 (solo lectura): 10 empresas, ninguna con vat_prorrata_pct ni con vat_prorata: mueve 0.
--   2. La casilla y el % van a la par (company_tax_profile_prorrata_a_la_par): marcada, con un % de 0 a menos de 100; sin
--      marcar, sin %. El 100 % es no tener prorrata.
--   3. conta_recibida_prorrata (la casilla de la recibida) lee el perfil fiscal.
--   4. conta_empresa_prorrata (la que guardaba «Tus impuestos», que ya no la llama) escribe en el perfil fiscal mientras el
--      front de antes siga publicado; se quita en la tanda siguiente, con la columna vieja.
--   5. company.vat_prorrata_pct se queda sin leer ni escribir por nadie: se borra en la SEGUNDA tanda (E5c-2), en cuanto el
--      front de esta rama esté publicado (borrar va en dos pasos: CLAUDE.md, «Destruir o mover»).
--
-- cambia: public.company_tax_profile · prueba: supabase/staging/sql/20261216_e5c_prorrata_un_dato_prueba.sql
-- cambia: public.conta_recibida_prorrata · prueba: supabase/staging/sql/20261216_e5c_prorrata_un_dato_prueba.sql
-- cambia: public.conta_empresa_prorrata · prueba: supabase/staging/sql/20261216_e5c_prorrata_un_dato_prueba.sql
--   Las dos funciones, con la MISMA firma; respaldo antes, para la vuelta atrás. Ninguna está en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261216T1500_e5c_prorrata_un_dato.down.sql

-- 1 · Los % de la columna vieja, al perfil fiscal (o para, si no cuadran).
do $$
declare v_mal text;
begin
  select string_agg(format('%s (%s): company %s, perfil %s/%s', coalesce(c.legal_name, c.id::text), c.account_id,
                           c.vat_prorrata_pct, tp.vat_prorata, tp.vat_prorata_pct), '; ')
    into v_mal
    from public.company c join public.company_tax_profile tp on tp.company_id = c.id
   where c.vat_prorrata_pct is not null and tp.vat_prorata and tp.vat_prorata_pct is distinct from c.vat_prorrata_pct;
  if v_mal is not null then
    raise exception 'E5c: la prorrata está distinta en los dos sitios, y no se elige sola: %', v_mal;
  end if;
  select string_agg(format('%s (%s): casilla %s, %% %s', coalesce(c.legal_name, c.id::text), c.account_id, tp.vat_prorata, tp.vat_prorata_pct), '; ')
    into v_mal
    from public.company_tax_profile tp join public.company c on c.id = tp.company_id
   where c.vat_prorrata_pct is null
     and not ((not tp.vat_prorata and tp.vat_prorata_pct is null) or (tp.vat_prorata and tp.vat_prorata_pct is not null and tp.vat_prorata_pct < 100));
  if v_mal is not null then
    raise exception 'E5c: perfiles con la casilla de la prorrata y su %% sin cuadrar, y no se arreglan solos: %', v_mal;
  end if;
end $$;

insert into public.company_tax_profile (company_id, account_id)
select c.id, c.account_id from public.company c
 where c.vat_prorrata_pct is not null and c.vat_prorrata_pct < 100
   and not exists (select 1 from public.company_tax_profile tp where tp.company_id = c.id)
on conflict (company_id) do nothing;

update public.company_tax_profile tp
   set vat_prorata = true, vat_prorata_pct = c.vat_prorrata_pct
  from public.company c
 where c.id = tp.company_id and c.vat_prorrata_pct is not null and c.vat_prorrata_pct < 100
   and (not tp.vat_prorata or tp.vat_prorata_pct is distinct from c.vat_prorrata_pct);

-- 2 · La casilla y su %, a la par. (Se quita antes por si el fichero pasa dos veces: la prueba de staging lo vuelve a pasar.)
alter table public.company_tax_profile drop constraint if exists company_tax_profile_prorrata_a_la_par;
alter table public.company_tax_profile add constraint company_tax_profile_prorrata_a_la_par
  check ((not vat_prorata and vat_prorata_pct is null) or (vat_prorata and vat_prorata_pct is not null and vat_prorata_pct < 100));
comment on column public.company_tax_profile.vat_prorata is
  'E5c · «Aplicar prorrata I.V.A.» (ERP10, Definiciones › Parámetros › Parametrización). El ÚNICO dato de la prorrata: lo leen las recibidas, el 303 y el despacho. Marcada, con su % (vat_prorata_pct).';
comment on column public.company_tax_profile.vat_prorata_pct is
  'E5c · El % de prorrata del año (de 0 a menos de 100), solo con vat_prorata marcada (lo pide Sumied; ERP10 no). Lo aplica cada recibida con «Prorrata I.V.A.» marcada, salvo que tenga su propio % deducible.';
comment on column public.company.vat_prorrata_pct is
  'E5c · SIN USO: la prorrata está en company_tax_profile (vat_prorata y vat_prorata_pct). Se borra en la tanda siguiente (E5c-2).';
comment on column public.supplier_invoice.vat_prorrata is
  'K13r · La casilla «Prorrata I.V.A.» (como ERP10): marcada, la factura deduce el % de prorrata de su empresa (company_tax_profile.vat_prorata_pct, E5c). Su propio vat_deductible_pct manda. Vacío = sin marcar.';

-- 3 · La casilla de la recibida: el % de la empresa, del perfil fiscal.
select public._respaldar_funcion('public.conta_recibida_prorrata(uuid,boolean,text)', '20261216T1500_e5c_prorrata_un_dato');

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
  select case when tp.vat_prorata then tp.vat_prorata_pct end into v_pct
    from public.company_tax_profile tp where tp.company_id = v_f.company_id;
  return jsonb_build_object('guardado', true, 'asiento_quitado', v_quitados > 0, 'texto',
    case when not v_si then 'Guardado: sin prorrata en esta factura.'
         when v_pct is null then 'Guardado: «Prorrata I.V.A.» marcada. Tu empresa no tiene prorrata (Definiciones › Parámetros), así que se deduce todo el IVA.'
         when v_f.vat_deductible_pct is not null then format('Guardado: «Prorrata I.V.A.» marcada. Manda su propio %% deducible (%s %%), no la prorrata.', replace(rtrim(rtrim(v_f.vat_deductible_pct::text, '0'), '.'), '.', ','))
         else format('Guardado: «Prorrata I.V.A.» marcada: se deduce el %s %% de su IVA y lo demás va a su cuenta de gasto.', replace(rtrim(rtrim(v_pct::text, '0'), '.'), '.', ',')) end
    || case when v_quitados > 0 then ' Su asiento propuesto se ha quitado para proponerlo otra vez con lo nuevo.' else '' end);
end $$;

-- 4 · La de «Tus impuestos» (el front de esta rama ya no la llama): mientras siga publicado el de antes, escribe en el perfil.
select public._respaldar_funcion('public.conta_empresa_prorrata(uuid,numeric)', '20261216T1500_e5c_prorrata_un_dato');

create or replace function public.conta_empresa_prorrata(p_company uuid, p_pct numeric)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_c public.company;
  v_tp public.company_tax_profile;
  v_pct numeric := round(p_pct, 2);
begin
  select * into v_c from public.company where id = p_company;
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
  insert into public.company_tax_profile (company_id, account_id) values (v_c.id, v_c.account_id) on conflict (company_id) do nothing;
  select * into v_tp from public.company_tax_profile where company_id = v_c.id for update;
  if v_pct is not distinct from (case when v_tp.vat_prorata then v_tp.vat_prorata_pct end) then
    return jsonb_build_object('pct', v_pct, 'texto', 'No había nada que guardar: la prorrata ya estaba así.');
  end if;
  update public.company_tax_profile set vat_prorata = v_pct is not null, vat_prorata_pct = v_pct, updated_by = auth.uid()
   where company_id = v_c.id;
  return jsonb_build_object('pct', v_pct, 'texto',
    case when v_pct is null then format('Sin prorrata en %s: sus recibidas deducen todo su IVA.', coalesce(v_c.legal_name, 'la empresa'))
         else format('Prorrata del %s %% en %s: las recibidas con «Prorrata I.V.A.» marcada deducen ese %% de su IVA; lo demás va a su cuenta de gasto.',
                     replace(rtrim(rtrim(v_pct::text, '0'), '.'), '.', ','), coalesce(v_c.legal_name, 'la empresa')) end
    || ' Las ya contabilizadas no cambian. Desde ahora se cambia en Definiciones › Parámetros.');
end $$;
