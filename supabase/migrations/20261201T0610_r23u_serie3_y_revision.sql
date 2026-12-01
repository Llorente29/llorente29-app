-- supabase/migrations/20261201T0610_r23u_serie3_y_revision.sql
--
-- R23u (Julio, 01/12) · Que ningún cobro de noviembre de QBO se quede sin factura, y la serie 3 en la revisión.
--
--   1 · LA 3/54. La línea de Contasimple (serie 3, concepto 0016) del cobro del banco del 16/11 del cliente 54 (24,20 €, decisión
--       de la tanda R23m) está mandada en conta_cegid_incidencia, pero el lote de la serie 3 lo armaba la base solo con las cuotas
--       de Contasimple de GoCardless: al emitir se quedaba sin factura. conta_qbo_contasimple_del_mes (CAMBIA, misma firma, con
--       respaldo) arma ahora la serie 3 con las dos cosas: las cuotas de GoCardless y las líneas de la serie 3 mandadas (vivas,
--       sin factura y sin «No se factura»), una factura por cliente, con la forma de pago de sus cobros (transferencia para el
--       banco). conta_qbo_emitir no cambia: ya daba por buenas, en la serie 3, las líneas retiradas de Cegid de ese cliente
--       (_conta_qbo_cobrado_de). Medido en SOLO LECTURA el 01/12: 11 facturas, 508,20 € (10 de GoCardless, 484,00 €, y la 54).
--   2 · LA RELACIÓN DEL MES. conta_qbo_relacion_del_mes (CAMBIA, misma firma, con respaldo) daba las 10 cuotas de Contasimple de
--       GoCardless como «pendiente» (484,00 € de los 605,00 €): van en su factura nueva de la serie 3 (por emitir, o con su número
--       si ya está emitida), y la lista de facturas del mes lleva las de Contasimple por emitir. El cuadre no cambia de total.
--   3 · «REVISADA AL DECIDIR» SOLO CON UNA PERSONA (Julio, 01/12). _conta_es_automatico (AÑADE): quien firma es un proceso
--       automático (la sincronización de GoCardless reescribió el 01/12 a las 00:00 las 342 fichas, también «unir su GoCardless
--       a la ficha»: 53 con gc_casado_por = 'persona', todas firmadas ahora «GoCardless»). _conta_factura_decidida ya no cuenta
--       ninguna decisión firmada así, en ninguna serie. Lo de noviembre que ya estaba marcado, en la 0612 (autorizo).
--   4 · «REVISADA AL DECIDIR» EN LA SERIE 3 (la regla del R23r, 2340). _conta_factura_decidida (CAMBIA, misma firma, con
--       respaldo): en la serie 3 cuenta también las cuotas de Contasimple de GoCardless como líneas de la factura (sin decisión
--       propia: vale la de su ficha, como las demás). _conta_factura_revision_decision_tg (CAMBIA, con respaldo): una decisión
--       sobre la ficha revisa también su factura de Contasimple. Lo de noviembre, en la 0615 (autorizo).
-- No escribe ninguna fila al aplicarse. No habla con Cegid, GoCardless ni Bitrix24; no emite. Nada en el camino del pedido.
-- cambia: public.conta_qbo_contasimple_del_mes · prueba: supabase/staging/sql/20261201_r23u_serie3_y_revision_prueba.sql
-- cambia: public.conta_qbo_relacion_del_mes · prueba: supabase/staging/sql/20261201_r23u_serie3_y_revision_prueba.sql
-- cambia: public._conta_factura_decidida · prueba: supabase/staging/sql/20261201_r23u_serie3_y_revision_prueba.sql
-- cambia: public._conta_factura_revision_decision_tg · prueba: supabase/staging/sql/20261201_r23u_serie3_y_revision_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20261201T0610_r23u_serie3_y_revision.down.sql

