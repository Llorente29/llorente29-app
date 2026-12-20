-- supabase/vuelta-atras/20261220T0200_shmywd_alt7e_lista_rapida_y_salida_a_mano.down.sql
-- ALT7e · vuelta atrás: las dos funciones vuelven a como estaban (del respaldo). La lista vuelve a no caber en 8 s con 1.564 empresas y
-- la salida vuelve a encenderse sola a las 07:10 si la primera noche cuadra. Los ítems ya apuntados como «cuadra» no se tocan (siguen en prueba).
select public._restaurar_funcion('public.conta_alta_bloque_revisar_cuadre(timestamptz)', '20261220T0200_shmywd_alt7e_lista_rapida_y_salida_a_mano');
select public._restaurar_funcion('public.conta_despacho_erp10_casar(uuid,jsonb,uuid)', '20261220T0200_shmywd_alt7e_lista_rapida_y_salida_a_mano');
-- _restaurar_funcion no devuelve los comentarios: se ponen los de antes.
comment on function public.conta_despacho_erp10_casar(uuid, jsonb, uuid) is
  'E7b · Casa la lista de empresas leída de ERP10 con la del despacho (por NIF; después por código): actualiza código, origen y lo de ERP10, crea las que faltan («Solo en ERP10»), marca las que ya no salen y nunca borra. Solo la llama el servidor (conta-erp10-empresas), después de comprobar que quien pulsa es administrador del despacho.';
comment on function public.conta_alta_bloque_revisar_cuadre(timestamptz) is
  'ALT7c2 · SOLO service_role, cron 07:10 de Madrid (p_ahora solo para probar). La PRIMERA noche válida de cada ítem en prueba: cuadra al céntimo (0 dif., 4 libros, nivel 1) → salida real sola; no cuadra → se queda en prueba con cuadre_<libro>; frena el lote si n > 3 o > 10 %. Un correo por lote y noche, solo recuentos.';
