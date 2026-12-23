-- supabase/migrations/20261224T0230_f2g5nn_emitida_a_su_cliente.sql
--
-- EMC1 · LAS FACTURAS QUE EMITE EL DESPACHO, A LOS GASTOS DE CADA CLIENTE, CON SU PDF. Julio, 23/12: «hay que pasar los PDF de las facturas
-- emitidas de QBO y Anny, cada una a su cliente», «pero no por email, es subir a la contabilidad de cada cliente».
--   1. conta_emisor_a_clientes: qué empresas del despacho pasan sus emitidas y de qué fechas. Se siembran QBO y la autónoma, del 01/10 al 31/12/2026
--      (antes no hay PDF en Sumied).
--   2. conta_emitida_a_cliente: qué emitida es qué recibida. Impide pasar la misma dos veces.
--   3. conta_emitidas_a_clientes_pendientes: las que faltan. El cliente, por su ficha del despacho o, si no, por su N.I.F.; solo empresas activas de
--      la MISMA cuenta (regla 9) y con su trimestre sin cerrar.
--   4. conta_emitida_a_cliente_apuntar: una, con su PDF ya copiado. Si el cliente ya la tiene (mismo número y total), solo le pone el PDF si le
--      falta; si tiene otra del mismo importe y fecha con otro número, NO entra y queda en duda; si no la tiene, entra en Compras «Por revisar», con
--      los datos de la propia factura (no se lee el PDF con IA). NO hace ningún asiento.
--   5. conta_emitidas_a_clientes_despertar y su cron, cada diez minutos: llama a conta-emitidas-a-clientes solo si hay alguna. Quien pase a
--      Sumied más tarde recibe las suyas.
-- NADA se manda por correo ni a ERP10. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261224T0230_f2g5nn_emitida_a_su_cliente.down.sql

