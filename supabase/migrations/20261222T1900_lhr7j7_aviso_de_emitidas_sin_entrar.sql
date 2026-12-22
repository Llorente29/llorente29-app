-- supabase/migrations/20261222T1900_lhr7j7_aviso_de_emitidas_sin_entrar.sql
--
-- ESP4 (Julio, 22/12/2026: «se supone que es un proceso espejo») · Si una factura emitida en Sumied se queda sin entrar en ERP10,
-- se avisa sola. Las 192 de diciembre de QBO llevaban tres días sin salir y nadie lo sabía.
--
-- Esta tanda SOLO AÑADE:
--   1. _conta_erp10_emitidas_sin_entrar(p_hace): las emitidas de las empresas con la salida a ERP10 encendida (sociedades y
--      autónomos) que llevan más de ese rato emitidas y no están en ERP10, con su porqué. No cuenta las de prueba, las traídas de
--      ERP10, las que lleva Cegid ni las que una persona dijo que metió a mano;
--   2. conta_erp10_sin_entrar_aviso: de cuáles se ha avisado ya y cuándo (sin acceso desde la API);
--   3. conta_erp10_sin_entrar_avisar(): un correo si hay alguna nueva, y uno al día mientras quede alguna;
--   4. su cron, cada hora de 8 a 21 de Madrid (a y 25);
--   5. conta_erp10_facturas_al_emitir_poner: el interruptor de la 1700, para Ajustes (solo un administrador);
--   6. conta_erp10_pdf_pendientes(p_limite): las facturas que están en ERP10 sin su PDF, para que la salida sola lo reponga.
--   7. conta_erp10_sin_pdf_despertar() y su cron, cada diez minutos: llama a la salida sola si falta algún PDF.
-- No cambia ninguna función ni escribe en filas que ya existan. Nada en el camino del pedido.
--
-- Vuelta atrás: supabase/vuelta-atras/20261222T1900_lhr7j7_aviso_de_emitidas_sin_entrar.down.sql

-- ── 1 · Las que no han entrado ──────────────────────────────────────────────────────────────────────────────────────────
create or replace function public._conta_erp10_emitidas_sin_entrar(p_hace interval default interval '2 hours')
returns table(invoice_id uuid, account_id uuid, company_id uuid, empresa text, numero text, total numeric, emitida_en timestamptz, porque text)
language sql
stable security definer
set search_path to 'public'
as $function$
  with emitidas as materialized (
    select ci.id, ci.account_id, ci.company_id, ci.entry_id, ci.number_text, ci.total, ci.pdf_path, coalesce(ci.issued_at, ci.created_at) as en,
           coalesce(co.trade_name, co.legal_name) as empresa, z.facturas_al_emitir, z.libro_sola,
           coalesce(m.modo, 'plan_general') = 'libro_ingresos' as libro
      from public.customer_invoice ci
      join public.conta_erp10_salida_empresa z on z.company_id = ci.company_id and z.account_id = ci.account_id and z.encendida
      join public.company co on co.id = ci.company_id
      left join public.conta_erp10_libro_ingresos m on m.company_id = ci.company_id and m.account_id = ci.account_id
     where ci.status <> 'borrador' and ci.import_run_id is null and coalesce(ci.origin, '') <> 'traida'
       and ci.issue_date >= z.desde
       and coalesce(ci.issued_at, ci.created_at) < now() - p_hace
       and not exists (select 1 from public.conta_factura_sumied_emitida s where s.invoice_id = ci.id and s.prueba)
  )
  -- Una sociedad: su asiento, en la salida de Sumied.
  select f.id, f.account_id, f.company_id, f.empresa, f.number_text, f.total, f.en,
         case when e.id is null or e.status <> 'validado' then 'su asiento no está validado'
              when v.estado = 'duda' then 'ya hay en ERP10 algo que encaja: di si es la misma en «Salida a ERP10»'
              when v.estado = 'no_pudo' then left(coalesce(v.motivo, 'ERP10 no la ha guardado'), 160)
              when f.facturas_al_emitir and f.pdf_path is null then 'le falta su PDF en Sumied'
              when public._conta_erp10_factura_frenada(f.company_id, f.entry_id) then 'espera a que cuadren los cobros del mes'
              else 'sigue en la cola de salida' end
    from emitidas f
    left join public.journal_entry e on e.id = f.entry_id
    left join public.conta_erp10_envio v on v.entry_id = f.entry_id
   where not f.libro
     and not exists (select 1 from public.conta_erp10_facturas_fuera x where x.company_id = f.company_id and x.encendido)
     and not exists (select 1 from public.conta_erp10_salida_partida p where p.entry_id = f.entry_id and p.estado = 'salida')
     and not exists (select 1 from public.conta_erp10_a_mano h where h.entry_id = f.entry_id)
     and coalesce(v.estado, '') <> 'en_erp10'
  union all
  -- Un autónomo: la factura, en el libro de ingresos.
  select f.id, f.account_id, f.company_id, f.empresa, f.number_text, f.total, f.en,
         case when q.estado in ('parada', 'fallo') then left(coalesce(q.ultimo_error, 'ERP10 no la ha guardado'), 160)
              when not f.libro_sola then 'la salida sola está apagada en esta empresa'
              else 'sigue en la cola de salida' end
    from emitidas f
    left join public.conta_erp10_libro_cola q on q.invoice_id = f.id
   where f.libro
     and not exists (select 1 from public.conta_erp10_libro_salida_factura s where s.invoice_id = f.id and s.estado = 'salida')
     and not exists (select 1 from public.conta_estimacion_erp10 k where k.documento_id = f.id and k.tipo = 'emitida' and k.company_id = f.company_id)
