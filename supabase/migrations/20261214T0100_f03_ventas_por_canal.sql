-- supabase/migrations/20261214T0100_f03_ventas_por_canal.sql
--
-- F03 · Las ventas de cada canal, a su cuenta (como ERP10). Julio, 07/12: «ok» a la maqueta F03 y «si octubre hay que
-- cambiarlo y hacerlo bien». Hasta hoy la factura del día del TPV llevaba todas las ventas a una sola cuenta, la 700 de
-- la hoja; en ERP10 FRANGO las lleva a la 705 de cada canal (local, Glovo, Uber, Just Eat). Plan:
-- claude/plan_frango_erp10_a_sumied_07-12.md (proyecto). Cambia ESTRUCTURA y FUNCIONES; los datos de FRANGO van en la 0101.
--
--   1. conta_tpv_canal_cuenta: a qué cuenta de ventas (grupo 7) van las ventas de cada canal, por empresa. El canal es
--      el de la factura del TPV («local» si no lo trae). Sin fila, como hasta hoy: la 700 de la hoja.
--   2. _conta_tpv_propuesta: las ventas, una línea por cuenta, con la base de las facturas de cada canal (la misma que
--      suma el IVA: el total no cambia). Sin ninguna cuenta por canal, la línea de siempre, igual que hoy.
--   3. conta_tpv_canales / conta_tpv_canales_guardar: leer y guardar (ventana «A qué cuenta va cada forma de pago»,
--      bloque «Las ventas de cada canal»).
--   4. conta_tpv_dia_ejemplo: también con las cuentas de canal que se están eligiendo ({que: 'ventas', canal, cuenta_id}
--      en p_cuentas), sin guardar nada.
--   5. _conta_tpv_ventas_canal_rehacer: rehace, en los asientos ya validados de la factura del día de una empresa entre
--      dos fechas, las líneas de ventas con la cuenta de su canal. Solo desde una tanda. Comprueba antes: que el asiento
--      no salió a ERP10, que el IVA del periodo no está presentado y que el resto de líneas es el que propone hoy la base
--      (si no, no toca nada). Guarda las líneas de antes y la cadena de huellas de antes en conta_tpv_ventas_rehecha; la
--      cadena se vuelve a encadenar desde el primer asiento cambiado (como la F01) y tiene que quedar íntegra.
-- cambia: public._conta_tpv_propuesta · prueba: supabase/staging/sql/20261214_f03_ventas_por_canal_prueba.sql
-- cambia: public.conta_tpv_dia_ejemplo · prueba: supabase/staging/sql/20261214_f03_ventas_por_canal_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20261214T0100_f03_ventas_por_canal.down.sql

-- 1 · La tabla ---------------------------------------------------------------------------
create table if not exists public.conta_tpv_canal_cuenta (
  id                 uuid primary key default gen_random_uuid(),
  account_id         uuid not null references public.accounts(id) on delete cascade,
  company_id         uuid not null references public.company(id) on delete cascade,
  canal              text not null check (btrim(canal) <> ''),
  company_account_id uuid not null references public.company_account(id) on delete restrict,
  created_at         timestamptz not null default now(),
  created_by_name    text,
  constraint conta_tpv_canal_cuenta_uno unique (company_id, canal)
);
comment on table public.conta_tpv_canal_cuenta is
  'F03: a qué cuenta de ventas (grupo 7) van las ventas del TPV de cada canal (el de la factura; «local» si no lo trae), por empresa. Sin fila, a la 700 de la hoja.';
drop trigger if exists trg_conta_tpv_canal_cuenta_misma_cuenta on public.conta_tpv_canal_cuenta;
create trigger trg_conta_tpv_canal_cuenta_misma_cuenta before insert or update on public.conta_tpv_canal_cuenta for each row execute function public.conta_misma_cuenta();
alter table public.conta_tpv_canal_cuenta enable row level security;
revoke all on public.conta_tpv_canal_cuenta from public, anon, authenticated;
grant all on public.conta_tpv_canal_cuenta to service_role;
grant select on public.conta_tpv_canal_cuenta to authenticated;
drop policy if exists conta_tpv_canal_cuenta_select on public.conta_tpv_canal_cuenta;
create policy conta_tpv_canal_cuenta_select on public.conta_tpv_canal_cuenta for select using (account_id = any ((select public.current_user_account_ids())::uuid[]));

-- El respaldo de lo rehecho.
create table if not exists public.conta_tpv_ventas_rehecha (
  id            uuid primary key default gen_random_uuid(),
  account_id    uuid not null references public.accounts(id) on delete cascade,
  company_id    uuid not null references public.company(id) on delete cascade,
  lote          uuid not null,
  entry_id      uuid not null references public.journal_entry(id) on delete cascade,
  lineas_antes  jsonb not null,
  lineas_despues jsonb not null,
  cadena_antes  jsonb not null default '[]'::jsonb,
  motivo        text not null,
  quien         text not null,
  created_at    timestamptz not null default now()
);
comment on table public.conta_tpv_ventas_rehecha is
  'F03 · Cada factura del día cuyas ventas se rehicieron por canal: sus líneas de ventas antes y después y, en la primera del lote, la cadena de huellas de antes de cada asiento vuelto a encadenar.';
alter table public.conta_tpv_ventas_rehecha enable row level security;
revoke all on public.conta_tpv_ventas_rehecha from public, anon, authenticated;
grant all on public.conta_tpv_ventas_rehecha to service_role;

