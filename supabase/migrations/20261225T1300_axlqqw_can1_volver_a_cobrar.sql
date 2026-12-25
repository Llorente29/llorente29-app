-- supabase/migrations/20261225T1300_axlqqw_can1_volver_a_cobrar.sql
--
-- cambia: public._conta_cobro_factura_porque(uuid,text) · prueba: supabase/staging/sql/20261225_axlqqw_can1_volver_a_cobrar_prueba.sql
-- cambia: public._conta_cobro_cerrados(uuid,text) · prueba: supabase/staging/sql/20261225_axlqqw_can1_volver_a_cobrar_prueba.sql
-- cambia: public.conta_cobro_para_enviar(uuid,text) · prueba: supabase/staging/sql/20261225_axlqqw_can1_volver_a_cobrar_prueba.sql
-- cambia: public._conta_trabajo_extra_pausar_tras_devolucion() · prueba: supabase/staging/sql/20261225_axlqqw_can1_volver_a_cobrar_prueba.sql
--
-- CAN1 · Volver a cobrar una nota cuyo cargo se canceló en GoCardless (ensayo del 25/12/2026, antes del cobro de enero).
-- Qué pasaba: cada nota lleva una clave fija de repetición en GoCardless. Si alguien cancela su cargo allí, pedirlo otra vez con la misma clave devuelve el
-- cargo cancelado: la nota se quedaba sin cobrar y sin salida. Y si en su lugar se reanudaba la suscripción, GoCardless cobraba bien, pero Sumied no hacía
-- la factura: creía que la nota ya había cobrado.
--   · AÑADE conta_recibo.cargo_intento (0 = el primer cargo; sube uno cada vez que se vuelve a cobrar). La clave de GoCardless lo lleva desde el 1.
--   · AÑADE conta_cobro_reabrir_cancelado (solo servidor): con el cargo CANCELADO (el servidor lo acaba de leer en GoCardless, y cancelado no vuelve atrás),
--     suelta ese cargo y deja la nota lista para enviar. No crea ningún cargo ni cambia su importe, sus líneas ni su número: se envía como todas, con sus frenos.
--   · CAMBIA conta_cobro_para_enviar: dice el intento de cada nota.
--   · CAMBIA _conta_cobro_factura_porque y _conta_cobro_cerrados: una nota cuyo cargo se canceló no ha cobrado el mes.
--   · CAMBIA _conta_trabajo_extra_pausar_tras_devolucion: una nota que se queda sin cargo no es una devolución (con el estado vacío, pausaba plazos).
-- Por qué no se cobra dos veces: el intento solo sube aquí, con la nota bloqueada y si el cargo suyo es EL cancelado; dos envíos a la vez llevan el mismo
-- intento, o sea la misma clave, y GoCardless crea uno; y antes de cada cargo se lee en vivo lo que el cliente tiene en el mes: con uno vivo no se crea otro.
-- No cobra, no avisa y no factura a nadie. Ningún importe cambia. Vuelta atrás: supabase/vuelta-atras/20261225T1300_axlqqw_can1_volver_a_cobrar.down.sql

-- ── 1 · Respaldo de lo que se cambia en caliente ────────────────────────────
select public._respaldar_funcion('public._conta_cobro_factura_porque(uuid,text)', '20261225T1300_axlqqw_can1_volver_a_cobrar');
select public._respaldar_funcion('public._conta_cobro_cerrados(uuid,text)', '20261225T1300_axlqqw_can1_volver_a_cobrar');
select public._respaldar_funcion('public.conta_cobro_para_enviar(uuid,text)', '20261225T1300_axlqqw_can1_volver_a_cobrar');
select public._respaldar_funcion('public._conta_trabajo_extra_pausar_tras_devolucion()', '20261225T1300_axlqqw_can1_volver_a_cobrar');

-- ── 2 · El intento ──────────────────────────────────────────────────────────
alter table public.conta_recibo add column if not exists cargo_intento integer not null default 0;
comment on column public.conta_recibo.cargo_intento is
  'CAN1 · Cuántas veces se ha vuelto a cobrar esta nota tras cancelarse su cargo en GoCardless (0: el primero). Va en la clave de repetición desde el 1. Solo lo sube conta_cobro_reabrir_cancelado.';

