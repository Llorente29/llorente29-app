-- cambia: public.conta_venta_emitir · prueba: supabase/staging/sql/20261214_num1_numero_libre_prueba.sql
-- cambia: public.conta_estimacion_emitida · prueba: supabase/staging/sql/20261214_num1_numero_libre_prueba.sql
--
-- supabase/migrations/20261214T1349_num1_numero_libre.sql
--
-- NUM1 · B (Julio, 14/12) · SUMIED NO EMITE NUNCA UN NÚMERO QUE YA EXISTE EN ERP10, para todas las empresas. El 14/12, la
-- autónoma tenía en ERP10 la 2026/1/632 y las 2026/2/8 a 2026/2/19, hechas fuera de Sumied; las emitidas de ERP10 entran en
-- Sumied («Importación empresa» o «Traer de ERP10») en conta_estimacion_emitida, y el contador de Sumied no las veía: la
-- siguiente emisión habría repetido la 632 y la 2/10. Dos cerrojos, uno a cada lado:
--
--   1. AL GUARDAR una emitida de ERP10 (conta_estimacion_emitida, la escriba quien la escriba: conta_estimacion_traer_erp10_
--      ingresos, por fichero o por la API, o lo que venga después): si su factura (NUMFAC de ERP10) encaja con el formato de una
--      serie ACTIVA de la empresa (su serie y su año), y ese número es mayor que el contador de esa serie y año, el contador
--      sube a ese número. Nunca baja. Lo hace un disparador nuevo (conta_estimacion_emitida_num1_contador) con
--      _conta_num1_subir_contador: no se toca ninguna de las funciones que traen. En el ensayo de la traída (que se deshace),
--      la subida se deshace con ella.
--   2. AL EMITIR (conta_venta_emitir, CAMBIA EN CALIENTE, la misma firma): si el número que sale ya existe en la empresa —una
--      factura de Sumied emitida o anulada (también las traídas, «20262»…), o una emitida de ERP10 en conta_estimacion_emitida—,
--      salta al siguiente libre POR ARRIBA, nunca a un hueco de atrás, y el contador queda en él. El historial de la factura lo
--      dice. Si en mil seguidos no hay ninguno libre, no emite y lo dice en pantalla (regla 8): «El número 2026/2/10 ya existe
--      (traído de ERP10)…». Parte de la versión de producción (md5 de pg_get_functiondef medido el 14/12 a las 13:40:
--      820e9f6731004a058a2a765c87c1c339; de su cuerpo, ca8293ee37d1c0e319a2c8398de4f423, igual que la de la 1700 del E8b). Solo
--      se añaden las líneas del NUM1, marcadas; lo demás, byte a byte.
--
-- Funciones nuevas (internas, sin permiso para nadie más que el dueño):
--   · _conta_num1_leer_numero(formato, serie, texto) → {año, número} si el texto es un número de esa serie con ese formato
--     (sin formato, el de siempre de Sumied: «serie-año/número»); si no, null.
--   · _conta_num1_subir_contador(empresa, factura) → cuántos contadores ha subido.
--   · _conta_num1_ocupado(empresa, serie, formato, por año, año, número, texto) → null si está libre; si no, de quién es
--     («traído de ERP10» o «ya emitido en Sumied»).
--
-- Huecos de atrás (p. ej. la 66 de la serie 1 de la autónoma): no se rellenan. En producción, conta_estimacion_emitida tiene 0
-- filas (medido el 14/12): no hay nada que recalcular al aplicar; los contadores de la autónoma los pone la 1348.
-- Está en el camino de la facturación, no en el del pedido. Vuelta atrás:
-- supabase/vuelta-atras/20261214T1349_num1_numero_libre.down.sql (emitir restaurada de su respaldo, byte a byte; fuera el
-- disparador y las tres funciones nuevas).

-- Lo que se reemplaza, guardado tal cual ANTES de tocarlo (funcion_respaldo); la vuelta atrás lo restaura de aquí.
select public._respaldar_funcion('public.conta_venta_emitir(uuid,text)', '20261214T1349_num1_numero_libre');

