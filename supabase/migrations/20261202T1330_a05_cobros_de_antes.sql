-- supabase/migrations/20261202T1330_a05_cobros_de_antes.sql
--
-- A05 · Remates de la autónoma (Julio, 02/12). Dos reglas, para todas las empresas:
--
--   1. LO COBRADO EN EL MES LLEVA FACTURA DEL MES, también lo cobrado antes que GoCardless paga en una remesa del mes y no
--      tiene factura. _conta_gc_cobros_de_antes(empresa, mes) (la 1325, que va antes) da esos cobros: cobrados (confirmed o paid_out), con
--      fecha de antes del mes, en una remesa (conta_gc_payout.llegada) del mes, sin incidencia viva en Cegid de otro mes,
--      sin factura de Sumied (conta_gc_cobro_factura) y sin factura de Cegid de su cliente por ese importe desde el mes del
--      cobro. Solo desde el primer mes que la empresa factura con Sumied (como R23n): lo de antes no se toca. Medido el 02/12
--      (solo SELECT): en noviembre, uno en la autónoma (53,00 € del 27/10, remesa del 06/11) y ninguno en QBO; en QBO,
--      ninguno en diciembre tampoco (los 12 de septiembre de QBO son de antes de facturar con Sumied: fuera).
--      · conta_gc_cobros_de_antes (la 1325): lo mismo para la pantalla «Facturar el mes», con su permiso.
--      · conta_qbo_relacion_del_mes (CAMBIA, misma firma, con respaldo): esos cobros entran en los cobros del mes, con su
--        porqué si aún no están en su factura. Lo demás, igual.
--      · La edge conta-cegid-mandar los acepta al mandar (_shared/cegidMandar.ts, mesDelCobro).
--   2. «AÑADIR UN TEXTO» EN LUGAR DEL NOMBRE. conta_factura_correccion_guardar (CAMBIA, misma firma, con respaldo): la
--      corrección «servicio» acepta además `en_lugar_del_nombre` (solo con texto): la línea dice el texto y no el título
--      del concepto de Cegid («Renta anual 2025» y no «Renta anual año 2024»). Sin él, como antes (el texto va detrás).
--
-- cambia: public.conta_qbo_relacion_del_mes · prueba: supabase/staging/sql/20261202_a05_cobros_de_antes_prueba.sql
-- cambia: public.conta_factura_correccion_guardar · prueba: supabase/staging/sql/20261202_a05_cobros_de_antes_prueba.sql
--
-- Cuerpos de partida, los de PRODUCCIÓN (comprobado el 02/12: md5 de prosrc 770774f0… = la 20261201T0610_r23u y
-- 877a4f9e… = la 20261130T2120_r23m). No escribe en ninguna fila. Nada en el camino del pedido.
-- OJO: el #913 (R23x, 1625) también cambia conta_qbo_relacion_del_mes. El que se aplique después tiene que llevar los dos
-- cambios: lo dice el parte de este PR.
-- Vuelta atrás: supabase/vuelta-atras/20261202T1330_a05_cobros_de_antes.down.sql

select public._respaldar_funcion('public.conta_qbo_relacion_del_mes(uuid,date)', '20261202T1330_a05_cobros_de_antes');
select public._respaldar_funcion('public.conta_factura_correccion_guardar(uuid,date,text,integer,text,text,jsonb)', '20261202T1330_a05_cobros_de_antes');

