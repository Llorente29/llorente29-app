-- supabase/migrations/20261224T0505_yuvo75_emc7_pdf_de_las_traidas.sql
-- cambia: public.conta_emitida_a_cliente_apuntar(uuid,uuid,text,integer,text) · prueba: supabase/staging/sql/20261224_yuvo75_emc7_pdf_de_las_traidas_prueba.sql
-- cambia: public.conta_emitidas_a_clientes_pendientes(integer) · prueba: supabase/staging/sql/20261224_yuvo75_emc7_pdf_de_las_traidas_prueba.sql
--
-- EMC7 · Las facturas que QBO emitió desde Cegid (las 242 de octubre y 7 de noviembre) llegaron a Sumied sin su PDF, y sin él no pasan a los libros
-- de su cliente (EMC1). Aquí se baja el que tienen en ERP10 y se guarda con la factura; el pase de EMC1 hace el resto.
--   1. conta_emitida_erp10_pdf: la cola, una fila por factura. Solo las traídas de ERP10 de los emisores de EMC1 y en sus fechas (del 01/10/2026 en adelante).
--   2. conta_emitida_erp10_pdf_reclamar y _apuntar: las usa la función conta-erp10-pdf, que ya baja los de los autónomos, una lectura detrás de otra. De noche,
--      con el cuadre en marcha, o con una salida de asientos de esa empresa en marcha, espera.
--   3. conta_emitida_erp10_pdf_despertar y su cron, cada diez minutos: esa función ya se despierta cada minuto mientras quede algo de los autónomos;
--      esto la despierta cuando de aquello no queda nada y falta alguna de estas.
--   4. _conta_emitida_espera_a_cegid: la que está en Cegid y aún no en Sumied, o la traída cuyo cliente no se ha leído en Cegid hace menos de día y medio, espera.
--   5. conta_emitidas_a_clientes_pendientes: no saca las que esperan, ni una traída para una empresa con otro N.I.F. (salvo las que Julio dijo que son la misma).
--   6. conta_emitida_a_cliente_apuntar: para que NINGUNA quede dos veces, casa la serie de las traídas y mira más lejos una del mismo importe. Sus bases salen
--      del libro de expedidas, porque no tienen líneas. La que el cliente tiene con fecha de antes del 01/10 no se toca.
-- AÑADE una tabla, cinco funciones y un cron. CAMBIA, con su respaldo, dos funciones (misma firma). No cambia ninguna fila. NO se manda nada a nadie ni se escribe
-- en ERP10. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261224T0505_yuvo75_emc7_pdf_de_las_traidas.down.sql

create table if not exists public.conta_emitida_erp10_pdf (
  invoice_id uuid primary key references public.customer_invoice(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'guardado', 'sin_pdf', 'no_es', 'fallo')),
  intentos integer not null default 0 check (intentos >= 0),
  motivo text,
  siguiente_intento timestamptz,
  creado_en timestamptz not null default now(),
  cambiado_en timestamptz not null default now()
);
create index if not exists conta_emitida_erp10_pdf_cuenta on public.conta_emitida_erp10_pdf (account_id);
create index if not exists conta_emitida_erp10_pdf_empresa on public.conta_emitida_erp10_pdf (company_id);
create index if not exists conta_emitida_erp10_pdf_pendiente on public.conta_emitida_erp10_pdf (siguiente_intento) where estado = 'pendiente';
alter table public.conta_emitida_erp10_pdf enable row level security;
revoke all on table public.conta_emitida_erp10_pdf from public, anon, authenticated;
grant select on table public.conta_emitida_erp10_pdf to service_role;
comment on table public.conta_emitida_erp10_pdf is
  'EMC7 · El PDF en ERP10 de cada factura emitida que se trajo de allí. sin_pdf: ERP10 no lo tiene. no_es: el que da no es el de esa factura. Solo servicio.';

