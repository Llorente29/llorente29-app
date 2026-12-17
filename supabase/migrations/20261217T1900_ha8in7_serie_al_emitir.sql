-- cambia: public.conta_venta_emitir · prueba: supabase/staging/sql/20261217_ha8in7_serie_al_emitir_prueba.sql
--
-- supabase/migrations/20261217T1900_ha8in7_serie_al_emitir.sql
--
-- ha8in7 (Julio, 17/12) · Elegir la serie al emitir una factura nueva (Facturación › Nueva factura), con la numeración correcta de
-- cada serie y sin pisarse con «Facturar el mes». Caso que lo pide: la factura de DRX de QBO (serie 3), que solo podía salir por
-- «Facturar el mes» o por ERP10. Julio: nada de parches ni de huecos para cuando no se use ERP10.
-- Medido en producción en solo lectura el 17/12 a las 20:00 (Madrid): QBO (58e574ec…) tiene las series 1–5 y S, todas con el
-- formato de QBO y sin serie por defecto; contador de la 3 en 144 (135–144 del 30/11), ERP10 leído en la 134; la autónoma
-- (dc43e21d…), series 1–3. Ninguna factura emitida por conta_venta_emitir (fuera de los cierres del día) lleva fecha anterior a
-- la de un número menor de su serie: 0 de 366 (la pieza c de abajo no frena nada de lo hecho).
--
--   1. AÑADE conta_venta_series_para_emitir(empresa, año): las series que se pueden elegir (las activas de facturas y de
--      simplificadas de Numeración, de cada despacho; nada fijo), con el número que saldría, la última emitida y su fecha, si es
--      la de las rectificativas y si se relee ERP10 antes de emitir (la numeración de QBO de una empresa que factura con Sumied).
--   2. CAMBIA conta_venta_emitir (la misma firma; parte de la de producción, la del NUM1 20261214T1349, prosrc medido igual
--      trozo a trozo el 17/12), tres piezas marcadas «ha8in7»:
--        a. En una serie con la numeración de QBO de una empresa que factura con Sumied, el mismo cerrojo de la serie que
--           «Facturar el mes» (_conta_qbo_numeracion_ok) y las rectificativas (_conta_qbo_numerar_leido).
--        b. Si ERP10 va por delante del contador (_conta_qbo_ultimo_cegid: lo leído por la API y lo traído), sigue detrás de lo
--           de ERP10, nunca repite. «Facturar el mes» ya no emite en ese caso (cegid_por_delante): allí no cambia nada.
--        c. La fecha, en el orden de la serie: no se emite con fecha anterior a la de un número menor de la misma serie y año
--           (lo emitido aquí y lo traído de ERP10, «AAAAS»). La resumen de un cierre del día, no (va por su cierre).
--      La usan Nueva factura, «Facturar el mes», la factura al cobrar (C5), las simplificadas y DL1: a todas les da lo mismo
--      salvo que ahora no pueden repetir un número de ERP10 ni romper el orden de fechas de su serie.
-- Nada en el camino del pedido (en el de la facturación). No cambia filas al aplicarse. Vuelta atrás:
-- supabase/vuelta-atras/20261217T1900_ha8in7_serie_al_emitir.down.sql (la 1 fuera; la 2, de su respaldo byte a byte).

-- Lo que se reemplaza, guardado tal cual ANTES de tocarlo (funcion_respaldo); la vuelta atrás lo restaura de aquí.
select public._respaldar_funcion('public.conta_venta_emitir(uuid,text)', '20261217T1900_ha8in7_serie_al_emitir');

