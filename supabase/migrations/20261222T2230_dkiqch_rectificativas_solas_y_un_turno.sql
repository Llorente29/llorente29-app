-- supabase/migrations/20261222T2230_dkiqch_rectificativas_solas_y_un_turno.sql
--
-- ESP5 (Julio, 22/12/2026: «debería ser un proceso automático», «se supone que es un proceso espejo») · Las rectificativas de venta
-- suben solas a ERP10, como las facturas, y la salida sola deja de chocar consigo misma.
--
--   1. conta_erp10_salida_empresa.rectificativas_solas: si las rectificativas de esa empresa suben por la conexión. Las empresas
--      que ya están, apagado (se enciende después de probarlo); las nuevas, encendido. Sin conexión con ERP10 no cuenta. Y
--      conta_erp10_envio.por_mirar: la que ERP10 no guardó como se mandó.
--   2. conta_erp10_emitidas_por_salir da, de una rectificativa, el número y la fecha de la factura que corrige y su serie de
--      ERP10 (la 1: así están las 3341, 3342 y 3343 de QBO), y si esa factura aún no está en ERP10 (entonces espera). Y el aviso «se corrigió con la…» no sale si esa ya está en ERP10.
--   3. conta_erp10_salida_turno y sus dos funciones: solo uno escribe en cada empresa de ERP10 a la vez, sea la cola o el botón.
--      El 22/12 dos pasadas pidieron número a la vez y ERP10 echó atrás la 2026/1/3127. Un turno sin soltar caduca solo.
--   4. conta_erp10_cola suelta lo que metió una persona a mano (la despertaba cada minuto), y conta_erp10_pdf_pendientes no le
--      sube el PDF.
-- Mismas firmas, con su respaldo antes. No escribe en ninguna fila que exista. Nada en el camino del pedido.
--
-- cambia: public.conta_erp10_salida_empresa · prueba: supabase/staging/sql/20261222_dkiqch_rectificativas_solas_y_un_turno_prueba.sql
-- cambia: public.conta_erp10_cola(integer) · prueba: supabase/staging/sql/20261222_dkiqch_rectificativas_solas_y_un_turno_prueba.sql
-- cambia: public.conta_erp10_pdf_pendientes(integer) · prueba: supabase/staging/sql/20261222_dkiqch_rectificativas_solas_y_un_turno_prueba.sql
-- cambia: public.conta_erp10_emitidas_por_salir(uuid,date) · prueba: supabase/staging/sql/20261222_dkiqch_rectificativas_solas_y_un_turno_prueba.sql
--
-- Vuelta atrás: supabase/vuelta-atras/20261222T2230_dkiqch_rectificativas_solas_y_un_turno.down.sql

select public._respaldar_funcion('public.conta_erp10_cola(integer)', '20261222T2230_dkiqch_rectificativas_solas_y_un_turno');
select public._respaldar_funcion('public.conta_erp10_pdf_pendientes(integer)', '20261222T2230_dkiqch_rectificativas_solas_y_un_turno');
select public._respaldar_funcion('public.conta_erp10_emitidas_por_salir(uuid,date)', '20261222T2230_dkiqch_rectificativas_solas_y_un_turno');

-- ── 1 · El interruptor ──────────────────────────────────────────────────────────────────────────────────────────────────
alter table public.conta_erp10_salida_empresa add column if not exists rectificativas_solas boolean not null default false;
alter table public.conta_erp10_salida_empresa alter column rectificativas_solas set default true;
comment on column public.conta_erp10_salida_empresa.rectificativas_solas is
  'ESP5 · Las rectificativas de venta suben a ERP10 por la conexión, como las facturas. Apagado, se meten a mano.';

alter table public.conta_erp10_envio add column if not exists por_mirar text;
comment on column public.conta_erp10_envio.por_mirar is
  'ESP5 · Una rectificativa que está en ERP10 pero no se guardó como se mandó. Mientras no se dé por igualado después, no sale otra.';

