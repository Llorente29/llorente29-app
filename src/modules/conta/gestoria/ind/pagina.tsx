// src/modules/conta/gestoria/ind/pagina.tsx
//
// IND-C2 · «Sumied frente a GoCardless»: lee en una llamada (conta_gc_bandeja) y pinta con BandejaGc.tsx. La empresa es la activa de Sumied (o la
// de ?empresa=) y el mes, el de hoy (o el de ?mes=AAAA-MM). Cada acción vuelve a leer la bandeja.
import { useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { rutaClienteGestoria, rutaCobroGestoria } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useLeer } from '@/modules/conta/libros/contexto'
import { ErrorConReintento, TarjetaCargando } from '@/modules/conta/ui/piezas'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { nombreDelMes } from '../../../../../supabase/functions/_shared/cobro/recibo'
import { BandejaGc, type AccionesBandeja } from './BandejaGc'
import { modeloBandeja, repartoGc } from './bandejaGc'
import { anadirComoCuota, correctoAsi, darDeBajaDesde, leerBandeja, leerPropuesta, leerServicios, leerSuscripciones, noContarSuscripcion, ponerImporte, quitarMarca } from './datosBandejaGc'

export function BandejaGcPage() {
  const { accountId, cargando } = useCuentaConta()
  const { empresas, activa } = useEmpresas()
  const [params] = useSearchParams()
  const empresa = empresas.find((e) => e.id === params.get('empresa')) ?? activa
  const mes = /^\d{4}-(0[1-9]|1[0-2])$/.test(params.get('mes') ?? '') ? params.get('mes')! : hoyEnMadrid().slice(0, 7)
  const listo = !cargando && !!accountId && !!empresa
  const b = useLeer(listo ? () => leerBandeja(empresa!.id, mes) : null, `${accountId}:${empresa?.id}:${mes}:ind-bandeja`)
  const s = useLeer(listo ? () => leerServicios(accountId!, empresa!.id) : null, `${accountId}:${empresa?.id}:ind-servicios`)
  const gc = useLeer(listo ? () => leerSuscripciones(accountId!, empresa!.id) : null, `${accountId}:${empresa?.id}:ind-suscripciones`)
  const acciones = useMemo<AccionesBandeja | null>(() => {
    if (!empresa) return null
    const e = empresa.id
    return {
      correcto: (f, motivo) => correctoAsi(e, mes, f.grupo, f.clave, motivo),
      quitarMarca: (f) => quitarMarca(e, f.grupo, f.clave),
      propuesta: (f) => leerPropuesta(e, f.linea_id ?? '', mes),
      ponerImporte: (f, base) => ponerImporte(e, f.linea_id ?? '', mes, base),
      darDeBaja: (f) => darDeBajaDesde(f.linea_id ?? '', mes),
      anadirComoCuota: (f, servicio, empleado) => anadirComoCuota(e, f.suscripcion ?? '', servicio, empleado),
      noContar: (f, motivo) => noContarSuscripcion(e, f.suscripcion ?? '', motivo),
    }
  }, [empresa, mes])
  if (b.error) return <ErrorConReintento mensaje={`No se ha podido leer la comparación con GoCardless: ${b.error}`} reintentar={b.recargar} />
  if (!b.datos || !empresa || !acciones) return <TarjetaCargando />
  return (
    <BandejaGc modelo={modeloBandeja(b.datos)} mesTexto={`${nombreDelMes(mes)} de ${mes.slice(0, 4)}`} empresa={empresa.nombre}
      rutaFicha={(id) => rutaClienteGestoria(id, empresa.id)} rutaCobro={rutaCobroGestoria(empresa.id, mes)}
      reparto={gc.datos ? repartoGc(gc.datos, mes, hoyEnMadrid().slice(0, 7)) : []} errorReparto={gc.error}
      acciones={acciones} servicios={s.datos ?? []} alCambiar={b.recargar} />
  )
}
