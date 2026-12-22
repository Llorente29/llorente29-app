-- supabase/migrations/20261222T2330_40ly9y_gastos_solos_a_erp10.sql
--
-- ESP7 (Julio, 22/12/2026: «CEGID y SUMIED tienen que tener los mismos datos constantemente») · Los gastos de Sumied suben solos a
-- ERP10: las recibidas de un autónomo, que salían con un botón, y los abonos de proveedor de una sociedad, que no salían.
--
--   1. conta_erp10_salida_empresa.recibidas_solas (autónomos): si las recibidas guardadas en los libros suben solas. Apagado de
--      serie; lo cambia un administrador en «Salida a ERP10» (conta_erp10_recibidas_solas_poner).
--      conta_erp10_salida_empresa.abonos_solos (sociedades): si los abonos de proveedor suben por la conexión. Apagado de serie.
--   2. conta_erp10_recibida_cola: lo que la salida sola ha tocado y no ha acabado (enviando | fallo | parada | sin_pdf), y cómo se apunta.
--   3. conta_erp10_recibidas_pendientes(limite) y conta_erp10_recibidas_sin_pdf(limite): lo que toca ahora. Solo el servidor.
--   4. conta_erp10_recibidas_despertar() y su cron, cada cinco minutos: si hay algo, llama a conta-erp10-libro-cola.
--   5. _conta_erp10_gastos_sin_entrar(hace), conta_erp10_gasto_sin_entrar_aviso y conta_erp10_gastos_sin_entrar_avisar(), con su cron:
--      un correo si un gasto lleva más de dos horas sin entrar en ERP10, con su porqué (como ESP4 con las emitidas).
--
-- Qué recibidas de un autónomo suben: las guardadas en los libros con su número, de la fecha de inicio en adelante, de un mes sin
-- impuesto presentado (ni su trimestre de I.V.A.: DESB1), que no vinieron de ERP10 ni están ya allí, y que llevan diez minutos sin
-- tocarse (lo que entra en ERP10 no se puede borrar ni cambiar desde Sumied). Si ERP10 guarda mal una, no sale ninguna más de esa
-- empresa hasta que un administrador dice que ya la ha mirado. Lo que falla vuelve a los cinco minutos, hasta tres veces; después queda parado con su
-- motivo y se vuelve a probar una vez al día, o en cuanto se vuelva a guardar en los libros.
-- SOLO AÑADE: dos columnas con valor por defecto, dos tablas, siete funciones y dos cron. No cambia ninguna función ni escribe en
-- ninguna fila que exista. Nada en el camino del pedido.
--
-- cambia: public.conta_erp10_salida_empresa · prueba: supabase/staging/sql/20261222_40ly9y_gastos_solos_a_erp10_prueba.sql
--
-- Vuelta atrás: supabase/vuelta-atras/20261222T2330_40ly9y_gastos_solos_a_erp10.down.sql

-- ── 1 · Los interruptores ───────────────────────────────────────────────────────────────────────────────────────────────
alter table public.conta_erp10_salida_empresa add column if not exists recibidas_solas boolean not null default false;
comment on column public.conta_erp10_salida_empresa.recibidas_solas is
  'ESP7 · Autónomos: si las recibidas guardadas en los libros suben solas a ERP10. Apagado, salen con su botón. Exige encendida y el código de empresa.';
alter table public.conta_erp10_salida_empresa add column if not exists abonos_solos boolean not null default false;
comment on column public.conta_erp10_salida_empresa.abonos_solos is
  'ESP7 · Sociedades: si los abonos de proveedor suben a ERP10 por la conexión, como las facturas. Apagado, salen con el Excel.';

