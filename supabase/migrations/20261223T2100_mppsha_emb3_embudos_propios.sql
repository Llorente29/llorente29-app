-- supabase/migrations/20261223T2100_mppsha_emb3_embudos_propios.sql
--
-- cambia: public._conta_crm_regla_antes() · prueba: supabase/staging/sql/20261223_emb3_embudos_propios_prueba.sql
-- cambia: public._conta_crm_hacer(public.conta_crm_ejecucion,public.conta_crm_regla,jsonb) · prueba: supabase/staging/sql/20261223_emb3_embudos_propios_prueba.sql
-- cambia: public._conta_crm_ejecutar(uuid) · prueba: supabase/staging/sql/20261223_emb3_embudos_propios_prueba.sql
-- cambia: public.conta_crm_probar_regla(uuid,jsonb) · prueba: supabase/staging/sql/20261223_emb3_embudos_propios_prueba.sql
-- cambia: public.conta_crm_paso · prueba: supabase/staging/sql/20261223_emb3_embudos_propios_prueba.sql
-- cambia: public.conta_crm_registro · prueba: supabase/staging/sql/20261223_emb3_embudos_propios_prueba.sql
--
-- EMB3 · EMBUDOS PROPIOS (Julio, 23/12: «como mínimo hay que ser igual [que Bitrix], en diseño y en funciones»; maqueta «Crear un embudo»).
--   1. Cada paso dice qué datos pide (conta_crm_paso.exige): en un paso abierto, para salir de él hacia delante; en uno que cierra, para entrar.
--      Así el motivo de pérdida es un dato más, el que pide el paso perdido. «obligatorio» no deja pasar; «avisar» solo lo dice la pantalla.
--      Se comprueba en la base cuando mueve una persona. Las automatizaciones, la copia de Bitrix24 y el embudo de Cobros no se paran.
--   2. conta_crm_guardar_embudo: crea o cambia, de una vez, un embudo con sus pasos, lo que pide cada uno, sus automatizaciones y los motivos de
--      pérdida. Un paso que se quita dice a cuál van sus fichas. conta_crm_quitar_embudo: archiva uno que ya no tiene a nadie abierto.
--   3. El motor (CRM03) aprende cuatro cosas: «cambiar un dato», no seguir si tras esperar la ficha ya no está en el paso, «{nombre}» en los textos, y que
--      una tarea «a 0 días» vence al acabar el día (antes nacía vencida).
-- Los embudos propios son del tipo de ficha «prospecto», como el de Ventas: comparten sus campos y se puede pasar de uno a otro. Ventas sigue siendo
-- el primero, que es donde entra quien escribe por primera vez. No cambia ninguna fila. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261223T2100_mppsha_emb3_embudos_propios.down.sql

-- ── 0 · Copia de lo que se cambia, para la vuelta atrás ──
select public._respaldar_funcion('public._conta_crm_regla_antes()', '20261223T2100_mppsha_emb3_embudos_propios');
select public._respaldar_funcion('public._conta_crm_hacer(public.conta_crm_ejecucion,public.conta_crm_regla,jsonb)', '20261223T2100_mppsha_emb3_embudos_propios');
select public._respaldar_funcion('public._conta_crm_ejecutar(uuid)', '20261223T2100_mppsha_emb3_embudos_propios');
select public._respaldar_funcion('public.conta_crm_probar_regla(uuid,jsonb)', '20261223T2100_mppsha_emb3_embudos_propios');

-- ── 1 · Lo que pide cada paso ──
alter table public.conta_crm_paso add column if not exists exige jsonb not null default '[]'::jsonb;
comment on column public.conta_crm_paso.exige is
  'EMB3 · [{"campo": "contacto"|"importe"|"nif"|"responsable_id"|"datos.<clave>", "modo": "obligatorio"|"avisar"}]. En un paso abierto, para salir hacia delante; en uno que cierra, para entrar.';

