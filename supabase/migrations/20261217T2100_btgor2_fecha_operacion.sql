-- cambia: public.customer_invoice · prueba: supabase/staging/sql/20261217_btgor2_fecha_operacion_prueba.sql
-- cambia: public.conta_venta_guardar · prueba: supabase/staging/sql/20261217_btgor2_fecha_operacion_prueba.sql
-- cambia: public.conta_venta_emitir · prueba: supabase/staging/sql/20261217_btgor2_fecha_operacion_prueba.sql
-- cambia: public.conta_vat_book_desde_asiento · prueba: supabase/staging/sql/20261217_btgor2_fecha_operacion_prueba.sql
-- cambia: public._verifactu_alta_de_factura · prueba: supabase/staging/sql/20261217_btgor2_fecha_operacion_prueba.sql
-- cambia: public._verifactu_carga_de_factura · prueba: supabase/staging/sql/20261217_btgor2_fecha_operacion_prueba.sql
-- cambia: public.conta_erp10_emitidas_por_salir · prueba: supabase/staging/sql/20261217_btgor2_fecha_operacion_prueba.sql
--
-- supabase/migrations/20261217T2100_btgor2_fecha_operacion.sql
--
-- btgor2 (Julio, 17/12) · La fecha de operación de una factura emitida, cuando no es la de expedición (art. 6.1.f del
-- Reglamento de facturación: la factura la dice si es distinta). Caso que lo pide: la de un cliente de QBO que se emite hoy con
-- «Fecha de operación 20/10/2026» (el cobro con tarjeta del 20/10). Hasta ahora customer_invoice no tenía dónde guardarla.
--
-- Lo que ya la sabía leer y no cambia: el libro de IVA (vat_book_entry.operation_date), el 303 (conta_impuesto_303_apuntes y
-- el candado del 303 presentado cuentan la emitida por coalesce(operation_date, issue_date): el devengo), el libro registro
-- que se baja (libroRegistro.ts) y el XML de VeriFactu (FechaOperacion si es distinta de la de expedición, xml.ts).
--
--   1. AÑADE customer_invoice.operation_date (null = la de la factura), su CHECK (no posterior a la de la factura) y un
--      disparador: la iguala a null si es la de la factura, y no deja cambiarla en una ya emitida (su registro de VeriFactu ya
--      la lleva; se corrige con una rectificativa).
--   2. CAMBIA en caliente, misma firma (regla 2), por sustitución de texto medido (cada trozo, una vez exacta; si no, para) y
--      con respaldo (_respaldar_funcion) para la vuelta atrás:
--        a. conta_venta_guardar: guarda «fecha_operacion» si viene (si no viene, la conserva: «Facturar el mes» y la ficha de
--           ventas no la mandan).
--        b. conta_venta_emitir: no emite si la fecha de operación cae en un periodo del 303 ya presentado o en un mes cerrado
--           (su IVA se devengó entonces), con la frase que lo dice.
--        c. conta_vat_book_desde_asiento: la anotación de una factura de venta lleva su fecha de operación.
--        d. _verifactu_alta_de_factura y _verifactu_carga_de_factura: el registro lleva fecha_operacion (FechaOperacion).
--        e. conta_erp10_emitidas_por_salir: la factura dice su fecha de operación (salida a ERP10).
-- Medido en producción en solo lectura el 17/12 a las 21:00 (Madrid): md5 de pg_get_functiondef, guardar 2156fe01…, emitir
-- 34ac67eb… (la del ha8in7), libro 834beaf1…, alta fce45654…, carga 85fe5532…, ERP10 17969f2b…; cada trozo, una vez.
-- No cambia filas al aplicarse (la columna nace vacía). Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261217T2100_btgor2_fecha_operacion.down.sql

-- 1 · La columna ────────────────────────────────────────────────────────────────────────────────────────────────────────
alter table public.customer_invoice add column if not exists operation_date date;
comment on column public.customer_invoice.operation_date is
  'btgor2 · La fecha de la operación si no es la de expedición (null = la de la factura). La llevan el PDF, el libro de IVA (el 303 cuenta por ella), VeriFactu (FechaOperacion) y la salida a ERP10.';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'customer_invoice_operation_date_check') then
    alter table public.customer_invoice add constraint customer_invoice_operation_date_check
      check (operation_date is null or operation_date <= issue_date);
  end if;
end $$;

create or replace function public._customer_invoice_fecha_operacion()
returns trigger language plpgsql set search_path = public as $$
begin
  -- La de la factura no se repite: null.
  if new.operation_date is not null and new.operation_date = new.issue_date then new.operation_date := null; end if;
  if tg_op = 'UPDATE' and old.status <> 'borrador' and new.operation_date is distinct from old.operation_date then
    raise exception 'La % ya está emitida: su fecha de operación ya va en su registro de VeriFactu y en el libro. Se corrige con una rectificativa.', coalesce(old.number_text, 'factura')
      using errcode = '23514';
  end if;
  if new.operation_date is not null and new.operation_date > new.issue_date then
    raise exception 'La fecha de operación (%) no puede ser posterior a la de la factura (%).', to_char(new.operation_date, 'DD/MM/YYYY'), to_char(new.issue_date, 'DD/MM/YYYY')
      using errcode = '23514';
  end if;
  return new;
