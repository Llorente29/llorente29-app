// src/modules/conta/piel/recibidas/ListaRecibidas.tsx
//
// D2 · La lista de las facturas recibidas con la piel nueva (las listas de la v0 y la maqueta aprobada del marco, 06/12):
// el título con lo que hay, los segmentos con su número, los filtros en pastilla, la rejilla con la cabecera fija, los
// números en Geist Mono a la derecha y los totales abajo, y la línea de las teclas.
//
// Es la MISMA pantalla que DocumentosPage (la de hoy): los mismos datos (conta_documentos_recibidos y los extras de
// supplier_invoice), los mismos filtros en la dirección, el mismo orden, la misma fila al volver, validar en bloque en
// «Por revisar», «Deshacer» en «Apuntadas solas». Solo cambia el aspecto. La pinta DocumentosPage cuando la persona
// lleva el aspecto nuevo y está en una ventana del núcleo; si no, la de hoy, sin un cambio.
//
// Lo que la maqueta enseña y el servicio de esta lista no da, fuera (no se inventa): el documento de la serie («Doc.»),
// el NIF, el tipo de operación, los tipos de IVA, la retención, lo pagado en parte y el número del asiento.

import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Download, FilePlus2, MoreHorizontal, Upload } from 'lucide-react'
import type { FilaDocumento } from '@/modules/conta/documentos/documentos'
import type { ExtraFactura } from '@/modules/conta/services/documentosService'
import type { GrupoDeAcciones } from '@/modules/conta/marco/acciones'
import type { PestanaEstado } from '@/modules/conta/diseno/plantillas'
import { BarraTeclas, Boton, CabeceraLista, Estado, Filtro, FilaFiltros, Rejilla, Segmentos, type Columna, type MarcasRejilla } from '../piezas'
import { SEGMENTOS, contabilizadas, pagoDeLaFila, pendienteDePago, textoDelEstado, tonoDelEstado, type SegmentoRecibidas } from './lista'
import './recibidas.css'

const euros = (n: number | null | undefined) => (n === null || n === undefined ? null : n.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))
const fecha = (iso: string | null | undefined) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '')
const Raya = () => <span className="pl-raya">—</span>

export interface PropsListaRecibidas {
  /** «Serie 2 Facturas recibidas · 3 por revisar», debajo del título. */
  debajo: ReactNode
  /** Los avisos de hoy (subidas, fallos, «Te faltan…»): entre la cabecera y los segmentos, tal cual. */
  avisos: ReactNode
  /** Lo que va justo encima de la rejilla (validar en bloque: «Marcar las que están listas», el resultado, la barra). */
  encima?: ReactNode
  filas: readonly FilaDocumento[]
  extras: ReadonlyMap<string, ExtraFactura>
  cargando: boolean
  nombre: (x: FilaDocumento) => string
  /** Debajo del proveedor: la cuenta propuesta o el porqué del correo (lo de la lista de hoy). */
  debajoDelProveedor: (x: FilaDocumento) => ReactNode
  estado: (x: FilaDocumento) => { texto: string; tono: 'duda' | 'seguro' | 'neutro' | 'falta' }
  /** Las pestañas de hoy con su número (pestanasConNumero), y la elegida. */
  pestanas: readonly PestanaEstado[]
  actual: string
  elegirPestana: (id: string) => void
  /** Columnas de una pestaña: «Por qué la miras tú» y «¿Lista para validar?» (Por revisar), «Por qué se apuntó sola» (Apuntadas solas). */
  motivo?: (x: FilaDocumento) => ReactNode
  lista?: (x: FilaDocumento) => ReactNode
  porqueSola?: (x: FilaDocumento) => ReactNode
  marcas?: MarcasRejilla
  /** El local (si la empresa lo lleva). */
  local: { nombre: string; de: (x: FilaDocumento) => string | null } | null
  filtros: ReactNode
  orden: { columna: string; sentido: 'asc' | 'desc' }
  alOrdenar: (columna: string) => void
  fila: string | null
  alElegir: (x: FilaDocumento) => void
  alAbrir: (x: FilaDocumento) => void
  vacio: ReactNode
  totales: { n: number; base: number; iva: number; total: number; sinImporte: number }
  acciones: { exportar: () => void; puedeExportar: boolean; subir: () => void; subiendo: boolean; nueva: string; mas: GrupoDeAcciones[] }
}

