-- supabase/migrations/20261220T1130_iepnsq_te3a_nota_extra.sql
--
-- cambia: public._conta_cargo_extra_fusionar() · prueba: supabase/staging/sql/20261220_iepnsq_te3a_nota_extra_prueba.sql
-- cambia: public._conta_cargo_extra_tras_borrar() · prueba: supabase/staging/sql/20261220_iepnsq_te3a_nota_extra_prueba.sql
-- cambia: public.conta_trabajo_extra_anadir(uuid,uuid,uuid,text,integer,text,integer,text,text,text,numeric,boolean) · prueba: supabase/staging/sql/20261220_iepnsq_te3a_nota_extra_prueba.sql
-- cambia: public.conta_cargo_extra_anular(uuid,text) · prueba: supabase/staging/sql/20261220_iepnsq_te3a_nota_extra_prueba.sql
-- cambia: public.conta_trabajo_extra_anular(uuid,text) · prueba: supabase/staging/sql/20261220_iepnsq_te3a_nota_extra_prueba.sql
-- cambia: public.conta_trabajo_extra_aprobar(uuid,boolean,text) · prueba: supabase/staging/sql/20261220_iepnsq_te3a_nota_extra_prueba.sql
-- cambia: public.conta_cargo_extra · prueba: supabase/staging/sql/20261220_iepnsq_te3a_nota_extra_prueba.sql
-- cambia: public.conta_gc_cobro_factura · prueba: supabase/staging/sql/20261220_iepnsq_te3a_nota_extra_prueba.sql
--
-- TE3a · Base de la «nota extra»: la nota propia de un trabajo extra que se cobra «ahora, aparte» (spec: TE3_especificacion.md, opción B).
-- REGLA DE ORO: el ciclo del mes no se toca. NO se usa conta_recibo ni conta_recibo_control; la nota extra vive en su tabla.
--
--   · AÑADE conta_extra_nota (1:1 con conta_cargo_extra) y conta_extra_nota_evento (su historial), con disparador de nota fija.
--   · AÑADE conta_extra_nota_preparar (interna), conta_extra_nota_emitir, conta_extra_nota_anular y conta_extra_notas (lista).
--     La numeración es la MISMA serie NC-AAAA-nnnnn: usa el contador conta_nota_cargo_contador, con for update, así que una nota
--     extra y una del mes nunca repiten número ni dejan hueco.
--   · AÑADE la guardia de doble factura (disparador before insert en conta_gc_cobro_factura): «Facturar el mes» no factura un cobro de
--     una nota extra; solo lo facturará _conta_extra_nota_facturar (TE3c) con el ajuste conta.te3_factura_de_nota. El de C5 no se toca.
--   · AÑADE un disparador en conta_cargo_extra: quitar un cargo «aparte» quita su nota (o se niega si ya se cargó).
--   · CAMBIA EN CALIENTE (respaldo antes, byte a byte en la vuelta atrás):
--       conta_trabajo_extra_anadir: acepta forma «aparte» (1 cobro, mes actual, nota propia; el enlace se sigue negando hasta TE3d).
--       conta_trabajo_extra_aprobar: aprobar un «aparte» prepara su nota extra en vez de tocar la nota del mes.
--       _conta_cargo_extra_fusionar y _conta_cargo_extra_tras_borrar: añaden «forma <> 'aparte'» a lo que entra en la nota del mes.
--       conta_cargo_extra_anular y conta_trabajo_extra_anular: un cargo «aparte» se quita SIN mirar ni tocar la nota del mes (su nota extra se cancela por el disparador).
--     Hoy hay 0 cargos «aparte» (TE1 y TE2 los negaban): con 0 filas, nada cambia.
-- No cobra, no avisa a nadie y no cambia ninguna fila existente. Vuelta atrás: supabase/vuelta-atras/20261220T1130_iepnsq_te3a_nota_extra.down.sql

-- ── 1 · Respaldo de lo que se cambia en caliente ────────────────────────────────────────────────────────────────
select public._respaldar_funcion('public._conta_cargo_extra_fusionar()', '20261220T1130_iepnsq_te3a_nota_extra');
select public._respaldar_funcion('public._conta_cargo_extra_tras_borrar()', '20261220T1130_iepnsq_te3a_nota_extra');
select public._respaldar_funcion('public.conta_trabajo_extra_anadir(uuid,uuid,uuid,text,integer,text,integer,text,text,text,numeric,boolean)', '20261220T1130_iepnsq_te3a_nota_extra');
select public._respaldar_funcion('public.conta_trabajo_extra_aprobar(uuid,boolean,text)', '20261220T1130_iepnsq_te3a_nota_extra');
select public._respaldar_funcion('public.conta_cargo_extra_anular(uuid,text)', '20261220T1130_iepnsq_te3a_nota_extra');
select public._respaldar_funcion('public.conta_trabajo_extra_anular(uuid,text)', '20261220T1130_iepnsq_te3a_nota_extra');

-- ── 2 · Las tablas ──────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_extra_nota (
  id                  uuid primary key default gen_random_uuid(),
  account_id          uuid not null references public.accounts(id) on delete cascade,
  company_id          uuid not null references public.company(id) on delete cascade,
  party_id            uuid not null references public.party(id),
  cargo_extra_id      uuid not null unique references public.conta_cargo_extra(id),
  numero              text,
  emitida_at          timestamptz,
  emitida_por         uuid,
  emitida_por_name    text,
  medio               text not null check (medio in ('domiciliacion', 'enlace')),
  lineas              jsonb not null,
  total_cent          integer not null check (total_cent > 0),
  cargo_el            date,
  estado              text not null default 'preparada' check (estado in
    ('preparada', 'emitida', 'avisada', 'enviada', 'en_el_banco', 'cobrada', 'facturada', 'devuelta', 'retrocedida', 'cancelada', 'anulada')),
  aviso_at            timestamptz,
  gc_cobro_id         text,
  gc_estado           text,
  mandato_gc_id       text,
  entorno             text,
  enviado_por         uuid,
  enviado_por_name    text,
  enlace_id           uuid,
  cobrado_visto_at    timestamptz,
  confirmado_el       date,
  invoice_id          uuid references public.customer_invoice(id),
  asiento_cobro       uuid,
  asiento_devolucion  uuid,
  motivo_devolucion   text,
  anulada_motivo      text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint conta_extra_nota_numero_ck check (numero is null or (numero ~ '^NC-\d{4}-\d{5}$' and emitida_at is not null))
);
create unique index if not exists conta_extra_nota_numero on public.conta_extra_nota (company_id, numero) where numero is not null;
create unique index if not exists conta_extra_nota_gc_cobro on public.conta_extra_nota (company_id, gc_cobro_id) where gc_cobro_id is not null;
create index if not exists conta_extra_nota_cliente on public.conta_extra_nota (company_id, party_id);
comment on table public.conta_extra_nota is 'TE3a · La nota de cargo propia de un trabajo extra cobrado «ahora, aparte» (1:1 con conta_cargo_extra). Misma serie NC que las notas del mes, pero NO es conta_recibo: el ciclo del mes no la ve.';
alter table public.conta_extra_nota enable row level security;
drop policy if exists conta_extra_nota_leer on public.conta_extra_nota;
create policy conta_extra_nota_leer on public.conta_extra_nota for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_extra_nota from anon;
revoke insert, update, delete on public.conta_extra_nota from authenticated;
grant select on public.conta_extra_nota to authenticated;
grant all on public.conta_extra_nota to service_role;