-- Los nombres de los datos obligatorios que le faltan a una ficha para ir de un paso a otro. Vacío: puede pasar.
create or replace function public._conta_crm_falta(p_ficha jsonb, p_desde uuid, p_hasta uuid) returns text[]
language sql stable security definer set search_path = public as $$
  with d as (select * from public.conta_crm_paso where id = p_desde), h as (select * from public.conta_crm_paso where id = p_hasta),
  pide as (
    select x ->> 'campo' as campo, min(s.orden) as orden
      from h join public.conta_crm_paso s on s.embudo_id = h.embudo_id and s.archivado_at is null
      left join d on true
      cross join lateral jsonb_array_elements(s.exige) x
     where x ->> 'modo' = 'obligatorio'
       and ((s.id = h.id and h.cierre is not null)
            or (s.cierre is null and h.cierre is distinct from 'perdido' and d.embudo_id = h.embudo_id and d.cierre is null
                and s.orden >= d.orden and s.orden < h.orden))
     group by 1),
  falta as (
    select p.campo, p.orden, case p.campo when 'contacto' then 'Teléfono o correo' when 'importe' then 'Importe' when 'nif' then 'NIF' when 'responsable_id' then 'Quién lo lleva'
             else (select t.nombre from public.conta_crm_atributo t where t.objeto_id = (p_ficha ->> 'objeto_id')::uuid and t.archivado_at is null and 'datos.' || t.clave = p.campo) end as nombre
      from pide p
     where case p.campo
             when 'contacto' then coalesce(p_ficha ->> 'telefono', '') = '' and coalesce(p_ficha ->> 'correo', '') = ''
             when 'importe' then coalesce((p_ficha ->> 'importe')::numeric, 0) = 0
             else coalesce(nullif(public._conta_crm_valor(p_ficha, p.campo), 'null'::jsonb) #>> '{}', '') in ('', '[]') end)
  -- Un campo que ya no existe no puede parar a nadie: sin nombre, no cuenta.
  select coalesce(array_agg(nombre order by orden, nombre), '{}') from falta where nombre is not null
$$;
revoke all on function public._conta_crm_falta(jsonb, uuid, uuid) from public, anon, authenticated;

create or replace function public._conta_crm_registro_exige() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_falta text[];
begin
  if auth.uid() is null or new.paso_id is null or new.paso_id is not distinct from old.paso_id
     or public._conta_crm_origen() in ('automatizacion', 'ajuste_embudo') then return new; end if;
  v_falta := public._conta_crm_falta(to_jsonb(new), old.paso_id, new.paso_id);
  if cardinality(v_falta) > 0 then
    raise exception 'Para pasar a «%» falta: %.', (select nombre from public.conta_crm_paso where id = new.paso_id), array_to_string(v_falta, ', ') using errcode = '23514';
  end if;
  return new;
end $$;
revoke all on function public._conta_crm_registro_exige() from public, anon, authenticated;
drop trigger if exists conta_crm_registro_exige on public.conta_crm_registro;
create trigger conta_crm_registro_exige before update of paso_id on public.conta_crm_registro
  for each row execute function public._conta_crm_registro_exige();

-- ── 2 · Crear, cambiar y quitar un embudo propio ──
-- p_embudo: {"id"?, "nombre", "pasos": [{"id"? | "nuevo": "<clave provisional>", "nombre", "color", "dias_max"?, "cierre"?, "exige": […],
--   "reglas": [{"id"?, "nombre", "activa", "disparador", "condiciones", "acciones"}]}], "quitar": [{"paso_id", "a"}], "reglas_fuera": [<id>],
--   "motivos"?: [{"clave", "nombre"}]}. Un paso nuevo se nombra en las reglas y en «a» como "nuevo:<clave provisional>".
create or replace function public.conta_crm_guardar_embudo(p_cuenta uuid, p_embudo jsonb) returns uuid
language plpgsql volatile security definer set search_path = public as $$
declare
  v_objeto uuid;
  v_id uuid := (p_embudo ->> 'id')::uuid;
  v_nombre text := trim(coalesce(p_embudo ->> 'nombre', ''));
  v_todo jsonb;
  v_pasos jsonb := p_embudo -> 'pasos';
  v_paso uuid;
  v_a uuid;
  v_evento bigint;
  v_opciones jsonb;
  p jsonb;
  g jsonb;
  i int := 0;
  v_n int;
begin
  if not public._conta_crm_es_admin(p_cuenta) then
    raise exception 'Solo un administrador del CRM cambia los embudos.' using errcode = '42501';
  end if;
  if length(v_nombre) not between 1 and 60 then raise exception 'El embudo necesita un nombre de hasta 60 letras.' using errcode = '22023'; end if;
  if jsonb_typeof(v_pasos) is distinct from 'array' or jsonb_array_length(v_pasos) > 30 then raise exception 'Un embudo tiene de 2 a 30 pasos.' using errcode = '22023'; end if;
  if (select count(*) from jsonb_array_elements(v_pasos) x where x ->> 'cierre' is null) = 0
     or (select count(*) from jsonb_array_elements(v_pasos) x where x ->> 'cierre' = 'ganado') <> 1 then
    raise exception 'Un embudo necesita al menos un paso abierto y uno, y solo uno, que cierre ganando.' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(v_pasos) x where length(trim(coalesce(x ->> 'nombre', ''))) not between 1 and 60) then
    raise exception 'Cada paso necesita un nombre de hasta 60 letras.' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(v_pasos) x group by lower(trim(x ->> 'nombre')) having count(*) > 1) then
    raise exception 'Hay dos pasos con el mismo nombre.' using errcode = '22023';
  end if;

  select o.id into v_objeto from public.conta_crm_objeto o where o.account_id = p_cuenta and o.clave = 'prospecto' and o.archivado_at is null;
  if v_objeto is null then raise exception 'Pon primero el tablero de Clientes nuevos.' using errcode = 'P0002'; end if;
  perform 1 from public.conta_crm_objeto where id = v_objeto for update;  -- de uno en uno
  if exists (select 1 from public.conta_crm_embudo e where e.objeto_id = v_objeto and e.archivado_at is null and lower(e.nombre) = lower(v_nombre) and e.id is distinct from v_id) then
    raise exception 'Ya hay un embudo que se llama «%».', v_nombre using errcode = '23505';
  end if;

  if v_id is null then
    insert into public.conta_crm_embudo (account_id, objeto_id, clave, nombre, orden)
    values (p_cuenta, v_objeto, 'e_' || substr(md5(gen_random_uuid()::text), 1, 12), v_nombre,
            (select coalesce(max(e.orden), 0) + 10 from public.conta_crm_embudo e where e.objeto_id = v_objeto))
    returning id into v_id;
  else
    update public.conta_crm_embudo set nombre = v_nombre
     where id = v_id and account_id = p_cuenta and objeto_id = v_objeto and archivado_at is null and externo_crm is null;
    if not found then raise exception 'Ese embudo ya no existe, o no se cambia desde aquí.' using errcode = 'P0002'; end if;
    -- Lo que se guarda tiene que hablar de todos los pasos de ahora: si no, otra persona los ha cambiado entretanto.
    if exists (select s.id from public.conta_crm_paso s where s.embudo_id = v_id and s.archivado_at is null
               except (select (x ->> 'id')::uuid from jsonb_array_elements(v_pasos) x union all
                       select (x ->> 'paso_id')::uuid from jsonb_array_elements(coalesce(p_embudo -> 'quitar', '[]')) x))
       or exists (select (x ->> 'id')::uuid from jsonb_array_elements(v_pasos) x where x ? 'id'
                  except select s.id from public.conta_crm_paso s where s.embudo_id = v_id and s.archivado_at is null) then
      raise exception 'Otra persona ha cambiado los pasos de este embudo. Vuelve a abrirlo y repite el cambio.' using errcode = '40001';
    end if;
  end if;

  -- Los motivos de pérdida son un campo de lista de la ficha, el mismo para todos los embudos. Los que se quitan se guardan
  -- con «fuera»: las fichas que ya lo tenían lo siguen diciendo.
  if jsonb_typeof(p_embudo -> 'motivos') = 'array' then
    if exists (select 1 from jsonb_array_elements(p_embudo -> 'motivos') x where x ->> 'clave' !~ '^[a-z0-9_]{1,40}$' or length(trim(coalesce(x ->> 'nombre', ''))) not between 1 and 60) then
      raise exception 'Cada motivo necesita un nombre de hasta 60 letras.' using errcode = '22023';
    end if;
    select coalesce(jsonb_agg(jsonb_build_object('clave', x ->> 'clave', 'nombre', trim(x ->> 'nombre')) order by n), '[]') into v_opciones
      from jsonb_array_elements(p_embudo -> 'motivos') with ordinality t(x, n);
    select v_opciones || coalesce(jsonb_agg(o || '{"fuera": true}'), '[]') into v_opciones
      from public.conta_crm_atributo t cross join lateral jsonb_array_elements(coalesce(t.opciones -> 'opciones', '[]')) o
     where t.objeto_id = v_objeto and t.clave = 'motivo_perdida'
       and not exists (select 1 from jsonb_array_elements(v_opciones) y where y ->> 'clave' = o ->> 'clave');
    insert into public.conta_crm_atributo (account_id, objeto_id, clave, nombre, tipo, opciones, orden)
    values (p_cuenta, v_objeto, 'motivo_perdida', 'Motivo de pérdida', 'lista', jsonb_build_object('opciones', v_opciones),
            (select coalesce(max(t.orden), 0) + 10 from public.conta_crm_atributo t where t.objeto_id = v_objeto))
    on conflict (objeto_id, clave) do update set opciones = excluded.opciones, archivado_at = null;
  end if;

  -- Los pasos, en su orden: primero los abiertos, después el que gana y al final los que pierden.
  v_todo := p_embudo;
  for p in select x from jsonb_array_elements(v_pasos) with ordinality t(x, n)
            order by case x ->> 'cierre' when 'ganado' then 1 when 'perdido' then 2 else 0 end, n loop
    i := i + 1;
    if exists (select 1 from jsonb_array_elements(coalesce(p -> 'exige', '[]')) x
                where x ->> 'modo' not in ('obligatorio', 'avisar') or x ->> 'modo' is null
                   or not (x ->> 'campo' in ('contacto', 'importe', 'nif', 'responsable_id') or exists (
                        select 1 from public.conta_crm_atributo t where t.objeto_id = v_objeto and t.archivado_at is null and 'datos.' || t.clave = x ->> 'campo'))) then
      raise exception 'El paso «%» pide un dato que no existe en la ficha.', p ->> 'nombre' using errcode = '22023';
    end if;
    if p ? 'id' then
      update public.conta_crm_paso set nombre = trim(p ->> 'nombre'), orden = i * 10, color = p ->> 'color', dias_max = case when p ->> 'cierre' is null then (p ->> 'dias_max')::int end,
             cierre = p ->> 'cierre', exige = coalesce(p -> 'exige', '[]')
       where id = (p ->> 'id')::uuid and embudo_id = v_id;
    else
      insert into public.conta_crm_paso (account_id, embudo_id, clave, nombre, orden, color, dias_max, cierre, exige)
      values (p_cuenta, v_id, 'p_' || substr(md5(gen_random_uuid()::text), 1, 12), trim(p ->> 'nombre'), i * 10, p ->> 'color',
              case when p ->> 'cierre' is null then (p ->> 'dias_max')::int end, p ->> 'cierre', coalesce(p -> 'exige', '[]'))
      returning id into v_paso;
      -- El paso nuevo ya tiene su id: se pone donde las reglas lo nombraban.
      v_todo := replace(v_todo::text, to_jsonb('nuevo:' || (p ->> 'nuevo'))::text, to_jsonb(v_paso)::text)::jsonb;
    end if;
  end loop;

  -- Los pasos que se quitan: sus fichas van a otro, sin poner a correr sus automatizaciones (nadie las ha movido).
  for p in select x from jsonb_array_elements(coalesce(v_todo -> 'quitar', '[]')) x loop
    v_paso := (p ->> 'paso_id')::uuid; v_a := (p ->> 'a')::uuid;
    if not exists (select 1 from public.conta_crm_paso s where s.id = v_paso and s.embudo_id = v_id and s.archivado_at is null) then
      raise exception 'El paso que quieres quitar ya no está.' using errcode = 'P0002';
    end if;
    if not exists (select 1 from public.conta_crm_paso s where s.id = v_a and s.embudo_id = v_id and s.archivado_at is null)
       or exists (select 1 from jsonb_array_elements(v_todo -> 'quitar') x where x ->> 'paso_id' = p ->> 'a') then
      raise exception 'Elige a qué paso van las fichas del que quitas.' using errcode = '22023';
    end if;
    select coalesce(max(id), 0) into v_evento from public.conta_crm_evento;
    perform set_config('conta_crm.origen', 'ajuste_embudo', true);
    update public.conta_crm_registro set paso_id = v_a where paso_id = v_paso and account_id = p_cuenta;
    perform set_config('conta_crm.origen', '', true);
    update public.conta_crm_evento set procesado_at = now()
     where id > v_evento and account_id = p_cuenta and tipo = 'paso_cambiado' and datos ->> 'origen' = 'ajuste_embudo' and procesado_at is null;
    -- Lo que hacía al entrar en él se archiva; lo que movía hacia él mueve ahora al otro.
    update public.conta_crm_regla set archivado_at = now(), activa = false
     where objeto_id = v_objeto and archivado_at is null
       and (disparador ->> 'paso_id' = v_paso::text or condiciones @> jsonb_build_array(jsonb_build_object('campo', 'paso_id', 'op', 'igual', 'valor', v_paso)));
    update public.conta_crm_regla set acciones = replace(acciones::text, v_paso::text, v_a::text)::jsonb
     where objeto_id = v_objeto and archivado_at is null and acciones @> jsonb_build_array(jsonb_build_object('tipo', 'mover', 'paso_id', v_paso));
    update public.conta_crm_paso set archivado_at = now() where id = v_paso;
    v_todo := jsonb_set(v_todo, '{pasos}', replace((v_todo -> 'pasos')::text, v_paso::text, v_a::text)::jsonb);
  end loop;

  -- Las automatizaciones de sus pasos. Lo que valida cada una es de CRM03 (_conta_crm_regla_antes).
  update public.conta_crm_regla set archivado_at = now(), activa = false
   where objeto_id = v_objeto and archivado_at is null and id in (select x::uuid from jsonb_array_elements_text(coalesce(v_todo -> 'reglas_fuera', '[]')) x);
  for g in select r from jsonb_array_elements(v_todo -> 'pasos') x cross join lateral jsonb_array_elements(coalesce(x -> 'reglas', '[]')) r loop
    if g ? 'id' then
      update public.conta_crm_regla set nombre = trim(g ->> 'nombre'), activa = (g ->> 'activa')::boolean, disparador = g -> 'disparador',
             condiciones = coalesce(g -> 'condiciones', '[]'), acciones = g -> 'acciones'
       where id = (g ->> 'id')::uuid and objeto_id = v_objeto and archivado_at is null;
      get diagnostics v_n = row_count;
      if v_n = 0 then raise exception 'La automatización «%» ya no está: otra persona la ha quitado.', g ->> 'nombre' using errcode = '40001'; end if;
    else
      insert into public.conta_crm_regla (account_id, objeto_id, nombre, activa, disparador, condiciones, acciones)
      values (p_cuenta, v_objeto, trim(g ->> 'nombre'), (g ->> 'activa')::boolean, g -> 'disparador', coalesce(g -> 'condiciones', '[]'), g -> 'acciones');
    end if;
  end loop;
  return v_id;
