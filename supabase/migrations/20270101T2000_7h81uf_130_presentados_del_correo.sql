-- supabase/migrations/20270101T2000_7h81uf_130_presentados_del_correo.sql
--
-- LOS 130 YA PRESENTADOS, DE TODOS LOS AUTÓNOMOS A LA VEZ. Sin los del 1T, 2T y 3T en Sumied, la casilla 05 del 4T no descuenta lo ya pagado y el 130 no sale.
-- Cegid no da por su conexión los modelos presentados. El despacho manda a cada cliente, cada trimestre, un correo «Resumen de declaraciones» con los
-- justificantes de Hacienda en PDF, y ese buzón ya está conectado a Sumied, con permiso de lectura: de ahí salen, tal cual se presentaron.
--
--   conta_presentado_correo          los correos que hay que mirar y cómo acabó cada uno [solo el servidor]
--   conta_presentado_justificante    cada justificante de un 130 que se ha encontrado, de quién es y qué se hizo con él [solo el servidor]
--   conta_presentados_correo_apuntar / _tomar / _cerrar    la cola
--   conta_presentados_correo_guardar     lo leído de un correo, a su sitio
--   _conta_presentado_aplicar            la única que escribe en conta_modelo_fraccionado
--   conta_presentados_correo_documento   el PDF del 130, con su modelo
--   conta_presentados_correo_buscar      busca los correos (se llama a mano)
--   _conta_presentados_correo_despertar  cada minuto, solo si queda alguno por mirar
--
-- Lo que no hace: no calcula nada, no cambia un 130 que alguien haya revisado o apuntado a mano, no cierra meses, no manda nada a nadie ni llama a Cegid ni a Hacienda.
-- Solo entran justificantes con su fecha y su CSV, de 2026 en adelante, cuyas cifras casan, y solo si el NIF de quien declara es de UN autónomo del despacho.
-- SOLO AÑADE: dos tablas y funciones nuevas. Nada en el camino del pedido. Se puede pasar dos veces.
-- Vuelta atrás: supabase/vuelta-atras/20270101T2000_7h81uf_130_presentados_del_correo.down.sql

create table if not exists public.conta_presentado_correo (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  buzon_id uuid not null references public.conta_crm_canal_buzon(id) on delete cascade,
  gmail_id text not null check (gmail_id ~ '^[0-9a-f]{8,32}$'),
  estado text not null default 'pendiente' check (estado in ('pendiente', 'hecho', 'sin_130', 'fallo')),
  intentos smallint not null default 0,
  siguiente_intento timestamptz not null default now(),
  motivo text,
  creado_en timestamptz not null default now(),
  cambiado_en timestamptz not null default now(),
  unique (buzon_id, gmail_id)
);
create index if not exists conta_presentado_correo_cola on public.conta_presentado_correo (siguiente_intento) where estado = 'pendiente';
comment on table public.conta_presentado_correo is
  'T130 · Correos del despacho con justificantes de Hacienda que hay que mirar para traer los 130 presentados. Solo guarda cuál es (el id de Gmail) y cómo acabó: ni el texto ni las direcciones.';
alter table public.conta_presentado_correo enable row level security;
revoke all on public.conta_presentado_correo from anon, authenticated;
grant all on public.conta_presentado_correo to service_role;

create table if not exists public.conta_presentado_justificante (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  correo_id uuid references public.conta_presentado_correo(id) on delete set null,
  csv text not null check (csv ~ '^[A-Z0-9]{16}$'),
  justificante text check (justificante is null or justificante ~ '^[0-9]{13}$'),
  nif text not null,
  ejercicio integer not null check (ejercicio between 2026 and 2100),
  trimestre smallint not null check (trimestre between 1 and 4),
  casillas jsonb not null,
  presentado_el date not null,
  hora time,
  company_id uuid references public.company(id) on delete set null,
  estado text not null default 'sin_empresa' check (estado in ('guardado', 'ya_estaba', 'hay_otro', 'hay_posterior', 'espera', 'sin_empresa')),
  creado_en timestamptz not null default now(),
  cambiado_en timestamptz not null default now(),
  unique (account_id, csv)
);
create index if not exists conta_presentado_justificante_empresa on public.conta_presentado_justificante (company_id, ejercicio, trimestre);
comment on table public.conta_presentado_justificante is
  'T130 · Cada justificante de Hacienda de un 130 encontrado en el correo del despacho: sus casillas tal cual, su CSV y qué se hizo. guardado: está en el 130 de la empresa; ya_estaba: era el mismo; hay_otro: en Sumied hay uno revisado, apuntado o deshecho por una persona, y no se toca; hay_posterior: se presentó otro después; espera: la empresa tiene ese trimestre abierto para traer o corregir algo; sin_empresa: su NIF no es de un solo autónomo del despacho.';