create table if not exists public.conta_extra_nota_evento (
  id          uuid primary key default gen_random_uuid(),
  account_id  uuid not null references public.accounts(id) on delete cascade,
  nota_id     uuid not null references public.conta_extra_nota(id) on delete cascade,
  tipo        text not null check (tipo in ('preparada', 'emitida', 'avisada', 'enviada', 'en_el_banco', 'cobrada', 'facturada', 'devuelta', 'retrocedida', 'cancelada', 'anulada', 'fallo', 'enlace')),
  frase       text not null,
  datos       jsonb not null default '{}'::jsonb,
  por_name    text,
  at          timestamptz not null default clock_timestamp()
);
create index if not exists conta_extra_nota_evento_nota on public.conta_extra_nota_evento (nota_id, at);
comment on table public.conta_extra_nota_evento is 'TE3a · El historial de una nota extra (lo lee TE4).';
alter table public.conta_extra_nota_evento enable row level security;
drop policy if exists conta_extra_nota_evento_leer on public.conta_extra_nota_evento;
create policy conta_extra_nota_evento_leer on public.conta_extra_nota_evento for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_extra_nota_evento from anon;
revoke insert, update, delete on public.conta_extra_nota_evento from authenticated;
grant select on public.conta_extra_nota_evento to authenticated;
grant all on public.conta_extra_nota_evento to service_role;

-- La nota extra emitida no cambia (como conta_recibo_nota_fija): con número no cambian número, líneas, total, empresa ni cliente; no se borra; anulada no vuelve.
create or replace function public._conta_extra_nota_fija()
returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    if old.numero is not null then raise exception 'La nota % ya está emitida: no se borra. Si no se ha cargado, se anula con su motivo.', old.numero using errcode = '23514'; end if;
    return old;
  end if;
  if old.estado in ('cancelada', 'anulada') and new.estado is distinct from old.estado then
    raise exception 'La nota % está quitada: se queda así.', coalesce(old.numero, old.id::text) using errcode = '23514';
  end if;
  if old.numero is null then return new; end if;
  if new.numero is distinct from old.numero then raise exception 'La nota % no cambia de número.', old.numero using errcode = '23514'; end if;
  if new.lineas is distinct from old.lineas or new.total_cent is distinct from old.total_cent or new.company_id is distinct from old.company_id
     or new.party_id is distinct from old.party_id or new.emitida_at is distinct from old.emitida_at
     or new.cargo_extra_id is distinct from old.cargo_extra_id or new.account_id is distinct from old.account_id or new.medio is distinct from old.medio then
    raise exception 'La nota % ya está emitida: sus líneas y su importe no cambian. Si no se ha cargado, anúlala.', old.numero using errcode = '23514';
  end if;
  return new;
end $$;
revoke all on function public._conta_extra_nota_fija() from public, anon, authenticated;
drop trigger if exists conta_extra_nota_fija on public.conta_extra_nota;
create trigger conta_extra_nota_fija before update or delete on public.conta_extra_nota for each row execute function public._conta_extra_nota_fija();

-- ── 3 · Ayudas internas ─────────────────────────────────────────────────────────────────────────────────────────
create or replace function public._conta_extra_nota_evento(p_nota uuid, p_tipo text, p_frase text, p_datos jsonb default '{}'::jsonb, p_por text default null)
returns void language sql security definer set search_path = public as $$
  insert into public.conta_extra_nota_evento (account_id, nota_id, tipo, frase, datos, por_name)
  select n.account_id, n.id, p_tipo, p_frase, coalesce(p_datos, '{}'::jsonb), p_por from public.conta_extra_nota n where n.id = p_nota
$$;
revoke all on function public._conta_extra_nota_evento(uuid, text, text, jsonb, text) from public, anon, authenticated;

-- El mandato vivo del cliente (el mismo cálculo que conta_trabajo_extra_anadir y _medios).
create or replace function public._conta_extra_mandato_vivo(p_company uuid, p_party uuid)
returns text language sql stable security definer set search_path = public as $$
  select m.gc_id from public.conta_cobro_cliente cc
    join public.conta_gc_mandato m on m.company_id = cc.company_id and m.gc_cliente_id = cc.gc_cliente_id
   where cc.company_id = p_company and cc.party_id = p_party and cc.gc_cliente_id is not null
     and m.estado in ('pending_customer_approval', 'pending_submission', 'submitted', 'active')
   order by m.creado desc nulls last limit 1
$$;
revoke all on function public._conta_extra_mandato_vivo(uuid, uuid) from public, anon, authenticated;

-- Tres días hábiles de SEPA desde hoy (en Madrid): lunes 21/12 → jueves 24/12; viernes 18/12 → miércoles 23/12.
create or replace function public._conta_extra_cargo_el(p_desde date)
returns date language plpgsql stable set search_path = public as $$
declare v_d date := p_desde; v_n int := 0;
begin
  while v_n < 3 loop
    v_d := v_d + 1;
    if public._conta_dia_sepa(v_d) then v_n := v_n + 1; end if;
  end loop;
  return v_d;
end $$;
revoke all on function public._conta_extra_cargo_el(date) from public, anon, authenticated;

