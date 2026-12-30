-- supabase/migrations/20261231T0010_ygm108_sim1_simulacro.sql
--
-- SIM1 · SIMULACRO DE INSPECCIÓN (Julio, 30/12). Sumied hace de inspector con cada cliente: mira en lo que ya tiene (modelos, facturas, libro de IVA,
-- banco, nóminas, contratos, documentos) y dice qué falta. SOLO AÑADE. No envía nada a nadie, no crea tareas solo y no toca ningún libro.
--
--   1. conta_cyn_simulacro: el último resultado de cada cliente. Una clave por comprobación: {"n": cuántos, "eur": importe, "ej": hasta 5 ejemplos}. Si una
--      comprobación no se ha podido hacer (sin libros, sin nóminas) va {"n": null}: nunca pasa por «está bien».
--   2. conta_cyn_simulacro_nota: lo que dice una persona de una comprobación: «lo tiene» o «no aplica», con su motivo. Si después aparecen más, vuelve a salir.
--   3. conta_cyn_simulacro_pasar: lo pasa una persona a los clientes que elija. conta_cyn_simulacro_noche: el reloj, de madrugada, por tandas; cada cliente, una
--      vez a la semana.
--   4. conta_cyn_simulacro_lista: lo que pinta la pantalla.
--
-- Se mira desde el 1 de enero de hace cuatro años (la prescripción, art. 66 de la Ley 58/2003).
-- Nada en el camino del pedido. Se puede pasar dos veces.
-- Vuelta atrás: supabase/vuelta-atras/20261231T0010_ygm108_sim1_simulacro.down.sql

create table if not exists public.conta_cyn_simulacro (
  party_id    uuid primary key references public.party(id) on delete cascade,
  account_id  uuid not null references public.accounts(id) on delete cascade,
  company_id  uuid references public.company(id) on delete set null,
  huecos      jsonb not null default '{}'::jsonb check (jsonb_typeof(huecos) = 'object'),
  hecho_at    timestamptz not null default now(),
  hecho_por   uuid,
  fallo       text check (fallo is null or length(fallo) <= 300)
);
comment on table public.conta_cyn_simulacro is 'SIM1 · El último simulacro de inspección de cada cliente: por comprobación, cuántos huecos, su importe y ejemplos. n nulo = no se ha podido mirar.';
create index if not exists conta_cyn_simulacro_cuenta_idx on public.conta_cyn_simulacro (account_id, hecho_at);

create table if not exists public.conta_cyn_simulacro_nota (
  party_id    uuid not null references public.party(id) on delete cascade,
  clave       text not null check (clave ~ '^[a-z0-9_]{3,40}$'),
  account_id  uuid not null references public.accounts(id) on delete cascade,
  que         text not null check (que in ('lo_tiene', 'no_aplica')),
  n           integer,
  motivo      text check (motivo is null or length(motivo) <= 500),
  por         uuid default auth.uid(),
  at          timestamptz not null default now(),
  primary key (party_id, clave)
);
comment on table public.conta_cyn_simulacro_nota is 'SIM1 · Lo que una persona ha dicho de una comprobación del simulacro. n: cuántos huecos había entonces; si hay más, vuelve a salir.';
create index if not exists conta_cyn_simulacro_nota_cuenta_idx on public.conta_cyn_simulacro_nota (account_id);

