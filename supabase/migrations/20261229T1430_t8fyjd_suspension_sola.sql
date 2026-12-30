-- supabase/migrations/20261229T1430_t8fyjd_suspension_sola.sql
--
-- cambia: public._conta_recobro_auto_motivo · prueba: supabase/staging/sql/20261229_t8fyjd_suspension_sola_prueba.sql
-- cambia: public._conta_recobro_semaforo · prueba: supabase/staging/sql/20261229_t8fyjd_suspension_sola_prueba.sql
-- cambia: public.conta_recobro_auto_estado · prueba: supabase/staging/sql/20261229_t8fyjd_suspension_sola_prueba.sql
-- cambia: public.conta_recobro_modelo · prueba: supabase/staging/sql/20261229_t8fyjd_suspension_sola_prueba.sql
-- cambia: public._conta_recobro_auto_empezar · prueba: supabase/staging/sql/20261229_t8fyjd_suspension_sola_prueba.sql
-- cambia: public._conta_recobro_auto_pendientes · prueba: supabase/staging/sql/20261229_t8fyjd_suspension_sola_prueba.sql
-- cambia: public.conta_recobro_avisos_solos · prueba: supabase/staging/sql/20261229_t8fyjd_suspension_sola_prueba.sql
-- cambia: public.conta_recobro_envio_empezar · prueba: supabase/staging/sql/20261229_t8fyjd_suspension_sola_prueba.sql
--
-- SUS5 (Julio, 29/12: «el de recobros automático, los 3 más el de suspensión igual», «no quiero flecos sueltos») · EL RECOBRO
-- ENTERO, SOLO: además de los avisos (FP2h, C7b2), la SUSPENSIÓN sale sola el día que toca. APAGADO DE SERIE por empresa
-- (conta_recobro_ajuste.suspension_sola_desde, solo un administrador). Con la lista de a quién le saldría algo antes de encender.
--
--   1. LA SUSPENSIÓN SOLA. Mismo calendario que la pantalla (recobro.ts): tras todos los avisos, el día de suspensión de la empresa.
--      Solo las que tocan desde el día en que se enciende: encender no suelta suspensiones atrasadas. Si algo la frena, no sale y
--      se vuelve a mirar cada mañana. Más de 10 el mismo día en una empresa: no sale ninguna y se avisa (algo va mal).
--   2. LOS FRENOS, también para los avisos: lo que ya miraba el semáforo (RS3) se mira SIEMPRE antes de mandar algo solo, esté o no
--      encendido: pago suyo o sin casar por lo que debe, pago a medias en el enlace, cargo en camino, promesa, «dice que ha pagado»,
--      GoCardless y banco leídos en las últimas 48 h. La suspensión, además: duda, queja, reclamado a su banco y avisos enviados.
--   3. TRES FALLOS que habrían parado o soltado mal: (a) una pausa de un recibo ya pagado paraba los recobros siguientes del
--      cliente; (b) la cuota del mes que cobra Sumied (nota, suelta en GoCardless) se tomaba por un cargo de la deuda y ponía el
--      semáforo en rojo; (c) lo cobrado en la misma remesa del devuelto se tomaba por su pago.
--   4. EL REPARTO (Julio, 29/12: «divide los plazos de los comunicados entre los días que queden desde la devolución hasta la
--      suspensión día 19»; «si, todos en enero»). Si la empresa lo elige (columna `repartir`), los avisos se reparten por igual entre
--      el primero y el día de suspensión: devuelto el 7, avisos 7, 11 y 15, y suspensión el 19. Todos se suspenden el 19 de ese mes:
--      a quien se devuelve tarde le salen menos avisos (dos días entre uno y otro), y el último es siempre el que avisa de la
--      suspensión: 14 y 16; 15 y 17; del 16 al 18, solo el último. Devuelto el 19 o después: el 19 del mes siguiente.
--      Como se puede saltar un número, lo que cuenta es el NÚMERO del último aviso, no cuántos hay (hoy, en producción, es lo mismo
--      en los 9 recibos con avisos). La misma cuenta en recobro.ts (`repartoDe`, `avisoQueToca`), con la misma tabla de fechas.
--   5. EL PARTE: cada mañana, si ha salido algo o algo se ha frenado, campana a quien avisa la suspensión; y la víspera, a quién se
--      suspende mañana, para poder pararlo.
--
-- Cambia en caliente ocho funciones (con respaldo) y AÑADE columnas nulas y funciones. No cambia ninguna fila. No manda nada.
-- Nada en el camino del pedido. Vuelta atrás: supabase/vuelta-atras/20261229T1430_t8fyjd_suspension_sola.down.sql

-- 1 · El interruptor de la suspensión, por empresa ------------------------------------------------------------------------------
alter table public.conta_recobro_ajuste add column if not exists suspension_sola_desde date;
alter table public.conta_recobro_ajuste add column if not exists suspension_sola_at timestamptz;
alter table public.conta_recobro_ajuste add column if not exists suspension_sola_por text;
comment on column public.conta_recobro_ajuste.suspension_sola_desde is
  'SUS5 · La suspensión sale sola si le toca este día o después. Null (de serie): la confirma una persona.';

-- 1b · El reparto de los avisos hasta la suspensión.
alter table public.conta_recobro_ajuste add column if not exists repartir boolean;
comment on column public.conta_recobro_ajuste.repartir is
  'SUS5 · Los avisos se reparten por igual entre el primero y el día de suspensión, en vez de ir cada cada_dias. Null o false: cada cada_dias.';

-- El día de suspensión que viene después de un día (nunca el mismo).
create or replace function public._conta_recobro_dia_suspension(p_tras date, p_dia int)
returns date language sql immutable set search_path = public as $$
  select (date_trunc('month', p_tras) + case when extract(day from p_tras) >= p_dia then interval '1 month' else interval '0' end)::date + (p_dia - 1)
$$;
revoke all on function public._conta_recobro_dia_suspension(date, int) from public, anon, authenticated;
grant execute on function public._conta_recobro_dia_suspension(date, int) to service_role;

-- Qué aviso toca si sale el día p_el, con p_hechos ya salidos de p_avisos (sin contar la suspensión): el siguiente o, si ya no caben
-- más antes de la suspensión, el último, que es el que avisa de ella.
create or replace function public._conta_recobro_aviso_que_toca(p_el date, p_hechos int, p_avisos int, p_dia int)
returns int language sql immutable set search_path = public as $$
  select case when least(p_avisos - p_hechos, greatest(1, (public._conta_recobro_dia_suspension(p_el, p_dia) - p_el) / 2)) <= 1 then p_avisos else p_hechos + 1 end
$$;
revoke all on function public._conta_recobro_aviso_que_toca(date, int, int, int) from public, anon, authenticated;
grant execute on function public._conta_recobro_aviso_que_toca(date, int, int, int) to service_role;

-- Salido el aviso p_hecho el día p_ultimo: cuándo va lo siguiente (otro aviso o la suspensión), a partes iguales.
create or replace function public._conta_recobro_reparto(p_ultimo date, p_hecho int, p_avisos int, p_dia int)
returns date language sql immutable set search_path = public as $$
  select case when p_hecho >= p_avisos then s.el
              else p_ultimo + greatest(1, (s.el - p_ultimo) / (1 + greatest(1, least(p_avisos - p_hecho, (s.el - p_ultimo) / 2 - 1)))) end
    from (select public._conta_recobro_dia_suspension(p_ultimo, p_dia) el) s
$$;
revoke all on function public._conta_recobro_reparto(date, int, int, int) from public, anon, authenticated;
grant execute on function public._conta_recobro_reparto(date, int, int, int) to service_role;

-- El número del último aviso que salió de un recibo (0: ninguno), y el que toca si sale ese día.
create or replace function public._conta_recobro_hechos(p_recibo uuid)
returns int language sql stable security definer set search_path = public as $$
  select coalesce(max(v.n), 0) from public.conta_recobro_aviso v where v.recibo_id = p_recibo and v.estado = 'enviado'
$$;
revoke all on function public._conta_recobro_hechos(uuid) from public, anon, authenticated;
grant execute on function public._conta_recobro_hechos(uuid) to service_role;

create or replace function public._conta_recobro_aviso_n(p_recibo uuid, p_dia date default null)
returns int language sql stable security definer set search_path = public as $$
  select case when coalesce(a.repartir, false) and a.suspension_dia is not null and h.n < coalesce(a.avisos, 3) - 1
              then public._conta_recobro_aviso_que_toca(coalesce(p_dia, (now() at time zone 'Europe/Madrid')::date), h.n, coalesce(a.avisos, 3) - 1, a.suspension_dia)
              else h.n + 1 end
    from public.conta_recibo_control r
    left join public.conta_recobro_ajuste a on a.company_id = r.company_id
    cross join lateral (select public._conta_recobro_hechos(r.id) n) h
   where r.id = p_recibo
$$;
revoke all on function public._conta_recobro_aviso_n(uuid, date) from public, anon, authenticated;
grant execute on function public._conta_recobro_aviso_n(uuid, date) to service_role;

create or replace function public.conta_recobro_repartir(p_company uuid, p_repartir boolean, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_quien text := coalesce(p_quien_nombre, public.conta_nombre_actor()); v_dia int; v_n int;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_cuenta) then
    raise exception 'Solo un administrador o un encargado cambia los avisos de impagado.' using errcode = '42501';
  end if;
  update public.conta_recobro_ajuste set repartir = coalesce(p_repartir, false), cambiado_at = now(), cambiado_por = v_quien
   where company_id = p_company returning suspension_dia, avisos - 1 into v_dia, v_n;
  if not found then raise exception 'Guarda antes el calendario de los avisos.' using errcode = '23514'; end if;
  if p_repartir and v_dia is null then raise exception 'Para repartir los avisos hace falta un día de suspensión.' using errcode = '23514'; end if;
  return jsonb_build_object('ok', true, 'texto', case when p_repartir
    then format('Los %s avisos se reparten por igual entre la devolución y la suspensión del día %s; si no caben, salen menos.', v_n, v_dia) else 'Los avisos van cada los días que has puesto.' end);
end $$;
revoke all on function public.conta_recobro_repartir(uuid, boolean, text) from public, anon;
grant execute on function public.conta_recobro_repartir(uuid, boolean, text) to authenticated;

