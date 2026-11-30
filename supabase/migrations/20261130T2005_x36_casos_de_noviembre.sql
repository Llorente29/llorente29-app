-- supabase/migrations/20261130T2005_x36_casos_de_noviembre.sql
--
-- X36 (segunda pasada, 30/11) · Lo de noviembre de QBO que faltaba para subirlo a ERP10, ahora que la relación de cobros
-- y facturas está en main (R23f a R23n: conta_qbo_relacion_del_mes, en céntimos, con cada cobro repartido en sus partes).
-- Sobre la 20261129T1955 (misma tanda, aún sin aplicar en producción):
--
--   1. CADA FACTURA DE SUMIED, CON SU PDF (Julio, 30/11: «en los dos casos tiene que ir con el pdf adjunto»): la factura
--      de «Facturar el mes» y la simplificada. Si a una le falta el PDF guardado en Sumied (customer_invoice.pdf_path), no
--      sale nada del mes y se dice cuál. Las facturas de prueba no salen nunca.
--   2. LAS SIMPLIFICADAS DE LA SERIE S: la factura, tal cual la deja conta_venta_emitir (a la 430 de «Clientes varios»,
--      la 43000504 en QBO); su cobro, banco o TPV / esa misma 430 (la del asiento de la factura), y se apunta en ella.
--   3. LOS SUPLIDOS RECIBIDOS: sale el asiento que propone el R23m (572 / 555 de su titular), nunca una factura. Cuenta en
--      el cuadre y lo para el mismo freno.
--   4. LOS PAGOS DE FACTURAS QUE YA EXISTÍAN Y LOS PAGOS A CUENTA: solo el cobro, banco o TPV / 430 del cliente, una línea
--      por factura que paga (lo que dice la relación: conta_banco_decision_parte, la decisión «paga una factura» o el pago
--      con tarjeta que el CRM da por facturado), con «nº de factura-nombre».
--   5. CADA SERIE CON LO SUYO (Contasimple en la 3, la 4, la 1 y la S): el cuadre compara serie a serie, número de
--      facturas y céntimos.
--   6. EL CUADRE, AL CÉNTIMO CONTRA LA RELACIÓN: sin nada pendiente ni por emitir en la relación; lo cobrado que sube
--      (GoCardless, banco, tarjeta, facturas de antes, simplificadas y suplidos recibidos) = lo cobrado de la relación; y
--      las facturas de Sumied que suben = las de la relación, serie a serie. Si no cuadra, no sale nada del mes.
--
-- Los cobros sin resolver salen de la relación: cada cobro con algo «pendiente» se queda sin asiento, en «Pendiente de
-- revisar» con el porqué de la relación (no hay «pendientes de aplicar», Julio 29/11).
--
-- cambia: public._conta_erp10_factura_frenada(uuid,uuid) · prueba: supabase/staging/sql/20261130_x36_casos_de_noviembre_prueba.sql
-- cambia: public.conta_erp10_facturas_fuera_del_mes(uuid,date) · prueba: supabase/staging/sql/20261130_x36_casos_de_noviembre_prueba.sql
-- cambia: public._conta_x36_cobros_plan(uuid,date) · prueba: supabase/staging/sql/20261130_x36_casos_de_noviembre_prueba.sql
-- cambia: public._conta_x36_lo_del_mes(uuid,date) · prueba: supabase/staging/sql/20261130_x36_casos_de_noviembre_prueba.sql
-- cambia: public._conta_x36_cuadra(uuid,date) · prueba: supabase/staging/sql/20261130_x36_casos_de_noviembre_prueba.sql
-- cambia: public.conta_x36_del_mes(uuid,date) · prueba: supabase/staging/sql/20261130_x36_casos_de_noviembre_prueba.sql
--
-- Todas con la MISMA firma y su respaldo antes. Añade tres funciones. No escribe en ninguna fila. Nada en el camino del
-- pedido. El real lo lanza Julio. Vuelta atrás: supabase/vuelta-atras/20261130T2005_x36_casos_de_noviembre.down.sql

select public._respaldar_funcion('public._conta_erp10_factura_frenada(uuid,uuid)', '20261130T2005_x36_casos_de_noviembre');
select public._respaldar_funcion('public.conta_erp10_facturas_fuera_del_mes(uuid,date)', '20261130T2005_x36_casos_de_noviembre');
select public._respaldar_funcion('public._conta_x36_cobros_plan(uuid,date)', '20261130T2005_x36_casos_de_noviembre');
select public._respaldar_funcion('public._conta_x36_lo_del_mes(uuid,date)', '20261130T2005_x36_casos_de_noviembre');
select public._respaldar_funcion('public._conta_x36_cuadra(uuid,date)', '20261130T2005_x36_casos_de_noviembre');
select public._respaldar_funcion('public.conta_x36_del_mes(uuid,date)', '20261130T2005_x36_casos_de_noviembre');