end $$;
revoke all on function public._customer_invoice_fecha_operacion() from public, anon, authenticated;
drop trigger if exists trg_customer_invoice_fecha_operacion on public.customer_invoice;
create trigger trg_customer_invoice_fecha_operacion before insert or update of operation_date, issue_date on public.customer_invoice
  for each row execute function public._customer_invoice_fecha_operacion();

-- 2 · Las funciones, por texto medido ───────────────────────────────────────────────────────────────────────────────────
create or replace function pg_temp.btgor2_cambiar(p_firma text, p_de text, p_a text) returns void language plpgsql as $$
declare v_def text; v_n int;
begin
  v_def := pg_get_functiondef(to_regprocedure(p_firma));
  if v_def is null then raise exception 'btgor2: % no existe: no se toca.', p_firma; end if;
  if strpos(v_def, p_a) > 0 then return; end if;
  v_n := (length(v_def) - length(replace(v_def, p_de, ''))) / length(p_de);
  if v_n <> 1 then raise exception 'btgor2: % no es la medida (% veces lo que se cambia, y era 1): no se toca.', p_firma, v_n; end if;
  if strpos(v_def, 'btgor2') = 0 then perform public._respaldar_funcion(p_firma, '20261217T2100_btgor2_fecha_operacion'); end if;
  execute replace(v_def, p_de, p_a);
end $$;

-- 2a · Guardar: la fecha de operación, si viene.
select pg_temp.btgor2_cambiar('public.conta_venta_guardar(uuid,uuid,jsonb,jsonb,text)',
  'issue_date = coalesce(nullif(p_datos->>''fecha'', '''')::date, issue_date),',
  'issue_date = coalesce(nullif(p_datos->>''fecha'', '''')::date, issue_date),
    -- btgor2: la fecha de operación, si viene (vacía = la de la factura); si no viene, la que tenía.
    operation_date = case when p_datos ? ''fecha_operacion'' then nullif(p_datos->>''fecha_operacion'', '''')::date else operation_date end,');

-- 2b · Emitir: no en un periodo ya declarado por su fecha de operación.
select pg_temp.btgor2_cambiar('public.conta_venta_emitir(uuid,text)',
  '  v_anio := extract(year from v_f.issue_date)::int;',
  '  -- btgor2 · Con fecha de operación, su IVA se devenga ese día: el 303 la cuenta en el periodo de esa fecha. Si ese periodo ya
  -- está presentado (o el mes, cerrado), no se emite: lo declarado cambiaría sin que nadie lo vea.
  if v_f.operation_date is not null then
    if public.conta_iva_presentado(v_f.company_id, v_f.operation_date) is not null or public.conta_mes_cerrado(v_f.company_id, v_f.operation_date) then
      raise exception ''La fecha de operación (%) cae en un periodo de IVA ya presentado o cerrado: su IVA se devengó entonces y cambiaría lo declarado. Quita la fecha de operación o reabre ese periodo para hacer la complementaria.'',
        to_char(v_f.operation_date, ''DD/MM/YYYY'') using errcode = ''23514'', hint = ''fecha_operacion'';
    end if;
  end if;
  v_anio := extract(year from v_f.issue_date)::int;');

-- 2c · El libro de IVA: la anotación de una factura de venta, con su fecha de operación.
select pg_temp.btgor2_cambiar('public.conta_vat_book_desde_asiento(uuid)',
  '    elsif v_e.source_type in (''channel_settlement'', ''licensed_settlement'') then',
  '    elsif v_e.source_type = ''customer_invoice'' then
      -- btgor2: la fecha de operación de la factura (null si es la de expedición).
      select ci.operation_date into v_fecha_op from public.customer_invoice ci where ci.id = v_e.source_id;
    elsif v_e.source_type in (''channel_settlement'', ''licensed_settlement'') then');

-- 2d · VeriFactu: el registro de alta (y el de la carga) lleva la fecha de operación.
select pg_temp.btgor2_cambiar('public._verifactu_alta_de_factura(uuid,text)',
  '''num_serie'', v_f.number_text, ''fecha_expedicion'', v_f.issue_date, ''tipo_factura'', v_tipo,',
  '''num_serie'', v_f.number_text, ''fecha_expedicion'', v_f.issue_date, ''fecha_operacion'', v_f.operation_date /* btgor2 */, ''tipo_factura'', v_tipo,');
select pg_temp.btgor2_cambiar('public._verifactu_carga_de_factura(uuid,text)',
  '''num_serie'', v_f.number_text, ''fecha_expedicion'', v_f.issue_date, ''tipo_factura'', v_tipo,',
  '''num_serie'', v_f.number_text, ''fecha_expedicion'', v_f.issue_date, ''fecha_operacion'', v_f.operation_date /* btgor2 */, ''tipo_factura'', v_tipo,');

-- 2e · La salida a ERP10: la factura dice su fecha de operación.
select pg_temp.btgor2_cambiar('public.conta_erp10_emitidas_por_salir(uuid,date)',
  '''fecha'', coalesce(ci.issue_date, lb.fecha, e.document_date, e.entry_date)),',
  '''fecha'', coalesce(ci.issue_date, lb.fecha, e.document_date, e.entry_date),
                                      ''operacion'', ci.operation_date /* btgor2 */),');
