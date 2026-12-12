-- supabase/vuelta-atras/20261216T1510_e5c2_quitar_prorrata_vieja.down.sql
--
-- E5c-2 · Vuelta atrás de la 1510: la columna vieja otra vez (con su comprobación y su comentario «SIN USO» de la E5c),
-- rellena con el % de cada perfil con la prorrata marcada (el mismo dato), y conta_empresa_prorrata desde su respaldo (la
-- de la E5c, que escribe en el perfil), con sus permisos.
alter table public.company add column if not exists vat_prorrata_pct numeric(5,2)
  constraint company_vat_prorrata_pct_check check (vat_prorrata_pct between 0 and 100);
comment on column public.company.vat_prorrata_pct is
  'E5c · SIN USO: la prorrata está en company_tax_profile (vat_prorata y vat_prorata_pct). Se borra en la tanda siguiente (E5c-2).';
update public.company c set vat_prorrata_pct = tp.vat_prorata_pct
  from public.company_tax_profile tp where tp.company_id = c.id and tp.vat_prorata;
select public._restaurar_funcion('public.conta_empresa_prorrata(uuid,numeric)', '20261216T1510_e5c2_quitar_prorrata_vieja');
revoke all on function public.conta_empresa_prorrata(uuid, numeric) from public, anon;
grant execute on function public.conta_empresa_prorrata(uuid, numeric) to authenticated;
comment on function public.conta_empresa_prorrata(uuid, numeric) is
  'K13r · Pone (o quita, con vacío o 100) el % de prorrata del IVA de una empresa de tu cuenta. Solo quien administra la cuenta.';
