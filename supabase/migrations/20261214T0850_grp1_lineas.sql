-- supabase/migrations/20261214T0850_grp1_lineas.sql
--
-- GRP1 (14/12) · VARIOS GRUPOS POR FACTURA, COMO ERP10. Decisión de Julio (13/12 14:18): Sumied admite varios grupos por
-- factura. Hasta hoy una factura de estimación iba a un solo grupo (conta_estimacion_grupo, una fila por documento) y las
-- de ERP10 repartidas en varios grupos se quedaban esperando, contadas aparte, en «Traer de ERP10» (REC1) y en
-- «Importación empresa» (IMP2).
--
-- Una factura guardada (recibida o emitida) lleva ahora LÍNEAS, cada una con su grupo, su concepto, su base, su I.V.A., su
-- recargo y su retención. La suma de las líneas es la factura: el total no cambia. Como en ERP10 (GrupoGastos /
-- ImporteGasto1..5), lo que se reparte es la BASE; el I.V.A., el recargo y la retención de cada línea salen en proporción a
-- su base (la última línea se queda con el céntimo que sobre, para que la suma sea la de la factura), salvo que se den
-- línea a línea y sumen lo mismo. Los otros ingresos / otros gastos ya llevaban líneas (conta_otro_movimiento_linea).
--
-- ESTE FICHERO SOLO AÑADE (el analizador: «sigue»). El cambio de lectura (los disparadores que hacen de la línea única de
-- hoy la primera, y las funciones de traer de ERP10 que traen las repartidas) va detrás, en 20261214T0851.
--   1. conta_estimacion_linea: las líneas, colgadas de la factura guardada (conta_estimacion_grupo) o de la emitida traída
--      de ERP10 (conta_estimacion_emitida). Si la factura sale de los libros (Borrar, Deshacer), sus líneas se van con ella.
--   2. _conta_estimacion_totales: lo que suma la factura de una línea (base, I.V.A., recargo, retención), de su documento.
--   3. _conta_estimacion_lineas_escribir: escribe las líneas de una factura (todas de una vez), comprobando que sus bases
--      suman la de la factura y repartiendo el I.V.A., el recargo y la retención.
--   4. conta_estimacion_guardar_lineas: «Guardar» de la ficha con una o varias líneas: lo de siempre
--      (conta_estimacion_guardar, intacta: grupo de la primera línea, actividad, cobro y número) y sus líneas, en una
--      transacción. Confirma con lo que ha quedado (regla 8).
-- Nada en el camino del pedido. No cambia ninguna fila al aplicarse. Se puede pasar dos veces seguidas.
--
-- Vuelta atrás: supabase/vuelta-atras/20261214T0850_grp1_lineas.down.sql

-- ── 1. Las líneas ──────────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_estimacion_linea (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  -- La factura guardada en los libros (emitida o recibida de Sumied) o la emitida traída de ERP10: una de las dos.
  grupo_id uuid references public.conta_estimacion_grupo(id) on delete cascade,
  emitida_id uuid references public.conta_estimacion_emitida(id) on delete cascade,
  posicion smallint not null check (posicion between 1 and 99),
  grupo text not null check (grupo ~ '^[0-9]{2}$'),
  -- ERP10: Concepto de 40 letras. Nulo en la primera: el de la factura.
  concepto text check (concepto is null or length(btrim(concepto)) between 1 and 40),
  base numeric(14, 2) not null,
  iva numeric(14, 2) not null default 0,
  recargo numeric(14, 2) not null default 0,
  retencion numeric(14, 2) not null default 0,
  check (num_nonnulls(grupo_id, emitida_id) = 1)
);
create unique index if not exists conta_estimacion_linea_de_guardada on public.conta_estimacion_linea (grupo_id, posicion) where grupo_id is not null;
create unique index if not exists conta_estimacion_linea_de_emitida on public.conta_estimacion_linea (emitida_id, posicion) where emitida_id is not null;
create index if not exists conta_estimacion_linea_empresa on public.conta_estimacion_linea (company_id);
comment on table public.conta_estimacion_linea is
  'GRP1 · Las líneas de una factura de estimación (como ERP10: varios grupos por factura): grupo, concepto, base, I.V.A., recargo y retención. Cuelgan de la factura guardada (conta_estimacion_grupo) o de la emitida traída de ERP10 (conta_estimacion_emitida); suman la factura. Las escribe _conta_estimacion_lineas_escribir; la primera, al guardar, un disparador (20261214T0851).';
