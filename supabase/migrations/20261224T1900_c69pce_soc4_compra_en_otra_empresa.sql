-- supabase/migrations/20261224T1900_c69pce_soc4_compra_en_otra_empresa.sql
-- cambia: public.conta_alta_sociedad_empresa(uuid,uuid,jsonb) · prueba: supabase/staging/sql/20261224_c69pce_soc4_primeras_sociedades_prueba.sql
--
-- SOC4 · Lo que enseñó la primera sociedad de verdad (24/12): una compra suya había llegado por correo a la gestoría y estaba en la bandeja de esta, sin
-- apuntar. La base busca la repetida en toda la cuenta, así que el asiento entró y la factura no.
-- CAMBIA, con su respaldo, conta_alta_sociedad_empresa (solo la llama el alta de sociedades): al crear la empresa, descarta en la otra las compras que van a
--   nombre de la sociedad (por el N.I.F. del papel), siguen sin apuntar ni pagar y ya están en su contabilidad de ERP10 (mismo proveedor, número y total).
--   Quedan en la otra como descartadas, con su motivo y su papel. Las que ERP10 no tiene no se tocan.
-- Vuelta atrás: supabase/vuelta-atras/20261224T1900_c69pce_soc4_compra_en_otra_empresa.down.sql

select public._respaldar_funcion('public.conta_alta_sociedad_empresa(uuid, uuid, jsonb)', '20261224T1900_c69pce_soc4_compra_en_otra_empresa');
create or replace function public.conta_alta_sociedad_empresa(p_item uuid, p_turno uuid, p_extra jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v public.conta_alta_sociedad := public._conta_alta_sociedad_de(p_item, p_turno);
  x jsonb := coalesce(p_extra, '{}'); v_erp jsonb; v_antes text[]; v_company uuid; v_ant uuid; v_y text; v_confirmar text[] := array['plan', 'bancos'];
  v_nif text := v.ficha->>'nif'; v_persona boolean; v_modelos text[]; v_prov text; r record;
begin
  if v.company_id is not null then return jsonb_build_object('company_id', v.company_id, 'nueva', false); end if;
  if v.paso <> 'empresa' then raise exception 'Esa sociedad no está comprobada: no se crea.' using errcode = '55000', hint = 'paso'; end if;
  -- Los mismos cerrojos que conta_alta_erp10_codigo: dos altas del mismo código o N.I.F. se esperan.
  perform pg_advisory_xact_lock(hashtextextended('alt2:' || v.account_id::text || ':c:' || v.codigo, 0));
  perform pg_advisory_xact_lock(hashtextextended('alt2:' || v.account_id::text || ':n:' || v_nif, 0));
  if public._conta_alta_bloque_empresa_de(v.account_id, v.codigo) is not null then
    raise exception 'Ese código ya tiene empresa en Sumied.' using errcode = '23505', hint = 'ya_en_sumied';
  end if;
  if public._conta_alta_sociedad_nif_dentro(v.account_id, v_nif) then
    raise exception 'Ya hay una empresa con ese N.I.F. en el despacho.' using errcode = '23505', hint = 'nif_en_cuenta';
  end if;
  v_persona := public._conta_alta_sociedad_es_persona(v_nif);
  if v_persona and v.regimen is null then
    raise exception 'Es una persona física con contabilidad general: hay que elegir su régimen.' using errcode = '23514', hint = 'persona_fisica';
  end if;
  select coalesce(array_agg(distinct m order by m), '{}') into v_modelos from jsonb_array_elements_text(coalesce(x->'modelos', '[]')) m;
  if exists (select 1 from unnest(v_modelos) m where not exists (select 1 from public.tax_form f where f.code = m)) then
    raise exception 'Hay un modelo de impuestos que no existe.' using errcode = '22023';
  end if;
  if coalesce(x->>'periodo_iva', 'quarterly') not in ('quarterly', 'monthly') then raise exception 'El periodo del IVA no es válido.' using errcode = '22023'; end if;
  v_confirmar := v_confirmar || 'periodo_iva'::text || case when cardinality(v_modelos) = 0 then array['modelos'] else '{}'::text[] end;
  select d.erp10 into v_erp from public.conta_despacho_empresa d where d.account_id = v.account_id and d.codigo = v.codigo;
  v_prov := coalesce(v_erp->>'provincia', '');

  insert into public.company (account_id, legal_name, trade_name, tax_id, tax_id_type, entity_kind, fiscal_country, fiscal_city, fiscal_province, is_active, setup_step, created_by, updated_by)
  values (v.account_id, v.ficha->>'nombre', nullif(btrim(v_erp->>'comercial'), ''), v_nif, 'nif_es', case when v_persona then 'self_employed' else 'company' end, 'ES',
          nullif(btrim(v_erp->>'poblacion'), ''), nullif(btrim(v_prov), ''), false, 'impuestos', v.ok_por, v.ok_por) returning id into v_company;
  insert into public.company_tax_profile (company_id, account_id, tax_territory, vat_period, sii, chart_kind, account_digits, tax_forms, tax_regime, updated_by)
  values (v_company, v.account_id, case when v_prov ~* 'tenerife|palmas|canarias' then 'canarias' when v_prov ~* 'ceuta|melilla' then 'ceuta_melilla' else 'peninsula_baleares' end,
          coalesce(x->>'periodo_iva', 'quarterly'), false, coalesce(v.comprobacion->>'plan', 'pymes'), (v.ficha->>'digitos')::int, v_modelos, case when v_persona then v.regimen end, v.ok_por);
  foreach v_y in array v.ejercicios loop
    insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on, previous_year_id, created_by)
    values (v.account_id, v_company, v_y, make_date(v_y::int, 1, 1), make_date(v_y::int, 12, 31), v_ant, v.ok_por) returning id into v_ant;
  end loop;

  v_antes := public._conta_alta_sociedad_como(v);
  -- El plan de serie, con el IVA y los tipos de gasto enlazados. Los proveedores de las demás empresas del despacho no son suyos: sin enlace.
  perform public.company_chart_activate(v_company, true, v.ok_por_nombre);
  delete from public.company_account_link where company_id = v_company and entity = 'supplier' and source = 'serie';
  perform public.conta_fijar_corte(v_company, v.inicio - 1, 'erp10');
  -- SOC4 · La compra de esta sociedad que llegó a otra empresa del despacho (la gestoría recibe sus facturas de notaría y registro) y sigue sin apuntar:
  -- si ERP10 ya la tiene en ESTA contabilidad, se descarta allí con su motivo. Si no, contaría como «ya está en Sumied» y no entraría en la suya.
  -- La que no se puede descartar no para el alta: queda contada en comprobacion.dentro.facturas_fuera.
  for r in
    select i.id, f.serie, f.documento
      from public.supplier_invoice i
      left join public.supplier s on s.id = i.supplier_id
      join lateral (select y->>'serie' serie, y->>'documento' documento from public.conta_alta_sociedad_pagina g, jsonb_array_elements(g.filas) y
                     where g.item_id = p_item and g.que = 'facturas' and y->>'cuenta' ~ '^4[01]'
                       and public.conta_clave_numero(y->>'numero') = public.conta_clave_numero(i.invoice_number)
                       and (y->>'total')::numeric = round(i.grand_total * 100)
                       and public.party_nif(y->>'nif') in (public.party_nif(s.tax_id), public.party_nif(i.reading->'factura'->'proveedor'->>'nif')) limit 1) f on true
     where i.account_id = v.account_id and i.company_id is distinct from v_company and i.status in ('borrador', 'en_revision', 'con_discrepancias')
       and i.journal_entry_id is null and i.recipient_answer is null
       and public._conta_nif_clave(i.reading->'factura'->'destinatario'->>'nif') = public._conta_nif_clave(v_nif)
       and public._conta_recibida_trabas(i.id) is null
       and not exists (select 1 from public.journal_entry e where e.account_id = i.account_id and e.source_type = 'supplier_invoice' and e.source_id = i.id and e.status = 'validado')
  loop
    begin
      perform public.conta_factura_descartar(r.id, 'Va a nombre de ' || (v.ficha->>'nombre') || ' y ya está en su contabilidad: el asiento ' || r.serie || '/' || r.documento || ' de ERP10', v.ok_por_nombre);
    exception when others then raise warning 'SOC4: el papel % no se ha podido descartar: %', r.id, sqlerrm;
    end;
  end loop;
  perform public._conta_alta_sociedad_como_antes(v_antes);

  update public.conta_alta_sociedad set company_id = v_company, paso = 'libros', intentos = 0, por_confirmar = v_confirmar, cambiado_en = now() where id = p_item;
  return jsonb_build_object('company_id', v_company, 'nueva', true, 'inicio', v.inicio, 'por_confirmar', to_jsonb(v_confirmar));
end $$;
revoke all on function public.conta_alta_sociedad_empresa(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.conta_alta_sociedad_empresa(uuid, uuid, jsonb) to service_role;
