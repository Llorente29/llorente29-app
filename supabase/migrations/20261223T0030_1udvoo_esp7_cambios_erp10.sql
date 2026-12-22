-- supabase/migrations/20261223T0030_1udvoo_esp7_cambios_erp10.sql
--
-- ESP7 (Julio, 22/12: «CEGID y SUMIED tienen que tener los mismos datos constantemente») · Lo que alguien CORRIGE o BORRA en ERP10 de algo que
-- Sumied ya tenía. La ESP6 solo ve lo nuevo. Aquí, cada vez que se lee un mes entero, la base compara asiento por asiento:
--   · lo TRAÍDO de ERP10, desde el día de inicio y sin presentar: Sumied se queda igual, solo. Si ha cambiado, el asiento sigue siendo el
--     mismo, con su número y su papel; si allí lo han borrado, se borra. Queda copia de cómo estaba (conta_erp10_cambio_hecho).
--   · todo lo demás se CONSULTA, no se toca: 2025, lo de antes del día de inicio, un trimestre presentado (o cuyo plazo ya pasó), un mes
--     cerrado, lo que salió de Sumied y lo que ya tiene un pago o un banco enganchado.
-- Contra un susto: nada cambia hasta ocho minutos después de verse, y se le vuelve a preguntar a ERP10 por ese documento justo antes; y si de golpe
-- hay más de diez, no se toca ninguno hasta que alguien diga que sí.
--
-- Nace en SOLO MIRAR en todas las empresas, también en las que ya tienen encendida la traída sola (ESP6): compara y lo enseña, y no cambia ningún asiento
-- ni manda correos hasta que un administrador enciende su propia llave (conta_erp10_traida_sola.igualar_cambios) en «Salida a ERP10».
-- AÑADE tres tablas vacías, una columna apagada, sus funciones y un cron de aviso. No cambia ninguna función que exista ni escribe en filas. Nada en el camino del pedido.
-- sin hueco: el asiento que ERP10 ha borrado no se rehace; su serie se renumera y la cadena se reencadena en la misma función.
-- Vuelta atrás: supabase/vuelta-atras/20261223T0030_1udvoo_esp7_cambios_erp10.down.sql (lo ya igualado se queda).

-- ── 1 · Las tablas ──────────────────────────────────────────────────────────────────────────────────────────────────────
alter table public.conta_erp10_traida_sola add column if not exists igualar_cambios boolean not null default false;
comment on column public.conta_erp10_traida_sola.igualar_cambios is 'ESP7 · La llave de igualar solo lo que se corrige o se borra en ERP10. Apagada: solo se mira.';