create or replace function public.conta_erp10_recibidas_solas_poner(p_company uuid, p_encendida boolean)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare v_c public.company; v_z public.conta_erp10_salida_empresa;
begin
  select * into v_c from public.company where id = p_company;
  if v_c.id is null or not public.belongs_to_account(v_c.account_id) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_of(v_c.account_id) then raise exception 'Solo un administrador de la cuenta cambia la salida sola a ERP10.' using errcode = '42501'; end if;
  select * into v_z from public.conta_erp10_salida_empresa where company_id = v_c.id;
  if v_z.company_id is null then raise exception 'Esta empresa no tiene configurada la salida a ERP10 (Ajustes).' using errcode = '23514'; end if;
  if coalesce(p_encendida, false) and not v_z.encendida then raise exception 'Primero enciende la salida a ERP10 de la empresa.' using errcode = '23514'; end if;
  update public.conta_erp10_salida_empresa set recibidas_solas = coalesce(p_encendida, false), cambiado_por = auth.uid(), cambiado_por_nombre = public.conta_nombre_actor(), cambiado_en = now()
   where company_id = v_c.id;
  -- Encenderla (o decir «seguir») es que alguien ha mirado la que ERP10 guardó mal: deja de frenar a las demás.
  if coalesce(p_encendida, false) then
    delete from public.conta_erp10_recibida_cola q where q.company_id = v_c.id and q.estado = 'parada'
       and exists (select 1 from public.conta_erp10_vinculo v where v.doc_id = q.invoice_id and v.company_id = q.company_id and v.modo = 'estimacion' and v.clase = 'recibida');
  end if;
  return jsonb_build_object('recibidas_solas', coalesce(p_encendida, false));
end $function$;
revoke all on function public.conta_erp10_recibidas_solas_poner(uuid, boolean) from public, anon;
grant execute on function public.conta_erp10_recibidas_solas_poner(uuid, boolean) to authenticated, service_role;

