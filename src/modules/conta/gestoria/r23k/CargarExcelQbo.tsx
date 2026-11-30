// src/modules/conta/gestoria/r23k/CargarExcelQbo.tsx
//
// R23k · En «Datos de los clientes», «Cargar las respuestas de QBO (Excel)»: se elige el Excel que devolvió QBO, se lee
// en el navegador (no se sube ni se guarda), y se enseña lo que va a cambiar en cada ficha (cliente, dato, lo que hay →
// lo nuevo). Nada se guarda hasta «Sí, guardar»: cada dato va con la misma función de guardar del R23h, apuntado como
// confirmado por QBO (quién, cuándo y de qué Excel). Lo que Sumied no entiende sale aparte, con su porqué y un botón para
// abrir la ficha y escribirlo a mano. Cada botón dice lo que ha hecho (regla 8).

import { useRef, useState } from 'react'
import { NOMBRE_CAMPO, valorVisto, type Campo, type DatosClientes } from '../r23h/modelo'
import { fuenteExcel, leerRespuestas, NOMBRE_HOJA, preguntaGuardar, resumenLectura, type Catalogo, type Cambio, type FilaExcel, type Lectura } from './excelQbo'

type Hecho = { ok: boolean; texto: string } | null
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))
const nn = (x: number, uno: string, varios: string) => `${x.toLocaleString('es-ES')} ${x === 1 ? uno : varios}`

export interface AccionesExcel {
  leerExcel: (f: File) => Promise<FilaExcel[]>
  leerCatalogo: (filas: FilaExcel[]) => Promise<Catalogo>
  /** La de «Guardar en la ficha» del R23h, con su fuente: queda como confirmado por QBO. */
  guardar: (partyId: string, campo: Campo, valor: string, fuente: string) => Promise<string>
}