-- ── 3 · Volver a cobrar ─────────────────────────────────────────────────────
create or replace function public.conta_cobro_reabrir_cancelado(p_recibo uuid, p_gc_cobro text, p_por_name text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_r public.conta_recibo; v_dia date;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Volver a cobrar una nota lo hace solo el servidor, tras mirar su cargo en GoCardless.' using errcode = '42501'; end if;
  select * into v_r from public.conta_recibo where id = p_recibo for update;
  if v_r.id is null then raise exception 'Esa nota no está.' using errcode = 'P0002'; end if;
  if v_r.anulada_motivo is not null then raise exception 'La nota % está anulada: no se vuelve a cobrar.', v_r.numero using errcode = '23514'; end if;
  if v_r.numero is null then raise exception 'Ese recibo no es una nota emitida: no se vuelve a cobrar.' using errcode = '23514'; end if;
  if v_r.gc_cobro_id is null or v_r.gc_cobro_id is distinct from p_gc_cobro then
    raise exception 'La nota % ya no tiene ese cargo: actualiza la página.', v_r.numero using errcode = '23514';
  end if;
  if v_r.estado <> 'cancelado' or v_r.gc_estado is distinct from 'cancelled' then
    raise exception 'El cargo de la nota % no consta cancelado en Sumied: lee GoCardless antes.', v_r.numero using errcode = '23514';
  end if;
  if v_r.invoice_id is not null or v_r.asiento_cobro is not null then raise exception 'La nota % ya tiene su factura o su cobro: no se vuelve a cobrar.', v_r.numero using errcode = '23514'; end if;
  -- El día que se le dijo al cliente en su aviso: el cargo cancelado pudo quedarse con otro (GoCardless lo corre al hábil siguiente).
  select nullif(e.detalle ->> 'cargo_el', '')::date into v_dia from public.conta_recibo_evento e where e.recibo_id = p_recibo and e.tipo = 'aviso_cargo' order by e.cuando desc limit 1;
  update public.conta_recibo set cargo_intento = cargo_intento + 1, gc_cobro_id = null, gc_estado = null, estado = 'preparado', cargo_el = coalesce(v_dia, cargo_el),
         enviado_at = null, enviado_por = null, enviado_por_name = null, confirmado_el = null, cobrado_visto_at = null, updated_at = now()
   where id = p_recibo;
  -- La copia del cargo, cancelada: si no, contaría como un cargo suelto que GoCardless va a cobrar.
  update public.conta_gc_cobro set estado = 'cancelled' where company_id = v_r.company_id and gc_id = p_gc_cobro and estado is distinct from 'cancelled';
  perform public._conta_cobro_evento(p_recibo, 'cargo_reabierto', format('El cargo %s se canceló en GoCardless sin cobrarse. La nota %s vuelve a estar por enviar, por el mismo importe.', p_gc_cobro, v_r.numero),
    jsonb_build_object('cobro_cancelado', p_gc_cobro, 'intento', v_r.cargo_intento + 1), p_por_name);
  return jsonb_build_object('id', p_recibo, 'numero', v_r.numero, 'intento', v_r.cargo_intento + 1, 'cobrar_cent', v_r.cobrar_cent, 'mes', v_r.mes);
end $$;
revoke all on function public.conta_cobro_reabrir_cancelado(uuid, text, text) from public, anon, authenticated;
grant execute on function public.conta_cobro_reabrir_cancelado(uuid, text, text) to service_role;

-- ── 4 · Lo que cambia en caliente (misma firma) ─────────────────────────────
CREATE OR REPLACE FUNCTION public.conta_cobro_para_enviar(p_company uuid, p_mes text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'clave', r.clave, 'party_id', r.party_id, 'cobrar_cent', r.cobrar_cent, 'total_cent', r.total_cent,
           'mandato_gc_id', m.gc_id, 'mandato_estado', m.estado, 'gc_cliente_id', cc.gc_cliente_id, 'cliente', p.name,
           -- Ojo: least() no devuelve null si uno lo es; sin día propio, el del mes.
           'cargo_el', case when d.dia is null then cm.cargo_el
                            else make_date(substr(r.mes, 1, 4)::int, substr(r.mes, 6, 2)::int,
                                   least(d.dia::int, extract(day from (date_trunc('month', to_date(r.mes, 'YYYY-MM')) + interval '1 month - 1 day'))::int)) end,
           'numero', r.numero, 'intento', r.cargo_intento) order by r.numero), '[]'::jsonb)
    from public.conta_recibo r
    join public.conta_cobro_mes cm on cm.company_id = r.company_id and cm.mes = r.mes
    join public.party p on p.id = r.party_id
    left join public.conta_cobro_cliente cc on cc.company_id = r.company_id and cc.party_id = r.party_id
    left join public.conta_cobro_dia_cargo d on d.company_id = r.company_id and d.party_id = r.party_id
    left join lateral (select x.gc_id, x.estado from public.conta_gc_mandato x
                        where x.company_id = r.company_id and x.gc_cliente_id = cc.gc_cliente_id
                          and x.estado in ('pending_customer_approval', 'pending_submission', 'submitted', 'active')
                        order by x.creado desc nulls last limit 1) m on true
   where r.company_id = p_company and r.mes = p_mes and r.estado = 'preparado' and r.decision = 'aprobado' and cardinality(r.parado) = 0
     and r.cobrar_cent is not null and r.numero is not null
