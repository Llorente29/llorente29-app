// src/modules/conta/administracion/ImportacionEmpresa.tsx
//
// A01 · Administración › «Importación empresa», calcada de ERP10 (capturas de Julio del 05/12, maqueta
// 18a1 aprobada): la ventana con «Fichero a importar» y su botón. Lo único añadido (marcado en la
// maqueta): se eligen varios ficheros a la vez y debajo sale el resultado de cada empresa. Todas entran
// INACTIVAS. Lee las exportaciones con «Tipo destino» SQLite; una en InterBase se dice cómo rehacerla.
//
// IMP3 (14/12) · Una empresa grande entra por trozos: la fila dice cuál va; si se para, dice dónde, y «Importar» la sigue desde
// ese trozo (solo las que faltan: las hechas no se repiten). El aspecto de la ventana no cambia.
//
// IMP4 (14/12) · Si la empresa ya está en el despacho (su N.I.F., o importada antes), no se escribe nada y la ventana pregunta,
// en un grupo con su estilo: «Esta empresa ya está en el despacho. ¿Traer sus libros de ERP10 a la empresa que ya existe?»,
// con «Sí, traer sus libros» y «No». Con «Sí», los libros van a esa empresa sin darla de alta ni cambiar su ficha; volver a
// importar más adelante trae solo lo nuevo. En esa fila no se ofrece «Eliminar» (la empresa no es de la importación).
//
// A01b (Julio, 05/12 22:09) · Mientras importa, se ve cómo va: una barra por fichero y otra para todo («Importando 3 de
// 12…»), y el estado de cada fila (en cola, leyendo, dando de alta, hecho, error); «Importar» apagado mientras tanto.
// La ventana es una ventana de trabajo (E1) de su tamaño, centrada en la zona de trabajo, como en ERP10. Debajo, las
// empresas ya importadas con su estado y «Abrir», «Activar» y «Eliminar».

import { useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useVentanaDeTrabajo } from '@/modules/conta/nucleo/ventanas/contexto'
import { importarEmpresas, traerAEmpresaExistente } from '@/modules/conta/services/importarEmpresaService'
import { rutaEliminar } from '@/modules/conta/services/empresasInactivasService'
import { EmpresasImportadas } from './EmpresasImportadas'
import { ComprobacionImportada } from './ComprobacionImportada'
import { aplicarPaso, ficherosParaImportar, filaEnCola, resumen, TEXTO_NO_TRAER, textoFila, type FilaImportacion } from './progreso'

/** El tamaño de la ventana de ERP10 (capturas del 05/12), en la zona de trabajo. */
const TAMANO_VENTANA = { w: 960, h: 600 } as const

function Barra({ pct, etiqueta, fuerte = false }: { pct: number; etiqueta: string; fuerte?: boolean }) {
  return (
    <span className={fuerte ? 'a01b-barra a01b-barra-total' : 'a01b-barra'} role="progressbar" aria-label={etiqueta}
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
      <span className="a01b-barra-lleno" style={{ width: `${pct}%` }} />
    </span>
  )
}

