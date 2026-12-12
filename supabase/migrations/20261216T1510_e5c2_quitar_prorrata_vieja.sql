-- supabase/migrations/20261216T1510_e5c2_quitar_prorrata_vieja.sql
--
-- E5c-2 · El segundo paso de la E5c (20261216T1500): se borra lo que la prorrata en un solo dato dejó sin uso (borrar va en
-- dos pasos: CLAUDE.md, «Destruir o mover»). Se aplica DESPUÉS de fusionar la E5c y de que Vercel diga READY: desde
-- entonces el front publicado no lee ni llama a nada de esto.
--   · company.vat_prorrata_pct (K13r, 0950): la prorrata está en company_tax_profile (vat_prorata y vat_prorata_pct).
--   · conta_empresa_prorrata(uuid, numeric): la llamaba «Tus impuestos», que ya no guarda la prorrata (se guarda en
--     Parámetros con el upsert del perfil). Respaldo antes, para la vuelta atrás.
-- La 1500 para si alguna empresa tiene un % en la columna vieja que no está en su perfil; esta, también (nada se pierde).
-- Vuelta atrás: supabase/vuelta-atras/20261216T1510_e5c2_quitar_prorrata_vieja.down.sql

do $$
declare v_mal text;
begin
  select string_agg(coalesce(c.legal_name, c.id::text), ', ') into v_mal
    from public.company c left join public.company_tax_profile tp on tp.company_id = c.id
   where c.vat_prorrata_pct is not null and c.vat_prorrata_pct < 100
     and (tp.company_id is null or not tp.vat_prorata or tp.vat_prorata_pct is distinct from c.vat_prorrata_pct);
  if v_mal is not null then
    raise exception 'E5c-2: estas empresas tienen en la columna vieja un %% que no está en su perfil fiscal; no se borra: %', v_mal;
  end if;
end $$;

select public._respaldar_funcion('public.conta_empresa_prorrata(uuid,numeric)', '20261216T1510_e5c2_quitar_prorrata_vieja');
drop function public.conta_empresa_prorrata(uuid, numeric);
alter table public.company drop column vat_prorrata_pct;
