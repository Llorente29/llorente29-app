-- AUT2 · la vuelta atrás: la función como estaba, y fuera los disparadores, las funciones, la columna y la tabla. Cada empresa se queda con lo que esté haciendo.
-- Los tres cierres, al principio y siempre en el mismo orden.
lock table public.company, public.company_tax_profile, public.company_purchase_setting in access exclusive mode;
drop trigger if exists conta_automatizacion_regimen on public.company_tax_profile;
drop trigger if exists conta_automatizacion_empresa_nueva on public.company;
select public._restaurar_funcion('public.conta_ajustes_compras_guardar(uuid,boolean,boolean,text)', '20270101T1400_b8ucmc_aut2_lo_normal_del_despacho');
drop function if exists public.conta_automatizacion_seguir(uuid, uuid[], text);
drop function if exists public.conta_automatizacion_despacho_poner(uuid, boolean, boolean, text);
drop function if exists public._conta_automatizacion_regimen();
drop function if exists public._conta_automatizacion_empresa_nueva();
drop function if exists public._conta_automatizacion_toca(uuid);
alter table public.company_purchase_setting drop column if exists segun_despacho;
drop table if exists public.conta_automatizacion_despacho;
notify pgrst, 'reload schema';
