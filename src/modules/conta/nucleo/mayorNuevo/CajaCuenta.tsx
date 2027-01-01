// src/modules/conta/nucleo/mayorNuevo/CajaCuenta.tsx
//
// Una caja para decir una cuenta, por número o por nombre, con su lista debajo. El mayor nuevo tiene dos: «desde» y «hasta».

import { useMemo, useState, type Ref } from 'react'
import { cifra } from '../ficha/textos'
import { buscaCuentas, loEscrito } from './buscaCuentas'
import type { CuentaConSaldo } from './cifras'

export function CajaCuenta({ id, etiqueta, valor, cuentas, digitos, leidas, donde, elegir, caja }: {
  id: string; etiqueta: string; valor: string; cuentas: CuentaConSaldo[]; digitos: number; leidas: boolean; donde: string | undefined
  elegir: (valor: string) => void; caja?: Ref<HTMLInputElement>
}) {
  const [escrito, setEscrito] = useState<string | null>(null)
  const [abierta, setAbierta] = useState(false)
  const [i, setI] = useState(0)
  const elegida = cuentas.find((c) => c.codigo === valor)
  const mostrado = elegida ? `${elegida.codigo} · ${elegida.nombre}` : valor
  const encontrado = useMemo(() => buscaCuentas(escrito ?? '', cuentas, digitos), [escrito, cuentas, digitos])
  const opciones: { valor: string; texto: string; saldo: number | null }[] = [
    ...(encontrado.grupo ? [{ valor: encontrado.grupo.valor, texto: `${encontrado.grupo.texto} (${encontrado.grupo.cuantas})`, saldo: null }] : []),
    ...(encontrado.cuentas as CuentaConSaldo[]).map((c) => ({ valor: c.codigo, texto: `${c.codigo} · ${c.nombre}`, saldo: c.saldo })),
  ]
  // Atrás o un enlace: la caja enseña la cuenta de la dirección, no lo que se quedó escrito.
  const [deValor, setDeValor] = useState(valor)
  if (deValor !== valor) { setDeValor(valor); setEscrito(null); setAbierta(false) }
  const escoger = (v: string, el: HTMLElement | null) => { setEscrito(null); setAbierta(false); elegir(v); el?.blur() }

  return (
    <span className="kmn-cuenta-pedida">
      <label htmlFor={id}>{etiqueta}</label>
      <span className="kmn-caja">
        <input id={id} ref={caja} value={escrito ?? mostrado} autoComplete="off" role="combobox" aria-expanded={abierta && !!escrito} aria-controls={`${id}-opciones`}
          placeholder="Número o nombre: 4301, 43, luz…"
          onPointerDown={() => { setEscrito(''); setAbierta(true); setI(0) }}
          onChange={(e) => { setEscrito(loEscrito(escrito === null ? mostrado : null, e.target.value)); setAbierta(true); setI(0) }}
          onBlur={() => { setAbierta(false); setEscrito(null) }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setAbierta(true); setI((x) => Math.max(0, Math.min(opciones.length - 1, x + 1))) }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setI((x) => Math.max(0, x - 1)) }
            else if (e.key === 'Enter') { e.preventDefault(); if (escrito && opciones[i]) escoger(opciones[i].valor, e.currentTarget) }
            else if (e.key === 'Escape') { e.preventDefault(); setEscrito(''); setAbierta(false) }
          }} />
        {abierta && !!escrito?.trim() && leidas && (
          <ul className="kmn-opciones" id={`${id}-opciones`} role="listbox">
            {opciones.map((o, k) => (
              <li key={o.valor} role="option" aria-selected={k === i} ref={k === i ? (el) => el?.scrollIntoView({ block: 'nearest' }) : undefined}
                onMouseDown={(e) => { e.preventDefault(); escoger(o.valor, document.getElementById(id)) }}>
                <span>{o.texto}</span>{o.saldo !== null && <span className="kmn-der">{cifra(o.saldo)}</span>}
              </li>
            ))}
            {!opciones.length && <li className="kmn-nada">No hay ninguna cuenta con «{escrito.trim()}» en {donde}.</li>}
          </ul>
        )}
      </span>
    </span>
  )
}