$function$;

CREATE OR REPLACE FUNCTION public._conta_cobro_factura_porque(p_company uuid, p_gc text)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_id text := split_part(coalesce(p_gc, ''), ':', 1); r public.conta_recibo; e public.conta_cargo_extra; b public.conta_gc_cobro; v_mes text; v_cent bigint; v_busca jsonb; v_sin bigint; v_party uuid; v_mes_antes text; v_mes_ap text; v_viejo boolean; v_cuota boolean := false;
begin
  if v_id in ('mov', 'tpv', '') or not exists (select 1 from public.conta_cobro_exige_aprobacion x where x.company_id = p_company) then return null; end if;
  select * into b from public.conta_gc_cobro where company_id = p_company and gc_id = v_id;
  v_cent := round(b.importe * 100)::bigint;
  -- El cargo de una nota del mes: sus cuotas y sus trabajos extra, tal como se aprobaron.
  select * into r from public.conta_recibo where company_id = p_company and gc_cobro_id = v_id;
  if r.id is not null then
    if not public._conta_cobro_exige(p_company, r.mes) then return null; end if;
    v_sin := public._conta_cuota_cent_sin_extras(coalesce(r.cobrar_cent, r.total_cent), r.lineas);
    if v_cent is not null and v_cent <> coalesce(r.cobrar_cent, r.total_cent) then
      return format('el cargo es de %s y su nota de %s', public._conta_cuota_euros(v_cent), public._conta_cuota_euros(coalesce(r.cobrar_cent, r.total_cent)));
    end if;
    select jsonb_build_array(jsonb_build_object('party_id', r.party_id, 'cobrar_cent', v_sin, 'extras',
             coalesce((select jsonb_agg(jsonb_build_object('id', l->>'extraId', 'cent', (l->>'importeCent')::bigint)) from jsonb_array_elements(coalesce(r.lineas, '[]'::jsonb)) l where l ? 'extraId'), '[]'::jsonb))) into v_busca;
    if exists (select 1 from public.conta_cuota_aprobacion a where a.company_id = p_company and a.mes = r.mes and a.clientes @> v_busca) then return null; end if;
    return format('su nota (%s) no es lo aprobado en %s', public._conta_cuota_euros(coalesce(r.cobrar_cent, r.total_cent)), public._conta_cobro_mes_texto(r.mes));
  end if;
  -- El de un trabajo extra aparte.
  select x.* into e from public.conta_extra_nota n join public.conta_cargo_extra x on x.id = n.cargo_extra_id where n.company_id = p_company and n.gc_cobro_id = v_id;
  if e.id is not null then
    if not public._conta_cobro_exige(p_company, public._conta_extra_mes_cobro(e.id)) then return null; end if;
    if exists (select 1 from public.conta_cuota_aprobacion a where a.company_id = p_company
                and a.clientes @> jsonb_build_array(jsonb_build_object('extras', jsonb_build_array(jsonb_build_object('id', e.id, 'cent', coalesce(v_cent, e.total_cent)))))) then return null; end if;
    return format('su trabajo extra (%s) no está aprobado en %s', public._conta_cuota_euros(e.total_cent), public._conta_cobro_mes_texto(public._conta_extra_mes_cobro(e.id)));
  end if;
  -- El de GoCardless: la suscripción (cuota) o el propio cargo (suelto o atrasado).
  if b.gc_id is null then return format('el cobro %s no está leído de GoCardless', v_id); end if;
  v_mes := to_char(b.fecha, 'YYYY-MM');
  if not public._conta_cobro_exige(p_company, v_mes) then return null; end if;
  -- El propio cargo, aprobado en el mes que fuera (uno suelto devuelto que se vuelve a pasar meses después sigue siendo el que se aprobó).
  select (c->>'party_id')::uuid, a.mes into v_party, v_mes_ap from public.conta_cuota_aprobacion a, jsonb_array_elements(a.clientes) c
   where a.company_id = p_company and c @> jsonb_build_object('gc', jsonb_build_array(jsonb_build_object('gc_id', v_id, 'cent', v_cent))) order by a.mes desc limit 1;
  if v_party is null and b.suscripcion_gc_id is not null then
    v_cuota := true; v_viejo := b.gc_id collate "C" < public._conta_gc_tope_anterior(p_company, v_mes);  -- de un mes anterior que se vuelve a pasar
    v_busca := jsonb_build_object('gc', jsonb_build_array(jsonb_build_object('gc_id', b.suscripcion_gc_id, 'cent', v_cent)));
    if not v_viejo and not exists (select 1 from public.conta_gc_cobro o where o.company_id = p_company and o.suscripcion_gc_id = b.suscripcion_gc_id and o.gc_id > b.gc_id
                    and to_char(o.fecha, 'YYYY-MM') = v_mes and coalesce(o.estado, '') not in ('cancelled', 'customer_approval_denied')) then
      select (c->>'party_id')::uuid, a.mes into v_party, v_mes_ap from public.conta_cuota_aprobacion a, jsonb_array_elements(a.clientes) c where a.company_id = p_company and a.mes = v_mes and c @> v_busca limit 1;
    end if;
    -- La cuota aprobada del mes anterior que GoCardless pasó (o volvió a pasar) ya en este: aquel mes no tiene otro cargo suyo.
    v_mes_antes := to_char(b.fecha - interval '1 month', 'YYYY-MM');
    if v_party is null and not exists (select 1 from public.conta_gc_cobro o where o.company_id = p_company and o.suscripcion_gc_id = b.suscripcion_gc_id
                                        and to_char(o.fecha, 'YYYY-MM') = v_mes_antes and coalesce(o.estado, '') not in ('cancelled', 'customer_approval_denied')) then
      select (c->>'party_id')::uuid, a.mes into v_party, v_mes_ap from public.conta_cuota_aprobacion a, jsonb_array_elements(a.clientes) c where a.company_id = p_company and a.mes = v_mes_antes and c @> v_busca limit 1;
      -- O la de un mes en que no se exigía (diciembre de 2026) que se vuelve a pasar en el primero en que se exige.
      if v_party is null and v_viejo and not public._conta_cobro_exige(p_company, v_mes_antes) then return null; end if;
    end if;
  end if;
  if v_party is null then
    if not exists (select 1 from public.conta_cuota_aprobacion a where a.company_id = p_company and a.mes = v_mes) then return format('el cobro de %s no está aprobado', public._conta_cobro_mes_texto(v_mes)); end if;
    return format('GoCardless cobró %s el %s y no está en lo aprobado de %s: hay que volver a aprobar', public._conta_cuota_euros(v_cent), to_char(b.fecha, 'DD/MM'), public._conta_cobro_mes_texto(v_mes));
  end if;
  -- El cargo de una suscripción a quien ya se le cobró ese mes con la nota de Sumied es un segundo cobro: no se factura.
  -- CAN1 · Salvo que el cargo de esa nota se cancelara en GoCardless: entonces no cobró nada y el de la suscripción es el único.
  if v_cuota and exists (select 1 from public.conta_recibo n left join public.conta_gc_cobro nb on nb.company_id = p_company and nb.gc_id = n.gc_cobro_id
                          where n.company_id = p_company and n.party_id = v_party and n.mes = v_mes_ap and n.gc_cobro_id is not null and n.anulada_motivo is null and nb.suscripcion_gc_id is null
                            and coalesce(nb.estado, n.gc_estado, '') <> 'cancelled') then
    return format('a este cliente ya se le cobró %s con su nota y GoCardless le ha cobrado otra vez %s', public._conta_cobro_mes_texto(v_mes_ap), public._conta_cuota_euros(v_cent));
  end if;
  if exists (select 1 from public.conta_cobro_fuera_mes x where x.company_id = p_company and x.party_id = v_party and x.mes = v_mes_ap and x.vuelto_at is null) then
    return format('el cliente está dejado fuera de %s: vuelve a incluirlo', public._conta_cobro_mes_texto(v_mes_ap));
  end if;
  return null;
