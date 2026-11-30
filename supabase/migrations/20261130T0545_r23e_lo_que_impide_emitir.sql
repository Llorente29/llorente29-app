-- supabase/migrations/20261130T0545_r23e_lo_que_impide_emitir.sql
--
-- R23e · Lo que impide emitir noviembre, de la revisión independiente (respuesta 6 al R23, 29/11). Sobre lo que dejó el R23d
-- (20261129T1850, ya aplicada):
--   1. conta_qbo_emitir (CAMBIA, misma firma):
--        · punto 1: la segunda comprobación del total de cada factura (después de la cuota exacta) cuenta solo las líneas
--          mandadas y retiradas de ese cliente y serie, como la primera. Antes sumaba también las deshechas (en noviembre
--          de QBO, 825 filas detrás de 275 de los 276 cobros) y no cuadraba casi ninguna factura;
--        · punto 10: la nota dice el mes del servicio en palabras («Servicios de octubre de 2026.»), no «Servicios de
--          2026-11»;
--        · puntos 2 y 4: en seco (conta.qbo_en_seco = 'si', solo desde conta_qbo_comprobar) hace todas las comprobaciones
--          sin pedir el mes retirado de Cegid y vuelve antes de escribir nada.
--   2. conta_qbo_comprobar (NUEVA): el lote entero en seco, antes de retirar de Cegid y antes de «Emitir solo esta para
--      probar»: cada factura por su lado (qué falla y de qué cliente) y después el lote contra el visto bueno de QBO. No
--      escribe nada.
-- No cambia ninguna fila al aplicarse. Nada en el camino del pedido.
--
-- cambia: public.conta_qbo_emitir · prueba: supabase/staging/sql/20261130_r23e_lo_que_impide_emitir_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20261130T0545_r23e_lo_que_impide_emitir.down.sql

