-- supabase/migrations/20261229T0100_4tkmw3_mon1_otra_moneda.sql
-- sin hueco: no retira ningún asiento contabilizado ni resumen del día al aplicarse; al poner los euros quita solo la PROPUESTA de esa factura (sin número) y su asiento se propone de nuevo al contabilizarla.
-- cambia: public._conta_estimacion_llegada_poner() · prueba: supabase/staging/sql/20261229_4tkmw3_mon1_otra_moneda_prueba.sql
-- cambia: public.conta_recibida_motivos(uuid,uuid) · prueba: supabase/staging/sql/20261229_4tkmw3_mon1_otra_moneda_prueba.sql
-- cambia: public._conta_iva_dudoso_frena(uuid,jsonb) · prueba: supabase/staging/sql/20261229_4tkmw3_mon1_otra_moneda_prueba.sql
-- cambia: public.conta_factura_espera(uuid) · prueba: supabase/staging/sql/20261229_4tkmw3_mon1_otra_moneda_prueba.sql
-- cambia: public.conta_iva_dudoso_de(uuid,uuid[]) · prueba: supabase/staging/sql/20261229_4tkmw3_mon1_otra_moneda_prueba.sql
-- cambia: public.conta_factura_para_revisar(uuid) · prueba: supabase/staging/sql/20261229_4tkmw3_mon1_otra_moneda_prueba.sql
-- cambia: public.supplier_invoice_repetida(uuid,uuid,text,text,date,numeric,uuid) · prueba: supabase/staging/sql/20261229_4tkmw3_mon1_otra_moneda_prueba.sql
--
-- MON1 (Julio, 28/12: «si corrigelo») · SUMIED NO TOMA DÓLARES POR EUROS. Una factura en otra moneda entraba con su número tal cual: 20,00 USD eran 20,00 €, porque la
-- lectura no decía la moneda. Ahora la dice (lecturaFactura.ts, «moneda»), y con ella, en cualquier empresa y con cualquier moneda:
--   · se sabe la moneda de la factura y lo que ponía el papel: los de su lectura o, si alguien lo ha dicho, los de conta_recibida_moneda;
--   · mientras nadie diga lo que se cargó en euros, no se contabiliza: ni sola, ni a mano (conta_recibida_motivos), ni entra en los libros de un autónomo
--     (_conta_estimacion_llegada_poner, que ya corre al entrar cada una), y «Por qué espera» lo dice y lo pregunta;
--   · con los euros (conta_recibida_en_euros), sus bases, cuotas, retención, reparto y líneas pasan a euros en proporción y suman ese total al céntimo;
--   · la que ya está en euros se sigue reconociendo como repetida si su papel vuelve a llegar en su moneda.
-- No se convierte con ningún cambio: vale lo que cobró el banco o la tarjeta, y lo dice una persona. Las que están en euros siguen exactamente igual.
--
-- Añade una tabla vacía y cuatro funciones, y cambia siete con su respaldo y la misma firma. No escribe en ninguna fila (las de OpenAI, en la 0110).
-- NO BLOQUEA NADA: ni columnas ni disparadores nuevos en supplier_invoice ni en conta_estimacion_grupo, porque el ensayo tiene la transacción abierta casi un minuto y
-- con la tabla de facturas bloqueada las pantallas no contestan (pasó el 28/12 a las 22:04). Por eso conta_recibida_moneda va aparte y sin clave ajena.
-- Nada en el camino del pedido; nada va a clientes ni a Cegid.
-- Vuelta atrás: supabase/vuelta-atras/20261229T0100_4tkmw3_mon1_otra_moneda.down.sql

create table if not exists public.conta_recibida_moneda (
  invoice_id uuid primary key,   -- supplier_invoice.id, sin clave ajena a propósito (crearla bloquea la tabla de facturas)
  account_id uuid not null,
  currency text not null check (currency ~ '^[A-Z]{3}$' and currency <> 'EUR'),
  original_total numeric(14,2),
  euros_set_at timestamptz,
  euros_set_by_name text,
  created_at timestamptz not null default now()
);
comment on table public.conta_recibida_moneda is 'MON1 · Las facturas recibidas en otra moneda de las que alguien ha dicho algo: su moneda, el total del papel y, con euros_set_at, quién dijo lo que se cargó en euros. Las demás, por su lectura (_conta_moneda_de).';
alter table public.conta_recibida_moneda enable row level security;
revoke all on public.conta_recibida_moneda from public, anon, authenticated;