-- ── 4 · Preparar la nota de un cargo «aparte» (interna) ────────────────────────────────────────────────────────
-- La llaman conta_trabajo_extra_anadir (por apuntar) y conta_trabajo_extra_aprobar. Idempotente: si ya hay nota, devuelve la que hay.
create or replace function public.conta_extra_nota_preparar(p_cargo uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare e public.conta_cargo_extra; v_id uuid;
begin
  select * into e from public.conta_cargo_extra where id = p_cargo for update;
  if e.id is null then raise exception 'Ese cargo no está.' using errcode = 'P0002'; end if;
  if e.forma <> 'aparte' then raise exception 'Solo un cargo «ahora, aparte» tiene nota propia.' using errcode = '22023'; end if;
  if e.anulado_at is not null or e.estado_aprobacion not in ('no_hace_falta', 'aprobado') or e.pausado_at is not null then
    raise exception 'Ese cargo está quitado, en pausa o espera visto bueno: no se prepara su nota.' using errcode = '22023';
  end if;
  select id into v_id from public.conta_extra_nota where cargo_extra_id = e.id;
  if v_id is not null then return v_id; end if;
  insert into public.conta_extra_nota (account_id, company_id, party_id, cargo_extra_id, medio, lineas, total_cent)
  values (e.account_id, e.company_id, e.party_id, e.id, e.medio,
          jsonb_build_array(jsonb_build_object('concepto', e.concepto, 'cantidad', 1, 'precioCent', e.base_cent, 'ivaPct', e.iva_pct, 'retencionPct', e.retencion_pct)),
          e.total_cent)
  returning id into v_id;
  perform public._conta_extra_nota_evento(v_id, 'preparada', format('Nota preparada: %s (%s).', e.concepto, public._conta_gestoria_euros(e.total_cent / 100.0)),
    jsonb_build_object('cargo', e.id, 'total_cent', e.total_cent), coalesce(e.creado_por_name, 'Sumied'));
  return v_id;
end $$;
revoke all on function public.conta_extra_nota_preparar(uuid) from public, anon, authenticated;

-- ── 5 · Emitir ──────────────────────────────────────────────────────────────────────────────────────────────────
-- Da el número NC-AAAA-nnnnn (año de hoy en Madrid, el contador de las notas del mes: una sola serie), fija las líneas y el día del cargo.
-- p_total_cent es lo que la persona ve y confirma: si no es el total de la nota, NO emite y lo dice (regla 8).
create or replace function public.conta_extra_nota_emitir(p_nota uuid, p_total_cent integer)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  n public.conta_extra_nota; e public.conta_cargo_extra; v_cuenta uuid; v_servidor boolean := coalesce(auth.role(), '') = 'service_role'; v_quien text;
  v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_anio int := extract(year from (now() at time zone 'Europe/Madrid'))::int; v_ultimo int; v_num text; v_cargo_el date;
begin
  select account_id into v_cuenta from public.conta_extra_nota where id = p_nota;
  if v_cuenta is null or not (v_servidor or public.belongs_to_account(v_cuenta)) then raise exception 'Esa nota no está.' using errcode = 'P0002'; end if;
  if not v_servidor and not public.current_user_is_admin_or_manager_of(v_cuenta) then
    raise exception 'Solo un administrador o un encargado emite la nota de un trabajo extra.' using errcode = '42501';
  end if;
  v_quien := case when v_servidor then 'Sumied' else public.conta_nombre_actor() end;
  if p_total_cent is null then raise exception 'Falta el total que se confirma.' using errcode = '22023'; end if;
  -- Orden de bloqueos: cargo → nota → contador (el mismo que sigue quitar un cargo: el cargo, luego su nota). Una nota del mes y una extra a la vez se esperan en el contador.
  perform 1 from public.conta_cargo_extra where id = (select cargo_extra_id from public.conta_extra_nota where id = p_nota) for update;
  select * into n from public.conta_extra_nota where id = p_nota for update;
  insert into public.conta_nota_cargo_contador (company_id, anio, account_id) values (n.company_id, v_anio, v_cuenta) on conflict do nothing;
  select ultimo into v_ultimo from public.conta_nota_cargo_contador where company_id = n.company_id and anio = v_anio for update;
  if n.estado <> 'preparada' then raise exception 'Esa nota ya no está por emitir (está «%»).', n.estado using errcode = '22023'; end if;
  select * into e from public.conta_cargo_extra where id = n.cargo_extra_id for update;
  if e.anulado_at is not null then raise exception 'Ese trabajo extra está quitado: no se emite.' using errcode = '22023'; end if;
  if e.estado_aprobacion not in ('no_hace_falta', 'aprobado') then raise exception 'Ese trabajo extra espera el visto bueno de un autorizado: no se emite todavía.' using errcode = '22023'; end if;
  if e.pausado_at is not null then raise exception 'Ese trabajo extra está en pausa: no se emite.' using errcode = '22023'; end if;
  if n.total_cent <> e.total_cent then raise exception 'El total de la nota (%) no coincide con el del cargo (%): no se emite.', n.total_cent, e.total_cent using errcode = '22023'; end if;
  if p_total_cent <> n.total_cent then
    raise exception 'No se emite: la nota es de % y se ha confirmado %.', public._conta_gestoria_euros(n.total_cent / 100.0), public._conta_gestoria_euros(p_total_cent / 100.0) using errcode = '22023';
  end if;
  if n.medio = 'domiciliacion' then
    if public._conta_extra_mandato_vivo(n.company_id, n.party_id) is null then
      raise exception 'Este cliente no tiene un mandato de GoCardless vivo: no hay contra qué cargar. No se emite.' using errcode = '22023';
    end if;
    v_cargo_el := public._conta_extra_cargo_el(v_hoy);
  else
    raise exception 'La nota por enlace de pago llega en TE3d: de momento solo se emite por domiciliación.' using errcode = '22023';
  end if;
  if v_ultimo >= 99999 then raise exception 'El contador de notas de % de esta empresa ha llegado a 99999.', v_anio using errcode = '22003'; end if;
  v_ultimo := v_ultimo + 1;
  v_num := 'NC-' || v_anio || '-' || lpad(v_ultimo::text, 5, '0');
  update public.conta_extra_nota set numero = v_num, emitida_at = now(), emitida_por = auth.uid(), emitida_por_name = v_quien, estado = 'emitida', cargo_el = v_cargo_el,
         lineas = jsonb_build_array(jsonb_build_object('concepto', e.concepto, 'cantidad', 1, 'precioCent', e.base_cent, 'ivaPct', e.iva_pct, 'retencionPct', e.retencion_pct)),
         updated_at = now() where id = n.id;
  update public.conta_nota_cargo_contador set ultimo = v_ultimo where company_id = n.company_id and anio = v_anio;
  perform public._conta_extra_nota_evento(n.id, 'emitida', format('Nota %s emitida: %s, que se cargan el %s.', v_num, public._conta_gestoria_euros(n.total_cent / 100.0), to_char(v_cargo_el, 'DD/MM/YYYY')),
    jsonb_build_object('numero', v_num, 'total_cent', n.total_cent, 'cargo_el', v_cargo_el), v_quien);
  return jsonb_build_object('numero', v_num, 'total_cent', n.total_cent, 'cargo_el', v_cargo_el,
    'frase', format('Emitida %s: %s que se cargan el %s.', v_num, public._conta_gestoria_euros(n.total_cent / 100.0), to_char(v_cargo_el, 'DD/MM')));
end $$;
revoke all on function public.conta_extra_nota_emitir(uuid, integer) from public, anon;
grant execute on function public.conta_extra_nota_emitir(uuid, integer) to authenticated, service_role;

-- ── 6 · Anular ──────────────────────────────────────────────────────────────────────────────────────────────────
-- Solo mientras no haya cargo en GoCardless ni enlace pagado. Quita también el cargo extra (el trabajo «aparte» de un solo cobro).
create or replace function public.conta_extra_nota_anular(p_nota uuid, p_motivo text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare n public.conta_extra_nota; v_motivo text := nullif(btrim(coalesce(p_motivo, '')), ''); v_quien text := public.conta_nombre_actor(); v_nuevo text;
begin
  select * into n from public.conta_extra_nota where id = p_nota for update;
  if n.id is null or not public.belongs_to_account(n.account_id) then raise exception 'Esa nota no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(n.account_id) then raise exception 'Solo un administrador o un encargado anula la nota de un trabajo extra.' using errcode = '42501'; end if;
  if v_motivo is null then raise exception 'Para anular, di el motivo.' using errcode = '22023'; end if;
  if n.estado in ('cancelada', 'anulada') then return jsonb_build_object('nota', n.id, 'frase', 'Esa nota ya estaba quitada.'); end if;
  if n.estado not in ('preparada', 'emitida', 'avisada') or n.gc_cobro_id is not null or n.enlace_id is not null then
    raise exception 'La nota % ya se cargó (o tiene enlace de pago): no se anula aquí.', coalesce(n.numero, 'sin número') using errcode = '22023';
  end if;
  v_nuevo := case when n.numero is null then 'cancelada' else 'anulada' end;
  update public.conta_extra_nota set estado = v_nuevo, anulada_motivo = v_motivo, updated_at = now() where id = n.id;
  update public.conta_cargo_extra set anulado_at = coalesce(anulado_at, now()), anulado_motivo = coalesce(anulado_motivo, v_motivo) where id = n.cargo_extra_id;
  perform public._conta_extra_nota_evento(n.id, v_nuevo, format('%s: %s.', case when v_nuevo = 'anulada' then 'Nota ' || n.numero || ' anulada' else 'Nota quitada antes de emitir' end, v_motivo),
    jsonb_build_object('motivo', v_motivo), v_quien);
  return jsonb_build_object('nota', n.id, 'estado', v_nuevo,
    'frase', case when v_nuevo = 'anulada' then format('Anulada %s: no se cobrará.', n.numero) else 'Quitada: no se cobrará.' end);
end $$;
revoke all on function public.conta_extra_nota_anular(uuid, text) from public, anon;
grant execute on function public.conta_extra_nota_anular(uuid, text) to authenticated;

-- Quitar el cargo «aparte» por otro camino (conta_cargo_extra_anular, conta_trabajo_extra_anular, rechazar) quita su nota; si ya se cargó, se niega.
create or replace function public._conta_extra_nota_cargo_quitado()
returns trigger language plpgsql security definer set search_path = public as $$
declare n public.conta_extra_nota;
begin
  if new.forma <> 'aparte' or old.anulado_at is not null or new.anulado_at is null then return new; end if;
  select * into n from public.conta_extra_nota where cargo_extra_id = new.id for update;
  if n.id is null or n.estado in ('cancelada', 'anulada') then return new; end if;
  if n.estado not in ('preparada', 'emitida', 'avisada') or n.gc_cobro_id is not null or n.enlace_id is not null then
    raise exception 'La nota % ya se cargó (o tiene enlace de pago): el cargo no se quita.', coalesce(n.numero, 'sin número') using errcode = '22023';
  end if;
  update public.conta_extra_nota set estado = case when numero is null then 'cancelada' else 'anulada' end, anulada_motivo = coalesce(new.anulado_motivo, 'Cargo quitado'), updated_at = now() where id = n.id;
  perform public._conta_extra_nota_evento(n.id, case when n.numero is null then 'cancelada' else 'anulada' end, 'Se quitó el cargo extra: la nota queda sin efecto.',
    jsonb_build_object('motivo', new.anulado_motivo), 'Sumied');
  return new;
end $$;
revoke all on function public._conta_extra_nota_cargo_quitado() from public, anon, authenticated;
drop trigger if exists conta_cargo_extra_quita_nota on public.conta_cargo_extra;
create trigger conta_cargo_extra_quita_nota before update of anulado_at on public.conta_cargo_extra for each row execute function public._conta_extra_nota_cargo_quitado();

-- ── 7 · La lista para las pantallas ────────────────────────────────────────────────────────────────────────────
create or replace function public.conta_extra_notas(p_company uuid, p_party uuid default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', n.id, 'numero', n.numero, 'party_id', n.party_id, 'cliente', p.name, 'concepto', e.concepto, 'total_cent', n.total_cent, 'medio', n.medio,
      'cargo_el', n.cargo_el, 'estado', n.estado, 'invoice_id', n.invoice_id, 'factura', nullif(btrim(coalesce(ci.number_text, '')), ''),
      'creada', n.created_at, 'ultimo_evento', (select jsonb_build_object('tipo', v.tipo, 'frase', v.frase, 'at', v.at) from public.conta_extra_nota_evento v where v.nota_id = n.id order by v.at desc, v.id desc limit 1))
      order by n.created_at desc, n.id)
      from public.conta_extra_nota n
      join public.conta_cargo_extra e on e.id = n.cargo_extra_id
      left join public.party p on p.id = n.party_id
      left join public.customer_invoice ci on ci.id = n.invoice_id
     where n.company_id = p_company and (p_party is null or n.party_id = p_party)), '[]'::jsonb);
