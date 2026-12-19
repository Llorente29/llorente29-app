-- supabase/migrations/20261219T1601_484e8g_ret2a_calcular_desde_libros.sql
-- cambia: public.conta_impuesto_retenciones_calcular(uuid,integer,text,text) · prueba: supabase/staging/sql/20261219_ret2a_retenciones_desde_libros_prueba.sql
--
-- RET2a (19/12) · El cálculo del 111 y el 115 (misma firma y contrato, más 'origen' en lo que devuelve) cuando el lector
-- (conta_impuesto_retenciones_diario) contesta desde los libros de un autónomo en estimación (RET2a, la 1600):
--   · la [01] del 111 sale del libro de personal (calculada; sigue mandando la escrita a mano) y ya no falta;
--   · los textos de las casillas, de lo comprobado y del historial dicen «los libros», no «el diario» ni «la 4751»;
--   · «facturas sin apuntar» son, en los libros, las recibidas del periodo sin guardar en el libro de gastos.
-- Para las demás empresas, nada cambia. Nada del camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261219T1601_484e8g_ret2a_calcular_desde_libros.down.sql
select public._respaldar_funcion('public.conta_impuesto_retenciones_calcular(uuid,integer,text,text)', '20261219T1601_484e8g_ret2a_calcular_desde_libros');

