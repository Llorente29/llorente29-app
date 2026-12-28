// src/modules/conta/documentos/useEspera.ts
//
// IVA1 · Por qué espera una factura, leído y con sus arreglos hechos. Va aparte de la pantalla que lo pinta, para poder
// moverlo de sitio (la introducción de facturas se está rediseñando, Julio, 26/12).

import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { rutaAjustes, rutaFichaProveedor } from '@/config/navegacion'
import { useLeer } from '@/modules/conta/libros/contexto'
import { filasDeEspera, type ArregloEspera, type EsperaFactura, type FilaEspera, type GrupoMotivo } from '@/modules/conta/lib/esperaFactura'
import { guardarCuentaEnFicha, leerEspera, ponerEuros, responderIvaDudoso } from '@/modules/conta/services/esperaFacturaService'

export interface Espera {
  datos: EsperaFactura | null
  leyendo: boolean
  error: string | null
  filas: FilaEspera[]
  ocupado: boolean
  arreglar: (a: ArregloEspera) => void
}

export function useEspera(o: {
  /** null: no se pregunta (a mano, contabilizada, una emitida…). */
  invoiceId: string | null
  accountId: string | null
  companyId: string | null
  proveedor: { id: string; nombre: string } | null
  /** La cuenta de gasto que hay puesta, si es una sola. */
  cuenta: string | null
  quien: string | null
  /** Cambia cuando la pantalla vuelve a leer la factura. */
  vuelta: string | number
  yaDicho?: readonly GrupoMotivo[]
  /** Lo hecho (o el fallo), para decirlo donde la pantalla dice lo suyo; si ha ido bien, que vuelva a leer. */
  /** MON1 · `que`: 'euros' cambia los importes de la factura; lo que hubiera sin guardar en ellos ya no vale. */
  alHacer: (texto: string, bien: boolean, que?: ArregloEspera['que']) => void
}): Espera {
  const navegar = useNavigate()
  const [ocupado, setOcupado] = useState(false)
  const leido = useLeer(o.invoiceId ? () => leerEspera(o.invoiceId!) : null, `${o.invoiceId}:espera:${o.proveedor?.id ?? ''}:${o.vuelta}`)

  async function hacer(cual: ArregloEspera['que'], que: () => Promise<string>) {
    if (ocupado) return
    setOcupado(true)
    try { o.alHacer(await que(), true, cual) } catch (e) {
      o.alHacer(`No se ha guardado: ${e instanceof Error ? e.message.replace(/\.$/, '') : String(e)}.`, false)
    } finally { setOcupado(false) }
  }
  const arreglar = (a: ArregloEspera) => {
    const { invoiceId, accountId, companyId, proveedor } = o
    if (a.que === 'iva' && invoiceId) void hacer('iva', () => responderIvaDudoso(invoiceId, a.deduce, o.quien))
    else if (a.que === 'euros' && invoiceId) void hacer('euros', () => ponerEuros(invoiceId, a.total, o.quien))
    else if (a.que === 'cuenta' && accountId && companyId && proveedor) {
      void hacer('cuenta', () => guardarCuentaEnFicha({ accountId, companyId, proveedorId: proveedor.id, nombre: proveedor.nombre, codigo: a.codigo, quien: o.quien }))
    } else if (a.que === 'ficha' && proveedor) navegar(rutaFichaProveedor(proveedor.id))
    else if (a.que === 'ajuste') navegar(rutaAjustes('apuntar-solo'))
    else if (a.que === 'roi') navegar(rutaAjustes('impuestos'))
  }
  return {
    datos: leido.datos, leyendo: !!o.invoiceId && !leido.datos && !leido.error, error: leido.error,
    filas: leido.datos ? filasDeEspera(leido.datos, { cuenta: o.cuenta, hayProveedor: !!o.proveedor, yaDicho: o.yaDicho }) : [],
    ocupado, arreglar,
  }
}