-- ── 2 · Lo que la salida sola ha tocado ─────────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_erp10_recibida_cola (
  invoice_id uuid primary key references public.supplier_invoice(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  estado text not null check (estado in ('enviando', 'fallo', 'parada', 'sin_pdf')),
  intentos integer not null default 0 check (intentos >= 0),
  ultimo_error text,
  cambiado_en timestamptz not null default now()
);
create index if not exists conta_erp10_recibida_cola_empresa_idx on public.conta_erp10_recibida_cola (company_id, estado);
create index if not exists conta_erp10_recibida_cola_cuenta_idx on public.conta_erp10_recibida_cola (account_id);
comment on table public.conta_erp10_recibida_cola is
  'ESP7 · Las recibidas de autónomos que la salida sola a ERP10 ha tocado y no ha acabado: enviando, fallo (vuelve a los 5 min, hasta 3), parada (con su motivo; se prueba una vez al día) o sin_pdf (está en ERP10 y falta su PDF). Lo que acaba bien se borra de aquí.';
alter table public.conta_erp10_recibida_cola enable row level security;
drop policy if exists conta_erp10_recibida_cola_leer on public.conta_erp10_recibida_cola;
create policy conta_erp10_recibida_cola_leer on public.conta_erp10_recibida_cola for select to authenticated using (public.belongs_to_account(account_id));
revoke all on table public.conta_erp10_recibida_cola from public, anon, authenticated;
grant select on table public.conta_erp10_recibida_cola to authenticated;
grant all on table public.conta_erp10_recibida_cola to service_role;

create or replace function public.conta_erp10_recibida_cola_marcar(p_invoice uuid, p_estado text, p_error text default null, p_contar boolean default true)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare v_si public.supplier_invoice;
begin
  if p_estado is null or p_estado not in ('enviando', 'fallo', 'parada', 'sin_pdf', 'hecha') then raise exception 'Estado de la cola desconocido: %', p_estado using errcode = '22023'; end if;
  if p_estado = 'hecha' then delete from public.conta_erp10_recibida_cola where invoice_id = p_invoice; return; end if;
  select * into v_si from public.supplier_invoice where id = p_invoice;
  if v_si.id is null or v_si.company_id is null then raise exception 'Esa factura no está.' using errcode = 'P0002'; end if;
  insert into public.conta_erp10_recibida_cola as q (invoice_id, account_id, company_id, estado, intentos, ultimo_error)
  values (p_invoice, v_si.account_id, v_si.company_id, p_estado, case when p_estado in ('fallo', 'sin_pdf') then 1 else 0 end, left(p_error, 500))
  on conflict (invoice_id) do update set
    -- Los intentos de mandarla y los de su PDF se cuentan aparte: al pasar a sin_pdf se empieza de nuevo. Volver a «enviando» desde
    -- «enviando» es que se cortó: también cuenta.
    intentos = case when not p_contar then q.intentos
                    when p_estado = 'fallo' or (p_estado = 'enviando' and q.estado = 'enviando') then q.intentos + 1
                    when p_estado = 'sin_pdf' then case when q.estado = 'sin_pdf' then q.intentos + 1 else 1 end
                    else q.intentos end,
    estado = case when p_estado = 'fallo' and q.intentos + 1 >= 3 then 'parada' else p_estado end,
    ultimo_error = coalesce(left(p_error, 500), q.ultimo_error),
    cambiado_en = now();
end $function$;
revoke all on function public.conta_erp10_recibida_cola_marcar(uuid, text, text, boolean) from public, anon, authenticated;
grant execute on function public.conta_erp10_recibida_cola_marcar(uuid, text, text, boolean) to service_role;

-- ── 3 · Lo que toca ahora ───────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.conta_erp10_recibidas_pendientes(p_limite integer default 10)
returns table (invoice_id uuid, account_id uuid, company_id uuid, mes date, reintento boolean)
language sql
stable security definer
set search_path to 'public'
as $function$
  with candidatas as materialized (
  select si.id, si.account_id, si.company_id, si.invoice_date, g.numero, q.invoice_id is not null as reintento
    from public.conta_erp10_salida_empresa z
    join public.conta_erp10_libro_ingresos m on m.company_id = z.company_id and m.account_id = z.account_id and m.modo = 'libro_ingresos' and m.actividad is not null
    join public.conta_estimacion_grupo g on g.company_id = z.company_id and g.account_id = z.account_id and g.documento = 'recibida' and g.numero is not null
    join public.supplier_invoice si on si.id = g.documento_id and si.company_id = g.company_id and si.account_id = g.account_id
    left join public.conta_erp10_recibida_cola q on q.invoice_id = si.id
   where z.encendida and z.recibidas_solas and coalesce(btrim(z.codigo_erp10), '') <> '' and public.cuenta_puede_salir(z.account_id)
     and si.invoice_date >= z.desde
     and si.discarded_at is null and si.status not in ('anulada', 'descartada')
     and coalesce(si.source, '') <> 'traida' and si.import_run_id is null
     -- Diez minutos sin tocarse: lo que entra en ERP10 ya no se puede cambiar desde Sumied.
     and g.cambiado_en < now() - interval '10 minutes' and si.updated_at < now() - interval '10 minutes'
     -- Una que ERP10 ha guardado mal (parada y ya unida): no sale otra hasta que alguien la mire.
     and not exists (select 1 from public.conta_erp10_recibida_cola b join public.conta_erp10_vinculo w on w.doc_id = b.invoice_id and w.company_id = b.company_id and w.modo = 'estimacion' and w.clase = 'recibida'
                      where b.company_id = z.company_id and b.estado = 'parada')
     and not exists (select 1 from public.conta_estimacion_erp10 k where k.documento_id = si.id and k.tipo = 'recibida' and k.company_id = si.company_id)
     and not exists (select 1 from public.conta_erp10_vinculo v where v.doc_id = si.id and v.company_id = si.company_id and v.modo = 'estimacion' and v.clase = 'recibida')
     and exists (select 1 from public.account_connector ac join public.connector k on k.id = ac.connector_id
                  where k.code = 'erp10' and ac.account_id = si.account_id and ac.scope = 'company' and ac.company_id = si.company_id
                    and ac.status = 'connected' and coalesce(btrim(ac.external_account_id), '') <> '')
     and (q.invoice_id is null
       or (q.estado = 'enviando' and q.cambiado_en < now() - case when q.intentos < 3 then interval '10 minutes' else interval '1 day' end)
       or (q.estado = 'fallo' and q.cambiado_en < now() - interval '5 minutes')
       -- Lo parado, una vez al día (alguien puede haberlo arreglado en ERP10) o si se ha vuelto a guardar en los libros.
       or (q.estado = 'parada' and (q.cambiado_en < now() - interval '1 day' or g.cambiado_en > q.cambiado_en)))
  )
  select c.id, c.account_id, c.company_id, date_trunc('month', c.invoice_date)::date, c.reintento
    from candidatas c
   -- Nada de lo presentado se toca: ni el mes cerrado ni el trimestre de I.V.A. presentado (aquí o, con su plazo pasado, fuera).
   where not public.conta_mes_cerrado(c.company_id, c.invoice_date) and public._conta_iva_trimestre_cerrado(c.company_id, c.invoice_date) is null
   order by c.company_id, c.invoice_date, c.numero, c.id
   limit greatest(1, least(coalesce(p_limite, 10), 50))
$function$;
revoke all on function public.conta_erp10_recibidas_pendientes(integer) from public, anon, authenticated;
grant execute on function public.conta_erp10_recibidas_pendientes(integer) to service_role;

create or replace function public.conta_erp10_recibidas_sin_pdf(p_limite integer default 3)
returns table (invoice_id uuid, account_id uuid, company_id uuid, ejercicio integer, actividad integer, numero integer, numero_factura text, ruta text)
language sql
stable security definer
set search_path to 'public'
as $function$
  select si.id, si.account_id, si.company_id, v.ejercicio, v.actividad, v.numero, coalesce(si.invoice_number, ''), si.raw_document_url
    from public.conta_erp10_recibida_cola q
    join public.supplier_invoice si on si.id = q.invoice_id
    join public.conta_erp10_salida_empresa z on z.company_id = si.company_id and z.account_id = si.account_id and z.encendida and z.recibidas_solas
    join public.conta_erp10_vinculo v on v.doc_id = si.id and v.company_id = si.company_id and v.modo = 'estimacion' and v.clase = 'recibida' and v.origen = 'sumied'
   where q.estado = 'sin_pdf' and v.numero is not null and v.ejercicio is not null and v.actividad is not null
     and coalesce(btrim(si.raw_document_url), '') <> ''
     and ((q.intentos < 3 and q.cambiado_en < now() - interval '10 minutes') or (q.intentos < 10 and q.cambiado_en < now() - interval '1 day'))
   order by q.cambiado_en
   limit greatest(1, least(coalesce(p_limite, 3), 20))
$function$;
revoke all on function public.conta_erp10_recibidas_sin_pdf(integer) from public, anon, authenticated;
grant execute on function public.conta_erp10_recibidas_sin_pdf(integer) to service_role;

-- ── 4 · Despertar a la salida sola ──────────────────────────────────────────────────────────────────────────────────────
create or replace function public.conta_erp10_recibidas_despertar()
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare v_secreto text;
begin
  if not exists (select 1 from public.conta_erp10_recibidas_pendientes(1)) and not exists (select 1 from public.conta_erp10_recibidas_sin_pdf(1)) then return; end if;
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'cron_secret';
  if v_secreto is null then raise exception 'Falta cron_secret en el Vault: no se puede despertar a conta-erp10-libro-cola.' using errcode = '55000'; end if;
  perform net.http_post(url := public._project_url() || '/functions/v1/conta-erp10-libro-cola',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secreto), body := '{"recibidas": true}'::jsonb, timeout_milliseconds := 150000);
