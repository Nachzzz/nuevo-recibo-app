import fs from 'node:fs'
import path from 'node:path'

export function leerDbfNativo(rutaArchivo: string): any[] {
  const buffer = fs.readFileSync(rutaArchivo)
  if (buffer.length < 32) return []

  const recordCount = buffer.readInt32LE(4)
  const headerLength = buffer.readInt16LE(8)
  const recordLength = buffer.readInt16LE(10)

  const fields: any[] = []
  let currentOffset = 1
  let pos = 32
  while (pos < headerLength && buffer[pos] !== 0x0d) {
    let nameRaw = buffer.toString('latin1', pos, pos + 11)
    const nullIdx = nameRaw.indexOf('\0')
    if (nullIdx !== -1) nameRaw = nameRaw.substring(0, nullIdx)
    const name = nameRaw.trim()

    const type = String.fromCharCode(buffer[pos + 11])
    const length = buffer[pos + 16]

    if (name && length > 0) {
      fields.push({ name, type, length, offset: currentOffset })
    }

    currentOffset += length
    pos += 32
  }

  const records: any[] = []
  for (let i = 0; i < recordCount; i++) {
    const recordStart = headerLength + i * recordLength
    if (recordStart + recordLength > buffer.length) break

    if (buffer[recordStart] === 0x2a) continue

    const record: Record<string, any> = {}
    for (const f of fields) {
      const fStart = recordStart + f.offset
      if (fStart + f.length > buffer.length) continue

      const fBytes = buffer.subarray(fStart, fStart + f.length)
      const rawStr = fBytes.toString('latin1').trim()

      switch (f.type) {
        case 'N':
        case 'F':
          record[f.name] = rawStr === '' ? null : Number(rawStr)
          break
        case 'I':
          record[f.name] = fBytes.length >= 4 ? fBytes.readInt32LE(0) : null
          break
        case 'B':
          record[f.name] = fBytes.length >= 8 ? fBytes.readDoubleLE(0) : null
          break
        case 'Y':
          record[f.name] = fBytes.length >= 8 ? Number(fBytes.readBigInt64LE(0)) / 10000 : null
          break
        case 'L':
          record[f.name] = ['t', 'T', 'y', 'Y', '1'].includes(rawStr)
          break
        case 'D':
          record[f.name] = rawStr
          break
        case 'M':
          record[f.name] = ''
          break
        default:
          record[f.name] = rawStr
      }
    }
    records.push(record)
  }

  return records
}

export function leerTablaSiExiste(carpeta: string, nombreTabla: string) {
  try {
    const archivos = fs.readdirSync(carpeta)
    const coincidencia = archivos.find((a: string) => a.toLowerCase() === `${nombreTabla.toLowerCase()}.dbf`)
    if (!coincidencia) return []

    const rutaCompleta = path.join(carpeta, coincidencia)
    const stats = fs.statSync(rutaCompleta)
    if (stats.size < 32) return []

    return leerDbfNativo(rutaCompleta)
  } catch (err: any) {
    return []
  }
}

function obtenerValorPorNombre(record: any, nombres: string[]): any {
  const clave = Object.keys(record).find((key) => nombres.includes(key.toUpperCase()))
  return clave ? record[clave] : undefined
}