$function$;
comment on function public._conta_erp10_emitidas_sin_entrar(interval) is
  'ESP4: las facturas emitidas en Sumied que llevan más de ese rato sin entrar en ERP10, con su porqué.';
revoke all on function public._conta_erp10_emitidas_sin_entrar(interval) from public, anon, authenticated;
grant execute on function public._conta_erp10_emitidas_sin_entrar(interval) to service_role;

-- ── 2 · De cuáles se ha avisado ─────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_erp10_sin_entrar_aviso (
  invoice_id uuid primary key references public.customer_invoice(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  primero_en timestamptz not null default now(),
  ultimo_en timestamptz not null default now()
);
create index if not exists conta_erp10_sin_entrar_aviso_cuenta on public.conta_erp10_sin_entrar_aviso (account_id);
create index if not exists conta_erp10_sin_entrar_aviso_empresa on public.conta_erp10_sin_entrar_aviso (company_id);
alter table public.conta_erp10_sin_entrar_aviso enable row level security;
revoke all on table public.conta_erp10_sin_entrar_aviso from public, anon, authenticated;
grant select, insert, update, delete on table public.conta_erp10_sin_entrar_aviso to service_role;
comment on table public.conta_erp10_sin_entrar_aviso is 'ESP4: las emitidas sin entrar en ERP10 de las que ya se ha avisado. Solo la usa conta_erp10_sin_entrar_avisar().';

-- ── 3 · El correo ───────────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.conta_erp10_sin_entrar_avisar()
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_n integer; v_total numeric; v_nuevas integer; v_ultimo timestamptz; v_msg text := ''; v_id bigint; v_r record; v_f record;
begin
  perform pg_advisory_xact_lock(hashtext('conta_erp10_sin_entrar'));
  create temp table if not exists _esp4_sin on commit drop as select * from public._conta_erp10_emitidas_sin_entrar() with no data;
  truncate _esp4_sin;
  insert into _esp4_sin select s.* from public._conta_erp10_emitidas_sin_entrar() s where public.cuenta_puede_salir(s.account_id);
  -- Las que ya han entrado dejan de estar avisadas: si una volviera, sería nueva.
  delete from public.conta_erp10_sin_entrar_aviso a where not exists (select 1 from _esp4_sin s where s.invoice_id = a.invoice_id);
  select count(*), coalesce(sum(s.total), 0), count(*) filter (where a.invoice_id is null), max(a.ultimo_en)
    into v_n, v_total, v_nuevas, v_ultimo
    from _esp4_sin s left join public.conta_erp10_sin_entrar_aviso a on a.invoice_id = s.invoice_id;
  if v_n = 0 then return jsonb_build_object('enviado', false, 'motivo', 'todas están en ERP10', 'facturas', 0); end if;
  if v_nuevas = 0 and v_ultimo > now() - interval '23 hours' then
    return jsonb_build_object('enviado', false, 'motivo', 'ya avisado', 'facturas', v_n);
  end if;
  -- Por empresa y porqué: cuántas y cuánto (suman el total del asunto), con las diez primeras por su número.
  for v_r in select s.empresa, s.company_id, count(*) as n, sum(s.total) as t from _esp4_sin s group by 1, 2 order by 1 loop
    v_msg := v_msg || format(E'%s: %s por %s €\n', v_r.empresa, case when v_r.n = 1 then '1 factura' else v_r.n || ' facturas' end,
                             translate(to_char(v_r.t, 'FM999,999,990.00'), ',.', '.,'));
    for v_f in
      select x.porque, count(*) as n, sum(x.total) as t, string_agg(x.numero, ', ' order by x.numero) filter (where x.k <= 10) as cuales
        from (select s.*, row_number() over (partition by s.porque order by s.numero) as k from _esp4_sin s where s.company_id = v_r.company_id) x
       group by x.porque order by count(*) desc, x.porque
    loop
      v_msg := v_msg || format(E'  • %s (%s €): %s. %s%s\n', v_f.n, translate(to_char(v_f.t, 'FM999,999,990.00'), ',.', '.,'), v_f.porque, v_f.cuales,
                               case when v_f.n > 10 then format(' y %s más', v_f.n - 10) else '' end);
    end loop;
  end loop;
  v_id := public.encolar_alerta('facturas_sin_entrar_erp10',
    format('%s sin entrar en ERP10 (%s €)', case when v_n = 1 then '1 factura emitida' else v_n || ' facturas emitidas' end,
           translate(to_char(v_total, 'FM999,999,990.00'), ',.', '.,')),
    E'Emitidas en Sumied hace más de dos horas y todavía no están en ERP10:\n\n' || v_msg
      || E'\nSe miran en Contabilidad › Importaciones › Salida a ERP10. Las que haya que meter a mano dejan de avisar al apuntarlas allí como metidas a mano.',
    'facturas_sin_entrar_erp10-' || to_char(now() at time zone 'Europe/Madrid', 'YYYY-MM-DD-HH24'), interval '50 minutes', null, null, null, 'critico');
  if v_id is not null then
    insert into public.conta_erp10_sin_entrar_aviso (invoice_id, account_id, company_id)
    select s.invoice_id, s.account_id, s.company_id from _esp4_sin s
    on conflict (invoice_id) do update set ultimo_en = now();
  end if;
  return jsonb_build_object('enviado', v_id is not null, 'motivo', case when v_id is null then 'no se ha encolado' else 'avisado' end, 'facturas', v_n, 'importe', v_total, 'nuevas', v_nuevas);
end $function$;
revoke all on function public.conta_erp10_sin_entrar_avisar() from public, anon, authenticated;
grant execute on function public.conta_erp10_sin_entrar_avisar() to service_role;

-- ── 4 · Cada hora, de 8 a 21 de Madrid ──────────────────────────────────────────────────────────────────────────────────
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') and to_regclass('vault.secrets') is not null then
    if exists (select 1 from vault.secrets where name = 'cron_secret') then
      if exists (select 1 from cron.job where jobname = 'conta-erp10-sin-entrar') then perform cron.unschedule('conta-erp10-sin-entrar'); end if;
      perform cron.schedule('conta-erp10-sin-entrar', '25 7-19 * * *', $cron$select public.conta_erp10_sin_entrar_avisar()$cron$);
    end if;
  end if;
end $$;

-- ── 5 · El interruptor, para Ajustes ────────────────────────────────────────────────────────────────────────────────────
create or replace function public.conta_erp10_facturas_al_emitir_poner(p_company uuid, p_encendido boolean, p_quien_nombre text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare v_c public.company; v_z public.conta_erp10_salida_empresa;
begin
  select * into v_c from public.company where id = p_company;
  if v_c.id is null or not public.belongs_to_account(v_c.account_id) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_of(v_c.account_id) then raise exception 'Solo un administrador de la cuenta cambia lo que sale a ERP10.' using errcode = '42501'; end if;
  if p_encendido is null then raise exception 'Falta si se enciende o se apaga.' using errcode = '22023'; end if;
  select * into v_z from public.conta_erp10_salida_empresa where company_id = v_c.id for update;
  if v_z.company_id is null or not v_z.encendida then raise exception 'Primero enciende la salida a ERP10 de la empresa.' using errcode = '23514'; end if;
  if v_z.facturas_al_emitir is distinct from p_encendido then
    update public.conta_erp10_salida_empresa set facturas_al_emitir = p_encendido, cambiado_por = auth.uid(), cambiado_en = now(),
           cambiado_por_nombre = nullif(btrim(coalesce(p_quien_nombre, public.conta_nombre_actor(), '')), '')
     where company_id = v_c.id;
  end if;
  return jsonb_build_object('encendido', p_encendido, 'texto', case when p_encendido
    then 'Encendido: cada factura emitida sale a ERP10 en cuanto tiene su PDF. Los cobros siguen esperando a que cuadre el mes.'
    else 'Apagado: las facturas del mes esperan a que cuadren todos sus cobros para salir a ERP10.' end);
end $function$;
revoke all on function public.conta_erp10_facturas_al_emitir_poner(uuid, boolean, text) from public, anon;
grant execute on function public.conta_erp10_facturas_al_emitir_poner(uuid, boolean, text) to authenticated, service_role;

-- ── 6 · Las que están en ERP10 sin su PDF ───────────────────────────────────────────────────────────────────────────────
create or replace function public.conta_erp10_pdf_pendientes(p_limite integer default 5)
returns table(envio_id uuid, account_id uuid, company_id uuid, entry_date date, ejercicio text, serie text, documento integer, numero text, ruta text)
language sql
stable security definer
set search_path to 'public'
as $function$
  select v.id, v.account_id, v.company_id, e.entry_date, v.erp10_ejercicio, v.erp10_serie, v.erp10_documento, ci.number_text, ci.pdf_path
    from public.conta_erp10_envio v
    join public.conta_erp10_salida_empresa z on z.company_id = v.company_id and z.account_id = v.account_id and z.encendida
    join public.journal_entry e on e.id = v.entry_id
    join public.customer_invoice ci on ci.entry_id = v.entry_id and ci.company_id = v.company_id and ci.pdf_path is not null
   where v.clase = 'emitida' and v.estado = 'en_erp10' and v.lote_id is not null and not v.enlazada
     and v.erp10_ejercicio is not null and v.erp10_serie is not null and v.erp10_documento is not null
     and v.pdf is distinct from 'subido'
     -- Uno que falla se prueba cada media hora, y como mucho un mes.
     and v.cambiado_en < now() - interval '30 minutes' and v.creado_en > now() - interval '31 days'
   order by v.cambiado_en
   limit greatest(1, least(coalesce(p_limite, 5), 20))
$function$;
revoke all on function public.conta_erp10_pdf_pendientes(integer) from public, anon, authenticated;
grant execute on function public.conta_erp10_pdf_pendientes(integer) to service_role;

-- ── 7 · Despertar a la salida sola también por un PDF que falta, cada diez minutos ──────────────────────────────────────
create or replace function public.conta_erp10_sin_pdf_despertar()
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare v_secreto text;
begin
  -- Si hay algo por salir, conta_erp10_despertar ya la llama cada minuto, y repone los PDF con lo que le sobra.
  if not exists (select 1 from public.conta_erp10_pdf_pendientes(1)) or exists (select 1 from public.conta_erp10_cola(1)) then return; end if;
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'cron_secret';
  if v_secreto is null then raise exception 'Falta cron_secret en el Vault: no se puede despertar a conta-erp10-cola.' using errcode = '55000'; end if;
  perform net.http_post(url := public._project_url() || '/functions/v1/conta-erp10-cola',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secreto), body := '{}'::jsonb, timeout_milliseconds := 150000);
end $function$;
revoke all on function public.conta_erp10_sin_pdf_despertar() from public, anon, authenticated;
grant execute on function public.conta_erp10_sin_pdf_despertar() to service_role;
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') and to_regclass('vault.secrets') is not null then
    if exists (select 1 from vault.secrets where name = 'cron_secret') then
      if exists (select 1 from cron.job where jobname = 'conta-erp10-sin-pdf-despertar') then perform cron.unschedule('conta-erp10-sin-pdf-despertar'); end if;
      perform cron.schedule('conta-erp10-sin-pdf-despertar', '4-59/10 * * * *', $cron$select public.conta_erp10_sin_pdf_despertar()$cron$);
    end if;
  end if;
end $$;
