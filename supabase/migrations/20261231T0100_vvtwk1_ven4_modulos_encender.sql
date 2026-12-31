-- supabase/migrations/20261231T0100_vvtwk1_ven4_modulos_encender.sql
--
-- VEN4 · LAS VENTAS EN PAPEL DE LOS CLIENTES DE MÓDULOS (Julio, 31/12: «Sí, solo esas 9 ventas»). Esperaban porque su salida a ERP10 está apagada.
--   1. Dos de las 9 (las de la empresa 1068) YA ESTÁN en ERP10: alguien las tecleó el 30/12 con el número más corto; mismo cliente, día, base y total. No se mandan:
--      se apuntan con su número, y su fichero pasa a [CONTABILIZADA].
--   2. Enciende la salida de las otras dos empresas (308 y 1463), solo para sus 7 ventas, y las da por buenas. Con ella no sale nada más: sus demás llaves
--      (libro, recibidas, cobros, abonos) siguen apagadas y no tienen ni un asiento. PARA, sin tocar nada, si no es así.
-- Las escribe la cola, de una en una y después de mirar en ERP10. Al acabar se vuelve a apagar, en su propia tanda. No se envía nada a ningún cliente.
-- OJO: se aplica después de las 07:10 de Madrid y se apaga el mismo día. A esa hora conta_alta_bloque_revisar_cuadre saca «de prueba» a la que ve encendida, y al apagarla
-- después dejaría de traer sus libros. Si aun así pasa, la vuelta atrás (y la tanda de apagar) la devuelve a prueba.
--
-- autorizo: 20261231T0100_vvtwk1_ven4_modulos_encender.sql (Julio, 31/12 00:02 UTC).
-- destruye: update en conta_erp10_salida_empresa, dos filas (encendida, cambiado_en y cambiado_por_nombre). Por eso pide autorizo.
-- Nada en el camino del pedido. Vuelta atrás: supabase/vuelta-atras/20261231T0100_vvtwk1_ven4_modulos_encender.down.sql
do $$
declare
  v_dos constant uuid[] := array['87d01dbe-d394-4c23-8361-6db0db3829f1', '0b652c95-8884-43aa-90ce-362d1287bad8']::uuid[];
  v_ids uuid[]; v_n int; v_t numeric; r record;
begin
  if not exists (select 1 from public.company where id = any (v_dos)) then raise notice 'VEN4: aquí no están esas empresas: nada que hacer.'; return; end if;
  select count(*), sum((v.venta ->> 'total')::numeric) into v_n, v_t from public.conta_venta_papel v where v.estado = 'propuesta';
  if v_n <> 9 or v_t <> 14927.42 then raise exception 'VEN4: tenían que ser 9 propuestas y salen % por %. No se toca nada.', v_n, v_t; end if;

  -- 1. Las dos que ya están: se exige la fila de los libros, igual en día, base, total y N.I.F. del cliente.
  v_n := 0;
  for r in select v.id, e.numero, e.actividad_erp10 from public.conta_venta_papel v
             join public.conta_estimacion_emitida e on e.company_id = v.company_id and e.ejercicio = 2026 and e.fecha = v.fecha and e.total = (v.venta ->> 'total')::numeric
              and e.base = (v.venta ->> 'base')::numeric and e.cliente_nif = v.venta -> 'destinatario' ->> 'nif' and right(v.venta ->> 'numero', 2) = right(e.factura, 2)
            where v.estado = 'propuesta' and v.company_id = '882047f7-d3ef-4778-b7a9-af22b1cd4e06' and (e.numero, e.factura) in ((32, '6009'), (33, '6010')) loop
    perform public.conta_venta_papel_marcar(r.id, 'entrada', format('Ya estaba en ERP10, con el n.º %s.', r.numero), r.numero, r.actividad_erp10, false);
    v_n := v_n + 1;
  end loop;
  if v_n <> 2 then raise exception 'VEN4: las que ya están en ERP10 no son las dos miradas (%). No se toca nada.', v_n; end if;

  -- 2. Con la salida encendida no puede salir otra cosa que estas ventas.
  if exists (select 1 from public.journal_entry j where j.company_id = any (v_dos)) or exists (select 1 from public.customer_invoice c where c.company_id = any (v_dos)) then
    raise exception 'VEN4: esas empresas tienen asientos o facturas de Sumied que saldrían también. No se toca nada.';
  end if;
  update public.conta_erp10_salida_empresa z set encendida = true, cambiado_en = now(), cambiado_por_nombre = 'Sumied (Julio, 31/12: solo sus ventas en papel)'
   where z.company_id = any (v_dos) and z.codigo_erp10 in ('308', '1463') and not z.encendida and not z.libro_sola and not z.recibidas_solas and not z.cobros_al_dia and not z.abonos_solos and not z.facturas_al_emitir;
  get diagnostics v_n = row_count;
  if v_n <> 2 then raise exception 'VEN4: la salida de esas dos empresas no está como se miró. No se toca nada.'; end if;

  select array_agg(v.fichero_id), count(*), sum((v.venta ->> 'total')::numeric) into v_ids, v_n, v_t from public.conta_venta_papel v where v.estado = 'propuesta' and v.company_id = any (v_dos);
  if v_n <> 7 or v_t <> 2999.42 then raise exception 'VEN4: tenían que quedar 7 y salen % por %. No se toca nada.', v_n, v_t; end if;
  if public._conta_venta_papel_pedir(v_ids, 'lista') <> 7 then raise exception 'VEN4: no se han dado por buenas las 7. No se toca nada.'; end if;
  raise notice 'VEN4: 2 que ya estaban y 7 dadas por buenas.';
end $$;