end $function$;
revoke all on function public.conta_erp10_recibidas_despertar() from public, anon, authenticated;
grant execute on function public.conta_erp10_recibidas_despertar() to service_role;

-- ── 5 · Los gastos que no han entrado ───────────────────────────────────────────────────────────────────────────────────
create or replace function public._conta_erp10_gastos_sin_entrar(p_hace interval default interval '2 hours')
returns table (doc_id uuid, account_id uuid, company_id uuid, empresa text, numero text, total numeric, desde_en timestamptz, porque text, insiste boolean)
language sql
stable security definer
set search_path to 'public'
as $function$
  with empresas as materialized (
    select z.company_id, z.account_id, z.desde, z.recibidas_solas, coalesce(co.trade_name, co.legal_name) as empresa,
           coalesce(m.modo, 'plan_general') = 'libro_ingresos' as libro
      from public.conta_erp10_salida_empresa z
      join public.company co on co.id = z.company_id
      left join public.conta_erp10_libro_ingresos m on m.company_id = z.company_id and m.account_id = z.account_id
     where z.encendida and public.cuenta_puede_salir(z.account_id)
       and exists (select 1 from public.account_connector ac join public.connector k on k.id = ac.connector_id
                    where k.code = 'erp10' and ac.account_id = z.account_id and ac.scope = 'company' and ac.company_id = z.company_id
                      and ac.status = 'connected' and coalesce(btrim(ac.external_account_id), '') <> '')
  ),
  -- Una sociedad: el asiento de cada recibida, con las mismas reglas que la cola (conta_erp10_cola). Solo si ya hizo su prueba.
  asientos as materialized (
    select e.id, e.account_id, e.company_id, z.empresa, e.validated_at
      from empresas z
      join public.journal_entry e on e.company_id = z.company_id and e.account_id = z.account_id
     where not z.libro and e.status = 'validado' and e.entry_date >= z.desde and e.validated_at < now() - p_hace
       and e.source_type not in ('migrated', 'opening', 'closing', 'template', 'reversal')
       and e.external_program is null and e.import_run_id is null
       and exists (select 1 from public.vat_book_entry v where v.entry_id = e.id and v.account_id = e.account_id and v.book in ('received', 'investment') and v.voided_at is null)
       and not exists (select 1 from public.vat_book_entry v where v.entry_id = e.id and v.account_id = e.account_id and v.import_run_id is not null)
       and not exists (select 1 from public.supplier_invoice si where si.journal_entry_id = e.id and si.account_id = e.account_id and si.source = 'traida')
       and not exists (select 1 from public.conta_erp10_a_mano h where h.entry_id = e.id and h.company_id = e.company_id)
       and not exists (select 1 from public.conta_erp10_salida_partida p where p.entry_id = e.id and p.estado = 'salida')
       and not exists (select 1 from public.conta_erp10_envio v where v.entry_id = e.id and v.estado = 'en_erp10')
       and exists (select 1 from public.conta_erp10_igualado g
                    where g.company_id = e.company_id and g.account_id = e.account_id
                      and g.igualado_en > (select min(q.creado_en) from public.conta_erp10_envio q
                                            where q.company_id = e.company_id and q.account_id = e.account_id and q.estado = 'en_erp10'))
  ),
  sociedades as (
    select a.*, l.numero, t.total
      from asientos a
      left join lateral (select min(v.number) as numero from public.vat_book_entry v where v.entry_id = a.id and v.account_id = a.account_id and v.voided_at is null) l on true
      -- Lo que se debe al proveedor: con su signo, sin la cuota autoliquidada y con la retención descontada.
      left join lateral (select sum(jl.credit - jl.debit) as total from public.journal_line jl join public.company_account ca on ca.id = jl.company_account_id
                          where jl.entry_id = a.id and jl.account_id = a.account_id and ca.code ~ '^4[01]') t on true
  ),
  libros as materialized (
    select si.id, si.account_id, si.company_id, z.empresa, si.invoice_number as numero, g.cambiado_en as en, z.recibidas_solas,
           case when si.doc_kind = 'credit_note' then -abs(coalesce(si.grand_total, 0)) else coalesce(si.grand_total, 0) end as total,
           si.invoice_date < z.desde as anterior, g.numero is null as sin_numero, public.conta_mes_cerrado(si.company_id, si.invoice_date) or public._conta_iva_trimestre_cerrado(si.company_id, si.invoice_date) is not null as cerrado,
           exists (select 1 from public.conta_erp10_recibida_cola b join public.conta_erp10_vinculo w on w.doc_id = b.invoice_id and w.company_id = b.company_id and w.modo = 'estimacion' and w.clase = 'recibida'
                    where b.company_id = si.company_id and b.estado = 'parada') as frenada
      from empresas z
      join public.conta_estimacion_grupo g on g.company_id = z.company_id and g.account_id = z.account_id and g.documento = 'recibida'
      join public.supplier_invoice si on si.id = g.documento_id and si.company_id = g.company_id and si.account_id = g.account_id
     where z.libro and si.discarded_at is null and si.status not in ('anulada', 'descartada')
       and coalesce(si.source, '') <> 'traida' and si.import_run_id is null
       and (si.invoice_date >= z.desde or si.created_at >= z.desde) and g.cambiado_en < now() - p_hace
       and not exists (select 1 from public.conta_estimacion_erp10 k where k.documento_id = si.id and k.tipo = 'recibida' and k.company_id = si.company_id)
  )
  select s.id, s.account_id, s.company_id, s.empresa, s.numero, coalesce(s.total, 0), s.validated_at,
         case when v.estado = 'duda' then 'ya hay en ERP10 algo que encaja: di si es la misma en «Salida a ERP10»'
              when v.estado = 'no_pudo' then left(coalesce(v.motivo, 'ERP10 no la ha guardado'), 160)
              when public._conta_erp10_factura_frenada(s.company_id, s.id) then 'espera a que cuadren los cobros del mes'
              else 'sigue en la cola de salida' end, true
    from sociedades s
    left join public.conta_erp10_envio v on v.entry_id = s.id
  union all
  -- Un autónomo: la factura guardada en los libros que no está en ERP10.
  select f.id, f.account_id, f.company_id, f.empresa, f.numero, f.total, f.en,
         case when f.cerrado then 'su trimestre ya está presentado: no sube sola'
              when f.anterior then 'es anterior al día de inicio de la salida a ERP10'
              when f.sin_numero then 'le falta su número en el libro de Sumied'
              when q.estado in ('parada', 'fallo') then left(coalesce(q.ultimo_error, 'ERP10 no la ha guardado'), 160)
              when not f.recibidas_solas then 'la salida sola de los gastos está apagada en esta empresa'
              when f.frenada then 'espera a que mires la que ERP10 ha guardado mal'
              else 'sigue en la cola de salida' end,
         -- Lo que no va a subir solo (presentado, anterior al inicio o con la salida apagada) se dice una vez; lo demás, cada día.
         not f.cerrado and not f.anterior and f.recibidas_solas
    from libros f
    left join public.conta_erp10_recibida_cola q on q.invoice_id = f.id
   where not exists (select 1 from public.conta_erp10_vinculo v where v.doc_id = f.id and v.company_id = f.company_id and v.modo = 'estimacion' and v.clase = 'recibida')
  union all
  -- La que está en ERP10 pero no como en Sumied, o sin su PDF: tres días de aviso (después la sigue el cuadre de la noche).
  select f.id, f.account_id, f.company_id, f.empresa, f.numero, f.total, q.cambiado_en,
         left(case when q.estado = 'sin_pdf' then 'está en ERP10 sin su PDF: ' else 'está en ERP10, pero distinta: ' end || coalesce(q.ultimo_error, 'sin motivo'), 160), true
    from libros f
    join public.conta_erp10_recibida_cola q on q.invoice_id = f.id and (q.estado = 'parada' or (q.estado = 'sin_pdf' and q.intentos >= 3)) and q.cambiado_en > now() - interval '3 days'
   where exists (select 1 from public.conta_erp10_vinculo v where v.doc_id = f.id and v.company_id = f.company_id and v.modo = 'estimacion' and v.clase = 'recibida')
