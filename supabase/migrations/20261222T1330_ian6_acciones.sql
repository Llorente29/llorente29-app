-- supabase/migrations/20261222T1330_ian6_acciones.sql
--
-- IAN6 · LOS AGENTES PREPARAN, LA PERSONA CONFIRMA (Julio, 22/12: «¿los podemos hacer activos?»). El agente deja preparada una tarea o una
-- nota junto a su respuesta (`acciones`), y NO la ejecuta: no tiene con qué. La persona la corrige y la confirma en la pantalla, y entonces
-- se hace con SU sesión y por el camino de siempre (conta_crm_tarea_crear, conta_crm_cliente_tarea, conta_crm_cliente_nota_guardar): los
-- mismos permisos, avisos y rastro que si la hubiera escrito a mano. Cada una se hace una sola vez, aunque se pulse dos.
-- Solo AÑADE: una columna y dos funciones. Nada en el camino del pedido. Se puede pasar dos veces.
-- Vuelta atrás: supabase/vuelta-atras/20261222T1330_ian6_acciones.down.sql

-- [{ tipo: 'tarea' | 'nota', cliente_id, cliente, titulo, detalle, responsable_id, vence, texto, estado: 'pendiente' | 'hecha' | 'descartada', ref, el }]
alter table public.conta_crm_agente_pregunta add column if not exists acciones jsonb not null default '[]' check (jsonb_typeof(acciones) = 'array');

-- Apuntar qué ha pasado con una acción. Solo la persona que preguntó, y solo una vez.
create or replace function public.conta_crm_agente_accion_apuntar(p_pregunta uuid, p_n integer, p_estado text, p_datos jsonb default '{}', p_ref uuid default null) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare v_q public.conta_crm_agente_pregunta; v_a jsonb;
begin
  if p_estado not in ('hecha', 'descartada') then raise exception 'Una acción se hace o se descarta.' using errcode = '22023'; end if;
  select * into v_q from public.conta_crm_agente_pregunta q
   where q.id = p_pregunta and q.user_id = auth.uid() and q.account_id = public._cuenta_activa() for update;
  if v_q.id is null then raise exception 'Esa propuesta no es tuya o es de otro despacho.' using errcode = '42501'; end if;
  v_a := v_q.acciones -> p_n;
  if v_a is null or p_n < 0 then raise exception 'Esa propuesta ya no existe.' using errcode = 'P0002'; end if;
  if v_a ->> 'estado' <> 'pendiente' then
    raise exception '%', case v_a ->> 'estado' when 'hecha' then 'Esto ya está hecho.' else 'Esto ya lo has descartado.' end using errcode = '55000';
  end if;
  v_a := v_a || coalesce(p_datos, '{}') || jsonb_build_object('estado', p_estado, 'ref', p_ref, 'el', now());
  update public.conta_crm_agente_pregunta set acciones = jsonb_set(acciones, array[p_n::text], v_a) where id = p_pregunta;
  return v_a;
end $$;

-- Hacer una acción confirmada, con lo que la persona haya corregido. SECURITY INVOKER: la crea la persona, no el agente. El cliente es el de la
-- propuesta y no se cambia. Todo en la misma transacción: si ya estaba hecha, la segunda no deja nada.
create or replace function public.conta_crm_agente_accion_hacer(p_pregunta uuid, p_n integer, p_datos jsonb default '{}') returns jsonb
language plpgsql volatile security invoker set search_path = public as $$
declare v_cuenta uuid; v_a jsonb; v_d jsonb; v_party uuid; v_ref uuid; v_puesto jsonb;
begin
  select q.account_id, q.acciones -> p_n into v_cuenta, v_a from public.conta_crm_agente_pregunta q where q.id = p_pregunta;
  if v_a is null then raise exception 'Esa propuesta ya no existe.' using errcode = 'P0002'; end if;
  if v_a ->> 'estado' <> 'pendiente' then return public.conta_crm_agente_accion_apuntar(p_pregunta, p_n, 'hecha'); end if;
  v_party := nullif(v_a ->> 'cliente_id', '')::uuid;
  if v_a ->> 'tipo' = 'tarea' then
    select jsonb_object_agg(k, coalesce(p_datos -> k, v_a -> k)) into v_puesto from unnest(array['titulo', 'detalle', 'responsable_id', 'vence']) k;
    if length(btrim(coalesce(v_puesto ->> 'titulo', ''))) not between 1 and 200 then raise exception 'El título de la tarea lleva entre 1 y 200 letras.' using errcode = '22023'; end if;
    v_d := jsonb_build_object('titulo', btrim(v_puesto ->> 'titulo'), 'detalle', nullif(btrim(v_puesto ->> 'detalle'), ''), 'responsable_id', v_puesto ->> 'responsable_id',
                              'vence_at', ((nullif(v_puesto ->> 'vence', '')::date + time '23:59') at time zone 'Europe/Madrid'));
    v_ref := case when v_party is null then public.conta_crm_tarea_crear(v_cuenta, v_d) else public.conta_crm_cliente_tarea(v_cuenta, v_party, v_d) end;
  elsif v_a ->> 'tipo' = 'nota' and v_party is not null then
    v_puesto := jsonb_build_object('texto', coalesce(p_datos -> 'texto', v_a -> 'texto'));
    v_ref := public.conta_crm_cliente_nota_guardar(v_cuenta, v_party, null, 'nota', v_puesto ->> 'texto', null);
  else
    raise exception 'Sumied no sabe hacer esa propuesta.' using errcode = '22023';
  end if;
  return public.conta_crm_agente_accion_apuntar(p_pregunta, p_n, 'hecha', v_puesto, v_ref);
end $$;
revoke all on function public.conta_crm_agente_accion_apuntar(uuid, integer, text, jsonb, uuid), public.conta_crm_agente_accion_hacer(uuid, integer, jsonb) from public, anon;
grant execute on function public.conta_crm_agente_accion_apuntar(uuid, integer, text, jsonb, uuid), public.conta_crm_agente_accion_hacer(uuid, integer, jsonb) to authenticated;

do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
