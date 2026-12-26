// src/modules/conta/crm/plantillas/DeSerie.tsx
//
// CRMP1 · «De serie»: el trabajo habitual de una asesoría (catalogo.ts), por áreas. Se añade una, un área o las habituales de golpe. Regla 7:
// se ven todas, también las que ya se tienen. Regla 8: dice cuántas ha añadido.
import { useState } from 'react'
import { Check, Plus, Search } from 'lucide-react'
import { AREAS, CATALOGO, type DeSerie as Una } from '@/modules/conta/crm/plantillas/catalogo'
import { porAnadir } from '@/modules/conta/crm/plantillas/modelo'
import { Vacio } from '@/modules/conta/crm/piel/Piel'

const plano = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export default function DeSerie({ tiene, puede, ocupado, anadir }: { tiene: readonly { nombre: string }[]; puede: boolean; ocupado: boolean; anadir: (cuales: readonly Una[], area?: string) => void }) {
  const [texto, setTexto] = useState('')
  const [area, setArea] = useState<string | null>(null)
  const faltan = new Set(porAnadir(CATALOGO, tiene)), habituales = CATALOGO.filter((d) => d.habitual && faltan.has(d))
  const busca = plano(texto.trim())
  const ve = CATALOGO.filter((d) => (!area || d.area === area) && (!busca || plano(`${d.nombre} ${d.quien} ${d.pasos.join(' ')}`).includes(busca)))
  return (
    <>
      {puede && habituales.length > 0 && (
        <section className="pt-empezar" aria-label="Para empezar">
          <div><h2>Empieza por las {habituales.length} habituales</h2><p>Las que un despacho usa cada mes o cada trimestre. Luego quitas o cambias las que quieras.</p></div>
          <button type="button" className="pt-btn pt-btn-prim" disabled={ocupado} onClick={() => anadir(habituales)}>{ocupado ? 'Añadiendo…' : `Añadir las ${habituales.length}`}</button>
        </section>
      )}
      <div className="pt-filtros">
        <div className="pt-pestanas" role="group" aria-label="Área">
          <button type="button" className="pt-pestana" aria-pressed={!area} onClick={() => setArea(null)}>Todas <span className="pt-n">{CATALOGO.length}</span></button>
          {AREAS.map((a) => <button key={a} type="button" className="pt-pestana" aria-pressed={area === a} onClick={() => setArea(a)}>{a} <span className="pt-n">{CATALOGO.filter((d) => d.area === a).length}</span></button>)}
        </div>
        <label className="pt-buscar"><Search size={14} aria-hidden /><input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Buscar" aria-label="Buscar en las de serie" /></label>
      </div>
      {!ve.length && <Vacio icono={Search} titulo="Ninguna coincide">Prueba con otra palabra.</Vacio>}
      {AREAS.filter((a) => ve.some((d) => d.area === a)).map((a) => {
        const suyas = ve.filter((d) => d.area === a), nuevas = suyas.filter((d) => faltan.has(d))
        return (
          <section key={a} className="pt-bloque" aria-label={a}>
            <div className="pt-bloque-cab"><h2>{a} <span className="pt-n">{suyas.length}</span></h2>
              {puede && (nuevas.length > 1 ? <button type="button" className="pt-btn" disabled={ocupado} onClick={() => anadir(nuevas, a)}><Plus size={13} aria-hidden /> Añadir las {nuevas.length}</button>
                : !nuevas.length && <span className="pt-nota">Las tienes todas</span>)}</div>
            <ul className="pt-serie">{suyas.map((d) => (
              <li key={d.nombre}>
                <details><summary><b>{d.nombre}</b><span>{d.quien}{d.plazo && ` · ${d.plazo}`}</span></summary><ol>{d.pasos.map((p) => <li key={p}>{p}</li>)}</ol></details>
                {faltan.has(d) ? puede && <button type="button" className="pt-btn" disabled={ocupado} aria-label={`Añadir ${d.nombre}`} onClick={() => anadir([d])}><Plus size={13} aria-hidden /> Añadir</button>
                  : <span className="pt-tienes"><Check size={13} aria-hidden /> La tienes</span>}
              </li>))}</ul>
          </section>
        )
      })}
      <p className="pt-nota">Los plazos son orientativos: manda el de la sede o el de la notificación.</p>
    </>
  )
}
