-- supabase/vuelta-atras/20261219T1830_crmorg2_mercantil_y_aceptar.down.sql
--
-- CRMORG2 · Vuelta atrás de Mercantil y aceptar por fila (PR 2). Va DESPUÉS de la de los datos (20261219T1831).
-- Devuelve las tres funciones a su definición de antes (_restaurar_funcion, que comprueba la huella del respaldo), quita la nueva y
-- vuelve a los check de cinco áreas. Si ya hay filas con area = 'mercantil', los check no se pueden volver a poner:
-- la vuelta atrás PARA (add constraint falla) y esas filas se miran a mano antes.
-- sin prueba con datos: restaura funciones del respaldo y los check; no toca filas. Probada a mano en la base local (aplicar, deshacer, volver a aplicar).
set local lock_timeout = '20s';
select public._restaurar_funcion('public._conta_crm_responsable_poner(uuid,uuid,text,uuid,text,text)', '20261219T1830_crmorg2_mercantil_y_aceptar');
select public._restaurar_funcion('public.conta_crm_cliente_responsable_aceptar(uuid,uuid,text)', '20261219T1830_crmorg2_mercantil_y_aceptar');
select public._restaurar_funcion('public.conta_crm_cliente_responsable_descartar(uuid,uuid,text)', '20261219T1830_crmorg2_mercantil_y_aceptar');
drop function if exists public._conta_crm_responsable_aceptar_fila(uuid);
alter table public.conta_crm_cliente_responsable drop constraint if exists conta_crm_cliente_responsable_area_check;
alter table public.conta_crm_cliente_responsable
  add constraint conta_crm_cliente_responsable_area_check check (area in ('general', 'fiscal', 'contable', 'laboral', 'renta'));
alter table public.conta_crm_bitrix_campo_area drop constraint if exists conta_crm_bitrix_campo_area_area_check;
alter table public.conta_crm_bitrix_campo_area
  add constraint conta_crm_bitrix_campo_area_area_check check (area is null or area in ('general', 'fiscal', 'contable', 'laboral', 'renta'));
