-- Vuelta atrás de TE3b: quita las cuatro funciones nuevas y deja conta_cuotas_vigilar_guardar (CUO3) byte a byte como estaba (de su respaldo).
-- Con notas extra que ya tienen cargo en GoCardless se niega: el cargo existiría sin quien lo apunte y CUO3 lo contaría como creado fuera de Sumied.
do $$ begin
  if exists (select 1 from public.conta_extra_nota where gc_cobro_id is not null) then
    raise exception 'TE3b vuelta atrás: hay notas extra con su cargo ya creado en GoCardless. Anúlalas o espera a que se cobren antes.';
  end if;
end $$;
select public._restaurar_funcion('public.conta_cuotas_vigilar_guardar(uuid,text,date,jsonb,jsonb,boolean,jsonb)', '20261220T1230_srngsq_te3b_cargo_extra_gc');
drop function if exists public.conta_extra_nota_fallo(uuid, text, text);
drop function if exists public.conta_extra_nota_enviada(uuid, text, text, date, text, text, uuid, text);
drop function if exists public.conta_extra_nota_candado(uuid, integer, date, boolean);
drop function if exists public.conta_extra_nota_avisada(uuid, integer, date, text, text, text);
