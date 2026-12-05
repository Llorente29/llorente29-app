-- supabase/migrations/20261210T0310_a31_devuelto_despues_datos.sql
--
-- A31 · Hacia atrás: el día en que se devolvió cada cobro que hoy está devuelto o fallido y que estuvo cobrado. Cambia
-- filas de conta_gc_cobro (solo la columna nueva devuelto_el, de la 0300): con autorizo. Genérico: todas las empresas.
--   1. Si está en conta_gc_devolucion (leído en GoCardless con su liquidación, A20o): ese día.
--   2. Si no, de las copias de cada noche (conta_gc_copia_fila): el día (Madrid) de la última copia en que estaba cobrado
--      (confirmed/paid_out). El cambio está entre esa copia y la siguiente.
--   Sin ninguna de las dos (devuelto antes de la primera copia, el 25/11, y sin su día leído): queda sin día, como hoy.
-- Medido en producción (solo lectura, 05/12): 1 cobro por las copias (el de QBO de 60,50 €, cargado el 04/11: última
-- copia cobrada el 04/12 a las 03:19 UTC → 04/12) y 4 por conta_gc_devolucion (los de MONTI: 09/11 y 20/11).
-- No toca ningún asiento ni ningún envío a ERP10.
--
-- Vuelta atrás: supabase/vuelta-atras/20261210T0310_a31_devuelto_despues_datos.down.sql

-- 1 · Con su día leído en GoCardless (si está la tabla de la A20o: en staging no está).
do $$
begin
  if to_regclass('public.conta_gc_devolucion') is not null then
    update public.conta_gc_cobro c set devuelto_el = d.fecha
      from public.conta_gc_devolucion d
     where d.company_id = c.company_id and d.gc_id = c.gc_id
       and c.estado not in ('confirmed', 'paid_out') and c.devuelto_el is null;
  end if;
end $$;

-- 2 · De las copias de cada noche.
update public.conta_gc_cobro c set devuelto_el = x.dia
  from (select k.company_id, f.gc_id, (max(k.tomada_at) at time zone 'Europe/Madrid')::date dia
          from public.conta_gc_copia_fila f
          join public.conta_gc_copia k on k.id = f.copia_id
         where f.tipo = 'cobro' and f.datos->>'estado' in ('confirmed', 'paid_out')
         group by k.company_id, f.gc_id) x
 where x.company_id = c.company_id and x.gc_id = c.gc_id
   and c.estado not in ('confirmed', 'paid_out') and c.devuelto_el is null;