create table if not exists public.conta_emisor_a_clientes (
  company_id uuid primary key references public.company(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  desde date not null,
  hasta date not null,
  creado_en timestamptz not null default now(),
  check (hasta >= desde)
);
create index if not exists conta_emisor_a_clientes_cuenta on public.conta_emisor_a_clientes (account_id);
alter table public.conta_emisor_a_clientes enable row level security;
revoke all on table public.conta_emisor_a_clientes from public, anon, authenticated;
grant select on table public.conta_emisor_a_clientes to service_role;
comment on table public.conta_emisor_a_clientes is
  'EMC1 · Las empresas del despacho cuyas facturas emitidas pasan, con su PDF, a los gastos de cada cliente, y de qué fechas.';

create table if not exists public.conta_emitida_a_cliente (
  emitida_id uuid primary key references public.customer_invoice(id) on delete cascade,
  recibida_id uuid references public.supplier_invoice(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  -- nueva: la creó el pase; pdf_puesto: el cliente la tenía sin PDF; ya_estaba: la tenía con PDF; duda: tiene una parecida y no se toca; fallo: se reintenta.
  estado text not null check (estado in ('nueva', 'pdf_puesto', 'ya_estaba', 'duda', 'fallo')),
  motivo text,
  intentos integer not null default 1 check (intentos > 0),
  creado_en timestamptz not null default now(),
  cambiado_en timestamptz not null default now(),
  check (estado = 'fallo' or recibida_id is not null or estado = 'duda')
);
create unique index if not exists conta_emitida_a_cliente_recibida on public.conta_emitida_a_cliente (recibida_id) where estado in ('nueva', 'pdf_puesto', 'ya_estaba');
create index if not exists conta_emitida_a_cliente_recibida_fk on public.conta_emitida_a_cliente (recibida_id);
create index if not exists conta_emitida_a_cliente_cuenta on public.conta_emitida_a_cliente (account_id);
create index if not exists conta_emitida_a_cliente_empresa on public.conta_emitida_a_cliente (company_id);
alter table public.conta_emitida_a_cliente enable row level security;
revoke all on table public.conta_emitida_a_cliente from public, anon, authenticated;
grant select on table public.conta_emitida_a_cliente to service_role;
comment on table public.conta_emitida_a_cliente is
  'EMC1 · Qué factura emitida por el despacho (emitida_id) es qué factura recibida de su cliente (recibida_id). company_id y account_id, los del cliente. La escribe solo conta_emitida_a_cliente_apuntar.';

-- El último grupo de cifras de un número: «2026/1/2745», «1/2745» y «2745» son la misma.
create or replace function public._conta_numero_final(p text)
returns bigint language sql immutable parallel safe set search_path = public as $$
  select nullif(left(ltrim(substring(coalesce(p, '') from '([0-9]+)[^0-9]*$'), '0'), 15), '')::bigint
$$;
revoke all on function public._conta_numero_final(text) from public, anon, authenticated;

create or replace function public.conta_emitidas_a_clientes_pendientes(p_limite integer default 10)
returns table (emitida_id uuid, account_id uuid, company_id uuid, pdf_ruta text, pdf_sha256 text, destino text)
language sql stable security definer set search_path = public as $$
  with emi as materialized (
    select i.id, i.account_id, i.company_id, i.party_id, i.issue_date, i.pdf_path, i.pdf_sha256, public._conta_nif_clave(i.customer->>'nif') as nif
      from public.conta_emisor_a_clientes m join public.customer_invoice i on i.company_id = m.company_id and i.account_id = m.account_id
      left join public.conta_emitida_a_cliente h on h.emitida_id = i.id
     where i.status = 'emitida' and i.issue_date between m.desde and m.hasta and i.pdf_path is not null and i.pdf_sha256 is not null
       -- Diez minutos sin tocarse: recién emitida puede cambiar su PDF.
       and i.updated_at < now() - interval '10 minutes'
       and (h.emitida_id is null or (h.estado = 'fallo' and h.intentos < 5 and h.cambiado_en < now() - interval '30 minutes'))
  ), cli as (
    select e.*, coalesce(
        (select d.company_id from public.conta_despacho_empresa d where d.account_id = e.account_id and d.party_id = e.party_id and d.company_id is not null limit 1),
        (select case when count(*) = 1 then (array_agg(c.id))[1] end from public.company c
          where c.account_id = e.account_id and length(e.nif) >= 8 and public._conta_nif_clave(c.tax_id) = e.nif)) as cliente
      from emi e
  )
  select x.id, c.account_id, c.id, x.pdf_path, x.pdf_sha256, c.account_id || '/del-despacho/' || c.id || '/' || x.id || '.pdf'
    from cli x join public.company c on c.id = x.cliente and c.account_id = x.account_id and c.is_active and c.id <> x.company_id
   where not public.conta_mes_cerrado(c.id, x.issue_date) and public._conta_iva_trimestre_cerrado(c.id, x.issue_date) is null
   order by x.issue_date, x.id
   limit greatest(1, least(coalesce(p_limite, 10), 50))
$$;
revoke all on function public.conta_emitidas_a_clientes_pendientes(integer) from public, anon, authenticated;
grant execute on function public.conta_emitidas_a_clientes_pendientes(integer) to service_role;
comment on function public.conta_emitidas_a_clientes_pendientes(integer) is
  'EMC1 · Las emitidas del despacho que faltan en los gastos de su cliente, con la ruta de su PDF y dónde copiarlo (receipt-uploads). Solo servicio.';

create or replace function public.conta_emitida_a_cliente_apuntar(p_emitida uuid, p_company uuid, p_ruta text, p_bytes integer, p_fallo text default null)
returns text language plpgsql security definer set search_path = public as $$
declare
  i public.customer_invoice; c public.company; em public.company; v public.supplier_invoice; v_h public.conta_emitida_a_cliente;
  v_nif text; v_tipos jsonb; v_sb numeric; v_si numeric; v_sup numeric; v_ret uuid; v_pct numeric; v_ok boolean; v_leida jsonb; v_in uuid; v_fac uuid; v_estado text; v_motivo text;
begin
  select * into i from public.customer_invoice where id = p_emitida;
  select * into c from public.company where id = p_company;
  if i.id is null or c.id is null or c.account_id <> i.account_id or c.id = i.company_id then raise exception 'EMC1: esa factura no es para esa empresa.' using errcode = '22023'; end if;
  if not exists (select 1 from public.conta_emisor_a_clientes m where m.company_id = i.company_id and i.issue_date between m.desde and m.hasta) then
    raise exception 'EMC1: ese emisor no pasa sus facturas a sus clientes.' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('emc1:' || p_company, 0));
  select * into v_h from public.conta_emitida_a_cliente where emitida_id = p_emitida for update;
  if v_h.emitida_id is not null and v_h.estado <> 'fallo' then return v_h.estado; end if;

  if p_fallo is not null then
    insert into public.conta_emitida_a_cliente (emitida_id, account_id, company_id, estado, motivo) values (i.id, c.account_id, c.id, 'fallo', left(p_fallo, 200))
    on conflict (emitida_id) do update set motivo = excluded.motivo, intentos = conta_emitida_a_cliente.intentos + 1, cambiado_en = now();
    return 'fallo';
  end if;
  if i.status <> 'emitida' then raise exception 'EMC1: la factura ya no está emitida.' using errcode = '22023'; end if;
  if left(p_ruta, 37) <> c.account_id::text || '/' or p_ruta like '%..%' or coalesce(p_bytes, 0) <= 0 then raise exception 'EMC1: el PDF no está en la carpeta de la cuenta.' using errcode = '22023'; end if;
  select * into em from public.company where id = i.company_id;
  v_nif := public._conta_nif_clave(em.tax_id);

  -- ¿La tiene ya? El mismo número (sea cual sea la serie con que se escribió) y total; si no, una parecida, que no se toca.
  select s.* into v from public.supplier_invoice s left join public.supplier p on p.id = s.supplier_id
   where s.company_id = c.id and s.account_id = c.account_id and s.discarded_at is null and s.status not in ('anulada', 'descartada')
     and public._conta_nif_clave(coalesce(p.tax_id, s.issuer_tax_id, s.reading->'factura'->'proveedor'->>'nif')) = v_nif
     and (public._conta_numero_final(s.invoice_number) = i.number and extract(year from s.invoice_date) = extract(year from i.issue_date)
          and coalesce(split_part(substring(s.invoice_number from '([0-9]+/[0-9]+)$'), '/', 1), i.series_code) = i.series_code
          or abs(abs(s.grand_total) - abs(i.total)) <= 0.02 and s.invoice_date between i.issue_date - 3 and i.issue_date + 3
             and not exists (select 1 from public.conta_emitida_a_cliente h where h.recibida_id = s.id and h.estado in ('nueva', 'pdf_puesto', 'ya_estaba')))
   order by (public._conta_numero_final(s.invoice_number) = i.number and abs(abs(s.grand_total) - abs(i.total)) <= 0.02) desc nulls last, s.created_at limit 1;
  if v.id is not null then
    if public._conta_numero_final(v.invoice_number) = i.number and abs(abs(v.grand_total) - abs(i.total)) <= 0.02 then
      if v.raw_document_url is null then
        update public.supplier_invoice set raw_document_url = p_ruta, no_document_at = null, no_document_reason = null, no_document_by_name = null, updated_at = now() where id = v.id;
        delete from public.conta_recibida_pdf r where r.invoice_id = v.id;
        insert into public.supplier_invoice_change (account_id, supplier_invoice_id, by_name, what, cambios)
        values (c.account_id, v.id, 'Sumied', 'papel', jsonb_build_array(jsonb_build_object('campo', 'documento', 'antes', null, 'ahora', p_ruta, 'nombre', 'El de la factura del despacho')));
        v_estado := 'pdf_puesto';
      else v_estado := 'ya_estaba'; end if;
    else
      v_estado := 'duda'; v_motivo := 'El cliente tiene una de este emisor con el mismo número y otro total, o con el mismo importe y fecha y otro número.';
    end if;
  elsif exists (select 1 from public.vat_book_entry b where b.company_id = c.id and b.account_id = c.account_id and b.book in ('received', 'investment') and b.voided_at is null
                  and public._conta_nif_clave(b.counterpart_tax_id) = v_nif and public._conta_numero_final(coalesce(b.received_number, b.number)) = i.number
                  and extract(year from b.issue_date) = extract(year from i.issue_date)) then
    v_estado := 'duda'; v_motivo := 'Está en su libro de I.V.A. con ese número, sin factura en Compras.';
  end if;
  -- El mismo papel, que ya llegó por otro lado (la cuenta no admite dos veces el mismo PDF): no entra otra vez.
  if v_estado is null and exists (select 1 from public.document_inbox d where d.account_id = c.account_id and d.sha256 = i.pdf_sha256) then
    v_estado := 'duda'; v_motivo := 'Ese mismo PDF ya llegó a los documentos de la cuenta.';
  end if;
  if v_estado is not null then
    insert into public.conta_emitida_a_cliente (emitida_id, recibida_id, account_id, company_id, estado, motivo) values (i.id, v.id, c.account_id, c.id, v_estado, v_motivo)
    on conflict (emitida_id) do update set recibida_id = excluded.recibida_id, estado = excluded.estado, motivo = excluded.motivo, cambiado_en = now();
    return v_estado;
  end if;

  -- Sus bases por tipo, de sus líneas; y su retención, de la factura o de sus líneas si es una sola.
  select coalesce(jsonb_agg(jsonb_build_object('tipo', t.p, 'base', t.b, 'cuota', t.q, 'recargoTipo', null, 'recargo', 0) order by t.p), '[]'::jsonb), coalesce(sum(t.b), 0), coalesce(sum(t.q), 0)
    into v_tipos, v_sb, v_si
    from (select coalesce(l.tax_pct, 0) p, sum(l.amount) b, sum(l.tax_amount) q from public.customer_invoice_line l where l.invoice_id = i.id group by 1) t;
  select coalesce(sum(x.amount), 0) into v_sup from public.customer_invoice_suplido x where x.invoice_id = i.id;
  if coalesce(i.withholding_amount, 0) <> 0 then
    v_ret := coalesce(i.withholding_rate_id, (select case when count(distinct l.withholding_rate_id) = 1 then (array_agg(l.withholding_rate_id) filter (where l.withholding_rate_id is not null))[1] end from public.customer_invoice_line l where l.invoice_id = i.id));
    select rate into v_pct from public.withholding_rate where id = v_ret;
    if v_ret is null then raise exception 'EMC1: su retención no tiene un tipo solo.' using errcode = '22023'; end if;
  end if;
  v_ok := abs(v_sb - i.base) <= 0.01 and abs(v_si - i.tax) <= 0.01 and v_sup = 0 and coalesce(i.surcharge_amount, 0) = 0
          and abs(i.base + i.tax - coalesce(i.withholding_amount, 0) - i.total) <= 0.01;
  -- La misma forma que una factura leída, con los datos de la propia factura: su proveedor lo pone Sumied como con cualquier otra (R14).
  v_leida := jsonb_build_object(
    'factura', jsonb_build_object(
      'proveedor', jsonb_build_object('nombre', em.legal_name, 'nif', em.tax_id, 'email', em.email, 'telefono', em.phone, 'web', em.website,
         'direccion', nullif(concat_ws(', ', nullif(btrim(concat_ws(' ', em.fiscal_street_type, em.fiscal_street, em.fiscal_number, em.fiscal_extra)), ''), nullif(btrim(concat_ws(' ', em.fiscal_postal_code, em.fiscal_city)), '')), '')),
      'destinatario', jsonb_build_object('nombre', i.customer->>'nombre', 'nif', i.customer->>'nif'),
      'numero', i.number_text, 'numeroClave', public.conta_clave_numero(i.number_text), 'fecha', i.issue_date, 'vencimiento', i.due_date,
      'clase', case when i.doc_type = 'rectificativa' then 'rectificativa' else 'completa' end,
      'rectificaA', (select o.number_text from public.customer_invoice o where o.id = i.corrects_id),
      'tipos', v_tipos, 'base', i.base, 'cuota', i.tax, 'recargo', 0,
      'retencion', case when v_ret is not null then jsonb_build_object('tipo', v_pct, 'importe', i.withholding_amount) end,
      'total', i.total, 'iban', null, 'forma', null, 'desgloseDe', 'lineas'),
    'comprobaciones', case when v_ok then '[]'::jsonb else jsonb_build_array(jsonb_build_object('id', 'del_despacho', 'ok', false, 'grave', false, 'texto', 'Lleva suplidos o sus líneas no suman la factura: mírala.')) end,
    'confianza', case when v_ok then 'seguro' else 'duda' end, 'porque', jsonb_build_array('Es la factura que emitió el despacho en Sumied.'));

  insert into public.document_inbox (account_id, company_id, channel, status, file_bucket, file_path, file_name, mime_type, size_bytes, sha256, doc_kind, doc_kind_by, reason, created_by_name)
  values (c.account_id, c.id, 'portal', 'recibido', 'receipt-uploads', p_ruta, regexp_replace(i.number_text, '[^A-Za-z0-9._-]+', '-', 'g') || '.pdf', 'application/pdf', p_bytes, i.pdf_sha256, 'factura', 'regla',
          'La emitió el despacho en Sumied.', 'Sumied')
  returning id into v_in;
  insert into public.supplier_invoice (account_id, company_id, doc_kind, invoice_number, invoice_date, due_date, status, source, raw_document_url, tax_base_total, tax_total, grand_total,
                                       withholding_rate_id, withholding_amount, withholding_base, needs_review, notes, created_by_name, arrival_channel, reading, reading_confidence, inbox_id)
  values (c.account_id, c.id, case when i.total < 0 then 'credit_note' else 'invoice' end, i.number_text, i.issue_date, i.due_date, 'en_revision', 'ocr', p_ruta, i.base, i.tax, i.total,
          v_ret, case when v_ret is not null then abs(i.withholding_amount) end, case when v_ret is not null then i.base end, not v_ok,
          case when v_sup <> 0 then 'Lleva suplidos: ' || v_sup || ' €.' end, 'Sumied', 'portal', v_leida, case when v_ok then 'seguro' else 'duda' end, v_in)
  returning id into v_fac;
  insert into public.supplier_invoice_tax (account_id, supplier_invoice_id, vat_pct, base, vat_amount)
  select c.account_id, v_fac, (t->>'tipo')::numeric, (t->>'base')::numeric, (t->>'cuota')::numeric from jsonb_array_elements(v_tipos) t;
  insert into public.supplier_invoice_line (supplier_invoice_id, raw_text, qty, unit_price, line_amount, vat_pct, position)
  select v_fac, l.concept, l.quantity, l.unit_price, l.amount, l.tax_pct, l.position from public.customer_invoice_line l where l.invoice_id = i.id;
  update public.document_inbox set status = 'factura', supplier_invoice_id = v_fac, updated_at = now() where id = v_in;
  insert into public.document_activity (account_id, company_id, inbox_id, supplier_invoice_id, actor, actor_name, action, text)
  values (c.account_id, c.id, v_in, v_fac, 'folvy', 'Sumied', 'leida', format('Ha entrado la %s que emitió %s en Sumied, con su PDF.', i.number_text, em.legal_name));
  insert into public.conta_emitida_a_cliente (emitida_id, recibida_id, account_id, company_id, estado) values (i.id, v_fac, c.account_id, c.id, 'nueva')
  on conflict (emitida_id) do update set recibida_id = excluded.recibida_id, estado = 'nueva', motivo = null, cambiado_en = now();
  return 'nueva';
end $$;
revoke all on function public.conta_emitida_a_cliente_apuntar(uuid, uuid, text, integer, text) from public, anon, authenticated;
grant execute on function public.conta_emitida_a_cliente_apuntar(uuid, uuid, text, integer, text) to service_role;
comment on function public.conta_emitida_a_cliente_apuntar(uuid, uuid, text, integer, text) is
  'EMC1 · Pone una emitida del despacho, con su PDF ya copiado, en las compras de su cliente («Por revisar»); si ya la tiene, solo le pone el PDF que le falte. No hace asientos. Solo servicio.';

create or replace function public.conta_emitidas_a_clientes_despertar()
returns void language plpgsql security definer set search_path = public as $$
declare v_secreto text;
begin
  if not exists (select 1 from public.conta_emitidas_a_clientes_pendientes(1)) then return; end if;
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'cron_secret';
  if v_secreto is null then raise exception 'Falta cron_secret en el Vault: no se puede despertar a conta-emitidas-a-clientes.' using errcode = '55000'; end if;
  perform net.http_post(url := public._project_url() || '/functions/v1/conta-emitidas-a-clientes',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secreto), body := '{}'::jsonb, timeout_milliseconds := 120000);
end $$;
revoke all on function public.conta_emitidas_a_clientes_despertar() from public, anon, authenticated;
grant execute on function public.conta_emitidas_a_clientes_despertar() to service_role;

insert into public.conta_emisor_a_clientes (company_id, account_id, desde, hasta)
select c.id, c.account_id, date '2026-10-01', date '2026-12-31' from public.company c
 where c.id in ('58e574ec-012a-4483-9f5b-3501cc023ba4', 'dc43e21d-2992-4eb3-a378-c867f86d6644') and c.account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
on conflict (company_id) do nothing;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') and to_regclass('vault.secrets') is not null then
    if exists (select 1 from vault.secrets where name = 'cron_secret') and not exists (select 1 from cron.job where jobname = 'conta-emitidas-a-clientes') then
      perform cron.schedule('conta-emitidas-a-clientes', '4-59/10 * * * *', $cron$select public.conta_emitidas_a_clientes_despertar()$cron$);
    end if;
  end if;
end $$;