create or replace function public.conta_venta_emitir(p_id uuid, p_quien_nombre text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  -- ha8in7 · La serie elegida al emitir: la numeración de QBO con su cerrojo y ERP10 por delante; la fecha, en el orden de la serie.
  v_qbo boolean := false; v_erp10 int; v_prev_texto text; v_prev_fecha date;
  v_f public.customer_invoice; v_orig public.customer_invoice; v_c jsonb; v_anio int; v_num int; v_texto text; v_serie text; v_digitos int := 4;
  v_empieza int; v_por_anio boolean; v_cta430 text; v_r jsonb; v_lineas jsonb := '[]'::jsonb; v_x jsonb; v_cta text; v_cta477 text; v_cta473 text; v_entry uuid; v_val jsonb;
  v_nombre text; v_signo numeric; v_prev text; v_hash text; v_emisor text; v_quien text := coalesce(p_quien_nombre, public.conta_nombre_actor());
  v_tipo_libro text; v_nif text; v_esta jsonb; v_cierre boolean; v_formato text;
  v_falta text; v_trato text;
  v_sup numeric := 0; v_s record;
  v_simpl boolean := false;
  v_ocupado text; v_primero text; v_ocupado_primero text; v_saltos int := 0;
begin
  select * into v_f from public.customer_invoice where id = p_id for update;
  if v_f.id is null or not public.belongs_to_account(v_f.account_id) then raise exception 'Esa factura no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_f.account_id) then
    raise exception 'Solo un administrador o un encargado de la cuenta emite facturas.' using errcode = '42501';
  end if;
  if v_f.status <> 'borrador' then raise exception 'La factura % ya está emitida.', v_f.number_text using errcode = '23514'; end if;
  -- V01 entrega 2: una factura resumen de un cierre no lleva cliente; se emite
  -- al validar su cierre, y aquí solo llega su rectificativa.
  v_cierre := v_f.origin = 'cierre_dia';
  if v_cierre and v_f.doc_type <> 'rectificativa' then
    raise exception 'Una factura resumen se emite al validar su cierre, en Ventas › Cierres del día.' using errcode = '23514';
  end if;
  -- R23n · Una factura simplificada (F2): la de una serie de simplificadas de la empresa (invoice_series.doc_type
  -- 'simplified'), que no sea la de un cierre del día. Sin destinatario: no pide NIF (RD 1619/2012, art. 7). Lleva su
  -- cliente de Contactos solo para su 430 (en QBO, «Clientes varios»).
  v_simpl := not v_cierre and v_f.doc_type = 'factura'
             and exists (select 1 from public.invoice_series s where s.company_id = v_f.company_id and s.code = v_f.series_code and s.is_active and s.doc_type = 'simplified');
  v_nombre := v_f.customer->>'nombre';
  v_nif := v_f.customer->>'nif';
  if not v_cierre then
    if v_f.party_id is null then raise exception 'Falta el cliente: elige uno de Contactos o dalo de alta.' using errcode = '23514'; end if;
    if coalesce(btrim(v_nif), '') = '' and not v_simpl then
      raise exception 'Falta el NIF de %: una factura lo lleva. Ponlo en su ficha de Contactos.', coalesce(v_nombre, 'el cliente') using errcode = '23514';
    end if;
  end if;

  if v_f.doc_type = 'rectificativa' then
    select * into v_orig from public.customer_invoice where id = v_f.corrects_id;
    if v_orig.status <> 'emitida' then raise exception 'La factura que se corrige (%) no está emitida o ya está anulada.', v_orig.number_text using errcode = '23514'; end if;
    if coalesce(btrim(v_f.correction_reason), '') = '' then raise exception 'Falta el motivo de la corrección: va en la factura.' using errcode = '23514'; end if;
    v_c := public._conta_venta_diferencia(p_id);
    if v_f.correction_kind = 'importes' and (v_c->>'total')::numeric = 0 and (v_c->>'base')::numeric = 0 then
      raise exception 'Las líneas son iguales que las de %: no hay nada que corregir.', v_orig.number_text using errcode = '23514';
    end if;
  else
    if not exists (select 1 from public.customer_invoice_line where invoice_id = p_id) then raise exception 'La factura no tiene líneas.' using errcode = '23514'; end if;
    v_c := public._conta_venta_cifras(p_id);
    if (v_c->>'total')::numeric <= 0 then raise exception 'El total de la factura es %: una factura va en positivo (para restar, «Corregir» la que toca).', v_c->>'total' using errcode = '23514'; end if;
    -- R23n · Una simplificada no pasa de 3.000 € (art. 4.1 del RD 1619/2012, el tope más alto).
    if v_simpl and (v_c->>'total')::numeric > 3000 then
      raise exception 'Una factura simplificada no pasa de 3.000 €: esta es de % €. Hazla con su cliente.', v_c->>'total' using errcode = '23514';
    end if;
  end if;
  -- R23d · Los suplidos de la factura (customer_invoice_suplido): sin IVA y fuera de la base; suman al total y a la 430, y
  -- cada uno va al haber de su 521. No pasan por el libro de IVA. Una rectificativa aún no los lleva.
  select coalesce(sum(amount), 0) into v_sup from public.customer_invoice_suplido where invoice_id = p_id;
  if v_sup <> 0 then
    if v_f.doc_type = 'rectificativa' then raise exception 'Una rectificativa aún no lleva suplidos.' using errcode = '23514'; end if;
    v_c := jsonb_set(v_c, '{total}', to_jsonb((v_c->>'total')::numeric + v_sup));
  end if;

  -- V03 E2 · Una línea sin IVA necesita su porqué, con Verifactu encendido o
  -- no: la ley pide en la factura la causa de la exención o de la no sujeción
  -- (RD 1619/2012, art. 6.1.j), y el libro y el 303 la necesitan. La regla y
  -- sus frases son las de la comprobación de Verifactu (tablero 27). Antes del
  -- número: si falta, la factura sigue en borrador y no gasta ninguno. La
  -- rectificativa hereda el porqué de la que corrige.
  if v_f.doc_type = 'rectificativa' and not exists (select 1 from public.verifactu_operacion where invoice_id = p_id) then
    insert into public.verifactu_operacion (invoice_id, account_id, company_id, calificacion, exenta, clave_regimen, updated_by_name)
    select p_id, o.account_id, o.company_id, o.calificacion, o.exenta, o.clave_regimen, v_quien
      from public.verifactu_operacion o where o.invoice_id = v_f.corrects_id and o.account_id = v_f.account_id;
  end if;
  select x->>'frase' into v_falta from jsonb_array_elements(public._verifactu_desglose(p_id)->'faltas') x
   where x->>'campo' = 'tipo_venta' limit 1;
  if v_falta is not null then
    raise exception '%', v_falta using errcode = '23514', hint = 'tipo_venta';
  end if;

  -- El número: su serie (la de la empresa en Numeración, si la tiene: sus
  -- cifras, por dónde empieza y si vuelve a 1 cada año; si no, 4 cifras, desde
  -- el 1 y por año) y el año de la fecha.
  v_serie := v_f.series_code;
  select digits, starts_at, reset_yearly, formato into v_digitos, v_empieza, v_por_anio, v_formato
    from public.invoice_series where company_id = v_f.company_id and code = v_serie and is_active;
  v_digitos := coalesce(v_digitos, 4); v_empieza := coalesce(v_empieza, 1); v_por_anio := coalesce(v_por_anio, true);
  v_anio := extract(year from v_f.issue_date)::int;
  -- ha8in7 (17/12) · Una serie con la numeración de QBO («{año}/{serie}/{número}») de una empresa que factura con Sumied, la
  -- elija quien la elija (Nueva factura, «Facturar el mes», la factura al cobrar): el mismo cerrojo que _conta_qbo_numeracion_ok
  -- y _conta_qbo_numerar_leido. Dos emisiones de la misma serie y año se esperan; dentro de «Facturar el mes» ya lo tiene.
  v_qbo := not v_cierre and v_formato = '{año}/{serie}/{número}'
           and exists (select 1 from public.conta_gestoria_ajustes a where a.company_id = v_f.company_id and a.factura_sumied_desde is not null);
  if v_qbo then
    perform pg_advisory_xact_lock(hashtextextended('conta_qbo_numerar:' || v_f.company_id::text || ':' || v_serie || ':' || v_anio, 0));
  end if;
  -- F27 · Una rectificativa de QBO, en su serie 2: con ERP10 leído hace menos de 30 minutos, el mayor de ERP10 y de Sumied, más uno.
  if v_f.doc_type = 'rectificativa' and v_serie = public._conta_qbo_serie_rectificativas(v_f.company_id) then
    v_num := public._conta_qbo_numerar_leido(v_f.company_id, v_serie, v_anio);
  else
  insert into public.customer_invoice_counter (company_id, account_id, series_code, fiscal_year, last_number)
  values (v_f.company_id, v_f.account_id, v_serie, case when v_por_anio then v_anio else 0 end, v_empieza)
  on conflict (company_id, series_code, fiscal_year) do update set last_number = public.customer_invoice_counter.last_number + 1
  returning last_number into v_num;
  -- ha8in7 · ERP10 por delante del contador (leído por la API o traído a Sumied: _conta_qbo_ultimo_cegid): sigue detrás de lo de
  -- ERP10 y el contador queda ahí. «Facturar el mes» ya no emite en ese caso (cegid_por_delante), así que allí no cambia nada.
  if v_qbo then
    v_erp10 := coalesce(public._conta_qbo_ultimo_cegid(v_f.company_id, v_anio, v_serie), 0);
    if v_erp10 >= v_num then
      v_num := v_erp10 + 1;
      update public.customer_invoice_counter set last_number = greatest(last_number, v_num)
       where company_id = v_f.company_id and series_code = v_serie and fiscal_year = case when v_por_anio then v_anio else 0 end;
    end if;
  end if;
  end if;
  v_texto := v_serie || '-' || case when v_por_anio then v_anio || '/' else '' end || lpad(v_num::text, v_digitos, '0');
  -- G05 (1007): la serie con su formato, el de la gestoría («{año}/{serie}/{número}» en QBO: 2026/1/141).
  if v_formato is not null then v_texto := public._conta_numero_con_formato(v_formato, v_anio, v_serie, v_num); end if;
  -- NUM1 (14/12) · Nunca un número repetido: si el que sale ya existe en la empresa (una factura emitida o anulada de Sumied, o
  -- una emitida traída de ERP10: conta_estimacion_emitida), salta al siguiente libre POR ARRIBA (nunca a un hueco de atrás) y el
  -- contador queda en él. Si en mil seguidos no hay uno libre, no emite y lo dice (regla 8): la factura sigue en borrador.
  v_ocupado := public._conta_num1_ocupado(v_f.company_id, v_serie, v_formato, v_por_anio, v_anio, v_num, v_texto);
  if v_ocupado is not null then
    v_primero := v_texto; v_ocupado_primero := v_ocupado;
    while v_ocupado is not null loop
      v_saltos := v_saltos + 1;
      if v_saltos > 1000 then
        raise exception 'El número % ya existe (%), y los mil siguientes también. Sumied no emite un número repetido: revisa por dónde va la serie % en «Numeración de facturas».',
          v_primero, v_ocupado_primero, v_serie using errcode = '23514', hint = 'numero_repetido';
      end if;
      v_num := v_num + 1;
      v_texto := v_serie || '-' || case when v_por_anio then v_anio || '/' else '' end || lpad(v_num::text, v_digitos, '0');
      if v_formato is not null then v_texto := public._conta_numero_con_formato(v_formato, v_anio, v_serie, v_num); end if;
      v_ocupado := public._conta_num1_ocupado(v_f.company_id, v_serie, v_formato, v_por_anio, v_anio, v_num, v_texto);
    end loop;
    update public.customer_invoice_counter set last_number = greatest(last_number, v_num)
     where company_id = v_f.company_id and series_code = v_serie and fiscal_year = case when v_por_anio then v_anio else 0 end;
  end if;
  -- ha8in7 (17/12) · Los números de una serie van en el orden de sus fechas (RD 1619/2012, art. 6.1.a: correlativa): la factura no
  -- lleva fecha anterior a la de su anterior en la serie (la emitida aquí o la traída de ERP10, «AAAAS»). Antes de nada más: si no,
  -- no se emite, la factura sigue en borrador y el contador vuelve atrás con la transacción. La resumen de un cierre, no.
  if not v_cierre then
    select ci.number_text, ci.issue_date into v_prev_texto, v_prev_fecha
      from public.customer_invoice ci
     where ci.company_id = v_f.company_id and ci.id <> p_id and ci.status <> 'borrador' and ci.number < v_num
       and ci.series_code in (v_serie, v_anio::text || v_serie) and (not v_por_anio or ci.fiscal_year = v_anio)
     order by ci.issue_date desc, ci.number desc limit 1;
    if v_prev_fecha is not null and v_f.issue_date < v_prev_fecha then
      raise exception 'No se emite: la % es del % y esta iba a ser la % con fecha %. En una serie los números van en el orden de sus fechas: ponle el % o una fecha posterior.',
        v_prev_texto, to_char(v_prev_fecha, 'DD/MM/YYYY'), v_texto, to_char(v_f.issue_date, 'DD/MM/YYYY'), to_char(v_prev_fecha, 'DD/MM/YYYY')
        using errcode = '23514', hint = 'fecha_anterior';
    end if;
  end if;

  -- La 430 del cliente: la suya, o una nueva de la 4300 con su nombre. La de
  -- una factura resumen, la del canal: la que cobra en el asiento de su cierre.
  if v_cierre then
    select a.code into v_cta430 from public.journal_line l join public.company_account a on a.id = l.company_account_id
     where l.entry_id = v_orig.entry_id and a.code like '43%' and l.debit > 0 order by l.debit desc, l.position limit 1;
    if v_cta430 is null then raise exception 'No encuentro la 430 del canal en el asiento de la %.', v_orig.number_text using errcode = '23514'; end if;
  end if;
  if v_cta430 is null then
  select a.code into v_cta430 from public.company_account_link k join public.company_account a on a.id = k.company_account_id
   where k.company_id = v_f.company_id and k.entity = 'customer' and k.entity_id = v_f.party_id::text and k.role = 'principal' limit 1;
  if v_cta430 is null then
    v_r := public.company_account_add(v_f.company_id, '4300', 'Clientes · ' || coalesce(v_nombre, 'cliente'), null, 'customer', v_f.party_id::text, v_quien, 'manual');
    v_cta430 := v_r->>'code';
  end if;
  end if;

  -- E8 · Los apuntes, con la misma pieza que «Modificar» (_conta_venta_apuntes): los de siempre, sacados tal cual.
  v_lineas := public._conta_venta_apuntes(p_id, v_texto, v_cta430, v_c, v_quien);
  if jsonb_array_length(v_lineas) > 0 then
    v_r := public._journal_entry_proponer(v_f.company_id,
      jsonb_build_object('series', 1, 'fecha', v_f.issue_date, 'source_type', 'customer_invoice', 'source_id', p_id,
        'concepto', case when v_simpl then 'Factura simplificada ' || v_texto else 'Factura ' || v_texto || ' · ' || coalesce(v_nombre, '') end, 'party_id', v_f.party_id, 'documento', v_texto, 'fecha_documento', v_f.issue_date,
        'confianza', 'seguro', 'porque', 'Factura de venta emitida en Sumied.'),
      v_lineas, null, v_quien, auth.uid());
    v_entry := (v_r->>'id')::uuid;
    v_val := public.journal_entry_validar(v_entry, v_quien);
    -- Lo que el libro no sabe de una factura de venta: el tipo, la que corrige,
    -- el recargo y la retención (la primera anotación lleva la retención entera).
    -- La rectificativa de una resumen (simplificadas) es R5.
    -- R23n · La simplificada es F2, sin destinatario en el libro.
    v_tipo_libro := case when v_f.doc_type = 'rectificativa' then case when v_cierre then 'R5' else 'R4' end when v_simpl then 'F2' else 'F1' end;
    update public.vat_book_entry v set invoice_type = v_tipo_libro,
           corrects_ref = case when v_f.doc_type = 'rectificativa' then v_orig.number_text end,
           counterpart_name = case when v_simpl then null else coalesce(v_nombre, v.counterpart_name) end,
           counterpart_tax_id = case when v_simpl then null else v.counterpart_tax_id end,
           counterpart_id_type = case when v_simpl then null else v.counterpart_id_type end,
           counterpart_country = case when v_simpl then null else v.counterpart_country end,
           surcharge_amount = (select nullif((t->>'rec')::numeric, 0) from jsonb_array_elements(v_c->'tipos') t
                                where t->>'tipo_id' = (select jl.tax_rate_id::text from public.journal_line jl where jl.id = v.line_id)),
           updated_at = now()
     where v.entry_id = v_entry;
    if (v_c->>'retencion')::numeric <> 0 then
      update public.vat_book_entry set withholding_rate = (v_c->>'retencion_pct')::numeric, withholding_amount = (v_c->>'retencion')::numeric
       where id = (select id from public.vat_book_entry where entry_id = v_entry order by created_at, id limit 1);
    end if;
  end if;

  -- La huella encadenada con la emitida anterior de la empresa (para Verifactu).
  select hash into v_prev from public.customer_invoice where company_id = v_f.company_id and status <> 'borrador' and hash is not null order by issued_at desc, id desc limit 1;
  select tax_id into v_emisor from public.company where id = v_f.company_id;
  v_hash := encode(sha256(convert_to(concat_ws('|', v_emisor, v_texto, v_f.issue_date::text, (v_c->>'total')::numeric::text, coalesce(v_prev, '')), 'UTF8')), 'hex');

  update public.customer_invoice set status = 'emitida', fiscal_year = v_anio, number = v_num, number_text = v_texto,
         base = (v_c->>'base')::numeric, tax = (v_c->>'iva')::numeric, surcharge_amount = (v_c->>'recargo')::numeric,
         withholding_amount = (v_c->>'retencion')::numeric, total = (v_c->>'total')::numeric, suplidos = nullif(v_sup, 0),
         due_date = coalesce(v_f.due_date, v_f.issue_date), entry_id = v_entry, prev_hash = v_prev, hash = v_hash,
         issued_at = now(), issued_by_name = v_quien
   where id = p_id;

  perform public._conta_venta_evento(p_id, 'emitida',
    'Emitida con el nº ' || v_texto || coalesce(' y su asiento nº ' || (v_val->>'numero'), ' (sin asiento: no cambia importes)') || '.'
      || case when v_primero is not null then ' La ' || v_primero || ' ya existía (' || v_ocupado_primero || '): se saltó al siguiente libre.' else '' end,
    jsonb_build_object('asiento', v_entry, 'numero_asiento', v_val->'numero'), v_quien);
  if v_f.doc_type = 'rectificativa' then
    perform public._conta_venta_evento(v_f.corrects_id, 'corregida',
      'Corregida con la ' || v_texto || ' (' || case v_f.correction_kind when 'anular' then 'anulada entera' when 'datos' then 'datos del cliente' else 'importes o líneas' end || '): ' || v_f.correction_reason || '.',
      jsonb_build_object('rectificativa', p_id), v_quien);
    if v_f.correction_kind = 'anular' then
      update public.customer_invoice set status = 'anulada' where id = v_f.corrects_id;
    end if;
  end if;

  select jsonb_build_object('id', p_id, 'numero', v_texto, 'total', (v_c->>'total')::numeric, 'asiento', v_entry, 'numero_asiento', v_val->'numero') into v_esta;
  return v_esta;
end $function$;
-- Los permisos de conta_venta_emitir no cambian: create or replace los conserva.

-- 1 · Las series que se pueden elegir al emitir, con el número que saldría (una vista: el número lo da conta_venta_emitir).
create function public.conta_venta_series_para_emitir(p_company uuid, p_anio int)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v_cuenta uuid; v_sumied boolean; v_rect text; v_r jsonb := '[]'::jsonb;
  s record; v_qbo boolean; v_ej int; v_cont int; v_max int; v_erp10 int; v_sig int; v_texto text; v_ult_texto text; v_ult_fecha date;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if p_anio is null or p_anio < 2000 or p_anio > 2100 then raise exception 'El año va con cuatro cifras.' using errcode = '22023'; end if;
  v_sumied := exists (select 1 from public.conta_gestoria_ajustes a where a.company_id = p_company and a.factura_sumied_desde is not null);
  v_rect := public._conta_qbo_serie_rectificativas(p_company);
  for s in
    select i.code, i.name, i.doc_type, i.digits, i.starts_at, coalesce(i.reset_yearly, true) por_anio, i.formato, i.is_default
      from public.invoice_series i
     where i.company_id = p_company and i.is_active and i.doc_type in ('invoice', 'simplified')
     order by i.is_default desc, i.doc_type, i.code
  loop
    v_qbo := v_sumied and s.formato = '{año}/{serie}/{número}';
    v_ej := case when s.por_anio then p_anio else 0 end;
    select c.last_number into v_cont from public.customer_invoice_counter c
     where c.company_id = p_company and c.series_code = s.code and c.fiscal_year = v_ej;
    select max(ci.number) into v_max from public.customer_invoice ci
     where ci.company_id = p_company and ci.status <> 'borrador' and ci.series_code in (s.code, p_anio::text || s.code)
       and (not s.por_anio or ci.fiscal_year = p_anio);
    v_erp10 := case when v_qbo then coalesce(public._conta_qbo_ultimo_cegid(p_company, p_anio, s.code), 0) else 0 end;
    -- Como conta_venta_emitir: el contador más uno (sin contador, por donde empieza la serie), nunca uno que ya exista ni
    -- detrás de ERP10.
    v_sig := greatest(coalesce(v_cont + 1, coalesce(s.starts_at, 1)), coalesce(v_max, 0) + 1, v_erp10 + 1);
    v_texto := case when s.formato is not null then public._conta_numero_con_formato(s.formato, p_anio, s.code, v_sig)
      else s.code || '-' || case when s.por_anio then p_anio || '/' else '' end || lpad(v_sig::text, coalesce(s.digits, 4), '0') end;
    v_ult_texto := null; v_ult_fecha := null;
    select ci.number_text, ci.issue_date into v_ult_texto, v_ult_fecha from public.customer_invoice ci
     where ci.company_id = p_company and ci.status <> 'borrador' and ci.series_code in (s.code, p_anio::text || s.code)
       and (not s.por_anio or ci.fiscal_year = p_anio) and ci.number is not null
     order by ci.issue_date desc, ci.number desc limit 1;
    v_r := v_r || jsonb_build_object('serie', s.code, 'nombre', s.name, 'tipo', s.doc_type, 'por_defecto', coalesce(s.is_default, false),
      'rectificativas', s.code = v_rect, 'leer_erp10', v_qbo, 'siguiente', v_sig, 'siguiente_texto', v_texto,
      'ultima', v_ult_texto, 'ultima_fecha', v_ult_fecha);
  end loop;
  return v_r;
end $$;
revoke all on function public.conta_venta_series_para_emitir(uuid, int) from public, anon;
grant execute on function public.conta_venta_series_para_emitir(uuid, int) to authenticated;
