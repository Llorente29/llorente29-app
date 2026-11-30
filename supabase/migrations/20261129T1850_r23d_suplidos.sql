-- supabase/migrations/20261129T1850_r23d_suplidos.sql
--
-- R23d · Los SUPLIDOS en las facturas que emite Sumied por QBO (respuesta 4 al R23, Julio 29/11). Un suplido es lo que
-- QBO paga en nombre del cliente (notaría, registro…): va sin IVA y fuera de la base (art. 78.Tres.3 de la Ley del IVA),
-- en su línea «Suplidos», como en la revisión (R22e). El total sigue siendo lo cobrado, al céntimo. Así lo asentaba QBO en
-- su contabilidad de 2025: 430 del cliente al debe por el total; 705 al haber por la base; 477 al haber por el IVA; y el
-- suplido al haber de la 521000NN «Suplidos <cliente o trámite>», la cuenta en la que QBO carga lo que paga por él.
--   1. customer_invoice_suplido (NUEVA): los suplidos de una factura de venta, cada uno con qué es, cuánto y su 521.
--      customer_invoice.suplidos (NUEVA, admite nulos): lo que suman (null: ninguno). Total = base + IVA − retención +
--      suplidos.
--   2. _conta_qbo_cuentas_521 y conta_qbo_cuentas_suplido (NUEVAS): las 521 de un cliente (las que llevan su nombre,
--      nunca la genérica 52100000) con su saldo, para elegir en pantalla cuando no se sabe sola.
--   3. _conta_qbo_cuenta_suplido (NUEVA): la 521 de un suplido. La elegida en pantalla; si no, la única del cliente; si
--      tiene varias, la que tiene el saldo deudor igual al suplido; si no se sabe, para y pide que se elija; si no tiene
--      ninguna, abre la siguiente libre de la 5210 con «Suplidos <nombre del cliente>».
--   4. conta_venta_emitir (CAMBIA, misma firma): suma los suplidos al total y a la 430, y pone cada uno al haber de su
--      521, sin libro de IVA. Sin suplidos, igual que antes. Una rectificativa aún no los lleva.
--   5. conta_qbo_emitir (CAMBIA, misma firma): cada factura puede llevar sus suplidos ({frase, cent, cuenta_id}); base +
--      IVA + suplidos = lo cobrado, al céntimo, o no se emite. Y lo que encontró la revisión (respuesta 6 al R23):
--        · punto 1: la segunda comprobación del total (después de la cuota exacta) cuenta solo las líneas mandadas y
--          retiradas de ese cliente y serie, como la primera; antes sumaba también las deshechas (en noviembre de QBO, 825
--          filas detrás de 275 de los 276 cobros) y no cuadraba casi ninguna factura;
--        · punto 10: la nota dice el mes del servicio en palabras («Servicios de octubre de 2026»), no «2026-11»;
--        · punto 2: en seco (conta.qbo_en_seco = 'si', solo desde conta_qbo_comprobar) hace todas las comprobaciones
--          sin pedir el mes retirado de Cegid y vuelve antes de escribir nada.
--   6. conta_qbo_comprobar (NUEVA): el lote entero en seco, antes de retirar de Cegid y antes de «Emitir solo esta para
--      probar» (puntos 2 y 4): cada factura por su lado (qué falla y de qué cliente) y después el lote contra el visto
--      bueno de QBO. No escribe nada.
-- No cambia ninguna fila al aplicarse. Nada en el camino del pedido.
--
-- cambia: public.conta_venta_emitir · prueba: supabase/staging/sql/20261129_r23d_suplidos_prueba.sql
-- cambia: public.conta_qbo_emitir · prueba: supabase/staging/sql/20261129_r23d_suplidos_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20261129T1850_r23d_suplidos.down.sql

-- 1 · Los suplidos de una factura -----------------------------------------------------------------------------------------------
create table if not exists public.customer_invoice_suplido (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  invoice_id uuid not null references public.customer_invoice(id) on delete cascade,
  position int not null,
  concept text not null check (length(btrim(concept)) > 0),
  amount numeric(14,2) not null check (amount > 0),
  company_account_id uuid not null references public.company_account(id),
  created_at timestamptz not null default now(),
  unique (invoice_id, position)
);
comment on table public.customer_invoice_suplido is
  'R23d · Los suplidos de una factura de venta: sin IVA y fuera de la base; cada uno al haber de su 521 en el asiento. Los escribe conta_qbo_emitir.';
create index if not exists customer_invoice_suplido_factura on public.customer_invoice_suplido (invoice_id);
alter table public.customer_invoice_suplido enable row level security;
drop policy if exists customer_invoice_suplido_leer on public.customer_invoice_suplido;
create policy customer_invoice_suplido_leer on public.customer_invoice_suplido for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.customer_invoice_suplido from anon;
grant select on public.customer_invoice_suplido to authenticated;
grant all on public.customer_invoice_suplido to service_role;

alter table public.customer_invoice add column if not exists suplidos numeric(14,2);
comment on column public.customer_invoice.suplidos is 'R23d · Lo que suman sus suplidos (sin IVA, fuera de la base), o null. Total = base + IVA − retención + suplidos.';

-- 2 · Las 521 de un cliente, con su saldo --------------------------------------------------------------------------------------
-- Las que llevan su nombre (como las abría QBO: «Suplidos <cliente>», «CONSTITUCION DE SOCIEDADES <cliente>»), activas;
-- nunca la genérica 52100000. El saldo, de los asientos validados (deudor: positivo).
create or replace function public._conta_qbo_cuentas_521(p_company uuid, p_party uuid)
returns table (id uuid, code text, name text, saldo_cent bigint) language sql stable security definer set search_path = public as $$
  select a.id, a.code, a.name,
         coalesce((select round(sum(l.debit - l.credit) * 100)::bigint from public.journal_line l join public.journal_entry e on e.id = l.entry_id
                    where l.company_account_id = a.id and e.status = 'validado'), 0)
    from public.company_account a, public.party p
   where p.id = p_party and a.company_id = p_company and a.code like '521%' and a.code <> '52100000' and a.status = 'activa'
     and public.compras_nombre_norm(p.name) is not null
     and ' ' || coalesce(public.compras_nombre_norm(a.name), '') || ' ' like '% ' || public.compras_nombre_norm(p.name) || ' %'
   order by a.code $$;
