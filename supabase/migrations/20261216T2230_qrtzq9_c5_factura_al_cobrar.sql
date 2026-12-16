-- supabase/migrations/20261216T2230_qrtzq9_c5_factura_al_cobrar.sql
--
-- cambia: public.conta_cobro_seguir · prueba: supabase/staging/sql/20261216_qrtzq9_c5_factura_prueba.sql
-- cambia: public._conta_cobro_facturar · prueba: supabase/staging/sql/20261216_qrtzq9_c5_factura_prueba.sql
-- cambia: public.conta_gc_cobro_factura · prueba: supabase/staging/sql/20261216_qrtzq9_c5_factura_prueba.sql
--
-- C5 · Plan «Enero de Anny desde Sumied» (Julio, 16/12 12:41). El cargo de Sumied (la nota de cargo) por sus estados de
-- GoCardless y su factura AL COBRARSE. Lo que llega por el aviso al instante (conta-gocardless-aviso) o por la lectura de
-- la noche se aplica con conta_cobro_seguir, como siempre; aquí cambia CUÁNDO y CÓMO sale la factura:
--
--   1. AÑADE conta_recibo.cobrado_visto_at: cuándo vio Sumied el cargo confirmado por primera vez.
--   2. AÑADE _conta_pascua, _conta_dia_sepa y _conta_cobro_facturable_el: los días hábiles de SEPA (TARGET2: sin
--      sábados ni domingos, 1/1, Viernes Santo, Lunes de Pascua, 1/5, 25/12 y 26/12) y el día en que se factura.
--   3. CAMBIA conta_cobro_seguir (misma firma): la factura sale UN DÍA HÁBIL DESPUÉS de verlo confirmado, no al
--      confirmarse: un banco puede devolverlo tarde («late failure»: GoCardless lo suele avisar en un día hábil más). Si
--      se devuelve antes, no hay factura. Un cobrado que pasa a devuelto o retrocedido REABRE la nota (evento
--      «reabierta»: vuelve a deberse; si ya tenía factura, la factura se queda y se deshace el cobro, como antes).
--   4. CAMBIA _conta_cobro_facturar (misma firma): la retención de CADA LÍNEA (la de la ficha del cliente, RET1) cuando el
--      recibo la trae (tarifas sin IVA, C0), el número de la nota en la factura, la fecha de la factura = el día en que
--      se emite (la numeración de la serie sigue el orden de las fechas) y el cobro con su fecha; y deja la factura atada
--      a su cargo en conta_gc_cobro_factura (lo que lee «Facturar el mes»: «Facturado»). Si el cargo ya tenía factura
--      atada, no hace otra: ata el recibo a esa.
--   5. CAMBIA conta_gc_cobro_factura: un disparador que no deja facturar en «Facturar el mes» un cargo de una nota de
--      cargo (lo factura Sumied solo): nunca dos facturas de un cobro.
--   6. AÑADE conta_envio_factura_nota_empezar (solo el servidor): el envío de la factura de una nota por el camino de
--      siempre (conta_envio_factura_empezar: el interruptor de la empresa, su Gmail, su firma, el registro), en nombre de
--      quien mandó el cargo. El último cerrojo (FACTURA_NOTA_REAL) está en la función del servidor.
--
-- Nada en el camino del pedido. No cambia ninguna fila que exista al aplicarse. Se guardan las dos funciones antes tal
-- cual (_respaldar_funcion) y la vuelta atrás las restaura byte a byte.

-- ── 1. Cuándo se vio cobrado ────────────────────────────────────────────────────────────────────────────────────────
alter table public.conta_recibo add column if not exists cobrado_visto_at timestamptz;
comment on column public.conta_recibo.cobrado_visto_at is
  'C5 · Cuándo vio Sumied el cargo confirmado (o abonado) por primera vez. La factura sale un día hábil de SEPA después (_conta_cobro_facturable_el).';

