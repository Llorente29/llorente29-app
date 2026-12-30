-- supabase/vuelta-atras/20261230T1930_hiqnkj_var1_reparto_de_pdf.down.sql
--
-- VAR1 · Antes, volver a desplegar la conta-drive-gastos de antes: la nueva usa esta tabla. Las facturas que ya hayan entrado se quedan, cada una con su papel; los PDF
-- separados quedan como «no se lee», para que la función de antes no los vuelva a leer enteros.
select public._restaurar_funcion('public._conta_drive_avisar()', '20261230T1930_hiqnkj_var1_reparto_de_pdf');
select public._restaurar_funcion('public._conta_drive_tomar(uuid,text)', '20261230T1930_hiqnkj_var1_reparto_de_pdf');
select public._restaurar_funcion('public.conta_drive_carpetas(uuid)', '20261230T1930_hiqnkj_var1_reparto_de_pdf');
select public._restaurar_funcion('public._conta_drive_gasto(uuid)', '20261230T1930_hiqnkj_var1_reparto_de_pdf');
drop function if exists public._conta_drive_repartos_por_mirar(integer);
drop function if exists public._conta_drive_reparto_activar(uuid, text);
drop function if exists public._conta_drive_reparto_hechas(uuid);
drop function if exists public._conta_drive_reparto_leida(uuid, text);
drop function if exists public._conta_drive_reparto_guardar(uuid, jsonb);
update public.conta_drive_fichero set estado = 'no_se_lee' where estado = 'varias';
alter table public.conta_drive_fichero drop constraint if exists conta_drive_fichero_estado_check;
alter table public.conta_drive_fichero add constraint conta_drive_fichero_estado_check
  check (estado in ('factura', 'repetida', 'repetido', 'fuera', 'no_es_factura', 'error', 'antiguo', 'no_se_lee'));
drop table if exists public.conta_drive_reparto;
