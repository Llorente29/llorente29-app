-- supabase/migrations/20261211T1530_e8_modificar_emitida.sql
--
-- E8 · Modificar una factura emitida (Julio, 09/12; maqueta E8 aprobada). Sin rectificativa: es un ajuste del proceso.
--
-- Se puede, desde su ficha, si se cumplen las tres: (1) no se ha enviado a VeriFactu; (2) el IVA de su trimestre (o de su
-- mes) no está presentado; (3) no se ha enviado al cliente. Y lo que pide cualquier cambio de un asiento validado (como
-- «Modificar» de la recibida, X40, y del asiento, K12): quien la cambia es administrador o encargado, su ejercicio está
-- abierto y su mes sin cerrar, su IVA no está en un modelo calculado y la cadena de huellas de la empresa cuadra antes.
-- Si no, la ficha dice por qué, en palabras, y ofrece «Hacer la rectificativa» (conta_venta_corregir, F27).
--
-- Se corrige todo: el cliente (y sus datos fiscales, de su ficha, como al hacer una factura: conta_venta_guardar), la
-- fecha (en el mismo año: el número es de ese año), las líneas (concepto, cantidad, precio, descuento, IVA, cuenta de
-- ingreso, retención de la línea), la retención y la forma de cobro, el local, las notas y los suplidos.
--
-- Qué hace al guardar, en una transacción:
--   · la factura con lo nuevo y su NÚMERO DE SIEMPRE; su huella (emisor|número|fecha|total|anterior, la de
--     conta_venta_emitir) se rehace si cambia la fecha o el total, y con ella la de las que cuelgan de ella;
--   · el MISMO asiento (mismo número), con sus apuntes rehechos como al emitir (_conta_venta_e8_apuntes: 430 del cliente,
--     70x por cuenta, 477 por tipo, 473, 521 de los suplidos) y su libro de IVA;
--   · si cambia el cliente, los cobros enlazados (GoCardless, banco, a mano, recibos: los asientos de cobro que apuntan a
--     la factura) siguen enlazados y sus apuntes pasan de la 430 de antes a la del cliente nuevo; lo preparado y no
--     apuntado (conta_gc_asiento, conta_erp10_cobro_asiento), también; y, si se pide, el pagador de GoCardless queda
--     atado al cliente nuevo para los meses siguientes (conta_gc_enlace_confirmar, «Es esta», por una persona);
--   · la cadena de huellas de los asientos, vuelta a encadenar desde el primero tocado con la función de siempre; al
--     final tiene que cuadrar entera (_conta_cadena_rota = 0) o no se guarda nada;
--   · el PDF, por rehacer (la pantalla lo rehace al guardar, como «Hacer los PDF que faltan»);
--   · el historial: en la factura (customer_invoice_event «modificada», con quién, cuándo y cada dato con su antes y su
--     ahora) y en cada asiento («Modificar», conta_asiento_modificado, como el K12).
--   · Si la factura o un cobro ya salió a ERP10 (o a Diez), lo dice: allí se cambia a mano. Hoy la conexión con ERP10 solo
--     da de alta (subcuentas, facturas y su PDF): no hay DELETE ni PUT en su API (_shared/erp10Cliente.ts). Queda en el
--     historial «Falta cambiarla en ERP10» hasta que alguien pulse «Ya está cambiada» (conta_venta_erp10_ya_cambiada).
--
-- (Las tres de «inalterable» —la factura, sus líneas y su asiento— se apagan solo dentro de esta transacción, como la
-- recibida X40, el K12 y la 2918; las demás cuentas leen pero esperan para escribir facturas y asientos hasta el final.)
-- Solo AÑADE funciones nuevas: no cambia ninguna de antes ni ninguna tabla. Nada en el camino del pedido.
-- Deuda que se mide y no se empeora: la A21b (_conta_factura_cuenta_ingreso_cambiar) cambia la cuenta de ingreso sin
-- volver a encadenar; si la cadena ya está rota, esto no modifica nada (lo dice) y nunca deja una cadena rota.
-- Vuelta atrás: supabase/vuelta-atras/20261211T1530_e8_modificar_emitida.down.sql

-- ── Los apuntes de una factura (no rectificativa), como los arma conta_venta_emitir ────────────────────────────────────
create or replace function public._conta_venta_e8_apuntes(p_id uuid, p_texto text, p_cta430 text)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_f public.customer_invoice; v_c jsonb; v_sup numeric := 0; v_lineas jsonb := '[]'::jsonb; v_x jsonb; v_cta text; v_cta477 text; v_cta473 text;
  v_trato text; v_s record;
begin
  select * into v_f from public.customer_invoice where id = p_id;
  v_c := public._conta_venta_cifras(p_id);
  select coalesce(sum(amount), 0) into v_sup from public.customer_invoice_suplido where invoice_id = p_id;
  v_c := jsonb_set(v_c, '{total}', to_jsonb((v_c->>'total')::numeric + v_sup));
  v_lineas := v_lineas || jsonb_build_array(jsonb_build_object('cuenta', p_cta430, 'tercero_id', v_f.party_id, 'documento', p_texto, 'concepto', 'Factura ' || p_texto,
    'debe', (v_c->>'total')::numeric, 'haber', 0));
  for v_x in
    select jsonb_build_object('cuenta_id', c, 'tipo_id', k, 'base', sum(b)) from (
      select l.revenue_account_id as c, case when t.treatment = 'exempt' then l.tax_rate_id end as k, l.amount as b
        from public.customer_invoice_line l join public.tax_rate t on t.id = l.tax_rate_id where l.invoice_id = p_id) d
     group by c, k having sum(b) <> 0 order by c, k nulls first
  loop
    select code into v_cta from public.company_account where id = (v_x->>'cuenta_id')::uuid;
    v_lineas := v_lineas || jsonb_build_array(jsonb_build_object('cuenta', v_cta, 'tercero_id', v_f.party_id, 'documento', p_texto, 'concepto', 'Factura ' || p_texto,
      'haber', greatest((v_x->>'base')::numeric, 0), 'debe', greatest(-(v_x->>'base')::numeric, 0))
      || case when v_x->>'tipo_id' is not null
              then jsonb_build_object('iva', jsonb_build_object('tipo_id', v_x->>'tipo_id', 'base', abs((v_x->>'base')::numeric), 'libro', 'issued', 'facturas', 1))
              else '{}'::jsonb end);
  end loop;
  for v_s in select s.concept, s.amount, a.code from public.customer_invoice_suplido s join public.company_account a on a.id = s.company_account_id
              where s.invoice_id = p_id order by s.position loop
    v_lineas := v_lineas || jsonb_build_array(jsonb_build_object('cuenta', v_s.code, 'tercero_id', v_f.party_id, 'documento', p_texto,
      'concepto', 'Suplidos factura ' || p_texto || ' · ' || v_s.concept, 'haber', v_s.amount, 'debe', 0));
  end loop;
  for v_x in select * from jsonb_array_elements(v_c->'tipos') loop
    select treatment into v_trato from public.tax_rate where id = (v_x->>'tipo_id')::uuid;
    continue when v_trato = 'exempt';
    select a.code into v_cta477 from public.company_account_link k join public.company_account a on a.id = k.company_account_id
     where k.company_id = v_f.company_id and k.entity = 'tax_rate' and k.entity_id = v_x->>'tipo_id' and k.role = 'repercutido' limit 1;
    if v_cta477 is null then
      select code into v_cta477 from public.company_account where company_id = v_f.company_id and code like '477%' and code <> '47700000'
         and (name ilike '%' || to_char((v_x->>'pct')::numeric, 'FM990') || ' %%' or name ilike '%' || to_char((v_x->>'pct')::numeric, 'FM990') || '%') order by code limit 1;
    end if;
    if v_cta477 is null then raise exception 'Falta en tu plan la 477 del IVA repercutido al % %%.', to_char((v_x->>'pct')::numeric, 'FM990D##') using errcode = '23514'; end if;
    v_lineas := v_lineas || jsonb_build_array(jsonb_build_object('cuenta', v_cta477, 'tercero_id', v_f.party_id, 'documento', p_texto, 'concepto', 'IVA factura ' || p_texto,
      'haber', greatest((v_x->>'iva')::numeric, 0), 'debe', greatest(-(v_x->>'iva')::numeric, 0),
      'iva', jsonb_build_object('tipo_id', v_x->>'tipo_id', 'base', abs((v_x->>'base')::numeric), 'libro', 'issued', 'facturas', 1)));
    if (v_x->>'rec')::numeric <> 0 then
      v_lineas := v_lineas || jsonb_build_array(jsonb_build_object('cuenta', v_cta477, 'tercero_id', v_f.party_id, 'documento', p_texto, 'concepto', 'Recargo de equivalencia factura ' || p_texto,
        'haber', greatest((v_x->>'rec')::numeric, 0), 'debe', greatest(-(v_x->>'rec')::numeric, 0)));
    end if;
  end loop;
  if (v_c->>'retencion')::numeric <> 0 then
    v_cta473 := public.conta_cuenta_asignada(v_f.company_id, 'ret_exp_profesionales');
    if v_cta473 is null then
      raise exception 'Falta la cuenta de las retenciones que te hacen tus clientes (473) en Parámetros › Asignación de cuentas.' using errcode = '23514';
    end if;
    v_lineas := v_lineas || jsonb_build_array(jsonb_build_object('cuenta', v_cta473, 'tercero_id', v_f.party_id, 'documento', p_texto, 'concepto', 'Retención factura ' || p_texto,
      'debe', greatest((v_c->>'retencion')::numeric, 0), 'haber', greatest(-(v_c->>'retencion')::numeric, 0)));
  end if;
  select coalesce(jsonb_agg(x || case when v_f.location_id is not null then jsonb_build_object('local_id', v_f.location_id) else jsonb_build_object('comun', true) end order by i), '[]'::jsonb)
    into v_lineas from jsonb_array_elements(v_lineas) with ordinality as t(x, i);
  return jsonb_build_object('lineas', v_lineas, 'cifras', v_c, 'suplidos', v_sup);
