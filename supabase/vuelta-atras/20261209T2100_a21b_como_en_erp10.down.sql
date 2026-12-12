-- supabase/vuelta-atras/20261209T2100_a21b_como_en_erp10.down.sql
-- A21b · vuelta atrás de la 2100: las cinco funciones, desde su respaldo; las 10 de Contasimple, a la 70500000 otra vez; los
-- envíos y salidas, como estaban; los ajustes y tablas nuevas, fuera.
do $$
declare v_x record; v_ids uuid[];
begin
  if exists (select 1 from public.company where id = '58e574ec-012a-4483-9f5b-3501cc023ba4') then
    select array_agg(c.invoice_id) into v_ids from public.conta_cuenta_cambio c where c.quien = 'Julio Gª Colón (A21b)';
    for v_x in select unnest(coalesce(v_ids, '{}')) as id loop
      perform public._conta_factura_cuenta_ingreso_cambiar(v_x.id, '70500001', '70500000', 'Vuelta atrás de la A21b.', 'vuelta atrás A21b');
    end loop;
    update public.conta_erp10_salida_partida p set estado = r.fila->>'estado'
      from public.conta_respaldo_a21b r where r.tabla = 'conta_erp10_salida_partida' and p.id = (r.fila->>'id')::uuid;
    update public.conta_erp10_envio e set estado = r.fila->>'estado', erp10_ejercicio = r.fila->>'erp10_ejercicio', erp10_serie = r.fila->>'erp10_serie',
           erp10_documento = (r.fila->>'erp10_documento')::int, enlazada = (r.fila->>'enlazada')::boolean, pdf = r.fila->>'pdf',
           lote_id = (r.fila->>'lote_id')::uuid, motivo = r.fila->>'motivo'
      from public.conta_respaldo_a21b r where r.tabla = 'conta_erp10_envio' and e.id = (r.fila->>'id')::uuid;
  end if;
end $$;
select public._restaurar_funcion('public.conta_erp10_emitidas_por_salir(uuid,date)', '20261209T2100_a21b_como_en_erp10');
select public._restaurar_funcion('public.conta_erp10_asientos_por_salir(uuid,date)', '20261209T2100_a21b_como_en_erp10');
select public._restaurar_funcion('public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)', '20261209T2100_a21b_como_en_erp10');
select public._restaurar_funcion('public.journal_line_inalterable()', '20261209T2100_a21b_como_en_erp10');
select public._restaurar_funcion('public.customer_invoice_line_inalterable()', '20261209T2100_a21b_como_en_erp10');
drop function if exists public._conta_factura_cuenta_ingreso_cambiar(uuid, text, text, text, text);
drop table if exists public.conta_cuenta_cambio;
drop table if exists public.conta_respaldo_a21b;
alter table public.conta_gestoria_ajustes drop column if exists cuenta_ingresos_por_serie;
alter table public.conta_erp10_salida_empresa drop column if exists series_erp10;
