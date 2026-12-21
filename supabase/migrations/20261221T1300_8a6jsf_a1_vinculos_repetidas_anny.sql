-- supabase/migrations/20261221T1300_8a6jsf_a1_vinculos_repetidas_anny.sql
--
-- A1 (21/12) · Anny al céntimo con ERP10 (REGLA 1; Julio 21/12: «siempre manda ERP10»). En ERP10 hay recibidas apuntadas DOS veces
-- (mismo proveedor, n.º de factura, fecha y total): 2025 n.º 55 y 62 (TeamViewer 1332), 2022 n.º 11 y 45, 2020 n.º 274 y 287.
-- El alta del 14/12 creó en Sumied la primera (fila 'nueva') y casó la segunda con ella ('ya_guardada'). El 17/12 el relleno de vínculos
-- (SYN1) ató la factura de Sumied a la SEGUNDA clave de ERP10, no a la que la creó. Con ese vínculo, «Traer de ERP10» (ALT8d) sigue casando
-- la segunda con la misma factura y el cuadre empareja mal (la n.º 55 de 2025 sale «solo en ERP10»: 14 casillas del 303/130 de 2025).
-- Arreglo: los 3 vínculos pasan a la clave que creó la factura (55, 11 y 274). Después, al pulsar «Traer de ERP10», la segunda entra como
-- otra factura (como en ERP10). Solo Anny (empresa dc43e21d…). No cambia importes, libros ni nada presentado. Nada va a clientes.
-- LA GUARDA: si no son exactamente esos 3 vínculos como se midieron, para sin cambiar nada.
--
-- cambia: public.conta_erp10_vinculo · prueba: supabase/staging/sql/20261221_a1_vinculos_repetidas_prueba.sql
do $$
declare
  v_anny constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644';
  v_n int;
begin
  if not exists (select 1 from public.company where id = v_anny) then raise notice 'A1b: esta base no tiene a Anny; no se cambia nada.'; return; end if;

  create temp table a1b on commit drop as
  select v.id, k.numero as nuevo
    from public.conta_erp10_vinculo v
    join public.conta_estimacion_erp10 k on k.company_id = v.company_id and k.tipo = 'recibida' and k.documento_id = v.doc_id and k.como = 'nueva'
   where v.company_id = v_anny and v.modo = 'estimacion' and v.clase = 'recibida' and v.origen = 'erp10' and v.doc_tabla = 'supplier_invoice'
     and k.ejercicio = v.ejercicio and k.actividad = v.actividad and k.numero <> v.numero
     and (v.id, v.ejercicio, v.actividad, v.numero, k.numero) in (
       ('84ff1883-aec6-493c-b56c-03d5acc241bc'::uuid, 2025, 2, 62, 55),
       ('9e7cee52-22e7-4f64-9db8-ebac0393b0d5'::uuid, 2022, 2, 45, 11),
       ('539602c0-3fc5-4160-ae9b-4a4f1f1364f8'::uuid, 2020, 2, 287, 274))
     -- la clave buena no tiene ya otro vínculo
     and not exists (select 1 from public.conta_erp10_vinculo w where w.company_id = v.company_id and w.modo = v.modo and w.clase = v.clase
                       and w.ejercicio = v.ejercicio and w.actividad = v.actividad and w.numero = k.numero);
  select count(*) into v_n from a1b;
  if v_n = 0 and (select count(*) from public.conta_erp10_vinculo where id in ('84ff1883-aec6-493c-b56c-03d5acc241bc', '9e7cee52-22e7-4f64-9db8-ebac0393b0d5',
                  '539602c0-3fc5-4160-ae9b-4a4f1f1364f8') and numero in (55, 11, 274)) = 3 then
    raise notice 'A1b: los 3 vínculos ya están bien; no se repite.';
  elsif v_n <> 3 then
    raise exception 'A1b: se esperaban 3 vínculos de Anny atados a la segunda de una repetida de ERP10 y hay %. No se cambia nada.', v_n;
  else
    update public.conta_erp10_vinculo v set numero = a.nuevo, cambiado_en = now() from a1b a where v.id = a.id;
  end if;
end $$;
