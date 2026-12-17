-- supabase/migrations/20261217T1700_y7i1ah_syn1_vinculo_erp10.sql
--
-- SYN1 v2 (Sincronización Sumied ↔ ERP10, autónomos Y sociedades; Julio 17/12) · El ÍNDICE ÚNICO que la sincronización consulta:
-- cada documento de un cliente de QBO que está en ERP10 queda unido a UNA clave de ERP10, con la huella de su contenido a cada
-- lado y el origen (manda el sistema donde nació; la diferencia del otro lado irá como aviso, en SYN4).
--
-- CONVIVE con lo que hay y no sustituye nada: conta_erp10_envio (cola X10f de sociedades), conta_erp10_libro_salida_factura
-- (SAL1), conta_estimacion_erp10 (REC1/IMP2) y journal_entry.external_* (traídas) se quedan como están. El vínculo se alimenta
-- de esas cuatro fuentes.
--
-- Clave de ERP10 por modo (CHECK):
--   · sociedad   (plan general): une el ASIENTO (journal_entry). Clases: emitida, recibida, asiento. Clave = ejercicio, SERIE y
--                número (el documento o asiento de ERP10); sin actividad.
--   · estimacion (autónomo): une el DOCUMENTO (customer_invoice, supplier_invoice o conta_otro_movimiento). Clases: emitida,
--                recibida, otro_gasto, otro_ingreso. Clave = ejercicio, ACTIVIDAD y Numero; sin serie.
--
-- Solo AÑADE (nada de lo que existe cambia; nada en el camino del pedido):
--   1. conta_erp10_vinculo (RLS por cuenta; se escribe solo con las funciones).
--   2. conta_erp10_vinculo_apuntar: upsert idempotente de un vínculo.
--   3. conta_erp10_vinculo_rellenar: relleno desde las cuatro fuentes (se ejecuta aquí al final y se puede repetir). Si un
--      documento está en dos fuentes, gana la fila con número; los duplicados y los choques de clave se cuentan en el resultado.
--
-- Vuelta atrás: supabase/vuelta-atras/20261217T1700_y7i1ah_syn1_vinculo_erp10.down.sql

create table if not exists public.conta_erp10_vinculo (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  modo text not null check (modo in ('sociedad', 'estimacion')),
  clase text not null check (clase in ('emitida', 'recibida', 'asiento', 'otro_gasto', 'otro_ingreso')),
  -- Qué se une: el asiento (sociedad) o el documento (estimación).
  doc_tabla text not null check (doc_tabla in ('journal_entry', 'customer_invoice', 'supplier_invoice', 'conta_otro_movimiento')),
  doc_id uuid not null,
  -- La clave de ERP10; numero nulo mientras no se conozca.
  ejercicio integer check (ejercicio is null or ejercicio between 2000 and 2100),
  serie text check (serie is null or btrim(serie) <> ''),
  actividad integer check (actividad is null or actividad between 0 and 9999),
  numero integer check (numero is null or numero > 0),
  origen text not null check (origen in ('sumied', 'erp10')),
  huella_sumied text check (huella_sumied is null or btrim(huella_sumied) <> ''),
  huella_erp10 text check (huella_erp10 is null or btrim(huella_erp10) <> ''),
  visto_sumied_en timestamptz,
  visto_erp10_en timestamptz,
  estado text not null default 'sin_numero' check (estado in ('vinculado', 'sin_numero', 'desaparecido_erp10')),
  creado_en timestamptz not null default now(),
  cambiado_en timestamptz not null default now(),
  -- Cada modo, con lo suyo: en sociedad, serie y no actividad; en estimación, al revés.
  constraint conta_erp10_vinculo_modo_ck check (
    (modo = 'sociedad' and doc_tabla = 'journal_entry' and clase in ('emitida', 'recibida', 'asiento') and actividad is null
       and (numero is null or serie is not null))
    or (modo = 'estimacion' and doc_tabla in ('customer_invoice', 'supplier_invoice', 'conta_otro_movimiento') and clase in ('emitida', 'recibida', 'otro_gasto', 'otro_ingreso') and serie is null
       and (numero is null or actividad is not null))),
  constraint conta_erp10_vinculo_tabla_clase_ck check (
    (doc_tabla = 'customer_invoice' and clase = 'emitida') or (doc_tabla = 'supplier_invoice' and clase = 'recibida')
    or (doc_tabla = 'conta_otro_movimiento' and clase in ('otro_gasto', 'otro_ingreso')) or doc_tabla = 'journal_entry'),
  constraint conta_erp10_vinculo_estado_ck check (estado <> 'vinculado' or (numero is not null and ejercicio is not null))
);
-- Un documento, una clave: no hay dos vínculos para un documento; y una clave, un documento.
create unique index if not exists conta_erp10_vinculo_documento_uq on public.conta_erp10_vinculo (company_id, doc_tabla, doc_id, clase);
create unique index if not exists conta_erp10_vinculo_clave_uq on public.conta_erp10_vinculo
  (company_id, modo, clase, ejercicio, coalesce(serie, ''), coalesce(actividad, -1), numero) where numero is not null;
