-- supabase/migrations/20261218T1100_prom1_promesa_pausa_recobro.sql
-- cambia: public._conta_recobro_auto_motivo · prueba: supabase/staging/sql/20261218_prom1_promesa_pausa_recobro_prueba.sql
-- cambia: public.conta_recobro_envio_empezar · prueba: supabase/staging/sql/20261218_prom1_promesa_pausa_recobro_prueba.sql
--
-- PROM1 · Una promesa de pago apuntada en el CRM (conta_crm_cobranza_gestion, tipo «promesa») pausa los avisos de recobro de ese
-- cliente hasta la fecha prometida, como «Dice que ha pagado»; si vence sin cobro, se reanudan solos (la pausa es «fecha >= hoy»).
--   1. AÑADE _conta_recobro_promesa(cuenta, cliente): la fecha de la última promesa si es de hoy en adelante (Madrid), o null.
--   2. AÑADE conta_recobro_promesas(empresa): por cliente con gestión de cobranza, la promesa vigente, el responsable (general,
--      conta_crm_responsable_de, solo lectura) y la última gestión; lo lee Recibos y cobros.
--   3. CAMBIA en caliente, misma firma, _conta_recobro_auto_motivo (los avisos solos) y conta_recobro_envio_empezar (cualquier
--      envío): una línea nueva cada una, tras la de «pausado». Lo demás, byte a byte. Respaldo con _respaldar_funcion.
-- No cambia ninguna fila ni manda nada. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261218T1100_prom1_promesa_pausa_recobro.down.sql

create or replace function public._conta_recobro_promesa(p_cuenta uuid, p_party uuid)
returns date language sql stable security definer set search_path = public as $$
  -- La última promesa manda: si la más reciente ya venció, no hay pausa aunque una anterior fuera a más largo plazo.
  select u.fecha_promesa from (
    select g.fecha_promesa from public.conta_crm_cobranza_gestion g
     where g.account_id = p_cuenta and g.party_id = p_party and g.tipo = 'promesa'
     order by g.creado_at desc limit 1) u
   where u.fecha_promesa >= (now() at time zone 'Europe/Madrid')::date
$$;
revoke all on function public._conta_recobro_promesa(uuid, uuid) from public, anon, authenticated;
comment on function public._conta_recobro_promesa(uuid, uuid) is 'PROM1 · La fecha prometida de la última promesa de pago del CRM si es de hoy en adelante; null si no hay o ya venció.';

create or replace function public.conta_recobro_promesas(p_company uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no es de tu cuenta.' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'party_id', x.party_id, 'promesa', public._conta_recobro_promesa(v_cuenta, x.party_id),
      'responsable_id', rr.user_id,
      'responsable', (select p.display_name from public.user_profiles p where p.account_id = v_cuenta and p.user_id = rr.user_id order by p.created_at limit 1),
      'gestion_tipo', u.tipo, 'gestion_el', u.creado_at, 'gestion_promesa', u.fecha_promesa, 'gestion_nota', u.nota))
    from (select distinct g.party_id from public.conta_crm_cobranza_gestion g where g.account_id = v_cuenta
           and exists (select 1 from public.conta_recibo_control c where c.company_id = p_company and c.party_id = g.party_id)) x
    cross join lateral (select g.tipo, g.creado_at, g.fecha_promesa, g.nota from public.conta_crm_cobranza_gestion g
                         where g.account_id = v_cuenta and g.party_id = x.party_id order by g.creado_at desc limit 1) u
    left join lateral public.conta_crm_responsable_de(v_cuenta, x.party_id, 'general') rr on true
  ), '[]'::jsonb);
end $$;
revoke all on function public.conta_recobro_promesas(uuid) from public, anon;
grant execute on function public.conta_recobro_promesas(uuid) to authenticated;
comment on function public.conta_recobro_promesas(uuid) is 'PROM1 · Por cliente con gestión de cobranza en el CRM: promesa vigente, responsable (general) y última gestión. Solo lectura.';

select public._respaldar_funcion('public._conta_recobro_auto_motivo(uuid)', '20261218T1100_prom1_promesa_pausa_recobro');
select public._respaldar_funcion('public.conta_recobro_envio_empezar(uuid,text,boolean,boolean,integer,text,text)', '20261218T1100_prom1_promesa_pausa_recobro');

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

