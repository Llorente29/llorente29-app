-- Vuelta atrás de 20261211T0930_a01b_activar_empresa.sql: quita lo que añadió. Las empresas ya activadas siguen
-- activas (es un dato, no estructura); si alguna debe volver a inactiva, se hace a mano.
drop function if exists public.conta_activar_empresa(uuid);
drop table if exists public.conta_empresa_activada;
