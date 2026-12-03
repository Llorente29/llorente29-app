// src/modules/conta/gestoria/a19/ElMes.tsx
//
// A19 · «El mes»: la lista de lo que hay que cobrar a cada cliente, cómo y si ha pagado, fiel a la maqueta 3 aprobada
// («Cobros de noviembre 2026»): cinco cifras, los filtros en píldora, el buscador y una fila por cliente. No lee nada: lo
// recibe todo de pagina.tsx (así se captura con datos inventados). Ayuda en pantalla: «¿Cómo funciona?» arriba a la
// derecha (un panel lateral) y una explicación corta en cada cifra y en cada estado, al pasar el ratón o al tocar. Los
// textos, en textos.ts.

import { useId, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { euros, mesLargo } from '../../../../../supabase/functions/_shared/factura/facturarMes'
import { cifrasEnPalabras, cuentaDeFiltro, filtrar, type Cifras, type Filtro, type Fila } from './modelo'
import { AYUDA_CIFRA, COMO_FUNCIONA, PALABRAS } from './textos'

export interface PropsElMes {
  empresa: string
  mes: string
  meses: string[]
  alCambiarMes: (m: string) => void
  cifras: Cifras
  filas: Fila[]
  /** La dirección de la ficha de un cliente. */
  fichaDe: (partyId: string) => string
  /** Clientes › «Sin cliente», donde se atan las cuotas sin cliente. */
  rutaRevisar: string
  /** Cuándo se puso al día con GoCardless por última vez, ya en palabras (o null). */
  alDia: string | null
}

type Tono = 'ok' | 'mal' | 'aviso' | 'neutro'
const TONO: Record<string, Tono> = { cobrado: 'ok', pagado: 'ok', devuelto: 'mal', reclamado: 'mal', incobrable: 'mal', sinCargo: 'aviso', previsto: 'neutro', mandado: 'neutro', anulado: 'neutro' }
const fmt = (c: number | null) => (c == null ? '—' : euros(c))

/** Una explicación corta: sale al pasar el ratón (title) y al tocar (se abre debajo). */
function ConAyuda({ ayuda, children, clase }: { ayuda: string; children: ReactNode; clase: string }) {
  const [abierta, setAbierta] = useState(false)
  const id = useId()
  return (
    <button type="button" className={clase} title={ayuda} aria-describedby={abierta ? id : undefined} aria-expanded={abierta}
      onClick={() => setAbierta((x) => !x)} onBlur={() => setAbierta(false)}>
      {children}
      {abierta ? <span role="tooltip" id={id} className="a19-burbuja">{ayuda}</span> : null}
    </button>
  )
}

function Cifra({ titulo, cifra, debajo, ayuda, tono, destaca }: { titulo: string; cifra: string; debajo: string; ayuda: string; tono: Tono; destaca?: boolean }) {
  return (
    <ConAyuda ayuda={ayuda} clase="a19-cifra">
      <span className="a19-cifra-titulo" data-tono={tono}>{titulo}</span>
      <span className="a19-cifra-valor" data-tono={tono} data-destaca={destaca ? 'si' : undefined}>{cifra}</span>
      <span className="a19-cifra-debajo">{debajo}</span>
    </ConAyuda>
  )
}

export function ElMes(p: PropsElMes) {
  const [filtro, setFiltro] = useState<Filtro>('todos')
  const [busca, setBusca] = useState('')
  const [ayuda, setAyuda] = useState(false)
  const [abierta, setAbierta] = useState<string | null>(null)
  const cp = cifrasEnPalabras(p.cifras)
  const vistas = useMemo(() => filtrar(p.filas, filtro, busca), [p.filas, filtro, busca])
  const nombreMes = mesLargo(p.mes).toLowerCase()
  const FILTROS: Filtro[] = ['todos', 'cobrados', 'devueltos', 'sinCargo']

  return (
    <div className="a19">
      <div className="a19-arriba">
        <h1 className="a19-titulo">{PALABRAS.titulo(nombreMes)}</h1>
        <div className="a19-arriba-der">
          <span className="a19-empresa">{p.empresa}</span>
          <label className="a19-mes">
            <span className="a19-oculto">Mes</span>
            <select aria-label="Mes" value={p.mes} onChange={(e) => p.alCambiarMes(e.target.value)}>
              {p.meses.map((m) => <option key={m} value={m}>{mesLargo(m)}</option>)}
            </select>
          </label>
          <button type="button" className="a19-como" aria-expanded={ayuda} aria-controls="a19-panel" onClick={() => setAyuda(true)}>{COMO_FUNCIONA.titulo}</button>
        </div>
      </div>
      {p.alDia ? <p className="a19-aldia">{p.alDia}</p> : null}

      <section className="a19-cifras" aria-label="Las cifras del mes">
        <Cifra titulo="Se tenía que cobrar" cifra={cp.tenia.cifra} debajo={cp.tenia.debajo} ayuda={AYUDA_CIFRA.tenia} tono="neutro" />
        <Cifra titulo="Cobrado · se factura" cifra={cp.cobrado.cifra} debajo={cp.cobrado.debajo} ayuda={AYUDA_CIFRA.cobrado} tono="ok" />
        <Cifra titulo="Devuelto" cifra={cp.devuelto.cifra} debajo={cp.devuelto.debajo} ayuda={AYUDA_CIFRA.devuelto} tono="mal" />
        <Cifra titulo="En curso" cifra={cp.enCurso.cifra} debajo={cp.enCurso.debajo} ayuda={AYUDA_CIFRA.enCurso} tono="neutro" />
        <Cifra titulo="Sin cargo este mes" cifra={cp.sinCargo.cifra} debajo={cp.sinCargo.debajo} ayuda={AYUDA_CIFRA.sinCargo} tono="aviso" destaca />
      </section>

      {p.cifras.sinFicha.cuotas ? (
        <p className="a19-aviso" role="status">
          Además, {p.cifras.sinFicha.cuotas === 1 ? '1 cuota de GoCardless' : `${p.cifras.sinFicha.cuotas} cuotas de GoCardless`} ({fmt(p.cifras.sinFicha.cent)}) aún no {p.cifras.sinFicha.cuotas === 1 ? 'tiene' : 'tienen'} cliente: {p.cifras.sinFicha.cuotas === 1 ? 'está' : 'están'} en <Link to={p.rutaRevisar}>Clientes › «Sin cliente»</Link>. Cuando se atan a su cliente, entran en la lista.
        </p>
      ) : null}

      <div className="a19-filtros" role="group" aria-label="Qué clientes ver">
        {FILTROS.map((f) => (
          <button key={f} type="button" className="a19-pildora" aria-pressed={filtro === f} onClick={() => setFiltro(f)}>
            {PALABRAS.filtros[f]} <span className="a19-pildora-n">{cuentaDeFiltro(p.filas, f)}</span>
          </button>
        ))}
        <input className="a19-buscar" aria-label="Buscar cliente" placeholder={PALABRAS.buscar} value={busca} onChange={(e) => setBusca(e.target.value)} />
      </div>

      <div className="a19-tabla" role="table" aria-label={`Clientes de ${nombreMes}`}>
        <div className="a19-fila a19-cabecera" role="row">
          <div role="columnheader">{PALABRAS.columnas.codigo}</div>
          <div role="columnheader">{PALABRAS.columnas.cliente}</div>
          <div role="columnheader" className="a19-num">{PALABRAS.columnas.tenia}</div>
          <div role="columnheader" className="a19-num">{PALABRAS.columnas.cobrado}</div>
          <div role="columnheader" className="a19-num">{PALABRAS.columnas.devuelto}</div>
          <div role="columnheader">{PALABRAS.columnas.estado}</div>
          <div role="columnheader"><span className="a19-oculto">Ficha</span></div>
        </div>
        {vistas.length === 0 ? <p className="a19-vacio">{PALABRAS.vacio}</p> : null}
        {vistas.map((f) => (
          <div key={f.id} className="a19-grupo" data-anulado={f.anulado ? 'si' : undefined}>
            <div className="a19-fila" role="row">
              <div role="cell" className="a19-codigo">{f.codigo}</div>
              <div role="cell" className="a19-cliente">
                {f.lineas.length ? (
                  <button type="button" className="a19-nombre" aria-expanded={abierta === f.id} onClick={() => setAbierta(abierta === f.id ? null : f.id)}>
                    <strong>{f.nombre}</strong>{f.cuotas ? <span className="a19-cuotas"> · {f.cuotas === 1 ? '1 cuota' : `${f.cuotas} cuotas`}</span> : null}
                  </button>
                ) : <strong className="a19-nombre-solo">{f.nombre}</strong>}
                <span className="a19-frase">{f.frase}</span>
              </div>
              <div role="cell" className="a19-num">{fmt(f.teniaCent)}</div>
              <div role="cell" className="a19-num">{fmt(f.cobradoCent)}</div>
              <div role="cell" className="a19-num" data-tono={f.devueltoCent ? 'mal' : undefined}>{fmt(f.devueltoCent)}</div>
              <div role="cell"><ConAyuda ayuda={f.ayuda} clase="a19-estado"><span data-tono={TONO[f.clave] ?? 'neutro'}>{f.estado}</span></ConAyuda></div>
              <div role="cell"><Link className="a19-ficha" to={p.fichaDe(f.partyId)}>{PALABRAS.abrirFicha}</Link></div>
            </div>
            {abierta === f.id ? (
              <ul className="a19-lineas" aria-label={`Cuotas de ${f.nombre}`}>
                {f.lineas.map((l) => (
                  <li key={l.id} data-arrastrada={l.arrastrada ? 'si' : undefined}>
                    <span className="a19-linea-texto">{l.texto}</span>
                    <span className="a19-linea-detalle">{l.detalle}</span>
                    <span className="a19-num">{fmt(l.cent)}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ))}
      </div>

      {ayuda ? (
        <>
          <div className="a19-velo" onClick={() => setAyuda(false)} aria-hidden="true" />
          <aside id="a19-panel" className="a19-panel" role="dialog" aria-modal="false" aria-labelledby="a19-panel-titulo">
            <div className="a19-panel-arriba">
              <h2 id="a19-panel-titulo">{COMO_FUNCIONA.titulo}</h2>
              <button type="button" className="a19-cerrar" onClick={() => setAyuda(false)} aria-label={PALABRAS.cerrar}>×</button>
            </div>
            <ul>{COMO_FUNCIONA.lineas.map((t) => <li key={t}>{t}</li>)}</ul>
          </aside>
        </>
      ) : null}
    </div>
  )
}
