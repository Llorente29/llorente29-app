-- supabase/migrations/20261211T1000_a02_eliminar_empresa.sql
--
-- A02 · Administración › «Eliminar empresa» (Julio, 05/12, 21:52: «sí, añádelo, pero la que suba tiene que poder
-- borrarse»). Una empresa traída con «Importación empresa» (A01) y que nadie ha tocado se elimina entera, en una sola
-- transacción, y queda constancia de quién, cuándo y qué se borró (filas por tabla), aunque la empresa ya no esté.
--
-- Lo que se mide antes (05/12, solo lectura, producción):
--   · Unas 230 tablas cuelgan de company. Casi todas con ON DELETE CASCADE; con RESTRICT o NO ACTION: vat_book_entry,
--     annual_accounts_choice, fiscal_year_closing, investment_good, location_company, ticket_invoice, supplier_invoice,
--     conta_cliente_dato_cambio, conta_cliente_datos_aplicacion, conta_cliente_union, conta_qbo_emision, conta_traer_dar,
--     goods_receipt_path, licensed_settlement. Entre hijas, RESTRICT: journal_line→company_account, journal_entry→
--     fiscal_year, journal_entry_document/vat_book_entry→journal_entry, bank_*→treasury_account… Por eso se borra en
--     orden (hijas primero) y no con un solo DELETE de la empresa.
--   · Los asientos traídos (conta_diez_importar, source_type «migrated») quedan con su número: journal_entry_inalterable y
--     journal_line_inalterable no dejan borrarlos, y _conta_iva_candado_libro para el libro de IVA de un periodo
--     presentado. Las tres reciben una sola puerta: «esta transacción está eliminando ESTA empresa», que solo abre
--     conta_empresa_eliminar (una fila suya en conta_empresa_eliminada con el txid de la transacción). Nada más cambia
--     en ellas: cuerpos de partida, los de PRODUCCIÓN (md5 de prosrc: journal_entry_inalterable e176780a…,
--     journal_line_inalterable 07fb7809…, _conta_iva_candado_libro 3d7e3c7b…).
--   · «Deshacer lo traído» (company_chart_import_undo) solo deshace el plan de una traída de Diez: no quita la empresa,
--     ni sus asientos, ni su lectura, ni sus bancos de la A01.
--
-- No se elimina (y se dice por qué) una empresa con algo que no venga de una importación: asientos hechos en Sumied,
-- facturas emitidas o recibidas, envíos a ERP10, Hacienda o VERI*FACTU, GoCardless, movimientos o conexiones de banco,
-- documentos subidos, o datos en tablas que no se borran solas. Ni la empresa que factura del despacho. Ni una que no se
-- trajo con una importación.
--
-- cambia: public.journal_entry_inalterable() · prueba: supabase/staging/sql/20261211_a02_eliminar_empresa_prueba.sql
-- cambia: public.journal_line_inalterable() · prueba: supabase/staging/sql/20261211_a02_eliminar_empresa_prueba.sql
-- cambia: public._conta_iva_candado_libro() · prueba: supabase/staging/sql/20261211_a02_eliminar_empresa_prueba.sql
--
-- Vuelta atrás: supabase/vuelta-atras/20261211T1000_a02_eliminar_empresa.down.sql

select public._respaldar_funcion('public.journal_entry_inalterable()', '20261211T1000_a02_eliminar_empresa');
select public._respaldar_funcion('public.journal_line_inalterable()', '20261211T1000_a02_eliminar_empresa');
select public._respaldar_funcion('public._conta_iva_candado_libro()', '20261211T1000_a02_eliminar_empresa');

-- 1 · Lo que queda de cada empresa eliminada ---------------------------------------------------------------------
create table if not exists public.conta_empresa_eliminada (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null,                 -- sin FK: la empresa ya no está
  nombre text not null,
  nif text,
  codigo_erp10 integer,
  estado text not null default 'eliminando' check (estado in ('eliminando', 'eliminada')),
  txid bigint not null,
  filas jsonb not null default '{}'::jsonb,
  total integer not null default 0,
  registro jsonb,
  por uuid,
  por_nombre text,
  eliminada_en timestamptz not null default now()
);
create index if not exists conta_empresa_eliminada_empresa on public.conta_empresa_eliminada (company_id, txid);
alter table public.conta_empresa_eliminada enable row level security;
drop policy if exists conta_empresa_eliminada_leer on public.conta_empresa_eliminada;
create policy conta_empresa_eliminada_leer on public.conta_empresa_eliminada for select to authenticated
  using (public.belongs_to_account(account_id));
