-- supabase/migrations/20261229T2130_9lggu4_fec1_fecha_en_los_dos.sql
--
-- FEC1 · CAMBIAR LA FECHA DE UN ASIENTO QUE YA ESTÁ EN ERP10, EN LOS DOS PROGRAMAS (Julio, 29/12: «el último día del mes, los saldos reales del
-- banco y de la contabilidad han de ser exactos»). Había apuntes de octubre con fecha 01/11. Se pide aquí (conta_erp10_fecha), la cola de ERP10
-- (conta-erp10-cola con {"fechas": true}, _shared/erp10Fecha.ts) la cambia allí, la vuelve a leer y solo entonces la cambia en Sumied
-- (conta_erp10_fecha_hecha): los dos quedan siempre iguales. Mismo número y mismas líneas: cambia la fecha y nada más.
-- SOLO asientos a mano (o de banco) sin IVA, del 01/10/2026 en adelante, los dos días dentro del mismo ejercicio y con su número de ERP10.
-- Si uno no se puede, se para, y con él los demás de esa empresa, hasta que alguien lo mire. Aquí no se pide ninguno: eso son datos, y va aparte.
--
-- Solo añade: una tabla nueva, funciones nuevas y un cron que no llama a nadie si no hay nada pedido. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261229T2130_9lggu4_fec1_fecha_en_los_dos.down.sql

create table if not exists public.conta_erp10_fecha (
  entry_id uuid primary key references public.journal_entry(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  antes date not null,
  fecha date not null,
  orden integer not null default 100,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'hecha', 'parada')),
  motivo text,
  intentos integer not null default 0,
  porque text not null check (length(btrim(porque)) > 0),
  pedida_en timestamptz not null default now(),
  mirada_en timestamptz,
  hecha_en timestamptz,
  constraint conta_erp10_fecha_cambia check (fecha <> antes),
  constraint conta_erp10_fecha_no_presentado check (fecha >= date '2026-10-01' and antes >= date '2026-10-01')
);
comment on table public.conta_erp10_fecha is 'FEC1 · Asientos a los que hay que cambiar la fecha en ERP10 y en Sumied, y cómo va cada uno.';
alter table public.conta_erp10_fecha enable row level security;
revoke all on public.conta_erp10_fecha from public, anon, authenticated;
grant select on public.conta_erp10_fecha to service_role;
create index if not exists conta_erp10_fecha_empresa on public.conta_erp10_fecha (company_id, estado, orden);

-- Por qué no se le puede cambiar la fecha a un asiento; null si se puede.
create or replace function public._conta_erp10_fecha_no(p_entry uuid, p_antes date, p_fecha date) returns text
language plpgsql stable security definer set search_path to 'public' as $$
declare e public.journal_entry; v public.conta_erp10_envio;
begin
  select * into e from public.journal_entry where id = p_entry;
  if not found then return 'El asiento ya no está en Sumied.'; end if;
  if e.status <> 'validado' then return 'El asiento no está validado en Sumied.'; end if;
  if e.entry_date <> p_antes then return format('En Sumied tiene fecha %s, y se esperaba %s.', to_char(e.entry_date, 'DD/MM/YYYY'), to_char(p_antes, 'DD/MM/YYYY')); end if;
  if least(p_antes, p_fecha) < date '2026-10-01' then return 'Lo de antes del 01/10/2026 no se toca.'; end if;
  if e.source_type not in ('manual', 'bank') then return 'Solo se cambia la fecha de un asiento a mano o de banco.'; end if;
  if public._conta_asiento_lleva_iva(e.id) is not null or exists (select 1 from public.vat_book_entry b where b.entry_id = e.id) then return 'El asiento lleva IVA: su fecha no se cambia por aquí.'; end if;
  if not exists (select 1 from public.fiscal_year y where y.id = e.fiscal_year_id and p_fecha between y.starts_on and y.ends_on) then return 'La fecha nueva es de otro ejercicio.'; end if;
  select * into v from public.conta_erp10_envio where entry_id = e.id;
  if not found or v.estado <> 'en_erp10' or v.clase <> 'asiento' or v.erp10_ejercicio is null or v.erp10_serie is null or v.erp10_documento is null then
    return 'El asiento no está en ERP10 con su número.';
  end if;
  return null;