end $$;
revoke all on function public.conta_extra_notas(uuid, uuid) from public, anon;
grant execute on function public.conta_extra_notas(uuid, uuid) to authenticated;

-- ── 8 · Guardia de doble factura (solo añade) ──────────────────────────────────────────────────────────────────
create or replace function public._conta_te3_cobro_de_nota_extra()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_nota text;
begin
  -- La factura que hace _conta_extra_nota_facturar (TE3c) pasa.
  if coalesce(current_setting('conta.te3_factura_de_nota', true), '') = new.invoice_id::text then return new; end if;
  select n.numero into v_nota from public.conta_extra_nota n where n.company_id = new.company_id and n.gc_cobro_id = new.gc_id and n.numero is not null limit 1;
  if found then
    raise exception 'El cobro % es de la nota de trabajo extra %: Sumied lo factura solo, un día hábil después de cobrarse. No se factura aquí, para que no salgan dos facturas del mismo cobro.',
      new.gc_id, v_nota using errcode = '23514', hint = 'cobro_de_nota_extra';
  end if;
  return new;
end $$;
revoke all on function public._conta_te3_cobro_de_nota_extra() from public, anon, authenticated;
drop trigger if exists trg_conta_gc_cobro_factura_te3_nota on public.conta_gc_cobro_factura;
create trigger trg_conta_gc_cobro_factura_te3_nota before insert on public.conta_gc_cobro_factura for each row execute function public._conta_te3_cobro_de_nota_extra();

-- ── 9 · Lo cambiado en caliente ────────────────────────────────────────────────────────────────────────────────

