-- supabase/migrations/20261219T1430_2owdv2_349a1_operaciones_ue.sql
-- cambia: public.conta_impuesto_reglas · prueba: supabase/staging/sql/20261219_349a1_prueba.sql
-- cambia: public.tax_return_check · prueba: supabase/staging/sql/20261219_349a1_prueba.sql
--
-- 349a1 · El 349 (operaciones con la UE) desde los libros, común a autónomos y sociedades.
-- Especificación: /mnt/project-files/autonomos/349/349a_especificacion.md (REGLA 1: el 349 de un periodo = lo que entró en la
-- casilla [10] del 303 de ese periodo, que es lo de ERP10).
--   1. conta_impuesto_reglas · el recuento de operaciones con la UE sale de los apuntes del 303 (conta_libro_apuntes_anio) y no de
--      vat_book_entry, donde no están los documentos de ERP10 de un autónomo en estimación: Anny tiene compras UE cada mes y no
--      tenía el 349. Misma firma; no escribe obligaciones (el calendario las recalcula al abrirse).
--   2. conta_349_clave_proveedor + conta_349_marcar_clave · lo que una persona dice de un proveedor: A (bienes) o I (servicios).
--   3. _conta_349_nif · NIF-IVA del operador (país + número) de lo que hay en el apunte y en la ficha.
--   4. _conta_349_lineas · una fila por apunte con la [10] del 303 del periodo.
--   5. conta_impuesto_349_calcular · borrador del 349 de un periodo: operadores y rectificaciones, casillas 01–04 y «Lo comprobado».
-- CAMBIA en caliente: conta_impuesto_reglas (misma firma, mismo resultado salvo el recuento UE) y la lista de claves de
-- tax_return_check (solo se amplía). Lo demás AÑADE.
-- Vuelta atrás: supabase/vuelta-atras/20261219T1430_2owdv2_349a1_operaciones_ue.down.sql

-- ── 1 · Las claves de comprobación nuevas ───────────────────────────────────────────────────────────────────────────────
alter table public.tax_return_check drop constraint if exists tax_return_check_check_key_check;
alter table public.tax_return_check add constraint tax_return_check_check_key_check check (check_key = any (array[
  'book_vs_303', 'ledger_477_472', 'sum_303_vs_390', 'sum_111_vs_190', 'sum_115_vs_180', 'third_parties_347', 'mail_invoices_missing',
  'out_of_period', 'file_layout', 'previous_offset', 'ledger_4751', 'payees_111', 'withholding_unclassified', 'base_200', 'payees_190_nif',
  'payees_190_province', 'payroll_190', 'payees_180_nif', 'payees_180_province', 'lease_180', 'regularization',
  'cut_390', 'missing_303_390', 'unmapped_390',
  'payees_347_nif', 'payees_347_province', 'excluded_347', 'sum_347_vs_book',
  'eu_349_vs_303', 'eu_349_nif', 'eu_349_key', 'eu_349_sales', 'eu_349_correction', 'eu_349_isp_eu', 'eu_349_cadence', 'eu_349_roi', 'eu_349_nif_form'   -- 349a1
]));

-- ── 2 · La obligación del 349 mira los libros ───────────────────────────────────────────────────────────────────────────
-- Igual que la de producción salvo el recuento de operaciones con la UE (de conta_libro_apuntes_anio, este año y el anterior).
select public._respaldar_funcion('public.conta_impuesto_reglas(uuid)', '20261219T1430_2owdv2_349a1_operaciones_ue');
create or replace function public.conta_impuesto_reglas(p_company uuid)
returns table(form_code text, active boolean, cadence text, rule_key text, rule_facts jsonb, why text)
language plpgsql stable security definer set search_path to 'public' as $$
declare
  p public.company_tax_profile; c public.company;
  v_nomina int; v_f111 int; v_f115 int;
  v_retiene jsonb; v_alquila jsonb; v_roi jsonb; v_hay_retiene boolean; v_hay_alquila boolean;
  v_r70 jsonb; v_hay_r70 boolean; v_actividades int; v_profesionales int;
  v_mensual boolean; v_303 boolean; v_111 boolean; v_115 boolean; v_202 boolean;
  v_ue_compras int; v_ue_ventas int; v_349 boolean;
  t record;
