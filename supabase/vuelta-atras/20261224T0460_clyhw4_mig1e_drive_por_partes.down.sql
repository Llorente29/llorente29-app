-- supabase/vuelta-atras/20261224T0460_clyhw4_mig1e_drive_por_partes.down.sql
--
-- MIG1e · Quita el tope: vuelve a buscar la carpeta de todas las empresas.
select public._restaurar_funcion('public.conta_drive_por_buscar(integer)', '20261224T0460_clyhw4_mig1e_drive_por_partes');
alter table public.conta_drive_conexion drop column if exists leer_solo;
