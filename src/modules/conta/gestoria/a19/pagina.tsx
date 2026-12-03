// src/modules/conta/gestoria/a19/pagina.tsx
//
// A19 · «El mes» con sus datos: la empresa elegida (o la activa) y el mes (desde diciembre de 2026). Lee la lista
// (datos.ts) y la pinta con ElMes. No escribe nada.

import { useNavigate, useSearchParams } from 'react-router-dom'
import { rutaClienteGestoria, rutaClientesCuotas, rutaElMesGestoria } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useLeer } from '@/modules/conta/libros/contexto'
import { ErrorConReintento, TarjetaCargando } from '@/modules/conta/ui/piezas'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { leerListaDelMes } from './datos'
import { cifrasDelMes, filasDelMes, mesesDeLaLista } from './modelo'
import { ElMes } from './ElMes'

/** «Al día con GoCardless: hoy a las 03:19.» */
function alDia(at: string | null): string | null {
  if (!at) return null
  const d = new Date(at)
  if (Number.isNaN(d.getTime())) return null
  const partes = Object.fromEntries(new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(d).map((x) => [x.type, x.value]))
  const fecha = `${partes.day}/${partes.month}`
  const hora = `${partes.hour}:${partes.minute}`
  return `Al día con GoCardless el ${fecha} a las ${hora}. Se pone al día sola cada noche.`
}

export function ElMesPage() {
  const { accountId, cargando } = useCuentaConta()
  const { empresas, activa } = useEmpresas()
  const [params] = useSearchParams()
  const ir = useNavigate()
  const empresa = empresas.find((e) => e.id === params.get('empresa')) ?? activa
  const meses = mesesDeLaLista(hoyEnMadrid())
  const pedido = params.get('mes') ?? ''
  const hoyMes = hoyEnMadrid().slice(0, 7)
  const mes = meses.includes(pedido) ? pedido : meses.includes(hoyMes) ? hoyMes : meses[meses.length - 1]
  const listo = !cargando && !!accountId && !!empresa
  const d = useLeer(listo ? () => leerListaDelMes(empresa.id, mes) : null, `${empresa?.id}:${mes}:a19-el-mes`)
  if (d.error) return <ErrorConReintento mensaje={`No se ha podido leer la lista del mes: ${d.error}`} reintentar={d.recargar} />
  if (!d.datos || !empresa) return <TarjetaCargando />
  return (
    <ElMes empresa={empresa.razonSocial ?? empresa.nombre} mes={mes} meses={meses} alCambiarMes={(m) => ir(rutaElMesGestoria(params.get('empresa'), m))}
      cifras={cifrasDelMes(d.datos)} filas={filasDelMes(d.datos, empresa.id)} fichaDe={(c) => rutaClienteGestoria(c, empresa.id)}
      rutaRevisar={`${rutaClientesCuotas()}?ver=sin-cliente`} alDia={alDia(d.datos.igualado_at)} />
  )
}
