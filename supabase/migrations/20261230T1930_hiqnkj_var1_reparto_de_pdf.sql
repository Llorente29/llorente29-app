-- supabase/migrations/20261230T1930_hiqnkj_var1_reparto_de_pdf.sql
-- cambia: public.conta_drive_fichero · prueba: supabase/staging/sql/20261230_hiqnkj_var1_reparto_de_pdf_prueba.sql
-- cambia: public._conta_drive_gasto(uuid) · prueba: supabase/staging/sql/20261230_hiqnkj_var1_reparto_de_pdf_prueba.sql
-- cambia: public.conta_drive_carpetas(uuid) · prueba: supabase/staging/sql/20261230_hiqnkj_var1_reparto_de_pdf_prueba.sql
-- cambia: public._conta_drive_tomar(uuid,text) · prueba: supabase/staging/sql/20261230_hiqnkj_var1_reparto_de_pdf_prueba.sql
-- cambia: public._conta_drive_avisar() · prueba: supabase/staging/sql/20261230_hiqnkj_var1_reparto_de_pdf_prueba.sql
--
-- VAR1 (Julio, 30/12: «en el resto de clientes veo facturas sin procesar, y eso me preocupa») · LOS PDF DE DRIVE QUE TRAEN VARIAS FACTURAS.
-- Sumied leía una y perdía las demás sin decirlo. Ahora, cuántas trae cada PDF y en qué páginas está cada una se pregunta una vez y se guarda aquí:
--   1. conta_drive_reparto: lo que se sabe de cada PDF. una · propuesto (varias, y aún no se ha separado) · varias (separado: cada factura es un papel, «id#n», con
--      su propia fila en conta_drive_fichero) · duda (trae varias y no se sabe por dónde separarlas) · a_mano (no se sabe cuál es la que ya se leyó).
--   2. _conta_drive_reparto_guardar: guarda lo contestado. Lo que ya se sabía no cambia: un PDF no se separa hoy de una manera y mañana de otra.
--   3. _conta_drive_reparto_activar: lo propuesto empieza a valer. Si el PDF ya se había leído entero, la fila de esa lectura pasa a ser la de su factura, con su
--      estado, su llegada y su venta: no se vuelve a leer. Si no se sabe cuál es, no se toca nada y queda «a_mano».
--   4. _conta_drive_repartos_por_mirar: los PDF ya leídos de los que aún no se sabe cuántas traen.
-- CAMBIA: el estado «varias» en conta_drive_fichero; _conta_drive_gasto cuenta también lo que cuesta preguntar; conta_drive_carpetas cuenta ficheros y no sus trozos;
-- _conta_drive_tomar apunta la pasada al empezar; _conta_drive_avisar avisa también de las facturas de un PDF separado que no entran.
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
  avisado_en timestamptz,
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
       set estado = 'error', texto = excluded.texto, intentos = conta_drive_fichero.intentos + 1, intentos_documento = conta_drive_fichero.intentos_documento + 1, visto_at = now()
     where conta_drive_fichero.estado in ('error', 'no_se_lee');
    -- Si antes falló al leerse entero, esa llegada se cierra: leerlo entero desde Documentos es justo lo que no hay que hacer.
    update public.document_inbox i set status = 'descartado', reason = 'Trae varias facturas y no se han podido separar: hay que separarlo a mano.', updated_at = now()
      from public.conta_drive_fichero f
     where f.carpeta_id = v.carpeta_id and f.drive_id = v.drive_id and f.md5 = v.md5 and f.estado = 'error' and i.id = f.inbox_id
       and i.supplier_invoice_id is null and i.duplicate_of_invoice_id is null and i.email_id = 'drive:' || v.drive_id and i.status in ('recibido', 'error');
  end if;
  return jsonb_build_object('id', v.id, 'drive_id', v.drive_id, 'md5', v.md5, 'paginas', v.paginas, 'estado', v.estado, 'partes', v.partes);
end $$;
revoke all on function public._conta_drive_reparto_guardar(uuid, jsonb) from public, anon, authenticated;
grant execute on function public._conta_drive_reparto_guardar(uuid, jsonb) to service_role;

