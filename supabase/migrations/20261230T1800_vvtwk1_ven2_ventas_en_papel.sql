-- supabase/migrations/20261230T1800_vvtwk1_ven2_ventas_en_papel.sql
--
-- VEN2 (Julio, 30/12: «en el resto de clientes veo facturas sin procesar, y eso me preocupa») · LAS VENTAS DE LOS CLIENTES QUE LLEGAN EN PAPEL, A SUS LIBROS.
-- La lectura de Drive aparta las facturas que emite el propio cliente y no había camino para apuntarlas. Aquí, la cola:
--   1. conta_venta_papel: cada venta leída, con su estado. propuesta (espera a que alguien la dé por buena) · lista · enviando · fallo (vuelve sola, hasta 3) ·
--      sin_pdf (en los libros, falta subir su PDF) · entrada · parada (con su motivo; la mira una persona).
--   2. _conta_venta_papel_pedir(ficheros, estado): propone o da por buenas las de esos ficheros de Drive. Copia lo leído, para que no cambie después.
--   3. conta_venta_papel_pendientes(limite): lo que toca. De cada empresa sale UNA sola la primera vez; las demás, cuando esa ha vuelto a Sumied desde ERP10 con
--      el mismo total. Nada anterior al 01/10/2026 ni de un mes o trimestre cerrado, y solo con la salida a ERP10 encendida.
--   4. conta_venta_papel_reservar, _alta y _marcar: una pasada la reserva (nunca dos a la vez, y no si Sumied ya emitió esa factura), apunta que va a escribirla
--      y dice cómo ha ido. A la tercera que falla, parada; una parada avisa por correo a la gestoría. _conta_venta_papel_mirada: una persona ha mirado en ERP10 una guardada distinta, y siguen las demás. La que entra lo dice en su fichero de Drive («Su venta ya está en los libros»), y de ahí sale su marca.
--   5. conta_venta_papel_vigilar() y su cron, una vez al día: avisa de lo dado por bueno que lleva más de un día sin entrar.
--   6. conta_venta_papel_despertar() y su cron, cada cinco minutos: si hay algo, llama a conta-erp10-libro-cola con { ventas: true }.
-- Quien escribe es esa función, y antes de cada alta lee todas las emitidas del año en ERP10 (_shared/erp10VentasPapel.ts). Vuelven solas a Sumied (TLA1).
-- SOLO AÑADE: una tabla, ocho funciones y dos crones. No envía nada a ningún cliente. Nada en el camino del pedido.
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
  -- La escribió esta cola (y no estaba ya en ERP10): solo esas prueban que el camino va bien.
  escrita boolean not null default false,
  -- La última vez que se fue a escribir en ERP10: desde entonces puede estar allí. No se borra nunca.
  alta_intentada_en timestamptz,
  -- Una persona ha visto que es otra factura, aunque tenga el cliente, el día y el total de otro papel.
  son_dos boolean not null default false,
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

create or replace function public._conta_venta_papel_pedir(p_ficheros uuid[], p_estado text default 'propuesta', p_son_dos boolean default false)
returns integer language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if p_estado is null or p_estado not in ('propuesta', 'lista') then raise exception 'Una venta en papel se propone o se da por buena: «%» no vale.', p_estado using errcode = '22023'; end if;
  insert into public.conta_venta_papel as v (account_id, company_id, fichero_id, venta, fecha, file_bucket, file_path, estado, son_dos)
  select f.account_id, f.company_id, f.id, s.validation -> 'factura' -> 'factura', (s.validation -> 'factura' -> 'factura' ->> 'fecha')::date, i.file_bucket, i.file_path, p_estado, coalesce(p_son_dos, false)
    from public.conta_drive_fichero f
    join public.document_inbox i on i.id = f.inbox_id and i.account_id = f.account_id
    join public.goods_receipt_ai_session s on s.id = i.ai_session_id and s.account_id = f.account_id
   where f.id = any (p_ficheros) and f.estado = 'no_es_factura' and i.supplier_invoice_id is null and i.file_path is not null
     -- Solo lo que la lectura apartó por ser del propio cliente, con su fecha y su número.
     and f.texto like 'La ha emitido el propio cliente%'
     and coalesce(s.validation -> 'factura' -> 'factura' ->> 'numero', '') <> ''
     and coalesce(s.validation -> 'factura' -> 'factura' ->> 'queEs', 'factura') = 'factura'
     and s.validation -> 'factura' -> 'factura' ->> 'fecha' ~ '^\d{4}-\d{2}-\d{2}$' and s.validation -> 'factura' -> 'factura' ->> 'fecha' >= '2026-10-01'
  on conflict (fichero_id) do update set estado = excluded.estado, venta = excluded.venta, fecha = excluded.fecha, son_dos = v.son_dos or excluded.son_dos, motivo = null, intentos = 0, cambiada_en = now()
   -- Una que ya está en ERP10 (o puede estarlo) no se vuelve a pedir.
   where v.estado in ('propuesta', 'parada') and v.numero_erp10 is null and v.estado <> excluded.estado;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public._conta_venta_papel_pedir(uuid[], text, boolean) from public, anon, authenticated;
