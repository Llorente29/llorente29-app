-- supabase/migrations/20261220T0750_crmf4_fd9_movido.sql
--
-- Ficha v4 con datos reales (revisión 2, 20/12, regla 30) · Los días de un trámite parado son los mismos en todas las
-- pantallas. El aviso «Trámite parado» de FD9 contaba desde paso_desde (cuándo llegó la copia), y Hoy
-- (conta_crm_hoy_fichas, 0645) y la ficha cuentan desde que se movió en Bitrix24: coalesce(MOVED_TIME, paso_desde).
--
--   · _conta_crm_ficha_avisos_calc (CAMBIA, misma firma y mismo retorno: create or replace, con respaldo): solo su bloque
--     tramite_parado lee la copia cruda de Bitrix24 (conta_crm_bitrix_crudo, por account_id, regla 9) para el día de
--     entrada y los días. La huella sigue siendo md5(paso_id | paso_desde): los descartes hechos siguen valiendo. El resto
--     de los bloques, byte a byte como la 1645.
-- Solo lee (stable). No escribe en ninguna fila. Nada en el camino del pedido. Nada se envía a clientes.
--
-- cambia: public._conta_crm_ficha_avisos_calc · prueba: supabase/staging/sql/20261220_crmf4_fd9_movido_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20261220T0750_crmf4_fd9_movido.down.sql

select public._respaldar_funcion('public._conta_crm_ficha_avisos_calc(uuid,uuid,date)', '20261220T0750_crmf4_fd9_movido');

