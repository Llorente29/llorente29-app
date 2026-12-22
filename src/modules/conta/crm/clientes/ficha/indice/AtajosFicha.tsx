// FD4 · Los atajos de la ficha (definición §3) que ya tienen a qué apuntar: 1…0 saltan a la sección, N abre una nota,
// C copia el NIF y ? enseña la lista. Ficha v4: J/K (anterior/siguiente de la lista) y T (tarea) los pone FichaPage.
// Va DENTRO de ProveedorAvisos: lo que hace confirma con contenido en el aviso flotante.
import { abrirEscritor } from '@/modules/conta/crm/clientes/ficha/escritor'
import { useCallback, useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { useAviso } from '@/modules/conta/crm/clientes/ficha/piezas/contextoAvisos'
import { useAtajosFicha } from '@/modules/conta/crm/clientes/ficha/indice/useAtajosFicha'
import { seccionDeTecla } from '@/modules/conta/crm/clientes/ficha/indice/modeloIndice'

const LISTA: readonly { teclas: string[]; hace: string }[] = [
  { teclas: ['1', '…', '9', '0'], hace: 'Ir a la sección n.º del índice (0 = Actividad)' },
  { teclas: ['N'], hace: 'Escribir una nota nueva en Actividad' },
  { teclas: ['T'], hace: 'Crear una tarea para este cliente' },
  { teclas: ['J', 'K'], hace: 'Cliente siguiente o anterior de la lista de la que vienes' },
  { teclas: ['C'], hace: 'Copiar el NIF' },
  { teclas: ['Ctrl', 'K'], hace: 'Buscar o hacer' },
  { teclas: ['Esc'], hace: 'Cerrar el panel o el menú' },
  { teclas: ['?'], hace: 'Esta lista de atajos' },
]

export function AtajosFicha({ ids, nif, alIr }: { ids: readonly string[]; nif: string | null; alIr: (id: string) => void }) {
  const avisar = useAviso()
  const [capa, setCapa] = useState(false)
  const alTecla = useCallback((t: string) => {
    if (t === '?') { setCapa((v) => !v); return true }
    const id = seccionDeTecla(t, ids)
    if (id) { alIr(id); return true }
    if (t === 'n' && ids.includes('actividad')) {
      // Ficha v4 · PR 2: el escritor está plegado; N lo abre en Nota (Escribir escucha el evento).
      alIr('actividad')
      window.setTimeout(() => abrirEscritor('nota'), 350)
      return true
    }
    if (t === 'c') {
      if (!nif) { avisar('Este cliente no tiene NIF que copiar.', { mal: true }); return true }
      void navigator.clipboard?.writeText(nif).then(() => avisar(`NIF ${nif} copiado.`), () => avisar('No se ha podido copiar el NIF.', { mal: true }))
      return true
    }
    return false
  }, [ids, nif, alIr, avisar])
  useAtajosFicha(alTecla)
  return capa ? <CapaAtajos alCerrar={() => setCapa(false)} /> : null
}

function CapaAtajos({ alCerrar }: { alCerrar: () => void }) {
  const cierre = useRef<HTMLButtonElement | null>(null)
  useEffect(() => {
    cierre.current?.focus()
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' || e.key === '?') { e.preventDefault(); alCerrar() } }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [alCerrar])
  return (
    <div className="fc-atajos-fondo" onMouseDown={(e) => { if (e.target === e.currentTarget) alCerrar() }}>
      <div className="fc-atajos" role="dialog" aria-modal="true" aria-label="Atajos de la ficha">
        <header><b>Atajos de la ficha</b><button ref={cierre} type="button" className="fc-atajos-x" onClick={alCerrar} aria-label="Cerrar la lista de atajos"><X size={15} aria-hidden /></button></header>
        <ul>{LISTA.map((l) => <li key={l.hace}><span>{l.teclas.map((t, i) => (t === '…' ? <span key={i} className="fc-tenue"> a </span> : <kbd key={i}>{t}</kbd>))}</span><span>{l.hace}</span></li>)}</ul>
        <p className="fc-tenue">Solo funcionan con el cursor fuera de un campo de texto.</p>
      </div>
    </div>
  )
}
