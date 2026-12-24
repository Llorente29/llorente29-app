-- scripts/conta/produccion/cuentas/act1-empresa-con-baja-futura.sql
--
-- ACT1 · la empresa del código 711, activa · LO QUE CUENTA LA TANDA (1130), antes y después. SOLO LEE.
--   1. Empresas no activas cuya última baja aún no ha llegado (2 → 1: queda la del 1322, que espera el sí de Julio).
--   2. La del 711, activa (no → sí).
--   3. Sus facturas del despacho en sus gastos (2 siempre: activarla no repite ninguna).
select clave, valor from (
  -- quieta: solo la cambia la tanda; las altas de la noche no entran mientras se aplica
  select 1 o, 'No activas con la baja sin llegar' clave, (select count(*) from public.company c where not c.is_active and exists (select 1 from public.company_activity a where a.company_id = c.id)
    and not exists (select 1 from public.company_activity a where a.company_id = c.id and coalesce(a.ended_on, date '2026-01-01') < date '2026-12-24'))::text valor
  union all
  -- quieta: solo la cambia la tanda
  select 2, 'La del 711, activa', coalesce((select case when c.is_active then 'sí' else 'no' end from public.company c where c.id = 'a4966052-1d1d-42f6-ba90-783d1ff68eed'), 'no está')
  union all
  -- quieta: facturas de octubre y noviembre, ya emitidas
  select 3, 'La del 711, facturas del despacho de octubre y noviembre', (select count(*) from public.supplier_invoice s where s.company_id = 'a4966052-1d1d-42f6-ba90-783d1ff68eed' and s.discarded_at is null
    and public.conta_clave_numero(s.invoice_number) in (public.conta_clave_numero('2026/1/2617'), public.conta_clave_numero('2026/1/2824')))::text
) x order by o;
