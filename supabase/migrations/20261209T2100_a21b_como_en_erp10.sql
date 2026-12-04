-- supabase/migrations/20261209T2100_a21b_como_en_erp10.sql
--
-- A21b · Noviembre de QBO en ERP10, como lo han llevado en 2026 (medido en lo traído de ERP10, 04/12):
--   · las facturas de venta, todas en la serie 1 de ERP10, también las de Contasimple (serie 3 de Sumied, n.º 2026/3/…);
--   · el ingreso de Contasimple (serie 3), en la 70500001 «Serv. comerciales informáticos» (123 de 123); lo demás, 70500000;
--   · los cobros (GoCardless, banco, tarjeta, ingresos de GoCardless), en la serie 3 «Tesorería» de ERP10.
-- Sumied mandó las 10 de Contasimple a la serie 3 de ERP10 con la 70500000, y el cobro de prueba a la 1. Julio las borró
-- en ERP10 (04/12, 13:45: 3/4081–3/4090 y 1/3135). Esta tanda:
--   1. Ajustes: conta_erp10_salida_empresa.series_erp10 (la serie de ERP10 de cada serie de Sumied y la de los asientos) y
--      conta_gestoria_ajustes.cuenta_ingresos_por_serie (el ingreso de cada serie). QBO: {"emitidas":{"3":"1"},"asientos":"3"}
--      y {"3":"70500001"}.
--   2. conta_erp10_emitidas_por_salir y conta_erp10_asientos_por_salir dicen la serie de ERP10; conta_qbo_emitir pone el
--      ingreso de su serie (desde diciembre).
--   3. Cambiar la cuenta de ingreso de una factura emitida (decisión de Julio, 04/12 13:50): _conta_factura_cuenta_ingreso_cambiar,
--      solo la cuenta, solo en su asiento y sus líneas, nunca si ya salió a ERP10, con su registro (conta_cuenta_cambio);
--      journal_line_inalterable y customer_invoice_line_inalterable lo dejan solo a ella (marca de la transacción).
--   4. Las 10 de Contasimple a la 70500001; ellas y el cobro 4/283, otra vez por salir (su salida, retirada; su envío, sin número).
-- Respaldos de las cinco funciones y de las filas que cambian. Con «autorizo» (cambia filas).
--
-- cambia: public.conta_erp10_emitidas_por_salir(uuid,date) · prueba: supabase/staging/sql/20261209_a21b_como_en_erp10_prueba.sql
-- cambia: public.conta_erp10_asientos_por_salir(uuid,date) · prueba: supabase/staging/sql/20261209_a21b_como_en_erp10_prueba.sql
-- cambia: public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text) · prueba: supabase/staging/sql/20261209_a21b_como_en_erp10_prueba.sql
-- cambia: public.journal_line_inalterable() · prueba: supabase/staging/sql/20261209_a21b_como_en_erp10_prueba.sql
-- cambia: public.customer_invoice_line_inalterable() · prueba: supabase/staging/sql/20261209_a21b_como_en_erp10_prueba.sql
--
-- Vuelta atrás: supabase/vuelta-atras/20261209T2100_a21b_como_en_erp10.down.sql

-- 1 · Ajustes.
alter table public.conta_erp10_salida_empresa add column if not exists series_erp10 jsonb not null default '{}'::jsonb;
comment on column public.conta_erp10_salida_empresa.series_erp10 is
  'A21b · En qué serie de ERP10 va cada cosa: {"emitidas": {"<serie de Sumied>": "<serie de ERP10>"}, "asientos": "<serie de ERP10>"}. Sin decir, la misma serie (facturas) o la 1 (asientos).';
alter table public.conta_gestoria_ajustes add column if not exists cuenta_ingresos_por_serie jsonb not null default '{}'::jsonb;
comment on column public.conta_gestoria_ajustes.cuenta_ingresos_por_serie is
  'A21b · La cuenta de ingreso de cada serie: {"<serie>": "<cuenta>"}. Sin decir, cuenta_ingresos.';

create table if not exists public.conta_respaldo_a21b (id bigserial primary key, tabla text not null, fila jsonb not null, at timestamptz not null default now());
alter table public.conta_respaldo_a21b enable row level security;
revoke all on public.conta_respaldo_a21b from anon, authenticated;

create table if not exists public.conta_cuenta_cambio (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  invoice_id uuid references public.customer_invoice(id) on delete set null,
  entry_id uuid not null,
  de_cuenta text not null,
  a_cuenta text not null,
  apuntes int not null,
  porque text not null,
  quien text,
  at timestamptz not null default now()
);
comment on table public.conta_cuenta_cambio is
  'A21b · Cada cambio de la cuenta de ingreso de una factura emitida ya validada: de cuál a cuál, en qué asiento, por qué y quién.';
alter table public.conta_cuenta_cambio enable row level security;
drop policy if exists conta_cuenta_cambio_leer on public.conta_cuenta_cambio;
create policy conta_cuenta_cambio_leer on public.conta_cuenta_cambio for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_cuenta_cambio from anon;
grant select on public.conta_cuenta_cambio to authenticated;

