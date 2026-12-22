-- supabase/migrations/20261222T2350_oh4kyy_cobros_a_erp10_al_dia.sql
-- cambia: public._conta_erp10_factura_frenada(uuid,uuid) · prueba: supabase/staging/sql/20261222_oh4kyy_cobros_a_erp10_al_dia_prueba.sql
-- cambia: public._conta_x36_cuenta_cliente(uuid,uuid) · prueba: supabase/staging/sql/20261222_oh4kyy_cobros_a_erp10_al_dia_prueba.sql
-- cambia: public.conta_x36_cobros_preparar(uuid,date,text) · prueba: supabase/staging/sql/20261222_oh4kyy_cobros_a_erp10_al_dia_prueba.sql
-- cambia: public.conta_gc_asientos_preparar(uuid,date,text) · prueba: supabase/staging/sql/20261222_oh4kyy_cobros_a_erp10_al_dia_prueba.sql
-- cambia: public.conta_erp10_facturas_al_emitir_poner(uuid,boolean,text) · prueba: supabase/staging/sql/20261222_oh4kyy_cobros_a_erp10_al_dia_prueba.sql
--
-- ESP7 (Julio, 22/12: «Sí, cada día, cobro a cobro») · Los cobros de QBO entran en ERP10 cada día, sin esperar a que cuadre el mes. Cambia
-- el freno del X36 (29/11), que no soltaba ninguno hasta casar TODOS: ahora cada cobro casado con su cliente y su factura sale por su cuenta,
-- y solo esperan los que no se sabe de quién son. Se enciende por empresa y nace apagado: apagado, todo es como hasta ahora.
--
-- Cada hora, para la empresa encendida: prepara, valida y suelta (al_dia) los cobros nuevos. La salida sola los manda a ERP10 con su turno
-- único, como hasta ahora. Desde el día 1 del mes en que se enciende: nada de antes se toca. Qué sale y qué no:
--   · banco y tarjeta: el movimiento entero o nada. Sale si lo que se sabe de quién es suma justo el movimiento (o el pago con tarjeta);
--   · GoCardless: el cobro con cliente y factura, en la misma 430 que su factura. Una devolución, si su cobro ya salió;
--   · espera, con su porqué en «Pendiente de revisar»: lo que no tiene cliente, factura o 430, y el abono del TPV sin sus pagos con tarjeta;
--   · no sale por aquí: el ingreso de una liquidación de GoCardless (lo hace Bancos) y un cobro devuelto que no se facturó.
-- Lo que no se suelta por aquí sigue como siempre: a mano y con el mes cuadrado.
--
-- AÑADE columnas (el interruptor y la marca al_dia), funciones y un cron. CAMBIA, con su respaldo: el freno (una condición más, solo con el
-- interruptor encendido); los dos «Preparar», cuyo interior pasa tal cual a dos funciones de dentro, sin cambiar lo que hacen; la 430 de un
-- cliente sin código (la que ya usan sus facturas, si es una sola); y el texto del interruptor de las facturas.
-- No escribe en filas que ya existan. Nada en el camino del pedido.
--
-- Vuelta atrás: supabase/vuelta-atras/20261222T2350_oh4kyy_cobros_a_erp10_al_dia.down.sql

select public._respaldar_funcion('public._conta_erp10_factura_frenada(uuid,uuid)', '20261222T2350_oh4kyy_cobros_a_erp10_al_dia');
select public._respaldar_funcion('public._conta_x36_cuenta_cliente(uuid,uuid)', '20261222T2350_oh4kyy_cobros_a_erp10_al_dia');
select public._respaldar_funcion('public.conta_x36_cobros_preparar(uuid,date,text)', '20261222T2350_oh4kyy_cobros_a_erp10_al_dia');
select public._respaldar_funcion('public.conta_gc_asientos_preparar(uuid,date,text)', '20261222T2350_oh4kyy_cobros_a_erp10_al_dia');
select public._respaldar_funcion('public.conta_erp10_facturas_al_emitir_poner(uuid,boolean,text)', '20261222T2350_oh4kyy_cobros_a_erp10_al_dia');

-- ── 1 · El interruptor y la marca ───────────────────────────────────────────────────────────────────────────────────────
alter table public.conta_erp10_salida_empresa
  add column if not exists cobros_al_dia boolean not null default false,
  add column if not exists cobros_al_dia_desde date,
  add column if not exists cobros_al_dia_por uuid,
  add column if not exists cobros_al_dia_visto_en timestamptz,
  add column if not exists cobros_al_dia_resultado jsonb;
comment on column public.conta_erp10_salida_empresa.cobros_al_dia is
  'ESP7 · Cada cobro casado con su cliente y su factura sale a ERP10 el día que se sabe, sin esperar a que cuadre el mes.';
comment on column public.conta_erp10_salida_empresa.cobros_al_dia_desde is 'ESP7 · Día 1 del mes desde el que salen solos. Lo de antes no se toca.';
comment on column public.conta_erp10_salida_empresa.cobros_al_dia_por is 'ESP7 · Quien lo encendió: en su nombre se apuntan los cobros. Si deja de ser administrador, se para y se avisa.';
alter table public.conta_erp10_cobro_asiento add column if not exists al_dia boolean not null default false;
alter table public.conta_gc_asiento add column if not exists al_dia boolean not null default false;
comment on column public.conta_erp10_cobro_asiento.al_dia is 'ESP7 · Lo soltó la pasada de cada hora: no espera al cuadre del mes.';
comment on column public.conta_gc_asiento.al_dia is 'ESP7 · Lo soltó la pasada de cada hora: no espera al cuadre del mes.';

-- ── 2 · Preparar un cobro (lo de dentro del bucle, tal cual, para usarlo también cada día) ─────────────────────────────
create or replace function public._conta_x36_cobro_preparar_uno(p_company uuid, p_x jsonb, p_quien text)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_c public.company; v_x record; v_ya public.conta_erp10_cobro_asiento; v_r jsonb; v_entry uuid; v_nota text; v_r_que text;
  v_fid uuid; v_ftotal numeric; v_fnum text; v_fcobrado numeric; v_l jsonb;
