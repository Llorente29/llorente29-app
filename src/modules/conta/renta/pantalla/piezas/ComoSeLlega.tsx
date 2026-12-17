// src/modules/conta/renta/pantalla/piezas/ComoSeLlega.tsx
//
// Renta · R4 · «Cómo se llega a este resultado» (diseno_premium.md §4): tres pasos con una escala cada uno, escrita en el
// propio paso. Barras en neutro; las cifras en tinta; el color, solo en la diferencia rayada de la balanza (D2). Cada
// barra lleva su ancho final desde el primer pintado (la entrada solo crece por CSS, y no con `reduced-motion`).
import type { CSSProperties, ReactNode } from 'react'
import { euros, sentido } from '../formato'
import { eurosEnteros, type Camino, type Parte } from '../camino'

const pct = (x: number, escala: number) => (escala > 0 ? Math.max(0, Math.min(100, (x / escala) * 100)) : 0)
// Cálculo local: `pct` devuelve siempre un número (escala 0 → 0); no son datos del servidor.
// eslint-disable-next-line no-restricted-syntax
const tramo = (de: number, a: number, escala: number): CSSProperties => ({ left: `${pct(de, escala).toFixed(2)}%`, width: `${(pct(a, escala) - pct(de, escala)).toFixed(2)}%` })

/** Importe que no se parte de línea antes del «€». */
const eur = (cents: number) => euros(cents).replace(' €', '\u00a0€')
function nota(partes: Parte[]): string {
  return partes.map((p) => `${p.etiqueta} ${eur(p.importe)}`).join(' · ')
}
const casillas = (partes: Parte[]) => `Casillas ${[...new Set(partes.flatMap((p) => p.casillas))].join(', ')}`

interface PropsFila { op: string; etiqueta: string; importe: number; barra: ReactNode; nota?: string; total?: boolean; titulo?: string }
function Fila({ op, etiqueta, importe, barra, nota: n, total, titulo }: PropsFila) {
  return (
    <li className={`renta-esc${total ? ' renta-esc-total' : ''}`} title={titulo}>
      <span className="renta-esc-l"><span className="renta-esc-op" aria-hidden>{op}</span>{etiqueta}</span>
      <span className="renta-pista" aria-hidden>{barra}</span>
      <span className={`renta-esc-v renta-num${importe === 0 ? ' renta-esc-cero' : ''}`}>{euros(importe)}</span>
      {n ? <span className="renta-esc-nota">{n}</span> : null}
    </li>
  )
}

function Paso({ n, titulo, escala, children }: { n: number; titulo: string; escala: string; children: ReactNode }) {
  return (
    <section className="renta-paso" aria-labelledby={`renta-paso-${n}`}>
      <h3 className="renta-paso-t" id={`renta-paso-${n}`}><span>{n} · {titulo}</span><span className="renta-escala">{escala}</span></h3>
      {children}
    </section>
  )
}

