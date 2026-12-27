// src/modules/conta/laboral/vencimientos/VencimientosPage.tsx
//
// LAB9a · Laboral › Vencimientos (maqueta aprobada por Julio el 27/12): los de todas las empresas, en una línea de 60 días y en
// columnas, lo pasado primero. No depende de la empresa abierta. Solo se escribe «Visto»; nada cambia en los contratos.

import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CONTA, rutaConta, rutaFichaPersona } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useLeer } from '@/modules/conta/libros/contexto'
import { refrescarCuentasMenu } from '@/modules/conta/marco/useCuentasMenu'
import { sacarAExcel } from '@/modules/conta/crm/listas/sacar'
import { fechaLarga } from '@/modules/conta/lib/formato'
import { Boton } from '@/modules/conta/diseno'
import { leerSoyAsesoria } from '@/modules/conta/services/despachoService'
import { Avatar, Caja, CifraBarra, PantallaLaboral, Plegado, TodaviaNo } from '@/modules/conta/laboral/piezas/Piezas'
import { pestanasLaboral } from '@/modules/conta/laboral/piezas/pestanas'
import { leerVencimientos, marcarVisto } from './vencimientosService'
import {
  MIOS, SIN_ASIGNAR, SIN_FILTROS, claseVista, columnas, diasEntre, enCuanto, excelDeVencimientos, filtrar, partes, personas, queHacer,
  textoDeClase, trozos, vacia, type Agrupar, type Filtros, type Lista, type Orden, type Vencimiento,
} from './vencimientos'
import './vencimientos.css'

const RECUERDO = 'sumied.vencimientos.quien'
const recordado = (): string => { try { return localStorage.getItem(RECUERDO) === MIOS ? MIOS : '' } catch { return '' } }
const recordar = (quien: string) => { try { localStorage.setItem(RECUERDO, quien === MIOS ? MIOS : '') } catch { /* sin almacenamiento: no se recuerda */ } }
const MES_CORTO = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
const diaDe = (f: string) => Number(f.slice(8, 10))
const mesDe = (f: string) => MES_CORTO[Number(f.slice(5, 7)) - 1]

const pares = (filas: readonly Vencimiento[], id: (f: Vencimiento) => string | null, nombre: (f: Vencimiento) => string | null): [string, string][] =>
  [...new Map(filas.filter((f) => id(f)).map((f) => [id(f) as string, nombre(f) ?? 'Sin nombre'])).entries()].sort((a, b) => a[1].localeCompare(b[1], 'es'))