-- 1 · La 430 de un cliente por su código (el que da la relación), con la misma regla que _conta_x36_cuenta_cliente -------
create or replace function public._conta_x36_cuenta_codigo(p_company uuid, p_codigo int)
returns text language plpgsql stable security definer set search_path = public as $$
declare v_pre text; v_d int;
begin
  if p_codigo is null or p_codigo <= 0 then return null; end if;
  select coalesce(nullif(a.prefijo_cliente, ''), '430') into v_pre from (select 1) x left join public.conta_gestoria_ajustes a on a.company_id = p_company;
  select length(a.code) into v_d from public.company_account a where a.company_id = p_company limit 1;
  v_d := coalesce(v_d, 8);
  if length(p_codigo::text) > v_d - length(v_pre) then return null; end if;
  return v_pre || lpad(p_codigo::text, v_d - length(v_pre), '0');
end $$;
revoke all on function public._conta_x36_cuenta_codigo(uuid, int) from public, anon, authenticated;

-- 2 · Las facturas de Sumied de un mes: las de «Facturar el mes» y las simplificadas, con su serie y su PDF ---------------
create or replace function public._conta_x36_facturas(p_company uuid, p_mes date)
returns table (invoice_id uuid, entry_id uuid, numero text, serie text, total numeric, cent bigint, con_pdf boolean, prueba boolean, simplificada boolean)
language sql stable security definer set search_path = public as $$
  select ci.id, ci.entry_id, ci.number_text, coalesce(nullif(ci.series_code, ''), e.serie), ci.total, round(ci.total * 100)::bigint,
         ci.pdf_path is not null, e.prueba, false
    from public.conta_factura_sumied_emitida e join public.customer_invoice ci on ci.id = e.invoice_id and ci.company_id = e.company_id and ci.status = 'emitida'
   where e.company_id = p_company and e.mes = to_char(date_trunc('month', p_mes), 'YYYY-MM')
  union all
  select ci.id, ci.entry_id, ci.number_text, 'S', ci.total, round(ci.total * 100)::bigint, ci.pdf_path is not null, false, true
    from public.conta_qbo_simplificada_emitida s join public.customer_invoice ci on ci.id = s.invoice_id and ci.company_id = s.company_id and ci.status = 'emitida'
   where s.company_id = p_company and s.mes = to_char(date_trunc('month', p_mes), 'YYYY-MM')
$$;
revoke all on function public._conta_x36_facturas(uuid, date) from public, anon, authenticated;

-- 3 · Los suplidos recibidos de un mes: el asiento que propone el R23m (572 / 555), vivo -----------------------------------
create or replace function public._conta_x36_suplidos(p_company uuid, p_mes date)
returns table (entry_id uuid, fecha date, cent bigint)
language sql stable security definer set search_path = public as $$
  select e.id, e.entry_date, (select round(sum(l.debit) * 100)::bigint from public.journal_line l where l.entry_id = e.id)
    from public.journal_entry e
   where e.company_id = p_company and e.voided_at is null and e.status in ('propuesto', 'borrador', 'validado')
     and e.entry_date >= date_trunc('month', p_mes)::date and e.entry_date < (date_trunc('month', p_mes) + interval '1 month')::date
     and e.id in (
       select d.asiento_id from public.conta_banco_decision d
        where d.company_id = p_company and d.decision = 'suplido_recibido' and d.asiento_id is not null
       union
       select (c.datos->>'asiento_id')::uuid from public.conta_factura_correccion c
        where c.company_id = p_company and c.tipo = 'no_se_factura' and c.deshecho_at is null
          and c.datos->>'motivo' = 'suplido_recibido' and coalesce(c.datos->>'asiento_id', '') ~ '^[0-9a-f-]{36}$')
$$;
revoke all on function public._conta_x36_suplidos(uuid, date) from public, anon, authenticated;

-- 4 · El plan de un mes, con la relación ---------------------------------------------------------------------------------
create or replace function public._conta_x36_cobros_plan(p_company uuid, p_mes date)
returns table (clave text, clase text, fecha date, importe numeric, party_id uuid, nombre text, cuenta text, concepto text,
               factura_id uuid, lineas jsonb, pendiente text[], nota text)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_ini date := date_trunc('month', p_mes)::date;
  v_fin date := (date_trunc('month', p_mes) + interval '1 month')::date;
  v_aj public.conta_gestoria_ajustes;
  v_ban text; v_tpv text; v_x record; v_cta text; v_debe text; v_pen text[]; v_con text; v_rel jsonb; v_c jsonb; v_p jsonb;
  v_lin jsonb; v_imp numeric; v_mov uuid; v_pid uuid; v_nom text; v_porque text;
  v_casado constant text := 'Este movimiento ya está casado en Bancos: tiene su asiento allí y no se escribe otro.';
