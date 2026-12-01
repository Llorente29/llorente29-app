-- supabase/migrations/20261130T1708_bq1_pestana_bloqueo_aviso.sql
--
-- BQ1 · A quién se avisa por correo cuando un usuario bloqueado intenta abrir la pestaña de Sumied (Julio, 30/11). Es
-- la dirección de Julio, no un dato de un cliente. No había ningún ajuste ni variable para esto: va en la base, en
-- conta_bitrix_pestana_bloqueo_ajuste, y la función lo lee en cada intento (cambiarlo es un update de esta fila).
-- Vuelta atrás: supabase/vuelta-atras/20261130T1708_bq1_pestana_bloqueo_aviso.down.sql

insert into public.conta_bitrix_pestana_bloqueo_ajuste (clave, valor) values ('aviso_para', 'jgcolon@idasal.com')
on conflict (clave) do nothing;
