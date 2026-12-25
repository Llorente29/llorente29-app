-- supabase/migrations/20261225T1810_c47bxi_ren17_recordatorios.sql
--
-- REN17 · LOS RECORDATORIOS DE RENTA, APAGADOS (propuesta del 24/12; Julio decide cuándo se encienden). Un correo a quien no ha mandado su documentación o no
-- ha contestado si aprueba su renta, con su mismo enlace.
--   1. conta_renta_recordar_ajuste: por cuenta, encendido o no, a los cuántos días y cuántas veces. NACE APAGADO: sin fila, apagado. Lo enciende un
--      administrador del CRM desde Renta › Recordatorios, donde antes se ve a quién le llegaría.
--   2. conta_renta_recordatorio: cada uno que sale, con su número. Nunca dos veces el mismo.
--   3. conta_renta_no_recordar: las rentas a las que no se les recuerda.
--   4. Solo a quien ya se le ha pedido (paso «Papeles pedidos») o enseñado (paso «Por aprobar el cliente») y tiene un enlace que vale.
--   5. Sale por el correo ya conectado al CRM (conta_crm_mandar_mensaje), así que queda en la ficha del cliente y su respuesta también. Laborables, de 10 a 13.
-- Va detrás de 20261225T1800_c47bxi_ren16_visto_bueno.sql. Aplicar esto no manda nada. Solo añade. No cambia ninguna fila. No toca cobros ni facturas.
-- Vuelta atrás: supabase/vuelta-atras/20261225T1810_c47bxi_ren17_recordatorios.down.sql

create table if not exists public.conta_renta_recordar_ajuste (
  account_id uuid primary key,
  encendido boolean not null default false,
  a_los_dias integer not null default 7 check (a_los_dias between 2 and 60),
  cada_dias integer not null default 7 check (cada_dias between 2 and 60),
  veces integer not null default 2 check (veces between 1 and 5),
  -- La dirección de Sumied con la que se hace el enlace.
  base text not null check (base ~ '^https?://[^/[:space:]]+$'),
  cambiado_por uuid default auth.uid(),
  cambiado_at timestamptz not null default clock_timestamp()
);
comment on table public.conta_renta_recordar_ajuste is 'REN17 · Los recordatorios de Renta de una cuenta. Sin fila, apagados.';

create table if not exists public.conta_renta_recordatorio (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null,
  declaracion_id uuid not null references public.conta_renta_declaracion(id) on delete cascade,
  que text not null check (que in ('documentacion', 'visto')),
  -- De qué petición es: desde qué momento se cuenta. Al pedírselo otra vez se empieza de nuevo.
  desde timestamptz not null,
  numero integer not null check (numero between 1 and 5),
  para text not null,
  mensaje_id uuid references public.conta_crm_canal_mensaje(id) on delete set null,
  fallo text,
  creado_at timestamptz not null default clock_timestamp(),
  unique (declaracion_id, que, desde, numero)
);
create index if not exists conta_renta_recordatorio_cuenta_idx on public.conta_renta_recordatorio (account_id, creado_at desc);
create index if not exists conta_renta_recordatorio_mensaje_idx on public.conta_renta_recordatorio (mensaje_id);
comment on table public.conta_renta_recordatorio is 'REN17 · Cada recordatorio de Renta que ha salido, o por qué no pudo.';

create table if not exists public.conta_renta_no_recordar (
  declaracion_id uuid primary key references public.conta_renta_declaracion(id) on delete cascade,
  account_id uuid not null,
  puesto_por uuid default auth.uid(),
  puesto_at timestamptz not null default clock_timestamp()
);
comment on table public.conta_renta_no_recordar is 'REN17 · Las rentas a las que no se les manda ningún recordatorio.';

alter table public.conta_renta_recordar_ajuste enable row level security;
alter table public.conta_renta_recordatorio enable row level security;
alter table public.conta_renta_no_recordar enable row level security;
revoke all on public.conta_renta_recordar_ajuste, public.conta_renta_recordatorio, public.conta_renta_no_recordar from public, anon, authenticated;
grant all on public.conta_renta_recordar_ajuste, public.conta_renta_recordatorio, public.conta_renta_no_recordar to service_role;