-- ── 2. Los días hábiles de SEPA ─────────────────────────────────────────────────────────────────────────────────────
-- El domingo de Pascua (algoritmo anónimo gregoriano, Meeus/Jones/Butcher).
create or replace function public._conta_pascua(p_anio int)
returns date language plpgsql immutable set search_path = public as $$
declare a int; b int; c int; d int; e int; f int; g int; h int; i int; k int; l int; m int;
begin
  a := p_anio % 19; b := p_anio / 100; c := p_anio % 100; d := b / 4; e := b % 4; f := (b + 8) / 25; g := (b - f + 1) / 3;
  h := (19 * a + b - d - g + 15) % 30; i := c / 4; k := c % 4; l := (32 + 2 * e + 2 * i - h - k) % 7; m := (a + 11 * h + 22 * l) / 451;
  return make_date(p_anio, (h + l - 7 * m + 114) / 31, ((h + l - 7 * m + 114) % 31) + 1);
end $$;

-- Un día hábil de SEPA (el calendario de TARGET2, el de GoCardless para SEPA): ni sábado ni domingo, ni 1/1, Viernes
-- Santo, Lunes de Pascua, 1/5, 25/12 ni 26/12.
create or replace function public._conta_dia_sepa(p date)
returns boolean language sql immutable set search_path = public as $$
  select extract(isodow from p) < 6
     and to_char(p, 'MM-DD') not in ('01-01', '05-01', '12-25', '12-26')
     and p <> public._conta_pascua(extract(year from p)::int) - 2
     and p <> public._conta_pascua(extract(year from p)::int) + 1
$$;

-- El día en que se factura un cargo visto cobrado en ese momento: el día hábil de SEPA siguiente al día (en Madrid) en
-- que se vio. Visto el viernes, se factura el lunes; visto el 24/12, el 28/12.
create or replace function public._conta_cobro_facturable_el(p_visto timestamptz)
returns date language plpgsql immutable set search_path = public as $$
declare d date := (p_visto at time zone 'Europe/Madrid')::date;
begin
  loop
    d := d + 1;
    exit when public._conta_dia_sepa(d);
  end loop;
  return d;
end $$;

-- ── 3. El seguimiento del cobro ─────────────────────────────────────────────────────────────────────────────────────
select public._respaldar_funcion('public.conta_cobro_seguir(uuid)', '20261216T2230_qrtzq9_c5_factura_al_cobrar');
select public._respaldar_funcion('public._conta_cobro_facturar(uuid)', '20261216T2230_qrtzq9_c5_factura_al_cobrar');

