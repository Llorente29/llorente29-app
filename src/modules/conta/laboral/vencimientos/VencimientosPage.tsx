// src/modules/conta/laboral/vencimientos/VencimientosPage.tsx
//
// LAB9a · Laboral › «Contratos que vencen»: los de todas las empresas, lo pasado primero, con las piezas de Sumied (ASP7a).
// La cuenta, sus pestañas que la suman, filtros, una tabla por grupo y, al abrir una fila, el panel a la derecha.
// No depende de la empresa abierta. Solo se escribe «Visto»; nada cambia en los contratos.

import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CONTA, rutaConta, rutaFichaPersona } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useLeer } from '@/modules/conta/libros/contexto'
import { refrescarCuentasMenu } from '@/modules/conta/marco/useCuentasMenu'
import { sacarAExcel } from '@/modules/conta/crm/listas/sacar'
import { fechaLarga } from '@/modules/conta/lib/formato'
import { Boton, Chip, Dialogo, Tarjeta } from '@/modules/conta/diseno'
import { FiltroSelector, FiltrosLista, PestanasEstado, TablaLista, type ColumnaLista } from '@/modules/conta/diseno/plantillas'
import { EncabezadoPagina } from '@/modules/conta/marco/EncabezadoPagina'
import { useIsMobile } from '@/shell/useIsMobile'
import { leerVencimientos, marcarVisto } from './vencimientosService'
import {
  MIOS, SIN_ASIGNAR, SIN_FILTROS, claseVista, columnas, enCuanto, excelDeVencimientos, filtrar, partes, personas, queHacer,
  textoDeClase, trozos, vacia, type Agrupar, type Filtros, type Lista, type Orden, type Vencimiento,
} from './vencimientos'
import './vencimientos.css'

const RECUERDO = 'sumied.vencimientos.quien'
const recordado = (): string => { try { return localStorage.getItem(RECUERDO) === MIOS ? MIOS : '' } catch { return '' } }
const recordar = (quien: string) => { try { localStorage.setItem(RECUERDO, quien === MIOS ? MIOS : '') } catch { /* sin almacenamiento: no se recuerda */ } }
const pares = (filas: readonly Vencimiento[], id: (f: Vencimiento) => string | null, nombre: (f: Vencimiento) => string | null): [string, string][] =>
  [...new Map(filas.filter((f) => id(f)).map((f) => [id(f) as string, nombre(f) ?? 'Sin nombre'])).entries()].sort((a, b) => a[1].localeCompare(b[1], 'es'))