alter table public.conta_presentado_justificante enable row level security;
revoke all on public.conta_presentado_justificante from anon, authenticated;
grant all on public.conta_presentado_justificante to service_role;

-- ── La cola ──────────────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.conta_presentados_correo_apuntar(p_buzon uuid, p_ids text[])
returns integer language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_n integer;
begin
  select account_id into v_cuenta from public.conta_crm_canal_buzon where id = p_buzon and compartido and estado = 'conectada';
  if v_cuenta is null then raise exception 'Ese correo no es uno compartido y conectado del despacho.' using errcode = 'P0002'; end if;
  insert into public.conta_presentado_correo (account_id, buzon_id, gmail_id)
  select v_cuenta, p_buzon, x from (select distinct unnest(p_ids) x) y where x is not null
  on conflict (buzon_id, gmail_id) do update set estado = 'pendiente', intentos = 0, siguiente_intento = now(), motivo = null, cambiado_en = now() where conta_presentado_correo.estado = 'fallo';
  get diagnostics v_n = row_count;
  return v_n;
end $$;
comment on function public.conta_presentados_correo_apuntar(uuid, text[]) is 'T130 · Apunta correos de un buzón compartido para mirar si traen un 130 presentado. Los que ya estaban no se repiten; los que fallaron se vuelven a mirar. Solo el servidor.';

create or replace function public.conta_presentados_correo_tomar()
returns table (correo_id uuid, account_id uuid, buzon_id uuid, gmail_id text) language plpgsql security definer set search_path = public as $$
begin
  -- Cinco veces sin acabar: se aparta y se ve, no se repite para siempre.
  update public.conta_presentado_correo c set estado = 'fallo', motivo = coalesce(c.motivo, 'No se ha podido acabar de leer en cinco intentos.'), cambiado_en = now()
   where c.estado = 'pendiente' and c.intentos >= 5 and c.siguiente_intento <= now();
  return query
  update public.conta_presentado_correo c set intentos = c.intentos + 1, siguiente_intento = now() + interval '5 minutes', cambiado_en = now()
   where c.id = (select q.id from public.conta_presentado_correo q where q.estado = 'pendiente' and q.siguiente_intento <= now()
                  and exists (select 1 from public.conta_crm_canal_buzon b where b.id = q.buzon_id and b.compartido and b.estado = 'conectada') order by q.intentos, q.creado_en, q.id limit 1 for update skip locked)
  returning c.id, c.account_id, c.buzon_id, c.gmail_id;
end $$;
comment on function public.conta_presentados_correo_tomar() is 'T130 · Coge un correo por mirar y lo aparta 5 minutos. Solo el servidor.';