select public._respaldar_funcion('public.conta_recobro_modelo(uuid)', '20261229T1430_t8fyjd_suspension_sola');
CREATE OR REPLACE FUNCTION public.conta_recobro_modelo(p_company uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_cuenta uuid; v_color text; v_logo text; a public.conta_recobro_ajuste;
begin
  select account_id, color, logo_path into v_cuenta, v_color, v_logo from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  select * into a from public.conta_recobro_ajuste where company_id = p_company;
  return jsonb_build_object('avisos', coalesce(a.avisos, 3), 'cada_dias', coalesce(a.cada_dias, 3), 'suspension_dia', a.suspension_dia, 'repartir', coalesce(a.repartir, false) and a.suspension_dia is not null,
                            'avisos_solos', coalesce(a.avisos_solos, false), 'suspension_sola', coalesce(a.avisos_solos, false) and a.suspension_sola_desde is not null,
                            'reclamar_solo', coalesce(a.reclamar_solo, false), 'textos', coalesce(a.textos, '{}'::jsonb),
                            'plantilla', coalesce(a.plantilla, '{}'::jsonb), 'color', v_color, 'logo_path', v_logo);
end $function$;

-- 2 · ¿Cuenta esta pausa? Solo mientras se deba algo de su recibo (noviembre de 2026 se queda «devuelto» aunque esté pagado).
create or replace function public._conta_recobro_parada_cuenta(p_recibo uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select o.estado not in ('pagado', 'incobrable', 'anulado')
      and (o.party_id is null or jsonb_array_length(coalesce(o.lineas, '[]'::jsonb)) = 0
        or exists (select 1 from public._conta_recobro_deuda_viva(o.company_id, o.party_id) d
                     join jsonb_array_elements(o.lineas) l on l->>'id' = d.gc_id))
    from public.conta_recibo_control o where o.id = p_recibo), false)
$$;
revoke all on function public._conta_recobro_parada_cuenta(uuid) from public, anon, authenticated;
grant execute on function public._conta_recobro_parada_cuenta(uuid) to service_role;

