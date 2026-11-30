-- supabase/migrations/20261130T2350_r23r_emitir_iva_linea_a_linea.sql
--
-- R23r · El IVA LÍNEA A LÍNEA en lo que emite Sumied para QBO (decisión de Julio, 30/11, 22:32, opción A): la cuota de cada
-- línea es su base al 21 %, redondeada en la línea, y la de la factura (y la 477 del asiento, que ya era la suma de las
-- cuotas de línea vía _conta_cobro_cuota_exacta) es su suma. conta_qbo_emitir admitía un céntimo de margen por línea (el
-- reparto de céntimos de r23/emitir.ts, que se quita): ahora la cuota de cada línea tiene que ser exactamente la suya.
-- Nada más cambia: la misma firma y el mismo cuerpo que la 0745 (comprobado: el md5 de prosrc en producción el 30/11,
-- f75849ec…, es el de la 0745), salvo esa comprobación.
-- cambia: public.conta_qbo_emitir · prueba: supabase/staging/sql/20261130_r23r_revisada_al_decidir_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20261130T2350_r23r_emitir_iva_linea_a_linea.down.sql (la de antes, desde su respaldo).

-- La de antes, guardada para la vuelta atrás.
select public._respaldar_funcion('public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)', '20261130T2350_r23r_emitir_iva_linea_a_linea');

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
    v_base := 0; v_iva := 0;
    for v_l in select * from jsonb_array_elements(v_x->'lineas') loop
      if nullif(btrim(v_l->>'concepto'), '') is null then raise exception 'Una línea de la factura del cliente % no tiene concepto.', v_cli using errcode = '22023'; end if;
      -- R23r · El IVA línea a línea (decisión de Julio, 30/11): la cuota de cada línea es su base al 21 %, redondeada, sin
      -- ningún céntimo de margen; la de la factura (y la 477 del asiento), su suma.
      if (v_l->>'iva_cent')::bigint <> round((v_l->>'base_cent')::numeric * 0.21) then
        raise exception 'Una línea de la factura del cliente % no lleva su IVA al 21 %% redondeado en la línea: no se emite.', v_cli using errcode = '23514';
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
    if v_base + v_iva + v_sup <> v_suma then
      raise exception 'La factura del cliente % saldría por % € y sus cobros son % €: no se emite.', v_cli, public._conta_qbo_eur(v_base + v_iva + v_sup), public._conta_qbo_eur(v_suma) using errcode = '23514';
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
  v_nota := 'Servicios de ' || (array['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'])[extract(month from v_mes_serv)::int]
            || ' de ' || extract(year from v_mes_serv)::int || '.';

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
        'descuento', 0, 'tipo_id', v_tipo, 'cuenta_id', v_705));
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
