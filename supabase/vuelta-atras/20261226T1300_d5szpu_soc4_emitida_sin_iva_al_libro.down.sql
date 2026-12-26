-- supabase/vuelta-atras/20261226T1300_d5szpu_soc4_emitida_sin_iva_al_libro.down.sql
-- SOC4 · El tipo de un apunte de I.V.A. traído, como estaba. Lo ya traído se queda en el libro.
-- Con las funciones del PR ya publicadas, volver antes a las anteriores: si no, una emitida sin I.V.A. entraría «sin tipo» y fuera del libro.
select public._restaurar_funcion('public._conta_traer_tipo_iva(jsonb,jsonb,jsonb)', '20261226T1300_d5szpu_soc4_emitida_sin_iva_al_libro');