revoke all on function public._conta_qbo_cuentas_521(uuid, uuid) from public, anon, authenticated;

-- Para la pantalla: las 521 de cada cliente (por su código de QBO) con su saldo, y la siguiente libre de la 5210.
create or replace function public.conta_qbo_cuentas_suplido(p_company uuid, p_clientes int[])
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  return jsonb_build_object(
    'siguiente', public.company_account_siguiente(p_company, '521', coalesce((select length(code) from public.company_account where company_id = p_company limit 1), 8)),
    'clientes', coalesce((select jsonb_agg(jsonb_build_object('cliente', c.codigo_cliente, 'nombre', p.name,
        'cuentas', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'code', x.code, 'name', x.name, 'saldo_cent', x.saldo_cent) order by x.code)
                               from public._conta_qbo_cuentas_521(p_company, p.id) x), '[]'::jsonb)) order by c.codigo_cliente)
      from public.conta_cobro_cliente c join public.party p on p.id = c.party_id and p.account_id = v_cuenta
     where c.company_id = p_company and c.codigo_cliente = any (p_clientes)), '[]'::jsonb));
end $$;
revoke all on function public.conta_qbo_cuentas_suplido(uuid, int[]) from public, anon;
grant execute on function public.conta_qbo_cuentas_suplido(uuid, int[]) to authenticated;