-- El correo de una ficha: el suyo o, si no tiene, el del cliente en el CRM cuando solo hay uno. Con dos distintos no se elige.
create or replace function public._conta_renta_correo(p_registro uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select x.contacto from public._conta_crm_correo_respuesta(p_registro) x limit 1),
    (select case when count(distinct y.correo) = 1 then min(y.correo) end from (
       select public._conta_crm_correo_normal(o.correo) correo from public.conta_crm_registro r join public.conta_crm_registro o on o.account_id = r.account_id and o.party_id = r.party_id and o.archivado_at is null where r.id = p_registro
       union select public._conta_crm_correo_normal(f.correo) from public.conta_crm_registro r join public.conta_crm_fuente f on f.account_id = r.account_id and f.party_id = r.party_id and f.borrado_externo_at is null where r.id = p_registro
     ) y where y.correo ~ '^[^@[:space:],;<>]+@[^@[:space:],;<>]+\.[^@[:space:],;<>]+$'))
$$;

-- A quién le falta algo, con cuántos lleva y cuándo le toca el siguiente. Sin decidir si están encendidos. Con los días y las veces de la cuenta o, para ver
-- qué pasaría con otros, los que se le den.
create or replace function public._conta_renta_recordar_lista(p_cuenta uuid, p_ahora timestamptz default now(), p_a_los integer default null, p_cada integer default null, p_veces integer default null)
returns table (declaracion_id uuid, registro_id uuid, nombre text, ejercicio integer, que text, desde timestamptz, numero integer, toca_at timestamptz, para text, token text, caduca_at timestamptz)
language sql stable security definer set search_path = public as $$
  with a as (select coalesce(p_a_los, max(j.a_los_dias), 7) a_los, coalesce(p_cada, max(j.cada_dias), 7) cada, coalesce(p_veces, max(j.veces), 2) veces from public.conta_renta_recordar_ajuste j where j.account_id = p_cuenta),
  c as (
    select d.id, r.id registro, coalesce(nullif(btrim(p.name), ''), r.titulo) nombre, d.ejercicio, e.token, e.caduca_at,
           case s.clave when 'pedidos' then 'documentacion' else 'visto' end que,
           greatest(r.paso_desde, case s.clave when 'pedidos' then e.creado_at else v.puesto_at end) desde
      from public.conta_renta_declaracion d
      join public.conta_crm_registro r on r.id = d.crm_registro_id and r.archivado_at is null
      join public.conta_crm_paso s on s.id = r.paso_id and s.clave in ('pedidos', 'aprobar')
      join public.conta_renta_enlace e on e.declaracion_id = d.id and e.anulado_at is null and e.bloqueado_at is null and e.caduca_at > p_ahora + interval '1 day'
      left join public.party p on p.id = d.titular_party_id and p.account_id = d.account_id
      left join public.conta_renta_respuesta q on q.declaracion_id = d.id
      left join public.conta_renta_visto v on v.declaracion_id = d.id and v.retirado_at is null
     where d.account_id = p_cuenta and d.estado not in ('presentada', 'rectificada')
       and not exists (select 1 from public.conta_renta_no_recordar z where z.declaracion_id = d.id)
       and case s.clave when 'pedidos' then q.enviado_at is null else v.id is not null and v.aprobado_at is null and v.duda_at is null end),
  n as (select c.*, h.n, h.ultimo from c cross join lateral (select count(*)::integer n, max(x.creado_at) ultimo from public.conta_renta_recordatorio x where x.declaracion_id = c.id and x.que = c.que and x.desde = c.desde) h)
  select n.id, n.registro, n.nombre, n.ejercicio, n.que, n.desde, n.n + 1, case when n.n = 0 then n.desde + make_interval(days => a.a_los) else n.ultimo + make_interval(days => a.cada) end,
         public._conta_renta_correo(n.registro), n.token, n.caduca_at
    from n cross join a where n.n < a.veces
$$;

