-- supabase/vuelta-atras/20261226T1405_gokp3x_gre1_en_su_modulo.down.sql
--
-- GRE1 · la vuelta atrás: se quitan de la lista de accesos; las tablas y las funciones las quita la de la T1400.
delete from public.conta_acceso_recurso where origen = 'regla' and recurso in ('conta_grupo_empresas', 'conta_grupo_empresas_miembro', 'conta_grupos', 'conta_grupo_guardar',
  'conta_grupo_borrar', 'conta_grupo_saldos', 'conta_grupo_iva');
