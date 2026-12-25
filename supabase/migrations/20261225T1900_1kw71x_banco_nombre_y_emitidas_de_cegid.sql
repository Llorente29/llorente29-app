-- supabase/migrations/20261225T1900_1kw71x_banco_nombre_y_emitidas_de_cegid.sql
--
-- BAN4 · Revisar el banco de un autónomo en estimación: dos fallos vistos al conciliar octubre de 2026.
--   1 · La pasada casaba sola un movimiento con la única factura de su mismo importe, fuera de quien fuera: un recibo de un colegio, con la del teléfono. Ahora
--       el banco tiene que nombrar además al proveedor (una palabra suya) o al cliente (tres, o las que tenga). Si no lo nombra, no se casa sola: la pantalla la
--       sigue proponiendo y decide una persona. Y en los cobros, «la única» se cuenta también con las facturas que vinieron de Cegid.
--   2 · «Buscar la factura» de un abono solo admitía las emitidas en Sumied, y no las del libro que vinieron de Cegid. Ahora valen las dos.
-- Misma firma y mismos permisos. Ninguna fila.
-- cambia: public.conta_banco_est_pasada · prueba: supabase/staging/sql/20261225_1kw71x_banco_octubre_prueba.sql
-- cambia: public.conta_banco_est_procesar · prueba: supabase/staging/sql/20261225_1kw71x_banco_octubre_prueba.sql
-- Se puede pasar dos veces. Vuelta atrás: supabase/vuelta-atras/20261225T1900_1kw71x_banco_nombre_y_emitidas_de_cegid.down.sql

select public._respaldar_funcion('public.conta_banco_est_pasada(uuid,date,date)', '20261225T1900_1kw71x');
select public._respaldar_funcion('public.conta_banco_est_procesar(uuid,jsonb,jsonb,text)', '20261225T1900_1kw71x');

create or replace function public._conta_banco_est_nombra(p_concepto text, p_nombre text, p_minimo integer)
returns boolean language sql immutable set search_path = public as $$
  -- Las palabras del nombre que dicen quién es (cuatro letras o más, sin las que valen para cualquiera) y las que salen en el concepto del banco.
  with n as (
    select distinct w from unnest(public._conta_palabras_nombre(p_nombre)) w
     where length(w) >= 4 and w not in ('SOCIEDAD', 'LIMITADA', 'ANONIMA', 'UNIPERSONAL', 'ESPANA', 'SERVICIOS', 'SERVICIO', 'GRUPO', 'GESTION', 'EMPRESA', 'COMPANIA', 'BANCO', 'PAGO', 'RECIBO',
                                       'TRANSFERENCIA', 'TRANSFER', 'INMEDIATA', 'BIZUM', 'COMERCIAL', 'COMERCIALIZADORA', 'GENERAL', 'FACTURA', 'CUOTA', 'MENSUAL',
                                       'MADRID', 'BARCELONA', 'SEGUROS', 'ENERGIA', 'ELECTRICIDAD', 'COLEGIO', 'OFICIAL', 'CENTRO', 'ASOCIACION', 'COMUNIDAD', 'TIENDA', 'RESTAURANTE', 'FARMACIA')),
  c as (select public._conta_palabras_nombre(p_concepto) palabras)
  select count(*) > 0 and count(*) filter (where n.w = any(c.palabras)) >= least(p_minimo, count(*)) from n, c
$$;
comment on function public._conta_banco_est_nombra(text, text, integer) is
  'BAN4: el concepto del banco nombra a esa persona o empresa (al menos p_minimo palabras suyas, o todas si tiene menos). Para casar solo lo seguro.';
revoke all on function public._conta_banco_est_nombra(text, text, integer) from public, anon, authenticated;
grant execute on function public._conta_banco_est_nombra(text, text, integer) to service_role;

