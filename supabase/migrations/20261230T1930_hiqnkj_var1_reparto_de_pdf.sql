-- supabase/migrations/20261230T1930_hiqnkj_var1_reparto_de_pdf.sql
-- cambia: public.conta_drive_fichero, public._conta_drive_gasto(uuid), public.conta_drive_carpetas(uuid) · prueba: supabase/staging/sql/20261230_hiqnkj_var1_reparto_de_pdf_prueba.sql
--
-- VAR1 (Julio, 30/12: «en el resto de clientes veo facturas sin procesar, y eso me preocupa») · LOS PDF DE DRIVE QUE TRAEN VARIAS FACTURAS.
-- Sumied leía una y perdía las demás sin decirlo. Ahora, cuántas trae cada PDF y en qué páginas está cada una se pregunta una vez y se guarda aquí:
--   1. conta_drive_reparto: lo que se sabe de cada PDF. una · propuesto (varias, y aún no se ha separado) · varias (separado: cada factura es un papel, «id#n», con
--      su propia fila en conta_drive_fichero) · duda (trae varias y no se sabe por dónde separarlas) · a_mano (no se sabe cuál es la que ya se leyó).
--   2. _conta_drive_reparto_guardar: guarda lo contestado. Lo que ya se sabía no cambia: un PDF no se separa hoy de una manera y mañana de otra.
--   3. _conta_drive_reparto_activar: lo propuesto empieza a valer. Si el PDF ya se había leído entero, la fila de esa lectura pasa a ser la de su factura, con su
--      estado, su llegada y su venta: no se vuelve a leer. Si no se sabe cuál es, no se toca nada y queda «a_mano».
--   4. _conta_drive_repartos_por_mirar: los PDF ya leídos de los que aún no se sabe cuántas traen.
-- CAMBIA: el estado «varias» en conta_drive_fichero; _conta_drive_gasto cuenta también lo que cuesta preguntar; conta_drive_carpetas cuenta ficheros y no sus trozos.
-- Al aplicarse no cambia ninguna fila ni crea ninguna factura. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261230T1930_hiqnkj_var1_reparto_de_pdf.down.sql
set local lock_timeout = '4s';