create or replace function public.conta_cobro_seguir(p_company uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_x record; v_nuevo text; v_facturadas int := 0; v_deshechos int := 0; v_cambios int := 0; v_fallos int := 0; v_esperan int := 0;
  v_msg text; v_visto timestamptz; v_el date; v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_num text;
begin
  -- Después de cada lectura (que renueva las diferencias), los clientes sin código vuelven a «Pendiente de revisar».
  perform public._conta_cobro_codigos(p_company);
  for v_x in
    select r.id, r.estado, r.gc_estado, r.invoice_id, r.asiento_cobro, r.asiento_devolucion, b.estado as gc, b.fecha,
           r.motivo_devolucion, b.motivo_es as motivo_gc, (b.payout_gc_id is not null) as liquidado,
           r.cobrado_visto_at, r.numero, r.cobrar_cent, r.mes
      from public.conta_recibo r join public.conta_gc_cobro b on b.company_id = r.company_id and b.gc_id = r.gc_cobro_id
     where r.company_id = p_company and r.gc_cobro_id is not null
  loop
    v_visto := v_x.cobrado_visto_at;
    -- C5 · La primera vez que se ve cobrado, se apunta cuándo: la factura sale un día hábil después.
    if v_x.gc in ('confirmed', 'paid_out') and v_visto is null then
      v_visto := now();
      update public.conta_recibo set cobrado_visto_at = v_visto where id = v_x.id;
    end if;
    v_el := case when v_visto is not null then public._conta_cobro_facturable_el(v_visto) end;
    v_num := coalesce(v_x.numero || ' ', '');
    if v_x.gc is distinct from v_x.gc_estado then
      v_nuevo := public._conta_cobro_estado(v_x.gc, v_x.invoice_id is not null);
      update public.conta_recibo set gc_estado = v_x.gc, estado = v_nuevo,
        confirmado_el = case when v_x.gc in ('confirmed', 'paid_out') then coalesce(confirmado_el, v_x.fecha) else confirmado_el end, updated_at = now()
       where id = v_x.id;
      perform public._conta_cobro_evento(v_x.id, v_nuevo, case v_nuevo
        when 'en_el_banco' then 'Cobro en el banco del cliente.'
        when 'cobrado' then 'Cobro confirmado. Si el banco no lo devuelve antes, se factura el ' || to_char(v_el, 'DD/MM/YYYY') || '.'
        when 'devuelto' then case when v_x.asiento_cobro is null then 'Devuelto sin fondos: pasa a «Te deben» y no tiene factura.' else 'Devuelto.' end
        when 'retrocedido' then 'Retrocedido: el cliente lo reclamó a su banco.'
        when 'cancelado' then 'Cancelado en GoCardless: no se ha cobrado.'
        else 'Enviado.' end, jsonb_build_object('gocardless', v_x.gc), null);
      -- C5 · Un cobrado (o facturado) que se devuelve o se reclama REABRE la nota: vuelve a deberse.
      if v_nuevo in ('devuelto', 'retrocedido') and v_x.estado in ('cobrado', 'facturado') then
        perform public._conta_cobro_evento(v_x.id, 'reabierta',
          'La nota ' || v_num || 'vuelve a estar pendiente de cobro: ' || public._conta_qbo_eur(v_x.cobrar_cent) || ' €'
          || case when v_x.invoice_id is not null then '. Su factura se queda; lo cobrado se deshace.' else ', y no tiene factura.' end,
          jsonb_build_object('gocardless', v_x.gc, 'antes', v_x.estado), null);
      end if;
      v_cambios := v_cambios + 1;
    end if;
    -- nº 77 · El motivo del devuelto o el retrocedido, en el recibo (en cuanto la lectura lo trae).
    if v_x.gc in ('failed', 'charged_back', 'customer_approval_denied') and v_x.motivo_gc is not null
       and v_x.motivo_devolucion is distinct from v_x.motivo_gc then
      update public.conta_recibo set motivo_devolucion = v_x.motivo_gc, updated_at = now() where id = v_x.id;
    end if;
    begin
      if v_x.gc in ('confirmed', 'paid_out') and v_x.invoice_id is null then
        -- C5 · Un día hábil de SEPA después de verlo cobrado; antes, espera (lo recoge la lectura siguiente).
        if v_hoy >= v_el then
          perform public._conta_cobro_facturar(v_x.id);
          v_facturadas := v_facturadas + 1;
        else
          v_esperan := v_esperan + 1;
        end if;
      elsif v_x.gc in ('failed', 'charged_back') and v_x.invoice_id is null and v_x.liquidado then
        -- nº 79 · Liquidado y después devuelto o reclamado: su factura y su cobro, y después la devolución.
        perform public._conta_cobro_facturar(v_x.id);
        perform public._conta_cobro_devolver(v_x.id);
        update public.conta_recibo set estado = public._conta_cobro_estado(v_x.gc, true), updated_at = now() where id = v_x.id;
        v_facturadas := v_facturadas + 1;
        v_deshechos := v_deshechos + 1;
      elsif v_x.gc in ('failed', 'charged_back') and v_x.asiento_cobro is not null and v_x.asiento_devolucion is null then
        perform public._conta_cobro_devolver(v_x.id);
        v_deshechos := v_deshechos + 1;
      end if;
    exception when others then
      get stacked diagnostics v_msg = message_text;
      v_fallos := v_fallos + 1;
      perform public._conta_cobro_evento(v_x.id, 'fallo', 'No se ha podido terminar: ' || v_msg, null, null);
    end;
  end loop;
  return jsonb_build_object('cambios', v_cambios, 'facturadas', v_facturadas, 'esperan', v_esperan, 'deshechos', v_deshechos, 'fallos', v_fallos);
end $$;

-- ── 4. La factura del recibo ────────────────────────────────────────────────────────────────────────────────────────
create or replace function public._conta_cobro_facturar(p_recibo uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_r public.conta_recibo; v_aj jsonb; v_antes jsonb; v_id uuid; v_g jsonb; v_e jsonb; v_numero text; v_fecha date; v_cobro date; v_tipo uuid; v_ret uuid;
  v_705 uuid; v_lin jsonb := '[]'::jsonb; v_x jsonb; v_cli text; v_nombre text; v_pago uuid; v_entry uuid; v_total numeric;
  v_por_linea boolean; v_con_ret boolean; v_wl uuid; v_ya uuid; v_hoy date := (now() at time zone 'Europe/Madrid')::date;
begin
  select * into v_r from public.conta_recibo where id = p_recibo for update;
  if v_r.invoice_id is not null then return jsonb_build_object('ya', true, 'factura', v_r.invoice_id); end if;
  -- nº 79 · O ya no confirmado, pero GoCardless lo liquidó (llegó al banco): también se factura.
  if v_r.gc_estado not in ('confirmed', 'paid_out')
     and not exists (select 1 from public.conta_gc_cobro b where b.company_id = v_r.company_id and b.gc_id = v_r.gc_cobro_id and b.payout_gc_id is not null) then
    raise exception 'Sin el cobro confirmado no hay factura.' using errcode = '23514';
  end if;
  -- C5 · Nunca dos facturas de un cobro: si el cargo ya tiene una atada, el recibo se ata a ella y no se hace otra.
  select k.invoice_id into v_ya from public.conta_gc_cobro_factura k where k.company_id = v_r.company_id and k.gc_id = v_r.gc_cobro_id;
  if v_ya is not null then
    select number_text into v_numero from public.customer_invoice where id = v_ya;
    update public.conta_recibo set invoice_id = v_ya, estado = 'facturado', updated_at = now() where id = p_recibo;
    perform public._conta_cobro_evento(p_recibo, 'facturado', format('Este cobro ya tenía su factura, la %s: no se hace otra.', coalesce(v_numero, 'sin número')),
      jsonb_build_object('factura', v_ya, 'numero', v_numero, 'ya', true), null);
    return jsonb_build_object('factura', v_ya, 'numero', v_numero, 'ya', true);
  end if;
  if v_r.enviado_por is null then raise exception 'No se sabe quién envió el cobro: la factura se emite en su nombre.' using errcode = '23514'; end if;
  v_aj := public._conta_cobro_ajustes(v_r.company_id);
  -- C5 · La factura, con la fecha del día en que se emite (la serie numera en el orden de sus fechas); el cobro, con la suya.
  v_fecha := v_hoy;
  v_cobro := least(coalesce(v_r.confirmado_el, v_r.cargo_el, v_hoy), v_hoy);
  -- C5 · La retención de cada línea (la de la ficha del cliente) si el recibo la trae; si no, la de la empresa.
  v_por_linea := exists (select 1 from jsonb_array_elements(coalesce(v_r.factura->'lineas', '[]'::jsonb)) x where x ? 'retencionPct');
  v_con_ret := case when v_por_linea
    then exists (select 1 from jsonb_array_elements(v_r.factura->'lineas') x where coalesce((x->>'retencionPct')::numeric, 0) > 0)
    else (v_aj->>'retencion_pct')::numeric > 0 end;
  v_antes := public._conta_cobro_como(v_r.enviado_por, v_r.account_id);
  begin
    -- Las subcuentas que hacen falta, con su código exacto: 705, 477 (enlazada al IVA general), 430 + código del cliente y la puente.
    v_705 := public._conta_cobro_cuenta(v_r.company_id, v_aj->>'cuenta_ingresos', 'Prestaciones de servicios', v_r.enviado_por_name);
    select id into v_tipo from public.tax_rate where is_system and code = 'iva_general' and rate = (v_aj->>'iva_pct')::numeric limit 1;
    if v_tipo is null then raise exception 'No encuentro el IVA general al % %%.', v_aj->>'iva_pct' using errcode = '23514'; end if;
    insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
    values (v_r.account_id, v_r.company_id, public._conta_cobro_cuenta(v_r.company_id, v_aj->>'cuenta_iva', 'IVA repercutido ' || (v_aj->>'iva_pct') || ' %', v_r.enviado_por_name),
            'tax_rate', v_tipo::text, 'repercutido', 'manual')
    on conflict (company_id, entity, entity_id, role) do nothing;
    v_cli := public._conta_cobro_cuenta_cliente(v_r.company_id, v_r.party_id, v_r.enviado_por_name);
    perform public._conta_cobro_cuenta(v_r.company_id, v_aj->>'cuenta_plataforma', 'Plataforma GoCardless', v_r.enviado_por_name);
    if v_con_ret then
      perform public._conta_cobro_cuenta(v_r.company_id, v_aj->>'cuenta_retencion', 'Hacienda Pública, retenciones y pagos a cuenta', v_r.enviado_por_name);
    end if;
    if not v_por_linea and (v_aj->>'retencion_pct')::numeric > 0 then
      select id into v_ret from public.withholding_rate where is_system and code = case when (v_aj->>'retencion_pct')::numeric = 7 then 'profesional_inicio' else 'profesional' end limit 1;
    end if;
    -- La factura de la V01, con las líneas que calculó el núcleo (cantidad × precio, la base sin IVA) y, si la lleva, su retención.
    for v_x in select * from jsonb_array_elements(v_r.factura->'lineas') loop
      v_wl := null;
      if v_por_linea and coalesce((v_x->>'retencionPct')::numeric, 0) > 0 then
        select id into v_wl from public.withholding_rate where is_system and rate = (v_x->>'retencionPct')::numeric
           and code = case when (v_x->>'retencionPct')::numeric = 7 then 'profesional_inicio' else 'profesional' end limit 1;
        if v_wl is null then raise exception 'No encuentro la retención del % %% de «%».', v_x->>'retencionPct', v_x->>'concepto' using errcode = '23514'; end if;
      end if;
      v_lin := v_lin || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('concepto', v_x->>'concepto', 'cantidad', (v_x->>'cantidad')::numeric,
        'precio', (v_x->>'precioCent')::numeric / 100, 'descuento', 0, 'tipo_id', v_tipo, 'cuenta_id', v_705, 'retencion_id', v_wl)));
    end loop;
    v_g := public.conta_venta_guardar(v_r.company_id, null, jsonb_build_object('cliente_id', v_r.party_id, 'fecha', v_fecha, 'serie', v_aj->>'serie',
      'retencion_id', v_ret, 'notas', coalesce('Nota de cargo ' || v_r.numero || ' · ', '') || 'Recibo de ' || v_r.mes || ', cobrado por domiciliación SEPA (GoCardless).'),
      v_lin, v_r.enviado_por_name);
    v_id := (v_g->>'id')::uuid;
    -- nº 62 · La cuota de cada línea, la del núcleo: el total es justo el del recibo (119,83 + 25,17 = 145,00).
    v_total := public._conta_cobro_cuota_exacta(v_id, v_r.factura, (v_g->>'total')::numeric);
    -- Nunca una factura que no cuadra con su cobro.
    if round(v_total * 100) <> v_r.cobrar_cent then
      raise exception 'La factura saldría por % € y el cobro fue de % €: no se emite.', v_total, v_r.cobrar_cent / 100.0 using errcode = '23514';
    end if;
    v_e := public.conta_venta_emitir(v_id, v_r.enviado_por_name);
    select number_text into v_numero from public.customer_invoice where id = v_id;
    -- Cobrada: su cobro (sin asiento en la V01: no es en efectivo) y el asiento del G05, 57200002 / 430, con la fecha del cobro.
    perform public.conta_venta_cobrar(v_id, v_cobro, v_r.cobrar_cent / 100.0, 'GoCardless',
      'Domiciliación SEPA ' || coalesce(v_r.gc_cobro_id, '') || coalesce(' · ' || v_r.numero, ''), v_r.enviado_por_name);
    select id into v_pago from public.customer_invoice_payment where invoice_id = v_id order by created_at desc limit 1;
    select name into v_nombre from public.party where id = v_r.party_id;
    v_entry := public._conta_cobro_asiento(v_r.company_id, v_cobro, v_numero || '-' || coalesce(v_nombre, 'Cliente'), v_numero, v_r.party_id, v_pago,
      jsonb_build_array(
        jsonb_build_object('cuenta', v_aj->>'cuenta_plataforma', 'concepto', v_numero || '-' || coalesce(v_nombre, 'Cliente'), 'debe', v_r.cobrar_cent / 100.0, 'haber', 0),
        jsonb_build_object('cuenta', v_cli, 'tercero_id', v_r.party_id, 'concepto', v_numero || '-' || coalesce(v_nombre, 'Cliente'), 'debe', 0, 'haber', v_r.cobrar_cent / 100.0)),
      v_r.enviado_por_name, v_r.enviado_por);
    update public.customer_invoice_payment set entry_id = v_entry where id = v_pago;
    -- C5 · La factura, atada a su cargo (la lee «Facturar el mes»: «Facturado»). El disparador de la tabla la deja pasar.
    perform set_config('conta.c5_factura_de_nota', v_id::text, true);
    insert into public.conta_gc_cobro_factura (company_id, account_id, gc_id, invoice_id) values (v_r.company_id, v_r.account_id, v_r.gc_cobro_id, v_id);
    perform set_config('conta.c5_factura_de_nota', '', true);
  exception when others then
    perform set_config('conta.c5_factura_de_nota', '', true);
    perform public._conta_cobro_dejar(v_antes);
    raise;
  end;
  perform public._conta_cobro_dejar(v_antes);
  update public.conta_recibo set invoice_id = v_id, asiento_cobro = v_entry, confirmado_el = v_cobro, estado = 'facturado', updated_at = now() where id = p_recibo;
  perform public._conta_cobro_evento(p_recibo, 'facturado', format('Cobrado el %s y facturado: %s.', to_char(v_cobro, 'DD/MM/YYYY'), v_numero),
    jsonb_build_object('factura', v_id, 'numero', v_numero, 'asiento', v_entry, 'nota', v_r.numero), v_r.enviado_por_name);
  return jsonb_build_object('factura', v_id, 'numero', v_numero, 'asiento', v_entry);
