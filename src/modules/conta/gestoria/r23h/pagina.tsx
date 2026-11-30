// src/modules/conta/gestoria/r23h/pagina.tsx
//
// R23h · «Datos de los clientes» con sus datos: lee conta_clientes_datos de la empresa (la de la dirección o la activa) y
// escribe con conta_clientes_datos_aplicar_pedir (y sigue su avance), conta_cliente_dato_guardar y conta-cp-buscar (datos.ts).
// R23k: «Cargar las respuestas de QBO (Excel)», que guarda con la misma conta_cliente_dato_guardar. R23m: «Juntar con…».

import { useSearchParams } from 'react-router-dom'
import { useApp } from '@/context/AppContext'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useLeerConservando } from '@/modules/conta/libros/contexto'
import { ErrorConReintento, TarjetaCargando } from '@/modules/conta/ui/piezas'
import { buscarCodigosPostales, buscarParaJuntar, deshacerJunta, guardarDato, juntarFichas, leerAvanceAplicar, leerDatosClientes, pedirAplicar, seguirAplicando, verJuntar } from './datos'
import { DatosClientes } from './DatosClientes'
import { leerCatalogo, leerExcel } from '../r23k/catalogo'

export function DatosClientesPage() {
  const { cargando } = useCuentaConta()
  const { userProfile } = useApp()
  const { empresas, activa } = useEmpresas()
  const [params] = useSearchParams()
  const empresa = empresas.find((e) => e.id === params.get('empresa')) ?? activa
  const d = useLeerConservando(!cargando && empresa ? () => leerDatosClientes(empresa.id) : null, `${empresa?.id}:r23h-datos`, `${empresa?.id}`)
  if (d.error) return <ErrorConReintento mensaje={`No se han podido leer los datos de los clientes: ${d.error}`} reintentar={d.recargar} />
  if (!empresa || !d.datos) return <TarjetaCargando />
  return (
    <DatosClientes empresa={empresa.nombre} datos={d.datos} puedeCambiar={userProfile?.role === 'admin' || userProfile?.role === 'manager'} alCambiar={d.recargar}
      acciones={{
        aplicar: (n) => pedirAplicar(empresa.id, n),
        avance: () => leerAvanceAplicar(empresa.id),
        seguir: () => seguirAplicando(empresa.id),
        guardar: (cliente, dato, valor, fuente) => guardarDato(empresa.id, cliente, dato.campo, valor, fuente),
        buscarCp: () => buscarCodigosPostales(empresa.id),
        excel: { leerExcel, leerCatalogo, guardar: (cliente, campo, valor, fuente) => guardarDato(empresa.id, cliente, campo, valor, fuente) },
        juntar: {
          buscar: (cliente, texto) => buscarParaJuntar(empresa.id, cliente, texto),
          ver: (cliente, otra) => verJuntar(empresa.id, cliente, otra),
          juntar: (cliente, otra) => juntarFichas(empresa.id, cliente, otra),
          deshacer: (union) => deshacerJunta(union),
        },
      }} />
  )
}