export function CargarExcelQbo({ datos, acciones, alCambiar, abrirFicha }: {
  datos: DatosClientes
  acciones: AccionesExcel
  /** Después de guardar: vuelve a leer. */
  alCambiar: () => void
  abrirFicha: (partyId: string) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [leyendo, setLeyendo] = useState(false)
  const [fichero, setFichero] = useState<string | null>(null)
  const [lectura, setLectura] = useState<Lectura | null>(null)
  const [hecho, setHecho] = useState<Hecho>(null)
  const [guardando, setGuardando] = useState<{ i: number; de: number } | null>(null)
  const [fallos, setFallos] = useState<{ c: Cambio; porque: string }[]>([])
  const [verSin, setVerSin] = useState(false)

  const elegir = async (f: File | undefined) => {
    if (!f) return
    setLeyendo(true); setHecho(null); setLectura(null); setFallos([]); setFichero(f.name)
    try {
      const filas = await acciones.leerExcel(f)
      const cat = await acciones.leerCatalogo(filas)
      setLectura(leerRespuestas(filas, datos, cat))
    } catch (e) { setHecho({ ok: false, texto: msg(e) }); setFichero(null) }
    finally { setLeyendo(false); if (input.current) input.current.value = '' }
  }

  const guardar = async () => {
    if (!lectura || !fichero) return
    const fuente = fuenteExcel(fichero)
    const mal: { c: Cambio; porque: string }[] = []
    let bien = 0
    const fichas = new Set<string>()
    for (let i = 0; i < lectura.cambios.length; i++) {
      const c = lectura.cambios[i]
      setGuardando({ i: i + 1, de: lectura.cambios.length })
      try { await acciones.guardar(c.partyId, c.campo, c.nuevo, fuente); bien++; fichas.add(c.partyId) }
      catch (e) { mal.push({ c, porque: msg(e) }) }
    }
    setGuardando(null); setFallos(mal); setLectura(null)
    setHecho({ ok: mal.length === 0, texto: `Guardados ${nn(bien, 'dato', 'datos')} en ${nn(fichas.size, 'ficha', 'fichas')}, como confirmados por QBO.`
      + (mal.length ? ` ${nn(mal.length, 'dato no se ha', 'datos no se han')} podido guardar: salen abajo, con el porqué.` : '') })
    alCambiar()
  }

  const cancelar = () => { setLectura(null); setFichero(null); setHecho({ ok: true, texto: 'No se ha guardado nada.' }) }

  return (
    <div className="r21-paso" style={{ marginTop: 12 }} data-prueba="excel-qbo">
      <h2>Cargar las respuestas de QBO (Excel)</h2>
      <p className="r21-explica">Si QBO os ha devuelto el Excel con sus respuestas, cárgalo aquí. Se lee en tu ordenador: el fichero no se sube ni se guarda. Antes de guardar nada te enseña qué cambia en cada ficha.</p>
      <div className="r21-botones">
        <button type="button" className="r21-boton" disabled={leyendo || !!guardando} onClick={() => input.current?.click()}>{leyendo ? 'Leyendo el Excel…' : 'Cargar las respuestas de QBO (Excel)'}</button>
        <input ref={input} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" aria-label="El Excel de las respuestas de QBO"
          style={{ display: 'none' }} onChange={(e) => void elegir(e.target.files?.[0])} />
      </div>
      {hecho && <p className="r21-frase" data-tono={hecho.ok ? 'bien' : 'mal'} role={hecho.ok ? 'status' : 'alert'}>{hecho.texto}</p>}
      {fallos.length > 0 && (
        <ul className="r21-falta" data-prueba="excel-fallos">{fallos.map((f, i) => <li key={i}>{f.c.cliente} · {NOMBRE_CAMPO[f.c.campo]}: {f.porque}</li>)}</ul>
      )}

      {lectura && fichero && (
        <div data-prueba="excel-lectura">
          <p className="r21-frase" data-prueba="excel-resumen"><b>{fichero}</b>: {resumenLectura(lectura)}.</p>

          {lectura.cambios.length > 0 && (
            <>
              <h3 style={{ marginTop: 16, fontSize: 17 }}>Lo que se va a guardar</h3>
              <table className="r23h-lista" data-prueba="excel-cambios">
                <thead><tr><th>Cliente</th><th>Dato</th><th>Ahora en la ficha</th><th>Pasa a ser</th></tr></thead>
                <tbody>{lectura.cambios.map((c) => (
                  <tr key={`${c.partyId}-${c.campo}`}>
                    <td>{c.cliente}<div className="r21-nota">Código {c.codigo}</div></td>
                    <td>{NOMBRE_CAMPO[c.campo]}</td>
                    <td>{valorVisto(c.campo, c.antes)}</td>
                    <td><b>{valorVisto(c.campo, c.nuevo)}</b>{c.igual && <div className="r21-nota">Ya lo tenía: queda confirmado por QBO</div>}</td>
                  </tr>))}</tbody>
              </table>
              <div className="r23h-confirmar" role="dialog" aria-label="Confirmar" data-prueba="excel-confirmar">
                <div className="r23h-confirmar-titulo">{preguntaGuardar(lectura)}</div>
                <p className="r21-nota">Cada dato queda apuntado como confirmado por QBO, con quién lo ha guardado, cuándo, de qué Excel y lo que decía antes. Lo que no se ha entendido no se toca.</p>
                <div className="r21-botones">
                  <button type="button" className="r21-boton" disabled={!!guardando} onClick={() => void guardar()}>
                    {guardando ? `Guardando ${guardando.i} de ${guardando.de}…` : `Sí, guardar ${nn(lectura.cambios.length, 'dato', 'datos')}`}
                  </button>
                  <button type="button" className="r21-boton" data-tipo="otro" disabled={!!guardando} onClick={cancelar}>Cancelar</button>
                </div>
              </div>
            </>
          )}
          {lectura.cambios.length === 0 && <p className="r21-frase">No hay nada que guardar de este Excel.</p>}

          {lectura.noEntendidos.length > 0 && (
            <>
              <h3 style={{ marginTop: 16, fontSize: 17 }}>No entendido ({lectura.noEntendidos.length}): escríbelo a mano en la ficha</h3>
              <table className="r23h-lista" data-prueba="excel-no-entendido">
                <thead><tr><th>Cliente</th><th>Dónde</th><th>Lo que dice QBO</th><th>Por qué</th><th></th></tr></thead>
                <tbody>{lectura.noEntendidos.map((x) => (
                  <tr key={`${x.hoja}-${x.fila}`} data-estado="mirar">
                    <td>{x.cliente || '—'}<div className="r21-nota">Código {x.codigo || '—'}</div></td>
                    <td>{NOMBRE_HOJA[x.hoja]}, fila {x.fila}</td>
                    <td>{x.respuesta || '(vacío)'}</td>
                    <td className="r21-nota">{x.porque}</td>
                    <td>{x.partyId && <button type="button" className="r21-accion" onClick={() => { abrirFicha(x.partyId!); window.scrollTo?.({ top: 0, behavior: 'smooth' }) }}>Abrir su ficha</button>}</td>
                  </tr>))}</tbody>
              </table>
            </>
          )}

          {lectura.sinRespuesta.length > 0 && (
            <div style={{ marginTop: 12 }}>
              <button type="button" className="r21-accion" aria-expanded={verSin} onClick={() => setVerSin((v) => !v)}>
                {verSin ? 'Ocultar las filas sin respuesta' : `Ver las filas sin respuesta (${lectura.sinRespuesta.length})`}
              </button>
              {verSin && (
                <table className="r23h-lista" data-prueba="excel-sin-respuesta">
                  <thead><tr><th>Cliente</th><th>Dónde</th><th>Qué se preguntaba</th></tr></thead>
                  <tbody>{lectura.sinRespuesta.map((x) => (
                    <tr key={`${x.hoja}-${x.fila}`}><td>{x.cliente || '—'}<div className="r21-nota">Código {x.codigo || '—'}</div></td><td>{NOMBRE_HOJA[x.hoja]}, fila {x.fila}</td><td>{x.que}</td></tr>
                  ))}</tbody>
                </table>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
