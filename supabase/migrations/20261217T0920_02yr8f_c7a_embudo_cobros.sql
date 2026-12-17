-- supabase/migrations/20261217T0920_02yr8f_c7a_embudo_cobros.sql
--
-- cambia: public.conta_recibo · prueba: supabase/staging/sql/20261217_02yr8f_c7a_embudo_cobros_prueba.sql
-- cambia: public.conta_recibo_evento · prueba: supabase/staging/sql/20261217_02yr8f_c7a_embudo_cobros_prueba.sql
-- cambia: public.conta_recobro_aviso · prueba: supabase/staging/sql/20261217_02yr8f_c7a_embudo_cobros_prueba.sql
-- cambia: public.conta_cliente_suspension · prueba: supabase/staging/sql/20261217_02yr8f_c7a_embudo_cobros_prueba.sql
-- cambia: public.conta_crm_registro · prueba: supabase/staging/sql/20261217_02yr8f_c7a_embudo_cobros_prueba.sql
--
-- C7a · Plan «Enero de Anny desde Sumied» (Julio, 16/12; maqueta aprobada por Julio el 17/12): el cobro, en el CRM.
-- Una tarjeta por NOTA DE CARGO (conta_recibo con número) en el embudo «Cobros», que se mueve sola con lo que ya pasa
-- en Sumied (nota emitida, cargo en GoCardless, cobrado, devuelto, vuelto a pasar, avisos de impagado, suspensión) y
-- una tarea automática al devolverse, con sus pasos, que se cierra sola al cobrarse. Nada a medida de QBO:
--
--   · Por EMPRESA, apagado de serie (conta_crm_cobro_ajuste): lo enciende un administrador, que elige quién recibe las
--     tareas y en cuántos días hábiles vencen. Encender trae las notas que ya hay; apagar deja las tarjetas como están.
--   · El objeto «Cobro», su embudo y sus pasos se crean por CUENTA la primera vez que una empresa lo enciende
--     (_conta_crm_cobros_preparar). Los nombres, colores y días de cada paso los cambia el despacho como los de cualquier
--     embudo: el movimiento va por la CLAVE del paso, no por su nombre.
--   · La tarjeta la mueve Cobros: a mano solo se cambia quién la lleva (disparador conta_crm_registro_cobros_guarda).
--     Lleva externo_crm 'sumied_cobros' para que no entre en el reparto de fichas nuevas (cola), sin externo_id, así que
--     el candado de lo copiado de Bitrix no la toca.
--   · Engancha lo que existe, sin duplicar: el estado de la nota (G05/C1–C6), conta_recibo_evento, conta_recobro_aviso
--     (avisos 1, 2, 3) y conta_cliente_suspension (SUS1, que además pausa la tarea como las demás).
--   · Si algo del CRM falla, el cobro sigue: cada disparador lo envuelve en su propio bloque y solo deja un aviso en el
--     registro de Postgres.
--
-- Nada en el camino del pedido. Nada a Bitrix. No cambia ninguna fila que exista al aplicarse (todo nace apagado).
-- Vuelta atrás: supabase/vuelta-atras/20261217T0920_02yr8f_c7a_embudo_cobros.down.sql

