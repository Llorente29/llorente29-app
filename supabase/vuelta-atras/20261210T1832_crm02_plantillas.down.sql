-- supabase/vuelta-atras/20261210T1832_crm02_plantillas.down.sql
--
-- CRM02 · Vuelta atrás de la 1832: quita las plantillas de sector y la función que las pone. Lo que una plantilla ya
-- creó en una cuenta (objetos, campos, embudos) se queda: es de la 1830 y se va con su vuelta atrás. Va antes que ella.
drop function if exists public.conta_crm_aplicar_plantilla(uuid, text);
drop table if exists public.conta_crm_plantilla;
