-- scripts/capturas-hubrise/reconocer.sql · SOLO LECTURA, en staging-conta.
-- Lo que hay en la cuenta A del carril (:cuenta) para sembrar las capturas de
-- HubRise, y la forma de las tablas que se siembran.
\pset pager off
\pset footer off

\echo '== COLUMNAS (obligatorias sin valor por defecto, en mayúsculas) =='
select c.table_name, string_agg(
         case when c.is_nullable = 'NO' and c.column_default is null then upper(c.column_name) else c.column_name end
         || ':' || c.udt_name, ', ' order by c.ordinal_position) as columnas
  from information_schema.columns c
 where c.table_schema = 'public'
   and c.table_name in ('sale','sale_line','menu_item','recipe_item','recipe_line','recipe_item_step',
                        'recipe_item_step_line','recipe_item_allergen','brand','sales_channel','kitchen_unit',
                        'modifier_group','modifier_option','menu_category','locations','recipe_family',
                        'brand_location_availability','menu_item_channel_price','menu_item_modifier_group',
                        'location_status','kds_line_state','menu','menu_section','brand_menu_item')
 group by c.table_name order by c.table_name;

\echo '== CHECKS =='
select conrelid::regclass, conname, pg_get_constraintdef(oid)
  from pg_constraint
 where contype = 'c' and conrelid::regclass::text in
   ('sale','sale_line','menu_item','recipe_item','recipe_line','recipe_item_step','recipe_item_allergen','brand','modifier_group','locations');

\echo '== TABLAS QUE SE PARECEN A CARTA / MODIFICADORES =='
select table_name from information_schema.tables
 where table_schema = 'public' and (table_name like 'menu%' or table_name like 'modifier%' or table_name like '%catalog%' or table_name like 'brand%')
 order by 1;

\echo '== CATÁLOGO DE ALÉRGENOS =='
select * from public.allergen;
\echo '== LOCALES =='
select id, name, address from public.locations where account_id = :'cuenta' order by name;
\echo '== MARCAS =='
select id, name, ownership_type, color, logo_url, is_active from public.brand where account_id = :'cuenta' order by name;
\echo '== CANALES =='
select id, name, slug, channel_type from public.sales_channel where account_id = :'cuenta' order by name;
\echo '== UNIDADES (global o de la cuenta) =='
select * from public.kitchen_unit limit 30;
\echo '== FAMILIAS =='
select id, name, color, icon from public.recipe_family where account_id = :'cuenta' or account_id is null order by name limit 40;
\echo '== PLATOS DE CARTA =='
select mi.id, mi.name, mi.brand_id, mi.price, mi.recipe_item_id, mi.photo_url, mi.category, mi.menu_category_id
  from public.menu_item mi where mi.account_id = :'cuenta' order by mi.brand_id, mi.name;
\echo '== CATEGORÍAS DE CARTA =='
select * from public.menu_category where account_id = :'cuenta' order by 1 limit 40;
\echo '== RECETAS =='
select ri.id, ri.name, ri.item_type, ri.family_id, ri.kitchen_photo_url,
       (select count(*) from public.recipe_line rl where rl.parent_item_id = ri.id) lineas,
       (select count(*) from public.recipe_item_step s where s.recipe_item_id = ri.id) pasos,
       (select string_agg(allergen_code || '/' || state, ',') from public.recipe_item_allergen a where a.recipe_item_id = ri.id) alergenos
  from public.recipe_item ri where ri.account_id = :'cuenta' order by ri.item_type, ri.name;
\echo '== GRUPOS DE MODIFICADORES =='
select * from public.modifier_group where account_id = :'cuenta' limit 20;
\echo '== PEDIDOS VIVOS O DE HOY POR LOCAL =='
select location_id, order_status, service_type, count(*), min(coalesce(opened_at, sold_at, created_at)) from public.sale
 where account_id = :'cuenta' and order_status is not null group by 1,2,3 order by 1,2;
\echo '== ESTADO DEL LOCAL / CIERRES =='
select table_name from information_schema.tables where table_schema='public' and (table_name like '%closure%' or table_name like 'location_status%' or table_name like '%brand_close%');
\echo '== QUIÉN FACTURA (ajustes de tique) =='
select table_name from information_schema.tables where table_schema='public' and (table_name like '%ticket%' or table_name like '%fiscal%' or table_name like 'location_invoice%');
\echo '== FOTOS EN EL STORAGE DE STAGING (cubos y número de ficheros) =='
select bucket_id, count(*), min(name), max(name) from storage.objects group by 1 order by 1;