do $$ declare t text; begin
  foreach t in array array['conta_cyn_simulacro', 'conta_cyn_simulacro_nota'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_ver', t);
    execute format('create policy %I on public.%I for select to authenticated using (account_id = any ((select public.current_user_account_ids())::uuid[]))', t || '_ver', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

-- Los clientes a los que se les pasa: los activos del despacho, menos los de solo renta (no llevan libros ni modelos con nosotros).
create or replace function public._conta_cyn_prevenir_clientes(p_cuenta uuid) returns table (party_id uuid, nombre text, nif text, company_id uuid)
language sql stable security definer set search_path = public as $$
  select p.id, btrim(p.name), p.tax_id, d.company_id
    from public.conta_crm_cliente_estado e
    join public.party p on p.id = e.party_id and p.account_id = e.account_id and p.archived_at is null
    left join public.conta_despacho_empresa d on d.account_id = e.account_id and d.party_id = e.party_id
   where e.account_id = p_cuenta and e.estado = 'activo' and not e.solo_renta
$$;

-- Lo que encuentra en un cliente. Solo lee.
create or replace function public._conta_cyn_simulacro_mirar(p_cuenta uuid, p_party uuid) returns jsonb
language plpgsql stable security definer set search_path = public set jit = off as $$
declare
  v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  v_desde date := make_date(extract(year from now() at time zone 'Europe/Madrid')::int - 4, 1, 1);
  c uuid; r jsonb := '{}'; x jsonb; v_modelos text[]; v_sin constant jsonb := '{"n": null}';
begin
  -- La empresa de contabilidad, solo si es de esta cuenta (regla 9).
  select co.id into c from public.conta_despacho_empresa d join public.company co on co.id = d.company_id and co.account_id = p_cuenta
   where d.account_id = p_cuenta and d.party_id = p_party;

  -- ── Quién responde ──
  r := r || jsonb_build_object('representacion', jsonb_build_object('n', case when
      exists (select 1 from public.conta_cyn_apoderamiento a where a.account_id = p_cuenta and a.party_id = p_party and a.organismo in ('aeat', 'rea') and a.estado = 'vigente' and coalesce(a.hasta, v_hoy) >= v_hoy)
      or exists (select 1 from public.conta_cyn_certificado k where k.account_id = p_cuenta and k.party_id = p_party and k.baja is null and k.caduca_el >= v_hoy) then 0 else 1 end));
  select jsonb_build_object('n', count(*), 'ej', coalesce(jsonb_agg(z.t order by z.i) filter (where z.i <= 5), '[]')) into x from (
    select row_number() over (order by coalesce(n.plazo_hasta, n.abrir_hasta::date)) i,
           n.organismo || ' · ' || n.asunto || ' · ' || case when n.estado = 'abierta' then 'había que contestar antes del ' || to_char(n.plazo_hasta, 'DD/MM/YYYY') else 'se pasó el plazo para abrirla' end t
      from public.conta_cyn_notificacion n where n.account_id = p_cuenta and n.party_id = p_party
       and ((n.estado = 'abierta' and n.plazo_hasta < v_hoy) or (n.estado = 'sin_abrir' and n.abrir_hasta < now()))) z;
  r := r || jsonb_build_object('cartas_vencidas', x);
  -- Los documentos que pide el despacho a sus clientes (escritura, DNI, alta censal…).
  select case when count(*) = 0 then v_sin else jsonb_build_object('n', count(*) filter (where e.estado <> 'tiene'),
           'ej', coalesce(jsonb_agg(e.nombre || case when e.estado = 'caducado' then ' (caducado)' when e.estado = 'pedido' then ' (ya pedido)' else '' end order by e.orden, e.nombre) filter (where e.estado <> 'tiene'), '[]')) end
    into x from public._conta_crm_doc_estado(p_cuenta, p_party) e;
  r := r || jsonb_build_object('documentos', x);

  -- ── Los modelos ──
  select array_agg(distinct m.form_code) into v_modelos from public.conta_crm_cliente_modelo m where m.account_id = p_cuenta and m.party_id = p_party and m.valid_to is null;
  r := r || jsonb_build_object('sin_modelos', jsonb_build_object('n', case when v_modelos is null then 1 else 0 end));
  if v_modelos is null then r := r || jsonb_build_object('modelos', v_sin);
  else
    select jsonb_build_object('n', count(*), 'ej', coalesce(jsonb_agg('Modelo ' || o.form_code || ' · ' || o.periodo || ' de ' || o.ejercicio || ' · venció el ' || to_char(o.presentacion, 'DD/MM/YYYY')
             order by o.presentacion) filter (where o.i <= 5), '[]')) into x
      from (select v.*, row_number() over (order by v.presentacion) i from public.conta_crm_obligaciones_vencen(p_cuenta, array[p_party], v_hoy, 0) v
             where v.presentacion < v_hoy and coalesce(v.estado, 'pendiente') in ('pendiente', 'preparada')) o;
    r := r || jsonb_build_object('modelos', x);
  end if;

  if c is null then
    return r || jsonb_build_object('recibidas_sin_pdf', v_sin, 'recibidas_sin_datos', v_sin, 'recibidas_repetidas', v_sin, 'recibidas_sin_apuntar', v_sin, 'numeracion', v_sin,
      'efectivo', v_sin, 'banco_sin_explicar', v_sin, 'retenciones_sin_modelo', v_sin, 'intracomunitarias_sin_349', v_sin, 'nominas_sin_pdf', v_sin, 'contratos_vencidos', v_sin);
  end if;

  -- ── Las facturas recibidas ── (las de Sumied y, en las sociedades traídas de otro programa, las que solo están en el libro de IVA)
  with f as materialized (
    select i.id, coalesce(nullif(btrim(i.issuer_name), ''), s.name, 'Proveedor sin nombre') quien, coalesce(nullif(btrim(i.issuer_tax_id), ''), s.tax_id) nif, i.invoice_number numero, i.number_key clave,
           i.invoice_date fecha, coalesce(i.grand_total, 0) total, coalesce(i.tax_total, 0) iva, i.status, i.supplier_id, i.not_duplicate_confirmed_at confirmada,
           coalesce(btrim(i.raw_document_url), '') <> ''
             or exists (select 1 from public.conta_recibida_pdf p where p.invoice_id = i.id and p.storage_path is not null)
             or exists (select 1 from public.conta_estimacion_erp10_pdf p where p.documento_id = i.id and p.estado = 'guardado')
             or (i.journal_entry_id is not null and exists (select 1 from public.journal_entry_document p where p.entry_id = i.journal_entry_id)) papel
      from public.supplier_invoice i left join public.supplier s on s.id = i.supplier_id and s.account_id = p_cuenta
     where i.company_id = c and i.account_id = p_cuenta and i.status not in ('descartada', 'anulada') and coalesce(i.invoice_date, i.created_at::date) >= v_desde
    union all
    select null, coalesce(nullif(btrim(max(b.counterpart_name)), ''), 'Proveedor sin nombre'), max(b.counterpart_tax_id), max(coalesce(b.number, b.received_number)), null, min(b.issue_date),
           sum(coalesce(b.total, b.tax_base + b.tax_amount, 0)), sum(coalesce(b.deductible_amount, 0)), 'libro', null, null,
           bool_or(coalesce(btrim(e.document_url), '') <> '') or exists (select 1 from public.journal_entry_document p where p.entry_id = b.entry_id)
      from public.vat_book_entry b join public.journal_entry e on e.id = b.entry_id and e.voided_at is null
     where b.company_id = c and b.account_id = p_cuenta and b.book in ('received', 'investment') and b.voided_at is null and b.issue_date >= v_desde
       and not exists (select 1 from public.supplier_invoice i where i.journal_entry_id = b.entry_id)
     group by b.entry_id
  ), t as (
    select f.*, f.quien || coalesce(' · ' || f.numero, ' · sin número') || coalesce(' · ' || to_char(f.fecha, 'DD/MM/YYYY'), '') || ' · ' || replace(to_char(f.total, 'FM999999990.00'), '.', ',') || ' €' texto from f
  ), rep as (
    select min(quien) quien, min(numero) numero, count(*) veces, max(total) total from t
     where supplier_id is not null and clave is not null and confirmada is null and total <> 0 group by supplier_id, clave, round(total * 100) having count(*) > 1
  )
  select case when not exists (select 1 from t) then jsonb_build_object('recibidas_sin_pdf', v_sin, 'recibidas_sin_datos', v_sin, 'recibidas_repetidas', v_sin, 'recibidas_sin_apuntar', v_sin)
    else jsonb_build_object(
      'recibidas_sin_pdf', (select jsonb_build_object('n', count(*), 'eur', coalesce(sum(iva), 0), 'de', (select count(*) from t), 'ej', coalesce(jsonb_agg(texto order by i) filter (where i <= 5), '[]'))
                              from (select t.*, row_number() over (order by total desc) i from t where not papel) z),
      'recibidas_sin_datos', (select jsonb_build_object('n', count(*), 'eur', coalesce(sum(iva), 0), 'ej', coalesce(jsonb_agg(texto || case when nif is null then ' · sin NIF' else ' · sin número' end order by i) filter (where i <= 5), '[]'))
                                from (select t.*, row_number() over (order by iva desc) i from t where iva > 0 and (nif is null or coalesce(btrim(numero), '') = '')) z),
      'recibidas_repetidas', (select jsonb_build_object('n', coalesce(sum(veces - 1), 0), 'eur', coalesce(sum(total * (veces - 1)), 0),
                                       'ej', coalesce(jsonb_agg(quien || ' · ' || coalesce(numero, '') || ' · ' || veces || ' veces' order by i) filter (where i <= 5), '[]'))
                                from (select rep.*, row_number() over (order by total desc) i from rep) z),
      'recibidas_sin_apuntar', (select jsonb_build_object('n', count(*), 'eur', coalesce(sum(total), 0), 'ej', coalesce(jsonb_agg(texto order by i) filter (where i <= 5), '[]'))
                                  from (select t.*, row_number() over (order by fecha nulls first) i from t where status in ('borrador', 'en_revision', 'con_discrepancias') and coalesce(fecha, v_desde) < v_hoy - 60) z)) end
    into x;
  r := r || x;

  -- ── Las facturas emitidas ── Los números que faltan entre el primero y el último de cada serie y año.
  with s as (
    select series_code, fiscal_year, min(number) a, max(number) z, count(distinct number) n from public.customer_invoice
     where company_id = c and account_id = p_cuenta and status <> 'borrador' and number is not null and fiscal_year >= extract(year from v_desde) group by 1, 2
  ), h as (
    select s.*, (z - a + 1 - n) faltan, (select string_agg(q.g::text, ', ' order by q.g) from (select g from generate_series(s.a, s.z) g
                where s.z - s.a < 20000 and not exists (select 1 from public.customer_invoice i where i.company_id = c and i.series_code = s.series_code and i.fiscal_year = s.fiscal_year and i.number = g and i.status <> 'borrador')
                order by g limit 5) q) cuales
      from s where z - a + 1 > n
  )
  select case when not exists (select 1 from s) then v_sin else jsonb_build_object('n', (select coalesce(sum(faltan), 0) from h),
           'ej', coalesce((select jsonb_agg('Serie ' || series_code || ' de ' || fiscal_year || ' · ' || faltan || case when faltan = 1 then ' número: ' else ' números: ' end || coalesce(cuales, '') || case when faltan > 5 then '…' else '' end
                                            order by faltan desc) from (select * from h order by faltan desc limit 5) h), '[]')) end into x;
  r := r || jsonb_build_object('numeracion', x);

  -- ── Efectivo ── Un pago o cobro en efectivo de 1.000 € o más con una empresa o un profesional de por medio (art. 7 de la Ley 7/2012).
  with p as (
    select coalesce(nullif(btrim(i.issuer_name), ''), 'Factura recibida') || coalesce(' · ' || i.invoice_number, '') quien, sum(q.amount) eur
      from public.supplier_invoice_payment q join public.supplier_invoice i on i.id = q.invoice_id
     where q.company_id = c and q.account_id = p_cuenta and q.method in ('cash', 'efectivo') and q.paid_on >= v_desde group by i.id having sum(q.amount) >= 1000
    union all
    select coalesce(nullif(btrim(i.issuer_name), ''), 'Factura recibida') || coalesce(' · ' || i.invoice_number, ''), i.grand_total from public.supplier_invoice i
     where i.company_id = c and i.account_id = p_cuenta and i.paid_method = 'cash' and i.grand_total >= 1000 and i.paid_at >= v_desde and i.status not in ('descartada', 'anulada')
       and not exists (select 1 from public.supplier_invoice_payment q where q.invoice_id = i.id)
    union all
    select 'Factura emitida ' || coalesce(i.number_text, ''), sum(q.amount) from public.customer_invoice_payment q join public.customer_invoice i on i.id = q.invoice_id
     where q.company_id = c and q.account_id = p_cuenta and q.method in ('cash', 'efectivo') and q.paid_on >= v_desde group by i.id having sum(q.amount) >= 1000
  )
  select jsonb_build_object('n', count(*), 'eur', coalesce(sum(eur), 0), 'ej', coalesce(jsonb_agg(quien || ' · ' || replace(to_char(eur, 'FM999999990.00'), '.', ',') || ' €' order by i) filter (where i <= 5), '[]'))
    into x from (select p.*, row_number() over (order by eur desc) i from p) z;
  if (x ->> 'n')::int = 0 and not exists (select 1 from public.supplier_invoice_payment q where q.company_id = c)
     and not exists (select 1 from public.customer_invoice_payment q where q.company_id = c)
     and not exists (select 1 from public.supplier_invoice i where i.company_id = c and i.paid_method is not null) then x := v_sin; end if;
  r := r || jsonb_build_object('efectivo', x);

  -- ── El banco ── Movimientos de hace más de 60 días sin explicar.
  select case when count(*) = 0 then v_sin else jsonb_build_object('n', count(*) filter (where b.sin), 'eur', coalesce(sum(abs(b.amount)) filter (where b.sin), 0), 'de', count(*)) end into x
    from (select m.amount, m.status in ('pendiente', 'propuesto', 'por_aclarar', 'posible_repetido') and m.op_date < v_hoy - 60 sin
            from public.bank_movement m where m.company_id = c and m.account_id = p_cuenta and m.op_date >= v_desde) b;
  if x ->> 'n' is not null and (x ->> 'n')::int > 0 then
    x := x || jsonb_build_object('ej', (select jsonb_agg(to_char(q.op_date, 'DD/MM/YYYY') || ' · ' || left(coalesce(nullif(btrim(q.clean_concept), ''), q.bank_concept, 'Sin concepto'), 80) || ' · ' || replace(to_char(q.amount, 'FM999999990.00'), '.', ',') || ' €')
      from (select m.* from public.bank_movement m where m.company_id = c and m.account_id = p_cuenta and m.op_date between v_desde and v_hoy - 61
              and m.status in ('pendiente', 'propuesto', 'por_aclarar', 'posible_repetido') order by abs(m.amount) desc limit 5) q));
  end if;
  r := r || jsonb_build_object('banco_sin_explicar', x);

  -- ── Lo que no cuadra entre sus facturas y sus modelos ── Solo si sus modelos están apuntados.
  if v_modelos is null then r := r || jsonb_build_object('retenciones_sin_modelo', v_sin, 'intracomunitarias_sin_349', v_sin);
  else
    select jsonb_build_object('n', count(*), 'eur', coalesce(sum(z.ret), 0), 'ej', coalesce(jsonb_agg(z.t order by z.i) filter (where z.i <= 5), '[]')) into x from (
      select i.withholding_amount ret, row_number() over (order by i.withholding_amount desc) i,
             coalesce(nullif(btrim(i.issuer_name), ''), 'Proveedor') || coalesce(' · ' || i.invoice_number, '') || ' · retención que va en el modelo ' || w.filed_in t
        from public.supplier_invoice i join public.withholding_rate w on w.id = i.withholding_rate_id
       where i.company_id = c and i.account_id = p_cuenta and i.status not in ('descartada', 'anulada') and i.withholding_amount > 0 and w.filed_in in ('111', '115')
         and i.invoice_date >= greatest(v_desde, make_date(extract(year from v_hoy)::int - 1, 1, 1)) and not w.filed_in = any (v_modelos)) z;
    r := r || jsonb_build_object('retenciones_sin_modelo', x);
    select jsonb_build_object('n', count(*), 'eur', coalesce(sum(z.total), 0), 'ej', coalesce(jsonb_agg(z.t order by z.i) filter (where z.i <= 5), '[]')) into x from (
      select i.grand_total total, row_number() over (order by i.grand_total desc) i, coalesce(nullif(btrim(i.issuer_name), ''), 'Proveedor') || coalesce(' · ' || i.invoice_number, '') || coalesce(' · ' || to_char(i.invoice_date, 'DD/MM/YYYY'), '') t
        from public.supplier_invoice i where i.company_id = c and i.account_id = p_cuenta and i.status not in ('descartada', 'anulada') and i.vat_operation in ('intra_bienes', 'intra_servicios')
         and i.invoice_date >= greatest(v_desde, make_date(extract(year from v_hoy)::int - 1, 1, 1)) and not '349' = any (v_modelos)) z;
    r := r || jsonb_build_object('intracomunitarias_sin_349', x);
  end if;

  -- ── Laboral ──
  select case when count(*) = 0 then v_sin else jsonb_build_object('n', count(*) filter (where n.pdf_ruta is null), 'de', count(*)) end into x
    from public.lab_nomina_cegid n where n.company_id = c and n.account_id = p_cuenta and make_date(n.anio, n.mes, 1) >= v_desde;
  r := r || jsonb_build_object('nominas_sin_pdf', x);
  select case when count(*) = 0 then v_sin else jsonb_build_object('n', count(*) filter (where k.fecha_fin_prevista < v_hoy),
           'ej', coalesce(jsonb_agg('Contrato ' || coalesce(k.clave, 'sin clave') || ' desde el ' || coalesce(to_char(k.fecha_alta, 'DD/MM/YYYY'), '¿?') || ' · acababa el ' || to_char(k.fecha_fin_prevista, 'DD/MM/YYYY')) filter (where k.fecha_fin_prevista < v_hoy and k.i <= 5), '[]')) end into x
    from (select q.*, row_number() over (order by q.fecha_fin_prevista nulls last) i from public.lab_contrato q where q.company_id = c and q.account_id = p_cuenta and q.fecha_baja is null) k;
  return r || jsonb_build_object('contratos_vencidos', x);
end $$;

create or replace function public._conta_cyn_simulacro_guardar(p_cuenta uuid, p_party uuid, p_company uuid, p_por uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v jsonb; v_fallo text;
begin
  begin v := public._conta_cyn_simulacro_mirar(p_cuenta, p_party);
  exception when others then v_fallo := left(sqlerrm, 300); end;
  -- Si falla, se dice y se conserva lo último que se supo.
  insert into public.conta_cyn_simulacro as s (party_id, account_id, company_id, huecos, hecho_at, hecho_por, fallo)
  values (p_party, p_cuenta, p_company, coalesce(v, '{}'), now(), p_por, v_fallo)
  on conflict (party_id) do update set account_id = excluded.account_id, company_id = excluded.company_id, hecho_at = excluded.hecho_at, hecho_por = excluded.hecho_por, fallo = excluded.fallo,
    huecos = case when excluded.fallo is null then excluded.huecos else s.huecos end;
end $$;

-- Lo pasa una persona. Hasta 25 de una vez, para no llegar al límite de tiempo: la pantalla sigue con los demás.
create or replace function public.conta_cyn_simulacro_pasar(p_cuenta uuid, p_clientes uuid[]) returns integer
language plpgsql security definer set search_path = public as $$
declare k record; n int := 0;
begin
  if auth.uid() is null or not public.belongs_to_account(p_cuenta) then raise exception 'Ese despacho no es tuyo.' using errcode = '42501'; end if;
  if coalesce(cardinality(p_clientes), 0) not between 1 and 25 then raise exception 'Se pasa a entre 1 y 25 clientes de una vez.' using errcode = '22023'; end if;
  for k in select * from public._conta_cyn_prevenir_clientes(p_cuenta) x where x.party_id = any (p_clientes) loop
    perform public._conta_cyn_simulacro_guardar(p_cuenta, k.party_id, k.company_id, auth.uid()); n := n + 1;
  end loop;
  return n;
end $$;

-- El reloj: los que hace más de seis días que no se miran, primero los que nunca. Para a los 40 segundos y la pasada siguiente sigue.
create or replace function public.conta_cyn_simulacro_noche(p_tope integer default 80) returns integer
language plpgsql security definer set search_path = public as $$
declare k record; n int := 0; v_t timestamptz := clock_timestamp();
begin
  if auth.uid() is not null then raise exception 'La pasada de la noche la hace el servidor.' using errcode = '42501'; end if;
  for k in select a.account_id, x.* from (select distinct account_id from public.conta_despacho_empresa) a cross join lateral public._conta_cyn_prevenir_clientes(a.account_id) x
             left join public.conta_cyn_simulacro s on s.party_id = x.party_id
            where s.party_id is null or s.hecho_at < now() - interval '6 days' order by s.hecho_at nulls first, x.party_id limit greatest(1, least(p_tope, 500)) loop
    exit when clock_timestamp() - v_t > interval '40 seconds';
    perform public._conta_cyn_simulacro_guardar(k.account_id, k.party_id, k.company_id, null); n := n + 1;
  end loop;
  return n;
end $$;

-- La lista de la pantalla (y, con un cliente, su ficha).
create or replace function public.conta_cyn_simulacro_lista(p_cuenta uuid, p_party uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public set jit = off as $$
begin
  if not public.belongs_to_account(p_cuenta) then raise exception 'Ese despacho no es tuyo.' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('party_id', x.party_id, 'cliente', x.nombre, 'nif', x.nif, 'con_libros', x.company_id is not null,
      'responsable_id', q.user_id, 'responsable', case when q.user_id is not null then public._conta_crm_persona_nombre(p_cuenta, q.user_id) end,
      'hecho_at', s.hecho_at, 'fallo', s.fallo, 'huecos', coalesce(s.huecos, '{}'),
      'notas', coalesce((select jsonb_object_agg(n.clave, jsonb_build_object('que', n.que, 'n', n.n, 'motivo', n.motivo, 'por', public._conta_crm_persona_nombre(p_cuenta, n.por), 'at', n.at))
                           from public.conta_cyn_simulacro_nota n where n.party_id = x.party_id), '{}')) order by x.nombre, x.party_id)
    from public._conta_cyn_prevenir_clientes(p_cuenta) x
    left join public.conta_cyn_simulacro s on s.party_id = x.party_id
    left join lateral public.conta_crm_responsable_de(p_cuenta, x.party_id, 'fiscal') q on true
   where p_party is null or x.party_id = p_party), '[]');
end $$;

-- Lo que dice una persona de una comprobación. Con p_que nulo, lo quita.
create or replace function public.conta_cyn_simulacro_decir(p_cuenta uuid, p_party uuid, p_clave text, p_que text, p_motivo text default null) returns text
language plpgsql security definer set search_path = public as $$
declare v_n int;
begin
  if auth.uid() is null or not public.belongs_to_account(p_cuenta) then raise exception 'Ese despacho no es tuyo.' using errcode = '42501'; end if;
  if not exists (select 1 from public.party p where p.id = p_party and p.account_id = p_cuenta) then raise exception 'Ese cliente no es de tu despacho.' using errcode = '42501'; end if;
  if p_que is null then
    delete from public.conta_cyn_simulacro_nota where party_id = p_party and clave = p_clave;
    return 'Vuelve a contar como pendiente.';
  end if;
  if p_que = 'no_aplica' and nullif(btrim(coalesce(p_motivo, '')), '') is null then raise exception 'Di por qué no aplica: lo leerá quien lo mire después.' using errcode = '22023'; end if;
  select (s.huecos -> p_clave ->> 'n')::int into v_n from public.conta_cyn_simulacro s where s.party_id = p_party;
  insert into public.conta_cyn_simulacro_nota (party_id, clave, account_id, que, n, motivo, por, at)
  values (p_party, p_clave, p_cuenta, p_que, v_n, nullif(btrim(p_motivo), ''), auth.uid(), now())
  on conflict (party_id, clave) do update set que = excluded.que, n = excluded.n, motivo = excluded.motivo, por = excluded.por, at = excluded.at;
  return case p_que when 'lo_tiene' then 'Apuntado: lo tiene.' else 'Apuntado: no aplica a este cliente.' end;
end $$;

revoke all on function public._conta_cyn_prevenir_clientes(uuid), public._conta_cyn_simulacro_mirar(uuid, uuid), public._conta_cyn_simulacro_guardar(uuid, uuid, uuid, uuid), public.conta_cyn_simulacro_noche(integer) from public, anon, authenticated;
grant execute on function public._conta_cyn_prevenir_clientes(uuid), public._conta_cyn_simulacro_mirar(uuid, uuid), public._conta_cyn_simulacro_guardar(uuid, uuid, uuid, uuid), public.conta_cyn_simulacro_noche(integer) to service_role;
revoke all on function public.conta_cyn_simulacro_pasar(uuid, uuid[]), public.conta_cyn_simulacro_lista(uuid, uuid), public.conta_cyn_simulacro_decir(uuid, uuid, text, text, text) from public, anon;
grant execute on function public.conta_cyn_simulacro_pasar(uuid, uuid[]), public.conta_cyn_simulacro_lista(uuid, uuid), public.conta_cyn_simulacro_decir(uuid, uuid, text, text, text) to authenticated;

-- De 02:00 a 02:55 UTC, cada 5 minutos: con 80 por pasada caben todos los clientes en una noche y no compite con nada.
do $$ begin
  if to_regclass('cron.job') is not null then
    if exists (select 1 from cron.job where jobname = 'conta-cyn-simulacro') then perform cron.unschedule('conta-cyn-simulacro'); end if;
    perform cron.schedule('conta-cyn-simulacro', '*/5 2 * * *', $cron$select public.conta_cyn_simulacro_noche()$cron$);
  end if;
end $$;

do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
