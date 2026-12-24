-- scripts/conta/produccion/cuentas/a22c-banco-revisado-uno-a-uno.sql
-- A22c (20261224T1400 y T1410) · LO QUE CUENTA LA TANDA. SOLO LEE. Ejecuta la lectura de «Bancos › Sin justificante» como un administrador (sin
-- nombres): en QBO, octubre y noviembre salen igual; en Frango, de serie, pasa a verse el año entero con lo revisado uno a uno.
-- quieta: los movimientos de esos meses ya están cargados; si alguien casa uno a mitad del ensayo, se repite.
select clave, valor from (select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub',
  (select user_id::text from public.user_profiles where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655' and active and role = 'admin' order by created_at limit 1))::text, false) as x) p,
  lateral (select 'Medido como' clave, 'el administrador de QBO (solo la lectura)' valor) y;
select k.clave, k.valor
  from (select case when exists (select 1 from public.company c where c.id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and public.belongs_to_account(c.account_id))
                    then public.conta_banco_justificantes_datos('58e574ec-012a-4483-9f5b-3501cc023ba4', date '2026-10-01', date '2026-11-30') else '{}'::jsonb end r) d,
  lateral (values
    (1, 'QBO, octubre y noviembre · movimientos', jsonb_array_length(coalesce(d.r -> 'movimientos', '[]'))::text),
    (2, 'QBO, octubre y noviembre · casados', jsonb_array_length(coalesce(d.r -> 'casados', '[]'))::text),
    (3, 'QBO, octubre y noviembre · apuntes del banco', jsonb_array_length(coalesce(d.r -> 'apuntes', '[]'))::text),
    (4, 'QBO, octubre y noviembre · el libro de los terceros', jsonb_array_length(coalesce(d.r -> 'libro', '[]'))::text),
    (5, 'QBO, octubre y noviembre · recibidas que pueden casar', jsonb_array_length(coalesce(d.r -> 'recibidas', '[]'))::text),
    (6, 'QBO · movimientos revisados uno a uno', jsonb_array_length(coalesce(d.r -> 'revisiones', '[]'))::text)
  ) k(o, clave, valor) order by k.o;
select clave, valor from (select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub',
  (select user_id::text from public.user_profiles where account_id = 'a175c0b8-2eaf-4285-9688-53042910a86e' and active and role = 'admin' order by created_at limit 1))::text, false) as x) p,
  lateral (select 'Medido después como' clave, 'el administrador de la cuenta de Frango (solo la lectura)' valor) y;
select k.clave, k.valor
  from (select case when exists (select 1 from public.company c where c.id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065' and public.belongs_to_account(c.account_id))
                    then public.conta_banco_justificantes_datos('bd73d3ae-2a43-4896-a70a-73f92b62c065', null, date '2026-12-22') else '{}'::jsonb end r) d,
  lateral (select count(*) filter (where e ->> 'estado' = 'con_documento') con, count(*) filter (where e ->> 'estado' = 'apuntado') apu,
                  count(*) filter (where e ->> 'estado' = 'no_lleva') no_, count(*) filter (where e ->> 'estado' = 'falta') fal
             from jsonb_array_elements(coalesce(d.r -> 'revisiones', '[]')) e) v,
  lateral (values
    (1, 'Frango · se ve desde', coalesce(d.r ->> 'desde', 'no está')),
    (2, 'Frango · movimientos', jsonb_array_length(coalesce(d.r -> 'movimientos', '[]'))::text),
    (3, 'Frango · revisados con documento', v.con::text),
    (4, 'Frango · revisados y apuntados sin el PDF', v.apu::text),
    (5, 'Frango · revisados que no lo necesitan', v.no_::text),
    (6, 'Frango · revisados a los que les falta', v.fal::text)
  ) k(o, clave, valor) order by k.o;
select 'Frango · asientos' clave, count(*)::text valor from public.journal_entry where company_id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065';
select 'Claims al acabar' clave, coalesce(nullif(set_config('request.jwt.claims', '', false), ''), 'quitados') valor;