-- La cuenta del canal, y si una cuenta vale para las ventas de un canal.
create or replace function public._conta_tpv_canal_cuenta_de(p_company uuid, p_canal text)
returns uuid language sql stable security definer set search_path = public as $$
  select k.company_account_id from public.conta_tpv_canal_cuenta k join public.company_account a on a.id = k.company_account_id and a.company_id = k.company_id
   where k.company_id = p_company and k.canal = p_canal and a.status is distinct from 'cerrada'
$$;
revoke all on function public._conta_tpv_canal_cuenta_de(uuid, text) from public, anon, authenticated;

create or replace function public._conta_tpv_canal_cuenta_valida(p_company uuid, p_cuenta uuid, p_canal text)
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if coalesce(btrim(p_canal), '') = '' then raise exception 'Falta el canal.' using errcode = '22023'; end if;
  if not exists (select 1 from public.company_account where id = p_cuenta and company_id = p_company and status is distinct from 'cerrada') then
    raise exception 'La cuenta elegida para las ventas de «%» no es de esta empresa, o está cerrada.', p_canal using errcode = '22023';
  end if;
  if not exists (select 1 from public.company_account where id = p_cuenta and code like '7%') then
    raise exception 'Las ventas de «%» van a una cuenta de ventas (del grupo 7).', p_canal using errcode = '22023';
  end if;
end $$;
revoke all on function public._conta_tpv_canal_cuenta_valida(uuid, uuid, text) from public, anon, authenticated;

