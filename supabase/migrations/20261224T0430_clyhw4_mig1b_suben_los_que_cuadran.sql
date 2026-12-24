-- supabase/migrations/20261224T0430_clyhw4_mig1b_suben_los_que_cuadran.sql
-- cambia: public.conta_erp10_salida_empresa · prueba: supabase/staging/sql/20261224_clyhw4_mig1b_suben_los_que_cuadran_prueba.sql
--
-- MIG1b (Julio, 23/12, en la tarjeta «¿Empieza Sumied a subir solo a ERP10 las facturas de otros autónomos?»: «Sí, los que ya cuadran») · En los autónomos
-- activos que ya tienen encendida la salida a ERP10 y cuyo último cuadre salió sin diferencias, las emitidas y las recibidas guardadas en los libros
-- suben solas, como en la autónoma con la que se empezó. Los que no cuadran, los que están en prueba y los que se den de alta después se quedan igual.
-- La salida ya busca cada factura en ERP10 (por su número y su NIF) antes de escribirla, y nunca toca un mes cerrado.
-- Cambia dos interruptores de unas pocas filas. Si salieran más de seis empresas, para. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261224T0430_clyhw4_mig1b_suben_los_que_cuadran.down.sql (lo que ya haya subido a ERP10 se queda).
do $$
declare v_n integer;
begin
  update public.conta_erp10_salida_empresa z
     set libro_sola = true, recibidas_solas = true, cambiado_por = null, cambiado_por_nombre = 'Julio, 23/12 (los que ya cuadran)', cambiado_en = now()
   where z.encendida and not (z.libro_sola or z.recibidas_solas) and not coalesce(z.es_pruebas, false) and nullif(btrim(z.codigo_erp10), '') is not null
     and public.cuenta_puede_salir(z.account_id)
     and exists (select 1 from public.company c where c.id = z.company_id and c.is_active)
     and exists (select 1 from public.company_tax_profile p where p.company_id = z.company_id and p.tax_regime in ('directa_normal', 'directa_simplificada'))
     and (select q.estado = 'cuadra' and q.diferencias = 0 from public.conta_erp10_cuadre q where q.company_id = z.company_id order by q.empezado_en desc limit 1);
  get diagnostics v_n = row_count;
  if v_n > 6 then raise exception 'MIG1b: saldrían % empresas y se esperaban seis como mucho.', v_n; end if;
end $$;
