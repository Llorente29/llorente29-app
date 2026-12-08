-- supabase/vuelta-atras/20261216T1610_e5b2_valores_del_despacho.down.sql
--
-- E5b2 · Vuelta atrás de la 1610, al revés: las cinco funciones, desde su respaldo (byte a byte); las empresas que
-- heredaban se quedan con su valor EFECTIVO de ese momento como propio (así nadie cambia de criterio de caja, SII ni
-- prorrata al volver); las columnas otra vez sin NULL y con su valor por defecto; la restricción «a la par» de la E5c; y
-- fuera la tabla del despacho y sus dos funciones.
select public._restaurar_funcion('public.conta_recibida_prorrata(uuid,boolean,text)', '20261216T1610_e5b2_valores_del_despacho');
select public._restaurar_funcion('public.conta_despacho_trimestre(uuid,integer,text,date)', '20261216T1610_e5b2_valores_del_despacho');
select public._restaurar_funcion('public.conta_impuesto_303_fichero(uuid)', '20261216T1610_e5b2_valores_del_despacho');
select public._restaurar_funcion('public.conta_impuesto_reglas(uuid)', '20261216T1610_e5b2_valores_del_despacho');
select public._restaurar_funcion('public.conta_impuesto_303_calcular(uuid,integer,text)', '20261216T1610_e5b2_valores_del_despacho');

update public.company_tax_profile tp
   set vat_cash_basis = e.vat_cash_basis, sii = e.sii, vat_prorata = e.vat_prorata, vat_prorata_pct = e.vat_prorata_pct
  from public.company_tax_profile x cross join lateral public.conta_parametros_efectivos(x.company_id) e
 where x.company_id = tp.company_id and (tp.vat_cash_basis is null or tp.sii is null or tp.vat_prorata is null);

alter table public.company_tax_profile drop constraint if exists company_tax_profile_prorrata_a_la_par;
alter table public.company_tax_profile alter column vat_cash_basis set default false, alter column vat_cash_basis set not null;
alter table public.company_tax_profile alter column sii set default false, alter column sii set not null;
alter table public.company_tax_profile alter column vat_prorata set default false, alter column vat_prorata set not null;
alter table public.company_tax_profile add constraint company_tax_profile_prorrata_a_la_par
  check ((not vat_prorata and vat_prorata_pct is null) or (vat_prorata and vat_prorata_pct is not null and vat_prorata_pct < 100));
comment on column public.company_tax_profile.vat_cash_basis is null;
comment on column public.company_tax_profile.sii is null;
comment on column public.company_tax_profile.vat_prorata is
  'E5c · «Aplicar prorrata I.V.A.» (ERP10, Definiciones › Parámetros › Parametrización). El ÚNICO dato de la prorrata: lo leen las recibidas, el 303 y el despacho. Marcada, con su % (vat_prorata_pct).';
comment on column public.company_tax_profile.vat_prorata_pct is
  'E5c · El % de prorrata del año (de 0 a menos de 100), solo con vat_prorata marcada (lo pide Sumied; ERP10 no). Lo aplica cada recibida con «Prorrata I.V.A.» marcada, salvo que tenga su propio % deducible.';

drop function if exists public.conta_parametros_despacho_poner(uuid, jsonb);
drop function if exists public.conta_parametros_efectivos(uuid);
drop function if exists public._e5b2_heredan(int);
drop table if exists public.conta_parametros_despacho;