export default function VencimientosPage() {
  const { accountId, userId } = useCuentaConta()
  const { empresas, elegir } = useEmpresas()
  // La pestaña «Todas las empresas» solo en un despacho, como el menú.
  const despacho = useLeer(accountId ? () => leerSoyAsesoria(accountId).catch(() => null) : null, `${accountId}:lab9a-soy`)
  const navegar = useNavigate()
  const [filtros, setFiltros] = useState<Filtros>(() => ({ ...SIN_FILTROS, quien: recordado() }))
  const [orden, setOrden] = useState<Orden>('fecha')
  const [agrupar, setAgrupar] = useState<Agrupar>('fecha')
  const [marcando, setMarcando] = useState<{ clave: string; nota: string } | null>(null)
  const [aviso, setAviso] = useState<{ texto: string; mal?: boolean } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  // Más allá de 60 días solo si se pide con «Hasta» (entero: a medio escribir no se lee).
  const masAlla = /^20\d\d-\d\d-\d\d$/.test(filtros.hasta) ? filtros.hasta : ''
  const lista = useLeer(accountId ? async () => ({ l: await leerVencimientos() , lejos: masAlla ? await leerVencimientos(masAlla) : null }) : null, `${accountId}:lab9a:${masAlla}`)
  const cerca: Lista | null = lista.datos?.l ?? null
  const l: Lista | null = lista.datos?.lejos && cerca && lista.datos.lejos.hasta > cerca.hasta ? lista.datos.lejos : cerca
  const vistos = useMemo(() => (l ? filtrar(l.filas, filtros, userId, l.hoy) : []), [l, filtros, userId])
  const pestanas = pestanasLaboral(despacho.datos?.asesoria === true || (despacho.datos?.clientes ?? 0) > 0)

  const marco = (titulo: string, apoyo: string, dentro: React.ReactNode) => (
    <PantallaLaboral pestanas={pestanas} actual="vencimientos" titulo={titulo} apoyo={apoyo} prueba="laboral-vencimientos">{dentro}</PantallaLaboral>
  )
  if (lista.error) {
    return marco('Vencimientos', 'No se ha podido leer la lista.', <Caja><p role="alert">{lista.error}</p><div><Boton onClick={lista.recargar}>Volver a intentar</Boton></div></Caja>)
  }
  if (!lista.datos) return marco('Vencimientos', 'Cargando…', <Caja><p role="status">Cargando…</p></Caja>)
  if (!l || !cerca) return marco('Vencimientos', 'Esta lista es para quien administra la cuenta o lleva Laboral.', null)

  const conEmpresa = l.empresas > 1
  const poner = (cambio: Partial<Filtros>) => { const f = { ...filtros, ...cambio }; setFiltros(f); if ('quien' in cambio) recordar(f.quien) }
  const quitar = () => { setFiltros(SIN_FILTROS); recordar('') }
  const filtrando = Object.values(filtros).some(Boolean)

  async function guardar(v: Vencimiento, nota: string, visto: boolean) {
    setOcupado(true); setAviso(null)
    try {
      await marcarVisto(v.clave, v.fecha, nota, visto)
      setMarcando(null)
      setAviso({ texto: visto ? `Visto: ${textoDeClase(claseVista(v, l!.hoy)).toLowerCase()} de ${v.persona}. Queda abajo en su columna.` : `${v.persona} vuelve a estar sin ver.` })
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

  // ── Vacía: por qué, y qué hacer ──
  if (l.filas.length === 0 && !filtrando) {
    const v = vacia(l)
    return marco(v.titulo, 'Fines de contrato, avisos y pruebas de todas tus empresas en los próximos 60 días.', (
      <>
        <Caja prueba="venc-vacia" titulo="Por qué está vacía" apoyo={v.porque}>
          <div className="lab-venc-botones">
            {(v.faltaFecha || l.contratos === 0) && <Boton variante="principal" data-prueba="venc-traer" onClick={() => navegar(rutaConta(CONTA.rutas.laboralPagina, { pagina: 'importar-historial' }))}>Traer de Cegid</Boton>}
            <Boton onClick={() => navegar(rutaConta(CONTA.rutas.laboralPagina, { pagina: 'alta' }))}>Dar de alta</Boton>
          </div>
          {(v.faltaFecha || l.contratos === 0) && <p className="lab-venc-nota">Al sacar el listado de trabajadores en Cegid, incluye la columna «Fecha final».</p>}
        </Caja>
        <Caja titulo="Lo que saldrá aquí solo" apoyo="Sin pedir ningún listado, empresa a empresa.">
          <ul>
            <li>Contratos que acaban, con el último día para avisar si duran más de un año.</li>
            <li>Los que ya acabaron y la persona sigue de alta.</li>
            <li>Fines de la prueba, desde 15 días antes.</li>
            <li>Temporales que llegan a su duración máxima y contratos encadenados.</li>
            <li>Altas a las que les faltan datos para la Seguridad Social.</li>
          </ul>
        </Caja>
      </>
    ))
  }

  const porClase = partes(filtrar(l.filas, { ...filtros, clase: '' }, userId, l.hoy), l.hoy)
  const limite = l.hasta
  const largo = Math.max(1, diasEntre(l.hoy, limite))
  const enLinea = vistos.filter((v) => !v.visto && v.orden >= l.hoy && v.orden <= limite).sort((a, b) => a.orden.localeCompare(b.orden))
  const cols = columnas(vistos, l.hoy, agrupar, orden)

  const tarjeta = (v: Vencimiento) => (
    <article key={v.clave} className="lab-venc" data-prueba="venc-fila" data-clase={v.clase} data-visto={v.visto ? '' : undefined} data-vencido={!v.visto && v.orden < l.hoy ? '' : undefined}>
      <div className="lab-venc-arriba">
        <div className="lab-venc-fecha"><b>{diaDe(v.orden)}</b><span>{mesDe(v.orden)}</span></div>
        <div style={{ minWidth: 0 }}>
          <strong>{textoDeClase(claseVista(v, l.hoy))}</strong>
          <small>{enCuanto(l.hoy, v.orden)}{v.orden !== v.fecha ? ` · acaba el ${fechaLarga(v.fecha)}` : ''}</small>
        </div>
      </div>
      <div className="lab-venc-quien">
        <Avatar nombre={v.persona} />
        <span><b>{v.persona}</b><small>{[conEmpresa ? v.empresa : null, v.centro].filter(Boolean).join(' · ')}</small><small>{v.responsable ? `Lo lleva ${v.responsable}` : 'Sin asignar'}</small></span>
      </div>
      <p>{queHacer(v, l.hoy)}</p>
      {v.sin_contrastar && <small>Plazo sin contrastar con el BOE.</small>}
      {v.visto && <small>Visto{v.visto.por ? ` por ${v.visto.por}` : ''} el {fechaLarga(v.visto.en)}{v.visto.nota ? `: ${v.visto.nota}` : ''}</small>}
      {marcando?.clave === v.clave ? (
        <form style={{ display: 'grid', gap: 8 }} onSubmit={(e) => { e.preventDefault(); void guardar(v, marcando.nota, true) }}>
          <input className="s-control" aria-label="Nota" placeholder="Nota (opcional)" autoFocus maxLength={500} data-prueba="venc-nota"
            value={marcando.nota} onChange={(e) => setMarcando({ clave: v.clave, nota: e.target.value })} />
          <div className="lab-venc-botones">
            <Boton type="submit" variante="principal" disabled={ocupado} data-prueba="venc-guardar-visto">Guardar</Boton>
            <Boton variante="enlace" onClick={() => setMarcando(null)}>Cancelar</Boton>
          </div>
        </form>
      ) : (
        <div className="lab-venc-botones">
          <Boton data-prueba="venc-ficha" onClick={() => abrirFicha(v)}>{v.clase === 'alta_incompleta' ? 'Completar datos' : 'Ver su ficha'}</Boton>
          {l.puede_marcar && (v.visto
            ? <Boton variante="enlace" disabled={ocupado} onClick={() => void guardar(v, '', false)}>Quitar el visto</Boton>
            : <Boton variante="enlace" data-prueba="venc-visto" onClick={() => setMarcando({ clave: v.clave, nota: '' })}>Visto</Boton>)}
        </div>
      )}
    </article>
  )

  return marco('Que no se te pase ninguna fecha', 'Fines de contrato, avisos y pruebas de todas tus empresas en los próximos 60 días.', (
    <>
      <Caja etiqueta="Resumen">
        <div className="lab-venc-cabeza">
          <div style={{ flex: 1, minWidth: 260 }}>
            <CifraBarra texto={`${l.filas.length === 1 ? 'vencimiento' : 'vencimientos'} ${l.hasta > cerca.hasta ? `hasta el ${fechaLarga(l.hasta)}` : 'en 60 días'}, de ${trozos(personas(l.filas), 'persona', 'personas')}`}
              partes={porClase} elegida={filtros.clase || null} alElegir={(id) => poner({ clase: id ?? '' })} />
          </div>
          <div className="lab-venc-botones">
            <Boton data-prueba="venc-excel" onClick={() => { void sacarAExcel(excelDeVencimientos(vistos, l.hoy, conEmpresa), 'vencimiento', 'vencimientos').then((t) => setAviso({ texto: t }), () => setAviso({ texto: 'No se ha podido hacer el Excel.', mal: true })) }}>Excel</Boton>
            <Boton data-prueba="venc-imprimir" onClick={() => window.print()}>Imprimir o PDF</Boton>
          </div>
        </div>
        <div className="lab-venc-filtros">
          {conEmpresa && (
            <label>Empresa
              <select className="s-control" data-prueba="venc-empresa" value={filtros.empresa} onChange={(e) => poner({ empresa: e.target.value, centro: '' })}>
                <option value="">Todas las empresas</option>
                {pares(l.filas, (f) => f.company_id, (f) => f.empresa).map(([id, n]) => <option key={id} value={id}>{n}</option>)}
              </select>
            </label>
          )}
          <label>Quién lo lleva
            <select className="s-control" data-prueba="venc-quien" value={filtros.quien} onChange={(e) => poner({ quien: e.target.value })}>
              <option value="">Los de todos</option>
              <option value={MIOS}>Los míos</option>
              {pares(l.filas, (f) => f.responsable_id, (f) => f.responsable).map(([id, n]) => <option key={id} value={id}>{n}</option>)}
              <option value={SIN_ASIGNAR}>Sin asignar</option>
            </select>
          </label>
        </div>
        {enLinea.length > 0 && (
          <div className="lab-venc-linea">
            <div>
              <span className="lab-venc-eje" />
              <span className="lab-venc-hoy" title="Hoy" />
              {enLinea.map((v, i) => (
                <button key={v.clave} type="button" className="lab-venc-punto" data-abajo={i % 2 ? '' : undefined} style={{ left: `${(diasEntre(l.hoy, v.orden) / largo) * 100}%` }}
                  aria-label={`${v.persona}, ${fechaLarga(v.orden)}: ${textoDeClase(claseVista(v, l.hoy))}`} onClick={() => abrirFicha(v)}>
                  <em>{diaDe(v.orden)} {mesDe(v.orden)}</em><Avatar nombre={v.persona} />
                </button>
              ))}
            </div>
          </div>
        )}
        <Plegado titulo="Fechas, centro, orden y grupos" resumen="Desde, hasta, centro, ordenar por persona y agrupar por empresa o por quién lo lleva" prueba="venc-mas">
          <div className="lab-venc-filtros">
            <label>Desde<input type="date" className="s-control" data-prueba="venc-desde" value={filtros.desde} onChange={(e) => poner({ desde: e.target.value })} /></label>
            <label>Hasta<input type="date" className="s-control" data-prueba="venc-hasta" value={filtros.hasta} onChange={(e) => poner({ hasta: e.target.value })} /></label>
            <label>Centro
              <select className="s-control" data-prueba="venc-centro" value={filtros.centro} onChange={(e) => poner({ centro: e.target.value })}>
                <option value="">Todos</option>
                {pares(l.filas.filter((f) => !filtros.empresa || f.company_id === filtros.empresa), (f) => f.centro_id, (f) => f.centro).map(([id, n]) => <option key={id} value={id}>{n}</option>)}
              </select>
            </label>
            <label>Ordenar por
              <select className="s-control" data-prueba="venc-orden" value={orden} onChange={(e) => setOrden(e.target.value as Orden)}>
                <option value="fecha">Fecha</option>
                <option value="persona">Persona</option>
              </select>
            </label>
            <label>Agrupar por
              <select className="s-control" data-prueba="venc-agrupar" value={agrupar} onChange={(e) => setAgrupar(e.target.value as Agrupar)}>
                <option value="fecha">Fecha</option>
                <option value="empresa">Empresa</option>
                <option value="quien">Quién lo lleva</option>
              </select>
            </label>
          </div>
        </Plegado>
        {filtrando && (
          <p className="lab-venc-nota" data-prueba="venc-filtrado">Se ven {vistos.length} de {l.filas.length}. <Boton variante="enlace" onClick={quitar}>Quitar filtros</Boton></p>
        )}
        {aviso && <p className="lab-venc-nota" role={aviso.mal ? 'alert' : 'status'} data-prueba="venc-aviso">{aviso.texto}</p>}
        {l.temporales_sin_fin > 0 && <p className="lab-venc-nota">A {trozos(l.temporales_sin_fin, 'contrato temporal le', 'contratos temporales les')} falta la fecha de fin: su final no sale aquí.</p>}
      </Caja>

      <div className="lab-venc-columnas">
        {cols.map((c) => (
          <div key={c.titulo}>
            <h2>{c.titulo} <small>{c.filas.length === 0 ? 'nada' : c.filas.length}</small></h2>
            {c.filas.map(tarjeta)}
          </div>
        ))}
      </div>

      <TodaviaNo titulo="Decidir desde aquí" que="Prorrogar, pasar a indefinido o dar de baja sin salir de la lista." cuando="el siguiente paso de vencimientos" />
      <TodaviaNo titulo="Enviar la lista por correo" que="De momento, sácala en Excel o PDF." cuando="los correos de Laboral" />
      {l.filas.some((f) => f.sin_contrastar) && <p className="lab-venc-nota" data-prueba="venc-boe">Los plazos salen de reglas que aún no se han contrastado con el BOE. Orientan, no sustituyen la norma.</p>}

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
  ))
}
