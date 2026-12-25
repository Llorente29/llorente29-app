-- MIG1 · Cuántos clientes de ERP10 están en Sumied. SOLO LEE. Solo recuentos (T11). quieta: altas de una en una.
with z as materialized (
  select d.account_id, d.codigo, d.company_id, d.erp10, d.erp10_falta_desde is null viva, upper(regexp_replace(coalesce(d.erp10->>'nif', ''), '[^A-Za-z0-9]', '', 'g')) nif, coalesce(d.erp10->>'baja', '') baja,
         exists (select 1 from public.company c where c.id = d.company_id and c.is_active) dentro, coalesce(c2.is_active, false) activa, d.erp10_leida_en
    from public.conta_despacho_empresa d left join public.company c2 on c2.id = d.company_id
   where d.codigo is not null and d.erp10 is not null and not exists (select 1 from public.conta_erp10_salida_empresa s where s.company_id = d.company_id and s.es_pruebas)),
t as materialized (
  select z.*, case when nif ~ '^[0-9XYZKLM]' then 'a' when nif ~ '^[A-Z]' then 's' else 'n' end tipo,
         baja <> '' and (baja !~ '^\d{4}-\d{2}-\d{2}' or left(baja, 10) <= current_date::text) de_baja,
         (select a.lectura->>'estado' from public.conta_semaforo_autonomo a where a.account_id = z.account_id and a.codigo = z.codigo limit 1) lec,
         exists (select 1 from public.conta_semaforo_autonomo a where a.account_id = z.account_id and a.codigo = z.codigo) en_sem,
         exists (select 1 from public.conta_semaforo_autonomo a where a.account_id = z.account_id and a.codigo = z.codigo and a.leido_en is not null) leido,
         exists (select 1 from public.conta_semaforo_autonomo a where a.account_id = z.account_id and a.codigo = z.codigo and a.error is not null) con_error,
         (select a.error from public.conta_semaforo_autonomo a where a.account_id = z.account_id and a.codigo = z.codigo limit 1) err
    from z where viva),
fa as materialized (select * from t where not dentro and not de_baja and tipo = 'a'),
g as (select regexp_replace(err, '[0-9]+', '#', 'g') e, count(*) n, row_number() over (order by count(*) desc) r from fa where err is not null and not leido group by 1),
v(o, clave, valor) as (values
  (1, 'suben a ERP10', (select count(*) from public.conta_erp10_salida_empresa s join public.company c on c.id = s.company_id and c.is_active where s.encendida and s.es_pruebas is not true)),
  (2, 'recibidas solas', (select count(*) from public.conta_erp10_salida_empresa s join public.company c on c.id = s.company_id and c.is_active where s.recibidas_solas and s.es_pruebas is not true)),
  (3, 'con código', (select count(*) from public.conta_erp10_salida_empresa s join public.company c on c.id = s.company_id and c.is_active where nullif(btrim(s.codigo_erp10), '') is not null and s.es_pruebas is not true)),
  (4, 'faltan autónomos: ni leídos ni error', (select count(*) from fa where not leido and not con_error)), (5, 'leídos', (select count(*) from fa where leido)), (6, 'leídos y con error', (select count(*) from fa where leido and con_error)),
  (7, 'error que habla de libros, asientos o contabilidad', (select count(*) from fa where err ~* '(libro|asiento|contabil|sin movim|ejercicio)')), (8, 'error: no contesta', (select count(*) from fa where err ~* '(no ha contestado|tard)')),
  (9, 'error: permiso o no existe', (select count(*) from fa where err ~* 'no existe')),
  (10, 'grupo 1', (select n from g where r = 1)), (11, 'grupo 2', (select n from g where r = 2)), (12, 'grupo 3', (select n from g where r = 3)), (13, 'grupo 1 http 404', (select (e ~ 'no existe|no est')::int from g where r = 1)),
  (14, 'faltan autónomos: laboral o renta sin contabilidad', (select count(*) from fa where coalesce(erp10->>'contabilidad', '') = '' )),
  (15, 'leídos: directa', (select count(*) from fa where leido and erp10->>'contabilidad' = 'directa')), (16, 'leídos: módulos', (select count(*) from fa where leido and erp10->>'contabilidad' = 'modulos')), (17, 'leídos: general', (select count(*) from fa where leido and erp10->>'contabilidad' = 'general')),
  (18, 'con error: directa', (select count(*) from fa where not leido and erp10->>'contabilidad' = 'directa')), (19, 'con error: módulos', (select count(*) from fa where not leido and erp10->>'contabilidad' = 'modulos')), (20, 'con error: general', (select count(*) from fa where not leido and erp10->>'contabilidad' = 'general')),
  (21, 'con error: solo laboral', (select count(*) from fa where not leido and (erp10->>'laboral')::boolean and not coalesce((erp10->>'obligaciones')::boolean, false))),
  (22, 'cuadrados: a punto', (select count(*) from public.conta_cliente_a_punto)),
  (23, 'último error, leído hace menos de 3 días', (select count(*) from public.conta_semaforo_autonomo where leido_en > now() - interval '3 days')))
select clave, coalesce(valor, 0) valor from v order by o;