$function$;
comment on function public._conta_erp10_gastos_sin_entrar(interval) is
  'ESP7: los gastos de Sumied (recibidas y abonos de proveedor) que llevan más de ese rato sin entrar en ERP10, con su porqué.';
revoke all on function public._conta_erp10_gastos_sin_entrar(interval) from public, anon, authenticated;
grant execute on function public._conta_erp10_gastos_sin_entrar(interval) to service_role;

create table if not exists public.conta_erp10_gasto_sin_entrar_aviso (
  doc_id uuid primary key,
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  primero_en timestamptz not null default now(),
  ultimo_en timestamptz not null default now()
);
create index if not exists conta_erp10_gasto_sin_entrar_aviso_cuenta on public.conta_erp10_gasto_sin_entrar_aviso (account_id);
create index if not exists conta_erp10_gasto_sin_entrar_aviso_empresa on public.conta_erp10_gasto_sin_entrar_aviso (company_id);
alter table public.conta_erp10_gasto_sin_entrar_aviso enable row level security;
revoke all on table public.conta_erp10_gasto_sin_entrar_aviso from public, anon, authenticated;
grant select, insert, update, delete on table public.conta_erp10_gasto_sin_entrar_aviso to service_role;
comment on table public.conta_erp10_gasto_sin_entrar_aviso is 'ESP7: los gastos sin entrar en ERP10 de los que ya se ha avisado (doc_id: el asiento en una sociedad, la factura en un autónomo). Solo la usa conta_erp10_gastos_sin_entrar_avisar().';

