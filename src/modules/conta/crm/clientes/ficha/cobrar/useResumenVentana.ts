// Una línea por parte de la ventana de cobros, y las tres cifras de su cabecera. Las mismas lecturas y las mismas cifras que la ficha
// (regla 30): la cuota sale de contratadoDeCtx, la deuda de fila.debeCent y el próximo cobro de la nota de cargo.
import { useMemo } from 'react'
import { eur2, estadoCobros } from '@/modules/conta/crm/clientes/ficha/modeloContratado'
import { contratadoDeCtx } from '@/modules/conta/crm/clientes/ficha/v4/contratadoFicha'
import { diaCortoDe } from '@/modules/conta/crm/clientes/ficha/v4/modeloV4'
import { useTrabajosExtra } from '@/modules/conta/crm/clientes/ficha/datosTrabajoExtra'
import { agruparTrabajos } from '@/modules/conta/crm/clientes/ficha/modeloTrabajoExtra'
import type { ZonaCobros } from '@/modules/conta/crm/clientes/ficha/cobrar/ventana'
import type { ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'

export interface LineaZona { texto: string; mal?: boolean }
export interface ResumenVentana { cifras: { etiqueta: string; valor: string; mal?: boolean }[]; lineas: Partial<Record<ZonaCobros, LineaZona>> }

export function useResumenVentana(ctx: ContextoFicha): ResumenVentana {
  const trabajos = useTrabajosExtra(ctx.cuenta, ctx.partyId)
  return useMemo(() => {
    const m = ctx.paga.data ?? null
    const cuota = contratadoDeCtx(ctx)
    const p = ctx.nota?.data?.porEmpresa[0]?.proximo ?? null
    const prox = !p ? (ctx.nota?.isLoading ? 'Leyendo…' : '—') : p.hay ? `${diaCortoDe(p.nota.cargo.fecha) ?? ''}, ${p.nota.cifras?.total ?? 'parado'}` : p.titulo
    const debe = m ? m.fila.debeCent : null
    const extra = trabajos.data ? agruparTrabajos(trabajos.data) : null
    const vivos = extra?.filter((t) => t.estado !== 'quitado' && t.estado !== 'rechazado') ?? []
    const porAprobar = vivos.filter((t) => t.estado === 'pendiente').length
    const cuotaTexto = cuota?.alMesCent != null ? `${eur2(cuota.alMesCent)} al mes` : ctx.paga.isLoading ? 'Leyendo…' : m?.servicios.length ? `${m.servicios.length} ${m.servicios.length === 1 ? 'servicio' : 'servicios'}` : 'Sin cuota'
    const lineas: ResumenVentana['lineas'] = {
      cuota: { texto: cuotaTexto },
      puntuales: extra ? { texto: porAprobar ? `${porAprobar} por aprobar` : vivos.length ? `${vivos.length} ${vivos.length === 1 ? 'apuntado' : 'apuntados'}` : 'Ninguno', mal: porAprobar > 0 } : undefined,
      proximos: { texto: prox },
      deuda: debe === null ? undefined : { texto: debe > 0 ? eur2(debe) : 'Al corriente', mal: debe > 0 },
      pago: m ? { texto: m.mandato ? `Mandato ${m.mandato.texto.toLowerCase()}` : 'Sin domiciliar', mal: !!m.mandato && m.mandato.tono === 'mal' } : undefined,
      recibos: m ? { texto: `${m.cobros.length} en 12 meses`, mal: estadoCobros(m)?.tono === 'mal' && debe === 0 } : undefined,
    }
    return {
      cifras: [
        { etiqueta: 'Próximo recibo', valor: prox },
        { etiqueta: 'Cuota mensual', valor: cuota?.alMesCent != null ? eur2(cuota.alMesCent) : '—' },
        { etiqueta: 'Debe', valor: debe === null ? '—' : eur2(debe), mal: !!debe },
      ],
      lineas,
    }
  }, [ctx, trabajos.data])
}