-- La moneda de una factura si no son euros, y si ya se han dicho los euros; sin fila, está en euros. Manda lo dicho por alguien; si no, su lectura. Lo traído de Cegid ya está en euros.
create or replace function public._conta_moneda_de(p_invoice uuid)
returns table (currency text, original_total numeric, euros_set_at timestamptz, euros_set_by_name text) language sql stable security definer set search_path = public as $$
  select m.currency, m.original_total, m.euros_set_at, m.euros_set_by_name from public.conta_recibida_moneda m where m.invoice_id = p_invoice
  union all
  select upper(btrim(v.reading #>> '{factura,moneda}')), coalesce(nullif(v.reading #>> '{factura,total}', '')::numeric, v.grand_total), null, null
    from public.supplier_invoice v
   where v.id = p_invoice and v.source is distinct from 'traida' and upper(btrim(v.reading #>> '{factura,moneda}')) ~ '^[A-Z]{3}$' and upper(btrim(v.reading #>> '{factura,moneda}')) <> 'EUR'
     and not exists (select 1 from public.conta_recibida_moneda m where m.invoice_id = p_invoice)
$$;
revoke all on function public._conta_moneda_de(uuid) from public, anon, authenticated;
grant execute on function public._conta_moneda_de(uuid) to service_role;

-- Por qué no se puede contabilizar todavía una factura en otra moneda; null si está en euros o ya se han dicho. Solo lee.
create or replace function public._conta_otra_moneda(p_invoice uuid)
returns text language sql stable security definer set search_path = public as $$
  select format('Está en %s, no en euros: %spon lo que se cargó en el banco o en la tarjeta.',
           case m.currency when 'USD' then 'dólares (USD)' when 'GBP' then 'libras (GBP)' when 'CHF' then 'francos suizos (CHF)' else m.currency end,
           coalesce('la factura pone ' || replace(to_char(m.original_total, 'FM999999990.00'), '.', ',') || ' ' || m.currency || '; ', ''))
    from public._conta_moneda_de(p_invoice) m
   where m.euros_set_at is null
$$;
revoke all on function public._conta_otra_moneda(uuid) from public, anon, authenticated;
grant execute on function public._conta_otra_moneda(uuid) to service_role;

-- Lo que se cargó en euros: la factura entera pasa a ese total, en proporción y al céntimo. Devuelve {total, texto}.
-- La de dentro no mira quién llama: solo el servicio y la de abajo, que sí lo mira.
create or replace function public._conta_recibida_en_euros(p_invoice uuid, p_total numeric, p_quien text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v public.supplier_invoice; f numeric; v_total numeric; v_quien text := coalesce(nullif(btrim(p_quien), ''), 'una persona');
  v_base numeric; v_cuota numeric; v_recargo numeric; v_ret numeric; v_dif numeric; v_dentro boolean; v_n int; v_gasto numeric; v_id uuid; v_op text; m record;
begin
  select * into v from public.supplier_invoice where id = p_invoice for update;
  if v.id is null then raise exception 'Esa factura no está.' using errcode = 'P0002'; end if;
  select * into m from public._conta_moneda_de(v.id);
  if m.currency is null then raise exception 'Esta factura ya está en euros.' using errcode = '22023'; end if;
  if v.status not in ('en_revision', 'aprobada', 'pagada') or v.discarded_at is not null or v.journal_entry_id is not null
     or exists (select 1 from public.conta_estimacion_grupo g where g.documento = 'recibida' and g.documento_id = v.id)
     or exists (select 1 from public.journal_entry e where e.account_id = v.account_id and e.source_type = 'supplier_invoice' and e.source_id = v.id and e.status = 'validado') then
    raise exception 'Ya no está por revisar: su importe no se cambia desde aquí.' using errcode = '22023';
  end if;
  if p_total is null or round(p_total, 2) = 0 then raise exception 'Pon lo que se cargó en euros.' using errcode = '22023'; end if;
  if coalesce(v.grand_total, 0) = 0 then raise exception 'No tiene el total de la factura: ponlo antes en sus bases.' using errcode = '22023'; end if;
  -- El signo lo pone el papel: un abono sigue siendo un abono.
  v_total := sign(v.grand_total) * abs(round(p_total, 2));
  f := v_total / v.grand_total;
  v_ret := round(coalesce(v.withholding_amount, 0) * f, 2);
  -- ¿La cuota va dentro del total? Dentro, lo de siempre; fuera, la que declara quien compra (inversión del sujeto pasivo o de otro país de la UE).
  v_dentro := abs(v.grand_total - (coalesce(v.tax_base_total, 0) + coalesce(v.tax_total, 0) + coalesce(v.surcharge_total, 0) - coalesce(v.withholding_amount, 0))) <= 0.01;
  if not v_dentro and abs(v.grand_total - (coalesce(v.tax_base_total, 0) - coalesce(v.withholding_amount, 0))) > 0.01 then
    raise exception 'Sus bases y su IVA no suman el total de la factura: corrígelos antes de pasarla a euros.' using errcode = '22023';
  end if;

  update public.supplier_invoice_tax t set base = round(t.base * f, 2), vat_amount = round(t.vat_amount * f, 2), surcharge_amount = round(coalesce(t.surcharge_amount, 0) * f, 2)
   where t.supplier_invoice_id = v.id;
  get diagnostics v_n = row_count;
  if v_n > 0 then
    select sum(t.base), sum(t.vat_amount), sum(coalesce(t.surcharge_amount, 0)) into v_base, v_cuota, v_recargo from public.supplier_invoice_tax t where t.supplier_invoice_id = v.id;
    -- Los céntimos del redondeo, a la base más grande.
    v_dif := v_total - (v_base + case when v_dentro then v_cuota + v_recargo else 0 end - v_ret);
    select t.id into v_id from public.supplier_invoice_tax t where t.supplier_invoice_id = v.id order by abs(t.base) desc nulls last, t.id limit 1;
    update public.supplier_invoice_tax t set base = t.base + v_dif where t.id = v_id;
    v_base := v_base + v_dif;
  else
    v_cuota := round(coalesce(v.tax_total, 0) * f, 2); v_recargo := round(coalesce(v.surcharge_total, 0) * f, 2);
    v_base := v_total - case when v_dentro then v_cuota + v_recargo else 0 end + v_ret;
  end if;

  -- El reparto del gasto, si lo hay, suma la base nueva; y las líneas, a la vista en euros.
  select sum(x.amount) into v_gasto from public.supplier_invoice_expense x where x.supplier_invoice_id = v.id;
  if v_gasto is not null then
    update public.supplier_invoice_expense x set amount = round(x.amount * f, 2) where x.supplier_invoice_id = v.id;
    v_dif := (case when abs(v_gasto - coalesce(v.tax_base_total, 0)) <= 0.01 then v_base else round(v_gasto * f, 2) end) - (select sum(x.amount) from public.supplier_invoice_expense x where x.supplier_invoice_id = v.id);
    update public.supplier_invoice_expense x set amount = x.amount + v_dif where x.id = (select y.id from public.supplier_invoice_expense y where y.supplier_invoice_id = v.id order by abs(y.amount) desc, y.position limit 1);
  end if;
  update public.supplier_invoice_line l set unit_price = round(l.unit_price * f, 6), line_amount = round(l.line_amount * f, 2) where l.supplier_invoice_id = v.id;
  -- Lo que se guardó del papel de una de la UE (para poder volver a él), también en euros.
  update public.conta_recibida_ue u set base_antes = round(u.base_antes * f, 2), cuota_antes = round(u.cuota_antes * f, 2), base = round(u.base * f, 2), cuota = round(u.cuota * f, 2),
         impuestos_antes = coalesce((select jsonb_agg(t || jsonb_build_object('base', round((t ->> 'base')::numeric * f, 2), 'vat_amount', round((t ->> 'vat_amount')::numeric * f, 2),
                                                                              'surcharge_amount', round((t ->> 'surcharge_amount')::numeric * f, 2)) order by o)
                                       from jsonb_array_elements(u.impuestos_antes) with ordinality as e(t, o)), '[]'::jsonb)
   where u.invoice_id = v.id;

  -- De fuera de la UE: si las suyas ya contabilizadas en esta empresa dicen «fuera de la UE», esta también (así va a Cegid por la conexión). La primera la dice una persona.
  v_op := v.vat_operation;
  if v_op is null and exists (select 1 from public.supplier s where s.id = v.supplier_id and s.account_id = v.account_id
                                 and public.conta_proveedor_iva_clase(s.country_code, s.tax_id_type, s.tax_id, null, s.vat_regime) = 'isp_extranjero')
     and exists (select 1 from public.supplier_invoice o join public.journal_entry e on e.account_id = o.account_id and e.source_type = 'supplier_invoice' and e.source_id = o.id and e.status = 'validado'
                  where o.account_id = v.account_id and o.company_id = v.company_id and o.supplier_id = v.supplier_id and o.vat_operation = 'fuera_ue') then
    v_op := 'fuera_ue';
  end if;
  update public.supplier_invoice
     set grand_total = v_total, tax_base_total = v_base, tax_total = v_cuota, surcharge_total = case when surcharge_total is null then null else v_recargo end,
         withholding_amount = case when withholding_amount is null then null else v_ret end, withholding_base = round(withholding_base * f, 2),
         entry_overrides = null, vat_operation = v_op,
         -- Si la lectura solo dudaba por la moneda, ya no duda.
         reading_confidence = case when reading_confidence = 'probable' and supplier_id is not null and jsonb_array_length(coalesce(reading -> 'porque', '[]'::jsonb)) = 1
           and (select bool_and(c ->> 'id' = 'moneda') from jsonb_array_elements(coalesce(reading -> 'comprobaciones', '[]'::jsonb)) c where not coalesce((c ->> 'ok')::boolean, true)) then 'seguro' else reading_confidence end,
         updated_at = now()
   where id = v.id;
  insert into public.conta_recibida_moneda (invoice_id, account_id, currency, original_total, euros_set_at, euros_set_by_name) values (v.id, v.account_id, m.currency, m.original_total, now(), v_quien)
  on conflict (invoice_id) do update set euros_set_at = excluded.euros_set_at, euros_set_by_name = excluded.euros_set_by_name;
  -- El asiento propuesto con los importes de antes, fuera: se propone otra vez con los euros.
  delete from public.journal_entry e where e.account_id = v.account_id and e.source_type = 'supplier_invoice' and e.source_id = v.id and e.status in ('propuesto', 'borrador');
  insert into public.supplier_invoice_change (account_id, supplier_invoice_id, by_name, what, cambios)
  values (v.account_id, v.id, v_quien, 'guardar', jsonb_build_array(jsonb_build_object('campo', 'euros', 'moneda', m.currency, 'papel', m.original_total, 'antes', v.grand_total, 'ahora', v_total)));
  perform public._conta_motivo_al_dia(v.id);
  return jsonb_build_object('total', v_total, 'texto', format('Guardado: %s, lo que se cargó por %s %s. Ya se puede contabilizar.', public.compras_euros(v_total),
    replace(to_char(coalesce(m.original_total, v.grand_total), 'FM999999990.00'), '.', ','), m.currency));
end $$;
revoke all on function public._conta_recibida_en_euros(uuid, numeric, text) from public, anon, authenticated;
grant execute on function public._conta_recibida_en_euros(uuid, numeric, text) to service_role;

create or replace function public.conta_recibida_en_euros(p_invoice uuid, p_total numeric, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.supplier_invoice v where v.id = p_invoice and public.belongs_to_account(v.account_id)) then
    raise exception 'Esa factura no es de tu cuenta.' using errcode = '42501';
  end if;
  return public._conta_recibida_en_euros(p_invoice, p_total, coalesce(nullif(btrim(p_quien_nombre), ''), public.conta_nombre_actor()));
end $$;
revoke all on function public.conta_recibida_en_euros(uuid, numeric, text) from public, anon;
grant execute on function public.conta_recibida_en_euros(uuid, numeric, text) to authenticated, service_role;

-- ── Las siete que ya estaban, con su respaldo y la misma firma ───────────────────────────────────────────────────────────────
select public._respaldar_funcion('public.conta_recibida_motivos(uuid,uuid)', '20261229T0100_4tkmw3_mon1_otra_moneda');
select public._respaldar_funcion('public._conta_iva_dudoso_frena(uuid,jsonb)', '20261229T0100_4tkmw3_mon1_otra_moneda');
select public._respaldar_funcion('public.conta_factura_espera(uuid)', '20261229T0100_4tkmw3_mon1_otra_moneda');
select public._respaldar_funcion('public.conta_iva_dudoso_de(uuid,uuid[])', '20261229T0100_4tkmw3_mon1_otra_moneda');
select public._respaldar_funcion('public.conta_factura_para_revisar(uuid)', '20261229T0100_4tkmw3_mon1_otra_moneda');
select public._respaldar_funcion('public.supplier_invoice_repetida(uuid,uuid,text,text,date,numeric,uuid)', '20261229T0100_4tkmw3_mon1_otra_moneda');
select public._respaldar_funcion('public._conta_estimacion_llegada_poner()', '20261229T0100_4tkmw3_mon1_otra_moneda');

CREATE OR REPLACE FUNCTION public.conta_recibida_motivos(p_invoice uuid, p_entry uuid DEFAULT NULL::uuid)
 RETURNS TABLE(orden integer, codigo text, motivo text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_f public.supplier_invoice;
  v_bases int;
  v_gasto int;
  v_ret numeric;
  v_rep jsonb;
begin
  select * into v_f from public.supplier_invoice where id = p_invoice;
  if v_f.id is null then return; end if;
  -- MON1 · En otra moneda y sin decir los euros: no se contabiliza por lo que pone el papel.
  if public._conta_otra_moneda(v_f.id) is not null then
    orden := 19; codigo := 'otra_moneda'; motivo := public._conta_otra_moneda(v_f.id); return next;
  end if;
  if v_f.supplier_id is null then
    orden := 20; codigo := 'falta_proveedor'; motivo := 'Falta el proveedor.'; return next;
  elsif not exists (select 1 from public.company_account_link k
                     where k.account_id = v_f.account_id and k.company_id = v_f.company_id and k.entity = 'supplier'
                       and k.entity_id = v_f.supplier_id::text and k.role = 'principal') then
    orden := 20; codigo := 'falta_subcuenta'; motivo := 'Falta la cuenta del proveedor (su subcuenta).'; return next;
  end if;
  if nullif(trim(coalesce(v_f.invoice_number, '')), '') is null then
    orden := 21; codigo := 'falta_numero'; motivo := 'Falta el número de la factura.'; return next;
  end if;
  if v_f.invoice_date is null then
    orden := 22; codigo := 'falta_fecha'; motivo := 'Falta la fecha de la factura.'; return next;
  end if;
  -- Una base con su tipo: en el desglose de la factura, o en el asiento (sus apuntes de IVA llevan base y tipo).
  select count(*) into v_bases from public.supplier_invoice_tax t
   where t.supplier_invoice_id = v_f.id and t.base is not null and t.vat_pct is not null;
  if v_bases = 0 and p_entry is not null then
    select count(*) into v_bases from public.journal_line l where l.entry_id = p_entry and l.tax_rate_id is not null and l.tax_base is not null;
  end if;
  if v_bases = 0 then
    orden := 23; codigo := 'falta_base'; motivo := 'Falta la base con su tipo de IVA.'; return next;
  end if;
  -- La cuenta de gasto: en el asiento, un apunte que no sea del proveedor ni de impuestos (grupo 4).
  if p_entry is not null then
    select count(*) into v_gasto from public.journal_line l join public.company_account a on a.id = l.company_account_id
     where l.entry_id = p_entry and a.code !~ '^(40|41|472|477|4751)';   -- K10: la 480 y el 21x también son contrapartida
    if v_gasto = 0 then
      orden := 24; codigo := 'falta_gasto'; motivo := 'Falta la cuenta de gasto.'; return next;
    end if;
  end if;
  -- Base + cuotas − retención = total (con o sin el recargo de equivalencia, según cómo vino).
  v_ret := coalesce(v_f.withholding_amount, 0);
  if v_f.grand_total is not null and v_f.tax_base_total is not null
     and abs(v_f.grand_total - (v_f.tax_base_total + coalesce(v_f.tax_total, 0) - v_ret)) > 0.01
     and abs(v_f.grand_total - (v_f.tax_base_total + coalesce(v_f.tax_total, 0) + coalesce(v_f.surcharge_total, 0) - v_ret)) > 0.01 then
    orden := 25; codigo := 'no_suma';
    motivo := format('No cuadra: base + cuotas − retención es %s y el total de la factura, %s.',
      public.conta_impuesto_euros(v_f.tax_base_total + coalesce(v_f.tax_total, 0) - v_ret), public.conta_impuesto_euros(v_f.grand_total)); return next;
  end if;
  v_rep := public.conta_recibida_repetida(v_f.id);
  if v_rep is not null then
    orden := 26; codigo := 'repetida';
    motivo := (v_rep->>'texto') || ' Si no es la misma, dilo en «No es la misma» y se valida.'; return next;
  end if;
end $function$;

CREATE OR REPLACE FUNCTION public._conta_iva_dudoso_frena(p_invoice uuid, p_s jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare d jsonb; v_m text;
begin
  -- MON1 · En otra moneda, lo primero que se dice es eso (salvo que ya no espere nada).
  if coalesce(p_s ->> 'motivo', '') not in ('Es de una plataforma.', 'Ya tiene su asiento.', 'Ya no está por revisar.', 'No está.') then
    v_m := public._conta_otra_moneda(p_invoice);
    if v_m is not null then return jsonb_build_object('seguro', false, 'segura', false, 'clase', 'otra_moneda', 'motivo', v_m); end if;
  end if;
  if not (coalesce((p_s ->> 'seguro')::boolean, false) or coalesce((p_s ->> 'segura')::boolean, false)) then return p_s; end if;
  -- Lo que ya no se va a deducir (un ticket al gasto), y los consumos de un autónomo, no se preguntan.
  if coalesce((p_s ->> 'ticket')::boolean, false) or coalesce((p_s ->> 'no_deducible')::boolean, false) or p_s ->> 'grupo' in ('01', '02', '03') then return p_s; end if;
  d := public._conta_iva_dudoso(p_invoice);
  if d is null then return p_s; end if;
  return jsonb_build_object('seguro', false, 'segura', false, 'clase', 'iva_dudoso', 'motivo', d ->> 'motivo');
end $function$;

CREATE OR REPLACE FUNCTION public.conta_factura_espera(p_invoice uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v public.supplier_invoice; s jsonb; v_solas boolean;
begin
  select * into v from public.supplier_invoice where id = p_invoice;
  if v.id is null or not public.belongs_to_account(v.account_id) then raise exception 'Esa factura no es de tu cuenta.' using errcode = '42501'; end if;
  s := public._conta_factura_espera(v.id);
  if s is null then return jsonb_build_object('espera', false); end if;
  v_solas := coalesce((select ps.post_safe_invoices from public.company_purchase_setting ps where ps.company_id = v.company_id), false);
  return jsonb_build_object('espera', true, 'solas', v_solas, 'segura', coalesce((s ->> 'seguro')::boolean, (s ->> 'segura')::boolean, false), 'motivo', s ->> 'motivo',
    'iva', public._conta_iva_dudoso(v.id), 'no_deducible', coalesce(v.vat_non_deductible, false),
    'moneda', (select jsonb_build_object('codigo', m.currency, 'total', m.original_total) from public._conta_moneda_de(v.id) m where m.euros_set_at is null) /* MON1 */);
end $function$;

CREATE OR REPLACE FUNCTION public.conta_iva_dudoso_de(p_company uuid, p_facturas uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_acc uuid;
begin
  select account_id into v_acc from public.company where id = p_company;
  if v_acc is null or not public.belongs_to_account(v_acc) then raise exception 'Esa empresa no es tuya.' using errcode = '42501'; end if;
  -- MON1 · Y las que están en otra moneda y sin sus euros: tampoco se guardan en bloque.
  return coalesce((select jsonb_object_agg(v.id, d ->> 'motivo') from public.supplier_invoice v
    cross join lateral (select coalesce((select jsonb_build_object('motivo', m) from public._conta_otra_moneda(v.id) m where m is not null), public._conta_iva_dudoso(v.id)) as d) x
    where v.account_id = v_acc and v.id = any (p_facturas) and (v.company_id = p_company or v.company_id is null) and v.status in ('en_revision', 'aprobada', 'pagada') and d is not null), '{}'::jsonb);
end $function$;

CREATE OR REPLACE FUNCTION public.conta_factura_para_revisar(p_invoice uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_i public.supplier_invoice;
  v_company uuid;
  v_apr jsonb;
begin
  select * into v_i from public.supplier_invoice where id = p_invoice;
  if v_i.id is null or not public.belongs_to_account(v_i.account_id) then
    raise exception 'Esa factura no está.' using errcode = 'P0002';
  end if;
  v_company := coalesce(v_i.company_id, (select id from public.company where account_id = v_i.account_id order by created_at limit 1));
  -- Lo aprendido de sus facturas anteriores (0250): de ahí sale el origen de
  -- verdad, «aprendido de Diez» o «aprendido de tus facturas» (la más reciente).
  if v_i.supplier_id is not null and v_company is not null then
    v_apr := public.conta_gasto_aprendido(v_company, v_i.supplier_id);
  end if;
  return jsonb_build_object(
    'id', v_i.id, 'account_id', v_i.account_id, 'company_id', v_company, 'estado', v_i.status,
    'numero', v_i.invoice_number, 'fecha', v_i.invoice_date, 'vence', v_i.due_date, 'clase', v_i.doc_kind,
    'base', v_i.tax_base_total, 'cuota', v_i.tax_total, 'recargo', v_i.surcharge_total, 'retencion', v_i.withholding_amount, 'total', v_i.grand_total,
    'moneda', (select jsonb_build_object('codigo', m.currency, 'total', m.original_total, 'euros_en', m.euros_set_at, 'euros_por', m.euros_set_by_name) from public._conta_moneda_de(v_i.id) m),  -- MON1
    'canal', v_i.arrival_channel, 'confianza', v_i.reading_confidence, 'lectura', v_i.reading,
    -- R6 · Lo que leyó la recepción con su papel, si la factura salió de ella
    -- (Compras, 0140) y no trae lectura propia: la pantalla comprueba eso, sin
    -- volver a leerla con el modelo.
    'leido_en_recepcion', case when v_i.reading is null then (
        select jsonb_build_object('modelo', a.parsed_result, 'cuando', a.created_at, 'recepcion', gr.receipt_date)
          from public.supplier_invoice_receipt r join public.goods_receipt gr on gr.id = r.goods_receipt_id and gr.account_id = v_i.account_id
          join public.goods_receipt_ai_session a on a.id = gr.ai_session_id and a.account_id = gr.account_id
         where r.supplier_invoice_id = v_i.id and a.parsed_result->'document'->>'doc_type' in ('factura', 'albaran_factura')
         order by gr.receipt_date desc limit 1) end,
    'no_repetida', v_i.not_duplicate_confirmed_at is not null,
    'tipos', coalesce((select jsonb_agg(jsonb_build_object('tipo', t.vat_pct, 'base', t.base, 'cuota', t.vat_amount, 'recargo', t.surcharge_amount) order by t.vat_pct desc)
                         from public.supplier_invoice_tax t where t.supplier_invoice_id = v_i.id), '[]'::jsonb),
    'lineas', coalesce((select jsonb_agg(jsonb_build_object('texto', l.raw_text, 'cantidad', l.qty, 'importe', l.line_amount, 'iva', l.vat_pct) order by l.position nulls last, l.created_at)
                          from public.supplier_invoice_line l where l.supplier_invoice_id = v_i.id), '[]'::jsonb),
    'proveedor', (select jsonb_build_object(
        'id', s.id, 'nombre', s.name, 'razon', s.legal_name, 'nif', s.tax_id,
        'subcuenta', (select a.code from public.company_account_link k join public.company_account a on a.id = k.company_account_id
                       where k.company_id = v_company and k.entity = 'supplier' and k.entity_id = s.id::text and k.role = 'principal' limit 1),
        -- «Sus facturas se apuntan en», con su origen dicho para una persona.
        -- Con cuenta en la ficha: si se puso aceptando lo aprendido y sigue
        -- siendo lo aprendido, el origen es el de la historia (Diez o tus
        -- facturas); si la eligió una persona, «elegida en su ficha». Sin
        -- cuenta en la ficha, lo aprendido tal cual.
        'gasto', coalesce(
          (select jsonb_build_object('cuenta', a.code, 'nombre', a.name,
                    'origen', case when k.source in ('ai_accepted', 'aprendido_diez') and v_apr->>'cuenta' = a.code then v_apr->>'origen'
                                   when k.source = 'manual' then 'elegida en su ficha' else 'de su ficha' end)
             from public.company_account_link k join public.company_account a on a.id = k.company_account_id
            where k.company_id = v_company and k.entity = 'supplier' and k.entity_id = s.id::text and k.role = 'gasto' limit 1),
          case when v_apr->>'cuenta' is not null then jsonb_build_object('cuenta', v_apr->>'cuenta', 'nombre', v_apr->>'nombre', 'origen', v_apr->>'origen') end),
        'facturacion', (select jsonb_build_object('nombre', c.name, 'email', c.email) from public.supplier_contact c
                         where c.supplier_id = s.id and c.account_id = s.account_id and c.role = 'billing' and c.email is not null order by c.created_at limit 1))
      from public.supplier s where s.id = v_i.supplier_id and s.account_id = v_i.account_id),
    'propuesto', case when v_i.supplier_id is null then jsonb_build_object('nombre', v_i.reading->'factura'->'proveedor'->>'nombre', 'nif', v_i.reading->'factura'->'proveedor'->>'nif') end,
    'llegada', (select jsonb_build_object('canal', d.channel, 'archivo', d.file_name, 'ruta', d.file_path, 'tipo', d.mime_type, 'de', d.email_from, 'a', d.email_to, 'cuando', d.created_at)
                  from public.document_inbox d where d.id = v_i.inbox_id and d.account_id = v_i.account_id),
    'papel', v_i.raw_document_url,
    'recepcion', (select jsonb_build_object('fecha', gr.receipt_date, 'local', l.name)
                    from public.supplier_invoice_receipt r join public.goods_receipt gr on gr.id = r.goods_receipt_id
                    left join public.locations l on l.id = gr.location_id
                   where r.supplier_invoice_id = v_i.id order by gr.receipt_date desc limit 1),
    'asiento', (select jsonb_build_object('id', e.id, 'estado', e.status, 'numero', e.number)
                  from public.journal_entry e
                 where e.account_id = v_i.account_id and e.source_type = 'supplier_invoice' and e.source_id = v_i.id and e.status in ('propuesto', 'borrador', 'validado')
                 order by (e.status = 'validado') desc, e.created_at desc limit 1));
end $function$;

CREATE OR REPLACE FUNCTION public.supplier_invoice_repetida(p_account uuid, p_supplier uuid, p_nif text, p_numero text, p_fecha date, p_total numeric, p_excluir uuid DEFAULT NULL::uuid)
 RETURNS TABLE(nivel text, invoice_id uuid, invoice_number text, invoice_date date, grand_total numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_clave text := public.conta_clave_numero(p_numero);
  v_nif text := public._conta_nif_clave(p_nif);
begin
  if not (public.belongs_to_account(p_account) or coalesce(auth.role(), '') = 'service_role') then
    raise exception 'Esa cuenta no es tuya.' using errcode = '42501';
  end if;
  return query
  with vivas as (
    select i.* from public.supplier_invoice i
      left join public.supplier s on s.id = i.supplier_id and s.account_id = i.account_id
     where i.account_id = p_account and i.status <> 'anulada' and i.not_duplicate_confirmed_at is null
       and (p_excluir is null or i.id <> p_excluir)
       and ((p_supplier is not null and i.supplier_id = p_supplier)
            or (v_nif is not null and public._conta_nif_clave(s.tax_id) = v_nif)
            -- S01o·2: también las que entraron sin proveedor, por el NIF que se leyó en ellas.
            or (v_nif is not null and i.supplier_id is null and public._conta_nif_clave(i.reading->'factura'->'proveedor'->>'nif') = v_nif))
  ), repetida as (
    select v.* from vivas v
     where v_clave is not null and public.conta_clave_numero(v.invoice_number) = v_clave
       -- MON1 · La que ya está en euros se busca también por lo que ponía su papel en su moneda.
       and p_total is not null and round(p_total * 100) in (round(v.grand_total * 100), round((select m.original_total from public.conta_recibida_moneda m where m.invoice_id = v.id) * 100))
     order by v.created_at limit 1
  )
  (select 'repetida'::text, r.id, r.invoice_number, r.invoice_date, r.grand_total from repetida r)
  union all
  -- Con el mismo número y total habría salido arriba: aquí el número es otro,
  -- o no lo trae ninguna. Un total 0 no dice nada de la factura.
  (select 'posible'::text, v.id, v.invoice_number, v.invoice_date, v.grand_total from vivas v
    where p_fecha is not null and p_total is not null and round(p_total * 100) <> 0
      and v.invoice_date = p_fecha and round(p_total * 100) in (round(v.grand_total * 100), round((select m.original_total from public.conta_recibida_moneda m where m.invoice_id = v.id) * 100))
      and not exists (select 1 from repetida)
    order by v.created_at limit 1);
end $function$;

-- Los libros de un autónomo no tienen asiento que validar: aquí se para la que no tiene sus euros, venga por donde venga.
CREATE OR REPLACE FUNCTION public._conta_estimacion_llegada_poner()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_m text;
begin
  if new.documento = 'recibida' then
    v_m := public._conta_otra_moneda(new.documento_id);   -- MON1
    if v_m is not null then
      raise exception 'La factura % no entra en los libros. %', coalesce((select v.invoice_number from public.supplier_invoice v where v.id = new.documento_id), 'sin número'), v_m using errcode = '23514';
    end if;
    insert into public.conta_estimacion_llegada (documento_id, account_id, company_id, llegada_en, medida)
    values (new.documento_id, new.account_id, new.company_id, now(), 'al_guardar')
    on conflict (documento_id) do nothing;
  end if;
  return null;
end $function$;

notify pgrst, 'reload schema';