create or replace function public._conta_cargo_extra_fusionar()
returns trigger language plpgsql set search_path = public as $$
declare
  v_reg jsonb; v_quitado int; v_n_reg int; v_x record; v_suma int := 0; v_nuevas jsonb := '[]'::jsonb; v_flin jsonb; v_hay boolean := false;
  v_base int := 0; v_iva int := 0; v_ret int := 0; v_total int; v_cobrar int;
begin
  -- Una nota emitida (o ya enviada) no se toca: sus líneas son las que son.
  if new.numero is not null or new.estado <> 'preparado' then return new; end if;
  select coalesce(jsonb_agg(l order by o) filter (where not (l ? 'extraId')), '[]'::jsonb),
         coalesce(sum((l->>'importeCent')::int) filter (where l ? 'extraId'), 0),
         count(*) filter (where not (l ? 'extraId'))
    into v_reg, v_quitado, v_n_reg
    from jsonb_array_elements(coalesce(new.lineas, '[]'::jsonb)) with ordinality t(l, o);
  for v_x in select * from public.conta_cargo_extra e
              where e.company_id = new.company_id and e.party_id = new.party_id and e.mes = new.mes and e.anulado_at is null
                and e.estado_aprobacion in ('no_hace_falta', 'aprobado') and e.pausado_at is null and e.medio = 'domiciliacion' and e.forma <> 'aparte'
              order by e.creado_at, e.id
  loop
    v_hay := true;
    v_suma := v_suma + v_x.total_cent;
    v_nuevas := v_nuevas || jsonb_build_array(jsonb_build_object(
      'texto', v_x.concepto,
      'cuenta', format('Cargo extra · base %s € + %s %% de IVA%s', to_char(v_x.base_cent / 100.0, 'FM999999990.00'), trim(trailing '.' from trim(trailing '0' from v_x.iva_pct::text)),
                       case when v_x.retencion_cent > 0 then format(' − %s %% de retención', trim(trailing '.' from trim(trailing '0' from v_x.retencion_pct::text))) else '' end),
      'fiscal', jsonb_build_object('ivaPct', v_x.iva_pct, 'ivaCent', v_x.iva_cent, 'baseCent', v_x.base_cent, 'retencionPct', v_x.retencion_pct, 'retencionCent', v_x.retencion_cent),
      'servicioId', null, 'importeCent', v_x.total_cent, 'trabajadores', null, 'extraId', v_x.id));
  end loop;
  -- Nada que quitar ni que poner: la fila sigue como venía (el camino de siempre no cambia).
  if not v_hay and v_quitado = 0 then return new; end if;

  new.lineas := v_reg || v_nuevas;
  if v_hay then
    -- «Aprobar los iguales» solo aprueba notas sin nada que mirar: un cargo extra se mira y se aprueba a ojo.
    new.pide_clic := coalesce(new.pide_clic, 'Lleva un cargo extra: míralo antes de aprobar.');
    -- Si alguna línea normal no trae su desglose, la nota no se mezcla con el cargo: queda parada hasta preparar de nuevo.
    if exists (select 1 from jsonb_array_elements(v_reg) l where not (l ? 'fiscal')) and not ('Cargo extra con líneas sin desglose' = any (new.parado)) then
      new.parado := array_append(new.parado, 'Cargo extra con líneas sin desglose');
    end if;
  elsif new.pide_clic = 'Lleva un cargo extra: míralo antes de aprobar.' then
    new.pide_clic := null;
  end if;
  new.total_cent := greatest(new.total_cent - v_quitado + v_suma, 0);
  if new.cobrar_cent is not null then v_cobrar := new.cobrar_cent - v_quitado + v_suma;
  elsif v_n_reg = 0 and v_suma > 0 then v_cobrar := v_suma; end if;
  new.cobrar_cent := case when v_cobrar > 0 then v_cobrar end;

  -- La factura que saldrá al cobrar: las líneas de la nota con su desglose (la lee conta-cobro con facturaDelRecibo).
  if new.factura is null and v_n_reg > 0 then
    null; -- una nota parada sin factura calculada: se calcula al prepararla; los extras entran con las líneas.
  else
    select coalesce(jsonb_agg(l order by o) filter (where not (l ? 'extraId')), '[]'::jsonb)
      into v_flin from jsonb_array_elements(coalesce(new.factura->'lineas', '[]'::jsonb)) with ordinality t(l, o);
    v_flin := v_flin || coalesce((select jsonb_agg(jsonb_build_object(
        'ivaPct', (x->'fiscal'->>'ivaPct')::numeric, 'ivaCent', (x->'fiscal'->>'ivaCent')::int, 'baseCent', (x->'fiscal'->>'baseCent')::int,
        'cantidad', 1, 'concepto', x->>'texto', 'precioCent', (x->'fiscal'->>'baseCent')::int,
        'retencionPct', (x->'fiscal'->>'retencionPct')::numeric, 'retencionCent', (x->'fiscal'->>'retencionCent')::int,
        'trabajadores', null, 'trabajadoresEn', null, 'extraId', x->>'extraId') order by o)
      from jsonb_array_elements(v_nuevas) with ordinality t2(x, o)), '[]'::jsonb);
    select coalesce(sum((l->>'baseCent')::int), 0), coalesce(sum((l->>'ivaCent')::int), 0), coalesce(sum(coalesce((l->>'retencionCent')::int, 0)), 0)
      into v_base, v_iva, v_ret from jsonb_array_elements(v_flin) l;
    v_total := v_base + v_iva - v_ret;
    if jsonb_array_length(v_flin) = 0 then new.factura := null;
    else
      new.factura := coalesce(new.factura, jsonb_build_object('hoja', '[]'::jsonb, 'cuotaAjustada', null))
        || jsonb_build_object('lineas', v_flin, 'baseCent', v_base, 'ivaCent', v_iva, 'retencionCent', v_ret, 'totalCent', v_total);
    end if;
  end if;
  return new;
end $$;revoke all on function public._conta_cargo_extra_fusionar() from public, anon, authenticated;

create or replace function public._conta_cargo_extra_tras_borrar()
returns trigger language plpgsql set search_path = public as $$
begin
  if old.numero is null and old.estado = 'preparado'
     and exists (select 1 from public.party p where p.id = old.party_id)
     and exists (select 1 from public.conta_cargo_extra e where e.company_id = old.company_id and e.party_id = old.party_id and e.mes = old.mes and e.anulado_at is null
                   and e.estado_aprobacion in ('no_hace_falta', 'aprobado') and e.pausado_at is null and e.medio = 'domiciliacion' and e.forma <> 'aparte') then
    insert into public.conta_recibo (account_id, company_id, party_id, mes, clave, lineas, total_cent)
    values (old.account_id, old.company_id, old.party_id, old.mes, old.clave, '[]'::jsonb, 0)
    on conflict (clave) do nothing;
  end if;
  return null;
