-- supabase/migrations/20261219T1130_rs1_camino_por_motivo.sql
-- cambia: public._conta_recobro_auto_motivo · prueba: supabase/staging/sql/20261219_rs1_camino_por_motivo_prueba.sql
-- cambia: public._conta_recibo_devuelto_opciones · prueba: supabase/staging/sql/20261219_rs1_camino_por_motivo_prueba.sql
--
-- RS1 · Sistema de recobro (Julio, 19/12, «OK» al plan): cada devolución se trata según su MOTIVO. Tres caminos por la causa de
-- GoCardless (conta_gc_cobro.causa): despiste (sin saldo…), cuenta que ya no vale (cerrada, bloqueada, datos no válidos…) y
-- reclamado (el cliente lo reclamó a su banco o canceló la domiciliación). Lo que cambia, SOLO con el ajuste encendido:
--   · Reclamado: el primer aviso no sale solo (llama una persona). Lo demás, igual.
--   · Cuenta que no vale: «Volver a pasar» queda bloqueado con la frase de por qué (el cargo fallaría otra vez).
--   · El texto de serie del aviso 1 sale por camino (despiste / cuenta nueva): lo hace el código (camino.ts, textosAviso.ts).
-- APAGADO DE SERIE por empresa (conta_recobro_ajuste.camino_motivo; solo un administrador lo enciende): sin encender, ni una
-- cifra ni un aviso cambian. Lo ya decidido (avisos cada 3 días, suspensión, promesa, recargo, deuda anterior) no se toca.
--   CAMBIAN en caliente, misma firma, con respaldo: _conta_recobro_auto_motivo (CAL3, un bloque más) y _conta_recibo_devuelto_opciones
--   (C6, un caso más y el camino en el JSON). No cambia ninguna fila ni manda nada. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261219T1130_rs1_camino_por_motivo.down.sql

-- 1 · El interruptor, por empresa ----------------------------------------------------------------------------------------------
alter table public.conta_recobro_ajuste add column if not exists camino_motivo boolean;
alter table public.conta_recobro_ajuste add column if not exists camino_motivo_at timestamptz;
alter table public.conta_recobro_ajuste add column if not exists camino_motivo_por text;
comment on column public.conta_recobro_ajuste.camino_motivo is
  'RS1 · El recobro elige su camino según el motivo de la devolución (despiste, cuenta que no vale, reclamado). Null o false: apagado (de serie).';

-- 2 · El camino de una causa y de un recibo (la misma lista que supabase/functions/_shared/cobros/camino.ts) -------------------
create or replace function public._conta_recobro_camino_de_causa(p_causa text)
returns text language sql immutable set search_path = public as $$
  select case
    when p_causa in ('authorisation_disputed', 'refund_requested', 'mandate_cancelled') then 'reclamado'
    when p_causa in ('bank_account_closed', 'bank_account_disabled', 'account_blocked_for_any_financial_transaction', 'invalid_bank_details', 'mandate_expired', 'direct_debit_not_enabled') then 'cuenta'
    when p_causa in ('insufficient_funds', 'refer_to_payer', 'reason_not_specified') then 'despiste'
  end
$$;
revoke all on function public._conta_recobro_camino_de_causa(text) from public, anon, authenticated;
grant execute on function public._conta_recobro_camino_de_causa(text) to service_role;

-- El camino de un recibo (conta_recibo_control): el más grave de sus cuotas de GoCardless devueltas, también las arrastradas (la
-- misma regla que la pantalla, modelo.ts: lo prudente solo quita avisos, nunca añade).
-- Sin la causa en la línea, la del cobro. Sin causa conocida: null (el recobro de siempre).
create or replace function public._conta_recobro_camino_de(p_recibo uuid)
returns text language sql stable security definer set search_path = public as $$
  select (array_agg(q.c order by case q.c when 'reclamado' then 1 when 'cuenta' then 2 else 3 end))[1]
    from (
      select public._conta_recobro_camino_de_causa(coalesce(x->>'causa', (select g.causa from public.conta_gc_cobro g where g.company_id = r.company_id and g.gc_id = x->>'id'))) c
        from public.conta_recibo_control r, jsonb_array_elements(r.lineas) x
       where r.id = p_recibo and x->>'via' = 'gocardless' and x->>'clase' = 'devuelto'
    ) q
   where q.c is not null
$$;
revoke all on function public._conta_recobro_camino_de(uuid) from public, anon, authenticated;
grant execute on function public._conta_recobro_camino_de(uuid) to service_role;

-- Lo que usa el envío del aviso: el camino del recibo si la empresa lo tiene encendido; si no, null (todo como siempre).
create or replace function public.conta_recobro_camino(p_recibo uuid)
returns text language sql stable security definer set search_path = public as $$
  select case when coalesce(a.camino_motivo, false) then public._conta_recobro_camino_de(r.id) end
    from public.conta_recibo_control r
    left join public.conta_recobro_ajuste a on a.company_id = r.company_id
   where r.id = p_recibo
$$;
revoke all on function public.conta_recobro_camino(uuid) from public, anon, authenticated;
grant execute on function public.conta_recobro_camino(uuid) to service_role;

