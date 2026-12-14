-- cambia: public._conta_crm_cola_gente · prueba: supabase/staging/sql/20261214_crm19_horarios_prueba.sql
-- cambia: public._conta_crm_cola_repartir · prueba: supabase/staging/sql/20261214_crm19_horarios_prueba.sql
-- cambia: public._conta_crm_avisar · prueba: supabase/staging/sql/20261214_crm19_horarios_prueba.sql
-- cambia: public._conta_crm_mi_gente · prueba: supabase/staging/sql/20261214_crm19_horarios_prueba.sql
--
-- supabase/migrations/20261214T1236_crm19_ausencias_reparto.sql
--
-- CRM19 · Módulo 2 del mapa del CRM (Organización), PR 5: Horarios y ausencias, la parte que CAMBIA EN CALIENTE. La
-- 1235 (que solo añade) va antes y lo explica entero. Cuatro funciones que existen, con la misma firma, guardadas antes
-- con _respaldar_funcion:
--   · _conta_crm_cola_gente: la pausa se pone sola. Quien está ausente («De vacaciones hasta el 20/12»), con el
--     despacho cerrado o fuera de su horario no recibe nada de la cola, y la pantalla dice por qué. La pausa a mano
--     sigue igual. Mismas columnas.
--   · _conta_crm_cola_repartir: si nadie de la cola está en horario (de noche, en fin de semana), en vez de cargarlo
--     todo al encargado, se reparte igual entre quien solo está fuera de horario (lo verá al empezar); los ausentes,
--     nunca. Si el encargado está ausente, va a su suplente.
--   · _conta_crm_avisar: el aviso a quien está ausente con suplente le llega también al suplente («Cubres a Ana: …»).
--     Así lo urgente suyo (un cliente que espera, una tarea que le pasan) no espera a la vuelta.
--   · _conta_crm_mi_gente: además de su departamento, la gente que cubro hoy. Así el suplente ve (y puede atender) las
--     fichas, tareas y conversaciones de quien cubre, solo mientras dura la ausencia.
-- En producción, el 14/12: 0 horarios y 0 ausencias (las tablas nacen en la 1235) → hoy nadie cambia de reparto, de
-- avisos ni de lo que ve. No cambia ninguna fila. Nada en el camino del pedido. El real lo lanza Julio.
--
-- Vuelta atrás: supabase/vuelta-atras/20261214T1236_crm19_ausencias_reparto.down.sql.

select public._respaldar_funcion('public._conta_crm_cola_gente(uuid)', '20261214T1236_crm19_ausencias_reparto');
select public._respaldar_funcion('public._conta_crm_cola_repartir(uuid,boolean)', '20261214T1236_crm19_ausencias_reparto');
select public._respaldar_funcion('public._conta_crm_avisar(uuid,uuid,text,text,uuid,uuid)', '20261214T1236_crm19_ausencias_reparto');
select public._respaldar_funcion('public._conta_crm_mi_gente(text)', '20261214T1236_crm19_ausencias_reparto');

-- ── 1 · La gente de una cola: la pausa se pone sola ──────────────────────────────────────────────────────────────
-- por_que_no, en este orden: Solo mira · Sin acceso a Sumied · En pausa (a mano) · la ausencia o el despacho cerrado
-- («De vacaciones hasta el 20/12») · Al límite · Fuera de horario. Así «Fuera de horario» quiere decir que solo falta
-- que empiece su horario (lo usa el reparto de noche).
create or replace function public._conta_crm_cola_gente(p_cola uuid)
returns table (user_id uuid, puede text, activo boolean, pausa_at timestamptz, carga int, recibe boolean, por_que_no text)
language sql stable security definer set search_path = public as $$
  select x.user_id, x.puede, x.activo, x.pausa_at, x.carga,
         x.puede = 'escribir' and x.activo and x.pausa_at is null and x.fuera is null and (x.limite is null or x.carga < x.limite),
         case when x.puede <> 'escribir' then 'Solo mira'
              when not x.activo then 'Sin acceso a Sumied'
              when x.pausa_at is not null then 'En pausa'
              when x.fuera ->> 'motivo' in ('ausencia', 'cerrado') then x.fuera ->> 'texto'
              when x.limite is not null and x.carga >= x.limite then 'Al límite'
              when x.fuera is not null then 'Fuera de horario' end
    from (select cp.user_id, cp.puede, coalesce(up.active, false) activo, cp.pausa_at, c.limite,
                 public._conta_crm_cola_carga(c.account_id, cp.user_id) carga,
                 public._conta_crm_fuera(c.account_id, cp.user_id) fuera
            from public.conta_crm_canal_cola c
            join public.conta_crm_canal_cola_persona cp on cp.cola_id = c.id
            left join public.user_profiles up on up.account_id = c.account_id and up.user_id = cp.user_id
           where c.id = p_cola) x
$$;

