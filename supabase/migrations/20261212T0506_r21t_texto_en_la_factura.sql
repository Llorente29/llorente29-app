-- supabase/migrations/20261212T0506_r21t_texto_en_la_factura.sql
--
-- R21t (Julio, 12/12) · «TEXTO EN LA FACTURA», LIBRE, AL ELEGIR CONCEPTO EN «FACTURAR EL MES».
-- Separa dos cosas que hasta hoy eran una: el CONCEPTO DE CEGID (obligatorio: decide la cuenta de ingresos, la serie y el
-- código que va a ERP10) y el TEXTO QUE LLEVA LA LÍNEA DE LA FACTURA (libre). Hasta hoy, una línea con un concepto fuera de
-- la tabla salía solo con el nombre del concepto (las 14 de QBO con el 0039 decían «Otros trámites y gestiones»).
--   · conta_cegid_concepto_elegido.texto_factura: el texto que eligió la persona junto al concepto (null: el nombre del
--     concepto, como hasta hoy). Hasta 250 letras (lo que guarda ERP10 en la descripción de la línea).
--   · conta_cegid_incidencia.texto_factura: ese texto, copiado al apuntar la línea (conta-cegid-mandar); de ahí lo leen la
--     revisión, la factura de Sumied y su PDF, y es lo que va a ERP10 (título, las 45 primeras letras; descripción, entero).
--   · conta_cegid_elegir_concepto: un parámetro más, p_texto (por defecto null). Regla 2: añadir un parámetro es DROP +
--     CREATE, nunca CREATE OR REPLACE (dejaría dos firmas). Respaldo antes; la vuelta atrás la restaura byte a byte.
--     Quien la llama con los cuatro de antes (por nombre, como PostgREST) sigue funcionando: el quinto tiene valor por defecto.
-- No escribe en ninguna fila de datos. Nada en el camino del pedido. No toca tablas de Folvy.
--
-- cambia: public.conta_cegid_elegir_concepto(uuid,text,text,text) · prueba: supabase/staging/sql/20261212_r21t_texto_en_la_factura_prueba.sql
-- cambia: public.conta_cegid_elegir_concepto(uuid,text,text,text,text) · prueba: supabase/staging/sql/20261212_r21t_texto_en_la_factura_prueba.sql
--
-- Vuelta atrás: supabase/vuelta-atras/20261212T0506_r21t_texto_en_la_factura.down.sql

set local lock_timeout = '3s';

-- El respaldo, de la de cuatro (si ya no está, es que este fichero ya pasó: su respaldo es el de la primera vez).
select public._respaldar_funcion('public.conta_cegid_elegir_concepto(uuid,text,text,text)', '20261212T0506_r21t_texto_en_la_factura')
 where to_regprocedure('public.conta_cegid_elegir_concepto(uuid,text,text,text)') is not null;

-- El CHECK va con la columna (solo mira la columna nueva): hasta 250 letras, sin espacios delante ni detrás.
alter table public.conta_cegid_concepto_elegido add column if not exists texto_factura text
  constraint conta_cegid_concepto_elegido_texto_factura_largo
  check (texto_factura is null or (char_length(texto_factura) between 1 and 250 and texto_factura = btrim(texto_factura)));
comment on column public.conta_cegid_concepto_elegido.texto_factura is
  'R21t · El texto de la línea de la factura, elegido junto al concepto (lo que ve el cliente). null: el nombre del concepto.';

alter table public.conta_cegid_incidencia add column if not exists texto_factura text;
comment on column public.conta_cegid_incidencia.texto_factura is
  'R21t · El texto de la línea de la factura elegido con el concepto (conta_cegid_concepto_elegido.texto_factura), copiado al apuntarla. null: el nombre del concepto.';

drop function if exists public.conta_cegid_elegir_concepto(uuid, text, text, text);
-- La de cinco, si este fichero ya pasó (se puede pasar dos veces).
drop function if exists public.conta_cegid_elegir_concepto(uuid, text, text, text, text);
create function public.conta_cegid_elegir_concepto(p_company uuid, p_que text, p_gc_id text, p_concepto text, p_texto text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $elegir$
declare
  v_cuenta uuid := public._conta_gestoria_puede(p_company);
  v_c text := upper(trim(coalesce(p_concepto, '')));
  -- El texto, sin espacios de más; vacío = el nombre del concepto (null).
  v_t text := nullif(btrim(regexp_replace(coalesce(p_texto, ''), '\s+', ' ', 'g')), '');
begin
  if p_que not in ('cobro', 'suscripcion') then raise exception 'Qué se elige: cobro o suscripcion.' using errcode = '22023'; end if;
  if v_c !~ '^[0-9A-Z]{1,5}$' then raise exception 'El concepto de Cegid tiene hasta 5 letras o cifras.' using errcode = '22023'; end if;
  if char_length(coalesce(v_t, '')) > 250 then
    raise exception 'El texto en la factura tiene % letras: como mucho 250.', char_length(v_t) using errcode = '22023';
  end if;
  if p_que = 'cobro' and not exists (select 1 from public.conta_gc_cobro where company_id = p_company and gc_id = p_gc_id) then
    raise exception 'Ese cobro no está en lo leído de GoCardless.' using errcode = 'P0002';
  end if;
  if p_que = 'suscripcion' and not exists (select 1 from public.conta_gc_suscripcion where company_id = p_company and gc_id = p_gc_id) then
    raise exception 'Esa suscripción no está en lo leído de GoCardless.' using errcode = 'P0002';
  end if;
  insert into public.conta_cegid_concepto_elegido (company_id, account_id, que, gc_id, concepto, texto_factura, quien)
  values (p_company, v_cuenta, p_que, p_gc_id, v_c, v_t, public.conta_nombre_actor())
  on conflict (company_id, que, gc_id) do update set concepto = excluded.concepto, texto_factura = excluded.texto_factura, quien = excluded.quien, at = now();
  return jsonb_build_object('concepto', v_c, 'texto', v_t,
    'frase', case when v_t is null then format('Confirmado: va al concepto %s de Cegid.', v_c)
                  else format('Confirmado: va al concepto %s de Cegid, con el texto «%s».', v_c, v_t) end);
end $elegir$;
comment on function public.conta_cegid_elegir_concepto(uuid, text, text, text, text) is
  'Q10/R21t · «Confirmar»: el concepto de Cegid de un cobro suelto o de una suscripción fuera de la tabla aprobada y, si se da, el texto de la línea de la factura. Solo quien puede en la gestoría.';
revoke all on function public.conta_cegid_elegir_concepto(uuid, text, text, text, text) from public, anon;
grant execute on function public.conta_cegid_elegir_concepto(uuid, text, text, text, text) to authenticated;
