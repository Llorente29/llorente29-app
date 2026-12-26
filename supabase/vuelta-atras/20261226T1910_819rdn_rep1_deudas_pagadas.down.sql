-- Vuelta atrás de la 20261226T1910 (REP1): las 20 cuotas vuelven a contar como deuda, y los recibos de los tres meses, al día.
do $$
declare e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
begin
  if not exists (select 1 from public.company where id = e) then return; end if;
  delete from public.conta_gc_cobro_otra_via where company_id = e and nota = 'REP1 · Pagada por transferencia: comprobada con el banco el 26/12/2026.';
  delete from public.conta_gc_cobro_no_debido where company_id = e and gc_id in ('PM01Y13A15H8PBYXJFRCCSKVZGZZ', 'PM01Y13983W0KGXD5TWC5EC1X95B') and quien_name = 'Julio (26/12/2026)';
  perform public.conta_recibos_control_igualar(e, '2026-11');
  perform public.conta_recibos_control_igualar(e, '2026-12');
  perform public.conta_recibos_control_igualar(e, '2027-01');
end $$;
