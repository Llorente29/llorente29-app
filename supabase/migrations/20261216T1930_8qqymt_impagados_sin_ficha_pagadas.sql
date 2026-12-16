-- supabase/migrations/20261216T1930_8qqymt_impagados_sin_ficha_pagadas.sql
-- cambia: public.conta_impagados · prueba: supabase/staging/sql/20261216_8qqymt_impagados_sin_ficha_pagadas_prueba.sql
--
-- «Devuelto: te deben» (Recibos y cobros) decía 3.632,00 € y la base 3.912,00 € (Julio, 16/12). Los 280,00 € de más son dos
-- cuotas de noviembre de una clienta (121,00 y 159,00) que ya están pagadas por otra vía (el cruce DA1b las casó con lo que
-- pagó al banco de la otra empresa el 12/11) y que no están en ningún recibo (no tiene recibo de noviembre). El resumen
-- «sin_ficha» de conta_impagados cuenta toda cuota devuelta que no está en un recibo y no miraba si estaba pagada; la pantalla
-- sí (por eso 3.632 era la buena).
--
-- CAMBIA en caliente, misma firma (regla 2: create or replace, sin sobrecarga): conta_impagados. Una sola condición nueva en
-- 'sin_ficha': no cuenta la cuota que _conta_cuota_devuelta_pagada da por pagada cuando su pagador tiene ficha (la misma vara que usa
-- conta_recibos_cobros para «sin ficha»: si no tiene, sigue contando y pantalla y base siguen diciendo lo mismo). Lo demás, byte a byte como la 20261216T1720 (md5 del cuerpo 3f28ff1b92afd3ac688b9b811721b9fd = producción 16/12).
-- No toca filas. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261216T1930_8qqymt_impagados_sin_ficha_pagadas.down.sql

