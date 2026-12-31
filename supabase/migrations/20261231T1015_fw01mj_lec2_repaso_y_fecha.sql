-- supabase/migrations/20261231T1015_fw01mj_lec2_repaso_y_fecha.sql
--
-- LEC2 · Lo que ha salido al repetir la medición con LEC1 en producción (31/12):
--   1. El repaso de las cartas sin cliente daba por mirada una que no se había podido leer. Ahora un fallo se apunta, con su motivo, y se intenta tres veces;
--      las de la primera vuelta se vuelven a mirar.
--   2. Si la fecha que se leyó en la carta y la que sale de contar sus palabras no coinciden, manda la que acaba antes, y no se da por segura.
--
-- No pone ningún plazo, no cambia el cliente que ya tenga una carta, no envía nada y no avisa a nadie. Nada en el camino del pedido.
-- cambia: public._conta_cyn_calculo(jsonb,timestamptz) · prueba: supabase/staging/sql/20261231_lec2_repaso_y_fecha_prueba.sql
-- cambia: public.conta_cyn_correo_sin_cliente(uuid,integer) · prueba: supabase/staging/sql/20261231_lec2_repaso_y_fecha_prueba.sql
-- cambia: public.conta_cyn_correo_poner_cliente(uuid,text,text) · prueba: supabase/staging/sql/20261231_lec2_repaso_y_fecha_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20261231T1015_fw01mj_lec2_repaso_y_fecha.down.sql

select public._respaldar_funcion('public._conta_cyn_calculo(jsonb, timestamptz)', '20261231T1015_fw01mj_lec2_repaso_y_fecha');
select public._respaldar_funcion('public.conta_cyn_correo_sin_cliente(uuid, integer)', '20261231T1015_fw01mj_lec2_repaso_y_fecha');
select public._respaldar_funcion('public.conta_cyn_correo_poner_cliente(uuid, text, text)', '20261231T1015_fw01mj_lec2_repaso_y_fecha');

create or replace function public._conta_cyn_calculo(p_propuesta jsonb, p_puesta timestamptz) returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare
  v_desde date := coalesce((p_propuesta ->> 'abierta')::date, (p_puesta at time zone 'Europe/Madrid')::date); v_fija date := (p_propuesta ->> 'hasta')::date;
  c jsonb := public.conta_cyn_plazo_carta(p_propuesta ->> 'plazo', v_desde); v_hasta date := least(v_fija, (c ->> 'hasta')::date);
begin
  if v_hasta is null and c is null and nullif(btrim(p_propuesta ->> 'plazo'), '') is null then return null; end if;
  return jsonb_strip_nulls(jsonb_build_object('que', case when v_hasta is null then coalesce(c ->> 'que', 'obligacion') else 'obligacion' end, 'hasta', v_hasta, 'recurso', c -> 'recurso', 'desde', v_desde,
    'segura', (v_fija is not null and (c ->> 'hasta') is null) or coalesce((p_propuesta ->> 'segura')::boolean, false),
    'pasada', coalesce(v_hasta < (now() at time zone 'Europe/Madrid')::date, false)));
end $$;

-- Las recogidas del correo que siguen sin cliente y sin repasar con esta lectura (la 2): {id, ruta} de su primer PDF. La que no se deja leer, hasta tres veces.
create or replace function public.conta_cyn_correo_sin_cliente(p_cuenta uuid, p_tope integer default 8) returns table (id uuid, ruta text, asunto text, correo_at timestamptz)
language sql stable security definer set search_path = public as $$
  select n.id, a.ruta, n.asunto, n.creado_at
    from public.conta_cyn_notificacion n
    join lateral (select y.ruta from public.conta_crm_archivo y where y.objeto = 'notificacion' and y.objeto_id = n.id and y.borrado_at is null and y.ruta like p_cuenta::text || '/correo/%' order by y.ruta limit 1) a on true
   where n.account_id = p_cuenta and n.origen = 'correo' and n.estado = 'sin_abrir' and n.party_id is null and coalesce(n.propuesta ->> 'repasada', '') <> '2' and coalesce((n.propuesta ->> 'repaso_intentos')::integer, 0) < 3
   order by n.puesta_at desc, n.id limit least(greatest(p_tope, 0), 50)
$$;

create or replace function public.conta_cyn_correo_poner_cliente(p_notificacion uuid, p_nif text, p_nombre text) returns boolean
language plpgsql security definer set search_path = public as $$
declare n public.conta_cyn_notificacion; v_party uuid; v_por text := 'NIF';
begin
  if auth.uid() is not null then raise exception 'Solo el servidor repasa lo que recoge del correo.' using errcode = '42501'; end if;
  select * into n from public.conta_cyn_notificacion where id = p_notificacion and origen = 'correo' and estado = 'sin_abrir' and party_id is null for update;
  if n.id is null then return false; end if;
  if nullif(btrim(p_nif), '') is not null then v_party := public._conta_msnotifica_cliente(n.account_id, array[p_nif]); end if;
  if v_party is null and coalesce(nullif(btrim(p_nombre), ''), n.notificado) is not null then
    v_party := public._conta_msnotifica_cliente_nombre(n.account_id, coalesce(nullif(btrim(p_nombre), ''), n.notificado)); v_por := 'nombre';
  end if;
  update public.conta_cyn_notificacion
     set party_id = v_party, responsable_id = coalesce(responsable_id, case when v_party is not null then public._conta_cyn_responsable(n.account_id, v_party, n.via) end),
         propuesta = jsonb_strip_nulls(coalesce(propuesta, '{}') || jsonb_build_object('repasada', 2, 'repaso_fallo', null, 'repaso_intentos', null, 'nif', case when v_party is null then coalesce(public._conta_cyn_nif(p_nif), propuesta ->> 'nif') end)),
         detalle = case when v_party is null then detalle
                        else replace(detalle, 'Sumied no ha podido saber de qué cliente es: míralo en el documento.', 'Cliente encontrado por su ' || v_por || ': compruébalo con el documento.') end
   where id = n.id;
  return v_party is not null;
end $$;

-- No se ha podido leer: se apunta por qué, y se vuelve a intentar.
create or replace function public.conta_cyn_correo_repaso_fallo(p_notificacion uuid, p_fallo text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then raise exception 'Solo el servidor repasa lo que recoge del correo.' using errcode = '42501'; end if;
  update public.conta_cyn_notificacion
     set propuesta = coalesce(propuesta, '{}') || jsonb_build_object('repaso_intentos', coalesce((propuesta ->> 'repaso_intentos')::integer, 0) + 1, 'repaso_fallo', left(coalesce(p_fallo, 'sin motivo'), 160))
   where id = p_notificacion and origen = 'correo' and estado = 'sin_abrir' and party_id is null;
end $$;
revoke all on function public.conta_cyn_correo_repaso_fallo(uuid, text) from public, anon, authenticated;
grant execute on function public.conta_cyn_correo_repaso_fallo(uuid, text) to service_role;
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
