-- supabase/migrations/20261210T0010_r24r_recobro.sql
--
-- R24r (09/12) · IMPAGADOS: EL RECOBRO ENCIMA DE LA LISTA DEL MES. Solo el motor: la pantalla va después, con su maqueta.
-- Retoma el R24 donde lo dejaron #870 (paso 2, el calendario, puro: _shared/cobros/recobro.ts) y #892 (paso 3, sin
-- fusionar: de él se traen aquí, sin pantalla, los ajustes, «Reclamar solo», las paradas y el incobrable).
--
-- Impagados sale de la lista del mes (A19) y del recibo del mes (R24 · paso 1, conta_recibo_control), no de una lista
-- propia: las cuotas de GoCardless devueltas o fallidas que llevan los recibos de noviembre de 2026 en adelante (las del
-- mes y las arrastradas de meses anteriores), una vez cada una. De cada cuota se mira, contra lo que hay HOY:
--   · GoCardless después: el MISMO cargo vuelve a estar cobrado. La cuota siguiente de la misma suscripción NO paga la
--     devuelta (es la del mes siguiente, por el mismo importe: medido el 09/12 en las 33 de QBO y Anny que la tienen), así
--     que aquí no cuenta como pago. Ojo: la lista del mes (A19) sí la cuenta (su «cobro posterior de la misma cuota»), y
--     por eso marca «pagado» lo que no lo está; aquí se vuelve a mirar cada cuota y no se toca la A19 (va dicho en el PR);
--   · el banco (K14): un cobro casado a esa cuota (conta_banco_cobro_recibo);
--   · «pagado por otra vía», apuntado a mano (conta_gc_cobro_otra_via);
--   · la tarjeta asignada a su ficha y los cobros del banco casados a su ficha sin cuota: van aparte (cobros_sin_cuota)
--     y el modelo puro (_shared/cobros/impagados.ts) los aplica a la cuota pendiente más antigua, como «cubierta, por
--     revisar», nunca como pagada segura.
-- Y lo que la base no sabe de quién es se cuenta aparte, sin adivinar: las cuotas devueltas sin ficha («Pendiente de
-- revisar») y lo cobrado sin asignar a un cliente (tarjeta y transferencias sin cliente).
--
-- Reglas de Julio que guarda la base:
--   · Sin reintentos de GoCardless. 3 avisos cada 3 días (días 0, 3 y 6); el día 9 «Lo decide QBO». Los días y el número
--     de avisos, en Ajustes › Cobros (conta_recobro_ajuste; de serie 3 y 3).
--   · «Reclamar solo», por empresa, APAGADO al nacer y solo lo cambia un administrador. Apagado no sale nada: solo se
--     calcula «lo que saldría hoy». Aquí no hay nada que mande: ni correo, ni enlace, ni Bitrix24.
--   · «Actualizar Bitrix24», APAGADO al nacer y sin función que lo encienda: nada se escribe en Bitrix24.
--   · El TPV Redsys de QBO no está configurado: el aviso va sin enlace, con el IBAN de la empresa para transferencia, y
--     marcado «falta el TPV» (conta_impagados lo dice). No se toca ninguna configuración de Redsys.
--   · Recargo por devuelto: concepto 0018, 1,65 € + IVA = 2,00 € por cuota devuelta (0 si no se llegó a cargar).
--
--   1 · conta_recobro_ajuste, conta_recobro_parada y conta_recobro_aviso (NUEVAS, vacías). Con las mismas columnas que
--       las de #892 (staging ya las tiene, de su rama) más las del R24r en add column: valen en los dos órdenes. El aviso
--       es la memoria del calendario: lo escribirá quien mande, con la pantalla y su confirmación. Hoy no lo escribe nadie.
--   2 · conta_impagados(empresa, hoy) (NUEVA, solo lee): lo que el modelo puro necesita.
--   3 · conta_recobro_ajustes_guardar, conta_recobro_reclamar_solo, conta_recobro_parar y conta_recobro_incobrable
--       (NUEVAS; de #892, sin el texto del correo ni el enlace).
--
-- Solo añade: no cambia ni rellena nada de lo que existe. No toca la lista del mes (A19), GoCardless, el banco, Bitrix24,
-- Redsys ni nada del camino del pedido. El real lo lanza Julio.
-- Vuelta atrás: supabase/vuelta-atras/20261210T0010_r24r_recobro.down.sql

-- 1 · Las tablas --------------------------------------------------------------------------------------------------------------
create table if not exists public.conta_recobro_ajuste (
  company_id          uuid primary key references public.company(id) on delete cascade,
  account_id          uuid not null references public.accounts(id) on delete cascade,
  cada_dias           integer not null default 3 check (cada_dias between 1 and 15),
  avisos              integer not null default 3 check (avisos between 1 and 5),
  reclamar_solo       boolean not null default false,
  reclamar_solo_at    timestamptz,
  reclamar_solo_por   text,
  asunto              text check (asunto is null or length(asunto) <= 200),
  cuerpo              text check (cuerpo is null or length(cuerpo) <= 4000),
  cambiado_at         timestamptz not null default now(),
  cambiado_por        text
);
-- «Actualizar Bitrix24»: apagado y sin poder encenderse aún. Va aparte (add column) para que la tabla sea la misma que la
-- de #892 (staging ya la tiene de su rama) y valga en los dos órdenes.
alter table public.conta_recobro_ajuste add column if not exists actualizar_bitrix24 boolean not null default false
  constraint conta_recobro_ajuste_bitrix24_apagado check (actualizar_bitrix24 = false);
comment on table public.conta_recobro_ajuste is
  'R24r · El recobro de cada empresa: cada cuántos días y cuántos avisos (de serie 3 y 3), «Reclamar solo» (apagado al nacer; solo un administrador) y el texto del aviso (asunto y cuerpo, para cuando haya pantalla). «Actualizar Bitrix24» apagado y sin poder encenderse aún (CHECK). Solo lo escriben las funciones conta_recobro_*.';
alter table public.conta_recobro_ajuste enable row level security;
drop policy if exists conta_recobro_ajuste_leer on public.conta_recobro_ajuste;
create policy conta_recobro_ajuste_leer on public.conta_recobro_ajuste for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_recobro_ajuste from anon, authenticated;
grant select on public.conta_recobro_ajuste to authenticated;
grant all on public.conta_recobro_ajuste to service_role;

create table if not exists public.conta_recobro_parada (
  recibo_id   uuid primary key references public.conta_recibo_control(id) on delete cascade,
  account_id  uuid not null references public.accounts(id) on delete cascade,
  company_id  uuid not null references public.company(id) on delete cascade,
  parada      text not null check (parada in ('dice_que_ha_pagado', 'pausado')),
  por         text,
  at          timestamptz not null default now()
);
comment on table public.conta_recobro_parada is 'R24r · Un recobro parado a mano: «Dice que ha pagado» (se espera a ver el dinero) o pausado por QBO.';
alter table public.conta_recobro_parada enable row level security;
drop policy if exists conta_recobro_parada_leer on public.conta_recobro_parada;
create policy conta_recobro_parada_leer on public.conta_recobro_parada for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_recobro_parada from anon, authenticated;
grant select on public.conta_recobro_parada to authenticated;
grant all on public.conta_recobro_parada to service_role;

create table if not exists public.conta_recobro_aviso (
  id             uuid primary key default gen_random_uuid(),
  account_id     uuid not null references public.accounts(id) on delete cascade,
  company_id     uuid not null references public.company(id) on delete cascade,
  recibo_id      uuid not null references public.conta_recibo_control(id) on delete cascade,
  n              integer not null check (n between 1 and 5),
  de             integer not null check (de between 1 and 5),
  -- El enlace de pago, cuando haya TPV (#892 lo ata a conta_recobro_enlace; aquí no hay enlace todavía).
  enlace_id      uuid,
  para           text not null,
  estado         text not null default 'enviando' check (estado in ('enviando', 'enviado', 'fallo')),
  a_mano         boolean not null default false,
  quien_id       uuid,
  quien_nombre   text,
  creado_at      timestamptz not null default now(),
  resuelto_at    timestamptz,
  proveedor      text not null default 'gmail' check (proveedor = 'gmail'),
  proveedor_id   text unique,
  motivo         text,
  remitente      text,
  asunto         text
);
-- Lo del R24r, aparte (add column, admiten nulos) por lo mismo que arriba: cómo se pide pagar y por cuánto.
alter table public.conta_recobro_aviso
  add column if not exists forma_pago text constraint conta_recobro_aviso_forma_pago_ck check (forma_pago is null or forma_pago in ('enlace', 'transferencia')),
  add column if not exists falta_tpv boolean,
  add column if not exists devuelto_cent integer constraint conta_recobro_aviso_devuelto_ck check (devuelto_cent is null or devuelto_cent > 0),
  add column if not exists recargo_cent integer constraint conta_recobro_aviso_recargo_ck check (recargo_cent is null or recargo_cent >= 0);
create unique index if not exists conta_recobro_aviso_uno on public.conta_recobro_aviso (recibo_id, n) where estado in ('enviando', 'enviado');
create index if not exists conta_recobro_aviso_empresa on public.conta_recobro_aviso (company_id, creado_at desc);
comment on table public.conta_recobro_aviso is
  'R24r · Cada aviso de recobro de un recibo: qué aviso es (n de de), a quién, cómo se le pide pagar (enlace o transferencia, y si falta el TPV), quién lo confirmó y el resultado. Es la memoria del calendario. Hoy no lo escribe nadie: lo escribirá el envío, con la pantalla y su confirmación.';
alter table public.conta_recobro_aviso enable row level security;
drop policy if exists conta_recobro_aviso_leer on public.conta_recobro_aviso;
create policy conta_recobro_aviso_leer on public.conta_recobro_aviso for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_recobro_aviso from anon, authenticated;
grant select on public.conta_recobro_aviso to authenticated;
grant all on public.conta_recobro_aviso to service_role;

-- 2 · Lo que lee el motor -------------------------------------------------------------------------------------------------------
create or replace function public._conta_recobro_correo(p text) returns text language sql immutable as $$
  select case when lower(btrim(coalesce(p, ''))) ~ '^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>"]+$' then lower(btrim(p)) end $$;
revoke all on function public._conta_recobro_correo(text) from public, anon;

create or replace function public.conta_impagados(p_company uuid, p_hoy date default null)
returns jsonb language plpgsql stable security definer set search_path = public as $impagados$
declare
  v_cuenta uuid;
  v_hoy date := coalesce(p_hoy, (now() at time zone 'Europe/Madrid')::date);
  v_desde constant date := date '2026-11-01';
  a public.conta_recobro_ajuste;
  v_iban text;
  v_bancos int;
  v_cuotas jsonb;
  v_vistas text[];
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not (public.belongs_to_account(v_cuenta) or auth.role() = 'service_role') then
    raise exception 'Esa empresa no está.' using errcode = 'P0002';
  end if;
  select * into a from public.conta_recobro_ajuste where company_id = p_company;
  -- La cuenta para la transferencia: la de banco activa de la empresa (la predeterminada si hay varias). Si no hay una
  -- sola clara, ninguna: no se adivina.
  select count(*) into v_bancos from public.treasury_account where company_id = p_company and kind = 'bank' and is_active and iban is not null;
  select iban into v_iban from public.treasury_account where company_id = p_company and kind = 'bank' and is_active and iban is not null
    and (v_bancos = 1 or is_default) order by is_default desc limit 1;

  with lin as (
    -- Las cuotas de GoCardless devueltas de los recibos de noviembre de 2026 hasta el mes de hoy (las del mes y las
    -- arrastradas; también las que la A19 da por pagadas): una vez cada una, la del recibo más nuevo.
    select distinct on (x->>'id') r.party_id, x->>'id' gc_id
      from public.conta_recibo_control r, jsonb_array_elements(r.lineas) x
     where r.company_id = p_company and r.mes >= to_char(v_desde, 'YYYY-MM') and r.mes <= to_char(v_hoy, 'YYYY-MM') and r.estado <> 'anulado'
       and x->>'via' = 'gocardless' and x->>'clase' in ('devuelto', 'sin_cargo', 'pagado')
     order by x->>'id', r.mes desc, r.igualado_at desc
  ), c as (
    select l.party_id, g.gc_id, g.estado, g.fecha, g.devuelto_el, round(g.importe * 100)::int cent, g.motivo_es,
           (select r.id from public.conta_recibo_control r where r.company_id = p_company and r.party_id = l.party_id and r.mes = to_char(g.fecha, 'YYYY-MM')) recibo_id,
           ov.fecha ov_fecha, br.fecha br_fecha
      from lin l
      join public.conta_gc_cobro g on g.company_id = p_company and g.gc_id = l.gc_id
      left join lateral (select o.fecha from public.conta_gc_cobro_otra_via o where o.company_id = p_company and o.gc_id = g.gc_id limit 1) ov on true
      left join lateral (select bc.fecha from public.conta_banco_cobro_recibo b join public.conta_banco_cobro bc on bc.company_id = b.company_id and bc.movement_id = b.movement_id
                          where b.company_id = p_company and b.gc_id = g.gc_id order by bc.fecha limit 1) br on true
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'gc_id', c.gc_id, 'recibo_id', c.recibo_id, 'party_id', c.party_id, 'cliente', coalesce(nullif(btrim(p.name), ''), 'Cliente sin nombre'),
      'codigo', cc.codigo_cliente, 'mes', to_char(c.fecha, 'YYYY-MM'), 'estado_gc', c.estado, 'fecha', c.fecha, 'devuelto_el', c.devuelto_el,
      'cent', c.cent, 'motivo', c.motivo_es,
      'pagado_por', case when c.ov_fecha is not null then 'otra_via' when c.br_fecha is not null then 'banco' end,
      'pagado_el', coalesce(c.ov_fecha, c.br_fecha),
      'correo', public._conta_recobro_correo(f.email)) order by p.name, c.fecha, c.gc_id), '[]'::jsonb),
    coalesce(array_agg(c.gc_id), '{}')
    into v_cuotas, v_vistas
    from c
    left join public.party p on p.id = c.party_id
    left join public.conta_cobro_cliente cc on cc.company_id = p_company and cc.party_id = c.party_id
    left join lateral (select x.email from public.customer_fiscal x where x.party_id = c.party_id and x.account_id = v_cuenta limit 1) f on true;

  return jsonb_build_object(
    'hoy', v_hoy, 'desde', v_desde,
    'empresa', coalesce((select coalesce(nullif(btrim(trade_name), ''), nullif(btrim(legal_name), '')) from public.company where id = p_company), 'la empresa'),
    'cuotas', v_cuotas,
    -- La tarjeta asignada a la ficha y el banco casado a la ficha sin cuota, desde el 01/11: no dicen qué cuota pagan.
    'cobros_sin_cuota', coalesce((
      select jsonb_agg(jsonb_build_object('party_id', s.party_id, 'via', s.via, 'fecha', s.fecha, 'cent', s.cent) order by s.party_id, s.fecha)
      from (
        select b.party_id, b.via, b.fecha, round(b.importe * 100)::int cent
          from public.conta_banco_cobro b
         where b.company_id = p_company and b.estado = 'casado' and b.party_id is not null and b.fecha >= v_desde and b.fecha <= v_hoy
           and b.via in ('transferencia', 'traspaso', 'bizum', 'cajero')
           and not exists (select 1 from public.conta_banco_cobro_recibo x where x.company_id = b.company_id and x.movement_id = b.movement_id)
        union all
        select t.party_id, 'tarjeta', (t.pagado_en at time zone 'Europe/Madrid')::date, round(t.importe * 100)::int
          from public.conta_banco_cobro_tarjeta t
         where t.company_id = p_company and t.estado = 'casado' and t.party_id is not null
           and (t.pagado_en at time zone 'Europe/Madrid')::date >= v_desde and (t.pagado_en at time zone 'Europe/Madrid')::date <= v_hoy
      ) s where s.party_id in (select (x->>'party_id')::uuid from jsonb_array_elements(v_cuotas) x)), '[]'::jsonb),
    -- Las cuotas devueltas de GoCardless desde el 01/11 que no están en ningún recibo (sin ficha: «Pendiente de revisar»).
    -- Con las de arriba, cuadra con GoCardless al céntimo.
    'sin_ficha', (
      select jsonb_build_object('cuotas', count(*), 'cent', coalesce(sum(round(g.importe * 100)), 0)::bigint)
        from public.conta_gc_cobro g
       where g.company_id = p_company and g.fecha >= v_desde and g.fecha <= v_hoy
         and g.estado in ('failed', 'charged_back', 'late_failure_settled', 'chargeback_settled', 'cancelled', 'customer_approval_denied')
         and not (g.gc_id = any (v_vistas))),
    -- Lo cobrado sin asignar a un cliente desde el 01/11 (tarjeta y transferencias, Bizum o cajero sin cliente): se
    -- descuenta de la deuda total y es una tarea aparte («Asignar los cobros a su cliente»).
    'sin_asignar', (
      select jsonb_build_object('cobros', count(*), 'cent', coalesce(sum(s.cent), 0)::bigint)
        from (
          select round(t.importe * 100)::int cent from public.conta_banco_cobro_tarjeta t
           where t.company_id = p_company and t.estado <> 'casado' and (t.pagado_en at time zone 'Europe/Madrid')::date between v_desde and v_hoy
          union all
          select round(b.importe * 100)::int from public.conta_banco_cobro b
           where b.company_id = p_company and b.estado in ('por_confirmar', 'sin_cliente') and b.via in ('transferencia', 'bizum', 'cajero') and b.fecha between v_desde and v_hoy
        ) s),
    'ajustes', jsonb_build_object('cada_dias', coalesce(a.cada_dias, 3), 'avisos', coalesce(a.avisos, 3), 'reclamar_solo', coalesce(a.reclamar_solo, false),
                                  'reclamar_solo_at', a.reclamar_solo_at, 'reclamar_solo_por', a.reclamar_solo_por, 'actualizar_bitrix24', false),
    'tpv', coalesce(public._s01_proveedor_enlace(p_company) = 'redsys', false),
    'iban', v_iban,
    'avisos', coalesce((select jsonb_agg(jsonb_build_object('recibo_id', v.recibo_id, 'n', v.n, 'el', (v.creado_at at time zone 'Europe/Madrid')::date) order by v.recibo_id, v.n)
                          from public.conta_recobro_aviso v where v.company_id = p_company and v.estado = 'enviado'), '[]'::jsonb),
    'paradas', coalesce((select jsonb_agg(jsonb_build_object('recibo_id', x.recibo_id, 'parada', x.parada)) from public.conta_recobro_parada x where x.company_id = p_company), '[]'::jsonb),
    'recibos_cerrados', coalesce((select jsonb_agg(jsonb_build_object('recibo_id', r.id, 'estado', r.estado)) from public.conta_recibo_control r
                                   where r.company_id = p_company and r.estado in ('pagado', 'incobrable') and r.mes >= to_char(v_desde, 'YYYY-MM')), '[]'::jsonb));
