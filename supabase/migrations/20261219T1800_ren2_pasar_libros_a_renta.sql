-- supabase/migrations/20261219T1800_ren2_pasar_libros_a_renta.sql
--
-- REN2 (19/12) · Pasar a la declaración del titular las casillas de actividad (0171–0227) que REN1 calcula desde los libros.
-- SOLO AÑADE (analizador: «añadir»): una función nueva, security invoker (manda la RLS de conta_renta_*: solo la cuenta
-- del despacho). No cambia tabla, función ni fila existentes; se puede pasar dos veces (create or replace de una función
-- nueva). Nada en el camino del pedido; no toca facturación ni cobros.
--
-- conta_renta_pasar_libros(p_cuenta, p_company, p_ejercicio, p_actividades):
--   · el cliente sale de conta_despacho_empresa (despacho p_cuenta, la que tiene abierta quien llama; company_id → party_id); sin ficha, para con un texto claro;
--   · busca la declaración de ese cliente y ejercicio (la última); si no hay, la crea individual y en borrador;
--     si ya está presentada o rectificada, NO la toca;
--   · sustituye SOLO sus propios datos de antes (origen 'sumied' y origen_ref 'ren1:<empresa>:…'): lo tecleado a mano, los
--     datos fiscales y lo de otros orígenes no se tocan nunca;
--   · un bloqueo por declaración evita dos pasadas a la vez; si estaba calculada o revisada, vuelve a «datos completos»
--     (el cálculo guardado ya no vale);
--   · una fila por actividad y casilla distinta de cero (fuente 'actividad', importe en céntimos).
-- p_actividades = [{ "actividad_id": uuid|null, "nombre": text, "modalidad": "normal|simplificada", "casillas": {"0171": 12345, …} }]
create or replace function public.conta_renta_pasar_libros(p_cuenta uuid, p_company uuid, p_ejercicio integer, p_actividades jsonb)
returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  v_cuenta uuid; v_party uuid; v_decl uuid; v_estado text; v_creada boolean := false;
  v_act jsonb; v_cas record; v_n integer := 0; v_borrados integer; v_ref text;
begin
  if p_company is null or p_ejercicio is null or p_ejercicio not between 2020 and 2100 then
    raise exception 'RENTA · faltan la empresa o el ejercicio.' using errcode = '22023';
  end if;
  if p_actividades is null or jsonb_typeof(p_actividades) <> 'array' then
    raise exception 'RENTA · las actividades tienen que ser una lista.' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('ren2:' || coalesce(p_cuenta::text, '') || ':' || p_company::text || ':' || p_ejercicio::text, 0));
  select e.account_id, e.party_id into v_cuenta, v_party
    from public.conta_despacho_empresa e where e.account_id = p_cuenta and e.company_id = p_company order by e.creado_en limit 1;
  if v_cuenta is null then
    raise exception 'RENTA · esta empresa no está en la lista del despacho.' using errcode = '42501';
  end if;
  if not (v_cuenta = any ((select public.current_user_account_ids())::uuid[])) then
    raise exception 'RENTA · no tienes acceso a este despacho.' using errcode = '42501';
  end if;
  if v_party is null then
    raise exception 'RENTA · esta empresa no tiene ficha de cliente: sin ella no hay declaración a la que llevar la Renta.' using errcode = '22023';
  end if;

  select d.id, d.estado into v_decl, v_estado from public.conta_renta_declaracion d
   where d.account_id = v_cuenta and d.titular_party_id = v_party and d.ejercicio = p_ejercicio
   order by d.creado_at desc limit 1;
  if v_decl is null then
    insert into public.conta_renta_declaracion (account_id, ejercicio, titular_party_id, modalidad, estado)
    values (v_cuenta, p_ejercicio, v_party, 'individual', 'borrador') returning id into v_decl;
    v_creada := true;
  elsif v_estado in ('presentada', 'rectificada') then
    raise exception 'RENTA · la declaración de % ya está %: no se cambia desde los libros.', p_ejercicio, v_estado using errcode = '22023';
  elsif v_estado in ('calculada', 'revisada') then
    update public.conta_renta_declaracion set estado = 'datos_completos' where id = v_decl;
  end if;

  delete from public.conta_renta_dato
   where declaracion_id = v_decl and account_id = v_cuenta and origen = 'sumied' and origen_ref like 'ren1:' || p_company::text || ':%';
  get diagnostics v_borrados = row_count;

  for v_act in select * from jsonb_array_elements(p_actividades) loop
    v_ref := 'ren1:' || p_company::text || ':' || coalesce(nullif(v_act ->> 'actividad_id', ''), 'sin-actividad');
    for v_cas in select k as casilla, v::numeric as importe from jsonb_each_text(coalesce(v_act -> 'casillas', '{}'::jsonb)) as t(k, v) loop
      continue when v_cas.importe = 0;
      if v_cas.casilla !~ '^[0-9]{4}$' then
        raise exception 'RENTA · casilla no válida: %.', v_cas.casilla using errcode = '22023';
      end if;
      insert into public.conta_renta_dato (account_id, declaracion_id, fuente, casilla, importe_cents, detalle, origen, origen_ref)
      values (v_cuenta, v_decl, 'actividad', v_cas.casilla, round(v_cas.importe)::bigint,
              jsonb_build_object('actividad_id', v_act -> 'actividad_id', 'actividad', v_act ->> 'nombre', 'modalidad', v_act ->> 'modalidad', 'ejercicio', p_ejercicio),
              'sumied', v_ref);
      v_n := v_n + 1;
    end loop;
  end loop;
  return jsonb_build_object('declaracion_id', v_decl, 'creada', v_creada, 'casillas', v_n, 'sustituidas', v_borrados,
                            'actividades', jsonb_array_length(p_actividades));
end $$;
revoke all on function public.conta_renta_pasar_libros(uuid, uuid, integer, jsonb) from public, anon;
grant execute on function public.conta_renta_pasar_libros(uuid, uuid, integer, jsonb) to authenticated, service_role;
comment on function public.conta_renta_pasar_libros(uuid, uuid, integer, jsonb) is
  'REN2 · Lleva a la declaración del titular las casillas de actividad de los libros (origen sumied). Solo sustituye lo suyo.';
