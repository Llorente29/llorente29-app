// src/modules/conta/nucleo/asiento/PredefinidosYCopiar.tsx
//
// D4a · «Predefinidos» y «Copiar» de la barra del asiento con la piel nueva (los de ERP10, que estaban apagados con «aún
// no está en Sumied»). Solo en un asiento nuevo. Nada nuevo en la base:
//   · Predefinidos: los de la empresa (entry_template, leerPredefinidos: los mismos de Asientos › Predefinidos).
//   · Copiar: el asiento por su número (asientosConNumero), y sus apuntes con leerAsientoGeneral (lo que lee la ficha).
// Lo elegido pone los apuntes en el asiento (apuntesDePredefinido / apuntesCopiados); la fecha es la del nuevo.

import { useEffect, useRef, useState } from 'react'
import { Copy, FileText, Search } from 'lucide-react'
import { leerPredefinidos } from '@/modules/conta/services/diarioService'
import { asientosConNumero } from '@/modules/conta/services/asientoNucleoService'
import { leerAsientoGeneral } from '@/modules/conta/services/asientoGeneralService'
import type { Predefinido } from '@/modules/conta/lib/tipoAsiento'
import { NOMBRE_SERIE } from '@/modules/conta/lib/libro'
import { fechaVista } from '@/modules/conta/nucleo/ficha/teclas'
import { Boton } from '@/modules/conta/piel/piezas'
import { apuntesCopiados, apuntesDePredefinido, type Puesto } from './asientoGeneralPiel'

type Encontrado = { id: string; serie: number; numero: number; fecha: string; concepto: string }

export function PredefinidosYCopiar({ que, accountId, companyId, codigoDe, alPoner, alCerrar }: {
  que: 'predefinido' | 'copiar'; accountId: string; companyId: string; codigoDe: ReadonlyMap<string, string>
  alPoner: (p: Puesto, frase: string) => void; alCerrar: () => void
}) {
  const [predefinidos, setPredefinidos] = useState<Predefinido[] | null>(null)
  const [numero, setNumero] = useState('')
  const [encontrados, setEncontrados] = useState<Encontrado[] | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)
  const caja = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (que !== 'predefinido') return
    let vivo = true
    leerPredefinidos(accountId, companyId).then((x) => { if (vivo) setPredefinidos(x) }, (e: unknown) => { if (vivo) setFallo(e instanceof Error ? e.message : String(e)) })
    return () => { vivo = false }
  }, [que, accountId, companyId])
  useEffect(() => { caja.current?.querySelector<HTMLElement>('input, button[data-primero]')?.focus() }, [predefinidos])

  async function buscar() {
    const n = Number(numero.trim())
    if (!Number.isInteger(n) || n <= 0) { setFallo('Escribe el número del asiento (solo la cifra).'); return }
    setOcupado(true); setFallo(null)
    try { setEncontrados(await asientosConNumero(accountId, companyId, n)) } catch (e) { setFallo(e instanceof Error ? e.message : String(e)) } finally { setOcupado(false) }
  }
  async function copiar(x: Encontrado) {
    setOcupado(true); setFallo(null)
    try {
      const a = await leerAsientoGeneral(accountId, companyId, x.id)
      if (!a) { setFallo('Ese asiento ya no está.'); return }
      alPoner(apuntesCopiados(a, codigoDe), `Copiado del asiento ${x.serie} / ${x.numero}`)
    } catch (e) { setFallo(e instanceof Error ? e.message : String(e)) } finally { setOcupado(false) }
  }

  const titulo = que === 'predefinido' ? 'Asientos predefinidos' : 'Copiar de otro asiento'
  return (
    <div className="agp-velo" role="dialog" aria-modal="true" aria-label={titulo}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); alCerrar() } }} onMouseDown={(e) => { if (e.target === e.currentTarget) alCerrar() }}>
      <div className="agp-elegir" ref={caja}>
        <header>{que === 'predefinido' ? <FileText size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}<strong>{titulo}</strong>
          <span>{que === 'predefinido' ? 'Pone sus apuntes en el asiento nuevo' : 'Pone sus apuntes en el asiento nuevo, con la fecha de hoy'}</span></header>
        {que === 'predefinido' && (
          <div className="agp-elegir-cuerpo">
            {predefinidos === null && !fallo && <p className="agp-elegir-nada" aria-busy="true">Leyendo los predefinidos…</p>}
            {predefinidos && predefinidos.length === 0 && <p className="agp-elegir-nada">Aún no tienes asientos predefinidos. Se crean en Asientos › Predefinidos, guardando uno que escribas.</p>}
            {predefinidos && predefinidos.length > 0 && (
              <ul className="agp-elegir-lista">
                {predefinidos.map((p, i) => (
                  <li key={p.id}>
                    <button type="button" data-primero={i === 0 ? 'si' : undefined} onClick={() => alPoner(apuntesDePredefinido(p, codigoDe), `Puesto el predefinido «${p.nombre}»`)}>
                      <b>{p.nombre}</b><small>{p.concepto || 'sin concepto'} · {p.lineas.length} {p.lineas.length === 1 ? 'apunte' : 'apuntes'}</small>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {que === 'copiar' && (
          <div className="agp-elegir-cuerpo">
            <form className="agp-elegir-buscar" onSubmit={(e) => { e.preventDefault(); void buscar() }}>
              <label htmlFor="agp-copiar-numero">Número del asiento</label>
              <input id="agp-copiar-numero" inputMode="numeric" value={numero} onChange={(e) => setNumero(e.target.value)} placeholder="p. ej. 1422" />
              <Boton icono={<Search />} type="submit" disabled={ocupado || !numero.trim()}>Buscar</Boton>
            </form>
            {encontrados && encontrados.length === 0 && <p className="agp-elegir-nada">No hay ningún asiento con ese número.</p>}
            {encontrados && encontrados.length > 0 && (
              <ul className="agp-elegir-lista">
                {encontrados.map((x) => (
                  <li key={x.id}>
                    <button type="button" disabled={ocupado} onClick={() => void copiar(x)}>
                      <b>{x.serie} / {x.numero} · {fechaVista(x.fecha)}</b><small>{x.concepto || 'sin concepto'} · Serie {x.serie} {NOMBRE_SERIE[x.serie as keyof typeof NOMBRE_SERIE] ?? ''}</small>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {fallo && <p className="agp-elegir-fallo" role="alert">{fallo}</p>}
        <footer><Boton onClick={alCerrar}>Cerrar</Boton></footer>
      </div>
    </div>
  )
}
