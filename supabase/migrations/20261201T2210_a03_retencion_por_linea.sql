-- supabase/migrations/20261201T2210_a03_retencion_por_linea.sql
--
-- A03 · Emitir las facturas de la autónoma (persona física) como las hace ella en su Cegid (Julio, 01/12): la retención del
-- IRPF del 15 % SOLO en las líneas que la llevan (la asesoría sí; la vigilancia, Contasimple y la laboral cobrada sin
-- retención, no), el total igual a lo cobrado al céntimo, y Contasimple con su concepto y su texto. QBO no cambia.
--
--   · customer_invoice_line.withholding_rate_id (AÑADE, admite nulos): la retención de una línea. Hasta hoy la retención
--     era de la factura entera (customer_invoice.withholding_rate_id) y se aplicaba a toda la base: en su Cegid, una
--     factura de 50 € de asesoría (con retención) y 10 € de vigilancia (sin ella) retiene 7,50 €, no 9,00 €.
--   · _conta_venta_cifras: sin retención en la factura, la suma de la de sus líneas, redondeada en cada línea. Sin ninguna
--     línea con retención, el mismo resultado que antes (lo prueba la de staging con una factura de QBO).
--     conta_venta_emitir ya lleva «retencion» de aquí a la 473 (la primera 473 de la empresa: 47300000 en la autónoma) y
--     al libro de IVA; no se toca.
--   · conta_venta_guardar: cada línea puede traer «retencion_id» (no a la vez que la de la factura).
--   · conta_qbo_emitir: en la empresa que retiene, cada línea puede traer «retencion_cent» (el 15 % de su base,
--     redondeado en la línea) y la factura cuadra como base + IVA − retención = lo cobrado. En otra empresa, una línea con
--     retención no se emite. Sin nota «Servicios de …» en la autónoma (sus facturas no la llevan).
--   · Contasimple por empresa: _conta_qbo_contasimple_de dice su concepto (0016 en QBO; 0012 en la autónoma), su texto
--     («Contasimple · <mes>»; «SOFTWARE CONTASIMPLE», sin mes) — _conta_qbo_contasimple_cobros y
--     conta_qbo_contasimple_del_mes lo usan. En QBO, lo mismo que antes.
--   · _conta_qbo_empresa_retiene: la empresa de la autónoma (la misma que EMPRESA_AUTONOMA de _shared/cegidMandar.ts).
--
-- cambia: public._conta_venta_cifras · prueba: supabase/staging/sql/20261201_a03_retencion_por_linea_prueba.sql
-- cambia: public.conta_venta_guardar · prueba: supabase/staging/sql/20261201_a03_retencion_por_linea_prueba.sql
-- cambia: public.conta_qbo_emitir · prueba: supabase/staging/sql/20261201_a03_retencion_por_linea_prueba.sql
-- cambia: public._conta_qbo_contasimple_cobros · prueba: supabase/staging/sql/20261201_a03_retencion_por_linea_prueba.sql
-- cambia: public.conta_qbo_contasimple_del_mes · prueba: supabase/staging/sql/20261201_a03_retencion_por_linea_prueba.sql
--
-- Las cinco con la MISMA firma (comprobado el 01/12: el md5 de prosrc en producción es el de su última migración: 3944dc11…,
-- 611310fb…, fcee1996…, fd1253d3…, 7b54a1c7…), respaldadas antes para la vuelta atrás. No escribe en ninguna fila. Nada en
-- el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261201T2210_a03_retencion_por_linea.down.sql

select public._respaldar_funcion('public._conta_venta_cifras(uuid)', '20261201T2210_a03_retencion_por_linea');
select public._respaldar_funcion('public.conta_venta_guardar(uuid,uuid,jsonb,jsonb,text)', '20261201T2210_a03_retencion_por_linea');
select public._respaldar_funcion('public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)', '20261201T2210_a03_retencion_por_linea');
select public._respaldar_funcion('public._conta_qbo_contasimple_cobros(uuid,text)', '20261201T2210_a03_retencion_por_linea');
select public._respaldar_funcion('public.conta_qbo_contasimple_del_mes(uuid,text)', '20261201T2210_a03_retencion_por_linea');

-- La retención de una línea.
alter table public.customer_invoice_line add column if not exists withholding_rate_id uuid references public.withholding_rate (id);
comment on column public.customer_invoice_line.withholding_rate_id is
  'A03 · La retención del IRPF de esta línea (persona física que retiene solo en unas líneas, como en su Cegid). Sin retención en la factura (customer_invoice.withholding_rate_id), la de la factura es la suma de la de sus líneas, redondeada en cada una.';

-- La empresa que factura con retención: la de la autónoma (EMPRESA_AUTONOMA de _shared/cegidMandar.ts, tablaDeEmpresa).
create or replace function public._conta_qbo_empresa_retiene(p_company uuid)
returns boolean language sql immutable as $$
  select p_company = 'dc43e21d-2992-4eb3-a378-c867f86d6644'::uuid
$$;
revoke all on function public._conta_qbo_empresa_retiene(uuid) from public, anon, authenticated;

-- El concepto y el texto de Contasimple de cada empresa: QBO, 0016 «Contasimple · <mes>»; la autónoma, como en su Cegid (las
-- 16 facturas de su serie 3 en 2026: 0012 «SOFTWARE CONTASIMPLE», sin mes).
create or replace function public._conta_qbo_contasimple_de(p_company uuid)
returns table (codigo text, nombre text, con_mes boolean) language sql immutable as $$
  select case when public._conta_qbo_empresa_retiene(p_company) then '0012' else '0016' end,
         case when public._conta_qbo_empresa_retiene(p_company) then 'SOFTWARE CONTASIMPLE' else 'Contasimple' end,
         not public._conta_qbo_empresa_retiene(p_company)
$$;
revoke all on function public._conta_qbo_contasimple_de(uuid) from public, anon, authenticated;


