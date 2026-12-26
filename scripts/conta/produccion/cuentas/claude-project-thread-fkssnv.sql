-- scripts/conta/produccion/cuentas/claude-project-thread-fkssnv.sql
--
-- FRC3 · Lo que toca la tanda y lo que no puede mover. SOLO LEE. Solo recuentos y sumas (T11). En staging no está Frango: todo sale 0.
with frango as (select 'bd73d3ae-2a43-4896-a70a-73f92b62c065'::uuid as id),
suyos as (select v.* from public.conta_erp10_envio v where v.company_id = (select id from frango) and v.id in (
               '870af8a2-dd7d-4453-984c-bfc2bc801a9e',
               'af6ddc22-c96e-44c2-8307-ff30e0dde667',
               'b5b5d192-575e-4b5b-96d7-5e3b39686d3c',
               'cbd6173a-3882-4f5b-a559-c170332e61fd',
               '762bd4d6-7b46-40fd-acdc-c18db7c2d8c3',
               '407168a4-03cf-4ca5-a691-0af0b000a6e0',
               'd64f9880-0cc2-48ef-a8b9-c441b1c369a1',
               '1b456e18-2e60-4f65-af9a-f7d28360979d',
               'b656a7a7-6f16-4495-86af-5253cd293ef0',
               'da4fc296-c197-4b30-9aa8-568d03cf8632',
               'ac58be32-e6a6-4ab3-bb22-6ef03c03233b',
               'b8281d7a-e09d-47d3-b267-4f0faf8bb665',
               '15988ace-a906-4a7e-b9f3-67f3dd4e6471',
               'c33fa001-d510-4af7-8334-c892c3e13022'))
select clave, valor from (
  -- quieta: son 14 antes y después; la tanda no crea ni borra envíos
  select 1 as o, 'los envios de la tanda' as clave, (select count(*)::text from suyos) as valor
  union all
  -- se mueve: 0 antes; 14 después, sueltos o ya en la cola
  select 2, 'de ellos, sueltos, saliendo o ya en ERP10', (select count(*)::text from suyos where estado in ('enviando', 'en_erp10') or motivo like 'FRC3 · %')
  union all
  -- quieta: los abonos por la conexión en las demás sociedades no los toca esta tanda
  select 3, 'otras sociedades con los abonos por la conexion', (select count(*)::text from public.conta_erp10_salida_empresa z where z.abonos_solos and z.company_id <> (select id from frango))
  union all
  -- quieta: los asientos validados de octubre y noviembre de Frango solo los cambia una persona o una tanda
  select 4, 'debe de Frango en octubre y noviembre',
         (select coalesce(sum(l.debit), 0)::text from public.journal_line l join public.journal_entry e on e.id = l.entry_id and e.status = 'validado'
           where e.company_id = (select id from frango) and e.entry_date between date '2026-10-01' and date '2026-11-30')
) z order by o;
