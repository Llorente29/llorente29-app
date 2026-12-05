-- supabase/vuelta-atras/20261210T0310_a31_devuelto_despues_datos.down.sql
-- A31 · vuelta atrás de la 0310: el día puesto hacia atrás, fuera. Solo donde sigue siendo el que puso la 0310 (el de
-- conta_gc_devolucion o el de la última copia cobrada); el que haya puesto después una lectura de GoCardless se queda.
-- Con el disparador de la 0300 parado un momento (no deja borrar un día), en esta misma transacción.
do $$
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_gc_cobro' and column_name = 'devuelto_el') then
    return;
  end if;
  alter table public.conta_gc_cobro disable trigger a31_conta_gc_cobro_devuelto_el;
  if to_regclass('public.conta_gc_devolucion') is not null then
    update public.conta_gc_cobro c set devuelto_el = null
      from public.conta_gc_devolucion d
     where d.company_id = c.company_id and d.gc_id = c.gc_id and c.devuelto_el = d.fecha;
  end if;
  update public.conta_gc_cobro c set devuelto_el = null
    from (select k.company_id, f.gc_id, (max(k.tomada_at) at time zone 'Europe/Madrid')::date dia
            from public.conta_gc_copia_fila f
            join public.conta_gc_copia k on k.id = f.copia_id
           where f.tipo = 'cobro' and f.datos->>'estado' in ('confirmed', 'paid_out')
           group by k.company_id, f.gc_id) x
   where x.company_id = c.company_id and x.gc_id = c.gc_id and c.devuelto_el = x.dia;
  alter table public.conta_gc_cobro enable trigger a31_conta_gc_cobro_devuelto_el;
end $$;