-- ── 2 · El turno para escribir en ERP10 ─────────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_erp10_salida_turno (
  company_id uuid primary key references public.company(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  turno uuid not null,
  quien text not null,
  cogido_en timestamptz not null default now(),
  hasta timestamptz not null
);
comment on table public.conta_erp10_salida_turno is 'ESP5 · Quién escribe ahora en la empresa de ERP10 de cada sociedad (la cola o el botón). Una fila por sociedad; caduca en «hasta».';
alter table public.conta_erp10_salida_turno enable row level security;
revoke all on public.conta_erp10_salida_turno from public, anon, authenticated;
grant select, insert, update, delete on public.conta_erp10_salida_turno to service_role;

create or replace function public.conta_erp10_turno_tomar(p_company uuid, p_quien text, p_segundos integer default 200)
returns uuid
language sql
security definer
set search_path to 'public'
as $function$
  -- Una sola sentencia: si hay un turno vivo no se toca y no devuelve nada.
  insert into public.conta_erp10_salida_turno as t (company_id, account_id, turno, quien, cogido_en, hasta)
  select c.id, c.account_id, gen_random_uuid(), coalesce(p_quien, ''), clock_timestamp(), clock_timestamp() + make_interval(secs => greatest(10, least(coalesce(p_segundos, 200), 600)))
    from public.company c where c.id = p_company
  on conflict (company_id) do update set turno = excluded.turno, quien = excluded.quien, cogido_en = excluded.cogido_en, hasta = excluded.hasta
   where t.hasta < clock_timestamp()
  returning turno
$function$;

create or replace function public.conta_erp10_turno_soltar(p_company uuid, p_turno uuid)
returns boolean
language sql
security definer
set search_path to 'public'
as $function$
  with d as (delete from public.conta_erp10_salida_turno t where t.company_id = p_company and t.turno = p_turno returning 1)
  select exists (select 1 from d)
$function$;

revoke all on function public.conta_erp10_turno_tomar(uuid, text, integer), public.conta_erp10_turno_soltar(uuid, uuid) from public, anon, authenticated;
grant execute on function public.conta_erp10_turno_tomar(uuid, text, integer), public.conta_erp10_turno_soltar(uuid, uuid) to service_role;

-- ── 3 · La cola suelta lo metido a mano ─────────────────────────────────────────────────────────────────────────────────
create or replace function public.conta_erp10_cola(p_limite integer DEFAULT 10)
 RETURNS TABLE(entry_id uuid, account_id uuid, company_id uuid, entry_date date, validado_en timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select e.id, e.account_id, e.company_id, e.entry_date, e.validated_at
    from public.journal_entry e
    join public.conta_erp10_salida_empresa z on z.company_id = e.company_id and z.account_id = e.account_id and z.encendida
   where e.status = 'validado'
     and e.entry_date >= z.desde
     and e.source_type not in ('migrated', 'opening', 'closing', 'template', 'reversal')
     and e.external_program is null and e.import_run_id is null
     -- ESP5 · Lo que una persona dijo que metió a mano en ERP10 no espera a nadie.
     and not exists (select 1 from public.conta_erp10_a_mano m where m.entry_id = e.id and m.company_id = e.company_id)
     and not public._conta_erp10_factura_frenada(e.company_id, e.id)
     and not exists (select 1 from public.conta_erp10_salida_partida p where p.entry_id = e.id and p.estado = 'salida')
     and not exists (select 1 from public.vat_book_entry v where v.entry_id = e.id and v.account_id = e.account_id and v.import_run_id is not null)
     and not exists (select 1 from public.supplier_invoice si where si.journal_entry_id = e.id and si.account_id = e.account_id and si.source = 'traida')
     and not exists (select 1 from public.customer_invoice ci where ci.entry_id = e.id and ci.company_id = e.company_id
                       and (ci.origin = 'traida' or ci.import_run_id is not null))
     -- Conectada, con su código de empresa de ERP10.
     and exists (select 1 from public.account_connector ac join public.connector k on k.id = ac.connector_id
                  where k.code = 'erp10' and ac.account_id = e.account_id and ac.scope = 'company' and ac.company_id = e.company_id
                    and ac.status = 'connected' and coalesce(btrim(ac.external_account_id), '') <> '')
     -- La prueba: la primera salida de la empresa, igualada después en el paso 3.
     and exists (select 1 from public.conta_erp10_igualado g
                  where g.company_id = e.company_id and g.account_id = e.account_id
                    and g.igualado_en > (select min(q.creado_en) from public.conta_erp10_envio q
                                          where q.company_id = e.company_id and q.account_id = e.account_id and q.estado = 'en_erp10'))
     -- Nada dos veces, y lo parado se queda parado.
     and not exists (select 1 from public.conta_erp10_envio v where v.entry_id = e.id and (
            (v.estado = 'en_erp10' and (v.lote_id is not null or v.cambiado_en > now() - interval '2 minutes'
                                        -- ESP5 · Metido a mano y por aquí no se puede apuntar: la cola ya lo miró y lo soltó.
                                        or (v.como = 'excel' and v.intentos >= 3)))
         or (v.estado = 'enviando' and v.cambiado_en > now() - interval '10 minutes')
         or (v.estado = 'no_pudo' and (v.intentos >= 3 or v.como = 'excel' or v.cambiado_en > now() - interval '5 minutes'))
         -- X31 · Lo que ya está en ERP10 espera a una persona.
         or v.estado = 'duda'))
   order by e.validated_at nulls last, e.id
   limit greatest(1, least(coalesce(p_limite, 10), 50))
$function$;

create or replace function public.conta_erp10_pdf_pendientes(p_limite integer DEFAULT 5)
 RETURNS TABLE(envio_id uuid, account_id uuid, company_id uuid, entry_date date, ejercicio text, serie text, documento integer, numero text, ruta text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select v.id, v.account_id, v.company_id, e.entry_date, v.erp10_ejercicio, v.erp10_serie, v.erp10_documento, ci.number_text, ci.pdf_path
    from public.conta_erp10_envio v
    join public.conta_erp10_salida_empresa z on z.company_id = v.company_id and z.account_id = v.account_id and z.encendida
    join public.journal_entry e on e.id = v.entry_id
    join public.customer_invoice ci on ci.entry_id = v.entry_id and ci.company_id = v.company_id and ci.pdf_path is not null
   where v.clase = 'emitida' and v.estado = 'en_erp10' and v.lote_id is not null and not v.enlazada
     and v.erp10_ejercicio is not null and v.erp10_serie is not null and v.erp10_documento is not null
     and v.pdf is distinct from 'subido'
     -- ESP5 · A la que metió una persona a mano en ERP10 no se le sube nada.
     and v.como is distinct from 'excel'
     -- Uno que falla se prueba cada media hora, y como mucho un mes.
     and v.cambiado_en < now() - interval '30 minutes' and v.creado_en > now() - interval '31 days'
   order by v.cambiado_en
   limit greatest(1, least(coalesce(p_limite, 5), 20))
$function$;

-- ── 4 · La rectificativa, con la factura que corrige ────────────────────────────────────────────────────────────────────
create or replace function public.conta_erp10_emitidas_por_salir(p_company uuid, p_mes date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_c public.company;
  v_ps jsonb;
  v_ids uuid[];
  v_r jsonb;
  v_solas boolean;
begin
  select * into v_c from public.company where id = p_company;
  if v_c.id is null then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if auth.uid() is not null and not public.belongs_to_account(v_c.account_id) then
    raise exception 'Esa empresa no está.' using errcode = 'P0002';
  end if;
  -- ESP5 · ¿Suben solas las rectificativas de esta empresa? Con el interruptor y conectada: sin conexión, a mano.
  select z.rectificativas_solas and exists (select 1 from public.account_connector ac join public.connector k on k.id = ac.connector_id
                                             where k.code = 'erp10' and ac.account_id = z.account_id and ac.scope = 'company' and ac.company_id = z.company_id
                                               and ac.status = 'connected' and coalesce(btrim(ac.external_account_id), '') <> '')
    into v_solas from public.conta_erp10_salida_empresa z where z.company_id = v_c.id and z.account_id = v_c.account_id;
  v_solas := coalesce(v_solas, false);
  -- Las mismas reglas que enseña la pantalla: solo las emitidas que salen, sin los días del TPV.
  v_ps := public.conta_erp10_por_salir(v_c.id, p_mes);
  select coalesce(array_agg((p ->> 'entry_id')::uuid), '{}') into v_ids
    from jsonb_array_elements(v_ps -> 'partidas') p
   where p ->> 'clase' = 'emitida' and (p ->> 'sale')::boolean and p ->> 'origen' <> 'sales_day';

  with e as (
    select e.* from public.journal_entry e
     where e.id = any (v_ids) and e.company_id = v_c.id and e.account_id = v_c.account_id
  ),
  ci as (
    select distinct on (e.id) e.id as entry_id, f.id, f.number_text, f.issue_date, f.doc_type, f.origin, f.customer, f.party_id,
           f.pdf_path, f.surcharge_amount, f.withholding_amount, f.series_code, f.operation_date /* wcj5pf */,
           -- ESP5 · La factura que corrige.
           f.doc_type = 'rectificativa' as es_rect, o.number_text as corrige_numero, o.issue_date as corrige_fecha,
           -- ¿Está ya en ERP10? La traída de allí, la de antes de salir a ERP10, la que entró, la que salió con el Excel y la metida a mano.
           (o.origin = 'traida' or o.import_run_id is not null or o.issue_date < (select z.desde from public.conta_erp10_salida_empresa z where z.company_id = f.company_id)
            or exists (select 1 from public.conta_erp10_envio v where v.entry_id = o.entry_id and v.company_id = o.company_id and v.estado = 'en_erp10')
            or exists (select 1 from public.conta_erp10_salida_partida q where q.entry_id = o.entry_id and q.company_id = o.company_id and q.estado = 'salida')
            or exists (select 1 from public.conta_erp10_a_mano m where m.entry_id = o.entry_id and m.company_id = o.company_id)) as corrige_dentro,
           -- X36c · La base de las líneas que llevan retención (la de la autónoma va línea a línea).
           (select sum(cl.amount) from public.customer_invoice_line cl
             where cl.invoice_id = f.id and cl.account_id = f.account_id and cl.withholding_rate_id is not null) as retencion_base
      from e
      join public.customer_invoice f on f.account_id = e.account_id and f.company_id = e.company_id
                                    and (f.entry_id = e.id or (e.source_type = 'customer_invoice' and f.id = e.source_id))
      left join public.customer_invoice o on o.id = f.corrects_id and o.account_id = f.account_id and o.company_id = f.company_id
     order by e.id, (f.entry_id = e.id) desc
  ),
  libro as (
    select v.entry_id, min(v.number) as numero, min(v.issue_date) as fecha, min(v.counterpart_tax_id) as nif, min(v.counterpart_name) as nombre,
           min(v.invoice_type) as tipo, bool_or(v.invoice_type like 'R%') as rect,
           sum(coalesce(v.surcharge_amount, 0)) as recargo, sum(coalesce(v.withholding_amount, 0)) as retencion,
           max(v.withholding_rate) as retencion_pct
      from public.vat_book_entry v join e on e.id = v.entry_id
     where v.account_id = v_c.account_id and v.voided_at is null and v.book = 'issued'
     group by v.entry_id
  ),
  lineas as (
    select l.entry_id, l.position, a.code, a.template_code, l.debit, l.credit, t.rate, t.treatment, l.tax_base, l.vat_book
      from public.journal_line l
      join e on e.id = l.entry_id
      join public.company_account a on a.id = l.company_account_id and a.account_id = l.account_id
      left join public.tax_rate t on t.id = l.tax_rate_id
     where l.account_id = v_c.account_id
  ),
  trato as (
    -- El tratamiento del IVA: el de los tipos del asiento y, si es una factura de venta, el de sus líneas.
    select x.entry_id, array_agg(distinct x.treatment) as tratos
      from (select l.entry_id, l.treatment from lineas l where l.treatment is not null
            union all
            select c.entry_id, t.treatment
              from ci c join public.customer_invoice_line cl on cl.invoice_id = c.id and cl.account_id = v_c.account_id
              join public.tax_rate t on t.id = cl.tax_rate_id) x
     group by x.entry_id
  ),
  doc as (
    select distinct on (d.entry_id) d.entry_id, d.storage_path, d.file_name
      from public.journal_entry_document d join e on e.id = d.entry_id
     where d.account_id = v_c.account_id
     order by d.entry_id, d.created_at desc
  ),
  cuentas as (
    select distinct a.id, a.code, a.template_code, a.name
      from lineas l join public.company_account a on a.company_id = v_c.id and a.account_id = v_c.account_id and a.code = l.code
  ),
  terceros as (
    -- El cliente enlazado a la cuenta: su NIF y su nombre.
    select distinct on (c.id) c.id, p.tax_id, p.name
      from cuentas c
      join public.company_account_link k on k.company_account_id = c.id and k.company_id = v_c.id and k.account_id = v_c.account_id
                                        and k.entity = 'customer' and k.role = 'principal'
      join public.party p on p.id::text = k.entity_id and p.account_id = v_c.account_id
     order by c.id, k.created_at
  )
  select jsonb_build_object(
    'mes', v_ps -> 'mes', 'codigo', v_ps -> 'codigo', 'largo', v_ps -> 'largo',
    'emitidas', coalesce((select jsonb_agg(jsonb_build_object(
        'entryId', e.id, 'fecha', e.entry_date,
        'factura', jsonb_build_object('numero', coalesce(nullif(btrim(ci.number_text), ''), lb.numero, e.document_ref),
                                      'fecha', coalesce(ci.issue_date, lb.fecha, e.document_date, e.entry_date),
                                      'operacion', ci.operation_date /* btgor2 */),
        'cliente', jsonb_build_object(
            'nombre', coalesce(nullif(btrim(ci.customer ->> 'nombre'), ''), lb.nombre, e.concept),
            'nif', coalesce(nullif(btrim(ci.customer ->> 'nif'), ''), lb.nif)),
        'origen', ci.origin,
        'rectificativa', coalesce(ci.doc_type = 'rectificativa', false) or coalesce(lb.rect, false),
        -- ESP5 · Solo si las rectificativas de la empresa suben solas: sin ella, la salida las deja para meterlas a mano.
        'rectifica', case when v_solas and ci.es_rect and nullif(btrim(ci.corrige_numero), '') is not null and ci.corrige_fecha is not null
                          then jsonb_build_object('numero', btrim(ci.corrige_numero), 'fecha', ci.corrige_fecha, 'espera', ci.corrige_dentro is not true) end,
        'tipoFactura', lb.tipo,
        'operacion', case
            when 'intra_eu' = any (tr.tratos) then 'intra'
            when 'reverse_charge' = any (tr.tratos) then 'isp'
            when 'exempt' = any (tr.tratos) then 'exenta'
            when 'not_subject' = any (tr.tratos) then 'no_sujeta'
            else 'interior' end,
        'recargo', greatest(coalesce(ci.surcharge_amount, 0), coalesce(lb.recargo, 0)),
        'retencion', greatest(coalesce(ci.withholding_amount, 0), coalesce(lb.retencion, 0)),
        -- X36c · Su serie (la de Sumied, la misma que en Cegid) y la base y el % de su retención.
        'serie', coalesce((select z.series_erp10->'emitidas'->>btrim(ci.series_code) from public.conta_erp10_salida_empresa z where z.company_id = v_c.id),
                          -- ESP5 · En ERP10 las rectificativas de venta van en la serie 1 (la 2 es la de las recibidas).
                          case when v_solas and ci.es_rect then '1' end, nullif(btrim(ci.series_code), '')),
        'retencionBase', ci.retencion_base,
        'retencionPct', lb.retencion_pct,
        'lineas', (select jsonb_agg(jsonb_build_object('cuenta', l.code, 'plantilla', l.template_code, 'debe', l.debit, 'haber', l.credit,
                      'tipoIva', l.rate, 'baseIva', l.tax_base, 'conLibro', coalesce(l.vat_book = 'issued', false))
                      order by l.position) from lineas l where l.entry_id = e.id),
        'tienePdf', d.entry_id is not null or ci.pdf_path is not null,
        'pdf', case when d.entry_id is not null then jsonb_build_object('ruta', d.storage_path, 'nombre', d.file_name)
                    when ci.pdf_path is not null then jsonb_build_object('ruta', ci.pdf_path, 'nombre', regexp_replace(ci.pdf_path, '^.*/', ''))
               end)
        order by e.entry_date, e.series, e.number)
      from e left join ci on ci.entry_id = e.id left join libro lb on lb.entry_id = e.id
             left join trato tr on tr.entry_id = e.id left join doc d on d.entry_id = e.id), '[]'::jsonb),
    'cuentas', coalesce((select jsonb_agg(jsonb_build_object('codigo', c.code, 'plantilla', c.template_code, 'nombre', c.name,
        'nif', t.tax_id, 'gastoHabitual', null) order by c.code)
      from cuentas c left join terceros t on t.id = c.id), '[]'::jsonb),
    'yaSalidas', coalesce((select jsonb_object_agg(s.codigo_erp10, s.codigo)
      from public.conta_erp10_subcuenta_salida s where s.company_id = v_c.id and s.account_id = v_c.account_id), '{}'::jsonb),
    'corregidas', coalesce((select jsonb_agg(jsonb_build_object(
        'entryId', p.entry_id, 'numero', f.number_text, 'salioEn', l.creado_en,
        'rectificativa', r.number_text, 'fecha', r.issue_date,
        'queHacer', format(case when v_solas and r.entry_id is not null and coalesce(r.withholding_amount, 0) = 0 and coalesce(r.surcharge_amount, 0) = 0 then 'Salió a ERP10 y después se corrigió con la %s, que sube sola. Esta no se vuelve a mandar.'
                                else 'Salió a ERP10 y después se corrigió con la %s: métela a mano en ERP10. No se vuelve a mandar.' end, r.number_text))
        order by r.issue_date, r.number_text)
      from public.conta_erp10_salida_partida p
      join public.conta_erp10_salida_lote l on l.id = p.lote_id
      join public.customer_invoice f on f.entry_id = p.entry_id and f.account_id = p.account_id
      join public.customer_invoice r on r.corrects_id = f.id and r.account_id = f.account_id and r.status <> 'borrador'
     where p.company_id = v_c.id and p.account_id = v_c.account_id and p.estado = 'salida' and p.clase = 'emitida'
        -- ESP5 · Si su rectificativa ya está en ERP10 (subió sola o la metió una persona), no hay nada que hacer.
        and not exists (select 1 from public.conta_erp10_envio v where v.entry_id = r.entry_id and v.company_id = r.company_id and v.estado = 'en_erp10')
        and not exists (select 1 from public.conta_erp10_salida_partida q where q.entry_id = r.entry_id and q.company_id = r.company_id and q.estado = 'salida')
        and not exists (select 1 from public.conta_erp10_a_mano m where m.entry_id = r.entry_id and m.company_id = r.company_id)), '[]'::jsonb)
  ) into v_r;
  return v_r;
end $function$;
