-- supabase/vuelta-atras/20261219T1500_f4c2_ficha_una_lectura.down.sql
--
-- Ficha v4 · PR 2 · Vuelta atrás de la 1500: quita las tres funciones nuevas y la tabla de avisos pospuestos. La 1500 solo
-- añadió; no cambió nada existente, así que no hay nada que restaurar. Lo pospuesto se pierde (los avisos vuelven a salir):
-- por eso el recuento de la tanda lo cuenta antes. La pantalla, sin conta_crm_ficha_primera, lee como en el PR 1.
-- Quita también conta_crm_ficha_base, que solo existió en staging (la primera versión de la 1500 en la rama): con «if
-- exists», en producción no hace nada.
-- sin prueba con datos: solo quita lo que la 1500 creó.
set local lock_timeout = '20s';
drop function if exists public.conta_crm_ficha_primera(uuid, uuid, int);
drop function if exists public.conta_crm_ficha_base(uuid, uuid, int);
drop function if exists public.conta_crm_ficha_aviso_pospuesto_deshacer(uuid, uuid);
drop function if exists public.conta_crm_ficha_aviso_posponer(uuid, uuid, text, text, date, text, boolean, jsonb);
drop table if exists public.conta_crm_ficha_aviso_pospuesto;
