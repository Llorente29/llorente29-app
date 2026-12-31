-- supabase/migrations/20261231T0200_vvtwk1_ven4_tres_de_un_pdf.sql
--
-- VEN4 · TRES VENTAS QUE VENÍAN EN UN SOLO PDF (Julio, 31/12: «Sí, las 89», y tres de ellas son ventas). VAR1 las ha separado y leído, y la lectura las aparta por ser del
-- propio cliente. Miradas en los libros: su última es la 2026/1/4, y estas son las tres siguientes. Su empresa ya tiene la salida a ERP10 encendida.
-- Las da por buenas; las escribe la cola, una y al verla volver las otras dos, después de mirar en ERP10. No se envía nada a ningún cliente.
-- Vuelta atrás: supabase/vuelta-atras/20261231T0200_vvtwk1_ven4_tres_de_un_pdf.down.sql
do $$
declare
  v_ids constant uuid[] := array['a6e8fb25-a142-4e32-99ad-f7c387483afd', '926784bc-ba7e-4823-a60a-6b4d6871b5b5', 'aee9d438-c34e-45b3-8c88-26b35e350a43']::uuid[];
begin
  if not exists (select 1 from public.conta_drive_fichero where id = any (v_ids)) then raise notice 'VEN4: aquí no están esos ficheros: nada que hacer.'; return; end if;
  if public._conta_venta_papel_pedir(v_ids, 'lista') <> 3 then raise exception 'VEN4: no se han dado por buenas las tres. No se toca nada.'; end if;
  if (select count(*) || '/' || sum((v.venta ->> 'total')::numeric) || '/' || count(distinct v.company_id) from public.conta_venta_papel v where v.fichero_id = any (v_ids)) <> '3/1868/1' then
    raise exception 'VEN4: tenían que ser tres de una empresa por 1.868,00. No se toca nada.';
  end if;
  raise notice 'VEN4: tres dadas por buenas.';
end $$;
