-- Vuelta atrás de 20270101T2130: fuera la lectura nueva. El front, sin ella, deja la columna «Siguiente paso» vacía.
-- sin prueba con datos: la función solo lee y no crea ni cambia datos; quitarla no puede perder nada.
drop function if exists public.conta_crm_tareas_siguiente_paso(uuid);
