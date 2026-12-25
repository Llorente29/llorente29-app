-- supabase/migrations/20261225T0030_yg4p2r_rev2_nuevos_y_tickets.sql
-- cambia: public.supplier_invoice · prueba: supabase/staging/sql/20261225_yg4p2r_rev2_nuevos_y_tickets_prueba.sql
-- cambia: public._conta_lectura_vale(uuid) · prueba: supabase/staging/sql/20261225_yg4p2r_rev2_nuevos_y_tickets_prueba.sql
-- cambia: public._conta_estimacion_recibida_segura(uuid) · prueba: supabase/staging/sql/20261225_yg4p2r_rev2_nuevos_y_tickets_prueba.sql
-- cambia: public._conta_estimacion_recibidas_solas(uuid) · prueba: supabase/staging/sql/20261225_yg4p2r_rev2_nuevos_y_tickets_prueba.sql
-- cambia: public._conta_recibida_ue(uuid) · prueba: supabase/staging/sql/20261225_yg4p2r_rev2_nuevos_y_tickets_prueba.sql
-- cambia: public.conta_estimacion_gasto_erp10(uuid) · prueba: supabase/staging/sql/20261225_yg4p2r_rev2_nuevos_y_tickets_prueba.sql
-- cambia: public.conta_estimacion_iva_al_gasto_erp10(uuid) · prueba: supabase/staging/sql/20261225_yg4p2r_rev2_nuevos_y_tickets_prueba.sql
-- cambia: public.conta_erp10_recibidas_pendientes(integer) · prueba: supabase/staging/sql/20261225_yg4p2r_rev2_nuevos_y_tickets_prueba.sql
-- cambia: public._conta_erp10_gastos_sin_entrar(interval) · prueba: supabase/staging/sql/20261225_yg4p2r_rev2_nuevos_y_tickets_prueba.sql
-- cambia: public.conta_impuesto_303_apuntes(uuid,integer,text) · prueba: supabase/staging/sql/20261225_yg4p2r_rev2_nuevos_y_tickets_prueba.sql
--
-- REV2 · LAS DE PROVEEDOR NUEVO Y LOS TICKETS TAMBIÉN SE GUARDAN SOLOS (Julio, 24/12 14:23: «Sí, las dos cosas»; el ticket sin el N.I.F. del cliente, sin
-- descontar su I.V.A.; con lista y cada una se puede deshacer).
--   1. Proveedor nuevo. El grupo: el que llevan los demás clientes del despacho con ese proveedor (cinco o más y más de la mitad, o de dos a cuatro y todos el
--      mismo); si no, el que más usa el cliente; si no tiene compras, el 27 «otros gastos». Medido el 24/12 en 3.674 primeras facturas de 2026: acierta el 95 %,
--      70–76 % y 52 %. El grupo no cambia el total que se deduce (todos van a la 02 del 130); sí la casilla de la Renta. Por eso queda dicho en su porqué.
--      A una persona: con retención, la que puede ser un bien de inversión (más de 300 € de base), la de fuera de la UE, la que los demás no llevan como gasto
--      corriente y la del cliente con prorrata, recargo o el I.V.A. al gasto.
--   2. Ticket: la que no lleva el N.I.F. del cliente (ni el nombre de otro) y trae I.V.A. español. Su I.V.A. va al gasto, como el grupo 19 de ERP10 (COM1): en
--      los libros, el 130 y la Renta; el 303 y el 390 no lo deducen. Vale para toda recibida de un autónomo nacida en Sumied y marcada «su I.V.A. no se deduce»
--      (no va a nombre, ticket sin N.I.F. u otro motivo), que hasta hoy no lo miraba ni el 303 ni el libro. «Sin ROI» no: esa se autoliquida, como en ERP10.
--   3. El ticket de un proveedor de la UE (Amazon, Uber, Apple) vuelve a los importes de su papel: no se autoliquida lo que cobró su I.V.A. como a un particular.
--   4. También los de un proveedor ya conocido, que se guardaban solos deduciendo su I.V.A. Los que Sumied guardó así (ocho el 24/12) se corrigen aquí.
--   5. La que va a nombre de otro no se guarda sola nunca. Con otro N.I.F. pero su mismo nombre entero, solo si uno de los dos es un NIE (el de antes).
--   6. Un ticket y su factura (el canje, o la que junta varios) no entran los dos: el segundo, a una persona.
--   7. Nada de antes del 01/10/2026 ni de un trimestre reabierto. Y un ticket no sube solo a Cegid: por la API no está medido cómo entra su grupo 19, y mandado como
--      los demás lo deduciría.
--
-- CAMBIA nueve funciones con su respaldo y la misma firma (regla 2). Las del 303, la UE, la cola de Cegid y su aviso, por sustitución de un trozo medido en producción el 24/12.
-- DATOS: solo las recibidas del punto 4, de un trimestre abierto y que no están en Cegid: su marca y, las de la UE, los importes de su papel. Nada va a clientes ni a
-- ERP10, y nada en el camino del pedido. Se puede pasar dos veces. Vuelta atrás: supabase/vuelta-atras/20261225T0030_yg4p2r_rev2_nuevos_y_tickets.down.sql

-- 1 · El I.V.A. que va al gasto ──────────────────────────────────────────────────────────────────────────────────────────────
-- De una recibida nacida en Sumied, del 4T de 2026 en adelante: su I.V.A. y su recargo, si está marcada «su I.V.A. no se deduce». null = no lo lleva. De la que ya se ha leído de Cegid manda
-- lo de Cegid (conta_estimacion_erp10_tipo, COM1).
create or replace function public._conta_iva_al_gasto(p_invoice uuid)
returns numeric language sql stable security definer set search_path = public as $$
  select nullif(coalesce(v.tax_total, 0) + coalesce(v.surcharge_total, 0), 0)
    from public.supplier_invoice v
   where v.id = p_invoice and v.invoice_date >= date '2026-10-01' /* lo presentado no cambia */ and v.vat_non_deductible and v.vat_non_deductible_reason in ('ticket_sin_nif', 'no_a_nombre', 'otro')
     and coalesce(v.source, '') <> 'traida' and public._conta_303_estimacion(v.company_id)
     and not exists (select 1 from public.conta_estimacion_erp10 x
                       join public.conta_estimacion_erp10_tipo k on k.company_id = x.company_id and k.ejercicio = x.ejercicio and k.actividad = x.actividad and k.numero = x.numero
                      where x.company_id = v.company_id and x.tipo = 'recibida' and x.documento_id = v.id)
$$;

-- Las palabras de un nombre, para compararlo con otro: sin acentos, sin repetir, sin las cortas ni las de un ticket sin cliente («CLIENTE CONTADO»).
create or replace function public._conta_palabras_nombre(p_nombre text)
returns text[] language sql immutable set search_path = public as $$
  select coalesce(array_agg(distinct w), '{}')
    from regexp_split_to_table(translate(upper(coalesce(p_nombre, '')), 'ÁÉÍÓÚÜÀÈÌÒÙÏÇÑ', 'AEIOUUAEIOUICN'), '[^A-Z0-9]+') w
   where length(w) >= 3 and w not in ('DEL', 'LAS', 'LOS', 'DON', 'SLU', 'SAU', 'CLIENTE', 'CLIENTES', 'CONTADO', 'VARIOS', 'VENTA', 'VENTAS', 'PUBLICO', 'MOSTRADOR', 'PARTICULAR', 'CONSUMIDOR', 'FINAL', 'GENERICO')
$$;