begin
  select * into c from public.company where id = p_company;
  if c.id is null then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  select * into p from public.company_tax_profile where company_id = p_company;
  select e.vat_cash_basis, e.sii, e.vat_prorata, e.vat_prorata_pct into p.vat_cash_basis, p.sii, p.vat_prorata, p.vat_prorata_pct
    from public.conta_parametros_efectivos(p_company) e;   -- E5b2: el valor efectivo (propio, del despacho o de serie)
  v_mensual := coalesce(p.vat_period = 'monthly', false) or coalesce(p.sii, false);

  -- Los datos, siempre de esta empresa y su cuenta (regla 9).
  select coalesce(max(s.employees_count), 0) into v_nomina from public.payroll_summary s
   where s.account_id = c.account_id and s.company_id = p_company and s.period_month >= (date_trunc('month', current_date) - interval '12 months')::date;
  select count(*) filter (where w.filed_in = '111'), count(*) filter (where w.filed_in = '115') into v_f111, v_f115
    from public.supplier_invoice i join public.withholding_rate w on w.id = i.withholding_rate_id
   where i.account_id = c.account_id and i.company_id = p_company and coalesce(i.withholding_amount, 0) <> 0
     and i.invoice_date >= current_date - interval '12 months';
  -- «Lo dijo» (hay fila) y «qué dijo» (null = «No lo sé»), por separado: sin fila, no se dijo nada.
  select value into v_retiene from public.company_tax_facts where company_id = p_company and fact = 'pays_with_withholding';
  v_hay_retiene := found;
  select value into v_alquila from public.company_tax_facts where company_id = p_company and fact = 'rents_premises_with_withholding';
  v_hay_alquila := found;
  select value into v_roi from public.company_tax_facts where company_id = p_company and fact = 'roi_registered';
  select value into v_r70 from public.company_tax_facts where company_id = p_company and fact = 'withheld_income_70';
  v_hay_r70 := found;
  -- 349a1 · Operaciones con la UE en los últimos 12 meses, de los apuntes del 303 (el libro de IVA y lo que ERP10 trae de un
  -- autónomo en estimación): compras intracomunitarias (clave 09, o autoliquidada con país de la UE) y ventas intracomunitarias
  -- (exenta E5, o con país de la UE; el país de una emitida de ERP10 sale de las dos letras de su NIF).
  begin
    select count(*) filter (where v.book in ('received', 'investment')
                              and (v.operation_key = '09' or (v.reverse_charge and v.counterpart_country = any (public.conta_paises_ue())))),
           count(*) filter (where v.book = 'issued'
                              and (v.exempt_cause = 'E5'
                                   or (case when v.source_type = 'conta_estimacion_emitida' and upper(left(v.counterpart_tax_id, 2)) ~ '^[A-Z]{2}$'
                                            then upper(left(v.counterpart_tax_id, 2)) else v.counterpart_country end) = any (public.conta_paises_ue())))
      into v_ue_compras, v_ue_ventas
      from (select a.* from public.conta_libro_apuntes_anio(p_company, extract(year from current_date)::int) a
            union all
            select a.* from public.conta_libro_apuntes_anio(p_company, extract(year from current_date)::int - 1) a) v
     where coalesce(v.received_date, v.operation_date, v.issue_date) >= (current_date - interval '12 months')::date;
  exception when insufficient_privilege then
    -- Quien mira el calendario sin gestionar los impuestos: se cuenta como antes, solo del libro de IVA.
    select count(*) filter (where v.book in ('received', 'investment')
                              and (v.operation_key = '09' or (v.reverse_charge and v.counterpart_country = any (public.conta_paises_ue())))),
           count(*) filter (where v.book = 'issued' and (v.exempt_cause = 'E5' or v.counterpart_country = any (public.conta_paises_ue())))
      into v_ue_compras, v_ue_ventas
      from public.vat_book_entry v
     where v.account_id = c.account_id and v.company_id = p_company and v.voided_at is null
       and coalesce(v.received_date, v.operation_date, v.issue_date) >= (current_date - interval '12 months')::date;
  end;
  select count(*), count(*) filter (where a.kind = 'professional') into v_actividades, v_profesionales
    from public.company_activity a where a.account_id = c.account_id and a.company_id = p_company and a.ended_on is null;

  -- 303
  v_303 := coalesce(p.tax_territory, 'peninsula_baleares') = 'peninsula_baleares' and coalesce(p.vat_scheme_code, 'general') <> 'recargo_equivalencia';
  form_code := '303'; active := v_303; cadence := case when v_mensual then 'monthly' else 'quarterly' end; rule_key := 'iva_303';
  rule_facts := jsonb_build_object('territorio', coalesce(p.tax_territory, 'peninsula_baleares'), 'regimen', coalesce(p.vat_scheme_code, 'general'),
                                   'mensual', v_mensual, 'sii', coalesce(p.sii, false));
  why := case
    when not v_303 and coalesce(p.tax_territory, '') = 'canarias' then 'En Canarias no hay IVA sino IGIC: sus modelos los confirma tu asesor.'
    when not v_303 and coalesce(p.tax_territory, '') = 'ceuta_melilla' then 'En Ceuta y Melilla no hay IVA sino IPSI: sus modelos los confirma tu asesor.'
    when not v_303 then 'Estás en recargo de equivalencia: el IVA lo paga tu proveedor y no presentas el 303.'
    when coalesce(p.sii, false) then 'Llevas el SII: declaras el IVA cada mes, lo que cobras menos lo que pagas.'
    when v_mensual then 'Declaras el IVA cada mes, lo que cobras menos lo que pagas.'
    else 'Vendes con IVA: cada trimestre declaras lo que cobras menos lo que pagas.' end;
  return next;

  -- 111
  v_111 := v_nomina > 0 or v_f111 > 0 or (v_hay_retiene and coalesce(v_retiene = 'true'::jsonb, true));
  form_code := '111'; active := v_111; cadence := case when coalesce(p.vat_period = 'monthly', false) then 'monthly' else 'quarterly' end; rule_key := 'ret_111';
  rule_facts := jsonb_build_object('personas_en_nomina', v_nomina, 'facturas_con_retencion_111', v_f111, 'dijo_en_el_alta', v_retiene);
  why := case
    when v_nomina > 0 then 'Tienes ' || v_nomina || case when v_nomina = 1 then ' persona' else ' personas' end || ' en nómina: declaras cada trimestre lo que les retienes.'
    when v_f111 > 0 then 'Tienes ' || v_f111 || case when v_f111 = 1 then ' factura' else ' facturas' end || ' de profesionales con retención en los últimos 12 meses: declaras cada trimestre lo retenido.'
    when v_hay_retiene and v_retiene is null then 'Dijiste «No lo sé» a si pagas nóminas o profesionales con retención: lo dejamos hasta que lo confirme tu asesor.'
    when v_hay_retiene and v_retiene = 'true'::jsonb then 'Dijiste en el alta que pagas nóminas o facturas de profesionales con retención.'
    else 'No tienes a nadie en nómina ni facturas de profesionales con retención.' end;
  if v_111 or v_hay_retiene then return next; end if;

  -- 115
  v_115 := v_f115 > 0 or (v_hay_alquila and coalesce(v_alquila = 'true'::jsonb, true));
  form_code := '115'; active := v_115; cadence := case when coalesce(p.vat_period = 'monthly', false) then 'monthly' else 'quarterly' end; rule_key := 'alq_115';
  rule_facts := jsonb_build_object('facturas_con_retencion_115', v_f115, 'dijo_en_el_alta', v_alquila);
  why := case
    when v_f115 > 0 then 'Tienes ' || v_f115 || case when v_f115 = 1 then ' factura' else ' facturas' end || ' de alquiler con retención en los últimos 12 meses: declaras cada trimestre lo retenido.'
    when v_hay_alquila and v_alquila is null then 'Dijiste «No lo sé» a si pagas el alquiler del local con retención: lo dejamos hasta que lo confirme tu asesor.'
    when v_hay_alquila and v_alquila = 'true'::jsonb then 'Dijiste en el alta que pagas el alquiler del local con retención.'
    else 'No pagas el alquiler de un local con retención.' end;
  if v_115 or v_hay_alquila then return next; end if;

  -- 202 y 200
  v_202 := c.entity_kind = 'company';
  if v_202 then
    form_code := '202'; active := true; cadence := 'instalments_202'; rule_key := 'is_202';
    rule_facts := jsonb_build_object('tipo', c.entity_kind);
    why := 'Eres una sociedad: adelantas el Impuesto sobre Sociedades en abril, octubre y diciembre.';
    return next;
    form_code := '200'; active := true; cadence := 'annual'; rule_key := 'is_200';
    why := 'Eres una sociedad: en julio presentas el Impuesto sobre Sociedades del año.';
    return next;
  end if;

  -- 130 (autónomos)
  if c.entity_kind = 'self_employed' and (v_actividades = 0 or v_profesionales < v_actividades or v_hay_r70) then
    form_code := '130'; cadence := 'quarterly'; rule_key := 'irpf_130';
    rule_facts := jsonb_build_object('actividades', v_actividades, 'profesionales', v_profesionales, 'retenido_70', v_r70);
    if v_actividades = 0 or v_profesionales < v_actividades then
      active := true;
      why := 'Como autónomo con actividad empresarial, adelantas el IRPF cada trimestre.';
    elsif v_r70 is null then
      active := true;
      why := 'Dijiste «No lo sé» a si el 70 % de tus ingresos llevó retención: lo dejamos, que es lo normal, hasta que lo confirme tu asesor.';
    elsif v_r70 = 'true'::jsonb then
      active := false;
      why := 'El año pasado al menos el 70 % de tus ingresos llevó retención: no adelantas el IRPF.';
    else
      active := true;
      why := 'Menos del 70 % de tus ingresos llevó retención: adelantas el IRPF cada trimestre.';
    end if;
    return next;
  end if;

  -- Los resúmenes anuales de cada periódico, de la tabla de modelos: van con
  -- su periódico, en el mismo sentido, cuando una regla ha decidido sobre él.
  for t in select f.code, f.annual_form_code, f.annual_legal_ref from public.tax_form f
            where f.code in ('303', '111', '115') and f.annual_form_code is not null loop
    continue when (t.code = '111' and not (v_111 or v_hay_retiene)) or (t.code = '115' and not (v_115 or v_hay_alquila));
    form_code := t.annual_form_code; cadence := 'annual'; rule_key := 'anual_de_' || t.code;
    active := case t.code when '303' then v_303 when '111' then v_111 else v_115 end;
    rule_facts := jsonb_build_object('periodico', t.code, 'presenta_el_periodico', active, 'norma', t.annual_legal_ref);
    why := case when active then 'Presentas el ' || t.code || ': en enero resumes el año en el ' || t.annual_form_code || '.'
                else 'No presentas el ' || t.code || ', así que tampoco su resumen anual.' end;
    return next;
  end loop;

  -- 347, por defecto (tax_form.default_for).
  if exists (select 1 from public.tax_form where code = '347' and default_for = 'company_not_sii') and c.entity_kind = 'company' and not coalesce(p.sii, false) then
    form_code := '347'; active := true; cadence := 'annual'; rule_key := 'defecto_347';
    rule_facts := jsonb_build_object('sii', false, 'tipo', c.entity_kind);
    why := 'No llevas el SII: en febrero declaras a quien te compró o vendió más de 3.005,06 € en el año.';
    return next;
  end if;

  -- 349: lo propone tener operaciones con la UE (compras o ventas
  -- intracomunitarias en los apuntes del 303, últimos 12 meses) o estar en el ROI.
  -- Julio, 18/10: Foodint compra servicios en la UE y la gestoría no presenta
  -- el 349; que se proponga, con su porqué, y que se pueda quitar con motivo
  -- (lo quitado a mano no lo pisa ninguna regla).
  -- Sale siempre, también cuando no toca: «No te sale el 349» con su porqué.
  v_349 := v_ue_compras > 0 or v_ue_ventas > 0 or coalesce(v_roi = 'true'::jsonb, false);
  form_code := '349'; active := v_349; cadence := 'quarterly'; rule_key := 'roi_349';
  rule_facts := jsonb_build_object('roi', v_roi, 'compras_ue_12_meses', v_ue_compras, 'ventas_ue_12_meses', v_ue_ventas);
  why := case
    when v_ue_compras > 0 or v_ue_ventas > 0 then
      'En los últimos 12 meses tienes ' ||
      concat_ws(' y ',
        case when v_ue_compras > 0 then v_ue_compras || case when v_ue_compras = 1 then ' compra' else ' compras' end || ' a empresas de la UE' end,
        case when v_ue_ventas > 0 then v_ue_ventas || case when v_ue_ventas = 1 then ' venta' else ' ventas' end || ' a empresas de la UE' end) ||
      ': las operaciones intracomunitarias se declaran en el 349 el trimestre en que se hacen.' ||
      case when v_roi = 'false'::jsonb then ' Dijiste que no estás en el Registro de Operadores Intracomunitarios: confírmalo con tu asesor.' else '' end
    when v_roi = 'true'::jsonb then 'Estás dado de alta en el Registro de Operadores Intracomunitarios: declaras tus operaciones con la UE.'
    when v_roi = 'false'::jsonb then 'No estás en el Registro de Operadores Intracomunitarios ni tienes operaciones con la UE en los últimos 12 meses.'
    else 'No tienes compras ni ventas con empresas de la UE en los últimos 12 meses.' end;
  return next;
