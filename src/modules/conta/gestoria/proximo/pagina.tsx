// src/modules/conta/gestoria/proximo/pagina.tsx
//
// PCO1 · «Próximo cobro» con sus datos. La empresa es la activa de Sumied (o la de ?empresa=) y el mes, el de ?mes=AAAA-MM o, si no, el del próximo
// cobro, sea de GoCardless o de Sumied (el de hoy si no hay ninguno). SOLO LEE.
import { useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { rutaConta, rutaCuotasDelMes } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useLeer } from '@/modules/conta/libros/contexto'
import { excelTabla } from '@/modules/conta/libros/exportar'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { ErrorConReintento, TarjetaCargando } from '@/modules/conta/ui/piezas'
import { cuotasDelMes, mesDelProximoCobro } from '../cuotas/cuotasDelMes'
import { leerEmpresasConGc } from '../cuotas/datos'
import { leerLoQueAcompana, leerLoQueDecideElMes, leerMes, leerTarifasYClientes } from './datos'
import { CABECERA_EXCEL, filasExcel, mesConElQueSeAbre, proximoCobro } from './modelo'
import { ProximoCobro } from './ProximoCobro'

export function ProximoCobroPage() {
  const { accountId, cargando } = useCuentaConta()
  const { empresas, activa } = useEmpresas()
  const [params, setParams] = useSearchParams()
  const empresa = empresas.find((e) => e.id === params.get('empresa')) ?? activa
  const listo = !cargando && !!accountId && !!empresa
  const base = useLeer(listo ? () => leerTarifasYClientes(accountId!, empresa!.id) : null, `${accountId}:${empresa?.id}:pco-base`)
  const pedido = /^\d{4}-(0[1-9]|1[0-2])$/.test(params.get('mes') ?? '') ? params.get('mes')! : null
  const hoy = hoyEnMadrid()
  const cual = useLeer(listo ? () => leerLoQueDecideElMes(accountId!, empresa!.id, hoy.slice(0, 7)) : null, `${accountId}:${empresa?.id}:pco-cual`)
  const mes = pedido ?? (cual.datos ? mesConElQueSeAbre(hoy, mesDelProximoCobro(cual.datos.susc, hoy), cual.datos.conNotas) : null)
  const d = useLeer(listo && mes ? () => leerMes(accountId!, empresa!.id, mes) : null, `${accountId}:${empresa?.id}:${mes}:pco-mes`)
  // Lo que acompaña no para la pantalla: la cifra sale sin ello.
  const lado = useLeer(listo && mes ? () => leerLoQueAcompana(accountId!, empresa!.id, mes) : null, `${accountId}:${empresa?.id}:${mes}:pco-lado`)
  const conGc = useLeer(listo ? () => leerEmpresasConGc(accountId!) : null, `${accountId}:pco-empresas`)
  const modelo = useMemo(() => {
    if (!base.datos || !cual.datos || !d.datos || !empresa || !mes) return null
    const { pantalla, gcClientes } = base.datos
    const { susc } = cual.datos
    const texto = (v: unknown) => (typeof v === 'string' && v.trim() ? v : null)
    return proximoCobro({
      mes, cobraSumied: d.datos.cobraSumied, mesPreparado: d.datos.mesPreparado, cargos: d.datos.cargos, susc, gcClientes, notas: d.datos.notas, fuera: d.datos.fuera, cambios: lado.datos?.cambios ?? [],
      fichas: pantalla.clientes.filter((c) => c.empresa_id === empresa.id).map((c) => ({ partyId: String(c.cliente_id), nombre: texto(c.cliente) ?? '', nif: texto(c.nif), gcClienteId: texto(c.cliente_en_gocardless) })),
      cuotas: cuotasDelMes(pantalla, susc, gcClientes, empresa.id, mes),
    })
  }, [base.datos, cual.datos, d.datos, lado.datos, empresa, mes])
  if (base.error) return <ErrorConReintento mensaje={`No se han podido leer las cuotas: ${base.error}`} reintentar={base.recargar} />
  if (cual.error) return <ErrorConReintento mensaje={`No se ha podido saber qué mes toca: ${cual.error}`} reintentar={cual.recargar} />
  if (d.error) return <ErrorConReintento mensaje={`No se ha podido leer el cobro del mes: ${d.error}`} reintentar={d.recargar} />
  if (!modelo || !d.datos || !empresa || !mes) return <TarjetaCargando />
  const cambiar = (clave: string, valor: string) => { const q = new URLSearchParams(params); q.set(clave, valor); setParams(q) }
  const descargar = () => {
    // Sin tildes ni signos en el nombre: Chromium lo bajaría como «download» (g05/pagina.tsx).
    const nombre = `Cobros ${mes} ${empresa.nombre}`.normalize('NFD').replace(/[^A-Za-z0-9 -]+/g, '').replace(/\s+/g, ' ').trim()
    return excelTabla(`${nombre}.xlsx`, 'Cobros', CABECERA_EXCEL(modelo), filasExcel(modelo)) ? `Descargado: ${nombre}.xlsx, ${modelo.filas.length} clientes.` : 'No había nada que descargar.'
  }
  return (
    <ProximoCobro modelo={modelo} empresaId={empresa.id} empresas={empresas.filter((e) => e.id === empresa.id || (conGc.datos ?? []).includes(e.id))} aprobacion={lado.datos?.aprobacion ?? null} errorAprobacion={lado.error} leidoAt={d.datos.leidoAt}
      alCambiarEmpresa={(id) => { const q = new URLSearchParams(params); q.set('empresa', id); q.delete('mes'); setParams(q) }} alCambiarMes={(m) => cambiar('mes', m)} alDescargar={descargar}
      rutaFicha={(id) => rutaConta(`crm/clientes/${id}`)} rutaAprobar={rutaCuotasDelMes(empresa.id, mes)} />
  )
}