grant execute on function public._conta_venta_papel_pedir(uuid[], text, boolean) to service_role;

create or replace function public.conta_venta_papel_pendientes(p_limite integer default 6)
returns table (id uuid, account_id uuid, company_id uuid, venta jsonb, file_bucket text, file_path text, reintento boolean, otras text[], son_dos boolean, cambiada_en timestamptz)
language sql stable security definer set search_path = public as $$
  with vuelta as (
    -- Las empresas en las que ya se ha visto una de estas ventas volver de ERP10 con su total.
    select distinct v.company_id from public.conta_venta_papel v
      join public.conta_estimacion_emitida e on e.company_id = v.company_id and e.ejercicio = extract(year from v.fecha)::int and e.numero = v.numero_erp10 and e.actividad_erp10 = v.actividad_erp10
     where v.escrita and v.estado in ('entrada', 'sin_pdf') and abs(e.total - (v.venta ->> 'total')::numeric) <= 0.02
  ), tocan as (
    select v.*, row_number() over (partition by v.company_id order by v.fecha, v.creada_en, v.id) as orden, v.company_id in (select w.company_id from vuelta w) as vista
      from public.conta_venta_papel v
      join public.conta_erp10_salida_empresa z on z.company_id = v.company_id and z.account_id = v.account_id and z.encendida and coalesce(btrim(z.codigo_erp10), '') <> ''
     where public.cuenta_puede_salir(v.account_id)
       and (v.estado = 'lista'
         or (v.estado in ('fallo', 'sin_pdf') and v.intentos < 3 and v.cambiada_en < now() - interval '5 minutes')
         or (v.estado = 'enviando' and v.cambiada_en < now() - interval '10 minutes'))
       and exists (select 1 from public.account_connector ac join public.connector k on k.id = ac.connector_id
                    where k.code = 'erp10' and ac.account_id = v.account_id and ac.scope = 'company' and ac.company_id = v.company_id and ac.status = 'connected')
       -- Una que ERP10 ha guardado distinta: no sale otra de esa empresa hasta que alguien la mire.
       and not exists (select 1 from public.conta_venta_papel p where p.company_id = v.company_id and p.estado = 'parada' and p.numero_erp10 is not null)
       and not public.conta_mes_cerrado(v.company_id, v.fecha) and public._conta_iva_trimestre_cerrado(v.company_id, v.fecha) is null
       -- Lo mismo que mira la traída de libros (303, 130, 131 y retenciones): si ella no la dejaría volver, no sale.
       and public._conta_traida_libros_presentado(v.company_id, v.fecha) is null
  )
  select t.id, t.account_id, t.company_id, t.venta, t.file_bucket, t.file_path, t.alta_intentada_en is not null,
         -- Los números de sus demás papeles de venta: dos facturas iguales con los dos papeles delante son dos.
         (select array_agg(o.venta ->> 'numero') from public.conta_venta_papel o where o.company_id = t.company_id and o.id <> t.id), t.son_dos, t.cambiada_en
    from tocan t
   where t.vista or t.estado <> 'lista'
      or (t.orden = 1 and not exists (select 1 from public.conta_venta_papel o where o.company_id = t.company_id and o.id <> t.id and (o.estado in ('enviando', 'fallo') or (o.escrita and o.estado in ('sin_pdf', 'entrada')))))
   order by t.company_id, t.fecha, t.creada_en, t.id
   limit greatest(1, least(coalesce(p_limite, 6), 20))
