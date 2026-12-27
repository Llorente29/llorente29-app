-- Vuelta atrás de POR1a: quita el cerrojo. Los perfiles que dejó inactivos
-- siguen inactivos (no se abre ningún acceso al deshacer).
drop trigger if exists trg_por1a_cerrojo on public.user_profiles;
drop function if exists public._por1a_cerrojo();
drop function if exists public._portal_abierto(uuid);
