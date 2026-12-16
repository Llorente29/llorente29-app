-- supabase/migrations/20261216T0700_1tkvjb_sal1_registro_salida_libro.sql
--
-- SAL1 (Autónomos, fase 1, PR 1; Julio 16/12: «Sumied para autónomos, como mínimo igual que ERP10») · La salida a ERP10 de
-- un autónomo (X39, el Excel del libro de ingresos) no dejaba rastro: «No queda apuntado en Sumied. Si lo bajas dos veces,
-- impórtalo una sola.» Con las 58 facturas de diciembre de la autónoma a punto de salir, bajar dos veces era importar dos
-- veces. Ahora cada factura que sale queda apuntada, y una que ya salió (o que ERP10 ya tiene) no vuelve a salir.
--
-- Solo AÑADE (nada de lo que existe cambia; nada en el camino del pedido):
--   1. conta_erp10_libro_salida: cada vez que sale un Excel del libro de ingresos (o, con la API, un envío): empresa, mes,
--      por dónde (excel | api), el fichero y su huella, cuántas facturas y su total, quién y cuándo. Si no se llegó a
--      importar, se deshace (retirada_*), con su motivo.
--   2. conta_erp10_libro_salida_factura: cada factura de venta (customer_invoice) que salió, en qué salida, con su número,
--      su total y la huella de su fila tal como salió (si la factura cambia después, ya no coincide y la pantalla lo dice).
--      Una factura sale una sola vez: índice único por factura entre las vivas (estado «salida»).
--   3. conta_erp10_libro_apuntar: apunta lo que sale, en una transacción. Para sin apuntar nada si una factura no es de la
--      empresa, no está emitida, no es de ese mes, ya salió o ERP10 ya la tiene (la última lectura de ERP10 la casó con
--      ella: conta_estimacion_erp10, como «ya_guardada»). Solo un administrador.
--   4. conta_erp10_libro_retirar: deshace una salida que no se importó, con su motivo. No deja si ERP10 ya tiene alguna de
--      sus facturas (entonces sí se importó). Solo un administrador.
-- Las dos tablas se leen con RLS por cuenta y se escriben solo con las funciones (como las de la salida X02).
--
-- Vuelta atrás: supabase/vuelta-atras/20261216T0700_1tkvjb_sal1_registro_salida_libro.down.sql

-- 1 · Las salidas ------------------------------------------------------------------------------------------------------
create table if not exists public.conta_erp10_libro_salida (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  mes date not null check (mes = date_trunc('month', mes)::date),
  via text not null default 'excel' check (via in ('excel', 'api')),
  fichero text check (fichero is null or btrim(fichero) <> ''),
  huella text check (huella is null or btrim(huella) <> ''),
  facturas integer not null check (facturas > 0),
  total numeric(14, 2) not null,
  creado_por uuid,
  creado_por_nombre text,
  creado_en timestamptz not null default now(),
  retirada_en timestamptz,
  retirada_por uuid,
  retirada_por_nombre text,
  retirada_motivo text,
  check ((retirada_en is null) = (retirada_motivo is null))
);
create index if not exists conta_erp10_libro_salida_empresa_idx on public.conta_erp10_libro_salida (company_id, mes, creado_en desc);
comment on table public.conta_erp10_libro_salida is
  'SAL1 · Cada salida a ERP10 del libro de ingresos de un autónomo (el Excel del X39 o, más adelante, la API): empresa, mes, por dónde, el fichero y su huella, cuántas facturas y su total, quién y cuándo. retirada_* = se deshizo porque no se importó. La escriben conta_erp10_libro_apuntar y conta_erp10_libro_retirar.';

-- 2 · Sus facturas -----------------------------------------------------------------------------------------------------
create table if not exists public.conta_erp10_libro_salida_factura (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  salida_id uuid not null references public.conta_erp10_libro_salida(id) on delete restrict,
  invoice_id uuid not null references public.customer_invoice(id) on delete restrict,
  numero text not null check (btrim(numero) <> ''),
  total numeric(14, 2) not null,
  huella text not null check (btrim(huella) <> ''),
  estado text not null default 'salida' check (estado in ('salida', 'retirada')),
  creado_en timestamptz not null default now()
);
-- Una factura no sale dos veces a ERP10.
create unique index if not exists conta_erp10_libro_salida_factura_viva_uq
  on public.conta_erp10_libro_salida_factura (invoice_id) where estado = 'salida';