end $impagados$;
comment on function public.conta_impagados(uuid, date) is
  'R24r · Lo que necesita el motor de impagados (_shared/cobros/impagados.ts): las cuotas devueltas de los recibos del mes desde noviembre de 2026, con su estado de hoy en GoCardless y su pago atado (otra vía o banco); los cobros del cliente sin cuota; lo devuelto sin ficha y lo cobrado sin asignar; los ajustes, el TPV, la cuenta para transferencia, los avisos enviados y las paradas. Solo lee; cualquiera de la cuenta, o el servicio.';
revoke all on function public.conta_impagados(uuid, date) from public, anon;
grant execute on function public.conta_impagados(uuid, date) to authenticated, service_role;

-- 3 · Ajustes, «Reclamar solo», parar e incobrable (de #892) ---------------------------------------------------------------
create or replace function public.conta_recobro_ajustes_guardar(p_company uuid, p_cada_dias integer, p_avisos integer, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_quien text := coalesce(p_quien_nombre, public.conta_nombre_actor());
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_cuenta) then
    raise exception 'Solo un administrador o un encargado cambia los avisos de los impagados.' using errcode = '42501';
  end if;
  if p_cada_dias is null or p_cada_dias < 1 or p_cada_dias > 15 then raise exception 'Entre aviso y aviso, de 1 a 15 días.' using errcode = '22023'; end if;
  if p_avisos is null or p_avisos < 1 or p_avisos > 5 then raise exception 'De 1 a 5 avisos.' using errcode = '22023'; end if;
  insert into public.conta_recobro_ajuste (company_id, account_id, cada_dias, avisos, cambiado_at, cambiado_por)
  values (p_company, v_cuenta, p_cada_dias, p_avisos, now(), v_quien)
  on conflict (company_id) do update set cada_dias = excluded.cada_dias, avisos = excluded.avisos, cambiado_at = now(), cambiado_por = v_quien;
  return jsonb_build_object('frase', format('Guardado: %s %s, cada %s %s.', p_avisos, case when p_avisos = 1 then 'aviso' else 'avisos' end, p_cada_dias,
                                            case when p_cada_dias = 1 then 'día' else 'días' end));
end $$;
revoke all on function public.conta_recobro_ajustes_guardar(uuid, integer, integer, text) from public, anon;
grant execute on function public.conta_recobro_ajustes_guardar(uuid, integer, integer, text) to authenticated;

create or replace function public.conta_recobro_reclamar_solo(p_company uuid, p_encendido boolean, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_quien text := coalesce(p_quien_nombre, public.conta_nombre_actor());
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_of(v_cuenta) then
    raise exception 'Solo un administrador de la cuenta enciende o apaga «Reclamar solo».' using errcode = '42501';
  end if;
  insert into public.conta_recobro_ajuste (company_id, account_id, reclamar_solo, reclamar_solo_at, reclamar_solo_por, cambiado_at, cambiado_por)
  values (p_company, v_cuenta, coalesce(p_encendido, false), now(), v_quien, now(), v_quien)
  on conflict (company_id) do update set reclamar_solo = excluded.reclamar_solo, reclamar_solo_at = now(), reclamar_solo_por = v_quien, cambiado_at = now(), cambiado_por = v_quien;
  return jsonb_build_object('reclamar_solo', coalesce(p_encendido, false),
    'frase', case when p_encendido then 'Encendido: los avisos de cada día salen cuando una persona los confirma.'
                  else 'Apagado: no sale ningún aviso, tampoco confirmándolo. Se sigue calculando lo que saldría hoy.' end);
end $$;
revoke all on function public.conta_recobro_reclamar_solo(uuid, boolean, text) from public, anon;
grant execute on function public.conta_recobro_reclamar_solo(uuid, boolean, text) to authenticated;

create or replace function public.conta_recobro_parar(p_recibo uuid, p_parada text, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.conta_recibo_control; v_quien text := coalesce(p_quien_nombre, public.conta_nombre_actor()); v_texto text;
begin
  select * into r from public.conta_recibo_control where id = p_recibo;
  if r.id is null or not public.belongs_to_account(r.account_id) then raise exception 'Ese recibo no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(r.account_id) then raise exception 'Solo un administrador o un encargado para o sigue un recobro.' using errcode = '42501'; end if;
  if p_parada is not null and p_parada not in ('dice_que_ha_pagado', 'pausado') then raise exception 'Se para por «dice_que_ha_pagado» o «pausado».' using errcode = '22023'; end if;
  if p_parada is null then
    delete from public.conta_recobro_parada where recibo_id = p_recibo;
    v_texto := 'El recobro sigue: vuelven a tocar los avisos.';
  else
    insert into public.conta_recobro_parada (recibo_id, account_id, company_id, parada, por, at) values (p_recibo, r.account_id, r.company_id, p_parada, v_quien, now())
    on conflict (recibo_id) do update set parada = excluded.parada, por = excluded.por, at = now();
    v_texto := case p_parada when 'dice_que_ha_pagado' then 'Parado: el cliente dice que ha pagado. Se espera a ver el dinero en el banco.' else 'Parado: QBO lo ha pausado.' end;
  end if;
  insert into public.conta_recibo_control_evento (account_id, company_id, recibo_id, de, a, texto, quien) values (r.account_id, r.company_id, r.id, r.estado, r.estado, v_texto, v_quien);
  return jsonb_build_object('frase', v_texto);
end $$;
revoke all on function public.conta_recobro_parar(uuid, text, text) from public, anon;
grant execute on function public.conta_recobro_parar(uuid, text, text) to authenticated;

create or replace function public.conta_recobro_incobrable(p_recibo uuid, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.conta_recibo_control; v_quien text := coalesce(p_quien_nombre, public.conta_nombre_actor());
begin
  select * into r from public.conta_recibo_control where id = p_recibo for update;
  if r.id is null or not public.belongs_to_account(r.account_id) then raise exception 'Ese recibo no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(r.account_id) then raise exception 'Solo un administrador o un encargado da un recibo por incobrable.' using errcode = '42501'; end if;
  if r.estado not in ('devuelto', 'reclamado') then raise exception 'Solo un recibo devuelto o reclamado pasa a incobrable (este está «%»).', r.estado using errcode = '22023'; end if;
  update public.conta_recibo_control set estado = 'incobrable', cambiado_at = now() where id = r.id;
  insert into public.conta_recibo_control_evento (account_id, company_id, recibo_id, de, a, texto, quien)
  values (r.account_id, r.company_id, r.id, r.estado, 'incobrable', 'QBO lo da por incobrable: no salen más avisos.', v_quien);
  return jsonb_build_object('frase', 'Dado por incobrable: no salen más avisos.');
end $$;
revoke all on function public.conta_recobro_incobrable(uuid, text) from public, anon;
grant execute on function public.conta_recobro_incobrable(uuid, text) to authenticated;
