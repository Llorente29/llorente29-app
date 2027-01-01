// src/modules/conta/automatizacion/AutomatizacionEmpresa.tsx
//
// AUT1 · Empresa › Ajustes › Automatización (maqueta aprobada por Julio el 01/01): por dónde entran los papeles, qué
// contabiliza Sumied solo y qué queda para una persona. Reúne lo que ya existía, con las mismas piezas y las mismas
// funciones de la base: no enciende ni apaga nada por abrirla. Lo de siempre sigue también en su sitio (Documentos,
// Correo de facturas y Apuntar solo lo seguro).
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { rutaAjustes, rutaBancos, rutaConta, rutaDocumentos, rutaQueEsperas } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { MARCA } from '@/modules/conta/cuenta/marca'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useLeer } from '@/modules/conta/libros/contexto'
import { useVentasPorDiaEncendido } from '@/modules/conta/marco/nuevo/contexto'
import { cuandoEnPalabras } from '@/modules/conta/lib/correoFacturas'
import { leerCorreoFacturas } from '@/modules/conta/services/comprasService'
import { leerCarpetas } from '@/modules/conta/services/driveService'
import { leerARevisar, leerRemitentes } from '@/modules/conta/services/driveGuardarService'
import { leerFuentes, leerPuerta } from '@/modules/conta/services/puertaService'
import { CarpetaDrive } from '@/modules/conta/puerta/CarpetaDrive'
import { RemitentesProveedor } from '@/modules/conta/puerta/RemitentesProveedor'
import { estadoBanco, estadoCorreo, estadoDrive, estadoProveedores, textoEsperas } from './entradas'
import { Bloque, FilaEntrada } from './piezas'
import { QueHaceSolo } from './QueHaceSolo'

/** La base no deja leer Drive ni los remitentes a quien no es administrador ni encargado: su fila no sale. */
const sinPermiso = (error: string | null | undefined) => !!error && /administrador|encargado/i.test(error)

export function AutomatizacionEmpresa() {
  const { activa } = useEmpresas()
  return activa ? <DeLaEmpresa key={activa.id} companyId={activa.id} /> : null
}

function DeLaEmpresa({ companyId }: { companyId: string }) {
  const { accountId, userName } = useCuentaConta()
  const ventasPorDia = useVentasPorDiaEncendido()
  const quien = userName ?? null
  const [vuelta, setVuelta] = useState(0)
  const releer = () => setVuelta((v) => v + 1)
  const drive = useLeer(() => leerCarpetas(companyId), `${companyId}:${vuelta}:aut-drive`)
  const correo = useLeer(() => leerCorreoFacturas(companyId), `${companyId}:aut-correo`)
  const remitentes = useLeer(accountId ? () => leerRemitentes(accountId) : null, `${companyId}:${vuelta}:aut-remitentes`)
  const revisar = useLeer(accountId ? () => leerARevisar(accountId) : null, `${companyId}:${vuelta}:aut-revisar`)
  const puerta = useLeer(() => leerPuerta(companyId, 1), `${companyId}:aut-puerta`)
  const esperas = useLeer(() => leerFuentes(companyId), `${companyId}:aut-esperas`)
  const ahora = new Date()
  const cuando = (iso: string) => cuandoEnPalabras(iso, ahora)
  const mios = (remitentes.datos ?? []).filter((r) => r.company_id === companyId).map((r) => r.patron)
  const dudosos = (revisar.datos ?? []).filter((x) => (x.candidatas ?? []).some((c) => c.id === companyId)).length

  return (
    <div className="aut" data-prueba="automatizacion-empresa">
      <Bloque titulo="1. Por dónde entran los documentos">
        <ul className="aut-filas">
          {!sinPermiso(drive.error) && (
            <FilaEntrada nombre="Google Drive" prueba="aut-drive" alCerrar={releer} error={drive.error} estado={drive.datos ? estadoDrive(drive.datos, ahora) : null}>
              <CarpetaDrive companyId={companyId} quien={quien} />
            </FilaEntrada>
          )}
          <FilaEntrada nombre="Su dirección de correo" prueba="aut-correo" error={correo.error} estado={correo.datos ? estadoCorreo(correo.datos, cuando) : null}
            accion={<Link to={rutaAjustes('correo-facturas')}>Ver y cambiar</Link>} />
          {accountId && !sinPermiso(remitentes.error) && (
            <FilaEntrada nombre="Proveedores que escriben al correo del despacho" prueba="aut-proveedores" alCerrar={releer} error={remitentes.error ?? revisar.error}
              estado={remitentes.datos && revisar.datos ? estadoProveedores(mios, dudosos) : null}>
              <RemitentesProveedor cuenta={accountId} companyId={companyId} quien={quien} />
            </FilaEntrada>
          )}
          <FilaEntrada nombre="Subir a mano o con una foto" prueba="aut-subir" accion={<Link to={rutaConta('inicio/documentos')}>Ir a Documentos</Link>} />
          <FilaEntrada nombre="Banco" prueba="aut-banco" error={puerta.error} estado={puerta.datos ? estadoBanco(puerta.datos.conectados.bancos, ahora, cuando) : null}
            accion={<Link to={rutaBancos('cuentas')}>Ir a Bancos</Link>} />
          {ventasPorDia && <FilaEntrada nombre="Ventas por día" prueba="aut-ventas" accion={<Link to={rutaAjustes('ventas-por-dia')}>Ver y cambiar</Link>} />}
        </ul>
      </Bloque>

      <Bloque titulo={`2. Qué hace ${MARCA.nombre} solo`}><QueHaceSolo companyId={companyId} /></Bloque>

      <Bloque titulo="3. Lo que queda para una persona">
        <ul className="aut-filas">
          <FilaEntrada nombre="Facturas con dudas" prueba="aut-dudas" estado={undefined} accion={<Link to={rutaDocumentos('por-revisar')}>Ver las que hay</Link>} />
          <FilaEntrada nombre="Qué esperas cada mes" prueba="aut-esperas" error={esperas.error}
            estado={esperas.datos ? { tono: 'sin', chip: esperas.datos.ajustes.lo_que_falta ? 'Avisa' : 'Sin avisos', texto: textoEsperas(esperas.datos) } : null}
            accion={<Link to={rutaQueEsperas()}>Ver y cambiar</Link>} />
        </ul>
      </Bloque>
    </div>
  )
}
