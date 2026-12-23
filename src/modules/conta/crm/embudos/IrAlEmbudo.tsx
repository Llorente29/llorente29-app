// src/modules/conta/crm/embudos/IrAlEmbudo.tsx
//
// EMB1 · Las direcciones de antes (crm/constituciones y crm/cobros) llevan a su pestaña de «Embudos» sin perder lo que
// trajeran (?ficha=, ?empresa=, ?mes=): hay enlaces guardados y avisos ya enviados.
import { Navigate, useLocation } from 'react-router-dom'
import { rutaConta } from '@/config/navegacion'
import type { ClaveEmbudo } from './modelo'

export default function IrAlEmbudo({ embudo }: { embudo: ClaveEmbudo }) {
  const q = new URLSearchParams(useLocation().search)
  q.set('embudo', embudo)
  return <Navigate to={`${rutaConta('crm/embudos')}?${q}`} replace />
}