begin
  select * into strict v_c from public.company where id = p_company;
  select * into v_x from jsonb_to_record(p_x) as x(clave text, clase text, fecha date, importe numeric, party_id uuid, nombre text, cuenta text,
    concepto text, factura_id uuid, lineas jsonb, pendiente text[], nota text);
  select * into v_ya from public.conta_erp10_cobro_asiento a where a.company_id = v_c.id and a.clave = v_x.clave for update;
  -- Nada dos veces: ya tiene un asiento vivo.
  if v_ya.entry_id is not null and exists (select 1 from public.journal_entry e where e.id = v_ya.entry_id and e.status in ('propuesto', 'borrador', 'validado')) then
    return 'seguia';
  end if;
  v_entry := null; v_nota := v_x.nota; v_fid := null; v_ftotal := null; v_fnum := null; v_fcobrado := null;
  if v_x.factura_id is not null then
    select ci.id, ci.total, ci.number_text, coalesce((select sum(p.amount) from public.customer_invoice_payment p where p.invoice_id = ci.id), 0)
      into v_fid, v_ftotal, v_fnum, v_fcobrado from public.customer_invoice ci where ci.id = v_x.factura_id;
  end if;
  if v_x.lineas is not null and v_fid is not null and v_fcobrado + v_x.importe > v_ftotal then
    -- Una factura cobrada entera no lleva otro asiento de cobro.
    v_nota := format('La factura %s ya está cobrada en Sumied: no se escribe otro cobro.', v_fnum);
    v_r_que := 'seguia';
  elsif v_x.lineas is not null then
    for v_l in select * from jsonb_array_elements(v_x.lineas) loop
      perform public._conta_cobro_cuenta(v_c.id, v_l->>'cuenta',
        case when v_l->>'cuenta' like '430%' then coalesce(v_x.nombre, 'Cliente') when v_x.clase in ('tarjeta', 'abono_tpv') and (v_l->>'haber')::numeric > 0 then 'TPV'
             else 'Banco' end, p_quien);
    end loop;
    v_r := public._journal_entry_proponer(v_c.id,
      jsonb_build_object('series', 4, 'fecha', v_x.fecha, 'source_type', 'customer_payment',
        'source_id', md5(v_c.id::text || ':x36:' || v_x.clave)::uuid, 'concepto', v_x.concepto, 'party_id', v_x.party_id, 'confianza', 'seguro',
        'porque', case v_x.clase when 'banco' then 'Cobro por el banco de una factura de Sumied (X36).'
          when 'tarjeta' then 'Cobro con tarjeta de una factura de Sumied (X36).' when 'abono_tpv' then 'Abono del TPV en el banco (X36).'
          else 'Cobro de una factura que ya existía (X36).' end),
      v_x.lineas, null, p_quien, auth.uid());
    v_entry := (v_r->>'id')::uuid;
    -- El cobro, apuntado en su factura con este asiento: ningún otro camino la vuelve a cobrar.
    if v_fid is not null then
      perform public.conta_venta_cobrar(v_fid, v_x.fecha, v_x.importe, case v_x.clase when 'tarjeta' then 'Tarjeta' else 'Banco' end,
        'X36 ' || v_x.clave, p_quien);
      update public.customer_invoice_payment p set entry_id = v_entry where p.invoice_id = v_fid and p.note = 'X36 ' || v_x.clave and p.entry_id is null;
    end if;
    v_r_que := 'preparado';
  elsif v_nota is not null and cardinality(v_x.pendiente) = 0 then
    v_r_que := 'seguia';
  else
    v_r_que := 'pendiente';
  end if;
  insert into public.conta_erp10_cobro_asiento (company_id, account_id, clave, clase, fecha, importe, party_id, nombre, cuenta, concepto, factura_id,
                                                entry_id, pendiente, nota, preparado_en, preparado_por_nombre)
  values (v_c.id, v_c.account_id, v_x.clave, v_x.clase, v_x.fecha, v_x.importe, v_x.party_id, v_x.nombre, v_x.cuenta, v_x.concepto, v_x.factura_id,
          v_entry, v_x.pendiente, v_nota, now(), p_quien)
  on conflict (company_id, clave) do update set clase = excluded.clase, fecha = excluded.fecha, importe = excluded.importe, party_id = excluded.party_id,
    nombre = excluded.nombre, cuenta = excluded.cuenta, concepto = excluded.concepto, factura_id = excluded.factura_id, entry_id = excluded.entry_id,
    pendiente = excluded.pendiente, nota = excluded.nota, preparado_en = excluded.preparado_en, preparado_por_nombre = excluded.preparado_por_nombre;
  return v_r_que;
end $$;
revoke all on function public._conta_x36_cobro_preparar_uno(uuid, jsonb, text) from public, anon, authenticated;

