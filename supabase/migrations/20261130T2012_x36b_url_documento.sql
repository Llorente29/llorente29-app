-- supabase/migrations/20261130T2012_x36b_url_documento.sql
--
-- X36b (30/11) · CADA FACTURA EMITIDA QUE SALE A ERP10, CON SU PDF POR «URL DOCUMENTO». Julio (30/11): «en los dos casos
-- tiene que ir con el pdf adjunto». ERP10 importa las emitidas por Excel con la columna «Url documento» y descarga el PDF de
-- esa dirección. La dirección es la de Diez (B01r26, decidido el 24/10 en docs/conta/c12/traspaso-completo.md, «La URL del
-- PDF»): https://…/functions/v1/conta-pdf/<llave>, NO una URL firmada de diez años (no se puede retirar una sola):
--   · la llave es aleatoria, de 128 bits (32 hex), una por factura, y no lleva ni cuenta, ni empresa, ni número;
--   · solo hay llave para una factura de venta emitida con su PDF guardado en Sumied (customer_invoice.pdf_path);
--   · se puede retirar (la de un asiento o todas las de una empresa, con conta_pdf_retirar, como las de Diez); retirada,
--     o anulada la factura, el PDF deja de servirse;
--   · cada acceso queda apuntado, con el mismo tope de 30 por llave y hora.
-- Lo sirve la misma función conta-pdf, sin tocarla: conta_pdf_servir mira primero las llaves de Diez y, si no es de Diez,
-- las de ERP10 (el PDF está en el mismo almacén, conta-documentos).
--
-- cambia: public.conta_pdf_servir(text,text) · prueba: supabase/staging/sql/20261130_x36b_url_documento_prueba.sql
-- cambia: public.conta_pdf_retirar(uuid,uuid,text) · prueba: supabase/staging/sql/20261130_x36b_url_documento_prueba.sql
--
-- Las dos con la MISMA firma y su respaldo antes. Añade una tabla, una columna que admite nulos y una función. No escribe
-- en ninguna fila. Nada en el camino del pedido. El real lo lanza Julio.
-- Vuelta atrás: supabase/vuelta-atras/20261130T2012_x36b_url_documento.down.sql

select public._respaldar_funcion('public.conta_pdf_servir(text,text)', '20261130T2012_x36b_url_documento');
select public._respaldar_funcion('public.conta_pdf_retirar(uuid,uuid,text)', '20261130T2012_x36b_url_documento');

create table if not exists public.conta_erp10_pdf_llave (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  entry_id uuid not null references public.journal_entry(id) on delete restrict,
  invoice_id uuid not null references public.customer_invoice(id) on delete restrict,
  llave text not null unique check (llave ~ '^[0-9a-f]{32}$'),
  creada_en timestamptz not null default now(),
  creada_por_nombre text,
  retirada_en timestamptz,
  retirada_por uuid,
  retirada_por_nombre text,
  retirada_motivo text,
  accesos integer not null default 0,
  ultimo_acceso timestamptz,
  check ((retirada_en is null) = (retirada_motivo is null))
);
comment on table public.conta_erp10_pdf_llave is
  'X36b · La llave del enlace permanente del PDF de una factura emitida que sale a ERP10 por Excel («Url documento»: functions/v1/conta-pdf/<llave>): una viva por factura, solo con su PDF guardado en Sumied, retirable. Como las de Diez (conta_pdf_llave). Ver 20261130T2012.';
create unique index if not exists conta_erp10_pdf_llave_viva_uq on public.conta_erp10_pdf_llave (invoice_id) where retirada_en is null;
alter table public.conta_erp10_pdf_llave enable row level security;
revoke all on table public.conta_erp10_pdf_llave from public, anon, authenticated;
grant all on table public.conta_erp10_pdf_llave to service_role;

-- Cada acceso de una llave de ERP10, en el mismo registro que los de Diez.
alter table public.conta_pdf_acceso add column if not exists erp10_llave_id uuid references public.conta_erp10_pdf_llave(id) on delete cascade;
create index if not exists conta_pdf_acceso_erp10_idx on public.conta_pdf_acceso (erp10_llave_id, en desc) where erp10_llave_id is not null;

