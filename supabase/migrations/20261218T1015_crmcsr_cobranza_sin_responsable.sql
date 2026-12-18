-- supabase/migrations/20261218T1015_crmcsr_cobranza_sin_responsable.sql
-- cambia: public.conta_crm_cobranza_generar · prueba: supabase/staging/sql/20261218_crmcsr_cobranza_sin_responsable_prueba.sql
-- cambia: public.conta_crm_cobranza_lista · prueba: supabase/staging/sql/20261218_crmcsr_cobranza_sin_responsable_prueba.sql
-- cambia: public.conta_crm_cobranza_mes · prueba: supabase/staging/sql/20261218_crmcsr_cobranza_sin_responsable_prueba.sql
--
-- CRMCSR · Cobranza viva: los clientes que deben y NO tienen responsable ya no se quedan fuera sin avisar (regla 7).
-- Julio pulsó «Generar ahora la de este mes» con 7 recibos devueltos y salió «Creadas 0 tareas»: la 0030 solo crea una
-- tarea por responsable de cartera, y quien debe y no tiene responsable no está en ninguna cartera.
--   · AÑADE la columna conta_crm_cobranza_mes.sin_responsable (false de serie) y tres funciones internas nuevas
--     (_conta_crm_cobranza_admin, _conta_crm_cobranza_sin_resp_candidatos, _conta_crm_cobranza_sin_resp_deudores).
--   · CAMBIA conta_crm_cobranza_generar y conta_crm_cobranza_lista (mismos parámetros: CREATE OR REPLACE, sin
--     sobrecarga, regla 2; el front las sigue leyendo igual y solo ve claves nuevas). Las de antes se guardan
--     (_respaldar_funcion) y la vuelta atrás las restaura byte a byte.
--   · La tarea «Cobranza fin de mes · Sin responsable» es UNA por (cuenta, mes). Va a quien pulsa «Generar ahora» y, en el
--     cron, al primer administrador activo del CRM de la cuenta. Su fila en conta_crm_cobranza_mes lleva
--     responsable_id = 00000000-0000-0000-0000-000000000000 y sin_responsable = true: así la idempotencia la da el
--     mismo índice único de siempre (cuenta, responsable, mes), sin tocarlo.
--   · Los clientes con deuda salen de conta_impagados (la misma vara que la lista) y no están en la cartera de nadie.
-- No cambia ninguna fila al aplicarse. Cobros y facturación (cuenta A): solo lectura. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261218T1015_crmcsr_cobranza_sin_responsable.down.sql
set local lock_timeout = '20s';

select public._respaldar_funcion('public.conta_crm_cobranza_generar(uuid,text)', '20261218T1015_crmcsr_cobranza_sin_responsable');
select public._respaldar_funcion('public.conta_crm_cobranza_lista(uuid)', '20261218T1015_crmcsr_cobranza_sin_responsable');

alter table public.conta_crm_cobranza_mes add column if not exists sin_responsable boolean not null default false;
comment on column public.conta_crm_cobranza_mes.sin_responsable is
  'CRMCSR · true: la tarea de los clientes que deben y no tienen responsable (responsable_id = 00000000-0000-0000-0000-000000000000). Una por (cuenta, mes).';