CREATE OR REPLACE FUNCTION public.conta_banco_est_pasada(p_company uuid, p_desde date, p_hasta date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  v_quien text := coalesce(public.conta_nombre_actor(), 'Sumied');
  m public.bank_movement;
  r public.conta_banco_regla_est;
  v_rev public.conta_banco_revision;
  v_otro uuid;
  v_ids uuid[];
  v_doc text;
  v_txt text;
  n_regla int := 0; n_fuera int := 0; n_propone int := 0; n_casados int := 0; n_llegadas int := 0;
begin
  if p_desde is null or p_hasta is null or p_desde > p_hasta then raise exception 'El periodo no vale.' using errcode = '22023'; end if;

  -- 1 · Las facturas pedidas que han llegado.
  for v_rev in select v.* from public.conta_banco_revision v join public.bank_movement b on b.id = v.movement_id
                where v.company_id = p_company and v.estado = 'pedida' and b.amount < 0 loop
    select * into m from public.bank_movement where id = v_rev.movement_id;
    select array_agg(s.id order by s.invoice_date desc) into v_ids from public.supplier_invoice s
     where s.company_id = p_company and s.account_id = v_account and s.discarded_at is null and s.status not in ('anulada', 'descartada', 'borrador')
       and coalesce(s.doc_kind, '') <> 'credit_note' and abs(s.grand_total - abs(m.amount)) < 0.005
       and s.invoice_date between m.op_date - 90 and m.op_date + 30
       -- BAN4: la que ya está en el libro se casa sola solo si el banco nombra a su proveedor. La que no está, queda «Por aprobar»: la mira una persona.
       and (not exists (select 1 from public.conta_estimacion_grupo g where g.documento = 'recibida' and g.documento_id = s.id)
            or public._conta_banco_est_nombra(concat_ws(' ', m.bank_concept, m.clean_concept),
                 concat_ws(' ', s.issuer_name, (select f.name from public.supplier f where f.id = s.supplier_id and f.account_id = s.account_id)), 1))
       and not exists (select 1 from public.conta_banco_revision x where x.company_id = p_company and x.documento = 'recibida' and x.documento_ids @> array[s.id]
                         and x.estado in ('aprobado', 'casado', 'por_aprobar'));
    if cardinality(v_ids) = 1 then
      select format('%s n.º %s', coalesce(issuer_name, 'proveedor'), coalesce(invoice_number, code, 'sin número')) into v_txt from public.supplier_invoice where id = v_ids[1];
      if exists (select 1 from public.conta_estimacion_grupo g where g.documento = 'recibida' and g.documento_id = v_ids[1]) then
        update public.conta_estimacion_grupo set cobro_fecha = m.op_date, cobro_medio = 'Cargo en cuenta', cobro_importe = abs(m.amount),
               cobro_datos = left(public._conta_banco_est_cuenta(m.treasury_account_id) || ' · ' || m.bank_concept, 200)
         where documento = 'recibida' and documento_id = v_ids[1] and cobro_fecha is null;
        update public.conta_banco_revision set estado = 'casado', salida = 'factura', fuente = 'sumied', documento = 'recibida', documento_ids = v_ids,
               cobro_puesto = found, antes = to_jsonb(v_rev), cuando = now(), quien = null, quien_nombre = 'Sumied',
               porque = format('Llegó la factura pedida (%s) y ya está en el libro: casarla solo la marca como pagada. No se crea otro gasto.', v_txt)
         where movement_id = m.id;
        n_casados := n_casados + 1;
      else
        update public.conta_banco_revision set estado = 'por_aprobar', fuente = 'sumied', documento = 'recibida', documento_ids = v_ids, antes = to_jsonb(v_rev),
               propuesta = coalesce(v_rev.propuesta, '{}'::jsonb) || jsonb_build_object('destino', 'recibida', 'documento_id', v_ids[1]),
               porque = format('Llegó la factura pedida (%s, mismo importe): completa este cargo; no se crea otro gasto. Entra en el libro al aprobarla.', v_txt),
               cuando = now(), quien = null, quien_nombre = 'Sumied'
         where movement_id = m.id;
        n_llegadas := n_llegadas + 1;
      end if;
    end if;
  end loop;

  -- 2 a 4 · Los movimientos del periodo sin fila de revisión.
  for m in select b.* from public.bank_movement b
            where b.company_id = p_company and b.account_id = v_account and b.op_date between p_desde and p_hasta and b.amount <> 0
              and b.status <> 'posible_repetido'
              and not exists (select 1 from public.conta_banco_revision v where v.movement_id = b.id)
            order by b.op_date, b.id loop
    r := public._conta_banco_est_regla_de(m);
    if r.id is not null and r.aprueba and public._conta_banco_est_en_margen(r, m.amount) then
      v_otro := null;
      if r.salida in ('gasto', 'ingreso') then
        v_otro := public._conta_banco_est_al_libro(p_company, m, r.grupo, r.concepto, r.actividad_id, r.tercero_nombre, r.tercero_nif, v_quien);
      end if;
      insert into public.conta_banco_revision (movement_id, account_id, company_id, estado, salida, fuente, regla_id, otro_id, porque, quien_nombre)
      values (m.id, v_account, p_company, case when r.salida in ('gasto', 'ingreso') then 'aprobado' else 'apartado' end, r.salida, 'regla', r.id, v_otro,
        format('Regla %s: «%s»%s, dentro del margen. La aprobó %s el %s.', r.numero, r.contiene,
          case when r.importe is null then '' else format(' de %s ± %s %%', public._conta_banco_est_eur(r.importe), trim(to_char(r.margen_pct, 'FM990D##'))) end,
          r.aprobada_por_nombre, to_char(r.aprobada_en at time zone 'Europe/Madrid', 'DD/MM/YYYY')),
        'Regla ' || r.numero);
      n_regla := n_regla + 1;
    elsif r.id is not null then
      insert into public.conta_banco_revision (movement_id, account_id, company_id, estado, salida, fuente, regla_id, propuesta, porque, fuera_margen, quien_nombre)
      values (m.id, v_account, p_company, 'por_aprobar', r.salida, 'regla', r.id,
        jsonb_build_object('salida', r.salida, 'grupo', r.grupo, 'concepto', r.concepto, 'actividad', r.actividad_id, 'tercero', r.tercero_nombre, 'nif', r.tercero_nif, 'destino', 'otro'),
        case when r.aprueba then format('Regla %s aprueba sola %s ± %s %%: este importe (%s) se sale del margen. Revísalo.', r.numero, public._conta_banco_est_eur(r.importe),
               trim(to_char(r.margen_pct, 'FM990D##')), public._conta_banco_est_eur(m.amount))
             else format('Regla %s (solo propone): «%s» → %s. No entra en el libro hasta que una persona lo apruebe.', r.numero, r.contiene, public._conta_banco_est_texto_regla(r)) end,
        r.aprueba, 'Regla ' || r.numero);
      if r.aprueba then n_fuera := n_fuera + 1; else n_propone := n_propone + 1; end if;
    else
      -- 4 · Lo seguro: una sola factura del libro por el mismo importe y de quien nombra el banco (BAN4: solo el importe casaba un colegio con un teléfono).
      v_ids := null; v_doc := null;
      if m.amount < 0 then
        select array_agg(s.id) into v_ids from public.supplier_invoice s join public.conta_estimacion_grupo g on g.documento = 'recibida' and g.documento_id = s.id
         where s.company_id = p_company and s.account_id = v_account and s.discarded_at is null and coalesce(s.doc_kind, '') <> 'credit_note'
           and abs(s.grand_total - abs(m.amount)) < 0.005 and s.invoice_date between m.op_date - 90 and m.op_date + 30
           and public._conta_banco_est_nombra(concat_ws(' ', m.bank_concept, m.clean_concept),
                 concat_ws(' ', s.issuer_name, (select f.name from public.supplier f where f.id = s.supplier_id and f.account_id = s.account_id)), 1)
           and not exists (select 1 from public.conta_banco_revision x where x.company_id = p_company and x.documento = 'recibida' and x.documento_ids @> array[s.id] and x.estado in ('aprobado', 'casado'));
        v_doc := 'recibida';
      else
        -- BAN4: «la única» se cuenta con todas las del libro, también las que vinieron de Cegid; si no, una cuota igual se casaba con la del mes siguiente.
        select array_agg(c.id) into v_ids from (
            select id, total, issue_date, customer ->> 'nombre' nombre from public.customer_invoice where company_id = p_company and account_id = v_account and status = 'emitida'
            union all select id, total, fecha, cliente_nombre from public.conta_estimacion_emitida where company_id = p_company and account_id = v_account) c
         where abs(c.total - m.amount) < 0.005 and c.issue_date between m.op_date - 120 and m.op_date + 10
           and public._conta_banco_est_nombra(concat_ws(' ', m.bank_concept, m.clean_concept), c.nombre, 3)
           and not exists (select 1 from public.conta_banco_revision x where x.company_id = p_company and x.documento = 'emitida' and x.documento_ids @> array[c.id] and x.estado = 'casado');
        v_doc := 'emitida';
      end if;
      if cardinality(v_ids) = 1 then
        if v_doc = 'recibida' then
          select format('Mismo importe (%s) y mismo nombre que la factura recibida %s de %s, y es la única: ya está en el libro; casarla solo la marca como pagada.',
                        public._conta_banco_est_eur(m.amount), coalesce(invoice_number, code, 'sin número'), coalesce(issuer_name, 'su proveedor'))
            into v_txt from public.supplier_invoice where id = v_ids[1];
          update public.conta_estimacion_grupo set cobro_fecha = m.op_date, cobro_medio = 'Cargo en cuenta', cobro_importe = abs(m.amount),
                 cobro_datos = left(public._conta_banco_est_cuenta(m.treasury_account_id) || ' · ' || m.bank_concept, 200)
           where documento = 'recibida' and documento_id = v_ids[1] and cobro_fecha is null;
        else
          select format('Mismo importe (%s) y mismo nombre que la factura expedida %s de %s, y es la única: ya está en el libro; casarla solo la marca como cobrada.',
                        public._conta_banco_est_eur(m.amount), coalesce(numero, 'sin número'), coalesce(nombre, 'su cliente'))
            into v_txt from (select id, coalesce(number_text, series_code || '/' || number) numero, customer ->> 'nombre' nombre from public.customer_invoice
              union all select id, factura, cliente_nombre from public.conta_estimacion_emitida) c where id = v_ids[1];
        end if;
        insert into public.conta_banco_revision (movement_id, account_id, company_id, estado, salida, fuente, documento, documento_ids, cobro_puesto, porque, quien_nombre)
        values (m.id, v_account, p_company, 'casado', 'factura', 'sumied', v_doc, v_ids, v_doc = 'recibida' and found, v_txt, 'Sumied');
        n_casados := n_casados + 1;
      end if;
    end if;
  end loop;

  return jsonb_build_object('por_regla', n_regla, 'fuera_margen', n_fuera, 'propuestos', n_propone, 'casados', n_casados, 'llegadas', n_llegadas,
    'texto', format('Pasada hecha: %s por reglas que aprueban solas, %s fuera de su margen y %s propuestos por reglas (por aprobar), %s casados con lo que ya está en el libro y %s facturas pedidas que han llegado.',
      n_regla, n_fuera, n_propone, n_casados, n_llegadas));
end $function$;

CREATE OR REPLACE FUNCTION public.conta_banco_est_procesar(p_company uuid, p_lineas jsonb, p_pedir jsonb DEFAULT NULL::jsonb, p_quien_nombre text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  v_quien text := nullif(btrim(coalesce(p_quien_nombre, public.conta_nombre_actor(), '')), '');
  v_lote uuid := gen_random_uuid();
  x record;
  l jsonb;
  m public.bank_movement;
  v_antes public.conta_banco_revision;
  v_accion text;
  v_salida text;
  v_prop jsonb;
  v_grupo text;
  v_act uuid;
  v_otro uuid;
  v_ids uuid[];
  v_doc text;
  v_suma numeric;
  v_puesto boolean;
  v_guardo boolean;
  v_regla uuid;
  v_peticion uuid;
  v_pedir uuid[] := '{}';
  v_estado text;
  v_porque text;
  n jsonb := '{}'::jsonb;
  imp jsonb := '{}'::jsonb;
  v_partes text[] := '{}';
  v_total int := 0;
begin
  if p_lineas is null or jsonb_typeof(p_lineas) <> 'array' or jsonb_array_length(p_lineas) = 0 then
    raise exception 'No hay ningún movimiento marcado.' using errcode = '22023';
  end if;
  -- Los que se piden: un solo correo, preparado (no se envía).
  select coalesce(array_agg((value ->> 'movimiento')::uuid), '{}') into v_pedir from jsonb_array_elements(p_lineas) where value ->> 'accion' = 'pedir';
  if cardinality(v_pedir) > 0 then
    if p_pedir is null or nullif(btrim(coalesce(p_pedir ->> 'para', '')), '') is null then
      raise exception 'Para pedir la factura falta el correo del autónomo (ponlo en su ficha o escríbelo en el correo).' using errcode = '22023';
    end if;
    insert into public.conta_banco_peticion (account_id, company_id, para, asunto, cuerpo, movimientos, recordatorio, recordatorio_el, creada_por, creada_por_nombre)
    values (v_account, p_company, btrim(p_pedir ->> 'para'), btrim(coalesce(p_pedir ->> 'asunto', '')), btrim(coalesce(p_pedir ->> 'cuerpo', '')), v_pedir,
      coalesce((p_pedir ->> 'recordatorio')::boolean, true),
      case when coalesce((p_pedir ->> 'recordatorio')::boolean, true) then (now() at time zone 'Europe/Madrid')::date + 7 end, auth.uid(), v_quien)
    returning id into v_peticion;
  end if;

  for x in select value, ordinality from jsonb_array_elements(p_lineas) with ordinality loop
    l := x.value;
    v_accion := l ->> 'accion';
    select * into m from public.bank_movement where id = nullif(l ->> 'movimiento', '')::uuid and company_id = p_company and account_id = v_account for update;
    if m.id is null then raise exception 'Línea %: ese movimiento no es de esta empresa. No se ha procesado ninguno.', x.ordinality using errcode = 'P0002'; end if;
    select * into v_antes from public.conta_banco_revision where movement_id = m.id for update;
    if v_antes.movement_id is not null and v_antes.estado in ('aprobado', 'apartado', 'casado') then
      raise exception 'El movimiento del % (%) ya está %: deshazlo antes. No se ha procesado ninguno.', to_char(m.op_date, 'DD/MM/YYYY'),
        public._conta_banco_est_eur(m.amount), case v_antes.estado when 'aprobado' then 'aprobado' when 'apartado' then 'apartado' else 'casado' end using errcode = '22023';
    end if;
    v_prop := coalesce(v_antes.propuesta, '{}'::jsonb);
    if v_accion = 'aprobar' then
      if v_antes.estado is distinct from 'por_aprobar' then
        raise exception 'El movimiento del % no está por aprobar. No se ha procesado ninguno.', to_char(m.op_date, 'DD/MM/YYYY') using errcode = '22023';
      end if;
      v_accion := coalesce(v_prop ->> 'salida', case when m.amount < 0 then 'gasto' else 'ingreso' end);
      if v_prop ->> 'destino' = 'recibida' then v_accion := 'gasto'; end if;
    end if;
    v_otro := null; v_ids := null; v_doc := null; v_puesto := false; v_guardo := false; v_regla := null;

    if v_accion in ('gasto', 'ingreso') then
      if (v_accion = 'gasto') <> (m.amount < 0) then
        raise exception 'El movimiento del % es un %: no se puede aprobar como %. No se ha procesado ninguno.', to_char(m.op_date, 'DD/MM/YYYY'),
          case when m.amount < 0 then 'cargo' else 'abono' end, v_accion using errcode = '22023';
      end if;
      v_act := coalesce(nullif(l ->> 'actividad', '')::uuid, nullif(v_prop ->> 'actividad', '')::uuid,
        (select id from public.company_activity where company_id = p_company and ended_on is null order by is_main desc, started_on limit 1));
      v_grupo := coalesce(nullif(l ->> 'grupo', ''), nullif(v_prop ->> 'grupo', ''),
        (select case when v_accion = 'gasto' then expense_group else income_group end from public.company_activity where id = v_act));
      if v_grupo is null then
        raise exception 'El movimiento del % (%) no tiene grupo: elígelo en la línea. No se ha procesado ninguno.', to_char(m.op_date, 'DD/MM/YYYY'),
          public._conta_banco_est_eur(m.amount) using errcode = '22023';
      end if;
      if v_prop ->> 'destino' = 'recibida' and nullif(v_prop ->> 'documento_id', '') is not null and v_accion = 'gasto' then
        -- La factura pedida que llegó: se guarda ESA recibida en el libro, con su pago; no se crea otro gasto.
        perform public.conta_estimacion_guardar(p_company, 'recibida', (v_prop ->> 'documento_id')::uuid, v_grupo, v_act,
          jsonb_build_object('fecha', m.op_date, 'medio', 'Cargo en cuenta', 'importe', abs(m.amount)::text,
            'datos', left(public._conta_banco_est_cuenta(m.treasury_account_id) || ' · ' || m.bank_concept, 200)), v_quien);
        v_doc := 'recibida'; v_ids := array[(v_prop ->> 'documento_id')::uuid]; v_guardo := true; v_salida := 'factura';
      else
        v_otro := public._conta_banco_est_al_libro(p_company, m, v_grupo, coalesce(nullif(l ->> 'concepto', ''), v_prop ->> 'concepto'), v_act,
          coalesce(nullif(l ->> 'tercero', ''), v_prop ->> 'tercero'), coalesce(nullif(l ->> 'nif', ''), v_prop ->> 'nif'), v_quien);
        v_salida := v_accion;
      end if;
      v_estado := 'aprobado';
      v_porque := format('Aprobado a mano por %s.', coalesce(v_quien, 'una persona del despacho'));
    elsif v_accion in ('personal', 'no_gasto', 'no_ingreso') then
      if (v_accion = 'no_gasto' and m.amount > 0) or (v_accion = 'no_ingreso' and m.amount < 0) then
        raise exception 'El movimiento del % es un %: «%» no le va. No se ha procesado ninguno.', to_char(m.op_date, 'DD/MM/YYYY'),
          case when m.amount < 0 then 'cargo' else 'abono' end, case v_accion when 'no_gasto' then 'No es un gasto' else 'No es un ingreso' end using errcode = '22023';
      end if;
      v_estado := 'apartado'; v_salida := v_accion;
      v_porque := format('%s, por %s. No va al libro.', case v_accion when 'personal' then 'Es personal' when 'no_gasto' then 'No es un gasto' else 'No es un ingreso' end,
        coalesce(v_quien, 'una persona del despacho'));
    elsif v_accion = 'buscar' then
      v_doc := l ->> 'documento';
      select coalesce(array_agg(value::uuid), '{}') into v_ids from jsonb_array_elements_text(coalesce(l -> 'facturas', '[]'::jsonb));
      if v_doc not in ('recibida', 'emitida') or cardinality(v_ids) = 0 then
        raise exception 'El movimiento del %: falta la factura con la que casarlo («Buscar la factura»). No se ha procesado ninguno.', to_char(m.op_date, 'DD/MM/YYYY') using errcode = '22023';
      end if;
      if (v_doc = 'recibida') <> (m.amount < 0) then
        raise exception 'El movimiento del %: un cargo se casa con facturas recibidas y un abono con expedidas. No se ha procesado ninguno.', to_char(m.op_date, 'DD/MM/YYYY') using errcode = '22023';
      end if;
      if v_doc = 'recibida' then
        if (select count(*) from public.supplier_invoice s join public.conta_estimacion_grupo g on g.documento = 'recibida' and g.documento_id = s.id
             where s.id = any(v_ids) and s.company_id = p_company) <> cardinality(v_ids) then
          raise exception 'El movimiento del %: alguna de esas facturas recibidas no está en el libro (guárdala antes en Facturas recibidas). No se ha procesado ninguno.', to_char(m.op_date, 'DD/MM/YYYY') using errcode = '22023';
        end if;
        select sum(case when doc_kind = 'credit_note' then -abs(grand_total) else grand_total end) /* ABO1: un abono resta */ into v_suma from public.supplier_invoice where id = any(v_ids);
      else
        if (select count(*) from public.customer_invoice where id = any(v_ids) and company_id = p_company and status = 'emitida')
           -- BAN4: también las del libro que vinieron de Cegid.
           + (select count(*) from public.conta_estimacion_emitida where id = any(v_ids) and company_id = p_company and account_id = v_account) <> cardinality(v_ids) then
          raise exception 'El movimiento del %: alguna de esas facturas expedidas no es de esta empresa o no está emitida. No se ha procesado ninguno.', to_char(m.op_date, 'DD/MM/YYYY') using errcode = '22023';
        end if;
        select sum(t.total) into v_suma from (select total from public.customer_invoice where id = any(v_ids) and company_id = p_company
          union all select total from public.conta_estimacion_emitida where id = any(v_ids) and company_id = p_company) t;
      end if;
      if abs(coalesce(v_suma, 0) - abs(m.amount)) >= 0.005 then
        raise exception 'El movimiento del % es de %, y las facturas suman %: no cuadra. No se ha procesado ninguno.', to_char(m.op_date, 'DD/MM/YYYY'),
          public._conta_banco_est_eur(m.amount), public._conta_banco_est_eur(v_suma) using errcode = '22023';
      end if;
      if exists (select 1 from public.conta_banco_revision z where z.company_id = p_company and z.movement_id <> m.id and z.documento = v_doc
                   and z.documento_ids && v_ids and z.estado in ('aprobado', 'casado')) then
        raise exception 'El movimiento del %: alguna de esas facturas ya está casada con otro movimiento. No se ha procesado ninguno.', to_char(m.op_date, 'DD/MM/YYYY') using errcode = '22023';
      end if;
      if v_doc = 'recibida' then
        update public.conta_estimacion_grupo set cobro_fecha = m.op_date, cobro_medio = 'Cargo en cuenta', cobro_importe = grand_total_de.t,
               cobro_datos = left(public._conta_banco_est_cuenta(m.treasury_account_id) || ' · ' || m.bank_concept, 200)
          from (select id, grand_total t from public.supplier_invoice where id = any(v_ids)) grand_total_de
         where documento = 'recibida' and documento_id = grand_total_de.id and cobro_fecha is null;
        v_puesto := found;
      end if;
      v_estado := 'casado'; v_salida := 'factura';
      v_porque := format('Casado a mano por %s con %s %s que ya estaba%s en el libro: solo %s.', coalesce(v_quien, 'una persona del despacho'),
        cardinality(v_ids), case when cardinality(v_ids) = 1 then 'factura' else 'facturas' end, case when cardinality(v_ids) = 1 then '' else 'n' end,
        case when v_doc = 'recibida' then 'las marca como pagadas' else 'las marca como cobradas' end);
    elsif v_accion = 'pedir' then
      if m.amount > 0 then raise exception 'El movimiento del % es un abono: la factura se pide de los cargos. No se ha procesado ninguno.', to_char(m.op_date, 'DD/MM/YYYY') using errcode = '22023'; end if;
      v_estado := 'pedida'; v_salida := null;
      v_porque := format('Factura pedida el %s al autónomo (correo preparado; aún no se envía).', to_char(now() at time zone 'Europe/Madrid', 'DD/MM'));
    else
      raise exception 'Línea %: la acción «%» no existe.', x.ordinality, coalesce(v_accion, '') using errcode = '22023';
    end if;

    -- «Aprobar también los próximos iguales»: una regla que aprueba sola, aprobada por esta persona.
    if l ? 'proximos' and jsonb_typeof(l -> 'proximos') = 'object' and v_salida in ('gasto', 'ingreso', 'personal', 'no_gasto', 'no_ingreso') then
      perform 1 from public.company where id = p_company for update;
      insert into public.conta_banco_regla_est (account_id, company_id, numero, contiene, signo, aprueba, salida, grupo, concepto, actividad_id, tercero_nombre, tercero_nif,
        importe, margen_pct, aprobada_por, aprobada_por_nombre, aprobada_en, creada_por_nombre)
      values (v_account, p_company, coalesce((select max(numero) from public.conta_banco_regla_est where company_id = p_company), 0) + 1,
        btrim(coalesce(nullif(l -> 'proximos' ->> 'contiene', ''), left(m.clean_concept, 40))), case when m.amount < 0 then 'cargo' else 'abono' end, true, v_salida,
        case when v_salida in ('gasto', 'ingreso') then v_grupo end, case when v_salida in ('gasto', 'ingreso') then left(coalesce(nullif(l ->> 'concepto', ''), v_prop ->> 'concepto', m.clean_concept), 40) end,
        case when v_salida in ('gasto', 'ingreso') then v_act end, left(coalesce(nullif(l ->> 'tercero', ''), v_prop ->> 'tercero'), 40), left(coalesce(nullif(l ->> 'nif', ''), v_prop ->> 'nif'), 15),
        abs(m.amount), coalesce((l -> 'proximos' ->> 'margen')::numeric, 10), auth.uid(), coalesce(v_quien, 'una persona del despacho'), now(), v_quien)
      returning id into v_regla;
    end if;

    insert into public.conta_banco_revision (movement_id, account_id, company_id, estado, salida, fuente, otro_id, documento, documento_ids, cobro_puesto, guardo_factura,
      porque, peticion_id, regla_creada_id, lote, antes, quien, quien_nombre, cuando, propuesta)
    values (m.id, v_account, p_company, v_estado, v_salida, 'persona', v_otro, v_doc, v_ids, v_puesto, v_guardo, v_porque,
      case when v_estado = 'pedida' then v_peticion end, v_regla, v_lote, case when v_antes.movement_id is not null then to_jsonb(v_antes) end, auth.uid(), v_quien, now(),
      case when v_estado = 'pedida' then v_antes.propuesta end)
    on conflict (movement_id) do update set estado = excluded.estado, salida = excluded.salida, fuente = excluded.fuente, regla_id = null, otro_id = excluded.otro_id,
      documento = excluded.documento, documento_ids = excluded.documento_ids, cobro_puesto = excluded.cobro_puesto, guardo_factura = excluded.guardo_factura,
      porque = excluded.porque, fuera_margen = false, peticion_id = excluded.peticion_id, regla_creada_id = excluded.regla_creada_id, lote = excluded.lote,
      antes = excluded.antes, quien = excluded.quien, quien_nombre = excluded.quien_nombre, cuando = excluded.cuando, propuesta = excluded.propuesta;

    v_accion := case when v_estado = 'aprobado' then v_salida when v_estado = 'apartado' then 'apartado' else v_estado end;
    if v_accion = 'factura' then v_accion := 'gasto'; end if;
    n := jsonb_set(n, array[v_accion], to_jsonb(coalesce((n ->> v_accion)::int, 0) + 1));
    imp := jsonb_set(imp, array[v_accion], to_jsonb(coalesce((imp ->> v_accion)::numeric, 0) + abs(m.amount)));
    v_total := v_total + 1;
  end loop;

  if n ? 'gasto' then v_partes := v_partes || format('aprobados %s %s · %s', n ->> 'gasto', case when (n ->> 'gasto')::int = 1 then 'gasto' else 'gastos' end, public._conta_banco_est_eur((imp ->> 'gasto')::numeric)); end if;
  if n ? 'ingreso' then v_partes := v_partes || format('aprobados %s %s · %s', n ->> 'ingreso', case when (n ->> 'ingreso')::int = 1 then 'ingreso' else 'ingresos' end, public._conta_banco_est_eur((imp ->> 'ingreso')::numeric)); end if;
  if n ? 'apartado' then v_partes := v_partes || format('apartados %s · %s', n ->> 'apartado', public._conta_banco_est_eur((imp ->> 'apartado')::numeric)); end if;
  if n ? 'casado' then v_partes := v_partes || format('casados con facturas del libro %s · %s', n ->> 'casado', public._conta_banco_est_eur((imp ->> 'casado')::numeric)); end if;
  if n ? 'pedida' then v_partes := v_partes || format('%s %s en un correo preparado para %s (no se ha enviado: el envío está apagado)', n ->> 'pedida',
    case when (n ->> 'pedida')::int = 1 then 'factura pedida' else 'facturas pedidas' end, btrim(p_pedir ->> 'para')); end if;

  return jsonb_build_object('lote', v_lote, 'procesados', v_total, 'cuantos', n, 'importes', imp, 'peticion', v_peticion,
    'texto', format('Procesados %s %s: %s.', v_total, case when v_total = 1 then 'movimiento' else 'movimientos' end, array_to_string(v_partes, '; ')));
end $function$;