create or replace function public.conta_impuesto_retenciones_calcular(p_company uuid, p_year integer, p_period text, p_form text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c public.company; o public.tax_obligation; r public.tax_return; v_plazo record; v_quien text := public.conta_impuesto_quien();
  v_d jsonb; s jsonb; v_man jsonb; v_box jsonb; v_kind text; v_total numeric; v_n int; v_det jsonb;
  v_ant public.tax_return; v_ant_y int; v_ant_p text; v_prop numeric; v_sin int; v_sin_ret numeric;
  v_nomina numeric; v_prof numeric; v_115 numeric; v_4751 numeric; v_otro numeric; v_falta_01 boolean;
  v_libros boolean; v_de text;   -- RET2a: un autónomo en estimación, desde sus libros
  e text := 'FM999G999G990D00';
begin
  if p_form not in ('111', '115') then raise exception 'Solo se calculan aquí el 111 y el 115.' using errcode = '22023'; end if;
  select * into c from public.company where id = p_company;
  if c.id is null then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if auth.uid() is not null and not public.conta_impuesto_puede_gestionar(p_company) then
    raise exception 'Solo un administrador o un encargado de la empresa, o su asesoría con su consentimiento, calcula sus impuestos.' using errcode = '42501';
  end if;
  select * into o from public.tax_obligation where company_id = p_company and form_code = p_form and valid_to is null and active;
  if o.id is null then raise exception 'Esta empresa no presenta el % (no está en sus modelos).', p_form using errcode = 'P0002'; end if;
  if (o.cadence = 'quarterly' and p_period !~ '^[1-4]T$') or (o.cadence = 'monthly' and p_period !~ '^(0[1-9]|1[0-2])$') then
    raise exception 'Esta empresa presenta el % %, y «%» no es un periodo suyo.', p_form, case o.cadence when 'monthly' then 'cada mes' else 'cada trimestre' end, p_period using errcode = '22023';
  end if;

  select * into r from public.tax_return where company_id = p_company and form_code = p_form and fiscal_year = p_year and period = p_period and sequence = 1 for update;
  if r.id is not null and r.status not in ('pending', 'draft', 'reviewed') then
    raise exception 'El % del % de % ya está «%»: no se recalcula.', p_form, p_period, p_year, public.conta_impuesto_estado_texto(r.status) using errcode = '22023';
  end if;
  if r.id is null then
    select * into v_plazo from public.conta_impuesto_plazo(p_form, o.cadence, p_year, p_period, 'ES-MD');
    insert into public.tax_return (account_id, company_id, obligation_id, form_code, fiscal_year, cadence, period, due_date,
                                   due_date_direct_debit, due_provisional, alert_on, status, payment_mode, payment_treasury_account_id)
    values (c.account_id, p_company, o.id, p_form, p_year, o.cadence, p_period, v_plazo.presentacion, v_plazo.domiciliacion, v_plazo.provisional,
            case when o.payment_mode = 'direct_debit' then v_plazo.domiciliacion else v_plazo.presentacion end, 'draft',
            nullif(o.payment_mode, 'none'), case when o.payment_mode = 'direct_debit' then o.payment_treasury_account_id end)
    returning * into r;
  elsif r.status <> 'draft' then
    update public.tax_return set status = 'draft' where id = r.id returning * into r;
  end if;

  v_d := public.conta_impuesto_retenciones_diario(p_company, p_year, p_period);
  v_libros := coalesce(v_d->>'origen', 'diario') = 'libros';
  v_de := case when v_libros then 'los libros' else 'el diario' end;
  s := v_d->'sumas';
  v_nomina := (s#>>'{111_nomina,retenido}')::numeric;
  v_prof := (s#>>'{111_profesional,retenido}')::numeric;
  v_115 := (s#>>'{115,retenido}')::numeric;
  v_sin := (s#>>'{sin_modelo,asientos}')::int;
  v_sin_ret := (s#>>'{sin_modelo,retenido}')::numeric;

  -- Las líneas: cada asiento del modelo, con su foto.
  delete from public.tax_return_line where tax_return_id = r.id;
  insert into public.tax_return_line (tax_return_id, account_id, company_id, boxes, frozen)
  select r.id, c.account_id, p_company,
         case when p_form = '115' then array['02', '03'] when a->>'tipo' = '111_nomina' then array['02', '03'] else array['08', '09'] end,
         a || jsonb_build_object('origen', case when v_libros then 'libros' else 'diario' end)
    from jsonb_array_elements(v_d->'asientos') a
   where (p_form = '115' and a->>'tipo' = '115') or (p_form = '111' and a->>'tipo' in ('111_nomina', '111_profesional'));

  -- Las casillas calculadas (la [01] del 111 a mano se queda, y manda).
  delete from public.tax_return_box where tax_return_id = r.id and origin = 'calculated';
  select coalesce(jsonb_object_agg(box, value), '{}') into v_man from public.tax_return_box where tax_return_id = r.id and origin = 'manual' and value is not null;
  if p_form = '111' then
    v_total := v_nomina + v_prof;
    insert into public.tax_return_box (tax_return_id, account_id, company_id, box, value, source)
    select r.id, c.account_id, p_company, k, round(val, 2), jsonb_build_object('de', como)
      from (values ('01', (s#>>'{111_nomina,perceptores}')::numeric, 'los trabajadores del libro de personal (el mes con más)', v_libros and (v_nomina <> 0 or (s#>>'{111_nomina,base}')::numeric <> 0)),
                   ('02', (s#>>'{111_nomina,base}')::numeric, case when v_libros then 'la base de IRPF del libro de personal' else 'la 640 de las nóminas del periodo, sin la 641' end, v_nomina <> 0 or (s#>>'{111_nomina,base}')::numeric <> 0),
                   ('03', v_nomina, case when v_libros then 'lo retenido del libro de personal' else 'lo retenido en la 4751 en las nóminas' end, v_nomina <> 0 or (s#>>'{111_nomina,base}')::numeric <> 0),
                   ('07', (s#>>'{111_profesional,perceptores}')::numeric, 'los proveedores distintos con retención', v_prof <> 0),
                   ('08', (s#>>'{111_profesional,base}')::numeric, 'el gasto de las facturas con retención', v_prof <> 0),
                   ('09', v_prof, case when v_libros then 'lo retenido en esas facturas del libro de gastos' else 'lo retenido en la 4751 en esas facturas' end, v_prof <> 0),
                   ('28', v_total, '[03]+[09]', true),
                   ('30', v_total, '[28]−[29]', true)) t(k, val, como, va)
     where va and not v_man ? k
    on conflict (tax_return_id, box) do nothing;
  else
    v_total := v_115;
    insert into public.tax_return_box (tax_return_id, account_id, company_id, box, value, source)
    select r.id, c.account_id, p_company, k, round(val, 2), jsonb_build_object('de', como)
      from (values ('01', (s#>>'{115,perceptores}')::numeric, 'los arrendadores distintos con retención'),
                   ('02', (s#>>'{115,base}')::numeric, case when v_libros then 'la base de los alquileres con retención del libro de gastos' else 'la 621 de las facturas con retención' end),
                   ('03', v_115, case when v_libros then 'lo retenido en esos alquileres' else 'lo retenido en la 4751 en esas facturas' end),
                   ('05', v_115, '[03]−[04]')) t(k, val, como)
     where not v_man ? k
    on conflict (tax_return_id, box) do nothing;
  end if;

  -- La [01] del 111: a mano (Julio, 20/10). Sin ella, con nóminas, no se da por revisado.
  v_falta_01 := p_form = '111' and not v_libros and (v_nomina <> 0 or (s#>>'{111_nomina,base}')::numeric <> 0) and not v_man ? '01';

  -- El resultado.
  v_kind := case when v_total > 0 then 'to_pay' when v_total = 0 and jsonb_array_length(v_d->'asientos') = 0 then 'no_activity'
                 when v_total = 0 then 'zero' else null end;
  update public.tax_return set result_kind = v_kind, amount = case when v_kind is not null then abs(v_total) end,
         calculated_at = now(), updated_at = now() where id = r.id;

  -- Lo comprobado (se rehace entero).
  delete from public.tax_return_check where tax_return_id = r.id;

  -- a) Lo retenido de este modelo y de los demás suma lo que la 4751 tiene del periodo.
  v_4751 := v_nomina + v_prof + v_115 + v_sin_ret;
  v_otro := case when p_form = '111' then v_115 else v_nomina + v_prof end;
  insert into public.tax_return_check (tax_return_id, account_id, company_id, check_key, result, title, detail)
  values (r.id, c.account_id, p_company, 'ledger_4751', case when v_total < 0 then 'error' else 'ok' end,
          case when v_total < 0
               then 'Lo retenido en el periodo sale negativo (' || translate(to_char(v_total, e), ',.', '.,') || ' €): mira los contraasientos de la 4751 en el mayor.'
               when v_libros then 'Lo retenido sale de los libros: ' || translate(to_char(v_total, e), ',.', '.,') || ' €' ||
                    case when v_otro <> 0 then ' (otros ' || translate(to_char(v_otro, e), ',.', '.,') || ' € van en el ' || case when p_form = '111' then '115' else '111' end || ')' else '' end || '.'
               else 'Lo retenido sale del diario: ' || translate(to_char(v_total, e), ',.', '.,') || ' € en la 4751' ||
                    case when v_otro <> 0 then ' (otros ' || translate(to_char(v_otro, e), ',.', '.,') || ' € van en el ' || case when p_form = '111' then '115' else '111' end || ')' else '' end ||
                    ', sin la apertura ni los pagos a Hacienda (' || (s->>'pagos') || ').' end,
          jsonb_build_object('retenido', v_total, 'cuenta_4751', v_4751, 'otro_modelo', v_otro, 'pagos', (s->>'pagos')::int, 'aperturas', (s->>'aperturas')::int));

  -- b) Asientos con retención que Sumied no sabe a qué modelo van.
  select coalesce(jsonb_agg(a), '[]') into v_det from jsonb_array_elements(v_d->'asientos') a where a->>'tipo' = 'sin_modelo';
  insert into public.tax_return_check (tax_return_id, account_id, company_id, check_key, result, title, detail)
  values (r.id, c.account_id, p_company, 'withholding_unclassified', case when v_sin > 0 then 'error' else 'ok' end,
          case when v_sin = 0 and v_libros then 'Cada factura con retención del periodo tiene su tipo de retención.'
               when v_libros and v_sin = 1 then '1 factura recibida lleva retención (' || translate(to_char(v_sin_ret, e), ',.', '.,') || ' €) sin su tipo: Sumied no sabe si va en el 111 o en el 115. Ponle el tipo en la factura.'
               when v_libros then v_sin || ' facturas recibidas llevan retención (' || translate(to_char(v_sin_ret, e), ',.', '.,') || ' €) sin su tipo: Sumied no sabe si van en el 111 o en el 115. Ponles el tipo en la factura.'
               when v_sin = 0 then 'Cada asiento con retención del periodo tiene su modelo.'
               when v_sin = 1 then '1 asiento mueve la 4751 sin gasto ni nómina (' || translate(to_char(v_sin_ret, e), ',.', '.,') || ' € retenidos): Sumied no sabe si va en el 111 o en el 115. Ábrelo en el diario.'
               else v_sin || ' asientos mueven la 4751 sin gasto ni nómina (' || translate(to_char(v_sin_ret, e), ',.', '.,') || ' € retenidos): Sumied no sabe si van en el 111 o en el 115. Ábrelos en el diario.' end,
          jsonb_build_object('asientos', v_det));

  -- c) Los perceptores de las nóminas (solo el 111).
  if p_form = '111' then
    v_ant_y := case when p_period in ('1T', '01') then p_year - 1 else p_year end;
    v_ant_p := case when p_period ~ '^[1-4]T$' then case when p_period = '1T' then '4T' else (left(p_period, 1)::int - 1) || 'T' end
                    else case when p_period = '01' then '12' else lpad((p_period::int - 1)::text, 2, '0') end end;
    select * into v_ant from public.tax_return where company_id = p_company and form_code = '111' and fiscal_year = v_ant_y and period = v_ant_p and sequence = 1;
    select value into v_prop from public.tax_return_box where tax_return_id = v_ant.id and box = '01';
    insert into public.tax_return_check (tax_return_id, account_id, company_id, check_key, result, title, detail)
    values (r.id, c.account_id, p_company, 'payees_111', case when v_falta_01 then 'error' else 'ok' end,
            case when v_falta_01
                 then 'Falta cuántas personas cobraron nómina en el periodo ([01]): el diario lleva las nóminas sin trabajadores. Escríbelo con su motivo' ||
                      case when v_prop is not null then ' (en el ' || v_ant_p || '/' || v_ant_y || ' fueron ' || v_prop::int || ').' else '.' end
                 when v_man ? '01' then 'Las personas que cobraron nómina las escribió una persona: ' || (v_man->>'01')::numeric::int || '.'
                 when v_libros and (v_nomina <> 0 or (s#>>'{111_nomina,base}')::numeric <> 0) then 'Las personas que cobraron nómina salen del libro de personal: ' || coalesce((s#>>'{111_nomina,perceptores}')::int, 0) || '.'
                 else 'En el periodo no hay nóminas con retención.' end,
            jsonb_build_object('a_mano', v_man ? '01', 'perceptores', v_man->'01', 'propuesta', v_prop, 'periodo_anterior', v_ant_p || '/' || v_ant_y));
  end if;

  -- d) Recibidas por correo sin apuntar: pueden llevar retención.
  if v_libros then
    -- RET2a · En los libros, «sin apuntar» es una recibida del periodo que no está guardada en el libro de gastos.
    select count(*) into v_n from public.supplier_invoice si
     where si.account_id = c.account_id and si.company_id = p_company and si.discarded_at is null
       and si.status not in ('anulada', 'descartada') and si.invoice_date between (v_d->>'desde')::date and (v_d->>'hasta')::date
       and not exists (select 1 from public.conta_estimacion_grupo g where g.account_id = si.account_id and g.company_id = si.company_id
                                                                   and g.documento = 'recibida' and g.documento_id = si.id);
  else
  select count(*) into v_n from public.supplier_invoice si
   where si.account_id = c.account_id and si.company_id = p_company and si.arrival_channel = 'correo'
     and si.status not in ('anulada', 'descartada') and si.journal_entry_id is null and si.invoice_date <= (v_d->>'hasta')::date;
  end if;
  insert into public.tax_return_check (tax_return_id, account_id, company_id, check_key, result, title, detail)
  values (r.id, c.account_id, p_company, 'mail_invoices_missing', case when v_n > 0 then 'warning' else 'ok' end,
          case when v_libros and v_n = 0 then 'Todas las facturas recibidas del periodo están guardadas en el libro de gastos.'
               when v_libros and v_n = 1 then '1 factura recibida del periodo no está guardada en el libro de gastos: si lleva retención, no entra hasta que se guarde.'
               when v_libros then v_n || ' facturas recibidas del periodo no están guardadas en el libro de gastos: si llevan retención, no entran hasta que se guarden.'
               when v_n = 0 then 'No falta ninguna factura recibida por correo.'
               when v_n = 1 then '1 factura que llegó por correo está sin apuntar: si lleva retención, no entra hasta que se valide.'
               else v_n || ' facturas que llegaron por correo están sin apuntar: si llevan retención, no entran hasta que se validen.' end,
          jsonb_build_object('facturas', v_n));

  insert into public.tax_return_event (tax_return_id, account_id, company_id, by_user, by_name, kind, message, detail)
  values (r.id, c.account_id, p_company, auth.uid(), v_quien, 'calculation',
          v_quien || ' calculó el ' || p_form || ' del ' || p_period || '/' || p_year || ' desde ' || v_de || ': ' || translate(to_char(v_total, e), ',.', '.,') || ' €.',
          jsonb_build_object('sumas', s));

  select jsonb_object_agg(box, value) into v_box from public.tax_return_box where tax_return_id = r.id and value is not null;
  return jsonb_build_object('declaracion', r.id, 'modelo', p_form, 'origen', case when v_libros then 'libros' else 'diario' end, 'desde', v_d->'desde', 'hasta', v_d->'hasta',
                            'asientos', (select count(*) from public.tax_return_line where tax_return_id = r.id),
                            'resultado', v_kind, 'importe', case when v_kind is not null then abs(v_total) end,
                            'casillas', coalesce(v_box, '{}'), 'falta_perceptores', v_falta_01, 'propuesta_perceptores', v_prop, 'quien', v_quien);
end $$;

revoke all on function public.conta_impuesto_retenciones_calcular(uuid, integer, text, text) from public, anon;
grant execute on function public.conta_impuesto_retenciones_calcular(uuid, integer, text, text) to authenticated, service_role;
