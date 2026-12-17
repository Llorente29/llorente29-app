// src/modules/conta/renta/pantalla/piezas/GraficoRitmo.tsx
//
// Renta · R3 · «Ritmo de la campaña»: área acumulada (calculadas en tinta, presentadas en verde), rejilla discontinua, cruz y
// globo al pasar. Solo se monta con declaraciones reales (hay `calculado_at` / `presentada_at`): con los ejemplos inventados
// la lista ni lo importa (diseno_premium.md §5.1). `recharts` ya está en el proyecto.
import { useState } from 'react'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { recortarRitmo, type PuntoRitmo } from '../lista'

const PERIODOS: { v: string; et: string; dias: number | null }[] = [
  { v: 'campana', et: 'Campaña', dias: null },
  { v: '30', et: '30 días', dias: 30 },
  { v: '7', et: '7 días', dias: 7 },
]

const diaCorto = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`

function Globo({ active, payload, label }: { active?: boolean; payload?: { dataKey: string; value: number }[]; label?: string }) {
  if (!active || !payload?.length) return null
  const v = (k: string) => payload.find((p) => p.dataKey === k)?.value ?? 0
  return (
    <div className="renta-globo">
      <b>{label ? diaCorto(label) : ''}</b>
      <div><i className="renta-globo-calc" />Calculadas<span>{v('calculadas')}</span></div>
      <div><i className="renta-globo-pres" />Presentadas<span>{v('presentadas')}</span></div>
    </div>
  )
}

export default function GraficoRitmo({ puntos }: { puntos: readonly PuntoRitmo[] }) {
  const [periodo, setPeriodo] = useState('campana')
  const dias = PERIODOS.find((p) => p.v === periodo)?.dias ?? null
  const datos = recortarRitmo(puntos, dias)
  return (
    <section className="renta-ritmo" aria-label="Ritmo de la campaña">
      <div className="renta-ritmo-cab">
        <div><h2>Ritmo de la campaña</h2><p>Declaraciones calculadas y presentadas, acumulado por día</p></div>
        <div className="crm-par" role="radiogroup" aria-label="Periodo">
          {PERIODOS.map((p) => (
            <button key={p.v} type="button" role="radio" aria-checked={periodo === p.v} className="crm-par-op renta-tactil" onClick={() => setPeriodo(p.v)}>{p.et}</button>
          ))}
        </div>
      </div>
      <div className="renta-ritmo-grafico">
        <ResponsiveContainer width="100%" height={230}>
          <AreaChart data={datos} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
            <defs>
              <linearGradient id="renta-g-calc" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--r-tinta)" stopOpacity={0.16} /><stop offset="100%" stopColor="var(--r-tinta)" stopOpacity={0} /></linearGradient>
              <linearGradient id="renta-g-pres" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--r-e-verde)" stopOpacity={0.28} /><stop offset="100%" stopColor="var(--r-e-verde)" stopOpacity={0} /></linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 4" vertical={false} stroke="var(--r-linea)" />
            <XAxis dataKey="dia" tickFormatter={diaCorto} tickLine={false} axisLine={false} minTickGap={32} tick={{ fill: 'var(--r-tinta-3)', fontSize: 12 }} />
            <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={40} tick={{ fill: 'var(--r-tinta-3)', fontSize: 12 }} />
            <Tooltip content={<Globo />} cursor={{ stroke: 'var(--r-linea-2)' }} />
            <Area type="monotone" dataKey="calculadas" stroke="var(--r-tinta)" strokeWidth={1.75} fill="url(#renta-g-calc)" />
            <Area type="monotone" dataKey="presentadas" stroke="var(--r-e-verde)" strokeWidth={1.75} fill="url(#renta-g-pres)" />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <div className="renta-ritmo-leyenda"><span><i className="renta-globo-calc" />Calculadas</span><span><i className="renta-globo-pres" />Presentadas</span></div>
    </section>
  )
}
