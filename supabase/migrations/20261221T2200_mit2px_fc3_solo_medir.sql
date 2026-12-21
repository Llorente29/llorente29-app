-- supabase/migrations/20261221T2200_mit2px_fc3_solo_medir.sql
--
-- FC3 · SOLO PARA EL ENSAYO: no se aplica nunca y no llega a main. Un ensayo sin nada pendiente no toma las cuentas; con esta
-- función vacía sí, y así se mide qué fichas de QBO siguen incompletas (cuentas/claude-project-thread-mit2px-lista.sql).
create function public._conta_fc3_solo_medir() returns int language sql immutable as $f$ select 1 $f$;
revoke all on function public._conta_fc3_solo_medir() from public, anon, authenticated;