begin
  if p_mes is null or v_ini < date '2026-11-01' then return; end if;   -- hasta el 31/10 la verdad es ERP10
  select * into v_aj from public.conta_gestoria_ajustes a where a.company_id = p_company;
  v_ban := coalesce(nullif(v_aj.cuenta_banco, ''), '57200000');
  v_tpv := coalesce(nullif(v_aj.cuenta_tpv, ''), '57200003');
  v_rel := public._conta_x36_relacion(p_company, v_ini);

  -- A · El cobro por banco o con tarjeta de cada factura de Sumied del mes (como en la 1955).
  for v_x in
    select distinct on (cf.gc_id) cf.gc_id as k, i.origen_clave, i.total as imp, ci.id as fid,
           coalesce(nullif(btrim(ci.number_text), ''), concat_ws('/', ci.series_code, ci.number::text)) as numero,
           ci.party_id as pid, p.name as nom, bm.op_date, bm.id as mov,
           case when i.origen_clave like 'tpv:%' then 'tarjeta' else 'banco' end as cl,
           exists (select 1 from public.bank_match m where m.movement_id = bm.id and m.status = 'vivo') as casado_en_bancos
      from public.conta_factura_sumied_emitida e
      join public.customer_invoice ci on ci.id = e.invoice_id and ci.company_id = e.company_id and ci.status = 'emitida'
      join public.conta_gc_cobro_factura cf on cf.invoice_id = ci.id and cf.company_id = e.company_id
      join public.conta_cegid_incidencia i on i.company_id = e.company_id and i.gc_cobro_id = cf.gc_id and i.mes = e.mes
                                          and i.estado = 'mandada' and i.origen_clave is not null
      left join public.party p on p.id = ci.party_id
      left join public.bank_movement bm on i.origen_clave like 'mov:%' and bm.company_id = e.company_id
                                       and bm.id::text = substring(i.origen_clave from 5 for 36)
     where e.company_id = p_company and e.mes = to_char(v_ini, 'YYYY-MM') and not e.prueba
     order by cf.gc_id, i.mandada_at desc nulls last
  loop
    v_pen := '{}'; v_cta := public._conta_x36_cuenta_cliente(p_company, v_x.pid);
    clave := 'cobro:' || v_x.k; clase := v_x.cl; importe := v_x.imp; party_id := v_x.pid; nombre := v_x.nom; factura_id := v_x.fid;
    fecha := case when v_x.cl = 'tarjeta'
      then (split_part(substring(v_x.origen_clave from 5), '|', 1)::timestamptz at time zone 'Europe/Madrid')::date
      else v_x.op_date end;
    v_con := v_x.numero || '-' || coalesce(v_x.nom, 'sin nombre');
    concepto := v_con; cuenta := v_cta; nota := null;
    if fecha is null then v_pen := v_pen || 'No encuentro el movimiento del banco de este cobro'::text; fecha := v_ini; end if;
    fecha := greatest(fecha, v_ini);
    if v_cta is null then v_pen := v_pen || 'El cliente no tiene su 430'::text; end if;
    if v_x.imp is null or v_x.imp <= 0 then v_pen := v_pen || 'El cobro tiene que ser mayor que cero'::text; end if;
    if v_x.casado_en_bancos then nota := v_casado; end if;
    v_debe := case when v_x.cl = 'tarjeta' then v_tpv else v_ban end;
    pendiente := v_pen;
    lineas := case when cardinality(v_pen) = 0 and nota is null then jsonb_build_array(
      jsonb_build_object('cuenta', v_debe, 'debe', v_x.imp, 'haber', 0, 'concepto', v_con, 'tercero_id', v_x.pid),
      jsonb_build_object('cuenta', v_cta, 'debe', 0, 'haber', v_x.imp, 'concepto', v_con, 'tercero_id', v_x.pid)) end;
    return next;
  end loop;

  -- A2 · El cobro de cada simplificada (serie S): banco o TPV / la 430 de su factura (la que deja conta_venta_emitir: en
  --      QBO, la 43000504 «Clientes varios»).
  for v_x in
    select s.clave as k, s.fecha as f, s.via, ci.id as fid, ci.total as imp, ci.party_id as pid, ci.number_text as numero,
           (select a.code from public.journal_line l join public.company_account a on a.id = l.company_account_id
             where l.entry_id = ci.entry_id and a.code like '43%' and l.debit > 0 order by l.position limit 1) as cta,
           (select a.name from public.journal_line l join public.company_account a on a.id = l.company_account_id
             where l.entry_id = ci.entry_id and a.code like '43%' and l.debit > 0 order by l.position limit 1) as nom_cta,
           case when s.clave like 'mov:%' then exists (select 1 from public.bank_match m where m.movement_id::text = substring(s.clave from 5) and m.status = 'vivo') else false end as casado_en_bancos
      from public._conta_qbo_simplificadas(p_company, v_ini) s
      join public.customer_invoice ci on ci.id = s.invoice_id and ci.company_id = p_company and ci.status = 'emitida'
     order by s.fecha, s.clave
  loop
    v_pen := '{}';
    clave := 'simpl:' || v_x.k; clase := case when v_x.via = 'Tarjeta' then 'tarjeta' else 'banco' end;
    fecha := greatest(coalesce(v_x.f, v_ini), v_ini); importe := v_x.imp; party_id := v_x.pid; nombre := coalesce(v_x.nom_cta, 'Clientes varios');
    factura_id := v_x.fid; cuenta := v_x.cta; nota := null;
    v_con := coalesce(v_x.numero, '—') || '-' || nombre; concepto := v_con;
    if v_x.cta is null then v_pen := v_pen || 'La simplificada no tiene su 430 en el asiento de la factura'::text; end if;
    if v_x.casado_en_bancos then nota := v_casado; end if;
    v_debe := case when clase = 'tarjeta' then v_tpv else v_ban end;
    pendiente := v_pen;
    lineas := case when cardinality(v_pen) = 0 and nota is null then jsonb_build_array(
      jsonb_build_object('cuenta', v_debe, 'debe', v_x.imp, 'haber', 0, 'concepto', v_con, 'tercero_id', v_x.pid),
      jsonb_build_object('cuenta', v_x.cta, 'debe', 0, 'haber', v_x.imp, 'concepto', v_con, 'tercero_id', v_x.pid)) end;
    return next;
  end loop;

  -- B · Lo que paga una factura que ya existía y los pagos a cuenta (la relación: sus partes «existente»): solo el cobro,
  --     banco o TPV / 430 del cliente, una línea por factura. Los de GoCardless ya los sube el X33.
  for v_c in select x from jsonb_array_elements(coalesce(v_rel->'cobros', '[]'::jsonb)) x
              where x->>'via' in ('Banco', 'Tarjeta') and coalesce((x->>'existente_cent')::bigint, 0) > 0
  loop
    v_pen := '{}'; v_lin := '[]'::jsonb; v_imp := (v_c->>'existente_cent')::bigint / 100.0;
    v_cta := public._conta_x36_cuenta_codigo(p_company, nullif(v_c->>'cliente', '')::int);
    v_pid := (select c.party_id from public.conta_cobro_cliente c where c.company_id = p_company and c.codigo_cliente = nullif(v_c->>'cliente', '')::int limit 1);
    v_nom := coalesce(v_c->>'nombre', (select p.name from public.party p where p.id = v_pid));
    v_debe := case when v_c->>'via' = 'Tarjeta' then v_tpv else v_ban end;
    v_mov := case when v_c->>'clave' like 'mov:%' then substring(v_c->>'clave' from 5 for 36)::uuid end;
    clave := 'antes:' || (v_c->>'clave'); clase := 'factura_de_antes'; fecha := greatest((v_c->>'fecha')::date, v_ini);
    importe := v_imp; party_id := v_pid; nombre := v_nom; factura_id := null; cuenta := v_cta; nota := null;
    if v_c->>'cliente' is null then v_pen := v_pen || 'No se sabe de qué cliente es'::text;
    elsif v_cta is null then v_pen := v_pen || 'El cliente no tiene su 430'::text; end if;
    concepto := null;
    for v_p in select p from jsonb_array_elements(coalesce(v_c->'partes', '[]'::jsonb)) p where p->>'que' = 'existente' and (p->>'cent')::bigint > 0 loop
      if v_p->>'factura' is null then v_pen := v_pen || 'Falta el número de la factura que paga'::text; end if;
      v_con := coalesce(v_p->>'factura', '—') || '-' || coalesce(v_nom, 'sin nombre');
      concepto := coalesce(concepto, v_con);
      v_lin := v_lin || jsonb_build_array(jsonb_build_object('cuenta', v_cta, 'debe', 0, 'haber', (v_p->>'cent')::bigint / 100.0, 'concepto', v_con, 'tercero_id', v_pid));
    end loop;
    if v_mov is not null and exists (select 1 from public.bank_match m where m.movement_id = v_mov and m.status = 'vivo') then nota := v_casado; end if;
    pendiente := array(select distinct u from unnest(v_pen) u);
    lineas := case when cardinality(v_pen) = 0 and nota is null then
      jsonb_build_array(jsonb_build_object('cuenta', v_debe, 'debe', v_imp, 'haber', 0, 'concepto', concepto, 'tercero_id', v_pid)) || v_lin end;
    return next;
  end loop;

  -- C · El abono del TPV en el banco (como en la 1955).
  for v_x in
    select b.movement_id as mov, b.fecha as f, b.importe as imp,
           exists (select 1 from public.bank_match m where m.movement_id = b.movement_id and m.status = 'vivo') as casado_en_bancos
      from public.conta_banco_cobro b
     where b.company_id = p_company and b.estado = 'tarjeta' and b.fecha >= v_ini and b.fecha < v_fin
     order by b.fecha, b.movement_id
  loop
    clave := 'abono:' || v_x.mov; clase := 'abono_tpv'; fecha := v_x.f; importe := v_x.imp; party_id := null; nombre := null; factura_id := null;
    cuenta := v_ban; concepto := 'Abono del TPV del ' || to_char(v_x.f, 'DD/MM'); pendiente := '{}';
    nota := case when v_x.casado_en_bancos then v_casado end;
    lineas := case when nota is null then jsonb_build_array(
      jsonb_build_object('cuenta', v_ban, 'debe', v_x.imp, 'haber', 0, 'concepto', concepto),
      jsonb_build_object('cuenta', v_tpv, 'debe', 0, 'haber', v_x.imp, 'concepto', concepto)) end;
    return next;
  end loop;

  -- D · Lo que la relación tiene «pendiente» (falta saber de quién es o qué paga): sin asiento, en «Pendiente de revisar»
  --     con el porqué de la relación. Mientras quede alguno, el mes no sale.
  for v_c in select x from jsonb_array_elements(coalesce(v_rel->'cobros', '[]'::jsonb)) x where coalesce((x->>'pendiente_cent')::bigint, 0) > 0 loop
    v_porque := (select string_agg(coalesce(p->>'porque', 'Falta saber de quién es o qué paga.')
                   || case when p->>'propuesta' is not null then ' Puede ser la ' || (p->>'propuesta') || '.' else '' end, ' · ')
                   from jsonb_array_elements(coalesce(v_c->'partes', '[]'::jsonb)) p where p->>'que' = 'pendiente');
    clase := case when v_c->>'cliente' is null then 'sin_cliente' else 'sin_factura' end;
    clave := clase || ':' || (v_c->>'clave'); fecha := greatest((v_c->>'fecha')::date, v_ini);
    importe := (v_c->>'pendiente_cent')::bigint / 100.0;
    party_id := (select c.party_id from public.conta_cobro_cliente c where c.company_id = p_company and c.codigo_cliente = nullif(v_c->>'cliente', '')::int limit 1);
    nombre := v_c->>'nombre'; factura_id := null; cuenta := null; lineas := null; nota := null;
    concepto := case when clase = 'sin_cliente' then 'Cobro sin cliente del ' else 'Cobro sin factura del ' end || to_char((v_c->>'fecha')::date, 'DD/MM')
                || ' (' || coalesce(v_c->>'via', 'banco') || ')';
    pendiente := array[coalesce(v_porque, 'Falta saber de quién es o qué paga.') || ' Dilo en «Facturas del mes».'];
    return next;
  end loop;
