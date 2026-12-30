-- supabase/migrations/20261230T2000_vvtwk1_ven3_la_primera.sql
--
-- VEN3 · LA PRIMERA VENTA EN PAPEL QUE VA A LOS LIBROS (Julio, 30/12). La cola y las 40 propuestas están en la 20261230T1800 y 1810, y la función que las escribe, publicada.
-- Da por buena UNA, la primera de su empresa desde el 01/10. Se comprueba en ERP10 y de vuelta en Sumied antes de dar por buenas las demás.
-- Y propone una más, que hoy por la mañana no se podía leer (su PDF pesa más de 7 MB): vista en su papel y contrastada con los libros, no está.
-- No escribe en los libros: lo hace la cola, después de mirar en ERP10. No se envía nada a ningún cliente. Vuelta atrás: supabase/vuelta-atras/20261230T2000_vvtwk1_ven3_la_primera.down.sql
do $$
begin
  if not exists (select 1 from public.conta_drive_fichero where id = '7c1021dc-0d60-4a98-a99a-ea9ebad15268') then raise notice 'VEN3: aquí no están esos ficheros: nada que hacer.'; return; end if;
  if public._conta_venta_papel_pedir(array['7c1021dc-0d60-4a98-a99a-ea9ebad15268']::uuid[], 'lista') <> 1 then raise exception 'VEN3: la primera no estaba propuesta. No se toca nada.'; end if;
  if public._conta_venta_papel_pedir(array['732fde1c-e177-470d-93f0-565a77e02c6e']::uuid[]) <> 1 then raise exception 'VEN3: la que faltaba por proponer no es la mirada. No se toca nada.'; end if;
  if (select count(*) || '/' || sum((venta ->> 'total')::numeric) || '/' || count(*) filter (where estado = 'lista') from public.conta_venta_papel) <> '41/42569.36/1' then
    raise exception 'VEN3: tenían que ser 41 por 42.569,36 y una dada por buena. No se toca nada.';
  end if;
  raise notice 'VEN3: una dada por buena y 40 esperando.';
end $$;
