// src/modules/conta/inicio/modulos/facturacion/InicioFacturacion.tsx
//
// D5 · El Inicio de Facturación con el aspecto nuevo: el MISMO marco que los demás (MarcoInicio). De serie, completo y útil
// (regla de Julio, 06/12): lo emitido del mes, lo cobrado y lo que queda por cobrar, y lo pendiente de facturar. Cada
// línea con su botón a la ventana donde se resuelve; cada cifra, la de su pantalla.

import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { rutaCobros, rutaFacturasVenta, rutaLiquidacionesVentas, rutaNuevaFacturaVenta } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useLeer } from '@/modules/conta/libros/contexto'
import { diaMesCorto, eurosExactos, hoyEnMadrid } from '@/modules/conta/lib/formato'
import type { Contexto } from '@/modules/conta/esqueleto/productos'
import { Boton } from '@/modules/conta/piel/piezas'
import { Fallo, Leyendo, Lineas, MarcoInicio, Tarjeta, type Linea } from '../../marco/MarcoInicio'
import { paraElContexto, veces } from '../../marco/configInicio'
import { leerCobrosDelMes, leerEmitidas } from './datos'
import { CATALOGO_FACTURACION, cobrosDelInicio, emitidoDelMes, pendienteDeFacturar, type IdTarjetaFacturacion } from './vista'

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

