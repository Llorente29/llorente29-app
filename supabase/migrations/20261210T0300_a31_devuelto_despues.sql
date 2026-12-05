-- supabase/migrations/20261210T0300_a31_devuelto_despues.sql
--
-- A31 · Un cobro devuelto después no cambia un mes ya cerrado. «Salida a ERP10» de QBO, noviembre (05/12): «la relación
-- dice 30.138,08 € cobrados y aquí hay 30.198,58 €». Son 60,50 €: un cobro de GoCardless cargado el 04/11, pagado en la
-- remesa del 06/11, facturado y con su asiento en Sumied y en ERP10, que el cliente reclamó a su banco el 04/12. La
-- relación del mes contaba lo cobrado con el estado de HOY (confirmed/paid_out) y lo quitaba de noviembre.
-- Regla de Julio (decisiones QBO): un mes se cuenta con cómo estaba al cerrarse; la devolución es un hecho del día en que
-- pasa (se deshace el cobro, 430 / 57200002, y vuelve a «Te deben»), con su fecha.
--   · conta_gc_cobro.devuelto_el (nueva, admite nulos): el día en que un cobro pasa de cobrado (confirmed/paid_out) a
--     devuelto o fallido. Lo da el lector de GoCardless, del evento (conta-gocardless-leer, casarDevoluciones); si no lo
--     da, el disparador pone el día (Madrid) en que la base lo ve pasar, y nunca borra el que ya tenía. Un cobro que
--     vuelve a estar cobrado lo pierde. Las filas de hoy, en la 20261210T0310 (datos, con autorizo).
--   · _conta_gc_cobrado_al (nueva): ¿estaba cobrado al empezar ese día? Cobrado hoy, o devuelto ese día o después.
--   · conta_qbo_relacion_del_mes: lo cobrado de GoCardless del mes, con _conta_gc_cobrado_al al día 1 del mes siguiente.
--     Nada más cambia (cuerpo de partida: el de PRODUCCIÓN, md5 de prosrc 537f5c5a…, que ya lleva la R23x y la A05).
--   · _conta_gc_asientos_plan: la devolución sale en el mes de su día, de conta_gc_devolucion o, si no está, de
--     devuelto_el; con reparto, cada parte vuelve a su 430. El cobro devuelto después sigue en su mes (cuerpo de partida:
--     el de PRODUCCIÓN, el de la A20r, md5 281e015c…).
--   · conta_gc_asientos_preparar: la devolución de un cobro con factura deja la factura en «Por cobrar» con un cobro en
--     negativo atado al asiento de la devolución (como un recibo devuelto). El cobro de su mes ni su envío a ERP10 se tocan.
--     (Cuerpo de partida: el de PRODUCCIÓN, el de la A20p, md5 d7c0836c….)
-- Mismas firmas en las tres funciones que cambian. Sus respaldos, antes. No escribe en ninguna fila. Nada en el camino
-- del pedido.
--
-- cambia: public.conta_gc_cobro · prueba: supabase/staging/sql/20261210_a31_devuelto_despues_prueba.sql
-- cambia: public.conta_qbo_relacion_del_mes(uuid,date) · prueba: supabase/staging/sql/20261210_a31_devuelto_despues_prueba.sql
-- cambia: public._conta_gc_asientos_plan(uuid,date) · prueba: supabase/staging/sql/20261210_a31_devuelto_despues_prueba.sql
-- cambia: public.conta_gc_asientos_preparar(uuid,date,text) · prueba: supabase/staging/sql/20261210_a31_devuelto_despues_prueba.sql
--
-- Vuelta atrás: supabase/vuelta-atras/20261210T0300_a31_devuelto_despues.down.sql

select public._respaldar_funcion('public.conta_qbo_relacion_del_mes(uuid,date)', '20261210T0300_a31_devuelto_despues');
select public._respaldar_funcion('public._conta_gc_asientos_plan(uuid,date)', '20261210T0300_a31_devuelto_despues');
select public._respaldar_funcion('public.conta_gc_asientos_preparar(uuid,date,text)', '20261210T0300_a31_devuelto_despues');

-- 1 · El día en que se devolvió, guardado en el cobro.
alter table public.conta_gc_cobro add column if not exists devuelto_el date;
comment on column public.conta_gc_cobro.devuelto_el is
  'A31 · El día (Madrid) en que el cobro pasó de cobrado (confirmed/paid_out) a devuelto o fallido: del evento de GoCardless o, si no, el día en que se vio. Null si nunca estuvo cobrado o si hoy lo está.';

create or replace function public._conta_gc_cobrado_al(p_estado text, p_devuelto_el date, p_dia date)
returns boolean language sql immutable set search_path = public as $$
  select p_estado in ('confirmed', 'paid_out') or (p_devuelto_el is not null and p_devuelto_el >= p_dia)
$$;
comment on function public._conta_gc_cobrado_al(text, date, date) is
  'A31 · ¿El cobro estaba cobrado al empezar ese día? Cobrado hoy (confirmed/paid_out) o devuelto ese día o después (devuelto_el). Un mes se cuenta con el día 1 del siguiente.';
