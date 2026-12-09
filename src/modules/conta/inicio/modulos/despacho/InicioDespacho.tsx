// src/modules/conta/inicio/modulos/despacho/InicioDespacho.tsx
//
// D5 · El Inicio de Despacho con el aspecto nuevo: el MISMO marco que el de Contabilidad (MarcoInicio: Personalizar,
// Restablecer, tamaños, «No he podido leerlo»), con sus tarjetas. De serie, completo y útil (regla de Julio, 06/12).
// Cada línea lleva su botón a la ventana donde se resuelve. Cada cifra dice de dónde sale y es la de su pantalla: nada
// inventado; lo que no se puede saber (p. ej. «Te deben» sin cruzar con el banco) no sale, y se dice por qué.

import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { rutaClientesCuotas, rutaFacturarMes, rutaFacturasCuotas, rutaImpuestos, rutaInicioGestoria } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useLeer } from '@/modules/conta/libros/contexto'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { cumple, type Contexto } from '@/modules/conta/esqueleto/productos'
import { nombreTrimestre } from '@/modules/conta/impuestos/despacho/despacho'
import { Boton } from '@/modules/conta/piel/piezas'
import { Fallo, Leyendo, Lineas, MarcoInicio, Tarjeta, type Linea } from '../../marco/MarcoInicio'
import { paraElContexto, veces } from '../../marco/configInicio'
import { leerAsesoria, leerGestoria } from './datos'
import { CATALOGO_DESPACHO, impuestosDeAsesoria, importe, revisarDeAsesoria, type IdTarjetaDespacho, type VistaGestoria } from './vista'

const ESTADO_PASO = { hecho: { e: 'cerrado', texto: 'Hecho' }, falta: { e: 'revisar', texto: 'Falta' }, luego: { e: 'futuro', texto: 'Todavía no' } } as const

