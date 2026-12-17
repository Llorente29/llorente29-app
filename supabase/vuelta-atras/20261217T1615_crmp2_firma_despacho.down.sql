-- Vuelta atrás de 20261217T1615_crmp2_firma_despacho: quita lo que añadió (dos funciones y la tabla). Se pierde la
-- firma guardada (los correos vuelven a salir sin firma). No toca nada más.
drop function if exists public.conta_crm_canal_firma_guardar(uuid, text, boolean);
drop function if exists public.conta_crm_canal_firma_leer(uuid);
drop table if exists public.conta_crm_canal_firma;