end $$;
revoke all on function public._conta_x36_cobros_plan(uuid, date) from public, anon, authenticated;

-- 5 · Lo que se subiría del mes, en números (euros para la pantalla; céntimos para el cuadre) ------------------------------
create or replace function public._conta_x36_lo_del_mes(p_company uuid, p_mes date)
returns jsonb language sql stable security definer set search_path = public as $$
  with m as (select date_trunc('month', p_mes)::date as ini, (date_trunc('month', p_mes) + interval '1 month')::date as fin),
  f as (select * from public._conta_x36_facturas(p_company, p_mes) where not prueba),
  fac as (
    select count(*) as n, coalesce(sum(total), 0) as total, coalesce(sum(cent), 0) as cent,
           count(*) filter (where entry_id is not null) as con_asiento, count(*) filter (where con_pdf) as con_pdf,
           coalesce(jsonb_agg(numero order by numero) filter (where not con_pdf), '[]'::jsonb) as sin_pdf
      from f),
  serie as (
    select coalesce(jsonb_object_agg(s.serie, jsonb_build_object('n', s.n, 'cent', s.cent)), '{}'::jsonb) as por_serie
      from (select serie, count(*) as n, sum(cent) as cent from f group by serie) s),
  prueba as (select count(*) as n from public._conta_x36_facturas(p_company, p_mes) where prueba),
  gc as (
    select count(*) filter (where g.clase = 'cobro') as n_cobros, coalesce(sum(g.importe) filter (where g.clase = 'cobro'), 0) as cobros,
           count(*) as n, coalesce(sum(g.importe), 0) as total
      from public.conta_gc_asiento g, m
     where g.company_id = p_company and g.fecha >= m.ini and g.fecha < m.fin and g.entry_id is not null and g.nota is null),
  x as (
    select count(*) filter (where a.clase in ('banco', 'tarjeta', 'factura_de_antes')) as n_cobros,
           coalesce(sum(a.importe) filter (where a.clase in ('banco', 'tarjeta', 'factura_de_antes')), 0) as cobros,
           coalesce(sum(a.importe) filter (where a.clase = 'factura_de_antes'), 0) as antes,
           count(*) as n, coalesce(sum(a.importe), 0) as total
      from public.conta_erp10_cobro_asiento a, m
     where a.company_id = p_company and a.fecha >= m.ini and a.fecha < m.fin and a.entry_id is not null and a.nota is null),
  sup as (select count(*) as n, coalesce(sum(cent), 0) as cent from public._conta_x36_suplidos(p_company, p_mes)),
  pen as (
    select count(*) as n, coalesce(sum(a.importe), 0) as total from public.conta_erp10_cobro_asiento a, m
     where a.company_id = p_company and a.fecha >= m.ini and a.fecha < m.fin and cardinality(a.pendiente) > 0),
  pgc as (
    select count(*) as n, coalesce(sum(g.importe), 0) as total from public.conta_gc_asiento g, m
     where g.company_id = p_company and g.fecha >= m.ini and g.fecha < m.fin and cardinality(g.pendiente) > 0)
  select jsonb_build_object(
    'facturas', fac.n, 'total_facturas', fac.total, 'facturas_con_asiento', fac.con_asiento,
    'facturas_con_pdf', fac.con_pdf, 'sin_pdf', fac.sin_pdf, 'por_serie', serie.por_serie, 'facturas_de_prueba', prueba.n,
    'cobros', gc.n_cobros + x.n_cobros + sup.n, 'total_cobros', gc.cobros + x.cobros + sup.cent / 100.0, 'total_facturas_de_antes', x.antes,
    'suplidos', sup.n, 'total_suplidos', sup.cent / 100.0,
    'cobros_cent', round((gc.cobros + x.cobros) * 100)::bigint + sup.cent, 'facturas_cent', fac.cent,
    'asientos', fac.con_asiento + gc.n + x.n + sup.n, 'importe', fac.total + gc.total + x.total + sup.cent / 100.0,
    'pendientes', pen.n + pgc.n, 'importe_pendientes', pen.total + pgc.total)
  from fac, serie, prueba, gc, x, sup, pen, pgc
