-- supabase/vuelta-atras/20261228T2345_d5szpu_alt9_modulos_en_bloque.down.sql
-- El alta en bloque, otra vez solo para la directa simplificada. Los de módulos ya dados de alta se quedan («not valid»: su ítem no lo impide).
select public._restaurar_funcion('public.conta_alta_bloque_crear(uuid,jsonb,text)', '20261228T2345_d5szpu_alt9_modulos_en_bloque');
select public._restaurar_funcion('public.conta_semaforo_guardar_lectura(uuid,text,jsonb,text)', '20261228T2345_d5szpu_alt9_modulos_en_bloque');
alter table public.conta_alta_bloque_item drop constraint if exists conta_alta_bloque_item_regimen_check;
alter table public.conta_alta_bloque_item add constraint conta_alta_bloque_item_regimen_check check (regimen in ('simplificada', 'normal')) not valid;