export default function InicioFacturacion({ ctx }: { ctx: Contexto | null }) {
  const { accountId } = useCuentaConta()
  const { activa } = useEmpresas()
  const navegar = useNavigate()
  const hoy = hoyEnMadrid()
  const mes = MESES[Number(hoy.slice(5, 7)) - 1]
  const catalogo = paraElContexto(CATALOGO_FACTURACION, ctx)
  const companyId = activa?.id ?? null
  const f = useLeer(accountId && companyId ? () => leerEmitidas(accountId, companyId, hoy) : null, `${accountId}:${companyId}:${hoy}:d5-emitidas`)
  const c = useLeer(companyId ? () => leerCobrosDelMes(companyId, hoy) : null, `${companyId}:${hoy}:d5-cobros`)

  if (!accountId || !companyId) return <div className="ip"><p className="ip-nada">Elige una empresa para ver su Inicio.</p></div>

  const conFacturas = (pinta: (d: NonNullable<typeof f.datos>) => ReactNode) => (f.error ? <Fallo texto={f.error} reintentar={f.recargar} /> : !f.datos ? <Leyendo /> : pinta(f.datos))
  const contenido = (id: IdTarjetaFacturacion): ReactNode => {
    switch (id) {
      case 'emitido': return (
        <Tarjeta titulo="Emitido del mes" nota={`en ${mes}`}
          pie={<><span className="ip-gris">Sin borradores ni anuladas</span><button type="button" className="ip-enlace" onClick={() => navegar(rutaFacturasVenta())}>Facturas emitidas</button></>}>
          {conFacturas((d) => {
            const e = emitidoDelMes(d.facturas, hoy)
            return (<>
              <p className="ip-grande" data-prueba="d5-emitido"><b className="ip-mono">{eurosExactos(e.total)}</b><small>{veces(e.n, 'factura', 'facturas')} con fecha de {mes}</small></p>
              <div className="ip-iva">
                <p><span>Hechas en Sumied</span><b className="ip-mono">{eurosExactos(e.deSumied.total)}</b></p>
                <p><span>Del libro de expedidas (TPV, traídas)</span><b className="ip-mono">{eurosExactos(e.delLibro.total)}</b></p>
              </div>
              {d.alTope.length > 0 && <p className="ip-nada">El mes llega al tope de lectura: puede haber más.</p>}
            </>)
          })}
        </Tarjeta>
      )
      case 'cobros': {
        if (c.error) return <Tarjeta titulo="Cobrado y por cobrar"><Fallo texto={c.error} reintentar={c.recargar} /></Tarjeta>
        if (!c.datos) return <Tarjeta titulo="Cobrado y por cobrar"><Leyendo /></Tarjeta>
        const x = cobrosDelInicio(c.datos.filas, c.datos.cobradoMes, c.datos.cobradasMes, hoy)
        const lineas: Linea[] = [
          { id: 'cobrado', n: x.cobradoMes.n, titulo: `Cobrado en ${mes}: ${eurosExactos(x.cobradoMes.importe)}`, apoyo: veces(x.cobradoMes.n, 'factura cobrada', 'facturas cobradas'), boton: 'Ver', ir: () => navegar(rutaCobros('cobrados')) },
          { id: 'porCobrar', n: x.porCobrar.n, titulo: `Por cobrar: ${eurosExactos(x.porCobrar.importe)}`, apoyo: veces(x.porCobrar.n, 'factura', 'facturas'), boton: 'Cobrar', ir: () => navegar(rutaCobros('por_cobrar')) },
          { id: 'vencido', n: x.vencido.n, titulo: `Vencido: ${eurosExactos(x.vencido.importe)}`, apoyo: x.vencido.n ? `La más antigua, ${veces(x.vencido.dias ?? 0, 'día', 'días')}` : 'Nada vencido',
            boton: 'Reclamar', ir: () => navegar(rutaCobros('vencidas')), tono: x.vencido.n ? 'rojo' : undefined },
          { id: 'proxima', n: x.proxima.n, titulo: `Próxima remesa: ${eurosExactos(x.proxima.importe)}`, apoyo: x.proxima.n ? `${veces(x.proxima.n, 'recibo', 'recibos')} · cargo el ${diaMesCorto(x.proxima.cargo)}` : 'Ningún recibo',
            boton: 'Ver', ir: () => navegar(rutaCobros('proxima')) },
        ]
        return <Tarjeta titulo="Cobrado y por cobrar" nota="lo de Cobros"><Lineas lineas={lineas} etiqueta="Cobrado y por cobrar" /></Tarjeta>
      }
      case 'pendiente': return (
        <Tarjeta titulo="Pendiente de facturar">
          {conFacturas((d) => {
            const p = pendienteDeFacturar(d.facturas, d.cobros, hoy)
            const lineas: Linea[] = []
            if (p.borradores.n) lineas.push({ id: 'borradores', n: p.borradores.n, titulo: `${veces(p.borradores.n, 'borrador', 'borradores')} sin emitir`, apoyo: `${eurosExactos(p.borradores.total)} por facturar`, boton: 'Emitirlos', ir: () => navegar(`${rutaFacturasVenta()}?ver=borradores`), tono: 'ambar' })
            if (p.faltaLiquidacion.n) lineas.push({ id: 'liquidacion', n: p.faltaLiquidacion.n, titulo: `${veces(p.faltaLiquidacion.n, 'de plataforma', 'de plataforma')} sin su liquidación`, apoyo: `${eurosExactos(p.faltaLiquidacion.total)} · pasadas de plazo`, boton: 'Liquidaciones', ir: () => navegar(rutaLiquidacionesVentas()), tono: 'rojo' })
            if (p.esperando) lineas.push({ id: 'esperando', n: p.esperando, titulo: `${veces(p.esperando, 'factura espera', 'facturas esperan')} su liquidación`, apoyo: 'De plataforma, aún en plazo', boton: 'Liquidaciones', ir: () => navegar(rutaLiquidacionesVentas()) })
            return lineas.length ? <Lineas lineas={lineas} etiqueta="Pendiente de facturar" /> : <p className="ip-al-dia">Nada pendiente de facturar.</p>
          })}
        </Tarjeta>
      )
    }
  }

  return (
    <MarcoInicio clave="facturacion" modulo="Facturación" catalogo={catalogo} contenido={contenido}
      frase={f.datos ? `${veces(emitidoDelMes(f.datos.facturas, hoy).n, 'factura emitida', 'facturas emitidas')} en ${mes}` : null}
      acciones={<Boton tipo="primario" onClick={() => navegar(rutaNuevaFacturaVenta())}>Nueva factura</Boton>} />
  )
}