export default function VencimientosPage() {
  const { accountId, userId } = useCuentaConta()
  const { empresas, elegir } = useEmpresas()
  const movil = useIsMobile()
  const navegar = useNavigate()
  const [filtros, setFiltros] = useState<Filtros>(() => ({ ...SIN_FILTROS, quien: recordado() }))
  const [orden, setOrden] = useState<Orden>('fecha')
  const [agrupar, setAgrupar] = useState<Agrupar>('fecha')
  const [abierta, setAbierta] = useState<string | null>(null)
  const [nota, setNota] = useState('')
  const [aviso, setAviso] = useState<{ texto: string; mal?: boolean } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  // Más allá de 60 días solo si se pide con «Hasta» (entero: a medio escribir no se lee).
  const masAlla = /^20\d\d-\d\d-\d\d$/.test(filtros.hasta) ? filtros.hasta : ''
  const lista = useLeer(accountId ? async () => ({ l: await leerVencimientos() , lejos: masAlla ? await leerVencimientos(masAlla) : null }) : null, `${accountId}:lab9a:${masAlla}`)
  const cerca: Lista | null = lista.datos?.l ?? null
  const l: Lista | null = lista.datos?.lejos && cerca && lista.datos.lejos.hasta > cerca.hasta ? lista.datos.lejos : cerca
  const vistos = useMemo(() => (l ? filtrar(l.filas, filtros, userId, l.hoy) : []), [l, filtros, userId])
  const marco = (frase: string, dentro: React.ReactNode, acciones?: { principal?: React.ReactNode; secundarios?: React.ReactNode }) => (
    <div className="s-pagina lab-venc" data-prueba="laboral-vencimientos">
      <EncabezadoPagina titulo="Contratos que vencen" frase={frase} principal={acciones?.principal} secundarios={acciones?.secundarios} />
      {dentro}
    </div>
  )
  if (lista.error) {
    return marco('No se ha podido leer la lista.', <Tarjeta><p role="alert">{lista.error}</p><div><Boton onClick={lista.recargar}>Volver a intentar</Boton></div></Tarjeta>)
  }
  if (!lista.datos) return marco('Cargando…', <p role="status">Cargando…</p>)
  if (!l || !cerca) return marco('Esta lista es para quien administra la cuenta o lleva Laboral.', null)

  const conEmpresa = l.empresas > 1
  const poner = (cambio: Partial<Filtros>) => { const f = { ...filtros, ...cambio }; setFiltros(f); if ('quien' in cambio) recordar(f.quien) }
  const quitar = () => { setFiltros(SIN_FILTROS); recordar('') }
  const filtrando = Object.values(filtros).some(Boolean)

  async function guardar(v: Vencimiento, texto: string, visto: boolean) {
    setOcupado(true); setAviso(null)
    try {
      await marcarVisto(v.clave, v.fecha, texto, visto)
      setAbierta(null)
      setAviso({ texto: visto ? `Visto: ${textoDeClase(claseVista(v, l!.hoy)).toLowerCase()} de ${v.persona}. Queda al final de su grupo.` : `${v.persona} vuelve a estar sin ver.` })
      refrescarCuentasMenu()
      lista.recargar()
    } catch (e) {
      setAviso({ texto: e instanceof Error ? e.message : String(e), mal: true })
    } finally { setOcupado(false) }
  }

  const abrirFicha = (v: Vencimiento) => {
    if (v.company_id && empresas.some((e) => e.id === v.company_id)) elegir(v.company_id)
    navegar(rutaFichaPersona(v.employee_id))
  }
  const irA = (pagina: string) => navegar(rutaConta(CONTA.rutas.laboralPagina, { pagina }))

  // ── Vacía: por qué, y qué hacer ──
  if (l.filas.length === 0 && !filtrando) {
    const v = vacia(l)
    const traer = v.faltaFecha || l.contratos === 0
    return marco('Fines de contrato, avisos y pruebas de todas tus empresas en los próximos 60 días.', (
      <>
        <div data-prueba="venc-vacia">
          <Tarjeta titulo={v.titulo} apoyo={v.porque}>
            {traer && <p className="lab-venc-gris">Al sacar el listado de trabajadores en Cegid, incluye la columna «Fecha final».</p>}
          </Tarjeta>
        </div>
        <Tarjeta titulo="Lo que saldrá aquí solo" apoyo="Sin pedir ningún listado, empresa a empresa.">
          <ul className="lab-venc-lista">
            <li>Contratos que acaban, con el último día para avisar si duran más de un año.</li>
            <li>Los que ya acabaron y la persona sigue de alta.</li>
            <li>Fines de la prueba, desde 15 días antes.</li>
            <li>Temporales que llegan a su duración máxima y contratos encadenados.</li>
            <li>Altas a las que les faltan datos para la Seguridad Social.</li>
          </ul>
        </Tarjeta>
      </>
    ), {
      principal: traer ? <Boton variante="principal" data-prueba="venc-traer" onClick={() => irA('importar-historial')}>Traer de Cegid</Boton> : undefined,
      secundarios: <Boton onClick={() => irA('alta')}>Dar de alta</Boton>,
    })
  }

  // La cuenta y sus pestañas: con los demás filtros puestos, y «Todos» es la suma de las demás.
  const deTodas = filtrar(l.filas, { ...filtros, clase: '' }, userId, l.hoy)
  const porClase = partes(deTodas, l.hoy)
  const cols = columnas(vistos, l.hoy, agrupar, orden).filter((c) => c.filas.length > 0)
  const tramo = l.hasta > cerca.hasta ? `hasta el ${fechaLarga(l.hasta)}` : 'en los próximos 60 días'
  const frase = `${trozos(l.filas.length, 'vencimiento', 'vencimientos')} ${tramo}, de ${trozos(personas(l.filas), 'persona', 'personas')}, en todas tus empresas. En pantalla, ${vistos.length.toLocaleString('es-ES')}.`
  const elegida = abierta ? l.filas.find((v) => v.clave === abierta) ?? null : null
  const abrir = (v: Vencimiento) => { setAbierta(v.clave); setNota(''); setAviso(null) }

  const sinVer = (v: Vencimiento) => !v.visto && v.orden < l.hoy
  const cuando = (v: Vencimiento) => `${enCuanto(l.hoy, v.orden)}${v.orden !== v.fecha ? ` · acaba el ${fechaLarga(v.fecha)}` : ''}`
  const donde = (v: Vencimiento) => [conEmpresa ? v.empresa : null, v.centro].filter(Boolean).join(' · ')
  const columnasTabla: ColumnaLista<Vencimiento>[] = [
    { id: 'fecha', titulo: 'Fecha', prioridad: 1, minimo: 150, celda: (v) => (
      <span className="lab-venc-dos" data-prueba="venc-fila" data-clase={v.clase} data-visto={v.visto ? '' : undefined}>
        <strong data-vencido={sinVer(v) ? '' : undefined}>{fechaLarga(v.orden)}</strong><small>{cuando(v)}</small>
      </span>
    ) },
    { id: 'persona', titulo: 'Trabajador', prioridad: 1, minimo: 170, celda: (v) => <strong>{v.persona}</strong> },
    { id: 'que', titulo: 'Qué vence', prioridad: 1, minimo: 170, celda: (v) => (
      <span className="lab-venc-dos">{textoDeClase(claseVista(v, l.hoy))}{v.visto && <span><Chip tono="neutro">Visto</Chip></span>}</span>
    ) },
    { id: 'donde', titulo: conEmpresa ? 'Empresa y centro' : 'Centro', prioridad: 3, minimo: 160, celda: donde },
    { id: 'quien', titulo: 'Lo lleva', prioridad: 4, minimo: 130, celda: (v) => v.responsable ?? <span className="lab-venc-gris">Sin asignar</span> },
    { id: 'hacer', titulo: 'Qué hacer', prioridad: 5, minimo: 260, celda: (v) => queHacer(v, l.hoy) },
  ]

  return marco(frase, (
    <>
      <PestanasEstado etiqueta="Qué vence" actual={filtros.clase || 'todos'} alCambiar={(id) => poner({ clase: id === 'todos' ? '' : id })}
        pestanas={[{ id: 'todos', etiqueta: 'Todos', n: deTodas.length }, ...porClase.map((p) => ({ id: p.id, etiqueta: p.texto, n: p.cantidad }))]} />
      <FiltrosLista>
        {conEmpresa && (
          <span data-prueba="venc-empresa">
            <FiltroSelector etiqueta="Empresa" valor={filtros.empresa} alCambiar={(v) => poner({ empresa: v, centro: '' })}
              opciones={[{ valor: '', texto: 'Todas' }, ...pares(l.filas, (f) => f.company_id, (f) => f.empresa).map(([valor, texto]) => ({ valor, texto }))]} />
          </span>
        )}
        <span data-prueba="venc-quien">
          <FiltroSelector etiqueta="Quién lo lleva" valor={filtros.quien} alCambiar={(v) => poner({ quien: v })}
            opciones={[{ valor: '', texto: 'Todos' }, { valor: MIOS, texto: 'Los míos' },
              ...pares(l.filas, (f) => f.responsable_id, (f) => f.responsable).map(([valor, texto]) => ({ valor, texto })), { valor: SIN_ASIGNAR, texto: 'Sin asignar' }]} />
        </span>
        <span data-prueba="venc-centro">
          <FiltroSelector etiqueta="Centro" valor={filtros.centro} alCambiar={(v) => poner({ centro: v })}
            opciones={[{ valor: '', texto: 'Todos' }, ...pares(l.filas.filter((f) => !filtros.empresa || f.company_id === filtros.empresa), (f) => f.centro_id, (f) => f.centro).map(([valor, texto]) => ({ valor, texto }))]} />
        </span>
        <label className="lab-venc-fechaf">Desde<input type="date" className="s-control" data-prueba="venc-desde" value={filtros.desde} onChange={(e) => poner({ desde: e.target.value })} /></label>
        <label className="lab-venc-fechaf">Hasta<input type="date" className="s-control" data-prueba="venc-hasta" value={filtros.hasta} onChange={(e) => poner({ hasta: e.target.value })} /></label>
        <span data-prueba="venc-orden">
          <FiltroSelector etiqueta="Ordenar" valor={orden} alCambiar={(v) => setOrden(v as Orden)}
            opciones={[{ valor: 'fecha', texto: 'Por fecha' }, { valor: 'persona', texto: 'Por persona' }]} />
        </span>
        <span data-prueba="venc-agrupar">
          <FiltroSelector etiqueta="Agrupar" valor={agrupar} alCambiar={(v) => setAgrupar(v as Agrupar)}
            opciones={[{ valor: 'fecha', texto: 'Por fecha' }, { valor: 'empresa', texto: 'Por empresa' }, { valor: 'quien', texto: 'Por quién lo lleva' }]} />
        </span>
      </FiltrosLista>
      {filtrando && (
        <p className="lab-venc-gris" data-prueba="venc-filtrado">Se ven {vistos.length} de {l.filas.length}. <Boton variante="enlace" onClick={quitar}>Quitar filtros</Boton></p>
      )}
      {aviso && !elegida && <p className="s-aviso-lista" data-tono={aviso.mal ? 'falta' : 'seguro'} role={aviso.mal ? 'alert' : 'status'} data-prueba="venc-aviso">{aviso.texto}</p>}
      {l.temporales_sin_fin > 0 && <p className="lab-venc-gris">A {trozos(l.temporales_sin_fin, 'contrato temporal le', 'contratos temporales les')} falta la fecha de fin: su final no sale aquí.</p>}

      {cols.length === 0 && <Tarjeta><p className="lab-venc-gris">Nada con esos filtros.</p></Tarjeta>}
      {cols.map((c) => (
        <section key={c.titulo} className="lab-venc-grupo">
          <h2>{c.titulo} <small>{c.filas.length}</small></h2>
          <TablaLista etiqueta={c.titulo} columnas={columnasTabla} filas={c.filas} clave={(v) => v.clave}
            nombre={(v) => `${v.persona}: ${textoDeClase(claseVista(v, l.hoy))}`} alAbrir={abrir} movil={movil} vacio={null}
            tarjeta={(v) => (
              <span className="lab-venc-dos" data-prueba="venc-fila" data-clase={v.clase} data-visto={v.visto ? '' : undefined}>
                <strong>{v.persona}</strong>
                <span>{textoDeClase(claseVista(v, l.hoy))}{v.visto ? ' · Visto' : ''}</span>
                <span data-vencido={sinVer(v) ? '' : undefined}>{fechaLarga(v.orden)} · {enCuanto(l.hoy, v.orden)}</span>
                <small>{donde(v)}</small>
              </span>
            )} />
        </section>
      ))}

      {l.filas.some((f) => f.sin_contrastar) && <p className="lab-venc-gris" data-prueba="venc-boe">Los plazos salen de reglas que aún no se han contrastado con el BOE. Orientan, no sustituyen la norma.</p>}

      {elegida && (
        <Dialogo lateral titulo={elegida.persona} alCerrar={() => setAbierta(null)}
          acciones={(
            <>
              {l.puede_marcar && (elegida.visto
                ? <Boton disabled={ocupado} data-prueba="venc-quitar-visto" onClick={() => void guardar(elegida, '', false)}>Quitar el visto</Boton>
                : <Boton disabled={ocupado} data-prueba="venc-visto" onClick={() => void guardar(elegida, nota, true)}>Marcar como visto</Boton>)}
              <Boton variante="principal" data-prueba="venc-ficha" onClick={() => abrirFicha(elegida)}>{elegida.clase === 'alta_incompleta' ? 'Completar datos' : 'Ver su ficha'}</Boton>
            </>
          )}>
          <dl className="lab-venc-datos">
            <div><dt>Qué vence</dt><dd>{textoDeClase(claseVista(elegida, l.hoy))}</dd></div>
            <div><dt>Fecha</dt><dd>{fechaLarga(elegida.orden)} · {cuando(elegida)}</dd></div>
            <div><dt>Qué hacer</dt><dd>{queHacer(elegida, l.hoy)}</dd></div>
            <div><dt>{conEmpresa ? 'Empresa y centro' : 'Centro'}</dt><dd>{donde(elegida) || '—'}</dd></div>
            <div><dt>Lo lleva</dt><dd>{elegida.responsable ?? 'Sin asignar'}</dd></div>
            {elegida.visto && <div><dt>Visto</dt><dd>{elegida.visto.por ? `Por ${elegida.visto.por} ` : ''}el {fechaLarga(elegida.visto.en)}{elegida.visto.nota ? `: ${elegida.visto.nota}` : ''}</dd></div>}
          </dl>
          {elegida.sin_contrastar && <p className="lab-venc-gris">Plazo sin contrastar con el BOE.</p>}
          {l.puede_marcar && !elegida.visto && (
            <label className="s-campo"><span className="s-campo-etiqueta">Nota (opcional)</span>
              <input className="s-control" maxLength={500} data-prueba="venc-nota" value={nota} onChange={(e) => setNota(e.target.value)} />
            </label>
          )}
          {aviso?.mal && <p className="s-aviso-lista" data-tono="falta" role="alert">{aviso.texto}</p>}
        </Dialogo>
      )}

      <div className="lab-venc-impreso">
        <h1>Vencimientos de contratos</h1>
        <p>Listado del {fechaLarga(l.hoy)}. {trozos(vistos.length, 'vencimiento', 'vencimientos')}{filtrando ? ` de ${l.filas.length} (con filtros)` : ''}.</p>
        <table>
          <thead><tr><th>Fecha</th><th>Persona</th><th>Empresa y centro</th><th>Qué vence</th><th>Qué hacer</th><th>Quién lo lleva</th></tr></thead>
          <tbody>
            {cols.flatMap((c) => c.filas).map((v) => (
              <tr key={v.clave}><td>{fechaLarga(v.orden)}</td><td>{v.persona}</td><td>{[v.empresa, v.centro].filter(Boolean).join(' · ')}</td>
                <td>{textoDeClase(claseVista(v, l.hoy))}</td><td>{queHacer(v, l.hoy)}</td><td>{v.responsable ?? 'Sin asignar'}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  ), {
    secundarios: (
      <>
        <Boton data-prueba="venc-excel" onClick={() => { void sacarAExcel(excelDeVencimientos(vistos, l.hoy, conEmpresa), 'vencimiento', 'vencimientos').then((t) => setAviso({ texto: t }), () => setAviso({ texto: 'No se ha podido hacer el Excel.', mal: true })) }}>Excel</Boton>
        <Boton data-prueba="venc-imprimir" onClick={() => window.print()}>Imprimir o PDF</Boton>
      </>
    ),
  })
}
