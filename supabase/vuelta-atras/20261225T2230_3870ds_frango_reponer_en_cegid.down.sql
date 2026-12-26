-- supabase/vuelta-atras/20261225T2230_3870ds_frango_reponer_en_cegid.down.sql
-- Las dos funciones, desde su respaldo, y fuera la tabla. Lo que ya haya entrado en Cegid se queda allí (y su envío, en conta_erp10_envio).
select public._restaurar_funcion('public.conta_erp10_cola(integer)', '20261225T2230_3870ds_frango_reponer_en_cegid');
select public._restaurar_funcion('public.conta_erp10_por_salir(uuid,date)', '20261225T2230_3870ds_frango_reponer_en_cegid');
drop table if exists public.conta_erp10_reponer;