create or replace function public.conta_presentados_correo_cerrar(p_correo uuid, p_estado text, p_motivo text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  -- Google no ha contestado: no es culpa del correo y no le gasta un intento.
  if p_estado = 'devuelto' then
    update public.conta_presentado_correo set intentos = greatest(intentos - 1, 0), siguiente_intento = now() + interval '10 minutes', motivo = left(p_motivo, 300), cambiado_en = now() where id = p_correo and estado = 'pendiente';
    return;
  end if;
  if p_estado is null or p_estado not in ('hecho', 'sin_130', 'pendiente') then raise exception 'Estado no válido: %.', p_estado using errcode = '22023'; end if;
  update public.conta_presentado_correo set estado = p_estado, motivo = left(p_motivo, 300), cambiado_en = now(),
         siguiente_intento = case when p_estado = 'pendiente' then now() + make_interval(mins => 5 * greatest(intentos, 1)) else siguiente_intento end
   where id = p_correo and estado = 'pendiente';
end $$;
comment on function public.conta_presentados_correo_cerrar(uuid, text, text) is 'T130 · Cómo acabó un correo: hecho, sin_130, pendiente si hay que volver a intentarlo, o devuelto si no se ha podido ni leer. Solo el servidor.';

-- ── Lo leído, a su sitio ─────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public._conta_presentado_aplicar(p_id uuid)
returns text language plpgsql security definer set search_path = public as $$
declare
  j public.conta_presentado_justificante; m public.conta_modelo_fraccionado; o public.conta_presentado_justificante;
  v_empresas uuid[]; v_company uuid; v_cuenta uuid; v_estado text;
begin
  select * into j from public.conta_presentado_justificante where id = p_id for update;
  if j.id is null then raise exception 'Ese justificante no está.' using errcode = 'P0002'; end if;
  select array_agg(distinct c.id) into v_empresas
    from public.conta_despacho_empresa d join public.company c on c.id = d.company_id
   where d.account_id = j.account_id and c.entity_kind = 'self_employed' and upper(regexp_replace(coalesce(c.tax_id, ''), '[^A-Za-z0-9]', '', 'g')) = j.nif;
  if coalesce(cardinality(v_empresas), 0) <> 1 then
    update public.conta_presentado_justificante set estado = 'sin_empresa', company_id = null, cambiado_en = now() where id = j.id;
    return 'sin_empresa';
  end if;
  v_company := v_empresas[1];
  -- Dos correos de la misma empresa a la vez: uno detrás de otro.
  select account_id into v_cuenta from public.company where id = v_company for no key update;
  select * into m from public.conta_modelo_fraccionado where company_id = v_company and modelo = '130' and ejercicio = j.ejercicio and trimestre = j.trimestre for update;

  if m.estado = 'presentado' and m.csv = j.csv then
    v_estado := case when j.estado = 'guardado' then 'guardado' else 'ya_estaba' end;
  elsif m.estado = 'revisado' then
    v_estado := 'hay_otro';
  elsif m.estado = 'presentado' then
    -- Solo se cambia lo que trajo esta misma función y sigue igual, y solo por uno presentado después (una complementaria).
    select * into o from public.conta_presentado_justificante x where x.account_id = j.account_id and x.csv = m.csv and x.company_id = v_company and x.estado = 'guardado'
       and m.origen = 'erp10' and m.presentado_por_nombre = 'Justificante de Hacienda' and x.casillas = m.casillas;
    v_estado := case when o.id is null then 'hay_otro'
                     when (j.presentado_el, coalesce(j.hora, time '00:00')) > (o.presentado_el, coalesce(o.hora, time '00:00')) then 'guardado' else 'hay_posterior' end;
  elsif m.antes ->> 'csv' is not null then
    -- Una persona deshizo el que había: no se le vuelve a poner.
    v_estado := 'hay_otro';
  elsif exists (select 1 from public.vat_reopening r where r.company_id = v_company and r.fiscal_year = j.ejercicio and r.period = j.trimestre || 'T' and r.closed_at is null)
     or exists (select 1 from public.conta_erp10_traida_libros_permiso p where p.company_id = v_company and p.hasta > now() and p.ejercicio = j.ejercicio and p.trimestre <= j.trimestre) then
    -- Alguien abrió ese trimestre para traer o corregir algo: con el 130 presentado ya no entraría. Se guarda cuando se cierre.
    v_estado := 'espera';
  else
    v_estado := 'guardado';
  end if;

  if v_estado = 'guardado' and m.csv is distinct from j.csv then
    -- presentado_en es cuándo se apunta en Sumied, no cuándo se presentó: con él se decide si un gasto entró antes o después.
    insert into public.conta_modelo_fraccionado as f (account_id, company_id, modelo, ejercicio, trimestre, estado, origen, casillas, presentado_el, justificante, csv, presentado_en, presentado_por_nombre, cambiado_en)
    values (v_cuenta, v_company, '130', j.ejercicio, j.trimestre, 'presentado', 'erp10', j.casillas, j.presentado_el, j.justificante, j.csv, now(), 'Justificante de Hacienda', now())
    on conflict (company_id, modelo, ejercicio, trimestre) do update
       set estado = 'presentado', origen = 'erp10', casillas = excluded.casillas, presentado_el = excluded.presentado_el, justificante = excluded.justificante, csv = excluded.csv,
           presentado_en = case when f.estado = 'presentado' then f.presentado_en else excluded.presentado_en end, presentado_por_nombre = excluded.presentado_por_nombre,
           documento_ruta = null, documento_nombre = null, documento_sha256 = null, documento_bytes = null, documento_subido_en = null, documento_subido_por_nombre = null, cambiado_en = now()
     -- Si entre medias lo ha revisado o apuntado una persona, es suyo.
     where f.estado = 'borrador' or (f.estado = 'presentado' and f.csv = o.csv and f.presentado_por_nombre = 'Justificante de Hacienda');
    if not found then v_estado := 'hay_otro'; end if;
    if v_estado = 'guardado' and o.id is not null then update public.conta_presentado_justificante set estado = 'hay_posterior', cambiado_en = now() where id = o.id; end if;
  end if;
  update public.conta_presentado_justificante set estado = v_estado, company_id = v_company, cambiado_en = now() where id = j.id;
  return v_estado;
end $$;
comment on function public._conta_presentado_aplicar(uuid) is
  'T130 · Lleva un justificante a su 130: solo si su NIF es de un único autónomo del despacho, y sin tocar uno revisado o apuntado por una persona. Si hay dos del mismo trimestre, queda el último presentado. No cierra meses. Devuelve qué hizo.';

create or replace function public.conta_presentados_correo_guardar(p_correo uuid, p_docs jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare q public.conta_presentado_correo; x jsonb; v_id uuid; v_estado text; v_mal text; v_res jsonb := '[]'::jsonb; j public.conta_presentado_justificante; m public.conta_modelo_fraccionado;
begin
  select * into q from public.conta_presentado_correo where id = p_correo;
  if q.id is null then raise exception 'Ese correo no está en la cola.' using errcode = 'P0002'; end if;
  if p_docs is null or jsonb_typeof(p_docs) <> 'array' then raise exception 'Faltan los justificantes leídos.' using errcode = '22023'; end if;
  for x in select value from jsonb_array_elements(p_docs) order by value ->> 'csv' loop
    if (x ->> 'ejercicio')::integer < 2026 then continue; end if;  -- lo anterior a 2026 no se toca
    v_mal := case when coalesce(x ->> 'csv', '') !~ '^[A-Z0-9]{16}$' then 'sin CSV'
                  when coalesce(x ->> 'nif', '') !~ '^[A-Z0-9]{9}$' then 'sin el NIF de quien declara'
                  when nullif(x ->> 'presentado_el', '') is null then 'sin fecha de presentación'
                  when (x ->> 'presentado_el')::date < (make_date((x ->> 'ejercicio')::integer, (x ->> 'trimestre')::integer * 3, 1) + interval '1 month')::date then 'presentado antes de acabar el trimestre'
                  else public._conta_modelo_casillas_mal(x -> 'casillas', '130') end;
    if v_mal is null and (x #>> '{casillas,03}')::numeric <> (x #>> '{casillas,01}')::numeric - (x #>> '{casillas,02}')::numeric then v_mal := 'La casilla 03 no es 01 − 02.'; end if;
    if v_mal is null and (x #>> '{casillas,11}')::numeric <> (x #>> '{casillas,09}')::numeric - (x #>> '{casillas,10}')::numeric then v_mal := 'La casilla 11 no es 09 − 10.'; end if;
    if v_mal is null and (x #>> '{casillas,12}')::numeric <> greatest((x #>> '{casillas,07}')::numeric + (x #>> '{casillas,11}')::numeric, 0) then v_mal := 'La casilla 12 no es 07 + 11.'; end if;
    if v_mal is null and (x #>> '{casillas,14}')::numeric <> (x #>> '{casillas,12}')::numeric - (x #>> '{casillas,13}')::numeric then v_mal := 'La casilla 14 no es 12 − 13.'; end if;
    if v_mal is not null then
      v_res := v_res || jsonb_build_object('csv', x ->> 'csv', 'estado', 'mal', 'motivo', v_mal);
      continue;
    end if;
    insert into public.conta_presentado_justificante (account_id, correo_id, csv, justificante, nif, ejercicio, trimestre, casillas, presentado_el, hora)
    values (q.account_id, q.id, x ->> 'csv', case when x ->> 'justificante' ~ '^[0-9]{13}$' then x ->> 'justificante' end, x ->> 'nif', (x ->> 'ejercicio')::integer, (x ->> 'trimestre')::smallint,
            x -> 'casillas', (x ->> 'presentado_el')::date, nullif(x ->> 'hora', '')::time)
    on conflict (account_id, csv) do update set cambiado_en = now()
    returning id into v_id;
    v_estado := public._conta_presentado_aplicar(v_id);
    select * into j from public.conta_presentado_justificante where id = v_id;
    select * into m from public.conta_modelo_fraccionado where company_id = j.company_id and modelo = '130' and ejercicio = j.ejercicio and trimestre = j.trimestre;
    v_res := v_res || jsonb_build_object('csv', j.csv, 'estado', v_estado, 'id', j.id, 'ejercicio', j.ejercicio, 'trimestre', j.trimestre, 'cuenta', m.account_id, 'empresa', j.company_id,
                                         'falta_pdf', v_estado in ('guardado', 'ya_estaba') and m.csv = j.csv and m.documento_ruta is null);
  end loop;
  return v_res;
end $$;
comment on function public.conta_presentados_correo_guardar(uuid, jsonb) is
  'T130 · Los justificantes del 130 leídos de un correo: comprueba cada uno (CSV, NIF, fecha y cifras), lo apunta y lo lleva a su 130. Devuelve qué pasó con cada uno y si le falta el PDF. Solo el servidor.';

create or replace function public.conta_presentados_correo_documento(p_id uuid, p_ruta text, p_sha256 text, p_bytes integer)
returns void language plpgsql security definer set search_path = public, storage as $$
declare j public.conta_presentado_justificante; m public.conta_modelo_fraccionado; v_bytes bigint;
begin
  select * into j from public.conta_presentado_justificante where id = p_id;
  select * into m from public.conta_modelo_fraccionado where company_id = j.company_id and modelo = '130' and ejercicio = j.ejercicio and trimestre = j.trimestre and estado = 'presentado' and csv = j.csv for update;
  if m.id is null then raise exception 'Ese justificante no es el del 130 guardado.' using errcode = 'P0002'; end if;
  if m.documento_ruta is not null then return; end if;
  if p_sha256 is null or p_sha256 !~ '^[0-9a-f]{64}$' or p_ruta is distinct from format('%s/modelos/%s/130-%s-%s-%s.pdf', m.account_id, m.company_id, m.ejercicio, m.trimestre, p_sha256) then
    raise exception 'La ruta del PDF no es la de este 130.' using errcode = '22023';
  end if;
  select (o.metadata ->> 'size')::bigint into v_bytes from storage.objects o where o.bucket_id = 'conta-documentos' and o.name = p_ruta;
  if not found then raise exception 'El PDF no está subido: no se enlaza.' using errcode = 'P0002'; end if;
  if v_bytes is not null and v_bytes <> p_bytes then raise exception 'El PDF subido tiene % bytes y se dijeron %.', v_bytes, p_bytes using errcode = '22023'; end if;
  update public.conta_modelo_fraccionado set documento_ruta = p_ruta, documento_nombre = format('130_%s_%sT.pdf', j.ejercicio, j.trimestre), documento_sha256 = p_sha256, documento_bytes = p_bytes,
         documento_subido_en = now(), documento_subido_por_nombre = 'Justificante de Hacienda', cambiado_en = now() where id = m.id;
end $$;
comment on function public.conta_presentados_correo_documento(uuid, text, text, integer) is 'T130 · Enlaza el PDF del justificante con su 130 presentado, si no tiene ya uno. Solo el servidor.';

-- ── Buscar y despertar ───────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.conta_presentados_correo_buscar(p_buzon uuid, p_desde date)
returns void language plpgsql security definer set search_path = public as $$
declare v_secreto text;
begin
  if p_desde is null or p_desde < date '2026-04-01' then raise exception 'Desde el 1 de abril de 2026: lo de antes no se trae.' using errcode = '22023'; end if;
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'cron_secret';
  if v_secreto is null then raise exception 'Falta cron_secret en el Vault.' using errcode = '55000'; end if;
  perform net.http_post(url := public._project_url() || '/functions/v1/conta-presentados-correo', headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secreto),
                        body := jsonb_build_object('accion', 'buscar', 'buzon', p_buzon, 'desde', p_desde), timeout_milliseconds := 120000);
end $$;
comment on function public.conta_presentados_correo_buscar(uuid, date) is 'T130 · Busca en un buzón del despacho los correos con justificantes desde una fecha y los apunta para mirarlos. Solo el servidor.';

create or replace function public._conta_presentados_correo_despertar()
returns void language plpgsql security definer set search_path = public as $$
declare v_secreto text; v_n integer; v record; v_estado text;
begin
  -- Lo que espera (un permiso abierto, un cliente que aún no estaba) se vuelve a mirar cada 6 horas, aquí mismo.
  for v in select id from public.conta_presentado_justificante where estado in ('espera', 'sin_empresa') and cambiado_en < now() - interval '6 hours' order by cambiado_en limit 50 loop
    -- Uno que falle (se está mandando, otro lo tiene cogido) no para a los demás: se vuelve a mirar en 6 horas.
    begin
      v_estado := public._conta_presentado_aplicar(v.id);
      -- Ha entrado después de mirar su correo: se vuelve a abrir para guardar su PDF.
      if v_estado in ('guardado', 'ya_estaba') then
        update public.conta_presentado_correo c set estado = 'pendiente', intentos = 0, siguiente_intento = now(), cambiado_en = now()
          from public.conta_presentado_justificante j where j.id = v.id and c.id = j.correo_id and c.estado <> 'pendiente';
      end if;
    exception when others then
      raise warning 'T130: un justificante en espera no ha podido entrar (%).', sqlstate;
      update public.conta_presentado_justificante set cambiado_en = now() where id = v.id;
    end;
  end loop;
  select count(*) into v_n from (select 1 from public.conta_presentado_correo q where q.estado = 'pendiente' and q.siguiente_intento <= now()
     and exists (select 1 from public.conta_crm_canal_buzon b where b.id = q.buzon_id and b.compartido and b.estado = 'conectada') limit 4) x;
  if v_n = 0 then return; end if;
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'cron_secret';
  if v_secreto is null then raise exception 'Falta cron_secret en el Vault: no se puede despertar a conta-presentados-correo.' using errcode = '55000'; end if;
  for i in 1..v_n loop
    perform net.http_post(url := public._project_url() || '/functions/v1/conta-presentados-correo', headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secreto),
                          body := jsonb_build_object('accion', 'repasar', 'turno', i), timeout_milliseconds := 60000);
  end loop;
end $$;
comment on function public._conta_presentados_correo_despertar() is 'T130 · Cada minuto: si queda algún correo por mirar, llama a conta-presentados-correo (hasta 4 a la vez). Sin nada pendiente no hace nada.';

revoke all on function public.conta_presentados_correo_apuntar(uuid, text[]) from public, anon, authenticated;
revoke all on function public.conta_presentados_correo_tomar() from public, anon, authenticated;
revoke all on function public.conta_presentados_correo_cerrar(uuid, text, text) from public, anon, authenticated;
revoke all on function public._conta_presentado_aplicar(uuid) from public, anon, authenticated;
revoke all on function public.conta_presentados_correo_guardar(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.conta_presentados_correo_documento(uuid, text, text, integer) from public, anon, authenticated;
revoke all on function public.conta_presentados_correo_buscar(uuid, date) from public, anon, authenticated;
revoke all on function public._conta_presentados_correo_despertar() from public, anon, authenticated;
grant execute on function public.conta_presentados_correo_apuntar(uuid, text[]) to service_role;
grant execute on function public.conta_presentados_correo_tomar() to service_role;
grant execute on function public.conta_presentados_correo_cerrar(uuid, text, text) to service_role;
grant execute on function public.conta_presentados_correo_guardar(uuid, jsonb) to service_role;
grant execute on function public.conta_presentados_correo_documento(uuid, text, text, integer) to service_role;
grant execute on function public.conta_presentados_correo_buscar(uuid, date) to service_role;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from vault.secrets where name = 'cron_secret') then
      if exists (select 1 from cron.job where jobname = 'conta-presentados-correo') then perform cron.unschedule('conta-presentados-correo'); end if;
      perform cron.schedule('conta-presentados-correo', '* * * * *', $cron$select public._conta_presentados_correo_despertar()$cron$);
    end if;
  end if;
end $$;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'conta_lectura') then grant select on table public.conta_presentado_correo, public.conta_presentado_justificante to conta_lectura; end if;
end $$;
