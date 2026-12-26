-- supabase/vuelta-atras/20261226T2230_w8i3b8_pdf_de_los_dias_y_de_just_eat.down.sql · PAP3: vuelven las dos de antes y se va la nueva.
select public._restaurar_funcion('public.conta_erp10_pdf_pendientes(integer)', '20261226T2230_w8i3b8_pdf_de_los_dias_y_de_just_eat');
select public._restaurar_funcion('public.conta_correo_papeles_que_faltan(uuid)', '20261226T2230_w8i3b8_pdf_de_los_dias_y_de_just_eat');
drop function if exists public._conta_correo_papeles_que_faltan(uuid);