end $$;
comment on function public.conta_crm_guardar_embudo(uuid, jsonb) is 'EMB3 · Crea o cambia un embudo propio de una vez: pasos, datos que pide cada uno, automatizaciones y motivos de pérdida. Solo un administrador del CRM.';
revoke all on function public.conta_crm_guardar_embudo(uuid, jsonb) from public, anon;
grant execute on function public.conta_crm_guardar_embudo(uuid, jsonb) to authenticated, service_role;

create or replace function public.conta_crm_quitar_embudo(p_cuenta uuid, p_embudo uuid) returns void
language plpgsql volatile security definer set search_path = public as $$
declare
  e public.conta_crm_embudo;
  v_n int;
  v_pasos text[];
  v_regla text;
begin
  if not public._conta_crm_es_admin(p_cuenta) then
    raise exception 'Solo un administrador del CRM quita un embudo.' using errcode = '42501';
  end if;
  select x.* into e from public.conta_crm_embudo x join public.conta_crm_objeto o on o.id = x.objeto_id
   where x.id = p_embudo and x.account_id = p_cuenta and x.archivado_at is null and x.externo_crm is null and o.clave = 'prospecto' for update of x;
  if e.id is null then raise exception 'Ese embudo ya no existe, o no se quita desde aquí.' using errcode = 'P0002'; end if;
  if e.clave = 'ventas' then raise exception '«%» no se puede quitar: es donde entra quien te escribe por primera vez.', e.nombre using errcode = '22023'; end if;
  select count(*) into v_n from public.conta_crm_registro r left join public.conta_crm_paso s on s.id = r.paso_id
   where r.embudo_id = e.id and r.archivado_at is null and s.cierre is null;
  if v_n > 0 then
    raise exception 'En «%» quedan sin cerrar %. Pásalas a otro embudo o ciérralas antes de quitarlo.', e.nombre, case when v_n = 1 then '1 ficha' else v_n || ' fichas' end using errcode = '22023';
  end if;
  select array_agg(id::text) into v_pasos from public.conta_crm_paso where embudo_id = e.id;
  -- Las suyas se archivan con él; una de otro embudo que mueva a este se quedaría sin destino.
  select g.nombre into v_regla from public.conta_crm_regla g cross join lateral jsonb_array_elements(g.acciones) a
   where g.objeto_id = e.objeto_id and g.archivado_at is null and a ->> 'tipo' = 'mover' and a ->> 'paso_id' = any (v_pasos)
     and not (coalesce(g.disparador ->> 'paso_id', '') = any (v_pasos)
              or exists (select 1 from jsonb_array_elements(g.condiciones) c where c ->> 'campo' = 'paso_id' and c ->> 'valor' = any (v_pasos))) limit 1;
  if v_regla is not null then raise exception 'La automatización «%», de otro embudo, manda fichas a «%». Cámbiala antes.', v_regla, e.nombre using errcode = '22023'; end if;
  update public.conta_crm_regla g set archivado_at = now(), activa = false
   where g.objeto_id = e.objeto_id and g.archivado_at is null
     and (g.disparador ->> 'paso_id' = any (v_pasos)
          or exists (select 1 from jsonb_array_elements(g.condiciones) c where c ->> 'campo' = 'paso_id' and c ->> 'valor' = any (v_pasos)));
  update public.conta_crm_embudo set archivado_at = now() where id = e.id;