end $$;

-- ── 5. «Facturar el mes» no factura un cargo de una nota ────────────────────────────────────────────────────────────
create or replace function public._conta_c5_cobro_de_nota()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_nota text;
begin
  -- La factura de su nota, la que hace _conta_cobro_facturar: pasa.
  if coalesce(current_setting('conta.c5_factura_de_nota', true), '') = new.invoice_id::text then return new; end if;
  select r.numero into v_nota from public.conta_recibo r
   where r.company_id = new.company_id and r.gc_cobro_id = new.gc_id and r.numero is not null limit 1;
  if found then
    raise exception 'El cobro % es de la nota de cargo %: Sumied lo factura solo, un día hábil después de cobrarse. No se factura aquí, para que no salgan dos facturas del mismo cobro.',
      new.gc_id, v_nota using errcode = '23514', hint = 'cobro_de_nota';
  end if;
  return new;
end $$;
revoke all on function public._conta_c5_cobro_de_nota() from public, anon, authenticated;

drop trigger if exists trg_conta_gc_cobro_factura_c5_nota on public.conta_gc_cobro_factura;
create trigger trg_conta_gc_cobro_factura_c5_nota
  before insert on public.conta_gc_cobro_factura
  for each row execute function public._conta_c5_cobro_de_nota();

