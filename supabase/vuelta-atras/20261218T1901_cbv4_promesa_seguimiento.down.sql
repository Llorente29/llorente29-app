-- supabase/vuelta-atras/20261218T1901_cbv4_promesa_seguimiento.down.sql
--
-- CBV4 · Vuelta atrás de la 1901: devuelve conta_crm_cobranza_dia a la de CBV1 (del respaldo, byte a byte) y quita las tres
-- funciones nuevas. Las tareas «Promesa incumplida» ya creadas se quedan: son tareas normales del CRM.
set local lock_timeout = '20s';
select public._restaurar_funcion('public.conta_crm_cobranza_dia()', '20261218T1901_cbv4_promesa_seguimiento');
drop function if exists public.conta_crm_cobranza_promesas_dia(date);
drop function if exists public._conta_crm_cobranza_pagos(uuid, uuid, date, date, date);
drop function if exists public._conta_crm_cobranza_importe_texto(bigint);
