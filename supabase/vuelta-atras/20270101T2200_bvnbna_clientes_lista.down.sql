-- Vuelta atrás de 20270101T2200: fuera la lectura nueva. El front de «Clientes» la necesita: antes, volver el front a la versión anterior.
-- sin prueba con datos: la función solo lee y no crea ni cambia datos; quitarla no puede perder nada.
drop function if exists public.conta_crm_clientes_lista(uuid);