-- Las llaves de las facturas que salen: un administrador de la cuenta, al bajar los ficheros de la salida. Crea las que
-- faltan y devuelve, de cada asiento pedido, su llave; los que no son una factura emitida con su PDF no vuelven (la
-- pantalla los cuenta como «sin PDF»).
create or replace function public.conta_erp10_pdf_enlaces(p_company uuid, p_entries uuid[])
returns table (entry_id uuid, llave text)
language plpgsql security definer set search_path = public, extensions as $$
#variable_conflict use_column
declare v_c public.company; v_quien text;
begin
  select * into v_c from public.company where id = p_company;
  if v_c.id is null or not public.belongs_to_account(v_c.account_id) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_of(v_c.account_id) then
    raise exception 'Solo un administrador de la cuenta saca las facturas a ERP10.' using errcode = '42501';
  end if;
  if p_entries is null or cardinality(p_entries) = 0 then return; end if;
  if cardinality(p_entries) > 5000 then raise exception 'Son demasiadas facturas de una vez (%).', cardinality(p_entries) using errcode = '22023'; end if;
  v_quien := nullif(btrim(coalesce(public.conta_nombre_actor(), '')), '');
  insert into public.conta_erp10_pdf_llave (account_id, company_id, entry_id, invoice_id, llave, creada_por_nombre)
  select v_c.account_id, v_c.id, ci.entry_id, ci.id, encode(gen_random_bytes(16), 'hex'), v_quien
    from public.customer_invoice ci
   where ci.company_id = v_c.id and ci.account_id = v_c.account_id and ci.entry_id = any (p_entries)
     and ci.status = 'emitida' and ci.pdf_path is not null
     and not exists (select 1 from public.conta_erp10_pdf_llave k where k.invoice_id = ci.id and k.retirada_en is null)
  on conflict do nothing;
  return query
    select k.entry_id, k.llave from public.conta_erp10_pdf_llave k
      join public.customer_invoice ci on ci.id = k.invoice_id and ci.status = 'emitida' and ci.pdf_path is not null
     where k.company_id = v_c.id and k.retirada_en is null and k.entry_id = any (p_entries);
end $$;
comment on function public.conta_erp10_pdf_enlaces(uuid, uuid[]) is
  'X36b · Las llaves del PDF («Url documento») de las facturas emitidas que salen a ERP10 por Excel: las crea si faltan, solo de una factura emitida con su PDF guardado en Sumied. Un administrador de la cuenta.';
revoke all on function public.conta_erp10_pdf_enlaces(uuid, uuid[]) from public, anon;
grant execute on function public.conta_erp10_pdf_enlaces(uuid, uuid[]) to authenticated, service_role;

-- Servir: la de Diez, como antes; si no es de Diez, la de ERP10 (su factura emitida y su PDF).
create or replace function public.conta_pdf_servir(p_llave text, p_ip_hash text)
returns table (resultado text, storage_path text, file_name text, sha256 text)
language plpgsql security definer set search_path = public as $$
declare
  k public.conta_pdf_llave; d public.journal_entry_document; v_anulado boolean; v_res text; v_n int;
  x public.conta_erp10_pdf_llave; f public.customer_invoice;
  v_ip text := case when p_ip_hash ~ '^[0-9a-f]{16,64}$' then p_ip_hash end;
