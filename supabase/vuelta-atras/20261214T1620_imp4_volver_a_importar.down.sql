-- supabase/vuelta-atras/20261214T1620_imp4_volver_a_importar.down.sql
--
-- IMP4 · Vuelta atrás de la 1620: el índice de antes (uno por código entre las que no fallaron).
-- Si para entonces hay dos importaciones buenas del mismo código (se volvió a importar), el índice de antes no se puede crear:
-- las de antes de la última se marcan «fallida» con su porqué (no se borra ninguna) y después se crea.
update public.conta_erp10_empresa_importada r set estado = 'fallida',
       texto = coalesce(r.texto, '') || ' (vuelta atrás del IMP4: había otra importación posterior del mismo código)'
 where r.estado <> 'fallida'
   and exists (select 1 from public.conta_erp10_empresa_importada o
                where o.account_id = r.account_id and o.codigo = r.codigo and o.estado <> 'fallida' and o.creado_en > r.creado_en);
drop index if exists public.conta_erp10_empresa_importada_en_marcha;
create unique index if not exists conta_erp10_empresa_importada_una
  on public.conta_erp10_empresa_importada (account_id, codigo) where estado <> 'fallida';