-- ── Qué factura del PDF es la que ya se leyó ────────────────────────────────────────────────────────────────────────────
-- Solo mira. La lectura puede ser la de este papel o la de otro igual (el mismo PDF por correo, o su copia en otra carpeta): se busca por su huella. pieza: cuál es (null, ninguna). motivo: por qué no se puede separar sin que lo mire una persona (null, se puede).
create or replace function public._conta_drive_reparto_leida(p_id uuid, p_sha256 text default null)
returns table (pieza integer, motivo text, llegada uuid) language plpgsql stable security definer set search_path = public as $$
declare r public.conta_drive_reparto; f public.conta_drive_fichero; i public.document_inbox; j public.document_inbox; s public.supplier_invoice;
        v_num text; v_tot numeric[]; v_fecha text; v_hay boolean; v_n integer[]; v_l jsonb;
begin
  select * into r from public.conta_drive_reparto where id = p_id;
  select * into f from public.conta_drive_fichero x where x.carpeta_id = r.carpeta_id and x.drive_id = r.drive_id and x.md5 = r.md5;
  if f.estado = 'varias' then return query select null::int, null::text, null::uuid; return; end if;
  select * into i from public.document_inbox x where x.id = f.inbox_id;
  if i.supplier_invoice_id is null and i.duplicate_of_invoice_id is null then
    -- De la suya no salió ninguna factura. ¿Y de otro papel igual?
    select * into j from public.document_inbox x where x.account_id = r.account_id and x.sha256 = coalesce(p_sha256, i.sha256) and x.status <> 'descartado'
       and coalesce(x.supplier_invoice_id, x.duplicate_of_invoice_id) is not null limit 1;
    if j.id is not null then i := j; end if;
  end if;
  -- Un fallo del que nadie sacó nada, o un papel que nunca se ha leído: se leen todas.
  if coalesce(i.supplier_invoice_id, i.duplicate_of_invoice_id) is null and (f.id is null or f.estado = 'error') then return query select null::int, null::text, null::uuid; return; end if;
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
    return query select null::int, case when v_hay then format('Trae %s facturas y no se sabe cuál es la que ya se leyó%s.', jsonb_array_length(r.partes), coalesce(' (la ' || coalesce(s.invoice_number, v_l->>'numero') || ')', '')) end, i.id;
    return;
  end if;
  -- El mismo número con otro total: la lectura entera pudo mezclar varias.
  if s.id is not null and jsonb_typeof(r.partes->(v_n[1] - 1)->'total') = 'number' and cardinality(v_tot) > 0
     and not exists (select 1 from unnest(v_tot) y where abs(abs(y) - abs((r.partes->(v_n[1] - 1)->>'total')::numeric)) <= 0.02) then
    return query select v_n[1], format('La %s está apuntada con %s y en el PDF pone %s.', s.invoice_number, s.grand_total, r.partes->(v_n[1] - 1)->>'total'), i.id;
    return;
  end if;
  return query select v_n[1], null::text, i.id;
end $$;
revoke all on function public._conta_drive_reparto_leida(uuid, text) from public, anon, authenticated;
grant execute on function public._conta_drive_reparto_leida(uuid, text) to service_role;

-- Las facturas de un PDF que ya tienen su papel, sea cual sea su estado.
create or replace function public._conta_drive_reparto_hechas(p_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(k order by k), '[]'::jsonb) from public.conta_drive_reparto r, generate_series(1, jsonb_array_length(r.partes)) k
   where r.id = p_id and exists (select 1 from public.conta_drive_fichero f where f.carpeta_id = r.carpeta_id and f.drive_id = r.drive_id || '#' || k and f.md5 = r.md5 || '#' || k)
$$;
revoke all on function public._conta_drive_reparto_hechas(uuid) from public, anon, authenticated;
grant execute on function public._conta_drive_reparto_hechas(uuid) to service_role;