create table if not exists public.conta_drive_reparto (
  id uuid primary key default gen_random_uuid(),
  carpeta_id uuid not null references public.conta_drive_carpeta(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  drive_id text not null,
  md5 text not null default '',
  nombre text,
  ruta text,
  creado_en_drive timestamptz,
  paginas integer not null check (paginas > 0),
  estado text not null check (estado in ('una', 'propuesto', 'varias', 'duda', 'a_mano')),
  partes jsonb,
  motivo text,
  uso jsonb not null default '[]'::jsonb,
  creado_en timestamptz not null default now(),
  cambiado_en timestamptz not null default now(),
  unique (carpeta_id, drive_id, md5),
  check (case when estado in ('propuesto', 'varias', 'a_mano') then coalesce(jsonb_typeof(partes) = 'array' and jsonb_array_length(partes) >= 2, false) else partes is null end)
);
comment on table public.conta_drive_reparto is
  'VAR1 · Cuántas facturas trae cada PDF de Drive y en qué páginas está cada una. Se pregunta una vez. una, propuesto, varias, duda o a_mano.';
create index if not exists conta_drive_reparto_md5 on public.conta_drive_reparto (account_id, md5);
create index if not exists conta_drive_reparto_empresa on public.conta_drive_reparto (company_id);
alter table public.conta_drive_reparto enable row level security;
revoke all on table public.conta_drive_reparto from public, anon, authenticated;
grant select, insert, update, delete on table public.conta_drive_reparto to service_role;

alter table public.conta_drive_fichero drop constraint if exists conta_drive_fichero_estado_check;
alter table public.conta_drive_fichero add constraint conta_drive_fichero_estado_check
  check (estado in ('factura', 'repetida', 'repetido', 'fuera', 'no_es_factura', 'error', 'antiguo', 'no_se_lee', 'varias'));

-- ── Guardar lo contestado ───────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public._conta_drive_reparto_guardar(p_carpeta uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v public.conta_drive_reparto; v_estado text := p->>'estado'; v_uso jsonb;
begin
  if v_estado is null or v_estado not in ('una', 'propuesto', 'duda') then raise exception 'Eso no se puede guardar de un PDF: «%».', v_estado using errcode = '22023'; end if;
  v_uso := case when jsonb_typeof(p->'uso') = 'object' then jsonb_build_array((p->'uso') || jsonb_build_object('en', now())) else '[]'::jsonb end;
  insert into public.conta_drive_reparto as r (carpeta_id, account_id, company_id, drive_id, md5, nombre, ruta, creado_en_drive, paginas, estado, partes, motivo, uso)
  select c.id, c.account_id, c.company_id, p->>'drive_id', coalesce(p->>'md5', ''), p->>'nombre', left(p->>'ruta', 500), nullif(p->>'creado', '')::timestamptz,
         (p->>'paginas')::int, v_estado, case when v_estado = 'propuesto' then p->'partes' end, left(p->>'motivo', 500), v_uso
    from public.conta_drive_carpeta c where c.id = p_carpeta
  on conflict (carpeta_id, drive_id, md5) do update
     -- Lo que ya se sabía manda; solo una duda se resuelve. Lo gastado se suma siempre.
     set estado = case when r.estado = 'duda' then excluded.estado else r.estado end,
         partes = case when r.estado = 'duda' then excluded.partes else r.partes end,
         motivo = case when r.estado = 'duda' then excluded.motivo else r.motivo end,
         uso = r.uso || excluded.uso, cambiado_en = now()
  returning * into v;
  if v.id is null then raise exception 'Esa carpeta no está.' using errcode = 'P0002'; end if;
  -- Una duda es un fallo de este documento: a la tercera no se pregunta más y se avisa (DRV3). Lo que ya se leyó entero no se toca.
  if v.estado = 'duda' then
    insert into public.conta_drive_fichero (carpeta_id, account_id, company_id, drive_id, md5, nombre, ruta, creado_en_drive, estado, texto, intentos_documento)
    values (v.carpeta_id, v.account_id, v.company_id, v.drive_id, v.md5, v.nombre, v.ruta, v.creado_en_drive, 'error',
            left('Trae varias facturas y no se han podido separar' || coalesce(': ' || nullif(v.motivo, ''), '') || '. No se ha leído ninguna.', 1000), 1)
    on conflict (carpeta_id, drive_id, md5) do update
       set texto = excluded.texto, intentos = conta_drive_fichero.intentos + 1, intentos_documento = conta_drive_fichero.intentos_documento + 1, visto_at = now()
     where conta_drive_fichero.estado = 'error';
  end if;
  return jsonb_build_object('id', v.id, 'drive_id', v.drive_id, 'md5', v.md5, 'paginas', v.paginas, 'estado', v.estado, 'partes', v.partes);
end $$;
revoke all on function public._conta_drive_reparto_guardar(uuid, jsonb) from public, anon, authenticated;
grant execute on function public._conta_drive_reparto_guardar(uuid, jsonb) to service_role;

-- ── Qué factura del PDF es la que ya se leyó ────────────────────────────────────────────────────────────────────────────
-- Solo mira. pieza: cuál es (null, ninguna). motivo: por qué no se puede separar sin que lo mire una persona (null, se puede).
create or replace function public._conta_drive_reparto_leida(p_id uuid)
returns table (pieza integer, motivo text) language plpgsql stable security definer set search_path = public as $$
declare r public.conta_drive_reparto; f public.conta_drive_fichero; i public.document_inbox; s public.supplier_invoice;
        v_num text; v_tot numeric[]; v_fecha text; v_hay boolean; v_n integer[]; v_l jsonb;
begin
  select * into r from public.conta_drive_reparto where id = p_id;
  select * into f from public.conta_drive_fichero x where x.carpeta_id = r.carpeta_id and x.drive_id = r.drive_id and x.md5 = r.md5;
  if f.id is null or f.estado in ('error', 'varias') then return query select null::int, null::text; return; end if;
  select * into i from public.document_inbox x where x.id = f.inbox_id;
  select * into s from public.supplier_invoice x where x.id = coalesce(i.supplier_invoice_id, i.duplicate_of_invoice_id);
  select x.validation->'factura'->'factura' into v_l from public.goods_receipt_ai_session x where x.id = i.ai_session_id;
  v_num := public.conta_clave_numero(coalesce(s.invoice_number, v_l->>'numero'));
  v_fecha := coalesce(s.invoice_date::text, v_l->>'fecha');
  -- El total del papel puede llevar o no la retención descontada: vale cualquiera de los dos.
  v_tot := array_remove(array[s.grand_total, s.grand_total + s.withholding_amount, s.grand_total - s.withholding_amount, case when s.id is null and jsonb_typeof(v_l->'total') = 'number' then (v_l->>'total')::numeric end], null);
  -- ¿Hay algo hecho con esa lectura? Entonces hay que saber cuál es, o se apuntaría dos veces.
  v_hay := s.id is not null or f.estado in ('factura', 'repetida', 'repetido') or f.texto ~ '^Su (gasto|venta) ya está en los libros'
        or exists (select 1 from public.conta_venta_papel v where v.fichero_id = f.id);
  with p as (select n::int n, x from jsonb_array_elements(r.partes) with ordinality q(x, n)),
  t as (select p.n, public.conta_clave_numero(p.x->>'numero') = v_num as num, p.x->>'fecha' = v_fecha as fecha, jsonb_typeof(p.x->'total') = 'number' as con_total,
               exists (select 1 from unnest(v_tot) y where abs(abs(y) - abs((p.x->>'total')::numeric)) <= 0.02) as total from p)
  select case when count(*) filter (where num) = 1 then array_agg(n) filter (where num)
              when count(*) filter (where num and total) = 1 then array_agg(n) filter (where num and total)
              when count(*) filter (where num) = 0 and count(*) filter (where fecha and total) = 1 then array_agg(n) filter (where fecha and total) end into v_n from t;
  if v_n is null then
    return query select null::int, case when v_hay then format('Trae %s facturas y no se sabe cuál es la que ya se leyó%s.', jsonb_array_length(r.partes), coalesce(' (la ' || coalesce(s.invoice_number, v_l->>'numero') || ')', '')) end;
    return;
  end if;
  -- El mismo número con otro total: la lectura entera pudo mezclar varias.
  if s.id is not null and jsonb_typeof(r.partes->(v_n[1] - 1)->'total') = 'number' and cardinality(v_tot) > 0
     and not exists (select 1 from unnest(v_tot) y where abs(abs(y) - abs((r.partes->(v_n[1] - 1)->>'total')::numeric)) <= 0.02) then
    return query select v_n[1], format('La %s está apuntada con %s y en el PDF pone %s.', s.invoice_number, s.grand_total, r.partes->(v_n[1] - 1)->>'total');
    return;
  end if;
  return query select v_n[1], null::text;
end $$;
revoke all on function public._conta_drive_reparto_leida(uuid) from public, anon, authenticated;
grant execute on function public._conta_drive_reparto_leida(uuid) to service_role;

-- ── Empezar a separar ───────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public._conta_drive_reparto_activar(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r public.conta_drive_reparto; f public.conta_drive_fichero; l record; v_n integer; v_pag integer[]; v_texto text;
begin
  select * into r from public.conta_drive_reparto where id = p_id for update;
  if r.id is null then raise exception 'Ese PDF no está.' using errcode = 'P0002'; end if;
  if r.estado = 'varias' then return jsonb_build_object('estado', 'varias', 'texto', 'Ya estaba separado.'); end if;
  if r.estado not in ('propuesto', 'a_mano') then raise exception 'Ese PDF no trae varias facturas que se puedan separar.' using errcode = '22023'; end if;
  v_n := jsonb_array_length(r.partes);
  select * into f from public.conta_drive_fichero x where x.carpeta_id = r.carpeta_id and x.drive_id = r.drive_id and x.md5 = r.md5 for update;
  if exists (select 1 from public.conta_drive_lote x where x.inbox_id = f.inbox_id or (x.carpeta_id = r.carpeta_id and x.fichero->>'driveId' = r.drive_id)) then
    return jsonb_build_object('estado', 'leyendo', 'texto', 'Se está leyendo entero: cuando acabe.');
  end if;
  select * into l from public._conta_drive_reparto_leida(r.id);
  if l.motivo is not null then
    update public.conta_drive_reparto set estado = 'a_mano', motivo = l.motivo, cambiado_en = now() where id = r.id;
    return jsonb_build_object('estado', 'a_mano', 'texto', l.motivo);
  end if;
  v_texto := format('Trae %s facturas: cada una entra como un papel.', v_n);
  if l.pieza is not null then
    -- La fila de aquella lectura pasa a ser la de su factura, con todo lo suyo. Su documento sigue siendo el PDF entero.
    select array_agg(x::int order by x::int) into v_pag from jsonb_array_elements_text(r.partes->(l.pieza - 1)->'paginas') x;
    update public.conta_drive_fichero set drive_id = r.drive_id || '#' || l.pieza, md5 = r.md5 || '#' || l.pieza,
           nombre = format('%s (factura %s de %s, %s).pdf', regexp_replace(coalesce(r.nombre, 'documento'), '\.pdf$', '', 'i'), l.pieza, v_n,
                           case when cardinality(v_pag) = 1 then 'página ' || v_pag[1] else 'páginas ' || array_to_string(v_pag, ', ') end)
     where id = f.id;
  elsif f.inbox_id is not null then
    -- De aquella lectura no salió nada: su llegada se cierra, para que nadie lea el PDF entero desde Documentos.
    update public.document_inbox set status = 'descartado', reason = v_texto, updated_at = now()
     where id = f.inbox_id and supplier_invoice_id is null and duplicate_of_invoice_id is null and email_id = 'drive:' || r.drive_id and status in ('recibido', 'error', 'no_es_factura');
  end if;
  insert into public.conta_drive_fichero (carpeta_id, account_id, company_id, drive_id, md5, nombre, ruta, creado_en_drive, estado, texto)
  values (r.carpeta_id, r.account_id, r.company_id, r.drive_id, r.md5, r.nombre, r.ruta, r.creado_en_drive, 'varias', v_texto)
  on conflict (carpeta_id, drive_id, md5) do update set estado = 'varias', texto = excluded.texto, inbox_id = null, visto_at = now();
  update public.conta_drive_reparto set estado = 'varias', motivo = null, cambiado_en = now() where id = r.id;
  return jsonb_build_object('estado', 'varias', 'texto', v_texto, 'leida', l.pieza);
end $$;
revoke all on function public._conta_drive_reparto_activar(uuid) from public, anon, authenticated;
grant execute on function public._conta_drive_reparto_activar(uuid) to service_role;

-- ── Los ya leídos de los que no se sabe cuántas traen ───────────────────────────────────────────────────────────────────
create or replace function public._conta_drive_repartos_por_mirar(p_limite integer default 40)
returns table (carpeta_id uuid, account_id uuid, drive_id text, md5 text, nombre text, ruta text, creado timestamptz, file_path text)
language sql stable security definer set search_path = public as $$
  select f.carpeta_id, f.account_id, f.drive_id, f.md5, f.nombre, f.ruta, f.creado_en_drive, i.file_path
    from public.conta_drive_fichero f
    join public.conta_drive_carpeta c on c.id = f.carpeta_id and c.activa
    join public.document_inbox i on i.id = f.inbox_id and i.account_id = f.account_id
   where f.estado in ('factura', 'repetida', 'repetido', 'fuera', 'no_es_factura') and strpos(f.drive_id, '#') = 0 and i.file_path is not null and i.file_bucket = 'receipt-uploads'
     and (i.mime_type = 'application/pdf' or i.file_path ilike '%.pdf')
     and not exists (select 1 from public.conta_drive_reparto r where r.carpeta_id = f.carpeta_id and r.drive_id = f.drive_id and r.md5 = f.md5)
   order by f.visto_at desc, f.id
   limit greatest(1, least(coalesce(p_limite, 40), 200))
$$;
revoke all on function public._conta_drive_repartos_por_mirar(integer) from public, anon, authenticated;
grant execute on function public._conta_drive_repartos_por_mirar(integer) to service_role;

-- ── Lo que cambia ───────────────────────────────────────────────────────────────────────────────────────────────────────
-- El gasto del mes, como en DRV3, más lo que cuesta preguntar cuántas facturas trae cada PDF.
select public._respaldar_funcion('public._conta_drive_gasto(uuid)', '20261230T1930_hiqnkj_var1_reparto_de_pdf');
create or replace function public._conta_drive_gasto(p_account uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with ses as materialized (
    select g.id, g.ai_model, g.raw_response r, g.validation v
      from public.goods_receipt_ai_session g
     where g.account_id = p_account and g.created_at >= date_trunc('month', now() at time zone 'Europe/Madrid') at time zone 'Europe/Madrid'
       and split_part(g.input_files->0->>'path', '/', 2) = 'drive'
       and split_part(g.input_files->0->>'path', '/', 3) in (select k.id::text from public.conta_drive_carpeta k where k.account_id = p_account and k.automatica)),
  uso as (
    select l->>'modelo' m, l->'usage' u from ses, lateral jsonb_array_elements(case when jsonb_typeof(r->'lecturas'->'llamadas') = 'array' then r->'lecturas'->'llamadas' else '[]'::jsonb end) l
    union all select ai_model, r->'usage' from ses where jsonb_typeof(r->'lecturas'->'llamadas') is distinct from 'array'
    union all select ai_model, r->'e10_primera'->'usage' from ses where jsonb_typeof(r->'lecturas'->'llamadas') is distinct from 'array'
    union all select ai_model, v->'fallo'->'usage' from ses
    union all select q->>'modelo', q->'usage' from public.conta_drive_reparto x join public.conta_drive_carpeta k on k.id = x.carpeta_id and k.automatica, lateral jsonb_array_elements(x.uso) q
     where x.account_id = p_account and (q->>'en')::timestamptz >= date_trunc('month', now() at time zone 'Europe/Madrid') at time zone 'Europe/Madrid'),
  coste as (
    select ((coalesce((u->>'input_tokens')::numeric, 0) + 1.25 * coalesce((u->>'cache_creation_input_tokens')::numeric, 0) + 0.1 * coalesce((u->>'cache_read_input_tokens')::numeric, 0))
              * case when m like 'claude-haiku-5%' then 0.1 when m like 'claude-sonnet-5%' then 2 when m like 'claude-opus-4-8%' then 5 else 8 end
            + coalesce((u->>'output_tokens')::numeric, 0) * case when m like 'claude-haiku-5%' then 0.5 when m like 'claude-sonnet-5%' then 10 when m like 'claude-opus-4-8%' then 25 else 40 end)
           * case when u->>'service_tier' = 'batch' then 0.5 else 1 end / 1e6 usd
      from uso where jsonb_typeof(u) = 'object'),
  t as (select coalesce((select sum(usd) from coste), 0) gastado, (select count(*) from ses) lecturas,
               (select count(*) from public.conta_drive_lote l where l.account_id = p_account) en_lote,
               coalesce((select x.gasto_tope_usd from public.conta_drive_conexion x where x.account_id = p_account), 30) tope)
  select jsonb_build_object('gastado', round(gastado, 4), 'lecturas', lecturas, 'en_lote', en_lote, 'esperado', round(e.usd, 4), 'tope', tope, 'frenado', e.usd >= tope)
    from t, lateral (select gastado + en_lote * greatest(0.01, case when lecturas > 0 then gastado / lecturas else 0 end) usd) e
$$;
revoke all on function public._conta_drive_gasto(uuid) from public, anon, authenticated;
grant execute on function public._conta_drive_gasto(uuid) to service_role;

-- «vistos» son ficheros de la carpeta: las facturas de un PDF no son más ficheros.
select public._respaldar_funcion('public.conta_drive_carpetas(uuid)', '20261230T1930_hiqnkj_var1_reparto_de_pdf');
create or replace function public.conta_drive_carpetas(p_company uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_acc uuid;
begin
  select account_id into v_acc from public.company where id = p_company;
  if v_acc is null or not public.current_user_is_admin_or_manager_of(v_acc) then
    raise exception 'Solo un administrador o un encargado de la cuenta.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', c.id, 'folder_id', c.folder_id, 'nombre', c.nombre, 'desde', c.desde, 'activa', c.activa,
      'ultima_pasada_at', c.ultima_pasada_at, 'ultimo_texto', c.ultimo_texto, 'ultimo_fallo', c.ultimo_fallo,
      'facturas', (select count(*) from public.conta_drive_fichero f where f.carpeta_id = c.id and f.estado = 'factura'),
      'vistos', (select count(*) from public.conta_drive_fichero f where f.carpeta_id = c.id and strpos(f.drive_id, '#') = 0)
    ) order by c.creada_at)
      from public.conta_drive_carpeta c where c.company_id = p_company), '[]'::jsonb);
end $$;
revoke all on function public.conta_drive_carpetas(uuid) from public, anon;
grant execute on function public.conta_drive_carpetas(uuid) to authenticated, service_role;

-- La tabla nueva entra en el límite por apartados de cada usuario.
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
