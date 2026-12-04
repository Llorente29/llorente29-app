-- scripts/conta/produccion/cuentas/a21e-traer-lo-nuevo.sql
-- A21e (2300) · LO QUE CUENTA LA TANDA. SOLO LEE. Solo añade dos funciones: lo que cuenta es si están, y que no entra nada.
select clave, valor from (
  -- quieta: solo la crea esta tanda
  select 1 o, 'conta_traer_lo_nuevo_conocidos' clave,
         case when to_regprocedure('public.conta_traer_lo_nuevo_conocidos(uuid,date,date)') is null then 'no está' else 'está' end valor
  union all
  -- quieta: solo la crea esta tanda
  select 2, 'conta_traer_lo_nuevo',
         case when to_regprocedure('public.conta_traer_lo_nuevo(uuid,date,date,jsonb,text)') is null then 'no está' else 'está' end
  union all
  -- quieta: la tanda no trae nada; lo nuevo de ERP10 lo trae una persona desde la pantalla, después
  select 3, 'Asientos de ERP10 traídos en QBO desde el 01/11/2026',
         (select count(*)::text from public.journal_entry where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
             and external_program = 'ERP10' and entry_date >= date '2026-11-01')
) q order by o;