-- 2 · La propuesta del día -----------------------------------------------------------------
select public._respaldar_funcion('public._conta_tpv_propuesta(uuid)', '20261214T0100_f03_ventas_por_canal');
CREATE OR REPLACE FUNCTION public._conta_tpv_propuesta(p_dia uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_d public.conta_tpv_dia; v_programa text; v_ventas text; v_faltan text[] := '{}';
  v_lineas jsonb := '[]'::jsonb; v_t record; v_c record; v_tasa uuid; v_477 text;
  v_debe bigint := 0; v_haber bigint := 0; v_base bigint := 0; v_nif int; v_dev int; v_c_dev bigint; v_razones jsonb;
  v_rango text; v_contado text; v_partido jsonb; v_v record; v_sin_cuenta boolean;
  linea constant text := '{"local_id": null, "comun": true, "marca_id": null, "tercero_id": null, "documento": null, "iva": null, "retencion": null}';
begin
  select * into v_d from public.conta_tpv_dia where id = p_dia;
  if v_d.id is null then return jsonb_build_object('sin_propuesta', 'Ese día no está guardado.'); end if;
  v_programa := case v_d.programa when 'revo' then 'Revo' else v_d.programa end;
  v_rango := case when v_d.primer_numero = v_d.ultimo_numero then v_d.primer_numero::text else v_d.primer_numero || ' a ' || v_d.ultimo_numero end;

  -- Diez: las ventas de un TPV de fuera todavía no se envían (respuesta R05 · 1, §2).
  if exists (select 1 from public.conta_diez_envio_empresa z where z.company_id = v_d.company_id and z.account_id = v_d.account_id and z.enviar) then
    return jsonb_build_object('sin_propuesta', 'Esta empresa envía su contabilidad a Diez, y las ventas de un TPV de fuera todavía no se pueden enviar a Diez.');
  end if;

  -- La 700 de la hoja, como la propuesta de Folvy.
  select min(a.code) into v_ventas from public.company_account a
   where a.company_id = v_d.company_id and a.kind = 'template' and a.template_code = '700' and a.status is distinct from 'cerrada';
  -- F03: la 700 solo hace falta si algún canal del día no tiene su cuenta de ventas.
  select exists (select 1 from public.conta_tpv_documento d where d.dia_id = p_dia
                  and public._conta_tpv_canal_cuenta_de(v_d.company_id, coalesce(d.canal, 'local')) is null) into v_sin_cuenta;
  if v_ventas is null and v_sin_cuenta then v_faltan := v_faltan || 'Falta la cuenta de ventas (700) en el plan de la empresa.'::text; end if;

  -- Los cobros, por forma de pago y por el canal de su orden. «Deliverect» va siempre por canal.
  for v_c in
    with cob as (
      select c.forma, c.importe,
             coalesce((select d.canal from public.conta_tpv_documento d where d.dia_id = c.dia_id and d.orden = c.orden order by d.numero limit 1), 'local') as canal
        from public.conta_tpv_cobro c where c.dia_id = p_dia
    ), m as (
      select cob.*,
             (select a.code from public.conta_tpv_forma_cuenta f join public.company_account a on a.id = f.company_account_id and a.company_id = f.company_id
               where f.company_id = v_d.company_id and lower(f.forma) = lower(cob.forma) and f.canal = cob.canal and a.status is distinct from 'cerrada') as por_canal,
             (select a.code from public.conta_tpv_forma_cuenta f join public.company_account a on a.id = f.company_account_id and a.company_id = f.company_id
               where f.company_id = v_d.company_id and lower(f.forma) = lower(cob.forma) and f.canal is null and a.status is distinct from 'cerrada') as general,
             lower(cob.forma) = 'deliverect' as por_canales
        from cob
    )
    select forma, case when por_canales or por_canal is not null then canal end as canal,
           case when por_canales then por_canal else coalesce(por_canal, general) end as cuenta,
           round(sum(importe) * 100)::bigint as c
      from m group by 1, 2, 3 order by 1, 2
  loop
    if v_c.cuenta is null then
      v_faltan := v_faltan || format('Falta decir a qué cuenta va «%s»%s.', v_c.forma,
                                     case when v_c.canal is null then '' when v_c.canal = 'local' then ' en lo vendido en el local' else ' en los pedidos de ' || v_c.canal end);
      continue;
    end if;
    v_lineas := v_lineas || (linea::jsonb || jsonb_build_object(
      'cuenta', v_c.cuenta, 'debe', round(greatest(v_c.c, 0) / 100.0, 2), 'haber', round(greatest(-v_c.c, 0) / 100.0, 2),
      'concepto', 'Cobra ' || v_c.forma || case when v_c.canal is null then '' when v_c.canal = 'local' then ' · en el local' else ' · ' || v_c.canal end,
      'forma', v_c.forma, 'canal', v_c.canal));
    v_debe := v_debe + greatest(v_c.c, 0); v_haber := v_haber + greatest(-v_c.c, 0);
  end loop;

  -- El IVA, una línea por tipo, a la 477 de su tipo; la base suma las ventas.
  for v_t in
    select i.tipo, round(sum(i.base) * 100)::bigint as b, round(sum(i.cuota) * 100)::bigint as q, count(distinct i.documento_id)::int as n
      from public.conta_tpv_impuesto i join public.conta_tpv_documento d on d.id = i.documento_id
     where d.dia_id = p_dia group by i.tipo order by i.tipo
  loop
    v_base := v_base + v_t.b;
    select r.id into v_tasa from public.tax_rate r
     where r.tax_system = 'iva' and r.treatment = 'taxed' and r.rate = v_t.tipo and r.valid_to is null and (r.is_system or r.account_id = v_d.account_id)
     order by r.is_system, r.id limit 1;
    if v_tasa is null then
      v_faltan := v_faltan || format('No sé qué IVA es el %s %%: no es uno de los tipos de la empresa.', public.conta_numero_texto(v_t.tipo));
      continue;
    end if;
    select a.code into v_477 from public.company_account_link k join public.company_account a on a.id = k.company_account_id
     where k.company_id = v_d.company_id and k.entity = 'tax_rate' and k.entity_id = v_tasa::text and k.role = 'repercutido' and a.status is distinct from 'cerrada'
     order by a.code limit 1;
    if v_477 is null then
      v_faltan := v_faltan || format('Falta la cuenta del IVA repercutido al %s %%.', public.conta_numero_texto(v_t.tipo));
      continue;
    end if;
    v_lineas := v_lineas || (linea::jsonb || jsonb_build_object(
      'cuenta', v_477, 'debe', round(greatest(-v_t.q, 0) / 100.0, 2), 'haber', round(greatest(v_t.q, 0) / 100.0, 2),
      'concepto', 'IVA repercutido ' || public.conta_numero_texto(v_t.tipo) || ' %', 'tipo', v_t.tipo,
      'iva', jsonb_build_object('tipo_id', v_tasa, 'base', round(v_t.b / 100.0, 2), 'libro', 'issued', 'deducible', null, 'facturas', v_t.n)));
    v_haber := v_haber + greatest(v_t.q, 0); v_debe := v_debe + greatest(-v_t.q, 0);
  end loop;

  -- R07 · la factura del día y su cobro: la factura lleva «Clientes de contado» (la cuenta de «La factura del día va a»).
  select a.code into v_contado from public.conta_tpv_factura_cuenta f join public.company_account a on a.id = f.company_account_id and a.company_id = f.company_id
   where f.company_id = v_d.company_id and f.account_id = v_d.account_id and a.status is distinct from 'cerrada';
  if v_contado is null then v_faltan := v_faltan || 'Falta la cuenta de la factura del día.'::text; end if;
  if cardinality(v_faltan) > 0 then
    return jsonb_build_object('sin_propuesta', (select string_agg(x, ' ' order by o) from (select x, min(o) as o from unnest(v_faltan) with ordinality as u(x, o) group by x) z));
  end if;

  -- F03 · Las ventas, a la cuenta de su canal (conta_tpv_canal_cuenta); el canal sin cuenta, a la 700 de la hoja.
  --       Una línea por cuenta; sin ninguna cuenta por canal, la misma línea de siempre. La base de cada canal sale de
  --       sus facturas (conta_tpv_impuesto), la misma que suma el IVA: el total no cambia.
  for v_v in
    with c as (
      select coalesce(d.canal, 'local') as canal, sum(i.base) as base
        from public.conta_tpv_impuesto i join public.conta_tpv_documento d on d.id = i.documento_id
       where d.dia_id = p_dia group by 1
    )
    select coalesce(a.code, v_ventas) as cuenta, round(sum(c.base) * 100)::bigint as b,
           string_agg(case when c.canal = 'local' then 'en el local' else c.canal end, ', ' order by (c.canal <> 'local'), c.canal) as canales
      from c left join public.company_account a on a.id = public._conta_tpv_canal_cuenta_de(v_d.company_id, c.canal)
     group by 1 order by 1
  loop
    continue when v_v.b = 0;
    v_lineas := v_lineas || (linea::jsonb || jsonb_build_object(
      'cuenta', v_v.cuenta, 'debe', round(greatest(-v_v.b, 0) / 100.0, 2), 'haber', round(greatest(v_v.b, 0) / 100.0, 2),
      'concepto', 'Ventas del día · ' || case when exists (select 1 from public.conta_tpv_canal_cuenta k where k.company_id = v_d.company_id)
                                              then regexp_replace(v_v.canales, ', ([^,]*)$', ' y \1') || ' · ' else '' end || 'TPV ' || v_programa));
    v_haber := v_haber + greatest(v_v.b, 0); v_debe := v_debe + greatest(-v_v.b, 0);
  end loop;
  if v_debe <> v_haber then
    return jsonb_build_object('sin_propuesta', format('Lo cobrado (%s) y lo vendido (%s) no dan lo mismo: vuelve a subir los ficheros de ese día.',
                                                     public.conta_euros_exactos(v_debe / 100.0), public.conta_euros_exactos(v_haber / 100.0)));
  end if;

  v_partido := public._conta_dia_partir(v_lineas, v_contado);
  select count(*) filter (where cliente_nif is not null), count(*) filter (where total < 0), coalesce(round(sum(total) filter (where total < 0) * 100), 0)
    into v_nif, v_dev, v_c_dev from public.conta_tpv_documento where dia_id = p_dia;
  select jsonb_agg(r.j order by r.k) into v_razones from (
    select 1 as k, jsonb_build_object('decision', v_d.documentos || ' factura' || case when v_d.documentos = 1 then '' else 's' end || ' del TPV (' || v_programa || '), ' || public.conta_euros_exactos(v_d.total),
             'porque', 'las facturas son las del TPV, con su numeración (' || v_rango || '): Sumied no emite factura; van juntas en un asiento resumen del día, con base y cuota por tipo',
             'cita', 'RD 1624/1992 (Reglamento del IVA), art. 63.4') as j
    union all
    select 2, jsonb_build_object('decision', v_nif || ' factura' || case when v_nif = 1 then '' else 's' end || ' con NIF',
             'porque', 'van dentro del día, contadas; irán una a una al libro cuando la gestoría confirme la forma del rango') where v_nif > 0
    union all
    select 3, jsonb_build_object('decision', v_dev || ' devolución' || case when v_dev = 1 then '' else 'es' end || ' de ' || public.conta_euros_exactos(abs(v_c_dev) / 100.0),
             'porque', 'son facturas del TPV en negativo: restan en su día, menos venta y menos IVA', 'cita', 'Ley 37/1992, art. 80.Dos') where v_dev > 0
  ) r;

  return jsonb_build_object(
    'entrada', jsonb_build_object(
      'series', 1, 'fecha', v_d.dia, 'concepto', 'Factura del día · TPV ' || v_programa || ' · tickets ' || v_rango,
      'source_type', 'sales_day', 'source_id', v_d.id, 'confianza', 'seguro',
      'porque', v_d.documentos || ' factura' || case when v_d.documentos = 1 then '' else 's' end || ' del TPV, ' || case when v_d.primer_numero = v_d.ultimo_numero then 'la ' else 'de la ' end || replace(v_rango, ' a ', ' a la ')
                || ', cuadran con lo cobrado, al céntimo.',
      'razones', v_razones, 'party_id', null, 'documento', v_d.primer_numero || case when v_d.primer_numero = v_d.ultimo_numero then '' else '-' || v_d.ultimo_numero end),
    'lineas', v_partido->'factura',
    'cobro', jsonb_build_object(
      'entrada', jsonb_build_object('series', 1, 'fecha', v_d.dia, 'concepto', 'Cobro del día · TPV ' || v_programa,
        'source_type', 'sales_day_payment', 'source_id', v_d.id, 'confianza', 'seguro',
        'porque', 'Lo cobrado el día, por forma de pago, contra «Clientes de contado»: la deja a cero.', 'razones', '[]'::jsonb, 'party_id', null,
        'documento', v_d.primer_numero || case when v_d.primer_numero = v_d.ultimo_numero then '' else '-' || v_d.ultimo_numero end),
      'lineas', v_partido->'cobro'));
end
$function$;


-- 3 · Leer y guardar las cuentas de cada canal ------------------------------------------------
create or replace function public._conta_tpv_ventas_de(p_canal text)
returns text language sql immutable set search_path = public as $$
  select case when p_canal = 'local' then 'las ventas del local' else 'las ventas de ' || p_canal end
$$;
revoke all on function public._conta_tpv_ventas_de(text) from public, anon, authenticated;
create or replace function public.conta_tpv_canales(p_company uuid, p_mes date default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_acc uuid; v_mes date; v_r jsonb; v_700 record;
begin
  select account_id into v_acc from public.company where id = p_company;
  if v_acc is null or not (coalesce(auth.role(), '') = 'service_role' or public.belongs_to_account(v_acc)) then
    raise exception 'Esa empresa no está.' using errcode = 'P0002';
  end if;
  v_mes := date_trunc('month', coalesce(p_mes, (select max(dia) from public.conta_tpv_dia where company_id = p_company), current_date))::date;
  select a.id, a.code, a.name into v_700 from public.company_account a
   where a.company_id = p_company and a.kind = 'template' and a.template_code = '700' and a.status is distinct from 'cerrada' order by a.code limit 1;
  with v as (
    select coalesce(d.canal, 'local') as canal,
           sum(i.base) filter (where t.dia >= v_mes and t.dia < v_mes + interval '1 month') as en_mes
      from public.conta_tpv_dia t join public.conta_tpv_documento d on d.dia_id = t.id join public.conta_tpv_impuesto i on i.documento_id = d.id
     where t.company_id = p_company and t.account_id = v_acc
     group by 1
    union all
    select k.canal, null from public.conta_tpv_canal_cuenta k
     where k.company_id = p_company and not exists (select 1 from public.conta_tpv_documento d where d.company_id = p_company and coalesce(d.canal, 'local') = k.canal)
  )
  select coalesce(jsonb_agg(jsonb_build_object('canal', v.canal, 'en_mes', coalesce(v.en_mes, 0),
           'cuenta_id', a.id, 'cuenta', a.code, 'nombre', a.name) order by (v.canal <> 'local'), v.canal), '[]'::jsonb) into v_r
    from v left join public.company_account a on a.id = public._conta_tpv_canal_cuenta_de(p_company, v.canal);
  return jsonb_build_object('mes', v_mes, 'canales', v_r,
           'por_defecto', case when v_700.id is null then null else jsonb_build_object('cuenta_id', v_700.id, 'cuenta', v_700.code, 'nombre', v_700.name) end);
end $$;
comment on function public.conta_tpv_canales(uuid, date) is
  'F03 · Los canales de las ventas del TPV de una empresa (de sus facturas), lo vendido sin IVA en el mes y la cuenta de ventas de cada uno (sin cuenta: por_defecto, la 700).';
revoke all on function public.conta_tpv_canales(uuid, date) from public, anon;
grant execute on function public.conta_tpv_canales(uuid, date) to authenticated, service_role;

create or replace function public.conta_tpv_canales_guardar(p_company uuid, p_canales jsonb, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_acc uuid; v_c jsonb; v_cta uuid; v_quien text; v_hechas text[] := '{}'; v_n int := 0;
begin
  select account_id into v_acc from public.company where id = p_company;
  if v_acc is null or not public.belongs_to_account(v_acc) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_acc) then
    raise exception 'Solo un administrador o un encargado de la cuenta dice a qué cuenta van las ventas de cada canal.' using errcode = '42501';
  end if;
  if jsonb_typeof(coalesce(p_canales, 'null'::jsonb)) <> 'array' or jsonb_array_length(p_canales) = 0 then
    raise exception 'No hay ninguna cuenta que guardar.' using errcode = '22023';
  end if;
  v_quien := coalesce(nullif(trim(p_quien_nombre), ''), (select display_name from public.user_profiles where user_id = auth.uid() and account_id = v_acc limit 1));
  for v_c in select * from jsonb_array_elements(p_canales) loop
    v_cta := nullif(v_c ->> 'cuenta_id', '')::uuid;
    delete from public.conta_tpv_canal_cuenta where company_id = p_company and canal = v_c ->> 'canal';
    if v_cta is null then
      v_hechas := v_hechas || (public._conta_tpv_ventas_de(v_c ->> 'canal') || ' a la de ventas de siempre');
    else
      perform public._conta_tpv_canal_cuenta_valida(p_company, v_cta, v_c ->> 'canal');
      insert into public.conta_tpv_canal_cuenta (account_id, company_id, canal, company_account_id, created_by_name)
      values (v_acc, p_company, v_c ->> 'canal', v_cta, v_quien);
      v_hechas := v_hechas || (public._conta_tpv_ventas_de(v_c ->> 'canal') || ' a la ' || (select code || ' · ' || name from public.company_account where id = v_cta));
    end if;
    v_n := v_n + 1;
  end loop;
  return jsonb_build_object('guardadas', v_n,
           'texto', format('Guardado: %s.', array_to_string(v_hechas, '; ')) || ' Vale para los días que aún no están validados.');
end $$;
comment on function public.conta_tpv_canales_guardar(uuid, jsonb, text) is
  'F03 · Guarda a qué cuenta de ventas (grupo 7) van las ventas de cada canal: [{canal, cuenta_id}]; cuenta_id vacía = la 700 de siempre.';
revoke all on function public.conta_tpv_canales_guardar(uuid, jsonb, text) from public, anon;
grant execute on function public.conta_tpv_canales_guardar(uuid, jsonb, text) to authenticated;

-- 4 · El día de ejemplo, con las cuentas de canal que se eligen ---------------------------------
select public._respaldar_funcion('public.conta_tpv_dia_ejemplo(uuid,jsonb,uuid)', '20261214T0100_f03_ventas_por_canal');
CREATE OR REPLACE FUNCTION public.conta_tpv_dia_ejemplo(p_dia uuid, p_cuentas jsonb DEFAULT '[]'::jsonb, p_factura uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_d public.conta_tpv_dia; v_ventas uuid; v_falta record; v_p jsonb; v_res jsonb; v_c jsonb; v_cta uuid;
  v_sustitutas jsonb := '[]'::jsonb; v_contado_falta boolean := false; v_contado text;
begin
  select * into v_d from public.conta_tpv_dia where id = p_dia;
  if v_d.id is null or not public.belongs_to_account(v_d.account_id) then raise exception 'Ese día no está.' using errcode = 'P0002'; end if;
  if jsonb_typeof(coalesce(p_cuentas, '[]'::jsonb)) <> 'array' then raise exception 'Las cuentas van en una lista.' using errcode = '22023'; end if;
  if p_factura is not null and not exists (select 1 from public.company_account where id = p_factura and company_id = v_d.company_id and status is distinct from 'cerrada') then
    raise exception 'La cuenta elegida para la factura del día no es de esta empresa.' using errcode = '22023';
  end if;
  begin
    for v_c in select * from jsonb_array_elements(coalesce(p_cuentas, '[]'::jsonb)) where coalesce(value ->> 'que', '') <> 'ventas' loop
      delete from public.conta_tpv_forma_cuenta
       where company_id = v_d.company_id and lower(forma) = lower(v_c ->> 'forma') and canal is not distinct from nullif(v_c ->> 'canal', '');
      v_cta := nullif(v_c ->> 'cuenta_id', '')::uuid;
      if v_cta is not null then
        if not exists (select 1 from public.company_account where id = v_cta and company_id = v_d.company_id and status is distinct from 'cerrada') then
          raise exception 'La cuenta elegida para «%» no es de esta empresa.', v_c ->> 'forma' using errcode = '22023';
        end if;
        insert into public.conta_tpv_forma_cuenta (account_id, company_id, forma, canal, company_account_id, created_by_name)
        values (v_d.account_id, v_d.company_id, v_c ->> 'forma', nullif(v_c ->> 'canal', ''), v_cta, 'ejemplo');
      end if;
    end loop;
    -- F03 · Las cuentas de ventas de cada canal que se están eligiendo ({que: 'ventas', canal, cuenta_id} en p_cuentas),
    --       como si estuvieran guardadas (sin cuenta = la 700).
    for v_c in select * from jsonb_array_elements(coalesce(p_cuentas, '[]'::jsonb)) where value ->> 'que' = 'ventas' loop
      delete from public.conta_tpv_canal_cuenta where company_id = v_d.company_id and canal = v_c ->> 'canal';
      v_cta := nullif(v_c ->> 'cuenta_id', '')::uuid;
      if v_cta is not null then
        perform public._conta_tpv_canal_cuenta_valida(v_d.company_id, v_cta, v_c ->> 'canal');
        insert into public.conta_tpv_canal_cuenta (account_id, company_id, canal, company_account_id, created_by_name)
        values (v_d.account_id, v_d.company_id, v_c ->> 'canal', v_cta, 'ejemplo');
      end if;
    end loop;
    select id into v_ventas from public.company_account
     where company_id = v_d.company_id and kind = 'template' and template_code = '700' and status is distinct from 'cerrada' order by code limit 1;
    -- La factura del día: la que se está eligiendo, la guardada o, si no hay, una cualquiera en su lugar («sin cuenta»).
    if p_factura is not null then
      insert into public.conta_tpv_factura_cuenta (account_id, company_id, company_account_id, created_by_name)
      values (v_d.account_id, v_d.company_id, p_factura, 'ejemplo')
      on conflict (company_id) do update set company_account_id = excluded.company_account_id;
    elsif not exists (select 1 from public.conta_tpv_factura_cuenta where company_id = v_d.company_id) then
      -- En su lugar, una cuenta que el día no usa (ni ventas, ni IVA, ni la de una forma de pago): se enseña «sin cuenta».
      select a.id into v_cta from public.company_account a
       where a.company_id = v_d.company_id and a.status is distinct from 'cerrada' and length(a.code) >= 8 and a.code !~ '^(6|7|477)'
         and not exists (select 1 from public.conta_tpv_forma_cuenta k where k.company_id = v_d.company_id and k.company_account_id = a.id)
       order by a.code limit 1;
      if v_cta is not null then
        insert into public.conta_tpv_factura_cuenta (account_id, company_id, company_account_id, created_by_name) values (v_d.account_id, v_d.company_id, v_cta, 'ejemplo');
        v_contado_falta := true;
      end if;
    end if;
    select a.code into v_contado from public.conta_tpv_factura_cuenta f join public.company_account a on a.id = f.company_account_id where f.company_id = v_d.company_id;
    if v_ventas is not null then
      for v_falta in
        select distinct on (lower(x.forma), x.canal) x.forma, x.canal from public._conta_tpv_formas_de(v_d.company_id, array[p_dia]) x
         where public._conta_tpv_cuenta_de(v_d.company_id, x.forma, x.canal) is null
           and (x.canal is not null or not exists (
             select 1 from public.conta_tpv_forma_cuenta k where k.company_id = v_d.company_id and lower(k.forma) = lower(x.forma) and k.canal is not null))
      loop
        insert into public.conta_tpv_forma_cuenta (account_id, company_id, forma, canal, company_account_id, created_by_name)
        values (v_d.account_id, v_d.company_id, v_falta.forma, v_falta.canal, v_ventas, 'ejemplo');
        v_sustitutas := v_sustitutas || jsonb_build_object('forma', lower(v_falta.forma), 'canal', v_falta.canal);
      end loop;
    end if;
    v_p := public._conta_tpv_propuesta(p_dia);
    raise exception using errcode = 'RR007', message = 'deshacer el ejemplo';
  exception when sqlstate 'RR007' then
    null;
  end;

  if v_p ? 'sin_propuesta' then
    return jsonb_build_object('dia', v_d.dia, 'motivo', v_p ->> 'sin_propuesta', 'factura', null, 'cobro', null);
  end if;
  with uno as (
    select q.que, jsonb_agg(
             case when l ->> 'cuenta' = v_contado and v_contado_falta
                  then jsonb_build_object('cuenta', null, 'nombre', null, 'sin_cuenta', true, 'forma', 'Clientes de contado', 'canal', null, 'contado', true,
                                          'debe', (l ->> 'debe')::numeric, 'haber', (l ->> 'haber')::numeric, 'concepto', l ->> 'concepto')
                  when v_sustitutas @> jsonb_build_array(jsonb_build_object('forma', lower(l ->> 'forma'), 'canal', l -> 'canal'))
                  then jsonb_build_object('cuenta', null, 'nombre', null, 'sin_cuenta', true, 'forma', l ->> 'forma', 'canal', l -> 'canal', 'contado', false,
                                          'debe', (l ->> 'debe')::numeric, 'haber', (l ->> 'haber')::numeric, 'concepto', l ->> 'concepto')
                  else jsonb_build_object('cuenta', l ->> 'cuenta', 'sin_cuenta', false, 'forma', l ->> 'forma', 'canal', l -> 'canal', 'tipo', l -> 'tipo',
                                          'contado', l ->> 'cuenta' = v_contado,
                                          'nombre', (select a.name from public.company_account a where a.company_id = v_d.company_id and a.code = l ->> 'cuenta'),
                                          'debe', (l ->> 'debe')::numeric, 'haber', (l ->> 'haber')::numeric, 'concepto', l ->> 'concepto') end
             order by o) as lineas
      from (values ('factura', v_p -> 'lineas'), ('cobro', v_p -> 'cobro' -> 'lineas')) q(que, ls)
      cross join lateral jsonb_array_elements(coalesce(q.ls, '[]'::jsonb)) with ordinality as z(l, o)
     group by q.que
  )
  select jsonb_build_object('dia', v_d.dia, 'motivo', null,
           'primero', v_d.primer_numero, 'ultimo', v_d.ultimo_numero, 'facturas', v_d.documentos,
           'factura', (select jsonb_build_object('lineas', u.lineas,
                         'debe', (select sum((l ->> 'debe')::numeric) from jsonb_array_elements(u.lineas) l),
                         'haber', (select sum((l ->> 'haber')::numeric) from jsonb_array_elements(u.lineas) l)) from uno u where u.que = 'factura'),
           'cobro', (select jsonb_build_object('lineas', u.lineas,
                         'debe', (select sum((l ->> 'debe')::numeric) from jsonb_array_elements(u.lineas) l),
                         'haber', (select sum((l ->> 'haber')::numeric) from jsonb_array_elements(u.lineas) l)) from uno u where u.que = 'cobro'),
           'sin_cuenta', (select count(*) from uno u, jsonb_array_elements(u.lineas) l where (l ->> 'sin_cuenta')::boolean))
    into v_res;
  return v_res;
end $function$;

comment on function public.conta_tpv_dia_ejemplo(uuid, jsonb, uuid) is
  'R07 + F03 · Los dos asientos de un día de ejemplo con las cuentas que se están eligiendo (formas de pago; ventas de cada canal con que = ventas; y la factura del día), sin guardar nada.';

-- 5 · Rehacer las ventas de días ya validados (solo desde una tanda) --------------------------------
create or replace function public._conta_tpv_ventas_canal_rehacer(p_company uuid, p_desde date, p_hasta date, p_motivo text, p_quien text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_cuenta uuid; v_lote uuid := gen_random_uuid(); r record; v_p jsonb; v_nuevas jsonb; v_antes jsonb; v_resto_p jsonb; v_resto_a jsonb;
  v_l jsonb; v_pos int; v_tpl public.journal_line; v_desde bigint; v_cadena jsonb := '[]'; v_n int := 0; v_prev text; v_ids uuid[] := '{}';
begin
  if coalesce(btrim(p_motivo), '') = '' or coalesce(btrim(p_quien), '') = '' then raise exception 'F03: faltan el motivo y quién.' using errcode = '22023'; end if;
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null then raise exception 'F03: esa empresa no está.' using errcode = 'P0002'; end if;
  perform pg_advisory_xact_lock(hashtextextended('journal_entry_numero:' || p_company, 0));
  if public._conta_cadena_rota(p_company) <> 0 then
    raise exception 'F03: la cadena de huellas de la empresa ya estaba rota: no se cambia nada.' using errcode = '23514';
  end if;

  for r in
    select e.id, e.source_id, e.entry_date, e.chain_seq from public.journal_entry e
     where e.company_id = p_company and e.source_type = 'sales_day' and e.status = 'validado'
       and e.entry_date between p_desde and p_hasta
     order by e.entry_date
  loop
    if exists (select 1 from public.conta_erp10_salida_partida p where p.entry_id = r.id and p.estado = 'salida')
       or exists (select 1 from public.conta_erp10_envio v where v.entry_id = r.id) then
      raise exception 'F03: la factura del día del % ya salió a ERP10: no se cambia nada.', to_char(r.entry_date, 'DD/MM/YYYY') using errcode = '23514';
    end if;
    if public.conta_iva_presentado(p_company, r.entry_date) is not null then
      raise exception 'F03: el IVA del % ya está presentado: no se cambia nada.', to_char(r.entry_date, 'DD/MM/YYYY') using errcode = '23514';
    end if;
    v_p := public._conta_tpv_propuesta(r.source_id);
    if v_p ? 'sin_propuesta' then
      raise exception 'F03: el % no tiene propuesta (%): no se cambia nada.', to_char(r.entry_date, 'DD/MM/YYYY'), v_p ->> 'sin_propuesta' using errcode = '23514';
    end if;
    select coalesce(jsonb_agg(l order by l ->> 'cuenta'), '[]') into v_nuevas from jsonb_array_elements(v_p -> 'lineas') l where l ->> 'cuenta' like '7%';
    -- El resto de la factura del día tiene que ser el que propone hoy la base: si no, el día cambió y no se toca.
    select coalesce(jsonb_agg(jsonb_build_array(l ->> 'cuenta', (l ->> 'debe')::numeric, (l ->> 'haber')::numeric) order by l ->> 'cuenta', l ->> 'debe', l ->> 'haber'), '[]')
      into v_resto_p from jsonb_array_elements(v_p -> 'lineas') l where l ->> 'cuenta' not like '7%';
    select coalesce(jsonb_agg(jsonb_build_array(a.code, j.debit, j.credit) order by a.code, j.debit::text, j.credit::text), '[]')
      into v_resto_a from public.journal_line j join public.company_account a on a.id = j.company_account_id
     where j.entry_id = r.id and a.code not like '7%';
    if v_resto_p <> v_resto_a then
      raise exception 'F03: la factura del día del % no es la que propone hoy la base (fuera de las ventas): no se cambia nada.', to_char(r.entry_date, 'DD/MM/YYYY') using errcode = '23514';
    end if;
    select coalesce(jsonb_agg(to_jsonb(j) order by j.position), '[]') into v_antes
      from public.journal_line j join public.company_account a on a.id = j.company_account_id where j.entry_id = r.id and a.code like '7%';
    if (select coalesce(jsonb_agg(jsonb_build_array(a.code, j.debit, j.credit) order by a.code), '[]') from public.journal_line j join public.company_account a on a.id = j.company_account_id where j.entry_id = r.id and a.code like '7%')
       = (select coalesce(jsonb_agg(jsonb_build_array(l ->> 'cuenta', (l ->> 'debe')::numeric, (l ->> 'haber')::numeric) order by l ->> 'cuenta'), '[]') from jsonb_array_elements(v_nuevas) l) then
      continue;   -- ya está como propone la base
    end if;
    if (select sum(j.credit - j.debit) from public.journal_line j where j.id in (select (x ->> 'id')::uuid from jsonb_array_elements(v_antes) x))
       <> (select sum((l ->> 'haber')::numeric - (l ->> 'debe')::numeric) from jsonb_array_elements(v_nuevas) l) then
      raise exception 'F03: las ventas del % no suman lo mismo: no se cambia nada.', to_char(r.entry_date, 'DD/MM/YYYY') using errcode = '23514';
    end if;
    v_ids := v_ids || r.id;
    insert into public.conta_tpv_ventas_rehecha (account_id, company_id, lote, entry_id, lineas_antes, lineas_despues, motivo, quien)
    values (v_cuenta, p_company, v_lote, r.id, v_antes, v_nuevas, btrim(p_motivo), btrim(p_quien));
  end loop;

  if cardinality(v_ids) = 0 then
    return jsonb_build_object('lote', null, 'asientos', 0, 'reencadenados', 0);
  end if;

  -- La cadena de antes, desde el primer asiento cambiado.
  select min(chain_seq) into v_desde from public.journal_entry where id = any (v_ids);
  if v_desde is not null then
    select coalesce(jsonb_agg(jsonb_build_object('entry_id', o.id, 'chain_seq', o.chain_seq, 'prev_hash', o.prev_hash, 'hash', o.hash) order by o.chain_seq), '[]')
      into v_cadena from public.journal_entry o where o.company_id = p_company and o.chain_seq >= v_desde;
    update public.conta_tpv_ventas_rehecha set cadena_antes = v_cadena
     where id = (select id from public.conta_tpv_ventas_rehecha where lote = v_lote order by created_at, id limit 1);
  end if;

  -- Las líneas: fuera las de ventas de antes y dentro las de la base, detrás del resto, con lo demás de la primera de antes.
  alter table public.journal_line disable trigger trg_journal_line_inalterable;
  for r in select x.entry_id, x.lineas_antes, x.lineas_despues from public.conta_tpv_ventas_rehecha x where x.lote = v_lote loop
    v_tpl := jsonb_populate_record(null::public.journal_line, r.lineas_antes -> 0);
    delete from public.journal_line where id in (select (x ->> 'id')::uuid from jsonb_array_elements(r.lineas_antes) x);
    select coalesce(max(position), 0) into v_pos from public.journal_line where entry_id = r.entry_id;
    for v_l in select * from jsonb_array_elements(r.lineas_despues) loop
      v_pos := v_pos + 1;
      insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, concept,
                                       location_id, is_common, brand_id, party_id, document_ref, document_date, channel_id)
      values (v_tpl.account_id, v_tpl.company_id, r.entry_id, v_pos,
              (select id from public.company_account where company_id = p_company and code = v_l ->> 'cuenta'),
              (v_l ->> 'debe')::numeric, (v_l ->> 'haber')::numeric, v_l ->> 'concepto',
              v_tpl.location_id, v_tpl.is_common, v_tpl.brand_id, v_tpl.party_id, v_tpl.document_ref, v_tpl.document_date, v_tpl.channel_id);
      v_n := v_n + 1;
    end loop;
  end loop;
  alter table public.journal_line enable trigger trg_journal_line_inalterable;

  -- La cadena: desde el primer asiento cambiado, con la función de siempre (como la F01).
  if v_desde is not null then
    set constraints public.trg_journal_entry_valida_con_pdf immediate;
    alter table public.journal_entry disable trigger trg_journal_entry_inalterable;
    select hash into v_prev from public.journal_entry where company_id = p_company and chain_seq is not null and chain_seq < v_desde order by chain_seq desc limit 1;
    for r in select o.id from public.journal_entry o where o.company_id = p_company and o.chain_seq >= v_desde order by o.chain_seq loop
      update public.journal_entry set prev_hash = v_prev where id = r.id;
      update public.journal_entry set hash = public.journal_huella(v_prev, public.journal_entry_canonico(r.id)) where id = r.id returning hash into v_prev;
    end loop;
    alter table public.journal_entry enable trigger trg_journal_entry_inalterable;
    set constraints public.trg_journal_entry_valida_con_pdf deferred;
  end if;
  if public._conta_cadena_rota(p_company) <> 0 then
    raise exception 'F03: después del cambio la cadena de huellas no cuadra: no se cambia nada.' using errcode = '23514';
  end if;
  if exists (select 1 from public.journal_entry e where e.id = any (v_ids)
              and (select sum(debit) - sum(credit) from public.journal_line where entry_id = e.id) <> 0) then
    raise exception 'F03: un asiento rehecho no cuadra: no se cambia nada.' using errcode = '23514';
  end if;
  return jsonb_build_object('lote', v_lote, 'asientos', cardinality(v_ids), 'lineas', v_n,
                            'reencadenados', (select count(*) from public.journal_entry where company_id = p_company and v_desde is not null and chain_seq >= v_desde));
end $$;
comment on function public._conta_tpv_ventas_canal_rehacer(uuid, date, date, text, text) is
  'F03 · Rehace las líneas de ventas de las facturas del día ya validadas (entre dos fechas) con la cuenta de su canal, como las propone hoy la base. Nunca lo que salió a ERP10 ni con el IVA presentado; respaldo en conta_tpv_ventas_rehecha; la cadena de huellas, vuelta a encadenar y comprobada íntegra. Solo desde una tanda.';
revoke all on function public._conta_tpv_ventas_canal_rehacer(uuid, date, date, text, text) from public, anon, authenticated, service_role;