select public._respaldar_funcion('public.conta_impagados(uuid,date)', '20261216T1930_8qqymt_impagados_sin_ficha_pagadas');
create or replace function public.conta_impagados(p_company uuid, p_hoy date default null)
returns jsonb language plpgsql stable security definer set search_path = public as $impagados$
declare
  v_cuenta uuid;
  v_hoy date := coalesce(p_hoy, (now() at time zone 'Europe/Madrid')::date);
  v_desde constant date := date '2026-11-01';
  a public.conta_recobro_ajuste;
  v_iban text;
  v_bancos int;
  v_cuotas jsonb;
  v_vistas text[];
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not (public.belongs_to_account(v_cuenta) or auth.role() = 'service_role') then
    raise exception 'Esa empresa no está.' using errcode = 'P0002';
  end if;
  select * into a from public.conta_recobro_ajuste where company_id = p_company;
  -- La cuenta para la transferencia: la de banco activa de la empresa (la predeterminada si hay varias). Si no hay una
  -- sola clara, ninguna: no se adivina.
  select count(*) into v_bancos from public.treasury_account where company_id = p_company and kind = 'bank' and is_active and iban is not null;
  select iban into v_iban from public.treasury_account where company_id = p_company and kind = 'bank' and is_active and iban is not null
    and (v_bancos = 1 or is_default) order by is_default desc limit 1;

  with lin as (
    -- Las cuotas de GoCardless devueltas de los recibos de noviembre de 2026 hasta el mes de hoy (las del mes y las
    -- arrastradas, y las que una línea da por pagadas): una vez cada una, la del recibo más nuevo. A19c: también las
    -- anuladas («cancelled»), aunque su recibo esté anulado por no tener otra cosa, para que el motor las cuente como
    -- «Anulada», sin deuda, y todo cuadre con GoCardless.
    select distinct on (x->>'id') r.party_id, x->>'id' gc_id
      from public.conta_recibo_control r, jsonb_array_elements(r.lineas) x
     where r.company_id = p_company and r.mes >= to_char(v_desde, 'YYYY-MM') and r.mes <= to_char(v_hoy, 'YYYY-MM') and (r.estado <> 'anulado' or x->>'clase' = 'anulada')
       and x->>'via' = 'gocardless' and x->>'clase' in ('devuelto', 'sin_cargo', 'pagado', 'anulada')
     order by x->>'id', r.mes desc, r.igualado_at desc
  ), c as (
    select l.party_id, g.gc_id, g.estado, g.fecha, g.devuelto_el, round(g.importe * 100)::int cent, g.motivo_es,
           (select r.id from public.conta_recibo_control r where r.company_id = p_company and r.party_id = l.party_id and r.mes = to_char(g.fecha, 'YYYY-MM')) recibo_id,
           pg.el pagado_el, pg.por pagado_por, to_char(g.fecha, 'YYYY-MM') mes, null::text concepto
      from lin l
      join public.conta_gc_cobro g on g.company_id = p_company and g.gc_id = l.gc_id
      -- A19b · El pago atado a ESTA cuota, del único sitio que lo decide (otra vía, banco casado o un cargo nuevo de
      -- GoCardless por ella). La cuota siguiente de la suscripción no la paga.
      left join lateral (select x.el, x.por from public._conta_cuota_devuelta_pagada(p_company, g.gc_id) x) pg on true
    union all
    -- DA1 (16/12) · La deuda anterior a noviembre, apuntada a mano (conta_deuda_anterior), como una cuota más: id «deuda:…»,
    -- estado «deuda_anterior» (el motor la cuenta como devuelta, sin recargo), su día de origen y pagada por lo mismo que una
    -- devuelta (_conta_cuota_devuelta_pagada). Va en el recibo más antiguo que el cliente tenga vivo desde noviembre (donde
    -- vive su recobro; si no hay ninguno vivo, el más antiguo), y cuenta en el mes de ese recibo: así entra en «Te deben»,
    -- en el aviso y en el tope del servidor (lo arrastrado de los recibos siguientes) sin que nada más tenga que saberlo.
    select d.party_id, 'deuda:' || d.id::text, 'deuda_anterior', d.origen, null::date, d.cent, null::text,
           rr.id, pg.el, pg.por, coalesce(rr.mes, to_char(v_hoy, 'YYYY-MM')), d.concepto
      from public.conta_deuda_anterior d
      left join lateral (
        select r.id, r.mes from public.conta_recibo_control r
         where r.company_id = p_company and r.party_id = d.party_id and r.mes >= to_char(v_desde, 'YYYY-MM') and r.mes <= to_char(v_hoy, 'YYYY-MM')
         order by (r.estado in ('pagado', 'incobrable', 'anulado')), r.mes
         limit 1) rr on true
      left join lateral (select x.el, x.por from public._conta_cuota_devuelta_pagada(p_company, 'deuda:' || d.id::text) x) pg on true
     where d.company_id = p_company and d.quitada_at is null and (d.creado_at at time zone 'Europe/Madrid')::date <= v_hoy
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'gc_id', c.gc_id, 'recibo_id', c.recibo_id, 'party_id', c.party_id, 'cliente', coalesce(nullif(btrim(p.name), ''), 'Cliente sin nombre'),
      'codigo', cc.codigo_cliente, 'mes', c.mes, 'estado_gc', c.estado, 'fecha', c.fecha, 'devuelto_el', c.devuelto_el,
      'cent', c.cent, 'motivo', c.motivo_es, 'concepto', c.concepto,
      'pagado_por', c.pagado_por, 'pagado_el', c.pagado_el,
      'correo', public._conta_recobro_correo(f.email)) order by p.name, c.fecha, c.gc_id), '[]'::jsonb),
    coalesce(array_agg(c.gc_id), '{}')
    into v_cuotas, v_vistas
    from c
    left join public.party p on p.id = c.party_id
    left join public.conta_cobro_cliente cc on cc.company_id = p_company and cc.party_id = c.party_id
    left join lateral (select x.email from public.customer_fiscal x where x.party_id = c.party_id and x.account_id = v_cuenta limit 1) f on true;

  return jsonb_build_object(
    'hoy', v_hoy, 'desde', v_desde,
    'empresa', coalesce((select coalesce(nullif(btrim(trade_name), ''), nullif(btrim(legal_name), '')) from public.company where id = p_company), 'la empresa'),
    'cuotas', v_cuotas,
    -- La tarjeta asignada a la ficha y el banco casado a la ficha sin cuota, desde el 01/11: no dicen qué cuota pagan.
    'cobros_sin_cuota', coalesce((
      select jsonb_agg(jsonb_build_object('party_id', s.party_id, 'via', s.via, 'fecha', s.fecha, 'cent', s.cent) order by s.party_id, s.fecha)
      from (
        select b.party_id, b.via, b.fecha, round(b.importe * 100)::int cent
          from public.conta_banco_cobro b
         where b.company_id = p_company and b.estado = 'casado' and b.party_id is not null and b.fecha >= v_desde and b.fecha <= v_hoy
           and b.via in ('transferencia', 'traspaso', 'bizum', 'cajero')
           and not exists (select 1 from public.conta_banco_cobro_recibo x where x.company_id = b.company_id and x.movement_id = b.movement_id)
        union all
        select t.party_id, 'tarjeta', (t.pagado_en at time zone 'Europe/Madrid')::date, round(t.importe * 100)::int
          from public.conta_banco_cobro_tarjeta t
         where t.company_id = p_company and t.estado = 'casado' and t.party_id is not null
           and (t.pagado_en at time zone 'Europe/Madrid')::date >= v_desde and (t.pagado_en at time zone 'Europe/Madrid')::date <= v_hoy
      ) s where s.party_id in (select (x->>'party_id')::uuid from jsonb_array_elements(v_cuotas) x)), '[]'::jsonb),
    -- Las cuotas devueltas de GoCardless desde el 01/11 que no están en ningún recibo (sin ficha: «Pendiente de revisar»).
    -- Con las de arriba y las anuladas de abajo, cuadra con GoCardless al céntimo. A19c: sin las anuladas («cancelled»),
    -- que no son deuda.
    'sin_ficha', (
      select jsonb_build_object('cuotas', count(*), 'cent', coalesce(sum(round(g.importe * 100)), 0)::bigint)
        from public.conta_gc_cobro g
       where g.company_id = p_company and g.fecha >= v_desde and g.fecha <= v_hoy
         and g.estado in ('failed', 'charged_back', 'late_failure_settled', 'chargeback_settled', 'customer_approval_denied')
         and not (g.gc_id = any (v_vistas))
         -- 8qqymt (16/12): una cuota ya pagada (otra vía, banco o un cargo nuevo) de un pagador CON ficha (lo que Recibos y cobros
         -- no cuenta como «sin ficha») no es deuda. Las de pagadores sin ficha siguen contando igual que en la pantalla.
         and not (exists (select 1 from public._conta_cuota_devuelta_pagada(p_company, g.gc_id))
                  and exists (select 1 from public.conta_gc_mandato m
                               where m.company_id = g.company_id and m.gc_id = g.mandato_gc_id
                                 and (exists (select 1 from public.conta_cobro_cliente x where x.company_id = g.company_id and x.gc_cliente_id = m.gc_cliente_id and x.party_id is not null)
                                      or exists (select 1 from public.conta_gc_enlace x where x.company_id = g.company_id and x.gc_cliente_id = m.gc_cliente_id and x.estado = 'atado' and x.party_id is not null))))),
    -- A19c · Las anuladas en GoCardless («cancelled») desde el 01/11 que no están en ningún recibo (sin ficha): no son
    -- deuda ni «Pendiente de revisar»; solo para que el cuadre con GoCardless se vea entero.
    'anuladas_sin_ficha', (
      select jsonb_build_object('cuotas', count(*), 'cent', coalesce(sum(round(g.importe * 100)), 0)::bigint)
        from public.conta_gc_cobro g
       where g.company_id = p_company and g.fecha >= v_desde and g.fecha <= v_hoy and g.estado = 'cancelled'
         and not (g.gc_id = any (v_vistas))),
    -- Lo cobrado sin asignar a un cliente desde el 01/11 (tarjeta y transferencias, Bizum o cajero sin cliente): se
    -- descuenta de la deuda total y es una tarea aparte («Asignar los cobros a su cliente»).
    'sin_asignar', (
      select jsonb_build_object('cobros', count(*), 'cent', coalesce(sum(s.cent), 0)::bigint)
        from (
          select round(t.importe * 100)::int cent from public.conta_banco_cobro_tarjeta t
           where t.company_id = p_company and t.estado <> 'casado' and (t.pagado_en at time zone 'Europe/Madrid')::date between v_desde and v_hoy
          union all
          select round(b.importe * 100)::int from public.conta_banco_cobro b
           where b.company_id = p_company and b.estado in ('por_confirmar', 'sin_cliente') and b.via in ('transferencia', 'bizum', 'cajero') and b.fecha between v_desde and v_hoy
        ) s),
    'ajustes', jsonb_build_object('cada_dias', coalesce(a.cada_dias, 3), 'avisos', coalesce(a.avisos, 3), 'reclamar_solo', coalesce(a.reclamar_solo, false),
                                  'reclamar_solo_at', a.reclamar_solo_at, 'reclamar_solo_por', a.reclamar_solo_por, 'actualizar_bitrix24', false),
    'tpv', coalesce(public._s01_proveedor_enlace(p_company) = 'redsys', false),
    'iban', v_iban,
    'avisos', coalesce((select jsonb_agg(jsonb_build_object('recibo_id', v.recibo_id, 'n', v.n, 'el', (v.creado_at at time zone 'Europe/Madrid')::date) order by v.recibo_id, v.n)
                          from public.conta_recobro_aviso v where v.company_id = p_company and v.estado = 'enviado'), '[]'::jsonb),
    'paradas', coalesce((select jsonb_agg(jsonb_build_object('recibo_id', x.recibo_id, 'parada', x.parada)) from public.conta_recobro_parada x where x.company_id = p_company), '[]'::jsonb),
    'recibos_cerrados', coalesce((select jsonb_agg(jsonb_build_object('recibo_id', r.id, 'estado', r.estado)) from public.conta_recibo_control r
                                   where r.company_id = p_company and r.estado in ('pagado', 'incobrable') and r.mes >= to_char(v_desde, 'YYYY-MM')), '[]'::jsonb));
end $impagados$;