-- ── Empezar a separar ───────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public._conta_drive_reparto_activar(p_id uuid, p_sha256 text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r public.conta_drive_reparto; f public.conta_drive_fichero; l record; v_n integer; v_pag integer[]; v_texto text; v_nombre text; v_sha text;
begin
  select * into r from public.conta_drive_reparto where id = p_id for update;
  if r.id is null then raise exception 'Ese PDF no está.' using errcode = 'P0002'; end if;
  if r.estado = 'varias' then
    -- «hechas»: las que ya tienen su papel. Quien llega con lo que sabía de antes no las vuelve a leer.
    return jsonb_build_object('estado', 'varias', 'texto', 'Ya estaba separado.', 'hechas', public._conta_drive_reparto_hechas(r.id));
  end if;
  if r.estado not in ('propuesto', 'a_mano') then raise exception 'Ese PDF no trae varias facturas que se puedan separar.' using errcode = '22023'; end if;
  v_n := jsonb_array_length(r.partes);
  select * into f from public.conta_drive_fichero x where x.carpeta_id = r.carpeta_id and x.drive_id = r.drive_id and x.md5 = r.md5 for update;
  v_sha := coalesce(p_sha256, (select d.sha256 from public.document_inbox d where d.id = f.inbox_id));
  -- Este papel, u otro igual de la misma cuenta.
  if exists (select 1 from public.conta_drive_lote x join public.document_inbox d on d.id = x.inbox_id
              where x.inbox_id = f.inbox_id or (x.carpeta_id = r.carpeta_id and x.fichero->>'driveId' = r.drive_id) or (x.account_id = r.account_id and d.sha256 = v_sha)) then
    return jsonb_build_object('estado', 'leyendo', 'texto', 'Se está leyendo entero: cuando acabe.');
  end if;
  select * into l from public._conta_drive_reparto_leida(r.id, p_sha256);
  if l.motivo is not null then
    update public.conta_drive_reparto set estado = 'a_mano', motivo = l.motivo, cambiado_en = now() where id = r.id;
    return jsonb_build_object('estado', 'a_mano', 'texto', l.motivo);
  end if;
  v_texto := format('Trae %s facturas: cada una entra como un papel.', v_n);
  if l.pieza is not null then
    select array_agg(x::int order by x::int) into v_pag from jsonb_array_elements_text(r.partes->(l.pieza - 1)->'paginas') x;
    v_nombre := format('%s (factura %s de %s, %s).pdf', regexp_replace(coalesce(r.nombre, 'documento'), '\.pdf$', '', 'i'), l.pieza, v_n,
                       case when cardinality(v_pag) = 1 then 'página ' || v_pag[1] else 'páginas ' || array_to_string(v_pag, ', ') end);
    if f.id is not null and f.estado <> 'error' and f.inbox_id is not distinct from l.llegada then
      -- La fila de aquella lectura pasa a ser la de su factura, con todo lo suyo. Su documento sigue siendo el PDF entero.
      update public.conta_drive_fichero set drive_id = r.drive_id || '#' || l.pieza, md5 = r.md5 || '#' || l.pieza, nombre = v_nombre where id = f.id;
    else
      -- Salió de otro papel igual, o alguien la leyó a mano después de fallar: esa factura ya está, y aquí solo se dice.
      insert into public.conta_drive_fichero (carpeta_id, account_id, company_id, drive_id, md5, nombre, ruta, creado_en_drive, inbox_id, estado, texto)
      values (r.carpeta_id, r.account_id, r.company_id, r.drive_id || '#' || l.pieza, r.md5 || '#' || l.pieza, v_nombre, r.ruta, r.creado_en_drive, l.llegada, 'repetido', 'Ya estaba: salió de leer el PDF entero.');
    end if;
  end if;
  if f.inbox_id is not null then
    -- De la llegada del PDF entero no salió nada: se cierra, para que nadie lo lea entero desde Documentos.
    update public.document_inbox set status = 'descartado', reason = v_texto, updated_at = now()
     where id = f.inbox_id and supplier_invoice_id is null and duplicate_of_invoice_id is null and email_id = 'drive:' || r.drive_id and status in ('recibido', 'error', 'no_es_factura')
       and not exists (select 1 from public.conta_drive_fichero x where x.inbox_id = f.inbox_id and x.drive_id = r.drive_id || '#' || l.pieza);
  end if;
  insert into public.conta_drive_fichero (carpeta_id, account_id, company_id, drive_id, md5, nombre, ruta, creado_en_drive, estado, texto)
  values (r.carpeta_id, r.account_id, r.company_id, r.drive_id, r.md5, r.nombre, r.ruta, r.creado_en_drive, 'varias', v_texto)
  on conflict (carpeta_id, drive_id, md5) do update set estado = 'varias', texto = excluded.texto, inbox_id = null, visto_at = now();
  update public.conta_drive_reparto set estado = 'varias', motivo = null, cambiado_en = now(), avisado_en = null where id = r.id;
  return jsonb_build_object('estado', 'varias', 'texto', v_texto, 'leida', l.pieza, 'hechas', public._conta_drive_reparto_hechas(r.id));
end $$;
revoke all on function public._conta_drive_reparto_activar(uuid, text) from public, anon, authenticated;
grant execute on function public._conta_drive_reparto_activar(uuid, text) to service_role;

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

-- La pasada cuenta desde que empieza: si una se corta con un fichero que no puede abrir, su carpeta espera su turno y no vuelve a ser la primera en cada vuelta.
select public._respaldar_funcion('public._conta_drive_tomar(uuid,text)', '20261230T1930_hiqnkj_var1_reparto_de_pdf');
create or replace function public._conta_drive_tomar(p_carpeta uuid, p_por text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  -- Una pasada a la vez por carpeta; una que lleve más de 10 minutos se da por caída.
  update public.conta_drive_carpeta set pasando_at = now(), ultima_pasada_at = now()
   where id = p_carpeta and (pasando_at is null or pasando_at < now() - interval '10 minutes')
  returning id into v_id;
  if v_id is null then return null; end if;
  insert into public.conta_drive_pasada (carpeta_id, por) values (p_carpeta, p_por) returning id into v_id;
  return v_id;
end $$;
revoke all on function public._conta_drive_tomar(uuid, text) from public, anon, authenticated;
grant execute on function public._conta_drive_tomar(uuid, text) to service_role;

-- El aviso de lo que no se ha podido leer, como en DRV3, y además las facturas de un PDF separado que llevan dos días sin entrar (lo han quitado de la carpeta, por ejemplo).
select public._respaldar_funcion('public._conta_drive_avisar()', '20261230T1930_hiqnkj_var1_reparto_de_pdf');
create or replace function public._conta_drive_avisar() returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare x record; v_g jsonb; v_id bigint; v_hoy timestamptz := date_trunc('day', now() at time zone 'Europe/Madrid') at time zone 'Europe/Madrid'; v_frenados integer := 0; v_sin_leer integer := 0; v_sin_entrar integer := 0; v_a_mano integer := 0;
begin
  -- Con el techo diario de avisos lleno, encolar_alerta calla y lo apunta en aviso_callado: hoy no se vuelve a probar, mañana sí.
  for x in select c.account_id from public.conta_drive_conexion c where exists (select 1 from public.conta_drive_carpeta k where k.account_id = c.account_id and k.automatica and k.activa)
             and not exists (select 1 from public.aviso_callado q where q.kind = 'conta_drive_tope' and q.account_id = c.account_id and q.created_at >= v_hoy) loop
    v_g := public._conta_drive_gasto(x.account_id);
    if (v_g->>'frenado')::boolean then
      v_frenados := v_frenados + 1;
      perform public.encolar_alerta(p_kind => 'conta_drive_tope', p_subject => 'Drive: la lectura se ha parado por el gasto',
        p_message => format('Leer las carpetas de Drive de los clientes ha llegado a su tope de este mes: %s $ de %s $, contando %s que se están leyendo. No se manda nada más hasta el mes que viene o hasta que se suba el tope. No se pierde ningún fichero: siguen en Drive y se leerán después.',
          to_char((v_g->>'esperado')::numeric, 'FM999990.00'), to_char((v_g->>'tope')::numeric, 'FM999990.00'), v_g->>'en_lote'),
        p_debounce_kind => 'conta_drive_tope:' || left(x.account_id::text, 8) || ':' || to_char(now() at time zone 'Europe/Madrid', 'YYYYMM'), p_debounce_window => interval '32 days', p_account_id => x.account_id);
    end if;
  end loop;

  for x in select f.account_id, array_agg(f.id) ids, count(*) n, count(distinct f.company_id) c
             from public.conta_drive_fichero f left join public.document_inbox b on b.id = f.inbox_id
            where f.estado = 'error' and f.avisado_at is null and public._conta_drive_agotado(f.intentos_documento, f.intentos, b.read_failure, b.read_failure_cause)
              and not exists (select 1 from public.aviso_callado q where q.kind = 'conta_drive_sin_leer' and q.account_id = f.account_id and q.created_at >= v_hoy)
            group by f.account_id loop
    v_id := public.encolar_alerta(p_kind => 'conta_drive_sin_leer', p_subject => 'Drive: ' || case when x.n = 1 then '1 fichero no se ha podido leer' else x.n || ' ficheros no se han podido leer' end,
      p_message => format('Sumied ha dejado de intentar leer %s de %s. Hay que mirarlos a mano: están en Documentos de su empresa, y desde ahí se pueden leer otra vez o escribir a mano. Los que no estén ahí siguen solo en Drive: no se han podido bajar, o traen varias facturas y no se sabe por dónde separarlas.',
        case when x.n = 1 then '1 fichero de Drive' else x.n || ' ficheros de Drive' end, case when x.c = 1 then '1 cliente' else x.c || ' clientes' end),
      p_account_id => x.account_id);
    if v_id is not null then
      update public.conta_drive_fichero set avisado_at = now() where id = any(x.ids);
      v_sin_leer := v_sin_leer + x.n;
    end if;
  end loop;
  for x in select r.account_id, array_agg(r.id) ids, sum(t.n) n, count(*) c
             from public.conta_drive_reparto r, lateral (select count(*) n from generate_series(1, jsonb_array_length(r.partes)) k
                    where not exists (select 1 from public.conta_drive_fichero f where f.carpeta_id = r.carpeta_id and f.drive_id = r.drive_id || '#' || k and f.md5 = r.md5 || '#' || k
                                         and (f.estado <> 'error' or f.avisado_at is not null))
                      and not exists (select 1 from public.conta_drive_lote l where l.carpeta_id = r.carpeta_id and l.fichero->>'driveId' = r.drive_id || '#' || k)) t
            where r.estado = 'varias' and r.avisado_en is null and r.cambiado_en < now() - interval '2 days' and t.n > 0
              and not exists (select 1 from public.aviso_callado q where q.kind = 'conta_drive_sin_entrar' and q.account_id = r.account_id and q.created_at >= v_hoy)
            group by r.account_id loop
    v_id := public.encolar_alerta(p_kind => 'conta_drive_sin_entrar', p_subject => 'Drive: ' || case when x.n = 1 then '1 factura de un PDF con varias no ha entrado' else x.n || ' facturas de PDF con varias no han entrado' end,
      p_message => format('Llevan más de dos días sin entrar %s de %s que traen varias. Puede que hayan quitado el PDF de la carpeta de Drive o que no se deje leer. Las demás facturas de esos PDF sí han entrado.',
        case when x.n = 1 then '1 factura' else x.n || ' facturas' end, case when x.c = 1 then '1 PDF' else x.c || ' PDF' end), p_account_id => x.account_id);
    if v_id is not null then
      update public.conta_drive_reparto set avisado_en = now() where id = any(x.ids);
      v_sin_entrar := v_sin_entrar + x.n;
    end if;
  end loop;
  -- Los que esperan a una persona, en cuanto se sabe: nadie los va a leer solo.
  for x in select r.account_id, array_agg(r.id) ids, count(*) n, (array_agg(format('«%s» (%s)', coalesce(r.nombre, 'sin nombre'), coalesce(e.legal_name, 'sin empresa')) order by r.cambiado_en, r.id))[1:10] cuales
             from public.conta_drive_reparto r left join public.company e on e.id = r.company_id
            where r.estado = 'a_mano' and r.avisado_en is null
              and not exists (select 1 from public.aviso_callado q where q.kind = 'conta_drive_sin_entrar' and q.account_id = r.account_id and q.created_at >= v_hoy)
            group by r.account_id loop
    v_id := public.encolar_alerta(p_kind => 'conta_drive_sin_entrar', p_subject => 'Drive: ' || case when x.n = 1 then '1 PDF con varias facturas espera a que alguien lo mire' else x.n || ' PDF con varias facturas esperan a que alguien los mire' end,
      p_message => format('De %s de Drive se leyó una factura, trae más, y no se sabe cuál de ellas es la que ya está. Las demás no han entrado, para no apuntar ninguna dos veces: %s%s.',
        case when x.n = 1 then '1 PDF' else x.n || ' PDF' end, array_to_string(x.cuales, ', '), case when x.n > 10 then ' y ' || (x.n - 10) || ' más' else '' end), p_account_id => x.account_id);
    if v_id is not null then
      update public.conta_drive_reparto set avisado_en = now() where id = any(x.ids);
      v_a_mano := v_a_mano + x.n;
    end if;
  end loop;
  return jsonb_build_object('frenados', v_frenados, 'sin_leer', v_sin_leer, 'sin_entrar', v_sin_entrar, 'a_mano', v_a_mano);
end $$;
revoke all on function public._conta_drive_avisar() from public, anon, authenticated;
grant execute on function public._conta_drive_avisar() to service_role;
-- La tabla nueva entra en el límite por apartados de cada usuario.
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