end $function$;
revoke all on function public._conta_venta_e8_apuntes(uuid, text, text) from public, anon, authenticated;

-- ── Los asientos de cobro que apuntan a la factura (GoCardless, banco, a mano, recibos) ──────────────────────────────────
create or replace function public._conta_venta_e8_cobros(p_id uuid)
returns uuid[]
language sql
stable
security definer
set search_path to 'public'
as $function$
  select coalesce(array_agg(distinct j.id), '{}')
    from (select entry_id as e from public.customer_invoice_payment where invoice_id = p_id
          union select entry_id from public.conta_gc_asiento where factura_id = p_id
          union select entry_id from public.conta_erp10_cobro_asiento where factura_id = p_id
          union select asiento_cobro from public.conta_recibo where invoice_id = p_id
          union select asiento_devolucion from public.conta_recibo where invoice_id = p_id
          union select m.journal_entry_id from public.bank_match_item i join public.bank_match m on m.id = i.match_id
                 where i.customer_invoice_id = p_id and m.undone_at is null) x
    join public.journal_entry j on j.id = x.e
    join public.customer_invoice f on f.id = p_id
   where x.e is not null and j.id is distinct from f.entry_id and j.company_id = f.company_id and j.status = 'validado'
$function$;
revoke all on function public._conta_venta_e8_cobros(uuid) from public, anon, authenticated;