$$;
revoke all on function public.conta_venta_papel_pendientes(integer) from public, anon, authenticated;
grant execute on function public.conta_venta_papel_pendientes(integer) to service_role;

create or replace function public.conta_venta_papel_reservar(p_id uuid, p_cambiada_en timestamptz)
returns boolean language plpgsql security definer set search_path = public as $$
declare v public.conta_venta_papel; v_ya text;
begin
  -- La otra mitad de la regla de oro: lo que Sumied ya ha emitido va a ERP10 por su camino.
  select * into v from public.conta_venta_papel where id = p_id and cambiada_en = p_cambiada_en;
  select ci.number_text into v_ya from public.customer_invoice ci
   where ci.company_id = v.company_id and ci.status <> 'borrador' and ci.issue_date between v.fecha - 45 and v.fecha + 45
     and (public.conta_clave_numero(v.venta ->> 'numero') in (public.conta_clave_numero(ci.number_text), public.conta_clave_numero(ci.series_code || ci.number::text), public.conta_clave_numero(ci.fiscal_year::text || ci.series_code || ci.number::text))
       or (not v.son_dos and abs(ci.total - (v.venta ->> 'total')::numeric) <= 0.02))
   limit 1;
  if v_ya is not null and v.alta_intentada_en is null then
    perform public.conta_venta_papel_marcar(p_id, 'parada', format('Puede ser la %s, que ya está emitida en Sumied.', v_ya));
    return false;
  end if;
  -- Se ha cortado tres veces sin decir cómo iba: la mira una persona.
  if exists (select 1 from public.conta_venta_papel where id = p_id and cambiada_en = p_cambiada_en and estado = 'enviando' and intentos >= 3) then
    perform public.conta_venta_papel_marcar(p_id, 'parada', 'Se ha cortado tres veces al enviarla: mira en ERP10 si está.');
    return false;
  end if;
  update public.conta_venta_papel set estado = 'enviando', intentos = intentos + 1, cambiada_en = clock_timestamp()
   where id = p_id and cambiada_en = p_cambiada_en and estado in ('lista', 'fallo', 'sin_pdf', 'enviando');
  return found;