-- ¿A nombre de quién va? «suya» (su N.I.F.; o su nombre, si no hay I.V.A. que deducir o el N.I.F. es su NIE de antes), «ticket» (sin N.I.F. y con I.V.A. español),
-- «dudosa» (no lo dice y no lleva I.V.A., o no hay lectura que mirar) u «otro». Los nombres, por sus palabras, sin acentos y en cualquier orden: con una en el papel que
-- no sea del cliente, es otro (un familiar comparte los apellidos).
create or replace function public._conta_recibida_para_quien(p_invoice uuid)
returns text language plpgsql stable security definer set search_path = public as $$
declare v public.supplier_invoice; v_caso text; v_papel text[]; v_legal text[]; v_suyas text[]; v_nif text; v_suyo text; v_iva boolean;
begin
  select * into v from public.supplier_invoice where id = p_invoice;
  if v.recipient_answer in ('es_de_esta', 'deduce') then return 'suya'; end if;
  v_caso := public._conta_de_quien(v.id) ->> 'caso';
  if v_caso is null then return 'dudosa'; end if;   -- sin lectura, o de un lote: nadie ha mirado a nombre de quién va
  if v_caso = 'empresa' then return 'suya'; end if;
  if v_caso = 'otra_sociedad' then return 'otro'; end if;
  v_nif := public._conta_nif_clave(v.reading -> 'factura' -> 'destinatario' ->> 'nif');
  -- El I.V.A. que trae el papel: en la de la UE, el de antes de autoliquidarla.
  v_iva := coalesce((select u.cuota_antes from public.conta_recibida_ue u where u.invoice_id = v.id), v.tax_total, 0) <> 0;
  select public._conta_nif_clave(c.tax_id), public._conta_palabras_nombre(c.legal_name), public._conta_palabras_nombre(concat_ws(' ', c.legal_name, c.trade_name))
    into v_suyo, v_legal, v_suyas from public.company c where c.id = v.company_id;
  v_papel := public._conta_palabras_nombre(v.reading -> 'factura' -> 'destinatario' ->> 'nombre');
  if v_nif is not null then
    -- Otro N.I.F.: solo si es su nombre entero, ni más ni menos, y uno de los dos es un NIE.
    return case when cardinality(v_legal) >= 2 and v_papel @> v_legal and v_papel <@ v_legal and (v_nif ~ '^[XYZ]' or v_suyo ~ '^[XYZ]') then 'suya' else 'otro' end;
  end if;
  if not v_papel <@ v_suyas then return 'otro'; end if;
  if v_iva then return 'ticket'; end if;
  return case when cardinality(v_papel) > 0 then 'suya' else 'dudosa' end;
end $$;

-- El grupo de la primera factura de un proveedor en los libros de un cliente, con su porqué; o el motivo de que no lo haya. Nunca uno que no sea un gasto corriente.
create or replace function public._conta_grupo_proveedor_nuevo(p_invoice uuid, p_ticket boolean)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  corrientes constant text[] := array['01', '03', '06', '10', '11', '12', '13', '14', '15', '16', '17', '18', '20', '21', '27'];
  v public.supplier_invoice; v_clave text; v_grupo text; v_con int; v_total int; v_raros int; v_nombre text; v_bien boolean; v_nif text; v_pais text; v_base numeric;
begin
  select * into v from public.supplier_invoice where id = p_invoice;
  if coalesce(v.withholding_amount, 0) <> 0 then return jsonb_build_object('motivo', 'lleva retención'); end if;
  -- El cliente que no se deduce el I.V.A., o no entero (la misma vara que _conta_grupo_del_despacho). En un ticket da igual: va entero al gasto.
  if not p_ticket and coalesce(v.tax_total, 0) <> 0 and (
       exists (select 1 from public.conta_estimacion_erp10_tipo t where t.company_id = v.company_id and t.ejercicio >= extract(year from v.invoice_date)::int - 1
                and (t.iva_gasto is not null or t.recargo_eq or t.prorrata))
       or exists (select 1 from public.company_tax_profile t where t.company_id = v.company_id and (t.vat_surcharge or t.vat_prorata))
       or exists (select 1 from public.conta_estimacion_linea l join public.conta_estimacion_grupo g on g.id = l.grupo_id
                   where g.company_id = v.company_id and g.documento = 'recibida' and l.grupo = '19')
       or exists (select 1 from public.conta_estimacion_grupo g where g.company_id = v.company_id and g.documento = 'recibida' and g.grupo = '19')) then
    return jsonb_build_object('motivo', 'este cliente no se deduce todo el IVA');
  end if;
  select upper(regexp_replace(coalesce(nullif(v.issuer_tax_id, ''), s.tax_id), '[^A-Za-z0-9]', '', 'g')), upper(s.country_code) into v_nif, v_pais
    from public.supplier s where s.id = v.supplier_id and s.account_id = v.account_id;
  v_clave := public._conta_nif_clave(v_nif);
  -- De fuera de la UE: puede tocar autoliquidarla (inversión del sujeto pasivo), y eso no lo hace nadie solo.
  if public._conta_pais_ue_del_nif(v_nif) is null and (v_nif ~ '^(?!ES)[A-Z]{2}' or coalesce(v_pais, 'ES') not in ('ES', 'AT', 'BE', 'BG', 'CY', 'CZ', 'DE', 'DK', 'EE', 'GR', 'FI', 'FR', 'HR', 'HU',
       'IE', 'IT', 'LT', 'LU', 'LV', 'MT', 'NL', 'PL', 'PT', 'RO', 'SE', 'SI', 'SK')) then
    return jsonb_build_object('motivo', 'es de fuera de la UE');
  end if;
  -- Un voto por cliente: el grupo de la última que tiene guardada de él.
  with ultimas as (
    select distinct on (g.company_id) g.company_id, g.grupo
      from public.supplier s
      join public.supplier_invoice i on i.supplier_id = s.id and i.account_id = s.account_id
      join public.conta_estimacion_grupo g on g.documento = 'recibida' and g.documento_id = i.id
     where s.account_id = v.account_id and v_clave is not null and public._conta_nif_clave(s.tax_id) = v_clave and g.company_id <> v.company_id and g.grupo is not null
     order by g.company_id, i.invoice_date desc nulls last, g.id
  ), votos as (select u.grupo, count(*)::int n from ultimas u where u.grupo = any (corrientes) group by 1)
  select (select x.grupo from votos x order by x.n desc, x.grupo limit 1), (select max(x.n) from votos x), (select count(*)::int from ultimas),
         (select count(*)::int from ultimas u where u.grupo <> all (corrientes)), exists (select 1 from ultimas u where u.grupo in ('29', '30')) into v_grupo, v_con, v_total, v_raros, v_bien;
  -- Los demás no lo llevan como un gasto corriente (una mutua, un sueldo, un bien): no se inventa otro grupo.
  if v_raros > 0 and v_raros >= coalesce(v_con, 0) then
    return jsonb_build_object('motivo', case when v_bien then 'puede ser un bien de inversión' else 'en otros clientes no es un gasto corriente' end);
  end if;
  if not ((v_total >= 5 and v_con * 2 > v_total) or (v_total between 2 and 4 and v_con = v_total)) then v_grupo := null; end if;
  -- Un bien de inversión no es un gasto de una vez. Con más de 300 € de base, solo si los demás lo llevan en un grupo que no puede ser un bien (alquiler, profesionales,
  -- suministros, seguros, financieros) o son cinco o más, nadie como bien; y nunca con más de 3.000 €.
  v_base := abs(coalesce((select u.base_antes from public.conta_recibida_ue u where u.invoice_id = v.id and p_ticket), v.tax_base_total, v.grand_total));
  if v_base > 300 and (v_grupo is null or v_bien or v_base > 3000 or not (v_grupo in ('12', '14', '15', '17', '21') or v_total >= 5)) then
    return jsonb_build_object('motivo', 'puede ser un bien de inversión');
  end if;
  if v_grupo is not null then
    select g.descripcion into v_nombre from public.conta_grupo_estimacion g where g.tipo = 'gastos' and g.codigo = v_grupo;
    return jsonb_build_object('grupo', v_grupo, 'porque', format('«%s», el que llevan %s de %s clientes del despacho', lower(coalesce(v_nombre, v_grupo)), v_con, v_total));
  end if;
  -- El que más usa el cliente en sus compras de este año y el anterior.
  select g.grupo into v_grupo
    from public.conta_estimacion_grupo g join public.supplier_invoice i on i.id = g.documento_id
   where g.documento = 'recibida' and g.company_id = v.company_id and g.grupo = any (corrientes) and i.invoice_date >= make_date(extract(year from v.invoice_date)::int - 1, 1, 1)
   group by g.grupo order by count(*) desc, g.grupo limit 1;
  select g.descripcion into v_nombre from public.conta_grupo_estimacion g where g.tipo = 'gastos' and g.codigo = coalesce(v_grupo, '27');
  return jsonb_build_object('grupo', coalesce(v_grupo, '27'),
    'porque', format(case when v_grupo is null then '«%s», porque el cliente aún no tiene compras' else '«%s», el que más usa el cliente (es una estimación)' end, lower(coalesce(v_nombre, v_grupo, '27'))));