-- 3 · El semáforo, con (a) y (b) arreglados -------------------------------------------------------------------------------------
select public._respaldar_funcion('public._conta_recobro_semaforo(uuid)', '20261229T1430_t8fyjd_suspension_sola');
CREATE OR REPLACE FUNCTION public._conta_recobro_semaforo(p_recibo uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r public.conta_recibo_control; a public.conta_recobro_ajuste;
  v_recibos uuid[]; v_desde date; v_cents bigint[]; v_fecha date; v_imp numeric; v_txt text; v_n int; v_ult int;
  v_recargo int; v_suma bigint; v_lineas int; v_mandatos text[]; v_ids text[]; v_leido timestamptz;
  v_c jsonb := '[]'::jsonb;
begin
  select * into r from public.conta_recibo_control where id = p_recibo;
  if r.id is null then return null; end if;
  select * into a from public.conta_recobro_ajuste where company_id = r.company_id;
  select coalesce(array_agg(x.id), '{}') into v_recibos from public.conta_recibo_control x
   where x.company_id = r.company_id and x.party_id = r.party_id;
  if not (r.id = any(v_recibos)) then v_recibos := v_recibos || r.id; end if;
  v_recargo := public._conta_recargo_cent(r.company_id);
  select min(d.fecha), coalesce(sum(d.cent), 0), count(*), coalesce(array_agg(distinct d.mandato) filter (where d.mandato is not null), '{}'),
         coalesce(array_agg(d.gc_id), '{}'),
         coalesce(array_agg(d.cent::bigint), '{}') || coalesce(array_agg((d.cent + v_recargo)::bigint), '{}')
    into v_desde, v_suma, v_lineas, v_mandatos, v_ids, v_cents
    from public._conta_recobro_deuda_viva(r.company_id, r.party_id) d;
  v_desde := coalesce(v_desde, r.devuelto_el, (now() at time zone 'Europe/Madrid')::date - 30);
  -- Todo lo que se le ha podido pedir: cada cuota y el total, con y sin recargo, lo del aviso y lo de sus enlaces de pago.
  v_cents := coalesce(v_cents, '{}') || array[v_suma, v_suma + v_recargo * v_lineas, v_suma + v_recargo,
               public._conta_recobro_tope(r.id)::bigint,
               (coalesce(r.devuelto_cent, 0) + coalesce(r.arrastrado_cent, 0))::bigint,
               (coalesce(r.devuelto_cent, 0) + coalesce(r.arrastrado_cent, 0) + coalesce(r.recargo_cent, 0))::bigint]
          || coalesce((select array_agg(e.importe_cent::bigint) from public.conta_enlace_pago e where e.recibo_id = any(v_recibos) and e.importe_cent is not null), '{}');
  v_cents := array_remove(v_cents, 0::bigint);

  -- 3.1 · Dinero por el banco (en cualquier empresa de la cuenta) o por el TPV: suyo, o sin casar por lo que debe. Lo que ya
  -- está aplicado a otra cuota no cuenta.
  select b.fecha, b.importe,
         case when coalesce(b.decidido_party, b.party_id) = r.party_id and b.estado = 'por_confirmar' then 'un pago por confirmar que puede ser suyo'
              when coalesce(b.decidido_party, b.party_id) = r.party_id then 'un pago suyo'
              else 'un pago sin casar que puede ser suyo' end
         || case when b.company_id <> r.company_id then ' en ' || coalesce((select coalesce(nullif(btrim(o.trade_name), ''), o.legal_name) from public.company o where o.id = b.company_id), 'otra empresa') else '' end
    into v_fecha, v_imp, v_txt
    from public.conta_banco_cobro b
   where b.account_id = r.account_id and not coalesce(b.decidido_ninguno, false) and b.fecha >= v_desde
     and ((coalesce(b.decidido_party, b.party_id) = r.party_id and b.estado in ('casado', 'tarjeta', 'por_confirmar'))
       or (b.decidido_party is null and b.estado in ('sin_cliente', 'por_confirmar') and (round(b.importe * 100))::bigint = any(v_cents)))
     and (not exists (select 1 from public.conta_banco_cobro_recibo br where br.movement_id = b.movement_id)
       or exists (select 1 from public.conta_banco_cobro_recibo br where br.movement_id = b.movement_id and br.gc_id = any(v_ids)))
   order by b.fecha desc limit 1;
  if v_fecha is null then
    select (t.pagado_en at time zone 'Europe/Madrid')::date, t.importe, 'un pago suyo con tarjeta'
      into v_fecha, v_imp, v_txt
      from public.conta_banco_cobro_tarjeta t
     where t.account_id = r.account_id and t.party_id = r.party_id and t.estado in ('casado', 'por_confirmar')
       and (t.pagado_en at time zone 'Europe/Madrid')::date >= v_desde
     order by t.pagado_en desc limit 1;
  end if;
  v_c := v_c || jsonb_build_object('clave', 'banco', 'ok', v_fecha is null, 'texto', case when v_fecha is null
    then 'Sin pagos suyos ni sin casar que puedan serlo'
    else format('Hay %s: %s € del %s', v_txt, replace(to_char(v_imp, 'FM999999990.00'), '.', ','), to_char(v_fecha, 'DD/MM')) end);

  -- 3.2 · El enlace de pago: pagado desde la devolución, o empezado hace menos de 3 días y sin acabar.
  select max((e.pagado_at at time zone 'Europe/Madrid')::date) into v_fecha from public.conta_enlace_pago e
   where e.company_id = r.company_id and e.recibo_id = any(v_recibos) and e.pagado_at is not null and (e.pagado_at at time zone 'Europe/Madrid')::date >= v_desde;
  if v_fecha is not null then v_txt := format('Ha pagado con el enlace el %s', to_char(v_fecha, 'DD/MM'));
  elsif exists (select 1 from public.conta_enlace_pago e where e.company_id = r.company_id and e.recibo_id = any(v_recibos) and e.status = 'abierto'
                  and ((e.sesion is not null and e.abierto_at > now() - interval '3 days')
                    or exists (select 1 from public.conta_enlace_pago_intento i where i.enlace_id = e.id and i.created_at > now() - interval '3 days'))) then
    v_txt := 'Tiene un pago empezado en el enlace y sin acabar (últimos 3 días)';
  else v_txt := null; end if;
  v_c := v_c || jsonb_build_object('clave', 'enlace', 'ok', v_txt is null, 'texto', coalesce(v_txt, 'Sin pago a medias en el enlace'));

  -- 3.3 · Un cargo de su deuda en camino o ya cobrado: el reintento (ya falló antes: conserva su causa o devuelto_el) o un cargo suelto nuevo del mismo
  -- mandato por lo que debe, caiga en el mes que caiga. La cuota normal de la suscripción no cuenta.
  v_txt := null;
  if exists (select 1 from public.conta_recibo_control x cross join lateral jsonb_array_elements(x.lineas) l
              join public.conta_gc_cobro g on g.company_id = x.company_id and g.gc_id = l->>'id'
              where x.id = any(v_recibos) and (g.devuelto_el is not null or g.causa is not null)
                and g.estado in ('pending_submission', 'pending_customer_approval', 'submitted'))
     or exists (select 1 from public.conta_gc_cobro g where g.company_id = r.company_id and g.mandato_gc_id = any(v_mandatos)
                  and g.suscripcion_gc_id is null and (round(g.importe * 100))::bigint = any(v_cents)
                  -- SUS5 · La cuota de otro mes que cobra Sumied (su nota) va suelta en GoCardless y no paga esta deuda.
                  and not exists (select 1 from public.conta_recibo n where n.company_id = g.company_id and n.gc_cobro_id = g.gc_id and n.mes is distinct from r.mes)
                  and g.estado in ('pending_submission', 'pending_customer_approval', 'submitted')) then
    v_txt := 'Hay un cargo de su deuda en camino en GoCardless';
  else
    select max(g.fecha) into v_fecha from public.conta_gc_cobro g
     where g.company_id = r.company_id and g.mandato_gc_id = any(v_mandatos) and g.suscripcion_gc_id is null and g.fecha >= v_desde
       and (round(g.importe * 100))::bigint = any(v_cents) and g.estado in ('confirmed', 'paid_out')
       and not exists (select 1 from public.conta_recibo n where n.company_id = g.company_id and n.gc_cobro_id = g.gc_id and n.mes is distinct from r.mes);
    if v_fecha is not null then v_txt := format('GoCardless le ha cobrado un cargo aparte por lo que debe el %s', to_char(v_fecha, 'DD/MM')); end if;
  end if;
  v_c := v_c || jsonb_build_object('clave', 'cargo', 'ok', v_txt is null, 'texto', coalesce(v_txt, 'Sin cargo de su deuda en camino'));

  -- 3.4 · Promesa de pago vigente (CRM).
  v_fecha := public._conta_recobro_promesa(r.account_id, r.party_id);
  v_c := v_c || jsonb_build_object('clave', 'promesa', 'ok', v_fecha is null, 'texto', case when v_fecha is null
    then 'Sin promesa de pago vigente' else format('Promete pagar el %s', to_char(v_fecha, 'DD/MM')) end);

  -- 3.5 · «Dice que ha pagado» (parada de un recibo aún vivo, confirmado o justificante en el CRM) o avisos en pausa.
  v_txt := null;
  if exists (select 1 from public.conta_recobro_parada p join public.conta_recibo_control o on o.id = p.recibo_id
              where p.recibo_id = any(v_recibos) and o.estado not in ('pagado', 'incobrable', 'anulado') and p.parada = 'dice_que_ha_pagado' and public._conta_recobro_parada_cuenta(p.recibo_id)
                and (p.at at time zone 'Europe/Madrid')::date >= v_desde)
     or exists (select 1 from public.conta_crm_cobranza_gestion g where g.account_id = r.account_id and g.party_id = r.party_id
                  and g.tipo in ('confirmado', 'justificante') and (g.creado_at at time zone 'Europe/Madrid')::date >= v_desde) then
    v_txt := 'Dice que ha pagado (apuntado en el recobro o en el CRM)';
  elsif exists (select 1 from public.conta_recobro_parada p join public.conta_recibo_control o on o.id = p.recibo_id
                 where p.recibo_id = any(v_recibos) and o.estado not in ('pagado', 'incobrable', 'anulado') and p.parada = 'pausado' and public._conta_recobro_parada_cuenta(p.recibo_id)) then
    v_txt := 'Sus avisos están en pausa';
  end if;
  v_c := v_c || jsonb_build_object('clave', 'pagado', 'ok', v_txt is null, 'texto', coalesce(v_txt, 'No ha dicho que haya pagado'));

  -- 3.6 · Duda, queja o plazos pedidos: reclamado al banco (RS1) o apuntado en la llamada guiada (RS2).
  v_txt := null;
  if public._conta_recobro_camino_de(r.id) = 'reclamado' then
    v_txt := 'Lo reclamó a su banco o canceló la domiciliación';
  else
    select case when g.nota like 'Llamada guiada · Duda o queja%' then 'Tiene una duda o queja apuntada el ' else 'Pidió pagar en dos veces el ' end
           || to_char(g.creado_at at time zone 'Europe/Madrid', 'DD/MM')
      into v_txt from public.conta_crm_cobranza_gestion g
     where g.account_id = r.account_id and g.party_id = r.party_id and (g.creado_at at time zone 'Europe/Madrid')::date >= v_desde
       and (g.nota like 'Llamada guiada · Duda o queja%' or g.nota like 'Llamada guiada · Quiere pagar en dos veces%')
     order by g.creado_at desc limit 1;
  end if;
  v_c := v_c || jsonb_build_object('clave', 'queja', 'ok', v_txt is null, 'texto', coalesce(v_txt, 'Sin duda, queja ni plazos pedidos'));

  -- 3.7 · Lo que se ha mirado está al día: si GoCardless o el banco llevan más de 2 días sin leerse, un verde no vale.
  select least(c.ultima_lectura_at, c.banco_cruzado_at) into v_leido from public.conta_cobro_gocardless c where c.company_id = r.company_id;
  v_c := v_c || jsonb_build_object('clave', 'lectura', 'ok', v_leido is null or v_leido > now() - interval '48 hours', 'texto',
    case when v_leido is null or v_leido > now() - interval '48 hours' then 'GoCardless y el banco, al día'
         else format('GoCardless o el banco no se leen desde el %s: puede haber pagos que no se ven', to_char(v_leido at time zone 'Europe/Madrid', 'DD/MM')) end);

  -- 3.8 · Los avisos de antes de la suspensión salieron (Sumied no sabe si el correo rebotó).
  v_ult := greatest(coalesce(a.avisos, 3) - case when a.suspension_dia is not null then 1 else 0 end, 0);
  -- SUS5 · Por el número del último: repartidos hasta la suspensión pueden salir menos.
  v_n := public._conta_recobro_hechos(r.id);
  v_c := v_c || jsonb_build_object('clave', 'avisos', 'ok', v_n >= v_ult, 'texto', case when v_n >= v_ult
    then case when coalesce(a.repartir, false) then 'Salieron los avisos, con el que avisa de la suspensión' else format('Los %s avisos salieron', v_ult) end else format('Solo han salido %s de %s avisos', v_n, v_ult) end);

  return jsonb_build_object('encendido', coalesce(a.semaforo_suspension, false),
    'rojos', (select count(*) from jsonb_array_elements(v_c) k where not (k->>'ok')::boolean), 'revisado', v_c);
end $function$;

-- 4 · Lo que frena un envío automático, además de su calendario. Null: nada lo frena. --------------------------------------------
-- El semáforo se fía del último cruce del banco, que también se hace sin haber leído nada nuevo, y sin ninguna lectura da verde. Aquí
-- detrás no hay una persona: hace falta haber leído GoCardless y TODAS las cuentas de banco activas, en 48 horas o, para suspender, hoy.
create or replace function public._conta_recobro_lectura_freno(p_company uuid, p_de_hoy boolean)
returns text language plpgsql stable security definer set search_path = public as $$
declare v_desde timestamptz := case when p_de_hoy then date_trunc('day', now() at time zone 'Europe/Madrid') at time zone 'Europe/Madrid' else now() - interval '48 hours' end;
  v_l timestamptz; b record; v_hay boolean := false;
begin
  select c.ultima_lectura_at into v_l from public.conta_cobro_gocardless c where c.company_id = p_company;
  if v_l is null then return 'GoCardless no se ha leído nunca'; end if;
  if v_l < v_desde then return format('GoCardless no se lee desde el %s: puede haber pagos que no se ven', to_char(v_l at time zone 'Europe/Madrid', 'DD/MM')); end if;
  for b in select t.name, greatest((select max(l.last_sync_at) from public.bank_aggregator_link l where l.treasury_account_id = t.id),
                                   (select max(x.leida_en) from public.conta_banco_lectura_completa x where x.treasury_account_id = t.id)) leido
             from public.treasury_account t where t.company_id = p_company and t.kind = 'bank' and t.is_active order by t.name loop
    v_hay := true;
    if b.leido is null then return format('El banco (%s) no se ha leído nunca: puede haber pagos que no se ven', b.name); end if;
    if b.leido < v_desde then return format('El banco (%s) no se lee desde el %s: puede haber pagos que no se ven', b.name, to_char(b.leido at time zone 'Europe/Madrid', 'DD/MM')); end if;
  end loop;
  if not v_hay then return 'La empresa no tiene ninguna cuenta de banco que se lea: puede haber pagos que no se ven'; end if;
  return null;
end $$;
revoke all on function public._conta_recobro_lectura_freno(uuid, boolean) from public, anon, authenticated;
grant execute on function public._conta_recobro_lectura_freno(uuid, boolean) to service_role;

create or replace function public._conta_recobro_auto_freno(p_recibo uuid, p_suspension boolean, p_de_hoy boolean default false)
returns text language plpgsql stable security definer set search_path = public as $$
declare r public.conta_recibo_control; s jsonb; v text;
begin
  select * into r from public.conta_recibo_control where id = p_recibo;
  if r.id is null then return 'El recibo no está.'; end if;
  if r.party_id is null then return 'El recibo no tiene ficha de cliente: lo mira una persona.'; end if;
  if not exists (select 1 from public._conta_recobro_deuda_viva(r.company_id, r.party_id)) then return 'Ya no debe nada.'; end if;
  if not public._conta_recobro_parada_cuenta(p_recibo) then return 'Lo de este recibo ya está pagado.'; end if;
  v := public._conta_recobro_lectura_freno(r.company_id, p_de_hoy);
  if v is not null then return v || '. Lo mira una persona.'; end if;
  s := public._conta_recobro_semaforo(p_recibo);
  select string_agg(k->>'texto', '; ') into v from jsonb_array_elements(s->'revisado') k
   where not (k->>'ok')::boolean
     and (k->>'clave' in ('banco', 'enlace', 'cargo', 'promesa', 'pagado', 'lectura') or (p_suspension and k->>'clave' in ('queja', 'avisos')));
  if v is null then return null; end if;
  return v || '. Lo mira una persona.';
end $$;
revoke all on function public._conta_recobro_auto_freno(uuid, boolean, boolean) from public, anon, authenticated;
grant execute on function public._conta_recobro_auto_freno(uuid, boolean, boolean) to service_role;

-- 5 · Por qué no sale solo un aviso. La de siempre pasa a llamar a ésta, que además sabe ensayar (otro día, interruptores aparte).
CREATE OR REPLACE FUNCTION public._conta_recobro_auto_motivo_de(p_recibo uuid, p_dia date, p_ensayo boolean)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r public.conta_recibo_control; a public.conta_recobro_ajuste; v_hoy date := coalesce(p_dia, (now() at time zone 'Europe/Madrid')::date);
  v_de int; v_hechos int; v_primero timestamptz; v_ultimo timestamptz; v_quien_primero uuid; v_toca date; v_desde date;
  v_parada text; v_fecha date; v_recibos uuid[]; v_nombre_primero text; v_plan text;
begin
  select * into r from public.conta_recibo_control where id = p_recibo;
  if r.id is null then return 'El recibo no está.'; end if;
  select * into a from public.conta_recobro_ajuste where company_id = r.company_id;
  if p_ensayo then a.primer_aviso_desde := coalesce(a.primer_aviso_desde, (now() at time zone 'Europe/Madrid')::date); end if;
  if not p_ensayo and not coalesce(a.avisos_solos, false) then return 'Los avisos automáticos están apagados en esta empresa.'; end if;
  if not p_ensayo and not coalesce(a.reclamar_solo, false) then return '«Enviar los avisos a clientes» está apagado.'; end if;
  if r.estado in ('pagado', 'incobrable', 'anulado') then return format('El recibo ya no se reclama (%s).', r.estado); end if;

  -- SUS5 · Lo de este recibo ya está pagado (noviembre de 2026 se queda «devuelto» aunque lo esté): si debe otro, sale por el otro.
  if r.party_id is not null and not public._conta_recobro_parada_cuenta(r.id) then
    return case when exists (select 1 from public._conta_recobro_deuda_viva(r.company_id, r.party_id)) then 'Lo de este recibo ya está pagado.' else 'Ya no debe nada.' end;
  end if;

  -- Los recibos del cliente en esta empresa (sin cliente, solo éste).
  select coalesce(array_agg(x.id), array[r.id]) into v_recibos from public.conta_recibo_control x
   where x.company_id = r.company_id and x.party_id = r.party_id;
  if not (r.id = any(v_recibos)) then v_recibos := v_recibos || r.id; end if;

  select p.parada into v_parada from public.conta_recobro_parada p where p.recibo_id = any(v_recibos)
     and public._conta_recobro_parada_cuenta(p.recibo_id)  -- SUS5 · la de un recibo ya pagado no para los siguientes
   order by (p.parada = 'dice_que_ha_pagado') desc limit 1;
  if v_parada = 'dice_que_ha_pagado' then return 'El cliente dice que ha pagado: se espera a ver el dinero.'; end if;
  if v_parada is not null then return 'Los avisos de este cliente están en pausa.'; end if;
  v_fecha := public._conta_recobro_promesa(r.account_id, r.party_id);
  if v_fecha is not null then return format('Promete pagar el %s (CRM): se espera hasta esa fecha.', to_char(v_fecha, 'DD/MM')); end if;
  -- RS4 · Con un plan de pagos al día (o incumplido con parte ya pagada) no sale ningún aviso solo.
  v_plan := public._conta_recobro_plan_freno(r.company_id, r.party_id);
  if v_plan is not null then return v_plan; end if;
  if exists (select 1 from public.conta_recobro_suspension s where s.recibo_id = p_recibo and s.estado = 'enviado') then
    return 'Ya tiene el servicio suspendido.';
  end if;
  -- SUS5 · Tampoco si el suspendido es el cliente (por otro recibo).
  if exists (select 1 from public.conta_cliente_suspension s where s.company_id = r.company_id and s.party_id = r.party_id and s.levantada_at is null) then
    return 'El cliente ya tiene el servicio suspendido.';
  end if;

  -- CAL3 · Con día de suspensión, el último aviso ES la suspensión: los avisos solos llegan hasta el anterior.
  v_de := greatest(coalesce(a.avisos, 3) - case when a.suspension_dia is not null then 1 else 0 end, 0);
  select coalesce(max(v.n), 0), min(v.creado_at), max(v.creado_at) into v_hechos, v_primero, v_ultimo
    from public.conta_recobro_aviso v where v.recibo_id = p_recibo and v.estado = 'enviado';
  -- C7b2 · El primer aviso sale solo, si la empresa lo encendió (primer_aviso_desde) y el recibo se devolvió desde entonces.
  if v_hechos = 0 then
    -- RS1 · Lo reclamó el cliente a su banco: ningún primer aviso sale solo; llama una persona (solo con el camino por motivo encendido).
    if coalesce(a.camino_motivo, false) and public._conta_recobro_camino_de(p_recibo) = 'reclamado' then
      return 'Lo reclamó el cliente a su banco: el primer aviso no sale solo. Llámale una persona.';
    end if;
    if a.primer_aviso_desde is null then return 'El primer aviso lo manda una persona.'; end if;
    if r.estado <> 'devuelto' then return format('El recibo no está devuelto (%s).', r.estado); end if;
    if r.devuelto_el is null or r.devuelto_el < a.primer_aviso_desde then
      return format('Se devolvió el %s, antes de encender el primer aviso automático (%s): lo manda una persona.', coalesce(to_char(r.devuelto_el, 'DD/MM'), 'sin fecha'), to_char(a.primer_aviso_desde, 'DD/MM'));
    end if;
    -- Otro recobro vivo del mismo cliente (aviso reciente en otro recibo): no se le escribe dos veces; lo mira una persona.
    if exists (select 1 from public.conta_recobro_aviso o where o.recibo_id = any(v_recibos) and o.recibo_id <> r.id
                  and o.estado in ('enviado', 'enviando') and o.creado_at > now() - make_interval(days => coalesce(a.cada_dias, 3))) then
      return 'Este cliente ya tiene otro recobro con un aviso reciente: lo manda una persona.';
    end if;
    -- SUS5 · Repartidos, entre aviso y aviso puede haber semanas: mientras se deba lo de otro recibo ya avisado, sigue el suyo.
    if coalesce(a.repartir, false) and exists (select 1 from public.conta_recobro_aviso o where o.recibo_id = any(v_recibos) and o.recibo_id <> r.id
                  and o.estado in ('enviado', 'enviando') and o.creado_at > now() - interval '45 days' and public._conta_recobro_parada_cuenta(o.recibo_id)) then
      return 'Ya se le está reclamando por otro recibo, con lo que debe en total: sus avisos siguen por ahí.';
    end if;
  end if;
  if v_hechos >= v_de then return 'Ya salieron todos los avisos.'; end if;
  select v.quien_id, v.quien_nombre into v_quien_primero, v_nombre_primero from public.conta_recobro_aviso v
   where v.recibo_id = p_recibo and v.estado = 'enviado' order by v.creado_at limit 1;
  -- C7b2 · El primero lo manda una persona o, con el primer aviso automático encendido, el propio Sumied.
  if v_hechos > 0 and v_quien_primero is null and not (a.primer_aviso_desde is not null and v_nombre_primero = 'Sumied · aviso automático') then
    return 'El primer aviso no lo mandó una persona.';
  end if;
  if (v_ultimo at time zone 'Europe/Madrid')::date >= v_hoy then return 'Hoy ya salió un aviso de este recibo.'; end if;
  if exists (select 1 from public.conta_recobro_aviso v where v.recibo_id = p_recibo and v.estado = 'enviando' and v.creado_at > now() - interval '10 minutes') then
    return 'Ya se está enviando un aviso de este recibo.';
  end if;

  -- SUS5 · Un envío del que no se sabe si salió: nunca se repite solo.
  if exists (select 1 from public.conta_recobro_aviso v where v.recibo_id = any(v_recibos) and v.creado_at > coalesce(v_ultimo, now() - interval '45 days')
               and (v.estado = 'enviando' or (v.estado = 'fallo' and v.motivo like 'No se sabe si ha salido%'))) then
    return 'No se sabe si salió el último aviso: mira «Enviados» en el correo de la empresa y mándalo tú si falta.';
  end if;

  -- El calendario (recobro.ts): cadaDias después del último y nunca antes de su día desde el devuelto.
  v_toca := greatest((v_ultimo at time zone 'Europe/Madrid')::date + coalesce(a.cada_dias, 3),
                     coalesce(r.devuelto_el + v_hechos * coalesce(a.cada_dias, 3), date '2000-01-01'));
  -- SUS5 · Repartidos: los días que quedan hasta la suspensión, a partes iguales.
  if coalesce(a.repartir, false) and a.suspension_dia is not null and v_ultimo is not null then
    v_toca := public._conta_recobro_reparto((v_ultimo at time zone 'Europe/Madrid')::date, v_hechos, v_de, a.suspension_dia);
  end if;
  if v_toca > v_hoy then return format('Aún no toca: el aviso %s sale el %s.', public._conta_recobro_aviso_n(r.id, v_toca), to_char(v_toca, 'DD/MM')); end if;

  -- Un pago del cliente desde la víspera del primer aviso: no sale y lo mira una persona.
  v_desde := coalesce((v_primero at time zone 'Europe/Madrid')::date - 1, r.devuelto_el);
  if r.party_id is not null then
    select max(b.fecha) into v_fecha from public.conta_banco_cobro b
     where b.company_id = r.company_id and coalesce(b.decidido_party, b.party_id) = r.party_id and not coalesce(b.decidido_ninguno, false)
       and b.estado in ('casado', 'tarjeta', 'por_confirmar') and b.fecha >= v_desde;
    if v_fecha is not null then return format('Ha entrado un pago de este cliente por el banco el %s: lo mira una persona.', to_char(v_fecha, 'DD/MM')); end if;
  end if;
  select max((e.pagado_at at time zone 'Europe/Madrid')::date) into v_fecha from public.conta_enlace_pago e
   where e.company_id = r.company_id and e.recibo_id = any(v_recibos) and e.pagado_at is not null and (e.pagado_at at time zone 'Europe/Madrid')::date >= v_desde;
  if v_fecha is not null then return format('Ha pagado con el enlace el %s: lo mira una persona.', to_char(v_fecha, 'DD/MM')); end if;
  select max(x.cobrado_el) into v_fecha from public.conta_recibo_control x
   where x.id = any(v_recibos) and coalesce(x.cobrado_cent, 0) > 0 and x.cobrado_el >= greatest(v_desde, r.devuelto_el + 1);  -- SUS5 · lo cobrado en la misma remesa no paga lo devuelto
  if v_fecha is not null then return format('GoCardless le ha cobrado algo el %s: lo mira una persona.', to_char(v_fecha, 'DD/MM')); end if;

  if public._conta_recobro_tope(r.id) <= 0 then return 'Ya no debe nada.'; end if;
  -- SUS5 · Y lo que mira el semáforo (banco sin casar, enlace a medias, cargo en camino, lecturas al día), sin encenderlo.
  v_plan := public._conta_recobro_auto_freno(r.id, false);
  if v_plan is not null then return v_plan; end if;
  if public._conta_recobro_correo_de(r.party_id, r.company_id)->>'correo' is null then
    return 'El cliente no tiene correo ni en su ficha, ni en GoCardless ni en Bitrix24.';
  end if;
  return null;
end $function$;
revoke all on function public._conta_recobro_auto_motivo_de(uuid, date, boolean) from public, anon, authenticated;
grant execute on function public._conta_recobro_auto_motivo_de(uuid, date, boolean) to service_role;

select public._respaldar_funcion('public._conta_recobro_auto_motivo(uuid)', '20261229T1430_t8fyjd_suspension_sola');
create or replace function public._conta_recobro_auto_motivo(p_recibo uuid)
returns text language plpgsql stable security definer set search_path to 'public' as $$
begin
  return public._conta_recobro_auto_motivo_de(p_recibo, (now() at time zone 'Europe/Madrid')::date, false);
end $$;

-- 6 · La suspensión sola --------------------------------------------------------------------------------------------------------
-- Qué día toca (recobro.ts, calendario): cada_dias después del último aviso, el primer día de suspensión (repartidos, el primero tras el último aviso). Null: aún
-- no han salido los avisos, o la empresa no tiene día.
create or replace function public._conta_recobro_suspension_el(p_recibo uuid)
returns date language plpgsql stable security definer set search_path = public as $$
declare r public.conta_recibo_control; a public.conta_recobro_ajuste; v_de int; v_n int; v_ultimo date; v_antes date;
begin
  select * into r from public.conta_recibo_control where id = p_recibo;
  select * into a from public.conta_recobro_ajuste where company_id = r.company_id;
  if a.suspension_dia is null then return null; end if;
  v_de := greatest(coalesce(a.avisos, 3) - 1, 0);
  select coalesce(max(v.n), 0), max((v.creado_at at time zone 'Europe/Madrid')::date) into v_n, v_ultimo
    from public.conta_recobro_aviso v where v.recibo_id = p_recibo and v.estado = 'enviado';
  if v_n < v_de or v_ultimo is null then return null; end if;
  if coalesce(a.repartir, false) then return public._conta_recobro_dia_suspension(v_ultimo, a.suspension_dia); end if;
  v_antes := greatest(v_ultimo + coalesce(a.cada_dias, 3), coalesce(r.devuelto_el + v_de * coalesce(a.cada_dias, 3), v_ultimo));
  return (date_trunc('month', v_antes) + case when extract(day from v_antes) > a.suspension_dia then interval '1 month' else interval '0' end)::date + (a.suspension_dia - 1);
end $$;
revoke all on function public._conta_recobro_suspension_el(uuid) from public, anon, authenticated;
grant execute on function public._conta_recobro_suspension_el(uuid) to service_role;

create or replace function public._conta_recobro_auto_suspension_motivo(p_recibo uuid, p_dia date, p_ensayo boolean)
returns text language plpgsql stable security definer set search_path = public as $$
declare r public.conta_recibo_control; a public.conta_recobro_ajuste; v_hoy date := coalesce(p_dia, (now() at time zone 'Europe/Madrid')::date);
  v_el date; v_desde date; v text; v_de_verdad date := (now() at time zone 'Europe/Madrid')::date; v_recibos uuid[];
begin
  select * into r from public.conta_recibo_control where id = p_recibo;
  if r.id is null then return 'El recibo no está.'; end if;
  select * into a from public.conta_recobro_ajuste where company_id = r.company_id;
  -- El ensayo cuenta «encendida desde hoy», lo mismo que guarda el botón: la lista que se enseña es la que sale.
  v_desde := case when p_ensayo then coalesce(a.suspension_sola_desde, v_de_verdad) else a.suspension_sola_desde end;
  if v_desde is null or (not p_ensayo and not coalesce(a.avisos_solos, false)) then return 'La suspensión la confirma una persona.'; end if;
  if not p_ensayo and not coalesce(a.reclamar_solo, false) then return '«Enviar los avisos a clientes» está apagado.'; end if;
  if a.suspension_dia is null then return 'La empresa no tiene día de suspensión.'; end if;
  if r.estado in ('pagado', 'incobrable', 'anulado') then return format('El recibo ya no se reclama (%s).', r.estado); end if;
  if exists (select 1 from public.conta_recobro_suspension s where s.recibo_id = p_recibo and s.estado = 'enviado')
     or exists (select 1 from public.conta_cliente_suspension s where s.company_id = r.company_id and s.party_id = r.party_id and s.levantada_at is null) then
    return 'El cliente ya tiene el servicio suspendido.';
  end if;
  -- Un envío a medias o del que no se sabe si salió, por cualquiera de sus recibos: no se repite solo.
  select coalesce(array_agg(x.id), '{}') || r.id into v_recibos from public.conta_recibo_control x where x.company_id = r.company_id and x.party_id = r.party_id;
  if exists (select 1 from public.conta_recobro_suspension s where s.recibo_id = any(v_recibos) and s.creado_at > now() - interval '45 days' and (s.estado = 'enviando' or (s.estado = 'fallo' and s.motivo like 'No se sabe si ha salido%'))) then
    return 'No se sabe si salió la suspensión: mira «Enviados» en el correo de la empresa y mándala tú si falta.';
  end if;
  v_el := public._conta_recobro_suspension_el(p_recibo);
  if v_el is null then return 'Aún no han salido todos los avisos: la suspensión va después.'; end if;
  if v_el > v_hoy then return format('Aún no toca: la suspensión sale el %s.', to_char(v_el, 'DD/MM')); end if;
  if v_el < v_desde then return format('La suspensión tocaba el %s, antes de encenderla sola (%s): la confirma una persona.', to_char(v_el, 'DD/MM'), to_char(v_desde, 'DD/MM')); end if;
  -- Nunca otro día cualquiera: si estuvo frenada y ya han pasado más de tres días, no sale por sorpresa.
  if v_hoy > v_el + 3 then return format('La suspensión tocaba el %s y estuvo frenada: la confirma una persona.', to_char(v_el, 'DD/MM')); end if;
  -- Nunca sin habérselo dicho: el último correo que le salió es el último de su tanda y habla de la suspensión.
  if not exists (select 1 from public.conta_recobro_aviso v where v.recibo_id = p_recibo and v.estado = 'enviado' and v.n = public._conta_recobro_hechos(p_recibo)
                    and v.n >= v.de - 1 and coalesce(v.asunto, '') || ' ' || coalesce(v.cuerpo, '') ilike '%suspen%') then
    return 'Su último aviso no le decía que se le iba a suspender el servicio: la confirma una persona.';
  end if;
  if exists (select 1 from public.conta_recobro_aviso v where v.recibo_id = any(v_recibos) and v.estado in ('enviado', 'enviando') and (v.creado_at at time zone 'Europe/Madrid')::date = v_hoy) then
    return 'Hoy ya le ha salido un aviso: la suspensión, otro día.';
  end if;
  -- El tope de 10 vale para todo el lote, no solo para su día: las que se frenaron por él las sigue llevando una persona.
  if exists (select 1 from public.conta_recobro_auto_pasada p cross join lateral jsonb_array_elements(p.detalle) d
              where p.company_id = r.company_id and (p.at at time zone 'Europe/Madrid')::date >= v_el and d->>'recibo' = p_recibo::text and d->>'texto' like '%no sale ninguna sola%') then
    return format('El %s tocaban más de 10 suspensiones y no sale ninguna sola: la confirma una persona.', to_char(v_el, 'DD/MM'));
  end if;
  v := public._conta_recobro_plan_freno(r.company_id, r.party_id);
  if v is not null then return v; end if;
  v := public._conta_recobro_auto_freno(p_recibo, true, not p_ensayo and v_hoy <= v_de_verdad);
  if v is not null then return v; end if;
  if public._conta_recobro_tope(r.id) <= 0 then return 'Ya no debe nada.'; end if;
  if public._conta_recobro_correo_de(r.party_id, r.company_id)->>'correo' is null then
    return 'El cliente no tiene correo ni en su ficha, ni en GoCardless ni en Bitrix24.';
  end if;
  return null;
end $$;
revoke all on function public._conta_recobro_auto_suspension_motivo(uuid, date, boolean) from public, anon, authenticated;
grant execute on function public._conta_recobro_auto_suspension_motivo(uuid, date, boolean) to service_role;

-- La lista de la mañana: las suspensiones, con el motivo por el que cada una NO saldría. Más de 10 en una empresa: ninguna.
create or replace function public._conta_recobro_auto_suspensiones(p_dia date default null)
returns table (recibo_id uuid, company_id uuid, account_id uuid, cliente text, n int, motivo text)
language plpgsql stable security definer set search_path = public as $$
declare v_tope constant int := 10;
begin
  return query
  with cand as (
    select r.id, r.company_id c_emp, r.account_id c_cta, r.party_id c_party, coalesce(a.avisos, 3) c_n,
           coalesce(nullif(btrim(f.legal_name), ''), nullif(btrim(p.name), ''), 'Cliente sin nombre') c_nombre,
           public._conta_recobro_auto_suspension_motivo(r.id, p_dia, false) c_motivo, r.mes c_mes
      from public.conta_recobro_ajuste a
      join public.conta_recibo_control r on r.company_id = a.company_id
      left join public.party p on p.id = r.party_id left join public.customer_fiscal f on f.party_id = r.party_id
     where a.suspension_sola_desde is not null and coalesce(a.avisos_solos, false) and a.suspension_dia is not null
       and r.estado not in ('pagado', 'incobrable', 'anulado')
       and public._conta_recobro_suspension_el(r.id) between a.suspension_sola_desde and coalesce(p_dia, (now() at time zone 'Europe/Madrid')::date)
       and not exists (select 1 from public.conta_cliente_suspension s where s.company_id = r.company_id and s.party_id = r.party_id and s.levantada_at is null)
  ), una as (
    -- Una por cliente: la suspensión es del cliente, no del recibo.
    select distinct on (c.c_emp, c.c_party) c.* from cand c order by c.c_emp, c.c_party, (c.c_motivo is null) desc, c.c_mes desc
  ), con as (select u.*, count(*) filter (where u.c_motivo is null) over (partition by u.c_emp) c_salen from una u)
  select x.id, x.c_emp, x.c_cta, x.c_nombre, x.c_n,
         coalesce(x.c_motivo, case when x.c_salen > v_tope then format('Hoy tocan %s suspensiones, más de %s: no sale ninguna sola. Las confirma una persona.', x.c_salen, v_tope) end)
    from con x order by x.c_emp, x.c_nombre;
end $$;
revoke all on function public._conta_recobro_auto_suspensiones(date) from public, anon, authenticated;
grant execute on function public._conta_recobro_auto_suspensiones(date) to service_role;

-- Apuntarla y dar lo que necesita el correo (lo mismo que _conta_recobro_auto_empezar, para la suspensión).
create or replace function public._conta_recobro_auto_suspension_empezar(p_recibo uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r public.conta_recibo_control; a public.conta_recobro_ajuste; g public.conta_envio_gmail;
  v_motivo text; v_tope int; v_para text; v_id uuid; v_cliente text; v_emp text; v_iban text; v_bancos int;
  v_quien constant text := 'Sumied · suspensión automática';
begin
  select * into r from public.conta_recibo_control where id = p_recibo for update;
  if r.id is null then raise exception 'Ese recibo no está.' using errcode = 'P0002'; end if;
  -- Una cosa a la vez por cliente, aunque vaya por dos recibos.
  perform pg_advisory_xact_lock(hashtextextended('recobro:' || r.company_id || ':' || coalesce(r.party_id::text, r.id::text), 0));
  -- El motivo sale de la LISTA (no solo del recibo): así el tope de 10 también manda aquí.
  select x.motivo into v_motivo from public._conta_recobro_auto_suspensiones() x where x.recibo_id = p_recibo;
  if not found then v_motivo := coalesce(public._conta_recobro_auto_suspension_motivo(p_recibo, null, false), 'Hoy no le toca la suspensión.'); end if;
  if v_motivo is not null then raise exception '%', v_motivo using errcode = '23514'; end if;

  select * into g from public.conta_envio_gmail where company_id = r.company_id;
  if g.estado is distinct from 'conectada' then
    raise exception 'El Gmail de la empresa no está conectado%.', case when g.estado = 'reconectar' then ' (Google pide volver a conectar)' else '' end using errcode = '23514';
  end if;
  if g.desde is null or g.desde_comprobado_at is null then
    raise exception 'Falta comprobar desde qué dirección sale el correo de la empresa.' using errcode = '23514';
  end if;

  select * into a from public.conta_recobro_ajuste where company_id = r.company_id;
  v_tope := public._conta_recobro_tope(r.id);
  v_para := public._conta_recobro_correo_de(r.party_id, r.company_id)->>'correo';
  insert into public.conta_recobro_suspension (account_id, company_id, recibo_id, para, a_mano, quien_id, quien_nombre, importe_cent)
  values (r.account_id, r.company_id, r.id, v_para, false, null, v_quien, v_tope) returning id into v_id;

  select coalesce(nullif(btrim(f.legal_name), ''), nullif(btrim(p.name), ''), '') into v_cliente
    from public.party p left join public.customer_fiscal f on f.party_id = p.id where p.id = r.party_id;
  select coalesce(nullif(btrim(trade_name), ''), legal_name) into v_emp from public.company where id = r.company_id;
  select count(*) into v_bancos from public.treasury_account where company_id = r.company_id and kind = 'bank' and is_active and iban is not null;
  select iban into v_iban from public.treasury_account where company_id = r.company_id and kind = 'bank' and is_active and iban is not null
    and (v_bancos = 1 or is_default) order by is_default desc limit 1;
  return jsonb_build_object('envio', v_id, 'tabla', 'suspension', 'tipo', 'suspension', 'prueba', false, 'para', v_para, 'para_cliente', v_para,
    'recibo', r.id, 'n', coalesce(a.avisos, 3), 'de', coalesce(a.avisos, 3), 'cliente', coalesce(v_cliente, ''), 'empresa', coalesce(v_emp, ''), 'mes', r.mes, 'importe_cent', v_tope,
    'referencia', public._conta_recobro_referencia(r.id), 'iban', v_iban, 'suspension_dia', a.suspension_dia, 'textos', a.textos,
    'gmail_desde', g.desde, 'gmail_nombre', g.nombre_remitente, 'account_id', r.account_id, 'company_id', r.company_id);
end $$;
revoke all on function public._conta_recobro_auto_suspension_empezar(uuid) from public, anon, authenticated;
grant execute on function public._conta_recobro_auto_suspension_empezar(uuid) to service_role;

-- 6b · Los envíos (a mano y solos) y la lista de cada mañana, con el número del aviso que toca -----------------------------------------
select public._respaldar_funcion('public._conta_recobro_auto_empezar(uuid)', '20261229T1430_t8fyjd_suspension_sola');
CREATE OR REPLACE FUNCTION public._conta_recobro_auto_empezar(p_recibo uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r public.conta_recibo_control; a public.conta_recobro_ajuste; g public.conta_envio_gmail;
  v_motivo text; v_de int; v_n int; v_tope int; v_para text; v_id uuid; v_cliente text; v_emp text; v_iban text; v_bancos int;
  v_quien constant text := 'Sumied · aviso automático';
begin
  select * into r from public.conta_recibo_control where id = p_recibo for update;
  if r.id is null then raise exception 'Ese recibo no está.' using errcode = 'P0002'; end if;
  -- Una cosa a la vez por cliente, aunque vaya por dos recibos.
  perform pg_advisory_xact_lock(hashtextextended('recobro:' || r.company_id || ':' || coalesce(r.party_id::text, r.id::text), 0));
  v_motivo := public._conta_recobro_auto_motivo(p_recibo);
  if v_motivo is not null then raise exception '%', v_motivo using errcode = '23514'; end if;

  select * into g from public.conta_envio_gmail where company_id = r.company_id;
  if g.estado is distinct from 'conectada' then
    raise exception 'El Gmail de la empresa no está conectado%.', case when g.estado = 'reconectar' then ' (Google pide volver a conectar)' else '' end using errcode = '23514';
  end if;
  if g.desde is null or g.desde_comprobado_at is null then
    raise exception 'Falta comprobar desde qué dirección sale el correo de la empresa.' using errcode = '23514';
  end if;

  select * into a from public.conta_recobro_ajuste where company_id = r.company_id;
  v_de := coalesce(a.avisos, 3);
  v_n := public._conta_recobro_aviso_n(p_recibo);  -- SUS5
  v_tope := public._conta_recobro_tope(r.id);
  v_para := public._conta_recobro_correo_de(r.party_id, r.company_id)->>'correo';

  insert into public.conta_recobro_aviso (account_id, company_id, recibo_id, n, de, para, a_mano, quien_id, quien_nombre, forma_pago, devuelto_cent, recargo_cent)
  values (r.account_id, r.company_id, r.id, v_n, v_de, v_para, false, null, v_quien, null,
          nullif(coalesce(r.devuelto_cent, 0) + coalesce(r.arrastrado_cent, 0), 0), coalesce(r.recargo_cent, 0))
  returning id into v_id;

  select coalesce(nullif(btrim(f.legal_name), ''), nullif(btrim(p.name), ''), '') into v_cliente
    from public.party p left join public.customer_fiscal f on f.party_id = p.id where p.id = r.party_id;
  select coalesce(nullif(btrim(trade_name), ''), legal_name) into v_emp from public.company where id = r.company_id;
  select count(*) into v_bancos from public.treasury_account where company_id = r.company_id and kind = 'bank' and is_active and iban is not null;
  select iban into v_iban from public.treasury_account where company_id = r.company_id and kind = 'bank' and is_active and iban is not null
    and (v_bancos = 1 or is_default) order by is_default desc limit 1;
  return jsonb_build_object('envio', v_id, 'tabla', 'aviso', 'tipo', 'aviso', 'prueba', false, 'para', v_para, 'para_cliente', v_para,
    'recibo', r.id, 'n', v_n, 'de', v_de, 'cliente', coalesce(v_cliente, ''), 'empresa', coalesce(v_emp, ''), 'mes', r.mes, 'importe_cent', v_tope,
    'referencia', public._conta_recobro_referencia(r.id), 'iban', v_iban, 'suspension_dia', a.suspension_dia, 'textos', a.textos,
    'gmail_desde', g.desde, 'gmail_nombre', g.nombre_remitente, 'account_id', r.account_id, 'company_id', r.company_id);
end $function$;
select public._respaldar_funcion('public._conta_recobro_auto_pendientes()', '20261229T1430_t8fyjd_suspension_sola');
CREATE OR REPLACE FUNCTION public._conta_recobro_auto_pendientes()
 RETURNS TABLE(recibo_id uuid, company_id uuid, account_id uuid, cliente text, n integer, motivo text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  return query
  with vivos as (
    select v.recibo_id from public.conta_recobro_aviso v
      join public.conta_recobro_ajuste a on a.company_id = v.company_id and coalesce(a.avisos_solos, false)
     where v.estado = 'enviado' group by v.recibo_id having max(v.n) < max(greatest(coalesce(a.avisos, 3) - case when a.suspension_dia is not null then 1 else 0 end, 0))
    union all
    -- C7b2 · Los devueltos sin ningún aviso, en las empresas con el primer aviso automático encendido.
    select c.id from public.conta_recibo_control c
      join public.conta_recobro_ajuste a on a.company_id = c.company_id and coalesce(a.avisos_solos, false) and a.primer_aviso_desde is not null
     where c.estado = 'devuelto' and c.devuelto_el >= a.primer_aviso_desde
       and not exists (select 1 from public.conta_recobro_aviso v where v.recibo_id = c.id and v.estado = 'enviado')
  )
  select r.id, r.company_id, r.account_id,
         coalesce(nullif(btrim(f.legal_name), ''), nullif(btrim(p.name), ''), 'Cliente sin nombre'),
         public._conta_recobro_aviso_n(r.id), public._conta_recobro_auto_motivo(r.id)
    from vivos vv join public.conta_recibo_control r on r.id = vv.recibo_id
    left join public.party p on p.id = r.party_id left join public.customer_fiscal f on f.party_id = r.party_id
   where r.estado not in ('pagado', 'incobrable', 'anulado')
   order by r.company_id, 4;
end $function$;
select public._respaldar_funcion('public.conta_recobro_envio_empezar(uuid,text,boolean,boolean,integer,text,text)', '20261229T1430_t8fyjd_suspension_sola');
CREATE OR REPLACE FUNCTION public.conta_recobro_envio_empezar(p_recibo uuid, p_tipo text, p_prueba boolean, p_a_mano boolean, p_importe_cent integer, p_referencia text, p_quien_nombre text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r public.conta_recibo_control; a public.conta_recobro_ajuste; g public.conta_envio_gmail;
  v_quien text := coalesce(p_quien_nombre, public.conta_nombre_actor());
  v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  v_de int; v_ult int; v_hechos int; v_n int; v_tope int; v_para text; v_cliente_correo text; v_id uuid; v_tabla text;
  v_promesa date; v_parada text; v_cliente text; v_emp text; v_iban text; v_bancos int; v_ref text := nullif(btrim(coalesce(p_referencia, '')), '');
begin
  select * into r from public.conta_recibo_control where id = p_recibo for update;
  if r.id is null or not public.belongs_to_account(r.account_id) then raise exception 'Ese recibo no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(r.account_id) then
    raise exception 'Solo un administrador o un encargado manda avisos de impagado.' using errcode = '42501';
  end if;
  if p_tipo is null or p_tipo not in ('aviso', 'suspension') then raise exception 'Se manda un «aviso» o la «suspension».' using errcode = '22023'; end if;
  if r.estado in ('pagado', 'incobrable', 'anulado') then raise exception 'Ese recibo ya no se reclama (%).', r.estado using errcode = '23514'; end if;
  select parada into v_parada from public.conta_recobro_parada where recibo_id = p_recibo;
  if v_parada = 'dice_que_ha_pagado' then raise exception 'El cliente dice que ha pagado: se espera a ver el dinero en el banco.' using errcode = '23514'; end if;
  if v_parada = 'pausado' then raise exception 'Los avisos de este recibo están en pausa.' using errcode = '23514'; end if;
  v_promesa := public._conta_recobro_promesa(r.account_id, r.party_id);
  if v_promesa is not null then raise exception 'El cliente promete pagar el % (CRM): los avisos se reanudan solos si no cobra.', to_char(v_promesa, 'DD/MM') using errcode = '23514'; end if;
  v_tope := public._conta_recobro_tope(r.id);
  if p_importe_cent is null or p_importe_cent <= 0 or p_importe_cent > v_tope then
    raise exception 'El importe del aviso (%) no cuadra con lo que debe el recibo (hasta %).', p_importe_cent, v_tope using errcode = '22023';
  end if;
  if v_ref is not null and v_ref !~ '^REC [0-9]{4}-[0-9]{2}/[0-9]{4}$' then raise exception 'La referencia del pago no tiene la forma «REC AAAA-MM/NNNN».' using errcode = '22023'; end if;

  -- Por dónde sale: el Gmail de la empresa, conectado y con la dirección comprobada.
  select * into g from public.conta_envio_gmail where company_id = r.company_id;
  if g.estado is distinct from 'conectada' then
    raise exception 'El Gmail de la empresa no está conectado%: no ha salido nada. Se conecta en Ajustes › Ejercicio.',
      case when g.estado = 'reconectar' then ' (Google pide volver a conectar)' else '' end using errcode = '23514';
  end if;
  if g.desde is null or g.desde_comprobado_at is null then
    raise exception 'Falta comprobar desde qué dirección sale el correo de la empresa: no ha salido nada. Se hace en Ajustes › Ejercicio.' using errcode = '23514';
  end if;

  -- El calendario: qué aviso toca, nunca dos el mismo día y la suspensión solo tras todos los avisos.
  select * into a from public.conta_recobro_ajuste where company_id = r.company_id;
  v_de := coalesce(a.avisos, 3);
  -- CAL3 · Con día de suspensión, el último de los avisos es la suspensión: los avisos normales son uno menos.
  v_ult := greatest(v_de - case when a.suspension_dia is not null then 1 else 0 end, 0);
  v_hechos := public._conta_recobro_hechos(p_recibo);  -- SUS5 · el número del último, no cuántos: repartidos se puede saltar uno
  if exists (select 1 from public.conta_recobro_aviso where recibo_id = p_recibo and estado = 'enviando' and creado_at > now() - interval '10 minutes')
     or exists (select 1 from public.conta_recobro_suspension where recibo_id = p_recibo and estado = 'enviando' and creado_at > now() - interval '10 minutes') then
    raise exception 'Ya se está enviando un aviso de este recibo: espera un momento.' using errcode = '23505';
  end if;
  if p_tipo = 'aviso' then
    if v_hechos >= v_ult then raise exception 'Ya salieron los % avisos de este recibo: lo siguiente es la suspensión o lo decidís vosotros.', v_ult using errcode = '23514'; end if;
    v_n := public._conta_recobro_aviso_n(p_recibo);
    if not coalesce(p_prueba, false) and exists (select 1 from public.conta_recobro_aviso where recibo_id = p_recibo and estado = 'enviado'
                                                  and (creado_at at time zone 'Europe/Madrid')::date = v_hoy) then
      raise exception 'Hoy ya salió un aviso de este recibo: nunca salen dos el mismo día.' using errcode = '23514';
    end if;
  else
    if a.suspension_dia is null then raise exception 'Esta empresa no tiene día de suspensión: se pone en Ajustes › Pagos y TPV › Los avisos de impagado.' using errcode = '23514'; end if;
    if v_hechos < v_ult then raise exception 'Aún no han salido los % avisos (van %): la suspensión va después.', v_ult, v_hechos using errcode = '23514'; end if;
    if exists (select 1 from public.conta_recobro_suspension where recibo_id = p_recibo and estado = 'enviado') then
      raise exception 'Este recibo ya tiene el servicio suspendido.' using errcode = '23505';
    end if;
    v_n := v_de;
  end if;

  v_cliente_correo := public._conta_recobro_correo_de(r.party_id, r.company_id)->>'correo';
  if coalesce(p_prueba, false) then
    -- La prueba: al correo de quien pulsa, nunca al cliente. Sirve con «Reclamar solo» apagado.
    select public._conta_recobro_correo(u.email) into v_para from auth.users u where u.id = auth.uid();
    if v_para is null then raise exception 'Tu usuario no tiene un correo válido: la prueba no tiene a dónde ir.' using errcode = '23514'; end if;
    insert into public.conta_recobro_prueba (account_id, company_id, recibo_id, tipo, n, para, para_cliente, quien_id, quien_nombre)
    values (r.account_id, r.company_id, r.id, p_tipo, v_n, v_para, v_cliente_correo, auth.uid(), v_quien) returning id into v_id;
    v_tabla := 'prueba';
  else
    if not coalesce(a.reclamar_solo, false) then
      raise exception '«Reclamar solo» está apagado en esta empresa: no sale ningún aviso a clientes, tampoco confirmándolo. Lo enciende Julio. Puedes mandarte una prueba.' using errcode = '23514';
    end if;
    if v_cliente_correo is null then raise exception 'El cliente no tiene correo ni en su ficha, ni en GoCardless ni en Bitrix24: ponlo en su ficha y vuelve a intentarlo.' using errcode = '23514'; end if;
    v_para := v_cliente_correo;
    if p_tipo = 'aviso' then
      insert into public.conta_recobro_aviso (account_id, company_id, recibo_id, n, de, para, a_mano, quien_id, quien_nombre, forma_pago, devuelto_cent, recargo_cent)
      values (r.account_id, r.company_id, r.id, v_n, v_de, v_para, coalesce(p_a_mano, false), auth.uid(), v_quien, null,
              nullif(coalesce(r.devuelto_cent, 0) + coalesce(r.arrastrado_cent, 0), 0), coalesce(r.recargo_cent, 0))
      returning id into v_id;
      v_tabla := 'aviso';
    else
      insert into public.conta_recobro_suspension (account_id, company_id, recibo_id, para, a_mano, quien_id, quien_nombre, importe_cent)
      values (r.account_id, r.company_id, r.id, v_para, coalesce(p_a_mano, false), auth.uid(), v_quien, p_importe_cent) returning id into v_id;
      v_tabla := 'suspension';
    end if;
  end if;

  select coalesce(nullif(btrim(f.legal_name), ''), nullif(btrim(p.name), ''), '') into v_cliente
    from public.party p left join public.customer_fiscal f on f.party_id = p.id where p.id = r.party_id;
  select coalesce(nullif(btrim(trade_name), ''), legal_name) into v_emp from public.company where id = r.company_id;
  -- La cuenta para la transferencia: la misma regla que conta_impagados (la de banco activa; la predeterminada si hay varias).
  select count(*) into v_bancos from public.treasury_account where company_id = r.company_id and kind = 'bank' and is_active and iban is not null;
  select iban into v_iban from public.treasury_account where company_id = r.company_id and kind = 'bank' and is_active and iban is not null
    and (v_bancos = 1 or is_default) order by is_default desc limit 1;
  return jsonb_build_object('envio', v_id, 'tabla', v_tabla, 'tipo', p_tipo, 'prueba', coalesce(p_prueba, false), 'para', v_para, 'para_cliente', v_cliente_correo,
    'recibo', r.id, 'n', v_n, 'de', v_de, 'cliente', v_cliente, 'empresa', coalesce(v_emp, ''), 'mes', r.mes, 'importe_cent', p_importe_cent,
    'referencia', v_ref, 'iban', v_iban, 'suspension_dia', a.suspension_dia, 'textos', a.textos,
    'gmail_desde', g.desde, 'gmail_nombre', g.nombre_remitente, 'account_id', r.account_id, 'company_id', r.company_id);
end $function$;

-- El interruptor de antes (una pantalla sin recargar): al tocarlo, la suspensión vuelve a una persona.
select public._respaldar_funcion('public.conta_recobro_avisos_solos(uuid,boolean,text)', '20261229T1430_t8fyjd_suspension_sola');
CREATE OR REPLACE FUNCTION public.conta_recobro_avisos_solos(p_company uuid, p_encendido boolean, p_quien_nombre text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_cuenta uuid; v_quien text := coalesce(p_quien_nombre, public.conta_nombre_actor());
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_of(v_cuenta) then
    raise exception 'Solo un administrador de la cuenta enciende o apaga los avisos automáticos.' using errcode = '42501';
  end if;
  insert into public.conta_recobro_ajuste (company_id, account_id, avisos_solos, avisos_solos_at, avisos_solos_por, cambiado_at, cambiado_por)
  values (p_company, v_cuenta, coalesce(p_encendido, false), now(), v_quien, now(), v_quien)
  on conflict (company_id) do update set avisos_solos = excluded.avisos_solos, avisos_solos_at = now(), avisos_solos_por = v_quien, suspension_sola_desde = null,
                                         cambiado_at = now(), cambiado_por = v_quien;
  return jsonb_build_object('avisos_solos', coalesce(p_encendido, false),
    'frase', case when p_encendido
      then 'Encendido: desde mañana a las 9:00, el 2.º y los siguientes avisos salen solos. El primero y la suspensión los sigue mandando una persona.'
      else 'Apagado: ningún aviso sale solo. Siguen en «Hoy toca» para mandarlos a mano.' end);
end $function$;

-- 7 · El botón: el recobro entero (avisos y suspensión) o solo los avisos -------------------------------------------------------
create or replace function public.conta_recobro_solo(p_company uuid, p_encendido boolean, p_con_suspension boolean default true, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_quien text := coalesce(p_quien_nombre, public.conta_nombre_actor()); v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  a public.conta_recobro_ajuste; v_con boolean := coalesce(p_con_suspension, true);
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_of(v_cuenta) then
    raise exception 'Solo un administrador de la cuenta enciende o apaga el recobro automático.' using errcode = '42501';
  end if;
  select * into a from public.conta_recobro_ajuste where company_id = p_company;
  if p_encendido then
    if not coalesce(a.reclamar_solo, false) then raise exception 'Enciende antes «Enviar los avisos a clientes»: sin él no sale ningún correo.' using errcode = '23514'; end if;
    if v_con and a.suspension_dia is null then raise exception 'Pon antes el día de suspensión en «Los avisos de impagado».' using errcode = '23514'; end if;
    update public.conta_recobro_ajuste set avisos_solos = true, avisos_solos_at = now(), avisos_solos_por = v_quien,
        primer_aviso_desde = coalesce(primer_aviso_desde, v_hoy),
        suspension_sola_desde = case when v_con then coalesce(suspension_sola_desde, v_hoy) end, suspension_sola_at = now(), suspension_sola_por = v_quien,
        cambiado_at = now(), cambiado_por = v_quien
     where company_id = p_company;
    return jsonb_build_object('frase', case when v_con
      then format('Encendido. Desde la próxima mañana a las 9:00 salen solos los avisos y, el día %s, la suspensión.', a.suspension_dia)
      else 'Encendido. Desde la próxima mañana a las 9:00 salen solos los avisos. La suspensión la confirma una persona.' end);
  end if;
  -- Al volver a encender se empieza de nuevo: lo devuelto mientras estuvo apagado lo lleva una persona.
  update public.conta_recobro_ajuste set avisos_solos = false, avisos_solos_at = now(), avisos_solos_por = v_quien, primer_aviso_desde = null,
      suspension_sola_desde = null, suspension_sola_at = now(), suspension_sola_por = v_quien, cambiado_at = now(), cambiado_por = v_quien
   where company_id = p_company;
  return jsonb_build_object('frase', 'Apagado. No sale nada solo: los avisos y la suspensión siguen en «Hoy toca» para mandarlos a mano.');
end $$;
revoke all on function public.conta_recobro_solo(uuid, boolean, boolean, text) from public, anon;
grant execute on function public.conta_recobro_solo(uuid, boolean, boolean, text) to authenticated;

-- 8 · A quién le saldría algo: cada cliente que debe, qué le toca y, si no le sale, por qué. Vale apagado (es un ensayo). --------
create or replace function public.conta_recobro_auto_prevision(p_company uuid, p_dia date default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid; v_dia date := coalesce(p_dia, (now() at time zone 'Europe/Madrid')::date + 1); a public.conta_recobro_ajuste; v_de int; v_l jsonb;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not (public.belongs_to_account(v_cuenta) or auth.role() = 'service_role') then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  select * into a from public.conta_recobro_ajuste where company_id = p_company;
  v_de := greatest(coalesce(a.avisos, 3) - case when a.suspension_dia is not null then 1 else 0 end, 0);
  with rec as (
    select r.id, r.party_id, r.mes, public._conta_recobro_hechos(r.id) hechos
      from public.conta_recibo_control r
     where r.company_id = p_company and r.party_id is not null and r.estado not in ('pagado', 'incobrable', 'anulado') and r.devuelto_el is not null
       and r.mes <= to_char(v_dia, 'YYYY-MM')
  ), una as (
    -- El recibo de su recobro: de los que aún se deben, el que ya tiene avisos o, si ninguno, el último devuelto.
    select distinct on (x.party_id) x.* from rec x
     where exists (select 1 from public._conta_recobro_deuda_viva(p_company, x.party_id))
     order by x.party_id, public._conta_recobro_parada_cuenta(x.id) desc, (x.hechos > 0) desc, x.mes desc
  ), que as (
    select u.*, u.hechos >= v_de and a.suspension_dia is not null as susp from una u
  )
  select coalesce(jsonb_agg(jsonb_build_object('recibo', q.id, 'cliente', q.nombre, 'importe_cent', q.cent, 'mes', q.mes, 'hechos', q.hechos,
      'tipo', case when q.susp then 'suspension' else 'aviso' end, 'n', case when q.susp then coalesce(a.avisos, 3) else public._conta_recobro_aviso_n(q.id, v_dia) end, 'motivo', q.motivo2)
      order by (q.motivo2 is not null), q.nombre), '[]'::jsonb) into v_l
    from (select y.*, coalesce(y.motivo, case when y.susp and count(*) filter (where y.susp and y.motivo is null) over () > 10
                   then format('Ese día tocan %s suspensiones, más de 10: no sale ninguna sola. Las confirma una persona.', count(*) filter (where y.susp and y.motivo is null) over ()) end) motivo2
            from (select z.*, public._conta_recobro_tope(z.id) cent, coalesce(nullif(btrim(f.legal_name), ''), nullif(btrim(p.name), ''), 'Cliente sin nombre') nombre,
                 case when z.susp then public._conta_recobro_auto_suspension_motivo(z.id, v_dia, true) else public._conta_recobro_auto_motivo_de(z.id, v_dia, true) end motivo
            from que z left join public.party p on p.id = z.party_id left join public.customer_fiscal f on f.party_id = z.party_id) y) q;
  return jsonb_build_object('dia', v_dia, 'clientes', v_l);
end $$;
revoke all on function public.conta_recobro_auto_prevision(uuid, date) from public, anon;
grant execute on function public.conta_recobro_auto_prevision(uuid, date) to authenticated, service_role;

select public._respaldar_funcion('public.conta_recobro_auto_estado(uuid)', '20261229T1430_t8fyjd_suspension_sola');
CREATE OR REPLACE FUNCTION public.conta_recobro_auto_estado(p_company uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_cuenta uuid; a public.conta_recobro_ajuste; u public.conta_recobro_auto_pasada;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  select * into a from public.conta_recobro_ajuste where company_id = p_company;
  select * into u from public.conta_recobro_auto_pasada where company_id = p_company order by at desc limit 1;
  return jsonb_build_object('encendido', coalesce(a.avisos_solos, false), 'cambiado_at', a.avisos_solos_at, 'cambiado_por', a.avisos_solos_por, 'primer_aviso_desde', a.primer_aviso_desde,
    'suspension_sola_desde', a.suspension_sola_desde, 'suspension_dia', a.suspension_dia, 'avisos', coalesce(a.avisos, 3), 'cada_dias', coalesce(a.cada_dias, 3), 'repartir', coalesce(a.repartir, false) and a.suspension_dia is not null, 'reclamar_solo', coalesce(a.reclamar_solo, false),
    'ultima', case when u.id is null then null else jsonb_build_object('at', u.at, 'enviados', u.enviados, 'sin_enviar', u.sin_enviar, 'detalle', u.detalle) end);
end $function$;

-- 9 · El parte de la mañana y la víspera de una suspensión, por la campana ------------------------------------------------------
-- A quién: los administradores y las personas de «Cliente suspendido» (Ajustes › Pagos y TPV).
create or replace function public._conta_recobro_auto_partes()
returns int language plpgsql security definer set search_path = public as $$
declare a public.conta_recobro_ajuste; u public.conta_recobro_auto_pasada; w public.conta_recobro_auto_pasada; aj public.conta_recobro_suspension_ajuste;
  v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_emp text; v_txt text; v_av int; v_su int; v_no int; v_lista text; v_vis text; v_vn int; v_de uuid; n int := 0;
begin
  for a in select * from public.conta_recobro_ajuste x where coalesce(x.avisos_solos, false) loop
    begin
      v_txt := null; u := null; w := null; aj := null; v_no := 0; v_av := 0; v_su := 0;
      select coalesce(nullif(btrim(trade_name), ''), legal_name) into v_emp from public.company where id = a.company_id;
      select * into u from public.conta_recobro_auto_pasada p where p.company_id = a.company_id and (p.at at time zone 'Europe/Madrid')::date = v_hoy order by p.at desc limit 1;
      if u.id is not null then
        select * into w from public.conta_recobro_auto_pasada p where p.company_id = a.company_id and p.at < u.at order by p.at desc limit 1;
        select count(*) filter (where (d->>'enviado')::boolean and coalesce(d->>'tipo', 'aviso') = 'aviso'), count(*) filter (where (d->>'enviado')::boolean and d->>'tipo' = 'suspension'),
               count(*) filter (where not (d->>'enviado')::boolean),
               string_agg((d->>'cliente') || ': ' || regexp_replace(d->>'texto', '^No ha salido: ', ''), E'\n') filter (where not (d->>'enviado')::boolean)
          into v_av, v_su, v_no, v_lista from jsonb_array_elements(u.detalle) d;
        -- Lo frenado se dice una vez: si es lo mismo que en la pasada anterior y no ha salido nada, no se repite.
        if v_av + v_su > 0 or v_lista is distinct from (select string_agg((d->>'cliente') || ': ' || regexp_replace(d->>'texto', '^No ha salido: ', ''), E'\n')
                                                          from jsonb_array_elements(w.detalle) d where not (d->>'enviado')::boolean) then
          v_txt := format('Recobro de %s, hoy: %s y %s.', v_emp, case when v_av = 1 then '1 aviso enviado' else v_av || ' avisos enviados' end,
                                                         case when v_su = 1 then '1 cliente suspendido' else v_su || ' clientes suspendidos' end);
          if v_no > 0 then v_txt := v_txt || E'\n' || case when v_no = 1 then '1 no ha salido y espera a una persona:' else v_no || ' no han salido y esperan a una persona:' end || E'\n' || v_lista; end if;
        end if;
      end if;
      -- La víspera: a quién se suspende mañana si nadie lo para.
      select count(*), string_agg(s.cliente, ', ') into v_vn, v_vis from public._conta_recobro_auto_suspensiones(v_hoy + 1) s
       where s.company_id = a.company_id and s.motivo is null and public._conta_recobro_suspension_el(s.recibo_id) = v_hoy + 1;
      if v_vn > 0 then
        v_txt := concat_ws(E'\n', format('Mañana se %s solo por impago en %s: %s. Para pararlo, pon «Pausar» en su recibo (Recibos y cobros).', case when v_vn = 1 then 'suspende' else 'suspenden' end, v_emp, v_vis), v_txt);
      end if;
      if v_txt is null then continue; end if;
      select * into aj from public.conta_recobro_suspension_ajuste where company_id = a.company_id;
      for v_de in select up.user_id from public.user_profiles up where up.account_id = a.account_id and up.active and (up.role = 'admin' or up.user_id = any (coalesce(aj.personas, '{}'))) loop
        perform public._conta_crm_avisar(a.account_id, v_de, v_txt, null, null, null);
        n := n + 1;
      end loop;
    exception when others then
      raise warning 'SUS5 · el parte del recobro de % no ha salido: %', a.company_id, sqlerrm;
    end;
  end loop;
  return n;
end $$;
revoke all on function public._conta_recobro_auto_partes() from public, anon, authenticated;
grant execute on function public._conta_recobro_auto_partes() to service_role;