end $$;
revoke all on function public.conta_venta_papel_reservar(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.conta_venta_papel_reservar(uuid, timestamptz) to service_role;

create or replace function public.conta_venta_papel_marcar(p_id uuid, p_estado text, p_motivo text default null, p_numero integer default null, p_actividad integer default null, p_escrita boolean default false)
returns void language plpgsql security definer set search_path = public as $$
declare v public.conta_venta_papel;
begin
  if p_estado is null or p_estado not in ('fallo', 'sin_pdf', 'entrada', 'parada') then raise exception 'Estado de la venta desconocido: %', p_estado using errcode = '22023'; end if;
  if p_estado in ('entrada', 'sin_pdf') and coalesce(p_numero, 0) <= 0 then raise exception 'Una venta que ha entrado lleva su número de ERP10.' using errcode = '22023'; end if;
  update public.conta_venta_papel set estado = case when p_estado = 'fallo' and intentos + (estado <> 'enviando')::int >= 3 then 'parada' else p_estado end, motivo = left(p_motivo, 500),
         -- Un fallo antes de reservarla (faltan las claves, no contesta la base) también cuenta: no se prueba para siempre.
         intentos = intentos + (p_estado = 'fallo' and estado <> 'enviando')::int,
         numero_erp10 = coalesce(p_numero, numero_erp10), actividad_erp10 = coalesce(p_actividad, actividad_erp10), escrita = escrita or (coalesce(p_escrita, false) and p_numero is not null),
         cambiada_en = clock_timestamp()
   where id = p_id returning * into v;
  if v.id is null then raise exception 'Esa venta no está.' using errcode = 'P0002'; end if;
  if v.estado in ('entrada', 'sin_pdf') then
    update public.conta_venta_papel c set texto_antes = coalesce(c.texto_antes, f.texto) from public.conta_drive_fichero f where c.id = v.id and f.id = v.fichero_id;
    update public.conta_drive_fichero set texto = format('Su venta ya está en los libros: la n.º %s de ERP10.', p_numero) where id = v.fichero_id;
  end if;
  if v.estado = 'parada' or (v.estado = 'sin_pdf' and v.intentos >= 3) then
    -- Sin datos del cliente en el correo: la empresa y el motivo. Que no se pueda avisar no para la cola.
    begin
      perform public.encolar_alerta(p_kind => 'venta_papel_parada', p_subject => case v.estado when 'parada' then 'Una venta en papel no ha podido entrar en los libros' else 'Una venta en papel está en los libros sin su PDF' end,
        p_message => format('Empresa: %s. %s', (select e.legal_name from public.company e where e.id = v.company_id), coalesce(v.motivo, 'Sin motivo escrito.')),
        p_debounce_kind => 'venta_papel_parada-' || v.id, p_debounce_window => interval '20 hours', p_account_id => v.account_id, p_severity => 'aviso');
    exception when others then raise warning 'venta en papel parada y sin avisar: %', sqlerrm;
    end;
  end if;
end $$;
revoke all on function public.conta_venta_papel_marcar(uuid, text, text, integer, integer, boolean) from public, anon, authenticated;
grant execute on function public.conta_venta_papel_marcar(uuid, text, text, integer, integer, boolean) to service_role;

-- Se llama justo antes de escribir en ERP10: si después se corta, la vuelta siguiente sabe que puede estar allí, la busca y la compara.
create or replace function public.conta_venta_papel_alta(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.conta_venta_papel set alta_intentada_en = clock_timestamp() where id = p_id and estado = 'enviando';
  if not found then raise exception 'Esa venta no está reservada.' using errcode = '55000'; end if;
end $$;
revoke all on function public.conta_venta_papel_alta(uuid) from public, anon, authenticated;
grant execute on function public.conta_venta_papel_alta(uuid) to service_role;

-- Una guardada distinta en ERP10, ya mirada (o corregida allí) por una persona: queda como entrada y siguen las demás de esa empresa.
create or replace function public._conta_venta_papel_mirada(p_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_num int;
begin
  select numero_erp10 into v_num from public.conta_venta_papel where id = p_id and estado = 'parada' and numero_erp10 is not null for update;
  if v_num is null then return false; end if;
  perform public.conta_venta_papel_marcar(p_id, 'entrada', 'Mirada por una persona.', v_num);
  return true;
end $$;
revoke all on function public._conta_venta_papel_mirada(uuid) from public, anon, authenticated;
grant execute on function public._conta_venta_papel_mirada(uuid) to service_role;

-- Lo dado por bueno que lleva más de un día sin entrar: periodo ya presentado, conexión caída, salida apagada, o la primera que no vuelve. Un aviso al día por gestoría.
create or replace function public.conta_venta_papel_vigilar()
returns integer language plpgsql security definer set search_path = public as $$
declare r record; n int := 0;
begin
  for r in select v.account_id, count(*) cuantas, string_agg(distinct e.legal_name, ', ') empresas from public.conta_venta_papel v join public.company e on e.id = v.company_id
            where v.estado in ('lista', 'enviando', 'fallo') and v.cambiada_en < now() - interval '1 day' group by v.account_id loop
    perform public.encolar_alerta(p_kind => 'venta_papel_quieta', p_subject => 'Hay ventas en papel que no terminan de entrar en los libros',
      p_message => format('Llevan más de un día esperando: %s, de %s. Mira su conexión con ERP10, su salida y si el periodo ya está presentado.', r.cuantas, r.empresas),
      p_debounce_kind => 'venta_papel_quieta-' || r.account_id, p_debounce_window => interval '20 hours', p_account_id => r.account_id, p_severity => 'aviso');
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.conta_venta_papel_vigilar() from public, anon, authenticated;
grant execute on function public.conta_venta_papel_vigilar() to service_role;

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
    if exists (select 1 from cron.job where jobname = 'conta-venta-papel-vigilar') then perform cron.unschedule('conta-venta-papel-vigilar'); end if;
    perform cron.schedule('conta-venta-papel-vigilar', '37 7 * * *', $cron$select public.conta_venta_papel_vigilar()$cron$);
    perform cron.schedule('conta-venta-papel-despertar', '4-59/5 * * * *', $cron$select public.conta_venta_papel_despertar()$cron$);
  end if;
end $$;

-- La tabla nueva entra en el límite por apartados de cada usuario.
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