end $$;

-- ── 3 · La clave A/I que dice una persona ───────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_349_clave_proveedor (
  account_id          uuid not null references public.accounts(id),
  company_id          uuid not null references public.company(id) on delete cascade,
  nif_ue              text not null check (nif_ue = upper(nif_ue) and nif_ue ~ '^[A-Z]{2}[A-Z0-9]+$'),
  clave               text not null check (clave in ('A', 'I')),
  decidido_por        uuid,
  decidido_por_nombre text,
  decidido_en         timestamptz not null default now(),
  unique (company_id, nif_ue)
);
alter table public.conta_349_clave_proveedor enable row level security;
drop policy if exists conta_349_clave_proveedor_leer on public.conta_349_clave_proveedor;
create policy conta_349_clave_proveedor_leer on public.conta_349_clave_proveedor for select using (public.conta_impuesto_puede_ver(company_id));
revoke insert, update, delete on public.conta_349_clave_proveedor from anon, authenticated;
grant select on public.conta_349_clave_proveedor to authenticated;
comment on table public.conta_349_clave_proveedor is '349a1 · Lo que una persona dijo de un proveedor de la UE: A (bienes) o I (servicios). Se escribe solo con conta_349_marcar_clave.';

-- Los permisos por empresa (A): la tabla nueva, como las demás de la gestoría.
do $$
begin
  if to_regprocedure('public._acc_clasificar()') is not null then
    perform public._acc_clasificar();
  end if;
  if to_regprocedure('public._acc_politica_poner(text)') is not null
     and exists (select 1 from public.conta_acceso_recurso r where r.tipo = 'tabla' and r.propia and r.recurso = 'conta_349_clave_proveedor') then
    perform public._acc_politica_poner('conta_349_clave_proveedor');
  end if;
end $$;

