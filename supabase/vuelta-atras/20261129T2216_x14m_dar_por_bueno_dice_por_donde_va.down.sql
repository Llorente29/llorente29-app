-- supabase/vuelta-atras/20261129T2216_x14m_dar_por_bueno_dice_por_donde_va.down.sql
-- X14m · Devuelve conta_traer_dar_por_bueno de su respaldo (la de la X14i, sin «por dónde va»).
select public._restaurar_funcion('public.conta_traer_dar_por_bueno(uuid,text)', '20261129T2216_x14m_dar_por_bueno_dice_por_donde_va');