alter table public.conta_estimacion_linea enable row level security;
drop policy if exists conta_estimacion_linea_leer on public.conta_estimacion_linea;
create policy conta_estimacion_linea_leer on public.conta_estimacion_linea for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_estimacion_linea from anon, authenticated;
grant select on public.conta_estimacion_linea to authenticated;
grant all on public.conta_estimacion_linea to service_role;

-- ── 2. Lo que suma la factura ──────────────────────────────────────────────────────────────────────────────────────────
-- De la factura guardada: la recibida (supplier_invoice) o la emitida (customer_invoice); o de la emitida traída de ERP10.
-- Sin signo, como lo guarda su documento (un abono de compra va en positivo con doc_kind credit_note; la emitida de ERP10,
-- con el signo de ERP10). También dice el tipo de grupos (ingresos o gastos), la cuenta, la empresa y el número.
create or replace function public._conta_estimacion_totales(p_grupo_id uuid, p_emitida_id uuid,
  out account_id uuid, out company_id uuid, out tipo text, out documento text, out base numeric, out iva numeric, out recargo numeric, out retencion numeric)
language plpgsql stable security definer set search_path = public as $$
declare g public.conta_estimacion_grupo;
begin
  if p_grupo_id is not null then
    select * into g from public.conta_estimacion_grupo where id = p_grupo_id;
    if g.id is null then return; end if;
    account_id := g.account_id; company_id := g.company_id;
    if g.documento = 'recibida' then
      tipo := 'gastos';
      select coalesce(nullif(btrim(s.invoice_number), ''), s.code, 'sin número'), coalesce(s.tax_base_total, 0), coalesce(s.tax_total, 0), coalesce(s.surcharge_total, 0), coalesce(s.withholding_amount, 0)
        into documento, base, iva, recargo, retencion from public.supplier_invoice s where s.id = g.documento_id and s.account_id = g.account_id;
    else
      tipo := 'ingresos';
      select coalesce(c.number_text, c.series_code || '/' || c.number::text, 'sin número'), coalesce(c.base, 0), coalesce(c.tax, 0), coalesce(c.surcharge_amount, 0), coalesce(c.withholding_amount, 0)
        into documento, base, iva, recargo, retencion from public.customer_invoice c where c.id = g.documento_id and c.account_id = g.account_id;
    end if;
  elsif p_emitida_id is not null then
    select e.account_id, e.company_id, 'ingresos', coalesce(e.factura, e.numero::text), e.base, e.iva, e.recargo, e.retencion
      into account_id, company_id, tipo, documento, base, iva, recargo, retencion from public.conta_estimacion_emitida e where e.id = p_emitida_id;
  end if;
end $$;
revoke all on function public._conta_estimacion_totales(uuid, uuid) from public, anon, authenticated;
comment on function public._conta_estimacion_totales(uuid, uuid) is
  'GRP1 · Lo que suma una factura de estimación (base, I.V.A., recargo, retención), de su documento: la guardada (conta_estimacion_grupo → supplier_invoice o customer_invoice) o la emitida traída de ERP10. Lo usan las líneas.';

