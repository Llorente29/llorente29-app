// src/modules/conta/crm/agentes/Trabajos.tsx
//
// CFG1 · Dentro de la tarjeta de un agente: cada trabajo suyo y si pregunta antes, lo hace solo o no lo hace. Lo cambia un administrador y
// vale para todo el despacho; los demás lo ven.
import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ponerTrabajo, type TrabajosAgentes } from '@/modules/conta/crm/agentes/api'
import { NOMBRE_MODO, modoDe, trabajosDe, type IdTrabajo, type Modo, type Trabajo } from '@/modules/conta/crm/agentes/trabajos'
import type { IdAgente } from '../../../../../supabase/functions/_shared/agentes/agentes.ts'

export function Trabajos({ agente, cuenta, trabajos }: { agente: IdAgente; cuenta: string; trabajos: TrabajosAgentes }) {
  const cache = useQueryClient(), [aviso, setAviso] = useState('')
  const poner = useMutation({
    mutationFn: async ({ t, modo }: { t: Trabajo; modo: Modo }) => {
      await ponerTrabajo(cuenta, t.id, modo)
      await cache.invalidateQueries({ queryKey: ['agentes-trabajos', cuenta] })
      return `Guardado para todo el despacho. ${t.nombre}: ${NOMBRE_MODO[modo].toLowerCase()}.`
    },
    onMutate: () => setAviso(''), onSuccess: setAviso,
  })
  const suyos = trabajosDe(agente)
  if (!suyos.length) return null
  return (
    <>
      <h3>Cómo trabajo</h3>
      <ul className="agt-trabajos">
        {suyos.map((t) => {
          const modo = modoDe(trabajos.modos, t.id as IdTrabajo)
          return (
            <li key={t.id}><span>{t.nombre}{t.siempre && <small>{t.siempre}: pregunta siempre</small>}</span>
              {trabajos.puede
                ? <select aria-label={t.nombre} value={modo} disabled={poner.isPending} onChange={(e) => poner.mutate({ t, modo: e.target.value as Modo })}>
                    {(['pregunta', 'solo', 'no'] as const).filter((m) => m !== 'solo' || !t.siempre).map((m) => <option key={m} value={m}>{NOMBRE_MODO[m]}</option>)}</select>
                : <b>{NOMBRE_MODO[modo]}</b>}
            </li>
          )
        })}
      </ul>
      <p className="agt-nota">Lo que hago solo, lo hago una vez al día, cuando alguien me abre. {trabajos.puede ? '' : 'Lo cambia un administrador del despacho.'}</p>
      {aviso && <p className="agt-aviso agt-bien" role="status">{aviso}</p>}
      {poner.error && <p className="agt-aviso agt-mal" role="alert">{poner.error.message}</p>}
    </>
  )
}