end $$;

-- La actividad de casi todas las compras de un cliente con varias en marcha: 95 de cada 100, de diez o más, este año y el anterior. Si no la hay, null.
create or replace function public._conta_actividad_de_las_compras(p_company uuid, p_fecha date)
returns uuid language sql stable security definer set search_path = public as $$
  with c as (
    select g.actividad_id, count(*) n, sum(count(*)) over () total
      from public.conta_estimacion_grupo g join public.supplier_invoice i on i.id = g.documento_id
     where g.documento = 'recibida' and g.company_id = p_company and i.invoice_date >= make_date(extract(year from p_fecha)::int - 1, 1, 1)
       and g.actividad_id in (select a.id from public.company_activity a where a.company_id = p_company and a.ended_on is null)
     group by 1
  ) select c.actividad_id from c where c.total >= 10 and c.n >= 0.95 * c.total
$$;

-- 2 · El papel del ticket de la UE ───────────────────────────────────────────────────────────────────────────────────────────
-- Vuelve a los importes de su papel (los guardó UE1 en conta_recibida_ue). Solo si el papel traía I.V.A.: sin él, sigue autoliquidada.
create or replace function public._conta_recibida_papel(p_invoice uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare v public.supplier_invoice; u public.conta_recibida_ue;
begin
  select * into v from public.supplier_invoice where id = p_invoice for update;
  select * into u from public.conta_recibida_ue where invoice_id = p_invoice for update;
  if u.invoice_id is null or coalesce(u.cuota_antes, 0) = 0 or jsonb_array_length(u.impuestos_antes) = 0 then return false; end if;
  delete from public.supplier_invoice_tax where supplier_invoice_id = v.id;
  insert into public.supplier_invoice_tax (account_id, supplier_invoice_id, tax_rate_id, vat_pct, base, vat_amount, surcharge_pct, surcharge_amount, import_position)
  select v.account_id, v.id, (t ->> 'tax_rate_id')::uuid, (t ->> 'vat_pct')::numeric, (t ->> 'base')::numeric, (t ->> 'vat_amount')::numeric, (t ->> 'surcharge_pct')::numeric,
         coalesce((t ->> 'surcharge_amount')::numeric, 0), (t ->> 'import_position')::int
    from jsonb_array_elements(u.impuestos_antes) t;
  delete from public.conta_recibida_ue where invoice_id = v.id;
  update public.supplier_invoice set vat_operation = null, tax_base_total = u.base_antes, tax_total = u.cuota_antes, updated_at = now() where id = v.id;
  return true;
end $$;

-- Cuando a una recibida de un autónomo se le pone o se le quita «su I.V.A. no se deduce» (lo diga Sumied o una persona): los importes que le tocan. Y no se cambia lo
-- presentado ni lo que ya está en Cegid: hasta hoy la marca no movía ninguna cifra de un autónomo.
create or replace function public.tg_conta_iva_al_gasto()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  motivos constant text[] := array['ticket_sin_nif', 'no_a_nombre', 'otro'];
  v_es boolean := coalesce(new.vat_non_deductible, false) and coalesce(new.vat_non_deductible_reason = any (motivos), false);
  v_era boolean := coalesce(old.vat_non_deductible, false) and coalesce(old.vat_non_deductible_reason = any (motivos), false);
begin
  if v_es = v_era or coalesce(new.source, '') = 'traida' or new.company_id is null or new.invoice_date < date '2026-10-01' or not public._conta_303_estimacion(new.company_id) then return null; end if;
  if exists (select 1 from public.conta_estimacion_grupo g where g.documento = 'recibida' and g.documento_id = new.id) then
    if public.conta_mes_cerrado(new.company_id, new.invoice_date) or public.conta_iva_presentado(new.company_id, new.invoice_date) is not null
       or public._conta_traida_libros_presentado(new.company_id, new.invoice_date) is not null
       or exists (select 1 from public.fiscal_period_lock l where l.company_id = new.company_id and l.month = date_trunc('month', new.invoice_date)::date and l.reopened_at is null) then
      raise exception 'Su trimestre ya está presentado o cerrado: no se cambia si su IVA se deduce.' using errcode = '22023';
    end if;
    if exists (select 1 from public.conta_estimacion_erp10 x where x.company_id = new.company_id and x.tipo = 'recibida' and x.documento_id = new.id)
       or exists (select 1 from public.conta_erp10_vinculo k where k.company_id = new.company_id and k.modo = 'estimacion' and k.clase = 'recibida' and k.doc_id = new.id) then
      raise exception 'Ya está en Cegid: cambia allí si su IVA se deduce.' using errcode = '22023';
    end if;
    -- La de la UE se autoliquida al entrar, no ya guardada: quitarle la marca aquí deduciría un I.V.A. español que no es deducible.
    if v_era and exists (select 1 from public.supplier s where s.id = new.supplier_id and s.account_id = new.account_id and (s.tax_id_type = 'vat_eu' or public._conta_pais_ue_del_nif(s.tax_id) is not null)) then
      raise exception 'Es de un proveedor de la UE: devuélvela antes a «Por revisar» y quítale la marca allí, y se autoliquidará.' using errcode = '22023';
    end if;
  end if;
  if v_es then perform public._conta_recibida_papel(new.id); else perform public._conta_recibida_ue(new.id); end if;
  return null;
end $$;
create or replace trigger rev2_iva_al_gasto after update of vat_non_deductible, vat_non_deductible_reason on public.supplier_invoice
  for each row when (new.vat_non_deductible is distinct from old.vat_non_deductible or new.vat_non_deductible_reason is distinct from old.vat_non_deductible_reason)
  execute function public.tg_conta_iva_al_gasto();

-- Marca un ticket: su I.V.A. va al gasto. Lo dice en el historial de la factura.
create or replace function public._conta_ticket_al_gasto(p_invoice uuid, p_quien text)
returns void language plpgsql security definer set search_path = public as $$
declare v public.supplier_invoice;
begin
  select * into v from public.supplier_invoice where id = p_invoice for update;
  if v.id is null or (v.vat_non_deductible and v.vat_non_deductible_reason = 'ticket_sin_nif') then return; end if;
  update public.supplier_invoice set vat_non_deductible = true, vat_non_deductible_reason = 'ticket_sin_nif', vat_non_deductible_note = null, updated_at = now() where id = v.id;
  insert into public.supplier_invoice_change (account_id, supplier_invoice_id, by_name, what, cambios)
  values (v.account_id, v.id, p_quien, 'guardar', jsonb_build_array(jsonb_build_object('campo', 'iva_no_deducible',
          'antes', jsonb_build_object('no_deducible', v.vat_non_deductible, 'motivo', v.vat_non_deductible_reason, 'texto', v.vat_non_deductible_note),
          'ahora', jsonb_build_object('no_deducible', true, 'motivo', 'ticket_sin_nif', 'texto', null))));
end $$;

do $$ declare f text; begin
  foreach f in array array['_conta_iva_al_gasto(uuid)', '_conta_palabras_nombre(text)', '_conta_recibida_para_quien(uuid)', '_conta_grupo_proveedor_nuevo(uuid,boolean)', '_conta_actividad_de_las_compras(uuid,date)',
                           '_conta_recibida_papel(uuid)', '_conta_ticket_al_gasto(uuid,text)', 'tg_conta_iva_al_gasto()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
comment on function public._conta_iva_al_gasto(uuid) is 'REV2 · El I.V.A. (y recargo) de una recibida de autónomo nacida en Sumied que va al gasto porque no se deduce. null = se deduce, o manda lo leído de Cegid.';
comment on function public._conta_recibida_para_quien(uuid) is 'REV2 · A nombre de quién va una recibida: suya, ticket (sin N.I.F. y con I.V.A.), dudosa u otro. Pura lectura.';
comment on function public._conta_grupo_proveedor_nuevo(uuid, boolean) is 'REV2 · El grupo de la primera factura de un proveedor, con su porqué, o el motivo de que la mire una persona. Pura lectura.';

-- 3 · Las que cambian ────────────────────────────────────────────────────────────────────────────────────────────────────────
-- 3a · Lo que leen los libros, el 130 y la Renta en la pantalla: también las nacidas en Sumied.
select public._respaldar_funcion('public.conta_estimacion_gasto_erp10(uuid)', '20261225T0030_yg4p2r_rev2_nuevos_y_tickets');
create or replace function public.conta_estimacion_gasto_erp10(p_company uuid)
returns table (documento_id uuid, recargo_eq boolean, gasto numeric)
language sql stable security definer set search_path = public as $$
  select x.documento_id, k.recargo_eq, k.gasto
    from public.company c
    join public.conta_estimacion_erp10 x on x.account_id = c.account_id and x.company_id = c.id and x.tipo = 'recibida'
    join public.conta_estimacion_erp10_tipo k on k.account_id = x.account_id and k.company_id = x.company_id and k.ejercicio = x.ejercicio
                                             and k.actividad = x.actividad and k.numero = x.numero
   where c.id = p_company and public.belongs_to_account(c.account_id)
     and (k.recargo_eq or k.gasto is not null)
  union all
  -- REV2 · La base y su I.V.A.
  select v.id, false, coalesce(v.tax_base_total, 0) + public._conta_iva_al_gasto(v.id)
    from public.company c
    join public.supplier_invoice v on v.account_id = c.account_id and v.company_id = c.id and v.vat_non_deductible
   where c.id = p_company and public.belongs_to_account(c.account_id) and public._conta_iva_al_gasto(v.id) is not null
$$;
select public._respaldar_funcion('public.conta_estimacion_iva_al_gasto_erp10(uuid)', '20261225T0030_yg4p2r_rev2_nuevos_y_tickets');
create or replace function public.conta_estimacion_iva_al_gasto_erp10(p_company uuid)
returns table (documento_id uuid, iva_gasto numeric)
language sql stable security definer set search_path = public as $$
  select x.documento_id, k.iva_gasto
    from public.company c
    join public.conta_estimacion_erp10 x on x.account_id = c.account_id and x.company_id = c.id and x.tipo = 'recibida'
    join public.conta_estimacion_erp10_tipo k on k.account_id = x.account_id and k.company_id = x.company_id and k.ejercicio = x.ejercicio
                                             and k.actividad = x.actividad and k.numero = x.numero
   where c.id = p_company and public.belongs_to_account(c.account_id)
     and k.iva_gasto is not null
  union all
  select v.id, public._conta_iva_al_gasto(v.id)   -- REV2
    from public.company c
    join public.supplier_invoice v on v.account_id = c.account_id and v.company_id = c.id and v.vat_non_deductible
   where c.id = p_company and public.belongs_to_account(c.account_id) and public._conta_iva_al_gasto(v.id) is not null
$$;

-- 3b · El 303 (y con él el 390, por su motivo «iva_al_gasto»). La del criterio de caja no cambia: solo mira lo leído de Cegid.
-- 3c · La de la UE: un ticket no se vuelve a autoliquidar. 3c2 · La cola de Cegid: un ticket no sale, y su aviso diario dice por qué.
do $$
declare x record; v_def text; v_n int;
begin
  for x in select * from (values
      ('public.conta_impuesto_303_apuntes(uuid,integer,text)',
       'and x.documento_id = si.id order by x.ejercicio desc, x.numero limit 1), false) as iva_gasto,',
       'and x.documento_id = si.id order by x.ejercicio desc, x.numero limit 1), false)' || chr(10) ||
       '                          -- REV2 · O nació en Sumied y su I.V.A. no se deduce (un ticket sin el N.I.F. del cliente).' || chr(10) ||
       '                          or (coalesce(si.vat_non_deductible, false) and public._conta_iva_al_gasto(si.id) is not null) as iva_gasto,'),
      ('public._conta_recibida_ue(uuid)',
       'if v.vat_operation is not null or v.source = ''traida''',
       'if (v.vat_non_deductible and v.vat_non_deductible_reason in (''ticket_sin_nif'', ''no_a_nombre'', ''otro'') and coalesce(v.tax_total, 0) <> 0) /* REV2 */ or v.vat_operation is not null or v.source = ''traida'''),
      ('public.conta_erp10_recibidas_pendientes(integer)',
       'and coalesce(si.source, '''') <> ''traida'' and si.import_run_id is null',
       'and coalesce(si.source, '''') <> ''traida'' and si.import_run_id is null' || chr(10) ||
       '     -- REV2 · La que lleva su I.V.A. al gasto (grupo 19 de ERP10) no sale sola: mandada como las demás, ERP10 lo deduciría.' || chr(10) ||
       '     and (not coalesce(si.vat_non_deductible, false) or public._conta_iva_al_gasto(si.id) is null)'),
      ('public._conta_erp10_gastos_sin_entrar(interval)',
       'when f.sin_numero then ''le falta su número en el libro de Sumied''',
       'when f.sin_numero then ''le falta su número en el libro de Sumied''' || chr(10) ||
       '              when public._conta_iva_al_gasto(f.id) is not null /* REV2 */ then ''su IVA va al gasto y no sube sola: apúntala en Cegid con la base en su grupo y el IVA en el 19''')) t(firma, viejo, nuevo) loop
    v_def := pg_get_functiondef(x.firma::regprocedure);
    if strpos(v_def, 'REV2') > 0 then continue; end if;   -- ya pasó
    v_n := (length(v_def) - length(replace(v_def, x.viejo, ''))) / length(x.viejo);
    if v_n <> 1 then raise exception 'REV2: % no es la medida (el trozo sale % veces): no se toca.', x.firma, v_n; end if;
    perform public._respaldar_funcion(x.firma, '20261225T0030_yg4p2r_rev2_nuevos_y_tickets');
    execute replace(v_def, x.viejo, x.nuevo);
  end loop;
end $$;

-- 3d · La regla y la pasada.
select public._respaldar_funcion('public._conta_lectura_vale(uuid)', '20261225T0030_yg4p2r_rev2_nuevos_y_tickets');
create or replace function public._conta_lectura_vale(p_invoice uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select case
      -- Va a nombre de otra empresa de la cuenta, o ya se ha dicho que su IVA no se deduce: la mira una persona, se lea como se lea.
      when v.recipient_answer = 'no_deduce' or (coalesce(v.vat_non_deductible, false) and not (v.vat_non_deductible_reason = 'sin_roi' and public._conta_recibida_para_quien(v.id) = 'ticket') /* REV2 */)
        or (v.recipient_answer is null and public._conta_de_quien(v.id) ->> 'caso' = 'otra_sociedad') then false
      when v.reading_confidence = 'seguro' and not coalesce(v.needs_review, false) then true
      -- Lo que sigue es para la que se quedó marcada: leída de un papel suelto (no de un lote), sin ningún aviso apuntado (posible repetida, retención sin tipo)…
      when coalesce(v.source, '') <> 'ocr' or coalesce(v.reading, '{}'::jsonb) ? 'cruce' or nullif(btrim(coalesce(v.notes, '')), '') is not null then false
      -- … con el N.I.F. leído igual al de la ficha de su proveedor, y que no sea el del propio cliente…
      when public._conta_nif_clave(v.reading -> 'factura' -> 'proveedor' ->> 'nif') is null
        or public._conta_nif_clave(v.reading -> 'factura' -> 'proveedor' ->> 'nif') is distinct from (select public._conta_nif_clave(s.tax_id) from public.supplier s where s.id = v.supplier_id and s.account_id = v.account_id)
        or public._conta_nif_clave(v.reading -> 'factura' -> 'proveedor' ->> 'nif') = (select public._conta_nif_clave(c.tax_id) from public.company c where c.id = v.company_id) then false
      -- … y a nombre del cliente. REV2 · O un ticket suyo: sin su N.I.F., y sin el nombre de otro.
      when coalesce(public._conta_de_quien(v.id) ->> 'caso', '') <> 'empresa' and coalesce(v.recipient_answer, '') not in ('es_de_esta', 'deduce')
        and public._conta_recibida_para_quien(v.id) <> 'ticket' then false
      -- 1 · Se leyó bien y la única duda era que su proveedor no estaba dado de alta. Ya lo está.
      when v.reading ->> 'confianza' = 'seguro' then true
      -- 2 · «El papel no se lee del todo bien», pero todas las comprobaciones salen bien y dos lecturas por separado dan el mismo N.I.F., número, fecha y total.
      when v.reading ->> 'confianza' = 'probable' and jsonb_typeof(v.reading -> 'comprobaciones') = 'array' then
        jsonb_array_length(v.reading -> 'comprobaciones') > 0
        and not exists (select 1 from jsonb_array_elements(v.reading -> 'comprobaciones') c where (c ->> 'ok') is distinct from 'true'
                           -- REV2 · «Es un ticket: para deducir su I.V.A. tiene que traer tu N.I.F.»: es justo lo que se hace, no deducirlo.
                           and not (c ->> 'clave' = 'simplificada' and public._conta_recibida_para_quien(v.id) = 'ticket'))
        and exists (select 1 from public.goods_receipt_ai_session s
                     where s.id = v.ai_session_id and s.account_id = v.account_id and s.raw_response -> 'lecturas' ->> 'sin_confirmar' = 'false'
                       and s.raw_response -> 'lecturas' -> 'distintos' = '[]'::jsonb)
      else false end
      from public.supplier_invoice v where v.id = p_invoice), false)
$$;

select public._respaldar_funcion('public._conta_estimacion_recibida_segura(uuid)', '20261225T0030_yg4p2r_rev2_nuevos_y_tickets');
CREATE OR REPLACE FUNCTION public._conta_estimacion_recibida_segura(p_invoice uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v public.supplier_invoice;
  v_clave text;
  h record;                       -- la guardada más reciente de ese proveedor
  v_n int;                        -- cuántas guardadas tiene el proveedor
  v_grupo text; v_act uuid; v_acts int; v_nombre text; v_cuadra boolean;
  v_total numeric; v_num text;
  v_emitida uuid;                 -- EMC8 · la que el despacho emitió en Sumied, si es una de esas
  v_en_cegid boolean; v_no_deduce boolean;  -- REV1
  v_quien text; v_ticket boolean; v_nuevo jsonb;  -- REV2
begin
  select * into v from public.supplier_invoice where id = p_invoice;
  if v.id is null then return jsonb_build_object('segura', false, 'motivo', 'No está.'); end if;
  if v.company_id is null or not public._conta_303_estimacion(v.company_id) then
    return jsonb_build_object('segura', false, 'motivo', 'No es de una empresa en estimación.');
  end if;
  -- a · Candidata
  if coalesce(v.source, '') = 'traida' then return jsonb_build_object('segura', false, 'motivo', 'Viene de ERP10: no se guarda sola.'); end if;
  if v.status not in ('en_revision', 'aprobada') or v.discarded_at is not null then
    return jsonb_build_object('segura', false, 'motivo', 'Ya no está por revisar.');
  end if;
  if exists (select 1 from public.conta_estimacion_grupo g where g.documento = 'recibida' and g.documento_id = v.id) then
    return jsonb_build_object('segura', false, 'motivo', 'Ya está guardada en los libros.');
  end if;
  if exists (select 1 from public.supplier_invoice_auto a where a.invoice_id = v.id and a.estado = 'deshecha') then
    return jsonb_build_object('segura', false, 'motivo', 'Una persona la devolvió a revisar: no se guarda sola otra vez.');
  end if;
  -- REV1 · La guardó Sumied y ya no está en los libros: la quitó una persona. No vuelve sola.
  if exists (select 1 from public.supplier_invoice_auto a where a.invoice_id = v.id and a.estado = 'apuntada' and a.regla = 'estimacion') then
    return jsonb_build_object('segura', false, 'motivo', 'Una persona la quitó de los libros: no se guarda sola otra vez.');
  end if;
  -- b · Lectura segura
  if not public._conta_lectura_vale(v.id) then
    return jsonb_build_object('segura', false, 'motivo', 'La lectura dudó: la mira una persona.');
  end if;
  -- c · Con lo imprescindible; un abono no es seguro
  if v.supplier_id is null or nullif(btrim(coalesce(v.invoice_number, '')), '') is null or v.invoice_date is null
     or coalesce(v.grand_total, 0) = 0 then
    return jsonb_build_object('segura', false, 'motivo', 'Le falta el proveedor, el número, la fecha o el total.');
  end if;
  if v.doc_kind = 'credit_note' or v.grand_total < 0 then
    return jsonb_build_object('segura', false, 'motivo', 'Es un abono: lo mira una persona.');
  end if;
  v_num := public.conta_clave_numero(v.invoice_number);
  -- EMC8 · La que el despacho emitió en Sumied: su número, su total y su fecha. Y nada suyo en Cegid sin entrar: ni ella (_conta_emitida_espera_a_cegid) ni otro
  -- papel del mismo importe a 20 días o menos que no sea, por número y fecha, el de otra emitida; con Cegid leído bien hace menos de día y medio.
  select e.emitida_id into v_emitida from public.conta_emitida_a_cliente e join public.customer_invoice i on i.id = e.emitida_id and i.status = 'emitida'
   where e.recibida_id = v.id and e.company_id = v.company_id and e.estado in ('nueva', 'pdf_puesto', 'ya_estaba')
     and round(i.total, 2) = round(v.grand_total, 2) and public.conta_clave_numero(i.number_text) = v_num and abs(v.invoice_date - i.issue_date) <= 3
     and not public._conta_emitida_espera_a_cegid(e.emitida_id, v.company_id)
     and not exists (
       select 1 from (select t.factura, t.importe, t.fecha from public.conta_erp10_traida_libros_doc t
                       where t.company_id = v.company_id and t.tipo in ('recibida', 'otro_gasto', 'bien') and t.estado in ('espera', 'retenido', 'descartado')
                      union all
                      select t.factura, t.importe, t.fecha from public.conta_erp10_traida_sola_doc t where t.company_id = v.company_id and t.estado in ('espera', 'retenido', 'descartado')) d
        where least(abs(abs(d.importe) - abs(i.total)), abs(abs(d.importe) - abs(i.base + i.tax))) <= 0.02 and abs(coalesce(d.fecha, i.issue_date) - i.issue_date) <= 20
          and not exists (select 1 from public.customer_invoice o where o.company_id = i.company_id and o.id <> i.id and o.status = 'emitida' and o.party_id = i.party_id
                             and o.number = public._conta_numero_final(d.factura) and abs(d.fecha - o.issue_date) <= 3))
     and (not exists (select 1 from public.conta_despacho_empresa k where k.company_id = v.company_id and nullif(btrim(k.codigo), '') is not null)
          or greatest((select t.ultima_bien_en from public.conta_erp10_traida_libros t where t.company_id = v.company_id),
                      (select t.ultima_bien_en from public.conta_erp10_traida_sola t where t.company_id = v.company_id)) > now() - interval '36 hours');
  -- c2 · REV2 · A nombre de quién: del cliente, con su N.I.F. o con su nombre entero; un ticket (sin N.I.F.), que entra con su IVA al gasto; o de otro, y no se guarda.
  v_quien := public._conta_recibida_para_quien(v.id);
  if v_quien = 'otro' and v_emitida is null then
    return jsonb_build_object('segura', false, 'motivo', 'Va a nombre de otro: la mira una persona.');
  end if;
  v_ticket := v_quien = 'ticket' and v_emitida is null;
  if v_ticket and coalesce(v.withholding_amount, 0) <> 0 then
    return jsonb_build_object('segura', false, 'motivo', 'Lleva retención y no lleva el N.I.F. del cliente: la mira una persona.');
  end if;
  -- d · Proveedor conocido: alguna recibida suya guardada en los libros de esta empresa (mismo proveedor o mismo NIF)
  v_clave := public._conta_nif_clave(coalesce(nullif(v.issuer_tax_id, ''), (select s.tax_id from public.supplier s where s.id = v.supplier_id)));
  select count(*) into v_n
    from public.conta_estimacion_grupo g join public.supplier_invoice hh on hh.id = g.documento_id
   where g.documento = 'recibida' and g.company_id = v.company_id and hh.id <> v.id
     and (hh.supplier_id = v.supplier_id or (v_clave is not null and public._conta_nif_clave(hh.issuer_tax_id) = v_clave));
  if v_n = 0 then
    -- REV1 · La primera del despacho, emitida en Sumied a este cliente: el grupo que lleva en los demás.
    if v_emitida is not null then v_grupo := public._conta_grupo_del_despacho(v.id); end if;
    -- REV2 · La primera de cualquier otro (Julio, 24/12): el grupo que más se le parece, con su porqué. Sin saber a nombre de quién va, no.
    if v_grupo is null then
      if v_quien = 'dudosa' then
        return jsonb_build_object('segura', false, 'motivo', 'Es la primera vez que llega este proveedor y no dice a nombre de quién va: la mira una persona.');
      end if;
      v_nuevo := public._conta_grupo_proveedor_nuevo(v.id, v_ticket);
      v_grupo := v_nuevo ->> 'grupo';
      if v_grupo is null then
        return jsonb_build_object('segura', false, 'motivo', 'Es la primera vez que llega este proveedor' || coalesce(' y ' || (v_nuevo ->> 'motivo'), '') || ': la mira una persona.');
      end if;
    end if;
  end if;
  select g.grupo, g.actividad_id, hh.invoice_date, hh.supplier_id, g.id, g.numero into h
    from public.conta_estimacion_grupo g join public.supplier_invoice hh on hh.id = g.documento_id
   where g.documento = 'recibida' and g.company_id = v.company_id and hh.id <> v.id
     and (hh.supplier_id = v.supplier_id or (v_clave is not null and public._conta_nif_clave(hh.issuer_tax_id) = v_clave))
   order by hh.invoice_date desc nulls last, g.cambiado_en desc nulls last, g.id limit 1;
  v_grupo := coalesce(h.grupo, v_grupo);
  if v_ticket and v_grupo in ('19', '29', '30') then
    return jsonb_build_object('segura', false, 'motivo', 'La última de este proveedor no fue un gasto corriente y esta no lleva el N.I.F. del cliente: la mira una persona.');
  end if;
  -- e · Actividad: la de esa guardada; si no, la única de la empresa; o (REV2) la que lleva casi todas sus compras
  v_act := h.actividad_id;
  if v_act is null then
    select count(*) into v_acts from public.company_activity a where a.company_id = v.company_id and a.ended_on is null;
    if v_acts = 1 then select a.id into v_act from public.company_activity a where a.company_id = v.company_id and a.ended_on is null;
    elsif v_acts > 1 then
      v_act := public._conta_actividad_de_las_compras(v.company_id, v.invoice_date);
      if v_act is null then return jsonb_build_object('segura', false, 'motivo', 'No sé de qué actividad es.'); end if;
    end if;
  end if;
  -- f · No repetida
  if v_num is null then return jsonb_build_object('segura', false, 'motivo', 'No tiene un número de factura de verdad: la mira una persona.'); end if;
  if public.conta_clave_numero(v.invoice_number) is not null and exists (
       select 1 from public.conta_estimacion_grupo g join public.supplier_invoice hh on hh.id = g.documento_id
        where g.documento = 'recibida' and g.company_id = v.company_id and hh.id <> v.id
          and (hh.supplier_id = v.supplier_id or (v_clave is not null and public._conta_nif_clave(hh.issuer_tax_id) = v_clave))
          and public.conta_clave_numero(hh.invoice_number) = public.conta_clave_numero(v.invoice_number)) then
    return jsonb_build_object('segura', false, 'motivo', 'Ya hay una guardada de este proveedor con el mismo número.');
  end if;
  -- f2 · MIG1c · Ni parecida a una traída de ERP10 o ya guardada. Basta una de estas, porque una lectura puede fallar en el número, en la fecha o en el
  -- proveedor, pero no se le cree a ninguna sola: el mismo número (ERP10 guarda las 20 últimas letras) del mismo proveedor o con el mismo total; el mismo total del
  -- mismo proveedor a 20 días o menos (la de cada mes queda fuera); o el mismo total de cualquiera a 3 días o menos.
  if v.not_duplicate_confirmed_at is null then
    if exists (
      select 1 from public.supplier_invoice hh
        left join public.supplier hs on hs.id = hh.supplier_id and hs.account_id = hh.account_id
       cross join lateral (select public.conta_clave_numero(hh.invoice_number) as num, round(hh.grand_total, 2) = round(v.grand_total, 2) as total, abs(hh.invoice_date - v.invoice_date) as dias,
                                  coalesce(hh.supplier_id = v.supplier_id, false) or coalesce(v_clave in (public._conta_nif_clave(hh.issuer_tax_id), public._conta_nif_clave(hs.tax_id)), false) as suyo) q
       where hh.company_id = v.company_id and hh.id <> v.id and hh.discarded_at is null and hh.status not in ('anulada', 'descartada')
         and (hh.source = 'traida' or exists (select 1 from public.conta_estimacion_grupo g where g.documento = 'recibida' and g.documento_id = hh.id))
         -- EMC8 · Dos facturas distintas que el despacho emitió en Sumied (la de noviembre y la de diciembre, del mismo importe): cada una lleva la suya, con otro número.
         and not (v_emitida is not null and q.num is distinct from v_num and exists (
                select 1 from public.conta_emitida_a_cliente e join public.customer_invoice i on i.id = e.emitida_id and i.status = 'emitida'
                 where e.recibida_id = hh.id and e.company_id = v.company_id and e.emitida_id <> v_emitida and e.estado in ('nueva', 'pdf_puesto', 'ya_estaba')
                   and round(i.total, 2) = round(hh.grand_total, 2) and public.conta_clave_numero(i.number_text) = q.num and abs(hh.invoice_date - i.issue_date) <= 3))
         and (((q.num = v_num or (length(q.num) >= 12 and right(v_num, length(q.num)) = q.num)) and (q.suyo or q.total))
              or (q.total and coalesce(q.dias, 0) <= case when q.suyo then 20 else 3 end))) then
      return jsonb_build_object('segura', false, 'motivo', 'Se parece a otra que ya está: la mira una persona para no apuntarla dos veces.');
    end if;
    -- f2b · REV2 · El ticket y su factura: del mismo proveedor, sin el N.I.F. del cliente el ticket y con él la factura, que llega hasta 92 días después: del
    -- mismo total, o la que junta los tickets de un mes o de todo ese tiempo.
    if exists (select 1 from public.supplier_invoice hh
                where hh.company_id = v.company_id and hh.id <> v.id and hh.discarded_at is null and hh.status not in ('anulada', 'descartada')
                  and (hh.supplier_id = v.supplier_id or (v_clave is not null and public._conta_nif_clave(hh.issuer_tax_id) = v_clave))
                  and exists (select 1 from public.conta_estimacion_grupo g where g.documento = 'recibida' and g.documento_id = hh.id)
                  and coalesce(hh.vat_non_deductible and hh.vat_non_deductible_reason = 'ticket_sin_nif', false) <> v_ticket
                  and case when v_ticket then hh.invoice_date - v.invoice_date else v.invoice_date - hh.invoice_date end between 0 and 92 and round(hh.grand_total, 2) = round(v.grand_total, 2))
       or (not v_ticket and exists (
            select 1 from public.supplier_invoice hh
             where hh.company_id = v.company_id and hh.id <> v.id and hh.discarded_at is null and hh.status not in ('anulada', 'descartada')
               and (hh.supplier_id = v.supplier_id or (v_clave is not null and public._conta_nif_clave(hh.issuer_tax_id) = v_clave))
               and exists (select 1 from public.conta_estimacion_grupo g where g.documento = 'recibida' and g.documento_id = hh.id)
               and hh.vat_non_deductible and hh.vat_non_deductible_reason = 'ticket_sin_nif' and hh.invoice_date between v.invoice_date - 92 and v.invoice_date
             group by rollup (date_trunc('month', hh.invoice_date)) having abs(sum(hh.grand_total) - v.grand_total) <= 0.02)) then
      return jsonb_build_object('segura', false, 'motivo', 'Puede ser la factura de un ticket ya guardado, o al revés: la mira una persona para no apuntar el gasto dos veces.');
    end if;
    -- f3 · MIG1c · Ni a un gasto sin factura ya apuntado (el recibo y su factura): el mismo total a cinco días o menos
    if exists (select 1 from public.conta_otro_movimiento o
                where o.company_id = v.company_id and o.tipo = 'gasto' and o.fecha between v.invoice_date - 5 and v.invoice_date + 5
                  and round((select sum(l.importe) from public.conta_otro_movimiento_linea l where l.movimiento_id = o.id), 2) = round(v.grand_total, 2)) then
      return jsonb_build_object('segura', false, 'motivo', 'Hay un gasto apuntado sin factura con el mismo importe y casi el mismo día: puede ser su recibo.');
    end if;
  end if;
  -- f4 · REV1 · Ni nada en el Cegid del cliente, aún sin entrar en Sumied, que pueda ser ella (regla de oro, 22/12): el mismo número (ERP10 guarda las 20 últimas
  -- letras), o el mismo total a 20 días o menos. «No es repetida» no lo salta: habla de las de Sumied. La del despacho ya lo ha mirado arriba (EMC8).
  if v_emitida is null then
    if exists (
         select 1 from (select t.factura, t.importe, t.fecha from public.conta_erp10_traida_libros_doc t
                         where t.company_id = v.company_id and t.tipo in ('recibida', 'otro_gasto', 'bien') and t.estado in ('espera', 'retenido', 'descartado')
                        union all
                        select t.factura, t.importe, t.fecha from public.conta_erp10_traida_sola_doc t where t.company_id = v.company_id and t.estado in ('espera', 'retenido', 'descartado')) d
           cross join lateral (select public.conta_clave_numero(d.factura) as num) q
          where q.num = v_num or (length(q.num) >= 12 and right(v_num, length(q.num)) = q.num)
             or (abs(abs(d.importe) - abs(v.grand_total)) <= 0.02 and abs(coalesce(d.fecha, v.invoice_date) - v.invoice_date) <= 20)) then
      return jsonb_build_object('segura', false, 'motivo', 'Puede estar ya en el Cegid del cliente, sin entrar en Sumied: espera a que entre.');
    end if;
  end if;
  -- … y para saberlo (también la del despacho), sus libros de Cegid leídos bien y enteros hace menos de día y medio, y su última alta acabada.
  v_en_cegid := exists (select 1 from public.conta_despacho_empresa k where k.company_id = v.company_id and nullif(btrim(k.codigo), '') is not null)
             or exists (select 1 from public.conta_erp10_salida_empresa k where k.company_id = v.company_id and nullif(btrim(k.codigo_erp10), '') is not null)
             or exists (select 1 from public.conta_estimacion_erp10 k where k.company_id = v.company_id);
  if v_en_cegid and (not exists (select 1 from public.conta_erp10_traida_libros t where t.company_id = v.company_id and t.ultima_bien_en > now() - interval '36 hours' and t.sin_leer <> '{}'::jsonb
                                    and coalesce(t.sin_leer ->> ('recibida|' || extract(year from v.invoice_date)::int), '0') = '0'
                                    and coalesce(t.sin_leer ->> ('otro_gasto|' || extract(year from v.invoice_date)::int), '0') = '0')
       or coalesce((select b.estado from public.conta_alta_bloque_item b where b.company_id = v.company_id order by b.creado_en desc limit 1), '') in ('pendiente', 'en_curso', 'fallo')) then
    return jsonb_build_object('segura', false, 'motivo', 'No consta leído el Cegid del cliente en el último día y medio: no se guarda sin saber si ya está allí.');
  end if;
  -- f5 · REV1 · El cliente que no se deduce el IVA (COM1): en recargo, o con el IVA al gasto en Cegid en la mayoría de sus compras de este año y el anterior, o en la
  -- última de este proveedor. Guardada sola se lo deduciría: la reparte una persona.
  select count(*) > 0 and 2 * count(*) filter (where t.iva_gasto is not null or t.recargo_eq) > count(*) into v_no_deduce
    from public.conta_estimacion_erp10_tipo t where t.company_id = v.company_id and t.ejercicio >= extract(year from v.invoice_date)::int - 1;
  if not v_ticket /* REV2: su IVA ya va al gasto */ and coalesce(v.tax_total, 0) <> 0 and (v_no_deduce
       or exists (select 1 from public.company_tax_profile t where t.company_id = v.company_id and t.vat_surcharge)
       or exists (select 1 from public.conta_estimacion_erp10_tipo t where t.company_id = v.company_id and t.ejercicio = extract(year from h.invoice_date)::int and t.numero = h.numero
                    and (t.iva_gasto is not null or t.recargo_eq))
       or h.grupo = '19' or exists (select 1 from public.conta_estimacion_linea l where l.grupo_id = h.id and l.grupo = '19')) then
    return jsonb_build_object('segura', false, 'motivo', 'Este cliente no se deduce el IVA de sus compras, o no el de este proveedor: la reparte una persona.');
  end if;
  -- g · Su mes abierto y su 303 sin presentar (la misma vara que el aviso de «mes bloqueado» de Drive)
  if public.conta_mes_cerrado(v.company_id, v.invoice_date)
     or exists (select 1 from public.fiscal_period_lock l where l.company_id = v.company_id
                 and l.month = date_trunc('month', v.invoice_date)::date and l.reopened_at is null)
     or public.conta_iva_presentado(v.company_id, v.invoice_date) is not null
     -- REV1 · … ni con su plazo pasado (se presentó fuera), ni de antes de 2026: la misma vara que la traída de Cegid.
     or public._conta_traida_libros_presentado(v.company_id, v.invoice_date) is not null
     -- REV2 · … ni de antes del 01/10/2026, ni de un trimestre presentado y reabierto para corregirlo: lo corrige una persona.
     or v.invoice_date < date '2026-10-01'
     or exists (select 1 from public.vat_reopening o cross join lateral public.conta_impuesto_periodo_fechas(o.fiscal_year, o.period) f
                 where o.company_id = v.company_id and o.closed_at is null and v.invoice_date between f.desde and f.hasta) then
    return jsonb_build_object('segura', false, 'motivo', 'Es de un mes ya bloqueado (trimestre presentado o cerrado): la mira una persona.');
  end if;
  -- h · Cuadra: base + IVA + recargo − retención = total, o autoliquidada (IVA ≠ 0 y total = base − retención)
  v_total := v.grand_total;
  v_cuadra := abs(coalesce(v.tax_base_total, 0) + coalesce(v.tax_total, 0) + coalesce(v.surcharge_total, 0) - coalesce(v.withholding_amount, 0) - v_total) <= 0.02
           or (coalesce(v.tax_total, 0) <> 0 and abs(v_total - (coalesce(v.tax_base_total, 0) - coalesce(v.withholding_amount, 0))) <= 0.02);
  -- REV2 · El ticket de un proveedor de la UE vuelve a los importes de su papel: también cuadran.
  if v_ticket and exists (select 1 from public.conta_recibida_ue u where u.invoice_id = v.id and abs(u.base_antes + u.cuota_antes + coalesce(v.surcharge_total, 0) - v_total) > 0.02) then v_cuadra := false; end if;
  if not v_cuadra then return jsonb_build_object('segura', false, 'motivo', 'Su base, su IVA y su total no cuadran.'); end if;

  select coalesce(nullif(s.name, ''), 'El proveedor') into v_nombre from public.supplier s where s.id = v.supplier_id;
  return jsonb_build_object('segura', true, 'motivo', null, 'grupo', v_grupo, 'actividad', v_act, 'ticket', v_ticket,
    'porque', case when v_nuevo is not null then format('Primera de %s: grupo %s, %s; lectura segura, cuadra al céntimo y su mes está abierto', coalesce(v_nombre, 'este proveedor'), v_grupo, v_nuevo ->> 'porque')
      when v_n = 0 then format('Primera de %s: grupo %s, el que lleva en los demás clientes del despacho; lectura segura, cuadra al céntimo y su mes está abierto', coalesce(v_nombre, 'este proveedor'), v_grupo)
      else format('%s ya tiene %s en los libros (grupo %s); lectura segura, cuadra al céntimo y su mes está abierto',
      coalesce(v_nombre, 'El proveedor'), case when v_n = 1 then '1 factura' else v_n || ' facturas' end, v_grupo) end
      || case when v_ticket then '. No lleva el N.I.F. del cliente: su IVA va al gasto y no se deduce' else '' end);
end $function$;

select public._respaldar_funcion('public._conta_estimacion_recibidas_solas(uuid)', '20261225T0030_yg4p2r_rev2_nuevos_y_tickets');
create or replace function public._conta_estimacion_recibidas_solas(p_company uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_quien constant text := 'Sumied (guardada sola)';
  v_acc uuid; x record; s jsonb; v_g int := 0; v_d int := 0; v_motivos jsonb := '{}'::jsonb; v_m text;
begin
  select account_id into v_acc from public.company where id = p_company;
  if v_acc is null then return jsonb_build_object('guardadas', 0, 'dudosas', 0); end if;
  if not coalesce((select ps.post_safe_invoices from public.company_purchase_setting ps where ps.company_id = p_company), false) then
    return jsonb_build_object('guardadas', 0, 'dudosas', 0, 'motivo', 'La empresa tiene apagado «Apuntar solo lo que Sumied tiene seguro».');
  end if;
  -- REV1 · La que ya está en los libros no está por revisar (el alta en bloque enlaza las que encuentra y las dejaba así). Cada una en su bloque.
  for x in
    select si.id from public.supplier_invoice si
     where si.company_id = p_company and si.status = 'en_revision' and si.discarded_at is null and not public.conta_mes_cerrado(si.company_id, si.invoice_date)
       and public._conta_traida_libros_presentado(si.company_id, si.invoice_date) is null
       and not exists (select 1 from public.fiscal_period_lock l where l.company_id = si.company_id and l.month = date_trunc('month', si.invoice_date)::date and l.reopened_at is null)
       and exists (select 1 from public.conta_estimacion_grupo g where g.documento = 'recibida' and g.documento_id = si.id and g.company_id = si.company_id)
       and not exists (select 1 from public.supplier_invoice_auto a where a.invoice_id = si.id and a.estado = 'deshecha')
  loop
    begin
      update public.supplier_invoice
         set status = 'aprobada', approved_at = coalesce(approved_at, now()), approved_by_name = coalesce(approved_by_name, 'Sumied (ya estaba en los libros)'), updated_at = now()
       where id = x.id and status = 'en_revision';
    exception when others then null;  -- se queda como estaba, por revisar
    end;
  end loop;
  for x in
    select si.id from public.supplier_invoice si
     where si.company_id = p_company and si.status in ('en_revision', 'aprobada') and si.discarded_at is null
       and coalesce(si.source, '') <> 'traida'
       and not exists (select 1 from public.conta_estimacion_grupo g where g.documento = 'recibida' and g.documento_id = si.id)
       and not exists (select 1 from public.supplier_invoice_auto a where a.invoice_id = si.id and a.estado = 'deshecha')
     order by si.invoice_date, si.id
  loop
    begin
      s := public._conta_estimacion_recibida_segura(x.id);
      if coalesce((s ->> 'segura')::boolean, false) then
        if coalesce((s ->> 'ticket')::boolean, false) then perform public._conta_ticket_al_gasto(x.id, v_quien); end if;  -- REV2
        perform public._conta_estimacion_guardar_interna(p_company, v_acc, 'recibida', x.id, s ->> 'grupo', nullif(s ->> 'actividad', '')::uuid, null, v_quien);
        update public.supplier_invoice
           set status = 'aprobada', approved_at = coalesce(approved_at, now()), approved_by_name = coalesce(approved_by_name, v_quien), updated_at = now()
         where id = x.id and status = 'en_revision';
        insert into public.supplier_invoice_auto (invoice_id, account_id, company_id, estado, regla, porque, entry_id)
        values (x.id, v_acc, p_company, 'apuntada', 'estimacion', s ->> 'porque', null)
        on conflict (invoice_id) do update set estado = 'apuntada', regla = 'estimacion', porque = excluded.porque, entry_id = null, at = now();
        v_g := v_g + 1;
      else
        insert into public.supplier_invoice_auto (invoice_id, account_id, company_id, estado, porque)
        values (x.id, v_acc, p_company, 'no', s ->> 'motivo')
        on conflict (invoice_id) do update set porque = excluded.porque, at = now() where supplier_invoice_auto.estado = 'no';
        v_d := v_d + 1; v_m := coalesce(s ->> 'motivo', 'sin motivo');
        v_motivos := jsonb_set(v_motivos, array[v_m], to_jsonb(coalesce((v_motivos ->> v_m)::int, 0) + 1));
      end if;
    exception when others then
      -- Una que falla no para las demás; se queda por revisar con su motivo.
      insert into public.supplier_invoice_auto (invoice_id, account_id, company_id, estado, porque)
      values (x.id, v_acc, p_company, 'no', 'No ha salido sola: ' || sqlerrm)
      on conflict (invoice_id) do update set porque = excluded.porque, at = now() where supplier_invoice_auto.estado = 'no';
      v_d := v_d + 1;
    end;
  end loop;
  return jsonb_build_object('guardadas', v_g, 'dudosas', v_d, 'motivos', v_motivos);
end $$;

-- 4 · Los tickets que Sumied ya guardó solo deduciendo su I.V.A. ─────────────────────────────────────────────────────────────
-- Solo los suyos (nadie los ha tocado), de un trimestre abierto y que no están en Cegid. Su número y su grupo no cambian.
do $$
declare x record; n int := 0; v_iva numeric := 0;
begin
  for x in
    select v.id, v.tax_total from public.supplier_invoice_auto a join public.supplier_invoice v on v.id = a.invoice_id
     where a.estado = 'apuntada' and a.regla = 'estimacion' and v.discarded_at is null and v.status = 'aprobada' and not coalesce(v.vat_non_deductible, false) and v.recipient_answer is null
       and coalesce(v.withholding_amount, 0) = 0 and v.invoice_date >= date '2026-10-01' and public._conta_303_estimacion(v.company_id)
       and exists (select 1 from public.conta_estimacion_grupo g where g.documento = 'recibida' and g.documento_id = v.id and g.cambiado_por is null)
       and not public.conta_mes_cerrado(v.company_id, v.invoice_date) and public.conta_iva_presentado(v.company_id, v.invoice_date) is null
       and public._conta_traida_libros_presentado(v.company_id, v.invoice_date) is null
       and not exists (select 1 from public.fiscal_period_lock l where l.company_id = v.company_id and l.month = date_trunc('month', v.invoice_date)::date and l.reopened_at is null)
       and not exists (select 1 from public.conta_estimacion_erp10 k where k.company_id = v.company_id and k.tipo = 'recibida' and k.documento_id = v.id)
       and not exists (select 1 from public.conta_erp10_vinculo k where k.company_id = v.company_id and k.modo = 'estimacion' and k.clase = 'recibida' and k.doc_id = v.id)
       and not exists (select 1 from public.conta_emitida_a_cliente e where e.recibida_id = v.id)
       and public._conta_recibida_para_quien(v.id) = 'ticket'
     order by v.id
  loop
    perform public._conta_ticket_al_gasto(x.id, 'Sumied (guardada sola)');
    update public.supplier_invoice_auto set porque = porque || '. No lleva el N.I.F. del cliente: su IVA va al gasto y no se deduce (corregido el 24/12)' where invoice_id = x.id;
    n := n + 1; v_iva := v_iva + coalesce(x.tax_total, 0);
  end loop;
  if n > 40 then raise exception 'REV2: saldrían % tickets y se midieron 8: no se toca ninguno.', n; end if;
  raise notice 'REV2: % tickets con su I.V.A. al gasto (deducían % €).', n, v_iva;
end $$;