end $$;

-- Lo que toca: de una sola empresa, en su orden. Con uno parado, los demás de esa empresa esperan.
create or replace function public.conta_erp10_fecha_pendientes(p_limite integer default 10)
returns table (entry_id uuid, company_id uuid, account_id uuid, ejercicio text, serie text, documento integer, antes date, fecha date, netos jsonb)
language sql stable security definer set search_path to 'public' as $$
  with toca as (
    select f.* from public.conta_erp10_fecha f
     where f.estado = 'pendiente'
       and not exists (select 1 from public.conta_erp10_fecha g where g.company_id = f.company_id and g.estado = 'parada')
  ), una as (select t.company_id from toca t order by t.mirada_en nulls first, t.orden, t.entry_id limit 1)
  select t.entry_id, t.company_id, t.account_id, v.erp10_ejercicio, v.erp10_serie, v.erp10_documento, t.antes, t.fecha,
         (select coalesce(jsonb_object_agg(x.code, x.n), '{}'::jsonb)
            from (select a.code, round(sum(l.debit - l.credit) * 100)::bigint n from public.journal_line l join public.company_account a on a.id = l.company_account_id
                   where l.entry_id = t.entry_id group by a.code having sum(l.debit - l.credit) <> 0) x)
    from toca t join una u on u.company_id = t.company_id
    left join public.conta_erp10_envio v on v.entry_id = t.entry_id
   order by t.orden, t.entry_id
   limit greatest(1, least(coalesce(p_limite, 10), 50))
$$;

-- Lo que no se ha podido: se vuelve a intentar hasta cinco veces, o se para ya si hay que mirarlo.
create or replace function public.conta_erp10_fecha_fallo(p_entry uuid, p_motivo text, p_parar boolean) returns void
language sql security definer set search_path to 'public' as $$
  update public.conta_erp10_fecha set intentos = intentos + 1, motivo = left(p_motivo, 500), mirada_en = now(),
         estado = case when p_parar or intentos + 1 >= 5 then 'parada' else 'pendiente' end
   where entry_id = p_entry and estado = 'pendiente'
$$;

-- Cuántas huellas no cuadran desde un eslabón: lo de antes no se toca, así que no hace falta recorrerlo (la cadena entera de QBO son más de tres segundos).
create or replace function public._conta_cadena_rota_desde(p_company uuid, p_desde bigint) returns integer
language plpgsql stable security definer set search_path to 'public' as $$
declare r record; v_prev text; v_mal int := 0;
begin
  select e.hash into v_prev from public.journal_entry e where e.company_id = p_company and e.chain_seq < p_desde order by e.chain_seq desc limit 1;
  for r in select e.id, e.prev_hash, e.hash from public.journal_entry e where e.company_id = p_company and e.chain_seq >= p_desde order by e.chain_seq loop
    if r.prev_hash is distinct from v_prev or r.hash is distinct from public.journal_huella(v_prev, public.journal_entry_canonico(r.id)) then v_mal := v_mal + 1; end if;
    v_prev := r.hash;
  end loop;
  return v_mal;
end $$;