-- Las que faltan: su documento en ERP10 es el del asiento que se trajo.
create or replace function public._conta_emitida_erp10_pdf_faltan()
returns table (invoice_id uuid, account_id uuid, company_id uuid) language sql stable security definer set search_path = public as $$
  select i.id, i.account_id, i.company_id
    from public.conta_emisor_a_clientes m
    join public.customer_invoice i on i.company_id = m.company_id and i.account_id = m.account_id
    join public.journal_entry e on e.id = i.entry_id and e.company_id = i.company_id
   where i.status = 'emitida' and i.origin = 'traida' and not coalesce(i.import_repeated, false) and i.pdf_path is null and i.issue_date between m.desde and m.hasta
     and e.external_program = 'ERP10' and e.external_year ~ '^[0-9]{4}$' and nullif(btrim(e.external_series), '') is not null and e.external_number ~ '^[0-9]{1,9}$'
     and not exists (select 1 from public.conta_emitida_erp10_pdf p where p.invoice_id = i.id)
$$;
revoke all on function public._conta_emitida_erp10_pdf_faltan() from public, anon, authenticated;

create or replace function public.conta_emitida_erp10_pdf_reclamar(p_limite integer default 15)
returns table (invoice_id uuid, account_id uuid, company_id uuid, ejercicio text, serie text, documento integer, numero text, nif text)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
begin
  -- CN5e · De noche, ERP10 es del cuadre.
  if public.conta_erp10_cuadre_en_marcha() then return; end if;
  perform pg_advisory_xact_lock(hashtext('conta_emitida_erp10_pdf_reclamar'));
  insert into public.conta_emitida_erp10_pdf (invoice_id, account_id, company_id, siguiente_intento)
  select f.invoice_id, f.account_id, f.company_id, now() from public._conta_emitida_erp10_pdf_faltan() f
  on conflict (invoice_id) do nothing;
  -- El intento se cuenta al reclamar: si la función se corta a medias, también cuenta. Seis seguidos y después uno al día; a los doce, «fallo».
  update public.conta_emitida_erp10_pdf p set estado = 'fallo', motivo = coalesce(p.motivo, 'La lectura se corta antes de acabar.'), cambiado_en = now()
   where p.estado = 'pendiente' and p.intentos >= 12 and p.siguiente_intento <= now();
  return query
  with c as (
    select p.invoice_id from public.conta_emitida_erp10_pdf p
     where p.estado = 'pendiente' and coalesce(p.siguiente_intento, now()) <= now()
       -- Con una salida de asientos de esa empresa en marcha, no: quedarían envíos en duda.
       and not exists (select 1 from public.conta_erp10_salida_turno t where t.company_id = p.company_id and t.hasta > now())
     order by p.creado_en, p.invoice_id limit greatest(1, least(coalesce(p_limite, 15), 50))
     for update skip locked),
  u as (
    update public.conta_emitida_erp10_pdf p set intentos = p.intentos + 1, siguiente_intento = now() + case when p.intentos >= 5 then interval '1 day' else interval '10 minutes' end, cambiado_en = now()
      from c where p.invoice_id = c.invoice_id returning p.invoice_id)
  select i.id, i.account_id, i.company_id, e.external_year, btrim(e.external_series), e.external_number::integer, i.number_text, i.customer->>'nif'
    from u join public.customer_invoice i on i.id = u.invoice_id join public.journal_entry e on e.id = i.entry_id
   order by e.external_number::integer;
end $$;
revoke all on function public.conta_emitida_erp10_pdf_reclamar(integer) from public, anon, authenticated;
grant execute on function public.conta_emitida_erp10_pdf_reclamar(integer) to service_role;
comment on function public.conta_emitida_erp10_pdf_reclamar(integer) is
  'EMC7 · Una tanda de emitidas traídas de ERP10 a las que les falta el PDF, con su documento allí. Solo servicio.';