-- ── 1. Leer un número con el formato de una serie ──────────────────────────────────────────────────────────────────────
create or replace function public._conta_num1_leer_numero(p_formato text, p_serie text, p_texto text)
returns int[] language plpgsql immutable set search_path = public as $$
declare
  v_t text := regexp_replace(coalesce(p_texto, ''), '\s', '', 'g');
  v text; v_re text; v_orden text[] := '{}'; v_m text[]; i int; v_anio int; v_num int;
begin
  if v_t = '' or coalesce(p_serie, '') = '' or coalesce(p_formato, '') = '' then return null; end if;
  -- Las piezas, a marcas de un carácter (chr 1, 2, 3, 4), para escapar lo demás sin tocarlas.
  v := regexp_replace(p_formato, '\{número(:\d{1,2})?\}', chr(4), 'g');
  v := replace(replace(replace(v, '{año}', chr(1)), '{aa}', chr(2)), '{serie}', chr(3));
  if v ~ '[{}]' or strpos(v, chr(4)) = 0 then return null; end if;
  for i in 1 .. length(v) loop
    if substr(v, i, 1) in (chr(1), chr(2), chr(4)) then v_orden := v_orden || substr(v, i, 1); end if;
  end loop;
  v_re := regexp_replace(v, '([.^$*+?()\[\]{}|\\/-])', '\\\1', 'g');
  v_re := replace(v_re, chr(1), '(\d{4})');
  v_re := replace(v_re, chr(2), '(\d{2})');
  v_re := replace(v_re, chr(3), regexp_replace(p_serie, '([.^$*+?()\[\]{}|\\/-])', '\\\1', 'g'));
  v_re := replace(v_re, chr(4), '0*(\d{1,9})');
  v_m := regexp_match(v_t, '^' || v_re || '$', 'i');
  if v_m is null then return null; end if;
  for i in 1 .. coalesce(array_length(v_orden, 1), 0) loop
    if v_orden[i] = chr(1) then v_anio := v_m[i]::int;
    elsif v_orden[i] = chr(2) then v_anio := 2000 + v_m[i]::int;
    else v_num := v_m[i]::int; end if;
  end loop;
  if coalesce(v_num, 0) = 0 then return null; end if;
  return array[v_anio, v_num];
end $$;
comment on function public._conta_num1_leer_numero(text, text, text) is
  'NUM1 · {año, número} si el texto es un número de esa serie con ese formato («{año}/{serie}/{número}»…); si no, null. Sin año en el formato, el año va null.';
revoke all on function public._conta_num1_leer_numero(text, text, text) from public, anon, authenticated;

-- El formato con el que numera una serie: el suyo, o el de siempre de Sumied (conta_venta_emitir: «serie-año/número», o
-- «serie-número» si no vuelve a 1 cada año).
create or replace function public._conta_num1_formato(p_formato text, p_por_anio boolean)
returns text language sql immutable as $$
  select coalesce(p_formato, case when coalesce(p_por_anio, true) then '{serie}-{año}/{número}' else '{serie}-{número}' end)
$$;
revoke all on function public._conta_num1_formato(text, boolean) from public, anon, authenticated;

-- ── 2. Al guardar una emitida de ERP10: el contador sube, nunca baja ──────────────────────────────────────────────────────
create or replace function public._conta_num1_subir_contador(p_company uuid, p_factura text)
returns int language plpgsql security definer set search_path = public as $$
declare s record; v int[]; v_fy int; v_cuenta uuid; n int := 0;
begin
  if p_company is null or coalesce(btrim(p_factura), '') = '' then return 0; end if;
  select account_id into v_cuenta from public.company where id = p_company;
  for s in select code, formato, coalesce(reset_yearly, true) as por_anio, coalesce(starts_at, 1) as empieza
             from public.invoice_series where company_id = p_company and is_active order by code loop
    v := public._conta_num1_leer_numero(public._conta_num1_formato(s.formato, s.por_anio), s.code, p_factura);
    continue when v is null;
    if s.por_anio and v[1] is null then continue; end if;
    v_fy := case when s.por_anio then v[1] else 0 end;
    insert into public.customer_invoice_counter as c (company_id, account_id, series_code, fiscal_year, last_number)
    values (p_company, v_cuenta, s.code, v_fy, greatest(v[2], s.empieza - 1))
    on conflict (company_id, series_code, fiscal_year) do update set last_number = excluded.last_number
     where c.last_number < v[2];
    if found then n := n + 1; end if;
  end loop;
  return n;