export function ComoSeLlega({ camino: k }: { camino: Camino }) {
  const e1 = k.totalIngresos + k.imputadas
  const e3 = Math.max(k.totalAPagar, k.totalAFavor)
  const s = sentido(k.resultado)
  const escala1 = e1 > 0 ? `Escala: de 0 a ${eurosEnteros(e1)}` : 'Sin ingresos en el año'
  const escala3 = e3 <= 0 ? 'Sin importes' : e3 < e1 ? `Escala ampliada: de 0 a ${eurosEnteros(e3)}` : `Escala: de 0 a ${eurosEnteros(e3)}`
  // La diferencia rayada va sobre la barra más larga, entre el final de la corta y el suyo.
  const diferencia = s === 'cero' ? null : <span className="renta-dif" style={tramo(Math.min(k.totalAPagar, k.totalAFavor), e3, e3)} />
  const apilada = (partes: Parte[], clase: string) => {
    let x = 0
    return partes.map((p) => {
      const t = tramo(x, x + p.importe, e3)
      x += p.importe
      return <i key={p.etiqueta} className={clase} style={t} />
    })
  }
  return (
    <section className="renta-como-llega" aria-labelledby="renta-como-t">
      <header className="renta-como-cab">
        <h2 id="renta-como-t">Cómo se llega a este resultado</h2>
        <span>De las casillas del motor, al céntimo</span>
      </header>

      <Paso n={1} titulo="De los ingresos a la base" escala={escala1}>
        <ul className="renta-cascada">
          <Fila op="" etiqueta="Ingresos íntegros" importe={k.totalIngresos} nota={nota(k.ingresos)} titulo={k.ingresos.length ? casillas(k.ingresos) : undefined}
            barra={<i className="renta-b-suma" style={tramo(0, k.totalIngresos, e1)} />} />
          {k.imputadas ? (
            <Fila op="+" etiqueta="Rentas imputadas" importe={k.imputadas} nota="Inmuebles a su disposición: no es un cobro, pero tributa" titulo="Casilla 0155"
              barra={<i className="renta-b-suma" style={tramo(k.totalIngresos, e1, e1)} />} />
          ) : null}
          <Fila op="−" etiqueta="Gastos y reducciones" importe={k.gastos} nota={k.gastosPartes.length ? nota(k.gastosPartes) : undefined}
            barra={<i className="renta-b-resta" style={tramo(k.bases, e1, e1)} />} />
          <Fila op="=" etiqueta="Bases liquidables" importe={k.bases} total titulo="Casillas 0505 y 0510"
            nota={k.baseAhorro ? `General ${eur(k.baseGeneral)} · ahorro ${eur(k.baseAhorro)}` : `Toda en la general (0505); nada en la del ahorro`}
            barra={<i className="renta-b-suma" style={tramo(0, k.bases, e1)} />} />
        </ul>
      </Paso>

      <Paso n={2} titulo="De la base a la cuota" escala={e1 > 0 ? 'Misma escala que el paso 1' : 'Sin ingresos en el año'}>
        <ul className="renta-cascada">
          <Fila op="→" etiqueta="Cuota íntegra" importe={k.cuotaIntegra} titulo="Casillas 0545 y 0546"
            nota={`Tarifas estatal y autonómica sobre las bases, descontado el mínimo personal y familiar de ${eur(k.minimo)}`}
            barra={<i className="renta-b-suma" style={tramo(0, k.cuotaIntegra, e1)} />} />
          <Fila op="−" etiqueta="Deducciones" importe={k.totalDeducciones} titulo={k.deducciones.length ? casillas(k.deducciones) : undefined}
            nota={!k.deducciones.length ? 'Ninguna en este cálculo'
              : nota(k.deducciones) + (k.deducciones.reduce((a, p) => a + p.importe, 0) > k.totalDeducciones ? ` · caben ${eur(k.totalDeducciones)}: la cuota de un tramo no baja de cero` : '')}
            barra={<i className="renta-b-resta" style={tramo(k.cuota, k.cuotaIntegra, e1)} />} />
          <Fila op="=" etiqueta="Cuota resultante" importe={k.cuota} total titulo="Casilla 0595"
            barra={<i className="renta-b-suma" style={tramo(0, k.cuota, e1)} />} />
        </ul>
      </Paso>

      <Paso n={3} titulo="De la cuota al resultado" escala={escala3}>
        <ul className="renta-balanza">
          <Fila op="" etiqueta="Lo que le toca pagar" importe={k.totalAPagar} titulo={casillas(k.aPagar.length ? k.aPagar : [{ etiqueta: '', casillas: ['0595'], importe: 0 }])}
            nota={k.aPagar.length > 1 ? nota(k.aPagar) : undefined}
            barra={<>{apilada(k.aPagar, 'renta-b-suma')}{s === 'ingresar' ? diferencia : null}</>} />
          <Fila op="" etiqueta={k.aFavor.length > 1 ? 'Ya pagado y a su favor' : 'Ya pagado'} importe={k.totalAFavor}
            titulo={casillas(k.aFavor.length ? k.aFavor : [{ etiqueta: '', casillas: ['0609'], importe: 0 }])}
            nota={k.aFavor.length ? nota(k.aFavor) : 'Sin retenciones ni pagos a cuenta'}
            barra={<>{apilada(k.aFavor, 'renta-b-pagado')}{s === 'devolver' ? diferencia : null}</>} />
        </ul>
        <div className={`renta-balanza-pie renta-balanza-${s}`}>
          <span className="renta-leyenda" aria-hidden>
            <span><i className="renta-b-suma" />Cuota</span>
            <span><i className="renta-b-pagado" />Pagado</span>
            {s !== 'cero' ? <span><i className="renta-dif" />{s === 'devolver' ? 'Pagado de más: se devuelve' : 'Falta por pagar: se ingresa'}</span> : null}
          </span>
          <b className="renta-balanza-total"><span>{s === 'devolver' ? 'A devolver' : s === 'ingresar' ? 'A ingresar' : 'Sin cuota'}</span><span className="renta-num">{euros(Math.abs(k.resultado))}</span></b>
        </div>
      </Paso>
    </section>
  )
}