create or replace function public.conta_erp10_gastos_sin_entrar_avisar()
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_n integer; v_total numeric; v_nuevas integer; v_ultimo timestamptz; v_msg text := ''; v_id bigint; v_r record; v_f record;
begin
  perform pg_advisory_xact_lock(hashtext('conta_erp10_gastos_sin_entrar'));
  create temp table if not exists _esp7_sin on commit drop as select * from public._conta_erp10_gastos_sin_entrar() with no data;
  truncate _esp7_sin;
  insert into _esp7_sin select s.* from public._conta_erp10_gastos_sin_entrar() s;
  delete from public.conta_erp10_gasto_sin_entrar_aviso a where not exists (select 1 from _esp7_sin s where s.doc_id = a.doc_id);
  select count(*), coalesce(sum(s.total), 0), count(*) filter (where a.doc_id is null), max(a.ultimo_en)
    into v_n, v_total, v_nuevas, v_ultimo
    from _esp7_sin s left join public.conta_erp10_gasto_sin_entrar_aviso a on a.doc_id = s.doc_id;
  if v_n = 0 then return jsonb_build_object('enviado', false, 'motivo', 'todos están en ERP10', 'gastos', 0); end if;
  if v_nuevas = 0 and (v_ultimo > now() - interval '23 hours' or not exists (select 1 from _esp7_sin s where s.insiste)) then
    return jsonb_build_object('enviado', false, 'motivo', 'ya avisado', 'gastos', v_n);
  end if;
  -- Por empresa y porqué: cuántos y cuánto (suman el total del asunto), con los diez primeros por su número.
  for v_r in select s.empresa, s.company_id, count(*) as n, sum(s.total) as t from _esp7_sin s group by 1, 2 order by 1 loop
    v_msg := v_msg || format(E'%s: %s por %s €\n', v_r.empresa, case when v_r.n = 1 then '1 gasto' else v_r.n || ' gastos' end,
                             translate(to_char(v_r.t, 'FM999,999,990.00'), ',.', '.,'));
    for v_f in
      select x.porque, count(*) as n, sum(x.total) as t, string_agg(coalesce(x.numero, 'sin número'), ', ' order by x.numero) filter (where x.k <= 10) as cuales
        from (select s.*, row_number() over (partition by s.porque order by s.numero) as k from _esp7_sin s where s.company_id = v_r.company_id) x
       group by x.porque order by count(*) desc, x.porque
    loop
      v_msg := v_msg || format(E'  • %s (%s €): %s · %s%s\n', v_f.n, translate(to_char(v_f.t, 'FM999,999,990.00'), ',.', '.,'), v_f.cuales,
                               v_f.porque, case when v_f.n > 10 then format(' (y %s más)', v_f.n - 10) else '' end);
    end loop;
  end loop;
  v_id := public.encolar_alerta('gastos_sin_entrar_erp10',
    format('%s sin entrar bien en ERP10 (%s €)', case when v_n = 1 then '1 gasto' else v_n || ' gastos' end,
           translate(to_char(v_total, 'FM999,999,990.00'), ',.', '.,')),
    E'Facturas y abonos de proveedor de Sumied que después de dos horas no están bien en ERP10:\n\n' || v_msg
      || E'\nSe miran en Contabilidad › Importaciones › Salida a ERP10. Los abonos restan del total.',
    'gastos_sin_entrar_erp10-' || to_char(now() at time zone 'Europe/Madrid', 'YYYY-MM-DD-HH24'), interval '50 minutes', null, null, null, 'critico');
  if v_id is not null then
    insert into public.conta_erp10_gasto_sin_entrar_aviso (doc_id, account_id, company_id)
    select s.doc_id, s.account_id, s.company_id from _esp7_sin s
    on conflict (doc_id) do update set ultimo_en = now();
  end if;
  return jsonb_build_object('enviado', v_id is not null, 'motivo', case when v_id is null then 'no se ha encolado' else 'avisado' end, 'gastos', v_n, 'importe', v_total, 'nuevos', v_nuevas);
end $function$;
revoke all on function public.conta_erp10_gastos_sin_entrar_avisar() from public, anon, authenticated;
grant execute on function public.conta_erp10_gastos_sin_entrar_avisar() to service_role;

-- ── 6 · Los dos cron ────────────────────────────────────────────────────────────────────────────────────────────────────
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') and to_regclass('vault.secrets') is not null then
    if exists (select 1 from vault.secrets where name = 'cron_secret') then
      if exists (select 1 from cron.job where jobname = 'conta-erp10-recibidas-despertar') then perform cron.unschedule('conta-erp10-recibidas-despertar'); end if;
      perform cron.schedule('conta-erp10-recibidas-despertar', '2-59/5 * * * *', $cron$select public.conta_erp10_recibidas_despertar()$cron$);
      if exists (select 1 from cron.job where jobname = 'conta-erp10-gastos-sin-entrar') then perform cron.unschedule('conta-erp10-gastos-sin-entrar'); end if;
      perform cron.schedule('conta-erp10-gastos-sin-entrar', '45 7-19 * * *', $cron$select public.conta_erp10_gastos_sin_entrar_avisar()$cron$);
    end if;
  end if;
end $$;
