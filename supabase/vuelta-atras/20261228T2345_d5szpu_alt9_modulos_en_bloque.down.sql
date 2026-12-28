-- supabase/vuelta-atras/20261228T2345_d5szpu_alt9_modulos_en_bloque.down.sql
-- El alta en bloque, otra vez solo para la directa simplificada. La regla de la modalidad en conta_alta_bloque_item sigue admitiendo «modulos»: con ítems de
-- módulos ya dentro, volver a la de antes («not valid» incluida) pararía cualquier cambio en ellos, y con él el lote.
select public._restaurar_funcion('public.conta_alta_bloque_crear(uuid,jsonb,text)', '20261228T2345_d5szpu_alt9_modulos_en_bloque');
select public._restaurar_funcion('public.conta_semaforo_guardar_lectura(uuid,text,jsonb,text)', '20261228T2345_d5szpu_alt9_modulos_en_bloque');