-- El correo, en un solo sitio: lo que se ve en la pantalla es lo que sale.
create or replace function public._conta_renta_recordar_texto(p_cuenta uuid, p_que text, p_ejercicio integer, p_url text, p_caduca timestamptz) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'asunto', case p_que when 'visto' then format('Tu renta de %s está lista: falta tu visto bueno', p_ejercicio) else format('Tu renta de %s: nos falta tu documentación', p_ejercicio) end,
    'texto', format(E'Hola:\n\n%s\n\n%s\n\nTe pedirá los cuatro últimos caracteres de tu DNI. El enlace vale hasta el %s.\n\nSi tienes alguna duda, contesta a este correo.\n\n%s',
      case p_que when 'visto' then format('Ya hemos preparado tu renta de %s. Mira el resultado y dinos si la apruebas, para poder presentarla:', p_ejercicio)
                 else format('Para hacer tu renta de %s nos falta que contestes unas preguntas y subas tu documentación. Si la tienes a medias, sigues donde lo dejaste:', p_ejercicio) end,
      p_url, to_char(p_caduca at time zone 'Europe/Madrid', 'DD/MM/YYYY'),
      (select coalesce(nullif(btrim(co.trade_name), ''), nullif(btrim(co.legal_name), ''), a.name) from public.accounts a left join public.company co on co.id = a.despacho_empresa_id and co.account_id = a.id where a.id = p_cuenta)))
$$;

-- La pantalla: cómo están, a quién le tocaría y lo que ha salido.
create or replace function public.conta_renta_recordatorios(p_cuenta uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare j public.conta_renta_recordar_ajuste;
begin
  perform public._conta_renta_exigir(p_cuenta);
  select * into j from public.conta_renta_recordar_ajuste where account_id = p_cuenta;
  return jsonb_build_object(
    'encendido', coalesce(j.encendido, false), 'a_los_dias', coalesce(j.a_los_dias, 7), 'cada_dias', coalesce(j.cada_dias, 7), 'veces', coalesce(j.veces, 2), 'cambiado_at', j.cambiado_at, 'cambiado_por', j.cambiado_por,
    'puedo_encender', public._conta_crm_es_admin(p_cuenta),
    'hay_correo', exists (select 1 from public.conta_crm_canal_buzon b where b.account_id = p_cuenta and b.estado = 'conectada'),
    'esperan', (select coalesce(jsonb_agg(jsonb_build_object('declaracion_id', l.declaracion_id, 'nombre', l.nombre, 'ejercicio', l.ejercicio, 'que', l.que, 'numero', l.numero, 'toca_at', l.toca_at, 'para', l.para) order by l.toca_at, l.nombre), '[]'::jsonb)
                  from public._conta_renta_recordar_lista(p_cuenta) l),
    'no_recordar', (select coalesce(jsonb_agg(jsonb_build_object('declaracion_id', d.id, 'nombre', coalesce(p.name, 'Sin nombre'), 'ejercicio', d.ejercicio) order by p.name), '[]'::jsonb)
                      from public.conta_renta_no_recordar z join public.conta_renta_declaracion d on d.id = z.declaracion_id left join public.party p on p.id = d.titular_party_id and p.account_id = d.account_id
                     where d.account_id = p_cuenta and d.estado not in ('presentada', 'rectificada')),
    'hechos', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'declaracion_id', x.declaracion_id, 'nombre', x.nombre, 'ejercicio', x.ejercicio, 'que', x.que, 'numero', x.numero, 'para', x.para, 'at', x.creado_at, 'estado', x.estado, 'fallo', x.fallo) order by x.creado_at desc), '[]'::jsonb)
                 from (select h.*, d.ejercicio, coalesce(p.name, 'Sin nombre') nombre, case when h.fallo is not null then 'fallido' else coalesce(m.estado, 'enviado') end estado
                         from public.conta_renta_recordatorio h join public.conta_renta_declaracion d on d.id = h.declaracion_id
                         left join public.party p on p.id = d.titular_party_id and p.account_id = d.account_id left join public.conta_crm_canal_mensaje m on m.id = h.mensaje_id
                        where h.account_id = p_cuenta order by h.creado_at desc limit 200) x),
    'textos', jsonb_build_object('documentacion', public._conta_renta_recordar_texto(p_cuenta, 'documentacion', extract(year from now())::integer, '(su enlace)', now() + interval '20 days'),
                                 'visto', public._conta_renta_recordar_texto(p_cuenta, 'visto', extract(year from now())::integer, '(su enlace)', now() + interval '20 days')));
end $$;