-- ── ¿Se puede modificar? Las tres condiciones, cada una con su frase; y lo que avisa (ERP10) ─────────────────────────────
create or replace function public.conta_venta_se_puede_modificar(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_f public.customer_invoice; e public.journal_entry; y public.fiscal_year; v_p jsonb; v_no text; v_motivo text;
  v_vf_cuando timestamptz; v_vf boolean := false; v_env_cuando timestamptz; v_env boolean := false; v_iva_ok boolean := true; v_iva_txt text;
  v_cobros uuid[]; v_erp10 boolean := false; v_diez boolean := false; v_ult record; v_pend boolean := false;
begin
  select * into v_f from public.customer_invoice where id = p_id;
  if v_f.id is null or not public.belongs_to_account(v_f.account_id) then
    return jsonb_build_object('puede', false, 'porque', 'Esa factura no está.', 'motivo', 'no_esta');
  end if;
  select * into e from public.journal_entry where id = v_f.entry_id;
  v_cobros := public._conta_venta_e8_cobros(p_id);

  -- (1) VeriFactu: su registro (alta) generado o enviado; «no_se_envia» no cuenta.
  select coalesce(r.respondido_at, r.generado_at) into v_vf_cuando from public.verifactu_registro r where r.invoice_id = p_id order by r.generado_at limit 1;
  v_vf := found or exists (select 1 from public.verifactu_factura_estado s where s.invoice_id = p_id and s.estado <> 'no_se_envia');
  if v_vf and v_vf_cuando is null then
    select coalesce(s.respondido_at, s.generado_at) into v_vf_cuando from public.verifactu_factura_estado s where s.invoice_id = p_id;
  end if;
  -- (2) El IVA de su periodo, presentado.
  if v_f.issue_date is not null then
    v_p := public.conta_iva_presentado(v_f.company_id, v_f.issue_date);
    if v_p is not null then
      v_iva_ok := false;
      v_iva_txt := case when v_p->>'periodo' ~ 'T$' then 'trimestre ' || (v_p->>'periodo') else 'mes ' || (v_p->>'periodo') end;
    end if;
  end if;
  -- (3) Enviada al cliente: por Sumied (conta_factura_envio, salvo la que falló) o marcada como enviada.
  select min(x.creado_at) into v_env_cuando from public.conta_factura_envio x where x.invoice_id = p_id and coalesce(x.estado, '') not in ('fallido', 'error', 'rechazado');
  v_env := v_env_cuando is not null or v_f.sent_at is not null;
  v_env_cuando := coalesce(v_env_cuando, v_f.sent_at);

  -- Lo que no es de las tres, pero también impide (en este orden).
  if v_f.status <> 'emitida' then
    v_no := case v_f.status when 'anulada' then 'Esta factura está anulada: no se modifica.' else 'Esta factura aún no está emitida: se cambia en su borrador.' end; v_motivo := 'estado';
  elsif v_f.doc_type <> 'factura' then
    v_no := 'Es una rectificativa: no se modifica. Se corrige la factura de origen.'; v_motivo := 'rectificativa';
  elsif v_f.origin = 'cierre_dia' then
    v_no := 'Es la factura resumen de un cierre del día: se corrige en su cierre.'; v_motivo := 'cierre';
  elsif exists (select 1 from public.customer_invoice r where r.corrects_id = p_id and r.status <> 'borrador') then
    v_no := 'Ya tiene una rectificativa emitida: no se modifica.'; v_motivo := 'rectificada';
  elsif e.id is null or e.status <> 'validado' then
    v_no := 'Su asiento no está validado: no se modifica desde aquí.'; v_motivo := 'asiento';
  elsif v_vf then
    v_no := format('Esta factura ya se envió a VeriFactu%s.', coalesce(' el ' || to_char(v_vf_cuando at time zone 'Europe/Madrid', 'DD/MM/YYYY'), '')); v_motivo := 'verifactu';
  elsif not v_iva_ok then
    v_no := format('El IVA del %s ya está presentado.', v_iva_txt); v_motivo := 'trimestre';
  elsif v_env then
    v_no := format('Esta factura ya se envió al cliente%s.', coalesce(' el ' || to_char(v_env_cuando at time zone 'Europe/Madrid', 'DD/MM/YYYY'), '')); v_motivo := 'enviada';
  elsif not public.current_user_is_admin_or_manager_of(v_f.account_id) then
    v_no := 'Solo un administrador o un encargado de la cuenta modifica una factura emitida.'; v_motivo := 'permiso';
  else
    select * into y from public.fiscal_year where id = e.fiscal_year_id;
    if y.status is distinct from 'open' then
      v_no := format('El ejercicio %s está cerrado.', coalesce(y.code, '')); v_motivo := 'ejercicio';
    elsif public.conta_mes_cerrado(e.company_id, e.entry_date) then
      v_no := format('El mes de %s está cerrado: reábrelo antes de modificarla.', to_char(e.entry_date, 'MM/YYYY')); v_motivo := 'mes';
    elsif exists (select 1 from public.tax_return_line t join public.journal_line l on l.id = t.journal_line_id where l.entry_id = e.id or l.entry_id = any (v_cobros)) then
      v_no := 'Su IVA ya está en un modelo calculado: bórralo o recalcúlalo sin ella antes de modificarla.'; v_motivo := 'modelo';
    elsif public._conta_cadena_rota(e.company_id) <> 0 then
      v_no := 'La cadena de huellas de la empresa ya estaba rota: no se modifica nada hasta arreglarla.'; v_motivo := 'cadena';
    end if;
  end if;

  if e.id is not null then
    v_erp10 := public._conta_k10c_en_erp10(e.id) or exists (select 1 from unnest(v_cobros) c where public._conta_k10c_en_erp10(c));
    v_diez := exists (select 1 from public.external_send x where (x.entry_id = e.id or x.entry_id = any (v_cobros)) and x.status in ('enviado', 'enlazado'));
  end if;
  select ev.at, ev.by_name into v_ult from public.customer_invoice_event ev where ev.invoice_id = p_id and ev.kind = 'modificada' order by ev.at desc limit 1;
  v_pend := exists (select 1 from public.customer_invoice_event ev where ev.invoice_id = p_id and ev.kind = 'modificada' and coalesce((ev.detail->>'erp10')::boolean, false)
                      and not exists (select 1 from public.customer_invoice_event z where z.invoice_id = p_id and z.kind = 'erp10_cambiada' and z.at >= ev.at));

  return jsonb_build_object(
    'puede', v_no is null, 'porque', v_no, 'motivo', v_motivo,
    'condiciones', jsonb_build_object(
      'verifactu', jsonb_build_object('ok', not v_vf, 'cuando', v_vf_cuando),
      'trimestre', jsonb_build_object('ok', v_iva_ok, 'periodo', v_iva_txt),
      'enviada', jsonb_build_object('ok', not v_env, 'cuando', v_env_cuando)),
    'rectificativa', v_motivo in ('verifactu', 'trimestre', 'enviada', 'ejercicio', 'mes', 'modelo'),
    'erp10', v_erp10, 'diez', v_diez, 'erp10_por_cambiar', v_pend,
    'modificada', case when v_ult.at is not null then jsonb_build_object('cuando', v_ult.at, 'quien', v_ult.by_name) end,
    'cobros', coalesce(array_length(v_cobros, 1), 0),
    -- Para la ficha: cada cobro enlazado (su asiento, su fecha y lo que paga de la 430) y quién lo pagó en GoCardless.
    'cobros_detalle', (select coalesce(jsonb_agg(jsonb_build_object('asiento', j.id, 'serie', j.series, 'numero', j.number, 'fecha', j.entry_date,
                                       'importe', (select sum(l.credit - l.debit) from public.journal_line l join public.company_account a on a.id = l.company_account_id
                                                    where l.entry_id = j.id and a.code like '43%'))
                                     order by j.entry_date, j.number), '[]'::jsonb)
                         from public.journal_entry j where j.id = any (v_cobros)),
    'pagador', (select coalesce(jsonb_agg(distinct jsonb_build_object('gc', gm.gc_cliente_id, 'nombre', g.nombre)), '[]'::jsonb)
                  from public.conta_gc_cobro_factura cf
                  join public.conta_gc_cobro c on c.company_id = cf.company_id and c.gc_id = cf.gc_id
                  join public.conta_gc_mandato gm on gm.company_id = c.company_id and gm.gc_id = c.mandato_gc_id
                  left join public.conta_gc_cliente g on g.company_id = gm.company_id and g.gc_id = gm.gc_cliente_id
                 where cf.invoice_id = p_id and gm.gc_cliente_id is not null),
    'asiento', jsonb_build_object('id', e.id, 'serie', e.series, 'numero', e.number));
end $function$;
revoke all on function public.conta_venta_se_puede_modificar(uuid) from public, anon;
grant execute on function public.conta_venta_se_puede_modificar(uuid) to authenticated;

-- ── Modificar ────────────────────────────────────────────────────────────────────────────────────────────────────────
-- p_datos: como conta_venta_guardar, solo lo que cambia (cliente_id, fecha, vence, forma_cobro_id, local_id, notas,
--   correo, retencion_id, tipo_venta); lo que no viene, se queda.
-- p_lineas: las líneas enteras, como conta_venta_guardar; null, las de antes.
-- p_suplidos: [{concepto, importe, cuenta_id}] enteros; null, los de antes.
-- p_pagador: si cambia el cliente, atar al cliente nuevo los clientes de GoCardless que han pagado esta factura.
create or replace function public.conta_venta_modificar_emitida(p_id uuid, p_datos jsonb, p_lineas jsonb default null, p_suplidos jsonb default null,
                                                                 p_pagador boolean default false, p_quien_nombre text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_d jsonb := coalesce(p_datos, '{}'::jsonb);
  v_claves constant text[] := array['cliente_id', 'fecha', 'vence', 'forma_cobro_id', 'local_id', 'notas', 'correo', 'retencion_id', 'recargo', 'tipo_venta'];
  v_raras text[]; v_se jsonb; v_quien text; v_f public.customer_invoice; n public.customer_invoice; e public.journal_entry; y public.fiscal_year;
  v_party uuid; v_cli jsonb; v_l jsonb; v_pos int := 0; v_t public.tax_rate; v_cta uuid; v_cant numeric; v_precio numeric; v_dto numeric; v_wl uuid;
  v_lineas_antes jsonb; v_lineas_ahora jsonb; v_sup_antes jsonb; v_sup_ahora jsonb; v_c jsonb; v_ap jsonb; v_apuntes jsonb; v_r jsonb;
  v_cta430 text; v_cta430_antes text; v_c430_id uuid; v_c430_antes_id uuid; v_nombre text; v_nombre_antes text;
  v_cobros uuid[]; v_tocados uuid[]; v_cobrado numeric := 0; v_min_seq bigint; v_prev text; rr record; l jsonb; v_cta_row public.company_account;
  v_cab_antes jsonb; v_ent_antes jsonb := '{}'::jsonb; v_lin_antes jsonb := '{}'::jsonb; v_cadena jsonb; v_txt text; v_p jsonb;
  v_hash text; v_emisor text; v_hid uuid; v_hhash text; v_hnum text; v_hfecha date; v_htotal numeric; v_viejo text; v_nuevo text; v_cambios jsonb := '[]'::jsonb; v_textos text[] := '{}';
  v_erp10 boolean; v_diez boolean; v_gc text; v_gcs text[] := '{}'; v_gc_txt text[] := '{}'; v_cod int; v_fact_antes jsonb; v_fact_despues jsonb;
begin
  if jsonb_typeof(v_d) <> 'object' then raise exception 'Los cambios no se entienden: tiene que ser un objeto.' using errcode = '22023'; end if;
  select array_agg(k order by k) into v_raras from jsonb_object_keys(v_d) k where not (k = any (v_claves));
  if v_raras is not null then
    raise exception 'No sé modificar: %. Lo que sé: %.', array_to_string(v_raras, ', '), array_to_string(v_claves, ', ') using errcode = '22023';
  end if;
  if coalesce((v_d->>'recargo')::boolean, false) then
    raise exception 'El recargo de equivalencia todavía no se puede facturar desde Sumied: el libro y el 303 aún no saben llevarlo.' using errcode = '0A000';
  end if;

  select * into v_f from public.customer_invoice where id = p_id for update;
  v_se := public.conta_venta_se_puede_modificar(p_id);
  if not coalesce((v_se->>'puede')::boolean, false) then raise exception '%', v_se->>'porque' using errcode = '23514'; end if;
  v_quien := coalesce(nullif(btrim(p_quien_nombre), ''), public.conta_nombre_actor(), 'una persona');
  select * into e from public.journal_entry where id = v_f.entry_id for update;
  perform pg_advisory_xact_lock(hashtextextended('journal_entry_numero:' || e.company_id, 0));
  n := v_f;

  -- ── Lo de antes ──
  select coalesce(jsonb_agg(jsonb_build_object('concepto', l.concept, 'cantidad', l.quantity, 'precio', l.unit_price, 'descuento', l.discount_pct, 'tipo_id', l.tax_rate_id,
           'pct', l.tax_pct, 'cuenta_id', l.revenue_account_id, 'cuenta', a.code, 'importe', l.amount, 'retencion_id', l.withholding_rate_id) order by l.position), '[]')
    into v_lineas_antes from public.customer_invoice_line l left join public.company_account a on a.id = l.revenue_account_id where l.invoice_id = p_id;
  select coalesce(jsonb_agg(jsonb_build_object('concepto', s.concept, 'importe', s.amount, 'cuenta_id', s.company_account_id, 'cuenta', a.code) order by s.position), '[]')
    into v_sup_antes from public.customer_invoice_suplido s left join public.company_account a on a.id = s.company_account_id where s.invoice_id = p_id;
  v_fact_antes := jsonb_build_object('factura', to_jsonb(v_f) - 'customer' || jsonb_build_object('cliente', v_f.customer), 'lineas', v_lineas_antes, 'suplidos', v_sup_antes);
  v_nombre_antes := v_f.customer->>'nombre';
  select l2.company_account_id, a.code into v_c430_antes_id, v_cta430_antes from public.journal_line l2 join public.company_account a on a.id = l2.company_account_id
   where l2.entry_id = e.id and a.code like '43%' order by l2.debit desc, l2.position limit 1;
  v_cobros := public._conta_venta_e8_cobros(p_id);

  -- ── La factura: lo que cambia (comprobado como en conta_venta_guardar) ──
  if v_d ? 'cliente_id' then
    v_party := nullif(v_d->>'cliente_id', '')::uuid;
    if v_party is null then raise exception 'Una factura tiene cliente.' using errcode = '22023'; end if;
    select jsonb_strip_nulls(jsonb_build_object('nombre', coalesce(f.legal_name, p.name), 'nif', p.tax_id, 'tipo_nif', f.tax_id_type, 'pais', coalesce(f.country_code, 'ES'),
             'calle', f.fiscal_street, 'cp', f.fiscal_postal_code, 'ciudad', f.fiscal_city, 'provincia', f.fiscal_province,
             'nif_comprobado', f.tax_id_check_status = 'valid'))
      into v_cli from public.party p left join public.customer_fiscal f on f.party_id = p.id
     where p.id = v_party and p.account_id = v_f.account_id;
    if v_cli is null then raise exception 'Ese cliente no es de esta cuenta.' using errcode = '22023'; end if;
    if coalesce(btrim(v_cli->>'nif'), '') = '' then
      raise exception 'Falta el NIF de %: una factura lo lleva. Ponlo en su ficha de Contactos.', coalesce(v_cli->>'nombre', 'el cliente') using errcode = '23514';
    end if;
    if v_f.customer ? 'correo' then v_cli := v_cli || jsonb_build_object('correo', v_f.customer->'correo'); end if;
    if v_party is distinct from v_f.party_id or v_cli is distinct from v_f.customer then
      n.party_id := v_party; n.customer := v_cli;
      v_cambios := v_cambios || jsonb_build_object('campo', 'cliente', 'antes', jsonb_build_object('id', v_f.party_id) || coalesce(v_f.customer, '{}'), 'ahora', jsonb_build_object('id', v_party) || v_cli);
      v_textos := array_append(v_textos, format('cliente %s → %s', coalesce(v_nombre_antes, '—'), v_cli->>'nombre'));
    end if;
  end if;
  if v_d ? 'fecha' then
    n.issue_date := nullif(v_d->>'fecha', '')::date;
    if n.issue_date is null then raise exception 'Una factura tiene fecha.' using errcode = '22023'; end if;
    if extract(year from n.issue_date) <> extract(year from v_f.issue_date) then
      raise exception 'La fecha tiene que quedar en %: el número % es de ese año.', extract(year from v_f.issue_date), v_f.number_text using errcode = '23514';
    end if;
    if n.issue_date is distinct from v_f.issue_date then
      v_cambios := v_cambios || jsonb_build_object('campo', 'fecha', 'antes', v_f.issue_date, 'ahora', n.issue_date);
      v_textos := array_append(v_textos, format('fecha %s → %s', to_char(v_f.issue_date, 'DD/MM/YYYY'), to_char(n.issue_date, 'DD/MM/YYYY')));
    end if;
  end if;
  if v_d ? 'vence' then n.due_date := coalesce(nullif(v_d->>'vence', '')::date, n.issue_date); end if;
  if v_d ? 'forma_cobro_id' then n.payment_method_id := nullif(v_d->>'forma_cobro_id', '')::uuid; end if;
  if v_d ? 'local_id' then
    n.location_id := nullif(v_d->>'local_id', '')::uuid;
    if n.location_id is not null and not exists (select 1 from public.locations lo where lo.id = n.location_id and lo.account_id = v_f.account_id) then
      raise exception 'Ese local no es de esta cuenta.' using errcode = '42501';
    end if;
  end if;
  if v_d ? 'notas' then n.notes := nullif(btrim(v_d->>'notas'), ''); end if;
  if v_d ? 'correo' then n.email_to := nullif(btrim(v_d->>'correo'), ''); end if;
  if v_d ? 'retencion_id' then
    n.withholding_rate_id := nullif(v_d->>'retencion_id', '')::uuid;
    if n.withholding_rate_id is not null and not exists (select 1 from public.withholding_rate w where w.id = n.withholding_rate_id and (w.company_id is null or w.company_id = v_f.company_id)) then
      raise exception 'Esa retención no existe.' using errcode = '22023';
    end if;
  end if;
  foreach v_txt in array array['vence', 'forma_cobro_id', 'local_id', 'notas', 'correo', 'retencion_id'] loop
    if v_d ? v_txt then
      v_r := jsonb_build_object('vence', to_jsonb(v_f.due_date), 'forma_cobro_id', to_jsonb(v_f.payment_method_id), 'local_id', to_jsonb(v_f.location_id),
                                'notas', to_jsonb(v_f.notes), 'correo', to_jsonb(v_f.email_to), 'retencion_id', to_jsonb(v_f.withholding_rate_id));
      v_p := jsonb_build_object('vence', to_jsonb(n.due_date), 'forma_cobro_id', to_jsonb(n.payment_method_id), 'local_id', to_jsonb(n.location_id),
                                'notas', to_jsonb(n.notes), 'correo', to_jsonb(n.email_to), 'retencion_id', to_jsonb(n.withholding_rate_id));
      if v_r->v_txt is distinct from v_p->v_txt then
        v_cambios := v_cambios || jsonb_build_object('campo', v_txt, 'antes', v_r->v_txt, 'ahora', v_p->v_txt);
        v_textos := array_append(v_textos, case v_txt when 'vence' then 'vencimiento' when 'forma_cobro_id' then 'forma de cobro' when 'local_id' then 'local'
                                                       when 'notas' then 'notas' when 'correo' then 'correo' else 'retención' end);
      end if;
    end if;
  end loop;

  -- La fecha nueva, también con su mes abierto y su IVA sin presentar.
  if n.issue_date is distinct from v_f.issue_date then
    select * into y from public.fiscal_year where id = e.fiscal_year_id;
    if n.issue_date not between y.starts_on and y.ends_on then
      raise exception 'La fecha tiene que quedar en el ejercicio %: su asiento es de ese ejercicio.', y.code using errcode = '23514';
    end if;
    if public.conta_mes_cerrado(e.company_id, n.issue_date) then
      raise exception 'El mes de % está cerrado: la fecha no puede ir ahí.', to_char(n.issue_date, 'MM/YYYY') using errcode = '23514';
    end if;
    v_p := public.conta_iva_presentado(e.company_id, n.issue_date);
    if v_p is not null then
      raise exception 'El IVA del % ya está presentado: la fecha no puede ir ahí.',
        case when v_p->>'periodo' ~ 'T$' then 'trimestre ' || (v_p->>'periodo') else 'mes ' || (v_p->>'periodo') end using errcode = '23514';
    end if;
  end if;

  -- ── Guardar la factura (sin el candado de «inalterable», solo en esta transacción) ──
  set constraints public.trg_journal_entry_valida_con_pdf immediate;
  alter table public.customer_invoice disable trigger trg_customer_invoice_inalterable;
  alter table public.customer_invoice_line disable trigger trg_customer_invoice_line_inalterable;
  alter table public.journal_entry disable trigger trg_journal_entry_inalterable;
  alter table public.journal_line disable trigger trg_journal_line_inalterable;

  update public.customer_invoice set party_id = n.party_id, customer = n.customer, issue_date = n.issue_date, due_date = n.due_date,
         payment_method_id = n.payment_method_id, location_id = n.location_id, notes = n.notes, email_to = n.email_to,
         withholding_rate_id = n.withholding_rate_id
   where id = p_id;

  if p_lineas is not null then
    if jsonb_typeof(p_lineas) <> 'array' or jsonb_array_length(p_lineas) = 0 then raise exception 'La factura no tiene líneas.' using errcode = '23514'; end if;
    delete from public.customer_invoice_line where invoice_id = p_id;
    for v_l in select * from jsonb_array_elements(p_lineas) loop
      v_pos := v_pos + 1;
      select * into v_t from public.tax_rate where id = nullif(v_l->>'tipo_id', '')::uuid;
      if v_t.id is null or (v_t.company_id is not null and v_t.company_id <> v_f.company_id) then
        raise exception 'La línea %: ese tipo de IVA no existe.', v_pos using errcode = '22023';
      end if;
      if v_t.treatment not in ('taxed', 'exempt') then
        raise exception 'La línea %: «%» aún no se puede facturar aquí (solo IVA general, reducido, superreducido o sin IVA).', v_pos, v_t.name using errcode = '22023';
      end if;
      select id into v_cta from public.company_account where id = nullif(v_l->>'cuenta_id', '')::uuid and company_id = v_f.company_id and code like '7%';
      if v_cta is null then raise exception 'La línea %: la cuenta de ventas no es de esta empresa.', v_pos using errcode = '22023'; end if;
      if coalesce(btrim(v_l->>'concepto'), '') = '' then raise exception 'La línea %: falta el concepto (sale en la factura).', v_pos using errcode = '22023'; end if;
      v_cant := coalesce((v_l->>'cantidad')::numeric, 1);
      v_precio := coalesce((v_l->>'precio')::numeric, 0);
      v_dto := coalesce((v_l->>'descuento')::numeric, 0);
      v_wl := nullif(v_l->>'retencion_id', '')::uuid;
      if v_wl is not null then
        if n.withholding_rate_id is not null then raise exception 'La línea %: la factura ya lleva su retención; una línea no lleva otra.', v_pos using errcode = '22023'; end if;
        if not exists (select 1 from public.withholding_rate w where w.id = v_wl and (w.company_id is null or w.company_id = v_f.company_id)) then
          raise exception 'La línea %: esa retención no existe.', v_pos using errcode = '22023';
        end if;
      end if;
      insert into public.customer_invoice_line (account_id, company_id, invoice_id, position, concept, quantity, unit_price, discount_pct,
                                             tax_rate_id, tax_pct, surcharge_pct, revenue_account_id, amount, withholding_rate_id)
      values (v_f.account_id, v_f.company_id, p_id, v_pos, btrim(v_l->>'concepto'), v_cant, v_precio, v_dto,
              v_t.id, v_t.rate, v_t.surcharge_rate, v_cta, round(v_cant * v_precio * (1 - v_dto / 100), 2), v_wl);
    end loop;
  end if;
  if p_suplidos is not null then
    if jsonb_typeof(p_suplidos) <> 'array' then raise exception 'Los suplidos van en una lista: concepto, importe y cuenta.' using errcode = '22023'; end if;
    delete from public.customer_invoice_suplido where invoice_id = p_id;
    v_pos := 0;
    for v_l in select * from jsonb_array_elements(p_suplidos) loop
      v_pos := v_pos + 1;
      if coalesce(btrim(v_l->>'concepto'), '') = '' or coalesce(nullif(v_l->>'importe', '')::numeric, 0) <= 0 then
        raise exception 'El suplido %: lleva su concepto y su importe, en positivo.', v_pos using errcode = '22023';
      end if;
      if not exists (select 1 from public.company_account a where a.id = nullif(v_l->>'cuenta_id', '')::uuid and a.company_id = v_f.company_id) then
        raise exception 'El suplido %: su cuenta no es de esta empresa.', v_pos using errcode = '22023';
      end if;
      insert into public.customer_invoice_suplido (account_id, company_id, invoice_id, position, concept, amount, company_account_id)
      values (v_f.account_id, v_f.company_id, p_id, v_pos, btrim(v_l->>'concepto'), round((v_l->>'importe')::numeric, 2), (v_l->>'cuenta_id')::uuid);
    end loop;
  end if;
  if v_d ? 'tipo_venta' then
    if jsonb_typeof(v_d->'tipo_venta') = 'object' then
      perform public.verifactu_operacion_poner(p_id, nullif(v_d->'tipo_venta'->>'calificacion', ''), nullif(v_d->'tipo_venta'->>'exenta', ''), null, v_quien);
    else
      perform public.verifactu_operacion_poner(p_id, null, null, null, v_quien);
    end if;
  end if;
  select x->>'frase' into v_txt from jsonb_array_elements(public._verifactu_desglose(p_id)->'faltas') x where x->>'campo' = 'tipo_venta' limit 1;
  if v_txt is not null then raise exception '%', v_txt using errcode = '23514', hint = 'tipo_venta'; end if;

  select coalesce(jsonb_agg(jsonb_build_object('concepto', l.concept, 'cantidad', l.quantity, 'precio', l.unit_price, 'descuento', l.discount_pct, 'tipo_id', l.tax_rate_id,
           'pct', l.tax_pct, 'cuenta_id', l.revenue_account_id, 'cuenta', a.code, 'importe', l.amount, 'retencion_id', l.withholding_rate_id) order by l.position), '[]')
    into v_lineas_ahora from public.customer_invoice_line l left join public.company_account a on a.id = l.revenue_account_id where l.invoice_id = p_id;
  select coalesce(jsonb_agg(jsonb_build_object('concepto', s.concept, 'importe', s.amount, 'cuenta_id', s.company_account_id, 'cuenta', a.code) order by s.position), '[]')
    into v_sup_ahora from public.customer_invoice_suplido s left join public.company_account a on a.id = s.company_account_id where s.invoice_id = p_id;
  if v_lineas_ahora is distinct from v_lineas_antes then
    v_cambios := v_cambios || jsonb_build_object('campo', 'lineas', 'antes', v_lineas_antes, 'ahora', v_lineas_ahora);
    v_textos := array_append(v_textos, 'conceptos');
  end if;
  if v_sup_ahora is distinct from v_sup_antes then
    v_cambios := v_cambios || jsonb_build_object('campo', 'suplidos', 'antes', v_sup_antes, 'ahora', v_sup_ahora);
    v_textos := array_append(v_textos, 'suplidos');
  end if;

  -- ── La 430 del cliente (la suya o una nueva de la 4300, como al emitir) y los apuntes ──
  v_nombre := coalesce(n.customer->>'nombre', v_nombre_antes);
  select a.id, a.code into v_c430_id, v_cta430 from public.company_account_link k join public.company_account a on a.id = k.company_account_id
   where k.company_id = v_f.company_id and k.entity = 'customer' and k.entity_id = n.party_id::text and k.role = 'principal' limit 1;
  if v_cta430 is null then
    v_r := public.company_account_add(v_f.company_id, '4300', 'Clientes · ' || coalesce(v_nombre, 'cliente'), null, 'customer', n.party_id::text, v_quien, 'manual');
    v_cta430 := v_r->>'code';
    select id into v_c430_id from public.company_account where company_id = v_f.company_id and code = v_cta430;
  end if;
  v_ap := public._conta_venta_e8_apuntes(p_id, v_f.number_text, v_cta430);
  v_c := v_ap->'cifras';
  v_apuntes := v_ap->'lineas';
  if (v_c->>'total')::numeric <= 0 then raise exception 'El total de la factura quedaría en %: una factura va en positivo.', v_c->>'total' using errcode = '23514'; end if;
  n.base := (v_c->>'base')::numeric; n.tax := (v_c->>'iva')::numeric; n.surcharge_amount := (v_c->>'recargo')::numeric;
  n.withholding_amount := (v_c->>'retencion')::numeric; n.total := (v_c->>'total')::numeric; n.suplidos := nullif((v_ap->>'suplidos')::numeric, 0);
  if n.total is distinct from v_f.total then
    v_cambios := v_cambios || jsonb_build_object('campo', 'total', 'antes', v_f.total, 'ahora', n.total);
    v_textos := array_append(v_textos, format('total %s → %s', public.compras_euros(v_f.total), public.compras_euros(n.total)));
  end if;
  if jsonb_array_length(v_cambios) = 0 then
    alter table public.journal_line enable trigger trg_journal_line_inalterable;
    alter table public.journal_entry enable trigger trg_journal_entry_inalterable;
    alter table public.customer_invoice_line enable trigger trg_customer_invoice_line_inalterable;
    alter table public.customer_invoice enable trigger trg_customer_invoice_inalterable;
    set constraints public.trg_journal_entry_valida_con_pdf deferred;
    return jsonb_build_object('texto', 'No has cambiado nada: la factura se queda como estaba.', 'cambios', '[]'::jsonb, 'nada', true);
  end if;

  -- Los cobros enlazados se quedan: no pueden pasar del total nuevo.
  select coalesce(sum(jl.credit - jl.debit), 0) into v_cobrado from public.journal_line jl where jl.entry_id = any (v_cobros) and jl.company_account_id = v_c430_antes_id;
  if v_cobrado > n.total + 0.005 then
    raise exception 'Tiene % cobrados y el total nuevo es %: no puede quedar por debajo de lo cobrado.', public.compras_euros(v_cobrado), public.compras_euros(n.total) using errcode = '23514';
  end if;

  -- ── El respaldo: la cadena desde el primero que se toca; cabecera y apuntes de cada asiento tocado ──
  v_tocados := array[e.id] || case when v_c430_id is distinct from v_c430_antes_id or n.party_id is distinct from v_f.party_id then v_cobros else '{}'::uuid[] end;
  select min(chain_seq) into v_min_seq from public.journal_entry where id = any (v_tocados);
  select coalesce(jsonb_agg(jsonb_build_object('entry_id', o.id, 'chain_seq', o.chain_seq, 'prev_hash', o.prev_hash, 'hash', o.hash) order by o.chain_seq), '[]')
    into v_cadena from public.journal_entry o where o.company_id = e.company_id and o.chain_seq >= v_min_seq;
  for rr in select j.* from public.journal_entry j where j.id = any (v_tocados) loop
    v_ent_antes := v_ent_antes || jsonb_build_object(rr.id::text, jsonb_build_object('fecha', rr.entry_date, 'concepto', rr.concept, 'notas', rr.notes, 'tercero', rr.party_id,
                                                                                    'documento', rr.document_ref, 'fecha_documento', rr.document_date));
    v_lin_antes := v_lin_antes || jsonb_build_object(rr.id::text, (select coalesce(jsonb_agg(to_jsonb(j2) order by j2.position), '[]') from public.journal_line j2 where j2.entry_id = rr.id));
  end loop;

  -- ── El MISMO asiento de la factura, con sus apuntes nuevos ──
  delete from public.vat_book_entry where entry_id = e.id;
  delete from public.journal_line where entry_id = e.id;
  update public.journal_entry
     set entry_date = n.issue_date, document_date = n.issue_date, party_id = n.party_id,
         concept = case when v_nombre_antes is not null and v_nombre is distinct from v_nombre_antes and strpos(e.concept, v_nombre_antes) > 0
                        then replace(e.concept, v_nombre_antes, v_nombre) else e.concept end
   where id = e.id;
  v_pos := 0;
  for l in select * from jsonb_array_elements(v_apuntes) loop
    v_pos := v_pos + 1;
    select * into v_cta_row from public.company_account where company_id = e.company_id and code = l->>'cuenta';
    insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, concept, location_id, is_common,
                                     party_id, document_ref, tax_rate_id, tax_base, vat_book, tax_documents)
    values (e.account_id, e.company_id, e.id, v_pos, v_cta_row.id, coalesce(nullif(l->>'debe', '')::numeric, 0), coalesce(nullif(l->>'haber', '')::numeric, 0),
            l->>'concepto', nullif(l->>'local_id', '')::uuid, coalesce((l->>'comun')::boolean, false), nullif(l->>'tercero_id', '')::uuid, l->>'documento',
            nullif(l->'iva'->>'tipo_id', '')::uuid, (l->'iva'->>'base')::numeric, l->'iva'->>'libro', coalesce((l->'iva'->>'facturas')::int, 1));
  end loop;
  select m.motivo into v_txt from public.conta_motivos_para_validar(e.id) m order by m.orden limit 1;
  if v_txt is not null then raise exception '%', v_txt using errcode = '23514'; end if;
  perform public.conta_vat_book_desde_asiento(e.id);
  update public.vat_book_entry v set
         invoice_type = case when exists (select 1 from public.invoice_series s where s.company_id = v_f.company_id and s.code = v_f.series_code and s.is_active and s.doc_type = 'simplified') then 'F2' else 'F1' end,
         counterpart_name = v_nombre,
         surcharge_amount = (select nullif((t->>'rec')::numeric, 0) from jsonb_array_elements(v_c->'tipos') t
                              where t->>'tipo_id' = (select jl.tax_rate_id::text from public.journal_line jl where jl.id = v.line_id)),
         updated_at = now()
   where v.entry_id = e.id;
  if (v_c->>'retencion')::numeric <> 0 then
    update public.vat_book_entry set withholding_rate = (v_c->>'retencion_pct')::numeric, withholding_amount = (v_c->>'retencion')::numeric
     where id = (select id from public.vat_book_entry where entry_id = e.id order by created_at, id limit 1);
  end if;

  -- ── Los cobros enlazados: siguen enlazados; con otro cliente, sus apuntes pasan a la 430 nueva ──
  if v_c430_id is distinct from v_c430_antes_id or n.party_id is distinct from v_f.party_id then
    for rr in select j.* from public.journal_entry j where j.id = any (v_cobros) loop
      if public.conta_mes_cerrado(rr.company_id, rr.entry_date) then
        raise exception 'El cobro del % está en un mes cerrado: reábrelo antes de cambiar el cliente.', to_char(rr.entry_date, 'DD/MM/YYYY') using errcode = '23514';
      end if;
      update public.journal_line set company_account_id = v_c430_id where entry_id = rr.id and company_account_id = v_c430_antes_id;
      update public.journal_line set party_id = n.party_id where entry_id = rr.id and party_id = v_f.party_id;
      if v_nombre_antes is not null and v_nombre is distinct from v_nombre_antes then
        update public.journal_line set concept = replace(concept, v_nombre_antes, v_nombre) where entry_id = rr.id and strpos(concept, v_nombre_antes) > 0;
      end if;
      update public.journal_entry set party_id = case when party_id = v_f.party_id then n.party_id else party_id end,
             concept = case when v_nombre_antes is not null and strpos(concept, v_nombre_antes) > 0 then replace(concept, v_nombre_antes, v_nombre) else concept end
       where id = rr.id;
    end loop;
    update public.conta_gc_asiento set cuenta = v_cta430, nombre = v_nombre,
           concepto = case when v_nombre_antes is not null then replace(concepto, v_nombre_antes, v_nombre) else concepto end
     where factura_id = p_id and cuenta = v_cta430_antes;
    update public.conta_erp10_cobro_asiento set cuenta = v_cta430, nombre = v_nombre, party_id = n.party_id,
           concepto = case when v_nombre_antes is not null then replace(concepto, v_nombre_antes, v_nombre) else concepto end
     where factura_id = p_id and cuenta = v_cta430_antes;
    select c.codigo_cliente into v_cod from public.conta_cobro_cliente c where c.company_id = v_f.company_id and c.party_id = n.party_id and c.codigo_cliente is not null;
    if v_cod is not null then update public.conta_factura_sumied_emitida set cliente = v_cod where invoice_id = p_id; end if;
  end if;

  -- ── La cadena de los asientos, desde el primero tocado, con la función de siempre ──
  select hash into v_prev from public.journal_entry where company_id = e.company_id and chain_seq is not null and chain_seq < v_min_seq order by chain_seq desc limit 1;
  for rr in select o.id from public.journal_entry o where o.company_id = e.company_id and o.chain_seq >= v_min_seq order by o.chain_seq loop
    update public.journal_entry set prev_hash = v_prev where id = rr.id;
    update public.journal_entry set hash = public.journal_huella(v_prev, public.journal_entry_canonico(rr.id)) where id = rr.id returning hash into v_prev;
  end loop;

  -- ── La factura: cifras, PDF por rehacer, y su huella (y la de las que cuelgan de ella) si cambia ──
  select tax_id into v_emisor from public.company where id = v_f.company_id;
  v_hash := encode(sha256(convert_to(concat_ws('|', v_emisor, v_f.number_text, n.issue_date::text, n.total::text, coalesce(v_f.prev_hash, '')), 'UTF8')), 'hex');
  if v_hash is distinct from v_f.hash and v_f.hash is not null then
    -- Las de detrás no pueden estar ya en VeriFactu.
    v_viejo := v_f.hash; v_nuevo := v_hash;
    loop
      v_hid := null;
      select c.id, c.hash, c.number_text, c.issue_date, c.total into v_hid, v_hhash, v_hnum, v_hfecha, v_htotal
        from public.customer_invoice c where c.company_id = v_f.company_id and c.prev_hash = v_viejo and c.id <> p_id and c.status <> 'borrador'
       order by c.issued_at, c.id limit 1;
      exit when v_hid is null;
      if exists (select 1 from public.verifactu_registro r where r.invoice_id = v_hid) then
        raise exception 'La % ya está en VeriFactu y va encadenada detrás de esta: la fecha y el total no se cambian. Hazle la rectificativa.', v_hnum using errcode = '23514';
      end if;
      v_viejo := v_hhash;
      v_txt := encode(sha256(convert_to(concat_ws('|', v_emisor, v_hnum, v_hfecha::text, v_htotal::text, v_nuevo), 'UTF8')), 'hex');
      update public.customer_invoice set prev_hash = v_nuevo, hash = v_txt where id = v_hid;
      v_nuevo := v_txt;
    end loop;
  else
    v_hash := v_f.hash;
  end if;
  update public.customer_invoice set base = n.base, tax = n.tax, surcharge_amount = n.surcharge_amount, withholding_amount = n.withholding_amount,
         total = n.total, suplidos = n.suplidos, hash = v_hash, pdf_path = null, pdf_sha256 = null, pdf_bytes = null
   where id = p_id;
  delete from public.journal_entry_document d where d.entry_id = e.id and d.kind = 'factura_expedida';

  alter table public.journal_line enable trigger trg_journal_line_inalterable;
  alter table public.journal_entry enable trigger trg_journal_entry_inalterable;
  alter table public.customer_invoice_line enable trigger trg_customer_invoice_line_inalterable;
  alter table public.customer_invoice enable trigger trg_customer_invoice_inalterable;
  set constraints public.trg_journal_entry_valida_con_pdf deferred;

  if public._conta_cadena_rota(e.company_id) <> 0 then
    raise exception 'No se modifica nada: después de cambiarla, la cadena de huellas no cuadra.' using errcode = '23514';
  end if;
  if (select number from public.journal_entry where id = e.id) is distinct from e.number
     or (select number_text from public.customer_invoice where id = p_id) is distinct from v_f.number_text then
    raise exception 'No se modifica nada: el número ha cambiado.' using errcode = '23514';
  end if;

  -- ── El pagador de GoCardless, al cliente nuevo (si se pide) ──
  if p_pagador and n.party_id is distinct from v_f.party_id then
    for v_gc in select distinct gm.gc_cliente_id from public.conta_gc_cobro_factura cf
                  join public.conta_gc_cobro c on c.company_id = cf.company_id and c.gc_id = cf.gc_id
                  join public.conta_gc_mandato gm on gm.company_id = c.company_id and gm.gc_id = c.mandato_gc_id
                 where cf.invoice_id = p_id and gm.gc_cliente_id is not null loop
      perform public.conta_gc_enlace_confirmar(v_f.company_id, v_gc, n.party_id);
      v_gcs := array_append(v_gcs, v_gc);
    end loop;
  end if;

  -- ── El historial: en cada asiento («Modificar», K12) y en la factura ──
  for rr in select j.* from public.journal_entry j where j.id = any (v_tocados) order by j.chain_seq loop
    insert into public.conta_asiento_modificado (account_id, company_id, entry_id, numero, cabecera_antes, cabecera_despues, lineas_antes, lineas_despues, cadena_antes, quien)
    values (rr.account_id, rr.company_id, rr.id, rr.number, v_ent_antes->(rr.id::text),
            jsonb_build_object('fecha', rr.entry_date, 'concepto', rr.concept, 'notas', rr.notes, 'tercero', rr.party_id, 'documento', rr.document_ref, 'fecha_documento', rr.document_date),
            v_lin_antes->(rr.id::text), (select coalesce(jsonb_agg(to_jsonb(j2) order by j2.position), '[]') from public.journal_line j2 where j2.entry_id = rr.id),
            case when rr.chain_seq = v_min_seq then v_cadena else '[]'::jsonb end, v_quien);
  end loop;
  v_erp10 := coalesce((v_se->>'erp10')::boolean, false);
  v_diez := coalesce((v_se->>'diez')::boolean, false);
  select jsonb_build_object('factura', to_jsonb(f) - 'customer' || jsonb_build_object('cliente', f.customer), 'lineas', v_lineas_ahora, 'suplidos', v_sup_ahora)
    into v_fact_despues from public.customer_invoice f where f.id = p_id;
  perform public._conta_venta_evento(p_id, 'modificada',
    format('Modificada por %s (el mismo número %s): %s.', v_quien, v_f.number_text, rtrim(array_to_string(v_textos, ', '), '.'))
      || case when cardinality(v_tocados) > 1 then format(' Sus %s cobros siguen enlazados, en la %s.', cardinality(v_tocados) - 1, v_cta430) else '' end
      || case when cardinality(v_gcs) > 0 then ' Su pagador de GoCardless, al cliente nuevo para los meses siguientes.' else '' end
      || case when v_erp10 then ' Ya salió a ERP10: falta cambiarla allí.' when v_diez then ' Ya salió a Diez: falta cambiarla allí.' else '' end,
    jsonb_build_object('cambios', v_cambios, 'antes', v_fact_antes, 'despues', v_fact_despues, 'asiento', e.id, 'cobros', to_jsonb(v_tocados[2:]),
                       'cuenta_antes', v_cta430_antes, 'cuenta', v_cta430, 'pagador', to_jsonb(v_gcs), 'erp10', v_erp10, 'diez', v_diez,
                       'huella_antes', v_f.hash, 'huella', v_hash), v_quien);

  return jsonb_build_object(
    'texto', format('Guardada: sigue siendo la %s, con %s.', v_f.number_text, rtrim(array_to_string(v_textos, ', '), '.'))
      || case when cardinality(v_tocados) > 1 then format(' Rehecho su asiento y sus %s cobros, en la %s.', cardinality(v_tocados) - 1, v_cta430) else ' Rehecho su asiento.' end
      || case when cardinality(v_gcs) > 0 then format(' El pagador de GoCardless queda con %s para los meses siguientes.', v_nombre) else '' end
      || case when v_erp10 then ' Ya salió a ERP10: cámbiala también allí.' when v_diez then ' Ya salió a Diez: cámbiala también allí.' else '' end,
    'cambios', v_cambios, 'total', n.total, 'cuenta', v_cta430, 'cobros', cardinality(v_tocados) - 1, 'pagador', to_jsonb(v_gcs),
    'erp10', v_erp10, 'diez', v_diez, 'pdf', 'por_rehacer');
end $function$;
revoke all on function public.conta_venta_modificar_emitida(uuid, jsonb, jsonb, jsonb, boolean, text) from public, anon;
grant execute on function public.conta_venta_modificar_emitida(uuid, jsonb, jsonb, jsonb, boolean, text) to authenticated;

-- ── «Ya está cambiada» en ERP10 (o en Diez): lo apunta en su historial ───────────────────────────────────────────────────
create or replace function public.conta_venta_erp10_ya_cambiada(p_id uuid, p_quien_nombre text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare v_f public.customer_invoice; v_quien text := coalesce(nullif(btrim(p_quien_nombre), ''), public.conta_nombre_actor(), 'una persona');
begin
  select * into v_f from public.customer_invoice where id = p_id;
  if v_f.id is null or not public.belongs_to_account(v_f.account_id) then raise exception 'Esa factura no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_f.account_id) then
    raise exception 'Solo un administrador o un encargado de la cuenta lo apunta.' using errcode = '42501';
  end if;
  if not coalesce((public.conta_venta_se_puede_modificar(p_id)->>'erp10_por_cambiar')::boolean, false) then
    return jsonb_build_object('texto', 'No había nada por cambiar en ERP10.', 'nada', true);
  end if;
  perform public._conta_venta_evento(p_id, 'erp10_cambiada', format('%s dice que ya está cambiada en ERP10.', v_quien), null, v_quien);
  return jsonb_build_object('texto', 'Apuntado: ya está cambiada en ERP10.');
end $function$;
revoke all on function public.conta_venta_erp10_ya_cambiada(uuid, text) from public, anon;
grant execute on function public.conta_venta_erp10_ya_cambiada(uuid, text) to authenticated;
