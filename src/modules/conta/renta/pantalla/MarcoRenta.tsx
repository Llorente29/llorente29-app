// src/modules/conta/renta/pantalla/MarcoRenta.tsx
//
// Renta · P1 · El marco mínimo de Renta: pone la piel del CRM (las variables `--crm-*`, claro/oscuro y cómodo/compacto) a
// una pantalla que va en el marco de Sumied, SIN el menú del CRM (diseño de la primera pantalla, §5). Arriba, «Tu forma de
// verlo» y, solo en los ejemplos (REN3), la banda ámbar de «inventados, no se guardan» (§2.6).
import type { ReactNode } from 'react'
import { FlaskConical } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { rutaConta } from '@/config/navegacion'
import { PAGINAS_RENTA } from '@/modules/conta/renta/menu'
import { useForma, type Densidad, type Tema } from '@/modules/conta/crm/piel/forma'
import '@/modules/conta/crm/piel/piel.css'
import './renta.css'

function Par<T extends string>({ nombre, valor, opciones, alCambiar }: { nombre: string; valor: T; opciones: { v: T; et: string }[]; alCambiar: (v: T) => void }) {
  return (
    <div className="crm-par" role="radiogroup" aria-label={nombre}>
      {opciones.map((o) => (
        <button key={o.v} type="button" role="radio" aria-checked={valor === o.v} className="crm-par-op renta-tactil" onClick={() => alCambiar(o.v)}>{o.et}</button>
      ))}
    </div>
  )
}

/** La banda que no se quita: lo que se ve en esta pestaña no es de nadie y no se guarda. */
export function BandaInventados() {
  return (
    <div className="renta-banda" role="note">
      <FlaskConical size={15} aria-hidden />
      <span><b>Inventados, no se guardan.</b> Ejemplos para ver el motor. No son clientes: el motor los calcula aquí, al momento, y no se escribe nada.</span>
    </div>
  )
}

export function MarcoRenta({ actual = 'ejemplos', children }: { actual?: 'inicio' | 'clientes' | 'mesa' | 'tarifas' | 'recordatorios' | 'ejemplos'; children: ReactNode }) {
  const [forma, cambiarForma] = useForma()
  const ano = useSearchParams()[0].get('ano')
  return (
    // `cx` trae los tokens del patrón (--s-*, entre ellos --s-letra), como el CRM en Piel.tsx:97. Sin él, `.crm-piel`
    // pedía `var(--s-letra)` vacía y la letra caía a la del sistema: la serif de las capturas de la P1 (R1).
    // R1b · Panel encajado (diseno_premium.md §4): fondo zinc-50 alrededor y el contenido en un panel con borde de 1 px.
    // Sin lateral propio: Renta va dentro del marco de Sumied, que ya trae el menú.
    <div className="cx"><div className="crm-piel renta-marco" data-tema={forma.tema} data-densidad={forma.densidad}>
      <div className="renta-panel">
      <header className="renta-barra">
        <nav className="renta-nav" aria-label="Pantallas de Renta">
          {PAGINAS_RENTA.map((p) => (
            <Link key={p.id} to={`${rutaConta(p.ruta)}${ano && p.id !== 'ejemplos' ? `?ano=${ano}` : ''}`} aria-current={p.id === actual ? 'page' : undefined}>{p.id === 'inicio' ? 'Inicio' : p.id === 'clientes' ? 'Clientes' : p.id === 'tarifas' ? 'Tarifas' : p.id === 'recordatorios' ? 'Recordatorios' : p.etiqueta}</Link>
          ))}
        </nav>
      <div className="renta-forma" aria-label="Tu forma de verlo">
        <Par<Densidad> nombre="Espacio" valor={forma.densidad} alCambiar={(v) => cambiarForma({ densidad: v })}
          opciones={[{ v: 'comodo', et: 'Cómodo' }, { v: 'compacto', et: 'Compacto' }]} />
        <Par<Tema> nombre="Color" valor={forma.tema} alCambiar={(v) => cambiarForma({ tema: v })}
          opciones={[{ v: 'claro', et: 'Claro' }, { v: 'oscuro', et: 'Oscuro' }]} />
      </div>
      </header>
      {actual === 'ejemplos' && <BandaInventados />}
      {children}
      </div>
    </div></div>
  )
}
