-- supabase/migrations/20261129T1654_r23c_emitir.sql
--
-- R23 · PR 3 (respuesta 2, Julio 29/11): «Emitir». Sumied emite las facturas de QBO del mes, una por cliente y serie, con
-- las líneas de la revisión de QBO (R22) y la numeración que lleva QBO (R23 · PR 1). Solo después de retirar de Cegid lo
-- mandado del mes (PR 2) y con el visto bueno de QBO. Emitir es el punto sin vuelta atrás: con la primera factura, el mes
-- ya no se puede volver a mandar a Cegid.
--   1. conta_factura_sumied_emitida (NUEVA): qué factura de Sumied salió de cada cliente, serie y mes de la revisión de
--      QBO, y si fue la de prueba. La lista de QBO lee de aquí su número y su fecha. Una por cliente, serie y mes.
--   2. conta_qbo_emitir (AÑADE): emite un lote de facturas de una serie del mes, en una sola transacción (todas o
--      ninguna). Antes de escribir nada comprueba:
--        · quien emite es administrador o encargado de la cuenta, y la empresa tiene «Facturar con Sumied» encendido;
--        · el mes está retirado de Cegid y comprobado (ninguna línea sigue en Cegid);
--        · hay visto bueno de QBO de esa serie y mes;
--        · la numeración: la serie es de QBO y Cegid no va por delante (si va, no se emite nada);
--        · cada factura: su cliente tiene ficha con NIF y dirección; sus cobros son líneas retiradas de Cegid de ese mes,
--          cliente y serie, aún sin factura; y sus líneas (base + IVA al 21 %) dan exactamente lo cobrado, al céntimo;
--        · el lote, si no es la prueba: lo ya emitido + este lote + lo que queda fuera (con su porqué) dan exactamente el
--          número de facturas y el total del visto bueno de QBO.
--      Cada factura se hace con las mismas piezas que el cobro del G05: conta_venta_guardar (las cuentas 705, 477 y la 430
--      del cliente), la cuota de cada línea exacta (_conta_cobro_cuota_exacta) y conta_venta_emitir (número y asiento).
--      Si la empresa usara Verifactu, para: este encargo no envía nada a Hacienda. Después ata la factura a sus cobros
--      (conta_gc_cobro_factura) y, con la primera, apunta el mes como emitido (emitida_at).
-- No cambia ninguna fila al aplicarse. Nada en el camino del pedido. El real lo lanza Julio.
-- Vuelta atrás: supabase/vuelta-atras/20261129T1654_r23c_emitir.down.sql

-- 1 · Qué factura salió de cada cliente, serie y mes ----------------------------------------------------------------------------
create table if not exists public.conta_factura_sumied_emitida (
  company_id uuid not null references public.company(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  mes text not null check (mes ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  serie text not null,
  cliente int not null,
  invoice_id uuid not null unique references public.customer_invoice(id),
  prueba boolean not null default false,
  emitida_at timestamptz not null default now(),
  emitida_por text,
  primary key (company_id, mes, serie, cliente)
);
comment on table public.conta_factura_sumied_emitida is
  'R23 · La factura de Sumied que salió de cada cliente, serie y mes de la revisión de QBO (y si fue la de prueba). La lista de QBO lee de aquí su número y su fecha. Solo la escribe conta_qbo_emitir.';
alter table public.conta_factura_sumied_emitida enable row level security;
drop policy if exists conta_factura_sumied_emitida_leer on public.conta_factura_sumied_emitida;
create policy conta_factura_sumied_emitida_leer on public.conta_factura_sumied_emitida for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_factura_sumied_emitida from anon;
grant select on public.conta_factura_sumied_emitida to authenticated;
grant all on public.conta_factura_sumied_emitida to service_role;

-- 2 · Emitir ---------------------------------------------------------------------------------------------------------------------
-- Euros como los escribe Sumied («181,50»).
create or replace function public._conta_qbo_eur(p_cent bigint) returns text language sql immutable as $$
  select translate(to_char(p_cent / 100.0, 'FM999G999G990D00'), ',.', '.,') $$;

create or replace function public.conta_qbo_emitir(p_company uuid, p_mes text, p_serie text, p_facturas jsonb, p_fuera jsonb default '[]'::jsonb,
                                                   p_prueba boolean default false, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_cuenta uuid; v_quien text := coalesce(p_quien_nombre, public.conta_nombre_actor()); v_m public.conta_factura_sumied_mes;
  v_vb public.conta_factura_visto_bueno; v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_anio int;
  v_aj jsonb; v_705 uuid; v_tipo uuid; v_x jsonb; v_l jsonb; v_cli int; v_party uuid; v_fis record; v_cobros text[]; v_lin jsonb; v_fact jsonb;
  v_suma bigint; v_base bigint; v_iva bigint; v_n_ya int; v_cent_ya bigint; v_n_fuera int; v_cent_fuera bigint; v_n int; v_cent bigint;
  v_g jsonb; v_id uuid; v_total numeric; v_e jsonb; v_numero text; v_hechas jsonb := '[]'::jsonb; v_cegid int; v_sumied int; v_k jsonb;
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
  if v_m.retirada_at is null then raise exception 'Antes de emitir, se retira de Cegid lo mandado de %: «Retirar de Cegid y emitir».', p_mes using errcode = '23514'; end if;
  if coalesce(v_m.quedan_en_cegid, 1) <> 0 then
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
     where i.company_id = p_company and i.mes = p_mes and i.estado = 'mandada' and i.retirada_at is not null and i.cliente = v_cli and i.serie = p_serie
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
    if v_base + v_iva <> v_suma then
      raise exception 'La factura del cliente % saldría por % € y sus cobros son % €: no se emite.', v_cli, public._conta_qbo_eur(v_base + v_iva), public._conta_qbo_eur(v_suma) using errcode = '23514';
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
      'notas', 'Servicios de ' || p_mes || ', cobrados en ese mes.'), v_lin, v_quien);
    v_id := (v_g->>'id')::uuid;
    v_total := public._conta_cobro_cuota_exacta(v_id, v_fact, (v_g->>'total')::numeric);
    select coalesce(sum(round(i.total * 100)), 0) into v_suma from public.conta_cegid_incidencia i
     where i.company_id = p_company and i.mes = p_mes and i.gc_cobro_id in (select jsonb_array_elements_text(v_x->'cobros'));
    if round(v_total * 100) <> v_suma then
      raise exception 'La factura del cliente % saldría por % € y sus cobros son % €: no se emite nada.', v_cli, public._conta_qbo_eur(round(v_total * 100)::bigint), public._conta_qbo_eur(v_suma) using errcode = '23514';
    end if;
    -- Este encargo no envía nada a Hacienda: si la empresa usara Verifactu, para.
    v_k := public.verifactu_comprobar(v_id);
    if coalesce((v_k->>'va')::boolean, false) then
      raise exception 'Esta empresa envía sus facturas a Verifactu: este paso no envía nada a Hacienda. No se emite nada.' using errcode = '23514';
    end if;
    v_e := public.conta_venta_emitir(v_id, v_quien);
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
revoke all on function public._conta_qbo_eur(bigint) from public, anon;
revoke all on function public.conta_qbo_emitir(uuid, text, text, jsonb, jsonb, boolean, text) from public, anon;
grant execute on function public.conta_qbo_emitir(uuid, text, text, jsonb, jsonb, boolean, text) to authenticated;