end $$;
comment on function public.conta_crm_quitar_embudo(uuid, uuid) is 'EMB3 · Archiva un embudo propio que ya no tiene fichas abiertas, con sus automatizaciones. Solo un administrador del CRM.';
revoke all on function public.conta_crm_quitar_embudo(uuid, uuid) from public, anon;
grant execute on function public.conta_crm_quitar_embudo(uuid, uuid) to authenticated, service_role;

-- ── 3 · El motor: las cuatro de CRM03 con lo suyo añadido (el resto, igual) ──
create or replace function public._conta_crm_regla_antes() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  a jsonb;
  c jsonb;
  d jsonb := new.disparador;
begin
  if not exists (select 1 from public.conta_crm_objeto o where o.id = new.objeto_id and o.account_id = new.account_id) then
    raise exception 'CRM: ese tipo de ficha no es de esta cuenta.' using errcode = '23503';
  end if;
  if d ->> 'tipo' = 'entra_paso' and not exists (
       select 1 from public.conta_crm_paso p join public.conta_crm_embudo e on e.id = p.embudo_id
        where p.id::text = d ->> 'paso_id' and e.objeto_id = new.objeto_id) then
    raise exception 'CRM: «entra en el paso» necesita un paso de este tipo de ficha.' using errcode = '22023';
  end if;
  if d ->> 'tipo' = 'cambia_campo' and coalesce(d ->> 'campo', '') = '' then
    raise exception 'CRM: «cambia un campo» necesita el campo.' using errcode = '22023';
  end if;
  if d ->> 'tipo' = 'dias_sin_actividad' and coalesce((d ->> 'dias')::int, 0) not between 1 and 365 then
    raise exception 'CRM: «días sin actividad» va de 1 a 365.' using errcode = '22023';
  end if;
  if d ->> 'tipo' = 'llega_fecha' and coalesce(d ->> 'campo', '') = '' then
    raise exception 'CRM: «llega una fecha» necesita el campo de la fecha.' using errcode = '22023';
  end if;
  for c in select x from jsonb_array_elements(new.condiciones) x loop
    if coalesce(c ->> 'campo', '') = '' or coalesce(c ->> 'op', '') not in ('igual', 'distinto', 'vacio', 'no_vacio', 'mayor', 'menor', 'contiene') then
      raise exception 'CRM: una condición necesita su campo y una de estas: igual, distinto, vacio, no_vacio, mayor, menor, contiene.' using errcode = '22023';
    end if;
  end loop;
  for a in select x from jsonb_array_elements(new.acciones) x loop
    case a ->> 'tipo'
      when 'crear_tarea' then
        if coalesce(trim(a ->> 'titulo'), '') = '' then raise exception 'CRM: «crear tarea» necesita el título.' using errcode = '22023'; end if;
      when 'mover' then
        if not exists (select 1 from public.conta_crm_paso p join public.conta_crm_embudo e on e.id = p.embudo_id
                        where p.id::text = a ->> 'paso_id' and e.objeto_id = new.objeto_id) then
          raise exception 'CRM: «mover de paso» necesita un paso de este tipo de ficha.' using errcode = '22023';
        end if;
      when 'asignar' then
        if not exists (select 1 from public.user_profiles u where u.user_id::text = a ->> 'user_id' and u.account_id = new.account_id) then
          raise exception 'CRM: «asignar» necesita una persona de esta cuenta.' using errcode = '22023';
        end if;
      when 'esperar' then
        if coalesce((a ->> 'dias')::numeric, 0) <= 0 or (a ->> 'dias')::numeric > 365 then
          raise exception 'CRM: «esperar» va de más de 0 a 365 días.' using errcode = '22023';
        end if;
      when 'avisar' then
        if coalesce(trim(a ->> 'texto'), '') = '' then raise exception 'CRM: «avisar» necesita el texto.' using errcode = '22023'; end if;
        if a ? 'user_id' and not exists (select 1 from public.user_profiles u where u.user_id::text = a ->> 'user_id' and u.account_id = new.account_id) then
          raise exception 'CRM: «avisar» necesita una persona de esta cuenta.' using errcode = '22023';
        end if;
      when 'mandar_mensaje' then
        if coalesce(a ->> 'canal', '') not in ('whatsapp', 'correo') or (coalesce(trim(a ->> 'texto'), '') = '' and a -> 'plantilla' is null) then
          raise exception 'CRM: «mandar mensaje» necesita el canal (whatsapp o correo) y el texto o la plantilla.' using errcode = '22023';
        end if;
      when 'cambiar_dato' then
        if coalesce(a ->> 'valor', '') = '' or not (a ->> 'campo' = 'importe' or exists (
             select 1 from public.conta_crm_atributo t where t.objeto_id = new.objeto_id and t.archivado_at is null and 'datos.' || t.clave = a ->> 'campo')) then
          raise exception 'CRM: «cambiar un dato» necesita un dato de este tipo de ficha y lo que hay que poner.' using errcode = '22023';
        end if;
        if a ->> 'campo' = 'importe' and a ->> 'valor' !~ '^[0-9]{1,10}(\.[0-9]{1,2})?$' then
          raise exception 'CRM: el importe tiene que ser un número.' using errcode = '22023';
        end if;
      else
        raise exception 'CRM: acción desconocida: %.', coalesce(a ->> 'tipo', '(vacía)') using errcode = '22023';
    end case;
  end loop;
  if tg_op = 'INSERT' then new.creada_por := coalesce(new.creada_por, auth.uid()); end if;
  if new.activa and (tg_op = 'INSERT' or not old.activa) then
    new.desde_evento := (select coalesce(max(x.id), 0) from public.conta_crm_evento x);
  end if;
  if tg_op = 'UPDATE' and new.account_id is distinct from old.account_id then
    raise exception 'CRM: una regla no cambia de cuenta.' using errcode = '42501';
  end if;
  new.actualizado_at := now();
  return new;