create or replace function public._conta_venta_cifras(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_f public.customer_invoice; v_ret numeric := 0; v_base numeric; v_iva numeric; v_rec numeric; v_retencion numeric;
  v_ret_lineas numeric; v_pct_lineas numeric;
  v_tipos jsonb; v_cuentas jsonb;
begin
  select * into v_f from public.customer_invoice where id = p_id;
  if v_f.withholding_rate_id is not null then select rate into v_ret from public.withholding_rate where id = v_f.withholding_rate_id; end if;
  with l as (
    select tax_rate_id, tax_pct, coalesce(surcharge_pct, 0) as rec_pct, revenue_account_id, amount, tax_amount from public.customer_invoice_line where invoice_id = p_id
  ), t as (
    select tax_rate_id, tax_pct, rec_pct, sum(amount) as base,
           -- V01b: la cuota guardada (la del libro de su asiento), si todas las líneas del tipo la llevan.
           case when count(tax_amount) = count(*) then sum(tax_amount) else round(sum(amount) * tax_pct / 100, 2) end as iva,
           case when v_f.surcharge then round(sum(amount) * rec_pct / 100, 2) else 0 end as rec
      from l group by tax_rate_id, tax_pct, rec_pct
  )
  select coalesce(jsonb_agg(jsonb_build_object('tipo_id', tax_rate_id, 'pct', tax_pct, 'rec_pct', rec_pct, 'base', base, 'iva', iva, 'rec', rec) order by tax_pct desc), '[]'),
         coalesce(sum(base), 0), coalesce(sum(iva), 0), coalesce(sum(rec), 0)
    into v_tipos, v_base, v_iva, v_rec from t;
  select coalesce(jsonb_agg(jsonb_build_object('cuenta_id', revenue_account_id, 'base', s) order by revenue_account_id), '[]') into v_cuentas
    from (select revenue_account_id, sum(amount) s from public.customer_invoice_line where invoice_id = p_id group by revenue_account_id) x;
  v_retencion := round(v_base * coalesce(v_ret, 0) / 100, 2);
  -- A03 · Sin retención en la factura, la de sus líneas (la autónoma: solo las que la llevan, como en su Cegid), redondeada
  -- en cada línea. Sin ninguna línea con retención, como siempre.
  if v_f.withholding_rate_id is null then
    select sum(round(l.amount * w.rate / 100, 2)), max(w.rate) into v_ret_lineas, v_pct_lineas
      from public.customer_invoice_line l join public.withholding_rate w on w.id = l.withholding_rate_id where l.invoice_id = p_id;
    if v_ret_lineas is not null then v_retencion := v_ret_lineas; v_ret := v_pct_lineas; end if;
  end if;
  return jsonb_build_object('base', v_base, 'iva', v_iva, 'recargo', v_rec, 'retencion', v_retencion, 'retencion_pct', coalesce(v_ret, 0),
                            'total', v_base + v_iva + v_rec - v_retencion, 'tipos', v_tipos, 'cuentas', v_cuentas);
end $$;

create or replace function public.conta_venta_guardar(p_company uuid, p_id uuid, p_datos jsonb, p_lineas jsonb, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_cuenta uuid; v_f public.customer_invoice; v_id uuid := p_id; v_l jsonb; v_pos int := 0; v_t public.tax_rate; v_cta uuid;
  v_cli jsonb := '{}'::jsonb; v_party uuid := nullif(p_datos->>'cliente_id', '')::uuid; v_cifras jsonb; v_nuevo boolean := p_id is null;
  v_cant numeric; v_precio numeric; v_dto numeric; v_wl uuid;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.current_user_is_admin_or_manager_of(v_cuenta) then
    raise exception 'Solo un administrador o un encargado de la cuenta hace facturas.' using errcode = '42501';
  end if;
  if v_party is not null then
    select jsonb_strip_nulls(jsonb_build_object('nombre', coalesce(f.legal_name, p.name), 'nif', p.tax_id, 'tipo_nif', f.tax_id_type, 'pais', coalesce(f.country_code, 'ES'),
             'calle', f.fiscal_street, 'cp', f.fiscal_postal_code, 'ciudad', f.fiscal_city, 'provincia', f.fiscal_province,
             'nif_comprobado', f.tax_id_check_status = 'valid'))
      into v_cli from public.party p left join public.customer_fiscal f on f.party_id = p.id
     where p.id = v_party and p.account_id = v_cuenta;
    if v_cli is null then raise exception 'Ese cliente no es de esta cuenta.' using errcode = '22023'; end if;
  end if;

  if v_id is null then
    insert into public.customer_invoice (account_id, company_id, created_by, created_by_name)
    values (v_cuenta, p_company, auth.uid(), coalesce(p_quien_nombre, public.conta_nombre_actor()))
    returning id into v_id;
  end if;
  select * into v_f from public.customer_invoice where id = v_id for update;
  if v_f.company_id is distinct from p_company then raise exception 'Esa factura no es de esta empresa.' using errcode = '22023'; end if;
  if v_f.status <> 'borrador' then raise exception 'La factura % ya está emitida: no se cambia. Se corrige con «Corregir».', v_f.number_text using errcode = '23514'; end if;

  -- El recargo de equivalencia aún no: hoy ninguna 477 se valida sin su tipo
  -- y su cuota, y el 303 no sabe dónde va el recargo («recargo» en
  -- conta_impuesto_303_cajas). La columna queda preparada; se abre con su
  -- propio encargo.
  if coalesce((p_datos->>'recargo')::boolean, false) then
    raise exception 'El recargo de equivalencia todavía no se puede facturar desde Sumied: el libro y el 303 aún no saben llevarlo.' using errcode = '0A000';
  end if;

  -- V01 entrega 2: la de un cierre (la rectificativa de una resumen) no lleva
  -- cliente de Contactos: se queda con el suyo («Ventas del día · canal»).
  update public.customer_invoice set
    party_id = case when v_f.origin = 'cierre_dia' then v_f.party_id else v_party end,
    customer = case when v_f.origin = 'cierre_dia' then v_f.customer
                    else coalesce(v_cli, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('correo', nullif(btrim(p_datos->>'correo'), ''))) end,
    issue_date = coalesce(nullif(p_datos->>'fecha', '')::date, issue_date),
    due_date = nullif(p_datos->>'vence', '')::date,
    series_code = case when v_f.doc_type = 'rectificativa' then 'R' else coalesce(nullif(upper(btrim(p_datos->>'serie')), ''), 'F') end,
    payment_method_id = nullif(p_datos->>'forma_cobro_id', '')::uuid,
    location_id = nullif(p_datos->>'local_id', '')::uuid,
    notes = nullif(btrim(p_datos->>'notas'), ''),
    email_to = nullif(btrim(p_datos->>'correo'), ''),
    withholding_rate_id = nullif(p_datos->>'retencion_id', '')::uuid,
    surcharge = coalesce((p_datos->>'recargo')::boolean, false),
    correction_reason = case when v_f.doc_type = 'rectificativa' then coalesce(nullif(btrim(p_datos->>'motivo'), ''), correction_reason) else null end
  where id = v_id;

  -- Las líneas, de nuevo enteras (una rectificativa para anular no tiene líneas que cambiar).
  if v_f.correction_kind is distinct from 'anular' then
    delete from public.customer_invoice_line where invoice_id = v_id;
    for v_l in select * from jsonb_array_elements(coalesce(p_lineas, '[]'::jsonb)) loop
      v_pos := v_pos + 1;
      select * into v_t from public.tax_rate where id = (v_l->>'tipo_id')::uuid;
      if v_t.id is null or (v_t.company_id is not null and v_t.company_id <> p_company) then
        raise exception 'La línea %: ese tipo de IVA no existe.', v_pos using errcode = '22023';
      end if;
      -- V03 E2: también sin IVA («Exento o 0 %»); su porqué va en tipo_venta.
      if v_t.treatment not in ('taxed', 'exempt') then
        raise exception 'La línea %: «%» aún no se puede facturar aquí (solo IVA general, reducido, superreducido o sin IVA).', v_pos, v_t.name using errcode = '22023';
      end if;
      select id into v_cta from public.company_account where id = (v_l->>'cuenta_id')::uuid and company_id = p_company and code like '7%';
      if v_cta is null then raise exception 'La línea %: la cuenta de ventas no es de esta empresa.', v_pos using errcode = '22023'; end if;
      v_cant := coalesce((v_l->>'cantidad')::numeric, 1);
      v_precio := coalesce((v_l->>'precio')::numeric, 0);
      v_dto := coalesce((v_l->>'descuento')::numeric, 0);
      -- A03 · La retención de la línea (la autónoma: la llevan unas líneas y otras no, como en su Cegid). No con la de la
      -- factura: o una o la otra.
      v_wl := nullif(v_l->>'retencion_id', '')::uuid;
      if v_wl is not null then
        if nullif(p_datos->>'retencion_id', '') is not null then
          raise exception 'La línea %: la factura ya lleva su retención; una línea no lleva otra.', v_pos using errcode = '22023';
        end if;
        if not exists (select 1 from public.withholding_rate w where w.id = v_wl and (w.company_id is null or w.company_id = p_company)) then
          raise exception 'La línea %: esa retención no existe.', v_pos using errcode = '22023';
        end if;
      end if;
      insert into public.customer_invoice_line (account_id, company_id, invoice_id, position, concept, quantity, unit_price, discount_pct,
                                             tax_rate_id, tax_pct, surcharge_pct, revenue_account_id, amount, withholding_rate_id)
      values (v_cuenta, p_company, v_id, v_pos, btrim(v_l->>'concepto'), v_cant, v_precio, v_dto,
              v_t.id, v_t.rate, v_t.surcharge_rate, v_cta, round(v_cant * v_precio * (1 - v_dto / 100), 2), v_wl);
    end loop;
  end if;

  -- V03 E2: el porqué de las líneas sin IVA (tablero 27), si viene. null lo quita.
  if p_datos ? 'tipo_venta' then
    if jsonb_typeof(p_datos->'tipo_venta') = 'object' then
      if coalesce(p_datos->'tipo_venta'->>'calificacion', '') not in ('', 'N1', 'N2')
         or coalesce(p_datos->'tipo_venta'->>'exenta', '') not in ('', 'E1', 'E2', 'E3', 'E4', 'E5', 'E6')
         or (nullif(p_datos->'tipo_venta'->>'calificacion', '') is null) = (nullif(p_datos->'tipo_venta'->>'exenta', '') is null) then
        raise exception 'El tipo de venta sin IVA es una de dos: no sujeta (N1, N2) o exenta (E1 a E6).' using errcode = '22023';
      end if;
      perform public.verifactu_operacion_poner(v_id, nullif(p_datos->'tipo_venta'->>'calificacion', ''), nullif(p_datos->'tipo_venta'->>'exenta', ''), null, p_quien_nombre);
    else
      perform public.verifactu_operacion_poner(v_id, null, null, null, p_quien_nombre);
    end if;
  end if;

  v_cifras := case when v_f.doc_type = 'rectificativa' then public._conta_venta_diferencia(v_id) else public._conta_venta_cifras(v_id) end;
  update public.customer_invoice set base = (v_cifras->>'base')::numeric, tax = (v_cifras->>'iva')::numeric, surcharge_amount = (v_cifras->>'recargo')::numeric,
         withholding_amount = (v_cifras->>'retencion')::numeric, total = (v_cifras->>'total')::numeric
   where id = v_id;
  if v_nuevo then
    perform public._conta_venta_evento(v_id, 'creada', 'Borrador creado a mano.', null, p_quien_nombre);
  end if;
  return jsonb_build_object('id', v_id, 'nuevo', v_nuevo, 'total', (v_cifras->>'total')::numeric, 'lineas', v_pos);
end $$;

create or replace function public.conta_qbo_emitir(p_company uuid, p_mes text, p_serie text, p_facturas jsonb, p_fuera jsonb default '[]'::jsonb,
                                                   p_prueba boolean default false, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_cuenta uuid; v_quien text := coalesce(p_quien_nombre, public.conta_nombre_actor()); v_m public.conta_factura_sumied_mes;
  v_vb public.conta_factura_visto_bueno; v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_anio int;
  v_aj jsonb; v_705 uuid; v_tipo uuid; v_x jsonb; v_l jsonb; v_cli int; v_party uuid; v_fis record; v_cobros text[]; v_lin jsonb; v_fact jsonb;
  v_suma bigint; v_base bigint; v_iva bigint; v_n_ya int; v_cent_ya bigint; v_n_fuera int; v_cent_fuera bigint; v_n int; v_cent bigint;
  v_g jsonb; v_id uuid; v_total numeric; v_e jsonb; v_numero text; v_hechas jsonb := '[]'::jsonb; v_k jsonb;
  v_sup bigint; v_s jsonb; v_cta521 uuid; v_pos int; v_pdf jsonb; v_pdf_base bigint; v_pdf_sup bigint;
  v_seco boolean := coalesce(current_setting('conta.qbo_en_seco', true), '') = 'si'; v_mes_serv date; v_nota text;
  v_trabajo uuid := nullif(current_setting('conta.qbo_trabajo', true), '')::uuid; v_job public.conta_qbo_emision; v_plan jsonb;
  v_ret bigint; v_retiene boolean; v_ret15 uuid;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_cuenta) then
    raise exception 'Solo un administrador o un encargado de la cuenta emite facturas.' using errcode = '42501';
  end if;
  if p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes va como AAAA-MM.' using errcode = '22023'; end if;
  if jsonb_typeof(p_facturas) <> 'array' or jsonb_array_length(p_facturas) = 0 then raise exception 'No hay ninguna factura que emitir.' using errcode = '22023'; end if;
  if p_prueba and jsonb_array_length(p_facturas) <> 1 then raise exception 'La prueba es con una sola factura.' using errcode = '22023'; end if;
  if not exists (select 1 from public.conta_gestoria_ajustes where company_id = p_company and factura_sumied_desde is not null) then
    raise exception 'Esta empresa no factura con Sumied: enciende «Facturar con Sumied» en Ajustes › Ejercicio.' using errcode = '23514';
  end if;
  -- R23g · El año de la numeración (respuesta 6, punto 13): el de hoy, que tiene que ser el del mes que se factura. Si no, no se
  -- sabe con qué numeración va (QBO lo dice) y no se emite.
  v_anio := extract(year from v_hoy)::int;
  if v_anio <> left(p_mes, 4)::int then
    raise exception 'Hoy es de % y el mes que se factura, de %: no se emite hasta que QBO diga con qué numeración va.', v_anio, left(p_mes, 4) using errcode = '23514', hint = 'anio';
  end if;
  -- El mes, retirado de Cegid y comprobado. El bloqueo de la fila del mes: dos emisiones (o emitir y volver a mandar) se esperan.
  select * into v_m from public.conta_factura_sumied_mes where company_id = p_company and mes = p_mes for update;
  if v_seco then null;
  elsif v_m.retirada_at is null then raise exception 'Antes de emitir, se retira de Cegid lo mandado de %: «Retirar de Cegid y emitir».', p_mes using errcode = '23514'; end if;
  if not v_seco and coalesce(v_m.quedan_en_cegid, 1) <> 0 then
    raise exception 'En Cegid siguen % líneas de % sin retirar: no se emite hasta que no quede ninguna.', coalesce(v_m.quedan_en_cegid, 0), p_mes using errcode = '23514';
  end if;
  -- A03 · La empresa que factura con retención (la autónoma, persona física): sus líneas pueden llevar la del 15 %.
  v_retiene := public._conta_qbo_empresa_retiene(p_company);
  select id into v_ret15 from public.withholding_rate where is_system and code = 'profesional' and rate = 15 limit 1;
  if v_retiene and v_ret15 is null then raise exception 'No encuentro la retención del 15 %% de profesionales.' using errcode = '23514'; end if;
  -- El visto bueno de QBO de esa serie y mes.
  select * into v_vb from public.conta_factura_visto_bueno where company_id = p_company and mes = (p_mes || '-01')::date and serie = p_serie and sustituido_at is null;
  if v_vb.id is null then raise exception 'Falta el visto bueno de QBO de la serie % de %.', p_serie, p_mes using errcode = '23514'; end if;
  -- R23g (Julio, 30/11) · No se emite una factura suelta: fuera de la comprobación en seco, solo emite el trabajo de emitir el mes
  -- entero (conta_qbo_emision_pedir, con su confirmación en pantalla). Ni «la de prueba» ni una llamada directa.
  if not v_seco and v_trabajo is null then
    raise exception 'No se emite una factura suelta: el mes se emite de una vez, con «Emitir» y su confirmación.' using errcode = '23514', hint = 'suelta';
  end if;
  -- R23g · La numeración, justo antes de numerar: con el cerrojo de la serie, Cegid releído (lo mayor de lo leído) y sin huecos.
  perform public._conta_qbo_numeracion_ok(p_company, p_serie, v_anio);
  -- R23g · En el trabajo de emitir, el lote es el que se pidió y comprobó entero al empezar, con el mismo visto bueno.
  if v_trabajo is not null then
    select * into v_job from public.conta_qbo_emision where id = v_trabajo and company_id = p_company and mes = p_mes;
    select s into v_plan from jsonb_array_elements(v_job.plan->'series') s where s->>'serie' = p_serie;
    if v_job.id is null or v_job.estado <> 'pedido' or v_job.comprobado is null or v_plan is null then
      raise exception 'Este lote no es el que se pidió y se comprobó: no se emite.' using errcode = '23514';
    end if;
    if (v_plan->>'vb_id')::uuid <> v_vb.id then
      raise exception 'El visto bueno de QBO de la serie % ha cambiado desde que se pidió emitir: vuelve a darlo y pide emitir otra vez.', p_serie using errcode = '23514', hint = 'visto_bueno';
    end if;
    if exists (select 1 from jsonb_array_elements(p_facturas) x
                where not exists (select 1 from jsonb_array_elements(v_plan->'facturas') y where y = x)) then
      raise exception 'Una factura de esta tanda no está en el lote que se pidió: no se emite.' using errcode = '23514';
    end if;
  end if;

  -- Cada factura, comprobada antes de escribir nada.
  v_n := 0; v_cent := 0;
  for v_x in select * from jsonb_array_elements(p_facturas) loop
    v_cli := (v_x->>'cliente')::int;
    -- A03 · Una línea con retención solo en la empresa que factura con retención (la autónoma); en otra (QBO), nunca.
    if not v_retiene and exists (select 1 from jsonb_array_elements(coalesce(v_x->'lineas', '[]'::jsonb)) l where coalesce((l->>'retencion_cent')::bigint, 0) <> 0) then
      raise exception 'Una línea de la factura del cliente % lleva retención y esta empresa no factura con retención: no se emite.', v_cli using errcode = '23514';
    end if;
    if exists (select 1 from public.conta_factura_sumied_emitida where company_id = p_company and mes = p_mes and serie = p_serie and cliente = v_cli) then
      raise exception 'El cliente % ya tiene su factura de la serie % de %.', v_cli, p_serie, p_mes using errcode = '23505';
    end if;
    select array_agg(value) into v_cobros from jsonb_array_elements_text(v_x->'cobros');
    if coalesce(array_length(v_cobros, 1), 0) = 0 then raise exception 'La factura del cliente % no tiene cobros.', v_cli using errcode = '22023'; end if;
    -- Sus cobros: líneas retiradas de Cegid de ese mes, cliente y serie o, en la serie 3, cobros de Contasimple de ese cliente; y
    -- aún sin factura.
    select c.n, c.cent into v_n_ya, v_suma from public._conta_qbo_cobrado_de(p_company, p_mes, p_serie, v_cli, v_cobros, v_seco) c;
    if v_n_ya <> array_length(v_cobros, 1) then
      raise exception 'Algún cobro de la factura del cliente % no es %: no se emite.', v_cli,
        format('una línea retirada de Cegid de %s, de ese cliente y de la serie %s', p_mes, p_serie)
        || case when p_serie = '3' then ', ni un cobro de Contasimple de ese cliente' else '' end using errcode = '23514';
    end if;
    if exists (select 1 from public.conta_gc_cobro_factura where company_id = p_company and gc_id = any (v_cobros)) then
      raise exception 'Algún cobro de la factura del cliente % ya tiene factura.', v_cli using errcode = '23505';
    end if;
    -- Sus líneas: base + IVA al 21 % línea a línea, que dan exactamente lo cobrado.
    v_base := 0; v_iva := 0; v_ret := 0;
    for v_l in select * from jsonb_array_elements(v_x->'lineas') loop
      if nullif(btrim(v_l->>'concepto'), '') is null then raise exception 'Una línea de la factura del cliente % no tiene concepto.', v_cli using errcode = '22023'; end if;
      -- R23r · El IVA línea a línea (decisión de Julio, 30/11): la cuota de cada línea es su base al 21 %, redondeada, sin
      -- ningún céntimo de margen; la de la factura (y la 477 del asiento), su suma.
      if (v_l->>'iva_cent')::bigint <> round((v_l->>'base_cent')::numeric * 0.21) then
        raise exception 'Una línea de la factura del cliente % no lleva su IVA al 21 %% redondeado en la línea: no se emite.', v_cli using errcode = '23514';
      end if;
      -- A03 · La retención de la línea: solo en la empresa que retiene, y el 15 %% de su base redondeado en la línea (como
      -- _conta_venta_cifras). En otra empresa (QBO), ninguna: como siempre.
      if coalesce((v_l->>'retencion_cent')::bigint, 0) <> 0 then
        if (v_l->>'retencion_cent')::bigint <> round((v_l->>'base_cent')::numeric * 0.15) then
          raise exception 'Una línea de la factura del cliente % no lleva su retención del 15 %% redondeada en la línea: no se emite.', v_cli using errcode = '23514';
        end if;
        v_ret := v_ret + (v_l->>'retencion_cent')::bigint;
      end if;
      v_base := v_base + (v_l->>'base_cent')::bigint; v_iva := v_iva + (v_l->>'iva_cent')::bigint;
    end loop;
    -- R23d · Sus suplidos: sin IVA y fuera de la base; cada uno con qué es y más de 0 €.
    v_sup := 0;
    for v_s in select * from jsonb_array_elements(coalesce(v_x->'suplidos', '[]'::jsonb)) loop
      if nullif(btrim(v_s->>'frase'), '') is null then raise exception 'Un suplido de la factura del cliente % no dice qué es.', v_cli using errcode = '22023'; end if;
      if coalesce((v_s->>'cent')::bigint, 0) <= 0 then raise exception 'Un suplido de la factura del cliente % es de 0 €.', v_cli using errcode = '22023'; end if;
      v_sup := v_sup + (v_s->>'cent')::bigint;
    end loop;
    -- A03 · Con su retención, si la lleva (la autónoma): base + IVA − retención + suplidos = lo cobrado, al céntimo.
    if v_ret <> 0 and v_sup <> 0 then raise exception 'La factura del cliente % lleva retención y suplidos: aún no se emite así.', v_cli using errcode = '23514'; end if;
    if v_base + v_iva - v_ret + v_sup <> v_suma then
      raise exception 'La factura del cliente % saldría por % € y sus cobros son % €: no se emite.', v_cli, public._conta_qbo_eur(v_base + v_iva - v_ret + v_sup), public._conta_qbo_eur(v_suma) using errcode = '23514';
    end if;
    -- R23g · Lo que pinta su PDF: las mismas cifras que sus líneas (las filas suman la base; los suplidos, los suyos).
    v_pdf := v_x->'pdf';
    if v_pdf is null or jsonb_typeof(v_pdf->'filas') <> 'array' or jsonb_array_length(v_pdf->'filas') = 0 then
      raise exception 'Falta cómo sale el PDF de la factura del cliente %: no se emite.', v_cli using errcode = '22023';
    end if;
    select coalesce(sum(case when f->>'tipo' = 'grupo' then (select coalesce(sum((t->>'importeCent')::bigint), 0) from jsonb_array_elements(f->'trabajadores') t)
                             else (f->>'importeCent')::bigint end), 0) into v_pdf_base from jsonb_array_elements(v_pdf->'filas') f;
    select coalesce(sum((s->>'cent')::bigint), 0) into v_pdf_sup from jsonb_array_elements(coalesce(v_pdf->'suplidos', '[]'::jsonb)) s;
    if v_pdf_base <> v_base or v_pdf_sup <> v_sup then
      raise exception 'El PDF de la factura del cliente % no dice lo mismo que sus líneas (% € de base en el PDF y % € en las líneas): no se emite.', v_cli,
        public._conta_qbo_eur(v_pdf_base), public._conta_qbo_eur(v_base) using errcode = '23514';
    end if;
    -- Su ficha: con NIF y dirección (los datos obligatorios del Reglamento de facturación).
    select p.id into v_party from public.conta_cobro_cliente c join public.party p on p.id = c.party_id and p.account_id = v_cuenta
     where c.company_id = p_company and c.codigo_cliente = v_cli limit 1;
    if v_party is null then raise exception 'El cliente % no tiene ficha en Sumied con ese código: no se emite.', v_cli using errcode = '23514'; end if;
    select p.tax_id, f.fiscal_street, f.fiscal_postal_code, f.fiscal_city into v_fis from public.party p left join public.customer_fiscal f on f.party_id = p.id where p.id = v_party;
    if coalesce(btrim(v_fis.tax_id), '') = '' or coalesce(btrim(v_fis.fiscal_street), '') = '' or coalesce(btrim(v_fis.fiscal_postal_code), '') = '' or coalesce(btrim(v_fis.fiscal_city), '') = '' then
      raise exception 'Al cliente % le falta % en su ficha: no se emite.', v_cli,
        case when coalesce(btrim(v_fis.tax_id), '') = '' then 'el NIF' else 'la dirección' end using errcode = '23514';
    end if;
    -- R23d · La 521 de cada suplido: la elegida, o la del cliente que se sabe sin preguntar (o se abrirá una nueva).
    for v_s in select * from jsonb_array_elements(coalesce(v_x->'suplidos', '[]'::jsonb)) loop
      perform public._conta_qbo_cuenta_suplido(p_company, v_party, (v_s->>'cent')::bigint, nullif(v_s->>'cuenta_id', '')::uuid, false, v_quien);
    end loop;
    v_n := v_n + 1; v_cent := v_cent + v_suma;
  end loop;

  -- El lote contra el visto bueno de QBO (salvo la prueba y salvo en el trabajo, que lo comprobó entero al empezar): lo emitido,
  -- este lote y lo que queda fuera dan lo mismo.
  if not p_prueba and v_trabajo is null then
    select count(*), coalesce(sum(round(i.total * 100)), 0) into v_n_ya, v_cent_ya
      from public.conta_factura_sumied_emitida e join public.customer_invoice i on i.id = e.invoice_id
     where e.company_id = p_company and e.mes = p_mes and e.serie = p_serie;
    select count(*), coalesce(sum((x->>'total_cent')::bigint), 0) into v_n_fuera, v_cent_fuera from jsonb_array_elements(coalesce(p_fuera, '[]'::jsonb)) x;
    if exists (select 1 from jsonb_array_elements(coalesce(p_fuera, '[]'::jsonb)) x where nullif(btrim(x->>'porque'), '') is null) then
      raise exception 'Cada factura que queda fuera lleva su porqué.' using errcode = '22023';
    end if;
    if v_n_ya + v_n + v_n_fuera <> v_vb.facturas or v_cent_ya + v_cent + v_cent_fuera <> round(v_vb.total * 100) then
      raise exception 'Lo emitido (% facturas, % €), este lote (%, % €) y lo que queda fuera (%, % €) no dan el visto bueno de QBO de la serie % (% facturas, % €): no se emite.',
        v_n_ya, public._conta_qbo_eur(v_cent_ya), v_n, public._conta_qbo_eur(v_cent), v_n_fuera, public._conta_qbo_eur(v_cent_fuera), p_serie, v_vb.facturas,
        public._conta_qbo_eur(round(v_vb.total * 100)::bigint) using errcode = '23514';
    end if;
  end if;

  -- En seco, aquí se vuelve: todo comprobado y nada escrito.
  if v_seco then return jsonb_build_object('ok', true, 'n', v_n, 'cent', v_cent); end if;

  -- La nota de la factura: el mes del servicio en palabras (QBO cobra a mes vencido: el de antes del de la factura).
  v_mes_serv := ((p_mes || '-01')::date - interval '1 month')::date;
  -- A03 · La autónoma no lleva nota: sus facturas de 2026 en Cegid no la llevan (Julio, 01/12: como factura ella).
  v_nota := case when v_retiene then null else 'Servicios de ' || (array['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'])[extract(month from v_mes_serv)::int]
            || ' de ' || extract(year from v_mes_serv)::int || '.' end;

  -- Emitir, una a una, con las piezas del cobro del G05.
  v_aj := public._conta_cobro_ajustes(p_company);
  v_705 := public._conta_cobro_cuenta(p_company, v_aj->>'cuenta_ingresos', 'Prestaciones de servicios', v_quien);
  select id into v_tipo from public.tax_rate where is_system and code = 'iva_general' and rate = 21 limit 1;
  if v_tipo is null then raise exception 'No encuentro el IVA general al 21 %%.' using errcode = '23514'; end if;
  insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
  values (v_cuenta, p_company, public._conta_cobro_cuenta(p_company, v_aj->>'cuenta_iva', 'IVA repercutido 21 %', v_quien), 'tax_rate', v_tipo::text, 'repercutido', 'manual')
  on conflict (company_id, entity, entity_id, role) do nothing;
  for v_x in select * from jsonb_array_elements(p_facturas) loop
    v_cli := (v_x->>'cliente')::int;
    select p.id into v_party from public.conta_cobro_cliente c join public.party p on p.id = c.party_id and p.account_id = v_cuenta
     where c.company_id = p_company and c.codigo_cliente = v_cli limit 1;
    perform public._conta_cobro_cuenta_cliente(p_company, v_party, v_quien);
    v_lin := '[]'::jsonb; v_fact := jsonb_build_object('lineas', '[]'::jsonb);
    for v_l in select * from jsonb_array_elements(v_x->'lineas') loop
      v_lin := v_lin || jsonb_build_array(jsonb_build_object('concepto', btrim(v_l->>'concepto'), 'cantidad', 1, 'precio', (v_l->>'base_cent')::numeric / 100,
        'descuento', 0, 'tipo_id', v_tipo, 'cuenta_id', v_705,
        -- A03 · La retención de la línea, si la lleva.
        'retencion_id', case when coalesce((v_l->>'retencion_cent')::bigint, 0) <> 0 then v_ret15 end));
      v_fact := jsonb_set(v_fact, '{lineas}', (v_fact->'lineas') || jsonb_build_array(jsonb_build_object('ivaCent', (v_l->>'iva_cent')::bigint)));
    end loop;
    v_g := public.conta_venta_guardar(p_company, null, jsonb_build_object('cliente_id', v_party, 'fecha', v_hoy, 'serie', p_serie,
      'notas', v_nota), v_lin, v_quien);
    v_id := (v_g->>'id')::uuid;
    v_total := public._conta_cobro_cuota_exacta(v_id, v_fact, (v_g->>'total')::numeric);
    -- R23d · Los suplidos, cada uno con su 521 (la del cliente o una nueva de la 5210 «Suplidos <cliente>»).
    v_pos := 0;
    for v_s in select * from jsonb_array_elements(coalesce(v_x->'suplidos', '[]'::jsonb)) loop
      v_pos := v_pos + 1;
      v_cta521 := public._conta_qbo_cuenta_suplido(p_company, v_party, (v_s->>'cent')::bigint, nullif(v_s->>'cuenta_id', '')::uuid, true, v_quien);
      insert into public.customer_invoice_suplido (account_id, company_id, invoice_id, position, concept, amount, company_account_id)
      values (v_cuenta, p_company, v_id, v_pos, btrim(v_s->>'frase'), (v_s->>'cent')::numeric / 100, v_cta521);
      v_total := v_total + (v_s->>'cent')::numeric / 100;
    end loop;
    -- Respuesta 6, punto 1: lo cobrado de esa factura, contado como en la primera comprobación (sin las deshechas).
    select c.cent into v_suma from public._conta_qbo_cobrado_de(p_company, p_mes, p_serie, v_cli, array(select jsonb_array_elements_text(v_x->'cobros')), false) c;
    if round(v_total * 100) <> v_suma then
      raise exception 'La factura del cliente % saldría por % € y sus cobros son % €: no se emite nada.', v_cli, public._conta_qbo_eur(round(v_total * 100)::bigint), public._conta_qbo_eur(v_suma) using errcode = '23514';
    end if;
    -- Este encargo no envía nada a Hacienda: si la empresa usara Verifactu, para.
    v_k := public.verifactu_comprobar(v_id);
    if coalesce((v_k->>'va')::boolean, false) then
      raise exception 'Esta empresa envía sus facturas a Verifactu: este paso no envía nada a Hacienda. No se emite nada.' using errcode = '23514';
    end if;
    v_e := public.conta_venta_emitir(v_id, v_quien);
    if (v_e->>'total')::numeric <> v_total then
      raise exception 'La factura del cliente % ha salido por % € y tenía que salir por % €: no se emite nada.', v_cli, v_e->>'total', v_total using errcode = '23514';
    end if;
    select number_text into v_numero from public.customer_invoice where id = v_id;
    insert into public.conta_factura_sumied_emitida (company_id, account_id, mes, serie, cliente, invoice_id, prueba, emitida_por, pdf_datos)
    values (p_company, v_cuenta, p_mes, p_serie, v_cli, v_id, p_prueba, v_quien,
            jsonb_build_object('filas', v_x->'pdf'->'filas', 'pago', v_x->'pdf'->'pago', 'pagado', v_x->'pdf'->'pagado', 'codigo', v_cli,
                               'suplidos', coalesce(v_x->'suplidos', '[]'::jsonb), 'mes_servicio', public._conta_qbo_mes_palabras(v_mes_serv)));
    insert into public.conta_gc_cobro_factura (company_id, account_id, gc_id, invoice_id)
    select p_company, v_cuenta, c, v_id from jsonb_array_elements_text(v_x->'cobros') c;
    v_hechas := v_hechas || jsonb_build_array(jsonb_build_object('cliente', v_cli, 'factura', v_id, 'numero', v_numero, 'fecha', v_hoy, 'total_cent', round(v_total * 100)));
  end loop;
  update public.conta_factura_sumied_mes set emitida_at = coalesce(emitida_at, now()), emitida_por = coalesce(emitida_por, v_quien) where company_id = p_company and mes = p_mes;
  return jsonb_build_object('emitidas', v_hechas, 'n', jsonb_array_length(v_hechas),
    'frase', format('Emitidas %s %s de la serie %s de %s: de la %s a la %s, %s €.', jsonb_array_length(v_hechas),
      case when jsonb_array_length(v_hechas) = 1 then 'factura' else 'facturas' end, p_serie, p_mes,
      v_hechas->0->>'numero', v_hechas->-1->>'numero', public._conta_qbo_eur(v_cent)));
end $$;

create or replace function public._conta_qbo_contasimple_cobros(p_company uuid, p_mes text)
returns table (gc_id text, fecha date, cent bigint, cliente int, party_id uuid, nombre text, porque text, iban text)
language sql stable security definer set search_path = public as $$
  with c as (
    select g.gc_id, g.fecha, round(g.importe * 100)::bigint cent, coalesce(s.gc_cliente_id, m.gc_cliente_id) gc_cliente, s.nombre sus,
           -- La cuenta del mandato, oculta como en el PDF de QBO (_shared/facturaQboPdf.ts · ibanOculto).
           case when right(regexp_replace(coalesce(m.cuenta_final, ''), '\s', '', 'g'), 4) <> '' then
             'IBAN ' || coalesce(nullif(left(upper(btrim(coalesce(m.cuenta_pais, ''))), 2), ''), '••') || '•• •••• •••• •••• •••• '
             || repeat('•', 4 - length(right(regexp_replace(m.cuenta_final, '\s', '', 'g'), 4))) || right(regexp_replace(m.cuenta_final, '\s', '', 'g'), 4) end iban,
           coalesce((select e.concepto from public.conta_cegid_concepto_elegido e where e.company_id = g.company_id and e.que = 'cobro' and e.gc_id = g.gc_id limit 1),
                    (select e.concepto from public.conta_cegid_concepto_elegido e where e.company_id = g.company_id and e.que = 'suscripcion' and e.gc_id = g.suscripcion_gc_id limit 1)) elegido
      from public.conta_gc_cobro g
      left join public.conta_gc_suscripcion s on s.company_id = g.company_id and s.gc_id = g.suscripcion_gc_id
      left join public.conta_gc_mandato m on m.company_id = g.company_id and m.gc_id = g.mandato_gc_id
     where g.company_id = p_company and to_char(g.fecha, 'YYYY-MM') = p_mes and g.estado in ('confirmed', 'paid_out')
       and not exists (select 1 from public.conta_cegid_incidencia i where i.company_id = g.company_id and i.gc_cobro_id = g.gc_id and i.estado = 'mandada')
       and not exists (select 1 from public.conta_gc_cobro_factura f where f.company_id = g.company_id and f.gc_id = g.gc_id)
  ), cs as (
    -- A03 · El concepto de Contasimple de la empresa: el 0016 en QBO, el 0012 en el Cegid de la autónoma.
    select c.* from c where coalesce(c.elegido = (select x.codigo from public._conta_qbo_contasimple_de(p_company) x), upper(coalesce(c.sus, '')) ~ 'CONTA ?SIMPLE')
  ), cli as (
    select cs.gc_id, count(distinct k.party_id) n, min(k.party_id::text)::uuid party, min(k.codigo_cliente) codigo, count(distinct k.codigo_cliente) ncod
      from cs left join public.conta_cobro_cliente k on k.company_id = p_company and k.gc_cliente_id = cs.gc_cliente and k.party_id is not null
     group by cs.gc_id
  )
  select cs.gc_id, cs.fecha, cs.cent,
         case when cli.n = 1 and cli.ncod = 1 then cli.codigo end,
         case when cli.n = 1 then cli.party end,
         coalesce((select coalesce(nullif(btrim(f.legal_name), ''), p.name) from public.party p left join public.customer_fiscal f on f.party_id = p.id where p.id = cli.party and cli.n = 1),
                  (select gcl.nombre from public.conta_gc_cliente gcl where gcl.company_id = p_company and gcl.gc_id = cs.gc_cliente), 'Un cobro de GoCardless'),
         case when cli.n = 0 then 'Falta saber de quién es: el cliente de GoCardless no está atado a una ficha (en «Clientes y cuotas»).'
              when cli.n > 1 then 'El cliente de GoCardless está atado a varias fichas: elige la suya en «Clientes y cuotas».'
              when cli.ncod <> 1 then 'Su ficha no tiene código de cliente de Cegid.'
              when cs.cent - round(cs.cent / 1.21) <> round(round(cs.cent / 1.21) * 0.21) then 'Ninguna base con el IVA del 21 % da el cobro al céntimo.' end,
         cs.iban
    from cs join cli on cli.gc_id = cs.gc_id
$$;

create or replace function public.conta_qbo_contasimple_del_mes(p_company uuid, p_mes text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid; v_serv text; v_fact jsonb; v_fuera jsonb; v_nombre text; v_con_mes boolean;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes va como AAAA-MM.' using errcode = '22023'; end if;
  v_serv := public._conta_qbo_mes_palabras(((p_mes || '-01')::date - interval '1 month')::date);
  -- A03 · Cómo se llama su línea en cada empresa: «Contasimple · <mes>» en QBO; «SOFTWARE CONTASIMPLE», sin mes, en la autónoma.
  select x.nombre, x.con_mes into v_nombre, v_con_mes from public._conta_qbo_contasimple_de(p_company) x;
  with k (gc_id, fecha, cent, base_cent, cliente, nombre, porque, iban, via) as (
  -- Las cuotas de Contasimple cobradas por GoCardless (no van a Cegid).
  select c0.gc_id, c0.fecha, c0.cent, round(c0.cent / 1.21)::bigint, c0.cliente, c0.nombre, c0.porque, c0.iban, 'gc'
    from public._conta_qbo_contasimple_cobros(p_company, p_mes) c0
  union all
  -- R23u · Y las líneas de la serie 3 mandadas a Cegid (un cobro del banco o con tarjeta que QBO dijo que es Contasimple, o una
  -- cuota mandada antes de facturar con Sumied): vivas, sin factura y sin «No se factura». Su base es la mandada.
  select i.gc_cobro_id,
         coalesce(g.fecha, b.fecha, (select (t.pagado_en at time zone 'Europe/Madrid')::date from public.conta_banco_cobro_tarjeta t
                                     where t.company_id = i.company_id and public._conta_qbo_clave_tpv(t.pagado_en, t.importe) = regexp_replace(i.gc_cobro_id, ':l\d+$', '') limit 1),
                  (i.mandada_at at time zone 'Europe/Madrid')::date),
         round(i.total * 100)::bigint, round(i.base * 100)::bigint, i.cliente,
         coalesce((select coalesce(nullif(btrim(f.legal_name), ''), p.name) from public.conta_cobro_cliente c join public.party p on p.id = c.party_id
                    left join public.customer_fiscal f on f.party_id = p.id where c.company_id = i.company_id and c.codigo_cliente = i.cliente limit 1), 'Cliente ' || i.cliente),
         case when i.base is null then 'Sumied no tiene guardada la base de su línea.'
              when round(i.total * 100) - round(i.base * 100) <> round(round(i.base * 100) * 0.21) then 'Su base y su total no dan el IVA del 21 % redondeado en la línea.' end,
         null, case when i.gc_cobro_id like 'tpv:%' then 'tarjeta' when i.gc_cobro_id like 'mov:%' then 'banco' else 'gc' end
    from public.conta_cegid_incidencia i
    left join public.conta_gc_cobro g on g.company_id = i.company_id and g.gc_id = i.gc_cobro_id
    left join public.conta_banco_cobro b on b.company_id = i.company_id and i.gc_cobro_id like 'mov:%' and b.movement_id::text = i.movement_id::text
   where i.company_id = p_company and i.mes = p_mes and i.serie = '3' and i.estado in ('mandando', 'mandada') and i.numero_factura is null
     and not exists (select 1 from public.conta_gc_cobro_factura gf where gf.company_id = i.company_id and gf.gc_id = i.gc_cobro_id)
     and not exists (select 1 from public.conta_factura_correccion c where c.company_id = i.company_id and c.mes = (p_mes || '-01')::date and c.serie = '3'
                       and c.cliente = i.cliente and c.clave = i.gc_cobro_id and c.tipo = 'no_se_factura' and c.deshecho_at is null)
  )
  select (select coalesce(jsonb_agg(x order by x->>'orden'), '[]'::jsonb) from (
    select jsonb_build_object('orden', lpad(k.cliente::text, 9, '0'), 'cliente', k.cliente, 'nombre', min(k.nombre),
      'cobros', jsonb_agg(k.gc_id order by k.fecha, k.gc_id),
      'lineas', jsonb_agg(jsonb_build_object('concepto', case when v_con_mes then v_nombre || ' · ' || v_serv else v_nombre end, 'base_cent', k.base_cent, 'iva_cent', k.cent - k.base_cent) order by k.fecha, k.gc_id),
      'suplidos', '[]'::jsonb,
      'total_cent', sum(k.cent),
      -- Lo que pinta su PDF: una fila por cobro; la forma de pago, la de sus cobros (la domiciliación con su cuenta oculta, la
      -- transferencia o la tarjeta; «Varias formas» si son distintas), pagada el día del último cobro.
      'pdf', jsonb_build_object(
        'filas', jsonb_agg(jsonb_build_object('tipo', 'linea', 'nombre', v_nombre, 'mes', case when v_con_mes then v_serv end, 'explicacion', null, 'cantidad', 1,
                                              'precioCent', k.base_cent, 'importeCent', k.base_cent) order by k.fecha, k.gc_id),
        'pago', case when count(distinct k.via) > 1 then jsonb_build_object('forma', 'Varias formas', 'detalle', null)
                     when min(k.via) = 'banco' then jsonb_build_object('forma', 'Transferencia bancaria', 'detalle', null)
                     when min(k.via) = 'tarjeta' then jsonb_build_object('forma', 'Tarjeta', 'detalle', null)
                     else jsonb_build_object('forma', 'Domiciliación bancaria SEPA', 'detalle', case when count(distinct k.iban) = 1 then min(k.iban) end) end,
        'pagado', jsonb_build_object('fecha', max(k.fecha), 'cent', sum(k.cent)))) x
      from k where k.porque is null group by k.cliente) t),
         (select coalesce(jsonb_agg(jsonb_build_object('gc_id', k.gc_id, 'nombre', k.nombre, 'total_cent', k.cent, 'porque', k.porque) order by k.nombre), '[]'::jsonb)
    from k where k.porque is not null)
    into v_fact, v_fuera;
  return jsonb_build_object('facturas', (select coalesce(jsonb_agg(f - 'orden'), '[]'::jsonb) from jsonb_array_elements(v_fact) f), 'fuera', v_fuera,
    'n', jsonb_array_length(v_fact), 'cent', (select coalesce(sum((f->>'total_cent')::bigint), 0) from jsonb_array_elements(v_fact) f), 'mes_servicio', v_serv);
end $$;

-- Los permisos, como estaban (create or replace los conserva; se dicen otra vez por si acaso).
revoke all on function public._conta_venta_cifras(uuid) from public, anon, authenticated;
revoke all on function public.conta_venta_guardar(uuid, uuid, jsonb, jsonb, text) from public, anon;
grant execute on function public.conta_venta_guardar(uuid, uuid, jsonb, jsonb, text) to authenticated;
