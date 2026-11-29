-- supabase/migrations/20261129T1955_x36_sumied_a_erp10.sql
--
-- X36 · La contabilidad de noviembre de QBO, de Sumied a ERP10, ahora que factura Sumied (R23, #873). El X33 subía los
-- cobros de GoCardless y su ingreso en el banco, pero no las facturas: las emitía Cegid. Desde el 28/11 las emite Sumied
-- (conta_qbo_emitir → conta_venta_emitir, que pone el número y crea su asiento 430 / 70500000 + 47700021). Aquí:
--
--   1. LA FACTURA DE SUMIED SALE A ERP10 TAL CUAL. No se rehace: es el asiento que crea Sumied al emitir. Lo que la
--      paraba era el freno «Las facturas las emite Cegid» (X33, encendido en las dos empresas de QBO). Ahora el freno
--      deja salir la factura que salió de «Facturar el mes» (conta_factura_sumied_emitida, de noviembre de 2026 en
--      adelante), y solo cuando el mes CUADRA con la «Relación de cobros y facturas» (punto 5). Si Cegid acaba
--      facturando el mes (la vuelta atrás del R23 es antes de emitir: no queda ninguna en conta_factura_sumied_emitida),
--      no hay ninguna factura de Sumied que soltar y el freno sigue como antes: se sube lo de Cegid, no lo de Sumied.
--   2. EL COBRO DE CADA FACTURA, POR LA VÍA POR LA QUE ENTRÓ:
--        · GoCardless 57200002 / 430: ya lo hace el X33 («Preparar los de <mes>»), con el número de la factura de Sumied
--          en el concepto «nº de factura-nombre» (la factura atada en conta_gc_cobro_factura, que escribe la emisión).
--        · banco (transferencia, Bizum, el recibo devuelto que se paga por el banco y su recargo) 57200000 / 430;
--        · tarjeta (TPV) 57200003 / 430, y el abono del TPV en el banco 57200000 / 57200003.
--          Medido en los libros reales de QBO en Sumied (2024 y 2025, solo leyendo, 29/11): 57200003 «TPV Tienda Online»,
--          515 apuntes del 12/04/2025 al 31/12/2025; p. ej. el 30/12/2025 «2025/1/3197-CLIENTES» 57200003 / 43000000
--          48,40 y el 31/12/2025 «WEB340941087 3012» 57200000 / 57200003 48,40.
--   3. LO QUE PAGA UNA FACTURA QUE YA EXISTÍA («Paga una factura que ya existe» en Facturas del mes): solo el cobro,
--      banco o TPV / 430 del cliente, con el número de esa factura en el concepto.
--   4. EL COBRO PENDIENTE DE APLICAR (lo que entra y no se sabe de quién es o de qué factura): banco o TPV / la cuenta
--      de «cobros pendientes de aplicar». Esa cuenta NO se elige aquí: queda en el ajuste nuevo
--      conta_gestoria_ajustes.cuenta_pendiente_aplicar, vacío, y mientras esté vacío esos cobros van a «Pendiente de
--      revisar» con su motivo. Medido (29/11): QBO tiene 55500000 «Partidas pendientes de aplicación» casi sin usar (2
--      apuntes, del cierre de 2025, por 5,75 €) y 43800000 «Anticipos de clientes» (82 apuntes; un cobro que llega antes
--      de su factura va a la 438 y al facturar pasa a la 430). Lo elige QBO, no Sumied.
--   5. EL CUADRE ANTES DE SUBIR: lo que se sube del mes tiene que dar la «Relación de cobros y facturas». La hace otra
--      sesión y HOY NO ESTÁ EN main: _conta_x36_relacion la lee si existe public.conta_qbo_relacion_del_mes(uuid, date)
--      (con «facturas», «total_facturas» y «total_cobros»); si no existe, no hay cuadre, y sin cuadre el freno no suelta
--      nada de ese mes: ni la factura de Sumied, ni los cobros de este fichero, ni los de GoCardless del X33.
--
-- NADA ANTES DEL 1/11/2026: hasta el 31/10 la verdad es ERP10. El plan, preparar y el freno no miran nada anterior.
-- NADA DOS VECES: cada cobro tiene una fila en conta_erp10_cobro_asiento (por su clave) y su asiento un origen fijo; un
-- cobro ya apuntado en su factura no lleva otro asiento; un movimiento ya casado en Bancos tampoco (ya tiene el suyo).
-- PREPARA, NO SUBE: los asientos quedan propuestos, como los del X33. Salen cuando una persona los valida, la salida de
-- la empresa está encendida (la apagó Julio el 25/11 y solo él la enciende) y el mes cuadra.
--
-- cambia: public._conta_erp10_factura_frenada(uuid,uuid) · prueba: supabase/staging/sql/20261129_x36_sumied_a_erp10_prueba.sql
-- cambia: public.conta_erp10_facturas_fuera_del_mes(uuid,date) · prueba: supabase/staging/sql/20261129_x36_sumied_a_erp10_prueba.sql
--
-- Las dos con la MISMA firma y su respaldo antes. Añade dos columnas que admiten nulos, una tabla y seis funciones. No
-- escribe en ninguna fila. Nada en el camino del pedido. El real lo lanza Julio.
-- Vuelta atrás: supabase/vuelta-atras/20261129T1955_x36_sumied_a_erp10.down.sql

select public._respaldar_funcion('public._conta_erp10_factura_frenada(uuid,uuid)', '20261129T1955_x36_sumied_a_erp10');
select public._respaldar_funcion('public.conta_erp10_facturas_fuera_del_mes(uuid,date)', '20261129T1955_x36_sumied_a_erp10');

-- 1 · Los dos ajustes nuevos ----------------------------------------------------------------------------------------------------
alter table public.conta_gestoria_ajustes add column if not exists cuenta_tpv text;
alter table public.conta_gestoria_ajustes add column if not exists cuenta_pendiente_aplicar text;
comment on column public.conta_gestoria_ajustes.cuenta_tpv is
  'X36 · Dónde abona el TPV los cobros con tarjeta (vacío: 57200003, la de QBO, medida en sus libros de 2025).';
comment on column public.conta_gestoria_ajustes.cuenta_pendiente_aplicar is
  'X36 · La cuenta de los cobros pendientes de aplicar. Vacío: sin elegir, y esos cobros quedan en «Pendiente de revisar». La elige la gestoría.';

-- 2 · Los asientos de cobro preparados -----------------------------------------------------------------------------------------
create table if not exists public.conta_erp10_cobro_asiento (
  company_id uuid not null references public.company(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  clave text not null,
  clase text not null check (clase in ('banco', 'tarjeta', 'abono_tpv', 'factura_de_antes', 'pendiente_aplicar', 'sin_factura')),
  fecha date not null check (fecha >= date '2026-11-01'),
  importe numeric(14,2) not null,
  party_id uuid references public.party(id) on delete set null,
  nombre text,
  cuenta text,
  concepto text,
  factura_id uuid references public.customer_invoice(id) on delete set null,
  entry_id uuid references public.journal_entry(id) on delete set null,
  pendiente text[] not null default '{}',
  nota text,
  preparado_en timestamptz not null default now(),
  preparado_por_nombre text,
  primary key (company_id, clave)
);
comment on table public.conta_erp10_cobro_asiento is
  'X36 · Los asientos de cobro que no son de GoCardless (banco, tarjeta, el abono del TPV, el pago de una factura de antes y el pendiente de aplicar), uno por cobro. Con asiento (entry_id), con una nota o en «Pendiente de revisar» con su motivo.';
create index if not exists conta_erp10_cobro_asiento_mes on public.conta_erp10_cobro_asiento (company_id, fecha);
create index if not exists conta_erp10_cobro_asiento_entry on public.conta_erp10_cobro_asiento (entry_id) where entry_id is not null;
alter table public.conta_erp10_cobro_asiento enable row level security;
drop policy if exists conta_erp10_cobro_asiento_leer on public.conta_erp10_cobro_asiento;
create policy conta_erp10_cobro_asiento_leer on public.conta_erp10_cobro_asiento
  for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_erp10_cobro_asiento from anon;
grant select on public.conta_erp10_cobro_asiento to authenticated;
grant all on public.conta_erp10_cobro_asiento to service_role;

-- 3 · La subcuenta 430 de un cliente, como la arma el X33 (prefijo + código de cliente de 5 cifras: 827 → 43000827) ----------
create or replace function public._conta_x36_cuenta_cliente(p_company uuid, p_party uuid)
returns text language plpgsql stable security definer set search_path = public as $$
declare v_pre text; v_d int; v_cod int;
begin
  if p_party is null then return null; end if;
  select coalesce(nullif(a.prefijo_cliente, ''), '430') into v_pre from (select 1) x left join public.conta_gestoria_ajustes a on a.company_id = p_company;
  select length(a.code) into v_d from public.company_account a where a.company_id = p_company limit 1;
  v_d := coalesce(v_d, 8);
  select c.codigo_cliente into v_cod from public.conta_cobro_cliente c where c.company_id = p_company and c.party_id = p_party;
  if v_cod is null or v_cod <= 0 or length(v_cod::text) > v_d - length(v_pre) then return null; end if;
  return v_pre || lpad(v_cod::text, v_d - length(v_pre), '0');
end $$;
revoke all on function public._conta_x36_cuenta_cliente(uuid, uuid) from public, anon, authenticated;

-- 4 · El plan de un mes: lo que se prepararía, sin escribir nada -------------------------------------------------------------
create or replace function public._conta_x36_cobros_plan(p_company uuid, p_mes date)
returns table (clave text, clase text, fecha date, importe numeric, party_id uuid, nombre text, cuenta text, concepto text,
               factura_id uuid, lineas jsonb, pendiente text[], nota text)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_ini date := date_trunc('month', p_mes)::date;
  v_fin date := (date_trunc('month', p_mes) + interval '1 month')::date;
  v_aj public.conta_gestoria_ajustes;
  v_ban text; v_tpv text; v_pend text; v_x record; v_cta text; v_debe text; v_pen text[]; v_con text; v_usadas uuid[] := '{}';
begin
  if p_mes is null or v_ini < date '2026-11-01' then return; end if;   -- hasta el 31/10 la verdad es ERP10
  select * into v_aj from public.conta_gestoria_ajustes a where a.company_id = p_company;
  v_ban := coalesce(nullif(v_aj.cuenta_banco, ''), '57200000');
  v_tpv := coalesce(nullif(v_aj.cuenta_tpv, ''), '57200003');
  v_pend := nullif(btrim(coalesce(v_aj.cuenta_pendiente_aplicar, '')), '');

  -- A · El cobro por banco o con tarjeta de cada factura de Sumied del mes: cada cobro atado a ella (conta_gc_cobro_factura)
  --     que no es de GoCardless (la línea de Cegid que sale de un cobro del banco, «mov:», o con tarjeta, «tpv:»).
  for v_x in
    select distinct on (cf.gc_id) cf.gc_id as k, i.origen_clave, i.total as imp, ci.id as fid,
           coalesce(nullif(btrim(ci.number_text), ''), concat_ws('/', ci.series_code, ci.number::text)) as numero,
           ci.party_id as pid, p.name as nom, bm.op_date, bm.id as mov,
           case when i.origen_clave like 'tpv:%' then 'tarjeta' else 'banco' end as cl,
           exists (select 1 from public.bank_match m where m.movement_id = bm.id and m.status = 'vivo') as casado_en_bancos
      from public.conta_factura_sumied_emitida e
      join public.customer_invoice ci on ci.id = e.invoice_id and ci.company_id = e.company_id and ci.status = 'emitida'
      join public.conta_gc_cobro_factura cf on cf.invoice_id = ci.id and cf.company_id = e.company_id
      join public.conta_cegid_incidencia i on i.company_id = e.company_id and i.gc_cobro_id = cf.gc_id and i.mes = e.mes
                                          and i.estado = 'mandada' and i.origen_clave is not null
      left join public.party p on p.id = ci.party_id
      left join public.bank_movement bm on i.origen_clave like 'mov:%' and bm.company_id = e.company_id
                                       and bm.id::text = substring(i.origen_clave from 5 for 36)
     where e.company_id = p_company and e.mes = to_char(v_ini, 'YYYY-MM')
     order by cf.gc_id, i.mandada_at desc nulls last
  loop
    v_pen := '{}'; v_cta := public._conta_x36_cuenta_cliente(p_company, v_x.pid);
    clave := 'cobro:' || v_x.k; clase := v_x.cl; importe := v_x.imp; party_id := v_x.pid; nombre := v_x.nom; factura_id := v_x.fid;
    fecha := case when v_x.cl = 'tarjeta'
      then (split_part(substring(v_x.origen_clave from 5), '|', 1)::timestamptz at time zone 'Europe/Madrid')::date
      else v_x.op_date end;
    if v_x.cl = 'banco' then v_usadas := v_usadas || v_x.mov; end if;
    v_con := v_x.numero || '-' || coalesce(v_x.nom, 'sin nombre');
    concepto := v_con; cuenta := v_cta; nota := null;
    if fecha is null then v_pen := v_pen || 'No encuentro el movimiento del banco de este cobro'::text; fecha := v_ini; end if;
    if v_cta is null then v_pen := v_pen || 'El cliente no tiene su 430'::text; end if;
    if v_x.imp is null or v_x.imp <= 0 then v_pen := v_pen || 'El cobro tiene que ser mayor que cero'::text; end if;
    if v_x.casado_en_bancos then nota := 'Este movimiento ya está casado en Bancos: tiene su asiento allí y no se escribe otro.'; end if;
    v_debe := case when v_x.cl = 'tarjeta' then v_tpv else v_ban end;
    pendiente := v_pen;
    lineas := case when cardinality(v_pen) = 0 and nota is null then jsonb_build_array(
      jsonb_build_object('cuenta', v_debe, 'debe', v_x.imp, 'haber', 0, 'concepto', v_con, 'tercero_id', v_x.pid),
      jsonb_build_object('cuenta', v_cta, 'debe', 0, 'haber', v_x.imp, 'concepto', v_con, 'tercero_id', v_x.pid)) end;
    return next;
  end loop;

  -- B · Lo que paga una factura que ya existía: solo el cobro, contra el 430 del cliente (banco).
  for v_x in
    select b.movement_id as mov, b.fecha as f, b.importe as imp, coalesce(b.decidido_party, b.party_id) as pid, p.name as nom, d.factura,
           exists (select 1 from public.bank_match m where m.movement_id = b.movement_id and m.status = 'vivo') as casado_en_bancos
      from public.conta_banco_decision d
      join public.conta_banco_cobro b on b.company_id = d.company_id and d.clave = 'mov:' || b.movement_id::text
      left join public.party p on p.id = coalesce(b.decidido_party, b.party_id)
     where d.company_id = p_company and d.decision = 'paga_factura' and b.fecha >= v_ini and b.fecha < v_fin
     order by b.fecha, b.movement_id
  loop
    v_pen := '{}'; v_cta := public._conta_x36_cuenta_cliente(p_company, v_x.pid); v_usadas := v_usadas || v_x.mov;
    clave := 'antes:mov:' || v_x.mov; clase := 'factura_de_antes'; fecha := v_x.f; importe := v_x.imp; party_id := v_x.pid; nombre := v_x.nom;
    factura_id := null; cuenta := v_cta; nota := null;
    v_con := coalesce(v_x.factura, '—') || '-' || coalesce(v_x.nom, 'sin nombre'); concepto := v_con;
    if v_x.pid is null then v_pen := v_pen || 'No se sabe de qué cliente es'::text;
    elsif v_cta is null then v_pen := v_pen || 'El cliente no tiene su 430'::text; end if;
    if v_x.factura is null then v_pen := v_pen || 'Falta el número de la factura que paga'::text; end if;
    if v_x.casado_en_bancos then nota := 'Este movimiento ya está casado en Bancos: tiene su asiento allí y no se escribe otro.'; end if;
    pendiente := v_pen;
    lineas := case when cardinality(v_pen) = 0 and nota is null then jsonb_build_array(
      jsonb_build_object('cuenta', v_ban, 'debe', v_x.imp, 'haber', 0, 'concepto', v_con, 'tercero_id', v_x.pid),
      jsonb_build_object('cuenta', v_cta, 'debe', 0, 'haber', v_x.imp, 'concepto', v_con, 'tercero_id', v_x.pid)) end;
    return next;
  end loop;

  -- C · El abono del TPV en el banco (la suma de los pagos con tarjeta de un día): banco / TPV, como en los libros de QBO.
  for v_x in
    select b.movement_id as mov, b.fecha as f, b.importe as imp,
           exists (select 1 from public.bank_match m where m.movement_id = b.movement_id and m.status = 'vivo') as casado_en_bancos
      from public.conta_banco_cobro b
     where b.company_id = p_company and b.estado = 'tarjeta' and b.fecha >= v_ini and b.fecha < v_fin
     order by b.fecha, b.movement_id
  loop
    v_usadas := v_usadas || v_x.mov;
    clave := 'abono:' || v_x.mov; clase := 'abono_tpv'; fecha := v_x.f; importe := v_x.imp; party_id := null; nombre := null; factura_id := null;
    cuenta := v_ban; concepto := 'Abono del TPV del ' || to_char(v_x.f, 'DD/MM'); pendiente := '{}';
    nota := case when v_x.casado_en_bancos then 'Este movimiento ya está casado en Bancos: tiene su asiento allí y no se escribe otro.' end;
    lineas := case when nota is null then jsonb_build_array(
      jsonb_build_object('cuenta', v_ban, 'debe', v_x.imp, 'haber', 0, 'concepto', concepto),
      jsonb_build_object('cuenta', v_tpv, 'debe', 0, 'haber', v_x.imp, 'concepto', concepto)) end;
    return next;
  end loop;

  -- D · Lo pendiente de aplicar: lo que entra por el banco y no se sabe de quién es ni qué paga (por confirmar o sin
  --     cliente, sin decidir), y los pagos con tarjeta que no están en ninguna factura de Sumied del mes ni decididos.
  for v_x in
    select 'pendiente:mov:' || b.movement_id::text as k, b.fecha as f, b.importe as imp, v_ban as debe,
           exists (select 1 from public.bank_match m where m.movement_id = b.movement_id and m.status = 'vivo') as casado_en_bancos,
           'Cobro pendiente de aplicar del ' || to_char(b.fecha, 'DD/MM') as con
      from public.conta_banco_cobro b
     where b.company_id = p_company and b.estado in ('por_confirmar', 'sin_cliente') and not b.decidido_ninguno
       and b.fecha >= v_ini and b.fecha < v_fin
       and not exists (select 1 from public.conta_banco_decision d where d.company_id = b.company_id and d.clave = 'mov:' || b.movement_id::text)
    union all
    select 'pendiente:tpv:' || to_char(t.pagado_en at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') || '|' || t.importe::text,
           (t.pagado_en at time zone 'Europe/Madrid')::date, t.importe, v_tpv, false,
           'Pago con tarjeta pendiente de aplicar del ' || to_char(t.pagado_en at time zone 'Europe/Madrid', 'DD/MM')
      from public.conta_banco_cobro_tarjeta t
     where t.company_id = p_company and (t.pagado_en at time zone 'Europe/Madrid')::date >= v_ini and (t.pagado_en at time zone 'Europe/Madrid')::date < v_fin
       and not exists (select 1 from public.conta_banco_decision d where d.company_id = t.company_id
                        and d.clave = 'tpv:' || to_char(t.pagado_en at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') || '|' || t.importe::text)
     order by 2, 1
  loop
    clave := v_x.k; clase := 'pendiente_aplicar'; fecha := v_x.f; importe := v_x.imp; party_id := null; nombre := null; factura_id := null;
    cuenta := v_pend; concepto := v_x.con; v_pen := '{}';
    if v_pend is null then v_pen := v_pen || 'Falta elegir la cuenta de los cobros pendientes de aplicar'::text; end if;
    nota := case when v_x.casado_en_bancos then 'Este movimiento ya está casado en Bancos: tiene su asiento allí y no se escribe otro.' end;
    pendiente := v_pen;
    lineas := case when cardinality(v_pen) = 0 and nota is null then jsonb_build_array(
      jsonb_build_object('cuenta', v_x.debe, 'debe', v_x.imp, 'haber', 0, 'concepto', v_x.con),
      jsonb_build_object('cuenta', v_pend, 'debe', 0, 'haber', v_x.imp, 'concepto', v_x.con)) end;
    return next;
  end loop;

  -- E · Regla 7: un cobro del banco casado con su cliente que no está en ninguna factura de Sumied del mes no se esconde.
  --     No lleva asiento (no se sabe contra qué): queda en «Pendiente de revisar» y no cuadra hasta que se mire.
  for v_x in
    select b.movement_id as mov, b.fecha as f, b.importe as imp, b.party_id as pid, p.name as nom
      from public.conta_banco_cobro b left join public.party p on p.id = b.party_id
     where b.company_id = p_company and b.estado = 'casado' and b.fecha >= v_ini and b.fecha < v_fin and not (b.movement_id = any (v_usadas))
       and not exists (select 1 from public.conta_banco_decision d where d.company_id = b.company_id and d.clave = 'mov:' || b.movement_id::text and d.decision = 'no_es_cobro')
     order by b.fecha, b.movement_id
  loop
    clave := 'sin_factura:mov:' || v_x.mov; clase := 'sin_factura'; fecha := v_x.f; importe := v_x.imp; party_id := v_x.pid; nombre := v_x.nom;
    factura_id := null; cuenta := null; concepto := 'Cobro del banco del ' || to_char(v_x.f, 'DD/MM'); nota := null; lineas := null;
    pendiente := array['Este cobro del banco no está en ninguna factura de Sumied del mes'];
    return next;
  end loop;
end $$;
revoke all on function public._conta_x36_cobros_plan(uuid, date) from public, anon, authenticated;

-- 5 · Preparar: un administrador de la cuenta. Deja los asientos propuestos (por revisar), sin subir nada ---------------------
create or replace function public.conta_x36_cobros_preparar(p_company uuid, p_mes date, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_c public.company; v_quien text; v_x record; v_ya public.conta_erp10_cobro_asiento; v_r jsonb; v_entry uuid; v_nota text;
  v_fid uuid; v_ftotal numeric; v_fnum text; v_fcobrado numeric; v_l jsonb; v_preparados int := 0; v_seguian int := 0; v_pendientes int := 0;
begin
  select * into v_c from public.company where id = p_company;
  if v_c.id is null or not public.belongs_to_account(v_c.account_id) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_of(v_c.account_id) then
    raise exception 'Solo un administrador de la cuenta prepara los asientos de cobro.' using errcode = '42501';
  end if;
  if p_mes is null then raise exception 'Falta el mes.' using errcode = '22023'; end if;
  if date_trunc('month', p_mes)::date < date '2026-11-01' then
    raise exception 'Hasta el 31/10/2026 la contabilidad es la de ERP10: no se prepara nada de antes de noviembre.' using errcode = '23514';
  end if;
  v_quien := nullif(btrim(coalesce(p_quien_nombre, public.conta_nombre_actor(), '')), '');
  perform pg_advisory_xact_lock(hashtextextended('conta_x36_cobros:' || v_c.id::text || ':' || to_char(p_mes, 'YYYY-MM'), 0));
  -- Lo que ya no está en el plan y no llegó a tener asiento (p. ej. un cobro que alguien ha decidido que no es un cobro)
  -- deja de estar en la lista: si no, se quedaría «Pendiente de revisar» para siempre y el mes no cuadraría nunca.
  delete from public.conta_erp10_cobro_asiento a
   where a.company_id = v_c.id and a.entry_id is null
     and a.fecha >= date_trunc('month', p_mes)::date and a.fecha < (date_trunc('month', p_mes) + interval '1 month')::date
     and not exists (select 1 from public._conta_x36_cobros_plan(v_c.id, p_mes) x where x.clave = a.clave);

  for v_x in select * from public._conta_x36_cobros_plan(v_c.id, p_mes) loop
    select * into v_ya from public.conta_erp10_cobro_asiento a where a.company_id = v_c.id and a.clave = v_x.clave for update;
    -- Nada dos veces: ya tiene un asiento vivo.
    if v_ya.entry_id is not null and exists (select 1 from public.journal_entry e where e.id = v_ya.entry_id and e.status in ('propuesto', 'borrador', 'validado')) then
      v_seguian := v_seguian + 1; continue;
    end if;
    v_entry := null; v_nota := v_x.nota; v_fid := null; v_ftotal := null; v_fnum := null; v_fcobrado := null;
    if v_x.factura_id is not null then
      select ci.id, ci.total, ci.number_text, coalesce((select sum(p.amount) from public.customer_invoice_payment p where p.invoice_id = ci.id), 0)
        into v_fid, v_ftotal, v_fnum, v_fcobrado from public.customer_invoice ci where ci.id = v_x.factura_id;
    end if;
    if v_x.lineas is not null and v_fid is not null and v_fcobrado + v_x.importe > v_ftotal then
      -- Una factura cobrada entera no lleva otro asiento de cobro.
      v_nota := format('La factura %s ya está cobrada en Sumied: no se escribe otro cobro.', v_fnum);
      v_seguian := v_seguian + 1;
    elsif v_x.lineas is not null then
      for v_l in select * from jsonb_array_elements(v_x.lineas) loop
        perform public._conta_cobro_cuenta(v_c.id, v_l->>'cuenta',
          case when v_l->>'cuenta' like '430%' then coalesce(v_x.nombre, 'Cliente') when v_x.clase in ('tarjeta', 'abono_tpv') and (v_l->>'haber')::numeric > 0 then 'TPV'
               when v_x.clase = 'pendiente_aplicar' and (v_l->>'haber')::numeric > 0 then 'Cobros pendientes de aplicar' else 'Banco' end, v_quien);
      end loop;
      v_r := public._journal_entry_proponer(v_c.id,
        jsonb_build_object('series', 4, 'fecha', v_x.fecha, 'source_type', 'customer_payment',
          'source_id', md5(v_c.id::text || ':x36:' || v_x.clave)::uuid, 'concepto', v_x.concepto, 'party_id', v_x.party_id, 'confianza', 'seguro',
          'porque', case v_x.clase when 'banco' then 'Cobro por el banco de una factura de Sumied (X36).'
            when 'tarjeta' then 'Cobro con tarjeta de una factura de Sumied (X36).' when 'abono_tpv' then 'Abono del TPV en el banco (X36).'
            when 'factura_de_antes' then 'Cobro de una factura que ya existía (X36).' else 'Cobro pendiente de aplicar (X36).' end),
        v_x.lineas, null, v_quien, auth.uid());
      v_entry := (v_r->>'id')::uuid;
      -- El cobro, apuntado en su factura con este asiento: ningún otro camino la vuelve a cobrar.
      if v_fid is not null then
        perform public.conta_venta_cobrar(v_fid, v_x.fecha, v_x.importe, case v_x.clase when 'tarjeta' then 'Tarjeta' else 'Banco' end,
          'X36 ' || v_x.clave, v_quien);
        update public.customer_invoice_payment p set entry_id = v_entry where p.invoice_id = v_fid and p.note = 'X36 ' || v_x.clave and p.entry_id is null;
      end if;
      v_preparados := v_preparados + 1;
    elsif v_nota is not null and cardinality(v_x.pendiente) = 0 then
      v_seguian := v_seguian + 1;
    else
      v_pendientes := v_pendientes + 1;
    end if;
    insert into public.conta_erp10_cobro_asiento (company_id, account_id, clave, clase, fecha, importe, party_id, nombre, cuenta, concepto, factura_id,
                                                  entry_id, pendiente, nota, preparado_en, preparado_por_nombre)
    values (v_c.id, v_c.account_id, v_x.clave, v_x.clase, v_x.fecha, v_x.importe, v_x.party_id, v_x.nombre, v_x.cuenta, v_x.concepto, v_x.factura_id,
            v_entry, v_x.pendiente, v_nota, now(), v_quien)
    on conflict (company_id, clave) do update set clase = excluded.clase, fecha = excluded.fecha, importe = excluded.importe, party_id = excluded.party_id,
      nombre = excluded.nombre, cuenta = excluded.cuenta, concepto = excluded.concepto, factura_id = excluded.factura_id, entry_id = excluded.entry_id,
      pendiente = excluded.pendiente, nota = excluded.nota, preparado_en = excluded.preparado_en, preparado_por_nombre = excluded.preparado_por_nombre;
  end loop;

  return jsonb_build_object('preparados', v_preparados, 'ya_estaban', v_seguian, 'pendientes', v_pendientes,
    'texto', format('%s preparados · %s ya estaban · %s en «Pendiente de revisar».', v_preparados, v_seguian, v_pendientes));
end $$;
comment on function public.conta_x36_cobros_preparar(uuid, date, text) is
  'X36 · Prepara (propuestos, sin subir) los asientos de cobro del mes que no son de GoCardless: banco, tarjeta, abono del TPV, factura de antes y pendiente de aplicar. Nada antes de noviembre de 2026. Nada dos veces.';
revoke all on function public.conta_x36_cobros_preparar(uuid, date, text) from public, anon;
grant execute on function public.conta_x36_cobros_preparar(uuid, date, text) to authenticated, service_role;

-- 6 · La relación de cobros y facturas (la hace otra sesión; hoy no está en main) y el cuadre ----------------------------------
-- Lo que espera: public.conta_qbo_relacion_del_mes(uuid, date) → jsonb con «facturas» (cuántas), «total_facturas» y
-- «total_cobros» (euros). Si no existe, null: no hay cuadre.
create or replace function public._conta_x36_relacion(p_company uuid, p_mes date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  if to_regprocedure('public.conta_qbo_relacion_del_mes(uuid,date)') is null then return null; end if;
  execute 'select public.conta_qbo_relacion_del_mes($1, $2)' into v using p_company, date_trunc('month', p_mes)::date;
  return v;
end $$;
revoke all on function public._conta_x36_relacion(uuid, date) from public, anon, authenticated;

-- Lo que se subiría del mes, en números: las facturas de Sumied, los cobros de GoCardless (X33) y los de este fichero.
create or replace function public._conta_x36_lo_del_mes(p_company uuid, p_mes date)
returns jsonb language sql stable security definer set search_path = public as $$
  with m as (select date_trunc('month', p_mes)::date as ini, (date_trunc('month', p_mes) + interval '1 month')::date as fin),
  fac as (
    select count(*) as n, coalesce(sum(ci.total), 0) as total, count(*) filter (where ci.entry_id is not null) as con_asiento
      from public.conta_factura_sumied_emitida e join public.customer_invoice ci on ci.id = e.invoice_id and ci.status = 'emitida', m
     where e.company_id = p_company and e.mes = to_char(m.ini, 'YYYY-MM')),
  gc as (
    select count(*) filter (where g.clase = 'cobro') as n_cobros, coalesce(sum(g.importe) filter (where g.clase = 'cobro'), 0) as cobros,
           count(*) as n, coalesce(sum(g.importe), 0) as total
      from public.conta_gc_asiento g, m
     where g.company_id = p_company and g.fecha >= m.ini and g.fecha < m.fin and g.entry_id is not null and g.nota is null),
  x as (
    select count(*) filter (where a.clase in ('banco', 'tarjeta', 'factura_de_antes')) as n_cobros,
           coalesce(sum(a.importe) filter (where a.clase in ('banco', 'tarjeta', 'factura_de_antes')), 0) as cobros,
           count(*) as n, coalesce(sum(a.importe), 0) as total
      from public.conta_erp10_cobro_asiento a, m
     where a.company_id = p_company and a.fecha >= m.ini and a.fecha < m.fin and a.entry_id is not null and a.nota is null),
  pen as (
    select count(*) as n from public.conta_erp10_cobro_asiento a, m
     where a.company_id = p_company and a.fecha >= m.ini and a.fecha < m.fin and cardinality(a.pendiente) > 0)
  select jsonb_build_object(
    'facturas', fac.n, 'total_facturas', fac.total, 'facturas_con_asiento', fac.con_asiento,
    'cobros', gc.n_cobros + x.n_cobros, 'total_cobros', gc.cobros + x.cobros,
    'asientos', fac.con_asiento + gc.n + x.n, 'importe', fac.total + gc.total + x.total,
    'pendientes', pen.n + (select count(*) from public.conta_gc_asiento g, m where g.company_id = p_company and g.fecha >= m.ini and g.fecha < m.fin and cardinality(g.pendiente) > 0))
  from fac, gc, x, pen
$$;
revoke all on function public._conta_x36_lo_del_mes(uuid, date) from public, anon, authenticated;

-- Cuadra: hay relación y da lo mismo que lo que se subiría (facturas, su total y lo cobrado), sin nada pendiente.
create or replace function public._conta_x36_cuadra(p_company uuid, p_mes date)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare v_r jsonb := public._conta_x36_relacion(p_company, p_mes); v_s jsonb;
begin
  if v_r is null then return false; end if;
  v_s := public._conta_x36_lo_del_mes(p_company, p_mes);
  return (v_s->>'pendientes')::int = 0
     and (v_r->>'facturas')::int = (v_s->>'facturas')::int
     and round((v_r->>'total_facturas')::numeric, 2) = round((v_s->>'total_facturas')::numeric, 2)
     and round((v_r->>'total_cobros')::numeric, 2) = round((v_s->>'total_cobros')::numeric, 2);
exception when others then
  return false;   -- una relación que no se puede leer no cuadra: no se sube nada
end $$;
revoke all on function public._conta_x36_cuadra(uuid, date) from public, anon, authenticated;

-- 7 · Lo del mes, para la pantalla ------------------------------------------------------------------------------------------
create or replace function public.conta_x36_del_mes(p_company uuid, p_mes date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_c public.company; v_ini date := date_trunc('month', p_mes)::date; v_fin date := (date_trunc('month', p_mes) + interval '1 month')::date;
  v_r jsonb; v_s jsonb;
begin
  select * into v_c from public.company where id = p_company;
  if v_c.id is null or (auth.uid() is not null and not public.belongs_to_account(v_c.account_id)) then
    raise exception 'Esa empresa no está.' using errcode = 'P0002';
  end if;
  if p_mes is null then raise exception 'Falta el mes.' using errcode = '22023'; end if;
  if v_ini < date '2026-11-01' then return jsonb_build_object('antes_de_noviembre', true); end if;
  v_r := public._conta_x36_relacion(v_c.id, v_ini);
  v_s := public._conta_x36_lo_del_mes(v_c.id, v_ini);
  return jsonb_build_object(
    'antes_de_noviembre', false,
    'factura_sumied', exists (select 1 from public.conta_factura_sumied_emitida e where e.company_id = v_c.id and e.mes = to_char(v_ini, 'YYYY-MM')),
    'lo_del_mes', v_s,
    'relacion', v_r,
    'hay_relacion', to_regprocedure('public.conta_qbo_relacion_del_mes(uuid,date)') is not null,
    'cuadra', public._conta_x36_cuadra(v_c.id, v_ini),
    'por_preparar', (select count(*) from public._conta_x36_cobros_plan(v_c.id, v_ini) x
                      where not exists (select 1 from public.conta_erp10_cobro_asiento a where a.company_id = v_c.id and a.clave = x.clave)),
    'filas', coalesce((select jsonb_agg(jsonb_build_object('clave', a.clave, 'clase', a.clase, 'fecha', a.fecha, 'importe', a.importe, 'nombre', a.nombre,
        'cuenta', a.cuenta, 'concepto', a.concepto, 'pendiente', to_jsonb(a.pendiente), 'nota', a.nota, 'entry_id', a.entry_id,
        'numero', case when e.id is null then null else e.series || '/' || coalesce(e.number::text, '—') end, 'estado', e.status)
        order by cardinality(a.pendiente) > 0 desc, a.fecha, a.clase, a.clave)
      from public.conta_erp10_cobro_asiento a left join public.journal_entry e on e.id = a.entry_id
     where a.company_id = v_c.id and a.account_id = v_c.account_id and a.fecha >= v_ini and a.fecha < v_fin), '[]'::jsonb));
end $$;
comment on function public.conta_x36_del_mes(uuid, date) is
  'X36 · Lo que sube del mes (facturas de Sumied, cobros de GoCardless y los de banco, tarjeta, factura de antes y pendiente de aplicar), la relación de cobros y facturas si existe, si cuadra y los asientos de cobro preparados.';
revoke all on function public.conta_x36_del_mes(uuid, date) from public, anon;
grant execute on function public.conta_x36_del_mes(uuid, date) to authenticated, service_role;

-- 8 · El freno, con lo de Sumied ------------------------------------------------------------------------------------------------
-- Para una empresa y un asiento:
--   · la factura de Sumied que salió de «Facturar el mes» (de noviembre de 2026 en adelante): frenada mientras su mes no cuadre;
--   · un asiento de cobro de este fichero, o uno de GoCardless (X33) de un mes que factura Sumied: lo mismo;
--   · lo demás, como antes: frenada si es una factura y la empresa tiene encendido «Las facturas las emite Cegid».
create or replace function public._conta_erp10_factura_frenada(p_company uuid, p_entry uuid)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare v_mes date;
begin
  select (e.mes || '-01')::date into v_mes
    from public.customer_invoice ci join public.conta_factura_sumied_emitida e on e.invoice_id = ci.id and e.company_id = ci.company_id
   where ci.entry_id = p_entry and ci.company_id = p_company and e.mes >= '2026-11' limit 1;
  if v_mes is null then
    select date_trunc('month', a.fecha)::date into v_mes from public.conta_erp10_cobro_asiento a where a.entry_id = p_entry and a.company_id = p_company limit 1;
  end if;
  if v_mes is null then
    select date_trunc('month', g.fecha)::date into v_mes from public.conta_gc_asiento g
     where g.entry_id = p_entry and g.company_id = p_company and g.fecha >= date '2026-11-01'
       and exists (select 1 from public.conta_factura_sumied_emitida e where e.company_id = g.company_id and e.mes = to_char(g.fecha, 'YYYY-MM'))
     limit 1;
  end if;
  if v_mes is not null then return not public._conta_x36_cuadra(p_company, v_mes); end if;
  return exists (select 1 from public.conta_erp10_facturas_fuera f where f.company_id = p_company and f.encendido)
     and (exists (select 1 from public.supplier_invoice si where si.journal_entry_id = p_entry and si.company_id = p_company)
       or exists (select 1 from public.customer_invoice ci where ci.entry_id = p_entry and ci.company_id = p_company));
end $$;
comment on function public._conta_erp10_factura_frenada(uuid, uuid) is
  'X33 + X36 · true si el asiento no sale a ERP10: lo de Sumied de un mes (sus facturas y sus cobros) mientras no cuadre con la relación de cobros y facturas; y las facturas, si la empresa tiene encendido «Las facturas las emite Cegid».';
revoke all on function public._conta_erp10_factura_frenada(uuid, uuid) from public, anon;
grant execute on function public._conta_erp10_factura_frenada(uuid, uuid) to authenticated, service_role;

-- Lo frenado de un mes, contado con el mismo freno (regla 7: lo que no sale se cuenta, no se esconde).
create or replace function public.conta_erp10_facturas_fuera_del_mes(p_company uuid, p_mes date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_c public.company;
  v_f public.conta_erp10_facturas_fuera;
  v_fin date := (date_trunc('month', p_mes) + interval '1 month')::date;
  v_emitidas int := 0;
  v_recibidas int := 0;
  v_sumied int := 0;
begin
  select * into v_c from public.company where id = p_company;
  if v_c.id is null or (auth.uid() is not null and not public.belongs_to_account(v_c.account_id)) then
    raise exception 'Esa empresa no está.' using errcode = 'P0002';
  end if;
  if p_mes is null then raise exception 'Falta el mes.' using errcode = '22023'; end if;
  select * into v_f from public.conta_erp10_facturas_fuera where company_id = v_c.id;
  select count(*) filter (where exists (select 1 from public.customer_invoice ci where ci.entry_id = e.id and ci.company_id = e.company_id)),
         count(*) filter (where exists (select 1 from public.supplier_invoice si where si.journal_entry_id = e.id and si.company_id = e.company_id)),
         count(*) filter (where exists (select 1 from public.customer_invoice ci join public.conta_factura_sumied_emitida s on s.invoice_id = ci.id
                                        where ci.entry_id = e.id and ci.company_id = e.company_id))
    into v_emitidas, v_recibidas, v_sumied
    from public.journal_entry e
   where e.company_id = v_c.id and e.account_id = v_c.account_id and e.status = 'validado'
     and e.entry_date >= date_trunc('month', p_mes)::date and e.entry_date < v_fin
     and public._conta_erp10_factura_frenada(e.company_id, e.id);
  return jsonb_build_object('encendido', coalesce(v_f.encendido, false), 'cambiado_en', v_f.cambiado_en,
    'cambiado_por_nombre', v_f.cambiado_por_nombre, 'emitidas', v_emitidas - v_sumied, 'recibidas', v_recibidas, 'de_sumied', v_sumied);
end $$;
comment on function public.conta_erp10_facturas_fuera_del_mes(uuid, date) is
  'X33 + X36 · El ajuste «Las facturas las emite Cegid» de la empresa y cuántas facturas validadas del mes no salen (por el ajuste, o las de Sumied mientras el mes no cuadra: de_sumied).';
revoke all on function public.conta_erp10_facturas_fuera_del_mes(uuid, date) from public, anon;
grant execute on function public.conta_erp10_facturas_fuera_del_mes(uuid, date) to authenticated, service_role;