create table if not exists public.conta_erp10_cambio (
  company_id uuid not null references public.company(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  -- «2026|1|3344»: ejercicio, serie y documento de ERP10.
  clave text not null,
  -- cambiado: está en los dos y no es igual · borrado: ERP10 ya no lo tiene · nuevo: está en ERP10, de antes del día de inicio, y Sumied no lo tiene.
  tipo text not null check (tipo in ('cambiado', 'borrado', 'nuevo')),
  fecha date not null,
  numero text not null,
  -- El de Sumied (sin clave ajena: al igualar un borrado, se va).
  entry_id uuid,
  de_sumied boolean not null default false,
  -- Lo que cambia, en una frase; y lo que suma el asiento en cada lado, en euros.
  que text,
  importe_sumied numeric(14, 2),
  importe_erp10 numeric(14, 2),
  -- La forma de lo que tiene ERP10: si vuelve a cambiar allí, se vuelve a mirar.
  huella text not null,
  -- Hay que preguntarle a ERP10 por ese documento suelto antes de creérselo. Mientras, no se dice a nadie.
  buscar boolean not null default false,
  -- La diferencia está en la factura (su número, su NIF…), no en el asiento.
  por_factura boolean not null default false,
  -- visto · consultar: no se cambia solo, con su porqué · igualado · resuelto: ya son iguales · aceptado: alguien dijo que se queda así.
  estado text not null default 'visto' check (estado in ('visto', 'consultar', 'igualado', 'resuelto', 'aceptado')),
  -- Puede igualarse (solo, o con el botón); si no, el motivo dice por qué.
  se_puede boolean not null default false,
  frenado boolean not null default false,
  motivo text,
  pedido_en timestamptz,
  pedido_por text,
  primero_en timestamptz not null default now(),
  visto_en timestamptz not null default now(),
  mirado_en timestamptz,
  consultado_en timestamptz,
  avisado_en timestamptz,
  igualado_en timestamptz,
  primary key (company_id, clave)
);
create index if not exists conta_erp10_cambio_cuenta on public.conta_erp10_cambio (account_id);
create index if not exists conta_erp10_cambio_abiertos on public.conta_erp10_cambio (company_id, fecha) where estado in ('visto', 'consultar', 'aceptado');
comment on table public.conta_erp10_cambio is 'ESP7 · Lo corregido o borrado en ERP10 de lo que Sumied ya tenía: si se igualó solo, o por qué se consulta.';

create table if not exists public.conta_erp10_cambio_hecho (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.company(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  clave text not null,
  tipo text not null check (tipo in ('cambiado', 'borrado')),
  fecha date not null,
  numero text not null,
  que text,
  importe_antes numeric(14, 2),
  importe_despues numeric(14, 2),
  -- El asiento, sus líneas, su libro de IVA y su factura, como estaban; y como quedan (null si se borró).
  antes jsonb not null,
  despues jsonb,
  pedido_por text,
  hecho_en timestamptz not null default now()
);
create index if not exists conta_erp10_cambio_hecho_empresa on public.conta_erp10_cambio_hecho (company_id, hecho_en desc);
create index if not exists conta_erp10_cambio_hecho_cuenta on public.conta_erp10_cambio_hecho (account_id);
comment on table public.conta_erp10_cambio_hecho is 'ESP7 · Cada asiento de Sumied que se igualó a ERP10, con copia de cómo estaba.';

-- Cuándo se miró en ERP10 la factura de cada asiento traído (su número o su NIF pueden cambiar sin que cambie el asiento).
create table if not exists public.conta_erp10_cambio_factura (
  company_id uuid not null references public.company(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  clave text not null,
  mirada_en timestamptz not null default now(),
  primary key (company_id, clave)
);
create index if not exists conta_erp10_cambio_factura_cuenta on public.conta_erp10_cambio_factura (account_id);
comment on table public.conta_erp10_cambio_factura is 'ESP7 · La última vez que se comparó con ERP10 la factura de un asiento traído.';

alter table public.conta_erp10_cambio enable row level security;
alter table public.conta_erp10_cambio_hecho enable row level security;
alter table public.conta_erp10_cambio_factura enable row level security;
revoke all on table public.conta_erp10_cambio, public.conta_erp10_cambio_hecho, public.conta_erp10_cambio_factura from public, anon, authenticated;
grant select, insert, update, delete on table public.conta_erp10_cambio, public.conta_erp10_cambio_hecho, public.conta_erp10_cambio_factura to service_role;

-- ── 2 · Por qué no se puede igualar solo (null: se puede) ───────────────────────────────────────────────────────────────
create or replace function public._conta_erp10_cambio_fecha_cerrada(p_company uuid, p_fecha date)
returns text
language plpgsql
stable security definer
set search_path = public
as $$
declare v_inicio date := public.conta_dia_de_inicio(p_company); v_iva jsonb; v_fin date; v_plazo date;
begin
  if extract(year from p_fecha) <= 2025 then return format('Es de %s, y eso no se modifica sin preguntar.', extract(year from p_fecha)); end if;
  if v_inicio is null or p_fecha < v_inicio then
    return format('Es del %s, de antes de que Sumied llevara la contabilidad%s.', to_char(p_fecha, 'DD/MM/YYYY'), coalesce(' (' || to_char(v_inicio, 'DD/MM/YYYY') || ')', ''));
  end if;
  v_iva := public.conta_iva_presentado(p_company, p_fecha);
  if v_iva is not null then return format('El IVA del %s de %s ya está presentado.', v_iva->>'periodo', v_iva->>'ejercicio'); end if;
  -- Aunque nadie lo haya apuntado en Sumied: pasado el plazo del trimestre (el 20 del mes siguiente; el cuarto, el 30 de enero), se da por presentado.
  v_fin := (date_trunc('quarter', p_fecha) + interval '3 months')::date - 1;
  v_plazo := case when extract(month from v_fin) = 12 then v_fin + 30 else v_fin + 20 end;
  if (now() at time zone 'Europe/Madrid')::date > v_plazo then
    return format('Es del %sT de %s, y su plazo de presentación ya pasó.', extract(quarter from p_fecha), extract(year from p_fecha));
  end if;
  if exists (select 1 from public.fiscal_period_lock k where k.company_id = p_company and k.month = date_trunc('month', p_fecha)::date and k.reopened_at is null) then
    return format('El mes de %s está cerrado en Sumied.', to_char(p_fecha, 'MM/YYYY'));
  end if;
  return null;
end $$;

create or replace function public._conta_erp10_cambio_por_que(p_company uuid, p_entry uuid, p_de_sumied boolean, p_varios boolean, p_fecha date, p_fecha_erp10 date)
returns text
language plpgsql
stable security definer
set search_path = public
as $$
declare v text; v_e public.journal_entry;
begin
  v := coalesce(public._conta_erp10_cambio_fecha_cerrada(p_company, p_fecha), case when p_fecha_erp10 is not null then public._conta_erp10_cambio_fecha_cerrada(p_company, p_fecha_erp10) end);
  if p_entry is null then return coalesce(v, 'Sumied no lo tiene.'); end if;
  select * into v_e from public.journal_entry where id = p_entry;
  if p_de_sumied or p_varios or v_e.source_type <> 'migrated' then
    return coalesce((select format('Es la factura %s, que se hizo en Sumied: se corrige desde la factura, o en ERP10 si el error está allí.', i.number_text) from public.customer_invoice i where i.entry_id = p_entry limit 1),
                    'Se hizo en Sumied y salió de aquí a ERP10: hay que decidir cuál de los dos está bien.') || coalesce(' ' || v, '');
  end if;
  if v is not null then return v; end if;
  if v_e.fiscal_year_id is distinct from (select y.id from public.fiscal_year y where y.company_id = p_company and coalesce(p_fecha_erp10, p_fecha) between y.starts_on and y.ends_on) then
    return 'En ERP10 ha cambiado de ejercicio.';
  end if;
  select 'En Sumied ' || q.que || ': eso hay que mirarlo antes.' into v from (
    select 'está casado con el banco' as que where exists (select 1 from public.bank_match b where b.journal_entry_id = p_entry)
    union all select 'su factura tiene un pago o un cobro apuntado' where
      exists (select 1 from public.supplier_invoice_payment p join public.supplier_invoice s on s.id = p.invoice_id where s.journal_entry_id = p_entry or p.entry_id = p_entry)
      or exists (select 1 from public.supplier_invoice s where s.journal_entry_id = p_entry and s.payment_entry_id is not null)
      or exists (select 1 from public.customer_invoice_payment p join public.customer_invoice c on c.id = p.invoice_id where c.entry_id = p_entry or p.entry_id = p_entry)
      or exists (select 1 from public.supplier_batch b where b.payment_entry_id = p_entry)
    union all select 'su factura tiene una rectificativa' where exists (select 1 from public.customer_invoice r join public.customer_invoice c on c.id = r.corrects_id where c.entry_id = p_entry)
      or exists (select 1 from public.supplier_invoice r join public.supplier_invoice s on s.id = r.corrects_invoice_id where s.journal_entry_id = p_entry)
    union all select 'es de un bien de inversión' where exists (select 1 from public.investment_good g where g.entry_id = p_entry) or exists (select 1 from public.investment_good_regularization g where g.entry_id = p_entry)
    union all select 'es de un cierre de ejercicio' where exists (select 1 from public.fiscal_year_closing c where p_entry in (c.closing_entry_id, c.regularization_entry_id, c.opening_entry_id))
    union all select 'es el asiento de un modelo' where exists (select 1 from public.tax_return t where p_entry in (t.liquidation_entry_id, t.payment_entry_id))
    union all select 'está en un modelo ya presentado' where exists (select 1 from public.tax_return_line t join public.journal_line l on l.id = t.journal_line_id join public.tax_return r on r.id = t.tax_return_id
                                                                    where l.entry_id = p_entry and (r.filed_at is not null or r.status not in ('pending', 'draft', 'reviewed')))
    union all select 'lo ha corregido una persona' where exists (select 1 from public.journal_correction c where c.entry_id = p_entry)
      or exists (select 1 from public.conta_recibida_modificada m where m.entry_id = p_entry) or exists (select 1 from public.conta_asiento_modificado m where m.entry_id = p_entry)
      or exists (select 1 from public.conta_tesoreria_modificada m where m.entry_id = p_entry)
      or exists (select 1 from public.journal_entry o where o.reverses_entry_id = p_entry or o.voided_by_entry_id = p_entry)
    union all select 'ya se envió fuera' where exists (select 1 from public.external_send x where x.entry_id = p_entry)
  ) q limit 1;
  return v;
end $$;

-- Las que igualan: con la traída sola en marcha y, además, su llave puesta.
create or replace function public._conta_erp10_cambios_vivas()
returns setof public.conta_erp10_traida_sola
language sql
stable security definer
set search_path = public
as $$ select t.* from public._conta_erp10_traida_sola_vivas() t where t.igualar_cambios $$;

-- ── 3 · Comparar ────────────────────────────────────────────────────────────────────────────────────────────────────────
-- p_docs, lo que ERP10 tiene: [{clave, fecha, numero, lineas: [{c, d, h, t}], factura?: {numero, nif, fecha, base, cuota, total}}], en céntimos.
-- Sin p_claves es el mes entero (p_desde a p_hasta): lo que falta se apunta para buscarlo suelto. Con p_claves, son documentos buscados uno a uno: el
-- que no viene en p_docs es que ERP10 no lo tiene. De lo que salió de Sumied se compara lo que queda en cada cuenta y su fecha; de lo traído, además, lo de cada concepto.
create or replace function public.conta_erp10_cambios_comparar(p_company uuid, p_desde date, p_hasta date, p_docs jsonb, p_claves text[] default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cuenta uuid; v_inicio date := public.conta_dia_de_inicio(p_company); r record; v_que text; v_tipo text; v_motivo text; v_huella text; v_distintas text[] := '{}'; v_n int := 0;
  v_buscar boolean; v_por_factura boolean; v_fac text;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if jsonb_typeof(p_docs) is distinct from 'array' then raise exception 'Falta lo que tiene ERP10.' using errcode = '22023'; end if;
  for r in
    with erp as (
      select x->>'clave' as clave, (x->>'fecha')::date as fecha, x->>'numero' as numero, x->'factura' as factura, n.neto, n.importe, d.detalle, n.cuentas
        from jsonb_array_elements(p_docs) x
        cross join lateral (select string_agg(q.c || ':' || q.n, ' ' order by q.c) as neto, coalesce(sum(greatest(q.n, 0)), 0) as importe, jsonb_object_agg(q.c, q.n) as cuentas
                              from (select y->>'c' as c, sum((y->>'d')::bigint - (y->>'h')::bigint) as n from jsonb_array_elements(x->'lineas') y where nullif(y->>'c', '') is not null
                                     group by 1 having sum((y->>'d')::bigint - (y->>'h')::bigint) <> 0) q) n
        -- Por cuenta, concepto y lado: al traerla, una línea de IVA con dos tipos entra partida en dos.
        cross join lateral (select string_agg(q.c || ':' || q.lado || ':' || q.n || ':' || q.t, chr(10) order by q.c, q.lado, q.t) as detalle
                              from (select y->>'c' as c, z.lado, coalesce(y->>'t', '') as t, sum(z.n) as n
                                      from jsonb_array_elements(x->'lineas') y cross join lateral (values ('d', (y->>'d')::bigint), ('h', (y->>'h')::bigint)) z(lado, n)
                                     where nullif(y->>'c', '') is not null and z.n <> 0 group by 1, 2, 3) q) d
    ), suyos as (
      select j.id, j.external_year || '|' || btrim(j.external_series) || '|' || j.external_number as clave, false as de_sumied, j.entry_date
        from public.journal_entry j
       where j.company_id = p_company and j.external_program = 'ERP10' and j.status = 'validado'
         and case when p_claves is null then j.entry_date between p_desde and p_hasta
                  else j.external_year || '|' || btrim(j.external_series) || '|' || j.external_number = any (p_claves) end
      union
      select j.id, coalesce(e.erp10_ejercicio, to_char(j.entry_date, 'YYYY')) || '|' || btrim(e.erp10_serie) || '|' || e.erp10_documento, true, j.entry_date
        from public.conta_erp10_envio e join public.journal_entry j on j.id = e.entry_id
       where e.company_id = p_company and e.estado = 'en_erp10' and e.erp10_documento is not null and e.cambiado_en < now() - interval '30 minutes'
         and j.external_program is null
         and case when p_claves is null then j.entry_date between p_desde and p_hasta
                  else coalesce(e.erp10_ejercicio, to_char(j.entry_date, 'YYYY')) || '|' || btrim(e.erp10_serie) || '|' || e.erp10_documento = any (p_claves) end
    ), lineas as (
      select s.clave, ca.code as c, round(l.debit * 100)::bigint as d, round(l.credit * 100)::bigint as h, coalesce(l.concept, '') as t
        from suyos s join public.journal_line l on l.entry_id = s.id join public.company_account ca on ca.id = l.company_account_id
       where l.debit <> 0 or l.credit <> 0
    ), netos as (
      select q.clave, string_agg(q.c || ':' || q.n, ' ' order by q.c) as neto, coalesce(sum(greatest(q.n, 0)), 0) as importe, jsonb_object_agg(q.c, q.n) as cuentas
        from (select clave, c, sum(d - h) as n from lineas group by 1, 2 having sum(d - h) <> 0) q group by 1
    ), detalles as (
      select q.clave, string_agg(q.c || ':' || q.lado || ':' || q.n || ':' || q.t, chr(10) order by q.c, q.lado, q.t) as detalle
        from (select l.clave, l.c, z.lado, l.t, sum(z.n) as n from lineas l cross join lateral (values ('d', l.d), ('h', l.h)) z(lado, n) where z.n <> 0 group by 1, 2, 3, 4) q group by 1
    ), sumied as (
      select s.clave, (array_agg(s.id order by s.id))[1] as entry_id, count(*) as cuantos, bool_or(s.de_sumied) as de_sumied, min(s.entry_date) as fecha, max(s.entry_date) as fecha_fin
        from suyos s group by 1
    )
    select coalesce(s.clave, e.clave) as clave, s.entry_id, coalesce(s.cuantos, 0) as cuantos, coalesce(s.de_sumied, false) as de_sumied, s.fecha as fecha_s, e.fecha as fecha_e,
           coalesce(e.numero, replace(substr(s.clave, 6), '|', '/')) as numero, n.neto as neto_s, e.neto as neto_e, n.importe as importe_s, e.importe as importe_e,
           n.cuentas as cuentas_s, e.cuentas as cuentas_e, dt.detalle as detalle_s, e.detalle as detalle_e, e.factura, (e.clave is not null) as en_erp10,
           (e.fecha is not null and s.fecha is not null and not (e.fecha between s.fecha and s.fecha_fin)) as otra_fecha
      from sumied s full join erp e on e.clave = s.clave
      left join netos n on n.clave = s.clave left join detalles dt on dt.clave = s.clave
  loop
    v_que := null; v_por_factura := false; v_buscar := false;
    if r.entry_id is null then
      -- Está en ERP10 y Sumied no lo tiene. Lo de después del día de inicio es cosa de la traída sola (ESP6).
      continue when (v_inicio is not null and r.fecha_e >= v_inicio) or public._conta_erp10_traida_sola_esta(p_company, r.clave)
        -- Lo de una carga antigua («diez») está en Sumied, pero no se compara asiento a asiento.
        or exists (select 1 from public.journal_entry j where j.company_id = p_company and j.external_program = 'diez' and j.external_year || '|' || btrim(j.external_series) || '|' || j.external_number = r.clave)
        or exists (select 1 from public.conta_erp10_envio v where v.company_id = p_company and v.estado = 'en_erp10' and v.cobro_documento is not null
                     and to_char(r.fecha_e, 'YYYY') || '|' || btrim(v.cobro_serie) || '|' || v.cobro_documento = r.clave)
        or exists (select 1 from public.conta_erp10_salida_partida p where p.company_id = p_company and p.erp10_documento is not null
                     and to_char(r.fecha_e, 'YYYY') || '|' || btrim(p.erp10_serie) || '|' || p.erp10_documento = r.clave);
      v_tipo := 'nuevo'; v_que := 'Está en ERP10 y Sumied no lo tiene.';
    elsif not r.en_erp10 then
      v_tipo := 'borrado'; v_que := 'ERP10 ya no lo tiene.'; v_buscar := p_claves is null;
    else
      v_tipo := 'cambiado';
      v_que := nullif(concat_ws('; ',
        case when r.otra_fecha then format('la fecha: %s en Sumied, %s en ERP10', to_char(r.fecha_s, 'DD/MM/YYYY'), to_char(r.fecha_e, 'DD/MM/YYYY')) end,
        case when r.neto_s is distinct from r.neto_e then (
          select string_agg(z.t, '; ' order by z.k) from (
            select k, format('la cuenta %s: %s en Sumied, %s en ERP10', k, public._conta_traer_euros(coalesce((r.cuentas_s->>k)::numeric, 0)), public._conta_traer_euros(coalesce((r.cuentas_e->>k)::numeric, 0))) as t
              from (select jsonb_object_keys(coalesce(r.cuentas_s, '{}')) as k union select jsonb_object_keys(coalesce(r.cuentas_e, '{}'))) u
             where (r.cuentas_s->>k) is distinct from (r.cuentas_e->>k) order by k limit 4) z)
             -- De lo traído, y con el mes abierto, también cada línea.
             when not r.de_sumied and v_inicio is not null and r.fecha_s >= v_inicio and r.detalle_s is distinct from r.detalle_e then 'el concepto de sus líneas' end), '');
      if v_que is null and jsonb_typeof(r.factura) = 'object' and not r.de_sumied then
        select nullif(concat_ws('; ',
            case when public.conta_clave_numero(f.numero) is distinct from public.conta_clave_numero(r.factura->>'numero') then format('el número de la factura: %s en Sumied, %s en ERP10', f.numero, r.factura->>'numero') end,
            case when nullif(public.party_nif(f.nif), '') is distinct from nullif(public.party_nif(r.factura->>'nif'), '') then 'el NIF de la factura' end,
            case when f.fecha is distinct from (r.factura->>'fecha')::date then format('la fecha de la factura: %s en Sumied, %s en ERP10', to_char(f.fecha, 'DD/MM/YYYY'), to_char((r.factura->>'fecha')::date, 'DD/MM/YYYY')) end,
            case when round(f.total * 100) <> (r.factura->>'total')::numeric or round(f.base * 100) <> (r.factura->>'base')::numeric or round(f.cuota * 100) <> (r.factura->>'cuota')::numeric
                 then format('los importes de la factura: %s en Sumied, %s en ERP10', public._conta_traer_euros(round(f.total * 100)), public._conta_traer_euros((r.factura->>'total')::numeric)) end), '')
          into v_que from (
          select s.invoice_number as numero, s.issuer_tax_id as nif, s.invoice_date as fecha, s.grand_total as total, s.tax_base_total as base, s.tax_total as cuota from public.supplier_invoice s where s.journal_entry_id = r.entry_id and s.source = 'traida'
          union all
          select c.number_text, c.customer->>'nif', c.issue_date, c.total, c.base, c.tax from public.customer_invoice c where c.entry_id = r.entry_id and c.origin = 'traida') f limit 1;
        v_por_factura := v_que is not null;
      end if;
      continue when v_que is null;
    end if;
    v_distintas := v_distintas || r.clave; v_n := v_n + 1;
    v_motivo := public._conta_erp10_cambio_por_que(p_company, r.entry_id, r.de_sumied, r.cuantos > 1, coalesce(r.fecha_s, r.fecha_e), r.fecha_e);
    v_huella := md5(concat_ws('#', v_tipo, r.fecha_e, r.neto_e, case when not r.de_sumied then r.detalle_e end, case when v_por_factura then r.factura::text end));
    insert into public.conta_erp10_cambio as c (company_id, account_id, clave, tipo, fecha, numero, entry_id, de_sumied, que, importe_sumied, importe_erp10, huella, buscar, por_factura, estado, se_puede, motivo, consultado_en)
    values (p_company, v_cuenta, r.clave, v_tipo, coalesce(r.fecha_s, r.fecha_e), r.numero, r.entry_id, r.de_sumied, left(v_que, 600), r.importe_s / 100.0, r.importe_e / 100.0, v_huella, v_buscar, v_por_factura,
            case when v_motivo is null then 'visto' else 'consultar' end, v_motivo is null, v_motivo, case when v_motivo is not null then now() end)
    on conflict (company_id, clave) do update set visto_en = now(), entry_id = excluded.entry_id, de_sumied = excluded.de_sumied,
      -- Falta en su mes: puede haber cambiado de fecha. Lo ya sabido se queda hasta preguntar por él.
      buscar = case when excluded.buscar then not (c.tipo = 'borrado' and not c.buscar and c.estado in ('visto', 'consultar', 'aceptado')) else false end,
      tipo = case when excluded.buscar and c.estado in ('visto', 'consultar', 'aceptado') then c.tipo else excluded.tipo end,
      fecha = excluded.fecha, numero = excluded.numero, por_factura = excluded.por_factura,
      que = case when excluded.buscar and c.estado in ('visto', 'consultar', 'aceptado') then c.que else excluded.que end,
      importe_sumied = excluded.importe_sumied,
      importe_erp10 = case when excluded.buscar and c.estado in ('visto', 'consultar', 'aceptado') then c.importe_erp10 else excluded.importe_erp10 end,
      huella = case when excluded.buscar and c.estado in ('visto', 'consultar', 'aceptado') then c.huella else excluded.huella end,
      se_puede = excluded.se_puede,
      -- Lo mismo que ya se vio: sigue como estaba. Otra cosa distinta: empieza de nuevo.
      primero_en = case when c.estado in ('visto', 'consultar', 'aceptado') and (excluded.buscar or c.huella = excluded.huella) then c.primero_en else now() end,
      frenado = c.frenado and c.estado in ('visto', 'consultar') and (excluded.buscar or c.huella = excluded.huella),
      pedido_en = case when c.estado in ('visto', 'consultar') and (excluded.buscar or c.huella = excluded.huella) then c.pedido_en end,
      pedido_por = case when c.estado in ('visto', 'consultar') and (excluded.buscar or c.huella = excluded.huella) then c.pedido_por end,
      mirado_en = case when c.estado in ('visto', 'consultar') and (excluded.buscar or c.huella = excluded.huella) then c.mirado_en end,
      avisado_en = case when c.estado in ('visto', 'consultar', 'aceptado') and (excluded.buscar or c.huella = excluded.huella) then c.avisado_en end,
      estado = case when c.estado in ('visto', 'consultar', 'aceptado') and (excluded.buscar or c.huella = excluded.huella)
                    then case when c.estado = 'aceptado' then 'aceptado' when excluded.motivo is not null then 'consultar' when c.estado = 'consultar' and c.se_puede then 'consultar' else 'visto' end
                    else excluded.estado end,
      motivo = case when excluded.motivo is not null then excluded.motivo
                    when c.estado = 'consultar' and c.se_puede and (excluded.buscar or c.huella = excluded.huella) then c.motivo end,
      consultado_en = case when excluded.motivo is not null or (c.estado = 'consultar' and c.se_puede and (excluded.buscar or c.huella = excluded.huella)) then coalesce(case when c.estado = 'consultar' then c.consultado_en end, now()) end;
  end loop;
  -- Lo que ya es igual en los dos lados. Lo de una factura solo lo dice quien ha mirado la factura.
  update public.conta_erp10_cambio c set estado = 'resuelto', motivo = null, buscar = false, pedido_en = null, frenado = false
   where c.company_id = p_company and c.estado in ('visto', 'consultar', 'aceptado') and not (c.clave = any (v_distintas))
     and case when p_claves is null then c.fecha between p_desde and p_hasta and not c.por_factura
              else c.clave = any (p_claves) and (not c.por_factura or exists (select 1 from jsonb_array_elements(p_docs) x where x->>'clave' = c.clave and jsonb_typeof(x->'factura') = 'object')) end;
  -- Miradas: las que venían con su factura, y las que ERP10 ya no da.
  if p_claves is not null then
    insert into public.conta_erp10_cambio_factura as f (company_id, account_id, clave)
    select p_company, v_cuenta, k from unnest(p_claves) k where not exists (select 1 from jsonb_array_elements(p_docs) x where x->>'clave' = k and not x ? 'factura')
    on conflict (company_id, clave) do update set mirada_en = now();
  end if;
  return jsonb_build_object('distintos', v_n);
end $$;

-- Lo que toca hacer: por qué documentos preguntar, qué facturas comparar y qué igualar. Más de diez de golpe no se tocan sin permiso.
create or replace function public.conta_erp10_cambios_pendientes(p_company uuid, p_igualar boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare c_golpe constant int := 10; v_n int; v_inicio date := public.conta_dia_de_inicio(p_company); v_igualar jsonb := '[]';
begin
  if p_igualar and exists (select 1 from public._conta_erp10_cambios_vivas() t where t.company_id = p_company)
     and not exists (select 1 from public.conta_erp10_envio v where v.company_id = p_company and v.estado = 'enviando' and v.cambiado_en > now() - interval '30 minutes') then
    -- Los que ya se intentaron y no se pudo tienen su motivo, y no cuentan.
    select count(*) into v_n from public.conta_erp10_cambio c where c.company_id = p_company and c.estado in ('visto', 'consultar') and c.se_puede and c.pedido_en is null and (c.frenado or c.mirado_en is null);
    if v_n > c_golpe then
      update public.conta_erp10_cambio c set frenado = true, estado = 'consultar', consultado_en = coalesce(consultado_en, now()),
             motivo = format('Hay %s cambios de golpe en ERP10: no se toca ninguno hasta que alguien diga que sí.', v_n)
       where c.company_id = p_company and c.estado in ('visto', 'consultar') and c.se_puede and c.pedido_en is null and c.mirado_en is null and not c.buscar;
    end if;
    select coalesce(jsonb_agg(jsonb_build_object('clave', q.clave, 'tipo', q.tipo)), '[]') into v_igualar from (
      select c.clave, c.tipo from public.conta_erp10_cambio c
       where c.company_id = p_company and c.estado in ('visto', 'consultar') and c.se_puede and not c.buscar and c.tipo in ('cambiado', 'borrado')
         and c.primero_en < now() - interval '8 minutes' and (c.pedido_en is not null or not c.frenado)
         and (c.mirado_en is null or c.mirado_en < now() - interval '3 hours' or c.pedido_en > c.mirado_en)
       order by (c.pedido_en is not null) desc, c.tipo, c.fecha, c.clave limit 10) q;
  end if;
  return jsonb_build_object('igualar', v_igualar,
    'buscar', coalesce((select jsonb_agg(q.clave) from (select c.clave from public.conta_erp10_cambio c where c.company_id = p_company and c.buscar and c.estado in ('visto', 'consultar', 'aceptado')
                                                         order by c.visto_en, c.clave limit 15) q), '[]'),
    -- Las facturas traídas desde el día de inicio, cada una una vez al día.
    'facturas', coalesce((select jsonb_agg(q.clave) from (
        select j.external_year || '|' || btrim(j.external_series) || '|' || j.external_number as clave, f.mirada_en
          from public.journal_entry j
          left join public.conta_erp10_cambio_factura f on f.company_id = j.company_id and f.clave = j.external_year || '|' || btrim(j.external_series) || '|' || j.external_number
         where j.company_id = p_company and j.external_program = 'ERP10' and j.status = 'validado' and v_inicio is not null and j.entry_date >= v_inicio
           and public._conta_erp10_cambio_fecha_cerrada(p_company, j.entry_date) is null
           and (exists (select 1 from public.supplier_invoice s where s.journal_entry_id = j.id and s.source = 'traida') or exists (select 1 from public.customer_invoice c where c.entry_id = j.id and c.origin = 'traida'))
           and (f.mirada_en is null or f.mirada_en < now() - interval '24 hours')
         order by f.mirada_en nulls first, 1 limit 5) q), '[]'));
end $$;

-- ── 4 · Igualar uno ─────────────────────────────────────────────────────────────────────────────────────────────────────
-- La cadena de huellas, desde un eslabón: seguidos y cada huella con la función de siempre. Con los candados ya quitados.
create or replace function public._conta_erp10_cambio_encadenar(p_company uuid, p_desde bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_prev text; v_seq bigint := p_desde - 1; r record;
begin
  select hash into v_prev from public.journal_entry where company_id = p_company and chain_seq < p_desde order by chain_seq desc limit 1;
  for r in select e.id from public.journal_entry e where e.company_id = p_company and e.chain_seq >= p_desde order by e.chain_seq loop
    v_seq := v_seq + 1;
    -- La huella no lleva ni el eslabón ni la de antes dentro: basta una escritura.
    update public.journal_entry set chain_seq = v_seq, prev_hash = v_prev, hash = public.journal_huella(v_prev, public.journal_entry_canonico(id)) where id = r.id returning hash into v_prev;
  end loop;
end $$;

-- Un pago o un cobro traído que se va: lo que bajó de su factura (_conta_traida_sola_casar, o la lectura al traerlos juntos) vuelve a estar pendiente.
create or replace function public._conta_traida_sola_descasar(p_company uuid, p_entry uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_l record; v_nombradas uuid[]; v_caben uuid[]; v_justas uuid[]; v_con int; v_id uuid;
begin
  for v_l in select l.company_account_id as cuenta, ca.code as codigo, ca.code ~ '^4[01]' as es_pago, case when ca.code ~ '^4[01]' then l.debit else l.credit end as importe, upper(coalesce(l.concept, '') || ' ' || coalesce(e.concept, '')) as dice
               from public.journal_line l join public.company_account ca on ca.id = l.company_account_id join public.journal_entry e on e.id = l.entry_id
              where l.entry_id = p_entry and ((ca.code ~ '^4[01]' and l.debit > 0) or (ca.code ~ '^4[34]' and l.credit > 0)) loop
    select count(*), array_agg(q.id) filter (where q.nombrada), array_agg(q.id) filter (where q.nombrada and q.pagado >= v_l.importe), array_agg(q.id) filter (where q.pagado = v_l.importe)
      into v_con, v_nombradas, v_caben, v_justas from (
      select f.id, f.pagado, v_l.dice ~ ('(^|[^A-Z0-9])' || regexp_replace(upper(f.numero), '([^[:alnum:] ])', '\\\1', 'g') || '($|[^A-Z0-9])') as nombrada
        from (select s.id, s.grand_total - s.import_pending as pagado, s.invoice_number as numero, s.journal_entry_id as asiento from public.supplier_invoice s
               where v_l.es_pago and s.company_id = p_company and s.source = 'traida' and s.import_pending < s.grand_total
              union all
              select c.id, c.total - c.import_pending, c.number_text, c.entry_id from public.customer_invoice c
               where not v_l.es_pago and c.company_id = p_company and c.origin = 'traida' and c.import_pending < c.total) f
       where nullif(btrim(f.numero), '') is not null and exists (select 1 from public.journal_line x where x.entry_id = f.asiento and x.company_account_id = v_l.cuenta)) q;
    continue when v_con = 0;
    v_id := case when cardinality(v_nombradas) = 1 then v_caben[1] when v_nombradas is null and cardinality(v_justas) = 1 then v_justas[1] end;
    -- ¿Y si lo que está pagado lo pagó otro? Otro pago vivo de esa cuenta que la nombra, o sin nombre y del mismo importe: si no caben los dos, no se sabe.
    if v_id is not null and exists (
      select 1 from (select coalesce(s.grand_total - s.import_pending, c.total - c.import_pending) as pagado, coalesce(s.invoice_number, c.number_text) as numero
                       from (select v_id as id) k left join public.supplier_invoice s on s.id = k.id and v_l.es_pago left join public.customer_invoice c on c.id = k.id and not v_l.es_pago) f
        cross join lateral (select sum(o.importe) as n from (
             select case when v_l.es_pago then l.debit else l.credit end as importe, upper(coalesce(l.concept, '') || ' ' || coalesce(e.concept, '')) as dice
               from public.journal_line l join public.journal_entry e on e.id = l.entry_id
              where e.company_id = p_company and e.id <> p_entry and e.status = 'validado' and l.company_account_id = v_l.cuenta
                and not exists (select 1 from public.supplier_invoice s where s.journal_entry_id = e.id) and not exists (select 1 from public.customer_invoice c where c.entry_id = e.id)) o
           where o.importe > 0 and (o.importe = v_l.importe or o.dice ~ ('(^|[^A-Z0-9])' || regexp_replace(upper(f.numero), '([^[:alnum:] ])', '\\\1', 'g') || '($|[^A-Z0-9])'))) otros
       where otros.n + v_l.importe > f.pagado) then
      v_id := null;
    end if;
    if v_id is null then
      raise exception 'Es un pago o un cobro de la cuenta % y no se sabe a qué factura se le había restado.', v_l.codigo using errcode = '23514';
    end if;
    update public.supplier_invoice set import_pending = import_pending + v_l.importe, status = case when status = 'pagada' then 'aprobada' else status end where id = v_id and v_l.es_pago;
    update public.customer_invoice set import_pending = import_pending + v_l.importe where id = v_id and not v_l.es_pago;
  end loop;
end $$;

create or replace function public._conta_erp10_cambio_copia(p_entry uuid)
returns jsonb
language sql
stable security definer
set search_path = public
as $$
  select jsonb_build_object('asiento', to_jsonb(e),
    'lineas', (select coalesce(jsonb_agg(to_jsonb(l) || jsonb_build_object('cuenta', ca.code) order by l.position), '[]') from public.journal_line l join public.company_account ca on ca.id = l.company_account_id where l.entry_id = e.id),
    'iva', (select coalesce(jsonb_agg(to_jsonb(v)), '[]') from public.vat_book_entry v where v.entry_id = e.id),
    'documentos', (select coalesce(jsonb_agg(to_jsonb(d)), '[]') from public.journal_entry_document d where d.entry_id = e.id),
    'recibida', (select to_jsonb(s) || jsonb_build_object('tramos', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.supplier_invoice_tax t where t.supplier_invoice_id = s.id)) from public.supplier_invoice s where s.journal_entry_id = e.id limit 1),
    'emitida', (select to_jsonb(c) from public.customer_invoice c where c.entry_id = e.id limit 1))
    from public.journal_entry e where e.id = p_entry
$$;

-- p_datos: un trozo de «Traer lo nuevo» con ese solo asiento, recién leído; null: ERP10 ya no lo tiene, comprobado ahora mismo. p_no: ERP10 lo tiene,
-- pero no se puede leer entero, y por qué.
-- Si cambia, el asiento y su factura siguen siendo los mismos (mismo número, mismos papeles) con lo de ERP10: se traen con el camino de siempre y se
-- mudan al que había. Entero o nada: lo que no se pueda, se consulta con su porqué.
create or replace function public.conta_erp10_cambio_igualar(p_company uuid, p_clave text, p_datos jsonb, p_no text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_c public.conta_erp10_cambio; v_e public.journal_entry; v_n public.journal_entry; v_a jsonb := p_datos->'asientos'->0; v_fecha date := (p_datos->'asientos'->0->>'fecha')::date;
  v_motivo text; v_antes jsonb; v_r jsonb; v_rec public.supplier_invoice; v_emi public.customer_invoice; v_rec2 public.supplier_invoice; v_emi2 public.customer_invoice;
  v_pagado numeric := 0; v_con_factura boolean; v_despues jsonb; r record;
begin
  -- Quien contabiliza escribe y luego pide número. Aquí, en el mismo orden (las tablas, y luego el número) y sin esperar: si hay alguien, otra vez será.
  -- 800 ms es menos de lo que Postgres tarda en ver un abrazo (1 s): el que cede es siempre este.
  perform set_config('lock_timeout', '800ms', true);
  begin
    perform pg_advisory_xact_lock(hashtextextended('conta_traer:' || p_company::text, 0));
    lock table public.journal_entry, public.journal_line, public.customer_invoice in share row exclusive mode;
    perform pg_advisory_xact_lock(hashtextextended('journal_entry_numero:' || p_company, 0));
  exception when lock_not_available then
    return jsonb_build_object('estado', 'espera', 'motivo', null);
  end;
  if not exists (select 1 from public._conta_erp10_cambios_vivas() t where t.company_id = p_company) then
    raise exception 'En esa empresa solo se miran los cambios de ERP10: no se cambia nada.' using errcode = '23514';
  end if;
  select * into v_c from public.conta_erp10_cambio where company_id = p_company and clave = p_clave for update;
  if v_c.company_id is null or v_c.estado not in ('visto', 'consultar') or not v_c.se_puede or v_c.buscar or v_c.primero_en > now() - interval '8 minutes' or (v_c.frenado and v_c.pedido_en is null) then
    -- Acaba de cambiar otra vez, o ya no toca: se verá en otra pasada.
    return jsonb_build_object('estado', 'espera', 'motivo', null);
  end if;
  if p_datos is not null and (jsonb_array_length(p_datos->'asientos') is distinct from 1 or jsonb_array_length(coalesce(p_datos->'facturas', '[]'::jsonb)) > 1
     or (left(v_a->>'fecha', 4) || '|' || btrim(v_a->>'serie') || '|' || (v_a->>'documento')) is distinct from p_clave) then
    raise exception 'Lo leído de ERP10 no es el documento %.', p_clave using errcode = '22023';
  end if;
  if (p_datos is null and p_no is null) <> (v_c.tipo = 'borrado') or (p_datos is not null and p_no is not null) then return jsonb_build_object('estado', 'espera', 'motivo', null); end if;
  select * into v_e from public.journal_entry j where j.company_id = p_company and j.external_program = 'ERP10' and j.external_year = split_part(p_clave, '|', 1)
     and btrim(j.external_series) = split_part(p_clave, '|', 2) and j.external_number = split_part(p_clave, '|', 3) and j.status = 'validado' for update;
  if v_e.id is null then
    update public.conta_erp10_cambio set estado = 'resuelto', motivo = null, pedido_en = null where company_id = p_company and clave = p_clave;
    return jsonb_build_object('estado', 'resuelto', 'motivo', null);
  end if;
  -- Los de detrás se vuelven a encadenar uno a uno: con demasiados no cabe en una llamada (8 s) y pararía a quien esté contabilizando.
  if p_no is null and (select count(*) from public.journal_entry e where e.company_id = p_company and e.chain_seq > v_e.chain_seq) > 3000 then
    p_no := 'Hay más de 3.000 asientos contabilizados después: hay que cambiarlo a mano.';
  end if;
  -- Al borrarlo, los de detrás de su serie bajan un número: si alguno es de un mes que no se toca, tampoco este.
  if p_no is null and p_datos is null and exists (
    select 1 from (select distinct e.entry_date from public.journal_entry e where e.company_id = p_company and e.fiscal_year_id = v_e.fiscal_year_id and e.series = v_e.series and e.number > v_e.number) q
     where public._conta_erp10_cambio_fecha_cerrada(p_company, q.entry_date) is not null) then
    p_no := 'Si se borra, cambia de número algún asiento de un mes cerrado o presentado: hay que decidirlo a mano.';
  end if;
  v_motivo := coalesce(p_no, public._conta_erp10_cambio_por_que(p_company, v_e.id, false, false, v_e.entry_date, v_fecha));
  if v_motivo is null then
    begin
      v_antes := public._conta_erp10_cambio_copia(v_e.id);
      select * into v_rec from public.supplier_invoice s where s.journal_entry_id = v_e.id;
      select * into v_emi from public.customer_invoice c where c.entry_id = v_e.id;
      v_con_factura := v_rec.id is not null or v_emi.id is not null;
      v_pagado := coalesce(v_rec.grand_total - coalesce(v_rec.import_pending, v_rec.grand_total), v_emi.total - coalesce(v_emi.import_pending, v_emi.total), 0);
      if not v_con_factura then perform public._conta_traida_sola_descasar(p_company, v_e.id); end if;

      -- Solo en esta transacción, sin los candados de «inalterable» (como al modificar un asiento, K12 y X26).
      set constraints public.trg_journal_entry_valida_con_pdf immediate;
      alter table public.journal_entry disable trigger trg_journal_entry_inalterable;
      alter table public.journal_line disable trigger trg_journal_line_inalterable;
      alter table public.customer_invoice disable trigger trg_customer_invoice_inalterable;
      delete from public.vat_book_entry where entry_id = v_e.id;

      if p_datos is null then
        delete from public.supplier_invoice where id = v_rec.id;
        delete from public.customer_invoice where id = v_emi.id;
        delete from public.journal_entry_document where entry_id = v_e.id;
        delete from public.journal_entry where id = v_e.id;   -- sus líneas, en cascada
        -- Su serie, seguida: los de detrás bajan uno.
        for r in select e.id from public.journal_entry e where e.company_id = p_company and e.fiscal_year_id = v_e.fiscal_year_id and e.series = v_e.series and e.number > v_e.number order by e.number loop
          update public.journal_entry set number = number - 1 where id = r.id;
        end loop;
      else
        -- El de antes, apartado un momento, para que el nuevo entre por el camino de siempre sin chocar con él.
        update public.journal_entry set external_number = external_number || '~' where id = v_e.id;
        update public.supplier_invoice set invoice_number = '~' || id where id = v_rec.id;
        update public.customer_invoice set number = number + 1000000000 where id = v_emi.id;
        alter table public.customer_invoice enable trigger trg_customer_invoice_inalterable;
        alter table public.journal_line enable trigger trg_journal_line_inalterable;
        alter table public.journal_entry enable trigger trg_journal_entry_inalterable;
        v_r := public._conta_traer_lo_nuevo(p_company, v_fecha, v_fecha, p_datos, 'Sumied (cambio en ERP10)', true);
        select * into v_n from public.journal_entry j where j.import_run_id = (v_r->>'carga')::uuid;
        if v_n.id is null then raise exception 'ERP10 no ha dado el asiento entero.' using errcode = '23514'; end if;
        select * into v_rec2 from public.supplier_invoice s where s.journal_entry_id = v_n.id;
        select * into v_emi2 from public.customer_invoice c where c.entry_id = v_n.id;
        if v_pagado > 0 and ((v_rec2.id is null and v_emi2.id is null) or v_rec2.supplier_id is distinct from v_rec.supplier_id or v_emi2.party_id is distinct from v_emi.party_id
                             or v_pagado > coalesce(v_rec2.grand_total, v_emi2.total)) then
          raise exception 'Su factura ya tenía % pagados y no encajan con lo que dice ahora ERP10.', public._conta_traer_euros(round(v_pagado * 100)) using errcode = '23514';
        end if;

        set constraints public.trg_journal_entry_valida_con_pdf immediate;
        alter table public.journal_entry disable trigger trg_journal_entry_inalterable;
        alter table public.journal_line disable trigger trg_journal_line_inalterable;
        alter table public.customer_invoice disable trigger trg_customer_invoice_inalterable;
        -- La factura: la misma ficha, con lo de ERP10.
        if v_rec.id is not null and v_rec2.id is not null then
          delete from public.supplier_invoice_tax where supplier_invoice_id = v_rec.id;
          update public.supplier_invoice_tax set supplier_invoice_id = v_rec.id where supplier_invoice_id = v_rec2.id;
          delete from public.supplier_invoice where id = v_rec2.id;
          update public.supplier_invoice s set supplier_id = v_rec2.supplier_id, invoice_number = v_rec2.invoice_number, invoice_date = v_rec2.invoice_date, tax_base_total = v_rec2.tax_base_total,
                 tax_total = v_rec2.tax_total, grand_total = v_rec2.grand_total, withholding_rate_id = v_rec2.withholding_rate_id, withholding_amount = v_rec2.withholding_amount, withholding_base = v_rec2.withholding_base,
                 issuer_name = v_rec2.issuer_name, issuer_tax_id = v_rec2.issuer_tax_id, import_pending = v_rec2.grand_total - v_pagado,
                 status = case when v_rec2.grand_total - v_pagado = 0 then 'pagada' when s.status = 'pagada' then 'aprobada' else s.status end
           where s.id = v_rec.id;
        else
          delete from public.supplier_invoice where id = v_rec.id;
          update public.supplier_invoice set journal_entry_id = v_e.id where id = v_rec2.id;
        end if;
        if v_emi.id is not null and v_emi2.id is not null then
          delete from public.customer_invoice where id = v_emi2.id;
          update public.customer_invoice set series_code = v_emi2.series_code, fiscal_year = v_emi2.fiscal_year, number = v_emi2.number, number_text = v_emi2.number_text, issue_date = v_emi2.issue_date,
                 party_id = v_emi2.party_id, customer = v_emi2.customer, base = v_emi2.base, tax = v_emi2.tax, withholding_amount = v_emi2.withholding_amount, total = v_emi2.total, import_pending = v_emi2.total - v_pagado
           where id = v_emi.id;
        else
          delete from public.customer_invoice where id = v_emi.id;
          update public.customer_invoice set entry_id = v_e.id where id = v_emi2.id;
        end if;
        -- El asiento: el mismo, con las líneas y el IVA del recién traído, que se va.
        delete from public.journal_line where entry_id = v_e.id;
        update public.journal_line set entry_id = v_e.id where entry_id = v_n.id;
        update public.vat_book_entry set entry_id = v_e.id where entry_id = v_n.id;
        delete from public.journal_entry where id = v_n.id;
        update public.journal_entry set external_number = v_n.external_number, entry_date = v_n.entry_date, concept = v_n.concept, party_id = v_n.party_id, document_ref = v_n.document_ref, document_date = v_n.document_date where id = v_e.id;
      end if;
      perform public._conta_erp10_cambio_encadenar(p_company, v_e.chain_seq);
      alter table public.customer_invoice enable trigger trg_customer_invoice_inalterable;
      alter table public.journal_line enable trigger trg_journal_line_inalterable;
      alter table public.journal_entry enable trigger trg_journal_entry_inalterable;
      set constraints public.trg_journal_entry_valida_con_pdf deferred;
      if p_datos is not null and v_pagado = 0 then perform public._conta_traida_sola_casar(p_company, v_e.id); end if;
      -- La cadena, del eslabón de antes al último (la entera la mira su vigía: aquí no cabría en los 8 s).
      if exists (select 1 from (select e.chain_seq, e.prev_hash, e.hash, e.id, lag(e.hash) over w as suya, lag(e.chain_seq) over w as seq
                                  from public.journal_entry e where e.company_id = p_company and e.chain_seq >= v_e.chain_seq - 1 window w as (order by e.chain_seq)) q
                  where q.seq is not null and (q.prev_hash is distinct from q.suya or q.chain_seq <> q.seq + 1)) then
        raise exception 'La cadena de huellas de la empresa no cuadra.' using errcode = '23514';
      end if;

      v_despues := case when p_datos is not null then public._conta_erp10_cambio_copia(v_e.id) end;
      insert into public.conta_erp10_cambio_hecho (company_id, account_id, clave, tipo, fecha, numero, que, importe_antes, importe_despues, antes, despues, pedido_por)
      values (p_company, v_c.account_id, p_clave, v_c.tipo, coalesce(v_fecha, v_e.entry_date), v_c.numero, v_c.que, v_c.importe_sumied,
              case when p_datos is not null then (select coalesce(sum(greatest(q.n, 0)), 0) from (select sum(l.debit - l.credit) as n from public.journal_line l where l.entry_id = v_e.id group by l.company_account_id) q) end,
              v_antes, v_despues, v_c.pedido_por);
      -- Lo apartado de esa empresa puede entrar ya: quizá solo le habían cambiado el número.
      if p_datos is null then
        update public.conta_erp10_traida_sola_doc set estado = 'resuelto', motivo = null, retenido_en = null where company_id = p_company and clave = p_clave;
        update public.conta_erp10_traida_sola_doc set mirado_en = null where company_id = p_company and estado = 'retenido';
      end if;
    exception when sqlstate '23514' or sqlstate 'P0001' or sqlstate '23505' or sqlstate '22023' or sqlstate '23503' or sqlstate '23001' or sqlstate '42501' then
      v_motivo := left(regexp_replace(sqlerrm, '^No se ha traído nada: |: no se ha traído nada\.$', '', 'g'), 300);
      if sqlstate in ('23503', '23001') then v_motivo := 'En Sumied tiene algo enganchado que no deja cambiarlo solo.'; end if;
    end;
  end if;
  update public.conta_erp10_cambio set mirado_en = now(), estado = case when v_motivo is null then 'igualado' else 'consultar' end, motivo = v_motivo,
         igualado_en = case when v_motivo is null then now() end, consultado_en = case when v_motivo is not null then coalesce(consultado_en, now()) end,
         frenado = false, pedido_en = null
   where company_id = p_company and clave = p_clave;
  return jsonb_build_object('estado', case when v_motivo is null then 'igualado' else 'consultar' end, 'motivo', v_motivo);
end $$;

-- Uno que ha fallado (ERP10 no contesta, o no ha cabido en el tiempo): se vuelve a mirar más tarde, y no quita el sitio a los demás.
create or replace function public.conta_erp10_cambio_no_ha_podido(p_company uuid, p_clave text)
returns void
language sql
security definer
set search_path = public
as $$
  update public.conta_erp10_cambio set mirado_en = now(), visto_en = now() where company_id = p_company and clave = p_clave;
  insert into public.conta_erp10_cambio_factura as f (company_id, account_id, clave)
  select c.id, c.account_id, p_clave from public.company c where c.id = p_company
  on conflict (company_id, clave) do update set mirada_en = now();
$$;

-- ── 5 · Mirar sin cambiar, y lo que hay leído de antes ──────────────────────────────────────────────────────────────────
-- La empresa para una pasada que solo mira (aunque la traída sola esté apagada): no reserva ni enciende nada.
create or replace function public.conta_erp10_cambios_empresa(p_company uuid)
returns jsonb
language sql
stable security definer
set search_path = public
as $$
  select jsonb_build_object('company_id', c.id, 'account_id', c.account_id, 'inicio', public.conta_dia_de_inicio(c.id), 'meses', '[]'::jsonb)
    from public.company c where c.id = p_company and public.cuenta_puede_salir(c.account_id)
     and not exists (select 1 from public.conta_erp10_libro_ingresos m where m.company_id = c.id and m.modo = 'libro_ingresos')
$$;

-- A mano: compara unos meses de una empresa y lo apunta. Nunca cambia un asiento.
create or replace function public.conta_erp10_cambios_despertar(p_company uuid, p_desde date, p_hasta date)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare v_secreto text; v_id bigint;
begin
  if public.conta_erp10_cambios_empresa(p_company) is null then raise exception 'Esa empresa no se compara asiento por asiento con ERP10.' using errcode = '23514'; end if;
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'cron_secret';
  if v_secreto is null then raise exception 'Falta cron_secret en el Vault.' using errcode = '55000'; end if;
  select net.http_post(url := public._project_url() || '/functions/v1/conta-erp10-traer-sola', headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secreto),
    body := jsonb_build_object('mirar', jsonb_build_object('company_id', p_company, 'desde', to_char(p_desde, 'YYYY-MM'), 'hasta', to_char(p_hasta, 'YYYY-MM'))), timeout_milliseconds := 150000) into v_id;
  return v_id;
end $$;

do $$
declare f text;
begin
  foreach f in array array['_conta_erp10_cambios_vivas()', '_conta_erp10_cambio_fecha_cerrada(uuid, date)', '_conta_erp10_cambio_por_que(uuid, uuid, boolean, boolean, date, date)', 'conta_erp10_cambios_comparar(uuid, date, date, jsonb, text[])',
    'conta_erp10_cambios_pendientes(uuid, boolean)', '_conta_erp10_cambio_encadenar(uuid, bigint)', '_conta_traida_sola_descasar(uuid, uuid)', '_conta_erp10_cambio_copia(uuid)',
    'conta_erp10_cambio_igualar(uuid, text, jsonb, text)', 'conta_erp10_cambio_no_ha_podido(uuid, text)', 'conta_erp10_cambios_empresa(uuid)', 'conta_erp10_cambios_despertar(uuid, date, date)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;

-- ── 6 · Verlo y decidir ─────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.conta_erp10_cambios_ver(p_company uuid)
returns jsonb
language plpgsql
stable security definer
set search_path = public
as $$
declare v_c public.company;
begin
  select * into v_c from public.company where id = p_company;
  if v_c.id is null or not public.belongs_to_account(v_c.account_id) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  return jsonb_build_object(
    'traida', exists (select 1 from public._conta_erp10_traida_sola_vivas() t where t.company_id = p_company),
    'encendida', exists (select 1 from public._conta_erp10_cambios_vivas() t where t.company_id = p_company),
    'consultar', coalesce((select jsonb_agg(jsonb_build_object('clave', c.clave, 'tipo', c.tipo, 'fecha', c.fecha, 'numero', c.numero, 'que', c.que, 'importe_sumied', c.importe_sumied, 'importe_erp10', c.importe_erp10,
                                                               'motivo', c.motivo, 'se_puede', c.se_puede, 'pedido', c.pedido_en is not null) order by c.fecha desc, c.clave)
                             from public.conta_erp10_cambio c where c.company_id = p_company and c.estado = 'consultar' and not c.buscar), '[]'::jsonb),
    -- Lo que se iguala sin preguntar (o se igualaría, si solo se mira), uno a uno.
    'esperan', coalesce((select jsonb_agg(jsonb_build_object('clave', c.clave, 'tipo', c.tipo, 'fecha', c.fecha, 'numero', c.numero, 'que', c.que, 'importe_sumied', c.importe_sumied, 'importe_erp10', c.importe_erp10)
                                          order by c.fecha desc, c.clave)
                           from public.conta_erp10_cambio c where c.company_id = p_company and c.estado = 'visto' and not c.buscar), '[]'::jsonb),
    'igualados', coalesce((select jsonb_agg(jsonb_build_object('id', h.id, 'tipo', h.tipo, 'fecha', h.fecha, 'numero', h.numero, 'que', h.que, 'importe_antes', h.importe_antes, 'importe_despues', h.importe_despues, 'hecho_en', h.hecho_en) order by h.hecho_en desc)
                             from public.conta_erp10_cambio_hecho h where h.company_id = p_company and h.hecho_en > now() - interval '30 days'), '[]'::jsonb));
end $$;
revoke all on function public.conta_erp10_cambios_ver(uuid) from public, anon;
grant execute on function public.conta_erp10_cambios_ver(uuid) to authenticated, service_role;

-- p_que: «igualar» (Sumied se queda como ERP10, en la pasada siguiente) o «dejar» (se queda así, y no se vuelve a decir mientras ERP10 no cambie otra vez).
create or replace function public.conta_erp10_cambio_decidir(p_company uuid, p_clave text, p_que text, p_quien_nombre text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_c public.company; v public.conta_erp10_cambio; v_quien text;
begin
  select * into v_c from public.company where id = p_company;
  if v_c.id is null or not public.belongs_to_account(v_c.account_id) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_of(v_c.account_id) then raise exception 'Solo un administrador de la cuenta decide qué se hace con un cambio de ERP10.' using errcode = '42501'; end if;
  select * into v from public.conta_erp10_cambio where company_id = p_company and clave = p_clave for update;
  if v.company_id is null or v.estado <> 'consultar' then raise exception 'Ese cambio ya no está pendiente: recarga la página.' using errcode = 'P0002'; end if;
  v_quien := coalesce(nullif(btrim(p_quien_nombre), ''), public.conta_nombre_actor(), 'una persona');
  if p_que = 'dejar' then
    update public.conta_erp10_cambio set estado = 'aceptado', pedido_en = now(), pedido_por = v_quien where company_id = p_company and clave = p_clave;
    return jsonb_build_object('texto', format('El %s se queda como está en Sumied. Si vuelve a cambiar en ERP10, se dirá otra vez.', v.numero));
  elsif p_que = 'igualar' then
    if not v.se_puede then raise exception '% No se iguala desde aquí.', v.motivo using errcode = '23514'; end if;
    if not exists (select 1 from public._conta_erp10_cambios_vivas() t where t.company_id = p_company) then
      raise exception 'Sumied solo mira los cambios de ERP10 en esta empresa: enciende antes que los iguale.' using errcode = '23514';
    end if;
    update public.conta_erp10_cambio set pedido_en = now(), pedido_por = v_quien where company_id = p_company and clave = p_clave;
    return jsonb_build_object('texto', format('El %s se queda como en ERP10 en la próxima vuelta, en menos de veinte minutos.', v.numero));
  end if;
  raise exception 'Falta qué se hace: igualar o dejar.' using errcode = '22023';
end $$;
revoke all on function public.conta_erp10_cambio_decidir(uuid, text, text, text) from public, anon;
grant execute on function public.conta_erp10_cambio_decidir(uuid, text, text, text) to authenticated, service_role;

-- La llave: que Sumied iguale lo que cambia en ERP10, o que solo lo mire.
create or replace function public.conta_erp10_cambios_poner(p_company uuid, p_igualar boolean, p_quien_nombre text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_c public.company;
begin
  select * into v_c from public.company where id = p_company;
  if v_c.id is null or not public.belongs_to_account(v_c.account_id) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_of(v_c.account_id) then raise exception 'Solo un administrador de la cuenta decide si los cambios de ERP10 se igualan solos.' using errcode = '42501'; end if;
  if p_igualar is null then raise exception 'Falta si se enciende o se apaga.' using errcode = '22023'; end if;
  if p_igualar and not exists (select 1 from public._conta_erp10_traida_sola_vivas() t where t.company_id = p_company) then
    raise exception 'Primero hay que encender en Ajustes › Salida a ERP10 que lo de ERP10 entre solo.' using errcode = '23514';
  end if;
  update public.conta_erp10_traida_sola set igualar_cambios = p_igualar, cambiado_por = auth.uid(), cambiado_en = now(),
         cambiado_por_nombre = nullif(btrim(coalesce(p_quien_nombre, public.conta_nombre_actor(), '')), '')
   where company_id = p_company;
  return jsonb_build_object('texto', case when p_igualar then 'Encendido: lo que se corrija o se borre en ERP10 se iguala solo en Sumied, y lo delicado se pregunta.'
    else 'Apagado: Sumied mira los cambios de ERP10 y los enseña aquí, y no cambia ningún asiento.' end);
end $$;
revoke all on function public.conta_erp10_cambios_poner(uuid, boolean, text) from public, anon;
grant execute on function public.conta_erp10_cambios_poner(uuid, boolean, text) to authenticated, service_role;

-- ── 7 · El correo: lo que hay que decidir ───────────────────────────────────────────────────────────────────────────────
create or replace function public.conta_erp10_cambios_avisar()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_n int; v_nuevos int; v_msg text := ''; v_id bigint; v_r record; v_d record;
begin
  perform pg_advisory_xact_lock(hashtext('conta_erp10_cambios_avisar'));
  -- Lo de hace más de una hora y con su llave puesta. Se dice una vez; otra, solo si hay algo nuevo.
  select count(*), count(*) filter (where c.avisado_en is null) into v_n, v_nuevos
    from public.conta_erp10_cambio c join public._conta_erp10_cambios_vivas() t on t.company_id = c.company_id
   where c.estado = 'consultar' and not c.buscar and c.pedido_en is null and c.consultado_en < now() - interval '1 hour';
  if v_nuevos = 0 then return jsonb_build_object('enviado', false, 'cambios', v_n); end if;
  for v_r in select c.company_id, coalesce(co.trade_name, co.legal_name) as empresa, count(*) as n
               from public.conta_erp10_cambio c join public._conta_erp10_cambios_vivas() t on t.company_id = c.company_id join public.company co on co.id = c.company_id
              where c.estado = 'consultar' and not c.buscar and c.pedido_en is null and c.consultado_en < now() - interval '1 hour' group by 1, 2 order by 2 loop
    v_msg := v_msg || format(E'%s: %s\n', v_r.empresa, case when v_r.n = 1 then '1 documento' else v_r.n || ' documentos' end);
    for v_d in select x.*, row_number() over (order by (x.avisado_en is null) desc, x.fecha desc, x.clave) as k from public.conta_erp10_cambio x
                where x.company_id = v_r.company_id and x.estado = 'consultar' and not x.buscar and x.pedido_en is null and x.consultado_en < now() - interval '1 hour'
                order by k limit 20 loop
      v_msg := v_msg || format(E'  • %s, del %s: %s %s\n', v_d.numero, to_char(v_d.fecha, 'DD/MM/YYYY'), case when v_d.tipo = 'cambiado' then 'cambia ' || v_d.que || '.' else v_d.que end, coalesce(v_d.motivo, ''));
    end loop;
    if v_r.n > 20 then v_msg := v_msg || format(E'  • y %s más\n', v_r.n - 20); end if;
  end loop;
  v_id := public.encolar_alerta('erp10_cambio_por_decidir', format('%s de ERP10 no %s igual en Sumied', case when v_n = 1 then '1 documento' else v_n || ' documentos' end, case when v_n = 1 then 'está' else 'están' end),
    E'Alguien los ha corregido o borrado en ERP10, y Sumied no los cambia sin preguntar:\n\n' || v_msg || E'\nSe deciden en Contabilidad › Importaciones › Salida a ERP10, paso 3.',
    'erp10_cambio_por_decidir-' || to_char(now() at time zone 'Europe/Madrid', 'YYYY-MM-DD-HH24'), interval '50 minutes', null, null, null, 'critico');
  if v_id is not null then
    update public.conta_erp10_cambio c set avisado_en = now() from public._conta_erp10_cambios_vivas() t
     where t.company_id = c.company_id and c.estado = 'consultar' and not c.buscar and c.pedido_en is null and c.consultado_en < now() - interval '1 hour';
  end if;
  return jsonb_build_object('enviado', v_id is not null, 'cambios', v_n, 'nuevos', v_nuevos);
end $$;
revoke all on function public.conta_erp10_cambios_avisar() from public, anon, authenticated;
grant execute on function public.conta_erp10_cambios_avisar() to service_role;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-erp10-cambios-avisar') then perform cron.unschedule('conta-erp10-cambios-avisar'); end if;
    perform cron.schedule('conta-erp10-cambios-avisar', '45 7-19 * * *', $cron$select public.conta_erp10_cambios_avisar()$cron$);
  end if;
end $$;
