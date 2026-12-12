// src/modules/conta/inicio/modulos/administracion/datos.ts
//
// D5 · Lo que lee el Inicio de Administración: SOLO LEE, con las funciones de sus pantallas (usuarios, permisos, la
// conexión con ERP10) y las cuentas conectadas de Bancos (bank_aggregator_link, las mismas columnas que Bancos).

import { leerUsuarios } from '@/modules/conta/administracion/usuarios'
import { leerPersonas } from '@/modules/conta/administracion/permisos'
import { leerConexionErp10 } from '@/modules/conta/services/erp10ApiService'
import { tabla } from '@/modules/conta/services/bd'
import type { ConexionCuenta } from '@/modules/conta/lib/agregadorBanco'
import { conexionDe } from '@/modules/conta/services/bancosPantallas'

export { leerUsuarios, leerPersonas, leerConexionErp10 }

type Fila = Record<string, unknown>

export async function leerBancosConectados(accountId: string, companyId: string): Promise<ConexionCuenta[]> {
  const { data, error } = await tabla('bank_aggregator_link').select('bank_name, status, last_status, last_message, last_sync_at, last_run_at, consent_valid_until, renew_url')
    .eq('account_id', accountId).eq('company_id', companyId).order('last_run_at', { ascending: false })
  if (error) throw new Error(`No se han podido leer las cuentas conectadas: ${error.message}`)
  // La misma lectura de cada fila que Bancos (conexionDe).
  return ((data ?? []) as Fila[]).map((c) => conexionDe(c)!)
}