end $$;

create or replace function public._conta_crm_hacer(p_e public.conta_crm_ejecucion, p_regla public.conta_crm_regla, p_a jsonb)
returns text language plpgsql volatile security definer set search_path = public as $$
declare
  r public.conta_crm_registro;
  v_paso public.conta_crm_paso;
  v_user uuid;
  v_ajuste public.conta_crm_ajuste;
  v_enviados int;
begin
  select * into r from public.conta_crm_registro where id = p_e.registro_id;
  -- «{nombre}» en el título, el aviso o el mensaje es el nombre de la ficha.
  if p_a ? 'titulo' then p_a := p_a || jsonb_build_object('titulo', left(replace(p_a ->> 'titulo', '{nombre}', r.titulo), 200)); end if;
  if p_a ->> 'texto' is not null then p_a := p_a || jsonb_build_object('texto', replace(p_a ->> 'texto', '{nombre}', r.titulo)); end if;
  case p_a ->> 'tipo'
    when 'crear_tarea' then
      v_user := case when coalesce(p_a ->> 'responsable', 'responsable') = 'responsable' then r.responsable_id else (p_a ->> 'responsable')::uuid end;
      insert into public.conta_crm_tarea (account_id, registro_id, titulo, vence_at, responsable_id, regla_id)
      values (r.account_id, r.id, p_a ->> 'titulo',
              case when p_a ->> 'dias_vence' = '0' then ((now() at time zone 'Europe/Madrid')::date + time '23:59') at time zone 'Europe/Madrid'
                   when p_a ? 'dias_vence' then now() + make_interval(days => (p_a ->> 'dias_vence')::int) end, v_user, p_regla.id);
      return 'tarea «' || (p_a ->> 'titulo') || '»';
    when 'mover' then
      select * into v_paso from public.conta_crm_paso where id = (p_a ->> 'paso_id')::uuid and archivado_at is null;
      if v_paso.id is null then raise exception 'El paso de destino ya no existe.'; end if;
      if r.paso_id is not distinct from v_paso.id then return 'ya estaba en «' || v_paso.nombre || '»'; end if;
      update public.conta_crm_registro set embudo_id = v_paso.embudo_id, paso_id = v_paso.id where id = r.id;
      return 'movida a «' || v_paso.nombre || '»';
    when 'asignar' then
      update public.conta_crm_registro set responsable_id = (p_a ->> 'user_id')::uuid where id = r.id;
      return 'asignada';
    when 'cambiar_dato' then
      if p_a ->> 'campo' = 'importe' then
        update public.conta_crm_registro set importe = (p_a ->> 'valor')::numeric where id = r.id;
      else
        update public.conta_crm_registro set datos = datos || jsonb_build_object(substr(p_a ->> 'campo', 7), p_a -> 'valor') where id = r.id;
      end if;
      return 'dato cambiado';
    when 'esperar' then
      return 'esperar:' || round((p_a ->> 'dias')::numeric * 86400)::text;
    when 'avisar' then
      v_user := coalesce((p_a ->> 'user_id')::uuid, r.responsable_id);
      if v_user is null then return 'sin nadie a quien avisar (la ficha no tiene responsable)'; end if;
      insert into public.conta_crm_aviso (account_id, user_id, registro_id, regla_id, texto)
      values (r.account_id, v_user, r.id, p_regla.id, p_a ->> 'texto');
      return 'aviso a una persona';
    when 'mandar_mensaje' then
      select * into v_ajuste from public.conta_crm_ajuste where account_id = r.account_id;
      if not coalesce(v_ajuste.mensajes_encendido, false) then
        return 'no enviado: los mensajes automáticos están apagados en esta cuenta';
      end if;
      if to_regprocedure('public.conta_crm_mandar_mensaje(uuid,text,jsonb,text)') is null then
        return 'no enviado: el envío de WhatsApp y correo aún no está instalado';
      end if;
      select count(*) into v_enviados from public.conta_crm_actividad a
       where a.account_id = r.account_id and a.tipo in ('wa_salida', 'correo_salida') and a.regla_id is not null
         and a.at > now() - interval '1 hour';
      if v_enviados >= coalesce(v_ajuste.tope_mensajes_hora, 60) then
        raise exception 'Tope de % mensajes automáticos por hora alcanzado: se reintenta más tarde.', coalesce(v_ajuste.tope_mensajes_hora, 60);
      end if;
      perform public.conta_crm_mandar_mensaje(r.id, p_a ->> 'canal', p_a -> 'plantilla', p_a ->> 'texto');
      return 'mensaje por ' || (p_a ->> 'canal');
    else
      raise exception 'Acción desconocida: %.', p_a ->> 'tipo';
  end case;
