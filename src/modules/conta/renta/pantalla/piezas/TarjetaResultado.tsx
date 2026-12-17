// src/modules/conta/renta/pantalla/piezas/TarjetaResultado.tsx
//
// Renta · R4 · El resultado de la ficha (diseno_premium.md §3.3 y §5.2): verbo con icono, cifra héroe EN COLOR (verde a
// devolver, ámbar a ingresar, nunca rojo), la cuenta en tinta, las píldoras de contexto y «Para revisar». La cifra
// héroe es lo único que destaca (D2). Todo sale de `camino.ts`: lo que se pinta cuadra al céntimo con (0670).
import { ArrowDown, ArrowUp, ChevronRight, Minus } from 'lucide-react'
import { Importe } from './Importe'
import { euros, sentido } from '../formato'
import { tipoEfectivo, type Camino, type Revisar } from '../camino'

const VERBO = { devolver: 'A devolver', ingresar: 'A ingresar', cero: 'Sin cuota' } as const
const TOTAL = { devolver: 'Hacienda le devuelve', ingresar: 'Le queda por ingresar', cero: 'Ni paga ni le devuelven' } as const
const ICONO = { devolver: ArrowDown, ingresar: ArrowUp, cero: Minus } as const
const PUNTO: Record<Revisar['clave'], string> = { 'sin-texto': 'ambar', 'a-mano': 'cielo', avisos: 'gris' }

function porcentaje(centesimas: number): string {
  return `${Math.floor(centesimas / 100)},${String(centesimas % 100).padStart(2, '0')} %`
}

export interface PropsTarjetaResultado {
  camino: Camino
  /** Qué cálculo es, si hace falta decirlo («Con la conjunta»). */
  sub?: string
  revisar: Revisar[]
  alRevisar?: (r: Revisar) => void
}

export function TarjetaResultado({ camino: k, sub, revisar, alRevisar }: PropsTarjetaResultado) {
  const s = sentido(k.resultado)
  const Icono = ICONO[s]
  const tipo = tipoEfectivo(k)
  const pagado = k.aFavor.find((p) => p.casillas[0] === '0609')?.importe ?? 0
  const otrasAFavor = k.aFavor.filter((p) => p.casillas[0] !== '0609')
  const otrasAPagar = k.aPagar.filter((p) => p.casillas[0] !== '0595')
  return (
    <section className={`renta-res renta-res-${s}`} aria-labelledby="renta-res-verbo">
      <div>
        <span className="renta-res-verbo" id="renta-res-verbo"><i aria-hidden><Icono size={14} strokeWidth={2.25} /></i>{VERBO[s]}</span>
        <div className="renta-res-cifra"><Importe cents={k.resultado} talla="heroe" /></div>
        {sub ? <p className="renta-res-sub">{sub}</p> : null}
      </div>

      <dl className="renta-res-cuenta">
        <div><dt>Ya pagado durante el año</dt><dd className="renta-num">{euros(pagado)}</dd></div>
        {otrasAFavor.map((p) => <div key={p.etiqueta}><dt>{p.etiqueta}, a su favor</dt><dd className="renta-num">{euros(p.importe)}</dd></div>)}
        <div><dt>Lo que le toca pagar</dt><dd className="renta-num">{euros(k.cuota)}</dd></div>
        {otrasAPagar.map((p) => <div key={p.etiqueta}><dt>{p.etiqueta}</dt><dd className="renta-num">{euros(p.importe)}</dd></div>)}
        <div className="renta-res-total"><dt>{TOTAL[s]}</dt><dd className="renta-num">{euros(Math.abs(k.resultado))}</dd></div>
      </dl>

      <div className="renta-pildoras">
        {tipo !== null ? <div className="renta-pildora"><span>Tipo efectivo</span><b className="renta-num">{porcentaje(tipo)}</b></div> : null}
        <div className="renta-pildora"><span>Ingresos íntegros</span><b className="renta-num">{euros(k.totalIngresos)}</b></div>
      </div>

      {revisar.length ? (
        <div className="renta-revisar">
          <h3 className="renta-sobre">Para revisar</h3>
          <ul>
            {revisar.map((r) => (
              <li key={r.clave}>
                <button type="button" className="renta-tactil" onClick={() => alRevisar?.(r)}>
                  <span className={`renta-revisar-p renta-revisar-${PUNTO[r.clave]}`} aria-hidden />
                  {r.texto}
                  <ChevronRight size={14} aria-hidden className="renta-revisar-ir" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  )
}