create index if not exists conta_erp10_libro_salida_factura_salida_idx on public.conta_erp10_libro_salida_factura (salida_id);
create index if not exists conta_erp10_libro_salida_factura_empresa_idx on public.conta_erp10_libro_salida_factura (company_id);
comment on table public.conta_erp10_libro_salida_factura is
  'SAL1 · Cada factura de venta que salió a ERP10 por el libro de ingresos: en qué salida, su número y total, y la huella de su fila del Excel tal como salió. Viva = estado «salida»; una factura tiene como mucho una viva.';
comment on column public.conta_erp10_libro_salida_factura.huella is
  'SHA-256 de la fila del Excel tal como salió (la calcula el navegador con filaLibro): si la factura cambia después, la de ahora ya no coincide.';

alter table public.conta_erp10_libro_salida enable row level security;
alter table public.conta_erp10_libro_salida_factura enable row level security;
drop policy if exists conta_erp10_libro_salida_leer on public.conta_erp10_libro_salida;
create policy conta_erp10_libro_salida_leer on public.conta_erp10_libro_salida
  for select to authenticated using (public.belongs_to_account(account_id));
drop policy if exists conta_erp10_libro_salida_factura_leer on public.conta_erp10_libro_salida_factura;
create policy conta_erp10_libro_salida_factura_leer on public.conta_erp10_libro_salida_factura
  for select to authenticated using (public.belongs_to_account(account_id));
revoke all on table public.conta_erp10_libro_salida, public.conta_erp10_libro_salida_factura from public, anon, authenticated;
grant select on table public.conta_erp10_libro_salida, public.conta_erp10_libro_salida_factura to authenticated;
grant all on table public.conta_erp10_libro_salida, public.conta_erp10_libro_salida_factura to service_role;