revoke all on function public._conta_gc_cobrado_al(text, date, date) from public, anon;
grant execute on function public._conta_gc_cobrado_al(text, date, date) to authenticated, service_role;

create or replace function public._conta_gc_cobro_devuelto_el()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.estado in ('confirmed', 'paid_out') then
    new.devuelto_el := null;                                   -- cobrado hoy: no está devuelto
  elsif new.devuelto_el is not null then
    null;                                                      -- el día del evento de GoCardless (o el de la copia)
  elsif tg_op = 'UPDATE' and old.estado in ('confirmed', 'paid_out') then
    new.devuelto_el := (now() at time zone 'Europe/Madrid')::date;   -- sin evento: el día en que se ve devuelto
  elsif tg_op = 'UPDATE' then
    new.devuelto_el := old.devuelto_el;                        -- una lectura sin evento no borra el día que ya tenía
  end if;
  return new;
end $$;
comment on function public._conta_gc_cobro_devuelto_el() is
  'A31 · Pone conta_gc_cobro.devuelto_el: el del evento si llega; si no, el día en que el cobro deja de estar cobrado; nunca lo borra salvo si vuelve a estar cobrado.';
revoke all on function public._conta_gc_cobro_devuelto_el() from public, anon, authenticated;

drop trigger if exists a31_conta_gc_cobro_devuelto_el on public.conta_gc_cobro;
create trigger a31_conta_gc_cobro_devuelto_el
  before insert or update on public.conta_gc_cobro
  for each row execute function public._conta_gc_cobro_devuelto_el();

-- 2 · Lo cobrado del mes, con cómo estaba al cerrarse.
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
  v_dev boolean;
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
       -- A31 · Cobrado al cerrar el mes: un cobro devuelto después (devuelto_el, del mes siguiente o más tarde) sigue
       -- siendo de este mes. La devolución es un hecho de su día (_conta_gc_asientos_plan).
       where g.company_id = p_company and public._conta_gc_cobrado_al(g.estado, g.devuelto_el, v_fin)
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
    -- R23x (QBO, 01/12) · ¿Paga un recibo de GoCardless que salió devuelto? Ese pago no paga una factura de antes: va en
    -- una factura nueva del mes en que se cobra. Solo cuenta sin decisión de QBO (una decisión explícita manda siempre).
    v_dev := v_r.tipo = 'banco' and v_r.decision is null and public._conta_qbo_paga_devuelto(p_company, v_r.clave);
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
          'porque', case when v_dev then 'Pago de una cuota devuelta: se factura en el mes en que se cobra.'
                         when v_i.num_sumied is not null then 'En su factura de Sumied.' when v_i.num_cegid is not null then 'En su factura de Cegid.'
                         else 'En su factura del mes, por emitir.' end)
          || case when v_dev then jsonb_build_object('devuelta', true) else '{}'::jsonb end);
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
      -- R23x · No si paga un recibo devuelto: lo que pagó no es el pago de esa factura (regla de QBO del 01/12).
      if v_nueva = 0 and not v_dev then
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
               coalesce(g.estado in ('failed', 'charged_back'), false) devuelto,
               exists (select 1 from public.conta_cegid_incidencia i where i.company_id = p_company and i.mes = v_m and i.estado in ('mandando', 'mandada', 'facturada') and i.gc_cobro_id = r.gc_id) mandado
          from public.conta_banco_cobro_recibo r left join public.conta_gc_cobro g on g.company_id = r.company_id and g.gc_id = r.gc_id
         where r.company_id = p_company and 'mov:' || r.movement_id = v_r.clave order by g.fecha, r.gc_id
      loop
        exit when v_exist = v_imp;
        v_n_rec := v_n_rec + 1;
        if v_rec.mandado then v_todos := false; continue; end if;
        -- R23x · Un recibo devuelto no se facturó al devolverse: lo que lo paga va en una factura nueva de este mes.
        if v_rec.devuelto then v_todos := false; continue; end if;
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
      if v_cli is not null and v_r.tipo <> 'gc' and not v_dev then
        select min(f.ejercicio || '/' || f.serie || '/' || f.codigo) into v_prop from public.conta_cegid_factura f
         where f.company_id = p_company and f.cliente = v_cli and round(f.total * 100) = v_resto
           and to_date(f.fecha_cegid::text, 'YYYYMMDD') >= v_mesant and to_date(f.fecha_cegid::text, 'YYYYMMDD') < v_fin
           and f.serie || '/' || f.codigo not in (select d.factura from public.conta_banco_decision d where d.company_id = p_company and d.decision = 'paga_factura' and d.factura is not null
                                                  union select pt.factura from public.conta_banco_decision_parte pt where pt.company_id = p_company)
        having count(*) = 1;
      end if;
      v_partes := v_partes || jsonb_build_array(jsonb_build_object('que', 'pendiente', 'cent', v_resto, 'factura', null, 'propuesta', v_prop,
        'porque', coalesce(v_motivo, case when v_dev then 'Pago de una cuota devuelta: se factura en el mes en que se cobra. Aún no está en la factura del mes.'
                                          when v_r.tipo = 'gc' and v_r.mes_origen is not null
                                            then format('Cobrado el %s y pagado en una remesa de este mes, sin factura: se factura en este mes.', to_char(v_r.fecha, 'DD/MM/YYYY'))
                                          when v_r.tipo = 'gc' then 'Aún no está en ninguna factura del mes ni en Pendientes.'
                                          when v_r.decision = 'facturar' then 'QBO dijo que se factura y aún no está en la factura del mes.'
                                          else 'Falta saber de quién es o qué paga.' end))
        || case when v_dev then jsonb_build_object('devuelta', true) else '{}'::jsonb end);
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