begin
  if p_llave is null or p_llave !~ '^[0-9a-f]{32}$' then
    insert into public.conta_pdf_acceso (llave_id, ip_hash, resultado) values (null, v_ip, 'no_existe');
    return query select 'no_existe'::text, null::text, null::text, null::text; return;
  end if;
  select * into k from public.conta_pdf_llave where llave = p_llave for update;
  if k.id is null then
    -- X36b · Una llave de la salida a ERP10.
    select * into x from public.conta_erp10_pdf_llave where llave = p_llave for update;
    if x.id is null then
      insert into public.conta_pdf_acceso (llave_id, ip_hash, resultado) values (null, v_ip, 'no_existe');
      return query select 'no_existe'::text, null::text, null::text, null::text; return;
    end if;
    select * into f from public.customer_invoice where id = x.invoice_id;
    select count(*) into v_n from public.conta_pdf_acceso a where a.erp10_llave_id = x.id and a.resultado = 'servido' and a.en > now() - interval '1 hour';
    v_res := case when x.retirada_en is not null then 'retirada' when f.id is null or f.status <> 'emitida' or f.pdf_path is null then 'anulado'
                  when v_n >= 30 then 'tope' else 'servido' end;
    insert into public.conta_pdf_acceso (llave_id, erp10_llave_id, ip_hash, resultado) values (null, x.id, v_ip, v_res);
    if v_res <> 'servido' then
      return query select v_res, null::text, null::text, null::text; return;
    end if;
    update public.conta_erp10_pdf_llave set accesos = accesos + 1, ultimo_acceso = now() where id = x.id;
    return query select 'servido'::text, f.pdf_path, regexp_replace(f.pdf_path, '^.*/', ''), null::text;
    return;
  end if;
  select e.voided_at is not null or e.status = 'anulado' into v_anulado from public.journal_entry e where e.id = k.entry_id;
  select count(*) into v_n from public.conta_pdf_acceso a where a.llave_id = k.id and a.resultado = 'servido' and a.en > now() - interval '1 hour';
  v_res := case when k.retirada_en is not null then 'retirada' when v_anulado then 'anulado' when v_n >= 30 then 'tope' else 'servido' end;
  insert into public.conta_pdf_acceso (llave_id, ip_hash, resultado) values (k.id, v_ip, v_res);
  if v_res <> 'servido' then
    return query select v_res, null::text, null::text, null::text; return;
  end if;
  update public.conta_pdf_llave set accesos = accesos + 1, ultimo_acceso = now() where id = k.id;
  select * into d from public.journal_entry_document where id = k.document_id;
  return query select 'servido'::text, d.storage_path, d.file_name, d.sha256;
end $$;
comment on function public.conta_pdf_servir(text, text) is
  'B01r26 + X36b · Lo que conta-pdf necesita para servir un PDF por su llave (de Diez o de la salida a ERP10), o por qué no, y el apunte del acceso. Solo el servidor.';
revoke all on function public.conta_pdf_servir(text, text) from public, anon, authenticated;
grant execute on function public.conta_pdf_servir(text, text) to service_role;

-- Retirar: las de Diez y las de ERP10, de un asiento o de toda la empresa. Un administrador.
create or replace function public.conta_pdf_retirar(p_company uuid, p_entry uuid, p_motivo text)
returns integer
language plpgsql security definer set search_path = public as $$
declare v_acc uuid; v_n int; v_m int; v_nombre text;
begin
  select c.account_id into v_acc from public.company c where c.id = p_company;
  if v_acc is null or not public.current_user_is_admin_of(v_acc) then
    raise exception 'Solo un administrador de la cuenta puede retirar los enlaces de los PDF.' using errcode = '42501';
  end if;
  if coalesce(btrim(p_motivo), '') = '' then raise exception 'Hace falta el motivo.' using errcode = '23514'; end if;
  select coalesce(up.display_name, 'administrador') into v_nombre from public.user_profiles up where up.user_id = auth.uid() and up.account_id = v_acc limit 1;
  update public.conta_pdf_llave
     set retirada_en = now(), retirada_por = auth.uid(), retirada_por_nombre = v_nombre, retirada_motivo = btrim(p_motivo)
   where company_id = p_company and account_id = v_acc and retirada_en is null
     and (p_entry is null or entry_id = p_entry);
  get diagnostics v_n = row_count;
  update public.conta_erp10_pdf_llave
     set retirada_en = now(), retirada_por = auth.uid(), retirada_por_nombre = v_nombre, retirada_motivo = btrim(p_motivo)
   where company_id = p_company and account_id = v_acc and retirada_en is null
     and (p_entry is null or entry_id = p_entry);
  get diagnostics v_m = row_count;
  return v_n + v_m;
end $$;
comment on function public.conta_pdf_retirar(uuid, uuid, text) is
  'B01r26 + X36b · Retira los enlaces de PDF (de Diez y de la salida a ERP10) de un asiento (p_entry) o de toda la empresa (p_entry nulo), con su motivo. Un administrador de la cuenta. Devuelve cuántas.';
revoke all on function public.conta_pdf_retirar(uuid, uuid, text) from public, anon;
grant execute on function public.conta_pdf_retirar(uuid, uuid, text) to authenticated, service_role;