end $$;
comment on function public._conta_num1_subir_contador(uuid, text) is
  'NUM1 · Una factura de ERP10 que encaja con una serie activa de la empresa (su serie y su año) sube el contador de esa serie y año a su número, si es mayor. Nunca lo baja. Devuelve cuántos ha subido.';
revoke all on function public._conta_num1_subir_contador(uuid, text) from public, anon, authenticated;

create or replace function public.tg_conta_num1_emitida_contador()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public._conta_num1_subir_contador(new.company_id, new.factura);
  return null;
end $$;
comment on function public.tg_conta_num1_emitida_contador() is
  'NUM1 · Disparador: una emitida traída de ERP10 (conta_estimacion_emitida) sube el contador de su serie y año si su número es mayor.';
revoke all on function public.tg_conta_num1_emitida_contador() from public, anon, authenticated;

drop trigger if exists conta_estimacion_emitida_num1_contador on public.conta_estimacion_emitida;
create trigger conta_estimacion_emitida_num1_contador after insert or update of factura, company_id on public.conta_estimacion_emitida
  for each row execute function public.tg_conta_num1_emitida_contador();

-- ── 3. Al emitir: ¿ese número ya existe en la empresa? ────────────────────────────────────────────────────────────────
create or replace function public._conta_num1_ocupado(p_company uuid, p_serie text, p_formato text, p_por_anio boolean, p_anio int, p_num int, p_texto text)
returns text language plpgsql stable security definer set search_path = public as $$
declare v_origen text; v_fmt text := public._conta_num1_formato(p_formato, p_por_anio);
begin
  select ci.origin into v_origen from public.customer_invoice ci
   where ci.company_id = p_company and ci.status <> 'borrador' and btrim(ci.number_text) = btrim(p_texto)
   order by (ci.origin = 'traida') desc limit 1;
  if found then
    return case when v_origen = 'traida' then 'traído de ERP10' else 'ya emitido en Sumied' end;
  end if;
  if exists (select 1 from public.conta_estimacion_emitida e
              where e.company_id = p_company and e.factura is not null
                and (public._conta_num1_leer_numero(v_fmt, p_serie, e.factura))[2] = p_num
                and (not coalesce(p_por_anio, true) or (public._conta_num1_leer_numero(v_fmt, p_serie, e.factura))[1] = p_anio)) then
    return 'traído de ERP10';
  end if;
  return null;
end $$;
comment on function public._conta_num1_ocupado(uuid, text, text, boolean, int, int, text) is
  'NUM1 · null si el número está libre en la empresa; si no, de quién es: «traído de ERP10» (una traída en customer_invoice o una emitida de ERP10 en conta_estimacion_emitida) o «ya emitido en Sumied».';
revoke all on function public._conta_num1_ocupado(uuid, text, text, boolean, int, int, text) from public, anon, authenticated;

-- ── 4. Emitir, con el cerrojo del NUM1 (la misma firma; la de producción con las líneas del NUM1) ────────────────────────
create or replace function public.conta_venta_emitir(p_id uuid, p_quien_nombre text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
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
  -- F27 · Una rectificativa de QBO, en su serie 2: con ERP10 leído hace menos de 30 minutos, el mayor de ERP10 y de Sumied, más uno.
  if v_f.doc_type = 'rectificativa' and v_serie = public._conta_qbo_serie_rectificativas(v_f.company_id) then
    v_num := public._conta_qbo_numerar_leido(v_f.company_id, v_serie, v_anio);
  else
  insert into public.customer_invoice_counter (company_id, account_id, series_code, fiscal_year, last_number)
  values (v_f.company_id, v_f.account_id, v_serie, case when v_por_anio then v_anio else 0 end, v_empieza)
  on conflict (company_id, series_code, fiscal_year) do update set last_number = public.customer_invoice_counter.last_number + 1
  returning last_number into v_num;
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