-- Las de antes, guardadas para la vuelta atrás (md5 de prosrc en producción el 01/12 = el de su fichero: 0745, 2230 y 2340).
select public._respaldar_funcion('public.conta_qbo_contasimple_del_mes(uuid,text)', '20261201T0610_r23u_serie3_y_revision');
select public._respaldar_funcion('public.conta_qbo_relacion_del_mes(uuid,date)', '20261201T0610_r23u_serie3_y_revision');
select public._respaldar_funcion('public._conta_factura_decidida(uuid,text,text,int)', '20261201T0610_r23u_serie3_y_revision');
select public._respaldar_funcion('public._conta_factura_revision_decision_tg()', '20261201T0610_r23u_serie3_y_revision');

-- 1 · La serie 3: Contasimple de GoCardless y las líneas de la serie 3 mandadas -------------------------------------------------
create or replace function public.conta_qbo_contasimple_del_mes(p_company uuid, p_mes text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid; v_serv text; v_fact jsonb; v_fuera jsonb;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes va como AAAA-MM.' using errcode = '22023'; end if;
  v_serv := public._conta_qbo_mes_palabras(((p_mes || '-01')::date - interval '1 month')::date);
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
      'lineas', jsonb_agg(jsonb_build_object('concepto', 'Contasimple · ' || v_serv, 'base_cent', k.base_cent, 'iva_cent', k.cent - k.base_cent) order by k.fecha, k.gc_id),
      'suplidos', '[]'::jsonb,
      'total_cent', sum(k.cent),
      -- Lo que pinta su PDF: una fila por cobro; la forma de pago, la de sus cobros (la domiciliación con su cuenta oculta, la
      -- transferencia o la tarjeta; «Varias formas» si son distintas), pagada el día del último cobro.
      'pdf', jsonb_build_object(
        'filas', jsonb_agg(jsonb_build_object('tipo', 'linea', 'nombre', 'Contasimple', 'mes', v_serv, 'explicacion', null, 'cantidad', 1,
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
comment on function public.conta_qbo_contasimple_del_mes(uuid, text) is
  'R23g · R23u · Las facturas de la serie 3 (Contasimple) del mes, una por cliente: las cuotas de GoCardless y las líneas de la serie 3 mandadas a Cegid (un cobro del banco o con tarjeta), con lo que pinta su PDF; y lo que no se puede facturar, con su porqué. Solo lee.';

-- 2 · La relación del mes: Contasimple de GoCardless en su factura nueva --------------------------------------------------------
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
             null::text decision, null::text dfactura, null::int dcliente, null::text etapa, null::text estado, null::text via_banco, null::date mes_origen, null::jsonb dpartes, null::uuid dcuenta, null::text dtitular, null::uuid dasiento
        from public.conta_gc_cobro g
       where g.company_id = p_company and g.fecha >= p_mes and g.fecha < v_fin and g.estado in ('confirmed', 'paid_out')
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
        'porque', coalesce(v_motivo, case when v_r.tipo = 'gc' then 'Aún no está en ninguna factura del mes ni en Pendientes.'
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

comment on function public.conta_qbo_relacion_del_mes(uuid, date) is
  'R23f · La relación de cobros y facturas de un mes (acuerdo con el X36): cada cobro, en su factura nueva, en la factura que ya existía que paga o pendiente de aplicar; lo que no es un cobro, fuera. Las facturas del mes (Sumied y Cegid) con número, fecha, cliente y total. R23k: cada cobro cuenta también sus partes repartidas a otro cliente («<clave>:reparto»). R23l: un cobro con partes (conta_banco_decision_parte) va en esas facturas, una parte por factura. R23m: un suplido recibido (decisión o «No se factura») no es factura ni pago de factura: va a la 555 de su titular y cuadra al céntimo. R23n: un cobro en una factura simplificada (serie S) va en una factura nueva del mes; la lista de facturas lleva cada simplificada con su cobro y su nota interna. R23u: una cuota de Contasimple de GoCardless va en su factura de la serie 3. Solo lee.';

-- 3 · «Revisada al decidir» en la serie 3 --------------------------------------------------------------------------------------
-- R23u (Julio, 01/12: «no acepto un "revisada" que nadie revisó») · Si quien firma una decisión es un proceso automático y no
-- una persona: vacío, la sincronización de GoCardless o de Bitrix24, el cron, el sistema o una tanda que no dice de qué persona
-- es (empieza por su código: «K14f · códigos de Cegid del 27/11»). Una persona: su nombre o su correo, y lo que una persona
-- decidió y cargó una tanda en su nombre («QBO vía Julio (30/11, R23m)», «Julio (27/11)»).
create or replace function public._conta_es_automatico(p_quien text)
returns boolean language sql immutable as $auto$
  select coalesce(btrim(p_quien), '') = ''
      or lower(btrim(p_quien)) ~ '^(gocardless|bitrix|bitrix24|cron|sistema|sumied|autom[aá]tico|sincronizaci[oó]n)\y'
      or btrim(p_quien) ~ '^[A-Z]{1,3}[0-9]+[a-z0-9]* · '
$auto$;
revoke all on function public._conta_es_automatico(text) from public, anon, authenticated;

create or replace function public._conta_factura_decidida(p_company uuid, p_mes text, p_serie text, p_cliente int)
returns jsonb language plpgsql stable security definer set search_path = public as $decidida$
declare
  v_mes date := (p_mes || '-01')::date;
  r public.conta_factura_revision;
  l record;
  v_total numeric := 0; v_cubierto numeric := 0; v_lineas int := 0;
  v_nueva boolean; v_hay_nueva boolean := false; v_quitada boolean := false; v_cambio_factura boolean := false;
  d record;
  v_que text[] := '{}'; v_ultima timestamptz; v_quien text; v_lanzo text;
  v_q text; v_at timestamptz; v_dq text;
  f record; v_desde timestamptz;
begin
  select * into r from public.conta_factura_revision
   where company_id = p_company and mes = v_mes and serie = p_serie and cliente = p_cliente and sustituido_at is null;
  if r.id is not null and r.estado = 'error' then return jsonb_build_object('decidida', false, 'porque', 'Tiene «Hay un error»: sale en Pendientes.'); end if;

  -- 4 · De la FICHA del cliente (vale para cada línea que no tenga una decisión propia): «Juntar fichas», atar la ficha al
  -- código de Cegid o unir su GoCardless a la ficha, hechos por una persona (en pantalla o en una tanda) en el mes que se
  -- factura y, si la factura ya estaba revisada, después de revisarla. La más reciente.
  v_desde := coalesce(r.at, v_mes::timestamptz);
  select * into f from (
    select u.hecho_por_nombre quien, u.hecho_at at, 'juntar dos fichas del cliente' que
      from public.conta_cliente_union u join public.conta_cobro_cliente c on c.company_id = u.company_id and c.party_id in (u.kept_party_id, u.gone_party_id)
     where u.company_id = p_company and c.codigo_cliente = p_cliente and u.deshecho_at is null and u.hecho_at >= v_desde
    union all
    select a.quien, a.at, format('atar la ficha al cliente %s', a.codigo) from public.conta_cegid_atado a
     where a.company_id = p_company and a.codigo = p_cliente and a.at >= v_desde
    union all
    select c.updated_by_name, c.updated_at, 'unir su GoCardless a la ficha' from public.conta_cobro_cliente c
     where c.company_id = p_company and c.codigo_cliente = p_cliente and c.gc_casado_por = 'persona' and c.updated_at >= v_desde
  ) x where not public._conta_es_automatico(x.quien) order by x.at desc limit 1;

  for l in
    select i.gc_cobro_id clave, i.total, i.mandada_at, i.corregida_at, i.parte, i.origen_clave, i.mandada_por,
           (select c from public.conta_qbo_cambio_cliente c
             where c.company_id = p_company and c.mes = p_mes and c.serie = p_serie and (c.a = p_cliente or c.de = p_cliente)
               and (i.gc_cobro_id = any (c.claves) or regexp_replace(i.gc_cobro_id, ':reparto$', '') = any (c.claves))
             order by c.at desc limit 1) cambio
      from public.conta_cegid_incidencia i
     where i.company_id = p_company and i.mes = p_mes and i.serie = p_serie and i.cliente = p_cliente and i.estado in ('mandando', 'mandada', 'facturada')
    union all
    -- R23u · En la serie 3, también las cuotas de Contasimple cobradas por GoCardless (no van a Cegid: las factura Sumied).
    -- Ninguna viene de una decisión propia: cuenta la de su ficha (punto 4), como las demás.
    select k.gc_id, k.cent / 100.0, k.fecha::timestamptz, null::timestamptz, null::text, null::text, null::text, null::public.conta_qbo_cambio_cliente
      from public._conta_qbo_contasimple_cobros(p_company, p_mes) k
     where p_serie = '3' and k.porque is null and k.cliente = p_cliente
     order by 3, 1
  loop
    v_lineas := v_lineas + 1;
    v_total := v_total + l.total;
    v_lanzo := coalesce(v_lanzo, l.mandada_por);
    v_nueva := r.id is null or l.mandada_at > r.at or coalesce(l.corregida_at, '-infinity') > r.at or coalesce((l.cambio).at, '-infinity') > r.at;
    if not v_nueva then v_cubierto := v_cubierto + l.total; continue; end if;
    v_hay_nueva := true;
    v_q := null; v_at := null; v_dq := null;
    -- 1 · De una decisión del banco o de la tarjeta.
    if l.parte = 'decision' and l.origen_clave is not null then
      select b.quien, b.at into v_q, v_at from public.conta_banco_decision b where b.company_id = p_company and b.clave = l.origen_clave
         and not public._conta_es_automatico(b.quien) order by b.at desc limit 1;
      if v_at is not null then v_dq := case when l.origen_clave like 'tpv:%' then 'un cobro con tarjeta' else 'un cobro del banco' end; end if;
    end if;
    -- 2 · Llegó (o cambió) con «Cambiar el cliente» o «Repartir un cobro».
    if v_dq is null and (l.cambio).id is not null and not public._conta_es_automatico((l.cambio).quien) then
      v_q := (l.cambio).quien; v_at := (l.cambio).at;
      v_dq := case when (l.cambio).tipo = 'repartir' then format('repartir un cobro entre los clientes %s y %s', (l.cambio).de, (l.cambio).a)
                   else format('pasar la factura del cliente %s al %s', (l.cambio).de, (l.cambio).a) end;
    end if;
    -- 3 · Una corrección o un suplido vivos en esa línea.
    if v_dq is null then
      select x.quien, x.at, case x.tipo when 'no_se_factura' then '«No se factura»' when 'cliente' then 'cambiar a quién se factura' else 'corregir el servicio o el mes' end
        into v_q, v_at, v_dq
        from public.conta_factura_correccion x
       where x.company_id = p_company and x.mes = v_mes and x.serie = p_serie and x.cliente = p_cliente and x.clave = l.clave and x.deshecho_at is null
         and not public._conta_es_automatico(x.quien)
       order by x.at desc limit 1;
    end if;
    if v_dq is null then
      select x.quien, x.at, 'marcar un suplido' into v_q, v_at, v_dq
        from public.conta_factura_suplido x
       where x.company_id = p_company and x.mes = v_mes and x.serie = p_serie and x.cliente = p_cliente and x.clave = l.clave and x.deshecho_at is null
         and not public._conta_es_automatico(x.quien)
       order by x.at desc limit 1;
    end if;
    if v_dq is null and f.at is not null then v_q := f.quien; v_at := f.at; v_dq := f.que; end if;
    if v_dq is null then
      return jsonb_build_object('decidida', false, 'porque', format('La línea %s entró sin que nadie lo decidiera.', l.clave));
    end if;
    v_que := array_append(v_que, v_dq);
    if v_ultima is null or v_at > v_ultima then v_ultima := v_at; v_quien := public._conta_quien_decidio(v_q, v_at, l.mandada_por); end if;
  end loop;

  if v_lineas = 0 then return jsonb_build_object('decidida', false, 'porque', 'No tiene líneas mandadas.'); end if;

  if r.id is not null then
    -- De la factura entera, después de revisarla: correcciones y suplidos (hechos o deshechos) y lo que se fue.
    for d in
      select x.quien, x.at, case x.tipo when 'no_se_factura' then '«No se factura»' when 'cliente' then 'cambiar a quién se factura' else 'corregir el servicio o el mes' end que
        from public.conta_factura_correccion x
       where x.company_id = p_company and x.mes = v_mes and x.serie = p_serie and x.cliente = p_cliente and x.at > r.at
      union all
      select coalesce(x.deshecho_por, x.quien), x.deshecho_at, 'deshacer una corrección' from public.conta_factura_correccion x
       where x.company_id = p_company and x.mes = v_mes and x.serie = p_serie and x.cliente = p_cliente and x.deshecho_at > r.at
      union all
      select x.quien, x.at, 'marcar un suplido' from public.conta_factura_suplido x
       where x.company_id = p_company and x.mes = v_mes and x.serie = p_serie and x.cliente = p_cliente and x.at > r.at
      union all
      select coalesce(x.deshecho_por, x.quien), x.deshecho_at, 'quitar un suplido' from public.conta_factura_suplido x
       where x.company_id = p_company and x.mes = v_mes and x.serie = p_serie and x.cliente = p_cliente and x.deshecho_at > r.at
      union all
      select c.quien, c.at, case when c.tipo = 'repartir' then format('repartir un cobro con el cliente %s', c.a) else format('pasar cobros al cliente %s', c.a) end
        from public.conta_qbo_cambio_cliente c
       where c.company_id = p_company and c.mes = p_mes and c.serie = p_serie and c.de = p_cliente and c.at > r.at
    loop
      -- R23u · Lo que cambió un proceso automático no es una decisión de nadie.
      continue when public._conta_es_automatico(d.quien);
      v_cambio_factura := true;
      if d.que like 'pasar cobros%' or d.que like 'repartir%' then v_quitada := true; end if;
      v_que := array_append(v_que, d.que);
      if v_ultima is null or d.at > v_ultima then v_ultima := d.at; v_quien := public._conta_quien_decidio(d.quien, d.at, v_lanzo); end if;
    end loop;
    if v_cubierto <> r.total and not v_quitada then
      return jsonb_build_object('decidida', false, 'porque', format('Lo que había al revisarla suma %s y se revisó con %s, sin una decisión que lo explique.', v_cubierto, r.total));
    end if;
    if not v_hay_nueva and not v_cambio_factura and v_total = r.total then
      return jsonb_build_object('decidida', false, 'porque', 'No ha cambiado desde su revisión.');
    end if;
  end if;

  if v_ultima is null then return jsonb_build_object('decidida', false, 'porque', 'Ninguna decisión.'); end if;
  return jsonb_build_object('decidida', true, 'total', v_total, 'que', to_jsonb(array(select distinct unnest(v_que) order by 1)), 'quien', v_quien, 'decision_at', v_ultima);
end $decidida$;

create or replace function public._conta_factura_revision_decision_tg()
returns trigger language plpgsql security definer set search_path = public as $tg$
begin
  if TG_TABLE_NAME = 'conta_cegid_incidencia' then
    perform public._conta_factura_revisar_por_decision(new.company_id, new.mes, new.serie, new.cliente);
    if TG_OP = 'UPDATE' and (old.cliente, old.serie) is distinct from (new.cliente, new.serie) then
      perform public._conta_factura_revisar_por_decision(old.company_id, old.mes, old.serie, old.cliente);
    end if;
  elsif TG_TABLE_NAME in ('conta_factura_correccion', 'conta_factura_suplido') then
    perform public._conta_factura_revisar_por_decision(new.company_id, to_char(new.mes, 'YYYY-MM'), new.serie, new.cliente);
  elsif TG_TABLE_NAME in ('conta_cegid_atado', 'conta_cliente_union', 'conta_cobro_cliente') then
    -- Una decisión sobre la ficha: las facturas de ese cliente de los meses que aún se facturan (el de antes y éste).
    perform public._conta_factura_revisar_por_decision(i.company_id, i.mes, i.serie, i.cliente)
       from (select distinct x.company_id, x.mes, x.serie, x.cliente from public.conta_cegid_incidencia x
              where x.company_id = new.company_id and x.estado in ('mandando', 'mandada', 'facturada')
                and x.mes >= to_char((now() at time zone 'Europe/Madrid') - interval '1 month', 'YYYY-MM')
                and x.cliente in (select c.codigo_cliente from public.conta_cobro_cliente c where c.company_id = new.company_id and c.codigo_cliente is not null
                                   and (c.party_id = case when TG_TABLE_NAME = 'conta_cliente_union' then (to_jsonb(new)->>'kept_party_id')::uuid else (to_jsonb(new)->>'party_id')::uuid end
                                        or c.codigo_cliente = (to_jsonb(new)->>case when TG_TABLE_NAME = 'conta_cegid_atado' then 'codigo' else 'codigo_cliente' end)::int))) i;
    -- R23u · Y la factura de Contasimple (serie 3) de ese cliente, en los mismos meses, si no tiene líneas mandadas (las de
    -- GoCardless no van a Cegid): solo los códigos de la ficha con alguna cuota de Contasimple por facturar en el mes.
    perform public._conta_factura_revisar_por_decision(new.company_id, m.mes, '3', k.codigo)
       from (select distinct c.codigo_cliente codigo from public.conta_cobro_cliente c
              where c.company_id = new.company_id and c.codigo_cliente is not null
                and (c.party_id = case when TG_TABLE_NAME = 'conta_cliente_union' then (to_jsonb(new)->>'kept_party_id')::uuid else (to_jsonb(new)->>'party_id')::uuid end
                     or c.codigo_cliente = (to_jsonb(new)->>case when TG_TABLE_NAME = 'conta_cegid_atado' then 'codigo' else 'codigo_cliente' end)::int)) k,
            (select to_char((now() at time zone 'Europe/Madrid') - (g || ' month')::interval, 'YYYY-MM') mes from generate_series(0, 1) g) m
      where not exists (select 1 from public.conta_cegid_incidencia x where x.company_id = new.company_id and x.mes = m.mes and x.serie = '3' and x.cliente = k.codigo
                          and x.estado in ('mandando', 'mandada', 'facturada'))
        and k.codigo in (select x.cliente from public._conta_qbo_contasimple_cobros(new.company_id, m.mes) x where x.porque is null);
  elsif TG_TABLE_NAME = 'conta_qbo_cambio_cliente' then
    perform public._conta_factura_revisar_por_decision(new.company_id, new.mes, new.serie, new.a);
    perform public._conta_factura_revisar_por_decision(new.company_id, new.mes, new.serie, new.de);
  end if;
  return null;
end $tg$;


comment on function public._conta_factura_decidida(uuid, text, text, int) is
  'R23r · Si el cambio de una factura de «Revisar las facturas» viene de decisiones de personas (banco o tarjeta, cambiar el cliente, repartir, corregir, suplidos). R23u: en la serie 3, también las cuotas de Contasimple de GoCardless. Solo lee.';
revoke all on function public._conta_factura_decidida(uuid, text, text, int) from public, anon, authenticated;
revoke all on function public._conta_factura_revision_decision_tg() from public, anon, authenticated;