-- 3 · Encender o apagar (solo un administrador) y leer el estado ------------------------------------------------------------------
create or replace function public.conta_recobro_camino_motivo(p_company uuid, p_encendido boolean, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_quien text := coalesce(p_quien_nombre, public.conta_nombre_actor());
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_of(v_cuenta) then
    raise exception 'Solo un administrador de la cuenta enciende o apaga el camino según el motivo.' using errcode = '42501';
  end if;
  insert into public.conta_recobro_ajuste (company_id, account_id, camino_motivo, camino_motivo_at, camino_motivo_por, cambiado_at, cambiado_por)
  values (p_company, v_cuenta, coalesce(p_encendido, false), now(), v_quien, now(), v_quien)
  on conflict (company_id) do update set camino_motivo = excluded.camino_motivo, camino_motivo_at = now(), camino_motivo_por = v_quien,
                                         cambiado_at = now(), cambiado_por = v_quien;
  return jsonb_build_object('camino_motivo', coalesce(p_encendido, false),
    'frase', case when p_encendido
      then 'Encendido: el recobro mira el motivo de la devolución. Si el cliente la reclamó a su banco, el primer aviso no sale solo; si su cuenta ya no vale, no se vuelve a pasar el cargo y el aviso 1 pide la cuenta nueva.'
      else 'Apagado: todos los devueltos siguen el mismo camino de siempre.' end);
end $$;
revoke all on function public.conta_recobro_camino_motivo(uuid, boolean, text) from public, anon;
grant execute on function public.conta_recobro_camino_motivo(uuid, boolean, text) to authenticated;

create or replace function public.conta_recobro_camino_estado(p_company uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid; a public.conta_recobro_ajuste;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  select * into a from public.conta_recobro_ajuste where company_id = p_company;
  return jsonb_build_object('encendido', coalesce(a.camino_motivo, false), 'cambiado_at', a.camino_motivo_at, 'cambiado_por', a.camino_motivo_por);
end $$;
revoke all on function public.conta_recobro_camino_estado(uuid) from public, anon;
grant execute on function public.conta_recobro_camino_estado(uuid) to authenticated;

-- 4 · Cambian en caliente (con respaldo) -----------------------------------------------------------------------------------------
select public._respaldar_funcion('public._conta_recobro_auto_motivo(uuid)', '20261219T1130_rs1_camino_por_motivo');
select public._respaldar_funcion('public._conta_recibo_devuelto_opciones(uuid)', '20261219T1130_rs1_camino_por_motivo');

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
  v_fecha := public._conta_recobro_promesa(r.account_id, r.party_id);
  if v_fecha is not null then return format('Promete pagar el %s (CRM): se espera hasta esa fecha.', to_char(v_fecha, 'DD/MM')); end if;
  if exists (select 1 from public.conta_recobro_suspension s where s.recibo_id = p_recibo and s.estado = 'enviado') then
    return 'Ya tiene el servicio suspendido.';
  end if;

  -- CAL3 · Con día de suspensión, el último aviso ES la suspensión: los avisos solos llegan hasta el anterior.
  v_de := greatest(coalesce(a.avisos, 3) - case when a.suspension_dia is not null then 1 else 0 end, 0);
  select count(*), min(v.creado_at), max(v.creado_at) into v_hechos, v_primero, v_ultimo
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

create or replace function public._conta_recibo_devuelto_opciones(p_recibo uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_r public.conta_recibo; v_cliente text; v_pagado boolean; v_veces int; v_personas jsonb;
  v_enlace text; v_pasar text;
  -- C6 · Pagada por otra vía (la vara del recobro), el cargo devuelto y los días con otro cargo vivo del mandato.
  v_camino text; v_causa text; v_otra_el date; v_otra_por text; v_otra_via text; v_cargo_el date; v_mandato text; v_ocupados jsonb; v_hoy date := (now() at time zone 'Europe/Madrid')::date;
begin
  select * into v_r from public.conta_recibo where id = p_recibo;
  if v_r.id is null then return null; end if;
  select name into v_cliente from public.party where id = v_r.party_id;
  v_pagado := public._conta_portal_devuelto_pagado(v_r.id);
  -- Las veces que se ha vuelto a pasar: desde la gestoría y desde el portal del cliente.
  select (select count(*) from public.conta_recibo_evento where recibo_id = v_r.id and tipo = 'pasado_de_nuevo')
       + (select count(*) from public.conta_portal_operacion where recibo_id = v_r.id and tipo = 'reintentar' and estado = 'hecha') into v_veces;
  select coalesce(jsonb_agg(jsonb_build_object('acceso_id', a.id, 'para', lower(a.correo), 'nombre', a.nombre) order by a.nombre, a.correo), '[]'::jsonb) into v_personas
    from public.conta_portal_acceso a
   where a.account_id = v_r.account_id and a.party_id = v_r.party_id and a.revocado_at is null and a.permiso = 'todo';
  if v_r.gc_cobro_id is not null then
    select x.el, x.por, x.via into v_otra_el, v_otra_por, v_otra_via from public._conta_cuota_devuelta_pagada(v_r.company_id, v_r.gc_cobro_id) x;
    select g.fecha, g.mandato_gc_id into v_cargo_el, v_mandato from public.conta_gc_cobro g where g.company_id = v_r.company_id and g.gc_id = v_r.gc_cobro_id;
  end if;
  -- RS1 · El camino por el motivo del cargo devuelto, solo si la empresa lo tiene encendido.
  if v_r.gc_cobro_id is not null and exists (select 1 from public.conta_recobro_ajuste a where a.company_id = v_r.company_id and coalesce(a.camino_motivo, false)) then
    select g.causa into v_causa from public.conta_gc_cobro g where g.company_id = v_r.company_id and g.gc_id = v_r.gc_cobro_id;
    v_camino := public._conta_recobro_camino_de_causa(v_causa);
  end if;
  select coalesce(jsonb_agg(distinct g.fecha order by g.fecha), '[]'::jsonb) into v_ocupados
    from public.conta_gc_cobro g
   where v_mandato is not null and g.company_id = v_r.company_id and g.mandato_gc_id = v_mandato
     and g.gc_id is distinct from v_r.gc_cobro_id and g.fecha >= v_hoy
     and g.estado in ('pending_submission', 'pending_customer_approval', 'submitted');

  v_enlace := case
    when v_r.estado not in ('devuelto', 'retrocedido') then 'Este recibo no está devuelto.'
    when v_pagado then 'Ya lo ha pagado desde su espacio.'
    when v_otra_el is not null then 'Ya está pagado: ' || to_char(v_otra_el, 'DD/MM/YYYY') || ' (' || v_otra_via || ').'
    when jsonb_array_length(v_personas) = 0 then 'Nadie de este cliente puede pagar en su espacio: invítalo primero.'
  end;
  v_pasar := case
    when v_r.estado = 'retrocedido' then 'Lo reclamó el cliente a su banco: no se vuelve a pasar. Mándale el enlace para pagar.'
    when v_r.estado <> 'devuelto' then 'Este recibo no está devuelto.'
    when v_pagado then 'Ya lo ha pagado desde su espacio.'
    when v_otra_el is not null then 'Ya está pagado: ' || to_char(v_otra_el, 'DD/MM/YYYY') || ' (' || v_otra_via || '). No se vuelve a pasar.'
    -- RS1 · Lo reclamó el cliente o canceló la domiciliación: GoCardless lo rechazaría; se le llama o se le manda el enlace.
    when v_camino = 'reclamado' then 'El cliente lo reclamó a su banco o canceló la domiciliación (' || coalesce(v_r.motivo_devolucion, 'sin más datos') || '): no se vuelve a pasar. Llámale y, si quiere pagar, mándale el enlace.'
    -- RS1 · La cuenta ya no vale: volver a pasar el cargo fallaría seguro y sumaría otro recargo.
    when v_camino = 'cuenta' then 'La cuenta de este cliente ya no vale (' || coalesce(v_r.motivo_devolucion, 'el banco la ha rechazado') || '): el cargo volvería a fallar. Pídele la cuenta nueva o mándale el enlace para pagar.'
    when v_r.gc_estado is distinct from 'failed' or v_r.gc_cobro_id is null then 'Solo se vuelve a pasar un recibo que devolvió el banco.'
    when v_r.asiento_cobro is not null then 'Ya estaba contabilizado como cobrado: mándale el enlace para pagar.'
    -- C6 · Con la cuenta real, solo el cargo de una nota de cargo (lo demás, como estaba).
    when v_r.entorno is distinct from 'pruebas' and v_r.numero is null then 'Con la cuenta real de GoCardless solo se vuelve a pasar el cargo de una nota de cargo.'
    when v_veces >= 3 then 'Ya se ha pasado de nuevo tres veces: GoCardless no deja más. Mándale el enlace para pagar.'
  end;
  return jsonb_build_object(
    'recibo_id', v_r.id, 'empresa_id', v_r.company_id, 'cliente_id', v_r.party_id, 'cliente', v_cliente, 'mes', v_r.mes,
    'importe_cent', coalesce(v_r.cobrar_cent, v_r.total_cent), 'estado', v_r.estado, 'gc_estado', v_r.gc_estado,
    'gc_cobro_id', v_r.gc_cobro_id, 'entorno', v_r.entorno, 'pagado_en_el_portal', v_pagado, 'veces_pasado', v_veces,
    'personas', v_personas,
    'camino', v_camino, 'nota', v_r.numero, 'motivo', v_r.motivo_devolucion, 'cargado_el', v_cargo_el, 'ocupados', v_ocupados,
    'pagado_otra_via', case when v_otra_el is not null then jsonb_build_object('el', v_otra_el, 'por', v_otra_por, 'via', v_otra_via) end,
    'enlace', jsonb_build_object('puede', v_enlace is null, 'porque', v_enlace),
    'pasar', jsonb_build_object('puede', v_pasar is null, 'porque', v_pasar));
end $$;
revoke all on function public._conta_recibo_devuelto_opciones(uuid) from public, anon, authenticated;
grant execute on function public._conta_recibo_devuelto_opciones(uuid) to service_role;
