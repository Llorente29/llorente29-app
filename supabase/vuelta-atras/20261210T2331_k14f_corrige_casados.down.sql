-- supabase/vuelta-atras/20261210T2331_k14f_corrige_casados.down.sql
--
-- K14f · Vuelta atrás de la 20261210T2331: las dos entradas de QBO como estaban (A con sus cuatro cuotas y 5,20 € de
-- recargo; B con 356,95 € de cobro del mes), sin factura y con el motor de antes. Si no están, no hace nada.
do $$
declare
  v_qbo constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_a constant uuid := '279a729e-320c-48a2-a66c-8465b2a6fbc8';
  v_b constant uuid := 'fc696dc7-319d-4393-801a-9a661468c49e';
begin
  if not exists (select 1 from public.conta_banco_cobro where company_id = v_qbo and movement_id in (v_a, v_b)) then return; end if;
  insert into public.conta_banco_cobro_recibo (company_id, gc_id, account_id, movement_id, importe)
  select v_qbo, 'PM01XYP10X8ARJGADTP9NQGBDPVF', b.account_id, v_a, 96.80 from public.conta_banco_cobro b where b.company_id = v_qbo and b.movement_id = v_a
  on conflict (company_id, gc_id) do nothing;
  update public.conta_banco_cobro
     set recargo = 5.20, cobro = 0, paga_facturas = null, motor = 'k14-1',
         porque = replace(porque, ' · Paga la factura 2026/1/2746, que ya existe (lo decidió una persona)', '')
   where company_id = v_qbo and movement_id = v_a;
  update public.conta_banco_cobro
     set cobro = 356.95, paga_facturas = null, motor = 'k14-1',
         porque = replace(porque, ' · Paga la factura 2026/1/2742, que ya existe (lo decidió una persona)', '')
   where company_id = v_qbo and movement_id = v_b;
end $$;
