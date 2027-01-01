-- supabase/vuelta-atras/20261231T0030_hiqnkj_var2_lectura_mezclada.down.sql
--
-- VAR2 · Quita la función. Los PDF ya separados se quedan separados, y las lecturas descartadas se recuperan una a una desde Documentos.
drop function if exists public._conta_drive_reparto_retirar_mezclada(uuid);