create or replace function public._conta_crm_ficha_avisos_calc(p_cuenta uuid, p_party uuid, p_hoy date)
returns table (aviso_id text, clave text, huella text, tono text, fecha date, datos jsonb)
language plpgsql stable security definer set search_path = public as $$
begin
  -- certificado
  begin
    return query
    select 'certificado'::text, c.id::text,
           md5(concat_ws('|', c.caduca_el, case when c.caduca_el < p_hoy then 'caducado' else 'caduca' end)),
           case when c.caduca_el < p_hoy then 'rojo' else 'ambar' end, c.caduca_el,
           jsonb_build_object('tipo', c.tipo, 'titular', c.titular_nombre, 'caduca_el', c.caduca_el, 'dias', c.caduca_el - p_hoy)
      from public.conta_cyn_certificado c
     where c.account_id = p_cuenta and c.party_id = p_party and c.baja is null and c.sustituido_por is null
       and c.caduca_el < p_hoy + 30
       and not exists (select 1 from public.conta_cyn_certificado o
                        where o.account_id = p_cuenta and o.party_id = p_party and o.tipo = c.tipo and o.id <> c.id
                          and o.baja is null and o.caduca_el >= p_hoy + 30);
  exception when others then
    return query select 'certificado'::text, 'error'::text, md5('error'), 'gris'::text, p_hoy, jsonb_build_object('fuente', 'los certificados');
  end;

  -- tramite_parado
  begin
    return query
    -- 0750 (20/12, regla 30) · Los días, desde que se movió en Bitrix24 (MOVED_TIME de la copia cruda), si no paso_desde:
    -- la misma vara que conta_crm_hoy_fichas (0645) y que la ficha (useTramitesFicha). La huella no cambia (paso y
    -- paso_desde): un descarte ya hecho sigue valiendo.
    select 'tramite_parado'::text, r.id::text, md5(concat_ws('|', r.paso_id, r.paso_desde)), 'ambar'::text,
           (x.desde at time zone 'Europe/Madrid')::date,
           jsonb_build_object('titulo', r.titulo, 'paso', p.nombre, 'dias', p_hoy - (x.desde at time zone 'Europe/Madrid')::date,
                              'dias_max', p.dias_max, 'url', r.externo_url)
      from public.conta_crm_registro r
      join public.conta_crm_paso p on p.id = r.paso_id and p.account_id = p_cuenta
      left join public.conta_crm_bitrix_crudo c
        on r.externo_crm = 'bitrix24' and c.account_id = p_cuenta and c.tipo || ':' || c.bitrix_id = r.externo_id
     cross join lateral (select coalesce(nullif(coalesce(c.datos ->> 'MOVED_TIME', c.datos ->> 'movedTime'), '')::timestamptz,
                                         r.paso_desde) as desde) x
     where r.account_id = p_cuenta and r.archivado_at is null and r.externo_borrado_at is null
       and (r.party_id = p_party
            or r.externo_id in (select f.tipo || ':' || f.externo_id from public.conta_crm_fuente f
                                 where f.account_id = p_cuenta and f.party_id = p_party))
       and p.cierre is null and p.archivado_at is null and p.dias_max is not null
       and p_hoy - (x.desde at time zone 'Europe/Madrid')::date > p.dias_max;
  exception when others then
    return query select 'tramite_parado'::text, 'error'::text, md5('error'), 'gris'::text, p_hoy, jsonb_build_object('fuente', 'los trámites');
  end;

  -- cuota_distinta
  begin
    return query
    with g as (
      select (select (q->>'importeCent')::int from jsonb_array_elements(coalesce(gc.ficha->'cuotasReferencia', '[]'::jsonb)) q
               where q->>'etiqueta' = 'Cuota mensual' and q->>'importeCent' ~ '^[0-9]{1,9}$' limit 1) as cuota
        from public.conta_gestoria_cliente gc
       where gc.account_id = p_cuenta and gc.party_id = p_party and gc.situacion in ('activo', 'moroso')
    ), r as (
      select rc.mes, rc.cobrado_cent from public.conta_recibo_control rc
       where rc.account_id = p_cuenta and rc.party_id = p_party and rc.estado = 'cobrado' and rc.cobrado_cent > 0
       order by rc.mes desc limit 1
    )
    select 'cuota_distinta'::text, 'cuota'::text, md5(concat_ws('|', g.cuota, r.cobrado_cent)), 'ambar'::text,
           to_date(r.mes || '-01', 'YYYY-MM-DD'),
           jsonb_build_object('cuota_cent', g.cuota, 'cobrado_cent', r.cobrado_cent, 'mes', r.mes)
      from g, r
     where g.cuota > 0
       and abs(r.cobrado_cent - g.cuota) > 100 and abs(r.cobrado_cent - round(g.cuota * 1.21)) > 100;
  exception when others then
    return query select 'cuota_distinta'::text, 'error'::text, md5('error'), 'gris'::text, p_hoy, jsonb_build_object('fuente', 'la cuota de Bitrix24');
  end;

  -- duplicado
  begin
    return query
    select 'duplicado'::text, d.id::text, md5(concat_ws('|', d.clase, d.motivo)), 'azul'::text,
           (d.detectado_at at time zone 'Europe/Madrid')::date,
           jsonb_build_object('motivo', d.motivo, 'clase', d.clase,
                              'otro', (select pa.name from public.party pa
                                        where pa.account_id = p_cuenta and pa.id = case when d.a_party = p_party then d.b_party else d.a_party end))
      from public.conta_crm_duplicado d
     where d.account_id = p_cuenta and d.estado = 'abierta' and d.ya_no_at is null and d.clase in ('confirmar', 'revisar')
       and p_party in (d.a_party, d.b_party);
  exception when others then
    return query select 'duplicado'::text, 'error'::text, md5('error'), 'gris'::text, p_hoy, jsonb_build_object('fuente', 'los duplicados');
  end;

  -- devuelto
  begin
    return query
    with x as (select public._conta_portal_devueltos(p_cuenta, p_party) as j)
    select 'devuelto'::text, 'devueltos'::text,
           md5((select string_agg(e->>'recibo_id' || ':' || (e->>'importe_cent'), ',' order by e->>'recibo_id') from jsonb_array_elements(x.j) e)),
           'rojo'::text,
           (select max((e->>'devuelto_el')::timestamptz at time zone 'Europe/Madrid')::date from jsonb_array_elements(x.j) e),
           jsonb_build_object('recibos', jsonb_array_length(x.j),
                              'total_cent', (select coalesce(sum((e->>'importe_cent')::bigint), 0) from jsonb_array_elements(x.j) e),
                              'meses', (select jsonb_agg(e->>'mes' order by e->>'mes') from jsonb_array_elements(x.j) e))
      from x where jsonb_array_length(x.j) > 0;
  exception when others then
    return query select 'devuelto'::text, 'error'::text, md5('error'), 'gris'::text, p_hoy, jsonb_build_object('fuente', 'los recibos devueltos');
  end;

  -- retencion
  begin
    return query
    with a as (
      select distinct at2.company_id, at2.codigo from public.conta_cegid_atado at2
       where at2.account_id = p_cuenta and at2.party_id = p_party
    ), par as (
      select a.company_id, f.ejercicio, f.serie, f.codigo as factura, round(f.base * 100)::bigint as base_cent,
             coalesce(f.retencion, 0) > 0 as cegid_con, c.gc_id, round(c.importe * 100)::bigint as cobro_cent, c.fecha
        from a
        cross join lateral (
          select * from public.conta_cegid_factura f
           where f.company_id = a.company_id and f.account_id = p_cuenta and f.cliente = a.codigo and f.base > 0
           order by f.ejercicio desc, f.fecha_cegid desc nulls last, f.codigo desc limit 1) f
        cross join lateral (
          select g.gc_id, g.importe, g.fecha from public.conta_gc_cobro g
            join public.conta_gc_mandato m on m.company_id = g.company_id and m.gc_id = g.mandato_gc_id
            join public.conta_cobro_cliente cc on cc.company_id = m.company_id and cc.gc_cliente_id = m.gc_cliente_id
           where g.company_id = a.company_id and g.account_id = p_cuenta and cc.party_id = p_party
             and g.estado in ('confirmed', 'paid_out')
           order by g.fecha desc nulls last, g.gc_id desc limit 1) c
    )
    select 'retencion'::text, par.company_id::text,
           md5(concat_ws('|', par.ejercicio, par.serie, par.factura, par.gc_id, par.cegid_con)), 'ambar'::text, par.fecha,
           jsonb_build_object('cegid_con', par.cegid_con, 'factura', par.serie || '/' || par.factura, 'base_cent', par.base_cent,
                              'cobro_cent', par.cobro_cent, 'cobro_el', par.fecha)
      from par
     where not exists (select 1 from public.conta_cegid_retencion_aceptada ra
                        where ra.company_id = par.company_id and ra.gc_id = par.gc_id)
       and ((par.cegid_con and abs(par.cobro_cent - round(par.base_cent * 1.21)) <= 2)
         or (not par.cegid_con and abs(par.cobro_cent - round(par.base_cent * 1.06)) <= 2));
  exception when others then
    return query select 'retencion'::text, 'error'::text, md5('error'), 'gris'::text, p_hoy, jsonb_build_object('fuente', 'la retención de Cegid');
  end;

  -- sin_mandato
  begin
    return query
    select 'sin_mandato'::text, cc.company_id::text, md5(concat_ws('|', cc.company_id, coalesce(cc.gc_cliente_id, '-'), 'sin')),
           'ambar'::text, p_hoy,
           jsonb_build_object('empresa', (select coalesce(co.trade_name, co.legal_name) from public.company co where co.id = cc.company_id and co.account_id = p_cuenta))
      from public.conta_cobro_cliente cc
     where cc.account_id = p_cuenta and cc.party_id = p_party and cc.forma_cobro = 'gocardless'
       and exists (select 1 from public.conta_gestoria_cliente g
                    where g.account_id = p_cuenta and g.party_id = p_party and g.situacion in ('activo', 'moroso'))
       and not exists (select 1 from public.conta_mandato m
                        where m.account_id = p_cuenta and m.company_id = cc.company_id and m.party_id = p_party
                          and m.status = 'firmado' and m.cancelled_at is null)
       and not exists (select 1 from public.conta_gc_mandato gm
                        where gm.company_id = cc.company_id and gm.account_id = p_cuenta and cc.gc_cliente_id is not null
                          and gm.gc_cliente_id = cc.gc_cliente_id
                          and gm.estado in ('active', 'pending_submission', 'submitted', 'pending_customer_approval'));
  exception when others then
    return query select 'sin_mandato'::text, 'error'::text, md5('error'), 'gris'::text, p_hoy, jsonb_build_object('fuente', 'los mandatos SEPA');
  end;
end $$;

comment on function public._conta_crm_ficha_avisos_calc(uuid, uuid, date) is
  'FD9 · Los avisos de serie de la ficha de un cliente, con su huella (md5 de lo que los dispara). Sin comprobar quién llama: solo la usan las funciones públicas de FD9 y el recuento de la tanda. 0750: los días de un trámite parado, desde MOVED_TIME de Bitrix24 (si no, paso_desde).';
revoke all on function public._conta_crm_ficha_avisos_calc(uuid, uuid, date) from public, anon, authenticated;
grant execute on function public._conta_crm_ficha_avisos_calc(uuid, uuid, date) to service_role;
