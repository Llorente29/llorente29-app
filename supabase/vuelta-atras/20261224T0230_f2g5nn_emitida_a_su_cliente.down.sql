-- EMC1 · vuelta atrás: quita la tabla. Solo si sigue vacía (con filas, las recibidas que creó el pase se quedarían sin su origen).
do $$ begin
  if exists (select 1 from public.conta_emitida_a_cliente) then raise exception 'EMC1: ya hay facturas pasadas; no se quita la tabla.'; end if;
end $$;
drop table public.conta_emitida_a_cliente;
