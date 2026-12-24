-- supabase/vuelta-atras/20261224T1010_vxkh92_eje1_abrir_el_ano.down.sql
-- EJE1 · La vuelta atrás: quita los ejercicios que abrió Sumied y las series vuelven a su «Empieza en». Si alguno ya tiene asientos, o ya se ha emitido
-- con la numeración nueva, para sin cambiar nada.
do $$
declare r record;
begin
  if exists (select 1 from public.conta_ano_nuevo_hecho h join public.journal_entry j on j.fiscal_year_id = h.ejercicio_id where h.que = 'ejercicio') then
    raise exception 'EJE1: ya hay asientos en un ejercicio abierto solo: no se deshace.';
  end if;
  if exists (select 1 from public.conta_ano_nuevo_hecho h join public.customer_invoice_counter c on c.company_id = h.company_id and c.series_code = h.codigo
              where h.que in ('serie', 'contador') and c.last_number > 0 and c.fiscal_year > extract(year from h.hecho_en at time zone 'Europe/Madrid')) then
    raise exception 'EJE1: una de esas series ya ha emitido el año nuevo: no se deshace.';
  end if;
  delete from public.fiscal_year f using public.conta_ano_nuevo_hecho h where h.que = 'ejercicio' and f.id = h.ejercicio_id;
  delete from public.customer_invoice_counter c using public.conta_ano_nuevo_hecho h
   where h.que = 'contador' and c.company_id = h.company_id and c.series_code = h.codigo and c.last_number = 0
     and c.fiscal_year = extract(year from h.hecho_en at time zone 'Europe/Madrid') + 1;
  for r in select * from public.conta_ano_nuevo_hecho where que = 'serie' loop
    update public.invoice_series set starts_at = r.empezaba_en where company_id = r.company_id and code = r.codigo and starts_at = 1;
    -- Un contador que no existía, si sigue sin haberse usado.
    if r.contador_antes is null then
      delete from public.customer_invoice_counter where company_id = r.company_id and series_code = r.codigo
         and fiscal_year = extract(year from r.hecho_en at time zone 'Europe/Madrid') and last_number = r.empezaba_en - 1;
    end if;
  end loop;
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'conta-ano-nuevo';
  end if;
end $$;
drop function if exists public.conta_ano_nuevo();
drop function if exists public.conta_series_empezar_de_nuevo(date);
drop function if exists public.conta_ejercicio_abrir_siguiente(uuid, date);
drop table if exists public.conta_ano_nuevo_hecho;
