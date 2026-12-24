-- scripts/conta/produccion/cuentas/a22b-banco-falta-el-documento.sql
-- A22b (20261224T1200) · LO QUE CUENTA LA TANDA. SOLO LEE. Ejecuta la lectura de «Bancos › Sin justificante» en QBO, de octubre y
-- noviembre (como el administrador, sin nombres): lo que ya daba tiene que salir igual, y lo nuevo, con filas.
-- quieta: los movimientos de octubre y noviembre ya están cargados; si alguien casa uno a mitad del ensayo, se repite.
select clave, valor from (select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub',
  (select user_id::text from public.user_profiles where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655' and active and role = 'admin' order by created_at limit 1))::text, false) as x) p,
  lateral (select 'Medido como' clave, 'el administrador de QBO (solo la lectura)' valor) y;
select k.clave, case when k.nuevo and d.r -> 'libro' is null then 'todavía no' else k.valor end valor
  from (select case when exists (select 1 from public.company c where c.id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and public.belongs_to_account(c.account_id))
                    then public.conta_banco_justificantes_datos('58e574ec-012a-4483-9f5b-3501cc023ba4', date '2026-10-01', date '2026-11-30') else '{}'::jsonb end r) d,
  lateral (values
    (1, false, 'QBO, octubre y noviembre · movimientos', jsonb_array_length(coalesce(d.r -> 'movimientos', '[]'))::text),
    (2, false, 'QBO, octubre y noviembre · casados', jsonb_array_length(coalesce(d.r -> 'casados', '[]'))::text),
    (3, false, 'QBO, octubre y noviembre · apuntes del banco', jsonb_array_length(coalesce(d.r -> 'apuntes', '[]'))::text),
    (4, true, 'QBO, octubre y noviembre · casados y enlazados con su factura',
      (select count(*) from jsonb_array_elements(coalesce(d.r -> 'casados', '[]')) e where (e ->> 'enlazada')::boolean)::text),
    (5, true, 'QBO, octubre y noviembre · el libro de los terceros, con líneas', (jsonb_array_length(coalesce(d.r -> 'libro', '[]')) > 0)::text)
  ) k(o, nuevo, clave, valor) order by k.o;
select 'Claims al acabar' clave, coalesce(nullif(set_config('request.jwt.claims', '', false), ''), 'quitados') valor;
