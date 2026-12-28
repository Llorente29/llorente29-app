// src/modules/conta/inicio/modulos/ResumenDelArea.tsx
//
// 28/12 · La portada de cada área con el menú nuevo: las mismas tarjetas que enseñaba el menú de antes al elegir un módulo a la
// izquierda (InicioDelModulo; la de Contabilidad, InicioPiel), cada una en su dirección y con su sitio en el menú.

import { Navigate, useParams } from 'react-router-dom'
import { CONTA, rutaConta } from '@/config/navegacion'
import { NucleoEnCinta } from '@/modules/conta/cinta360/NucleoEnCinta'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useProductoSolo } from '@/modules/conta/cuenta/useProductoSolo'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useContextoEsqueleto } from '@/modules/conta/esqueleto/useEsqueleto'
import type { IdModulo } from '@/modules/conta/nucleo/mapa'
import InicioPiel from '@/modules/conta/inicio/piel/InicioPiel'
import InicioDelModulo from './InicioDelModulo'

/** Cada área en la dirección y el módulo del que es la portada. */
const PORTADAS: Readonly<Record<string, IdModulo>> = {
  contabilidad: 'contabilidad', facturas: 'facturacion', impuestos: 'impuestos', laboral: 'personal', despacho: 'despacho', usuarios: 'administracion',
}

export default function ResumenDelArea() {
  const { area = '' } = useParams()
  const { accountId } = useCuentaConta()
  const { activa, cargando } = useEmpresas()
  const solo = useProductoSolo()
  const { ctx, listo } = useContextoEsqueleto(accountId, activa?.id ?? null, !cargando)
  const modulo = PORTADAS[area]
  if (!modulo) return <Navigate to={rutaConta(CONTA.rutas.resumenCinta)} replace />
  if (cargando || !activa) return null
  return <NucleoEnCinta enMovil>{modulo === 'contabilidad' ? <InicioPiel avisos={null} /> : <InicioDelModulo modulo={modulo} ctx={listo ? { ...ctx, solo } : null} />}</NucleoEnCinta>
}