comment on table public.conta_empresa_eliminada is
  'A02: cada empresa eliminada en Administración: quién, cuándo y cuántas filas de cada tabla. Sobrevive a la empresa.';

-- 2 · La puerta: ¿esta transacción está eliminando esta empresa? -------------------------------------------------
create or replace function public._conta_empresa_eliminando(p_company uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_company is not null and exists (
    select 1 from public.conta_empresa_eliminada e
     where e.company_id = p_company and e.estado = 'eliminando' and e.txid = txid_current())
$$;
revoke all on function public._conta_empresa_eliminando(uuid) from public, anon, authenticated;

-- 3 · Las tres guardas, con la puerta (lo demás, igual que en producción) ---------------------------------------
create or replace function public.journal_entry_inalterable()
 returns trigger
 language plpgsql
 set search_path to 'public'
as $function$
declare
  v_anulacion constant text[] := array['status', 'voided_by_entry_id', 'voided_at', 'voided_by', 'voided_by_name', 'void_reason', 'updated_at'];
begin
  if tg_op = 'DELETE' then
    -- A02 · «Eliminar empresa» (conta_empresa_eliminar): solo en su transacción y solo para esa empresa.
    if public._conta_empresa_eliminando(old.company_id) then
      return old;
    end if;
    -- R08 · Bancos quita del diario el último asiento validado de su serie y de la cadena (_bank_asiento_quitar),
    -- y solo ese: lo pide esta transacción para ESE asiento.
    if old.status = 'validado' and current_setting('folvy.asiento_quitar', true) = old.id::text then
      return old;
    end if;
    if old.number is not null or old.status in ('validado', 'anulado') then
      raise exception 'El asiento %/% está validado: no se borra, se anula.', old.series, old.number using errcode = '42501';
    end if;
    return old;
  end if;
  new.updated_at := now();
  if old.status = 'validado' and old.hash = 'pendiente' and current_setting('folvy.journal_huella', true) = old.id::text
     and (to_jsonb(new) - array['hash', 'updated_at']) = (to_jsonb(old) - array['hash', 'updated_at']) then
    return new;
  end if;
  if old.status = 'anulado' then
    raise exception 'El asiento %/% está anulado: ya no cambia.', old.series, old.number using errcode = '42501';
  end if;
  if old.status = 'validado' then
    if new.status <> 'anulado'
       or (to_jsonb(new) - v_anulacion) is distinct from (to_jsonb(old) - v_anulacion) then
      raise exception 'El asiento %/% está validado: no se modifica, se anula con un contraasiento.', old.series, old.number using errcode = '42501';
    end if;
  end if;
  return new;
end $function$;

create or replace function public.journal_line_inalterable()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare v_status text; v_entry uuid := coalesce(new.entry_id, old.entry_id);
begin
  -- A02 · «Eliminar empresa» (conta_empresa_eliminar): solo en su transacción y solo para esa empresa.
  if tg_op = 'DELETE' and public._conta_empresa_eliminando(old.company_id) then
    return old;
  end if;
  select status into v_status from public.journal_entry where id = v_entry;
  -- Al borrar un borrador, sus apuntes se van con él (el asiento ya no existe).
  -- A21b · El cambio de cuenta de ingreso de una factura (_conta_factura_cuenta_ingreso_cambiar): solo la cuenta, solo ese asiento.
  if tg_op = 'UPDATE' and coalesce(current_setting('conta.cuenta_cambio', true), '') = v_entry::text
     and (to_jsonb(new) - 'company_account_id') = (to_jsonb(old) - 'company_account_id') then
    return new;
  end if;
  if v_status in ('validado', 'anulado') then
    raise exception 'Los apuntes de un asiento validado no se tocan: se anula con un contraasiento.' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and new.entry_id <> old.entry_id then
    raise exception 'Un apunte no cambia de asiento.' using errcode = '42501';
  end if;
  return coalesce(new, old);
end $function$;

create or replace function public._conta_iva_candado_libro()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_no_es_iva constant text[] := array['number', 'number_to', 'series', 'received_number', 'counterpart_tax_id', 'counterpart_id_type',
                                       'counterpart_name', 'corrects_ref', 'withholding_rate', 'withholding_amount',
                                       'activity_code', 'activity_type', 'activity_iae', 'updated_at', 'updated_by_name'];
  v_p jsonb;
begin
  -- A02 · «Eliminar empresa» (conta_empresa_eliminar): solo en su transacción y solo para esa empresa.
  if tg_op = 'DELETE' and public._conta_empresa_eliminando(old.company_id) then
    return old;
  end if;
  if tg_op in ('UPDATE', 'DELETE') and not public._conta_iva_exento(old.source_type, old.source_id, old.company_id) then
    if tg_op = 'DELETE' or (to_jsonb(new) - v_no_es_iva) is distinct from (to_jsonb(old) - v_no_es_iva) then
      v_p := public.conta_iva_presentado(old.company_id,
               public._conta_iva_dia_del_libro(old.book, old.deduction_year, old.deduction_period, old.received_date, old.issue_date, old.operation_date));
      if v_p is not null then
        raise exception '%', public.conta_iva_presentado_mensaje(old.company_id, v_p, 'corregir') using errcode = '23514', hint = 'iva_presentado';
      end if;
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  if tg_op = 'UPDATE' and (to_jsonb(new) - v_no_es_iva) is not distinct from (to_jsonb(old) - v_no_es_iva) then return new; end if;
  if public._conta_iva_exento(new.source_type, new.source_id, new.company_id) then return new; end if;
  v_p := public.conta_iva_presentado(new.company_id,
           public._conta_iva_dia_del_libro(new.book, new.deduction_year, new.deduction_period, new.received_date, new.issue_date, new.operation_date));
  if v_p is null then return new; end if;
  raise exception '%', public.conta_iva_presentado_mensaje(new.company_id, v_p, 'factura') using errcode = '23514', hint = 'iva_presentado';
end $function$;

-- 4 · Lo que tiene la empresa, tabla a tabla (todas las de public con company_id). VOLATILE: dentro de conta_empresa_eliminar
--     tiene que ver lo que esa misma transacción acaba de borrar.
create or replace function public._conta_empresa_filas(p_company uuid)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare t record; n bigint; r jsonb := '{}'::jsonb;
begin
  for t in
    select c.table_name from information_schema.columns c join information_schema.tables x
        on x.table_schema = c.table_schema and x.table_name = c.table_name and x.table_type = 'BASE TABLE'
     where c.table_schema = 'public' and c.column_name = 'company_id' and c.table_name <> 'conta_empresa_eliminada'
     order by c.table_name
  loop
    execute format('select count(*) from public.%I where company_id = $1', t.table_name) into n using p_company;
    if n > 0 then r := r || jsonb_build_object(t.table_name, n); end if;
  end loop;
  -- La empresa misma
  if exists (select 1 from public.company where id = p_company) then r := r || jsonb_build_object('company', 1); end if;
  return r;
end $$;
revoke all on function public._conta_empresa_filas(uuid) from public, anon, authenticated;

-- 5 · Por qué no se puede eliminar (vacío = se puede) -------------------------------------------------------------
create or replace function public._conta_empresa_por_que_no_eliminar(p_company uuid)
returns text[] language plpgsql stable security definer set search_path = public as $$
declare
  m text[] := '{}'; n bigint; t text;
  -- Tablas que no se borran solas con la empresa (RESTRICT / NO ACTION) y que una importación no rellena.
  v_frenan constant text[][] := array[
    ['annual_accounts_choice', 'elecciones de las cuentas anuales'], ['fiscal_year_closing', 'cierres de ejercicio hechos en Sumied'],
    ['investment_good', 'bienes de inversión'], ['location_company', 'locales'], ['ticket_invoice', 'facturas simplificadas'],
    ['conta_cliente_dato_cambio', 'cambios de datos de clientes'], ['conta_cliente_datos_aplicacion', 'datos de clientes aplicados'],
    ['conta_cliente_union', 'uniones de clientes'], ['conta_qbo_emision', 'emisiones de facturas'], ['conta_traer_dar', 'traídas de datos'],
    ['goods_receipt_path', 'albaranes'], ['licensed_settlement', 'liquidaciones de marcas cedidas']];
  i int;
begin
  if not exists (select 1 from public.company where id = p_company) then return array['Esa empresa no está.']; end if;
  if not exists (select 1 from public.conta_erp10_empresa_importada where company_id = p_company)
     and not exists (select 1 from public.import_run where company_id = p_company) then
    m := array_append(m, 'Solo se eliminan empresas traídas con «Importación empresa», y esta no se trajo así.'::text);
  end if;
  if exists (select 1 from public.conta_gestoria_cliente g where g.emisor_segun_crm = p_company or g.emisor_segun_bitrix = p_company) then
    m := array_append(m, 'Es la empresa que factura del despacho.'::text);
  end if;
  select count(*) into n from public.journal_entry where company_id = p_company and source_type is distinct from 'migrated';
  if n > 0 then m := array_append(m, format('Tiene %s %s en Sumied.', n, case when n = 1 then 'asiento hecho' else 'asientos hechos' end)); end if;
  select count(*) into n from public.customer_invoice where company_id = p_company;
  if n > 0 then m := array_append(m, format('Tiene %s %s emitidas.', n, case when n = 1 then 'factura' else 'facturas' end)); end if;
  select count(*) into n from public.supplier_invoice where company_id = p_company;
  if n > 0 then m := array_append(m, format('Tiene %s %s recibidas.', n, case when n = 1 then 'factura' else 'facturas' end)); end if;
  select count(*) into n from public.conta_erp10_envio where company_id = p_company;
  if n > 0 then m := array_append(m, format('Tiene %s %s a ERP10.', n, case when n = 1 then 'envío' else 'envíos' end)); end if;
  select count(*) into n from public.tax_return where company_id = p_company;
  if n > 0 then m := array_append(m, 'Tiene declaraciones de impuestos en Sumied.'::text); end if;
  if exists (select 1 from public.verifactu_registro where company_id = p_company)
     or exists (select 1 from public.verifactu_envio where company_id = p_company) then
    m := array_append(m, 'Tiene registros de VERI*FACTU.'::text);
  end if;
  if exists (select 1 from public.conta_gc_cobro where company_id = p_company)
     or exists (select 1 from public.conta_gc_mandato where company_id = p_company)
     or exists (select 1 from public.conta_gc_cliente where company_id = p_company) then
    m := array_append(m, 'Tiene datos de GoCardless.'::text);
  end if;
  select count(*) into n from public.bank_movement where company_id = p_company;
  if n > 0 then m := array_append(m, format('Tiene %s %s de banco.', n, case when n = 1 then 'movimiento' else 'movimientos' end)); end if;
  if exists (select 1 from public.bank_aggregator_connection where company_id = p_company)
     or exists (select 1 from public.revolut_conexion where company_id = p_company) then
    m := array_append(m, 'Tiene un banco conectado.'::text);
  end if;
  select count(*) into n from public.document_inbox where company_id = p_company;
  if n > 0 then m := array_append(m, format('Tiene %s %s subidos.', n, case when n = 1 then 'documento' else 'documentos' end)); end if;
  if exists (select 1 from public.vat_book_entry v where v.company_id = p_company
              and not exists (select 1 from public.journal_entry e where e.id = v.entry_id and e.source_type = 'migrated')) then
    m := array_append(m, 'Tiene libro de IVA que no viene de lo traído.'::text);
  end if;
  for i in 1 .. array_length(v_frenan, 1) loop
    t := v_frenan[i][1];
    if to_regclass('public.' || t) is not null then
      execute format('select count(*) from public.%I where company_id = $1', t) into n using p_company;
      if n > 0 then m := array_append(m, format('Tiene %s.', v_frenan[i][2])); end if;
    end if;
  end loop;
  return m;
end $$;
revoke all on function public._conta_empresa_por_que_no_eliminar(uuid) from public, anon, authenticated;

-- 6 · Ver antes de eliminar -------------------------------------------------------------------------------------
create or replace function public.conta_empresa_eliminar_ver(p_company uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_c public.company; m text[]; f jsonb;
begin
  select * into v_c from public.company where id = p_company;
  if v_c.id is null or not public.belongs_to_account(v_c.account_id) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  m := public._conta_empresa_por_que_no_eliminar(p_company);
  if not public.current_user_is_admin_of(v_c.account_id) then m := array_prepend('Solo un administrador del despacho puede eliminar empresas.'::text, m); end if;
  f := public._conta_empresa_filas(p_company);
  return jsonb_build_object('id', v_c.id, 'nombre', v_c.legal_name, 'nif', v_c.tax_id, 'activa', coalesce(v_c.is_active, true),
    'puede', cardinality(m) = 0, 'motivos', to_jsonb(m), 'filas', f,
    'total', coalesce((select sum(value::bigint) from jsonb_each_text(f)), 0));
end $$;
revoke all on function public.conta_empresa_eliminar_ver(uuid) from public, anon;
grant execute on function public.conta_empresa_eliminar_ver(uuid) to authenticated;

-- 7 · Eliminar ---------------------------------------------------------------------------------------------------
create or replace function public.conta_empresa_eliminar(p_company uuid, p_confirmacion_nombre text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_c public.company; m text[]; f jsonb; v_reg jsonb; v_cod int; v_id uuid; v_quien text; t text; v_quedan jsonb;
  -- Hijas primero: las que frenan (RESTRICT) a otras del mismo árbol van antes que su madre.
  v_orden constant text[] := array[
    'vat_book_entry', 'journal_entry_document', 'journal_entry_document_anterior', 'conta_pdf_llave', 'conta_erp10_pdf_llave',
    'conta_erp10_a_mano', 'conta_erp10_salida_partida', 'conta_liquidacion_repetida', 'conta_liquidacion_resolucion',
    'journal_line', 'journal_entry',
    'company_account_link', 'conta_erp10_subcuenta_salida', 'conta_tpv_factura_cuenta', 'conta_tpv_forma_cuenta',
    'conta_ventas_canal_cuenta', 'conta_ventas_marca', 'entry_template_line', 'entry_template',
    'bank_card', 'bank_month_close', 'bank_statement', 'conta_pago_lote', 'treasury_account',
    'company_account_log', 'company_account',
    'fiscal_period_lock', 'fiscal_year',
    'conta_erp10_tercero_importado', 'company_chart_import', 'import_run', 'company_tax_profile'];
begin
  select * into v_c from public.company where id = p_company for update;
  if v_c.id is null or not public.belongs_to_account(v_c.account_id) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_of(v_c.account_id) then
    raise exception 'Solo un administrador del despacho puede eliminar empresas.' using errcode = '42501';
  end if;
  if coalesce(p_confirmacion_nombre, '') <> v_c.legal_name then
    raise exception 'Para eliminarla, escribe su nombre tal cual: %.', v_c.legal_name using errcode = '22023';
  end if;
  m := public._conta_empresa_por_que_no_eliminar(p_company);
  if cardinality(m) > 0 then
    raise exception 'No se elimina: %', array_to_string(m, ' ') using errcode = '23514';
  end if;

  f := public._conta_empresa_filas(p_company);
  select to_jsonb(r) - 'resultado', r.codigo into v_reg, v_cod
    from public.conta_erp10_empresa_importada r where r.company_id = p_company order by r.creado_en desc limit 1;
  v_quien := coalesce(public.conta_nombre_actor(), 'una persona');
  insert into public.conta_empresa_eliminada (account_id, company_id, nombre, nif, codigo_erp10, txid, filas, total, registro, por, por_nombre)
  values (v_c.account_id, v_c.id, v_c.legal_name, v_c.tax_id, v_cod, txid_current(), f,
          coalesce((select sum(value::bigint) from jsonb_each_text(f)), 0), v_reg, auth.uid(), v_quien)
  returning id into v_id;

  foreach t in array v_orden loop
    if to_regclass('public.' || t) is not null then
      execute format('delete from public.%I where company_id = $1', t) using p_company;
    end if;
  end loop;
  -- El registro de la importación se va: así el mismo código de ERP10 se puede volver a importar. Queda copiado arriba.
  delete from public.conta_erp10_empresa_importada where company_id = p_company;
  delete from public.company where id = p_company;   -- el resto cuelga de ella con ON DELETE CASCADE

  v_quedan := public._conta_empresa_filas(p_company);
  if v_quedan <> '{}'::jsonb then
    raise exception 'No se ha podido eliminar entera (quedan: %). No se ha borrado nada.', v_quedan using errcode = '23514';
  end if;
  update public.conta_empresa_eliminada set estado = 'eliminada' where id = v_id;
  return jsonb_build_object('id', v_id, 'nombre', v_c.legal_name, 'filas', f,
    'total', coalesce((select sum(value::bigint) from jsonb_each_text(f)), 0),
    'texto', format('%s eliminada: %s filas de %s tablas.', v_c.legal_name,
                    coalesce((select sum(value::bigint) from jsonb_each_text(f)), 0), (select count(*) from jsonb_object_keys(f))));
end $$;
revoke all on function public.conta_empresa_eliminar(uuid, text) from public, anon;
grant execute on function public.conta_empresa_eliminar(uuid, text) to authenticated;
comment on function public.conta_empresa_eliminar(uuid, text) is
  'A02: elimina entera una empresa traída con «Importación empresa» que nadie ha tocado. Solo un administrador, con su nombre escrito.';
