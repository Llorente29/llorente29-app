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
// D3 · Las columnas de la maqueta que la lista de hoy no tenía, de lo que ya se guarda (servicioLista.ts): Doc. y Asiento
// (la serie 2), la cuenta y el NIF del proveedor, la operación, los tipos de IVA («autorep.» si se autorrepercute), la
// retención con su %, el pago en parte («Parcial · 343,12»); los filtros «por fecha de» y «Operación»; las casillas de
// marcar en todos los segmentos (validar en bloque en «Por revisar»; en todos, «Exportar libro registro» de las marcadas).

import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Download, FilePlus2, MoreHorizontal, Upload } from 'lucide-react'
import type { DocumentoSerie } from '@/modules/conta/nucleo/serie/serie'
import type { FilaDocumento } from '@/modules/conta/documentos/documentos'
import type { ExtraFactura } from '@/modules/conta/services/documentosService'
import type { GrupoDeAcciones } from '@/modules/conta/marco/acciones'
import type { PestanaEstado } from '@/modules/conta/diseno/plantillas'
import { BarraTeclas, Boton, CabeceraLista, Estado, Filtro, FilaFiltros, Pastilla, Rejilla, Segmentos, type Columna, type MarcasRejilla } from '../piezas'
import {
  SEGMENTOS, contabilizadas, documentoDeLaFila, fechaDeIntroduccion, pagoDeLaFila, pendienteDePago, textoDelEstado, tonoDelEstado,
  type DetalleRecibida, type OperacionRecibida, type SegmentoRecibidas,
} from './lista'
import './recibidas.css'

const euros = (n: number | null | undefined) => (n === null || n === undefined ? null : n.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))
const fecha = (iso: string | null | undefined) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '')
const Raya = () => <span className="pl-raya">—</span>
const trimestre = (iso: string) => Math.ceil(Number(iso.slice(5, 7)) / 3)
const TONO_OPERACION: Record<OperacionRecibida, 'neutro' | 'azul'> = { Interior: 'neutro', ISP: 'azul', 'Intracom.': 'azul' }

/** D3 · Lo que la lista lee además (servicioLista.ts) para las columnas de la maqueta; mientras llega, «—». */
export interface MasDeLaLista {
  enSerie: ReadonlyMap<string, DocumentoSerie>
  detalle: ReadonlyMap<string, DetalleRecibida>
  pagados: ReadonlyMap<string, number>
  proveedores: ReadonlyMap<string, { nif: string | null; cuenta: string | null }>
}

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
  /** D3 · Lo leído para las columnas de la maqueta. */
  mas3: MasDeLaLista
  /** D3 · «Exportar libro registro»: el de las marcadas, o el de las que se ven. */
  libro: { exportar: () => void; puede: boolean; titulo: string; marcadas: number }
}