export function ListaRecibidas(p: PropsListaRecibidas) {
  const segmento: SegmentoRecibidas = (SEGMENTOS.some((s) => s.clave === p.actual) ? p.actual : 'otra') as SegmentoRecibidas
  const n = (id: string) => p.pestanas.find((x) => x.id === id)?.n
  const opciones = SEGMENTOS.map((s) => ({ clave: s.clave, texto: s.texto, n: s.clave === 'contabilizadas' ? contabilizadas(p.pestanas) : n(s.clave) }))
  // Las pestañas de hoy que la maqueta no pone en los segmentos (Por aclarar, Apuntadas solas, Pagadas, Apartadas): en «Ver
  // también», con su número. Ninguna se pierde (regla 7).
  const demas = p.pestanas.filter((x) => !SEGMENTOS.some((s) => s.clave === x.id))
  const pendiente = pendienteDePago(p.filas, p.extras)

  const columnas: Columna<FilaDocumento>[] = [
    { id: 'llego', titulo: 'F. introd.', mono: true, ancho: 82, celda: (x) => fecha(x.llego.slice(0, 10)) },
    { id: 'fecha', titulo: 'F. factura', mono: true, ancho: 82, ordenable: true, celda: (x) => (x.fecha ? fecha(x.fecha) : <Raya />) },
    { id: 'numero', titulo: 'Nº factura', mono: true, ordenable: true, ancho: 128, maximo: 120, celda: (x) => <span title={x.numero ?? undefined}>{x.numero ?? <Raya />}</span> },
    {
      id: 'proveedor', titulo: 'Proveedor', ordenable: true, maximo: 300,
      celda: (x) => <><b className="pl-lr-nombre" title={p.nombre(x)}>{p.nombre(x)}</b><span className="pl-lr-debajo">{p.debajoDelProveedor(x)}</span></>,
    },
    ...(p.local ? [{ id: 'local', titulo: p.local.nombre, maximo: 120, celda: (x: FilaDocumento) => p.local!.de(x) ?? 'Común' }] : []),
    { id: 'base', titulo: 'Base', numero: true, ancho: 92, celda: (x) => euros(p.extras.get(x.id)?.base) ?? <Raya />, total: euros(p.totales.base) },
    { id: 'iva', titulo: 'IVA', numero: true, ancho: 84, celda: (x) => euros(p.extras.get(x.id)?.iva) ?? <Raya />, total: euros(p.totales.iva) },
    { id: 'total', titulo: 'Total', numero: true, ancho: 96, ordenable: true, celda: (x) => (x.total === null ? <Raya /> : <b>{euros(x.total)}</b>), total: euros(p.totales.total) },
    { id: 'pago', titulo: 'Pago', numero: true, ancho: 104, celda: (x) => <Pago fila={x} extra={p.extras.get(x.id)} /> },
    ...(p.porqueSola ? [{ id: 'porque', titulo: 'Por qué se apuntó sola', maximo: 280, celda: (x: FilaDocumento) => p.porqueSola!(x) }] : []),
    ...(p.motivo ? [{ id: 'motivo', titulo: 'Por qué la miras tú', maximo: 260, celda: (x: FilaDocumento) => p.motivo!(x) }] : []),
    p.lista
      ? { id: 'lista', titulo: '¿Lista para validar?', maximo: 220, celda: (x) => p.lista!(x) }
      : { id: 'estado', titulo: 'Estado', ancho: 132, celda: (x) => { const e = p.estado(x); return <Estado tono={tonoDelEstado(x, e.tono)}>{textoDelEstado(x, e, !!p.extras.get(x.id)?.sola)}</Estado> } },
  ]
  const pie = (
    <>
      {p.totales.n.toLocaleString('es-ES')} {p.totales.n === 1 ? 'factura' : 'facturas'}
      {p.totales.sinImporte > 0 && ` (${p.totales.sinImporte} sin importe todavía)`}
      {pendiente > 0 && <> · pendiente de pago <span className="pl-lr-cifra">{euros(pendiente)} €</span></>}
    </>
  )
  return (
    <div className="pl-lr" data-prueba="lista-recibidas-piel">
      <CabeceraLista titulo="Facturas recibidas" debajo={p.debajo} acciones={
        <>
          <Boton icono={<Download />} onClick={p.acciones.exportar} disabled={!p.acciones.puedeExportar}>Exportar</Boton>
          <Boton icono={<Upload />} onClick={p.acciones.subir} disabled={p.acciones.subiendo}>Subir factura</Boton>
          <Mas grupos={p.acciones.mas} />
          <Link className="pl-boton" data-tipo="primario" to={p.acciones.nueva}><FilePlus2 />Nueva factura</Link>
        </>
      } />
      {p.avisos}
      <FilaFiltros>
        <Segmentos etiqueta="Estado de las facturas" elegido={segmento} elegir={(k) => p.elegirPestana(k)}
          opciones={p.cargando ? opciones.map((o) => ({ ...o, n: undefined })) : opciones} />
        {demas.length > 0 && (
          <Filtro nombre="Ver también">
            <select aria-label="Ver también" value={segmento === 'otra' ? p.actual : ''} onChange={(e) => p.elegirPestana(e.target.value || 'todas')}>
              <option value="">—</option>
              {demas.map((x) => <option key={x.id} value={x.id}>{x.etiqueta} ({x.n})</option>)}
            </select>
          </Filtro>
        )}
        {p.filtros}
      </FilaFiltros>
      {p.encima}
      {p.cargando
        ? <div className="pl-rejilla-caja" aria-busy="true" aria-label="Cargando las facturas"><p className="pl-rejilla-vacia">Leyendo las facturas…</p></div>
        : (
          <Rejilla etiqueta="Facturas recibidas" columnas={columnas} filas={[...p.filas]} clave={(x) => x.id} elegida={p.fila}
            alElegir={p.alElegir} alAbrir={p.alAbrir} marcas={p.marcas} orden={p.orden} alOrdenar={p.alOrdenar} vacia={p.vacio} pie={pie} />
        )}
      <BarraTeclas teclas={[['Intro', 'abre la factura'], ['Doble clic', 'abre la factura'], ...(p.marcas ? [['Espacio', 'marca'] as [string, string]] : [])]}
        derecha={`Serie 2 Facturas recibidas · ${p.totales.n.toLocaleString('es-ES')} ${p.totales.n === 1 ? 'factura' : 'facturas'}`} />
    </div>
  )
}