create index if not exists conta_erp10_vinculo_cuenta_idx on public.conta_erp10_vinculo (account_id, company_id, estado);
comment on table public.conta_erp10_vinculo is
  'SYN1 · Índice único Sumied ↔ ERP10: une cada documento (estimación) o asiento (sociedad) con su clave de ERP10, con la huella de su contenido a cada lado y el origen (manda el sistema donde nació). Convive con conta_erp10_envio, conta_erp10_libro_salida_factura, conta_estimacion_erp10 y journal_entry.external_*; lo escriben conta_erp10_vinculo_apuntar y conta_erp10_vinculo_rellenar.';

alter table public.conta_erp10_vinculo enable row level security;
drop policy if exists conta_erp10_vinculo_leer on public.conta_erp10_vinculo;
create policy conta_erp10_vinculo_leer on public.conta_erp10_vinculo for select to authenticated using (public.belongs_to_account(account_id));
revoke all on table public.conta_erp10_vinculo from public, anon, authenticated;
grant select on table public.conta_erp10_vinculo to authenticated;
grant all on table public.conta_erp10_vinculo to service_role;

-- 2 · Apuntar un vínculo (upsert idempotente) ---------------------------------------------------------------------------
create or replace function public.conta_erp10_vinculo_apuntar(
  p_company uuid, p_modo text, p_clase text, p_doc_tabla text, p_doc_id uuid, p_origen text,
  p_ejercicio integer default null, p_serie text default null, p_actividad integer default null, p_numero integer default null,
  p_huella_sumied text default null, p_huella_erp10 text default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_c public.company;
  v_id uuid;
begin
  select * into v_c from public.company where id = p_company;
  if v_c.id is null then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  -- Con sesión: de la cuenta y administrador. El servicio (sin sesión) pasa.
  if auth.uid() is not null and not (public.belongs_to_account(v_c.account_id) and public.current_user_is_admin_of(v_c.account_id)) then
    raise exception 'Solo un administrador de la cuenta apunta vínculos con ERP10.' using errcode = '42501';
  end if;
  if p_doc_id is null then raise exception 'Falta el documento.' using errcode = '22023'; end if;
  if coalesce(p_origen, '') not in ('sumied', 'erp10') then raise exception 'El origen es sumied o erp10.' using errcode = '22023'; end if;

  insert into public.conta_erp10_vinculo as v (account_id, company_id, modo, clase, doc_tabla, doc_id, ejercicio, serie, actividad, numero, origen,
      huella_sumied, huella_erp10, visto_sumied_en, visto_erp10_en, estado)
  values (v_c.account_id, v_c.id, p_modo, p_clase, p_doc_tabla, p_doc_id, p_ejercicio, nullif(btrim(p_serie), ''), p_actividad, p_numero, p_origen,
      nullif(btrim(p_huella_sumied), ''), nullif(btrim(p_huella_erp10), ''),
      case when nullif(btrim(p_huella_sumied), '') is not null then now() end,
      case when nullif(btrim(p_huella_erp10), '') is not null then now() end,
      case when p_numero is not null and p_ejercicio is not null then 'vinculado' else 'sin_numero' end)
  on conflict (company_id, doc_tabla, doc_id, clase) do update set
      -- El origen y el modo no cambian nunca: nació donde nació. Lo ya sabido no se pierde.
      ejercicio = coalesce(excluded.ejercicio, v.ejercicio),
      serie = coalesce(excluded.serie, v.serie),
      actividad = coalesce(excluded.actividad, v.actividad),
      numero = coalesce(excluded.numero, v.numero),
      huella_sumied = coalesce(excluded.huella_sumied, v.huella_sumied),
      huella_erp10 = coalesce(excluded.huella_erp10, v.huella_erp10),
      visto_sumied_en = coalesce(excluded.visto_sumied_en, v.visto_sumied_en),
      visto_erp10_en = coalesce(excluded.visto_erp10_en, v.visto_erp10_en),
      estado = case when coalesce(excluded.numero, v.numero) is not null and coalesce(excluded.ejercicio, v.ejercicio) is not null then 'vinculado' else 'sin_numero' end,
      cambiado_en = now()
  returning v.id into v_id;
  return v_id;
end;
$$;
comment on function public.conta_erp10_vinculo_apuntar(uuid, text, text, text, uuid, text, integer, text, integer, integer, text, text) is
  'SYN1 · Upsert idempotente del vínculo de un documento (estimación) o asiento (sociedad) con su clave de ERP10. Lo ya sabido no se pierde (coalesce); modo y origen no cambian. Con sesión, solo un administrador; el servicio, sin sesión, pasa.';
revoke all on function public.conta_erp10_vinculo_apuntar(uuid, text, text, text, uuid, text, integer, text, integer, integer, text, text) from public, anon;
grant execute on function public.conta_erp10_vinculo_apuntar(uuid, text, text, text, uuid, text, integer, text, integer, integer, text, text) to authenticated, service_role;

-- 3 · Rellenar con lo que ya existe (idempotente) ----------------------------------------------------------------------------
-- Las cuatro fuentes, con su prioridad (menor = gana a igual número): 1 envío de sociedad en ERP10 (origen sumied), 2 asiento
-- traído de Diez (origen erp10), 3 lo traído de estimación (origen erp10), 4 lo salido de Sumied en estimación (origen sumied).
create or replace function public.conta_erp10_vinculo_rellenar(p_company uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cand int;
  v_docs int;
  v_nuevas int;
  v_choques int := 0;
  v_dup int;
  v_sin_serie int;
  v_res jsonb;
begin
  if auth.uid() is not null and not exists (select 1 from public.company c where (p_company is null or c.id = p_company)
       and public.belongs_to_account(c.account_id) and public.current_user_is_admin_of(c.account_id)) then
    raise exception 'Solo un administrador de la cuenta rellena los vínculos con ERP10.' using errcode = '42501';
  end if;

  drop table if exists _syn1_cand, _syn1_doc, _syn1_ok;
  create temporary table _syn1_cand on commit drop as
  select * from (
    -- 1 · Sociedad: lo que Sumied sacó por la cola o por la salida (la clase 'dia' no existe en la tabla: es un asiento).
    select 1 as prio, v.account_id, v.company_id, 'sociedad'::text as modo, v.clase, 'journal_entry'::text as doc_tabla, v.entry_id as doc_id,
           case when v.erp10_ejercicio ~ '^[0-9]{4}$' then v.erp10_ejercicio::int end as ejercicio,
           nullif(btrim(v.erp10_serie), '') as serie, null::int as actividad, v.erp10_documento as numero, 'sumied'::text as origen
      from public.conta_erp10_envio v
     where v.estado = 'en_erp10' and (p_company is null or v.company_id = p_company)
    union all
    -- 2 · Sociedad: lo traído de Diez. Factura si alguna línea va a un libro de IVA emitido o recibido; si no, asiento.
    select 2, e.account_id, e.company_id, 'sociedad',
           case when exists (select 1 from public.journal_line l where l.entry_id = e.id and l.vat_book = 'issued') then 'emitida'
                when exists (select 1 from public.journal_line l where l.entry_id = e.id and l.vat_book = 'received') then 'recibida'
                else 'asiento' end,
           'journal_entry', e.id, extract(year from e.entry_date)::int, nullif(btrim(e.external_series), ''), null,
           case when e.external_number ~ '^[0-9]{1,9}$' and e.external_number::bigint > 0 then e.external_number::int end, 'erp10'
      from public.journal_entry e
     where e.external_program = 'diez' and (p_company is null or e.company_id = p_company)
    union all
    -- 3 · Estimación: lo traído de ERP10.
    select 3, k.account_id, k.company_id, 'estimacion', k.tipo,
           case k.tipo when 'emitida' then 'customer_invoice' when 'recibida' then 'supplier_invoice' else 'conta_otro_movimiento' end,
           k.documento_id, k.ejercicio, null, k.actividad, k.numero, 'erp10'
      from public.conta_estimacion_erp10 k
     where p_company is null or k.company_id = p_company
    union all
    -- 4 · Estimación: lo que Sumied mandó, sin el Numero hasta que se lea de ERP10 (solo GET).
    select 4, f.account_id, f.company_id, 'estimacion', 'emitida', 'customer_invoice', f.invoice_id,
           extract(year from ci.issue_date)::int, null, nullif(li.actividad, '')::int, null, 'sumied'
      from public.conta_erp10_libro_salida_factura f
      join public.customer_invoice ci on ci.id = f.invoice_id
      left join public.conta_erp10_libro_ingresos li on li.company_id = f.company_id
     where f.estado = 'salida' and (p_company is null or f.company_id = p_company)
  ) t;
  select count(*) into v_cand from _syn1_cand;

  -- Un documento, una fila: gana la que tiene número (y, a igualdad, la de menor prioridad).
  create temporary table _syn1_doc on commit drop as
  select distinct on (company_id, doc_tabla, doc_id, clase) *
    from _syn1_cand order by company_id, doc_tabla, doc_id, clase, (numero is null), prio;
  select count(*) into v_docs from _syn1_doc;
  -- Nació en Sumied si alguna fuente lo dice (una factura que Sumied mandó y ERP10 devolvió en la traída sigue siendo de Sumied).
  update _syn1_doc d set origen = 'sumied'
   where d.origen <> 'sumied' and exists (select 1 from _syn1_cand c where c.company_id = d.company_id and c.doc_tabla = d.doc_tabla
                                           and c.doc_id = d.doc_id and c.clase = d.clase and c.origen = 'sumied');
  -- Un asiento de sociedad con número y sin serie no cabe en la clave (serie obligatoria): se apunta sin número y se cuenta.
  select count(*) into v_sin_serie from _syn1_doc where modo = 'sociedad' and serie is null and numero is not null;
  update _syn1_doc set numero = null where modo = 'sociedad' and serie is null and numero is not null;

  -- Una clave, un documento: si dos documentos tienen la misma clave, el de menor prioridad se queda y el otro se cuenta aparte.
  create temporary table _syn1_ok on commit drop as
  select * from (
    select d.*, row_number() over (partition by company_id, modo, clase, ejercicio, coalesce(serie, ''), coalesce(actividad, -1), numero order by prio, doc_id) as r
      from _syn1_doc d) z
   where numero is null or r = 1;
  select count(*) into v_choques from _syn1_doc where numero is not null
     and (company_id, doc_tabla, doc_id, clase) not in (select company_id, doc_tabla, doc_id, clase from _syn1_ok);

  with ins as (
    insert into public.conta_erp10_vinculo as v (account_id, company_id, modo, clase, doc_tabla, doc_id, ejercicio, serie, actividad, numero, origen, estado)
    select o.account_id, o.company_id, o.modo, o.clase, o.doc_tabla, o.doc_id, o.ejercicio, o.serie, o.actividad, o.numero, o.origen,
           case when o.numero is not null and o.ejercicio is not null then 'vinculado' else 'sin_numero' end
      from _syn1_ok o
    on conflict (company_id, doc_tabla, doc_id, clase) do update set
      ejercicio = coalesce(v.ejercicio, excluded.ejercicio), serie = coalesce(v.serie, excluded.serie),
      actividad = coalesce(v.actividad, excluded.actividad), numero = coalesce(v.numero, excluded.numero),
      estado = case when coalesce(v.numero, excluded.numero) is not null and coalesce(v.ejercicio, excluded.ejercicio) is not null then 'vinculado' else 'sin_numero' end,
      cambiado_en = now()
      where v.numero is null and excluded.numero is not null
    returning (xmax = 0) as nueva)
  select count(*) filter (where nueva) into v_nuevas from ins;

  v_dup := v_cand - v_docs;
  v_res := jsonb_build_object('candidatas', v_cand, 'documentos', v_docs, 'nuevas', coalesce(v_nuevas, 0),
                              'duplicados_entre_fuentes', v_dup, 'choques_de_clave', v_choques, 'sociedad_sin_serie', v_sin_serie);
  return v_res;
end;
$$;
comment on function public.conta_erp10_vinculo_rellenar(uuid) is
  'SYN1 · Rellena conta_erp10_vinculo desde conta_erp10_envio (en_erp10), journal_entry.external_* (diez), conta_estimacion_erp10 y conta_erp10_libro_salida_factura. Idempotente; si un documento está en dos fuentes gana la fila con número, y los duplicados y choques de clave se cuentan en el resultado.';
revoke all on function public.conta_erp10_vinculo_rellenar(uuid) from public, anon;
grant execute on function public.conta_erp10_vinculo_rellenar(uuid) to authenticated, service_role;

select public.conta_erp10_vinculo_rellenar(null);