$$;
revoke all on function public._conta_x36_lo_del_mes(uuid, date) from public, anon, authenticated;

-- 6 · La relación, en lo que la pantalla y el cuadre comparan: sus facturas de Sumied serie a serie y lo cobrado ----------
create or replace function public._conta_x36_relacion_resumen(p_rel jsonb)
returns jsonb language sql immutable as $$
  select case when p_rel is null then null else jsonb_build_object(
    'facturas', (select count(*) from jsonb_array_elements(coalesce(p_rel->'facturas', '[]'::jsonb)) f where f->>'origen' = 'sumied' and f->>'estado' = 'emitida'),
    'total_facturas', coalesce((select sum((f->>'total_cent')::bigint) from jsonb_array_elements(coalesce(p_rel->'facturas', '[]'::jsonb)) f
                                 where f->>'origen' = 'sumied' and f->>'estado' = 'emitida'), 0) / 100.0,
    'por_emitir', (select count(*) from jsonb_array_elements(coalesce(p_rel->'facturas', '[]'::jsonb)) f where f->>'origen' = 'sumied' and f->>'estado' = 'por_emitir'),
    'por_serie', coalesce((select jsonb_object_agg(s.serie, jsonb_build_object('n', s.n, 'cent', s.cent)) from (
        select f->>'serie' as serie, count(*) as n, sum((f->>'total_cent')::bigint) as cent from jsonb_array_elements(coalesce(p_rel->'facturas', '[]'::jsonb)) f
         where f->>'origen' = 'sumied' and f->>'estado' = 'emitida' group by f->>'serie') s), '{}'::jsonb),
    'total_cobros', coalesce((p_rel->>'cobrado_cent')::bigint, 0) / 100.0,
    'cobrado_cent', coalesce((p_rel->>'cobrado_cent')::bigint, 0),
    'pendiente_cent', coalesce((p_rel->>'pendiente_cent')::bigint, 0),
    'cuadra', coalesce((p_rel->>'cuadra')::boolean, false)) end
