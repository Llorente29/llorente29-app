-- supabase/vuelta-atras/20261205T0950_k13r_prorrata.down.sql
-- K13r · vuelta atrás de la 0950: las dos funciones y las dos columnas, fuera (con ellas, la prorrata puesta entre medias
-- en alguna empresa y las casillas marcadas). No toca ningún asiento: los ya propuestos con prorrata se vuelven a proponer
-- sin ella al abrirlos.
drop function if exists public.conta_recibida_prorrata(uuid, boolean, text);
drop function if exists public.conta_empresa_prorrata(uuid, numeric);
alter table public.supplier_invoice drop column if exists vat_prorrata;
alter table public.company drop column if exists vat_prorrata_pct;
