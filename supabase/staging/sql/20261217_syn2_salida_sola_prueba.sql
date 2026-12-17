-- supabase/staging/sql/20261217_syn2_salida_sola_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de SYN2 (20261217T1800_0phr6m_syn2_salida_sola_autonomos), que el ensayo pone delante.
-- Todo en una transacción con ROLLBACK. Nombra: public.conta_erp10_libro_cola, public.conta_erp10_libro_pendientes(integer),
-- public.conta_erp10_libro_cola_marcar(uuid,text,text), public.conta_erp10_salida_empresa.libro_sola.
-- Comprueba: el interruptor viene apagado en todas las empresas; la cola marcha enviando → fallo ×3 → parada y «hecha» la borra;
-- y con el interruptor apagado ninguna factura está pendiente.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA SYN2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_erp10_libro_pendientes(integer)') is null then raise exception 'PRUEBA SYN2 · 0: falta la 1800 delante.'; end if;
end $$;

do $$
declare i uuid; e text; n int; x record;
begin
  if exists (select 1 from public.conta_erp10_salida_empresa where libro_sola) then raise exception 'PRUEBA SYN2 · 1: el interruptor «sola» debe venir apagado en todas.'; end if;
  select count(*) into n from public.conta_erp10_libro_pendientes(50);
  if n <> 0 then raise exception 'PRUEBA SYN2 · 2: con el interruptor apagado no debe haber pendientes (hay %)', n; end if;

  select id into i from public.customer_invoice order by id limit 1;
  if i is null then raise notice 'PRUEBA SYN2: sin facturas en esta base; se salta la parte de la cola.'; return; end if;
  perform public.conta_erp10_libro_cola_marcar(i, 'enviando');
  select * into x from public.conta_erp10_libro_cola where invoice_id = i;
  if x.estado <> 'enviando' or x.intentos <> 0 then raise exception 'PRUEBA SYN2 · 3: enviando mal (% %)', x.estado, x.intentos; end if;
  perform public.conta_erp10_libro_cola_marcar(i, 'fallo', 'x'); perform public.conta_erp10_libro_cola_marcar(i, 'fallo', 'x');
  select * into x from public.conta_erp10_libro_cola where invoice_id = i;
  if x.estado <> 'fallo' or x.intentos <> 2 then raise exception 'PRUEBA SYN2 · 4: dos fallos deben quedar en fallo con 2 intentos (% %)', x.estado, x.intentos; end if;
  perform public.conta_erp10_libro_cola_marcar(i, 'fallo', 'x');
  select * into x from public.conta_erp10_libro_cola where invoice_id = i;
  if x.estado <> 'parada' then raise exception 'PRUEBA SYN2 · 5: al tercer fallo debe quedar parada (%)', x.estado; end if;
  perform public.conta_erp10_libro_cola_marcar(i, 'hecha');
  if exists (select 1 from public.conta_erp10_libro_cola where invoice_id = i) then raise exception 'PRUEBA SYN2 · 6: hecha debe borrar la fila.'; end if;
  begin perform public.conta_erp10_libro_cola_marcar(i, 'inventado'); e := null; exception when others then e := sqlerrm; end;
  if e is null then raise exception 'PRUEBA SYN2 · 7: un estado desconocido debe fallar.'; end if;
  raise notice 'PRUEBA SYN2: bien.';
end $$;
rollback;