end $$;revoke all on function public._conta_cargo_extra_tras_borrar() from public, anon, authenticated;

create or replace function public.conta_trabajo_extra_anadir(p_company uuid, p_party uuid, p_servicio uuid, p_concepto text, p_base_cent integer,
  p_forma text default 'cuota', p_plazos integer default 1, p_primer_mes text default null, p_pedido_por text default null,
  p_medio text default 'domiciliacion', p_iva_pct numeric default null, p_con_retencion boolean default true)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_cuenta uuid; v_quien text := public.conta_nombre_actor(); v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_mes0 text; v_mes text; v_i int := 0; v_r public.conta_recibo;
  v_iva_pct numeric; v_ret_pct numeric := 0; v_con_iva boolean; v_ent text; v_gc text; v_umbral int; v_trabajo uuid := gen_random_uuid(); v_estado text := 'no_hace_falta';
  v_concepto text := btrim(coalesce(p_concepto, '')); v_n int; v_base int; v_resto int; v_b int; v_iva int; v_ret int; v_tot int; v_id uuid; v_nota uuid;
  v_total_iva int; v_plazos jsonb := '[]'::jsonb; v_meses text[] := '{}'; v_frase text; v_pedido text := nullif(btrim(coalesce(p_pedido_por, '')), '');
begin
  select account_id, entity_kind into v_cuenta, v_ent from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_cuenta) then
    raise exception 'Solo un administrador o un encargado apunta un trabajo extra a un cliente.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.party where id = p_party and account_id = v_cuenta) then raise exception 'Ese cliente no está.' using errcode = 'P0002'; end if;
  if v_concepto = '' then raise exception 'Falta el concepto del trabajo.' using errcode = '22023'; end if;
  if length(v_concepto) > 200 then raise exception 'El concepto es demasiado largo (200 letras como mucho).' using errcode = '22023'; end if;
  if p_base_cent is null or p_base_cent <= 0 or p_base_cent > 100000000 then raise exception 'La base del trabajo tiene que ser mayor que cero.' using errcode = '22023'; end if;
  if p_servicio is not null and not exists (select 1 from public.conta_servicio where id = p_servicio and company_id = p_company and activo) then
    raise exception 'Ese servicio no está en el catálogo de la empresa.' using errcode = 'P0002';
  end if;
  if p_forma is null or p_forma not in ('cuota', 'plazos', 'aparte') then raise exception 'La forma de cobro tiene que ser «con la cuota», «en plazos» o «ahora, aparte».' using errcode = '22023'; end if;
  v_n := case when p_forma in ('cuota', 'aparte') then 1 else coalesce(p_plazos, 0) end;
  if p_forma = 'cuota' and coalesce(p_plazos, 1) <> 1 then raise exception '«Con la cuota» es un solo plazo.' using errcode = '22023'; end if;
  if p_forma = 'aparte' and p_primer_mes is not null then raise exception '«Ahora, aparte» se cobra ya: no lleva mes de partida.' using errcode = '22023'; end if;
  if p_forma = 'aparte' and coalesce(p_plazos, 1) <> 1 then raise exception '«Ahora, aparte» es un solo cobro.' using errcode = '22023'; end if;
  if p_forma = 'plazos' and (v_n < 2 or v_n > 6) then raise exception 'En plazos: de 2 a 6.' using errcode = '22023'; end if;
  if p_medio is distinct from 'domiciliacion' then
    if p_medio = 'enlace' then raise exception 'El cobro por enlace de pago (tarjeta o Bizum) llega en una próxima versión (TE3).' using errcode = '22023'; end if;
    raise exception 'El medio de pago tiene que ser domiciliación o enlace.' using errcode = '22023';
  end if;

  select coalesce(precios_con_iva, true), coalesce(iva_pct, 21), coalesce(umbral_visto_bueno_cent, 30000) into v_con_iva, v_iva_pct, v_umbral
    from public.conta_gestoria_ajustes where company_id = p_company;
  if not found then v_con_iva := true; v_iva_pct := 21; v_umbral := 30000; end if;
  if v_con_iva then
    raise exception 'Esta empresa cobra con el IVA incluido en la tarifa: el cargo extra solo se admite, de momento, en empresas con tarifas en base (sin IVA).' using errcode = '22023';
  end if;
  if p_iva_pct is not null and p_iva_pct <> v_iva_pct then
    raise exception 'El cargo extra lleva el IVA de la empresa (% %%): la factura de la nota sale con él.', v_iva_pct using errcode = '22023';
  end if;

  -- Contra el mandato que ya tiene (domiciliación): sin mandato vivo no hay a qué cargar y no se crea ninguno.
  select m.gc_id into v_gc from public.conta_cobro_cliente cc
    join public.conta_gc_mandato m on m.company_id = cc.company_id and m.gc_cliente_id = cc.gc_cliente_id
   where cc.company_id = p_company and cc.party_id = p_party and cc.gc_cliente_id is not null
     and m.estado in ('pending_customer_approval', 'pending_submission', 'submitted', 'active')
   order by m.creado desc nulls last limit 1;
  if v_gc is null then raise exception 'Este cliente no tiene un mandato de GoCardless vivo: no hay contra qué cargar. Se le da de alta el mandato antes.' using errcode = '22023'; end if;

  if p_con_retencion and v_ent = 'self_employed' then
    select coalesce(max(w.rate), 0) into v_ret_pct from public.customer_fiscal f join public.withholding_rate w on w.id = f.withholding_rate_id
     where f.account_id = v_cuenta and f.party_id = p_party and w.code in ('profesional', 'profesional_inicio');
  end if;

  -- Los meses: el pedido o el primero libre desde el actual, y uno más por plazo. Ninguno con nota emitida.
  -- TE3a · «Ahora, aparte» no va en la nota del mes: su mes es el actual y no mira las notas del mes.
  if p_forma = 'aparte' then
    v_meses := array[to_char(v_hoy, 'YYYY-MM')];
  elsif p_primer_mes is not null then
    if p_primer_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes tiene que ser AAAA-MM.' using errcode = '22023'; end if;
    if p_primer_mes < to_char(v_hoy, 'YYYY-MM') then raise exception 'No se añaden cargos a un mes que ya pasó.' using errcode = '22023'; end if;
    v_mes0 := p_primer_mes;
  else
    v_mes0 := to_char(v_hoy, 'YYYY-MM');
    while v_i < 24 loop
      select * into v_r from public.conta_recibo where company_id = p_company and party_id = p_party and mes = v_mes0;
      exit when v_r.id is null or (v_r.numero is null and v_r.estado = 'preparado');
      v_mes0 := to_char((to_date(v_mes0, 'YYYY-MM') + interval '1 month')::date, 'YYYY-MM'); v_i := v_i + 1;
    end loop;
    if v_i >= 24 then raise exception 'No se ha encontrado un mes sin nota emitida.' using errcode = '22023'; end if;
  end if;
  for v_i in 0 .. case when p_forma = 'aparte' then -1 else v_n - 1 end loop
    v_mes := to_char((to_date(v_mes0, 'YYYY-MM') + make_interval(months => v_i))::date, 'YYYY-MM');
    select * into v_r from public.conta_recibo where company_id = p_company and party_id = p_party and mes = v_mes;
    if v_r.id is not null and (v_r.numero is not null or v_r.estado <> 'preparado') then
      raise exception 'La nota de % ya está emitida o enviada: no cambia. Elige otro mes de partida.', v_mes using errcode = '22023';
    end if;
    v_meses := v_meses || v_mes;
  end loop;

  -- ¿Pide visto bueno? Solo donde hay aprobadores: «otro trabajo» (sin servicio) o un total con IVA por encima del umbral.
  v_total_iva := p_base_cent + round(p_base_cent * v_iva_pct / 100.0)::int;
  if exists (select 1 from public.conta_cobro_aprobador a join public.user_profiles up on up.user_id = a.user_id and up.account_id = a.account_id and up.active where a.company_id = p_company) and (p_servicio is null or v_total_iva > v_umbral) then
    v_estado := 'pendiente';
  end if;

  v_base := p_base_cent / v_n; v_resto := p_base_cent - v_base * v_n;
  for v_i in 1 .. v_n loop
    v_b := v_base + case when v_i = v_n then v_resto else 0 end;
    v_iva := round(v_b * v_iva_pct / 100.0)::int; v_ret := round(v_b * v_ret_pct / 100.0)::int; v_tot := v_b + v_iva - v_ret;
    if v_tot <= 0 then raise exception 'El plazo % no puede quedar en cero o menos.', v_i using errcode = '22023'; end if;
    insert into public.conta_cargo_extra (account_id, company_id, party_id, mes, concepto, base_cent, iva_pct, iva_cent, retencion_pct, retencion_cent, total_cent, creado_por_name,
                                          servicio_id, trabajo_id, plazo, plazos, forma, medio, pedido_por, estado_aprobacion)
    values (v_cuenta, p_company, p_party, v_meses[v_i], case when v_n > 1 then left(v_concepto, 186) || format(' (plazo %s/%s)', v_i, v_n) else v_concepto end,
            v_b, v_iva_pct, v_iva, v_ret_pct, v_ret, v_tot, v_quien, p_servicio, v_trabajo, v_i, v_n, p_forma, 'domiciliacion', v_pedido, v_estado)
    returning id into v_id;
    v_nota := null;
    if v_estado = 'no_hace_falta' and p_forma = 'aparte' then
      v_nota := public.conta_extra_nota_preparar(v_id);
    elsif v_estado = 'no_hace_falta' then
      v_nota := public._conta_cargo_extra_tocar_nota(p_company, p_party, v_meses[v_i], v_id, v_concepto, v_b, v_tot, v_quien);
    end if;
    v_plazos := v_plazos || jsonb_build_array(jsonb_build_object('id', v_id, 'plazo', v_i, 'mes', v_meses[v_i], 'nota', v_nota,
      'base_cent', v_b, 'iva_cent', v_iva, 'retencion_cent', v_ret, 'total_cent', v_tot));
  end loop;
  select sum((x->>'total_cent')::int) into v_tot from jsonb_array_elements(v_plazos) x;
  v_frase := case when v_estado = 'pendiente'
      then format('Espera el visto bueno de un autorizado (%s): %s en %s.', case when p_servicio is null then 'es otro trabajo' else 'más de ' || public._conta_gestoria_euros(v_umbral / 100.0) end,
                  public._conta_gestoria_euros(v_total_iva / 100.0) || ' con IVA', case when v_n = 1 then '1 plazo' else v_n || ' plazos' end)
      when p_forma = 'aparte' then format('Apuntado: %s para cobrar ahora, aparte, con su propia nota.', public._conta_gestoria_euros(v_tot / 100.0))
      else format('Apuntado: %s en %s (%s).', public._conta_gestoria_euros(v_tot / 100.0), case when v_n = 1 then '1 plazo' else v_n || ' plazos' end, array_to_string(v_meses, ', ')) end;
  return jsonb_build_object('trabajo_id', v_trabajo, 'estado_aprobacion', v_estado, 'total_trabajo_cent', v_tot, 'plazos', v_plazos, 'frase', v_frase);
