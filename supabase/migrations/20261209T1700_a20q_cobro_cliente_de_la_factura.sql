-- supabase/migrations/20261209T1700_a20q_cobro_cliente_de_la_factura.sql
--
-- A20q · «Preparar los cobros de noviembre» de QBO (04/12, 07:56): 84 preparados y 3 en «Pendiente de revisar», «No se
-- sabe de qué cliente es»: dos pagos con tarjeta (04/11 48,40 y 05/11 60,00) y una transferencia (17/11 1.089,00) que
-- pagan las facturas de Cegid 2026/1/2741, 2743 y 2745 (clientes 1260, 1261 y 1262, atados a su ficha por la A20m). El
-- cobro no trae cliente y _conta_x36_cobros_plan solo miraba el del cobro. Esta tanda: si el cobro no trae su cliente, es
-- el de la factura de Cegid que paga (conta_cegid_factura), cuando todas las que paga son del mismo cliente. Nada más.
-- Misma firma. Su respaldo, antes. No escribe en ninguna fila. Nada en el camino del pedido.
--
-- cambia: public._conta_x36_cobros_plan(uuid,date) · prueba: supabase/staging/sql/20261209_a20q_cobro_cliente_de_la_factura_prueba.sql
--
-- Vuelta atrás: supabase/vuelta-atras/20261209T1700_a20q_cobro_cliente_de_la_factura.down.sql

select public._respaldar_funcion('public._conta_x36_cobros_plan(uuid,date)', '20261209T1700_a20q_cobro_cliente_de_la_factura');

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
  v_cli int;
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
    -- A20q · Si el cobro no trae su cliente (un pago con tarjeta, una transferencia sin nombre), el cliente es el de la
    -- factura de Cegid que paga, cuando todas las que paga son del mismo cliente.
    v_cli := nullif(v_c->>'cliente', '')::int;
    if v_cli is null then
      select min(f.cliente) into v_cli
        from jsonb_array_elements(coalesce(v_c->'partes', '[]'::jsonb)) p
        join public.conta_cegid_factura f on f.company_id = p_company and f.ejercicio || '/' || f.serie || '/' || f.codigo = p->>'factura'
       where p->>'que' = 'existente' and (p->>'cent')::bigint > 0
      having count(distinct f.cliente) = 1 and count(*) filter (where f.cliente is null) = 0;
    end if;
    v_cta := public._conta_x36_cuenta_codigo(p_company, v_cli);
    v_pid := (select c.party_id from public.conta_cobro_cliente c where c.company_id = p_company and c.codigo_cliente = v_cli limit 1);
    v_nom := coalesce(v_c->>'nombre', (select p.name from public.party p where p.id = v_pid));
    v_debe := case when v_c->>'via' = 'Tarjeta' then v_tpv else v_ban end;
    v_mov := case when v_c->>'clave' like 'mov:%' then substring(v_c->>'clave' from 5 for 36)::uuid end;
    clave := 'antes:' || (v_c->>'clave'); clase := 'factura_de_antes'; fecha := greatest((v_c->>'fecha')::date, v_ini);
    importe := v_imp; party_id := v_pid; nombre := v_nom; factura_id := null; cuenta := v_cta; nota := null;
    if v_cli is null then v_pen := v_pen || 'No se sabe de qué cliente es'::text;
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