-- 2 y 3 · Las cinco funciones: respaldo y cambio en su texto (comprobando que es la medida).
select public._respaldar_funcion('public.conta_erp10_emitidas_por_salir(uuid,date)', '20261209T2100_a21b_como_en_erp10');
select public._respaldar_funcion('public.conta_erp10_asientos_por_salir(uuid,date)', '20261209T2100_a21b_como_en_erp10');
select public._respaldar_funcion('public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)', '20261209T2100_a21b_como_en_erp10');
select public._respaldar_funcion('public.journal_line_inalterable()', '20261209T2100_a21b_como_en_erp10');
select public._respaldar_funcion('public.customer_invoice_line_inalterable()', '20261209T2100_a21b_como_en_erp10');

do $$
declare
  v_cambios constant text[][] := array[
    array['public.conta_erp10_emitidas_por_salir(uuid,date)',
          $a$'serie', nullif(btrim(ci.series_code), ''),$a$,
          $a$'serie', coalesce((select z.series_erp10->'emitidas'->>btrim(ci.series_code) from public.conta_erp10_salida_empresa z where z.company_id = v_c.id), nullif(btrim(ci.series_code), '')),$a$],
    array['public.conta_erp10_asientos_por_salir(uuid,date)',
          $a$'origen', e.source_type,$a$,
          $a$'origen', e.source_type, 'serieErp10', (select z.series_erp10->>'asientos' from public.conta_erp10_salida_empresa z where z.company_id = v_c.id),$a$],
    array['public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)',
          $a$v_705 := public._conta_cobro_cuenta(p_company, v_aj->>'cuenta_ingresos', 'Prestaciones de servicios', v_quien);$a$,
          $a$v_705 := public._conta_cobro_cuenta(p_company, coalesce((select a.cuenta_ingresos_por_serie->>p_serie from public.conta_gestoria_ajustes a where a.company_id = p_company), v_aj->>'cuenta_ingresos'), 'Prestaciones de servicios', v_quien);$a$],
    array['public.journal_line_inalterable()',
          $a$  if v_status in ('validado', 'anulado') then$a$,
          $a$  -- A21b · El cambio de cuenta de ingreso de una factura (_conta_factura_cuenta_ingreso_cambiar): solo la cuenta, solo ese asiento.
  if tg_op = 'UPDATE' and coalesce(current_setting('conta.cuenta_cambio', true), '') = v_entry::text
     and (to_jsonb(new) - 'company_account_id') = (to_jsonb(old) - 'company_account_id') then
    return new;
  end if;
  if v_status in ('validado', 'anulado') then$a$],
    array['public.customer_invoice_line_inalterable()',
          $a$    raise exception 'Las líneas de una factura emitida no se cambian.' using errcode = '23514';$a$,
          $a$    -- A21b · El cambio de cuenta de ingreso de una factura (_conta_factura_cuenta_ingreso_cambiar): solo la cuenta.
    if tg_op = 'UPDATE' and coalesce(current_setting('conta.cuenta_cambio', true), '') = new.invoice_id::text
       and (to_jsonb(new) - 'revenue_account_id') = (to_jsonb(old) - 'revenue_account_id') then
      return new;
    end if;
    raise exception 'Las líneas de una factura emitida no se cambian.' using errcode = '23514';$a$]
  ];
  v_def text; v_n int;
begin
  for i in 1 .. array_length(v_cambios, 1) loop
    v_def := pg_get_functiondef(v_cambios[i][1]::regprocedure);
    if strpos(v_def, 'A21b') > 0 or strpos(v_def, 'series_erp10') > 0 or strpos(v_def, 'cuenta_ingresos_por_serie') > 0 then continue; end if;
    v_n := (length(v_def) - length(replace(v_def, v_cambios[i][2], ''))) / length(v_cambios[i][2]);
    if v_n <> 1 then raise exception 'A21b: % no es la medida (% veces lo que se cambia, y era 1): no se toca.', v_cambios[i][1], v_n; end if;
    execute replace(v_def, v_cambios[i][2], v_cambios[i][3]);
  end loop;
end $$;

-- 3 · Cambiar la cuenta de ingreso de una factura emitida.
create or replace function public._conta_factura_cuenta_ingreso_cambiar(p_invoice uuid, p_de text, p_a text, p_porque text, p_quien text)
returns int language plpgsql security definer set search_path = public as $$
declare
  v_f public.customer_invoice;
  v_de uuid; v_a uuid; v_n int;