export function ListaRecibidas(p: PropsListaRecibidas) {
  const segmento: SegmentoRecibidas = (SEGMENTOS.some((s) => s.clave === p.actual) ? p.actual : 'otra') as SegmentoRecibidas
  const n = (id: string) => p.pestanas.find((x) => x.id === id)?.n
  const opciones = SEGMENTOS.map((s) => ({ clave: s.clave, texto: s.texto, n: s.clave === 'contabilizadas' ? contabilizadas(p.pestanas) : n(s.clave) }))
  // Las pestañas de hoy que la maqueta no pone en los segmentos (Por aclarar, Apuntadas solas, Pagadas, Apartadas): en «Ver
  // también», con su número. Ninguna se pierde (regla 7).
  const demas = p.pestanas.filter((x) => !SEGMENTOS.some((s) => s.clave === x.id))
  const pendiente = pendienteDePago(p.filas, p.extras, p.mas3.pagados)

  const det = (x: FilaDocumento) => (x.asiento?.id ? p.mas3.detalle.get(x.asiento.id) : undefined)
  const doc = (x: FilaDocumento) => documentoDeLaFila(x, p.mas3.enSerie)
  // En «Por revisar» ninguna tiene asiento todavía: sin Doc. ni Asiento (siempre «—»), para que quepan «Por qué la miras tú» y «¿Lista?».
  const conAsiento = !p.lista
  const retencion = Math.round(p.filas.reduce((t, x) => t + Math.round((det(x)?.retencion ?? 0) * 100), 0)) / 100
  const columnas: Columna<FilaDocumento>[] = [
    ...(conAsiento ? [{ id: 'doc', titulo: 'Doc.', mono: true, ancho: 50, celda: (x: FilaDocumento) => doc(x).doc || <Raya /> }] : []),
    {
      id: 'llego', titulo: 'F. introd.', mono: true, ancho: 82,
      celda: (x) => { const d = doc(x); return <span title={d.fecha ? 'La fecha de su asiento' : 'El día que llegó a Sumied (aún sin asiento)'}>{fecha(fechaDeIntroduccion(x, p.mas3.enSerie))}</span> },
    },
    {
      id: 'fecha', titulo: 'F. factura', mono: true, ancho: 104, ordenable: true,
      celda: (x) => {
        if (!x.fecha) return <Raya />
        const intro = fechaDeIntroduccion(x, p.mas3.enSerie)
        const otro = x.fecha.slice(0, 4) !== intro.slice(0, 4) || trimestre(x.fecha) !== trimestre(intro)
        return <>{fecha(x.fecha)}{otro && <span className="pl-lr-trim" title={`Factura del ${trimestre(x.fecha)}T ${x.fecha.slice(0, 4)}, registrada en el ${trimestre(intro)}T ${intro.slice(0, 4)}`}>{trimestre(x.fecha)}T</span>}</>
      },
    },
    { id: 'numero', titulo: 'Nº factura', mono: true, ordenable: true, maximo: 124, celda: (x) => <span title={x.numero ?? undefined}>{x.numero ?? <Raya />}</span> },
    {
      id: 'proveedor', titulo: 'Proveedor', ordenable: true, maximo: 230,
      celda: (x) => {
        const pr = x.proveedor.id ? p.mas3.proveedores.get(x.proveedor.id) : undefined
        const sub = [pr?.cuenta, pr?.nif ?? det(x)?.nif].filter(Boolean).join(' · ')
        const debajo = p.debajoDelProveedor(x)
        return <><b className="pl-lr-nombre" title={p.nombre(x)}>{p.nombre(x)}</b>{sub ? <span className="pl-sub pl-lr-cuenta" title={sub}>{sub}</span> : <span className="pl-lr-debajo">{debajo}</span>}</>
      },
    },
    ...(p.local ? [{ id: 'local', titulo: p.local.nombre, maximo: 110, celda: (x: FilaDocumento) => p.local!.de(x) ?? 'Común' }] : []),
    {
      id: 'op', titulo: 'Operación', ancho: 86,
      celda: (x) => { const o = det(x)?.operacion; return o ? <Pastilla tono={TONO_OPERACION[o]}>{o}</Pastilla> : <span className="pl-raya" title={x.asiento ? 'Su asiento aún no está en el libro de recibidas' : 'Aún sin contabilizar: la operación sale con su asiento'}>—</span> },
    },
    { id: 'base', titulo: 'Base', numero: true, ancho: 82, celda: (x) => euros(p.extras.get(x.id)?.base) ?? <Raya />, total: euros(p.totales.base) },
    {
      id: 'iva', titulo: 'IVA', numero: true, ancho: 92,
      celda: (x) => {
        const t = det(x)
        return <>{euros(p.extras.get(x.id)?.iva) ?? <Raya />}{t && (t.tipos.length > 0 || t.autorep) && (
          <span className="pl-lr-tipos">{t.autorep && <i title="La cuota la autorrepercutes tú (soportado y repercutido): el total no cambia">autorep.</i>}{t.tipos.map((n) => <i key={n}>{n.toLocaleString('es-ES')}%</i>)}</span>
        )}</>
      },
      total: euros(p.totales.iva),
    },
    {
      id: 'ret', titulo: 'Retención', numero: true, ancho: 76,
      celda: (x) => { const t = det(x); return t?.retencion ? <>{euros(t.retencion)}{t.retencionTipo ? <span className="pl-sub">{t.retencionTipo.toLocaleString('es-ES')}%</span> : null}</> : <Raya /> },
      total: euros(retencion),
    },
    { id: 'total', titulo: 'Total', numero: true, ancho: 88, ordenable: true, celda: (x) => (x.total === null ? <Raya /> : <b>{euros(x.total)}</b>), total: euros(p.totales.total) },
    { id: 'pago', titulo: 'Pago', numero: true, ancho: 116, celda: (x) => <Pago fila={x} extra={p.extras.get(x.id)} pagado={p.mas3.pagados.get(x.id)} /> },
    ...(p.porqueSola ? [{ id: 'porque', titulo: 'Por qué se apuntó sola', maximo: 240, celda: (x: FilaDocumento) => p.porqueSola!(x) }] : []),
    ...(p.motivo ? [{ id: 'motivo', titulo: 'Por qué la miras tú', maximo: 220, celda: (x: FilaDocumento) => p.motivo!(x) }] : []),
    p.lista
      ? { id: 'lista', titulo: '¿Lista para validar?', maximo: 200, celda: (x) => p.lista!(x) }
      : { id: 'estado', titulo: 'Estado', ancho: 124, celda: (x) => { const e = p.estado(x); return <Estado tono={tonoDelEstado(x, e.tono)}>{textoDelEstado(x, e, !!p.extras.get(x.id)?.sola)}</Estado> } },
    ...(conAsiento ? [{ id: 'asiento', titulo: 'Asiento', numero: true, ancho: 58, celda: (x: FilaDocumento) => doc(x).asiento || <Raya /> }] : []),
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
          <Boton icono={<Download />} onClick={p.libro.exportar} disabled={!p.libro.puede} title={p.libro.titulo} data-prueba="exportar-libro">
            Exportar libro registro{p.libro.marcadas > 0 ? ` (${p.libro.marcadas})` : ''}
          </Boton>
          <Boton icono={<Upload />} onClick={p.acciones.subir} disabled={p.acciones.subiendo}>Subir factura</Boton>
          <Mas grupos={[...p.acciones.mas, ...(p.acciones.puedeExportar ? [{ titulo: 'La lista', acciones: [{ id: 'csv', etiqueta: 'Exportar la lista (CSV)', dato: 'Lo que se ve, con sus filtros', alPulsar: p.acciones.exportar, grupo: '' }] }] : [])]} />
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

/** El pago de la fila: «Pagada» con la barra llena; «Parcial ·» y lo que falta con la barra a medias; o «Pend.» y lo que falta. */
function Pago({ fila, extra, pagado }: { fila: FilaDocumento; extra: ExtraFactura | undefined; pagado: number | undefined }) {
  const q = pagoDeLaFila(fila, extra, pagado)
  if (!q) return <Raya />
  const parte = q.pagada ? 1 : q.pagado && fila.total ? Math.min(1, q.pagado / Math.abs(fila.total)) : 0
  const titulo = q.pagada ? `Pagada el ${fecha(q.cuando)}` : q.pagado ? `Pagados ${euros(q.pagado)} de ${euros(fila.total)}: quedan ${euros(q.pendiente)}` : 'Sin pagar'
  return (
    <span className="pl-lr-pago" data-pago={q.pagada ? 'si' : q.pagado ? 'parte' : 'no'} title={titulo}>
      {q.pagada ? <span className="pl-lr-pagada">Pagada</span> : <span><em>{q.pagado ? 'Parcial ·' : 'Pend.'}</em> {euros(q.pendiente)}</span>}
      <i aria-hidden="true"><i style={{ width: `${Math.round(parte * 100)}%` }} /></i>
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
