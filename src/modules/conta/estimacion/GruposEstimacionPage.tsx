// src/modules/conta/estimacion/GruposEstimacionPage.tsx
//
// AUT1 · Contabilidad › Ficheros › Tablas › «Ingresos» y «Gastos»: los grupos de ERP10 (01–09 y 01–30) con su tipo
// oficial y, añadido de Sumied (maqueta aprobada), a qué casilla del 130 va cada uno. Es el catálogo de ERP10: se mira,
// no se cambia.

import { useNavigate } from 'react-router-dom'
import { CONTA, rutaConta } from '@/config/navegacion'
import { useLeer } from '@/modules/conta/libros/contexto'
import { leerGrupos } from '@/modules/conta/services/estimacionService'
import type { TipoLibro } from './libro'
import './estimacion.css'

/** LOTE22 · Desde el 29, ERP10 numera los grupos de gastos por empresa: en unas es el bien de inversión y en otras el suplido. */
const NOTA_SIN_CASILLA: Record<string, string> = {
  'gastos/29': 'No: suplido, o bien de inversión que se amortiza (grupos 22 y 23)',
  'gastos/30': 'No: se amortiza (grupos 22 y 23)',
}

export default function GruposEstimacionPage({ tipo }: { tipo: TipoLibro }) {
  const navegar = useNavigate()
  const r = useLeer(() => leerGrupos(tipo), `grupos:${tipo}`)
  const titulo = tipo === 'ingresos' ? 'Grupos de ingresos' : 'Grupos de gastos'
  return (
    <div className="au" data-llena="si" data-prueba={`grupos-${tipo}`}>
      <section className="au-ventana" aria-label={titulo}>
        <header className="au-cab">
          <h1>{titulo}</h1>
          <span className="au-sepv" />
          <div className="au-seg" role="group" aria-label="Grupos">
            <button type="button" aria-pressed={tipo === 'ingresos'} onClick={() => navegar(rutaConta(CONTA.rutas.estGruposIngresos))}>Ingresos</button>
            <button type="button" aria-pressed={tipo === 'gastos'} onClick={() => navegar(rutaConta(CONTA.rutas.estGruposGastos))}>Gastos</button>
          </div>
          <span className="au-esp" />
          <span className="au-nota">Los de ERP10 para estimación: son las casillas del 130 y del rendimiento de la renta.</span>
        </header>
        {r.error && <div className="au-caja au-error" data-tono="mal" role="alert"><span className="au-ic">!</span><div>{r.error}</div></div>}
        <div className="au-tabla-scroll">
          <table>
            <thead><tr><th>Clave</th><th>Descripción</th><th>{tipo === 'ingresos' ? 'Tipo de ingreso' : 'Tipo de gasto'}</th><th>{tipo === 'ingresos' ? 'No computable' : 'No deducible'}</th><th>Casilla del 130<span className="au-anadido">Añadido de Sumied</span></th></tr></thead>
            <tbody>
              {!r.datos && !r.error && <tr><td colSpan={5} className="au-vacia">Leyendo los grupos…</td></tr>}
              {r.datos?.map((g) => (
                <tr key={g.codigo}>
                  <td>{g.codigo}</td><td>{g.descripcion}</td><td>{g.tipoOficial}</td>
                  <td>{g.noComputa ? <span className="au-chip" data-tono="gris">Sí</span> : ''}</td>
                  <td>{g.casilla130 ? <span className="au-chip" data-tono="az">Casilla {g.casilla130}</span> : <span className="au-nota">{NOTA_SIN_CASILLA[`${tipo}/${g.codigo}`] ?? 'No va'}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
