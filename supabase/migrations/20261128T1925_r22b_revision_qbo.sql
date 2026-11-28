-- supabase/migrations/20261128T1925_r22b_revision_qbo.sql
--
-- R22 · PR 2 · «Revisar las N facturas» con botones (Julio, 28/11). En la revisión del paso 4 de «Facturar el mes»,
-- cada factura tiene «Está bien» y «Hay un error» (con una frase); cuando todas están revisadas y ninguna tiene error,
-- «Todo correcto: QBO da el visto bueno» escribe el MISMO visto bueno del paso 4 (conta_factura_visto_bueno, la 1826
-- del R21), que es el que usará el R23 para emitir. Aquí, solo lo que hace falta guardar y no existía:
--
--   1 · conta_factura_revision (AÑADE): lo que se dice de cada factura. Una fila por factura revisada (empresa, mes,
--       serie y cliente de Cegid), con el total que tenía al revisarla, el estado («bien» o «error»), la frase del
--       error, quién y cuándo. Uno vivo por factura; volver a revisarla sustituye al anterior, que queda guardado
--       (sustituido_*), como el visto bueno. Lo marcado como error sale en Pendientes.
--   2 · conta_factura_revisar: «Está bien» y «Hay un error». Solo quien puede en la gestoría (_conta_gestoria_puede).
--   3 · conta_factura_revision_todo_correcto: «Todo correcto: QBO da el visto bueno». Solo si están revisadas como
--       «bien» exactamente las N facturas que dice la pantalla, con su total, y ninguna con error; entonces da el visto
--       bueno con conta_factura_visto_bueno_dar (la del R21, sin cambiarla).
--
-- Solo añade (una tabla y dos funciones nuevas; se puede pasar dos veces). No toca el visto bueno ni sus funciones, ni
-- lo mandado a Cegid, ni las facturas. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261128T1925_r22b_revision_qbo.down.sql

-- 1 · Lo que se dice de cada factura
create table if not exists public.conta_factura_revision (
  id                 uuid primary key default gen_random_uuid(),
  account_id         uuid not null references public.accounts(id) on delete cascade,
  company_id         uuid not null references public.company(id) on delete cascade,
  mes                date not null check (mes = date_trunc('month', mes)::date),
  serie              text not null check (serie ~ '^[0-9A-Z]{1,5}$'),
  cliente            int not null check (cliente > 0),
  total              numeric(14,2) not null,
  estado             text not null check (estado in ('bien', 'error')),
  frase              text check (frase is null or length(frase) <= 500),
  quien              text,
  quien_id           uuid,
  at                 timestamptz not null default now(),
  sustituido_por     text,
  sustituido_por_id  uuid,
  sustituido_at      timestamptz,
  check ((estado = 'error') = (frase is not null and length(trim(frase)) > 0))
);
create unique index if not exists conta_factura_revision_vivo on public.conta_factura_revision (company_id, mes, serie, cliente) where sustituido_at is null;
create index if not exists conta_factura_revision_empresa on public.conta_factura_revision (company_id, mes);
comment on table public.conta_factura_revision is
  'R22b · «Está bien» / «Hay un error» de cada factura en «Revisar las N facturas» (paso 4 de «Facturar el mes»): el total que tenía al revisarla, el estado, la frase del error, quién y cuándo. Uno vivo por empresa, mes, serie y cliente; el anterior queda sustituido. Lo marcado como error sale en Pendientes.';
alter table public.conta_factura_revision enable row level security;
drop policy if exists conta_factura_revision_leer on public.conta_factura_revision;
create policy conta_factura_revision_leer on public.conta_factura_revision for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_factura_revision from anon;
grant select on public.conta_factura_revision to authenticated;
grant all on public.conta_factura_revision to service_role;

-- 2 · «Está bien» y «Hay un error»
create or replace function public.conta_factura_revisar(p_company uuid, p_mes date, p_serie text, p_cliente int, p_total numeric, p_estado text, p_frase text)
returns jsonb language plpgsql security definer set search_path = public as $revisar$
declare
  v_cuenta uuid := public._conta_gestoria_puede(p_company);
  v_s text := nullif(upper(trim(coalesce(p_serie, ''))), '');
  v_f text := nullif(trim(coalesce(p_frase, '')), '');
  v_id uuid;