export default function InicioDespacho({ ctx }: { ctx: Contexto | null }) {
  const { accountId } = useCuentaConta()
  const { activa, empresas } = useEmpresas()
  const navegar = useNavigate()
  const hoy = hoyEnMadrid()
  const gestoria = !!ctx && cumple('gestoria', ctx)
  const asesoria = !!ctx && cumple('asesoria', ctx)
  const catalogo = paraElContexto(CATALOGO_DESPACHO, ctx)
  const empresa = activa ? { id: activa.id, nombre: activa.nombre } : null
  const lista = empresas.map((e) => ({ id: e.id, nombre: e.nombre }))
  // Una sola lectura para las tarjetas de la gestoría (el mes, los cobros, te deben y lo de revisar).
  const g = useLeer(accountId && empresa && gestoria ? () => leerGestoria(accountId, lista, empresa, hoy) : null, `${accountId}:${empresa?.id}:${hoy}:d5-gestoria`)
  const a = useLeer(accountId && asesoria ? () => leerAsesoria(accountId, hoy) : null, `${accountId}:${hoy}:d5-asesoria`)

  if (!accountId || !empresa) return <div className="ip"><p className="ip-nada">Elige una empresa para ver su Inicio.</p></div>

  const conGestoria = (pinta: (v: VistaGestoria) => ReactNode) => (g.error ? <Fallo texto={g.error} reintentar={g.recargar} /> : !g.datos ? <Leyendo /> : pinta(g.datos))
  const contenido = (id: IdTarjetaDespacho): ReactNode => {
    switch (id) {
      case 'mes': return (
        <Tarjeta titulo={g.datos ? `El mes de tus clientes · ${g.datos.mes.titulo}` : 'El mes de tus clientes'} nota={g.datos ? `${g.datos.mes.pct} % hecho` : undefined}
          accion={<button type="button" className="ip-enlace" onClick={() => navegar(rutaInicioGestoria())}>Ver el mes de un vistazo</button>}>
          {conGestoria((v) => (<>
            <ol className="ip-meses ip-pasos" aria-label="Los pasos del mes">
              {v.mes.pasos.map((p) => (
                <li key={p.nombre} data-e={ESTADO_PASO[p.estado].e} title={`${p.nombre}: ${ESTADO_PASO[p.estado].texto.toLowerCase()}`}>
                  <span><i /><b>{p.nombre}</b><small>{ESTADO_PASO[p.estado].texto}</small></span>
                </li>
              ))}
            </ol>
          </>))}
        </Tarjeta>
      )
      case 'cobros': return (
        <Tarjeta titulo="Cobros del mes" nota={g.datos?.cobrado ? 'GoCardless, banco y tarjeta' : undefined}
          pie={<><span className="ip-gris">El mismo «Cobrado» de «Facturas del mes»</span><button type="button" className="ip-enlace" onClick={() => navegar(rutaFacturasCuotas(empresa.id, hoy.slice(0, 7)))}>Facturas del mes</button></>}>
          {conGestoria((v) => (<>
            {v.cobrado ? (
              <div className="ip-iva" data-prueba="d5-cobrado">
                {v.cobrado.filas.map((f) => <p key={f.id}><span title={f.detalle}>{f.texto}</span><b className="ip-mono">{importe(f.importeCent)}</b></p>)}
                <p className="ip-iva-total" data-tono="compensar"><span>Cobrado en el mes</span><b className="ip-mono">{importe(v.cobrado.totalCent)}</b></p>
              </div>
            ) : <p className="ip-nada">{v.faltan.find((f) => f.startsWith('Cobrado')) ?? 'Lo cobrado no se ha podido leer.'}</p>}
            {v.porFacturar && v.porFacturar.n > 0 && (
              <Lineas lineas={[{ id: 'porFacturar', n: v.porFacturar.n, titulo: `${veces(v.porFacturar.n, 'factura', 'facturas')} por mandar a Cegid`, apoyo: `${importe(v.porFacturar.totalCent)} cobrados y sin facturar`,
                boton: 'Facturar el mes', ir: () => navegar(rutaFacturarMes(empresa.id, hoy.slice(0, 7))) }]} etiqueta="Por facturar" />
            )}
            {v.porFacturar && v.porFacturar.n === 0 && <p className="ip-al-dia">Todo lo cobrado, facturado.</p>}
          </>))}
        </Tarjeta>
      )
      case 'teDeben': return (
        <Tarjeta titulo="Te deben" nota={g.datos?.teDeben ? `de ${g.datos.teDeben.mesTexto}` : undefined}
          pie={<><span className="ip-gris">Lo que GoCardless no cobró y el banco tampoco</span><button type="button" className="ip-enlace" onClick={() => navegar(rutaClientesCuotas())}>Clientes y cuotas</button></>}>
          {conGestoria((v) => <TeDeben v={v} ir={() => navegar(rutaClientesCuotas())} />)}
        </Tarjeta>
      )
      case 'revisar': {
        const lineas: Linea[] = []
        if (gestoria && g.datos) {
          for (const t of g.datos.tareas) {
            lineas.push({ id: t.id, n: t.n, titulo: t.titulo, apoyo: t.texto, boton: t.boton, tono: t.tono === 'mal' ? 'rojo' : t.tono === 'aviso' ? 'ambar' : undefined,
              ir: () => navegar(t.id === 'sin-cliente' ? `${rutaClientesCuotas()}?ver=sin-cliente` : rutaClientesCuotas()) })
          }
          for (const x of g.datos.asuntos) {
            lineas.push({ id: x.id, n: x.n, titulo: x.titulo, apoyo: `${x.texto} · ${x.importe}`, boton: 'Facturas del mes', ir: () => navegar(rutaFacturasCuotas(empresa.id, hoy.slice(0, 7))) })
          }
        }
        if (asesoria && a.datos) {
          for (const l of revisarDeAsesoria(a.datos.resumen)) lineas.push({ ...l, boton: 'Clientes del despacho', ir: () => navegar(rutaImpuestos('clientes')) })
        }
        const error = (gestoria ? g.error : null) ?? (asesoria ? a.error : null)
        const leyendo = (gestoria && !g.datos && !g.error) || (asesoria && !a.datos && !a.error)
        return (
          <Tarjeta titulo="Clientes por revisar" nota={leyendo ? '…' : veces(lineas.length, 'cosa', 'cosas')}>
            {error ? <Fallo texto={error} reintentar={() => { g.recargar(); a.recargar() }} />
              : leyendo ? <Leyendo />
                : lineas.length === 0 ? <p className="ip-al-dia">Nada por revisar en tus clientes.</p>
                  : <Lineas lineas={lineas} etiqueta="Clientes por revisar" />}
          </Tarjeta>
        )
      }
      case 'impuestos': return (
        <Tarjeta titulo="Impuestos de tus clientes" nota={a.datos ? nombreTrimestre(a.datos.ejercicio, a.datos.periodo) : undefined}
          pie={<><span className="ip-gris">Los modelos de cada cliente en el trimestre</span><button type="button" className="ip-enlace" onClick={() => navegar(rutaImpuestos('clientes'))}>Clientes del despacho</button></>}>
          {a.error ? <Fallo texto={a.error} reintentar={a.recargar} />
            : !a.datos ? <Leyendo />
              : <Lineas lineas={impuestosDeAsesoria(a.datos.resumen).map((l) => ({ ...l, boton: 'Ver', ir: () => navegar(rutaImpuestos('clientes')) }))} etiqueta="Impuestos de tus clientes" />}
        </Tarjeta>
      )
    }
  }

  return (
    <MarcoInicio clave="despacho" modulo="Despacho" catalogo={catalogo} contenido={contenido}
      frase={g.datos ? `${g.datos.mes.titulo}: ${g.datos.mes.frase.charAt(0).toLowerCase()}${g.datos.mes.frase.slice(1)}` : null}
      acciones={gestoria ? <Boton tipo="primario" onClick={() => navegar(rutaFacturarMes(empresa.id, hoy.slice(0, 7)))}>Facturar el mes</Boton> : undefined} />
  )
}

