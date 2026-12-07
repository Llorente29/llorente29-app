-- supabase/migrations/20261211T1200_x40_modificar_recibida_entera.sql
--
-- X40 · «Modificar» una factura recibida contabilizada abre la factura ENTERA, como ERP10 (Julio, 06/12): el proveedor,
-- el número, la fecha de la factura, la fecha contable, el tipo de operación, las bases, tipos y cuotas (varias líneas
-- de IVA), la retención, el recargo, las contrapartidas (cuenta, importe y local), el concepto y las observaciones. Hasta
-- hoy (X26, 1900) solo cambiaba la cuenta de cada gasto; para cambiar un importe había que «Borrar su asiento» y volver
-- a contabilizar.
--
-- Solo AÑADE (nada de lo que existe cambia; se puede pasar dos veces): lo que cambia «¿se puede?» va aparte, en la
-- 1201, para que esto llegue de verdad a staging desde la rama (la e2e lo necesita) y lo que cambia, solo en ROLLBACK.
--
--   1. conta_recibida_modificada: cuatro columnas que admiten nulos (la factura antes y después, su IVA antes y lo que
--      cambió, campo a campo). Las filas del X26 quedan como están.
--   2. conta_recibida_modificar_entera(factura, cambios, asiento, quién). Todo en una transacción; si algo no se
--      cumple, no se hace nada:
--        · las mismas condiciones que «¿se puede?» (conta_recibida_se_puede_modificar; con la 1201, también ERP10 y los
--          modelos), y también en la fecha NUEVA: su ejercicio (el MISMO del asiento: el
--          número es de ese ejercicio), su mes sin cerrar y su IVA sin presentar (también la fecha fiscal);
--        · los pagos se quedan: el total nuevo no puede quedar por debajo de lo pagado, y con pagos no se cambia el
--          proveedor (sus pagos son de la subcuenta del de antes). Si queda por pagar, la factura vuelve a «pagada en
--          parte» (_conta_k10c_estado, la de los pagos);
--        · la factura: sus datos, su IVA por tipos (supplier_invoice_tax) y su gasto repartido (supplier_invoice_expense),
--          con las mismas reglas que conta_recibida_guardar (0790);
--        · EL MISMO ASIENTO: el mismo id, la misma serie, el mismo número y el mismo eslabón de la cadena (chain_seq), así
--          que el documento de la serie 2 es el mismo. Sus líneas se rehacen con las del asiento que manda la pantalla (el
--          formato de journal_entry_proponer, hecho con la misma propuesta que al validar) y se comprueban: que cuadre,
--          que el proveedor lleve el total de la factura, cuentas del plan y activas, y las reglas de validar
--          (conta_motivos_para_validar). Su libro de IVA se rehace con la función de siempre (conta_vat_book_desde_asiento);
--        · la cadena de huellas, como el X26 y el «Borrar» del S01q: los dos candados de «inalterable» quitados SOLO en
--          esta transacción, la cadena vuelta a encadenar desde este asiento con la función de siempre (journal_huella
--          sobre journal_entry_canonico; los eslabones y su orden no cambian) y comprobada íntegra al final;
--        · el historial: conta_recibida_modificada (antes y después, la cadena de antes), supplier_invoice_change («guardar»
--          con «modificada») y document_activity.
--
-- conta_recibida_modificar (la del X26, solo la cuenta) se queda: la pantalla deja de llamarla con este PR. Se quita en
-- otra tanda, cuando el front publicado ya no la lea (regla de borrar en dos pasos).
--
-- Nada en el camino del pedido. El real lo lanza Julio. Vuelta atrás:
-- supabase/vuelta-atras/20261211T1200_x40_modificar_recibida_entera.down.sql

-- 1 · El historial, con la factura ---------------------------------------------------------------------------------
alter table public.conta_recibida_modificada add column if not exists factura_antes jsonb;
alter table public.conta_recibida_modificada add column if not exists factura_despues jsonb;
alter table public.conta_recibida_modificada add column if not exists iva_antes jsonb;
alter table public.conta_recibida_modificada add column if not exists cambios jsonb;
comment on column public.conta_recibida_modificada.factura_antes is
  'X40 · La factura entera antes de «Modificar» (supplier_invoice, su IVA por tipos y su gasto repartido). Nulo en las del X26 (solo cuentas).';
comment on column public.conta_recibida_modificada.factura_despues is 'X40 · La factura entera después de «Modificar».';
comment on column public.conta_recibida_modificada.iva_antes is 'X40 · Las filas del libro de IVA de su asiento antes de «Modificar».';
comment on column public.conta_recibida_modificada.cambios is 'X40 · Lo que cambió, campo a campo: [{campo, antes, ahora}].';