create or replace function public.conta_emitida_erp10_pdf_apuntar(p_invoice uuid, p_estado text, p_ruta text default null, p_sha256 text default null, p_bytes integer default null, p_motivo text default null)
returns text language plpgsql security definer set search_path = public as $$
declare v public.conta_emitida_erp10_pdf;
begin
  if p_estado not in ('guardado', 'sin_pdf', 'no_es', 'fallo') then raise exception 'Estado no válido: %.', p_estado using errcode = '22023'; end if;
  select * into v from public.conta_emitida_erp10_pdf where invoice_id = p_invoice for update;
  if v.invoice_id is null then raise exception 'EMC7: esa factura no está en la cola.' using errcode = 'P0002'; end if;
  if v.estado = 'guardado' then return 'guardado'; end if;
  if p_estado = 'guardado' then
    if coalesce(p_sha256, '') !~ '^[0-9a-f]{64}$' or coalesce(p_bytes, 0) <= 0 then raise exception 'La huella del PDF no es un sha256.' using errcode = '22023'; end if;
    -- El mismo camino que el PDF de cualquier factura: comprueba su ruta y que está subido, y lo pone también junto a su asiento.
    perform public.conta_venta_pdf_guardar(p_invoice, p_ruta, p_sha256, p_bytes);
  end if;
  -- Un fallo se prueba otra vez a los 10, 20, 30… minutos y, desde el sexto, una vez al día; a los doce se queda en «fallo».
  update public.conta_emitida_erp10_pdf p set estado = case when p_estado = 'fallo' and p.intentos < 12 then 'pendiente' else p_estado end, motivo = left(p_motivo, 200),
         siguiente_intento = case when p_estado = 'fallo' and p.intentos < 12 then now() + case when p.intentos >= 6 then interval '1 day' else make_interval(mins => 10 * greatest(p.intentos, 1)) end end,
         cambiado_en = now()
   where p.invoice_id = p_invoice returning * into v;
  return v.estado;
end $$;
revoke all on function public.conta_emitida_erp10_pdf_apuntar(uuid, text, text, text, integer, text) from public, anon, authenticated;
grant execute on function public.conta_emitida_erp10_pdf_apuntar(uuid, text, text, text, integer, text) to service_role;
comment on function public.conta_emitida_erp10_pdf_apuntar(uuid, text, text, text, integer, text) is
  'EMC7 · Apunta lo que ha dado ERP10 al pedirle el PDF de una emitida traída; si es el suyo, lo guarda con la factura. Solo servicio.';

create or replace function public.conta_emitida_erp10_pdf_despertar()
returns void language plpgsql security definer set search_path = public as $$
declare v_secreto text;
begin
  if not exists (select 1 from public.conta_emitida_erp10_pdf p where p.estado = 'pendiente' and coalesce(p.siguiente_intento, now()) <= now())
     and not exists (select 1 from public._conta_emitida_erp10_pdf_faltan()) then return; end if;
  -- Mientras quede algo de los autónomos, ya la despierta su cron cada minuto: así no hay dos a la vez.
  if exists (select 1 from public.conta_estimacion_erp10_pdf p where p.estado = 'pendiente' and coalesce(p.siguiente_intento, now()) <= now()) then return; end if;
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'cron_secret';
  if v_secreto is null then raise exception 'Falta cron_secret en el Vault: no se puede despertar a conta-erp10-pdf.' using errcode = '55000'; end if;
  perform net.http_post(url := public._project_url() || '/functions/v1/conta-erp10-pdf',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secreto), body := '{}'::jsonb, timeout_milliseconds := 150000);
end $$;
revoke all on function public.conta_emitida_erp10_pdf_despertar() from public, anon, authenticated;
grant execute on function public.conta_emitida_erp10_pdf_despertar() to service_role;

