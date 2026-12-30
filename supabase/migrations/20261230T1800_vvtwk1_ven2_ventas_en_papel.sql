-- supabase/migrations/20261230T1800_vvtwk1_ven2_ventas_en_papel.sql
--
-- VEN2 (Julio, 30/12: «en el resto de clientes veo facturas sin procesar, y eso me preocupa») · LAS VENTAS DE LOS CLIENTES QUE LLEGAN EN PAPEL, A SUS LIBROS.
-- La lectura de Drive aparta las facturas que emite el propio cliente y no había camino para apuntarlas. Aquí, la cola:
--   1. conta_venta_papel: cada venta leída, con su estado. propuesta (espera a que alguien la dé por buena) · lista · enviando · fallo (vuelve sola, hasta 3) ·
--      sin_pdf (en los libros, falta subir su PDF) · entrada · parada (con su motivo; la mira una persona).
--   2. _conta_venta_papel_pedir(ficheros, estado): propone o da por buenas las de esos ficheros de Drive. Copia lo leído, para que no cambie después.
--   3. conta_venta_papel_pendientes(limite): lo que toca. De cada empresa sale UNA sola la primera vez; las demás, cuando esa ha vuelto a Sumied desde ERP10 con
--      el mismo total. Nada anterior al 01/10/2026 ni de un mes o trimestre cerrado, y solo con la salida a ERP10 encendida.
--   4. conta_venta_papel_marcar: cómo ha ido. La que entra lo dice en su fichero de Drive («Su venta ya está en los libros»), y de ahí sale su marca.
--   5. conta_venta_papel_despertar() y su cron, cada cinco minutos: si hay algo, llama a conta-erp10-libro-cola con { ventas: true }.
-- Quien escribe es esa función, y antes de cada alta lee todas las emitidas del año en ERP10 (_shared/erp10VentasPapel.ts). Vuelven solas a Sumied (TLA1).
-- SOLO AÑADE: una tabla, cuatro funciones y un cron. No envía nada a ningún cliente. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261230T1800_vvtwk1_ven2_ventas_en_papel.down.sql

create table if not exists public.conta_venta_papel (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  fichero_id uuid not null unique references public.conta_drive_fichero(id) on delete cascade,
  venta jsonb not null,
  fecha date not null check (fecha >= date '2026-10-01'),
  file_bucket text not null,
  file_path text not null,
  estado text not null default 'propuesta' check (estado in ('propuesta', 'lista', 'enviando', 'fallo', 'sin_pdf', 'entrada', 'parada')),
  motivo text,
  intentos integer not null default 0 check (intentos >= 0),
  actividad_erp10 integer,
  numero_erp10 integer,
  texto_antes text,
  creada_en timestamptz not null default now(),
  cambiada_en timestamptz not null default now()
);
create index if not exists conta_venta_papel_empresa_idx on public.conta_venta_papel (company_id, estado);
create index if not exists conta_venta_papel_cuenta_idx on public.conta_venta_papel (account_id);
comment on table public.conta_venta_papel is
  'VEN2 · Las ventas de los clientes que llegan en papel (Drive) y van a sus libros en ERP10; de ahí vuelven solas a Sumied. propuesta, lista, enviando, fallo, sin_pdf, entrada o parada.';
alter table public.conta_venta_papel enable row level security;
drop policy if exists conta_venta_papel_leer on public.conta_venta_papel;
create policy conta_venta_papel_leer on public.conta_venta_papel for select to authenticated using (public.belongs_to_account(account_id));
revoke all on table public.conta_venta_papel from public, anon, authenticated;
grant select on table public.conta_venta_papel to authenticated;
grant all on table public.conta_venta_papel to service_role;

create or replace function public._conta_venta_papel_pedir(p_ficheros uuid[], p_estado text default 'propuesta')
returns integer language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if p_estado is null or p_estado not in ('propuesta', 'lista') then raise exception 'Una venta en papel se propone o se da por buena: «%» no vale.', p_estado using errcode = '22023'; end if;
  insert into public.conta_venta_papel as v (account_id, company_id, fichero_id, venta, fecha, file_bucket, file_path, estado)
  select f.account_id, f.company_id, f.id, s.validation -> 'factura' -> 'factura', (s.validation -> 'factura' -> 'factura' ->> 'fecha')::date, i.file_bucket, i.file_path, p_estado
    from public.conta_drive_fichero f
    join public.document_inbox i on i.id = f.inbox_id and i.account_id = f.account_id
    join public.goods_receipt_ai_session s on s.id = i.ai_session_id and s.account_id = f.account_id
   where f.id = any (p_ficheros) and f.estado = 'no_es_factura' and i.supplier_invoice_id is null and i.file_path is not null
     -- Solo lo que la lectura apartó por ser del propio cliente, con su fecha y su número.
     and f.texto like 'La ha emitido el propio cliente%'
     and coalesce(s.validation -> 'factura' -> 'factura' ->> 'numero', '') <> ''
     and s.validation -> 'factura' -> 'factura' ->> 'fecha' >= '2026-10-01'
  on conflict (fichero_id) do update set estado = excluded.estado, motivo = null, intentos = 0, cambiada_en = now()
   -- Una que ya está en ERP10 (o puede estarlo) no se vuelve a pedir.
   where v.estado in ('propuesta', 'parada') and v.numero_erp10 is null and v.estado <> excluded.estado;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public._conta_venta_papel_pedir(uuid[], text) from public, anon, authenticated;
grant execute on function public._conta_venta_papel_pedir(uuid[], text) to service_role;