create or replace function public.conta_349_marcar_clave(p_company uuid, p_nif text, p_clave text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_acc uuid; v_nif text := upper(regexp_replace(coalesce(p_nif, ''), '[^A-Za-z0-9]', '', 'g'));
begin
  select account_id into v_acc from public.company where id = p_company;
  if v_acc is null then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if auth.uid() is not null and not public.conta_impuesto_puede_gestionar(p_company) then
    raise exception 'Solo un administrador o un encargado de la empresa, o su asesoría con su consentimiento, decide esto.' using errcode = '42501';
  end if;
  if p_clave is null or p_clave not in ('A', 'I') then raise exception 'La clave es A (bienes) o I (servicios).' using errcode = '22023'; end if;
  if left(v_nif, 2) = 'GR' then v_nif := 'EL' || substr(v_nif, 3); end if;
  if v_nif !~ '^[A-Z]{2}[A-Z0-9]+$' then raise exception 'El NIF-IVA «%» no vale: lleva el código del país y el número.', p_nif using errcode = '22023'; end if;
  insert into public.conta_349_clave_proveedor (account_id, company_id, nif_ue, clave, decidido_por, decidido_por_nombre)
  values (v_acc, p_company, v_nif, p_clave, auth.uid(), public.conta_impuesto_quien())
  on conflict (company_id, nif_ue) do update set clave = excluded.clave, decidido_por = excluded.decidido_por,
        decidido_por_nombre = excluded.decidido_por_nombre, decidido_en = now();
  return jsonb_build_object('nif', v_nif, 'clave', p_clave);
end $$;
revoke all on function public.conta_349_marcar_clave(uuid, text, text) from public, anon;
grant execute on function public.conta_349_marcar_clave(uuid, text, text) to authenticated;
comment on function public.conta_349_marcar_clave(uuid, text, text) is
  '349a1 · Apunta que a un proveedor de la UE (NIF-IVA) se le compran bienes (A) o servicios (I). Lo recuerda el cálculo del 349.';

-- ── 4 · El NIF-IVA del operador ─────────────────────────────────────────────────────────────────────────────────────────
-- Con el prefijo del país de la UE (o XI) en el NIF, ese; si no, el país de la ficha o del apunte si es de la UE. GR → EL.
-- Sin país de la UE: país y número nulos (el cálculo lo pone en rojo).
create or replace function public._conta_349_nif(p_nif text, p_pais_apunte text, p_pais_ficha text)
returns table(pais text, numero text)
language sql immutable set search_path = public as $$
  with n as (select upper(regexp_replace(coalesce(p_nif, ''), '[^A-Za-z0-9]', '', 'g')) as v)
  select case when left(n.v, 2) = any (public.conta_paises_ue()) or left(n.v, 2) = 'XI'
              then case left(n.v, 2) when 'GR' then 'EL' else left(n.v, 2) end
              else case when upper(p_pais_apunte) = any (public.conta_paises_ue()) then case upper(p_pais_apunte) when 'GR' then 'EL' else upper(p_pais_apunte) end
                        when upper(p_pais_ficha) = any (public.conta_paises_ue()) then case upper(p_pais_ficha) when 'GR' then 'EL' else upper(p_pais_ficha) end end
         end,
         case when n.v = '' then null
              when left(n.v, 2) = any (public.conta_paises_ue()) or left(n.v, 2) = 'XI' then nullif(substr(n.v, 3), '')
              else n.v end
    from n
$$;
revoke all on function public._conta_349_nif(text, text, text) from public, anon, authenticated;

-- ── 5 · Las líneas del 349 de un periodo ────────────────────────────────────────────────────────────────────────────────
-- Una fila por apunte del 303 del periodo con la casilla [10] (adquisición intracomunitaria). Abonos con su signo (−).
-- corrige_*: el periodo de la factura que corrige, solo si es OTRO periodo (entonces va a una rectificación).
-- sin_enlace: un abono sin la factura que corrige (se compensa dentro del periodo y el cálculo lo avisa).
create or replace function public._conta_349_lineas(p_company uuid, p_year int, p_period text)
returns table(doc uuid, tipo_doc text, fecha date, base numeric, nif_ue text, pais text, numero text, nombre text, clave text, de_donde text,
              es_abono boolean, corrige_ejercicio int, corrige_periodo text, sin_enlace boolean, numero_doc text)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare v_acc uuid; v_trim boolean := p_period ~ '^[1-4]T$';
begin
  select account_id into v_acc from public.company where id = p_company;
  if v_acc is null then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if auth.uid() is not null and not public.conta_impuesto_puede_gestionar(p_company) then
    raise exception 'Solo un administrador o un encargado de la empresa, o su asesoría con su consentimiento, mira sus impuestos.' using errcode = '42501';
  end if;
  if p_period !~ '^([1-4]T|0[1-9]|1[0-2])$' then raise exception 'El periodo «%» no es de un 349.', p_period using errcode = '22023'; end if;

  return query
  select coalesce(a.source_id, a.id), a.source_type,
         coalesce(a.received_date, a.operation_date, a.issue_date),
         a.tax_base, case when nf.pais is not null and nf.numero is not null then nf.pais || nf.numero end, nf.pais, nf.numero,
         coalesce(nullif(s.legal_name, ''), nullif(s.name, ''), nullif(a.counterpart_name, ''), nullif(si.issuer_name, '')),
         cl.clave, cl.de_donde,
         (a.tax_base < 0 or coalesce(si.doc_kind = 'credit_note', false)),
         case when o.id is not null and (extract(year from od.d)::int, op.p) is distinct from (p_year, p_period) then extract(year from od.d)::int end,
         case when o.id is not null and (extract(year from od.d)::int, op.p) is distinct from (p_year, p_period) then op.p end,
         ((a.tax_base < 0 or coalesce(si.doc_kind = 'credit_note', false)) and o.id is null),
         a.number
    from public.conta_impuesto_303_apuntes(p_company, p_year, p_period) a
    cross join lateral public.conta_impuesto_303_cajas(a) k
    left join public.supplier_invoice si on a.source_type = 'supplier_invoice' and si.id = a.source_id and si.account_id = v_acc
    left join public.supplier s on s.id = si.supplier_id and s.account_id = v_acc
    cross join lateral public._conta_349_nif(coalesce(nullif(a.counterpart_tax_id, ''), s.tax_id, si.issuer_tax_id), a.counterpart_country, s.country_code) nf
    cross join lateral (select upper(regexp_replace(coalesce(nullif(a.counterpart_tax_id, ''), s.tax_id, si.issuer_tax_id, ''), '[^A-Za-z0-9]', '', 'g')) as crudo) nc
    -- La factura que corrige un abono: la enlazada, o la que dice su referencia (mismo proveedor).
    left join lateral (
      select x.* from public.supplier_invoice x
       where x.account_id = v_acc and x.company_id = p_company
         and (x.id = si.corrects_invoice_id
              or (si.corrects_invoice_id is null and nullif(a.corrects_ref, '') is not null and x.invoice_number = a.corrects_ref
                  and upper(regexp_replace(coalesce(x.issuer_tax_id, ''), '[^A-Za-z0-9]', '', 'g')) = nc.crudo))
       limit 1) o on (a.tax_base < 0 or coalesce(si.doc_kind = 'credit_note', false))
    -- M1 (revisión Opus) · El día del apunte del original, como en conta_impuesto_303_apuntes (el del libro; en estimación, el de ERP10 o el de llegada).
    cross join lateral (select case when o.id is null then null else coalesce(
        (select coalesce(vb.received_date, vb.operation_date, vb.issue_date) from public.vat_book_entry vb
          where vb.account_id = v_acc and vb.source_type = 'supplier_invoice' and vb.source_id = o.id and vb.voided_at is null limit 1),
        case when exists (select 1 from public.conta_estimacion_erp10 xe where xe.account_id = v_acc and xe.company_id = p_company and xe.tipo = 'recibida' and xe.documento_id = o.id)
             then o.invoice_date
             else (select (l.llegada_en at time zone 'Europe/Madrid')::date from public.conta_estimacion_llegada l where l.account_id = v_acc and l.documento_id = o.id) end,
        o.invoice_date) end as d) od
    cross join lateral (select case when o.id is null then null
                                    when v_trim then ceil(extract(month from od.d) / 3.0)::int || 'T'
                                    else lpad(extract(month from od.d)::int::text, 2, '0') end as p) op
    -- La clave: la del documento, el bien de inversión, lo que dijo una persona, lo último que se dijo de ese proveedor.
    cross join lateral (
      select case when ca is not null then ca when cb is not null then cb when cc is not null then cc else cd end as clave,
             case when ca is not null then 'documento' when cb is not null then 'inversion' when cc is not null then 'marcada'
                  when cd is not null then 'proveedor' end as de_donde
        from (select case si.vat_operation when 'intra_bienes' then 'A' when 'intra_servicios' then 'I' end as ca,
                     case when k.cajas[3] = '38' then 'A' end as cb,
                     (select m.clave from public.conta_349_clave_proveedor m
                       where m.company_id = p_company and m.account_id = v_acc and m.nif_ue = nf.pais || nf.numero) as cc,
                     case when nc.crudo = '' then null else
                       (select case x.vat_operation when 'intra_bienes' then 'A' else 'I' end from public.supplier_invoice x
                         where x.account_id = v_acc and x.company_id = p_company and x.vat_operation in ('intra_bienes', 'intra_servicios')
                           and upper(regexp_replace(coalesce(x.issuer_tax_id, ''), '[^A-Za-z0-9]', '', 'g')) = nc.crudo
                         order by x.invoice_date desc limit 1) end as cd) q) cl
   where k.cajas[1] = '10'
   order by 3, 1;
end $$;
revoke all on function public._conta_349_lineas(uuid, int, text) from public, anon, authenticated;
grant execute on function public._conta_349_lineas(uuid, int, text) to authenticated;
comment on function public._conta_349_lineas(uuid, int, text) is
  '349a1 · Una fila por apunte del 303 del periodo con la casilla [10]: operador (NIF-IVA), clave A/I y de dónde sale, y si es un abono (con el periodo que corrige si es otro).';

-- ── 6 · El 349 de un periodo ────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.conta_impuesto_349_calcular(p_company uuid, p_year int, p_period text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  c public.company; o public.tax_obligation; r public.tax_return; v_plazo record; v_quien text := public.conta_impuesto_quien();
  v_dia date; v_ops jsonb := '[]'; v_rect jsonb := '[]'; v_lineas jsonb; g record; v_ant numeric; v_hay boolean;
  v_n int; v_total numeric; v_nr int; v_totalr numeric; v_det jsonb; v_box jsonb; v_trim boolean := p_period ~ '^[1-4]T$';
  v_ue text[] := public.conta_paises_ue(); v_suma numeric; v_otro_periodo numeric; v_303 numeric; v_de text; v_nueva_neg int;
  e text := 'FM999G999G990D00'; v_roi jsonb; v_neg jsonb; v_sin_enlace jsonb; v_sin_enlace_neg int;
begin
  select * into c from public.company where id = p_company;
  if c.id is null then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if auth.uid() is not null and not public.conta_impuesto_puede_gestionar(p_company) then
    raise exception 'Solo un administrador o un encargado de la empresa, o su asesoría con su consentimiento, calcula sus impuestos.' using errcode = '42501';
  end if;
  if p_year is null or p_year < 2000 or p_year > extract(year from now())::int + 1 then
    raise exception 'El ejercicio «%» no es un año que se pueda mirar.', p_year using errcode = '22023';
  end if;
  select * into o from public.tax_obligation where company_id = p_company and form_code = '349' and valid_to is null and active;
  if o.id is null then raise exception 'Esta empresa no presenta el 349 (no está en sus modelos).' using errcode = 'P0002'; end if;
  if p_period is null or not ((o.cadence = 'quarterly' and v_trim) or (o.cadence = 'monthly' and p_period ~ '^(0[1-9]|1[0-2])$')) then
    raise exception 'El periodo «%» no es de un 349 %.', p_period, case o.cadence when 'monthly' then 'mensual' else 'trimestral' end using errcode = '22023';
  end if;

  select * into r from public.tax_return where company_id = p_company and form_code = '349' and fiscal_year = p_year and period = p_period and sequence = 1 for update;
  if r.id is not null and r.status not in ('pending', 'draft', 'reviewed') then
    raise exception 'El 349 del % de % ya está «%»: no se recalcula.', p_period, p_year, public.conta_impuesto_estado_texto(r.status) using errcode = '22023';
  end if;
  -- Último día del periodo (para el plazo si no hay calendario): el 20 del mes siguiente; el 4T, el 30 de enero.
  v_dia := case when v_trim then (make_date(p_year, (left(p_period, 1)::int) * 3, 1) + interval '1 month')::date + 19
                else (make_date(p_year, p_period::int, 1) + interval '1 month')::date + 19 end;
  if p_period = '4T' then v_dia := make_date(p_year + 1, 1, 30); end if;
  if r.id is null then
    select * into v_plazo from public.conta_impuesto_plazo_si_hay('349', o.cadence, p_year, p_period);
    insert into public.tax_return (account_id, company_id, obligation_id, form_code, fiscal_year, cadence, period, due_date,
                                   due_date_direct_debit, due_provisional, alert_on, status)
    values (c.account_id, p_company, o.id, '349', p_year, o.cadence, p_period, coalesce(v_plazo.presentacion, v_dia),
            null, coalesce(v_plazo.provisional, 'sin festivos cargados: el 20 del mes siguiente (el 4T, el 30 de enero)'), coalesce(v_plazo.presentacion, v_dia), 'draft')
    returning * into r;
  elsif r.status <> 'draft' then
    update public.tax_return set status = 'draft' where id = r.id returning * into r;
  end if;

  -- ── Operadores: por NIF-IVA y clave, con los abonos del mismo periodo compensados ──
  for g in
    select l.pais, l.nif_ue, l.clave, (array_agg(l.nombre order by l.fecha))[1] as nombre, round(sum(l.base), 2) as base, count(*)::int as docs,
           array_agg(l.numero_doc order by l.fecha) as numeros, bool_or(l.sin_enlace) as hay_sin_enlace, min(l.de_donde) as de_donde,
           (array_agg(l.numero order by l.fecha))[1] as numero
      from public._conta_349_lineas(p_company, p_year, p_period) l
     where l.corrige_periodo is null
     group by l.pais, l.nif_ue, l.clave, case when l.nif_ue is null then coalesce(l.nombre, '') end
     order by l.pais, l.nif_ue, l.clave
  loop
    continue when g.base = 0;
    v_ops := v_ops || jsonb_build_array(jsonb_build_object(
      'origen', 'libros', 'tipo', 'operador', 'pais', g.pais, 'nif', g.nif_ue, 'numero', g.numero, 'nombre', g.nombre, 'clave', g.clave,
      'base', g.base, 'documentos', g.docs, 'numeros', to_jsonb(g.numeros), 'sin_enlace', g.hay_sin_enlace, 'de_donde', g.de_donde));
  end loop;

  -- ── Rectificaciones: abonos de una factura de otro periodo ──
  for g in
    select l.pais, l.nif_ue, l.clave, (array_agg(l.nombre order by l.fecha))[1] as nombre, l.corrige_ejercicio as ej, l.corrige_periodo as per,
           round(sum(l.base), 2) as abono, count(*)::int as docs, array_agg(l.numero_doc order by l.fecha) as numeros
      from public._conta_349_lineas(p_company, p_year, p_period) l
     where l.corrige_periodo is not null
     group by l.pais, l.nif_ue, l.clave, l.corrige_ejercicio, l.corrige_periodo
     order by l.corrige_ejercicio, l.corrige_periodo, l.nif_ue
  loop
    -- Lo declarado antes por ese operador y clave: la línea guardada del 349 de ese periodo si está en Sumied; si no, lo que dan
    -- sus apuntes.
    select exists (select 1 from public.tax_return t where t.company_id = p_company and t.form_code = '349' and t.fiscal_year = g.ej
                      and t.period = g.per and t.sequence = 1 and t.status in ('filed', 'booked', 'paid')) into v_hay;
    if v_hay then
      select coalesce(sum((tl.frozen ->> 'base')::numeric), 0) into v_ant
        from public.tax_return t join public.tax_return_line tl on tl.tax_return_id = t.id
       where t.company_id = p_company and t.form_code = '349' and t.fiscal_year = g.ej and t.period = g.per and t.sequence = 1
         and tl.frozen ->> 'tipo' = 'operador' and tl.frozen ->> 'nif' is not distinct from g.nif_ue and tl.frozen ->> 'clave' is not distinct from g.clave;
    else
      select coalesce(sum(x.base), 0) into v_ant from public._conta_349_lineas(p_company, g.ej, g.per) x
       where x.corrige_periodo is null and x.nif_ue is not distinct from g.nif_ue and x.clave is not distinct from g.clave;
    end if;
    v_rect := v_rect || jsonb_build_array(jsonb_build_object(
      'origen', 'libros', 'tipo', 'rectificacion', 'pais', g.pais, 'nif', g.nif_ue, 'nombre', g.nombre, 'clave', g.clave,
      'ejercicio_orig', g.ej, 'periodo_orig', g.per, 'base_anterior', round(v_ant, 2), 'base', round(v_ant + g.abono, 2),
      'documentos', g.docs, 'numeros', to_jsonb(g.numeros), 'declarado_en_sumied', v_hay));
  end loop;

  v_lineas := v_ops || v_rect;
  delete from public.tax_return_line where tax_return_id = r.id;
  insert into public.tax_return_line (tax_return_id, account_id, company_id, boxes, frozen)
  select r.id, c.account_id, p_company, case when l ->> 'tipo' = 'operador' then array['01', '02'] else array['03', '04'] end, l
    from jsonb_array_elements(v_lineas) l;

  select count(*), coalesce(sum((l ->> 'base')::numeric), 0) into v_n, v_total from jsonb_array_elements(v_ops) l;
  select count(*), coalesce(sum((l ->> 'base')::numeric), 0) into v_nr, v_totalr from jsonb_array_elements(v_rect) l;
  delete from public.tax_return_box where tax_return_id = r.id and origin = 'calculated';
  insert into public.tax_return_box (tax_return_id, account_id, company_id, box, value, source)
  values (r.id, c.account_id, p_company, '01', v_n, jsonb_build_object('de', 'los operadores intracomunitarios del periodo, por NIF-IVA y clave')),
         (r.id, c.account_id, p_company, '02', round(v_total, 2), jsonb_build_object('de', 'la suma de sus bases imponibles')),
         (r.id, c.account_id, p_company, '03', v_nr, jsonb_build_object('de', 'las rectificaciones de periodos anteriores')),
         (r.id, c.account_id, p_company, '04', round(v_totalr, 2), jsonb_build_object('de', 'la suma de sus bases rectificadas'))
  on conflict (tax_return_id, box) do nothing;

  update public.tax_return set result_kind = case when v_n = 0 and v_nr = 0 then 'no_activity' else 'zero' end, amount = 0,
         calculated_at = now(), updated_at = now() where id = r.id;

  -- ── Lo comprobado (se rehace entero) ──
  delete from public.tax_return_check where tax_return_id = r.id;

  -- a) Contra la [10] del 303: el presentado si lo hay; si no, lo que da el libro ahora.
  select (sum(x.base)) into v_suma from public._conta_349_lineas(p_company, p_year, p_period) x;   -- operadores y abonos de otro periodo
  v_suma := coalesce(v_suma, 0);
  select tb.value, 'presentado' into v_303, v_de
    from public.tax_return t join public.tax_return_box tb on tb.tax_return_id = t.id and tb.box = '10'
   where t.company_id = p_company and t.form_code = '303' and t.fiscal_year = p_year and t.period = p_period and t.sequence = 1
     and t.status in ('filed', 'booked', 'paid', 'offset', 'refunded') limit 1;
  if v_303 is null then
    v_de := 'del libro, aún sin presentar';
    v_303 := coalesce((public.conta_impuesto_303_desde_libro(p_company, p_year, p_period) -> 'casillas' ->> '10')::numeric, 0);
  end if;
  insert into public.tax_return_check (tax_return_id, account_id, company_id, check_key, result, title, detail)
  values (r.id, c.account_id, p_company, 'eu_349_vs_303', case when abs(v_suma - v_303) >= 0.005 then 'error' else 'ok' end,
          case when abs(v_suma - v_303) >= 0.005
               then 'No cuadra con el 303: suma ' || translate(to_char(v_suma, e), ',.', '.,') || ' € y la [10] del 303 del ' || p_period || ' (' || v_de || ') es ' || translate(to_char(v_303, e), ',.', '.,') || ' €.'
               else 'Suma ' || translate(to_char(v_suma, e), ',.', '.,') || ' €, lo mismo que la [10] del 303 del ' || p_period || ' (' || v_de || ').' end,
          jsonb_build_object('suma', v_suma, 'casilla_10', v_303, 'del', v_de));

  -- b) Operador sin NIF-IVA de la UE (país o número que faltan).
  select coalesce(jsonb_agg(l), '[]'), count(*) into v_det, v_n from jsonb_array_elements(v_ops) l where l ->> 'nif' is null;
  insert into public.tax_return_check (tax_return_id, account_id, company_id, check_key, result, title, detail)
  values (r.id, c.account_id, p_company, 'eu_349_nif', case when v_n > 0 then 'error' else 'ok' end,
          case when v_n = 0 then 'Cada operador tiene su NIF-IVA de la UE.'
               when v_n = 1 then coalesce(v_det -> 0 ->> 'nombre', 'Un operador') || ' no tiene NIF de la UE. Corrígelo en su ficha.'
               else v_n || ' operadores no tienen NIF de la UE. Corrígelos en su ficha.' end,
          jsonb_build_object('operadores', v_det));

  -- c) Operador sin clave A / I.
  select coalesce(jsonb_agg(l), '[]'), count(*) into v_det, v_n from jsonb_array_elements(v_ops) l where l ->> 'clave' is null;
  insert into public.tax_return_check (tax_return_id, account_id, company_id, check_key, result, title, detail)
  values (r.id, c.account_id, p_company, 'eu_349_key', case when v_n > 0 then 'error' else 'ok' end,
          case when v_n = 0 then 'Cada operador tiene su clave (bienes o servicios).'
               when v_n = 1 then 'Falta decir si a ' || coalesce(v_det -> 0 ->> 'nombre', 'un operador') || ' le compras bienes o servicios.'
               else 'Falta decir si a ' || v_n || ' operadores les compras bienes o servicios.' end,
          jsonb_build_object('operadores', v_det));

  -- d) Ventas a la UE del periodo (claves E/S): Sumied aún no las lleva al 349.
  select coalesce(jsonb_agg(jsonb_build_object('numero', x.number, 'nombre', x.counterpart_name, 'base', x.tax_base)), '[]'), count(*)
    into v_det, v_n
    from public.conta_impuesto_303_apuntes(p_company, p_year, p_period) x cross join lateral public.conta_impuesto_303_cajas(x) k
   where k.cajas[1] = '59'
      or (k.cajas[1] in ('120', '122')
          and (case when x.source_type = 'conta_estimacion_emitida' and upper(left(x.counterpart_tax_id, 2)) ~ '^[A-Z]{2}$'
                    then upper(left(x.counterpart_tax_id, 2)) else upper(x.counterpart_country) end) = any (v_ue));
  insert into public.tax_return_check (tax_return_id, account_id, company_id, check_key, result, title, detail)
  values (r.id, c.account_id, p_company, 'eu_349_sales', case when v_n > 0 then 'error' else 'ok' end,
          case when v_n = 0 then 'Este periodo no tiene ventas a la UE.'
               else 'Este periodo tiene ventas a la UE (claves E/S): Sumied aún no las lleva al 349.' end,
          jsonb_build_object('ventas', v_det));

  -- e) Abonos: sin la factura que corrige, o un operador o una rectificación en negativo.
  select coalesce(jsonb_agg(l), '[]') into v_neg from jsonb_array_elements(v_lineas) l where (l ->> 'base')::numeric < 0;
  select coalesce(jsonb_agg(l), '[]'), count(*) into v_sin_enlace, v_n from jsonb_array_elements(v_ops) l where coalesce((l ->> 'sin_enlace')::boolean, false);
  v_sin_enlace_neg := (select count(*) from jsonb_array_elements(v_sin_enlace) l where (l ->> 'base')::numeric < 0);
  insert into public.tax_return_check (tax_return_id, account_id, company_id, check_key, result, title, detail)
  values (r.id, c.account_id, p_company, 'eu_349_correction',
          case when jsonb_array_length(v_neg) > 0 then 'error' when v_n > 0 then 'warning' else 'ok' end,
          case when jsonb_array_length(v_neg) > 0
               then 'No se declara un importe negativo: ' || coalesce(v_neg -> 0 ->> 'nombre', 'un operador') || ' queda en ' || translate(to_char((v_neg -> 0 ->> 'base')::numeric, e), ',.', '.,') || ' €. Di qué factura corrige cada abono.'
               when v_n > 0 then 'Hay abonos sin la factura que corrigen; se compensan dentro del periodo. Di qué factura corrige cada uno.'
               else 'Los abonos están enlazados con la factura que corrigen.' end,
          jsonb_build_object('negativos', v_neg, 'sin_enlace', v_sin_enlace));

  -- f) Lo que ERP10 puso en la [12] con proveedor de la UE: no va al 349, pero por ley sería [10] y clave I.
  select coalesce(jsonb_agg(distinct x.counterpart_name), '[]'), count(distinct x.counterpart_name)
    into v_det, v_n
    from public.conta_impuesto_303_apuntes(p_company, p_year, p_period) x cross join lateral public.conta_impuesto_303_cajas(x) k
    cross join lateral public._conta_349_nif(x.counterpart_tax_id, x.counterpart_country, null) nf
   where k.cajas[1] = '12' and nf.pais is not null;
  insert into public.tax_return_check (tax_return_id, account_id, company_id, check_key, result, title, detail)
  values (r.id, c.account_id, p_company, 'eu_349_isp_eu', case when v_n > 0 then 'warning' else 'ok' end,
          case when v_n = 0 then 'Ninguna compra a la UE va en la [12].'
               else coalesce(v_det ->> 0, 'Un proveedor') || case when v_n > 1 then ' y ' || (v_n - 1) || ' más' else '' end ||
                    ' de la UE va en la [12] como en ERP10. Por ley sería [10] y 349 (clave I).' end,
          jsonb_build_object('proveedores', v_det));

  -- g) Cambio de periodicidad: entregas y servicios prestados a la UE por encima de 50.000 € en el trimestre o en alguno de los 4 anteriores.
  -- M2 (revisión Opus) · Cada uno de los 5 trimestres (el calculado y los 4 anteriores) por separado: el que más suma.
  select coalesce(max(t.s), 0) into v_suma from (
    select date_trunc('quarter', coalesce(a.received_date, a.operation_date, a.issue_date)) as q, sum(a.tax_base) as s
      from (select x.* from public.conta_libro_apuntes_anio(p_company, p_year) x
            union all select x.* from public.conta_libro_apuntes_anio(p_company, p_year - 1) x) a
      cross join lateral public.conta_impuesto_303_cajas(a) k
     where o.cadence = 'quarterly' and v_trim
       and coalesce(a.received_date, a.operation_date, a.issue_date) >= (make_date(p_year, (left(p_period, 1)::int - 1) * 3 + 1, 1) - interval '12 months')::date
       and coalesce(a.received_date, a.operation_date, a.issue_date) < (make_date(p_year, (left(p_period, 1)::int - 1) * 3 + 1, 1) + interval '3 months')::date
       and (k.cajas[1] = '59' or (k.cajas[1] in ('120', '122')
            and (case when a.source_type = 'conta_estimacion_emitida' and upper(left(a.counterpart_tax_id, 2)) ~ '^[A-Z]{2}$'
                      then upper(left(a.counterpart_tax_id, 2)) else upper(a.counterpart_country) end) = any (v_ue)))
     group by 1) t;
  insert into public.tax_return_check (tax_return_id, account_id, company_id, check_key, result, title, detail)
  values (r.id, c.account_id, p_company, 'eu_349_cadence', case when v_suma > 50000 then 'warning' else 'ok' end,
          case when v_suma > 50000 then 'Entregas y servicios prestados a la UE por ' || translate(to_char(v_suma, e), ',.', '.,') || ' € en un trimestre: pasa de 50.000 € y el 349 sería mensual (RIVA 81.2). Compruébalo con tu asesor.'
               else 'Las entregas y servicios prestados a la UE no pasan de 50.000 €: el 349 sigue siendo trimestral.' end,
          jsonb_build_object('importe', v_suma));

  -- h) Alta en el ROI.
  select value into v_roi from public.company_tax_facts where company_id = p_company and fact = 'roi_registered';
  insert into public.tax_return_check (tax_return_id, account_id, company_id, check_key, result, title, detail)
  values (r.id, c.account_id, p_company, 'eu_349_roi', case when v_roi = 'false'::jsonb then 'warning' else 'ok' end,
          case when v_roi = 'false'::jsonb then 'Sin alta en el ROI no se puede dar el NIF-IVA; compruébalo.'
               when v_roi = 'true'::jsonb then 'Dada de alta en el ROI.'
               else 'El alta en el ROI no está apuntada: compruébala en VIES.' end,
          jsonb_build_object('roi', v_roi));

  -- i) La forma del NIF-IVA de cada país (orden del modelo 349): aviso, no bloquea.
  select coalesce(jsonb_agg(l), '[]'), count(*) into v_det, v_n from jsonb_array_elements(v_ops) l
   where l ->> 'nif' is not null and not (
     case l ->> 'pais'
       when 'DE' then l ->> 'numero' ~ '^[0-9]{9}$'            when 'AT' then l ->> 'numero' ~ '^[A-Z0-9]{9}$'
       when 'BE' then l ->> 'numero' ~ '^[0-9]{10}$'           when 'BG' then l ->> 'numero' ~ '^[0-9]{9,10}$'
       when 'CY' then l ->> 'numero' ~ '^[A-Z0-9]{9}$'         when 'HR' then l ->> 'numero' ~ '^[0-9]{11}$'
       when 'DK' then l ->> 'numero' ~ '^[0-9]{8}$'            when 'SI' then l ->> 'numero' ~ '^[0-9]{8}$'
       when 'EE' then l ->> 'numero' ~ '^[0-9]{9}$'            when 'FI' then l ->> 'numero' ~ '^[0-9]{8}$'
       when 'FR' then l ->> 'numero' ~ '^[A-Z0-9]{11}$'        when 'EL' then l ->> 'numero' ~ '^[0-9]{9}$'
       when 'XI' then l ->> 'numero' ~ '^([A-Z0-9]{5}|[A-Z0-9]{9}|[A-Z0-9]{12})$'
       when 'NL' then l ->> 'numero' ~ '^[A-Z0-9]{12}$'        when 'HU' then l ->> 'numero' ~ '^[0-9]{8}$'
       when 'IT' then l ->> 'numero' ~ '^[0-9]{11}$'           when 'IE' then l ->> 'numero' ~ '^[A-Z0-9]{8,9}$'
       when 'LV' then l ->> 'numero' ~ '^[0-9]{11}$'           when 'LT' then l ->> 'numero' ~ '^([0-9]{9}|[0-9]{12})$'
       when 'LU' then l ->> 'numero' ~ '^[0-9]{8}$'            when 'MT' then l ->> 'numero' ~ '^[0-9]{8}$'
       when 'PL' then l ->> 'numero' ~ '^[0-9]{10}$'           when 'PT' then l ->> 'numero' ~ '^[0-9]{9}$'
       when 'CZ' then l ->> 'numero' ~ '^[0-9]{8,10}$'         when 'SK' then l ->> 'numero' ~ '^[0-9]{10}$'
       when 'RO' then l ->> 'numero' ~ '^[0-9]{2,10}$'         when 'SE' then l ->> 'numero' ~ '^[0-9]{12}$'
       else false end);
  insert into public.tax_return_check (tax_return_id, account_id, company_id, check_key, result, title, detail)
  values (r.id, c.account_id, p_company, 'eu_349_nif_form', case when v_n > 0 then 'warning' else 'ok' end,
          case when v_n = 0 then 'El NIF-IVA de cada operador tiene la forma de su país.'
               else 'El NIF-IVA de ' || coalesce(v_det -> 0 ->> 'nombre', 'un operador') || case when v_n > 1 then ' y ' || (v_n - 1) || ' más' else '' end ||
                    ' no tiene la forma que pide su país: compruébalo en VIES.' end,
          jsonb_build_object('operadores', v_det));

  insert into public.tax_return_event (tax_return_id, account_id, company_id, by_user, by_name, kind, message, detail)
  values (r.id, c.account_id, p_company, auth.uid(), v_quien, 'calculation',
          v_quien || ' calculó el 349 del ' || p_period || ' de ' || p_year || ' desde los libros: ' || jsonb_array_length(v_ops) || ' operadores y ' || jsonb_array_length(v_rect) || ' rectificaciones.',
          jsonb_build_object('operadores', jsonb_array_length(v_ops), 'rectificaciones', jsonb_array_length(v_rect)));

  select jsonb_object_agg(box, value) into v_box from public.tax_return_box where tax_return_id = r.id and value is not null;
  return jsonb_build_object('declaracion', r.id, 'modelo', '349', 'ejercicio', p_year, 'periodo', p_period,
                            'operadores', jsonb_array_length(v_ops), 'rectificaciones', jsonb_array_length(v_rect),
                            'casillas', coalesce(v_box, '{}'),
                            'cuadra_con_303', (select result = 'ok' from public.tax_return_check where tax_return_id = r.id and check_key = 'eu_349_vs_303'),
                            'errores', (select count(*) from public.tax_return_check where tax_return_id = r.id and result = 'error'),
                            'avisos', (select count(*) from public.tax_return_check where tax_return_id = r.id and result = 'warning'),
                            'quien', v_quien);
end $$;
revoke all on function public.conta_impuesto_349_calcular(uuid, int, text) from public, anon;
grant execute on function public.conta_impuesto_349_calcular(uuid, int, text) to authenticated;
comment on function public.conta_impuesto_349_calcular(uuid, int, text) is
  '349a1 · Crea o recalcula el borrador del 349 de un periodo desde los apuntes del 303 (casilla [10]): un operador por NIF-IVA y clave, rectificaciones de otros periodos, casillas 01–04 y lo comprobado. Informativo: resultado cero. Uno presentado no se recalcula.';

do $$ begin
  if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname in
        ('conta_impuesto_reglas', 'conta_349_marcar_clave', '_conta_349_nif', '_conta_349_lineas', 'conta_impuesto_349_calcular')) <> 5 then
    raise exception '349a1: no están las cinco funciones, o hay una sobrecarga.';
  end if;
end $$;