-- ── Quién recibe la tarea cuando nadie pulsa (el cron): el primer administrador activo del CRM de la cuenta ──────────
create or replace function public._conta_crm_cobranza_admin(p_cuenta uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select pr.user_id
    from public.user_profiles pr
    left join public.conta_crm_rol r on r.account_id = pr.account_id and r.user_id = pr.user_id
   where pr.account_id = p_cuenta and pr.active is true and pr.suspended_at is null
     and coalesce(r.rol, case when pr.role = 'admin' then 'administrador' end) = 'administrador'
   order by pr.user_id
   limit 1
$$;

-- ── Los clientes de la cuenta que salen en recibos o deuda anterior y no están en la cartera de nadie ────────────────
create or replace function public._conta_crm_cobranza_sin_resp_candidatos(p_cuenta uuid) returns uuid[]
language sql stable security definer set search_path = public as $$
  with con_responsable as (
    select distinct cc.p from public._conta_crm_cobranza_responsables(p_cuenta) rr
      cross join lateral public.conta_crm_cartera_de(p_cuenta, rr.user_id) cc(p)),
  conocidos as (
    select r.party_id from public.conta_recibo_control r join public.company c on c.id = r.company_id and c.account_id = p_cuenta
     where r.party_id is not null
    union
    select d.party_id from public.conta_deuda_anterior d join public.company c on c.id = d.company_id and c.account_id = p_cuenta
     where d.party_id is not null)
  select coalesce(array_agg(k.party_id), '{}')
    from conocidos k join public.party pa on pa.id = k.party_id and pa.account_id = p_cuenta
   where not exists (select 1 from con_responsable w where w.p = k.party_id)
$$;

-- De esos, los que DEBEN según conta_impagados (la vara de la lista). conta_impagados pide ser de la cuenta o el servicio:
-- en el cron (sin usuario) se hace pasar por el servicio solo mientras pregunta, y se deja como estaba.
create or replace function public._conta_crm_cobranza_sin_resp_deudores(p_cuenta uuid) returns uuid[]
language plpgsql volatile security definer set search_path = public as $$
declare
  v_cand uuid[] := public._conta_crm_cobranza_sin_resp_candidatos(p_cuenta);
  v_antes text := current_setting('request.jwt.claims', true);
  v_emp record; v_imp jsonb; v_out uuid[] := '{}';
begin
  if auth.uid() is null then
    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  end if;
  for v_emp in
    select distinct e.company_id from (
      select r.company_id from public.conta_recibo_control r where r.party_id = any (v_cand)
      union select d.company_id from public.conta_deuda_anterior d where d.party_id = any (v_cand)) e
    join public.company c on c.id = e.company_id and c.account_id = p_cuenta
  loop
    v_imp := public.conta_impagados(v_emp.company_id, null);
    v_out := v_out || coalesce((select array_agg(distinct (q->>'party_id')::uuid)
                                  from jsonb_array_elements(v_imp->'cuotas') q
                                 where (q->>'party_id')::uuid = any (v_cand)), '{}');
  end loop;
  perform set_config('request.jwt.claims', coalesce(v_antes, ''), true);
  return coalesce((select array_agg(distinct x) from unnest(v_out) x), '{}');
end $$;

-- ── Generar las tareas de un mes (mismos parámetros que la 0030) ─────────────────────────────────────────────────────
create or replace function public.conta_crm_cobranza_generar(p_cuenta uuid, p_mes text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_mes text := coalesce(nullif(btrim(p_mes), ''), to_char(now() at time zone 'Europe/Madrid', 'YYYY-MM'));
  v_plantilla uuid; v_dias integer; r record; v_n integer; v_tarea uuid;
  v_creadas integer := 0; v_ya integer := 0; v_sin integer := 0; v_resp integer := 0; v_quienes jsonb := '[]';
  c_nadie constant uuid := '00000000-0000-0000-0000-000000000000';
  v_deudores uuid[]; v_quien uuid; v_sr_creada boolean := false; v_sr_tarea uuid;
begin
  if auth.uid() is not null and not public._conta_crm_admin_de(p_cuenta) then
    raise exception 'Solo quien cambia los ajustes del CRM genera la cobranza.' using errcode = '42501';
  end if;
  if v_mes !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then
    raise exception 'El mes va como AAAA-MM.' using errcode = '22023';
  end if;
  v_plantilla := public._conta_crm_cobranza_plantilla(p_cuenta);
  select coalesce(a.dias_vence, 10) into v_dias from public.conta_crm_cobranza_ajuste a where a.account_id = p_cuenta;
  v_dias := coalesce(v_dias, 10);
  for r in select * from public._conta_crm_cobranza_responsables(p_cuenta) order by 2 loop
    v_resp := v_resp + 1;
    if exists (select 1 from public.conta_crm_cobranza_mes m where m.account_id = p_cuenta and m.responsable_id = r.user_id and m.mes = v_mes) then
      v_ya := v_ya + 1;
      continue;
    end if;
    select count(*) into v_n from public.conta_crm_cartera_de(p_cuenta, r.user_id) c(party_id)
     where public._conta_crm_cobranza_con_deuda(p_cuenta, c.party_id);
    if v_n = 0 then
      v_sin := v_sin + 1;
      continue;
    end if;
    v_tarea := public.conta_crm_tarea_desde_plantilla(v_plantilla, jsonb_build_object(
      'titulo', 'Cobranza fin de mes · Cartera de ' || r.nombre,
      'responsable_id', r.user_id,
      'vence_at', ((now() at time zone 'Europe/Madrid')::date + v_dias + time '18:00') at time zone 'Europe/Madrid'));
    insert into public.conta_crm_cobranza_mes (account_id, responsable_id, mes, tarea_id, clientes)
    values (p_cuenta, r.user_id, v_mes, v_tarea, v_n)
    on conflict (account_id, responsable_id, mes) do nothing;
    v_creadas := v_creadas + 1;
    v_quienes := v_quienes || jsonb_build_object('nombre', r.nombre, 'clientes', v_n, 'tarea_id', v_tarea);
  end loop;

  -- CRMCSR · Los que deben y no tienen responsable: una tarea «Sin responsable» por (cuenta, mes).
  v_deudores := public._conta_crm_cobranza_sin_resp_deudores(p_cuenta);
  v_n := coalesce(array_length(v_deudores, 1), 0);
  if v_n > 0 then
    select m.tarea_id into v_sr_tarea from public.conta_crm_cobranza_mes m
     where m.account_id = p_cuenta and m.responsable_id = c_nadie and m.mes = v_mes;
    if v_sr_tarea is not null then
      v_ya := v_ya + 1;
      update public.conta_crm_cobranza_mes set clientes = v_n where account_id = p_cuenta and responsable_id = c_nadie and mes = v_mes;
    else
      v_quien := coalesce(auth.uid(), public._conta_crm_cobranza_admin(p_cuenta));
      if v_quien is null then
        raise exception 'No hay a quién darle la tarea de los clientes sin responsable: la cuenta no tiene administrador del CRM activo.' using errcode = '22023';
      end if;
      v_sr_tarea := public.conta_crm_tarea_desde_plantilla(v_plantilla, jsonb_build_object(
        'titulo', 'Cobranza fin de mes · Sin responsable',
        'responsable_id', v_quien,
        'vence_at', ((now() at time zone 'Europe/Madrid')::date + v_dias + time '18:00') at time zone 'Europe/Madrid'));
      insert into public.conta_crm_cobranza_mes (account_id, responsable_id, mes, tarea_id, clientes, sin_responsable)
      values (p_cuenta, c_nadie, v_mes, v_sr_tarea, v_n, true)
      on conflict (account_id, responsable_id, mes) do nothing;
      v_creadas := v_creadas + 1;
      v_sr_creada := true;
      v_quienes := v_quienes || jsonb_build_object('nombre', 'Sin responsable', 'clientes', v_n, 'tarea_id', v_sr_tarea);
    end if;
  end if;
  return jsonb_build_object('mes', v_mes, 'responsables', v_resp, 'creadas', v_creadas, 'ya_estaban', v_ya,
                            'sin_deuda', v_sin, 'tareas', v_quienes,
                            'sin_responsable', jsonb_build_object('clientes', v_n, 'tarea_id', v_sr_tarea, 'creada', v_sr_creada));
end $$;

-- ── La lista viva de una tarea (SOLO LEE) ────────────────────────────────────────────────────────────────────────────
create or replace function public.conta_crm_cobranza_lista(p_tarea uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  m public.conta_crm_cobranza_mes; v_cartera uuid[]; v_emp record; v_imp jsonb; v_empresas jsonb := '[]';
  v_partes uuid[] := '{}'; v_clientes jsonb;
begin
  select * into m from public.conta_crm_cobranza_mes where tarea_id = p_tarea;
  if m.id is null then
    raise exception 'Esa tarea no es de cobranza.' using errcode = 'P0002';
  end if;
  if not (m.account_id = any (public.current_user_account_ids()::uuid[])) or not public._conta_crm_tarea_permiso(p_tarea, false) then
    raise exception 'No puedes ver esta tarea.' using errcode = '42501';
  end if;
  if m.sin_responsable then
    v_cartera := public._conta_crm_cobranza_sin_resp_candidatos(m.account_id);
  else
    v_cartera := array(select c from public.conta_crm_cartera_de(m.account_id, m.responsable_id) c);
  end if;
  -- Las empresas que cobran en la cuenta: las que tienen recibos o deuda anterior apuntada.
  for v_emp in
    select distinct e.company_id from (
      select r.company_id from public.conta_recibo_control r where r.party_id = any (v_cartera)
      union select d.company_id from public.conta_deuda_anterior d where d.party_id = any (v_cartera)) e
    join public.company c on c.id = e.company_id and c.account_id = m.account_id
  loop
    v_imp := public.conta_impagados(v_emp.company_id, null);
    v_empresas := v_empresas || jsonb_build_object(
      'company_id', v_emp.company_id, 'empresa', v_imp->'empresa', 'hoy', v_imp->'hoy', 'desde', v_imp->'desde',
      'cuotas', coalesce((select jsonb_agg(q) from jsonb_array_elements(v_imp->'cuotas') q
                           where (q->>'party_id')::uuid = any (v_cartera)), '[]'),
      'cobros_sin_cuota', coalesce((select jsonb_agg(s) from jsonb_array_elements(coalesce(v_imp->'cobros_sin_cuota', '[]')) s
                                     where (s->>'party_id')::uuid = any (v_cartera)), '[]'));
  end loop;
  select coalesce(array_agg(distinct (q->>'party_id')::uuid), '{}') into v_partes
    from jsonb_array_elements(v_empresas) e, jsonb_array_elements(e->'cuotas') q;
  select coalesce(jsonb_agg(jsonb_build_object(
           'party_id', p.id,
           'nombre', coalesce(nullif(btrim(p.name), ''), 'Cliente sin nombre'),
           'aviso', (select jsonb_build_object('n', a.n, 'de', a.de, 'at', a.creado_at)
                       from public.conta_recobro_aviso a join public.conta_recibo_control rc on rc.id = a.recibo_id
                      where rc.party_id = p.id and a.account_id = m.account_id and a.estado = 'enviado'
                      order by a.creado_at desc limit 1),
           'suspendido_desde', (select s.desde_at from public.conta_cliente_suspension s
                                 where s.party_id = p.id and s.account_id = m.account_id and s.levantada_at is null
                                 order by s.desde_at desc limit 1),
           'gestion', (select jsonb_build_object('tipo', n.tipo, 'texto', left(n.texto, 160), 'at', n.creado_at)
                         from public.conta_crm_cliente_nota n
                        where n.party_id = p.id and n.account_id = m.account_id and n.borrado_at is null and n.tipo in ('nota', 'llamada')
                        order by n.creado_at desc limit 1)) order by p.name), '[]')
    into v_clientes
    from public.party p where p.id = any (v_partes) and p.account_id = m.account_id;
  return jsonb_build_object(
    'tarea_id', p_tarea, 'mes', m.mes, 'responsable_id', m.responsable_id, 'sin_responsable', m.sin_responsable,
    'responsable', case when m.sin_responsable then 'Sin responsable'
                        else (select coalesce(nullif(btrim(pr.display_name), ''), 'Sin nombre') from public.user_profiles pr
                               where pr.user_id = m.responsable_id and pr.account_id = m.account_id limit 1) end,
    'abierta_el', (m.creado_at at time zone 'Europe/Madrid')::date,
    'hoy', (now() at time zone 'Europe/Madrid')::date,
    'cartera', case when m.sin_responsable then coalesce(array_length(v_partes, 1), 0) else coalesce(array_length(v_cartera, 1), 0) end,
    'empresas', v_empresas, 'clientes', v_clientes);
end $$;

revoke all on function public._conta_crm_cobranza_admin(uuid) from public, anon, authenticated;
revoke all on function public._conta_crm_cobranza_sin_resp_candidatos(uuid) from public, anon, authenticated;
revoke all on function public._conta_crm_cobranza_sin_resp_deudores(uuid) from public, anon, authenticated;
revoke all on function public.conta_crm_cobranza_generar(uuid, text) from public, anon;
grant execute on function public.conta_crm_cobranza_generar(uuid, text) to authenticated, service_role;
revoke all on function public.conta_crm_cobranza_lista(uuid) from public, anon;
grant execute on function public.conta_crm_cobranza_lista(uuid) to authenticated;