end $$;

create or replace function public._conta_crm_ejecutar(p_id uuid) returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  e public.conta_crm_ejecucion;
  g public.conta_crm_regla;
  r public.conta_crm_registro;
  v_nota text;
  v_i int;
  v_n int;
  v_err text;
begin
  select * into e from public.conta_crm_ejecucion where id = p_id and estado in ('pendiente', 'esperando') for update skip locked;
  if e.id is null then return 'ocupada'; end if;
  select * into g from public.conta_crm_regla where id = e.regla_id;
  select * into r from public.conta_crm_registro where id = e.registro_id;
  if r.archivado_at is not null or g.archivado_at is not null or not g.activa then
    update public.conta_crm_ejecucion set estado = 'cancelada', actualizado_at = now(),
      error = case when r.archivado_at is not null then 'La ficha está archivada.' else 'La regla está apagada o archivada.' end
     where id = e.id;
    return 'cancelada';
  end if;
  if exists (select 1 from public.conta_crm_ajuste a where a.account_id = e.account_id and a.pausadas) then return 'pausada'; end if;
  -- EMB3 · «Si sigue en el paso»: tras esperar, si la ficha ya se movió, no se hace nada.
  if e.paso > 0 and g.disparador ->> 'tipo' = 'entra_paso' and g.disparador -> 'solo_si_sigue' = 'true'::jsonb
     and r.paso_id::text is distinct from g.disparador ->> 'paso_id' then
    update public.conta_crm_ejecucion set estado = 'cancelada', actualizado_at = now(), error = 'Ya no estaba en ese paso.' where id = e.id;
    return 'cancelada';
  end if;
  perform set_config('conta_crm.origen', 'automatizacion', true);
  perform set_config('conta_crm.regla', g.id::text, true);
  v_n := jsonb_array_length(g.acciones);
  v_i := e.paso;
  while v_i < v_n loop
    begin
      v_nota := public._conta_crm_hacer(e, g, g.acciones -> v_i);
    exception when others then
      get stacked diagnostics v_err = message_text;
      update public.conta_crm_ejecucion
         set intentos = intentos + 1, error = v_err, actualizado_at = now(),
             estado = case when intentos + 1 >= 5 then 'revisar' else 'pendiente' end,
             despertar_at = now() + make_interval(mins => (2 ^ (intentos + 1))::int),
             paso = v_i,
             rastro = rastro || jsonb_build_array(jsonb_build_object('paso', v_i, 'tipo', g.acciones -> v_i ->> 'tipo', 'ok', false,
                                                                     'nota', v_err, 'at', now()))
       where id = e.id;
      perform set_config('conta_crm.origen', '', true);
      perform set_config('conta_crm.regla', '', true);
      return 'fallo';
    end;
    if v_nota like 'esperar:%' then
      update public.conta_crm_ejecucion
         set estado = 'esperando', paso = v_i + 1, intentos = 0, error = null, actualizado_at = now(),
             despertar_at = now() + make_interval(secs => substr(v_nota, 9)::int),
             rastro = rastro || jsonb_build_array(jsonb_build_object('paso', v_i, 'tipo', 'esperar', 'ok', true,
                                                                     'nota', 'hasta ' || to_char((now() + make_interval(secs => substr(v_nota, 9)::int)) at time zone 'Europe/Madrid', 'DD/MM HH24:MI'), 'at', now()))
       where id = e.id;
      perform set_config('conta_crm.origen', '', true);
      perform set_config('conta_crm.regla', '', true);
      return 'esperando';
    end if;
    update public.conta_crm_ejecucion
       set paso = v_i + 1, intentos = 0, error = null, actualizado_at = now(),
           rastro = rastro || jsonb_build_array(jsonb_build_object('paso', v_i, 'tipo', g.acciones -> v_i ->> 'tipo', 'ok', true, 'nota', v_nota, 'at', now()))
     where id = e.id;
    v_i := v_i + 1;
  end loop;
  update public.conta_crm_ejecucion set estado = 'hecha', actualizado_at = now() where id = e.id;
  perform set_config('conta_crm.origen', '', true);
  perform set_config('conta_crm.regla', '', true);
  return 'hecha';