-- A cuántos les tocaría ya con esos días y esas veces.
create or replace function public.conta_renta_recordatorios_cuantos(p_cuenta uuid, p_a_los integer, p_cada integer, p_veces integer) returns integer
language plpgsql stable security definer set search_path = public as $$
begin
  perform public._conta_renta_exigir(p_cuenta);
  return (select count(*) from public._conta_renta_recordar_lista(p_cuenta, now(), p_a_los, p_cada, p_veces) l where l.toca_at <= now() and l.para is not null);
end $$;

-- p_cuantos: a cuántos les tocaría ya, según lo que tiene delante quien los enciende. Si ha cambiado, se le enseña otra vez.
create or replace function public.conta_renta_recordatorios_poner(p_cuenta uuid, p_encendido boolean, p_a_los integer, p_cada integer, p_veces integer, p_base text, p_cuantos integer default null) returns void
language plpgsql volatile security definer set search_path = public as $$
declare v_encendido boolean; n integer;
begin
  perform public._conta_renta_exigir(p_cuenta);
  if not public._conta_crm_es_admin(p_cuenta) then raise exception 'RENTA · los recordatorios los cambia un administrador del CRM.' using errcode = '42501'; end if;
  if p_encendido is null or p_a_los is null or p_cada is null or p_veces is null or p_a_los not between 2 and 60 or p_cada not between 2 and 60 or p_veces not between 1 and 5 then
    raise exception 'RENTA · los días van de 2 a 60 y las veces, de 1 a 5.' using errcode = '22023';
  end if;
  if coalesce(p_base, '') !~ '^https?://[^/[:space:]]+$' then raise exception 'RENTA · falta la dirección de Sumied para el enlace.' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('ren17:' || p_cuenta::text, 0));
  select j.encendido into v_encendido from public.conta_renta_recordar_ajuste j where j.account_id = p_cuenta;
  if p_encendido and not coalesce(v_encendido, false) and not exists (select 1 from public.conta_crm_canal_buzon b where b.account_id = p_cuenta and b.estado = 'conectada') then
    raise exception 'RENTA · no hay ningún correo conectado al CRM por el que mandarlos.' using errcode = '22023';
  end if;
  insert into public.conta_renta_recordar_ajuste as j (account_id, encendido, a_los_dias, cada_dias, veces, base) values (p_cuenta, p_encendido, p_a_los, p_cada, p_veces, p_base)
  on conflict (account_id) do update set encendido = excluded.encendido, a_los_dias = excluded.a_los_dias, cada_dias = excluded.cada_dias, veces = excluded.veces, base = excluded.base, cambiado_por = auth.uid(), cambiado_at = clock_timestamp();
  if p_encendido then
    select count(*) into n from public._conta_renta_recordar_lista(p_cuenta) l where l.toca_at <= now() and l.para is not null;
    if p_cuantos is distinct from n then raise exception 'RENTA · ahora les tocaría a %. Míralo y vuelve a guardarlo.', case n when 1 then '1 cliente' else n || ' clientes' end using errcode = '40001'; end if;
  end if;
end $$;

create or replace function public.conta_renta_recordar_poner(p_declaracion uuid, p_si boolean) returns void
language plpgsql volatile security definer set search_path = public as $$
declare d public.conta_renta_declaracion;
begin
  d := public._conta_renta_suya(p_declaracion);
  if p_si then delete from public.conta_renta_no_recordar where declaracion_id = d.id;
  else insert into public.conta_renta_no_recordar (declaracion_id, account_id) values (d.id, d.account_id) on conflict do nothing; end if;
end $$;