/** El pago de la fila: «Pagada» con la barra llena, o «Pend.» y lo que falta con la barra vacía. Sin importe, nada. */
function Pago({ fila, extra }: { fila: FilaDocumento; extra: ExtraFactura | undefined }) {
  const q = pagoDeLaFila(fila, extra)
  if (!q) return <Raya />
  return (
    <span className="pl-lr-pago" data-pago={q.pagada ? 'si' : 'no'} title={q.pagada ? `Pagada el ${fecha(q.cuando)}` : 'Sin pagar'}>
      {q.pagada ? <span className="pl-lr-pagada">Pagada</span> : <span><em>Pend.</em> {euros(q.pendiente)}</span>}
      <i aria-hidden="true"><i style={{ width: q.pagada ? '100%' : '0%' }} /></i>
    </span>
  )
}

/** «Más»: las demás formas de traerlas (escribir una a mano, pedir las que faltan, recepciones), las de la lista de hoy. */
function Mas({ grupos }: { grupos: GrupoDeAcciones[] }) {
  const [abierto, setAbierto] = useState(false)
  const acciones = grupos.flatMap((g) => g.acciones)
  if (!acciones.length) return null
  return (
    <span className="pl-lr-mas">
      <Boton icono={<MoreHorizontal />} aria-expanded={abierto} onClick={() => setAbierto((x) => !x)}>Más</Boton>
      {abierto && (
        <ul role="menu" onMouseLeave={() => setAbierto(false)}>
          {acciones.map((a) => (
            <li key={a.id} role="none">
              {a.a
                ? <Link role="menuitem" to={a.a} onClick={() => setAbierto(false)}>{a.etiqueta}{a.dato && <small>{a.dato}</small>}</Link>
                : <button type="button" role="menuitem" onClick={() => { setAbierto(false); a.alPulsar?.() }}>{a.etiqueta}{a.dato && <small>{a.dato}</small>}</button>}
            </li>
          ))}
        </ul>
      )}
    </span>
  )
}
