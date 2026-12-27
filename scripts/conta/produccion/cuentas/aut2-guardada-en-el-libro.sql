-- scripts/conta/produccion/cuentas/aut2-guardada-en-el-libro.sql
--
-- AUT2 · la cola de «Facturas recibidas» que cuenta conta_documentos_recibidos, antes, con la tanda y después · SOLO LEE y solo saca números.
-- En la empresa de la captura (la que guardó con el número 98 la factura 2026/1/2967), en los 20 autónomos con más facturas y en las 5 sociedades con
-- más facturas de esa cuenta. Con la tanda: lo guardado en el libro pasa a «apuntada» en los autónomos y las sociedades no cambian.
-- Los «claims» son los de un administrador del despacho, y se quitan al final.
select clave, valor from ( -- quieta: solo elige con qué administrador se mide; lo que devuelve es siempre la misma frase
  select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub',
  (select u.user_id::text from public.user_profiles u join public.company c on c.account_id = u.account_id join public.conta_estimacion_grupo g on g.company_id = c.id
     join public.supplier_invoice i on i.id = g.documento_id where g.documento = 'recibida' and i.invoice_number = '2026/1/2967' and g.numero = 98 and u.active and u.role = 'admin'
    order by u.created_at limit 1))::text, false) as x) p, lateral (select 'Medido como' clave, 'un administrador del despacho' valor) y;
with la as (
  select g.company_id id, i.account_id from public.conta_estimacion_grupo g join public.supplier_invoice i on i.id = g.documento_id
   where g.documento = 'recibida' and i.invoice_number = '2026/1/2967' and g.numero = 98 limit 1
), n as materialized (
  select c.id, public._conta_303_estimacion(c.id) est, count(*) n from la join public.company c on c.account_id = la.account_id
    join public.supplier_invoice i on i.company_id = c.id where i.invoice_date >= current_date - 365 group by 1, 2
), elegidas as (
  select 'captura' g, id from la
  union all (select 'autonomos', id from n where est order by n desc, id limit 20)
  union all (select 'sociedades', id from n where not est order by n desc, id limit 5)
), x as materialized (
  select e.g, f->>'estado' estado, count(*) n from elegidas e
    cross join lateral jsonb_array_elements(public.conta_documentos_recibidos(e.id, (date_trunc('month', current_date) - interval '11 months')::date, (date_trunc('month', current_date) + interval '1 month - 1 day')::date)->'filas') f
   where f->>'tipo' = 'factura' and public.belongs_to_account((select account_id from la)) group by 1, 2
)
select clave, valor::text from (
  select 1 o, 'La de la captura · por revisar' clave, coalesce(sum(n) filter (where g = 'captura' and estado = 'para_mirar'), 0) valor from x
  union all select 2, 'La de la captura · por aclarar', coalesce(sum(n) filter (where g = 'captura' and estado = 'por_aclarar'), 0) from x
  union all select 3, 'La de la captura · hechas', coalesce(sum(n) filter (where g = 'captura' and estado = 'apuntada'), 0) from x
  union all select 4, '20 autónomos · esperan', coalesce(sum(n) filter (where g = 'autonomos' and estado in ('para_mirar', 'por_aclarar')), 0) from x
  union all select 5, '20 autónomos · hechas', coalesce(sum(n) filter (where g = 'autonomos' and estado = 'apuntada'), 0) from x
  union all select 6, '5 sociedades · esperan', coalesce(sum(n) filter (where g = 'sociedades' and estado in ('para_mirar', 'por_aclarar')), 0) from x
  union all select 7, '5 sociedades · hechas', coalesce(sum(n) filter (where g = 'sociedades' and estado = 'apuntada'), 0) from x
) z order by o;
select clave, valor from (select set_config('request.jwt.claims', '', false) x) p, lateral (select 'Quitado' clave, 'sí' valor) y;