end $$;

create or replace function public.conta_crm_probar_regla(p_registro uuid, p_regla jsonb)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare
  r public.conta_crm_registro;
  v_regla jsonb := p_regla;
  v_ficha jsonb;
  c jsonb;
  a jsonb;
  v_conds jsonb := '[]'::jsonb;
  v_acc jsonb := '[]'::jsonb;
  v_nota text;
  v_nombre text;
begin
  select * into r from public.conta_crm_registro where id = p_registro;
  if r.id is null then raise exception 'CRM: esa ficha no existe o no la puedes ver.' using errcode = 'P0002'; end if;
  if p_regla ? 'id' then
    select to_jsonb(g) into v_regla from public.conta_crm_regla g where g.id = (p_regla ->> 'id')::uuid and g.account_id = r.account_id;
    if v_regla is null then raise exception 'CRM: esa regla no existe en esta cuenta.' using errcode = 'P0002'; end if;
  end if;
  v_ficha := to_jsonb(r);
  for c in select x from jsonb_array_elements(coalesce(v_regla -> 'condiciones', '[]'::jsonb)) x loop
    v_conds := v_conds || jsonb_build_array(c || jsonb_build_object('tiene', public._conta_crm_valor(v_ficha, c ->> 'campo'),
                                                                    'cumple', public._conta_crm_cumple_una(v_ficha, c)));
  end loop;
  for a in select x from jsonb_array_elements(coalesce(v_regla -> 'acciones', '[]'::jsonb)) x loop
    v_nota := case a ->> 'tipo'
      when 'crear_tarea' then 'Crearía la tarea «' || (a ->> 'titulo') || '»'
                              || case when a ? 'dias_vence' then ' para dentro de ' || (a ->> 'dias_vence') || ' días' else '' end
      when 'mover' then 'Movería la ficha a «' || coalesce((select p.nombre from public.conta_crm_paso p where p.id::text = a ->> 'paso_id'), '?') || '»'
      when 'asignar' then 'La asignaría a otra persona'
      when 'cambiar_dato' then 'Cambiaría un dato de la ficha'
      when 'esperar' then 'Esperaría ' || (a ->> 'dias') || ' días'
      when 'avisar' then case when coalesce(a ->> 'user_id', r.responsable_id::text) is null then 'No avisaría a nadie: la ficha no tiene responsable'
                              else 'Avisaría: «' || (a ->> 'texto') || '»' end
      when 'mandar_mensaje' then
        case when not coalesce((select j.mensajes_encendido from public.conta_crm_ajuste j where j.account_id = r.account_id), false)
             then 'No mandaría nada: los mensajes automáticos están apagados'
             when r.telefono is null and a ->> 'canal' = 'whatsapp' then 'No podría mandar el WhatsApp: la ficha no tiene teléfono'
             when r.correo is null and a ->> 'canal' = 'correo' then 'No podría mandar el correo: la ficha no tiene correo'
             else 'Mandaría por ' || (a ->> 'canal') || ': «' || coalesce(a ->> 'texto', 'plantilla') || '»' end
      else 'Acción desconocida' end;
    v_acc := v_acc || jsonb_build_array(jsonb_build_object('tipo', a ->> 'tipo', 'haria', v_nota));
  end loop;
  select p.nombre into v_nombre from public.conta_crm_paso p where p.id = r.paso_id;
  return jsonb_build_object(
    'ficha', jsonb_build_object('id', r.id, 'titulo', r.titulo, 'paso', v_nombre),
    'cumple', coalesce((select bool_and((x ->> 'cumple')::boolean) from jsonb_array_elements(v_conds) x), true),
    'condiciones', v_conds,
    'acciones', v_acc,
    'sin_efectos', true);
end $$;

do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
