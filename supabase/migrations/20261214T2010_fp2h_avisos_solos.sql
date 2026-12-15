-- supabase/migrations/20261214T2010_fp2h_avisos_solos.sql
--
-- FP2h · Los avisos de impagado 2.º y siguientes salen SOLOS cada mañana (Julio, 14/12 19:54: «si preparalo, y entiendo
-- que si detecta el pago o alguien de alguna forma dice pagado no manda el siguiente»).
--
--   · Interruptor por empresa, APAGADO de serie: conta_recobro_ajuste.avisos_solos (solo un administrador lo cambia).
--   · Cada mañana a las 9:00 de Madrid, conta-recobro-auto (edge, con el cron_secret) pide la lista
--     (_conta_recobro_auto_pendientes) y manda, uno a uno, el aviso que toca (_conta_recobro_auto_empezar + el mismo
--     envío por Gmail que «Revisar y enviar»).
--   · El PRIMER aviso lo manda siempre una persona; la SUSPENSIÓN la confirma siempre una persona. Lo automático solo
--     manda el 2.º, el 3.º… de un recobro que ya empezó una persona.
--   · No sale si: el recibo está pagado, incobrable o anulado; alguien marcó «dice que ha pagado» o «pausa» (en cualquier
--     recibo del cliente); ha entrado un pago del cliente por el banco (transferencia casada, tarjeta o por confirmar) o
--     con un enlace, o GoCardless le ha cobrado algo, desde la víspera del primer aviso; ya no debe nada; ya salió uno hoy;
--     o aún no toca por el calendario. Lo que no sale sigue en «Hoy toca» para que lo mire una persona.
--   · Los cerrojos de siempre siguen: «Enviar los avisos a clientes» (reclamar_solo) encendido y la empresa en el secreto
--     RECOBRO_ENVIO_REAL (lo comprueba la edge, igual que en conta-recobro-enviar).
--   · Cada pasada queda apuntada (conta_recobro_auto_pasada): cuántos salieron y por qué no salió cada uno. Ajustes la enseña.
--
-- Solo AÑADE: tres columnas que admiten nulos, una tabla, funciones nuevas y un reloj de pg_cron nuevo. No cambia ninguna
-- función ni fila de lo que existe. Nada en el camino del pedido. No manda nada al aplicarse (el interruptor nace apagado).

-- 1 · El interruptor ----------------------------------------------------------------------------------------------------------
alter table public.conta_recobro_ajuste add column if not exists avisos_solos boolean;
alter table public.conta_recobro_ajuste add column if not exists avisos_solos_at timestamptz;
alter table public.conta_recobro_ajuste add column if not exists avisos_solos_por text;
comment on column public.conta_recobro_ajuste.avisos_solos is
  'FP2h · Los avisos 2.º y siguientes salen solos cada mañana (9:00 Madrid). Null o false: apagado (de serie). El 1.º y la suspensión, siempre una persona.';

-- 2 · Lo que deja cada pasada ----------------------------------------------------------------------------------------------------
create table if not exists public.conta_recobro_auto_pasada (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null,
  company_id uuid not null,
  at timestamptz not null default now(),
  enviados integer not null default 0,
  sin_enviar integer not null default 0,
  detalle jsonb not null default '[]'::jsonb
);
create index if not exists conta_recobro_auto_pasada_empresa on public.conta_recobro_auto_pasada (company_id, at desc);
alter table public.conta_recobro_auto_pasada enable row level security;
revoke all on table public.conta_recobro_auto_pasada from public, anon, authenticated;
comment on table public.conta_recobro_auto_pasada is
  'FP2h · Cada pasada de los avisos automáticos por empresa: enviados, sin enviar y, en detalle, cada recibo con lo que pasó. Se lee con conta_recobro_auto_estado.';