-- ── 2 · El reparto: de noche, entre quien solo está fuera de horario; el encargado ausente, a su suplente ─────────
create or replace function public._conta_crm_cola_repartir(p_cola uuid, p_mover boolean default true)
returns table (persona uuid, motivo text)
language plpgsql security definer set search_path = public as $$
declare c record; v uuid; v_motivo text; v_luego boolean := false; v_sup uuid;
begin
  if p_mover then select * into c from public.conta_crm_canal_cola where id = p_cola for update;
  else select * into c from public.conta_crm_canal_cola where id = p_cola; end if;
  if c.id is null then return query select null::uuid, 'La cola ya no existe'::text; return; end if;
  if c.reparto = 'libre' then
    return query select null::uuid, ('Cola ' || c.nombre || ': la coge quien llegue primero')::text; return;
  end if;
  -- Primero quien puede recibir ahora; si nadie, quien solo está fuera de horario (lo verá al empezar).
  for i in 1..2 loop
    if c.reparto = 'menos_carga' then
      select g.user_id into v from public._conta_crm_cola_gente(c.id) g
       where case when i = 1 then g.recibe else g.por_que_no = 'Fuera de horario' end order by g.carga, g.user_id limit 1;
    else
      select g.user_id into v from public._conta_crm_cola_gente(c.id) g
       where case when i = 1 then g.recibe else g.por_que_no = 'Fuera de horario' end
       order by (c.ultimo_asignado is not null and g.user_id > c.ultimo_asignado) desc, g.user_id limit 1;
    end if;
    exit when v is not null;
    v_luego := true;
  end loop;
  v_motivo := 'Cola ' || c.nombre || case c.reparto when 'menos_carga' then ' → a quien menos lleva' else ' → por turnos' end
    || case when v_luego and v is not null then ' (nadie en horario: lo verá al empezar)' else '' end;
  if v is not null then
    if p_mover then update public.conta_crm_canal_cola set ultimo_asignado = v where id = c.id; end if;
  elsif c.encargado is not null and exists (select 1 from public.user_profiles up where up.account_id = c.account_id and up.user_id = c.encargado and up.active) then
    v_sup := public._conta_crm_suplente_de(c.account_id, c.encargado);
    if v_sup is not null then
      v := v_sup;
      v_motivo := 'Cola ' || c.nombre || ': nadie puede recibir y quien la encarga está fuera → a su suplente';
    else
      v := c.encargado;
      v_motivo := 'Cola ' || c.nombre || ': nadie puede recibir (en pausa, fuera o al límite) → a quien la encarga';
    end if;
  else
    v_motivo := 'Cola ' || c.nombre || ': nadie puede recibir y no tiene encargado → queda en la cola sin dueño';
  end if;
  return query select v, v_motivo;
end $$;

-- ── 3 · Los avisos: a quien está ausente, también a su suplente ──────────────────────────────────────────────────
create or replace function public._conta_crm_avisar(p_cuenta uuid, p_user uuid, p_texto text, p_objeto text, p_objeto_id uuid,
                                                    p_registro uuid default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_sup uuid;
begin
  if p_user is null or p_user is not distinct from auth.uid() then return; end if;
  insert into public.conta_crm_aviso (account_id, user_id, registro_id, texto, objeto, objeto_id)
  values (p_cuenta, p_user, p_registro, left(p_texto, 1000), p_objeto, p_objeto_id);
  -- CRM19 · Si está ausente y tiene suplente, el suplente también se entera (si falla, el aviso de la persona queda).
  begin
    v_sup := public._conta_crm_suplente_de(p_cuenta, p_user);
    if v_sup is not null and v_sup is distinct from auth.uid() then
      insert into public.conta_crm_aviso (account_id, user_id, registro_id, texto, objeto, objeto_id)
      values (p_cuenta, v_sup, p_registro, left('Cubres a ' || public._conta_crm_canal_firma_de(p_cuenta, p_user) || ': ' || p_texto, 1000), p_objeto, p_objeto_id);
    end if;
  exception when others then null;
  end;
end $$;

-- ── 4 · Lo que ve el suplente: la gente que cubre hoy ────────────────────────────────────────────────────────────
create or replace function public._conta_crm_mi_gente(p_objeto text) returns uuid[]
language sql stable security definer set search_path = public as $$
  select case
    when auth.uid() is null then '{}'::uuid[]
    when coalesce(public._conta_crm_mis_permisos() ->> p_objeto, '') <> 'departamento' then public._conta_crm_cubro()
    else public._conta_crm_gente_de(public._cuenta_activa(), auth.uid()) || public._conta_crm_cubro() end
$$;

revoke all on function public._conta_crm_cola_gente(uuid), public._conta_crm_cola_repartir(uuid, boolean) from public, anon, authenticated;
grant execute on function public._conta_crm_cola_gente(uuid), public._conta_crm_cola_repartir(uuid, boolean) to service_role;
revoke all on function public._conta_crm_avisar(uuid, uuid, text, text, uuid, uuid) from public, anon, authenticated;
revoke all on function public._conta_crm_mi_gente(text) from public, anon;
grant execute on function public._conta_crm_mi_gente(text) to authenticated, service_role;