begin
  select * into v_f from public.customer_invoice where id = p_invoice for update;
  if v_f.id is null or v_f.entry_id is null then raise exception 'Esa factura no está o no tiene asiento.' using errcode = 'P0002'; end if;
  if coalesce(btrim(p_porque), '') = '' then raise exception 'Falta por qué se cambia la cuenta.' using errcode = '22023'; end if;
  if exists (select 1 from public.conta_erp10_salida_partida p where p.entry_id = v_f.entry_id and p.estado = 'salida') then
    raise exception 'La % ya salió a ERP10: su cuenta no se cambia aquí.', v_f.number_text using errcode = '23514';
  end if;
  select id into v_de from public.company_account where company_id = v_f.company_id and code = p_de;
  select id into v_a from public.company_account where company_id = v_f.company_id and code = p_a;
  if v_de is null or v_a is null then raise exception 'No están las cuentas % y %.', p_de, p_a using errcode = 'P0002'; end if;
  if left(p_de, 1) <> '7' or left(p_a, 1) <> '7' then raise exception 'Solo se cambia una cuenta de ingreso por otra.' using errcode = '22023'; end if;
  perform set_config('conta.cuenta_cambio', v_f.entry_id::text, true);
  update public.journal_line set company_account_id = v_a where entry_id = v_f.entry_id and company_account_id = v_de;
  get diagnostics v_n = row_count;
  perform set_config('conta.cuenta_cambio', v_f.id::text, true);
  update public.customer_invoice_line set revenue_account_id = v_a where invoice_id = v_f.id and revenue_account_id = v_de;
  perform set_config('conta.cuenta_cambio', '', true);
  if v_n = 0 then raise exception 'La % no tiene apuntes en la %.', v_f.number_text, p_de using errcode = '23514'; end if;
  insert into public.conta_cuenta_cambio (account_id, company_id, invoice_id, entry_id, de_cuenta, a_cuenta, apuntes, porque, quien)
  values (v_f.account_id, v_f.company_id, v_f.id, v_f.entry_id, p_de, p_a, v_n, btrim(p_porque), p_quien);
  return v_n;
end $$;
revoke all on function public._conta_factura_cuenta_ingreso_cambiar(uuid, text, text, text, text) from public, anon, authenticated;

-- 1 y 4 · QBO: sus ajustes, y noviembre (solo donde está QBO; en staging no hace nada).
do $$
declare
  v_co constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_cobro constant uuid := '47aba1f2-9b19-483c-bc0c-09f9708bcb61';   -- el 4/283, cobro de prueba
  v_ids uuid[]; v_entries uuid[]; v_n int; v_x record;
begin
  if not exists (select 1 from public.company where id = v_co) then return; end if;
  select array_agg(ci.id), array_agg(ci.entry_id) into v_ids, v_entries
    from public.customer_invoice ci
   where ci.company_id = v_co and ci.series_code = '3' and ci.issue_date = date '2026-11-30' and ci.status = 'emitida'
     and exists (select 1 from public.journal_line l join public.company_account a on a.id = l.company_account_id
                  where l.entry_id = ci.entry_id and a.code = '70500000');
  if coalesce(array_length(v_ids, 1), 0) <> 10 then
    raise exception 'A21b: las facturas de Contasimple de noviembre de QBO con la 70500000 no son las 10 medidas (%): no se toca.', coalesce(array_length(v_ids, 1), 0);
  end if;
  v_entries := v_entries || v_cobro;
  select count(*) into v_n from public.conta_erp10_envio where company_id = v_co and entry_id = any (v_entries) and estado = 'en_erp10';
  if v_n <> 11 then raise exception 'A21b: los 11 envíos a ERP10 no están como se midieron (% en ERP10): no se toca.', v_n; end if;

  update public.conta_erp10_salida_empresa set series_erp10 = '{"emitidas": {"3": "1"}, "asientos": "3"}'::jsonb where company_id = v_co;
  update public.conta_gestoria_ajustes set cuenta_ingresos_por_serie = '{"3": "70500001"}'::jsonb where company_id = v_co;

  -- Lo borrado en ERP10: su salida, retirada; su envío, sin número (vuelve a salir).
  insert into public.conta_respaldo_a21b (tabla, fila) select 'conta_erp10_salida_partida', to_jsonb(p) from public.conta_erp10_salida_partida p
   where p.company_id = v_co and p.entry_id = any (v_entries) and p.estado = 'salida';
  insert into public.conta_respaldo_a21b (tabla, fila) select 'conta_erp10_envio', to_jsonb(e) from public.conta_erp10_envio e
   where e.company_id = v_co and e.entry_id = any (v_entries);
  update public.conta_erp10_salida_partida set estado = 'retirada' where company_id = v_co and entry_id = any (v_entries) and estado = 'salida';
  update public.conta_erp10_envio set estado = 'no_pudo', erp10_ejercicio = null, erp10_serie = null, erp10_documento = null, enlazada = false,
         pdf = null, lote_id = null, motivo = 'Borrada en ERP10 (Julio, 04/12): estaba en otra serie. Sale otra vez.', cambiado_en = now()
   where company_id = v_co and entry_id = any (v_entries);

  -- Contasimple, a la 70500001.
  for v_x in select unnest(v_ids) as id loop
    perform public._conta_factura_cuenta_ingreso_cambiar(v_x.id, '70500000', '70500001',
      'Contasimple (serie 3), a la 70500001 «Serv. comerciales informáticos», como en ERP10 en 2026 (Julio, 04/12).', 'Julio Gª Colón (A21b)');
  end loop;
end $$;