-- 2 · Modificar la factura entera, en el mismo asiento ----------------------------------------------------------------
create or replace function public.conta_recibida_modificar_entera(p_invoice uuid, p_cambios jsonb, p_asiento jsonb, p_quien_nombre text default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $function$
declare
  v public.supplier_invoice; n public.supplier_invoice; e public.journal_entry; y public.fiscal_year;
  v_c jsonb := coalesce(p_cambios, '{}'::jsonb);
  v_claves constant text[] := array['proveedor', 'numero', 'fecha', 'fecha_contable', 'operacion', 'iva', 'retencion', 'gasto', 'concepto', 'observaciones'];
  v_raras text[]; v_se jsonb; v_quien text; v_p jsonb; v_txt text; v_uuid uuid; v_fecha date; v_mal int; v_x jsonb; l jsonb;
  v_cambios jsonb := '[]'; v_textos text[] := '{}';
  v_iva_antes jsonb; v_iva jsonb; v_gasto_antes jsonb; v_gasto jsonb; v_ret_antes jsonb; v_ret jsonb;
  v_tasa uuid; v_tasas uuid[]; v_tipo numeric; v_importe numeric;
  v_fecha_asiento date; v_debe numeric; v_haber numeric; v_prov_cta uuid; v_prov_total numeric; v_pagado numeric;
  v_lineas jsonb; v_cta public.company_account; v_pos int := 0;
  v_antes jsonb; v_despues jsonb; v_cadena jsonb; v_factura_antes jsonb; v_factura_despues jsonb; v_libro_antes jsonb;
  v_prev text; rr record; v_reg uuid; v_pagos_txt text := ''; v_abono boolean;
begin
  if jsonb_typeof(v_c) <> 'object' then
    raise exception 'Los cambios no se entienden: tiene que ser un objeto con lo que cambia.' using errcode = '22023';
  end if;
  select array_agg(k order by k) into v_raras from jsonb_object_keys(v_c) k where not (k = any (v_claves));
  if v_raras is not null then
    raise exception 'No sé modificar: %. Lo que sé: %.', array_to_string(v_raras, ', '), array_to_string(v_claves, ', ') using errcode = '22023';
  end if;
  if jsonb_typeof(p_asiento) is distinct from 'object' or jsonb_typeof(p_asiento -> 'lineas') is distinct from 'array' then
    raise exception 'Falta el asiento que sale: sus líneas.' using errcode = '22023';
  end if;
  v_lineas := p_asiento -> 'lineas';
  if jsonb_array_length(v_lineas) < 2 then raise exception 'Un asiento lleva al menos dos apuntes.' using errcode = '22023'; end if;

  select * into v from public.supplier_invoice where id = p_invoice for update;
  v_se := public.conta_recibida_se_puede_modificar(p_invoice);
  if not coalesce((v_se->>'puede')::boolean, false) then raise exception '%', v_se->>'porque' using errcode = '23514'; end if;
  v_quien := coalesce(nullif(btrim(p_quien_nombre), ''), public.conta_nombre_actor(), 'una persona');
  select * into e from public.journal_entry where id = v.journal_entry_id for update;
  perform pg_advisory_xact_lock(hashtextextended('journal_entry_numero:' || e.company_id, 0));
  v_abono := v.doc_kind = 'credit_note';
  n := v;

  -- ── La factura: lo que cambia, comprobado como en conta_recibida_guardar (0790) ──
  if v_c ? 'proveedor' then
    v_uuid := nullif(v_c ->> 'proveedor', '')::uuid;
    if v_uuid is null then raise exception 'Una factura tiene proveedor.' using errcode = '22023'; end if;
    if not exists (select 1 from public.supplier s where s.id = v_uuid and s.account_id = v.account_id) then
      raise exception 'Ese proveedor no es de esta cuenta.' using errcode = '42501';
    end if;
    if v_uuid is distinct from v.supplier_id then
      n.supplier_id := v_uuid;
      v_cambios := v_cambios || jsonb_build_object('campo', 'proveedor', 'antes', v.supplier_id, 'ahora', v_uuid);
      v_textos := array_append(v_textos, format('proveedor %s → %s',
        coalesce((select s.name from public.supplier s where s.id = v.supplier_id), '—'), (select s.name from public.supplier s where s.id = v_uuid)));
    end if;
  end if;
  if v_c ? 'numero' then
    v_txt := nullif(btrim(v_c ->> 'numero'), '');
    if v_txt is null then raise exception 'Una factura tiene número.' using errcode = '22023'; end if;
    if v_txt is distinct from v.invoice_number then
      n.invoice_number := v_txt;
      v_cambios := v_cambios || jsonb_build_object('campo', 'numero', 'antes', v.invoice_number, 'ahora', v_txt);
      v_textos := array_append(v_textos, format('número %s → %s', coalesce(v.invoice_number, '—'), v_txt));
    end if;
  end if;
  if v_c ? 'fecha' then
    v_fecha := nullif(v_c ->> 'fecha', '')::date;
    if v_fecha is null then raise exception 'Una factura tiene fecha.' using errcode = '22023'; end if;
    if v_fecha is distinct from v.invoice_date then
      n.invoice_date := v_fecha;
      v_cambios := v_cambios || jsonb_build_object('campo', 'fecha', 'antes', v.invoice_date, 'ahora', v_fecha);
      v_textos := array_append(v_textos, format('fecha %s → %s', coalesce(to_char(v.invoice_date, 'DD/MM/YYYY'), '—'), to_char(v_fecha, 'DD/MM/YYYY')));
    end if;
  end if;
  if v_c ? 'fecha_contable' then
    v_fecha := nullif(v_c ->> 'fecha_contable', '')::date;
    if v_fecha is distinct from v.accounting_date then
      n.accounting_date := v_fecha;
      v_cambios := v_cambios || jsonb_build_object('campo', 'fecha_contable', 'antes', v.accounting_date, 'ahora', v_fecha);
      v_textos := array_append(v_textos, format('fecha contable %s', coalesce(to_char(v_fecha, 'DD/MM/YYYY'), 'la de la factura')));
    end if;
  end if;
  if v_c ? 'operacion' then
    v_txt := nullif(btrim(v_c ->> 'operacion'), '');
    if v_txt is not null and public.conta_operacion_clase(v_txt) is null then
      raise exception 'No conozco el tipo de operación «%».', v_txt using errcode = '22023';
    end if;
    if v_txt is distinct from v.vat_operation then
      n.vat_operation := v_txt;
      v_cambios := v_cambios || jsonb_build_object('campo', 'operacion', 'antes', v.vat_operation, 'ahora', v_txt);
      v_textos := array_append(v_textos, format('tipo de operación: %s', coalesce(public.conta_operacion_nombre(v_txt), 'el de su ficha')));
    end if;
  end if;
  if v_c ? 'concepto' then
    v_txt := nullif(btrim(v_c ->> 'concepto'), '');
    if v_txt is distinct from v.entry_concept then
      n.entry_concept := v_txt;
      v_cambios := v_cambios || jsonb_build_object('campo', 'concepto', 'antes', v.entry_concept, 'ahora', v_txt);
      v_textos := array_append(v_textos, 'concepto');
    end if;
  end if;
  if v_c ? 'observaciones' then
    v_txt := nullif(btrim(v_c ->> 'observaciones'), '');
    if v_txt is distinct from v.notes then
      n.notes := v_txt;
      v_cambios := v_cambios || jsonb_build_object('campo', 'observaciones', 'antes', v.notes, 'ahora', v_txt);
      v_textos := array_append(v_textos, 'observaciones');
    end if;
  end if;

  -- El IVA por tipos (con su recargo): se rehace entero y, con él, los totales.
  select coalesce(jsonb_agg(jsonb_build_object('tipo', x.vat_pct, 'base', x.base, 'cuota', x.vat_amount, 'recargo_tipo', x.surcharge_pct,
                                               'recargo', nullif(x.surcharge_amount, 0), 'tipo_id', x.tax_rate_id) order by x.vat_pct), '[]'::jsonb)
    into v_iva_antes from public.supplier_invoice_tax x where x.supplier_invoice_id = v.id;
  v_iva := v_iva_antes;
  if v_c ? 'iva' then
    if jsonb_typeof(v_c -> 'iva') <> 'array' or jsonb_array_length(v_c -> 'iva') = 0 then
      raise exception 'El IVA va por tipos: una lista con al menos una línea.' using errcode = '22023';
    end if;
    select count(*) into v_mal from jsonb_array_elements(v_c -> 'iva') t
     where jsonb_typeof(t -> 'tipo') <> 'number' or jsonb_typeof(t -> 'base') <> 'number' or jsonb_typeof(t -> 'cuota') <> 'number';
    if v_mal > 0 then raise exception 'Cada línea de IVA lleva su tipo, su base y su cuota (% sin ellos).', v_mal using errcode = '22023'; end if;
    select count(*) - count(distinct (t ->> 'tipo')::numeric) into v_mal from jsonb_array_elements(v_c -> 'iva') t;
    if v_mal > 0 then raise exception 'Un mismo tipo de IVA va en una sola línea.' using errcode = '22023'; end if;
    if exists (select 1 from jsonb_array_elements(v_c -> 'iva') t
                where nullif(t ->> 'tipo_id', '') is not null
                  and not exists (select 1 from public.tax_rate r where r.id = (t ->> 'tipo_id')::uuid and (r.is_system or r.account_id = v.account_id))) then
      raise exception 'Ese tipo de IVA no es de esta cuenta.' using errcode = '42501';
    end if;
    select coalesce(jsonb_agg(jsonb_build_object('tipo', (t ->> 'tipo')::numeric, 'base', round((t ->> 'base')::numeric, 2), 'cuota', round((t ->> 'cuota')::numeric, 2),
                                                 'recargo_tipo', nullif(t ->> 'recargo_tipo', '')::numeric, 'recargo', nullif(round(coalesce(nullif(t ->> 'recargo', '')::numeric, 0), 2), 0),
                                                 'tipo_id', nullif(t ->> 'tipo_id', '')::uuid) order by (t ->> 'tipo')::numeric), '[]'::jsonb)
      into v_iva from jsonb_array_elements(v_c -> 'iva') t;
    if v_iva is distinct from v_iva_antes then
      delete from public.supplier_invoice_tax x where x.supplier_invoice_id = v.id;
      insert into public.supplier_invoice_tax (account_id, supplier_invoice_id, tax_rate_id, vat_pct, base, vat_amount, surcharge_pct, surcharge_amount)
      select v.account_id, v.id, nullif(t ->> 'tipo_id', '')::uuid, (t ->> 'tipo')::numeric, (t ->> 'base')::numeric, (t ->> 'cuota')::numeric,
             nullif(t ->> 'recargo_tipo', '')::numeric, coalesce(nullif(t ->> 'recargo', '')::numeric, 0)
        from jsonb_array_elements(v_iva) t;
      select coalesce(sum((t ->> 'base')::numeric), 0), coalesce(sum((t ->> 'cuota')::numeric), 0), sum(nullif(t ->> 'recargo', '')::numeric)
        into n.tax_base_total, n.tax_total, n.surcharge_total from jsonb_array_elements(v_iva) t;
      v_cambios := v_cambios || jsonb_build_object('campo', 'iva', 'antes', v_iva_antes, 'ahora', v_iva);
      v_textos := array_append(v_textos, format('base %s y cuota %s → %s y %s',
        public.compras_euros(v.tax_base_total), public.compras_euros(v.tax_total), public.compras_euros(n.tax_base_total), public.compras_euros(n.tax_total)));
    end if;
  end if;

  -- La retención: su tipo, su base y su importe; o ninguna (como la 0790).
  if v_c ? 'retencion' then
    v_x := v_c -> 'retencion';
    v_ret_antes := case when v.withholding_rate_id is null and v.withholding_amount is null then null
                        else jsonb_build_object('tipo_id', v.withholding_rate_id, 'base', v.withholding_base, 'importe', v.withholding_amount) end;
    v_importe := case when jsonb_typeof(v_x) = 'object' then round(nullif(v_x ->> 'importe', '')::numeric, 2) end;
    if v_importe is null or v_importe = 0 then
      v_tasa := null; v_ret := null;
    else
      if v_importe < 0 then raise exception 'La retención se escribe en positivo: se resta del total.' using errcode = '22023'; end if;
      v_tasa := nullif(v_x ->> 'tipo_id', '')::uuid;
      v_tipo := nullif(v_x ->> 'tipo', '')::numeric;
      if v_tasa is not null then
        if not exists (select 1 from public.withholding_rate w where w.id = v_tasa and (w.is_system or w.account_id = v.account_id)) then
          raise exception 'Esa retención no es de esta cuenta.' using errcode = '42501';
        end if;
      else
        if v_tipo is null then raise exception 'Dime el tipo de la retención (el %%).' using errcode = '22023'; end if;
        select array_agg(w.id order by w.sort_order, w.code) into v_tasas from public.withholding_rate w
         where w.rate = v_tipo and (w.is_system or w.account_id = v.account_id)
           and (w.valid_from is null or w.valid_from <= n.invoice_date) and (w.valid_to is null or w.valid_to >= n.invoice_date);
        if v_tasas is null then raise exception 'No hay ninguna retención del % %%.', v_tipo using errcode = '22023'; end if;
        if cardinality(v_tasas) = 1 or v.withholding_rate_id = any (v_tasas) then
          v_tasa := case when v.withholding_rate_id = any (v_tasas) then v.withholding_rate_id else v_tasas[1] end;
        else
          raise exception 'Hay % retenciones del % %%: dime cuál con tipo_id.', cardinality(v_tasas), v_tipo using errcode = '22023';
        end if;
      end if;
      v_ret := jsonb_build_object('tipo_id', v_tasa, 'base', round(nullif(v_x ->> 'base', '')::numeric, 2), 'importe', v_importe);
    end if;
    if v_ret is distinct from v_ret_antes then
      n.withholding_rate_id := v_tasa; n.withholding_amount := case when v_ret is null then null else v_importe end;
      n.withholding_base := case when v_ret is null then null else (v_ret ->> 'base')::numeric end;
      v_cambios := v_cambios || jsonb_build_object('campo', 'retencion', 'antes', v_ret_antes, 'ahora', v_ret);
      v_textos := array_append(v_textos, format('retención %s → %s', case when v.withholding_amount is null then 'ninguna' else public.compras_euros(v.withholding_amount) end,
        case when v_ret is null then 'ninguna' else public.compras_euros(v_importe) end));
    end if;
  end if;
  n.grand_total := coalesce(n.tax_base_total, 0) + coalesce(n.tax_total, 0) + coalesce(n.surcharge_total, 0) - coalesce(n.withholding_amount, 0);
  if v_c ? 'iva' or v_c ? 'retencion' then
    if n.grand_total is distinct from v.grand_total then
      v_textos := array_append(v_textos, format('total %s → %s', public.compras_euros(v.grand_total), public.compras_euros(n.grand_total)));
    end if;
  else
    n.grand_total := v.grand_total;
  end if;

  -- El gasto repartido (las contrapartidas): cuentas del plan de su empresa, local de la cuenta o común.
  select coalesce(jsonb_agg(jsonb_build_object('cuenta', x.account_code, 'local', x.location_id, 'comun', x.is_common, 'importe', x.amount) order by x.position), '[]'::jsonb)
    into v_gasto_antes from public.supplier_invoice_expense x where x.supplier_invoice_id = v.id;
  if v_c ? 'gasto' then
    if jsonb_typeof(v_c -> 'gasto') <> 'array' then raise exception 'El gasto va en una lista: cuenta, local e importe.' using errcode = '22023'; end if;
    select count(*) into v_mal from jsonb_array_elements(v_c -> 'gasto') g where nullif(g ->> 'cuenta', '') is null or jsonb_typeof(g -> 'importe') <> 'number';
    if v_mal > 0 then raise exception 'Cada contrapartida lleva su cuenta y su importe (% sin ellos).', v_mal using errcode = '22023'; end if;
    select string_agg(distinct g ->> 'cuenta', ', ') into v_txt from jsonb_array_elements(v_c -> 'gasto') g
     where not exists (select 1 from public.company_account a where a.company_id = e.company_id and a.code = g ->> 'cuenta' and a.status = 'activa');
    if v_txt is not null then raise exception 'Estas cuentas no están (o no están activas) en el plan de la empresa: %.', v_txt using errcode = '22023'; end if;
    if exists (select 1 from jsonb_array_elements(v_c -> 'gasto') g where nullif(g ->> 'local', '') is not null
                  and not exists (select 1 from public.locations lo where lo.id = (g ->> 'local')::uuid and lo.account_id = v.account_id)) then
      raise exception 'Un local de las contrapartidas no es de esta cuenta.' using errcode = '42501';
    end if;
    select coalesce(jsonb_agg(jsonb_build_object('cuenta', g ->> 'cuenta', 'local', nullif(g ->> 'local', '')::uuid,
                                                 'comun', coalesce((g ->> 'comun')::boolean, nullif(g ->> 'local', '') is null),
                                                 'importe', round((g ->> 'importe')::numeric, 2)) order by o), '[]'::jsonb)
      into v_gasto from jsonb_array_elements(v_c -> 'gasto') with ordinality as q(g, o);
    if v_gasto is distinct from v_gasto_antes then
      delete from public.supplier_invoice_expense x where x.supplier_invoice_id = v.id;
      insert into public.supplier_invoice_expense (account_id, supplier_invoice_id, position, account_code, location_id, is_common, amount)
      select v.account_id, v.id, (o - 1)::int, g ->> 'cuenta', nullif(g ->> 'local', '')::uuid, (g ->> 'comun')::boolean, (g ->> 'importe')::numeric
        from jsonb_array_elements(v_gasto) with ordinality as q(g, o);
      v_cambios := v_cambios || jsonb_build_object('campo', 'gasto', 'antes', v_gasto_antes, 'ahora', v_gasto);
      v_textos := array_append(v_textos, format('contrapartidas %s', (select string_agg(format('%s %s', g ->> 'cuenta', public.compras_euros((g ->> 'importe')::numeric)), ' + ' order by o)
                                                                      from jsonb_array_elements(v_gasto) with ordinality as q(g, o))));
    end if;
  end if;

  -- ── La fecha del asiento: la contable (o la de la factura). En el MISMO ejercicio, con su mes abierto y su IVA sin presentar ──
  v_fecha_asiento := coalesce(nullif(p_asiento ->> 'fecha', '')::date, n.accounting_date, n.invoice_date);
  if v_fecha_asiento is distinct from coalesce(n.accounting_date, n.invoice_date) then
    raise exception 'El asiento va en la fecha contable (%), no en el %: no se mueve solo al modificar.',
      to_char(coalesce(n.accounting_date, n.invoice_date), 'DD/MM/YYYY'), to_char(v_fecha_asiento, 'DD/MM/YYYY') using errcode = '23514';
  end if;
  select * into y from public.fiscal_year where id = e.fiscal_year_id;
  if v_fecha_asiento not between y.starts_on and y.ends_on then
    raise exception 'La fecha contable tiene que quedar en el ejercicio % (del % al %): su número de asiento es de ese ejercicio.',
      y.code, to_char(y.starts_on, 'DD/MM/YYYY'), to_char(y.ends_on, 'DD/MM/YYYY') using errcode = '23514';
  end if;
  if exists (select 1 from public.fiscal_period_lock k where k.company_id = e.company_id and k.month = date_trunc('month', v_fecha_asiento)::date and k.reopened_at is null) then
    raise exception 'El mes de % está cerrado: la fecha contable no puede ir ahí.', to_char(v_fecha_asiento, 'MM/YYYY') using errcode = '23514';
  end if;
  v_p := coalesce(public.conta_iva_presentado(e.company_id, coalesce(n.deduct_from, v_fecha_asiento)), public.conta_iva_presentado(e.company_id, v_fecha_asiento));
  if v_p is not null then
    raise exception 'El IVA del % ya está presentado: la fecha no puede ir ahí.',
      case when v_p->>'periodo' ~ 'T$' then v_p->>'periodo' else 'mes ' || (v_p->>'periodo') end using errcode = '23514';
  end if;

  -- ── Los pagos se quedan ──
  select coalesce(sum(p.amount), 0) into v_pagado from public.supplier_invoice_payment p where p.invoice_id = v.id and p.entry_id is not null;
  if v_pagado > 0 and n.supplier_id is distinct from v.supplier_id then
    raise exception 'Tiene % pagados al proveedor de antes: con pagos no se cambia el proveedor. Quita sus pagos antes.', public.compras_euros(v_pagado) using errcode = '23514';
  end if;
  if v_pagado > n.grand_total + 0.005 then
    raise exception 'Tiene % pagados y el total nuevo es %: no puede quedar por debajo de lo pagado. Cambia o quita un pago antes.',
      public.compras_euros(v_pagado), public.compras_euros(n.grand_total) using errcode = '23514';
  end if;
  if v_pagado = 0 and v.status = 'pagada' and n.grand_total is distinct from v.grand_total then
    raise exception 'Está pagada por el banco: el total no se cambia aquí. Deshaz su pago antes.' using errcode = '23514';
  end if;

  -- ── El asiento que sale: cuentas del plan, cuadra, y el proveedor lleva el total de la factura ──
  select round(sum(coalesce(nullif(x ->> 'debe', '')::numeric, 0)), 2), round(sum(coalesce(nullif(x ->> 'haber', '')::numeric, 0)), 2),
         count(*) filter (where coalesce(nullif(x ->> 'debe', '')::numeric, 0) < 0 or coalesce(nullif(x ->> 'haber', '')::numeric, 0) < 0)
    into v_debe, v_haber, v_mal from jsonb_array_elements(v_lineas) x;
  if v_mal > 0 then raise exception 'En el asiento, el debe y el haber van en positivo.' using errcode = '22023'; end if;
  if v_debe <> v_haber or v_debe = 0 then
    raise exception 'El asiento no cuadra: debe %, haber %.', public.compras_euros(v_debe), public.compras_euros(v_haber) using errcode = '23514';
  end if;
  select string_agg(distinct coalesce(nullif(x ->> 'cuenta', ''), '(sin cuenta)'), ', ') into v_txt from jsonb_array_elements(v_lineas) x
   where not exists (select 1 from public.company_account a where a.company_id = e.company_id and a.code = x ->> 'cuenta' and a.status = 'activa');
  if v_txt is not null then raise exception 'El asiento usa cuentas que no están (o no están activas) en el plan de la empresa: %.', v_txt using errcode = '22023'; end if;
  select k.company_account_id into v_prov_cta from public.company_account_link k
   where k.company_id = e.company_id and k.entity = 'supplier' and k.entity_id = n.supplier_id::text and k.role = 'principal' limit 1;
  if v_prov_cta is null then
    raise exception 'El proveedor no tiene subcuenta en esta empresa: dásela en su ficha antes de modificar la factura.' using errcode = '23514';
  end if;
  select coalesce(sum(case when v_abono then coalesce(nullif(x ->> 'debe', '')::numeric, 0) else coalesce(nullif(x ->> 'haber', '')::numeric, 0) end), 0)
    into v_prov_total from jsonb_array_elements(v_lineas) x join public.company_account a on a.company_id = e.company_id and a.code = x ->> 'cuenta'
   where a.id = v_prov_cta;
  if round(v_prov_total, 2) <> round(abs(n.grand_total), 2) then
    raise exception 'El asiento no lleva el total de la factura en el proveedor: % en su subcuenta y la factura suma %.',
      public.compras_euros(v_prov_total), public.compras_euros(n.grand_total) using errcode = '23514';
  end if;

  -- ── El respaldo: la factura, el asiento, su libro de IVA y la cadena de este asiento y los de detrás ──
  v_factura_antes := jsonb_build_object('factura', to_jsonb(v), 'iva', v_iva_antes, 'gasto', v_gasto_antes);
  select coalesce(jsonb_agg(jsonb_build_object('entry_id', o.id, 'chain_seq', o.chain_seq, 'prev_hash', o.prev_hash, 'hash', o.hash) order by o.chain_seq), '[]')
    into v_cadena from public.journal_entry o where o.company_id = e.company_id and o.chain_seq >= e.chain_seq;
  select coalesce(jsonb_agg(to_jsonb(j) order by j.position), '[]') into v_antes from public.journal_line j where j.entry_id = e.id;
  select coalesce(jsonb_agg(to_jsonb(b)), '[]') into v_libro_antes from public.vat_book_entry b where b.entry_id = e.id;

  -- ── La factura, guardada ──
  update public.supplier_invoice
     set supplier_id = n.supplier_id, invoice_number = n.invoice_number, invoice_date = n.invoice_date, accounting_date = n.accounting_date,
         vat_operation = n.vat_operation, entry_concept = n.entry_concept, notes = n.notes,
         tax_base_total = n.tax_base_total, tax_total = n.tax_total, surcharge_total = n.surcharge_total, grand_total = n.grand_total,
         withholding_rate_id = n.withholding_rate_id, withholding_amount = n.withholding_amount, withholding_base = n.withholding_base,
         -- El asiento tocado a mano es ya el modificado: si se vuelve a proponer (después de «Borrar su asiento»), sale igual.
         entry_overrides = (select jsonb_agg(jsonb_build_object('posicion', o, 'cuenta', x ->> 'cuenta', 'debe', coalesce(nullif(x ->> 'debe', '')::numeric, 0),
                                                                'haber', coalesce(nullif(x ->> 'haber', '')::numeric, 0), 'concepto', x ->> 'concepto',
                                                                'local', nullif(x ->> 'local_id', '')) order by o)
                              from jsonb_array_elements(v_lineas) with ordinality as q(x, o)),
         updated_at = now()
   where id = v.id;

  -- ── El MISMO asiento, con sus líneas nuevas: solo en esta transacción, sin los dos candados de «inalterable» ──
  set constraints public.trg_journal_entry_valida_con_pdf immediate;
  alter table public.journal_entry disable trigger trg_journal_entry_inalterable;
  alter table public.journal_line disable trigger trg_journal_line_inalterable;

  delete from public.vat_book_entry where entry_id = e.id;
  delete from public.journal_line where entry_id = e.id;
  update public.journal_entry
     set entry_date = v_fecha_asiento,
         concept = coalesce(nullif(btrim(p_asiento ->> 'concepto'), ''), e.concept),
         party_id = case when p_asiento ? 'party_id' then nullif(p_asiento ->> 'party_id', '')::uuid else e.party_id end,
         document_ref = coalesce(nullif(p_asiento ->> 'documento', ''), n.invoice_number, e.document_ref),
         document_date = n.invoice_date
   where id = e.id;
  for l in select * from jsonb_array_elements(v_lineas) loop
    v_pos := v_pos + 1;
    select * into v_cta from public.company_account where company_id = e.company_id and code = l ->> 'cuenta';
    insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, concept, location_id, is_common,
                                     brand_id, party_id, document_ref, tax_rate_id, tax_base, vat_book, vat_deductible, tax_documents,
                                     withholding_rate_id, withholding_base, withholding_model, withholding_period, channel_id)
    values (e.account_id, e.company_id, e.id, v_pos, v_cta.id, coalesce(nullif(l ->> 'debe', '')::numeric, 0), coalesce(nullif(l ->> 'haber', '')::numeric, 0),
            l ->> 'concepto', nullif(l ->> 'local_id', '')::uuid, coalesce((l ->> 'comun')::boolean, false), nullif(l ->> 'marca_id', '')::uuid,
            nullif(l ->> 'tercero_id', '')::uuid, l ->> 'documento',
            nullif(l -> 'iva' ->> 'tipo_id', '')::uuid, (l -> 'iva' ->> 'base')::numeric, l -> 'iva' ->> 'libro', l -> 'iva' ->> 'deducible',
            coalesce((l -> 'iva' ->> 'facturas')::int, 1),
            nullif(l -> 'retencion' ->> 'tipo_id', '')::uuid, (l -> 'retencion' ->> 'base')::numeric, l -> 'retencion' ->> 'modelo',
            nullif(l -> 'retencion' ->> 'periodo', ''), nullif(l ->> 'canal_id', '')::uuid);
  end loop;

  -- Las reglas de validar, sobre el asiento cambiado (las mismas que journal_entry_validar).
  select m.motivo into v_txt from public.conta_motivos_para_validar(e.id) m order by m.orden limit 1;
  if v_txt is not null then raise exception '%', v_txt using errcode = '23514'; end if;

  -- Su libro de IVA, con la función de siempre.
  perform public.conta_vat_book_desde_asiento(e.id);

  -- La cadena: desde este asiento, cada huella con la función de siempre (los eslabones y su orden no cambian).
  select hash into v_prev from public.journal_entry where company_id = e.company_id and chain_seq is not null and chain_seq < e.chain_seq order by chain_seq desc limit 1;
  for rr in select o.id from public.journal_entry o where o.company_id = e.company_id and o.chain_seq >= e.chain_seq order by o.chain_seq loop
    update public.journal_entry set prev_hash = v_prev where id = rr.id;
    update public.journal_entry set hash = public.journal_huella(v_prev, public.journal_entry_canonico(rr.id)) where id = rr.id returning hash into v_prev;
  end loop;

  alter table public.journal_line enable trigger trg_journal_line_inalterable;
  alter table public.journal_entry enable trigger trg_journal_entry_inalterable;
  set constraints public.trg_journal_entry_valida_con_pdf deferred;

  if public._conta_cadena_rota(e.company_id) <> 0 then
    raise exception 'No se modifica nada: después de cambiarlo, la cadena de huellas no cuadra.' using errcode = '23514';
  end if;
  if (select number from public.journal_entry where id = e.id) is distinct from e.number then
    raise exception 'No se modifica nada: el asiento ha cambiado de número.' using errcode = '23514';
  end if;

  -- ── Lo pagado: si ya no la cubre, vuelve a «pagada en parte»; si la cubre, pagada ──
  if v_pagado > 0 then
    perform public._conta_k10c_estado(v.id, v_quien);
    v_pagos_txt := case when v_pagado >= n.grand_total - 0.005 then format(' Sus pagos (%s) la siguen cubriendo.', public.compras_euros(v_pagado))
                        else format(' Sus pagos se quedan (%s): faltan %s por pagar.', public.compras_euros(v_pagado), public.compras_euros(n.grand_total - v_pagado)) end;
  end if;

  -- ── El historial ──
  select coalesce(jsonb_agg(to_jsonb(j) order by j.position), '[]') into v_despues from public.journal_line j where j.entry_id = e.id;
  select jsonb_build_object('factura', to_jsonb(s),
           'iva', (select coalesce(jsonb_agg(jsonb_build_object('tipo', x.vat_pct, 'base', x.base, 'cuota', x.vat_amount, 'recargo_tipo', x.surcharge_pct,
                                                                'recargo', nullif(x.surcharge_amount, 0), 'tipo_id', x.tax_rate_id) order by x.vat_pct), '[]'::jsonb)
                     from public.supplier_invoice_tax x where x.supplier_invoice_id = v.id),
           'gasto', (select coalesce(jsonb_agg(jsonb_build_object('cuenta', x.account_code, 'local', x.location_id, 'comun', x.is_common, 'importe', x.amount) order by x.position), '[]'::jsonb)
                       from public.supplier_invoice_expense x where x.supplier_invoice_id = v.id))
    into v_factura_despues from public.supplier_invoice s where s.id = v.id;
  if v_antes = v_despues and jsonb_array_length(v_cambios) = 0 then
    v_textos := array_append(v_textos, 'nada distinto');
  elsif v_antes is distinct from v_despues and jsonb_array_length(v_cambios) = 0 then
    v_textos := array_append(v_textos, 'el asiento');
  end if;
  insert into public.conta_recibida_modificada (account_id, company_id, invoice_id, entry_id, numero, lineas_antes, lineas_despues, cadena_antes, quien,
                                                factura_antes, factura_despues, iva_antes, cambios)
  values (v.account_id, v.company_id, v.id, e.id, e.number, v_antes, v_despues, v_cadena, v_quien, v_factura_antes, v_factura_despues, v_libro_antes, v_cambios)
  returning id into v_reg;
  -- En el historial de la factura (supplier_invoice_change, una lista como la de «guardar»): cada campo con su antes y
  -- su ahora, y al final la fila «modificada» con el asiento y la frase (la ficha la enseña en «Más › Historial»).
  insert into public.supplier_invoice_change (account_id, supplier_invoice_id, by_name, what, cambios)
  values (v.account_id, v.id, v_quien, 'guardar',
          v_cambios || jsonb_build_array(jsonb_build_object('campo', 'modificada', 'asiento', e.number, 'serie', e.series,
                                                             'texto', array_to_string(v_textos, ', '), 'registro', v_reg)));
  insert into public.document_activity (account_id, company_id, inbox_id, supplier_invoice_id, journal_entry_id, actor, actor_name, action, text)
  values (v.account_id, v.company_id, v.inbox_id, v.id, e.id, 'persona', v_quien, 'corregida',
          format('%s ha modificado la factura contabilizada (asiento %s/%s, el mismo número): %s.', v_quien, e.series, e.number, array_to_string(v_textos, ', ')));
  return jsonb_build_object(
    'texto', format('Modificada: sigue siendo el asiento %s/%s, con %s.%s', e.series, e.number, array_to_string(v_textos, ', '), v_pagos_txt),
    'numero', e.number, 'serie', e.series, 'total', n.grand_total, 'pagado', v_pagado, 'registro', v_reg);
end $function$;
comment on function public.conta_recibida_modificar_entera(uuid, jsonb, jsonb, text) is
  'X40 · «Modificar» una recibida contabilizada entera (proveedor, número, fechas, tipo de operación, IVA, retención, recargo, contrapartidas, concepto, observaciones) en el MISMO asiento (mismo id, número y eslabón): líneas rehechas con el asiento de la pantalla y comprobadas (cuadra, proveedor = total, reglas de validar), libro de IVA rehecho, candados quitados solo en la transacción, cadena vuelta a encadenar y comprobada; los pagos se quedan. Historial en conta_recibida_modificada, supplier_invoice_change y document_activity.';
revoke all on function public.conta_recibida_modificar_entera(uuid, jsonb, jsonb, text) from public, anon;
grant execute on function public.conta_recibida_modificar_entera(uuid, jsonb, jsonb, text) to authenticated, service_role;
