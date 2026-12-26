-- supabase/vuelta-atras/20261226T0800_em4x7z_fx27_qbo_concepto_cuota.down.sql
--
-- Vuelta atrás de la 0800 (FX27): fuera el concepto que puso la tanda. Si alguien lo ha cambiado después, no lo toca. Lo ya facturado guarda su propio concepto.
-- sin prueba con datos: staging no tiene a QBO y la vuelta atrás sale sin hacer nada; se ensayó en local con filas inventadas.
set local lock_timeout = '20s';
delete from public.conta_cegid_concepto_elegido
 where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and que = 'suscripcion' and md5(gc_id) = '695a5f763d75dc2d2dd3d956d8dbf9fa' and concepto = '00001' and quien = 'Julio (26/12, FX27)';
