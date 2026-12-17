-- supabase/migrations/20261217T1330_3gckb2_c7b2_recobro_solo.sql
--
-- cambia: public._conta_recobro_auto_motivo · prueba: supabase/staging/sql/20261217_3gckb2_c7b2_recobro_solo_prueba.sql
-- cambia: public._conta_recobro_auto_pendientes · prueba: supabase/staging/sql/20261217_3gckb2_c7b2_recobro_solo_prueba.sql
-- cambia: public.conta_recobro_auto_estado · prueba: supabase/staging/sql/20261217_3gckb2_c7b2_recobro_solo_prueba.sql
-- cambia: public._conta_crm_cobro_sincronizar · prueba: supabase/staging/sql/20261217_3gckb2_c7b2_recobro_solo_prueba.sql
--
-- C7b · PR 2 · Plan «Enero de Anny desde Sumied» (Julio, 17/12: «las tareas de devueltos han de hacer saltar el proceso de los
-- 3 avisos más la desconexión, además de a su responsable»; 12:11: «el aviso 1 sale solo»; 11:58: «Factura pendiente»).
--
--   1. EL RECOBRO ARRANCA SOLO. Con el interruptor de siempre (conta_recobro_ajuste.avisos_solos) y el cerrojo de envío real
--      (reclamar_solo + secreto RECOBRO_ENVIO_REAL, que sigue mirando la edge), más un segundo interruptor por empresa, APAGADO de
--      serie: conta_recobro_ajuste.primer_aviso_desde (fecha). Encendido, el aviso 1 de un recibo DEVUELTO sale solo en la pasada de
--      las 9:00 siguiente, y el 2.º y el 3.º con el calendario de siempre. Solo recibos devueltos desde esa fecha: lo que ya estaba
--      devuelto antes sigue como estaba (lo manda una persona). La SUSPENSIÓN la sigue confirmando una persona (#1177).
--   2. LA TAREA DEL DEVUELTO llega también al responsable del cliente (el de su ficha en el CRM): colaborador de la tarea y aviso
--      en la campana, además de a quien lleva Cobros (tarea_para).
--   3. «FACTURA PENDIENTE» en la tarjeta (datos.factura_pendiente, factura_debia_salir, factura_tarde) para una nota cobrada sin
--      factura; y un reloj diario (_conta_crm_cobro_factura_vigilar) que, pasado un día hábil sin factura, marca «tarde» y avisa
--      una vez a quien lleva Cobros y al responsable del cliente. Días hábiles = lunes a viernes (como la tarea del devuelto).
--
-- Cambia en caliente cuatro funciones (con respaldo; la vuelta atrás las restaura byte a byte) y AÑADE una columna que admite
-- nulos, funciones nuevas y un reloj. No cambia ninguna fila que exista. Nada en el camino del pedido. Nada a Bitrix.
-- Vuelta atrás: supabase/vuelta-atras/20261217T1330_3gckb2_c7b2_recobro_solo.down.sql

-- ── 1 · El segundo interruptor ────────────────────────────────────────────────────────────────────────────────────
alter table public.conta_recobro_ajuste add column if not exists primer_aviso_desde date;
comment on column public.conta_recobro_ajuste.primer_aviso_desde is
  'C7b2 · El aviso 1 de un recibo devuelto desde este día sale solo (además de avisos_solos y los cerrojos de envío real). Null: lo manda una persona.';

create or replace function public.conta_recobro_primer_aviso_solo(p_company uuid, p_encendido boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_quien text := public.conta_nombre_actor(); v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_antes date;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_of(v_cuenta) then
    raise exception 'Solo un administrador de la cuenta enciende o apaga el primer aviso automático.' using errcode = '42501';
  end if;
  select primer_aviso_desde into v_antes from public.conta_recobro_ajuste where company_id = p_company;
  insert into public.conta_recobro_ajuste (company_id, account_id, primer_aviso_desde, cambiado_at, cambiado_por)
  values (p_company, v_cuenta, case when p_encendido then v_hoy end, now(), v_quien)
  on conflict (company_id) do update set primer_aviso_desde = case when p_encendido then coalesce(conta_recobro_ajuste.primer_aviso_desde, v_hoy) end,
                                         cambiado_at = now(), cambiado_por = v_quien;
  return jsonb_build_object('primer_aviso_desde', case when p_encendido then coalesce(v_antes, v_hoy) end,
    'frase', case when p_encendido
      then 'Encendido: los recibos que se devuelvan desde hoy reciben el aviso 1 solos a las 9:00 (con «Mandar solos los siguientes avisos» encendido). La suspensión la sigue confirmando una persona.'
      else 'Apagado: el aviso 1 lo vuelve a mandar una persona.' end);
end $$;
revoke all on function public.conta_recobro_primer_aviso_solo(uuid, boolean) from public, anon;
grant execute on function public.conta_recobro_primer_aviso_solo(uuid, boolean) to authenticated;

-- ── 2 · La pasada de cada mañana: el aviso 1 de los devueltos ─────────────────────────────────────────────────────
select public._respaldar_funcion('public._conta_recobro_auto_motivo(uuid)', '20261217T1330_3gckb2_c7b2_recobro_solo');
create or replace function public._conta_recobro_auto_motivo(p_recibo uuid)
returns text language plpgsql stable security definer set search_path = public as $$
declare
  r public.conta_recibo_control; a public.conta_recobro_ajuste; v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  v_de int; v_hechos int; v_primero timestamptz; v_ultimo timestamptz; v_quien_primero uuid; v_toca date; v_desde date;
  v_parada text; v_fecha date; v_recibos uuid[]; v_nombre_primero text;
begin
  select * into r from public.conta_recibo_control where id = p_recibo;
  if r.id is null then return 'El recibo no está.'; end if;
  select * into a from public.conta_recobro_ajuste where company_id = r.company_id;
  if not coalesce(a.avisos_solos, false) then return 'Los avisos automáticos están apagados en esta empresa.'; end if;
  if not coalesce(a.reclamar_solo, false) then return '«Enviar los avisos a clientes» está apagado.'; end if;
  if r.estado in ('pagado', 'incobrable', 'anulado') then return format('El recibo ya no se reclama (%s).', r.estado); end if;

  -- Los recibos del cliente en esta empresa (sin cliente, solo éste).
  select coalesce(array_agg(x.id), array[r.id]) into v_recibos from public.conta_recibo_control x
   where x.company_id = r.company_id and x.party_id = r.party_id;
  if not (r.id = any(v_recibos)) then v_recibos := v_recibos || r.id; end if;

  select p.parada into v_parada from public.conta_recobro_parada p where p.recibo_id = any(v_recibos)
   order by (p.parada = 'dice_que_ha_pagado') desc limit 1;
  if v_parada = 'dice_que_ha_pagado' then return 'El cliente dice que ha pagado: se espera a ver el dinero.'; end if;
  if v_parada is not null then return 'Los avisos de este cliente están en pausa.'; end if;
  if exists (select 1 from public.conta_recobro_suspension s where s.recibo_id = p_recibo and s.estado = 'enviado') then
    return 'Ya tiene el servicio suspendido.';
  end if;

  v_de := coalesce(a.avisos, 3);
  select count(*), min(v.creado_at), max(v.creado_at) into v_hechos, v_primero, v_ultimo
    from public.conta_recobro_aviso v where v.recibo_id = p_recibo and v.estado = 'enviado';
  -- C7b2 · El primer aviso sale solo, si la empresa lo encendió (primer_aviso_desde) y el recibo se devolvió desde entonces.
  if v_hechos = 0 then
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
  end if;
  if v_hechos >= v_de then return 'Ya salieron todos los avisos: la suspensión la confirma una persona.'; end if;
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

  -- El calendario (recobro.ts): cadaDias después del último y nunca antes de su día desde el devuelto.
  v_toca := greatest((v_ultimo at time zone 'Europe/Madrid')::date + coalesce(a.cada_dias, 3),
                     coalesce(r.devuelto_el + v_hechos * coalesce(a.cada_dias, 3), date '2000-01-01'));
  if v_toca > v_hoy then return format('Aún no toca: el aviso %s sale el %s.', v_hechos + 1, to_char(v_toca, 'DD/MM')); end if;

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
   where x.id = any(v_recibos) and coalesce(x.cobrado_cent, 0) > 0 and x.cobrado_el >= v_desde;
  if v_fecha is not null then return format('GoCardless le ha cobrado algo el %s: lo mira una persona.', to_char(v_fecha, 'DD/MM')); end if;

  if public._conta_recobro_tope(r.id) <= 0 then return 'Ya no debe nada.'; end if;
  if public._conta_recobro_correo_de(r.party_id, r.company_id)->>'correo' is null then
    return 'El cliente no tiene correo ni en su ficha, ni en GoCardless ni en Bitrix24.';
  end if;
  return null;
end $$;
revoke all on function public._conta_recobro_auto_motivo(uuid) from public, anon, authenticated;

select public._respaldar_funcion('public._conta_recobro_auto_pendientes()', '20261217T1330_3gckb2_c7b2_recobro_solo');
create or replace function public._conta_recobro_auto_pendientes()
returns table (recibo_id uuid, company_id uuid, account_id uuid, cliente text, n integer, motivo text)
language plpgsql stable security definer set search_path = public as $$
begin
  return query
  with vivos as (
    select v.recibo_id, count(*)::int hechos from public.conta_recobro_aviso v
      join public.conta_recobro_ajuste a on a.company_id = v.company_id and coalesce(a.avisos_solos, false)
     where v.estado = 'enviado' group by v.recibo_id having count(*) < max(coalesce(a.avisos, 3))
    union all
    -- C7b2 · Los devueltos sin ningún aviso, en las empresas con el primer aviso automático encendido.
    select c.id, 0 from public.conta_recibo_control c
      join public.conta_recobro_ajuste a on a.company_id = c.company_id and coalesce(a.avisos_solos, false) and a.primer_aviso_desde is not null
     where c.estado = 'devuelto' and c.devuelto_el >= a.primer_aviso_desde
       and not exists (select 1 from public.conta_recobro_aviso v where v.recibo_id = c.id and v.estado = 'enviado')
  )
  select r.id, r.company_id, r.account_id,
         coalesce(nullif(btrim(f.legal_name), ''), nullif(btrim(p.name), ''), 'Cliente sin nombre'),
         vv.hechos + 1, public._conta_recobro_auto_motivo(r.id)
    from vivos vv join public.conta_recibo_control r on r.id = vv.recibo_id
    left join public.party p on p.id = r.party_id left join public.customer_fiscal f on f.party_id = r.party_id
   where r.estado not in ('pagado', 'incobrable', 'anulado')
   order by r.company_id, 4;
end $$;
revoke all on function public._conta_recobro_auto_pendientes() from public, anon, authenticated;
grant execute on function public._conta_recobro_auto_pendientes() to service_role;

select public._respaldar_funcion('public.conta_recobro_auto_estado(uuid)', '20261217T1330_3gckb2_c7b2_recobro_solo');
create or replace function public.conta_recobro_auto_estado(p_company uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid; a public.conta_recobro_ajuste; u public.conta_recobro_auto_pasada;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  select * into a from public.conta_recobro_ajuste where company_id = p_company;
  select * into u from public.conta_recobro_auto_pasada where company_id = p_company order by at desc limit 1;
  return jsonb_build_object('encendido', coalesce(a.avisos_solos, false), 'cambiado_at', a.avisos_solos_at, 'cambiado_por', a.avisos_solos_por, 'primer_aviso_desde', a.primer_aviso_desde,
    'ultima', case when u.id is null then null else jsonb_build_object('at', u.at, 'enviados', u.enviados, 'sin_enviar', u.sin_enviar, 'detalle', u.detalle) end);
end $$;
revoke all on function public.conta_recobro_auto_estado(uuid) from public, anon;
grant execute on function public.conta_recobro_auto_estado(uuid) to authenticated;

-- ── 3 · Piezas de la tarjeta ──────────────────────────────────────────────────────────────────────────────────────
-- Responsable del cliente: quien lleva su ficha en el CRM (la más antigua viva con responsable que no sea una tarjeta de Cobros).
create or replace function public._conta_crm_cobro_responsable(p_cuenta uuid, p_party uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select r.responsable_id from public.conta_crm_registro r
   where r.account_id = p_cuenta and r.party_id = p_party and r.archivado_at is null and r.responsable_id is not null
     and r.externo_crm is distinct from 'sumied_cobros'
   order by r.creado_at limit 1
$$;
revoke all on function public._conta_crm_cobro_responsable(uuid, uuid) from public, anon, authenticated;

-- Día hábil (lunes a viernes) siguiente(s) a una fecha, y días hábiles entre dos (a, b].
create or replace function public._conta_crm_habil_mas(p_dia date, p_n int)
returns date language plpgsql immutable set search_path = public as $$
declare v date := p_dia; k int := 0;
begin
  while k < greatest(p_n, 0) loop v := v + 1; if extract(isodow from v) < 6 then k := k + 1; end if; end loop;
  return v;
end $$;
create or replace function public._conta_crm_habiles_entre(p_a date, p_b date)
returns int language sql immutable set search_path = public as $$
  select count(*)::int from generate_series(p_a + 1, p_b, interval '1 day') d where extract(isodow from d) < 6
$$;
revoke all on function public._conta_crm_habil_mas(date, int), public._conta_crm_habiles_entre(date, date) from public, anon, authenticated;

-- La marca «Factura pendiente»: nota cobrada sin factura; debía salir un día hábil después de verla cobrada; tarde si ya pasó.
create or replace function public._conta_crm_cobro_marca(p_recibo uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_r public.conta_recibo; v_pend boolean; v_debia date; v_hoy date := (now() at time zone 'Europe/Madrid')::date;
begin
  select * into v_r from public.conta_recibo where id = p_recibo;
  v_pend := coalesce(v_r.estado = 'cobrado' and v_r.invoice_id is null, false);
  v_debia := case when v_pend and v_r.cobrado_visto_at is not null
                  then public._conta_crm_habil_mas((v_r.cobrado_visto_at at time zone 'Europe/Madrid')::date, 1) end;
  return jsonb_build_object('factura_pendiente', v_pend, 'factura_debia_salir', v_debia,
                            'factura_tarde', coalesce(v_debia is not null and public._conta_crm_habiles_entre(v_debia, v_hoy) >= 1, false));
end $$;
revoke all on function public._conta_crm_cobro_marca(uuid) from public, anon, authenticated;

-- ── 4 · Poner la tarjeta de una nota en su sitio: ahora con la marca y la tarea para el responsable ─────────────────
select public._respaldar_funcion('public._conta_crm_cobro_sincronizar(uuid)', '20261217T1330_3gckb2_c7b2_recobro_solo');
create or replace function public._conta_crm_cobro_sincronizar(p_recibo uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_r public.conta_recibo; v_aj public.conta_crm_cobro_ajuste; v_emb uuid; v_obj uuid; v_clave text; v_paso uuid;
  v_reg public.conta_crm_registro; v_antes text; v_cliente text; v_titulo text; v_origen text; v_tarea uuid; v_importe numeric;
  v_marca jsonb; v_resp uuid;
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

  v_marca := public._conta_crm_cobro_marca(v_r.id);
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
                                 'cargo_el', v_r.cargo_el, 'motivo', v_r.motivo_devolucion) || v_marca)
      returning * into v_reg;
      v_antes := null;
    else
      select p.clave into v_antes from public.conta_crm_paso p where p.id = v_reg.paso_id;
      update public.conta_crm_registro
         set paso_id = v_paso, titulo = v_titulo, importe = v_importe, party_id = v_r.party_id,
             datos = datos || jsonb_build_object('numero', v_r.numero, 'mes', v_r.mes, 'cargo_el', v_r.cargo_el, 'motivo', v_r.motivo_devolucion) || v_marca
       where id = v_reg.id
         and (paso_id is distinct from v_paso or titulo is distinct from v_titulo or importe is distinct from v_importe
              or datos ->> 'cargo_el' is distinct from v_r.cargo_el::text or datos ->> 'motivo' is distinct from v_r.motivo_devolucion
              or datos -> 'factura_pendiente' is distinct from v_marca -> 'factura_pendiente'
              or datos -> 'factura_tarde' is distinct from v_marca -> 'factura_tarde'
              or datos -> 'factura_debia_salir' is distinct from v_marca -> 'factura_debia_salir');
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
      -- C7b2 · La tarea llega TAMBIÉN al responsable del cliente (colaborador, con aviso), además de a quien lo lleva en Cobros.
      v_resp := public._conta_crm_cobro_responsable(v_r.account_id, v_r.party_id);
      if v_resp is not null and v_resp is distinct from v_aj.tarea_para then
        insert into public.conta_crm_tarea_persona (tarea_id, user_id, account_id, papel, puesto_por)
        values (v_tarea, v_resp, v_r.account_id, 'colaborador', null) on conflict (tarea_id, user_id) do nothing;
        perform public._conta_crm_avisar(v_r.account_id, v_resp,
          'Cobro devuelto de tu cliente: ' || v_r.numero || ' · ' || coalesce(nullif(trim(v_cliente), ''), 'Cliente'), 'tarea', v_tarea, v_reg.id);
      end if;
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

-- ── 5 · El reloj de «factura tarde»: cada día laborable a las 9:30 de Madrid (7:30 y 8:30 UTC; solo corre si en Madrid son las 9) ─
create or replace function public._conta_crm_cobro_factura_vigilar()
returns int language plpgsql security definer set search_path = public as $$
declare g record; v_aj public.conta_crm_cobro_ajuste; v_resp uuid; v_n int := 0; v_origen text; v_cli text; v_txt text;
begin
  for g in select r.id, r.account_id, r.party_id, r.titulo, (r.datos ->> 'recibo_id')::uuid recibo, (r.datos ->> 'company_id')::uuid company
             from public.conta_crm_registro r
            where r.externo_crm = 'sumied_cobros' and r.archivado_at is null and r.datos ->> 'factura_pendiente' = 'true' loop
    begin
      perform public._conta_crm_cobro_sincronizar_seguro(g.recibo);
      if not exists (select 1 from public.conta_crm_registro r where r.id = g.id and r.datos ->> 'factura_tarde' = 'true' and r.datos ->> 'factura_aviso_at' is null) then continue; end if;
      select * into v_aj from public.conta_crm_cobro_ajuste where company_id = g.company;
      v_resp := public._conta_crm_cobro_responsable(g.account_id, g.party_id);
      v_txt := 'Factura pendiente: ' || g.titulo || ' se cobró y lleva más de un día hábil sin factura.';
      v_origen := current_setting('conta_crm.origen', true);
      perform set_config('conta_crm.origen', 'cobros', true);
      update public.conta_crm_registro set datos = datos || jsonb_build_object('factura_aviso_at', now()) where id = g.id;
      perform set_config('conta_crm.origen', coalesce(v_origen, ''), true);
      perform public._conta_crm_avisar(g.account_id, v_aj.tarea_para, v_txt, 'registro', g.id, g.id);
      if v_resp is distinct from v_aj.tarea_para then perform public._conta_crm_avisar(g.account_id, v_resp, v_txt, 'registro', g.id, g.id); end if;
      v_n := v_n + 1;
    exception when others then
      perform set_config('conta_crm.origen', coalesce(v_origen, ''), true);
      raise warning 'C7b2 · Factura pendiente de %: %', g.titulo, sqlerrm;
    end;
  end loop;
  return v_n;
end $$;
revoke all on function public._conta_crm_cobro_factura_vigilar() from public, anon, authenticated;
grant execute on function public._conta_crm_cobro_factura_vigilar() to service_role;

do $$
begin
  if to_regclass('cron.job') is not null and exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-crm-cobro-factura-tarde') then perform cron.unschedule('conta-crm-cobro-factura-tarde'); end if;
    perform cron.schedule('conta-crm-cobro-factura-tarde', '30 7,8 * * 1-5', $cron$select public._conta_crm_cobro_factura_vigilar() where extract(hour from (now() at time zone 'Europe/Madrid')) = 9$cron$);
  end if;
end $$;