-- 3 · La devolución, en su día.
create or replace function public._conta_gc_asientos_plan(p_company uuid, p_mes date)
returns table (clase text, gc_id text, fecha date, importe numeric, party_id uuid, nombre text, cuenta text, concepto text,
               lineas jsonb, pendiente text[])
language plpgsql stable security definer set search_path = public as $$
declare
  v_ini date := date_trunc('month', p_mes)::date;
  v_fin date := (date_trunc('month', p_mes) + interval '1 month')::date;
  v_aj public.conta_gestoria_ajustes;
  v_pre text; v_pla text; v_ban text; v_d int;
  v_x record; v_cta text; v_num text; v_con text; v_pen text[];
  v_r record; v_rcta text; v_parte numeric;
begin
  select * into v_aj from public.conta_gestoria_ajustes a where a.company_id = p_company;
  v_pre := coalesce(nullif(v_aj.prefijo_cliente, ''), '430');
  v_pla := coalesce(nullif(v_aj.cuenta_plataforma, ''), '57200002');
  v_ban := coalesce(nullif(v_aj.cuenta_banco, ''), '57200000');
  select length(a.code) into v_d from public.company_account a where a.company_id = p_company limit 1;
  v_d := coalesce(v_d, 8);

  -- Los cobros del mes (confirmados, liquidados o retrocedidos después): el cobro, y si se retrocedió, su devolución.
  for v_x in
    -- El cliente de un cobro es, primero, el de la factura en que se facturó (conta_gc_cobro_factura); si no la
    -- tiene, el que GoCardless ata a su cliente (conta_gc_cliente). Así el asiento va a la 430 de quien se facturó.
    select c.gc_id, c.estado, c.fecha, c.importe, c.devuelto_el, coalesce(fi.party_id, k.party_id) as party_id, coalesce(p.name, k.nombre) as nombre, cc.codigo_cliente
      from public.conta_gc_cobro c
      left join public.conta_gc_mandato m on m.company_id = c.company_id and m.gc_id = c.mandato_gc_id
      left join public.conta_gc_cliente k on k.company_id = c.company_id and k.gc_id = m.gc_cliente_id
      left join lateral (select ci.party_id from public.conta_gc_cobro_factura cf
                           join public.customer_invoice ci on ci.id = cf.invoice_id and ci.company_id = cf.company_id
                          where cf.company_id = c.company_id and cf.gc_id = c.gc_id and ci.status = 'emitida'
                          order by ci.id limit 1) fi on true
      left join public.party p on p.id = coalesce(fi.party_id, k.party_id)
      left join public.conta_cobro_cliente cc on cc.company_id = c.company_id and cc.party_id = coalesce(fi.party_id, k.party_id)
     where c.company_id = p_company and c.fecha >= v_ini and c.fecha < v_fin
       -- A31 · También el que estaba cobrado y se devolvió o falló después (devuelto_el): su cobro se apuntó en su día.
       and (c.estado in ('confirmed', 'paid_out', 'charged_back') or c.devuelto_el is not null)
     order by c.fecha, c.gc_id
  loop
    v_pen := '{}';
    v_cta := null;
    if v_x.party_id is null then v_pen := v_pen || 'El cobro no está atado a ningún cliente de Sumied'::text;
    elsif v_x.codigo_cliente is null then v_pen := v_pen || 'El cliente no tiene su 430'::text;
    elsif v_x.codigo_cliente <= 0 or length(v_x.codigo_cliente::text) > v_d - length(v_pre) then
      v_pen := v_pen || format('El código de cliente %s no cabe en una subcuenta %s de %s cifras', v_x.codigo_cliente, v_pre, v_d);
    else
      v_cta := v_pre || lpad(v_x.codigo_cliente::text, v_d - length(v_pre), '0');
    end if;
    v_num := case when v_x.party_id is null then null else (select f.numero from public._conta_gc_factura_de_cobro(p_company, v_x.gc_id) f) end;
    -- A20o · Un cobro devuelto por GoCardless no se factura: no le falta factura. Su asiento se anula con su devolución.
    -- A31 · Tampoco uno que falló después de cobrado (devuelto_el): es lo mismo, una devolución.
    if v_num is null and v_x.estado <> 'charged_back' and v_x.devuelto_el is null then v_pen := v_pen || 'Sin factura atada'::text; end if;
    v_con := coalesce(v_num, v_x.gc_id) || '-' || coalesce(v_x.nombre, 'sin nombre');
    if v_x.importe is null or v_x.importe <= 0 then v_pen := v_pen || 'El cobro tiene que ser mayor que cero'::text; end if;
    -- A20p · Un cobro repartido al facturar (R23k: «<cobro>:reparto») paga también la factura de otro cliente: esa parte
    -- (el total de esa factura) va a la 430 de ese cliente; el resto, a la del cliente del cobro.
    select null::uuid as id, null::uuid as party_id, null::numeric as total, null::text as numero, null::int as codigo_cliente,
           null::text as nombre into v_r;
    v_rcta := null; v_parte := 0;
    -- A20r · Con sus nombres: una fila encontrada da a v_r la forma de la consulta, y sin alias no hay «numero» ni «nombre».
    select ci.id as id, ci.party_id as party_id, ci.total as total,
           coalesce(nullif(btrim(ci.number_text), ''), concat_ws('/', ci.series_code, ci.number::text)) as numero,
           rc.codigo_cliente as codigo_cliente, rp.name as nombre
      into v_r
      from public.conta_gc_cobro_factura cf
      join public.customer_invoice ci on ci.id = cf.invoice_id and ci.company_id = cf.company_id
      left join public.party rp on rp.id = ci.party_id
      left join public.conta_cobro_cliente rc on rc.company_id = ci.company_id and rc.party_id = ci.party_id
     where cf.company_id = p_company and cf.gc_id = v_x.gc_id || ':reparto' and ci.status = 'emitida'
     order by ci.id limit 1;
    if v_r.id is not null then
      v_parte := v_r.total;
      if v_r.codigo_cliente is null then v_pen := v_pen || format('El cliente de la factura %s (reparto) no tiene su 430', v_r.numero);
      elsif v_r.codigo_cliente <= 0 or length(v_r.codigo_cliente::text) > v_d - length(v_pre) then
        v_pen := v_pen || format('El código de cliente %s no cabe en una subcuenta %s de %s cifras', v_r.codigo_cliente, v_pre, v_d);
      else
        v_rcta := v_pre || lpad(v_r.codigo_cliente::text, v_d - length(v_pre), '0');
      end if;
      if v_parte is null or v_parte <= 0 or v_parte >= v_x.importe then
        v_pen := v_pen || format('El reparto (factura %s, %s €) no cabe en el cobro de %s €', v_r.numero, v_parte, v_x.importe);
      end if;
      v_con := coalesce(v_num, v_x.gc_id) || '+' || v_r.numero || '-' || coalesce(v_x.nombre, 'sin nombre');
    end if;
    clase := 'cobro'; gc_id := v_x.gc_id; fecha := v_x.fecha; importe := v_x.importe; party_id := v_x.party_id; nombre := v_x.nombre;
    cuenta := v_cta; concepto := v_con; pendiente := v_pen;
    lineas := case when cardinality(v_pen) > 0 then null
      when v_r.id is null then jsonb_build_array(
        jsonb_build_object('cuenta', v_pla, 'debe', v_x.importe, 'haber', 0, 'concepto', v_con, 'tercero_id', v_x.party_id),
        jsonb_build_object('cuenta', v_cta, 'debe', 0, 'haber', v_x.importe, 'concepto', v_con, 'tercero_id', v_x.party_id))
      else jsonb_build_array(
        jsonb_build_object('cuenta', v_pla, 'debe', v_x.importe, 'haber', 0, 'concepto', v_con, 'tercero_id', v_x.party_id),
        jsonb_build_object('cuenta', v_cta, 'debe', 0, 'haber', v_x.importe - v_parte, 'concepto', v_con, 'tercero_id', v_x.party_id),
        jsonb_build_object('cuenta', v_rcta, 'debe', 0, 'haber', v_parte, 'concepto', v_con, 'tercero_id', v_r.party_id)) end;
    return next;
    -- A20o · La devolución con su día (conta_gc_devolucion) sale en el mes de ese día, abajo. Sin su día, se dice.
    -- A31 · Su día es también el que guarda el cobro al devolverse (devuelto_el).
    if v_x.estado not in ('confirmed', 'paid_out') and v_x.devuelto_el is null
       and not exists (select 1 from public.conta_gc_devolucion d where d.company_id = p_company and d.gc_id = v_x.gc_id) then
      clase := 'devolucion'; concepto := 'Retrocedido ' || v_con; lineas := null;
      pendiente := v_pen || 'Falta el día de la devolución'::text;
      return next;
    end if;
  end loop;

  -- A20o · Las devoluciones del mes, en su día: el dinero vuelve al cliente y GoCardless lo descuenta de una liquidación.
  -- Deshace el cobro: 430 del cliente al debe, plataforma al haber.
  -- A31 · Su día: el de conta_gc_devolucion (leído con su liquidación) o, si no está, el que guardó el cobro al devolverse
  -- (devuelto_el). Un cobro con factura vuelve a «Te deben» (su 430 al debe); su cobro del mes en que se cobró no se toca.
  for v_x in
    select c.gc_id, coalesce(d.fecha, c.devuelto_el) as fecha, c.importe, coalesce(fi.party_id, k.party_id) as party_id, coalesce(p.name, k.nombre) as nombre, cc.codigo_cliente
      from public.conta_gc_cobro c
      left join public.conta_gc_devolucion d on d.company_id = c.company_id and d.gc_id = c.gc_id
      left join public.conta_gc_mandato m on m.company_id = c.company_id and m.gc_id = c.mandato_gc_id
      left join public.conta_gc_cliente k on k.company_id = c.company_id and k.gc_id = m.gc_cliente_id
      left join lateral (select ci.party_id from public.conta_gc_cobro_factura cf
                           join public.customer_invoice ci on ci.id = cf.invoice_id and ci.company_id = cf.company_id
                          where cf.company_id = c.company_id and cf.gc_id = c.gc_id and ci.status = 'emitida'
                          order by ci.id limit 1) fi on true
      left join public.party p on p.id = coalesce(fi.party_id, k.party_id)
      left join public.conta_cobro_cliente cc on cc.company_id = c.company_id and cc.party_id = coalesce(fi.party_id, k.party_id)
     where c.company_id = p_company and c.estado not in ('confirmed', 'paid_out')
       and coalesce(d.fecha, c.devuelto_el) >= v_ini and coalesce(d.fecha, c.devuelto_el) < v_fin
     order by 2, c.gc_id
  loop
    v_pen := '{}';
    v_cta := null;
    if v_x.party_id is null then v_pen := v_pen || 'El cobro no está atado a ningún cliente de Sumied'::text;
    elsif v_x.codigo_cliente is null then v_pen := v_pen || 'El cliente no tiene su 430'::text;
    elsif v_x.codigo_cliente <= 0 or length(v_x.codigo_cliente::text) > v_d - length(v_pre) then
      v_pen := v_pen || format('El código de cliente %s no cabe en una subcuenta %s de %s cifras', v_x.codigo_cliente, v_pre, v_d);
    else
      v_cta := v_pre || lpad(v_x.codigo_cliente::text, v_d - length(v_pre), '0');
    end if;
    v_num := (select f.numero from public._conta_gc_factura_de_cobro(p_company, v_x.gc_id) f);
    v_con := 'Devuelto ' || coalesce(v_num, v_x.gc_id) || '-' || coalesce(v_x.nombre, 'sin nombre');
    if v_x.importe is null or v_x.importe <= 0 then v_pen := v_pen || 'El cobro tiene que ser mayor que cero'::text; end if;
    -- A31 · Si el cobro pagó también la factura de otro cliente (reparto, A20p), esa parte vuelve a la 430 de ese cliente,
    -- como se cobró.
    select null::uuid as id, null::uuid as party_id, null::numeric as total, null::text as numero, null::int as codigo_cliente,
           null::text as nombre into v_r;
    v_rcta := null; v_parte := 0;
    select ci.id as id, ci.party_id as party_id, ci.total as total,
           coalesce(nullif(btrim(ci.number_text), ''), concat_ws('/', ci.series_code, ci.number::text)) as numero,
           rc.codigo_cliente as codigo_cliente, rp.name as nombre
      into v_r
      from public.conta_gc_cobro_factura cf
      join public.customer_invoice ci on ci.id = cf.invoice_id and ci.company_id = cf.company_id
      left join public.party rp on rp.id = ci.party_id
      left join public.conta_cobro_cliente rc on rc.company_id = ci.company_id and rc.party_id = ci.party_id
     where cf.company_id = p_company and cf.gc_id = v_x.gc_id || ':reparto' and ci.status = 'emitida'
     order by ci.id limit 1;
    if v_r.id is not null then
      v_parte := v_r.total;
      if v_r.codigo_cliente is null then v_pen := v_pen || format('El cliente de la factura %s (reparto) no tiene su 430', v_r.numero);
      elsif v_r.codigo_cliente <= 0 or length(v_r.codigo_cliente::text) > v_d - length(v_pre) then
        v_pen := v_pen || format('El código de cliente %s no cabe en una subcuenta %s de %s cifras', v_r.codigo_cliente, v_pre, v_d);
      else
        v_rcta := v_pre || lpad(v_r.codigo_cliente::text, v_d - length(v_pre), '0');
      end if;
      if v_parte is null or v_parte <= 0 or v_parte >= v_x.importe then
        v_pen := v_pen || format('El reparto (factura %s, %s €) no cabe en el cobro de %s €', v_r.numero, v_parte, v_x.importe);
      end if;
      v_con := 'Devuelto ' || coalesce(v_num, v_x.gc_id) || '+' || v_r.numero || '-' || coalesce(v_x.nombre, 'sin nombre');
    end if;
    clase := 'devolucion'; gc_id := v_x.gc_id; fecha := v_x.fecha; importe := v_x.importe; party_id := v_x.party_id; nombre := v_x.nombre;
    cuenta := v_cta; concepto := v_con; pendiente := v_pen;
    lineas := case when cardinality(v_pen) > 0 then null
      when v_r.id is null then jsonb_build_array(
        jsonb_build_object('cuenta', v_cta, 'debe', v_x.importe, 'haber', 0, 'concepto', v_con, 'tercero_id', v_x.party_id),
        jsonb_build_object('cuenta', v_pla, 'debe', 0, 'haber', v_x.importe, 'concepto', v_con, 'tercero_id', v_x.party_id))
      else jsonb_build_array(
        jsonb_build_object('cuenta', v_cta, 'debe', v_x.importe - v_parte, 'haber', 0, 'concepto', v_con, 'tercero_id', v_x.party_id),
        jsonb_build_object('cuenta', v_rcta, 'debe', v_parte, 'haber', 0, 'concepto', v_con, 'tercero_id', v_r.party_id),
        jsonb_build_object('cuenta', v_pla, 'debe', 0, 'haber', v_x.importe, 'concepto', v_con, 'tercero_id', v_x.party_id)) end;
    return next;
  end loop;

  -- Lo que llega al banco: el ingreso de cada liquidación del mes. Una ya casada en Bancos (match_id) ya tiene su
  -- asiento (G05: el ingreso lo casa Bancos): no se prepara otro.
  for v_x in
    select y.gc_id, y.llegada, y.importe, y.referencia
      from public.conta_gc_payout y
     where y.company_id = p_company and y.llegada >= v_ini and y.llegada < v_fin and y.estado = 'paid' and y.match_id is null
     order by y.llegada, y.gc_id
  loop
    clase := 'ingreso'; gc_id := v_x.gc_id; fecha := v_x.llegada; importe := v_x.importe; party_id := null; nombre := null;
    cuenta := v_ban; concepto := 'Ingreso de GoCardless ' || coalesce(v_x.referencia, v_x.gc_id);
    pendiente := case when v_x.importe is null or v_x.importe = 0 then array['La liquidación no trae importe'] else '{}' end;
    lineas := case when cardinality(pendiente) > 0 then null
      when v_x.importe > 0 then jsonb_build_array(
        jsonb_build_object('cuenta', v_ban, 'debe', v_x.importe, 'haber', 0, 'concepto', concepto),
        jsonb_build_object('cuenta', v_pla, 'debe', 0, 'haber', v_x.importe, 'concepto', concepto))
      else jsonb_build_array(
        jsonb_build_object('cuenta', v_pla, 'debe', -v_x.importe, 'haber', 0, 'concepto', concepto),
        jsonb_build_object('cuenta', v_ban, 'debe', 0, 'haber', -v_x.importe, 'concepto', concepto)) end;
    return next;
  end loop;