-- ERP10 ya la tiene: ahora Sumied. Misma forma de cambiar un validado que la ESP7 (conta_erp10_cambio_igualar): copia, sin candados solo aquí, y la cadena de nuevo.
create or replace function public.conta_erp10_fecha_hecha(p_entry uuid) returns void
language plpgsql security definer set search_path to 'public' as $$
declare f public.conta_erp10_fecha; e public.journal_entry; v public.conta_erp10_envio; v_no text; v_antes jsonb; v_importe numeric;
begin
  select * into f from public.conta_erp10_fecha where entry_id = p_entry;
  if not found then raise exception 'A ese asiento no se le ha pedido cambiar la fecha.' using errcode = 'P0002'; end if;
  if f.estado = 'hecha' then return; end if;
  -- Los candados de quien contabiliza, en su orden.
  perform pg_advisory_xact_lock(hashtextextended('conta_traer:' || f.company_id::text, 0));
  lock table public.journal_entry, public.journal_line, public.customer_invoice in share row exclusive mode;
  perform pg_advisory_xact_lock(hashtextextended('journal_entry_numero:' || f.company_id, 0));
  select * into f from public.conta_erp10_fecha where entry_id = p_entry for update;
  if f.estado = 'hecha' then return; end if;
  v_no := public._conta_erp10_fecha_no(p_entry, f.antes, f.fecha);
  if v_no is not null then raise exception '%', v_no using errcode = '55000'; end if;
  select * into e from public.journal_entry where id = p_entry;
  if public._conta_cadena_rota_desde(f.company_id, e.chain_seq) <> 0 then raise exception 'La cadena de huellas de la empresa ya estaba rota.' using errcode = '55000'; end if;
  select * into v from public.conta_erp10_envio where entry_id = p_entry;
  select coalesce(sum(debit), 0) into v_importe from public.journal_line where entry_id = p_entry;
  v_antes := public._conta_erp10_cambio_copia(p_entry);

  set constraints public.trg_journal_entry_valida_con_pdf immediate;
  alter table public.journal_entry disable trigger trg_journal_entry_inalterable;
  update public.journal_entry set entry_date = f.fecha where id = p_entry;
  perform public._conta_erp10_cambio_encadenar(f.company_id, e.chain_seq);
  alter table public.journal_entry enable trigger trg_journal_entry_inalterable;
  set constraints public.trg_journal_entry_valida_con_pdf deferred;

  if public._conta_cadena_rota_desde(f.company_id, e.chain_seq) <> 0 then raise exception 'La cadena de huellas no cuadra al cambiar la fecha.' using errcode = '55000'; end if;
  insert into public.conta_erp10_cambio_hecho (company_id, account_id, clave, tipo, fecha, numero, que, importe_antes, importe_despues, antes, despues, pedido_por)
  values (f.company_id, f.account_id, v.erp10_ejercicio || '|' || v.erp10_serie || '|' || v.erp10_documento, 'cambiado', f.fecha, e.series || '/' || e.number,
          format('la fecha: %s antes, %s ahora, en ERP10 y en Sumied', to_char(f.antes, 'DD/MM/YYYY'), to_char(f.fecha, 'DD/MM/YYYY')),
          v_importe, v_importe, v_antes, public._conta_erp10_cambio_copia(p_entry), f.porque);
  update public.conta_erp10_fecha set estado = 'hecha', motivo = null, mirada_en = now(), hecha_en = now() where entry_id = p_entry;
end $$;

-- Cada dos minutos, y solo si hay algo pedido.
create or replace function public.conta_erp10_fecha_despertar() returns void
language plpgsql security definer set search_path to 'public' as $$
declare v_secreto text;
begin
  if not exists (select 1 from public.conta_erp10_fecha_pendientes(1)) then return; end if;
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'cron_secret';
  if v_secreto is null then raise exception 'Falta cron_secret en el Vault: no se puede despertar a conta-erp10-cola.' using errcode = '55000'; end if;
  perform net.http_post(
    url := public._project_url() || '/functions/v1/conta-erp10-cola',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secreto),
    body := '{"fechas": true}'::jsonb, timeout_milliseconds := 150000);
end $$;

do $$
declare f text;
begin
  foreach f in array array['_conta_erp10_fecha_no(uuid, date, date)', '_conta_cadena_rota_desde(uuid, bigint)', 'conta_erp10_fecha_pendientes(integer)', 'conta_erp10_fecha_fallo(uuid, text, boolean)',
                           'conta_erp10_fecha_hecha(uuid)', 'conta_erp10_fecha_despertar()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('conta-erp10-fechas', '*/2 * * * *', $cron$select public.conta_erp10_fecha_despertar()$cron$);
  end if;
end $$;
