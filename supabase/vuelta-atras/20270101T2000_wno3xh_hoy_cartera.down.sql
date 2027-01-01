-- Vuelta atrás de 20270101T2000: fuera la lectura nueva. El front, sin ella, vuelve a repartir solo por responsable.
-- sin prueba con datos: la función solo lee y no crea ni cambia datos; quitarla no puede perder nada.
drop function if exists public.conta_crm_pendientes_cartera(uuid);
