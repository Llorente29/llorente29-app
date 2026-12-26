-- supabase/migrations/20261226T1910_819rdn_rep1_deudas_pagadas.sql
--
-- REP1 · DEUDAS DE QBO YA PAGADAS, FUERA (Julio, 26/12/2026: «Sí a las dos cosas», y la sociedad cerrada, sin nada pendiente).
-- 18 cuotas devueltas de 10 clientes (2.226,40 €) que constan pagadas en el banco se apuntan como cobradas por transferencia, con el día
-- del pago; y 2 cuotas de trabajadores ya de baja (48,40 €) se apuntan como «no se deben». Solo cambia lo que Sumied cuenta como deuda:
-- ni facturas, ni asientos, ni GoCardless, ni avisos. Comprobado cuota a cuota; si alguna no está como se midió, no se toca ninguna.
-- Solo hace algo donde está QBO (producción); en las demás bases, nada. Pasarla dos veces no repite nada. Va después de la 1900.
-- Vuelta atrás: supabase/vuelta-atras/20261226T1910_819rdn_rep1_deudas_pagadas.down.sql

do $$
declare
  e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_nota constant text := 'REP1 · Pagada por transferencia: comprobada con el banco el 26/12/2026.';
  v_quien constant text := 'Julio (26/12/2026)';
  v_cuenta uuid; v_n int; v_cent bigint;
begin
  select account_id into v_cuenta from public.company where id = e;
  if v_cuenta is null then raise notice 'REP1: aquí no está QBO. Nada que hacer.'; return; end if;

  create temp table _rep1 (gc_id text primary key, cent int not null, el date) on commit drop;
  insert into _rep1 values
    ('PM01XYP0K91P1ABFRFTBB5FV52AR', 24200, date '2026-11-24'),
    ('PM01XYP0K9EW8FCE358466AG9NRS', 48400, date '2026-11-24'),
    ('PM01XYP0C9PDSHVJPVB0YFCQJGSF', 2420, date '2026-11-13'),
    ('PM01XYP0SFHJRQX1VEEQGREXXGN9', 19360, date '2026-11-13'),
    ('PM01XYP0ZXKK5RE0J70NVNCW80ZQ', 12100, date '2026-11-13'),
    ('PM01Y138Q99WSAA0DTSEPJECG6TA', 2420, date '2026-12-15'),
    ('PM01Y1392T7HX9WDH7SCV7HK8MQC', 19360, date '2026-12-15'),
    ('PM01Y139MATGM869TQMN7RE1CAQM', 12100, date '2026-12-15'),
    ('PM01XYP0WF8ZF9QBRHQ38MXQVYP3', 6050, date '2026-11-12'),
    ('PM01XYP10VGD07WZCBSTXCVVMAD5', 2420, date '2026-11-12'),
    ('PM01XYP0XEFXVS2MPXXVJPYA92RX', 6050, date '2026-12-13'),
    ('PM01XYP0JR6A21DFR1X6RFWM1NHZ', 8470, date '2026-11-06'),
    ('PM01XYP14MJDEVXXV27PCENKG3X2', 8470, date '2026-11-04'),
    ('PM01Y1JQJR36Z441ZMRENPCFCA4Q', 8470, date '2026-12-17'),
    ('PM01XYP11X25DX1A58MVT7PAJNGG', 7260, date '2026-11-19'),
    ('PM01Y1393V036AQJ92G2K4TH0GJA', 6050, date '2026-12-17'),
    ('PM01XYP0M27GFHTGJ3K2SETN97W7', 19360, date '2026-11-12'),
    ('PM01XYP10X8ARJGADTP9NQGBDPVF', 9680, date '2026-11-12'),
    -- Las dos que no se deben, sin día de pago.
    ('PM01Y13A15H8PBYXJFRCCSKVZGZZ', 2420, null), ('PM01Y13983W0KGXD5TWC5EC1X95B', 2420, null);

  -- Cada cuota, devuelta y con el importe medido; y sin otro pago que no sea el de esta misma migración.
  select count(*), sum(x.cent) into v_n, v_cent
    from _rep1 x
    join public.conta_gc_cobro g on g.company_id = e and g.gc_id = x.gc_id and round(g.importe * 100) = x.cent and g.estado in ('failed', 'charged_back')
   where not exists (select 1 from public._conta_cuota_devuelta_pagada(e, x.gc_id))
      or exists (select 1 from public.conta_gc_cobro_otra_via o where o.company_id = e and o.gc_id = x.gc_id and o.nota = v_nota)
      or exists (select 1 from public.conta_gc_cobro_no_debido n where n.company_id = e and n.gc_id = x.gc_id);
  if v_n is distinct from 20 or v_cent is distinct from 227480 then
    raise exception 'REP1: % cuotas y % céntimos como se midieron (esperaba 20 y 227480). No se toca nada.', v_n, v_cent;
  end if;

  insert into public.conta_gc_cobro_otra_via (company_id, gc_id, account_id, via, fecha, nota, quien_name)
    select e, x.gc_id, v_cuenta, 'transferencia', x.el, v_nota, v_quien from _rep1 x where x.el is not null on conflict (company_id, gc_id) do nothing;
  insert into public.conta_gc_cobro_no_debido (company_id, gc_id, account_id, fecha, motivo, quien_name)
    select e, x.gc_id, v_cuenta, date '2026-12-26', 'Cuota de un trabajador ya de baja: no se debe.', v_quien from _rep1 x where x.el is null on conflict (company_id, gc_id) do nothing;

  -- Los recibos de los tres meses, al día.
  perform public.conta_recibos_control_igualar(e, '2026-11');
  perform public.conta_recibos_control_igualar(e, '2026-12');
  perform public.conta_recibos_control_igualar(e, '2027-01');
end $$;