$$;
revoke all on function public._conta_x36_relacion_resumen(jsonb) from public, anon, authenticated;

-- 7 · El cuadre, al céntimo ------------------------------------------------------------------------------------------------
create or replace function public._conta_x36_cuadra(p_company uuid, p_mes date)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare v_r jsonb := public._conta_x36_relacion_resumen(public._conta_x36_relacion(p_company, p_mes)); v_s jsonb;
begin
  if v_r is null then return false; end if;
  v_s := public._conta_x36_lo_del_mes(p_company, p_mes);
  return (v_s->>'pendientes')::int = 0
     and jsonb_array_length(v_s->'sin_pdf') = 0
     and (v_r->>'cuadra')::boolean and (v_r->>'pendiente_cent')::bigint = 0 and (v_r->>'por_emitir')::int = 0
     and (v_r->'por_serie') = (v_s->'por_serie')
     and (v_r->>'cobrado_cent')::bigint = (v_s->>'cobros_cent')::bigint;
exception when others then
  return false;   -- una relación que no se puede leer no cuadra: no se sube nada
end $$;
revoke all on function public._conta_x36_cuadra(uuid, date) from public, anon, authenticated;

-- 8 · Lo del mes, para la pantalla (la relación, resumida) --------------------------------------------------------------
create or replace function public.conta_x36_del_mes(p_company uuid, p_mes date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_c public.company; v_ini date := date_trunc('month', p_mes)::date; v_fin date := (date_trunc('month', p_mes) + interval '1 month')::date;
begin
  select * into v_c from public.company where id = p_company;
  if v_c.id is null or (auth.uid() is not null and not public.belongs_to_account(v_c.account_id)) then
    raise exception 'Esa empresa no está.' using errcode = 'P0002';
  end if;
  if p_mes is null then raise exception 'Falta el mes.' using errcode = '22023'; end if;
  if v_ini < date '2026-11-01' then return jsonb_build_object('antes_de_noviembre', true); end if;
  return jsonb_build_object(
    'antes_de_noviembre', false,
    'factura_sumied', exists (select 1 from public._conta_x36_facturas(v_c.id, v_ini)),
    'lo_del_mes', public._conta_x36_lo_del_mes(v_c.id, v_ini),
    'relacion', public._conta_x36_relacion_resumen(public._conta_x36_relacion(v_c.id, v_ini)),
    'hay_relacion', to_regprocedure('public.conta_qbo_relacion_del_mes(uuid,date)') is not null,
    'cuadra', public._conta_x36_cuadra(v_c.id, v_ini),
    'por_preparar', (select count(*) from public._conta_x36_cobros_plan(v_c.id, v_ini) x
                      where not exists (select 1 from public.conta_erp10_cobro_asiento a where a.company_id = v_c.id and a.clave = x.clave)),
    'filas', coalesce((select jsonb_agg(jsonb_build_object('clave', a.clave, 'clase', a.clase, 'fecha', a.fecha, 'importe', a.importe, 'nombre', a.nombre,
        'cuenta', a.cuenta, 'concepto', a.concepto, 'pendiente', to_jsonb(a.pendiente), 'nota', a.nota, 'entry_id', a.entry_id,
        'numero', case when e.id is null then null else e.series || '/' || coalesce(e.number::text, '—') end, 'estado', e.status)
        order by cardinality(a.pendiente) > 0 desc, a.fecha, a.clase, a.clave)
      from public.conta_erp10_cobro_asiento a left join public.journal_entry e on e.id = a.entry_id
     where a.company_id = v_c.id and a.account_id = v_c.account_id and a.fecha >= v_ini and a.fecha < v_fin), '[]'::jsonb));
end $$;
comment on function public.conta_x36_del_mes(uuid, date) is
  'X36 · Lo que sube del mes (facturas de Sumied y simplificadas con su PDF, cobros de GoCardless, banco, tarjeta, facturas de antes y suplidos recibidos), lo pendiente, la relación de cobros y facturas resumida (serie a serie y lo cobrado, en céntimos), si cuadra y los asientos de cobro preparados.';
revoke all on function public.conta_x36_del_mes(uuid, date) from public, anon;
grant execute on function public.conta_x36_del_mes(uuid, date) to authenticated, service_role;

-- 9 · El freno, con las simplificadas, los suplidos recibidos y las facturas de prueba -----------------------------------
create or replace function public._conta_erp10_factura_frenada(p_company uuid, p_entry uuid)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare v_mes date; v_prueba boolean;
begin
  -- Una factura de Sumied de «Facturar el mes» (de noviembre de 2026 en adelante). La de prueba no sale nunca.
  select (e.mes || '-01')::date, e.prueba into v_mes, v_prueba
    from public.customer_invoice ci join public.conta_factura_sumied_emitida e on e.invoice_id = ci.id and e.company_id = ci.company_id
   where ci.entry_id = p_entry and ci.company_id = p_company and e.mes >= '2026-11' limit 1;
  if v_prueba then return true; end if;
  if v_mes is null then   -- una simplificada (serie S)
    select (s.mes || '-01')::date into v_mes
      from public.customer_invoice ci join public.conta_qbo_simplificada_emitida s on s.invoice_id = ci.id and s.company_id = ci.company_id
     where ci.entry_id = p_entry and ci.company_id = p_company and s.mes >= '2026-11' limit 1;
  end if;
  if v_mes is null then
    select date_trunc('month', a.fecha)::date into v_mes from public.conta_erp10_cobro_asiento a where a.entry_id = p_entry and a.company_id = p_company limit 1;
  end if;
  if v_mes is null then   -- un suplido recibido (R23m)
    select date_trunc('month', e.entry_date)::date into v_mes from public.journal_entry e
     where e.id = p_entry and e.company_id = p_company and e.entry_date >= date '2026-11-01'
       and exists (select 1 from public._conta_x36_suplidos(p_company, e.entry_date) s where s.entry_id = e.id);
  end if;
  if v_mes is null then
    select date_trunc('month', g.fecha)::date into v_mes from public.conta_gc_asiento g
     where g.entry_id = p_entry and g.company_id = p_company and g.fecha >= date '2026-11-01'
       and exists (select 1 from public._conta_x36_facturas(g.company_id, g.fecha) f)
     limit 1;
  end if;
  if v_mes is not null then return not public._conta_x36_cuadra(p_company, v_mes); end if;
  return exists (select 1 from public.conta_erp10_facturas_fuera f where f.company_id = p_company and f.encendido)
     and (exists (select 1 from public.supplier_invoice si where si.journal_entry_id = p_entry and si.company_id = p_company)
       or exists (select 1 from public.customer_invoice ci where ci.entry_id = p_entry and ci.company_id = p_company));
end $$;
comment on function public._conta_erp10_factura_frenada(uuid, uuid) is
  'X33 + X36 · true si el asiento no sale a ERP10: lo de Sumied de un mes (sus facturas y simplificadas, sus cobros y los suplidos recibidos) mientras no cuadre al céntimo con la relación de cobros y facturas o le falte el PDF a una factura; las facturas de prueba, siempre; y las facturas, si la empresa tiene encendido «Las facturas las emite Cegid».';
revoke all on function public._conta_erp10_factura_frenada(uuid, uuid) from public, anon;
grant execute on function public._conta_erp10_factura_frenada(uuid, uuid) to authenticated, service_role;

-- 10 · Lo frenado de un mes, con las simplificadas como «de Sumied» ------------------------------------------------------
create or replace function public.conta_erp10_facturas_fuera_del_mes(p_company uuid, p_mes date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_c public.company;
  v_f public.conta_erp10_facturas_fuera;
  v_fin date := (date_trunc('month', p_mes) + interval '1 month')::date;
  v_emitidas int := 0;
  v_recibidas int := 0;
  v_sumied int := 0;
begin
  select * into v_c from public.company where id = p_company;
  if v_c.id is null or (auth.uid() is not null and not public.belongs_to_account(v_c.account_id)) then
    raise exception 'Esa empresa no está.' using errcode = 'P0002';
  end if;
  if p_mes is null then raise exception 'Falta el mes.' using errcode = '22023'; end if;
  select * into v_f from public.conta_erp10_facturas_fuera where company_id = v_c.id;
  select count(*) filter (where exists (select 1 from public.customer_invoice ci where ci.entry_id = e.id and ci.company_id = e.company_id)),
         count(*) filter (where exists (select 1 from public.supplier_invoice si where si.journal_entry_id = e.id and si.company_id = e.company_id)),
         count(*) filter (where exists (select 1 from public.customer_invoice ci
                                        where ci.entry_id = e.id and ci.company_id = e.company_id
                                          and (exists (select 1 from public.conta_factura_sumied_emitida s where s.invoice_id = ci.id)
                                            or exists (select 1 from public.conta_qbo_simplificada_emitida s where s.invoice_id = ci.id))))
    into v_emitidas, v_recibidas, v_sumied
    from public.journal_entry e
   where e.company_id = v_c.id and e.account_id = v_c.account_id and e.status = 'validado'
     and e.entry_date >= date_trunc('month', p_mes)::date and e.entry_date < v_fin
     and public._conta_erp10_factura_frenada(e.company_id, e.id);
  return jsonb_build_object('encendido', coalesce(v_f.encendido, false), 'cambiado_en', v_f.cambiado_en,
    'cambiado_por_nombre', v_f.cambiado_por_nombre, 'emitidas', v_emitidas - v_sumied, 'recibidas', v_recibidas, 'de_sumied', v_sumied);
end $$;
comment on function public.conta_erp10_facturas_fuera_del_mes(uuid, date) is
  'X33 + X36 · El ajuste «Las facturas las emite Cegid» de la empresa y cuántas facturas validadas del mes no salen (por el ajuste, o las de Sumied y las simplificadas mientras el mes no cuadra: de_sumied).';
revoke all on function public.conta_erp10_facturas_fuera_del_mes(uuid, date) from public, anon;
grant execute on function public.conta_erp10_facturas_fuera_del_mes(uuid, date) to authenticated, service_role;