-- ¿Hay que esperar a Cegid antes de pasar esta factura a los libros de este cliente? Sí, si está en Cegid y aún no en Sumied, o si es una traída y no se sabe
-- qué tiene el cliente en Cegid. Espera, no se descarta: cuando entre de allí, el pase le pone el PDF. Julio, 22/12: antes de contabilizar cualquier factura,
-- comprobar que no existe ya en Cegid ni en Sumied.
create or replace function public._conta_emitida_espera_a_cegid(p_emitida uuid, p_company uuid)
returns boolean language sql stable security definer set search_path = public as $$
  with i as (
    select f.*, public._conta_nif_clave(f.customer->>'nif') nif, upper(split_part(regexp_replace(em.legal_name, '[^[:alnum:]]+', ' ', 'g'), ' ', 1)) emisor
      from public.customer_invoice f join public.company em on em.id = f.company_id where f.id = p_emitida
  ), visto as (
    -- Lo que la traída ha visto en Cegid y no ha entrado: en los libros de un autónomo y en el diario de una sociedad.
    select d.factura, d.tercero, d.importe, d.fecha from public.conta_erp10_traida_libros_doc d
     where d.company_id = p_company and d.tipo in ('recibida', 'otro_gasto') and d.estado in ('espera', 'retenido', 'descartado')
    union all
    select d.factura, d.tercero, d.importe, d.fecha from public.conta_erp10_traida_sola_doc d
     where d.company_id = p_company and d.estado in ('espera', 'retenido', 'descartado')
  )
  select exists (
      select 1 from i join visto d on extract(year from coalesce(d.fecha, i.issue_date)) = extract(year from i.issue_date)
       where public._conta_numero_final(d.factura) = i.number and (upper(d.tercero) like '%' || i.emisor || '%' or least(abs(abs(d.importe) - abs(i.total)), abs(abs(d.importe) - abs(i.base + i.tax))) <= 0.02)
          or least(abs(abs(d.importe) - abs(i.total)), abs(abs(d.importe) - abs(i.base + i.tax))) <= 0.02 and (nullif(btrim(d.tercero), '') is null or upper(d.tercero) like '%' || i.emisor || '%')
             and abs(coalesce(d.fecha, i.issue_date) - i.issue_date) <= case when i.origin = 'traida' then 45 else 3 end
             -- y su número no es el de otra que el despacho emitió ese año a ese cliente.
             and not exists (select 1 from public.customer_invoice o where o.company_id = i.company_id and o.id <> i.id and o.status <> 'borrador' and o.number = public._conta_numero_final(d.factura)
                               and o.fiscal_year = i.fiscal_year and (o.party_id = i.party_id or public._conta_nif_clave(o.customer->>'nif') = i.nif)))
    or exists (
      select 1 from i where i.origin = 'traida'
         and (exists (select 1 from public.conta_despacho_empresa e where e.company_id = p_company and nullif(btrim(e.codigo), '') is not null)
              or exists (select 1 from public.conta_erp10_salida_empresa e where e.company_id = p_company and nullif(btrim(e.codigo_erp10), '') is not null)
              or exists (select 1 from public.conta_estimacion_erp10 k where k.company_id = p_company))
         -- Está en Cegid: sus libros (o su diario), leídos bien de hace menos de día y medio, y su última alta acabada.
         and (coalesce(greatest((select t.ultima_bien_en from public.conta_erp10_traida_libros t where t.company_id = p_company),
                                (select t.ultima_bien_en from public.conta_erp10_traida_sola t where t.company_id = p_company)), '-infinity') < now() - interval '36 hours'
              or coalesce((select b.estado from public.conta_alta_bloque_item b where b.company_id = p_company order by b.creado_en desc limit 1), '') in ('pendiente', 'en_curso', 'fallo')))
$$;
revoke all on function public._conta_emitida_espera_a_cegid(uuid, uuid) from public, anon, authenticated;