create or replace function public.conta_venta_papel_pendientes(p_limite integer default 6)
returns table (id uuid, account_id uuid, company_id uuid, venta jsonb, file_bucket text, file_path text, reintento boolean)
language sql stable security definer set search_path = public as $$
  with vuelta as (
    -- Las empresas en las que ya se ha visto una de estas ventas volver de ERP10 con su total.
    select distinct v.company_id from public.conta_venta_papel v
      join public.conta_estimacion_emitida e on e.company_id = v.company_id and e.ejercicio = extract(year from v.fecha)::int and e.numero = v.numero_erp10 and e.actividad_erp10 = v.actividad_erp10
     where v.estado in ('entrada', 'sin_pdf') and abs(e.total - (v.venta ->> 'total')::numeric) <= 0.02
  ), tocan as (
    select v.*, row_number() over (partition by v.company_id order by v.fecha, v.creada_en, v.id) as orden, v.company_id in (select w.company_id from vuelta w) as vista
      from public.conta_venta_papel v
      join public.conta_erp10_salida_empresa z on z.company_id = v.company_id and z.account_id = v.account_id and z.encendida and coalesce(btrim(z.codigo_erp10), '') <> ''
     where public.cuenta_puede_salir(v.account_id)
       and (v.estado = 'lista'
         or (v.estado in ('fallo', 'sin_pdf') and v.intentos < 3 and v.cambiada_en < now() - interval '5 minutes')
         or (v.estado = 'enviando' and v.intentos < 3 and v.cambiada_en < now() - interval '10 minutes'))
       and exists (select 1 from public.account_connector ac join public.connector k on k.id = ac.connector_id
                    where k.code = 'erp10' and ac.account_id = v.account_id and ac.scope = 'company' and ac.company_id = v.company_id and ac.status = 'connected')
       -- Una que ERP10 ha guardado distinta: no sale otra de esa empresa hasta que alguien la mire.
       and not exists (select 1 from public.conta_venta_papel p where p.company_id = v.company_id and p.estado = 'parada' and p.numero_erp10 is not null)
       and not public.conta_mes_cerrado(v.company_id, v.fecha) and public._conta_iva_trimestre_cerrado(v.company_id, v.fecha) is null
  )
  select t.id, t.account_id, t.company_id, t.venta, t.file_bucket, t.file_path, t.estado <> 'lista'
    from tocan t
   where t.vista or t.estado <> 'lista'
      or (t.orden = 1 and not exists (select 1 from public.conta_venta_papel o where o.company_id = t.company_id and o.id <> t.id and o.estado in ('enviando', 'fallo', 'sin_pdf', 'entrada')))
   order by t.company_id, t.fecha, t.creada_en, t.id
   limit greatest(1, least(coalesce(p_limite, 6), 20))
$$;
revoke all on function public.conta_venta_papel_pendientes(integer) from public, anon, authenticated;
grant execute on function public.conta_venta_papel_pendientes(integer) to service_role;

create or replace function public.conta_venta_papel_marcar(p_id uuid, p_estado text, p_motivo text default null, p_numero integer default null, p_actividad integer default null)
returns void language plpgsql security definer set search_path = public as $$
declare v public.conta_venta_papel;
begin
  if p_estado is null or p_estado not in ('enviando', 'fallo', 'sin_pdf', 'entrada', 'parada') then raise exception 'Estado de la venta desconocido: %', p_estado using errcode = '22023'; end if;
  if p_estado in ('entrada', 'sin_pdf') and coalesce(p_numero, 0) <= 0 then raise exception 'Una venta que ha entrado lleva su número de ERP10.' using errcode = '22023'; end if;
  update public.conta_venta_papel set estado = p_estado, motivo = left(p_motivo, 500), intentos = intentos + (p_estado = 'enviando')::int,
         numero_erp10 = coalesce(p_numero, numero_erp10), actividad_erp10 = coalesce(p_actividad, actividad_erp10), cambiada_en = now()
   where id = p_id returning * into v;
  if v.id is null then raise exception 'Esa venta no está.' using errcode = 'P0002'; end if;
  if p_estado in ('entrada', 'sin_pdf') then
    update public.conta_venta_papel c set texto_antes = coalesce(c.texto_antes, f.texto) from public.conta_drive_fichero f where c.id = v.id and f.id = v.fichero_id;
    update public.conta_drive_fichero set texto = format('Su venta ya está en los libros: la n.º %s de ERP10.', p_numero) where id = v.fichero_id;
  end if;
end $$;
revoke all on function public.conta_venta_papel_marcar(uuid, text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.conta_venta_papel_marcar(uuid, text, text, integer, integer) to service_role;

create or replace function public.conta_venta_papel_despertar()
returns void language plpgsql security definer set search_path = public as $$
declare v_secreto text;
begin
  if not exists (select 1 from public.conta_venta_papel_pendientes(1)) then return; end if;
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'cron_secret';
  if v_secreto is null then raise exception 'Falta cron_secret en el Vault: no se puede despertar a conta-erp10-libro-cola.' using errcode = '55000'; end if;
  perform net.http_post(url := public._project_url() || '/functions/v1/conta-erp10-libro-cola',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secreto), body := '{"ventas": true}'::jsonb, timeout_milliseconds := 150000);
end $$;
revoke all on function public.conta_venta_papel_despertar() from public, anon, authenticated;
grant execute on function public.conta_venta_papel_despertar() to service_role;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-venta-papel-despertar') then perform cron.unschedule('conta-venta-papel-despertar'); end if;
    perform cron.schedule('conta-venta-papel-despertar', '4-59/5 * * * *', $cron$select public.conta_venta_papel_despertar()$cron$);
  end if;
end $$;