/** «Te deben» del mes (cruzado con el banco) y, aparte y sin sumarlos, los recibos de más de 90 días. */
function TeDeben({ v, ir }: { v: VistaGestoria; ir: () => void }) {
  if (!v.teDeben) return <p className="ip-nada" data-prueba="d5-te-deben-falta">{v.faltan.find((f) => f.startsWith('Te deben')) ?? 'No sale hasta poder cruzarlo con el banco.'}</p>
  const t = v.teDeben
  return (
    <>
      <p className="ip-grande" data-prueba="d5-te-deben"><b className="ip-mono">{importe(t.totalCent)}</b>
        <small>{t.recibos ? `${veces(t.recibos, 'recibo', 'recibos')} de ${veces(t.clientes, 'cliente', 'clientes')} de ${t.mesTexto}` : `Nada sin cobrar de ${t.mesTexto}`}</small></p>
      {t.filas.length > 0 && (
        <div className="ip-iva">
          {[...t.filas].sort((x, y) => y.importeCent - x.importeCent).slice(0, 4).map((f) => <p key={f.id}><span title={f.detalle}>{f.texto}</span><b className="ip-mono">{importe(f.importeCent)}</b></p>)}
          {t.filas.length > 4 && <p><span>Y {veces(t.filas.length - 4, 'recibo más', 'recibos más')}</span><b /></p>}
        </div>
      )}
      {v.viejos && (
        <Lineas lineas={[{ id: 'viejos', n: v.viejos.clientes, titulo: `Más de 90 días sin cobrar: ${importe(v.viejos.totalCent)}`, apoyo: `${veces(v.viejos.clientes, 'cliente', 'clientes')} · de todos los meses, aparte`,
          boton: 'Reclamar', ir, tono: 'rojo' }]} etiqueta="De meses anteriores" />
      )}
    </>
  )
}
