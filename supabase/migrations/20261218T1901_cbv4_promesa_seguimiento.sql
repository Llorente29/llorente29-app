-- supabase/migrations/20261218T1901_cbv4_promesa_seguimiento.sql
-- cambia: public.conta_crm_cobranza_dia · prueba: supabase/staging/sql/20261218_cbv4_promesa_seguimiento_prueba.sql
--
-- CBV4 · Cobranza viva, entrega 4 (3 de 3): el SEGUIMIENTO de las promesas de pago. Va DESPUÉS de la 1900 (y de la 1830).
--   · AÑADE _conta_crm_cobranza_importe_texto(céntimos): «1.234,56 €», como lo pinta el front (euros).
--   · AÑADE _conta_crm_cobranza_pagos(cuenta, cliente, desde, hasta, hoy): SOLO LEE conta_impagados (la misma lectura y la misma
--     vara que «Te deben» de Recibos y cobros, cuenta A) y da dos cifras de un cliente: lo COBRADO (cuotas devueltas pagadas con
--     certeza, atadas a su cuota, con su día de pago entre «desde» y «hasta») y lo que DEBE (las que siguen sin pago). La misma
--     regla que cobradoDe/debeDe en src/modules/conta/crm/cobranza/modelo.ts (regla 31: el front y la base dicen lo mismo).
--   · AÑADE conta_crm_cobranza_promesas_dia(hoy): al día siguiente de la fecha de una promesa (Madrid), si no está cumplida
--     (cobrado, hasta fecha + 2 días, el importe prometido o, vacío, todo lo que debía), crea UNA tarea al responsable:
--     «Promesa incumplida: <cliente> prometió X € para el dd/mm», colgada de la tarea de cobranza y con el cliente (party_id).
--     Idempotente: la promesa queda marcada (tarea_incumplida_id). Solo en cuentas con la cobranza encendida
--     (conta_crm_cobranza_ajuste.encendida); apagada, no crea nada. «hoy» se puede dar para probar sin depender del reloj.
--     Solo mira las promesas de los últimos 14 días y la última de cada cliente y tarea (una renegociada no avisa).
--   · CAMBIA conta_crm_cobranza_dia (misma firma, CREATE OR REPLACE): antes de lo del fin de mes, llama a promesas_dia. El
--     pg_cron de siempre (conta-crm-cobranza, cada día) no cambia. La de antes se guarda (_respaldar_funcion).
-- No envía nada a ningún cliente. Ni cobros, ni facturación, ni recobro: solo se LEEN. Fechas en Europe/Madrid (regla 4).
-- Vuelta atrás: supabase/vuelta-atras/20261218T1901_cbv4_promesa_seguimiento.down.sql
set local lock_timeout = '20s';

select public._respaldar_funcion('public.conta_crm_cobranza_dia()', '20261218T1901_cbv4_promesa_seguimiento');

create or replace function public._conta_crm_cobranza_importe_texto(p_cent bigint) returns text
language sql immutable set search_path = public as $$
  select replace(replace(replace(to_char(p_cent / 100.0, 'FM999,999,999,990.00'), ',', '#'), '.', ','), '#', '.') || ' €'
$$;

create or replace function public._conta_crm_cobranza_pagos(p_cuenta uuid, p_party uuid, p_desde date, p_hasta date, p_hoy date)
returns table (cobrado_cent bigint, debe_cent bigint)
language plpgsql security definer set search_path = public as $$
declare
  v_emp uuid; v_imp jsonb; q jsonb; v_vistas text[] := '{}'; v_cob bigint := 0; v_deb bigint := 0;
  v_antes text := current_setting('request.jwt.claims', true);
begin
  -- conta_impagados pide ser de la cuenta o service_role: desde pg_cron no hay sesión. Solo dentro de esta transacción.
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  for v_emp in
    select distinct e.company_id from (
      select r.company_id from public.conta_recibo_control r where r.party_id = p_party
      union select d.company_id from public.conta_deuda_anterior d where d.party_id = p_party) e
    join public.company c on c.id = e.company_id and c.account_id = p_cuenta
  loop
    v_imp := public.conta_impagados(v_emp, p_hoy);
    for q in select x from jsonb_array_elements(coalesce(v_imp -> 'cuotas', '[]')) x
              where (x ->> 'party_id')::uuid = p_party and coalesce(x ->> 'mes', '') >= '2026-11'
                and coalesce(x ->> 'estado_gc', '') in ('deuda_anterior', 'failed', 'charged_back', 'late_failure_settled',
                                                         'chargeback_settled', 'customer_approval_denied')
    loop
      if (q ->> 'gc_id') = any (v_vistas) then continue; end if;
      v_vistas := v_vistas || (q ->> 'gc_id');
      if nullif(q ->> 'pagado_por', '') is null then
        v_deb := v_deb + coalesce((q ->> 'cent')::bigint, 0);
      elsif nullif(q ->> 'pagado_el', '') is not null and (q ->> 'pagado_el')::date between p_desde and p_hasta then
        v_cob := v_cob + coalesce((q ->> 'cent')::bigint, 0);
      end if;
    end loop;
  end loop;
  perform set_config('request.jwt.claims', coalesce(v_antes, ''), true);
  cobrado_cent := v_cob; debe_cent := v_deb;
  return next;
end $$;