-- 1 · Emitir las facturas de QBO ----------------------------------------------------------------------------------------------
select public._respaldar_funcion('public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)', '20261130T0545_r23e_lo_que_impide_emitir');
create or replace function public.conta_qbo_emitir(p_company uuid, p_mes text, p_serie text, p_facturas jsonb, p_fuera jsonb default '[]'::jsonb,
                                                   p_prueba boolean default false, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_cuenta uuid; v_quien text := coalesce(p_quien_nombre, public.conta_nombre_actor()); v_m public.conta_factura_sumied_mes;
  v_vb public.conta_factura_visto_bueno; v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_anio int;
  v_aj jsonb; v_705 uuid; v_tipo uuid; v_x jsonb; v_l jsonb; v_cli int; v_party uuid; v_fis record; v_cobros text[]; v_lin jsonb; v_fact jsonb;
  v_suma bigint; v_base bigint; v_iva bigint; v_n_ya int; v_cent_ya bigint; v_n_fuera int; v_cent_fuera bigint; v_n int; v_cent bigint;
  v_g jsonb; v_id uuid; v_total numeric; v_e jsonb; v_numero text; v_hechas jsonb := '[]'::jsonb; v_cegid int; v_sumied int; v_k jsonb;
  v_sup bigint; v_s jsonb; v_r jsonb; v_cta521 uuid; v_pos int;
  v_seco boolean := coalesce(current_setting('conta.qbo_en_seco', true), '') = 'si'; v_mes_serv date; v_nota text;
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
  -- El mes, retirado de Cegid y comprobado.
  select * into v_m from public.conta_factura_sumied_mes where company_id = p_company and mes = p_mes for update;
  -- En seco (antes de retirar de Cegid), lo de Cegid aún no está retirado: se comprueba todo lo demás.
  if v_seco then null;
  elsif v_m.retirada_at is null then raise exception 'Antes de emitir, se retira de Cegid lo mandado de %: «Retirar de Cegid y emitir».', p_mes using errcode = '23514'; end if;
  if not v_seco and coalesce(v_m.quedan_en_cegid, 1) <> 0 then
    raise exception 'En Cegid siguen % líneas de % sin retirar: no se emite hasta que no quede ninguna.', coalesce(v_m.quedan_en_cegid, 0), p_mes using errcode = '23514';
  end if;
  -- El visto bueno de QBO de esa serie y mes.
  select * into v_vb from public.conta_factura_visto_bueno where company_id = p_company and mes = (p_mes || '-01')::date and serie = p_serie and sustituido_at is null;
  if v_vb.id is null then raise exception 'Falta el visto bueno de QBO de la serie % de %.', p_serie, p_mes using errcode = '23514'; end if;
  -- La numeración: la serie de QBO y Cegid sin ir por delante.
  v_anio := extract(year from v_hoy)::int;
  if not exists (select 1 from public.invoice_series where company_id = p_company and code = p_serie and is_active and formato = '{año}/{serie}/{número}') then
    raise exception 'La serie % no tiene la numeración de QBO: vuelve a encender «Facturar con Sumied».', p_serie using errcode = '23514';
  end if;
  v_cegid := public._conta_cegid_ultimo(p_company, v_anio, p_serie);
  select last_number into v_sumied from public.customer_invoice_counter where company_id = p_company and series_code = p_serie and fiscal_year = v_anio;
  if v_cegid is not null and v_cegid > coalesce(v_sumied, 0) then
    raise exception 'En Cegid la serie % va por la %/%/% y Sumied esperaba seguir en la %/%/%: no se emite nada hasta aclararlo.',
      p_serie, v_anio, p_serie, v_cegid, v_anio, p_serie, coalesce(v_sumied, 0) + 1 using errcode = '23514';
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
    -- Sus cobros: líneas retiradas de Cegid de ese mes, cliente y serie, y aún sin factura.
    select count(*), coalesce(sum(round(i.total * 100)), 0) into v_n_ya, v_suma from public.conta_cegid_incidencia i
     where i.company_id = p_company and i.mes = p_mes and i.estado = 'mandada' and (i.retirada_at is not null or v_seco) and i.cliente = v_cli and i.serie = p_serie
       and i.gc_cobro_id = any (v_cobros);
    if v_n_ya <> array_length(v_cobros, 1) then
      raise exception 'Algún cobro de la factura del cliente % no es una línea retirada de Cegid de %, de ese cliente y de la serie %.', v_cli, p_mes, p_serie using errcode = '23514';
    end if;
    if exists (select 1 from public.conta_gc_cobro_factura where company_id = p_company and gc_id = any (v_cobros)) then
      raise exception 'Algún cobro de la factura del cliente % ya tiene factura.', v_cli using errcode = '23505';
    end if;
    -- Sus líneas: base + IVA al 21 %, que dan exactamente lo cobrado.
    v_base := 0; v_iva := 0;
    for v_l in select * from jsonb_array_elements(v_x->'lineas') loop
      if nullif(btrim(v_l->>'concepto'), '') is null then raise exception 'Una línea de la factura del cliente % no tiene concepto.', v_cli using errcode = '22023'; end if;
      if abs((v_l->>'iva_cent')::bigint - round((v_l->>'base_cent')::numeric * 0.21)) > 1 then
        raise exception 'Una línea de la factura del cliente % no lleva el IVA al 21 %%: no se emite.', v_cli using errcode = '23514';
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

  -- El lote contra el visto bueno de QBO (salvo la prueba): lo emitido, este lote y lo que queda fuera dan lo mismo.
  if not p_prueba then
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
    -- Respuesta 6, punto 1: solo las líneas mandadas y retiradas de ese cliente y serie, como la primera comprobación (las
    -- deshechas repiten el cobro).
    select coalesce(sum(round(i.total * 100)), 0) into v_suma from public.conta_cegid_incidencia i
     where i.company_id = p_company and i.mes = p_mes and i.estado = 'mandada' and i.retirada_at is not null and i.cliente = v_cli and i.serie = p_serie
       and i.gc_cobro_id in (select jsonb_array_elements_text(v_x->'cobros'));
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
    insert into public.conta_factura_sumied_emitida (company_id, account_id, mes, serie, cliente, invoice_id, prueba, emitida_por)
    values (p_company, v_cuenta, p_mes, p_serie, v_cli, v_id, p_prueba, v_quien);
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

-- 2 · El lote en seco, antes de retirar de Cegid y antes de la de prueba (respuesta 6, puntos 2 y 4) ------------------------------
-- Cada factura por su lado, con conta_qbo_emitir en seco (las mismas comprobaciones, sin escribir nada): qué falla y de qué
-- cliente. Si ninguna falla, el lote entero contra el visto bueno de QBO (con lo que queda fuera).
create or replace function public.conta_qbo_comprobar(p_company uuid, p_mes text, p_serie text, p_facturas jsonb, p_fuera jsonb default '[]'::jsonb,
                                                      p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_x jsonb; v_fallos jsonb := '[]'::jsonb; v_lote text;
begin
  if jsonb_typeof(p_facturas) <> 'array' or jsonb_array_length(p_facturas) = 0 then raise exception 'No hay ninguna factura que emitir.' using errcode = '22023'; end if;
  for v_x in select * from jsonb_array_elements(p_facturas) loop
    begin
      perform set_config('conta.qbo_en_seco', 'si', true);
      perform public.conta_qbo_emitir(p_company, p_mes, p_serie, jsonb_build_array(v_x), '[]'::jsonb, true, p_quien_nombre);
      perform set_config('conta.qbo_en_seco', '', true);
    exception when others then
      if sqlstate = '42501' or sqlstate = 'P0002' then raise; end if;
      v_fallos := v_fallos || jsonb_build_array(jsonb_build_object('cliente', (v_x->>'cliente')::int, 'porque', sqlerrm));
    end;
  end loop;
  if jsonb_array_length(v_fallos) = 0 then
    begin
      perform set_config('conta.qbo_en_seco', 'si', true);
      perform public.conta_qbo_emitir(p_company, p_mes, p_serie, p_facturas, coalesce(p_fuera, '[]'::jsonb), false, p_quien_nombre);
      perform set_config('conta.qbo_en_seco', '', true);
    exception when others then
      if sqlstate = '42501' or sqlstate = 'P0002' then raise; end if;
      v_lote := sqlerrm;
    end;
  end if;
  return jsonb_build_object('ok', jsonb_array_length(v_fallos) = 0 and v_lote is null, 'fallos', v_fallos, 'lote', v_lote,
    'frase', case when jsonb_array_length(v_fallos) > 0 then format('%s de %s facturas no se pueden emitir.', jsonb_array_length(v_fallos), jsonb_array_length(p_facturas))
                  when v_lote is not null then v_lote
                  else format('Comprobadas las %s facturas: se pueden emitir.', jsonb_array_length(p_facturas)) end);
end $$;
revoke all on function public.conta_qbo_comprobar(uuid, text, text, jsonb, jsonb, text) from public, anon;
grant execute on function public.conta_qbo_comprobar(uuid, text, text, jsonb, jsonb, text) to authenticated;