-- 3 · Encender o apagar (solo un administrador) ------------------------------------------------------------------------------------
create or replace function public.conta_recobro_avisos_solos(p_company uuid, p_encendido boolean, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_quien text := coalesce(p_quien_nombre, public.conta_nombre_actor());
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_of(v_cuenta) then
    raise exception 'Solo un administrador de la cuenta enciende o apaga los avisos automáticos.' using errcode = '42501';
  end if;
  insert into public.conta_recobro_ajuste (company_id, account_id, avisos_solos, avisos_solos_at, avisos_solos_por, cambiado_at, cambiado_por)
  values (p_company, v_cuenta, coalesce(p_encendido, false), now(), v_quien, now(), v_quien)
  on conflict (company_id) do update set avisos_solos = excluded.avisos_solos, avisos_solos_at = now(), avisos_solos_por = v_quien,
                                         cambiado_at = now(), cambiado_por = v_quien;
  return jsonb_build_object('avisos_solos', coalesce(p_encendido, false),
    'frase', case when p_encendido
      then 'Encendido: desde mañana a las 9:00, el 2.º y los siguientes avisos salen solos. El primero y la suspensión los sigue mandando una persona.'
      else 'Apagado: ningún aviso sale solo. Siguen en «Hoy toca» para mandarlos a mano.' end);
end $$;
revoke all on function public.conta_recobro_avisos_solos(uuid, boolean, text) from public, anon;
grant execute on function public.conta_recobro_avisos_solos(uuid, boolean, text) to authenticated;

-- 4 · La referencia del pago, la misma que pone Recibos: «REC AAAA-MM/NNNN» del recibo del cliente de este mes ----------------
create or replace function public._conta_recobro_referencia(p_recibo uuid)
returns text language plpgsql stable security definer set search_path = public as $$
declare r public.conta_recibo_control; v_mes text := to_char((now() at time zone 'Europe/Madrid')::date, 'YYYY-MM'); v_fila uuid; v_n bigint;
begin
  select * into r from public.conta_recibo_control where id = p_recibo;
  if r.id is null then return null; end if;
  if r.party_id is not null then
    select x.id into v_fila from public.conta_recibo_control x
     where x.company_id = r.company_id and x.party_id = r.party_id and x.mes = v_mes order by x.id limit 1;
  end if;
  if v_fila is null then v_fila := r.id; v_mes := r.mes; end if;
  -- Numerados como conta_recibos_cobros: por orden de llegada, luego por nombre.
  with x as (
    select c.id, (select min(e.cuando) from public.conta_recibo_control_evento e where e.recibo_id = c.id) nacio, p.name
      from public.conta_recibo_control c left join public.party p on p.id = c.party_id
     where c.company_id = r.company_id and c.mes = v_mes
  ), rn as (select x.id, row_number() over (order by x.nacio nulls last, lower(coalesce(x.name, '')), x.id) n from x)
  select rn.n into v_n from rn where rn.id = v_fila;
  if v_n is null then return null; end if;
  return 'REC ' || v_mes || '/' || lpad(v_n::text, 4, '0');
end $$;
revoke all on function public._conta_recobro_referencia(uuid) from public, anon, authenticated;

-- 5 · Por qué NO sale solo el siguiente aviso de un recibo (null: sale) ---------------------------------------------------------
create or replace function public._conta_recobro_auto_motivo(p_recibo uuid)
returns text language plpgsql stable security definer set search_path = public as $$
declare
  r public.conta_recibo_control; a public.conta_recobro_ajuste; v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  v_de int; v_hechos int; v_primero timestamptz; v_ultimo timestamptz; v_quien_primero uuid; v_toca date; v_desde date;
  v_parada text; v_fecha date; v_recibos uuid[];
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
  if v_hechos = 0 then return 'El primer aviso lo manda una persona.'; end if;
  if v_hechos >= v_de then return 'Ya salieron todos los avisos: la suspensión la confirma una persona.'; end if;
  select v.quien_id into v_quien_primero from public.conta_recobro_aviso v
   where v.recibo_id = p_recibo and v.estado = 'enviado' order by v.creado_at limit 1;
  if v_quien_primero is null then return 'El primer aviso no lo mandó una persona.'; end if;
  if (v_ultimo at time zone 'Europe/Madrid')::date >= v_hoy then return 'Hoy ya salió un aviso de este recibo.'; end if;
  if exists (select 1 from public.conta_recobro_aviso v where v.recibo_id = p_recibo and v.estado = 'enviando' and v.creado_at > now() - interval '10 minutes') then
    return 'Ya se está enviando un aviso de este recibo.';
  end if;

  -- El calendario (recobro.ts): cadaDias después del último y nunca antes de su día desde el devuelto.
  v_toca := greatest((v_ultimo at time zone 'Europe/Madrid')::date + coalesce(a.cada_dias, 3),
                     coalesce(r.devuelto_el + v_hechos * coalesce(a.cada_dias, 3), date '2000-01-01'));
  if v_toca > v_hoy then return format('Aún no toca: el aviso %s sale el %s.', v_hechos + 1, to_char(v_toca, 'DD/MM')); end if;

  -- Un pago del cliente desde la víspera del primer aviso: no sale y lo mira una persona.
  v_desde := (v_primero at time zone 'Europe/Madrid')::date - 1;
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

-- 6 · La lista de cada mañana: los recobros vivos de las empresas con el interruptor encendido --------------------------------
create or replace function public._conta_recobro_auto_pendientes()
returns table (recibo_id uuid, company_id uuid, account_id uuid, cliente text, n integer, motivo text)
language plpgsql stable security definer set search_path = public as $$
begin
  return query
  with vivos as (
    select v.recibo_id, count(*)::int hechos from public.conta_recobro_aviso v
      join public.conta_recobro_ajuste a on a.company_id = v.company_id and coalesce(a.avisos_solos, false)
     where v.estado = 'enviado' group by v.recibo_id having count(*) < max(coalesce(a.avisos, 3))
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

-- 7 · Empezar un aviso automático: vuelve a mirar todo con el recibo cerrado y lo apunta «enviando» --------------------------
-- Devuelve lo mismo que conta_recobro_envio_empezar, para que el envío sea el mismo (avisoCorreo.enviarAvisoRecobro).
create or replace function public._conta_recobro_auto_empezar(p_recibo uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r public.conta_recibo_control; a public.conta_recobro_ajuste; g public.conta_envio_gmail;
  v_motivo text; v_de int; v_n int; v_tope int; v_para text; v_id uuid; v_cliente text; v_emp text; v_iban text; v_bancos int;
  v_quien constant text := 'Sumied · aviso automático';
begin
  select * into r from public.conta_recibo_control where id = p_recibo for update;
  if r.id is null then raise exception 'Ese recibo no está.' using errcode = 'P0002'; end if;
  v_motivo := public._conta_recobro_auto_motivo(p_recibo);
  if v_motivo is not null then raise exception '%', v_motivo using errcode = '23514'; end if;

  select * into g from public.conta_envio_gmail where company_id = r.company_id;
  if g.estado is distinct from 'conectada' then
    raise exception 'El Gmail de la empresa no está conectado%.', case when g.estado = 'reconectar' then ' (Google pide volver a conectar)' else '' end using errcode = '23514';
  end if;
  if g.desde is null or g.desde_comprobado_at is null then
    raise exception 'Falta comprobar desde qué dirección sale el correo de la empresa.' using errcode = '23514';
  end if;

  select * into a from public.conta_recobro_ajuste where company_id = r.company_id;
  v_de := coalesce(a.avisos, 3);
  select count(*) + 1 into v_n from public.conta_recobro_aviso where recibo_id = p_recibo and estado = 'enviado';
  v_tope := public._conta_recobro_tope(r.id);
  v_para := public._conta_recobro_correo_de(r.party_id, r.company_id)->>'correo';

  insert into public.conta_recobro_aviso (account_id, company_id, recibo_id, n, de, para, a_mano, quien_id, quien_nombre, forma_pago, devuelto_cent, recargo_cent)
  values (r.account_id, r.company_id, r.id, v_n, v_de, v_para, false, null, v_quien, null,
          nullif(coalesce(r.devuelto_cent, 0) + coalesce(r.arrastrado_cent, 0), 0), coalesce(r.recargo_cent, 0))
  returning id into v_id;

  select coalesce(nullif(btrim(f.legal_name), ''), nullif(btrim(p.name), ''), '') into v_cliente
    from public.party p left join public.customer_fiscal f on f.party_id = p.id where p.id = r.party_id;
  select coalesce(nullif(btrim(trade_name), ''), legal_name) into v_emp from public.company where id = r.company_id;
  select count(*) into v_bancos from public.treasury_account where company_id = r.company_id and kind = 'bank' and is_active and iban is not null;
  select iban into v_iban from public.treasury_account where company_id = r.company_id and kind = 'bank' and is_active and iban is not null
    and (v_bancos = 1 or is_default) order by is_default desc limit 1;
  return jsonb_build_object('envio', v_id, 'tabla', 'aviso', 'tipo', 'aviso', 'prueba', false, 'para', v_para, 'para_cliente', v_para,
    'recibo', r.id, 'n', v_n, 'de', v_de, 'cliente', coalesce(v_cliente, ''), 'empresa', coalesce(v_emp, ''), 'mes', r.mes, 'importe_cent', v_tope,
    'referencia', public._conta_recobro_referencia(r.id), 'iban', v_iban, 'suspension_dia', a.suspension_dia, 'textos', a.textos,
    'gmail_desde', g.desde, 'gmail_nombre', g.nombre_remitente, 'account_id', r.account_id, 'company_id', r.company_id);
end $$;
revoke all on function public._conta_recobro_auto_empezar(uuid) from public, anon, authenticated;
grant execute on function public._conta_recobro_auto_empezar(uuid) to service_role;

-- 8 · Apuntar la pasada y leerla -------------------------------------------------------------------------------------------------
create or replace function public._conta_recobro_auto_pasada_apuntar(p_company uuid, p_enviados integer, p_sin_enviar integer, p_detalle jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_id uuid;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  insert into public.conta_recobro_auto_pasada (account_id, company_id, enviados, sin_enviar, detalle)
  values (v_cuenta, p_company, coalesce(p_enviados, 0), coalesce(p_sin_enviar, 0),
          case when jsonb_typeof(p_detalle) = 'array' then p_detalle else '[]'::jsonb end)
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public._conta_recobro_auto_pasada_apuntar(uuid, integer, integer, jsonb) from public, anon, authenticated;
grant execute on function public._conta_recobro_auto_pasada_apuntar(uuid, integer, integer, jsonb) to service_role;

create or replace function public.conta_recobro_auto_estado(p_company uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid; a public.conta_recobro_ajuste; u public.conta_recobro_auto_pasada;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  select * into a from public.conta_recobro_ajuste where company_id = p_company;
  select * into u from public.conta_recobro_auto_pasada where company_id = p_company order by at desc limit 1;
  return jsonb_build_object('encendido', coalesce(a.avisos_solos, false), 'cambiado_at', a.avisos_solos_at, 'cambiado_por', a.avisos_solos_por,
    'ultima', case when u.id is null then null else jsonb_build_object('at', u.at, 'enviados', u.enviados, 'sin_enviar', u.sin_enviar, 'detalle', u.detalle) end);
end $$;
revoke all on function public.conta_recobro_auto_estado(uuid) from public, anon;
grant execute on function public.conta_recobro_auto_estado(uuid) to authenticated;

-- 9 · El reloj: a las 7:00 y a las 8:00 UTC (la edge solo trabaja si en Madrid son las 9, en invierno y en verano) ------------
create or replace function public._conta_recobro_auto_despertar() returns void
language plpgsql security definer set search_path = public as $$
declare v_secreto text;
begin
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'cron_secret';
  if v_secreto is null or to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is null then
    raise warning 'FP2h · sin cron_secret o sin pg_net: no se despierta conta-recobro-auto';
    return;
  end if;
  perform net.http_post(url := public._project_url() || '/functions/v1/conta-recobro-auto',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secreto),
    body := jsonb_build_object('accion', 'mañana'), timeout_milliseconds := 300000);
end $$;
revoke all on function public._conta_recobro_auto_despertar() from public, anon, authenticated;
grant execute on function public._conta_recobro_auto_despertar() to service_role;

do $$
begin
  if to_regclass('cron.job') is not null and exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-recobro-auto') then perform cron.unschedule('conta-recobro-auto'); end if;
    perform cron.schedule('conta-recobro-auto', '0 7,8 * * *', $cron$select public._conta_recobro_auto_despertar()$cron$);
  end if;
end $$;