-- El reloj. Diez por pasada; con la cuenta apagada no hace nada.
create or replace function public.conta_renta_recordar_pasada(p_ahora timestamptz default now()) returns integer
language plpgsql volatile security definer set search_path = public as $$
declare j public.conta_renta_recordar_ajuste; l record; v_id uuid; v_msg uuid; v_fallo text; v_claims text; v_texto jsonb; v_total integer := 0; v_local timestamp := p_ahora at time zone 'Europe/Madrid';
begin
  if auth.uid() is not null then raise exception 'Esto lo hace el reloj.' using errcode = '42501'; end if;
  if extract(isodow from v_local) > 5 or extract(hour from v_local) not between 10 and 12 then return 0; end if;
  for j in select * from public.conta_renta_recordar_ajuste where encendido for update skip locked loop
    -- Sin correo conectado no se gasta ningún intento: salen cuando lo haya.
    continue when not exists (select 1 from public.conta_crm_canal_buzon b where b.account_id = j.account_id and b.estado = 'conectada');
    for l in select * from public._conta_renta_recordar_lista(j.account_id, p_ahora) x where x.toca_at <= p_ahora and x.para is not null order by x.toca_at, x.declaracion_id limit 10 loop
      insert into public.conta_renta_recordatorio (account_id, declaracion_id, que, desde, numero, para, creado_at) values (j.account_id, l.declaracion_id, l.que, l.desde, l.numero, l.para, p_ahora)
      on conflict (declaracion_id, que, desde, numero) do nothing returning id into v_id;
      continue when v_id is null;
      v_claims := current_setting('request.jwt.claims', true); v_fallo := null; v_msg := null;
      begin
        perform set_config('request.jwt.claims', '{"role": "service_role"}', true);
        update public.conta_crm_registro set correo = l.para where id = l.registro_id and nullif(btrim(coalesce(correo, '')), '') is null;
        v_texto := public._conta_renta_recordar_texto(j.account_id, l.que, l.ejercicio, j.base || '/mi-renta.html#' || l.token, l.caduca_at);
        v_msg := public.conta_crm_mandar_mensaje(l.registro_id, 'correo', jsonb_build_object('asunto', v_texto ->> 'asunto'), v_texto ->> 'texto');
        if (select c.contacto from public.conta_crm_canal_mensaje m join public.conta_crm_canal_conversacion c on c.id = m.conversacion_id where m.id = v_msg) is distinct from l.para then
          raise exception 'Su conversación es con otra dirección de correo.' using errcode = '22023';
        end if;
        -- Como los envíos: no da por contestado a quien está esperando respuesta.
        update public.conta_crm_canal_mensaje set origen = 'envio' where id = v_msg;
      exception when others then get stacked diagnostics v_fallo = message_text; v_msg := null; end;
      perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
      update public.conta_renta_recordatorio set mensaje_id = v_msg, fallo = left(v_fallo, 300) where id = v_id;
      if v_fallo is null then v_total := v_total + 1; end if;
    end loop;
  end loop;
  return v_total;
end $$;

revoke all on function public._conta_renta_correo(uuid), public._conta_renta_recordar_lista(uuid, timestamptz, integer, integer, integer), public._conta_renta_recordar_texto(uuid, text, integer, text, timestamptz), public.conta_renta_recordar_pasada(timestamptz) from public, anon, authenticated;
grant execute on function public.conta_renta_recordar_pasada(timestamptz) to service_role;
revoke all on function public.conta_renta_recordatorios(uuid), public.conta_renta_recordatorios_cuantos(uuid, integer, integer, integer), public.conta_renta_recordatorios_poner(uuid, boolean, integer, integer, integer, text, integer), public.conta_renta_recordar_poner(uuid, boolean) from public, anon;
grant execute on function public.conta_renta_recordatorios(uuid), public.conta_renta_recordatorios_cuantos(uuid, integer, integer, integer), public.conta_renta_recordatorios_poner(uuid, boolean, integer, integer, integer, text, integer), public.conta_renta_recordar_poner(uuid, boolean) to authenticated, service_role;

do $$ begin
  if to_regclass('cron.job') is not null and exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-renta-recordatorios') then perform cron.unschedule('conta-renta-recordatorios'); end if;
    -- Hora UTC: de 8 a 12 cubre las 10 a 13 de Madrid en invierno y en verano; la función mira la de Madrid.
    perform cron.schedule('conta-renta-recordatorios', '*/5 8-12 * * 1-5', $cron$select public.conta_renta_recordar_pasada()$cron$);
  end if;
end $$;

do $$
declare t text;
begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
  if to_regprocedure('public._acc_politica_poner(text)') is not null then
    for t in select r.recurso from public.conta_acceso_recurso r where r.tipo = 'tabla' and r.propia and r.recurso in ('conta_renta_recordar_ajuste', 'conta_renta_recordatorio', 'conta_renta_no_recordar') loop perform public._acc_politica_poner(t); end loop;
  end if;
end $$;