export default function ImportacionEmpresa() {
  const { accountId } = useCuentaConta()
  const ventana = useVentanaDeTrabajo()
  const tamano = ventana?.tamano
  useLayoutEffect(() => tamano?.(TAMANO_VENTANA), [tamano])
  const input = useRef<HTMLInputElement>(null)
  const [filas, setFilas] = useState<FilaImportacion[]>([])
  const [ficheros, setFicheros] = useState<File[]>([])
  const [trabajando, setTrabajando] = useState(false)
  const [vuelta, setVuelta] = useState(0)
  // IMP2 · La fila cuya comprobación se enseña: la que se pulsa; si no, la última que ha acabado.
  const [vista, setVista] = useState<string | null>(null)

  function elegir(fs: FileList | null) {
    const xs = ficherosParaImportar([...(fs ?? [])])
    setFicheros(xs)
    setFilas(xs.map((f) => filaEnCola(f.name)))
  }

  async function importar() {
    if (!accountId || !ficheros.length || trabajando) return
    // IMP3 · Solo los que faltan: los que están en cola y los que se pararon (siguen desde su trozo). Los hechos no se repiten.
    const pendientes = ficheros.filter((f) => { const e = filas.find((x) => x.fichero === f.name)?.estado; return e === 'en_cola' || e === 'parado' })
    if (!pendientes.length) return
    const reanudar = Object.fromEntries(filas.filter((x) => x.estado === 'parado' && x.reanudar).map((x) => [x.fichero, x.reanudar!]))
    setTrabajando(true)
    try {
      await importarEmpresas(accountId, pendientes, (p) => {
        setFilas((fs) => fs.map((f) => aplicarPaso(f, p)))
        if (p.fase === 'fin') { setVuelta((v) => v + 1); if (p.resultado.comprobacion) setVista(p.fichero) }
      }, reanudar)
    } finally { setTrabajando(false); setVuelta((v) => v + 1) }
  }

  // IMP4 · La respuesta a «¿Traer sus libros de ERP10 a la empresa que ya existe?».
  async function contestar(fila: FilaImportacion, si: boolean) {
    if (!accountId || trabajando || !fila.existe) return
    if (!si) { setFilas((fs) => fs.map((f) => (f.fichero === fila.fichero ? { ...f, estado: 'error', pct: 100, texto: TEXTO_NO_TRAER, existe: undefined } : f))); return }
    const f = ficheros.find((x) => x.name === fila.fichero)
    if (!f) return
    setTrabajando(true)
    try {
      await traerAEmpresaExistente(accountId, f, fila.existe.company_id, (p) => {
        setFilas((fs) => fs.map((x) => aplicarPaso(x, p)))
        if (p.fase === 'fin') { setVuelta((v) => v + 1); if (p.resultado.comprobacion) setVista(p.fichero) }
      })
    } finally { setTrabajando(false); setVuelta((v) => v + 1) }
  }

  const r = resumen(filas, trabajando)
  const pregunta = filas.find((f) => f.estado === 'pregunta' && f.existe)
  const conComprobacion = filas.filter((f) => f.comprobacion)
  const vistaFila = conComprobacion.find((f) => f.fichero === vista) ?? conComprobacion[conComprobacion.length - 1]
  const cuerpo = (
    <>
      <div className="a01-barra" />
      <div className="a01-grupo">
        <div className="a01-cab">Fichero a importar</div>
        <label className="a01-lab" htmlFor="a01-fichero">Fichero de importación</label>
        <div className="a01-fila">
          <div className="a01-campo" id="a01-fichero">{ficheros.length === 1 ? ficheros[0].name : ficheros.length > 1 ? `${ficheros.map((f) => f.name).join('; ')} (${ficheros.length} ficheros)` : ''}</div>
          <button type="button" className="a01-nube" title="Elegir los ficheros (.zip de «Exportación empresa» de ERP10)" aria-label="Elegir ficheros" onClick={() => input.current?.click()} disabled={trabajando}>
            <svg viewBox="0 0 30 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M8 19h-1a5 5 0 0 1 0-10 7 7 0 0 1 13.5-1.5A5 5 0 0 1 23 19h-1" /><path d="M15 11v9M11.5 16.5 15 20l3.5-3.5" /></svg>
          </button>
          <input ref={input} type="file" accept=".zip" multiple hidden onChange={(e) => elegir(e.target.files)} />
        </div>
      </div>
      {filas.length > 0 && (
        <div className="a01-varias" data-anadido="sumied" aria-busy={trabajando}>
          <div className="a01b-total" data-prueba="a01b-total">
            <Barra pct={r.pct} etiqueta="Todo" fuerte />
            <span role="status" aria-live="polite">{r.frase}</span>
          </div>
          <div className="a01b-lista">
            <table>
              <thead><tr><th>Fichero</th><th>Empresa</th><th>N.I.F.</th><th>Tipo</th><th className="a01b-col-barra">Progreso</th><th>Estado</th><th><span className="cx-oculto">Acciones</span></th></tr></thead>
              <tbody>
                {filas.map((f) => (
                  <tr key={f.fichero} data-estado={f.estado} data-vista={vistaFila?.fichero === f.fichero ? 'si' : undefined}
                    className={f.comprobacion ? 'imp2-fila' : undefined} onClick={f.comprobacion ? () => setVista(f.fichero) : undefined}
                    title={f.comprobacion ? 'Ver la comprobación con ERP10' : undefined}>
                    <td>{f.fichero}</td><td>{f.empresa ?? ''}</td><td>{f.nif ?? ''}</td><td>{f.tipo ?? ''}</td>
                    <td className="a01b-col-barra"><Barra pct={f.pct} etiqueta={`Progreso de ${f.fichero}`} /></td>
                    <td className={f.estado === 'hecho' ? (f.comprobacion && !f.comprobacion.cuadra ? 'imp2-rojo' : 'a01-ok') : f.estado === 'error' || f.estado === 'parado' ? 'a01-no' : 'a01-esp'}>{f.estado === 'pregunta' ? 'Ya está en el despacho: contesta abajo' : textoFila(f)}</td>
                    <td>{f.estado === 'hecho' && f.company_id && !f.existente ? <Link className="a01-link" to={rutaEliminar(f.company_id)} data-prueba="a02-eliminar-link">Eliminar</Link> : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {pregunta?.existe && (
            <div className="a01-grupo imp4-pregunta" role="group" aria-label="La empresa ya está en el despacho" data-prueba="imp4-pregunta">
              <div className="a01-cab">Esta empresa ya está en el despacho</div>
              <p className="imp4-texto">{textoFila(pregunta)}</p>
              <p className="imp4-apoyo">Se traen sus facturas, gastos e ingresos de ERP10 a esa empresa, sin darla de alta otra vez ni cambiar sus datos. Lo que ya esté en Sumied no se duplica.</p>
              <div className="imp4-botones">
                <button type="button" className="a01-boton" onClick={() => void contestar(pregunta, true)} disabled={trabajando} data-prueba="imp4-si">Sí, traer sus libros</button>
                <button type="button" className="a01-boton imp4-no" onClick={() => void contestar(pregunta, false)} disabled={trabajando} data-prueba="imp4-no">No</button>
              </div>
            </div>
          )}
          {vistaFila?.comprobacion && <ComprobacionImportada empresa={vistaFila.empresa ?? vistaFila.fichero} c={vistaFila.comprobacion} />}
          <div className="a01-pie">
            <span>{trabajando ? 'No cierres esta ventana hasta que acabe.' : ''}</span>
            <button type="button" className="a01-boton" onClick={() => void importar()}
              disabled={trabajando || !ficheros.length || r.hechas === filas.length}>{trabajando ? 'Importando…' : 'Importar'}</button>
          </div>
        </div>
      )}
      {accountId && <EmpresasImportadas accountId={accountId} variante="erp10" vuelta={vuelta} />}
    </>
  )

  // Dentro de una ventana de trabajo (E1), su barra de título es la de la ventana; fuera (móvil, núcleo apagado), la suya.
  if (ventana) return <div className="a01-dentro" aria-label="Importación empresa">{cuerpo}</div>
  return (
    <div className="a01-fondo">
      <div className="a01-ventana" role="dialog" aria-label="Importación empresa">
        <div className="a01-titulo"><span className="a01-logo">S</span>Importación empresa</div>
        {cuerpo}
      </div>
    </div>
  )
}