-- ── 1. El ajuste por empresa ───────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_crm_cobro_ajuste (
  company_id uuid primary key references public.company(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  encendido boolean not null default false,
  -- Quién recibe la tarea de un cargo devuelto (y lleva la tarjeta). Null = sin asignar (sale en Tareas para repartir).
  tarea_para uuid,
  tarea_dias int not null default 2 check (tarea_dias between 0 and 30),
  cambiado_at timestamptz,
  cambiado_por uuid,
  cambiado_nombre text
);
create index if not exists conta_crm_cobro_ajuste_cuenta_idx on public.conta_crm_cobro_ajuste (account_id);
comment on table public.conta_crm_cobro_ajuste is
  'C7a · El embudo «Cobros» del CRM por empresa: encendido (apagado de serie), quién recibe la tarea de un devuelto y en cuántos días hábiles vence. Se cambia con conta_crm_cobro_ajuste_guardar (solo administradores).';
alter table public.conta_crm_cobro_ajuste enable row level security;
drop policy if exists conta_crm_cobro_ajuste_leer on public.conta_crm_cobro_ajuste;
create policy conta_crm_cobro_ajuste_leer on public.conta_crm_cobro_ajuste for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
revoke insert, update, delete on public.conta_crm_cobro_ajuste from anon, authenticated;

-- Una tarjeta por nota.
create unique index if not exists conta_crm_registro_cobro_nota_key on public.conta_crm_registro ((datos ->> 'recibo_id'))
  where externo_crm = 'sumied_cobros';

-- ── 2. El objeto, el embudo y los pasos de una cuenta ──────────────────────────────────────────────────────────────
-- Las claves son el contrato (el movimiento va por ellas); nombre, color y días los cambia el despacho.
create or replace function public._conta_crm_cobros_pasos()
returns table (clave text, nombre text, orden int, color text, dias_max int, cierre text)
language sql immutable set search_path = public as $$
  values ('por_cargar', 'Por cargar', 10, '#8A8A84', null::int, null::text),
         ('cargado', 'Cargado', 20, '#3B6FD4', 10, null),
         ('cobrado', 'Cobrado', 30, '#1E8A4C', null, 'ganado'),
         ('devuelto', 'Devuelto', 40, '#C0392B', 3, null),
         ('vuelto_a_pasar', 'Vuelto a pasar', 50, '#3B6FD4', 10, null),
         ('aviso_1', 'Aviso 1', 60, '#D08A00', 7, null),
         ('aviso_2_3', 'Aviso 2 · 3', 70, '#D06A00', 7, null),
         ('suspendido', 'Suspendido', 80, '#8E1B12', null, null),
         ('cerrado', 'Cerrado', 90, '#1E8A4C', null, 'ganado'),
         ('anulado', 'Anulada', 100, '#8A8A84', null, 'perdido')
$$;

create or replace function public._conta_crm_cobros_preparar(p_cuenta uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_obj uuid; v_emb uuid;
begin
  insert into public.conta_crm_objeto (account_id, clave, nombre, nombre_plural, icono, modulo, orden)
  values (p_cuenta, 'cobro', 'Cobro', 'Cobros', 'euro', 'cobros', 90)
  on conflict (account_id, clave) do nothing;
  select id into v_obj from public.conta_crm_objeto where account_id = p_cuenta and clave = 'cobro';
  insert into public.conta_crm_embudo (account_id, objeto_id, clave, nombre, orden)
  values (p_cuenta, v_obj, 'cobros', 'Cobros', 0)
  on conflict (objeto_id, clave) do nothing;
  select id into v_emb from public.conta_crm_embudo where objeto_id = v_obj and clave = 'cobros';
  insert into public.conta_crm_paso (account_id, embudo_id, clave, nombre, orden, color, dias_max, cierre)
  select p_cuenta, v_emb, p.clave, p.nombre, p.orden, p.color, p.dias_max, p.cierre from public._conta_crm_cobros_pasos() p
  on conflict (embudo_id, clave) do nothing;
  return v_emb;
end $$;
revoke all on function public._conta_crm_cobros_preparar(uuid) from public, anon, authenticated;

-- ── 3. En qué paso está una nota ───────────────────────────────────────────────────────────────────────────────────
-- La vara es la de siempre: el estado de la nota (G05), sus eventos, los avisos de impagado enviados al cliente desde
-- que se devolvió y la suspensión viva del cliente en esa empresa.
create or replace function public._conta_crm_cobro_paso(p_recibo uuid)
returns text language plpgsql stable security definer set search_path = public as $$
declare v_r public.conta_recibo; v_dev timestamptz; v_n int;
begin
  select * into v_r from public.conta_recibo where id = p_recibo;
  if v_r.id is null or v_r.numero is null then return null; end if;
  if v_r.estado = 'cancelado' then return 'anulado'; end if;
  if v_r.estado = 'preparado' then return 'por_cargar'; end if;
  if v_r.estado in ('enviado', 'en_el_banco') then
    return case when exists (select 1 from public.conta_recibo_evento e where e.recibo_id = v_r.id and e.tipo = 'pasado_de_nuevo')
                then 'vuelto_a_pasar' else 'cargado' end;
  end if;
  if v_r.estado in ('cobrado', 'facturado') then
    return case when exists (select 1 from public.conta_recibo_evento e where e.recibo_id = v_r.id and e.tipo in ('devuelto', 'retrocedido'))
                then 'cerrado' else 'cobrado' end;
  end if;
  if v_r.estado in ('devuelto', 'retrocedido') then
    if exists (select 1 from public.conta_cliente_suspension s
                where s.company_id = v_r.company_id and s.party_id = v_r.party_id and s.levantada_at is null) then
      return 'suspendido';
    end if;
    select max(e.cuando) into v_dev from public.conta_recibo_evento e where e.recibo_id = v_r.id and e.tipo in ('devuelto', 'retrocedido');
    select max(a.n) into v_n from public.conta_recobro_aviso a
     where a.company_id = v_r.company_id and a.estado = 'enviado' and a.creado_at >= coalesce(v_dev, v_r.updated_at)
       and exists (select 1 from public.conta_recibo_control c where c.id = a.recibo_id and c.party_id = v_r.party_id);
    return case when coalesce(v_n, 0) >= 2 then 'aviso_2_3' when v_n = 1 then 'aviso_1' else 'devuelto' end;
  end if;
  return null;
end $$;
revoke all on function public._conta_crm_cobro_paso(uuid) from public, anon, authenticated;

-- Días hábiles (lunes a viernes) desde hoy, en Madrid, a las 18:00.
create or replace function public._conta_crm_cobro_vence(p_dias int)
returns timestamptz language plpgsql stable set search_path = public as $$
declare v date := (now() at time zone 'Europe/Madrid')::date; k int := 0;
begin
  while k < greatest(p_dias, 0) loop
    v := v + 1;
    if extract(isodow from v) < 6 then k := k + 1; end if;
  end loop;
  return (v + time '18:00') at time zone 'Europe/Madrid';
end $$;

-- ── 4. Poner la tarjeta de una nota en su sitio (y la tarea del devuelto) ──────────────────────────────────────────
create or replace function public._conta_crm_cobro_sincronizar(p_recibo uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_r public.conta_recibo; v_aj public.conta_crm_cobro_ajuste; v_emb uuid; v_obj uuid; v_clave text; v_paso uuid;
  v_reg public.conta_crm_registro; v_antes text; v_cliente text; v_titulo text; v_origen text; v_tarea uuid; v_importe numeric;
  v_grupo constant text[] := array['devuelto', 'aviso_1', 'aviso_2_3', 'suspendido'];
begin
  select * into v_r from public.conta_recibo where id = p_recibo;
  if v_r.id is null or v_r.numero is null then return; end if;
  select * into v_aj from public.conta_crm_cobro_ajuste where company_id = v_r.company_id;
  if v_aj.company_id is null or not v_aj.encendido then return; end if;

  v_clave := public._conta_crm_cobro_paso(v_r.id);
  if v_clave is null then return; end if;
  v_emb := public._conta_crm_cobros_preparar(v_r.account_id);
  select objeto_id into v_obj from public.conta_crm_embudo where id = v_emb;
  select id into v_paso from public.conta_crm_paso where embudo_id = v_emb and clave = v_clave;
  if v_paso is null then raise exception 'Al embudo de Cobros le falta el paso «%».', v_clave; end if;
  select name into v_cliente from public.party where id = v_r.party_id;
  v_importe := round(coalesce(v_r.cobrar_cent, v_r.total_cent, 0) / 100.0, 2);
  v_titulo := left(v_r.numero || ' · ' || coalesce(nullif(trim(v_cliente), ''), 'Cliente'), 200);

  v_origen := current_setting('conta_crm.origen', true);
  perform set_config('conta_crm.origen', 'cobros', true);
  begin
    select * into v_reg from public.conta_crm_registro
     where externo_crm = 'sumied_cobros' and datos ->> 'recibo_id' = v_r.id::text;
    if v_reg.id is null then
      insert into public.conta_crm_registro (account_id, objeto_id, embudo_id, paso_id, titulo, responsable_id, importe, origen,
                                             party_id, externo_crm, datos)
      values (v_r.account_id, v_obj, v_emb, v_paso, v_titulo, v_aj.tarea_para, v_importe, 'cobros', v_r.party_id, 'sumied_cobros',
              jsonb_build_object('recibo_id', v_r.id, 'company_id', v_r.company_id, 'numero', v_r.numero, 'mes', v_r.mes,
                                 'cargo_el', v_r.cargo_el, 'motivo', v_r.motivo_devolucion))
      returning * into v_reg;
      v_antes := null;
    else
      select p.clave into v_antes from public.conta_crm_paso p where p.id = v_reg.paso_id;
      update public.conta_crm_registro
         set paso_id = v_paso, titulo = v_titulo, importe = v_importe, party_id = v_r.party_id,
             datos = datos || jsonb_build_object('numero', v_r.numero, 'mes', v_r.mes, 'cargo_el', v_r.cargo_el, 'motivo', v_r.motivo_devolucion)
       where id = v_reg.id
         and (paso_id is distinct from v_paso or titulo is distinct from v_titulo or importe is distinct from v_importe
              or datos ->> 'cargo_el' is distinct from v_r.cargo_el::text or datos ->> 'motivo' is distinct from v_r.motivo_devolucion);
    end if;

    -- Entra en el recobro: una tarea con sus pasos (una sola abierta por tarjeta).
    if v_clave = 'devuelto' and (v_antes is null or not (v_antes = any (v_grupo)))
       and not exists (select 1 from public.conta_crm_tarea t where t.registro_id = v_reg.id and 'cobro_devuelto' = any (t.etiquetas)
                          and t.padre_id is null and coalesce(t.estado, 'pendiente') not in ('hecha', 'cancelada')) then
      insert into public.conta_crm_tarea (account_id, registro_id, party_id, titulo, detalle, vence_at, responsable_id, etiquetas, prioridad)
      values (v_r.account_id, v_reg.id, v_r.party_id,
              left('Devuelto ' || v_r.numero || ' · ' || coalesce(nullif(trim(v_cliente), ''), 'Cliente') || ' · '
                   || replace(to_char(v_importe, 'FM999999990.00'), '.', ',') || ' €', 200),
              'El banco ha devuelto el cargo de la nota ' || v_r.numero || coalesce(' (motivo ' || nullif(v_r.motivo_devolucion, '') || ')', '')
                || '. Se cierra sola cuando la nota se cobre o se pague por otra vía.',
              public._conta_crm_cobro_vence(v_aj.tarea_dias), v_aj.tarea_para, array['cobro_devuelto'], 3)
      returning id into v_tarea;
      insert into public.conta_crm_tarea (account_id, registro_id, party_id, padre_id, titulo, responsable_id, etiquetas, orden)
      select v_r.account_id, v_reg.id, v_r.party_id, v_tarea, x.t, v_aj.tarea_para, array['cobro_devuelto'], x.o
        from (values ('Llamar o escribir al cliente', 1), ('Volver a pasar el cargo (otro día) o mandar el enlace de pago', 2),
                     ('Anotar lo hablado', 3)) x(t, o);
    end if;

    -- Cobrada, cerrada o anulada: sus tareas del devuelto se cierran solas.
    if v_clave in ('cobrado', 'cerrado', 'anulado') then
      update public.conta_crm_tarea t set estado = case when v_clave = 'anulado' then 'cancelada' else 'hecha' end
       where t.registro_id = v_reg.id and 'cobro_devuelto' = any (t.etiquetas)
         and coalesce(t.estado, 'pendiente') not in ('hecha', 'cancelada');
    end if;
    perform set_config('conta_crm.origen', coalesce(v_origen, ''), true);
  exception when others then
    perform set_config('conta_crm.origen', coalesce(v_origen, ''), true);
    raise;
  end;
end $$;
revoke all on function public._conta_crm_cobro_sincronizar(uuid) from public, anon, authenticated;

-- El cobro nunca se para por el CRM.
create or replace function public._conta_crm_cobro_sincronizar_seguro(p_recibo uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public._conta_crm_cobro_sincronizar(p_recibo);
exception when others then
  raise warning 'C7a · No se ha podido mover la tarjeta de cobro del recibo %: %', p_recibo, sqlerrm;
end $$;
revoke all on function public._conta_crm_cobro_sincronizar_seguro(uuid) from public, anon, authenticated;

-- ── 5. Los disparadores (lo que ya pasa en Sumied mueve la tarjeta) ────────────────────────────────────────────────
create or replace function public._conta_crm_cobro_t_recibo()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.numero is not null then perform public._conta_crm_cobro_sincronizar_seguro(new.id); end if;
  return null;
end $$;
drop trigger if exists conta_recibo_crm_cobros on public.conta_recibo;
create trigger conta_recibo_crm_cobros after insert or update of estado, numero, gc_estado, cobrar_cent, cargo_el, motivo_devolucion
  on public.conta_recibo for each row execute function public._conta_crm_cobro_t_recibo();

create or replace function public._conta_crm_cobro_t_evento()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.tipo in ('pasado_de_nuevo', 'devuelto', 'retrocedido') then perform public._conta_crm_cobro_sincronizar_seguro(new.recibo_id); end if;
  return null;
end $$;
drop trigger if exists conta_recibo_evento_crm_cobros on public.conta_recibo_evento;
create trigger conta_recibo_evento_crm_cobros after insert on public.conta_recibo_evento
  for each row execute function public._conta_crm_cobro_t_evento();

-- Avisos y suspensión: las notas devueltas de ese cliente en esa empresa.
create or replace function public._conta_crm_cobro_cliente(p_company uuid, p_party uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if p_company is null or p_party is null then return; end if;
  if not exists (select 1 from public.conta_crm_cobro_ajuste a where a.company_id = p_company and a.encendido) then return; end if;
  for v in select r.id from public.conta_recibo r
            where r.company_id = p_company and r.party_id = p_party and r.numero is not null and r.estado in ('devuelto', 'retrocedido') loop
    perform public._conta_crm_cobro_sincronizar_seguro(v);
  end loop;
end $$;
revoke all on function public._conta_crm_cobro_cliente(uuid, uuid) from public, anon, authenticated;

create or replace function public._conta_crm_cobro_t_aviso()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.estado = 'enviado' then
    perform public._conta_crm_cobro_cliente(new.company_id, (select c.party_id from public.conta_recibo_control c where c.id = new.recibo_id));
  end if;
  return null;
exception when others then
  raise warning 'C7a · Aviso %: %', new.id, sqlerrm;
  return null;
end $$;
drop trigger if exists conta_recobro_aviso_crm_cobros on public.conta_recobro_aviso;
create trigger conta_recobro_aviso_crm_cobros after insert or update of estado on public.conta_recobro_aviso
  for each row execute function public._conta_crm_cobro_t_aviso();

create or replace function public._conta_crm_cobro_t_suspension()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public._conta_crm_cobro_cliente(new.company_id, new.party_id);
  return null;
exception when others then
  raise warning 'C7a · Suspensión %: %', new.id, sqlerrm;
  return null;
end $$;
drop trigger if exists conta_cliente_suspension_crm_cobros on public.conta_cliente_suspension;
create trigger conta_cliente_suspension_crm_cobros after insert or update of levantada_at on public.conta_cliente_suspension
  for each row execute function public._conta_crm_cobro_t_suspension();

-- ── 6. La tarjeta la mueve Cobros: a mano, solo quién la lleva ─────────────────────────────────────────────────────
create or replace function public._conta_crm_cobro_guarda()
returns trigger language plpgsql set search_path = public as $$
declare v_libres constant text[] := array['responsable_id', 'equipo', 'ultima_actividad_at', 'actualizado_at', 'busca', 'paso_desde',
                                          'archivado_por', 'cola_id', 'asignado_motivo'];
begin
  if old.externo_crm is distinct from 'sumied_cobros' or public._conta_crm_origen() = 'cobros' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'UPDATE' and (to_jsonb(new) - v_libres) = (to_jsonb(old) - v_libres) then return new; end if;
  raise exception 'Esta tarjeta la mueve Cobros: cambia la nota en Revisar el cobro. Aquí solo se cambia quién la lleva.'
    using errcode = '42501';
end $$;
drop trigger if exists conta_crm_registro_cobros_guarda on public.conta_crm_registro;
create trigger conta_crm_registro_cobros_guarda before update or delete on public.conta_crm_registro
  for each row execute function public._conta_crm_cobro_guarda();

-- ── 7. El ajuste, desde la pantalla ────────────────────────────────────────────────────────────────────────────────
create or replace function public.conta_crm_cobro_ajuste_leer(p_company uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid; v_aj public.conta_crm_cobro_ajuste;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  select * into v_aj from public.conta_crm_cobro_ajuste where company_id = p_company;
  return jsonb_build_object('encendido', coalesce(v_aj.encendido, false), 'tarea_para', v_aj.tarea_para,
    'tarea_para_nombre', (select nullif(trim(u.display_name), '') from public.user_profiles u where u.user_id = v_aj.tarea_para and u.account_id = v_cuenta limit 1),
    'tarea_dias', coalesce(v_aj.tarea_dias, 2), 'cambiado_at', v_aj.cambiado_at, 'cambiado_nombre', v_aj.cambiado_nombre,
    'puede_cambiar', public.current_user_is_admin_of(v_cuenta));
end $$;
revoke all on function public.conta_crm_cobro_ajuste_leer(uuid) from public, anon;
grant execute on function public.conta_crm_cobro_ajuste_leer(uuid) to authenticated;

create or replace function public.conta_crm_cobro_ajuste_guardar(p_company uuid, p_datos jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_para uuid; v_dias int; v_enc boolean; v_antes boolean; v uuid; v_n int := 0;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_of(v_cuenta) then
    raise exception 'Solo un administrador enciende el embudo de Cobros o cambia a quién van sus tareas.' using errcode = '42501';
  end if;
  v_enc := coalesce((p_datos ->> 'encendido')::boolean, false);
  v_para := nullif(p_datos ->> 'tarea_para', '')::uuid;
  v_dias := coalesce((p_datos ->> 'tarea_dias')::int, 2);
  if v_dias not between 0 and 30 then raise exception 'Los días para la tarea van de 0 a 30.' using errcode = '22023'; end if;
  if v_para is not null and not exists (select 1 from public.user_profiles x where x.user_id = v_para and x.account_id = v_cuenta and x.active) then
    raise exception 'Esa persona no está en esta cuenta.' using errcode = '22023';
  end if;
  select encendido into v_antes from public.conta_crm_cobro_ajuste where company_id = p_company;
  insert into public.conta_crm_cobro_ajuste as t (company_id, account_id, encendido, tarea_para, tarea_dias, cambiado_at, cambiado_por, cambiado_nombre)
  values (p_company, v_cuenta, v_enc, v_para, v_dias, now(), auth.uid(), public.conta_nombre_actor())
  on conflict (company_id) do update set encendido = excluded.encendido, tarea_para = excluded.tarea_para, tarea_dias = excluded.tarea_dias,
    cambiado_at = excluded.cambiado_at, cambiado_por = excluded.cambiado_por, cambiado_nombre = excluded.cambiado_nombre;
  -- Al encender, entran las notas que ya hay; las que ya están devueltas reciben también su tarea.
  if v_enc and not coalesce(v_antes, false) then
    perform public._conta_crm_cobros_preparar(v_cuenta);
    for v in select r.id from public.conta_recibo r where r.company_id = p_company and r.numero is not null order by r.numero loop
      perform public._conta_crm_cobro_sincronizar(v);
      v_n := v_n + 1;
    end loop;
  end if;
  return public.conta_crm_cobro_ajuste_leer(p_company) || jsonb_build_object('traidas', v_n);
end $$;
revoke all on function public.conta_crm_cobro_ajuste_guardar(uuid, jsonb) from public, anon;
grant execute on function public.conta_crm_cobro_ajuste_guardar(uuid, jsonb) to authenticated;