-- ── 3. Escribir las líneas de una factura ──────────────────────────────────────────────────────────────────────────────
-- p_lineas: [{grupo, concepto?, base (o importe), iva?, recargo?, retencion?}] (euros con punto). Todas de una vez: las de
-- antes se quitan. Las bases suman la de la factura (con su signo o con el contrario: un abono de ERP10 llega en negativo).
-- El I.V.A., el recargo y la retención: los de cada línea si vienen en todas y suman lo de la factura; si no, en proporción
-- a la base, y el céntimo que sobre, en la última. Devuelve cuántas líneas ha escrito.
create or replace function public._conta_estimacion_lineas_escribir(p_grupo_id uuid, p_emitida_id uuid, p_lineas jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare
  t record;
  x record;
  n int;
  v_suma numeric := 0;
  v_signo int := 1;
  v_reparto jsonb := '[]'::jsonb;
  v_base numeric; v_iva numeric; v_rec numeric; v_ret numeric;
  a_iva numeric := 0; a_rec numeric := 0; a_ret numeric := 0;
  dados_iva boolean; dados_rec boolean; dados_ret boolean;
  v_importe text;
begin
  if num_nonnulls(p_grupo_id, p_emitida_id) <> 1 then
    raise exception 'Las líneas son de una factura guardada o de una emitida traída de ERP10.' using errcode = '22023';
  end if;
  select * into t from public._conta_estimacion_totales(p_grupo_id, p_emitida_id);
  if t.account_id is null then raise exception 'Esa factura no está guardada en los libros.' using errcode = 'P0002'; end if;
  if p_lineas is null or jsonb_typeof(p_lineas) <> 'array' or jsonb_array_length(p_lineas) = 0 then
    raise exception 'Falta al menos una línea con su grupo y su importe.' using errcode = '22023';
  end if;
  n := jsonb_array_length(p_lineas);
  if n > 99 then raise exception 'Una factura va en 99 grupos como mucho.' using errcode = '22023'; end if;
  for x in select value, ordinality from jsonb_array_elements(p_lineas) with ordinality loop
    if not exists (select 1 from public.conta_grupo_estimacion where tipo = t.tipo and codigo = x.value ->> 'grupo') then
      raise exception 'Línea %: el grupo de % «%» no existe.', x.ordinality, t.tipo, coalesce(x.value ->> 'grupo', '') using errcode = '22023';
    end if;
    v_importe := coalesce(x.value ->> 'base', x.value ->> 'importe');
    if v_importe is null or v_importe !~ '^-?[0-9]+(\.[0-9]{1,2})?$' then
      raise exception 'Línea %: el importe es un número con dos decimales como mucho.', x.ordinality using errcode = '22023';
    end if;
    if nullif(btrim(coalesce(x.value ->> 'concepto', '')), '') is not null and length(btrim(x.value ->> 'concepto')) > 40 then
      raise exception 'Línea %: el concepto va de 1 a 40 letras (como en ERP10).', x.ordinality using errcode = '22023';
    end if;
    v_suma := v_suma + v_importe::numeric;
  end loop;
  if round(v_suma * 100) <> round(t.base * 100) then
    if round(v_suma * 100) = -round(t.base * 100) and t.base <> 0 then
      v_signo := -1;
    else
      raise exception 'Las líneas suman % € y la base de la factura % es % €: tienen que sumar lo mismo (el total de la factura no cambia).',
        replace(to_char(v_suma, 'FM999G999G990D00'), ',', '·'), t.documento, replace(to_char(t.base, 'FM999G999G990D00'), ',', '·') using errcode = '22023';
    end if;
  end if;
  dados_iva := not exists (select 1 from jsonb_array_elements(p_lineas) v where nullif(v.value ->> 'iva', '') is null);
  dados_rec := not exists (select 1 from jsonb_array_elements(p_lineas) v where nullif(v.value ->> 'recargo', '') is null);
  dados_ret := not exists (select 1 from jsonb_array_elements(p_lineas) v where nullif(v.value ->> 'retencion', '') is null);
  if dados_iva and round((select sum((v.value ->> 'iva')::numeric) from jsonb_array_elements(p_lineas) v) * v_signo * 100) <> round(t.iva * 100) then dados_iva := false; end if;
  if dados_rec and round((select sum((v.value ->> 'recargo')::numeric) from jsonb_array_elements(p_lineas) v) * v_signo * 100) <> round(t.recargo * 100) then dados_rec := false; end if;
  if dados_ret and round((select sum((v.value ->> 'retencion')::numeric) from jsonb_array_elements(p_lineas) v) * v_signo * 100) <> round(t.retencion * 100) then dados_ret := false; end if;

  if p_grupo_id is not null then delete from public.conta_estimacion_linea where grupo_id = p_grupo_id;
  else delete from public.conta_estimacion_linea where emitida_id = p_emitida_id; end if;

  for x in select value, ordinality from jsonb_array_elements(p_lineas) with ordinality loop
    v_base := coalesce(x.value ->> 'base', x.value ->> 'importe')::numeric * v_signo;
    if x.ordinality < n then
      v_iva := case when dados_iva then (x.value ->> 'iva')::numeric * v_signo when t.base = 0 then 0 else round(t.iva * v_base / t.base, 2) end;
      v_rec := case when dados_rec then (x.value ->> 'recargo')::numeric * v_signo when t.base = 0 then 0 else round(t.recargo * v_base / t.base, 2) end;
      v_ret := case when dados_ret then (x.value ->> 'retencion')::numeric * v_signo when t.base = 0 then 0 else round(t.retencion * v_base / t.base, 2) end;
    else
      -- La última se queda con lo que falte: la suma es siempre la de la factura.
      v_iva := t.iva - a_iva; v_rec := t.recargo - a_rec; v_ret := t.retencion - a_ret;
    end if;
    a_iva := a_iva + v_iva; a_rec := a_rec + v_rec; a_ret := a_ret + v_ret;
    insert into public.conta_estimacion_linea (account_id, company_id, grupo_id, emitida_id, posicion, grupo, concepto, base, iva, recargo, retencion)
    values (t.account_id, t.company_id, p_grupo_id, p_emitida_id, x.ordinality, x.value ->> 'grupo',
      nullif(btrim(coalesce(x.value ->> 'concepto', '')), ''), v_base, v_iva, v_rec, v_ret);
  end loop;
  return n;
end $$;
revoke all on function public._conta_estimacion_lineas_escribir(uuid, uuid, jsonb) from public, anon, authenticated;
comment on function public._conta_estimacion_lineas_escribir(uuid, uuid, jsonb) is
  'GRP1 · Escribe todas las líneas de una factura de estimación (guardada o emitida traída de ERP10): las bases suman la de la factura; I.V.A., recargo y retención, los dados o en proporción a la base (la última, con lo que sobre). Devuelve cuántas.';

-- ── 4. Guardar con una o varias líneas ─────────────────────────────────────────────────────────────────────────────────
-- p_lineas: [{grupo, concepto?, importe}] (la base de cada línea, euros con punto). Con una sola, es el Guardar de siempre.
create or replace function public.conta_estimacion_guardar_lineas(
  p_company uuid, p_documento text, p_documento_id uuid, p_lineas jsonb, p_actividad uuid default null,
  p_cobro jsonb default null, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  r jsonb;
  v_gid uuid;
  n int;
  v_tipo text := case p_documento when 'emitida' then 'ingresos' else 'gastos' end;
  v_detalle text;
  t record;
begin
  if p_lineas is null or jsonb_typeof(p_lineas) <> 'array' or jsonb_array_length(p_lineas) = 0 then
    raise exception 'Falta al menos una línea con su grupo y su importe.' using errcode = '22023';
  end if;
  -- Lo de siempre: grupo (el de la primera línea), actividad, cobro o pago y, la primera vez, su número.
  r := public.conta_estimacion_guardar(p_company, p_documento, p_documento_id, p_lineas -> 0 ->> 'grupo', p_actividad, p_cobro, p_quien_nombre);
  select id into v_gid from public.conta_estimacion_grupo where documento = p_documento and documento_id = p_documento_id and company_id = p_company and account_id = v_account;
  n := public._conta_estimacion_lineas_escribir(v_gid, null, p_lineas);
  if n = 1 then return r || jsonb_build_object('lineas', 1); end if;
  select * into t from public._conta_estimacion_totales(v_gid, null);
  select string_agg(format('%s %s %s €', l.grupo, g.descripcion, replace(to_char(l.base, 'FM999G999G990D00'), ',', '·')), ' · ' order by l.posicion)
    into v_detalle from public.conta_estimacion_linea l join public.conta_grupo_estimacion g on g.tipo = v_tipo and g.codigo = l.grupo where l.grupo_id = v_gid;
  return r || jsonb_build_object('lineas', n,
    'texto', format('Guardada la factura %s con el número %s, repartida en %s grupos: %s. Su total no cambia. Ya entra en el libro de %s.',
      t.documento, r ->> 'numero', n, v_detalle, v_tipo));
end $$;
revoke all on function public.conta_estimacion_guardar_lineas(uuid, text, uuid, jsonb, uuid, jsonb, text) from public, anon;
grant execute on function public.conta_estimacion_guardar_lineas(uuid, text, uuid, jsonb, uuid, jsonb, text) to authenticated, service_role;
comment on function public.conta_estimacion_guardar_lineas(uuid, text, uuid, jsonb, uuid, jsonb, text) is
  'GRP1 · «Guardar» de la ficha de una factura de estimación con una o varias líneas (grupo, concepto, importe): conta_estimacion_guardar (grupo de la primera, actividad, cobro, número) y sus líneas, en una transacción. Devuelve el número, cuántas líneas y la frase.';