end $function$;

CREATE OR REPLACE FUNCTION public._conta_cobro_cerrados(p_company uuid, p_mes text)
 RETURNS TABLE(o_party uuid, o_aprobado jsonb, o_por_nota boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with a as (select x.clientes from public.conta_cuota_aprobacion x where x.company_id = p_company and x.mes = p_mes and x.estado = 'vigente' and x.desglose is not null),
  c as (select (z->>'party_id')::uuid party, z from a, jsonb_array_elements(a.clientes) z where (z->>'cobrar_cent')::bigint > 0),
  q as (select c.party, c.z, g->>'gc_id' sub, (g->>'cent')::bigint cent from c, jsonb_array_elements(c.z->'gc') g where g->>'tipo' = 'cuota'),
  b as (select q.party, q.sub,
               exists (select 1 from public.conta_gc_cobro o where o.company_id = p_company and o.suscripcion_gc_id = q.sub and round(o.importe * 100)::bigint = q.cent
                          and coalesce(o.estado, '') not in ('cancelled', 'customer_approval_denied')
                          and not q.z @> jsonb_build_object('gc', jsonb_build_array(jsonb_build_object('gc_id', o.gc_id)))  -- un atrasado aprobado aparte no es la cuota
                          and (to_char(o.fecha, 'YYYY-MM') = p_mes
                               or (to_char(o.fecha - interval '1 month', 'YYYY-MM') = p_mes
                                   and not exists (select 1 from public.conta_gc_cobro w where w.company_id = p_company and w.suscripcion_gc_id = q.sub and to_char(w.fecha, 'YYYY-MM') = p_mes
                                                      and coalesce(w.estado, '') not in ('cancelled', 'customer_approval_denied'))))) hecho
          from q)
  select c.party, c.z, coalesce(n.suya, false) from c
    left join lateral (select b2.suscripcion_gc_id is null suya from public.conta_recibo r left join public.conta_gc_cobro b2 on b2.company_id = p_company and b2.gc_id = r.gc_cobro_id
                        where r.company_id = p_company and r.mes = p_mes and r.party_id = c.party and r.gc_cobro_id is not null and r.anulada_motivo is null
                          and coalesce(b2.estado, r.gc_estado, '') <> 'cancelled' limit 1)  -- CAN1 · un cargo cancelado no cobró nada: el mes sigue abierto
                        n on true
   where n.suya is not null
      or coalesce((select bool_and(b.hecho) from b where b.party = c.party), false)
$function$;

CREATE OR REPLACE FUNCTION public._conta_trabajo_extra_pausar_tras_devolucion()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_x record; v_y record; v_n int := 0; v_emit int := 0;
begin
  if new.gc_estado is not distinct from old.gc_estado or coalesce(new.gc_estado, '') not in ('failed', 'charged_back') then return new; end if;
  for v_x in select e.trabajo_id, e.plazo, e.company_id, e.party_id from public.conta_cargo_extra e
              where e.company_id = new.company_id and e.party_id = new.party_id and e.mes = new.mes and e.anulado_at is null and e.trabajo_id is not null
                and e.estado_aprobacion in ('no_hace_falta', 'aprobado') and e.pausado_at is null loop
    for v_y in select * from public.conta_cargo_extra e where e.trabajo_id = v_x.trabajo_id and e.plazo > v_x.plazo and e.anulado_at is null and e.pausado_at is null and e.medio = 'domiciliacion' loop
      -- Un plazo cuya nota ya está emitida no se puede frenar aquí: se avisa en el evento y lo decide una persona.
      if exists (select 1 from public.conta_recibo r where r.company_id = v_y.company_id and r.party_id = v_y.party_id and r.mes = v_y.mes and (r.numero is not null or r.estado <> 'preparado')) then
        v_emit := v_emit + 1; continue;
      end if;
      update public.conta_cargo_extra set pausado_at = now(), pausado_motivo = format('El plazo %s del mismo trabajo se devolvió (nota de %s).', v_x.plazo, new.mes) where id = v_y.id;
      -- Su nota, si no está emitida, suelta la línea: se la toca para que el disparador la recalcule.
      update public.conta_recibo set lineas = lineas, decision = case when decision = 'este_mes_no' then decision else 'pendiente' end, updated_at = now()
       where company_id = v_y.company_id and party_id = v_y.party_id and mes = v_y.mes and numero is null and estado = 'preparado';
      v_n := v_n + 1;
    end loop;
  end loop;
  if v_n > 0 or v_emit > 0 then
    perform public._conta_cobro_evento(new.id, 'trabajo_extra_pausado', format('Se devolvió esta nota: %s plazo(s) siguientes de su trabajo extra quedan en pausa hasta que una persona los reanude.%s', v_n,
        case when v_emit > 0 then format(' Ojo: %s plazo(s) siguientes ya están en una nota emitida y no se pueden pausar; revísalos.', v_emit) else '' end),
      jsonb_build_object('plazos_pausados', v_n, 'plazos_ya_emitidos', v_emit), 'Sumied');
  end if;
  return new;
end $function$;