begin
  if p_mes is null or p_mes <> date_trunc('month', p_mes)::date then raise exception 'El mes va como el día 1 del mes.' using errcode = '22023'; end if;
  if v_s is null or v_s !~ '^[0-9A-Z]{1,5}$' then raise exception 'Falta la serie.' using errcode = '22023'; end if;
  if coalesce(p_cliente, 0) <= 0 then raise exception 'Falta el cliente de la factura.' using errcode = '22023'; end if;
  if p_total is null then raise exception 'Falta el total de la factura.' using errcode = '22023'; end if;
  if p_estado is null or p_estado not in ('bien', 'error') then raise exception 'La factura está bien o tiene un error.' using errcode = '22023'; end if;
  if p_estado = 'error' and v_f is null then raise exception 'Escribe en una frase qué está mal.' using errcode = '22023'; end if;
  if v_f is not null and length(v_f) > 500 then raise exception 'La frase es demasiado larga: como mucho 500 letras.' using errcode = '22023'; end if;
  update public.conta_factura_revision set sustituido_por = public.conta_nombre_actor(), sustituido_por_id = auth.uid(), sustituido_at = now()
   where company_id = p_company and mes = p_mes and serie = v_s and cliente = p_cliente and sustituido_at is null;
  insert into public.conta_factura_revision (account_id, company_id, mes, serie, cliente, total, estado, frase, quien, quien_id)
  values (v_cuenta, p_company, p_mes, v_s, p_cliente, p_total, p_estado, case when p_estado = 'error' then v_f end, public.conta_nombre_actor(), auth.uid())
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'frase', case when p_estado = 'bien'
    then format('Apuntado: la factura del cliente %s está bien.', p_cliente)
    else format('Apuntado: la factura del cliente %s tiene un error. Sale en Pendientes.', p_cliente) end);
end $revisar$;
comment on function public.conta_factura_revisar(uuid, date, text, int, numeric, text, text) is
  'R22b · «Está bien» / «Hay un error» (con su frase) de una factura en «Revisar las N facturas». Uno vivo por factura; el anterior queda sustituido. Solo quien puede en la gestoría.';

-- 3 · «Todo correcto: QBO da el visto bueno»
create or replace function public.conta_factura_revision_todo_correcto(p_company uuid, p_mes date, p_serie text, p_total numeric, p_facturas int)
returns jsonb language plpgsql security definer set search_path = public as $todo$
declare
  v_s text := nullif(upper(trim(coalesce(p_serie, ''))), '');
  v_bien int; v_total numeric; v_error int;
  r jsonb;
begin
  perform public._conta_gestoria_puede(p_company);
  if p_mes is null or p_mes <> date_trunc('month', p_mes)::date then raise exception 'El mes va como el día 1 del mes.' using errcode = '22023'; end if;
  if v_s is null then raise exception 'Falta la serie.' using errcode = '22023'; end if;
  if p_total is null or coalesce(p_facturas, 0) <= 0 then raise exception 'Faltan el total y el número de facturas.' using errcode = '22023'; end if;
  select count(*) filter (where estado = 'bien'), coalesce(sum(total) filter (where estado = 'bien'), 0), count(*) filter (where estado = 'error')
    into v_bien, v_total, v_error
    from public.conta_factura_revision where company_id = p_company and mes = p_mes and serie = v_s and sustituido_at is null;
  if v_error > 0 then raise exception 'Hay % con error: hasta que se corrijan, QBO no puede dar el visto bueno.', case when v_error = 1 then '1 factura' else v_error || ' facturas' end using errcode = '55000'; end if;
  if v_bien <> p_facturas or v_total <> p_total then
    raise exception 'Faltan facturas por revisar: hay % marcadas como bien, de %.', v_bien, p_facturas using errcode = '55000';
  end if;
  r := public.conta_factura_visto_bueno_dar(p_company, p_mes, v_s, p_total, p_facturas);
  return jsonb_build_object('id', r->>'id', 'frase', format('QBO da el visto bueno a las %s facturas. %s', p_facturas, r->>'frase'));
end $todo$;
comment on function public.conta_factura_revision_todo_correcto(uuid, date, text, numeric, int) is
  'R22b · «Todo correcto: QBO da el visto bueno»: solo si están revisadas como bien las N facturas, con su total, y ninguna con error. Da el visto bueno del paso 4 (conta_factura_visto_bueno_dar).';

revoke all on function public.conta_factura_revisar(uuid, date, text, int, numeric, text, text) from public, anon;
revoke all on function public.conta_factura_revision_todo_correcto(uuid, date, text, numeric, int) from public, anon;
grant execute on function public.conta_factura_revisar(uuid, date, text, int, numeric, text, text) to authenticated;
grant execute on function public.conta_factura_revision_todo_correcto(uuid, date, text, numeric, int) to authenticated;
