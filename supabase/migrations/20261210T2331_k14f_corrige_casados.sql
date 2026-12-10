-- supabase/migrations/20261210T2331_k14f_corrige_casados.sql
--
-- K14f (10/12) · SI EL COBRO YA TIENE FACTURA, PAGA ESA FACTURA · 3 de 3: LO YA HECHO. Medido en producción el 10/12, solo
-- con SELECT, con el motor nuevo (k14f-1) contra el de antes (k14-1) sobre las 443 entradas del banco de QBO (Anny no tiene
-- ninguna casada): cambian DOS, las dos de noviembre y las dos con su factura ya hecha en ERP10:
--
--   A · transferencia del 12/11 de 537,60 € (cliente A): paga la factura 2026/1/2746 del 17/11 (537,60 €). K14 la había
--       repartido entre cuatro cuotas devueltas; la factura, por sus líneas, cubre tres (05/10 193,60; 05/10 96,80;
--       29/10 145,20) y un recargo de 2,00 €. La cuarta (04/11, 96,80 €, la gestoría de noviembre) NO la paga: sigue debiéndose.
--       Recargo de 5,20 € a 2,00 €; cobro del mes, 0.
--   B · transferencia del 05/11 de 356,95 € (cliente B): paga la factura 2026/1/2742 del 05/11 (lo decidió una persona en
--       «Facturar el mes» el 30/11). K14 la daba entera como cobro del mes (356,95 €): pasa a 0. Ninguna cuota.
--
-- Deja cada fila como la deja el motor nuevo en su próxima pasada (la misma cifra): así no hay que esperar a la noche. Para
-- (y no toca nada) si alguna fila no está como se midió. MUEVE filas (update y delete): pide «autorizo». No toca
-- GoCardless, Cegid, las facturas ni el camino del pedido. El real lo lanza Julio.
--
-- ANTES DE TOCAR, EL RESPALDO (ensayo del 10/12 en rojo: la vuelta atrás reponía las cifras pero no la fila entera —la
-- hora del cálculo— y la cuenta, que corta por esa hora, dejaba de ver las dos entradas y sus cuatro cuotas): las filas
-- enteras de las dos entradas y de todas sus cuotas pagadas por el banco van a public.conta_k14f_respaldo, tal cual
-- (to_jsonb). La vuelta atrás las repone columna a columna desde ahí y borra la tabla. La hora del cálculo tampoco se toca.
-- Vuelta atrás: supabase/vuelta-atras/20261210T2331_k14f_corrige_casados.down.sql

do $$
declare
  v_qbo constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_a constant uuid := '279a729e-320c-48a2-a66c-8465b2a6fbc8';
  v_b constant uuid := 'fc696dc7-319d-4393-801a-9a661468c49e';
begin
  -- Solo donde está QBO (en staging o en una base vacía no hay nada que corregir).
  if not exists (select 1 from public.conta_banco_cobro where company_id = v_qbo and movement_id in (v_a, v_b)) then
    raise notice 'K14f: no están las dos entradas de QBO; no hay nada que corregir aquí.';
    return;
  end if;
  -- Como se midió el 10/12.
  if not exists (select 1 from public.conta_banco_cobro where company_id = v_qbo and movement_id = v_a and estado = 'casado'
                  and importe = 537.60 and recargo = 5.20 and cobro = 0 and fecha = date '2026-11-12')
     or (select count(*) from public.conta_banco_cobro_recibo where company_id = v_qbo and movement_id = v_a) <> 4
     or not exists (select 1 from public.conta_banco_cobro_recibo where company_id = v_qbo and movement_id = v_a and gc_id = 'PM01XYP10X8ARJGADTP9NQGBDPVF' and importe = 96.80) then
    raise exception 'K14f: la entrada A no está como se midió el 10/12 (537,60 €, recargo 5,20 €, cuatro cuotas). No se toca nada.';
  end if;
  if not exists (select 1 from public.conta_banco_cobro where company_id = v_qbo and movement_id = v_b and estado = 'casado'
                  and importe = 356.95 and recargo = 0 and cobro = 356.95 and fecha = date '2026-11-05')
     or exists (select 1 from public.conta_banco_cobro_recibo where company_id = v_qbo and movement_id = v_b) then
    raise exception 'K14f: la entrada B no está como se midió el 10/12 (356,95 € de cobro del mes, sin cuotas). No se toca nada.';
  end if;

  -- El respaldo: las filas enteras, tal cual, antes de tocarlas (si se pasa dos veces, se queda el primero).
  create table if not exists public.conta_k14f_respaldo (
    tabla text not null, clave text not null, fila jsonb not null, guardado_at timestamptz not null default now(),
    primary key (tabla, clave));
  comment on table public.conta_k14f_respaldo is 'K14f · Las filas de conta_banco_cobro y conta_banco_cobro_recibo que cambia la 20261210T2331, enteras, para que su vuelta atrás las reponga tal cual. La borra la vuelta atrás.';
  alter table public.conta_k14f_respaldo enable row level security;
  revoke all on public.conta_k14f_respaldo from public, anon, authenticated;
  insert into public.conta_k14f_respaldo (tabla, clave, fila)
  select 'conta_banco_cobro', b.movement_id::text, to_jsonb(b) from public.conta_banco_cobro b where b.company_id = v_qbo and b.movement_id in (v_a, v_b)
  union all
  select 'conta_banco_cobro_recibo', r.gc_id, to_jsonb(r) from public.conta_banco_cobro_recibo r where r.company_id = v_qbo and r.movement_id in (v_a, v_b)
  on conflict (tabla, clave) do nothing;

  -- A · La cuota de noviembre no la paga: vuelve a deberse.
  delete from public.conta_banco_cobro_recibo where company_id = v_qbo and movement_id = v_a and gc_id = 'PM01XYP10X8ARJGADTP9NQGBDPVF';
  update public.conta_banco_cobro
     set recargo = 2.00, cobro = 0, paga_facturas = array['2026/1/2746'], motor = 'k14f-1',
         porque = porque || ' · Paga la factura 2026/1/2746, que ya existe (lo decidió una persona)'
   where company_id = v_qbo and movement_id = v_a;
  -- B · Paga la 2742: no es cobro del mes.
  update public.conta_banco_cobro
     set cobro = 0, paga_facturas = array['2026/1/2742'], motor = 'k14f-1',
         porque = porque || ' · Paga la factura 2026/1/2742, que ya existe (lo decidió una persona)'
   where company_id = v_qbo and movement_id = v_b;
end $$;