create or replace function public.conta_x36_cobros_preparar(p_company uuid, p_mes date, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_c public.company; v_quien text; v_x record; v_que text; v_preparados int := 0; v_seguian int := 0; v_pendientes int := 0;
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
    v_que := public._conta_x36_cobro_preparar_uno(v_c.id, to_jsonb(v_x), v_quien);
    v_preparados := v_preparados + (v_que = 'preparado')::int; v_seguian := v_seguian + (v_que = 'seguia')::int; v_pendientes := v_pendientes + (v_que = 'pendiente')::int;
  end loop;

  return jsonb_build_object('preparados', v_preparados, 'ya_estaban', v_seguian, 'pendientes', v_pendientes,
    'texto', format('%s preparados · %s ya estaban · %s en «Pendiente de revisar».', v_preparados, v_seguian, v_pendientes));
end $$;

create or replace function public._conta_gc_asiento_preparar_uno(p_company uuid, p_x jsonb, p_quien text)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_c public.company; v_x record; v_f record; v_rf record; v_parte numeric; v_l jsonb; v_ya public.conta_gc_asiento; v_r jsonb; v_entry uuid;
  v_nota text; v_pend text[]; v_ya_pago uuid; v_ya_hay boolean; v_pla text; v_p record; v_r_que text;
begin
  select * into strict v_c from public.company where id = p_company;
  select coalesce(nullif(a.cuenta_plataforma, ''), '57200002') into v_pla from (select 1) u left join public.conta_gestoria_ajustes a on a.company_id = v_c.id;
  select * into v_x from jsonb_to_record(p_x) as x(clase text, gc_id text, fecha date, importe numeric, party_id uuid, nombre text, cuenta text,
    concepto text, lineas jsonb, pendiente text[]);
  select * into v_ya from public.conta_gc_asiento a where a.company_id = v_c.id and a.clase = v_x.clase and a.gc_id = v_x.gc_id for update;
  -- Ya tiene un asiento vivo: no se escribe otro (nada dos veces).
  if v_ya.entry_id is not null and exists (select 1 from public.journal_entry e where e.id = v_ya.entry_id and e.status in ('propuesto', 'borrador', 'validado')) then
    return 'seguia';
  end if;
  v_entry := null; v_nota := null;
  -- A20l · Sin factura (un ingreso en el banco, o un cobro sin cliente) v_f queda con sus campos a nulo, no «sin asignar».
  select null::uuid as id, null::text as numero, null::numeric as cobrado, null::numeric as total into v_f;
  if v_x.clase = 'cobro' and v_x.party_id is not null then
    select * into v_f from public._conta_gc_factura_de_cobro(v_c.id, v_x.gc_id);
  end if;
  -- A20p · La factura de otro cliente que este cobro paga también (reparto), y su parte: su total.
  select null::uuid as id, null::text as numero, null::numeric as cobrado, null::numeric as total into v_rf;
  if v_x.clase = 'cobro' then
    select * into v_rf from public._conta_gc_factura_de_cobro(v_c.id, v_x.gc_id || ':reparto');
  end if;
  v_parte := case when v_rf.id is null then 0 else v_rf.total end;
  v_pend := v_x.pendiente; v_ya_hay := false; v_ya_pago := null;
  -- A20o · Un cobro devuelto que no se facturó, y su devolución: se apuntan (el dinero entró y salió de GoCardless),
  -- pero no son cobros de ninguna factura, y no cuentan en el cuadre con lo facturado.
  if v_x.clase in ('cobro', 'devolucion') and v_f.id is null
     -- A31 · Devuelto: retrocedido (charged_back) o fallido después de cobrado (devuelto_el).
     and exists (select 1 from public.conta_gc_cobro c where c.company_id = v_c.id and c.gc_id = v_x.gc_id
                   and (c.estado = 'charged_back' or (c.estado not in ('confirmed', 'paid_out') and c.devuelto_el is not null)))
     and not exists (select 1 from public.conta_gc_cobro_factura cf where cf.company_id = v_c.id and cf.gc_id = v_x.gc_id) then
    v_nota := 'Cobro devuelto por GoCardless, sin factura: se anula con su devolución y no cuenta en el cuadre con lo facturado.';
  end if;
  if cardinality(v_pend) = 0 and v_f.id is not null then
    -- Este cobro, ¿ya está apuntado en su factura? (por «Preparar», o por el G05: «Domiciliación SEPA <cobro>»)
    select p.entry_id, true into v_ya_pago, v_ya_hay from public.customer_invoice_payment p
     where p.invoice_id = v_f.id and p.note in ('GoCardless ' || v_x.gc_id, 'Domiciliación SEPA ' || v_x.gc_id)
     order by p.created_at limit 1;
    v_ya_hay := coalesce(v_ya_hay, false);
    if not v_ya_hay and v_f.cobrado + (v_x.importe - v_parte) > v_f.total then
      -- Una factura queda cobrada cuando la suma de sus cobros llega a su total: este no cabe. No se adivina: se dice.
      v_pend := v_pend || format('La factura %s ya está cobrada entera (%s de %s €): este cobro pasa de su total',
        v_f.numero, translate(to_char(v_f.cobrado, 'FM999G999G990D00'), ',.', '.,'), translate(to_char(v_f.total, 'FM999G999G990D00'), ',.', '.,'));
    end if;
  end if;
  if v_ya_hay then
    -- Un cobro, un asiento: la fila señala el que ya tiene.
    v_entry := v_ya_pago;
    v_nota := format('El cobro ya está apuntado en la factura %s: %s y no se escribe otro.', v_f.numero,
      case when v_entry is null then 'no lleva asiento aquí' else 'tiene su asiento' end);
    v_r_que := 'seguia';
  elsif cardinality(v_pend) = 0 then
    perform public._conta_cobro_cuenta(v_c.id, v_pla, 'Plataforma GoCardless', p_quien);
    if v_x.clase in ('cobro', 'devolucion') then perform public._conta_cobro_cuenta(v_c.id, v_x.cuenta, coalesce(v_x.nombre, 'Cliente'), p_quien); end if;
    -- A20p · La 430 del otro cliente del reparto, si aún no está.
    for v_l in select l from jsonb_array_elements(v_x.lineas) l where l->>'cuenta' not in (v_pla, coalesce(v_x.cuenta, '')) loop
      perform public._conta_cobro_cuenta(v_c.id, v_l->>'cuenta',
        coalesce((select p.name from public.party p where p.id = (v_l->>'tercero_id')::uuid), 'Cliente'), p_quien);
    end loop;
    if v_x.clase = 'ingreso' then perform public._conta_cobro_cuenta(v_c.id, v_x.cuenta, 'Banco', p_quien); end if;
    v_r := public._journal_entry_proponer(v_c.id,
      jsonb_build_object('series', 4, 'fecha', v_x.fecha, 'source_type', 'customer_payment',
        'source_id', md5(v_c.id::text || ':' || v_x.clase || ':' || v_x.gc_id)::uuid, 'concepto', v_x.concepto,
        'party_id', v_x.party_id, 'confianza', 'seguro',
        'porque', case v_x.clase when 'cobro' then 'Cobro de GoCardless (X33).' when 'devolucion' then 'Devolución de GoCardless (A20o).' else 'Ingreso de GoCardless en el banco (X33).' end),
      v_x.lineas, null, p_quien, auth.uid());
    v_entry := (v_r->>'id')::uuid;
    -- El cobro, apuntado en su factura con este asiento: ningún otro camino la vuelve a cobrar.
    if v_f.id is not null then
      perform public.conta_venta_cobrar(v_f.id, v_x.fecha, v_x.importe - v_parte, 'GoCardless', 'GoCardless ' || v_x.gc_id, p_quien);
      update public.customer_invoice_payment p set entry_id = v_entry
       where p.invoice_id = v_f.id and p.note = 'GoCardless ' || v_x.gc_id and p.entry_id is null;
    end if;
    -- A31 · La devolución de un cobro con factura: cada factura que cobró (la suya y la del reparto) vuelve a «Por cobrar»
    -- con un cobro en negativo atado a este asiento, como un recibo devuelto (conta_recibo_devuelto). El cobro del mes en
    -- que se cobró no se toca.
    if v_x.clase = 'devolucion' then
      for v_p in
        select p.invoice_id, p.note, p.amount, ci.number_text from public.customer_invoice_payment p
          join public.customer_invoice ci on ci.id = p.invoice_id
         where p.company_id = v_c.id and p.amount > 0
           and p.note in ('GoCardless ' || v_x.gc_id, 'GoCardless ' || v_x.gc_id || ':reparto', 'Domiciliación SEPA ' || v_x.gc_id)
         order by p.created_at
      loop
        update public.customer_invoice_payment p set entry_id = v_entry
         where p.invoice_id = v_p.invoice_id and p.note = v_p.note || ' · devuelto';
        if not found then
          insert into public.customer_invoice_payment (account_id, company_id, invoice_id, paid_on, amount, method, note, entry_id, created_by, created_by_name)
          values (v_c.account_id, v_c.id, v_p.invoice_id, v_x.fecha, -v_p.amount, 'GoCardless', v_p.note || ' · devuelto', v_entry, auth.uid(), p_quien);
          perform public._conta_venta_evento(v_p.invoice_id, 'cobro_devuelto',
            format('GoCardless devolvió el cobro de %s el %s. La factura vuelve a «Por cobrar».',
              translate(to_char(v_p.amount, 'FM999G999G990D00'), ',.', '.,') || ' €', to_char(v_x.fecha, 'DD/MM/YYYY')),
            jsonb_build_object('gc_id', v_x.gc_id, 'asiento', v_entry), p_quien);
        end if;
      end loop;
    end if;
    -- A20p · Y la factura del reparto, cobrada con su parte, con el mismo asiento.
    if v_rf.id is not null and not exists (select 1 from public.customer_invoice_payment p
                                            where p.invoice_id = v_rf.id and p.note = 'GoCardless ' || v_x.gc_id || ':reparto') then
      perform public.conta_venta_cobrar(v_rf.id, v_x.fecha, v_parte, 'GoCardless', 'GoCardless ' || v_x.gc_id || ':reparto', p_quien);
      update public.customer_invoice_payment p set entry_id = v_entry
       where p.invoice_id = v_rf.id and p.note = 'GoCardless ' || v_x.gc_id || ':reparto' and p.entry_id is null;
    end if;
    v_r_que := 'preparado';
  else
    v_r_que := 'pendiente';
  end if;
  insert into public.conta_gc_asiento (company_id, account_id, clase, gc_id, fecha, importe, nombre, cuenta, concepto, entry_id, pendiente,
                                       preparado_en, preparado_por_nombre, factura_id, nota)
  values (v_c.id, v_c.account_id, v_x.clase, v_x.gc_id, v_x.fecha, v_x.importe, v_x.nombre, v_x.cuenta, v_x.concepto, v_entry, v_pend,
          now(), p_quien, v_f.id, v_nota)
  on conflict (company_id, clase, gc_id) do update set fecha = excluded.fecha, importe = excluded.importe, nombre = excluded.nombre,
    cuenta = excluded.cuenta, concepto = excluded.concepto, entry_id = excluded.entry_id, pendiente = excluded.pendiente,
    preparado_en = excluded.preparado_en, preparado_por_nombre = excluded.preparado_por_nombre,
    factura_id = excluded.factura_id, nota = excluded.nota;
  return v_r_que;
end $$;
revoke all on function public._conta_gc_asiento_preparar_uno(uuid, jsonb, text) from public, anon, authenticated;

create or replace function public.conta_gc_asientos_preparar(p_company uuid, p_mes date, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_c public.company;
  v_quien text;
  v_x record;
  v_que text;
  v_preparados int := 0; v_seguian int := 0; v_pendientes int := 0;
begin
  select * into v_c from public.company where id = p_company;
  if v_c.id is null or not public.belongs_to_account(v_c.account_id) then
    raise exception 'Esa empresa no está.' using errcode = 'P0002';
  end if;
  if not public.current_user_is_admin_of(v_c.account_id) then
    raise exception 'Solo un administrador de la cuenta prepara los asientos de GoCardless.' using errcode = '42501';
  end if;
  if p_mes is null then raise exception 'Falta el mes.' using errcode = '22023'; end if;
  v_quien := nullif(btrim(coalesce(p_quien_nombre, public.conta_nombre_actor(), '')), '');
  perform pg_advisory_xact_lock(hashtextextended('conta_gc_asientos:' || v_c.id::text || ':' || to_char(p_mes, 'YYYY-MM'), 0));

  for v_x in select * from public._conta_gc_asientos_plan(v_c.id, p_mes) loop
    v_que := public._conta_gc_asiento_preparar_uno(v_c.id, to_jsonb(v_x), v_quien);
    v_preparados := v_preparados + (v_que = 'preparado')::int; v_seguian := v_seguian + (v_que = 'seguia')::int; v_pendientes := v_pendientes + (v_que = 'pendiente')::int;
  end loop;

  return jsonb_build_object('preparados', v_preparados, 'ya_estaban', v_seguian, 'pendientes', v_pendientes,
    'texto', format('%s preparados · %s ya estaban · %s en «Pendiente de revisar».', v_preparados, v_seguian, v_pendientes));
end $$;
-- ── 3 · La 430 de un cliente sin código: la de sus facturas, si es una sola ─────────────────────────────────────────────
create or replace function public._conta_x36_cuenta_cliente(p_company uuid, p_party uuid)
returns text language plpgsql stable security definer set search_path = public as $$
declare v_pre text; v_d int; v_cod int;
begin
  if p_party is null then return null; end if;
  select coalesce(nullif(a.prefijo_cliente, ''), '430') into v_pre from (select 1) x left join public.conta_gestoria_ajustes a on a.company_id = p_company;
  select length(a.code) into v_d from public.company_account a where a.company_id = p_company limit 1;
  v_d := coalesce(v_d, 8);
  select c.codigo_cliente into v_cod from public.conta_cobro_cliente c where c.company_id = p_company and c.party_id = p_party;
  -- ESP7 · Sin código en su ficha, pero con facturas de Sumied en una sola 430: su cobro va a esa misma.
  if v_cod is null then
    return (select min(a.code) from public.customer_invoice ci
              join public.journal_line l on l.entry_id = ci.entry_id and l.debit > 0
              join public.company_account a on a.id = l.company_account_id and a.code like v_pre || '%'
             where ci.company_id = p_company and ci.party_id = p_party and ci.status = 'emitida' and ci.import_run_id is null
            having count(distinct a.code) = 1);
  end if;
  if v_cod <= 0 or length(v_cod::text) > v_d - length(v_pre) then return null; end if;
  return v_pre || lpad(v_cod::text, v_d - length(v_pre), '0');
end $$;

-- ── 4 · El freno ────────────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public._conta_erp10_factura_frenada(p_company uuid, p_entry uuid)
returns boolean
language plpgsql
stable security definer
set search_path to 'public'
as $function$
declare v_mes date; v_prueba boolean; v_sin_pdf boolean;
begin
  -- ESP3 · Lo que ya salió a ERP10 no está frenado (y no hay que calcular nada de su mes).
  if exists (select 1 from public.conta_erp10_salida_partida p where p.entry_id = p_entry and p.company_id = p_company and p.estado = 'salida') then return false; end if;
  -- ESP7 · Con «cobros al día», el cobro que soltó la pasada de cada hora no espera a nadie.
  if exists (select 1 from public.conta_erp10_salida_empresa z where z.company_id = p_company and z.cobros_al_dia)
     and (exists (select 1 from public.conta_gc_asiento g where g.entry_id = p_entry and g.company_id = p_company and g.al_dia)
       or exists (select 1 from public.conta_erp10_cobro_asiento a where a.entry_id = p_entry and a.company_id = p_company and a.al_dia)) then return false; end if;
  -- Una factura de Sumied de «Facturar el mes» (de noviembre de 2026 en adelante). La de prueba no sale nunca.
  select (e.mes || '-01')::date, e.prueba into v_mes, v_prueba
    from public.customer_invoice ci join public.conta_factura_sumied_emitida e on e.invoice_id = ci.id and e.company_id = ci.company_id
   where ci.entry_id = p_entry and ci.company_id = p_company and e.mes >= '2026-11' limit 1;
  if v_prueba then return true; end if;
  if v_mes is null then   -- una simplificada (serie S)
    select (s.mes || '-01')::date into v_mes
      from public.customer_invoice ci join public.conta_qbo_simplificada_emitida s on s.invoice_id = ci.id and s.company_id = ci.company_id
     where ci.entry_id = p_entry and ci.company_id = p_company and s.mes >= '2026-11' limit 1;
  end if;
  -- ESP1 · Con «facturas al emitir», la factura espera a su PDF y a nada más. Los cobros siguen esperando al cuadre (abajo).
  select ci.pdf_path is null into v_sin_pdf
    from public.customer_invoice ci
    join public.conta_erp10_salida_empresa z on z.company_id = ci.company_id and z.facturas_al_emitir
   where ci.entry_id = p_entry and ci.company_id = p_company limit 1;
  if v_sin_pdf then return true; end if;
  if v_sin_pdf is not null and v_mes is not null then return false; end if;
  if v_mes is null then
    select date_trunc('month', a.fecha)::date into v_mes from public.conta_erp10_cobro_asiento a where a.entry_id = p_entry and a.company_id = p_company limit 1;
  end if;
  if v_mes is null then   -- un suplido recibido (R23m)
    select date_trunc('month', e.entry_date)::date into v_mes from public.journal_entry e
     where e.id = p_entry and e.company_id = p_company and e.entry_date >= date '2026-11-01'
       and exists (select 1 from public._conta_x36_suplidos(p_company, e.entry_date) s where s.entry_id = e.id);
  end if;
  if v_mes is null then
    select date_trunc('month', g.fecha)::date into v_mes from public.conta_gc_asiento g
     where g.entry_id = p_entry and g.company_id = p_company and g.fecha >= date '2026-11-01'
       and exists (select 1 from public._conta_x36_facturas(g.company_id, g.fecha) f)
     limit 1;
  end if;
  if v_mes is not null then return not public._conta_x36_cuadra(p_company, v_mes); end if;
  return exists (select 1 from public.conta_erp10_facturas_fuera f where f.company_id = p_company and f.encendido)
     and (exists (select 1 from public.supplier_invoice si where si.journal_entry_id = p_entry and si.company_id = p_company)
       or exists (select 1 from public.customer_invoice ci where ci.entry_id = p_entry and ci.company_id = p_company));
end $function$;

-- ── 5 · Cada cobro, su movimiento ───────────────────────────────────────────────────────────────────────────────────────
-- El movimiento del banco («mov:<id>») o el pago con tarjeta («tpv:<cuándo>|<importe>») de donde sale la línea de un cobro.
create or replace function public._conta_x36_clave_base(p_company uuid, p_clave text)
returns text language sql stable security definer set search_path = public as $$
  select coalesce(substring(k from 'mov:[0-9a-f-]{36}'), substring(k from 'tpv:[^|]+[|][0-9.]+'))
    from (select case when p_clave ~ '(mov|tpv):' then p_clave
                      when p_clave like 'cobro:%' then (select i.origen_clave from public.conta_cegid_incidencia i
                             where i.company_id = p_company and i.gc_cobro_id = substring(p_clave from 7) and i.estado = 'mandada' and i.origen_clave is not null
                             order by i.mandada_at desc nulls last limit 1) end as k) x $$;
revoke all on function public._conta_x36_clave_base(uuid, text) from public, anon, authenticated;

create or replace function public._conta_factura_su_430(p_invoice uuid)
returns text language sql stable security definer set search_path = public as $$
  select a.code from public.customer_invoice ci join public.journal_line l on l.entry_id = ci.entry_id join public.company_account a on a.id = l.company_account_id
   where ci.id = p_invoice and a.code like '43%' and l.debit > 0 order by l.position limit 1 $$;
revoke all on function public._conta_factura_su_430(uuid) from public, anon, authenticated;

-- ── 6 · Soltar uno: preparado, validado y marcado, o nada (quien llama lo deshace) ──────────────────────────────────────
-- Con el código ESP7E: no es un fallo, es que no lleva asiento (la factura ya estaba cobrada). Lo demás es un fallo.
create or replace function public._conta_x36_cobro_soltar(p_company uuid, p_x jsonb, p_quien text)
returns void language plpgsql security definer set search_path = public as $$
declare v_a public.conta_erp10_cobro_asiento; v_estado text;
begin
  perform public._conta_x36_cobro_preparar_uno(p_company, p_x, p_quien);
  select * into v_a from public.conta_erp10_cobro_asiento a where a.company_id = p_company and a.clave = p_x->>'clave';
  select e.status into v_estado from public.journal_entry e where e.id = v_a.entry_id and e.company_id = p_company;
  if v_estado is null or v_estado not in ('propuesto', 'borrador', 'validado') then
    raise exception '%', coalesce(nullif(array_to_string(v_a.pendiente, ' · '), ''), v_a.nota, 'No lleva asiento.') using errcode = 'ESP7E';
  end if;
  if v_estado <> 'validado' then perform public._journal_entry_validar(v_a.entry_id, p_quien); end if;
  update public.conta_erp10_cobro_asiento a set al_dia = true where a.company_id = p_company and a.clave = v_a.clave and not a.al_dia;
end $$;
revoke all on function public._conta_x36_cobro_soltar(uuid, jsonb, text) from public, anon, authenticated;

create or replace function public._conta_gc_asiento_soltar(p_company uuid, p_x jsonb, p_quien text)
returns void language plpgsql security definer set search_path = public as $$
declare v_a public.conta_gc_asiento; v_estado text;
begin
  perform public._conta_gc_asiento_preparar_uno(p_company, p_x, p_quien);
  select * into v_a from public.conta_gc_asiento a where a.company_id = p_company and a.clase = p_x->>'clase' and a.gc_id = p_x->>'gc_id';
  select e.status into v_estado from public.journal_entry e where e.id = v_a.entry_id and e.company_id = p_company;
  if v_estado is null or v_estado not in ('propuesto', 'borrador', 'validado') then
    raise exception '%', coalesce(nullif(array_to_string(v_a.pendiente, ' · '), ''), v_a.nota, 'No lleva asiento.') using errcode = 'ESP7E';
  end if;
  if v_estado <> 'validado' then perform public._journal_entry_validar(v_a.entry_id, p_quien); end if;
  update public.conta_gc_asiento a set al_dia = true where a.company_id = p_company and a.clase = v_a.clase and a.gc_id = v_a.gc_id and not a.al_dia;
end $$;
revoke all on function public._conta_gc_asiento_soltar(uuid, jsonb, text) from public, anon, authenticated;

-- ── 7 · Los de banco y tarjeta de un mes ────────────────────────────────────────────────────────────────────────────────
create or replace function public._conta_x36_cobros_al_dia(p_company uuid, p_mes date, p_quien text, p_hasta timestamptz)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_ini date := date_trunc('month', p_mes)::date; v_plan jsonb; v_g record; v_f jsonb; v_x jsonb; v_msg text; v_cod text; v_mal text; v_falta boolean;
  v_n int := 0; v_t numeric := 0; v_fallos jsonb := '[]'::jsonb; v_sigue boolean := false;
begin
  perform pg_advisory_xact_lock(hashtextextended('conta_x36_cobros:' || p_company::text || ':' || to_char(p_mes, 'YYYY-MM'), 0));
  select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) into v_plan from public._conta_x36_cobros_plan(p_company, v_ini) x;
  -- Como al preparar: lo que ya no está en el plan y no llegó a tener asiento, fuera de la lista.
  delete from public.conta_erp10_cobro_asiento a
   where a.company_id = p_company and a.entry_id is null and a.fecha >= v_ini and a.fecha < (v_ini + interval '1 month')::date
     and not exists (select 1 from jsonb_array_elements(v_plan) x where x->>'clave' = a.clave);

  -- Por movimiento, entero o nada: lo que se sabe de quién es (más lo que ya tenga asiento, también de otro mes) tiene que sumar justo lo
  -- que entró. Así no sale un trozo de un cobro, ni dos veces el mismo.
  for v_g in
    with vivas as materialized (
      select a.clave, a.importe, a.al_dia, e.status, public._conta_x36_clave_base(p_company, a.clave) as base
        from public.conta_erp10_cobro_asiento a join public.journal_entry e on e.id = a.entry_id and e.status in ('propuesto', 'borrador', 'validado')
       where a.company_id = p_company and a.clase <> 'abono_tpv' and a.fecha >= v_ini - interval '3 months'
    ), filas as (
      select x, x->>'clave' as clave, (x->>'importe')::numeric as importe, public._conta_x36_clave_base(p_company, x->>'clave') as base, v.clave is not null as viva,
             coalesce(v.al_dia and v.status = 'validado', false) as ya,
             case when jsonb_typeof(x->'lineas') = 'array' then
               case when x->>'factura_id' is not null and public._conta_factura_su_430((x->>'factura_id')::uuid) is distinct from x->>'cuenta'
                    then 'La 430 del cliente no es la de su factura' end
             when v.clave is not null and x->>'nota' is not null and jsonb_array_length(coalesce(x->'pendiente', '[]'::jsonb)) = 0 then null
             else 'no' end as mal
        from jsonb_array_elements(v_plan) x left join vivas v on v.clave = x->>'clave'
       where x->>'clase' <> 'abono_tpv'
    ), grupos as (
      select coalesce(f.base, f.clave) as grupo, f.base,
             jsonb_agg(jsonb_build_object('x', f.x, 'viva', f.viva, 'ya', f.ya, 'mal', f.mal) order by f.clave) as lineas,
             coalesce(sum(f.importe) filter (where f.viva or f.mal is null), 0)
               + coalesce((select sum(v.importe) from vivas v where v.base = f.base and not exists (select 1 from filas o where o.clave = v.clave)), 0) as sabido,
             bool_or(f.viva and f.mal is not null) as viva_mal, bool_and(f.ya or f.mal = 'no') and bool_or(f.ya) as ya, min((f.x->>'fecha')::date) as fecha
        from filas f group by 1, 2
    )
    select g.*, case when g.base like 'mov:%' then (select m.amount from public.bank_movement m where m.company_id = p_company and m.id::text = substring(g.base from 5))
                     when g.base like 'tpv:%' then split_part(g.base, '|', 2)::numeric end as entro
      from grupos g order by g.fecha, g.grupo
  loop
    if clock_timestamp() > p_hasta then v_sigue := true; exit; end if;
    v_falta := v_g.entro is null or v_g.sabido <> v_g.entro or v_g.viva_mal;
    if not v_falta then
      -- Está entero: lo que la relación repita como «pendiente» de este movimiento sobra.
      delete from public.conta_erp10_cobro_asiento a using jsonb_array_elements(v_g.lineas) f
       where a.company_id = p_company and a.entry_id is null and a.clave = f->'x'->>'clave' and f->>'mal' is not null;
      if v_g.ya then continue; end if;
      begin
        for v_f in select f from jsonb_array_elements(v_g.lineas) f where f->>'mal' is null loop perform public._conta_x36_cobro_soltar(p_company, v_f->'x', p_quien); end loop;
        v_n := v_n + (select count(*) from jsonb_array_elements(v_g.lineas) f where f->>'mal' is null and not (f->>'ya')::boolean);
        v_t := v_t + (select coalesce(sum((f->'x'->>'importe')::numeric), 0) from jsonb_array_elements(v_g.lineas) f where f->>'mal' is null and not (f->>'ya')::boolean);
        continue;
      exception when others then
        get stacked diagnostics v_msg = message_text, v_cod = returned_sqlstate;
        if v_cod <> 'ESP7E' then v_fallos := v_fallos || jsonb_build_object('concepto', v_g.lineas->0->'x'->>'concepto', 'importe', v_g.entro, 'porque', v_msg); end if;
      end;
      v_mal := v_msg;
    else
      v_mal := case when v_g.entro is null then 'No encuentro el movimiento del banco de este cobro'
                    when v_g.sabido = v_g.entro then 'Parte de este movimiento ya tiene un asiento que no encaja con lo que se sabe ahora: hay que mirarlo'
                    else format('Entraron %s € y se sabe de quién son %s: espera a que esté entero', translate(to_char(v_g.entro, 'FM999G999G990D00'), ',.', '.,'),
                                translate(to_char(v_g.sabido, 'FM999G999G990D00'), ',.', '.,')) end;
    end if;
    -- Espera: a «Pendiente de revisar», con su porqué. Lo que ya tenía asiento se queda como estaba.
    for v_f in select f from jsonb_array_elements(v_g.lineas) f where not (f->>'viva')::boolean loop
      v_x := v_f->'x';
      if jsonb_typeof(v_x->'lineas') = 'array' then
        v_x := v_x || jsonb_build_object('lineas', null, 'pendiente', jsonb_build_array(coalesce(v_f->>'mal', v_mal)));
      end if;
      perform public._conta_x36_cobro_preparar_uno(p_company, v_x, p_quien);
    end loop;
  end loop;

  -- El abono del TPV: cuando se saben los pagos con tarjeta que trae, suman justo el abono y han salido todos.
  for v_x in select x from jsonb_array_elements(v_plan) x where x->>'clase' = 'abono_tpv' order by x->>'fecha', x->>'clave' loop
    exit when v_sigue;
    if clock_timestamp() > p_hasta then v_sigue := true; exit; end if;
    continue when exists (select 1 from public.conta_erp10_cobro_asiento a join public.journal_entry e on e.id = a.entry_id and e.status = 'validado'
                           where a.company_id = p_company and a.clave = v_x->>'clave' and a.al_dia);
    if jsonb_typeof(v_x->'lineas') = 'array' then
      select sum(t.importe) = (v_x->>'importe')::numeric and bool_and(exists (
               select 1 from public.conta_erp10_cobro_asiento a
                where a.company_id = p_company and a.al_dia and a.fecha >= v_ini - interval '3 months'
                  and public._conta_x36_clave_base(p_company, a.clave) = 'tpv:' || to_char(t.pagado_en at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') || '|' || to_char(t.importe, 'FM999999990.00')))
        into v_falta from public.conta_banco_cobro_tarjeta t where t.company_id = p_company and t.movement_id::text = substring(v_x->>'clave' from 7);
      if v_falta then
        begin
          perform public._conta_x36_cobro_soltar(p_company, v_x, p_quien);
          v_n := v_n + 1; v_t := v_t + (v_x->>'importe')::numeric;
          continue;
        exception when others then
          get stacked diagnostics v_msg = message_text;
          v_fallos := v_fallos || jsonb_build_object('concepto', v_x->>'concepto', 'importe', (v_x->>'importe')::numeric, 'porque', v_msg);
        end;
      else
        v_msg := 'Falta saber qué pagos con tarjeta trae este abono, o alguno espera todavía';
      end if;
      v_x := v_x || jsonb_build_object('lineas', null, 'pendiente', jsonb_build_array(v_msg));
    end if;
    perform public._conta_x36_cobro_preparar_uno(p_company, v_x, p_quien);
  end loop;
  return jsonb_build_object('n', v_n, 'importe', v_t, 'fallos', v_fallos, 'sigue', v_sigue);
end $$;
revoke all on function public._conta_x36_cobros_al_dia(uuid, date, text, timestamptz) from public, anon, authenticated;

-- ── 8 · Los de GoCardless de un mes ─────────────────────────────────────────────────────────────────────────────────────
create or replace function public._conta_gc_cobros_al_dia(p_company uuid, p_mes date, p_quien text, p_hasta timestamptz)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_ini date := date_trunc('month', p_mes)::date; v_r record; v_x jsonb; v_msg text; v_cod text; v_mal text; v_no boolean; v_f uuid; v_c record; v_viva boolean;
  v_n int := 0; v_t numeric := 0; v_fallos jsonb := '[]'::jsonb; v_sigue boolean := false;
begin
  perform pg_advisory_xact_lock(hashtextextended('conta_gc_asientos:' || p_company::text || ':' || to_char(p_mes, 'YYYY-MM'), 0));
  -- Los cobros antes que sus devoluciones. El ingreso de la liquidación en el banco lo hace Bancos.
  for v_r in select to_jsonb(x) as x, x.clase, x.gc_id, x.importe, x.concepto, x.cuenta, cardinality(x.pendiente) = 0 as limpio
               from public._conta_gc_asientos_plan(p_company, v_ini) x where x.clase in ('cobro', 'devolucion') order by x.clase, x.fecha, x.gc_id
  loop
    if clock_timestamp() > p_hasta then v_sigue := true; exit; end if;
    select a.al_dia and e.status = 'validado' as ya, e.id is not null as viva into v_c
      from public.conta_gc_asiento a left join public.journal_entry e on e.id = a.entry_id and e.status in ('propuesto', 'borrador', 'validado')
     where a.company_id = p_company and a.clase = v_r.clase and a.gc_id = v_r.gc_id;
    continue when v_c.ya;
    v_viva := coalesce(v_c.viva, false); v_x := v_r.x; v_mal := null; v_no := false;
    select c.estado, c.fecha, c.devuelto_el into v_c from public.conta_gc_cobro c where c.company_id = p_company and c.gc_id = v_r.gc_id;
    if v_r.clase = 'cobro' then
      select f.id into v_f from public._conta_gc_factura_de_cobro(p_company, v_r.gc_id) f;
      if v_f is null then v_no := v_c.estado not in ('confirmed', 'paid_out');   -- devuelto y sin facturar: ni entró ni sale
        if not v_no and v_r.limpio then v_mal := 'Sin factura atada'; end if;
      elsif v_r.limpio and public._conta_factura_su_430(v_f) is distinct from v_r.cuenta then v_mal := 'La 430 del cliente no es la de su factura'; end if;
    elsif not exists (select 1 from public.conta_gc_asiento a join public.journal_entry e on e.id = a.entry_id and e.status = 'validado'
                       where a.company_id = p_company and a.clase = 'cobro' and a.gc_id = v_r.gc_id
                         and (a.al_dia or exists (select 1 from public.conta_erp10_salida_partida p where p.entry_id = e.id and p.company_id = p_company and p.estado = 'salida'))) then
      -- La devolución de un cobro que no salió de Sumied: si es de cuando la contabilidad era de ERP10, la tiene que mirar alguien.
      if v_c.fecha < date '2026-11-01' then v_mal := 'Su cobro es de antes de noviembre de 2026 y está solo en ERP10: apunta allí la devolución';
      else v_no := true; end if;
    end if;
    if v_no then
      delete from public.conta_gc_asiento a where a.company_id = p_company and a.clase = v_r.clase and a.gc_id = v_r.gc_id and a.entry_id is null;
      continue;
    end if;
    if v_r.limpio and v_mal is null then
      begin
        perform public._conta_gc_asiento_soltar(p_company, v_x, p_quien);
        v_n := v_n + 1; v_t := v_t + case v_r.clase when 'cobro' then v_r.importe else -v_r.importe end;
        continue;
      exception when others then
        get stacked diagnostics v_msg = message_text, v_cod = returned_sqlstate;
        if v_cod = 'ESP7E' then   -- la nota o el porqué los pone el propio «Preparar»
          perform public._conta_gc_asiento_preparar_uno(p_company, v_x, p_quien); continue;
        end if;
        v_fallos := v_fallos || jsonb_build_object('concepto', v_r.concepto, 'importe', v_r.importe, 'porque', v_msg); v_mal := v_msg;
      end;
    end if;
    if not v_viva then
      if v_mal is not null then v_x := v_x || jsonb_build_object('lineas', null, 'pendiente', jsonb_build_array(v_mal)); end if;
      perform public._conta_gc_asiento_preparar_uno(p_company, v_x, p_quien);
    end if;
  end loop;
  return jsonb_build_object('n', v_n, 'importe', v_t, 'fallos', v_fallos, 'sigue', v_sigue);
end $$;
revoke all on function public._conta_gc_cobros_al_dia(uuid, date, text, timestamptz) from public, anon, authenticated;

-- ── 9 · La pasada de una empresa y la de todas ──────────────────────────────────────────────────────────────────────────
create or replace function public.conta_erp10_cobros_al_dia(p_company uuid, p_segundos int default 8)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_z public.conta_erp10_salida_empresa; v_claims text; v_activa text; v_mes date; v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_hasta timestamptz;
  v_r jsonb; v_n int := 0; v_t numeric := 0; v_fallos jsonb := '[]'::jsonb; v_sigue boolean := false; v_esperan int; v_espera_t numeric; v_i int;
  v_quien constant text := 'Sumied (cobros al día)';
begin
  select * into v_z from public.conta_erp10_salida_empresa z where z.company_id = p_company;
  if v_z.company_id is null or not v_z.encendida or not v_z.cobros_al_dia or v_z.cobros_al_dia_desde is null then return jsonb_build_object('hecho', false, 'motivo', 'apagado'); end if;
  if not public.cuenta_puede_salir(v_z.account_id) then return jsonb_build_object('hecho', false, 'motivo', 'cuenta de demostración'); end if;
  -- En nombre de quien lo encendió: apuntar un cobro en su factura y leer la relación del mes piden una persona de la cuenta. Un fallo lo deshace.
  v_claims := current_setting('request.jwt.claims', true); v_activa := current_setting('folvy.cuenta_activa', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_z.cobros_al_dia_por, 'role', 'authenticated')::text, true);
  perform set_config('folvy.cuenta_activa', v_z.cobros_al_dia_por::text || ':' || v_z.account_id::text, true);
  if v_z.cobros_al_dia_por is null or not public.current_user_is_admin_of(v_z.account_id) then
    raise exception 'Quien encendió los cobros al día ya no es administrador de la cuenta: vuelve a encenderlo.' using errcode = '42501';
  end if;
  v_hasta := clock_timestamp() + make_interval(secs => p_segundos);
  -- El mes en curso y los dos de antes, nunca antes de donde se encendió. Del más viejo al más nuevo.
  v_mes := greatest(date_trunc('month', v_z.cobros_al_dia_desde)::date, (date_trunc('month', v_hoy) - interval '2 months')::date, date '2026-11-01');
  while v_mes <= v_hoy and not v_sigue loop
    for v_i in 1..2 loop
      if v_i = 1 then v_r := public._conta_x36_cobros_al_dia(p_company, v_mes, v_quien, v_hasta);
      else v_r := public._conta_gc_cobros_al_dia(p_company, v_mes, v_quien, v_hasta); end if;
      v_n := v_n + (v_r->>'n')::int; v_t := v_t + (v_r->>'importe')::numeric; v_fallos := v_fallos || (v_r->'fallos'); v_sigue := v_sigue or (v_r->>'sigue')::boolean;
    end loop;
    v_mes := (v_mes + interval '1 month')::date;
  end loop;
  perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
  perform set_config('folvy.cuenta_activa', coalesce(v_activa, ''), true);
  select count(*), coalesce(sum(x.importe), 0) into v_esperan, v_espera_t from (
    -- Cada euro una vez: los de GoCardless, en su lista (los devueltos sin facturar no esperan nada); y un abono del TPV es la suma de sus pagos con tarjeta.
    select a.importe from public.conta_erp10_cobro_asiento a where a.company_id = p_company and a.entry_id is null and cardinality(a.pendiente) > 0 and a.fecha >= v_z.cobros_al_dia_desde
       and not (a.clase in ('sin_cliente', 'sin_factura') and exists (select 1 from public.conta_gc_cobro g where g.company_id = p_company and g.gc_id = substring(a.clave from length(a.clase) + 2)))
       and not (a.clase = 'abono_tpv' and exists (select 1 from public.conta_banco_cobro_tarjeta t where t.company_id = p_company and t.movement_id::text = substring(a.clave from 7)))
    union all
    select g.importe from public.conta_gc_asiento g where g.company_id = p_company and g.entry_id is null and cardinality(g.pendiente) > 0 and g.clase <> 'ingreso' and g.fecha >= v_z.cobros_al_dia_desde) x;
  v_r := jsonb_build_object('hecho', true, 'soltados', v_n, 'importe', v_t, 'esperan', v_esperan, 'importe_esperan', v_espera_t, 'fallos', v_fallos, 'sigue', v_sigue);
  update public.conta_erp10_salida_empresa z set cobros_al_dia_visto_en = now(), cobros_al_dia_resultado = v_r where z.company_id = p_company;
  return v_r;
end $$;
revoke all on function public.conta_erp10_cobros_al_dia(uuid, int) from public, anon, authenticated;
grant execute on function public.conta_erp10_cobros_al_dia(uuid, int) to service_role;

create or replace function public.conta_erp10_cobros_al_dia_todas()
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_z record; v_r jsonb; v_msg text; v_todas jsonb := '[]'::jsonb;
begin
  for v_z in select z.company_id, z.account_id, coalesce(co.trade_name, co.legal_name) as empresa from public.conta_erp10_salida_empresa z
               join public.company co on co.id = z.company_id where z.encendida and z.cobros_al_dia order by z.company_id
  loop
    v_msg := null;
    begin
      v_r := public.conta_erp10_cobros_al_dia(v_z.company_id);
      if jsonb_array_length(coalesce(v_r->'fallos', '[]'::jsonb)) > 0 then
        select string_agg(format('  • %s (%s €): %s', f->>'concepto', f->>'importe', f->>'porque'), E'\n') into v_msg
          from (select f from jsonb_array_elements(v_r->'fallos') f limit 10) x;
        v_msg := format(E'%s: %s cobros no se han podido pasar a ERP10. Se vuelve a intentar cada hora.\n\n%s', v_z.empresa, jsonb_array_length(v_r->'fallos'), v_msg);
      end if;
    exception when others then
      get stacked diagnostics v_msg = message_text;
      v_r := jsonb_build_object('hecho', false, 'motivo', v_msg);
      v_msg := format(E'%s: la pasada de cobros a ERP10 no ha podido hacerse.\n\n%s', v_z.empresa, v_msg);
    end;
    if v_msg is not null then
      perform public.encolar_alerta('cobros_sin_salir_erp10', 'Cobros que no pasan a ERP10 · ' || v_z.empresa, v_msg,
        'cobros_sin_salir_erp10-' || v_z.company_id || '-' || to_char(now() at time zone 'Europe/Madrid', 'YYYY-MM-DD'), interval '20 hours', v_z.account_id, null, null, 'critico');
    end if;
    v_todas := v_todas || (v_r || jsonb_build_object('company_id', v_z.company_id));
  end loop;
  return v_todas;
end $$;
revoke all on function public.conta_erp10_cobros_al_dia_todas() from public, anon, authenticated;
grant execute on function public.conta_erp10_cobros_al_dia_todas() to service_role;

-- ── 10 · El interruptor, para Ajustes ───────────────────────────────────────────────────────────────────────────────────
create or replace function public.conta_erp10_cobros_al_dia_poner(p_company uuid, p_encendido boolean, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_c public.company; v_z public.conta_erp10_salida_empresa;
begin
  select * into v_c from public.company where id = p_company;
  if v_c.id is null or not public.belongs_to_account(v_c.account_id) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_of(v_c.account_id) then raise exception 'Solo un administrador de la cuenta cambia lo que sale a ERP10.' using errcode = '42501'; end if;
  if p_encendido is null then raise exception 'Falta si se enciende o se apaga.' using errcode = '22023'; end if;
  select * into v_z from public.conta_erp10_salida_empresa where company_id = v_c.id for update;
  if v_z.company_id is null or not v_z.encendida then raise exception 'Primero enciende la salida a ERP10 de la empresa.' using errcode = '23514'; end if;
  if p_encendido and exists (select 1 from public.conta_erp10_libro_ingresos m where m.company_id = v_c.id and m.modo = 'libro_ingresos') then
    raise exception 'Una empresa con libro de ingresos no lleva asientos de cobro.' using errcode = '23514';
  end if;
  if p_encendido then
    -- Encendido otra vez, sigue desde donde empezó; la primera vez, desde el día 1 de este mes.
    update public.conta_erp10_salida_empresa set cobros_al_dia = true, cobros_al_dia_por = auth.uid(),
           cobros_al_dia_desde = coalesce(cobros_al_dia_desde, greatest(date_trunc('month', now() at time zone 'Europe/Madrid')::date, date_trunc('month', desde)::date)),
           cambiado_por = auth.uid(), cambiado_en = now(), cambiado_por_nombre = nullif(btrim(coalesce(p_quien_nombre, public.conta_nombre_actor(), '')), '')
     where company_id = v_c.id returning * into v_z;
  elsif v_z.cobros_al_dia then
    update public.conta_erp10_salida_empresa set cobros_al_dia = false, cambiado_por = auth.uid(), cambiado_en = now(),
           cambiado_por_nombre = nullif(btrim(coalesce(p_quien_nombre, public.conta_nombre_actor(), '')), '')
     where company_id = v_c.id;
  end if;
  return jsonb_build_object('encendido', p_encendido, 'texto', case when p_encendido
    then format('Encendido: cada cobro con su cliente y su factura, desde el %s, sale a ERP10 en la próxima hora. Esperan los que no se sabe de quién son.', to_char(v_z.cobros_al_dia_desde, 'DD/MM/YYYY'))
    else 'Apagado: los cobros vuelven a esperar a que cuadre el mes entero. Lo que ya está en ERP10 se queda.' end);
end $$;
revoke all on function public.conta_erp10_cobros_al_dia_poner(uuid, boolean, text) from public, anon;
grant execute on function public.conta_erp10_cobros_al_dia_poner(uuid, boolean, text) to authenticated, service_role;

-- ── 11 · El texto del interruptor de las facturas, que hablaba de los cobros ────────────────────────────────────────────
create or replace function public.conta_erp10_facturas_al_emitir_poner(p_company uuid, p_encendido boolean, p_quien_nombre text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare v_c public.company; v_z public.conta_erp10_salida_empresa;
begin
  select * into v_c from public.company where id = p_company;
  if v_c.id is null or not public.belongs_to_account(v_c.account_id) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_of(v_c.account_id) then raise exception 'Solo un administrador de la cuenta cambia lo que sale a ERP10.' using errcode = '42501'; end if;
  if p_encendido is null then raise exception 'Falta si se enciende o se apaga.' using errcode = '22023'; end if;
  select * into v_z from public.conta_erp10_salida_empresa where company_id = v_c.id for update;
  if v_z.company_id is null or not v_z.encendida then raise exception 'Primero enciende la salida a ERP10 de la empresa.' using errcode = '23514'; end if;
  if v_z.facturas_al_emitir is distinct from p_encendido then
    update public.conta_erp10_salida_empresa set facturas_al_emitir = p_encendido, cambiado_por = auth.uid(), cambiado_en = now(),
           cambiado_por_nombre = nullif(btrim(coalesce(p_quien_nombre, public.conta_nombre_actor(), '')), '')
     where company_id = v_c.id;
  end if;
  return jsonb_build_object('encendido', p_encendido, 'texto', case when p_encendido
    then 'Encendido: cada factura emitida sale a ERP10 en cuanto tiene su PDF.'
      || case when v_z.cobros_al_dia then '' else ' Los cobros siguen esperando a que cuadre el mes.' end
    else 'Apagado: las facturas del mes esperan a que cuadren todos sus cobros para salir a ERP10.' end);
end $function$;

-- ── 12 · Cada hora, de 6 a 22 de Madrid ─────────────────────────────────────────────────────────────────────────────────
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-erp10-cobros-al-dia') then perform cron.unschedule('conta-erp10-cobros-al-dia'); end if;
    perform cron.schedule('conta-erp10-cobros-al-dia', '52 5-20 * * *',
      $cron$set statement_timeout = '3min'; set lock_timeout = '10s'; select public.conta_erp10_cobros_al_dia_todas()$cron$);
  end if;
end $$;
