-- supabase/vuelta-atras/20261217T1340_fd12a_obligaciones.down.sql
--
-- FD12a · la vuelta atrás de la 1340: fuera las funciones y las cuatro tablas nuevas (con lo apuntado en ellas). No
-- toca nada de lo que existía antes: ni tax_form_deadline, ni los festivos, ni conta_impuesto_plazo.
drop function if exists public.conta_crm_obligacion_marcar(uuid, uuid, text, int, text, text, text, date, uuid);
drop function if exists public.conta_crm_cliente_modelo_quitar(uuid, uuid, date, text);
drop function if exists public.conta_crm_cliente_modelo_poner(uuid, uuid, text, text, date, text, text);
drop function if exists public.conta_crm_obligaciones_cartera(uuid, uuid, int, date);
drop function if exists public.conta_crm_cartera_de(uuid, uuid);
drop function if exists public.conta_crm_obligaciones_cliente(uuid, uuid, int, date);
drop function if exists public.conta_crm_obligaciones_vencen(uuid, uuid[], date, int);
drop function if exists public._conta_crm_periodos(text);
drop function if exists public.conta_crm_plazo(text, text, int, text);
drop function if exists public._conta_crm_plazo_por_regla(text, text, int, text);
drop table if exists public.conta_crm_cliente_modelo_periodo;
drop table if exists public.conta_crm_cliente_modelo;
drop table if exists public.conta_crm_plazo_aeat;
drop table if exists public.conta_crm_plazo_regla;