-- 3 · Apuntar lo que sale ----------------------------------------------------------------------------------------------
create or replace function public.conta_erp10_libro_apuntar(
  p_company uuid, p_mes date, p_via text, p_fichero jsonb, p_facturas jsonb, p_quien_nombre text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_c public.company;
  v_ini date := date_trunc('month', p_mes)::date;
  v_fin date := (date_trunc('month', p_mes) + interval '1 month - 1 day')::date;
  v_quien text;
  v_salida uuid;
  v_vistas uuid[] := '{}';
  v_total numeric(14, 2) := 0;
  v_n int := 0;
  v_id uuid;
  v_ci public.customer_invoice;
  v_num text;
  x jsonb;
begin
  select * into v_c from public.company where id = p_company;
  if v_c.id is null or not public.belongs_to_account(v_c.account_id) then
    raise exception 'Esa empresa no está.' using errcode = 'P0002';
  end if;
  if not public.current_user_is_admin_of(v_c.account_id) then
    raise exception 'Solo un administrador de la cuenta saca las facturas a ERP10.' using errcode = '42501';
  end if;
  if p_mes is null then raise exception 'Falta el mes.' using errcode = '22023'; end if;
  if coalesce(p_via, '') not in ('excel', 'api') then raise exception 'La salida es por el Excel o por la API.' using errcode = '22023'; end if;
  if not exists (select 1 from public.conta_erp10_libro_ingresos m where m.company_id = v_c.id and m.modo = 'libro_ingresos') then
    raise exception 'Esta empresa no la lleva ERP10 con el libro de ingresos: sus facturas salen con los asientos.' using errcode = '23514';
  end if;
  if p_via = 'excel' and (p_fichero is null or jsonb_typeof(p_fichero) <> 'object'
      or coalesce(btrim(p_fichero ->> 'nombre'), '') = '' or coalesce(btrim(p_fichero ->> 'huella'), '') = '') then
    raise exception 'Falta el fichero que sale, con su nombre y su huella.' using errcode = '22023';
  end if;
  if p_facturas is null or jsonb_typeof(p_facturas) <> 'array' or jsonb_array_length(p_facturas) = 0 then
    raise exception 'No hay nada que apuntar: no sale ninguna factura.' using errcode = '22023';
  end if;
  -- Dos a la vez en la misma empresa, una detrás de otra.
  perform pg_advisory_xact_lock(hashtextextended('conta_erp10_libro:' || v_c.id, 0));

  for x in select * from jsonb_array_elements(p_facturas) loop
    if jsonb_typeof(x) <> 'object' or coalesce(x ->> 'invoice_id', '') !~ '^[0-9a-fA-F-]{36}$' or coalesce(btrim(x ->> 'huella'), '') = '' then
      raise exception 'Cada factura lleva su id y la huella de su fila.' using errcode = '22023';
    end if;
    v_id := (x ->> 'invoice_id')::uuid;
    if v_id = any (v_vistas) then
      raise exception 'Una misma factura viene dos veces: no se apunta nada.' using errcode = '23505';
    end if;
    v_vistas := v_vistas || v_id;
    select * into v_ci from public.customer_invoice ci where ci.id = v_id and ci.company_id = v_c.id and ci.account_id = v_c.account_id;
    if v_ci.id is null then
      raise exception 'Una factura no es de esta empresa: no se apunta nada.' using errcode = '23514';
    end if;
    v_num := coalesce(nullif(btrim(v_ci.number_text), ''), concat_ws('/', v_ci.fiscal_year, v_ci.series_code, v_ci.number));
    if v_ci.status = 'borrador' then
      raise exception 'La factura % es un borrador: no se apunta nada.', v_num using errcode = '23514';
    end if;
    if v_ci.issue_date < v_ini or v_ci.issue_date > v_fin then
      raise exception 'La factura % no es de este mes: no se apunta nada.', v_num using errcode = '23514';
    end if;
    if exists (select 1 from public.conta_erp10_libro_salida_factura f where f.invoice_id = v_id and f.estado = 'salida') then
      raise exception 'La factura % ya salió a ERP10: no se apunta nada.', v_num using errcode = '23505';
    end if;
    if exists (select 1 from public.conta_estimacion_erp10 k where k.documento_id = v_id and k.tipo = 'emitida' and k.company_id = v_c.id) then
      raise exception 'La factura % ya está en ERP10 (la trajo la última lectura): no se apunta nada.', v_num using errcode = '23505';
    end if;
    v_total := v_total + v_ci.total;
    v_n := v_n + 1;
  end loop;

  v_quien := nullif(btrim(coalesce(p_quien_nombre, public.conta_nombre_actor(), '')), '');
  insert into public.conta_erp10_libro_salida (account_id, company_id, mes, via, fichero, huella, facturas, total, creado_por, creado_por_nombre)
  values (v_c.account_id, v_c.id, v_ini, p_via, nullif(btrim(p_fichero ->> 'nombre'), ''), nullif(btrim(p_fichero ->> 'huella'), ''),
          v_n, v_total, auth.uid(), v_quien)
  returning id into v_salida;

  -- Si otra pestaña apunta lo mismo a la vez, el índice único lo para (y no queda nada: es una sola transacción).
  begin
    insert into public.conta_erp10_libro_salida_factura (account_id, company_id, salida_id, invoice_id, numero, total, huella)
    select v_c.account_id, v_c.id, v_salida, ci.id,
           coalesce(nullif(btrim(ci.number_text), ''), concat_ws('/', ci.fiscal_year, ci.series_code, ci.number)), ci.total, btrim(j.value ->> 'huella')
      from jsonb_array_elements(p_facturas) j
      join public.customer_invoice ci on ci.id = (j.value ->> 'invoice_id')::uuid;
  exception when unique_violation then
    raise exception 'Alguna de estas facturas ya ha salido a ERP10 (otra pestaña u otro clic a la vez): no se apunta nada.' using errcode = '23505';
  end;

  return jsonb_build_object(
    'salida', v_salida, 'facturas', v_n, 'total', v_total,
    'texto', format('Apuntado: %s %s de %s salen a ERP10%s.', v_n, case when v_n = 1 then 'factura' else 'facturas' end,
                    to_char(v_ini, 'MM/YYYY'), case when p_via = 'excel' then ' en ' || btrim(p_fichero ->> 'nombre') else ' por la API' end));
end;
$$;
comment on function public.conta_erp10_libro_apuntar(uuid, date, text, jsonb, jsonb, text) is
  'SAL1 · Apunta lo que sale a ERP10 del libro de ingresos (el Excel o la API), en una transacción: la salida y cada factura con la huella de su fila. Para sin apuntar nada si una factura no es de la empresa, es un borrador, no es del mes, ya salió o ERP10 ya la tiene. Solo un administrador.';
revoke all on function public.conta_erp10_libro_apuntar(uuid, date, text, jsonb, jsonb, text) from public, anon;
grant execute on function public.conta_erp10_libro_apuntar(uuid, date, text, jsonb, jsonb, text) to authenticated, service_role;

-- 4 · Deshacer una salida que no se importó ------------------------------------------------------------------------------
create or replace function public.conta_erp10_libro_retirar(p_salida uuid, p_motivo text, p_quien_nombre text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_s public.conta_erp10_libro_salida;
  v_ya text;
  v_quien text;
  v_n int;
begin
  select * into v_s from public.conta_erp10_libro_salida where id = p_salida;
  if v_s.id is null or not public.belongs_to_account(v_s.account_id) then
    raise exception 'Esa salida no está.' using errcode = 'P0002';
  end if;
  if not public.current_user_is_admin_of(v_s.account_id) then
    raise exception 'Solo un administrador de la cuenta deshace una salida a ERP10.' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_motivo, ''))) < 3 then
    raise exception 'Di por qué se deshace (por ejemplo, «no se llegó a importar»).' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('conta_erp10_libro:' || v_s.company_id, 0));
  select * into v_s from public.conta_erp10_libro_salida where id = p_salida for update;
  if v_s.retirada_en is not null then
    raise exception 'Esa salida ya se deshizo el %.', to_char(v_s.retirada_en at time zone 'Europe/Madrid', 'DD/MM/YYYY HH24:MI') using errcode = '23514';
  end if;
  -- Si ERP10 ya tiene alguna, se importó: no se deshace.
  select string_agg(f.numero, ', ' order by f.numero) into v_ya
    from public.conta_erp10_libro_salida_factura f
   where f.salida_id = v_s.id and f.estado = 'salida'
     and exists (select 1 from public.conta_estimacion_erp10 k where k.documento_id = f.invoice_id and k.tipo = 'emitida' and k.company_id = v_s.company_id);
  if v_ya is not null then
    raise exception 'ERP10 ya tiene % de esta salida: se importó y no se puede deshacer.', v_ya using errcode = '23514';
  end if;

  v_quien := nullif(btrim(coalesce(p_quien_nombre, public.conta_nombre_actor(), '')), '');
  update public.conta_erp10_libro_salida_factura set estado = 'retirada' where salida_id = v_s.id and estado = 'salida';
  get diagnostics v_n = row_count;
  update public.conta_erp10_libro_salida
     set retirada_en = now(), retirada_por = auth.uid(), retirada_por_nombre = v_quien, retirada_motivo = btrim(p_motivo)
   where id = v_s.id;
  return jsonb_build_object('salida', v_s.id, 'facturas', v_n,
    'texto', format('Deshecha: %s de %s %s a estar por salir.', case when v_n = 1 then '1 factura' else v_n || ' facturas' end,
                    to_char(v_s.mes, 'MM/YYYY'), case when v_n = 1 then 'vuelve' else 'vuelven' end));
end;
$$;
comment on function public.conta_erp10_libro_retirar(uuid, text, text) is
  'SAL1 · Deshace una salida a ERP10 del libro de ingresos que no se llegó a importar: sus facturas vuelven a estar por salir. Pide motivo. No deja si ERP10 ya tiene alguna de ellas. Solo un administrador.';
revoke all on function public.conta_erp10_libro_retirar(uuid, text, text) from public, anon;
grant execute on function public.conta_erp10_libro_retirar(uuid, text, text) to authenticated, service_role;