end $$;revoke all on function public.conta_trabajo_extra_anadir(uuid, uuid, uuid, text, integer, text, integer, text, text, text, numeric, boolean) from public, anon;
grant execute on function public.conta_trabajo_extra_anadir(uuid, uuid, uuid, text, integer, text, integer, text, text, text, numeric, boolean) to authenticated;

create or replace function public.conta_trabajo_extra_aprobar(p_trabajo uuid, p_si boolean, p_motivo text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_x public.conta_cargo_extra; v_company uuid; v_cuenta uuid; v_quien text := public.conta_nombre_actor(); v_n int := 0; v_tot int := 0; v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
begin
  select company_id, account_id into v_company, v_cuenta from public.conta_cargo_extra where trabajo_id = p_trabajo limit 1;
  if v_company is null or not public.belongs_to_account(v_cuenta) then raise exception 'Ese trabajo no está.' using errcode = 'P0002'; end if;
  if not public._conta_cuota_es_aprobador(v_company) then
    raise exception 'Solo una persona con el permiso «Aprobar cuotas» da el visto bueno a un trabajo extra.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.conta_cargo_extra where trabajo_id = p_trabajo and estado_aprobacion = 'pendiente' and anulado_at is null) then
    raise exception 'Ese trabajo no espera visto bueno (ya está decidido o quitado).' using errcode = '22023';
  end if;
  if p_si is null then raise exception 'Falta decir si se aprueba o se rechaza.' using errcode = '22023'; end if;
  if not p_si and v_motivo is null then raise exception 'Para rechazar, di el motivo.' using errcode = '22023'; end if;
  for v_x in select * from public.conta_cargo_extra where trabajo_id = p_trabajo and estado_aprobacion = 'pendiente' and anulado_at is null order by plazo for update loop
    v_n := v_n + 1; v_tot := v_tot + v_x.total_cent;
    if p_si and v_x.pausado_at is null and v_x.forma <> 'aparte' and v_x.mes < to_char((now() at time zone 'Europe/Madrid')::date, 'YYYY-MM') then
      raise exception 'El mes % ya pasó: no se puede aprobar este trabajo. Recházalo y vuelve a apuntarlo con otro mes de partida.', v_x.mes using errcode = '22023';
    end if;
    if p_si then
      update public.conta_cargo_extra set estado_aprobacion = 'aprobado', aprobado_por = auth.uid(), aprobado_por_name = v_quien, aprobado_at = now() where id = v_x.id;
      if v_x.forma = 'aparte' then
        -- TE3a · el aparte tiene su propia nota: se prepara ahora, en el mes en que se aprueba.
        update public.conta_cargo_extra set mes = to_char((now() at time zone 'Europe/Madrid')::date, 'YYYY-MM') where id = v_x.id;
        perform public.conta_extra_nota_preparar(v_x.id);
      elsif v_x.pausado_at is null then
        perform public._conta_cargo_extra_tocar_nota(v_x.company_id, v_x.party_id, v_x.mes, v_x.id, v_x.concepto, v_x.base_cent, v_x.total_cent, v_quien);
      end if;
    else
      update public.conta_cargo_extra set estado_aprobacion = 'rechazado', aprobado_por = auth.uid(), aprobado_por_name = v_quien, aprobado_at = now(),
             anulado_at = now(), anulado_motivo = 'Rechazado: ' || v_motivo where id = v_x.id;
    end if;
  end loop;
  if v_n = 0 then raise exception 'Ese trabajo ya lo ha decidido otra persona.' using errcode = '22023'; end if;
  return jsonb_build_object('trabajo_id', p_trabajo, 'aprobado', p_si, 'plazos', v_n, 'total_cent', v_tot,
    'frase', case when p_si and exists (select 1 from public.conta_cargo_extra where trabajo_id = p_trabajo and forma = 'aparte') then format('Aprobado: %s para cobrar aparte, con su propia nota.', public._conta_gestoria_euros(v_tot / 100.0))
                  when p_si then format('Aprobado: %s en %s. Entra en las notas de sus meses.', public._conta_gestoria_euros(v_tot / 100.0), case when v_n = 1 then '1 plazo' else v_n || ' plazos' end)
                  else format('Rechazado: %s no se cobrará.', public._conta_gestoria_euros(v_tot / 100.0)) end);
end $$;revoke all on function public.conta_trabajo_extra_aprobar(uuid, boolean, text) from public, anon;
grant execute on function public.conta_trabajo_extra_aprobar(uuid, boolean, text) to authenticated;

create or replace function public.conta_cargo_extra_anular(p_id uuid, p_motivo text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_e public.conta_cargo_extra; v_nota public.conta_recibo; v_quien text := public.conta_nombre_actor();
begin
  select * into v_e from public.conta_cargo_extra where id = p_id for update;
  if v_e.id is null or not public.belongs_to_account(v_e.account_id) then raise exception 'Ese cargo no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_e.account_id) then raise exception 'Solo un administrador o un encargado quita un cargo.' using errcode = '42501'; end if;
  if v_e.anulado_at is not null then return jsonb_build_object('id', v_e.id, 'frase', 'Ese cargo ya estaba quitado.'); end if;
  -- TE3a · un «aparte» no está en la nota del mes: no se mira ni se toca. Su nota extra se cancela con el disparador (o se niega si ya se cargó).
  if v_e.forma = 'aparte' then
    update public.conta_cargo_extra set anulado_at = now(), anulado_motivo = nullif(btrim(coalesce(p_motivo, '')), '') where id = p_id;
    return jsonb_build_object('id', v_e.id, 'frase', 'Cargo quitado: no se cobrará.');
  end if;
  select * into v_nota from public.conta_recibo where company_id = v_e.company_id and party_id = v_e.party_id and mes = v_e.mes for update;
  if v_nota.id is not null and (v_nota.numero is not null or v_nota.estado <> 'preparado') then
    raise exception 'La nota % ya está emitida: no cambia. Si no se ha cargado, se anula la nota entera.', coalesce(v_nota.numero, v_e.mes) using errcode = '22023';
  end if;
  update public.conta_cargo_extra set anulado_at = now(), anulado_motivo = nullif(btrim(coalesce(p_motivo, '')), '') where id = p_id;
  if v_nota.id is not null then
    update public.conta_recibo set lineas = lineas, decision = case when decision = 'este_mes_no' then decision else 'pendiente' end, updated_at = now()
     where id = v_nota.id and numero is null and estado = 'preparado';
    perform public._conta_cobro_evento(v_nota.id, 'cargo_extra_quitado', format('Cargo extra «%s» quitado de la nota de %s.', v_e.concepto, v_e.mes),
      jsonb_build_object('extra', v_e.id, 'motivo', p_motivo), v_quien);
  end if;
  return jsonb_build_object('id', v_e.id, 'frase', format('Cargo quitado de la nota de %s.', v_e.mes));
end $$;
revoke all on function public.conta_cargo_extra_anular(uuid, text) from public, anon;
grant execute on function public.conta_cargo_extra_anular(uuid, text) to authenticated;

create or replace function public.conta_trabajo_extra_anular(p_trabajo uuid, p_motivo text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_x public.conta_cargo_extra; v_cuenta uuid; v_q int := 0; v_k int := 0;
begin
  select account_id into v_cuenta from public.conta_cargo_extra where trabajo_id = p_trabajo limit 1;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Ese trabajo no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_cuenta) then raise exception 'Solo un administrador o un encargado quita un trabajo extra.' using errcode = '42501'; end if;
  for v_x in select * from public.conta_cargo_extra where trabajo_id = p_trabajo and anulado_at is null order by plazo loop
    if v_x.forma = 'aparte' then
      -- TE3a · su nota extra se cancela con el disparador; nunca se mira la nota del mes.
      update public.conta_cargo_extra set anulado_at = now(), anulado_motivo = nullif(btrim(coalesce(p_motivo, '')), '') where id = v_x.id; v_q := v_q + 1;
    elsif v_x.estado_aprobacion = 'pendiente' or v_x.pausado_at is not null then
      -- No están en ninguna nota: se anulan sin tocar la nota de su mes.
      update public.conta_cargo_extra set anulado_at = now(), anulado_motivo = nullif(btrim(coalesce(p_motivo, '')), '') where id = v_x.id; v_q := v_q + 1;
    elsif exists (select 1 from public.conta_recibo r where r.company_id = v_x.company_id and r.party_id = v_x.party_id and r.mes = v_x.mes and (r.numero is not null or r.estado <> 'preparado')) then
      v_k := v_k + 1;
    else
      perform public.conta_cargo_extra_anular(v_x.id, p_motivo); v_q := v_q + 1;
    end if;
  end loop;
  return jsonb_build_object('trabajo_id', p_trabajo, 'quitados', v_q, 'se_quedan', v_k,
    'frase', case when v_k = 0 then format('Trabajo quitado: %s plazo(s).', v_q) else format('Quitados %s plazo(s); %s ya están en una nota emitida y se quedan.', v_q, v_k) end);
end $$;
revoke all on function public.conta_trabajo_extra_anular(uuid, text) from public, anon;
grant execute on function public.conta_trabajo_extra_anular(uuid, text) to authenticated;