select public._respaldar_funcion('public.conta_emitidas_a_clientes_pendientes(integer)', '20261224T0505_yuvo75_emc7_pdf_de_las_traidas');
create or replace function public.conta_emitidas_a_clientes_pendientes(p_limite integer default 10)
returns table (emitida_id uuid, account_id uuid, company_id uuid, pdf_ruta text, pdf_sha256 text, destino text)
language sql stable security definer set search_path = public as $$
  with emi as materialized (
    select i.id, i.account_id, i.company_id, i.party_id, i.issue_date, i.origin, i.pdf_path, i.pdf_sha256, public._conta_nif_clave(i.customer->>'nif') as nif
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
     -- EMC7 · La que está en Cegid y aún no en Sumied, o la traída de un cliente sin leer allí, espera.
     and not public._conta_emitida_espera_a_cegid(x.id, c.id)
     -- EMC7 · Una traída, solo a la empresa con el N.I.F. de la factura, o a la que Julio dijo que es la misma (EMC3): el PDF de uno no acaba en otro.
     and (x.origin <> 'traida' or public._conta_nif_clave(c.tax_id) = x.nif or exists (select 1 from public.conta_union_codigo_mano u where u.account_id = x.account_id and u.party_ahora = x.party_id and u.deshecho_en is null))
   order by x.issue_date, x.id
   limit greatest(1, least(coalesce(p_limite, 10), 50))
$$;

select public._respaldar_funcion('public.conta_emitida_a_cliente_apuntar(uuid,uuid,text,integer,text)', '20261224T0505_yuvo75_emc7_pdf_de_las_traidas');
create or replace function public.conta_emitida_a_cliente_apuntar(p_emitida uuid, p_company uuid, p_ruta text, p_bytes integer, p_fallo text default null)
returns text language plpgsql security definer set search_path = public as $$
declare
  i public.customer_invoice; c public.company; em public.company; v public.supplier_invoice; v_h public.conta_emitida_a_cliente;
  v_nif text; v_tipos jsonb; v_sb numeric; v_si numeric; v_sup numeric; v_ret uuid; v_pct numeric; v_ok boolean; v_leida jsonb; v_in uuid; v_fac uuid; v_estado text; v_motivo text;
  v_serie text; v_desde date;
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

  -- EMC7 · Su serie es la de su número («2026/1/2737», la 1): la traída de ERP10 la guarda junto al año («20261»), y así no casaba con la del cliente.
  v_serie := case when i.origin = 'traida' then coalesce(split_part(substring(i.number_text from '([0-9]+/[0-9]+)$'), '/', 1), i.series_code) else i.series_code end;
  select m.desde into v_desde from public.conta_emisor_a_clientes m where m.company_id = i.company_id;

  -- EMC7 · Está en Cegid y aún no en Sumied: espera a que entre, sin apuntar nada.
  if public._conta_emitida_espera_a_cegid(i.id, c.id) then return 'espera'; end if;

  -- ¿La tiene ya? El mismo número (sea cual sea la serie con que se escribió) y total; si no, una parecida, que no se toca.
  select s.* into v from public.supplier_invoice s left join public.supplier p on p.id = s.supplier_id
   where s.company_id = c.id and s.account_id = c.account_id and s.discarded_at is null and s.status not in ('anulada', 'descartada')
     and public._conta_nif_clave(coalesce(p.tax_id, s.issuer_tax_id, s.reading->'factura'->'proveedor'->>'nif')) = v_nif
     and (public._conta_numero_final(s.invoice_number) = i.number and extract(year from coalesce(s.invoice_date, i.issue_date)) = extract(year from i.issue_date)
          and coalesce(split_part(substring(s.invoice_number from '([0-9]+/[0-9]+)$'), '/', 1), v_serie) in (v_serie, case when i.origin = 'traida' then extract(year from i.issue_date)::text end)
          or abs(abs(s.grand_total) - abs(i.total)) <= 0.02 and coalesce(s.invoice_date, i.issue_date) between i.issue_date - 3 and i.issue_date + 3
             and not exists (select 1 from public.conta_emitida_a_cliente h where h.recibida_id = s.id and h.estado in ('nueva', 'pdf_puesto', 'ya_estaba'))
          -- EMC7 · Una traída: también la del mismo importe a mes y medio, si su número no es el de otra que el despacho le emitió a él por ese importe.
          or i.origin = 'traida' and abs(abs(s.grand_total) - abs(i.total)) <= 0.02 and coalesce(s.invoice_date, i.issue_date) between i.issue_date - 45 and i.issue_date + 45
             and not exists (select 1 from public.conta_emitida_a_cliente h where h.recibida_id = s.id and h.estado in ('nueva', 'pdf_puesto', 'ya_estaba'))
             and not exists (select 1 from public.customer_invoice o where o.company_id = i.company_id and o.id <> i.id and o.status <> 'borrador'
                               and o.number = public._conta_numero_final(s.invoice_number) and abs(abs(o.total) - abs(s.grand_total)) <= 0.02
                               and o.fiscal_year = extract(year from coalesce(s.invoice_date, i.issue_date)) and (o.party_id = i.party_id or public._conta_nif_clave(o.customer->>'nif') = public._conta_nif_clave(i.customer->>'nif'))))
   order by (public._conta_numero_final(s.invoice_number) = i.number and abs(abs(s.grand_total) - abs(i.total)) <= 0.02) desc nulls last, s.created_at limit 1;
  if v.id is not null then
    if public._conta_numero_final(v.invoice_number) = i.number and abs(abs(v.grand_total) - abs(i.total)) <= 0.02 then
      -- EMC7 · La que el cliente tiene con fecha de antes del primer día del pase es de un trimestre presentado: no se toca.
      if v.raw_document_url is null and coalesce(v.invoice_date, i.issue_date) >= v_desde then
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
  -- EMC7 · La traída de ERP10 no tiene líneas: sus bases, del libro de expedidas del despacho; lo que pasa de base e I.V.A. son suplidos.
  if i.origin = 'traida' and v_tipos = '[]'::jsonb then
    select coalesce(jsonb_agg(jsonb_build_object('tipo', t.p, 'base', t.b, 'cuota', t.q, 'recargoTipo', null, 'recargo', 0) order by t.p), '[]'::jsonb), coalesce(sum(t.b), 0), coalesce(sum(t.q), 0)
      into v_tipos, v_sb, v_si
      from (select coalesce(b.tax_rate, 0) p, sum(b.tax_base) b, sum(b.tax_amount) q from public.vat_book_entry b
             where b.entry_id = i.entry_id and b.company_id = i.company_id and b.book = 'issued' and b.voided_at is null group by 1) t;
    if v_sup = 0 then v_sup := greatest(0, i.total + coalesce(i.withholding_amount, 0) - i.base - i.tax); end if;
  end if;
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
  if i.origin = 'traida' and not found then
    insert into public.supplier_invoice_line (supplier_invoice_id, raw_text, qty, unit_price, line_amount, vat_pct, position)
    select v_fac, 'Según la factura ' || i.number_text, 1, (t->>'base')::numeric, (t->>'base')::numeric, (t->>'tipo')::numeric, n from jsonb_array_elements(v_tipos) with ordinality x(t, n);
  end if;
  update public.document_inbox set status = 'factura', supplier_invoice_id = v_fac, updated_at = now() where id = v_in;
  insert into public.document_activity (account_id, company_id, inbox_id, supplier_invoice_id, actor, actor_name, action, text)
  values (c.account_id, c.id, v_in, v_fac, 'folvy', 'Sumied', 'leida', format('Ha entrado la %s que emitió %s en Sumied, con su PDF.', i.number_text, em.legal_name));
  insert into public.conta_emitida_a_cliente (emitida_id, recibida_id, account_id, company_id, estado) values (i.id, v_fac, c.account_id, c.id, 'nueva')
  on conflict (emitida_id) do update set recibida_id = excluded.recibida_id, estado = 'nueva', motivo = null, cambiado_en = now();
  return 'nueva';
end $$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') and to_regclass('vault.secrets') is not null then
    if exists (select 1 from vault.secrets where name = 'cron_secret') and not exists (select 1 from cron.job where jobname = 'conta-emitida-erp10-pdf') then
      perform cron.schedule('conta-emitida-erp10-pdf', '8-58/10 * * * *', $cron$select public.conta_emitida_erp10_pdf_despertar()$cron$);
    end if;
  end if;
end $$;