end $$;

create or replace function public.conta_gc_asientos_preparar(p_company uuid, p_mes date, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_c public.company;
  v_quien text;
  v_x record;
  v_f record;
  v_rf record;
  v_parte numeric;
  v_l jsonb;
  v_ya public.conta_gc_asiento;
  v_r jsonb;
  v_entry uuid;
  v_nota text;
  v_pend text[];
  v_ya_pago uuid;
  v_ya_hay boolean;
  v_aj public.conta_gestoria_ajustes;
  v_pla text;
  v_p record;
  v_preparados int := 0; v_seguian int := 0; v_pendientes int := 0;
begin
  select * into v_c from public.company where id = p_company;
  if v_c.id is null or not public.belongs_to_account(v_c.account_id) then
    raise exception 'Esa empresa no está.' using errcode = 'P0002';
  end if;
  if not public.current_user_is_admin_of(v_c.account_id) then
    raise exception 'Solo un administrador de la cuenta prepara los asientos de GoCardless.' using errcode = '42501';
  end if;
  if p_mes is null then raise exception 'Falta el mes.' using errcode = '22023'; end if;
  v_quien := nullif(btrim(coalesce(p_quien_nombre, public.conta_nombre_actor(), '')), '');
  select * into v_aj from public.conta_gestoria_ajustes a where a.company_id = v_c.id;
  v_pla := coalesce(nullif(v_aj.cuenta_plataforma, ''), '57200002');
  perform pg_advisory_xact_lock(hashtextextended('conta_gc_asientos:' || v_c.id::text || ':' || to_char(p_mes, 'YYYY-MM'), 0));

  for v_x in select * from public._conta_gc_asientos_plan(v_c.id, p_mes) loop
    select * into v_ya from public.conta_gc_asiento a where a.company_id = v_c.id and a.clase = v_x.clase and a.gc_id = v_x.gc_id for update;
    -- Ya tiene un asiento vivo: no se escribe otro (nada dos veces).
    if v_ya.entry_id is not null and exists (select 1 from public.journal_entry e where e.id = v_ya.entry_id and e.status in ('propuesto', 'borrador', 'validado')) then
      v_seguian := v_seguian + 1; continue;
    end if;
    v_entry := null; v_nota := null;
    -- A20l · Sin factura (un ingreso en el banco, o un cobro sin cliente) v_f queda con sus campos a nulo, no «sin asignar».
    select null::uuid as id, null::text as numero, null::numeric as cobrado, null::numeric as total into v_f;
    if v_x.clase = 'cobro' and v_x.party_id is not null then
      select * into v_f from public._conta_gc_factura_de_cobro(v_c.id, v_x.gc_id);
    end if;
    -- A20p · La factura de otro cliente que este cobro paga también (reparto), y su parte: su total.
    select null::uuid as id, null::text as numero, null::numeric as cobrado, null::numeric as total into v_rf;
    if v_x.clase = 'cobro' then
      select * into v_rf from public._conta_gc_factura_de_cobro(v_c.id, v_x.gc_id || ':reparto');
    end if;
    v_parte := case when v_rf.id is null then 0 else v_rf.total end;
    v_pend := v_x.pendiente; v_ya_hay := false; v_ya_pago := null;
    -- A20o · Un cobro devuelto que no se facturó, y su devolución: se apuntan (el dinero entró y salió de GoCardless),
    -- pero no son cobros de ninguna factura, y no cuentan en el cuadre con lo facturado.
    if v_x.clase in ('cobro', 'devolucion') and v_f.id is null
       -- A31 · Devuelto: retrocedido (charged_back) o fallido después de cobrado (devuelto_el).
       and exists (select 1 from public.conta_gc_cobro c where c.company_id = v_c.id and c.gc_id = v_x.gc_id
                     and (c.estado = 'charged_back' or (c.estado not in ('confirmed', 'paid_out') and c.devuelto_el is not null)))
       and not exists (select 1 from public.conta_gc_cobro_factura cf where cf.company_id = v_c.id and cf.gc_id = v_x.gc_id) then
      v_nota := 'Cobro devuelto por GoCardless, sin factura: se anula con su devolución y no cuenta en el cuadre con lo facturado.';
    end if;
    if cardinality(v_pend) = 0 and v_f.id is not null then
      -- Este cobro, ¿ya está apuntado en su factura? (por «Preparar», o por el G05: «Domiciliación SEPA <cobro>»)
      select p.entry_id, true into v_ya_pago, v_ya_hay from public.customer_invoice_payment p
       where p.invoice_id = v_f.id and p.note in ('GoCardless ' || v_x.gc_id, 'Domiciliación SEPA ' || v_x.gc_id)
       order by p.created_at limit 1;
      v_ya_hay := coalesce(v_ya_hay, false);
      if not v_ya_hay and v_f.cobrado + (v_x.importe - v_parte) > v_f.total then
        -- Una factura queda cobrada cuando la suma de sus cobros llega a su total: este no cabe. No se adivina: se dice.
        v_pend := v_pend || format('La factura %s ya está cobrada entera (%s de %s €): este cobro pasa de su total',
          v_f.numero, translate(to_char(v_f.cobrado, 'FM999G999G990D00'), ',.', '.,'), translate(to_char(v_f.total, 'FM999G999G990D00'), ',.', '.,'));
      end if;
    end if;
    if v_ya_hay then
      -- Un cobro, un asiento: la fila señala el que ya tiene.
      v_entry := v_ya_pago;
      v_nota := format('El cobro ya está apuntado en la factura %s: %s y no se escribe otro.', v_f.numero,
        case when v_entry is null then 'no lleva asiento aquí' else 'tiene su asiento' end);
      v_seguian := v_seguian + 1;
    elsif cardinality(v_pend) = 0 then
      perform public._conta_cobro_cuenta(v_c.id, v_pla, 'Plataforma GoCardless', v_quien);
      if v_x.clase in ('cobro', 'devolucion') then perform public._conta_cobro_cuenta(v_c.id, v_x.cuenta, coalesce(v_x.nombre, 'Cliente'), v_quien); end if;
      -- A20p · La 430 del otro cliente del reparto, si aún no está.
      for v_l in select l from jsonb_array_elements(v_x.lineas) l where l->>'cuenta' not in (v_pla, coalesce(v_x.cuenta, '')) loop
        perform public._conta_cobro_cuenta(v_c.id, v_l->>'cuenta',
          coalesce((select p.name from public.party p where p.id = (v_l->>'tercero_id')::uuid), 'Cliente'), v_quien);
      end loop;
      if v_x.clase = 'ingreso' then perform public._conta_cobro_cuenta(v_c.id, v_x.cuenta, 'Banco', v_quien); end if;
      v_r := public._journal_entry_proponer(v_c.id,
        jsonb_build_object('series', 4, 'fecha', v_x.fecha, 'source_type', 'customer_payment',
          'source_id', md5(v_c.id::text || ':' || v_x.clase || ':' || v_x.gc_id)::uuid, 'concepto', v_x.concepto,
          'party_id', v_x.party_id, 'confianza', 'seguro',
          'porque', case v_x.clase when 'cobro' then 'Cobro de GoCardless (X33).' when 'devolucion' then 'Devolución de GoCardless (A20o).' else 'Ingreso de GoCardless en el banco (X33).' end),
        v_x.lineas, null, v_quien, auth.uid());
      v_entry := (v_r->>'id')::uuid;
      -- El cobro, apuntado en su factura con este asiento: ningún otro camino la vuelve a cobrar.
      if v_f.id is not null then
        perform public.conta_venta_cobrar(v_f.id, v_x.fecha, v_x.importe - v_parte, 'GoCardless', 'GoCardless ' || v_x.gc_id, v_quien);
        update public.customer_invoice_payment p set entry_id = v_entry
         where p.invoice_id = v_f.id and p.note = 'GoCardless ' || v_x.gc_id and p.entry_id is null;
      end if;
      -- A31 · La devolución de un cobro con factura: cada factura que cobró (la suya y la del reparto) vuelve a «Por cobrar»
      -- con un cobro en negativo atado a este asiento, como un recibo devuelto (conta_recibo_devuelto). El cobro del mes en
      -- que se cobró no se toca.
      if v_x.clase = 'devolucion' then
        for v_p in
          select p.invoice_id, p.note, p.amount, ci.number_text from public.customer_invoice_payment p
            join public.customer_invoice ci on ci.id = p.invoice_id
           where p.company_id = v_c.id and p.amount > 0
             and p.note in ('GoCardless ' || v_x.gc_id, 'GoCardless ' || v_x.gc_id || ':reparto', 'Domiciliación SEPA ' || v_x.gc_id)
           order by p.created_at
        loop
          update public.customer_invoice_payment p set entry_id = v_entry
           where p.invoice_id = v_p.invoice_id and p.note = v_p.note || ' · devuelto';
          if not found then
            insert into public.customer_invoice_payment (account_id, company_id, invoice_id, paid_on, amount, method, note, entry_id, created_by, created_by_name)
            values (v_c.account_id, v_c.id, v_p.invoice_id, v_x.fecha, -v_p.amount, 'GoCardless', v_p.note || ' · devuelto', v_entry, auth.uid(), v_quien);
            perform public._conta_venta_evento(v_p.invoice_id, 'cobro_devuelto',
              format('GoCardless devolvió el cobro de %s el %s. La factura vuelve a «Por cobrar».',
                translate(to_char(v_p.amount, 'FM999G999G990D00'), ',.', '.,') || ' €', to_char(v_x.fecha, 'DD/MM/YYYY')),
              jsonb_build_object('gc_id', v_x.gc_id, 'asiento', v_entry), v_quien);
          end if;
        end loop;
      end if;
      -- A20p · Y la factura del reparto, cobrada con su parte, con el mismo asiento.
      if v_rf.id is not null and not exists (select 1 from public.customer_invoice_payment p
                                              where p.invoice_id = v_rf.id and p.note = 'GoCardless ' || v_x.gc_id || ':reparto') then
        perform public.conta_venta_cobrar(v_rf.id, v_x.fecha, v_parte, 'GoCardless', 'GoCardless ' || v_x.gc_id || ':reparto', v_quien);
        update public.customer_invoice_payment p set entry_id = v_entry
         where p.invoice_id = v_rf.id and p.note = 'GoCardless ' || v_x.gc_id || ':reparto' and p.entry_id is null;
      end if;
      v_preparados := v_preparados + 1;
    else
      v_pendientes := v_pendientes + 1;
    end if;
    insert into public.conta_gc_asiento (company_id, account_id, clase, gc_id, fecha, importe, nombre, cuenta, concepto, entry_id, pendiente,
                                         preparado_en, preparado_por_nombre, factura_id, nota)
    values (v_c.id, v_c.account_id, v_x.clase, v_x.gc_id, v_x.fecha, v_x.importe, v_x.nombre, v_x.cuenta, v_x.concepto, v_entry, v_pend,
            now(), v_quien, v_f.id, v_nota)
    on conflict (company_id, clase, gc_id) do update set fecha = excluded.fecha, importe = excluded.importe, nombre = excluded.nombre,
      cuenta = excluded.cuenta, concepto = excluded.concepto, entry_id = excluded.entry_id, pendiente = excluded.pendiente,
      preparado_en = excluded.preparado_en, preparado_por_nombre = excluded.preparado_por_nombre,
      factura_id = excluded.factura_id, nota = excluded.nota;
  end loop;

  return jsonb_build_object('preparados', v_preparados, 'ya_estaban', v_seguian, 'pendientes', v_pendientes,
    'texto', format('%s preparados · %s ya estaban · %s en «Pendiente de revisar».', v_preparados, v_seguian, v_pendientes));
end $$;