create or replace function public.conta_crm_cobranza_promesas_dia(p_hoy date default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_hoy date := coalesce(p_hoy, (now() at time zone 'Europe/Madrid')::date);
  a record; g record; v_cob bigint; v_deb bigint; v_obj bigint; v_nombre text; v_tarea uuid;
  v_revisadas integer := 0; v_creadas integer := 0; v_tareas jsonb := '[]';
begin
  for a in select x.account_id from public.conta_crm_cobranza_ajuste x where x.encendida loop
    for g in
      select ge.id, ge.account_id, ge.tarea_id, ge.party_id, ge.fecha_promesa, ge.importe_prometido_cent, ge.creado_at,
             coalesce(t.responsable_id, m.responsable_id) as responsable_id
        from public.conta_crm_cobranza_gestion ge
        join public.conta_crm_cobranza_mes m on m.tarea_id = ge.tarea_id and m.account_id = ge.account_id
        left join public.conta_crm_tarea t on t.id = ge.tarea_id and t.account_id = ge.account_id
       where ge.account_id = a.account_id and ge.tipo = 'promesa' and ge.tarea_incumplida_id is null
         and ge.fecha_promesa + 1 <= v_hoy and ge.fecha_promesa + 14 >= v_hoy
         and not exists (select 1 from public.conta_crm_cobranza_gestion h
                          where h.tarea_id = ge.tarea_id and h.party_id = ge.party_id and h.tipo = 'promesa'
                            and (h.creado_at, h.id) > (ge.creado_at, ge.id))
       order by ge.creado_at, ge.id
    loop
      begin
        v_revisadas := v_revisadas + 1;
        select p.cobrado_cent, p.debe_cent into v_cob, v_deb
          from public._conta_crm_cobranza_pagos(g.account_id, g.party_id, (g.creado_at at time zone 'Europe/Madrid')::date,
                                                g.fecha_promesa + 2, v_hoy) p;
        v_obj := coalesce(g.importe_prometido_cent, v_deb + v_cob);
        if v_cob >= v_obj then continue; end if;
        select coalesce(nullif(btrim(p.name), ''), 'Cliente sin nombre') into v_nombre
          from public.party p where p.id = g.party_id and p.account_id = g.account_id;
        v_tarea := public.conta_crm_tarea_crear(g.account_id, jsonb_build_object(
          'titulo', 'Promesa incumplida: ' || left(coalesce(v_nombre, 'Cliente sin nombre'), 120) || ' prometió '
                    || public._conta_crm_cobranza_importe_texto(v_obj) || ' para el ' || to_char(g.fecha_promesa, 'DD/MM'),
          'detalle', 'Cobrado hasta el ' || to_char(g.fecha_promesa + 2, 'DD/MM') || ': ' || public._conta_crm_cobranza_importe_texto(v_cob)
                     || '. Falta ' || public._conta_crm_cobranza_importe_texto(v_obj - v_cob) || '.',
          'responsable_id', g.responsable_id, 'padre_id', g.tarea_id, 'etiquetas', jsonb_build_array('cobranza'),
          'vence_at', ((v_hoy + time '18:00') at time zone 'Europe/Madrid')));
        update public.conta_crm_tarea set party_id = g.party_id where id = v_tarea and account_id = g.account_id;
        update public.conta_crm_cobranza_gestion set tarea_incumplida_id = v_tarea where id = g.id;
        v_creadas := v_creadas + 1;
        v_tareas := v_tareas || jsonb_build_object('gestion_id', g.id, 'tarea_id', v_tarea, 'cliente', v_nombre, 'falta_cent', v_obj - v_cob);
      exception when others then
        raise warning 'CBV4 promesa % de la cuenta %: %', g.id, g.account_id, sqlerrm;
      end;
    end loop;
  end loop;
  return jsonb_build_object('hoy', v_hoy, 'revisadas', v_revisadas, 'creadas', v_creadas, 'tareas', v_tareas);
end $$;

create or replace function public.conta_crm_cobranza_dia() returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_hoy date := (now() at time zone 'Europe/Madrid')::date; a record; v_salida jsonb := '[]'; v_promesas jsonb := null;
begin
  -- CBV4 · Cada día, antes que lo del mes: las promesas vencidas sin cobrar avisan al responsable.
  begin
    v_promesas := public.conta_crm_cobranza_promesas_dia(v_hoy);
  exception when others then
    raise warning 'CBV4 promesas: %', sqlerrm;
  end;
  if v_hoy <> public._conta_crm_cobranza_ultimo_habil(v_hoy) then
    return jsonb_build_object('hoy', v_hoy, 'toca', false, 'promesas', v_promesas);
  end if;
  for a in select account_id from public.conta_crm_cobranza_ajuste where encendida loop
    begin
      v_salida := v_salida || jsonb_build_object('cuenta', a.account_id,
                                                 'generado', public.conta_crm_cobranza_generar(a.account_id, to_char(v_hoy, 'YYYY-MM')));
    exception when others then
      raise warning 'CBV1 cobranza de la cuenta %: %', a.account_id, sqlerrm;
    end;
  end loop;
  return jsonb_build_object('hoy', v_hoy, 'toca', true, 'cuentas', v_salida, 'promesas', v_promesas);
end $$;

revoke all on function public._conta_crm_cobranza_importe_texto(bigint) from public, anon, authenticated;
revoke all on function public._conta_crm_cobranza_pagos(uuid, uuid, date, date, date) from public, anon, authenticated;
revoke all on function public.conta_crm_cobranza_promesas_dia(date) from public, anon, authenticated;
grant execute on function public.conta_crm_cobranza_promesas_dia(date) to service_role;
revoke all on function public.conta_crm_cobranza_dia() from public, anon, authenticated;
grant execute on function public.conta_crm_cobranza_dia() to service_role;