export function cargarDatosEmpresa(rutaCarpeta: string) {
  const empresa = leerTablaSiExiste(rutaCarpeta, 'empresa')
  const liquidaciones = leerTablaSiExiste(rutaCarpeta, 'liquidac')
  const empleadosPrincipales = leerTablaSiExiste(rutaCarpeta, 'empleado')
  const empleados = empleadosPrincipales.length > 0
    ? empleadosPrincipales
    : leerTablaSiExiste(rutaCarpeta, 'activeemp')
  const actividades = leerTablaSiExiste(rutaCarpeta, 'activida')
  const categorias = leerTablaSiExiste(rutaCarpeta, 'categori')
  const provincias = leerTablaSiExiste(rutaCarpeta, 'provincia')
  const ctasbanc = leerTablaSiExiste(rutaCarpeta, 'ctasbanc')
  const conceptosreales = leerTablaSiExiste(rutaCarpeta, 'concepto')

  const normalizarCodigoCategoria = (valor: any): string => String(valor ?? '').trim()
  const categoriasPorCodigo: Record<string, string> = {}
  const basicosPorCodigo: Record<string, number> = {}
  categorias.forEach((categoria: any) => {
    const codigo = obtenerValorPorNombre(categoria, ['CA_CODIGO'])
    const nombre = obtenerValorPorNombre(categoria, ['CA_NOMBRE'])
    const monto = Number(obtenerValorPorNombre(categoria, ['CA_MONTO'])) || 0
    const claveCodigo = normalizarCodigoCategoria(codigo).toUpperCase()
    const descripcion = String(nombre ?? '').trim()
    if (claveCodigo) {
      if (descripcion) categoriasPorCodigo[claveCodigo] = descripcion
      basicosPorCodigo[claveCodigo] = monto
    }
  })

  const actividadesPorEmpleado: Record<string, { fechaIngreso: any; fechaIngresoReconocida: any; codigoCategoria: any }> = {}
  actividades.forEach((actividad: any) => {
    const codigoEmpleado = obtenerValorPorNombre(actividad, ['EM_CODIGO', 'AC_CODIGO', 'AC_CODIGOEMPLEADO', 'CODIGO', 'LEGAJO'])
    const claveEmpleado = String(codigoEmpleado ?? '').trim()
    if (!claveEmpleado) return

    actividadesPorEmpleado[claveEmpleado] = {
      fechaIngreso: obtenerValorPorNombre(actividad, ['AC_FECHING', 'AC_FECHAING', 'FECHAING', 'FECHA_INGRESO']),
      fechaIngresoReconocida: obtenerValorPorNombre(actividad, ['AC_FINGREC', 'AC_FECHINGREC', 'AC_FECHAINGREC', 'FECHA_INGRESO_RECONOCIDA']),
      codigoCategoria: obtenerValorPorNombre(actividad, ['CA_CODIGO']),
    }
  })

  const empleadosConCategoria = empleados.map((empleado: any) => {
    const claveEmpleado = String(obtenerValorPorNombre(empleado, ['EM_CODIGO', 'AC_CODIGO']) ?? '').trim()
    const actividad = actividadesPorEmpleado[claveEmpleado]
    const codigoCategoriaEmpleado = obtenerValorPorNombre(empleado, ['EM_AF_CA', 'EM_CATEG', 'EM_CATEGOR', 'EM_CATEGORIA', 'EM_CODCAT', 'EM_CODCATEG', 'EM_CODCATEGORIA', 'EM_CACOD', 'EM_CACODIGO', 'EM_CA_COD', 'EM_CA_CODIGO', 'EM_CATEGO', 'TCA_CODIGO'])
    const codigoCategoria = String(actividad?.codigoCategoria ?? codigoCategoriaEmpleado ?? '').trim()
    const codigoNormalizado = normalizarCodigoCategoria(codigoCategoria).toUpperCase()
    return {
      ...empleado,
      CATEGORIA_CODIGO: codigoCategoria,
      CATEGORIA_CAMPO: actividad?.codigoCategoria ? 'ACTIVIDA.CA_CODIGO' : codigoCategoriaEmpleado ? 'EMPLEADO' : '',
      CATEGORIA_NOMBRE: categoriasPorCodigo[codigoNormalizado] || 'S/D',
      CATEGORIA_BASICO: basicosPorCodigo[codigoNormalizado] || 0,
      FECHA_INGRESO_AUTOMATICA: actividad?.fechaIngreso ?? '',
      FECHA_INGRESO_RECONOCIDA_AUTOMATICA: actividad?.fechaIngresoReconocida ?? ''
    }
  })

  return {
    empresa: empresa[0] || null,
    liquidaciones,
    empleados: empleadosConCategoria,
    categorias,
    conceptos: conceptosreales,
    provincias,
    bancos: ctasbanc
  }
}

export function obtenerMovimientos(rutaCarpeta: string, idLiquidacion: number) {
  const movimientos = leerTablaSiExiste(rutaCarpeta, 'movimien')
  return movimientos.filter((m: any) => m.IN_IDENTIF === idLiquidacion)
}