-- ── 6. El envío de la factura de una nota, desde el servidor ────────────────────────────────────────────────────────
-- El camino de siempre (conta_envio_factura_empezar: interruptor de la empresa, Gmail conectado y comprobado, PDF, correo
-- de la ficha, una vez), en nombre de quien mandó el cargo. Con el mes de la nota (no el de la fecha de la factura).
create or replace function public.conta_envio_factura_nota_empezar(p_invoice uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_r public.conta_recibo; v_antes jsonb; v_e jsonb;
begin
  select * into v_r from public.conta_recibo where invoice_id = p_invoice and numero is not null limit 1;
  if v_r.id is null then raise exception 'Esa factura no es de una nota de cargo.' using errcode = 'P0002'; end if;
  if v_r.enviado_por is null then raise exception 'No se sabe quién mandó el cargo de la nota %: la factura se envía en su nombre.', v_r.numero using errcode = '23514'; end if;
  v_antes := public._conta_cobro_como(v_r.enviado_por, v_r.account_id);
  begin
    v_e := public.conta_envio_factura_empezar(p_invoice, false, 'Sumied (al cobrarse la ' || v_r.numero || ')');
  exception when others then
    perform public._conta_cobro_dejar(v_antes);
    raise;
  end;
  perform public._conta_cobro_dejar(v_antes);
  return v_e || jsonb_build_object('mes', v_r.mes, 'nota', v_r.numero);
end $$;
revoke all on function public.conta_envio_factura_nota_empezar(uuid) from public, anon, authenticated;
grant execute on function public.conta_envio_factura_nota_empezar(uuid) to service_role;
