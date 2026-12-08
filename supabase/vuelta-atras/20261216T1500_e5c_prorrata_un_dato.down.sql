-- supabase/vuelta-atras/20261216T1500_e5c_prorrata_un_dato.down.sql
--
-- E5c · Vuelta atrás de la 1500, al revés: las dos funciones, desde su respaldo (byte a byte: las de la K13r, que leen y
-- escriben company.vat_prorrata_pct); fuera la restricción «a la par»; y los comentarios de las columnas, como estaban.
-- Lo que la 1500 pasó al perfil fiscal se queda: es el mismo % que sigue en company.vat_prorrata_pct (la columna no se
-- borra hasta la E5c-2). En producción, medido el 08/12, la 1500 no mueve ninguna fila.
select public._restaurar_funcion('public.conta_empresa_prorrata(uuid,numeric)', '20261216T1500_e5c_prorrata_un_dato');
select public._restaurar_funcion('public.conta_recibida_prorrata(uuid,boolean,text)', '20261216T1500_e5c_prorrata_un_dato');
alter table public.company_tax_profile drop constraint if exists company_tax_profile_prorrata_a_la_par;
comment on column public.company_tax_profile.vat_prorata is null;
comment on column public.company_tax_profile.vat_prorata_pct is null;
comment on column public.company.vat_prorrata_pct is
  'K13r · % de prorrata del IVA de la empresa (de 0 a 100). Vacío = sin prorrata (se deduce el 100 %). Lo aplica cada recibida con «Prorrata I.V.A.» marcada (supplier_invoice.vat_prorrata), salvo que tenga su propio % deducible.';
comment on column public.supplier_invoice.vat_prorrata is
  'K13r · La casilla «Prorrata I.V.A.» (como ERP10): marcada, la factura deduce el % de prorrata de su empresa (company.vat_prorrata_pct). Su propio vat_deductible_pct manda. Vacío = sin marcar.';
