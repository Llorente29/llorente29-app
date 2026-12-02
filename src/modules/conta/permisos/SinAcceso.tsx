// src/modules/conta/permisos/SinAcceso.tsx
//
// P01f · La página que ve quien tiene «Facturación y cobros» si entra por una
// dirección que no es de su zona (Julio, 01/12): limpia, una frase y un camino
// de vuelta. Dentro de Sumied va dentro del marco (con su menú, que solo tiene
// lo suyo); fuera (una dirección de Folvy), sola, a pantalla completa.

import { BotonEnlace, Icono } from '@/modules/conta/diseno'
import { MARCA } from '@/marca/marca'
import { ENTRADA_FACTURACION } from './facturacion'
import '@/modules/conta/diseno/tokens.css'
import '@/modules/conta/diseno/diseno.css'
import './sinAcceso.css'

export function SinAcceso({ suelta = false }: { suelta?: boolean }) {
  return (
    <div className={`cx-colores s-raiz s-sin-acceso${suelta ? ' s-sin-acceso-suelta' : ''}`} data-prueba="sin-acceso">
      <section className="s-sin-acceso-caja" aria-labelledby="sin-acceso-titulo">
        {suelta && <p className="s-sin-acceso-marca">{MARCA.nombre}</p>}
        <span className="s-sin-acceso-icono" aria-hidden="true"><Icono nombre="info" grande /></span>
        <h1 id="sin-acceso-titulo" className="s-sin-acceso-titulo">No tienes acceso a esta parte de {MARCA.nombre}</h1>
        <p className="s-sin-acceso-texto">Pídeselo a quien te invitó.</p>
        <div className="s-sin-acceso-acciones">
          <BotonEnlace a={ENTRADA_FACTURACION} variante="principal">Ir a Clientes y cuotas</BotonEnlace>
        </div>
      </section>
    </div>
  )
}
