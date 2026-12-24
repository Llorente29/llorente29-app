-- supabase/migrations/20261224T0520_clyhw4_mig1f_drive_todas.sql
-- cambia: public.conta_drive_conexion · prueba: supabase/staging/sql/20261224_clyhw4_mig1f_drive_todas_prueba.sql
--
-- MIG1f (Julio, 23/12: «lanzas el proceso directamente») · Vistas las tres primeras empresas, la lectura de Drive se abre a todas: fuera el tope de MIG1e.
-- Cambia el valor por defecto de una columna y su valor en los despachos conectados. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261224T0520_clyhw4_mig1f_drive_todas.down.sql (vuelve el tope; las carpetas ya encontradas se siguen leyendo).
alter table public.conta_drive_conexion alter column leer_solo drop default;
update public.conta_drive_conexion set leer_solo = null where leer_solo is not null;
