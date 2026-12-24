-- supabase/migrations/20261224T1130_vxkh92_act1_empresa_con_baja_futura.sql
-- cambia: filas de public.company · prueba: supabase/staging/sql/20261224_vxkh92_act1_empresa_con_baja_futura_prueba.sql
--
-- ACT1 (24/12) · La empresa del código 711 vuelve a estar activa (Julio, 24/12: «en cegid actividad tiene»).
-- El alta desde ERP10 la dejó no activa el 21/12 porque su única actividad tiene fecha de baja, sin mirar que la fecha es el 31/12/2026: aún
-- trabaja. La regla se corrige en el mismo PR (todasDeBaja, _shared/erp10Alta.ts); esto corrige la fila, por la puerta de siempre
-- (conta_activar_empresa: deja su apunte en conta_empresa_activada). Sus facturas del despacho de octubre y noviembre ya están en sus libros,
-- traídas de ERP10, y no se repiten. Donde la empresa no existe (staging), no hace nada.
--
-- Vuelta atrás: supabase/vuelta-atras/20261224T1130_vxkh92_act1_empresa_con_baja_futura.down.sql

select public.conta_activar_empresa(c.id)
  from public.company c
 where c.id = 'a4966052-1d1d-42f6-ba90-783d1ff68eed' and not c.is_active
   and exists (select 1 from public.company_activity a where a.company_id = c.id and a.ended_on >= date '2026-12-24');