create or replace function public.conta_recobro_envio_empezar(p_recibo uuid, p_tipo text, p_prueba boolean, p_a_mano boolean,
                                                              p_importe_cent integer, p_referencia text, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r public.conta_recibo_control; a public.conta_recobro_ajuste; g public.conta_envio_gmail;
  v_quien text := coalesce(p_quien_nombre, public.conta_nombre_actor());
  v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  v_de int; v_hechos int; v_n int; v_tope int; v_para text; v_cliente_correo text; v_id uuid; v_tabla text;
  v_promesa date; v_parada text; v_cliente text; v_emp text; v_iban text; v_bancos int; v_ref text := nullif(btrim(coalesce(p_referencia, '')), '');
begin
  select * into r from public.conta_recibo_control where id = p_recibo for update;
  if r.id is null or not public.belongs_to_account(r.account_id) then raise exception 'Ese recibo no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(r.account_id) then
    raise exception 'Solo un administrador o un encargado manda avisos de impagado.' using errcode = '42501';
  end if;
  if p_tipo is null or p_tipo not in ('aviso', 'suspension') then raise exception 'Se manda un «aviso» o la «suspension».' using errcode = '22023'; end if;
  if r.estado in ('pagado', 'incobrable', 'anulado') then raise exception 'Ese recibo ya no se reclama (%).', r.estado using errcode = '23514'; end if;
  select parada into v_parada from public.conta_recobro_parada where recibo_id = p_recibo;
  if v_parada = 'dice_que_ha_pagado' then raise exception 'El cliente dice que ha pagado: se espera a ver el dinero en el banco.' using errcode = '23514'; end if;
  if v_parada = 'pausado' then raise exception 'Los avisos de este recibo están en pausa.' using errcode = '23514'; end if;
  v_promesa := public._conta_recobro_promesa(r.account_id, r.party_id);
  if v_promesa is not null then raise exception 'El cliente promete pagar el % (CRM): los avisos se reanudan solos si no cobra.', to_char(v_promesa, 'DD/MM') using errcode = '23514'; end if;
  v_tope := public._conta_recobro_tope(r.id);
  if p_importe_cent is null or p_importe_cent <= 0 or p_importe_cent > v_tope then
    raise exception 'El importe del aviso (%) no cuadra con lo que debe el recibo (hasta %).', p_importe_cent, v_tope using errcode = '22023';
  end if;
  if v_ref is not null and v_ref !~ '^REC [0-9]{4}-[0-9]{2}/[0-9]{4}$' then raise exception 'La referencia del pago no tiene la forma «REC AAAA-MM/NNNN».' using errcode = '22023'; end if;

  -- Por dónde sale: el Gmail de la empresa, conectado y con la dirección comprobada.
  select * into g from public.conta_envio_gmail where company_id = r.company_id;
  if g.estado is distinct from 'conectada' then
    raise exception 'El Gmail de la empresa no está conectado%: no ha salido nada. Se conecta en Ajustes › Ejercicio.',
      case when g.estado = 'reconectar' then ' (Google pide volver a conectar)' else '' end using errcode = '23514';
  end if;
  if g.desde is null or g.desde_comprobado_at is null then
    raise exception 'Falta comprobar desde qué dirección sale el correo de la empresa: no ha salido nada. Se hace en Ajustes › Ejercicio.' using errcode = '23514';
  end if;

  -- El calendario: qué aviso toca, nunca dos el mismo día y la suspensión solo tras todos los avisos.
  select * into a from public.conta_recobro_ajuste where company_id = r.company_id;
  v_de := coalesce(a.avisos, 3);
  select count(*) into v_hechos from public.conta_recobro_aviso where recibo_id = p_recibo and estado = 'enviado';
  if exists (select 1 from public.conta_recobro_aviso where recibo_id = p_recibo and estado = 'enviando' and creado_at > now() - interval '10 minutes')
     or exists (select 1 from public.conta_recobro_suspension where recibo_id = p_recibo and estado = 'enviando' and creado_at > now() - interval '10 minutes') then
    raise exception 'Ya se está enviando un aviso de este recibo: espera un momento.' using errcode = '23505';
  end if;
  if p_tipo = 'aviso' then
    if v_hechos >= v_de then raise exception 'Ya salieron los % avisos de este recibo: lo siguiente es la suspensión o lo decidís vosotros.', v_de using errcode = '23514'; end if;
    v_n := v_hechos + 1;
    if not coalesce(p_prueba, false) and exists (select 1 from public.conta_recobro_aviso where recibo_id = p_recibo and estado = 'enviado'
                                                  and (creado_at at time zone 'Europe/Madrid')::date = v_hoy) then
      raise exception 'Hoy ya salió un aviso de este recibo: nunca salen dos el mismo día.' using errcode = '23514';
    end if;
  else
    if a.suspension_dia is null then raise exception 'Esta empresa no tiene día de suspensión: se pone en Ajustes › Pagos y TPV › Los avisos de impagado.' using errcode = '23514'; end if;
    if v_hechos < v_de then raise exception 'Aún no han salido los % avisos (van %): la suspensión va después.', v_de, v_hechos using errcode = '23514'; end if;
    if exists (select 1 from public.conta_recobro_suspension where recibo_id = p_recibo and estado = 'enviado') then
      raise exception 'Este recibo ya tiene el servicio suspendido.' using errcode = '23505';
    end if;
    v_n := v_de;
  end if;

  v_cliente_correo := public._conta_recobro_correo_de(r.party_id, r.company_id)->>'correo';
  if coalesce(p_prueba, false) then
    -- La prueba: al correo de quien pulsa, nunca al cliente. Sirve con «Reclamar solo» apagado.
    select public._conta_recobro_correo(u.email) into v_para from auth.users u where u.id = auth.uid();
    if v_para is null then raise exception 'Tu usuario no tiene un correo válido: la prueba no tiene a dónde ir.' using errcode = '23514'; end if;
    insert into public.conta_recobro_prueba (account_id, company_id, recibo_id, tipo, n, para, para_cliente, quien_id, quien_nombre)
    values (r.account_id, r.company_id, r.id, p_tipo, v_n, v_para, v_cliente_correo, auth.uid(), v_quien) returning id into v_id;
    v_tabla := 'prueba';
  else
    if not coalesce(a.reclamar_solo, false) then
      raise exception '«Reclamar solo» está apagado en esta empresa: no sale ningún aviso a clientes, tampoco confirmándolo. Lo enciende Julio. Puedes mandarte una prueba.' using errcode = '23514';
    end if;
    if v_cliente_correo is null then raise exception 'El cliente no tiene correo ni en su ficha, ni en GoCardless ni en Bitrix24: ponlo en su ficha y vuelve a intentarlo.' using errcode = '23514'; end if;
    v_para := v_cliente_correo;
    if p_tipo = 'aviso' then
      insert into public.conta_recobro_aviso (account_id, company_id, recibo_id, n, de, para, a_mano, quien_id, quien_nombre, forma_pago, devuelto_cent, recargo_cent)
      values (r.account_id, r.company_id, r.id, v_n, v_de, v_para, coalesce(p_a_mano, false), auth.uid(), v_quien, null,
              nullif(coalesce(r.devuelto_cent, 0) + coalesce(r.arrastrado_cent, 0), 0), coalesce(r.recargo_cent, 0))
      returning id into v_id;
      v_tabla := 'aviso';
    else
      insert into public.conta_recobro_suspension (account_id, company_id, recibo_id, para, a_mano, quien_id, quien_nombre, importe_cent)
      values (r.account_id, r.company_id, r.id, v_para, coalesce(p_a_mano, false), auth.uid(), v_quien, p_importe_cent) returning id into v_id;
      v_tabla := 'suspension';
    end if;
  end if;

  select coalesce(nullif(btrim(f.legal_name), ''), nullif(btrim(p.name), ''), '') into v_cliente
    from public.party p left join public.customer_fiscal f on f.party_id = p.id where p.id = r.party_id;
  select coalesce(nullif(btrim(trade_name), ''), legal_name) into v_emp from public.company where id = r.company_id;
  -- La cuenta para la transferencia: la misma regla que conta_impagados (la de banco activa; la predeterminada si hay varias).
  select count(*) into v_bancos from public.treasury_account where company_id = r.company_id and kind = 'bank' and is_active and iban is not null;
  select iban into v_iban from public.treasury_account where company_id = r.company_id and kind = 'bank' and is_active and iban is not null
    and (v_bancos = 1 or is_default) order by is_default desc limit 1;
  return jsonb_build_object('envio', v_id, 'tabla', v_tabla, 'tipo', p_tipo, 'prueba', coalesce(p_prueba, false), 'para', v_para, 'para_cliente', v_cliente_correo,
    'recibo', r.id, 'n', v_n, 'de', v_de, 'cliente', v_cliente, 'empresa', coalesce(v_emp, ''), 'mes', r.mes, 'importe_cent', p_importe_cent,
    'referencia', v_ref, 'iban', v_iban, 'suspension_dia', a.suspension_dia, 'textos', a.textos,
    'gmail_desde', g.desde, 'gmail_nombre', g.nombre_remitente, 'account_id', r.account_id, 'company_id', r.company_id);
end $$;
revoke all on function public.conta_recobro_envio_empezar(uuid, text, boolean, boolean, integer, text, text) from public, anon;
grant execute on function public.conta_recobro_envio_empezar(uuid, text, boolean, boolean, integer, text, text) to authenticated;