-- 3 · La 521 de un suplido -------------------------------------------------------------------------------------------------------
-- p_crear = false: solo comprueba (devuelve null si hará falta abrir una nueva). Nunca la genérica sin que nadie la elija.
create or replace function public._conta_qbo_cuenta_suplido(p_company uuid, p_party uuid, p_cent bigint, p_elegida uuid, p_crear boolean, p_quien text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_n int; v_cuadran int; v_nombre text; v_lista text; v_r jsonb;
begin
  select name into v_nombre from public.party where id = p_party;
  if p_elegida is not null then
    select id into v_id from public.company_account where id = p_elegida and company_id = p_company and code like '521%' and status = 'activa';
    if v_id is null then raise exception 'La cuenta elegida para el suplido de % no es una 521 activa de esta empresa.', v_nombre using errcode = '23514'; end if;
    return v_id;
  end if;
  select count(*), count(*) filter (where saldo_cent = p_cent) into v_n, v_cuadran from public._conta_qbo_cuentas_521(p_company, p_party);
  if v_n = 1 then select id into v_id from public._conta_qbo_cuentas_521(p_company, p_party); return v_id; end if;
  if v_n > 1 then
    if v_cuadran = 1 then select id into v_id from public._conta_qbo_cuentas_521(p_company, p_party) where saldo_cent = p_cent; return v_id; end if;
    select string_agg(code || ' (' || public._conta_qbo_eur(saldo_cent) || ' €)', ', ' order by code) into v_lista from public._conta_qbo_cuentas_521(p_company, p_party);
    raise exception 'El suplido de % € de % puede ir a % : elige la cuenta en pantalla.', public._conta_qbo_eur(p_cent), v_nombre, v_lista using errcode = '23514';
  end if;
  if not p_crear then return null; end if;
  v_r := public.company_account_add(p_company, '521', 'Suplidos ' || btrim(v_nombre), null, null, null, p_quien, 'manual');
  return (v_r->>'id')::uuid;
end $$;
revoke all on function public._conta_qbo_cuenta_suplido(uuid, uuid, bigint, uuid, boolean, text) from public, anon, authenticated;

-- 4 · Emitir una factura de venta, con sus suplidos ---------------------------------------------------------------------------
select public._respaldar_funcion('public.conta_venta_emitir(uuid,text)', '20261129T1850_r23d_suplidos');
CREATE OR REPLACE FUNCTION public.conta_venta_emitir(p_id uuid, p_quien_nombre text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_f public.customer_invoice; v_orig public.customer_invoice; v_c jsonb; v_anio int; v_num int; v_texto text; v_serie text; v_digitos int := 4;
  v_empieza int; v_por_anio boolean; v_cta430 text; v_r jsonb; v_lineas jsonb := '[]'::jsonb; v_x jsonb; v_cta text; v_cta477 text; v_cta473 text; v_entry uuid; v_val jsonb;
  v_nombre text; v_signo numeric; v_prev text; v_hash text; v_emisor text; v_quien text := coalesce(p_quien_nombre, public.conta_nombre_actor());
  v_tipo_libro text; v_nif text; v_esta jsonb; v_cierre boolean; v_formato text;
  v_falta text; v_trato text;
  v_sup numeric := 0; v_s record;
begin
  select * into v_f from public.customer_invoice where id = p_id for update;
  if v_f.id is null or not public.belongs_to_account(v_f.account_id) then raise exception 'Esa factura no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_f.account_id) then
    raise exception 'Solo un administrador o un encargado de la cuenta emite facturas.' using errcode = '42501';
  end if;
  if v_f.status <> 'borrador' then raise exception 'La factura % ya está emitida.', v_f.number_text using errcode = '23514'; end if;
  -- V01 entrega 2: una factura resumen de un cierre no lleva cliente; se emite
  -- al validar su cierre, y aquí solo llega su rectificativa.
  v_cierre := v_f.origin = 'cierre_dia';
  if v_cierre and v_f.doc_type <> 'rectificativa' then
    raise exception 'Una factura resumen se emite al validar su cierre, en Ventas › Cierres del día.' using errcode = '23514';
  end if;
  v_nombre := v_f.customer->>'nombre';
  v_nif := v_f.customer->>'nif';
  if not v_cierre then
    if v_f.party_id is null then raise exception 'Falta el cliente: elige uno de Contactos o dalo de alta.' using errcode = '23514'; end if;
    if coalesce(btrim(v_nif), '') = '' then
      raise exception 'Falta el NIF de %: una factura lo lleva. Ponlo en su ficha de Contactos.', coalesce(v_nombre, 'el cliente') using errcode = '23514';
    end if;
  end if;

  if v_f.doc_type = 'rectificativa' then
    select * into v_orig from public.customer_invoice where id = v_f.corrects_id;
    if v_orig.status <> 'emitida' then raise exception 'La factura que se corrige (%) no está emitida o ya está anulada.', v_orig.number_text using errcode = '23514'; end if;
    if coalesce(btrim(v_f.correction_reason), '') = '' then raise exception 'Falta el motivo de la corrección: va en la factura.' using errcode = '23514'; end if;
    v_c := public._conta_venta_diferencia(p_id);
    if v_f.correction_kind = 'importes' and (v_c->>'total')::numeric = 0 and (v_c->>'base')::numeric = 0 then
      raise exception 'Las líneas son iguales que las de %: no hay nada que corregir.', v_orig.number_text using errcode = '23514';
    end if;
  else
    if not exists (select 1 from public.customer_invoice_line where invoice_id = p_id) then raise exception 'La factura no tiene líneas.' using errcode = '23514'; end if;
    v_c := public._conta_venta_cifras(p_id);
    if (v_c->>'total')::numeric <= 0 then raise exception 'El total de la factura es %: una factura va en positivo (para restar, «Corregir» la que toca).', v_c->>'total' using errcode = '23514'; end if;
  end if;
  -- R23d · Los suplidos de la factura (customer_invoice_suplido): sin IVA y fuera de la base; suman al total y a la 430, y
  -- cada uno va al haber de su 521. No pasan por el libro de IVA. Una rectificativa aún no los lleva.
  select coalesce(sum(amount), 0) into v_sup from public.customer_invoice_suplido where invoice_id = p_id;
  if v_sup <> 0 then
    if v_f.doc_type = 'rectificativa' then raise exception 'Una rectificativa aún no lleva suplidos.' using errcode = '23514'; end if;
    v_c := jsonb_set(v_c, '{total}', to_jsonb((v_c->>'total')::numeric + v_sup));
  end if;

  -- V03 E2 · Una línea sin IVA necesita su porqué, con Verifactu encendido o
  -- no: la ley pide en la factura la causa de la exención o de la no sujeción
  -- (RD 1619/2012, art. 6.1.j), y el libro y el 303 la necesitan. La regla y
  -- sus frases son las de la comprobación de Verifactu (tablero 27). Antes del
  -- número: si falta, la factura sigue en borrador y no gasta ninguno. La
  -- rectificativa hereda el porqué de la que corrige.
  if v_f.doc_type = 'rectificativa' and not exists (select 1 from public.verifactu_operacion where invoice_id = p_id) then
    insert into public.verifactu_operacion (invoice_id, account_id, company_id, calificacion, exenta, clave_regimen, updated_by_name)
    select p_id, o.account_id, o.company_id, o.calificacion, o.exenta, o.clave_regimen, v_quien
      from public.verifactu_operacion o where o.invoice_id = v_f.corrects_id and o.account_id = v_f.account_id;
  end if;
  select x->>'frase' into v_falta from jsonb_array_elements(public._verifactu_desglose(p_id)->'faltas') x
   where x->>'campo' = 'tipo_venta' limit 1;
  if v_falta is not null then
    raise exception '%', v_falta using errcode = '23514', hint = 'tipo_venta';
  end if;

  -- El número: su serie (la de la empresa en Numeración, si la tiene: sus
  -- cifras, por dónde empieza y si vuelve a 1 cada año; si no, 4 cifras, desde
  -- el 1 y por año) y el año de la fecha.
  v_serie := v_f.series_code;
  select digits, starts_at, reset_yearly, formato into v_digitos, v_empieza, v_por_anio, v_formato
    from public.invoice_series where company_id = v_f.company_id and code = v_serie and is_active;
  v_digitos := coalesce(v_digitos, 4); v_empieza := coalesce(v_empieza, 1); v_por_anio := coalesce(v_por_anio, true);
  v_anio := extract(year from v_f.issue_date)::int;
  insert into public.customer_invoice_counter (company_id, account_id, series_code, fiscal_year, last_number)
  values (v_f.company_id, v_f.account_id, v_serie, case when v_por_anio then v_anio else 0 end, v_empieza)
  on conflict (company_id, series_code, fiscal_year) do update set last_number = public.customer_invoice_counter.last_number + 1
  returning last_number into v_num;
  v_texto := v_serie || '-' || case when v_por_anio then v_anio || '/' else '' end || lpad(v_num::text, v_digitos, '0');
  -- G05 (1007): la serie con su formato, el de la gestoría («{año}/{serie}/{número}» en QBO: 2026/1/141).
  if v_formato is not null then v_texto := public._conta_numero_con_formato(v_formato, v_anio, v_serie, v_num); end if;

  -- La 430 del cliente: la suya, o una nueva de la 4300 con su nombre. La de
  -- una factura resumen, la del canal: la que cobra en el asiento de su cierre.
  if v_cierre then
    select a.code into v_cta430 from public.journal_line l join public.company_account a on a.id = l.company_account_id
     where l.entry_id = v_orig.entry_id and a.code like '43%' and l.debit > 0 order by l.debit desc, l.position limit 1;
    if v_cta430 is null then raise exception 'No encuentro la 430 del canal en el asiento de la %.', v_orig.number_text using errcode = '23514'; end if;
  end if;
  if v_cta430 is null then
  select a.code into v_cta430 from public.company_account_link k join public.company_account a on a.id = k.company_account_id
   where k.company_id = v_f.company_id and k.entity = 'customer' and k.entity_id = v_f.party_id::text and k.role = 'principal' limit 1;
  if v_cta430 is null then
    v_r := public.company_account_add(v_f.company_id, '4300', 'Clientes · ' || coalesce(v_nombre, 'cliente'), null, 'customer', v_f.party_id::text, v_quien, 'manual');
    v_cta430 := v_r->>'code';
  end if;
  end if;

  -- El asiento: 430 por el total; 70x por cuenta; 477 por tipo (con su libro);
  -- el recargo a la misma 477, sin libro; la retención a la 473. Una
  -- rectificativa en negativo pone cada importe en el otro lado.
  v_signo := case when (v_c->>'total')::numeric < 0 then -1 else 1 end;
  if (v_c->>'total')::numeric <> 0 then
    v_lineas := v_lineas || jsonb_build_array(jsonb_build_object('cuenta', v_cta430, 'tercero_id', v_f.party_id, 'documento', v_texto, 'concepto', 'Factura ' || v_texto,
      'debe', case when v_signo > 0 then (v_c->>'total')::numeric else 0 end, 'haber', case when v_signo < 0 then -(v_c->>'total')::numeric else 0 end));
  end if;
  -- V03 E2: la 70x por cuenta Y, dentro de ella, la parte sin IVA aparte: esa
  -- parte es la base de su tipo exento y lleva en su apunte el tipo, la base y
  -- el libro (no hay 477 a cero). Por cuenta suma lo mismo que v_c->'cuentas'
  -- (las mismas líneas: las suyas y, en una rectificativa, menos las de la que
  -- corrige; «datos» no cambia importes y «anular» deja las nuevas a cero).
  for v_x in
    with d as (
      select l.revenue_account_id as c, case when t.treatment = 'exempt' then l.tax_rate_id end as k, l.amount as b
        from public.customer_invoice_line l join public.tax_rate t on t.id = l.tax_rate_id
       where l.invoice_id = p_id and coalesce(v_f.correction_kind, '') not in ('anular', 'datos')
      union all
      select l.revenue_account_id, case when t.treatment = 'exempt' then l.tax_rate_id end, -l.amount
        from public.customer_invoice_line l join public.tax_rate t on t.id = l.tax_rate_id
       where v_f.doc_type = 'rectificativa' and coalesce(v_f.correction_kind, '') <> 'datos' and l.invoice_id = v_f.corrects_id)
    select jsonb_build_object('cuenta_id', c, 'tipo_id', k, 'base', sum(b)) from d group by c, k having sum(b) <> 0 order by c, k nulls first
  loop
    select code into v_cta from public.company_account where id = (v_x->>'cuenta_id')::uuid;
    v_lineas := v_lineas || jsonb_build_array(jsonb_build_object('cuenta', v_cta, 'tercero_id', v_f.party_id, 'documento', v_texto, 'concepto', 'Factura ' || v_texto,
      'haber', greatest((v_x->>'base')::numeric, 0), 'debe', greatest(-(v_x->>'base')::numeric, 0))
      || case when v_x->>'tipo_id' is not null
              then jsonb_build_object('iva', jsonb_build_object('tipo_id', v_x->>'tipo_id', 'base', abs((v_x->>'base')::numeric), 'libro', 'issued', 'facturas', 1))
              else '{}'::jsonb end);
  end loop;
  -- R23d · Cada suplido, al haber de su 521.
  for v_s in select s.concept, s.amount, a.code from public.customer_invoice_suplido s join public.company_account a on a.id = s.company_account_id
              where s.invoice_id = p_id order by s.position loop
    v_lineas := v_lineas || jsonb_build_array(jsonb_build_object('cuenta', v_s.code, 'tercero_id', v_f.party_id, 'documento', v_texto,
      'concepto', 'Suplidos factura ' || v_texto || ' · ' || v_s.concept, 'haber', v_s.amount, 'debe', 0));
  end loop;
  for v_x in select * from jsonb_array_elements(v_c->'tipos') loop
    -- V03 E2: el tipo exento no lleva 477 (va en su 70x, arriba).
    select treatment into v_trato from public.tax_rate where id = (v_x->>'tipo_id')::uuid;
    continue when v_trato = 'exempt';
    select a.code into v_cta477 from public.company_account_link k join public.company_account a on a.id = k.company_account_id
     where k.company_id = v_f.company_id and k.entity = 'tax_rate' and k.entity_id = v_x->>'tipo_id' and k.role = 'repercutido' limit 1;
    if v_cta477 is null then
      select code into v_cta477 from public.company_account where company_id = v_f.company_id and code like '477%' and code <> '47700000'
         and (name ilike '%' || to_char((v_x->>'pct')::numeric, 'FM990') || ' %%' or name ilike '%' || to_char((v_x->>'pct')::numeric, 'FM990') || '%') order by code limit 1;
    end if;
    if v_cta477 is null then raise exception 'Falta en tu plan la 477 del IVA repercutido al % %%.', to_char((v_x->>'pct')::numeric, 'FM990D##') using errcode = '23514'; end if;
    v_lineas := v_lineas || jsonb_build_array(jsonb_build_object('cuenta', v_cta477, 'tercero_id', v_f.party_id, 'documento', v_texto, 'concepto', 'IVA factura ' || v_texto,
      'haber', greatest((v_x->>'iva')::numeric, 0), 'debe', greatest(-(v_x->>'iva')::numeric, 0),
      'iva', jsonb_build_object('tipo_id', v_x->>'tipo_id', 'base', abs((v_x->>'base')::numeric), 'libro', 'issued', 'facturas', 1)));
    if (v_x->>'rec')::numeric <> 0 then
      v_lineas := v_lineas || jsonb_build_array(jsonb_build_object('cuenta', v_cta477, 'tercero_id', v_f.party_id, 'documento', v_texto, 'concepto', 'Recargo de equivalencia factura ' || v_texto,
        'haber', greatest((v_x->>'rec')::numeric, 0), 'debe', greatest(-(v_x->>'rec')::numeric, 0)));
    end if;
  end loop;
  if (v_c->>'retencion')::numeric <> 0 then
    -- La retención que te hace el cliente es un pago a cuenta TUYO: 473. El
    -- enlace «retención → cuenta» de la empresa es el de las compras (4751, la
    -- que tú ingresas por otros), y aquí no vale.
    select code into v_cta473 from public.company_account where company_id = v_f.company_id and coalesce(template_code, code) like '473%' order by code limit 1;
    if v_cta473 is null then
      v_r := public.company_account_add(v_f.company_id, '4730', 'Retenciones que te hacen tus clientes', null, null, null, v_quien, 'manual');
      v_cta473 := v_r->>'code';
    end if;
    v_lineas := v_lineas || jsonb_build_array(jsonb_build_object('cuenta', v_cta473, 'tercero_id', v_f.party_id, 'documento', v_texto, 'concepto', 'Retención factura ' || v_texto,
      'debe', greatest((v_c->>'retencion')::numeric, 0), 'haber', greatest(-(v_c->>'retencion')::numeric, 0)));
  end if;

  -- Cada apunte, con el local de la factura o «común» (la analítica por local lo pide al validar).
  select coalesce(jsonb_agg(x || case when v_f.location_id is not null then jsonb_build_object('local_id', v_f.location_id) else jsonb_build_object('comun', true) end order by i), '[]'::jsonb)
    into v_lineas from jsonb_array_elements(v_lineas) with ordinality as t(x, i);
  if jsonb_array_length(v_lineas) > 0 then
    v_r := public._journal_entry_proponer(v_f.company_id,
      jsonb_build_object('series', 1, 'fecha', v_f.issue_date, 'source_type', 'customer_invoice', 'source_id', p_id,
        'concepto', 'Factura ' || v_texto || ' · ' || coalesce(v_nombre, ''), 'party_id', v_f.party_id, 'documento', v_texto, 'fecha_documento', v_f.issue_date,
        'confianza', 'seguro', 'porque', 'Factura de venta emitida en Sumied.'),
      v_lineas, null, v_quien, auth.uid());
    v_entry := (v_r->>'id')::uuid;
    v_val := public.journal_entry_validar(v_entry, v_quien);
    -- Lo que el libro no sabe de una factura de venta: el tipo, la que corrige,
    -- el recargo y la retención (la primera anotación lleva la retención entera).
    -- La rectificativa de una resumen (simplificadas) es R5.
    v_tipo_libro := case when v_f.doc_type = 'rectificativa' then case when v_cierre then 'R5' else 'R4' end else 'F1' end;
    update public.vat_book_entry v set invoice_type = v_tipo_libro,
           corrects_ref = case when v_f.doc_type = 'rectificativa' then v_orig.number_text end,
           counterpart_name = coalesce(v_nombre, v.counterpart_name),
           surcharge_amount = (select nullif((t->>'rec')::numeric, 0) from jsonb_array_elements(v_c->'tipos') t
                                where t->>'tipo_id' = (select jl.tax_rate_id::text from public.journal_line jl where jl.id = v.line_id)),
           updated_at = now()
     where v.entry_id = v_entry;
    if (v_c->>'retencion')::numeric <> 0 then
      update public.vat_book_entry set withholding_rate = (v_c->>'retencion_pct')::numeric, withholding_amount = (v_c->>'retencion')::numeric
       where id = (select id from public.vat_book_entry where entry_id = v_entry order by created_at, id limit 1);
    end if;
  end if;

  -- La huella encadenada con la emitida anterior de la empresa (para Verifactu).
  select hash into v_prev from public.customer_invoice where company_id = v_f.company_id and status <> 'borrador' and hash is not null order by issued_at desc, id desc limit 1;
  select tax_id into v_emisor from public.company where id = v_f.company_id;
  v_hash := encode(sha256(convert_to(concat_ws('|', v_emisor, v_texto, v_f.issue_date::text, (v_c->>'total')::numeric::text, coalesce(v_prev, '')), 'UTF8')), 'hex');

  update public.customer_invoice set status = 'emitida', fiscal_year = v_anio, number = v_num, number_text = v_texto,
         base = (v_c->>'base')::numeric, tax = (v_c->>'iva')::numeric, surcharge_amount = (v_c->>'recargo')::numeric,
         withholding_amount = (v_c->>'retencion')::numeric, total = (v_c->>'total')::numeric, suplidos = nullif(v_sup, 0),
         due_date = coalesce(v_f.due_date, v_f.issue_date), entry_id = v_entry, prev_hash = v_prev, hash = v_hash,
         issued_at = now(), issued_by_name = v_quien
   where id = p_id;

  perform public._conta_venta_evento(p_id, 'emitida',
    'Emitida con el nº ' || v_texto || coalesce(' y su asiento nº ' || (v_val->>'numero'), ' (sin asiento: no cambia importes)') || '.',
    jsonb_build_object('asiento', v_entry, 'numero_asiento', v_val->'numero'), v_quien);
  if v_f.doc_type = 'rectificativa' then
    perform public._conta_venta_evento(v_f.corrects_id, 'corregida',
      'Corregida con la ' || v_texto || ' (' || case v_f.correction_kind when 'anular' then 'anulada entera' when 'datos' then 'datos del cliente' else 'importes o líneas' end || '): ' || v_f.correction_reason || '.',
      jsonb_build_object('rectificativa', p_id), v_quien);
    if v_f.correction_kind = 'anular' then
      update public.customer_invoice set status = 'anulada' where id = v_f.corrects_id;
    end if;
  end if;

  select jsonb_build_object('id', p_id, 'numero', v_texto, 'total', (v_c->>'total')::numeric, 'asiento', v_entry, 'numero_asiento', v_val->'numero') into v_esta;
  return v_esta;
end $function$;

-- 5 · Emitir las facturas de QBO, con sus suplidos ----------------------------------------------------------------------------
select public._respaldar_funcion('public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)', '20261129T1850_r23d_suplidos');
create or replace function public.conta_qbo_emitir(p_company uuid, p_mes text, p_serie text, p_facturas jsonb, p_fuera jsonb default '[]'::jsonb,
                                                   p_prueba boolean default false, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_cuenta uuid; v_quien text := coalesce(p_quien_nombre, public.conta_nombre_actor()); v_m public.conta_factura_sumied_mes;
  v_vb public.conta_factura_visto_bueno; v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_anio int;
  v_aj jsonb; v_705 uuid; v_tipo uuid; v_x jsonb; v_l jsonb; v_cli int; v_party uuid; v_fis record; v_cobros text[]; v_lin jsonb; v_fact jsonb;
  v_suma bigint; v_base bigint; v_iva bigint; v_n_ya int; v_cent_ya bigint; v_n_fuera int; v_cent_fuera bigint; v_n int; v_cent bigint;
  v_g jsonb; v_id uuid; v_total numeric; v_e jsonb; v_numero text; v_hechas jsonb := '[]'::jsonb; v_cegid int; v_sumied int; v_k jsonb;
  v_sup bigint; v_s jsonb; v_r jsonb; v_cta521 uuid; v_pos int;
  v_seco boolean := coalesce(current_setting('conta.qbo_en_seco', true), '') = 'si'; v_mes_serv date; v_nota text;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_cuenta) then
    raise exception 'Solo un administrador o un encargado de la cuenta emite facturas.' using errcode = '42501';
  end if;
  if p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes va como AAAA-MM.' using errcode = '22023'; end if;
  if jsonb_typeof(p_facturas) <> 'array' or jsonb_array_length(p_facturas) = 0 then raise exception 'No hay ninguna factura que emitir.' using errcode = '22023'; end if;
  if p_prueba and jsonb_array_length(p_facturas) <> 1 then raise exception 'La prueba es con una sola factura.' using errcode = '22023'; end if;
  if not exists (select 1 from public.conta_gestoria_ajustes where company_id = p_company and factura_sumied_desde is not null) then
    raise exception 'Esta empresa no factura con Sumied: enciende «Facturar con Sumied» en Ajustes › Ejercicio.' using errcode = '23514';
  end if;
  -- El mes, retirado de Cegid y comprobado.
  select * into v_m from public.conta_factura_sumied_mes where company_id = p_company and mes = p_mes for update;
  -- En seco (antes de retirar de Cegid), lo de Cegid aún no está retirado: se comprueba todo lo demás.
  if v_seco then null;
  elsif v_m.retirada_at is null then raise exception 'Antes de emitir, se retira de Cegid lo mandado de %: «Retirar de Cegid y emitir».', p_mes using errcode = '23514'; end if;
  if not v_seco and coalesce(v_m.quedan_en_cegid, 1) <> 0 then
    raise exception 'En Cegid siguen % líneas de % sin retirar: no se emite hasta que no quede ninguna.', coalesce(v_m.quedan_en_cegid, 0), p_mes using errcode = '23514';
  end if;
  -- El visto bueno de QBO de esa serie y mes.
  select * into v_vb from public.conta_factura_visto_bueno where company_id = p_company and mes = (p_mes || '-01')::date and serie = p_serie and sustituido_at is null;
  if v_vb.id is null then raise exception 'Falta el visto bueno de QBO de la serie % de %.', p_serie, p_mes using errcode = '23514'; end if;
  -- La numeración: la serie de QBO y Cegid sin ir por delante.
  v_anio := extract(year from v_hoy)::int;
  if not exists (select 1 from public.invoice_series where company_id = p_company and code = p_serie and is_active and formato = '{año}/{serie}/{número}') then
    raise exception 'La serie % no tiene la numeración de QBO: vuelve a encender «Facturar con Sumied».', p_serie using errcode = '23514';
  end if;
  v_cegid := public._conta_cegid_ultimo(p_company, v_anio, p_serie);
  select last_number into v_sumied from public.customer_invoice_counter where company_id = p_company and series_code = p_serie and fiscal_year = v_anio;
  if v_cegid is not null and v_cegid > coalesce(v_sumied, 0) then
    raise exception 'En Cegid la serie % va por la %/%/% y Sumied esperaba seguir en la %/%/%: no se emite nada hasta aclararlo.',
      p_serie, v_anio, p_serie, v_cegid, v_anio, p_serie, coalesce(v_sumied, 0) + 1 using errcode = '23514';
  end if;

  -- Cada factura, comprobada antes de escribir nada.
  v_n := 0; v_cent := 0;
  for v_x in select * from jsonb_array_elements(p_facturas) loop
    v_cli := (v_x->>'cliente')::int;
    if exists (select 1 from public.conta_factura_sumied_emitida where company_id = p_company and mes = p_mes and serie = p_serie and cliente = v_cli) then
      raise exception 'El cliente % ya tiene su factura de la serie % de %.', v_cli, p_serie, p_mes using errcode = '23505';
    end if;
    select array_agg(value) into v_cobros from jsonb_array_elements_text(v_x->'cobros');
    if coalesce(array_length(v_cobros, 1), 0) = 0 then raise exception 'La factura del cliente % no tiene cobros.', v_cli using errcode = '22023'; end if;
    -- Sus cobros: líneas retiradas de Cegid de ese mes, cliente y serie, y aún sin factura.
    select count(*), coalesce(sum(round(i.total * 100)), 0) into v_n_ya, v_suma from public.conta_cegid_incidencia i
     where i.company_id = p_company and i.mes = p_mes and i.estado = 'mandada' and (i.retirada_at is not null or v_seco) and i.cliente = v_cli and i.serie = p_serie
       and i.gc_cobro_id = any (v_cobros);
    if v_n_ya <> array_length(v_cobros, 1) then
      raise exception 'Algún cobro de la factura del cliente % no es una línea retirada de Cegid de %, de ese cliente y de la serie %.', v_cli, p_mes, p_serie using errcode = '23514';
    end if;
    if exists (select 1 from public.conta_gc_cobro_factura where company_id = p_company and gc_id = any (v_cobros)) then
      raise exception 'Algún cobro de la factura del cliente % ya tiene factura.', v_cli using errcode = '23505';
    end if;
    -- Sus líneas: base + IVA al 21 %, que dan exactamente lo cobrado.
    v_base := 0; v_iva := 0;
    for v_l in select * from jsonb_array_elements(v_x->'lineas') loop
      if nullif(btrim(v_l->>'concepto'), '') is null then raise exception 'Una línea de la factura del cliente % no tiene concepto.', v_cli using errcode = '22023'; end if;
      if abs((v_l->>'iva_cent')::bigint - round((v_l->>'base_cent')::numeric * 0.21)) > 1 then
        raise exception 'Una línea de la factura del cliente % no lleva el IVA al 21 %%: no se emite.', v_cli using errcode = '23514';
      end if;
      v_base := v_base + (v_l->>'base_cent')::bigint; v_iva := v_iva + (v_l->>'iva_cent')::bigint;
    end loop;
    -- R23d · Sus suplidos: sin IVA y fuera de la base; cada uno con qué es y más de 0 €.
    v_sup := 0;
    for v_s in select * from jsonb_array_elements(coalesce(v_x->'suplidos', '[]'::jsonb)) loop
      if nullif(btrim(v_s->>'frase'), '') is null then raise exception 'Un suplido de la factura del cliente % no dice qué es.', v_cli using errcode = '22023'; end if;
      if coalesce((v_s->>'cent')::bigint, 0) <= 0 then raise exception 'Un suplido de la factura del cliente % es de 0 €.', v_cli using errcode = '22023'; end if;
      v_sup := v_sup + (v_s->>'cent')::bigint;
    end loop;
    if v_base + v_iva + v_sup <> v_suma then
      raise exception 'La factura del cliente % saldría por % € y sus cobros son % €: no se emite.', v_cli, public._conta_qbo_eur(v_base + v_iva + v_sup), public._conta_qbo_eur(v_suma) using errcode = '23514';
    end if;
    -- Su ficha: con NIF y dirección (los datos obligatorios del Reglamento de facturación).
    select p.id into v_party from public.conta_cobro_cliente c join public.party p on p.id = c.party_id and p.account_id = v_cuenta
     where c.company_id = p_company and c.codigo_cliente = v_cli limit 1;
    if v_party is null then raise exception 'El cliente % no tiene ficha en Sumied con ese código: no se emite.', v_cli using errcode = '23514'; end if;
    select p.tax_id, f.fiscal_street, f.fiscal_postal_code, f.fiscal_city into v_fis from public.party p left join public.customer_fiscal f on f.party_id = p.id where p.id = v_party;
    if coalesce(btrim(v_fis.tax_id), '') = '' or coalesce(btrim(v_fis.fiscal_street), '') = '' or coalesce(btrim(v_fis.fiscal_postal_code), '') = '' or coalesce(btrim(v_fis.fiscal_city), '') = '' then
      raise exception 'Al cliente % le falta % en su ficha: no se emite.', v_cli,
        case when coalesce(btrim(v_fis.tax_id), '') = '' then 'el NIF' else 'la dirección' end using errcode = '23514';
    end if;
    -- R23d · La 521 de cada suplido: la elegida, o la del cliente que se sabe sin preguntar (o se abrirá una nueva).
    for v_s in select * from jsonb_array_elements(coalesce(v_x->'suplidos', '[]'::jsonb)) loop
      perform public._conta_qbo_cuenta_suplido(p_company, v_party, (v_s->>'cent')::bigint, nullif(v_s->>'cuenta_id', '')::uuid, false, v_quien);
    end loop;
    v_n := v_n + 1; v_cent := v_cent + v_suma;
  end loop;

  -- El lote contra el visto bueno de QBO (salvo la prueba): lo emitido, este lote y lo que queda fuera dan lo mismo.
  if not p_prueba then
    select count(*), coalesce(sum(round(i.total * 100)), 0) into v_n_ya, v_cent_ya
      from public.conta_factura_sumied_emitida e join public.customer_invoice i on i.id = e.invoice_id
     where e.company_id = p_company and e.mes = p_mes and e.serie = p_serie;
    select count(*), coalesce(sum((x->>'total_cent')::bigint), 0) into v_n_fuera, v_cent_fuera from jsonb_array_elements(coalesce(p_fuera, '[]'::jsonb)) x;
    if exists (select 1 from jsonb_array_elements(coalesce(p_fuera, '[]'::jsonb)) x where nullif(btrim(x->>'porque'), '') is null) then
      raise exception 'Cada factura que queda fuera lleva su porqué.' using errcode = '22023';
    end if;
    if v_n_ya + v_n + v_n_fuera <> v_vb.facturas or v_cent_ya + v_cent + v_cent_fuera <> round(v_vb.total * 100) then
      raise exception 'Lo emitido (% facturas, % €), este lote (%, % €) y lo que queda fuera (%, % €) no dan el visto bueno de QBO de la serie % (% facturas, % €): no se emite.',
        v_n_ya, public._conta_qbo_eur(v_cent_ya), v_n, public._conta_qbo_eur(v_cent), v_n_fuera, public._conta_qbo_eur(v_cent_fuera), p_serie, v_vb.facturas,
        public._conta_qbo_eur(round(v_vb.total * 100)::bigint) using errcode = '23514';
    end if;
  end if;

  -- En seco, aquí se vuelve: todo comprobado y nada escrito.
  if v_seco then return jsonb_build_object('ok', true, 'n', v_n, 'cent', v_cent); end if;

  -- La nota de la factura: el mes del servicio en palabras (QBO cobra a mes vencido: el de antes del de la factura).
  v_mes_serv := ((p_mes || '-01')::date - interval '1 month')::date;
  v_nota := 'Servicios de ' || (array['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'])[extract(month from v_mes_serv)::int]
            || ' de ' || extract(year from v_mes_serv)::int || '.';

  -- Emitir, una a una, con las piezas del cobro del G05.
  v_aj := public._conta_cobro_ajustes(p_company);
  v_705 := public._conta_cobro_cuenta(p_company, v_aj->>'cuenta_ingresos', 'Prestaciones de servicios', v_quien);
  select id into v_tipo from public.tax_rate where is_system and code = 'iva_general' and rate = 21 limit 1;
  if v_tipo is null then raise exception 'No encuentro el IVA general al 21 %%.' using errcode = '23514'; end if;
  insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
  values (v_cuenta, p_company, public._conta_cobro_cuenta(p_company, v_aj->>'cuenta_iva', 'IVA repercutido 21 %', v_quien), 'tax_rate', v_tipo::text, 'repercutido', 'manual')
  on conflict (company_id, entity, entity_id, role) do nothing;
  for v_x in select * from jsonb_array_elements(p_facturas) loop
    v_cli := (v_x->>'cliente')::int;
    select p.id into v_party from public.conta_cobro_cliente c join public.party p on p.id = c.party_id and p.account_id = v_cuenta
     where c.company_id = p_company and c.codigo_cliente = v_cli limit 1;
    perform public._conta_cobro_cuenta_cliente(p_company, v_party, v_quien);
    v_lin := '[]'::jsonb; v_fact := jsonb_build_object('lineas', '[]'::jsonb);
    for v_l in select * from jsonb_array_elements(v_x->'lineas') loop
      v_lin := v_lin || jsonb_build_array(jsonb_build_object('concepto', btrim(v_l->>'concepto'), 'cantidad', 1, 'precio', (v_l->>'base_cent')::numeric / 100,
        'descuento', 0, 'tipo_id', v_tipo, 'cuenta_id', v_705));
      v_fact := jsonb_set(v_fact, '{lineas}', (v_fact->'lineas') || jsonb_build_array(jsonb_build_object('ivaCent', (v_l->>'iva_cent')::bigint)));
    end loop;
    v_g := public.conta_venta_guardar(p_company, null, jsonb_build_object('cliente_id', v_party, 'fecha', v_hoy, 'serie', p_serie,
      'notas', v_nota), v_lin, v_quien);
    v_id := (v_g->>'id')::uuid;
    v_total := public._conta_cobro_cuota_exacta(v_id, v_fact, (v_g->>'total')::numeric);
    -- R23d · Los suplidos, cada uno con su 521 (la del cliente o una nueva de la 5210 «Suplidos <cliente>»).
    v_pos := 0;
    for v_s in select * from jsonb_array_elements(coalesce(v_x->'suplidos', '[]'::jsonb)) loop
      v_pos := v_pos + 1;
      v_cta521 := public._conta_qbo_cuenta_suplido(p_company, v_party, (v_s->>'cent')::bigint, nullif(v_s->>'cuenta_id', '')::uuid, true, v_quien);
      insert into public.customer_invoice_suplido (account_id, company_id, invoice_id, position, concept, amount, company_account_id)
      values (v_cuenta, p_company, v_id, v_pos, btrim(v_s->>'frase'), (v_s->>'cent')::numeric / 100, v_cta521);
      v_total := v_total + (v_s->>'cent')::numeric / 100;
    end loop;
    -- Respuesta 6, punto 1: solo las líneas mandadas y retiradas de ese cliente y serie, como la primera comprobación (las
    -- deshechas repiten el cobro).
    select coalesce(sum(round(i.total * 100)), 0) into v_suma from public.conta_cegid_incidencia i
     where i.company_id = p_company and i.mes = p_mes and i.estado = 'mandada' and i.retirada_at is not null and i.cliente = v_cli and i.serie = p_serie
       and i.gc_cobro_id in (select jsonb_array_elements_text(v_x->'cobros'));
    if round(v_total * 100) <> v_suma then
      raise exception 'La factura del cliente % saldría por % € y sus cobros son % €: no se emite nada.', v_cli, public._conta_qbo_eur(round(v_total * 100)::bigint), public._conta_qbo_eur(v_suma) using errcode = '23514';
    end if;
    -- Este encargo no envía nada a Hacienda: si la empresa usara Verifactu, para.
    v_k := public.verifactu_comprobar(v_id);
    if coalesce((v_k->>'va')::boolean, false) then
      raise exception 'Esta empresa envía sus facturas a Verifactu: este paso no envía nada a Hacienda. No se emite nada.' using errcode = '23514';
    end if;
    v_e := public.conta_venta_emitir(v_id, v_quien);
    if (v_e->>'total')::numeric <> v_total then
      raise exception 'La factura del cliente % ha salido por % € y tenía que salir por % €: no se emite nada.', v_cli, v_e->>'total', v_total using errcode = '23514';
    end if;
    select number_text into v_numero from public.customer_invoice where id = v_id;
    insert into public.conta_factura_sumied_emitida (company_id, account_id, mes, serie, cliente, invoice_id, prueba, emitida_por)
    values (p_company, v_cuenta, p_mes, p_serie, v_cli, v_id, p_prueba, v_quien);
    insert into public.conta_gc_cobro_factura (company_id, account_id, gc_id, invoice_id)
    select p_company, v_cuenta, c, v_id from jsonb_array_elements_text(v_x->'cobros') c;
    v_hechas := v_hechas || jsonb_build_array(jsonb_build_object('cliente', v_cli, 'factura', v_id, 'numero', v_numero, 'fecha', v_hoy, 'total_cent', round(v_total * 100)));
  end loop;
  update public.conta_factura_sumied_mes set emitida_at = coalesce(emitida_at, now()), emitida_por = coalesce(emitida_por, v_quien) where company_id = p_company and mes = p_mes;
  return jsonb_build_object('emitidas', v_hechas, 'n', jsonb_array_length(v_hechas),
    'frase', format('Emitidas %s %s de la serie %s de %s: de la %s a la %s, %s €.', jsonb_array_length(v_hechas),
      case when jsonb_array_length(v_hechas) = 1 then 'factura' else 'facturas' end, p_serie, p_mes,
      v_hechas->0->>'numero', v_hechas->-1->>'numero', public._conta_qbo_eur(v_cent)));
end $$;

-- 6 · El lote en seco, antes de retirar de Cegid y antes de la de prueba (respuesta 6, puntos 2 y 4) ------------------------------
-- Cada factura por su lado, con conta_qbo_emitir en seco (las mismas comprobaciones, sin escribir nada): qué falla y de qué
-- cliente. Si ninguna falla, el lote entero contra el visto bueno de QBO (con lo que queda fuera).
create or replace function public.conta_qbo_comprobar(p_company uuid, p_mes text, p_serie text, p_facturas jsonb, p_fuera jsonb default '[]'::jsonb,
                                                      p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_x jsonb; v_fallos jsonb := '[]'::jsonb; v_lote text;
begin
  if jsonb_typeof(p_facturas) <> 'array' or jsonb_array_length(p_facturas) = 0 then raise exception 'No hay ninguna factura que emitir.' using errcode = '22023'; end if;
  for v_x in select * from jsonb_array_elements(p_facturas) loop
    begin
      perform set_config('conta.qbo_en_seco', 'si', true);
      perform public.conta_qbo_emitir(p_company, p_mes, p_serie, jsonb_build_array(v_x), '[]'::jsonb, true, p_quien_nombre);
      perform set_config('conta.qbo_en_seco', '', true);
    exception when others then
      if sqlstate = '42501' or sqlstate = 'P0002' then raise; end if;
      v_fallos := v_fallos || jsonb_build_array(jsonb_build_object('cliente', (v_x->>'cliente')::int, 'porque', sqlerrm));
    end;
  end loop;
  if jsonb_array_length(v_fallos) = 0 then
    begin
      perform set_config('conta.qbo_en_seco', 'si', true);
      perform public.conta_qbo_emitir(p_company, p_mes, p_serie, p_facturas, coalesce(p_fuera, '[]'::jsonb), false, p_quien_nombre);
      perform set_config('conta.qbo_en_seco', '', true);
    exception when others then
      if sqlstate = '42501' or sqlstate = 'P0002' then raise; end if;
      v_lote := sqlerrm;
    end;
  end if;
  return jsonb_build_object('ok', jsonb_array_length(v_fallos) = 0 and v_lote is null, 'fallos', v_fallos, 'lote', v_lote,
    'frase', case when jsonb_array_length(v_fallos) > 0 then format('%s de %s facturas no se pueden emitir.', jsonb_array_length(v_fallos), jsonb_array_length(p_facturas))
                  when v_lote is not null then v_lote
                  else format('Comprobadas las %s facturas: se pueden emitir.', jsonb_array_length(p_facturas)) end);
end $$;
revoke all on function public.conta_qbo_comprobar(uuid, text, text, jsonb, jsonb, text) from public, anon;
grant execute on function public.conta_qbo_comprobar(uuid, text, text, jsonb, jsonb, text) to authenticated;