-- 1 · La relación del mes, con ellos.
create or replace function public.conta_qbo_relacion_del_mes(p_company uuid, p_mes date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_cuenta uuid; v_m text; v_fin date; v_r record; v_partes jsonb; v_cobros jsonb := '[]'::jsonb; v_fuera jsonb := '[]'::jsonb;
  v_imp bigint; v_nueva bigint; v_exist bigint; v_fue bigint; v_resto bigint; v_i record; v_num text; v_tpv jsonb := '{}'::jsonb;
  v_cobrado bigint := 0; v_t_nueva bigint := 0; v_t_exist bigint := 0; v_t_pend bigint := 0; v_t_dif bigint := 0;
  v_facturas jsonb; v_total_f bigint; v_motivo text; v_prop text; v_rec record; v_todos boolean; v_n_rec int; v_x jsonb;
  v_cli int; v_nombre text; v_mesant date;
  v_claves text[]; v_supl bigint; v_t_supl bigint := 0; v_cta text; v_pagos jsonb := '[]'::jsonb; v_acuenta jsonb;
  v_sim record; v_desde date; v_cs record;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if p_mes is null or p_mes <> date_trunc('month', p_mes)::date then raise exception 'El mes va como el día 1 del mes.' using errcode = '22023'; end if;
  v_m := to_char(p_mes, 'YYYY-MM'); v_fin := (p_mes + interval '1 month')::date; v_mesant := (p_mes - interval '1 month')::date;
  -- R23n · Desde cuándo se factura la empresa con Sumied (el primer mes con algo mandado a Cegid desde aquí): lo pagado de una
  -- factura antes de ese mes no está apuntado en Sumied (en QBO, noviembre de 2026).
  v_desde := coalesce((select min((i.mes || '-01')::date) from public.conta_cegid_incidencia i where i.company_id = p_company), p_mes);

  -- Las facturas de Cegid con su número entero («2026/1/2745») y su día.
  -- Los pagos con tarjeta que el CRM da por facturados: su factura de Cegid. Primero, con su cliente: la del mismo cliente
  -- e importe más cercana en el tiempo (hasta 62 días antes o 20 después: la factura final se hace después del pago) (y que ese pago sea también el más cercano para ella). Después, sin cliente: la
  -- única de ese importe y ese mismo día, si ningún otro pago la pide. Si no, sin número, con las posibles.
  with tpv as (
    select public._conta_qbo_clave_tpv(t.pagado_en, t.importe) clave, (t.pagado_en at time zone 'Europe/Madrid')::date dia, round(t.importe * 100)::bigint cent,
           coalesce(d.cliente, cc.codigo_cliente, t.cegid_codigo) cliente
      from public.conta_banco_cobro_tarjeta t
      left join public.conta_banco_decision d on d.company_id = t.company_id and d.clave = public._conta_qbo_clave_tpv(t.pagado_en, t.importe)
      left join public.conta_cobro_cliente cc on cc.company_id = t.company_id and cc.party_id = t.party_id
     where t.company_id = p_company and t.movement_id is not null and t.etapa = 'factura_final' and d.clave is null
       and (t.pagado_en at time zone 'Europe/Madrid')::date >= p_mes and (t.pagado_en at time zone 'Europe/Madrid')::date < v_fin
  ), fac as (
    select f.ejercicio || '/' || f.serie || '/' || f.codigo num, f.serie || '/' || f.codigo corto, f.cliente, round(f.total * 100)::bigint cent, to_date(f.fecha_cegid::text, 'YYYYMMDD') dia
      from public.conta_cegid_factura f where f.company_id = p_company and f.fecha_cegid between 19000101 and 29991231 and f.total is not null
  ), usadas as (
    select d.factura corto from public.conta_banco_decision d where d.company_id = p_company and d.decision = 'paga_factura' and d.factura is not null
    union select pt.factura from public.conta_banco_decision_parte pt where pt.company_id = p_company
  ), a as (
    select t.clave, f.num, row_number() over (partition by t.clave order by abs(f.dia - t.dia), f.num) rc,
           row_number() over (partition by f.num order by abs(f.dia - t.dia), t.clave) rf
      from tpv t join fac f on f.cliente = t.cliente and f.cent = t.cent and f.dia between t.dia - 62 and t.dia + 20
     where t.cliente is not null and f.corto not in (select corto from usadas)
  ), pa as (select clave, num from a where rc = 1 and rf = 1),
  b as (
    select t.clave, f.num, count(*) over (partition by t.clave) nc, count(*) over (partition by f.num) nf
      from tpv t join fac f on f.cent = t.cent and f.dia = t.dia
     where t.clave not in (select clave from pa) and f.num not in (select num from pa) and f.corto not in (select corto from usadas)
  ), pb as (select clave, num from b where nc = 1 and nf = 1),
  posibles as (
    select t.clave, string_agg(distinct f.num, ', ') lista
      from tpv t join fac f on f.cent = t.cent and f.dia between t.dia - 31 and t.dia + 20 and (t.cliente is null or f.cliente = t.cliente)
     where t.clave not in (select clave from pa union select clave from pb) and f.corto not in (select corto from usadas)
       and f.num not in (select num from pa union select num from pb)
     group by t.clave
  )
  select coalesce(jsonb_object_agg(t.clave, jsonb_build_object('num', coalesce(pa.num, pb.num), 'por', case when pa.num is not null then 'cliente' when pb.num is not null then 'importe' end,
           'posibles', po.lista)), '{}'::jsonb) into v_tpv
    from tpv t left join pa on pa.clave = t.clave left join pb on pb.clave = t.clave left join posibles po on po.clave = t.clave;

  -- Los cobros del mes: GoCardless, banco (sin el abono del TPV ni la vía «otra») y tarjeta (cada pago con su abono);
  -- y los de meses de antes que se resolvieron para facturarse en este.
  for v_r in
    with gc as (
      select g.gc_id clave, 'GoCardless'::text via, 'gc'::text tipo, g.fecha, round(g.importe * 100)::bigint cent, array[g.gc_id] claves,
             (select c.codigo_cliente from public.conta_gc_mandato mm join public.conta_gc_cliente gcl on gcl.company_id = mm.company_id and gcl.gc_id = mm.gc_cliente_id
                join public.conta_cobro_cliente c on c.company_id = mm.company_id and c.party_id = gcl.party_id
               where mm.company_id = g.company_id and mm.gc_id = g.mandato_gc_id and c.codigo_cliente is not null limit 1) cliente_ficha,
             (select gcl.party_id from public.conta_gc_mandato mm join public.conta_gc_cliente gcl on gcl.company_id = mm.company_id and gcl.gc_id = mm.gc_cliente_id
               where mm.company_id = g.company_id and mm.gc_id = g.mandato_gc_id limit 1) party,
             null::text decision, null::text dfactura, null::int dcliente, null::text etapa, null::text estado, null::text via_banco,
             -- A05 · Un cobro de antes pagado en una remesa de este mes y sin factura: su mes es el del cobro.
             case when g.fecha < p_mes then date_trunc('month', g.fecha)::date end mes_origen,
             null::jsonb dpartes, null::uuid dcuenta, null::text dtitular, null::uuid dasiento
        from public.conta_gc_cobro g
       where g.company_id = p_company and g.estado in ('confirmed', 'paid_out')
         and ((g.fecha >= p_mes and g.fecha < v_fin)
              -- A05 (Julio, 02/12) · Lo cobrado en el mes lleva factura del mes: también lo cobrado antes que GoCardless paga en
              -- una remesa de este mes y no tiene factura (_conta_gc_cobros_de_antes).
              or g.gc_id in (select a.gc_id from public._conta_gc_cobros_de_antes(p_company, p_mes) a))
    ), bc as (
      select 'mov:' || b.movement_id clave, 'Banco'::text via, 'banco'::text tipo, b.fecha, round(b.importe * 100)::bigint cent,
             array['mov:' || b.movement_id, 'mov:' || b.movement_id || ':recargo'] || array(select 'mov:' || b.movement_id || ':l' || g from generate_series(2, 9) g) || coalesce((select array_agg(r.gc_id) from public.conta_banco_cobro_recibo r where r.company_id = b.company_id and r.movement_id = b.movement_id), '{}') claves,
             (select c.codigo_cliente from public.conta_cobro_cliente c where c.company_id = b.company_id and c.party_id = b.party_id) cliente_ficha, b.party_id party,
             d.decision, d.factura dfactura, d.cliente dcliente, null::text etapa, b.estado, b.via via_banco, null::date mes_origen,
             (select jsonb_agg(jsonb_build_object('factura', pt.factura, 'cent', pt.cent) order by pt.factura) from public.conta_banco_decision_parte pt
               where pt.company_id = b.company_id and pt.clave = 'mov:' || b.movement_id and d.clave is not null) dpartes, d.cuenta_id dcuenta, d.titular dtitular, d.asiento_id dasiento
        from public.conta_banco_cobro b left join public.conta_banco_decision d on d.company_id = b.company_id and d.clave = 'mov:' || b.movement_id
       where b.company_id = p_company and b.mes = p_mes and b.estado <> 'tarjeta' and b.via <> 'otra'
    ), tj as (
      select public._conta_qbo_clave_tpv(t.pagado_en, t.importe) clave, 'Tarjeta'::text via, 'tarjeta'::text tipo, (t.pagado_en at time zone 'Europe/Madrid')::date fecha,
             round(t.importe * 100)::bigint cent, array[public._conta_qbo_clave_tpv(t.pagado_en, t.importe)]
               || array(select public._conta_qbo_clave_tpv(t.pagado_en, t.importe) || ':l' || g from generate_series(2, 9) g) claves,
             coalesce((select c.codigo_cliente from public.conta_cobro_cliente c where c.company_id = t.company_id and c.party_id = t.party_id), t.cegid_codigo) cliente_ficha, t.party_id party,
             d.decision, d.factura dfactura, d.cliente dcliente, t.etapa, t.estado, null::text via_banco, null::date mes_origen,
             (select jsonb_agg(jsonb_build_object('factura', pt.factura, 'cent', pt.cent) order by pt.factura) from public.conta_banco_decision_parte pt
               where pt.company_id = t.company_id and pt.clave = d.clave) dpartes, d.cuenta_id dcuenta, d.titular dtitular, d.asiento_id dasiento
        from public.conta_banco_cobro_tarjeta t left join public.conta_banco_decision d on d.company_id = t.company_id and d.clave = public._conta_qbo_clave_tpv(t.pagado_en, t.importe)
       where t.company_id = p_company and t.movement_id is not null
         and (t.pagado_en at time zone 'Europe/Madrid')::date >= p_mes and (t.pagado_en at time zone 'Europe/Madrid')::date < v_fin
    ), antes as (
      select p.clave, case when p.clave like 'mov:%' then 'Banco' when p.clave like 'tpv:%' then 'Tarjeta' else 'GoCardless' end via, 'antes'::text tipo, p.mes fecha,
             round(p.importe * 100)::bigint cent, array[p.clave, regexp_replace(p.clave, '^gc:', ''), p.clave || ':recargo'] claves, null::int cliente_ficha, null::uuid party,
             null::text decision, null::text dfactura, null::int dcliente, null::text etapa, null::text estado, null::text via_banco, p.mes mes_origen, null::jsonb dpartes, null::uuid dcuenta, null::text dtitular, null::uuid dasiento
        from public.conta_factura_pendiente p
       where p.company_id = p_company and p.resuelto_mes = p_mes and p.mes < p_mes and p.resuelto_at is not null
    )
    select * from gc union all select * from bc union all select * from tj union all select * from antes order by fecha, clave
  loop
    v_imp := v_r.cent; v_partes := '[]'::jsonb; v_nueva := 0; v_exist := 0; v_fue := 0; v_supl := 0;
    -- R23k · Sus claves y las de sus partes repartidas a otro cliente («<clave>:reparto»): el mismo cobro.
    v_claves := v_r.claves || array(select x || ':reparto' from unnest(v_r.claves) x);
    v_cli := coalesce(v_r.dcliente,
      (select i.cliente from public.conta_cegid_incidencia i where i.company_id = p_company and i.mes = v_m and i.estado in ('mandando', 'mandada', 'facturada') and i.gc_cobro_id = any (v_claves) order by i.gc_cobro_id limit 1),
      v_r.cliente_ficha);

    -- Lo que no es un cobro de un cliente: fuera entero, sin contar en lo cobrado.
    if v_r.decision = 'no_es_cobro' or v_r.estado = 'no_es_cobro' then
      v_fuera := v_fuera || jsonb_build_array(jsonb_build_object('clave', v_r.clave, 'fecha', v_r.fecha, 'via', v_r.via, 'importe_cent', v_imp,
        'porque', case when v_r.decision = 'no_es_cobro' then 'QBO dijo que no es un cobro de un cliente.' else 'El banco lo da como que no es un cobro.' end));
      continue;
    end if;

    -- 1 · Lo que va en una factura nueva del mes: sus líneas mandadas (vivas), salvo las de «No se factura».
    for v_i in
      select i.gc_cobro_id, i.serie, i.cliente, round(i.total * 100)::bigint cent,
             case when i.numero_factura is not null then coalesce(i.ano_factura::text || '/', '') || coalesce(i.serie_factura, i.serie) || '/' || i.numero_factura end num_cegid,
             (select ci.number_text from public.conta_gc_cobro_factura gf join public.customer_invoice ci on ci.id = gf.invoice_id where gf.company_id = i.company_id and gf.gc_id = i.gc_cobro_id limit 1) num_sumied,
             (select c.datos from public.conta_factura_correccion c where c.company_id = i.company_id and c.mes = p_mes and c.serie = i.serie and c.cliente = i.cliente
                 and c.clave = i.gc_cobro_id and c.tipo = 'no_se_factura' and c.deshecho_at is null limit 1) no_se_factura
        from public.conta_cegid_incidencia i
       where i.company_id = p_company and i.mes = v_m and i.estado in ('mandando', 'mandada', 'facturada') and i.gc_cobro_id = any (v_claves)
       order by i.gc_cobro_id
    loop
      if v_i.no_se_factura is not null and v_i.no_se_factura->>'motivo' = 'ya_facturado' then
        v_exist := v_exist + v_i.cent;
        v_partes := v_partes || jsonb_build_array(jsonb_build_object('que', 'existente', 'cent', v_i.cent, 'factura', nullif(v_i.no_se_factura->>'factura', ''),
          'porque', 'Ya estaba facturado («No se factura»).'));
      elsif v_i.no_se_factura is not null and v_i.no_se_factura->>'motivo' = 'suplido_recibido' then
        -- R23m · Un suplido recibido (regla de QBO del 30/11): no es factura ni pago de factura; va a la 555 a nombre de quien sea.
        v_supl := v_supl + v_i.cent;
        v_partes := v_partes || jsonb_build_array(jsonb_build_object('que', 'suplido_recibido', 'cent', v_i.cent, 'factura', null,
          'cuenta', v_i.no_se_factura->>'cuenta', 'titular', v_i.no_se_factura->>'titular',
          'asiento', public._conta_qbo_asiento_breve(p_company, nullif(v_i.no_se_factura->>'asiento_id', '')::uuid),
          'porque', format('Suplido recibido: a la %s de %s.', coalesce(v_i.no_se_factura->>'cuenta', '555'), coalesce(v_i.no_se_factura->>'titular', 'su titular'))));
      elsif v_i.no_se_factura is not null then
        v_fue := v_fue + v_i.cent;
        v_fuera := v_fuera || jsonb_build_array(jsonb_build_object('clave', v_i.gc_cobro_id, 'fecha', v_r.fecha, 'via', v_r.via, 'importe_cent', v_i.cent,
          'porque', coalesce('No es un cliente: ' || nullif(v_i.no_se_factura->>'frase', ''), 'No es un cliente («No se factura»).')));
      else
        v_nueva := v_nueva + v_i.cent;
        v_num := coalesce(v_i.num_sumied, v_i.num_cegid);
        v_partes := v_partes || jsonb_build_array(jsonb_build_object('que', 'nueva', 'cent', v_i.cent, 'factura', v_num, 'cliente', v_i.cliente, 'serie', v_i.serie,
          'porque', case when v_i.num_sumied is not null then 'En su factura de Sumied.' when v_i.num_cegid is not null then 'En su factura de Cegid.'
                         else 'En su factura del mes, por emitir.' end));
      end if;
    end loop;

    -- R23m · Lo que QBO dijo que es un suplido recibido (conta_banco_decision): todo lo que no esté ya en una línea.
    if v_r.decision = 'suplido_recibido' and v_imp - v_nueva - v_exist - v_fue - v_supl > 0 then
      v_cta := (select a.code from public.company_account a where a.id = v_r.dcuenta);
      v_partes := v_partes || jsonb_build_array(jsonb_build_object('que', 'suplido_recibido', 'cent', v_imp - v_nueva - v_exist - v_fue - v_supl, 'factura', null,
        'cuenta', v_cta, 'titular', v_r.dtitular, 'asiento', public._conta_qbo_asiento_breve(p_company, v_r.dasiento), 'porque', format('Suplido recibido: a la %s de %s.', coalesce(v_cta, '555'), coalesce(v_r.dtitular, 'su titular'))));
      v_supl := v_imp - v_nueva - v_exist - v_fue;
    end if;

    -- R23n · Lo que QBO dijo que va en una factura simplificada (serie S, sin destinatario): todo lo que no esté ya en una
    -- línea. Es una factura nueva del mes: con su número si ya está emitida.
    if v_r.decision = 'simplificada' and v_imp - v_nueva - v_exist - v_fue - v_supl > 0 then
      select s.numero into v_sim from public._conta_qbo_simplificadas(p_company, p_mes) s where s.clave = v_r.clave;
      v_partes := v_partes || jsonb_build_array(jsonb_build_object('que', 'nueva', 'cent', v_imp - v_nueva - v_exist - v_fue - v_supl, 'factura', v_sim.numero,
        'cliente', null, 'serie', 'S', 'simplificada', true,
        'porque', case when v_sim.numero is not null then 'En su factura simplificada.' else 'En una factura simplificada (serie S, sin destinatario), por emitir.' end));
      v_nueva := v_imp - v_exist - v_fue - v_supl;
    end if;

    -- R23u · Una cuota de Contasimple cobrada por GoCardless: no va a Cegid, la factura Sumied en la serie 3 (una por cliente,
    -- conta_qbo_contasimple_del_mes). Con su número si ya está emitida (conta_gc_cobro_factura).
    if v_r.tipo = 'gc' and v_imp - v_nueva - v_exist - v_fue - v_supl > 0 then
      v_num := (select ci.number_text from public.conta_gc_cobro_factura gf join public.customer_invoice ci on ci.id = gf.invoice_id
                 where gf.company_id = p_company and gf.gc_id = v_r.clave and ci.series_code = '3' limit 1);
      select k.cliente into v_cs from public._conta_qbo_contasimple_cobros(p_company, v_m) k where k.gc_id = v_r.clave and k.porque is null;
      if v_num is not null or v_cs.cliente is not null then
        v_partes := v_partes || jsonb_build_array(jsonb_build_object('que', 'nueva', 'cent', v_imp - v_nueva - v_exist - v_fue - v_supl, 'factura', v_num,
          'cliente', coalesce(v_cs.cliente, v_cli), 'serie', '3', 'contasimple', true,
          'porque', case when v_num is not null then 'En su factura de Sumied (Contasimple).' else 'En su factura de Contasimple del mes (serie 3), por emitir.' end));
        v_nueva := v_imp - v_exist - v_fue - v_supl;
        v_cli := coalesce(v_cs.cliente, v_cli);
      end if;
      v_cs := null;
    end if;

    -- 2 · Lo que paga una factura que ya existía.
    -- R23l · Con lo que paga de cada factura (conta_banco_decision_parte): una parte por factura, con lo suyo; lo que
    -- quede (de una decisión de facturar, su línea nueva) ya está contado en 1.
    if v_r.dpartes is not null and v_r.decision in ('paga_factura', 'facturar') then
      for v_x in select * from jsonb_array_elements(v_r.dpartes) loop
        v_resto := least((v_x->>'cent')::bigint, greatest(v_imp - v_nueva - v_exist - v_fue - v_supl, 0));
        continue when v_resto <= 0;
        v_num := (select f.ejercicio || '/' || f.serie || '/' || f.codigo from public.conta_cegid_factura f
                   where f.company_id = p_company and f.serie || '/' || f.codigo = v_x->>'factura' order by abs(f.ejercicio - extract(year from v_r.fecha)::int), f.ejercicio desc limit 1);
        v_exist := v_exist + v_resto;
        -- R23m · Lo pagado a cuenta de esa factura este mes (para «Pagos a cuenta de facturas de antes»).
        v_pagos := v_pagos || jsonb_build_array(jsonb_build_object('corto', v_x->>'factura', 'factura', coalesce(v_num, v_x->>'factura'), 'cliente', v_cli, 'cent', v_resto));
        v_partes := v_partes || jsonb_build_array(jsonb_build_object('que', 'existente', 'cent', v_resto, 'factura', coalesce(v_num, v_x->>'factura'),
          'porque', case when v_r.decision = 'facturar' then 'QBO dijo que paga a cuenta de esta factura.' else 'QBO dijo qué facturas paga y cuánto de cada una.' end));
      end loop;
    elsif v_r.decision = 'paga_factura' then
      v_num := (select f.ejercicio || '/' || f.serie || '/' || f.codigo from public.conta_cegid_factura f
                 where f.company_id = p_company and f.serie || '/' || f.codigo = v_r.dfactura order by abs(f.ejercicio - extract(year from v_r.fecha)::int), f.ejercicio desc limit 1);
      v_x := jsonb_build_object('que', 'existente', 'cent', greatest(v_imp - v_nueva - v_exist - v_fue - v_supl, 0), 'factura', coalesce(v_num, v_r.dfactura),
        'porque', 'QBO dijo qué factura paga.');
      if (v_x->>'cent')::bigint > 0 then v_exist := v_exist + (v_x->>'cent')::bigint; v_partes := v_partes || jsonb_build_array(v_x); end if;
    elsif v_r.tipo = 'tarjeta' and v_r.etapa = 'factura_final' and v_r.decision is null then
      v_x := v_tpv->v_r.clave;
      v_resto := greatest(v_imp - v_nueva - v_exist - v_fue - v_supl, 0);
      v_exist := v_exist + v_resto;
      v_partes := v_partes || jsonb_build_array(jsonb_build_object('que', 'existente', 'cent', v_resto, 'factura', v_x->>'num',
        'porque', case when v_x->>'por' = 'cliente' then 'El CRM la da por facturada: la de Cegid de su cliente y su importe.'
                       when v_x->>'por' = 'importe' then 'El CRM la da por facturada: la única de Cegid de ese importe y ese día.'
                       when v_x->>'posibles' is not null then 'El CRM la da por facturada; falta saber cuál es. Puede ser: ' || (v_x->>'posibles') || '.'
                       else 'El CRM la da por facturada; su número no está en lo leído de Cegid.' end));
    elsif v_r.tipo = 'banco' and v_r.decision is null and cardinality(v_r.claves) > 2 and v_cli is not null then
      -- Sus recibos de meses que ya tienen factura en Cegid (regla 1 de la respuesta 7): pagan esa factura.
      v_todos := true; v_n_rec := 0;
      -- Si nada suyo está mandado y su cliente tiene en Cegid una factura de lo que pagó entero, del mes de un recibo o
      -- del del cobro: paga esa (lo que pagó y la factura dicen lo mismo, recargo incluido).
      v_num := null;
      if v_nueva = 0 then
        select f.ejercicio || '/' || f.serie || '/' || f.codigo into v_num from public.conta_cegid_factura f
         where f.company_id = p_company and f.cliente = v_cli and round(f.total * 100) = v_imp
           and date_trunc('month', to_date(f.fecha_cegid::text, 'YYYYMMDD'))::date in (
             select date_trunc('month', coalesce(g.fecha, v_r.fecha))::date from public.conta_banco_cobro_recibo r left join public.conta_gc_cobro g on g.company_id = r.company_id and g.gc_id = r.gc_id
              where r.company_id = p_company and 'mov:' || r.movement_id = v_r.clave
             union select date_trunc('month', v_r.fecha)::date)
         order by f.fecha_cegid desc limit 1;
      end if;
      if v_num is not null then
        v_exist := v_imp;
        v_partes := v_partes || jsonb_build_array(jsonb_build_object('que', 'existente', 'cent', v_imp, 'factura', v_num,
          'porque', 'Sus recibos ya están facturados en Cegid, en esta factura de lo mismo que pagó.'));
      end if;
      for v_rec in
        select r.gc_id, round(r.importe * 100)::bigint cent, date_trunc('month', coalesce(g.fecha, v_r.fecha))::date mes_r,
               exists (select 1 from public.conta_cegid_incidencia i where i.company_id = p_company and i.mes = v_m and i.estado in ('mandando', 'mandada', 'facturada') and i.gc_cobro_id = r.gc_id) mandado
          from public.conta_banco_cobro_recibo r left join public.conta_gc_cobro g on g.company_id = r.company_id and g.gc_id = r.gc_id
         where r.company_id = p_company and 'mov:' || r.movement_id = v_r.clave order by g.fecha, r.gc_id
      loop
        exit when v_exist = v_imp;
        v_n_rec := v_n_rec + 1;
        if v_rec.mandado then v_todos := false; continue; end if;
        -- La de su cliente en el mes del recibo: la que da lo que pagó, si la hay; si no, la de ese mes.
        select f.ejercicio || '/' || f.serie || '/' || f.codigo into v_num from public.conta_cegid_factura f
         where f.company_id = p_company and f.cliente = v_cli and to_date(f.fecha_cegid::text, 'YYYYMMDD') >= v_rec.mes_r
           and to_date(f.fecha_cegid::text, 'YYYYMMDD') < (v_rec.mes_r + interval '1 month')::date
         order by (round(f.total * 100) = v_imp) desc, (round(f.total * 100) = v_rec.cent) desc, f.fecha_cegid desc limit 1;
        if v_num is null then v_todos := false; continue; end if;
        v_exist := v_exist + v_rec.cent;
        v_partes := v_partes || jsonb_build_array(jsonb_build_object('que', 'existente', 'cent', v_rec.cent, 'factura', v_num,
          'porque', format('Su recibo de %s ya está facturado en Cegid.', public._conta_gestoria_mes(v_rec.mes_r))));
      end loop;
      -- Sin nada mandado y con todos sus recibos facturados, el recargo va con ellos: paga la factura que ya existe.
      if v_todos and v_n_rec > 0 and v_nueva = 0 and v_imp - v_exist > 0 then
        v_partes := jsonb_set(v_partes, array[(jsonb_array_length(v_partes) - 1)::text, 'cent'], to_jsonb(((v_partes->-1->>'cent')::bigint + v_imp - v_exist)));
        v_exist := v_imp;
      end if;
    end if;

    -- 3 · Lo que queda: falta saber de quién es o qué paga. Con lo que dice Pendientes, si está.
    v_resto := v_imp - v_nueva - v_exist - v_fue - v_supl;
    if v_resto > 0 then
      select p.motivo into v_motivo from public.conta_factura_pendiente p
       where p.company_id = p_company and p.deshecho_at is null and p.resuelto_at is null
         and (p.clave = v_r.clave or p.clave = 'gc:' || v_r.clave or (v_r.party is not null and p.clave like 'ficha:%' and p.clave like '%' || v_r.party::text))
       order by (p.clave = v_r.clave or p.clave = 'gc:' || v_r.clave) desc limit 1;
      -- Un pago del banco o con tarjeta: si su cliente tiene una sola factura de Cegid de ese importe, este mes o el de
      -- antes, que nadie paga ya por decisión de QBO, se propone (no se da por hecha: la confirma QBO). Un recibo de
      -- GoCardless es la cuota de este mes, no paga la de antes: no se propone.
      v_prop := null;
      if v_cli is not null and v_r.tipo <> 'gc' then
        select min(f.ejercicio || '/' || f.serie || '/' || f.codigo) into v_prop from public.conta_cegid_factura f
         where f.company_id = p_company and f.cliente = v_cli and round(f.total * 100) = v_resto
           and to_date(f.fecha_cegid::text, 'YYYYMMDD') >= v_mesant and to_date(f.fecha_cegid::text, 'YYYYMMDD') < v_fin
           and f.serie || '/' || f.codigo not in (select d.factura from public.conta_banco_decision d where d.company_id = p_company and d.decision = 'paga_factura' and d.factura is not null
                                                  union select pt.factura from public.conta_banco_decision_parte pt where pt.company_id = p_company)
        having count(*) = 1;
      end if;
      v_partes := v_partes || jsonb_build_array(jsonb_build_object('que', 'pendiente', 'cent', v_resto, 'factura', null, 'propuesta', v_prop,
        'porque', coalesce(v_motivo, case when v_r.tipo = 'gc' and v_r.mes_origen is not null
                                            then format('Cobrado el %s y pagado en una remesa de este mes, sin factura: se factura en este mes.', to_char(v_r.fecha, 'DD/MM/YYYY'))
                                          when v_r.tipo = 'gc' then 'Aún no está en ninguna factura del mes ni en Pendientes.'
                                          when v_r.decision = 'facturar' then 'QBO dijo que se factura y aún no está en la factura del mes.'
                                          else 'Falta saber de quién es o qué paga.' end)));
    end if;

    v_cobrado := v_cobrado + v_imp - v_fue;
    v_t_nueva := v_t_nueva + v_nueva; v_t_exist := v_t_exist + v_exist; v_t_pend := v_t_pend + greatest(v_resto, 0); v_t_supl := v_t_supl + v_supl;
    v_t_dif := v_t_dif + least(v_resto, 0);
    v_nombre := (select p.name from public.conta_cobro_cliente c join public.party p on p.id = c.party_id where c.company_id = p_company and c.codigo_cliente = v_cli limit 1);
    v_cobros := v_cobros || jsonb_build_array(jsonb_build_object('clave', v_r.clave, 'fecha', v_r.fecha, 'via', v_r.via, 'cliente', v_cli, 'nombre', v_nombre,
      'importe_cent', v_imp - v_fue, 'nueva_cent', v_nueva, 'existente_cent', v_exist, 'pendiente_cent', greatest(v_resto, 0), 'diferencia_cent', least(v_resto, 0),
      'suplido_recibido_cent', v_supl,
      'donde', case when least(v_resto, 0) < 0 then 'no_cuadra'
                    when (v_nueva > 0)::int + (v_exist > 0)::int + (v_resto > 0)::int + (v_supl > 0)::int > 1 then 'varias'
                    when v_nueva > 0 then 'nueva' when v_exist > 0 then 'existente' when v_supl > 0 then 'suplido_recibido' when v_resto > 0 then 'pendiente' else 'fuera' end,
      'de_antes', v_r.mes_origen, 'partes', v_partes));
  end loop;

  -- Las facturas del mes: las de Sumied (emitidas o por emitir) y las de Cegid de ese mes.
  -- R23n · Y las simplificadas (serie S, sin destinatario), emitidas o por emitir, cada una con su cobro (día, vía e
  -- importe) y la nota interna de QBO sobre quién pagó, que no sale en la factura.
  with emitidas as (
    select ci.number_text numero, ci.issue_date fecha, e.cliente, round(ci.total * 100)::bigint total_cent, 'sumied'::text origen,
           case when e.prueba then 'prueba' else 'emitida' end estado, e.serie, false simplificada, null::jsonb cobro, null::text nota
      from public.conta_factura_sumied_emitida e join public.customer_invoice ci on ci.id = e.invoice_id
     where e.company_id = p_company and e.mes = v_m
  ), simplificadas as (
    select s.numero, s.fecha_factura fecha, null::int cliente, coalesce(s.total_cent, s.cent) total_cent, 'sumied'::text origen,
           case when s.invoice_id is null then 'por_emitir' else 'emitida' end estado, 'S'::text serie, true simplificada,
           jsonb_build_object('fecha', s.fecha, 'via', s.via, 'cent', s.cent) cobro, s.nota
      from public._conta_qbo_simplificadas(p_company, p_mes) s
  ), por_emitir as (
    -- R23u · Con las de Contasimple (serie 3) de GoCardless, sumadas a la línea de la serie 3 del mismo cliente si la hay.
    select null::text numero, null::date fecha, x.cliente, sum(x.cent)::bigint total_cent, 'sumied'::text origen, 'por_emitir'::text estado, x.serie,
           false simplificada, null::jsonb cobro, null::text nota
      from (select i.cliente, round(i.total * 100)::bigint cent, i.serie
      from public.conta_cegid_incidencia i
     where i.company_id = p_company and i.mes = v_m and i.estado in ('mandando', 'mandada') and i.numero_factura is null
       and not exists (select 1 from public.conta_gc_cobro_factura gf where gf.company_id = i.company_id and gf.gc_id = i.gc_cobro_id)
       and not exists (select 1 from public.conta_factura_sumied_emitida e where e.company_id = i.company_id and e.mes = v_m and e.serie = i.serie and e.cliente = i.cliente)
       and not exists (select 1 from public.conta_factura_correccion c where c.company_id = i.company_id and c.mes = p_mes and c.serie = i.serie and c.cliente = i.cliente
                         and c.clave = i.gc_cobro_id and c.tipo = 'no_se_factura' and c.deshecho_at is null)
            union all
            select k.cliente, k.cent, '3' from public._conta_qbo_contasimple_cobros(p_company, v_m) k
             where k.porque is null
               and not exists (select 1 from public.conta_factura_sumied_emitida e where e.company_id = p_company and e.mes = v_m and e.serie = '3' and e.cliente = k.cliente)) x
     group by x.serie, x.cliente
  ), cegid as (
    select f.ejercicio || '/' || f.serie || '/' || f.codigo numero, to_date(f.fecha_cegid::text, 'YYYYMMDD') fecha, f.cliente, round(coalesce(f.total, 0) * 100)::bigint total_cent,
           'cegid'::text origen, 'emitida'::text estado, f.serie, false simplificada, null::jsonb cobro, null::text nota
      from public.conta_cegid_factura f
     where f.company_id = p_company and f.fecha_cegid >= to_char(p_mes, 'YYYYMMDD')::bigint and f.fecha_cegid < to_char(v_fin, 'YYYYMMDD')::bigint
  ), todas as (select * from emitidas union all select * from simplificadas union all select * from por_emitir union all select * from cegid)
  select coalesce(jsonb_agg(jsonb_build_object('numero', t.numero, 'fecha', t.fecha, 'cliente', t.cliente,
           'nombre', case when t.simplificada then 'Factura simplificada (sin destinatario)'
                          else (select p.name from public.conta_cobro_cliente c join public.party p on p.id = c.party_id where c.company_id = p_company and c.codigo_cliente = t.cliente limit 1) end,
           'total_cent', t.total_cent, 'origen', t.origen, 'estado', t.estado, 'serie', t.serie)
           || case when t.simplificada then jsonb_build_object('simplificada', true, 'cobro', t.cobro, 'nota', t.nota) else '{}'::jsonb end
           order by t.origen desc, t.estado <> 'por_emitir', t.fecha nulls last, t.numero, t.cliente), '[]'::jsonb), coalesce(sum(t.total_cent), 0)
    into v_facturas, v_total_f from todas t;

  -- R23m · Los pagos a cuenta de facturas que ya existían (lo que QBO dijo que paga de cada una): la factura, su total, lo
  -- pagado este mes, lo pagado antes y lo que le queda. Solo las que este mes no se pagan enteras.
  -- R23n (Julio, 30/11) · Sumied apunta lo pagado de cada factura desde el primer mes que factura: lo de antes no está en Sumied.
  -- Lo pagado antes es lo apuntado en Sumied (partes de meses de antes) más lo comprobado a mano (conta_factura_pago_anterior,
  -- con su nota). Una factura de antes de ese mes sin nada comprobado no dice lo que le queda: lo dice así, sin inventar deuda.
  select coalesce(jsonb_agg(x order by x->>'factura'), '[]'::jsonb) into v_acuenta from (
    select jsonb_build_object('factura', min(p->>'factura'), 'cliente', min((p->>'cliente')::int),
             'nombre', (select pa.name from public.conta_cobro_cliente c join public.party pa on pa.id = c.party_id where c.company_id = p_company and c.codigo_cliente = min((p->>'cliente')::int) limit 1),
             'fecha_factura', f.dia, 'total_cent', f.cent, 'pagado_mes_cent', sum((p->>'cent')::bigint),
             'pagado_antes_cent', coalesce(an.cent, 0) + coalesce(pa.cent, 0),
             'antes_conocido', f.dia >= v_desde or coalesce(pa.n, 0) > 0,
             'antes_nota', case when f.dia >= v_desde or coalesce(pa.n, 0) > 0 then pa.nota
                                else format('Pagos anteriores al %s: no están en Sumied.', to_char(v_desde, 'DD/MM/YYYY')) end,
             'queda_cent', case when f.dia >= v_desde or coalesce(pa.n, 0) > 0 then f.cent - sum((p->>'cent')::bigint) - coalesce(an.cent, 0) - coalesce(pa.cent, 0) end) x
      from jsonb_array_elements(v_pagos) p
      left join lateral (select round(cf.total * 100)::bigint cent, cf.ejercicio, to_date(cf.fecha_cegid::text, 'YYYYMMDD') dia from public.conta_cegid_factura cf
                          where cf.company_id = p_company and cf.serie || '/' || cf.codigo = p->>'corto' order by cf.ejercicio desc limit 1) f on true
      left join lateral (select sum(pt.cent)::bigint cent from public.conta_banco_decision_parte pt
                          where pt.company_id = p_company and pt.factura = p->>'corto'
                            and coalesce((select b.mes from public.conta_banco_cobro b where 'mov:' || b.movement_id = pt.clave and b.company_id = p_company),
                                         (select date_trunc('month', t.pagado_en at time zone 'Europe/Madrid')::date from public.conta_banco_cobro_tarjeta t
                                           where t.company_id = p_company and public._conta_qbo_clave_tpv(t.pagado_en, t.importe) = pt.clave)) < p_mes) an on true
      left join lateral (select count(*)::int n, sum(x.cent)::bigint cent, string_agg(x.nota, ' · ' order by x.fecha nulls last, x.at) nota
                           from public.conta_factura_pago_anterior x
                          where x.company_id = p_company and x.factura = p->>'corto' and x.ejercicio = f.ejercicio) pa on true
     group by p->>'corto', f.cent, f.dia, an.cent, pa.n, pa.cent, pa.nota
    having f.cent is null or sum((p->>'cent')::bigint) <> f.cent) y;

  return jsonb_build_object(
    'mes', v_m, 'pagos_a_cuenta', v_acuenta,
    'facturas', v_facturas, 'total_facturas', v_total_f, 'total_cobros', v_cobrado,
    'cobrado_cent', v_cobrado, 'con_factura_nueva_cent', v_t_nueva, 'con_factura_existente_cent', v_t_exist, 'pendiente_cent', v_t_pend,
    'suplido_recibido_cent', v_t_supl,
    'diferencia_cent', v_cobrado - v_t_nueva - v_t_exist - v_t_pend - v_t_supl, 'cuadra', v_cobrado = v_t_nueva + v_t_exist + v_t_pend + v_t_supl,
    'cobros', v_cobros, 'fuera', v_fuera,
    'leido_at', now(),
    'frase', format('Cobrado %s € · con factura %s € ·%s pendiente de aplicar %s € · diferencia %s €', public._conta_qbo_eur(v_cobrado),
      public._conta_qbo_eur(v_t_nueva + v_t_exist), case when v_t_supl > 0 then format(' suplidos recibidos %s € ·', public._conta_qbo_eur(v_t_supl)) else '' end,
      public._conta_qbo_eur(v_t_pend), public._conta_qbo_eur(v_cobrado - v_t_nueva - v_t_exist - v_t_pend - v_t_supl)));
end $$;

-- 2 · «En lugar del nombre».
create or replace function public.conta_factura_correccion_guardar(p_company uuid, p_mes date, p_serie text, p_cliente integer, p_clave text, p_tipo text, p_datos jsonb)
returns jsonb language plpgsql security definer set search_path = public as $guardar$
declare
  v_cuenta uuid := public._conta_gestoria_puede(p_company);
  v_s text := nullif(upper(trim(coalesce(p_serie, ''))), '');
  v_k text := nullif(trim(coalesce(p_clave, '')), '');
  v_base numeric;
  v_d jsonb := '{}'::jsonb;
  v_concepto text; v_mesv text; v_texto text; v_t jsonb; v_suma numeric := 0; v_n int := 0; v_nombre text; v_imp numeric;
  v_motivo text; v_factura text; v_frase text;
  v_id uuid;
  v_dicho text;
  v_titular text; v_cta uuid; v_cta_code text; v_cta_nombre text; v_total bigint; v_origen text; v_asiento uuid; v_antes jsonb;
begin
  if p_mes is null or p_mes <> date_trunc('month', p_mes)::date then raise exception 'El mes va como el día 1 del mes.' using errcode = '22023'; end if;
  if v_s is null or v_s !~ '^[0-9A-Z]{1,5}$' then raise exception 'Falta la serie.' using errcode = '22023'; end if;
  if coalesce(p_cliente, 0) <= 0 then raise exception 'Falta el cliente de la factura.' using errcode = '22023'; end if;
  if v_k is null then raise exception 'Falta la línea de la factura.' using errcode = '22023'; end if;
  if p_tipo is null or p_tipo not in ('servicio', 'no_se_factura') then raise exception 'Esa corrección no existe.' using errcode = '22023'; end if;
  if p_datos is null or jsonb_typeof(p_datos) <> 'object' then raise exception 'Falta lo corregido.' using errcode = '22023'; end if;
  -- La línea: el cobro mandado vivo de ese cliente y esa serie, del mes de la factura.
  select i.base, round(i.total * 100)::bigint, coalesce(i.origen_clave, i.gc_cobro_id) into v_base, v_total, v_origen from public.conta_cegid_incidencia i
   where i.company_id = p_company and i.gc_cobro_id = v_k and i.cliente = p_cliente and upper(trim(i.serie)) = v_s
     and i.mes = to_char(p_mes, 'YYYY-MM') and i.estado in ('mandando', 'mandada', 'facturada');
  if not found then raise exception 'Esa línea no está entre lo mandado del cliente % en la serie % de este mes.', p_cliente, v_s using errcode = 'P0002'; end if;

  if p_tipo = 'servicio' then
    v_concepto := nullif(trim(coalesce(p_datos->>'concepto', '')), '');
    v_mesv := nullif(trim(coalesce(p_datos->>'mes', '')), '');
    if v_concepto is not null then
      if v_concepto !~ '^[0-9]{1,6}$' then raise exception 'El servicio no es un concepto de Cegid.' using errcode = '22023'; end if;
      v_d := v_d || jsonb_build_object('concepto', v_concepto);
    end if;
    if v_mesv is not null then
      if v_mesv !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes del servicio va como AAAA-MM.' using errcode = '22023'; end if;
      if to_date(v_mesv || '-01', 'YYYY-MM-DD') > p_mes or to_date(v_mesv || '-01', 'YYYY-MM-DD') < (p_mes - interval '24 months')::date then
        raise exception 'El mes del servicio tiene que ser de los dos años de antes de la factura, como mucho el de la factura.' using errcode = '22023';
      end if;
      v_d := v_d || jsonb_build_object('mes', v_mesv);
    end if;
    if p_datos ? 'trabajadores' and jsonb_typeof(p_datos->'trabajadores') = 'array' and jsonb_array_length(p_datos->'trabajadores') > 0 then
      for v_t in select * from jsonb_array_elements(p_datos->'trabajadores') loop
        v_nombre := nullif(regexp_replace(trim(coalesce(v_t->>'nombre', '')), '\s+', ' ', 'g'), '');
        if v_nombre is null then raise exception 'Escribe el nombre de cada trabajador.' using errcode = '22023'; end if;
        if length(v_nombre) > 80 then raise exception 'El nombre de un trabajador es demasiado largo: como mucho 80 letras.' using errcode = '22023'; end if;
        begin v_imp := (v_t->>'importe')::numeric; exception when others then v_imp := null; end;
        if v_imp is null or v_imp <= 0 or v_imp <> round(v_imp, 2) then raise exception 'El importe de % va en euros, de más de 0 y con dos decimales.', v_nombre using errcode = '22023'; end if;
        v_suma := v_suma + v_imp; v_n := v_n + 1;
        if v_n > 50 then raise exception 'Como mucho 50 trabajadores en una línea.' using errcode = '22023'; end if;
      end loop;
      if v_base is null or v_suma <> v_base then
        raise exception 'Los trabajadores suman %, y la línea es de % (sin IVA): tienen que sumar lo mismo.', public._conta_gestoria_euros(v_suma), public._conta_gestoria_euros(coalesce(v_base, 0)) using errcode = '22023';
      end if;
      v_d := v_d || jsonb_build_object('trabajadores', (select jsonb_agg(jsonb_build_object('nombre', regexp_replace(trim(x->>'nombre'), '\s+', ' ', 'g'), 'importe', round((x->>'importe')::numeric, 2)))
        from jsonb_array_elements(p_datos->'trabajadores') x));
    end if;
    -- R22g · «Añadir un texto»: sale en la factura del cliente detrás del mes. Una línea, como mucho 80 letras.
    if coalesce(p_datos->>'texto', '') ~ '[[:cntrl:]]' then raise exception 'El texto va en una sola línea.' using errcode = '22023'; end if;
    v_texto := nullif(regexp_replace(trim(coalesce(p_datos->>'texto', '')), '\s+', ' ', 'g'), '');
    if v_texto is not null then
      if length(v_texto) > 80 then raise exception 'El texto es demasiado largo: como mucho 80 letras.' using errcode = '22023'; end if;
      v_d := v_d || jsonb_build_object('texto', v_texto);
      -- A05 (Julio, 02/12) · «En lugar del nombre»: el texto es lo que dice la línea, no el título del concepto de Cegid.
      if coalesce(p_datos->>'en_lugar_del_nombre', '') = 'true' then v_d := v_d || jsonb_build_object('en_lugar_del_nombre', true); end if;
    elsif coalesce(p_datos->>'en_lugar_del_nombre', '') = 'true' then
      raise exception 'Escribe lo que dice la línea en lugar de su nombre.' using errcode = '22023';
    end if;
    if v_d = '{}'::jsonb then raise exception 'No has cambiado nada: elige el servicio, el mes, los trabajadores o escribe un texto.' using errcode = '22023'; end if;
    v_dicho := format('Apuntada la corrección de la línea en la factura del cliente %s.', p_cliente);
  else
    v_motivo := p_datos->>'motivo';
    if v_motivo = 'ya_facturado' then
      v_factura := nullif(trim(coalesce(p_datos->>'factura', '')), '');
      if v_factura is null then raise exception 'Escribe en qué factura está ya (por ejemplo 2026/1/0412).' using errcode = '22023'; end if;
      if length(v_factura) > 30 then raise exception 'El número de la factura es demasiado largo: como mucho 30 letras.' using errcode = '22023'; end if;
      v_d := jsonb_build_object('motivo', v_motivo, 'factura', v_factura);
      v_dicho := format('Apuntado: la línea no se factura, ya está en la %s. Sale de la factura del cliente %s.', v_factura, p_cliente);
    elsif v_motivo = 'no_es_cliente' then
      v_frase := nullif(regexp_replace(trim(coalesce(p_datos->>'frase', '')), '\s+', ' ', 'g'), '');
      if v_frase is null then raise exception 'Escribe en una frase qué es este cobro.' using errcode = '22023'; end if;
      if length(v_frase) > 200 then raise exception 'La frase es demasiado larga: como mucho 200 letras.' using errcode = '22023'; end if;
      v_d := jsonb_build_object('motivo', v_motivo, 'frase', v_frase);
      v_dicho := format('Apuntado: la línea no se factura, no es de un cliente («%s»). Sale de la factura del cliente %s.', v_frase, p_cliente);
    elsif v_motivo = 'suplido_recibido' then
      -- R23m · Regla de QBO (30/11): un suplido recibido no se factura al cobrarlo. Va a la 555 a nombre del cliente o de la
      -- sociedad (la elegida, la suya o una nueva «Suplidos <nombre>»), con su asiento propuesto banco → 555.
      v_titular := nullif(regexp_replace(trim(coalesce(p_datos->>'titular', '')), '\s+', ' ', 'g'), '');
      if v_titular is null then raise exception 'Escribe a nombre de quién es el suplido (el cliente o la sociedad).' using errcode = '22023'; end if;
      if length(v_titular) > 120 then raise exception 'El nombre es demasiado largo: como mucho 120 letras.' using errcode = '22023'; end if;
      v_cta := public._conta_qbo_cuenta_555(p_company, v_titular, nullif(p_datos->>'cuenta_id', '')::uuid, true, public.conta_nombre_actor());
      select code, name into v_cta_code, v_cta_nombre from public.company_account where id = v_cta;
      -- Si ya había otro suplido recibido en esta línea, su asiento propuesto se va con él.
      select datos into v_antes from public.conta_factura_correccion
       where company_id = p_company and mes = p_mes and serie = v_s and cliente = p_cliente and clave = v_k and tipo = 'no_se_factura' and deshecho_at is null;
      perform public._conta_qbo_suplido_asiento_quitar(nullif(v_antes->>'asiento_id', '')::uuid);
      v_asiento := public._conta_qbo_suplido_asiento(p_company, v_origen, v_total, v_cta, v_titular, public.conta_nombre_actor());
      v_d := jsonb_build_object('motivo', v_motivo, 'titular', v_titular, 'cuenta_id', v_cta, 'cuenta', v_cta_code, 'asiento_id', v_asiento);
      v_dicho := format('Apuntado: la línea no se factura, es un suplido recibido. Va a la %s (%s), con su asiento propuesto. Sale de la factura del cliente %s.', v_cta_code, v_cta_nombre, p_cliente);
    else
      raise exception 'Di por qué no se factura: ya estaba facturado, no es de un cliente o es un suplido recibido.' using errcode = '22023';
    end if;
  end if;

  -- R23m · La que se sustituye, si era un suplido recibido de otra vez, deja su asiento propuesto.
  if p_tipo = 'no_se_factura' and v_motivo <> 'suplido_recibido' then
    perform public._conta_qbo_suplido_asiento_quitar((select nullif(c.datos->>'asiento_id', '')::uuid from public.conta_factura_correccion c
      where c.company_id = p_company and c.mes = p_mes and c.serie = v_s and c.cliente = p_cliente and c.clave = v_k and c.tipo = 'no_se_factura' and c.deshecho_at is null));
  end if;
  update public.conta_factura_correccion set deshecho_por = public.conta_nombre_actor(), deshecho_por_id = auth.uid(), deshecho_at = now()
   where company_id = p_company and mes = p_mes and serie = v_s and cliente = p_cliente and clave = v_k and tipo = p_tipo and deshecho_at is null;
  insert into public.conta_factura_correccion (account_id, company_id, mes, cliente, serie, clave, tipo, datos, quien, quien_id)
  values (v_cuenta, p_company, p_mes, p_cliente, v_s, v_k, p_tipo, v_d, public.conta_nombre_actor(), auth.uid())
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'frase', v_dicho);
end $guardar$;
