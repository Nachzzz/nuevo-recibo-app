export interface ConceptoRecibo {
  codigo: string
  descripcion: string
  cantidad: number
  base: number
  total: number
}

export interface DatosReciboProcesados {
  fechaPago: string
  lugarPago: string
  haberes: ConceptoRecibo[]
  descuentos: ConceptoRecibo[]
  totalHaberesRemunerativos: number
  totalHaberesNoRemunerativos: number
  totalHaberes: number
  totalDescuentos: number
  netoAPercibir: number
  sueldoBruto: number
  basicoConvenio: number
  etiquetaCuotaSindicato: string
  fechaIngresoEmpleado: any
  fechaIngresoReconocidaEmpleado: any
  subtotalContribucionesEmpleador: number
  costoTotalEmpleador: number
  contribucionesEmpleador: ConceptoRecibo[]
  cuotaSindicato: number
  cargasSociales: {
    seguridadSocial: { trabajador: number; empleador: number; total: number }
    obraSocial: { trabajador: number; empleador: number; total: number }
    inssjp: { trabajador: number; empleador: number; total: number }
    art: { trabajador: number; empleador: number; total: number }
    scvo: { trabajador: number; empleador: number; total: number }
  }
}

export interface OpcionesConceptosRecibo {
  incluirScvo: boolean
  incluirCct: boolean
  incluirArt: boolean
  incluirFFEP: boolean
  valorFFEP: number
  valorSeguroCCT: number
  incluirSeguroAsimra: boolean
  valorSeguroAsimra: number
  periodo?: string
  fechaPagoManual?: string
  bancosPorCodigo?: Record<string, string>
}

export const debeIncluirConceptoOpcional = (
  codigo: string | number,
  descripcion: string,
  opciones: Partial<OpcionesConceptosRecibo> = {},
): boolean => {
  const texto = `${codigo} ${descripcion}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()

  if ([513, 515, 5007, 7004].includes(Number(codigo))) return true

  const esScvo = Number(codigo) === 9913 || /\bSCVO\b|VIDA OBLIGATORIO|SEGURO COLECTIVO DE VIDA/.test(texto)
  const esCct = /\bCCT\b|SEGURO.{0,30}CONVENIO COLECTIVO|CONVENIO COLECTIVO.{0,30}SEGURO/.test(texto)
  const esArt = Number(codigo) === 9910 || /\bART\b/.test(texto)

  return (opciones.incluirScvo !== false || !esScvo) &&
    (opciones.incluirCct !== false || !esCct) &&
    (opciones.incluirArt !== false || !esArt)
}

export const esConceptoNoRemunerativo = (
  codigo: number,
  descripcion = '',
  movimiento?: Record<string, any>,
): boolean => {
  const texto = descripcion.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
  const tieneMarcaNoRemunerativa = /NO.?REMUNERATIV|NO REM\b/.test(texto) ||
    Object.entries(movimiento || {}).some(([clave, valor]) =>
      /(TIPO|REMUN)/i.test(clave) && /NO.?REMUN|^N$|^0$|^FALSE$/i.test(String(valor ?? '').trim())
    )

  return (codigo >= 2200 && codigo <= 2299) ||
    (codigo >= 500 && codigo <= 599) ||
    [512, 514].includes(codigo) ||
    tieneMarcaNoRemunerativa
}

const esLlegadaTarde = (codigo: number, descripcion: string): boolean => {
  const texto = descripcion.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
  return codigo === 206 || /LLEGADA TARDE|\bTARDE\b/.test(texto)
}

const bancosMap: Record<string | number, string> = {
  '1': 'HSBC',
  '2': 'BBVA FRANCÉS',
  '3': 'MACRO S.A.',
  '4': 'Administración Central',
}

const obtenerLugarPagoEmpleado = (
  empleado: any,
  bancosPorCodigo: Record<string, string> = {},
): string => {
  if (!empleado) return 'S/D'
  const valor = String(empleado.EM_TPOCTA || empleado.Em_tpocta || '').trim()
  if (!valor) return 'S/D'
  if (!Number.isFinite(Number(valor))) return valor

  const codigo = String(Number(valor))
  return bancosMap[codigo] || bancosPorCodigo[codigo] || 'S/D'
}

export const parsearFechaDBF = (val: any): Date | null => {
  if (!val) return null
  if (val instanceof Date) return isNaN(val.getTime()) ? null : val

  const str = String(val).trim()
  if (!str || str === '-' || str === 'S/D' || str === '0') return null

  // Formato YYYYMMDD (común en DBF FoxPro, ej: "19861103")
  if (/^\d{8}$/.test(str)) {
    const y = parseInt(str.slice(0, 4), 10)
    const m = parseInt(str.slice(4, 6), 10) - 1
    const d = parseInt(str.slice(6, 8), 10)
    const date = new Date(y, m, d)
    return isNaN(date.getTime()) ? null : date
  }

  // Formato DD/MM/YYYY o DD-MM-YYYY
  if (/^\d{2}[-/]\d{2}[-/]\d{4}$/.test(str)) {
    const parts = str.split(/[-/]/)
    const d = parseInt(parts[0], 10)
    const m = parseInt(parts[1], 10) - 1
    const y = parseInt(parts[2], 10)
    const date = new Date(y, m, d)
    return isNaN(date.getTime()) ? null : date
  }

  const date = new Date(str)
  return isNaN(date.getTime()) ? null : date
}

export const formatearFechaVisual = (val: any): string => {
  const date = parsearFechaDBF(val)
  if (!date) return '-'
  const d = String(date.getDate()).padStart(2, '0')
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const y = date.getFullYear()
  return `${d}/${m}/${y}`
}

export const calcularAniosAntiguedad = (
  fechaIngreso: any,
  fechaLiquidacion: any
): number => {
  const ingreso = parsearFechaDBF(fechaIngreso)
  const liquidacion = parsearFechaDBF(fechaLiquidacion) || new Date()

  if (!ingreso) return 0

  let anios = liquidacion.getFullYear() - ingreso.getFullYear()
  const diferenciaMeses = liquidacion.getMonth() - ingreso.getMonth()

  if (
    diferenciaMeses < 0 ||
    (diferenciaMeses === 0 && liquidacion.getDate() - ingreso.getDate() < 0)
  ) {
    anios--
  }

  return Math.max(0, anios)
}

// Extracción directa de las columnas oficiales de Memory Worky
export const obtenerFechaEmpleadoFlexible = (empleado: any, tipo: 'ingreso' | 'reconocida' = 'ingreso'): any => {
  if (!empleado) return ''

  if (tipo === 'reconocida') {
    const clavesReconocida = [
      'FECHA_INGRESO_RECONOCIDA_AUTOMATICA',
      'FECHA_INGRESO_RECONOCIDA', 'FECHA_RECONOCIDA',
      'EM_FECHAINGREC', 'EM_FECINGREC', 'EM_FECHINGR', 'EM_FECINGR',
      'EM_FECHREC', 'EM_FECREC', 'EM_FECANT', 'EM_FECHANT', 'EM_FECHAANT',
    ]
    const pareceFecha = (valor: any): boolean => {
      if (valor instanceof Date) return !isNaN(valor.getTime())
      const texto = String(valor ?? '').trim()
      return (/^\d{8}$/.test(texto) || /^\d{1,2}[-/]\d{1,2}[-/]\d{4}$/.test(texto) || /^\d{4}[-/]\d{1,2}[-/]\d{1,2}/.test(texto)) && !!parsearFechaDBF(valor)
    }
    const claveReconocida = clavesReconocida.find((clave) => pareceFecha(empleado[clave]))
    if (claveReconocida) return empleado[claveReconocida]

    const clavePorNombreReconocida = Object.keys(empleado).find((clave) => {
      const nombre = clave.toUpperCase()
      return /(RECONOC|RECON|ANTIG)/.test(nombre) && /(INGR|FECH|ALTA)/.test(nombre) && pareceFecha(empleado[clave])
    })
    return clavePorNombreReconocida ? empleado[clavePorNombreReconocida] : ''
  }

  const clavesIngreso = [
    'FECHA_INGRESO_AUTOMATICA',
    'EM_FECHING', 'EM_FECING', 'EM_FECHAING', 'EM_FECHA_INGRESO',
    'EM_INGRESO', 'EM_FECALT', 'EM_FECHAALTA', 'EM_ALTA',
    'FECHA_INGRESO', 'FECHAINGRESO', 'FECHA_ALTA', 'FECHAALTA',
  ]
  const claveEncontrada = clavesIngreso.find((clave) => empleado[clave] !== undefined && empleado[clave] !== null && String(empleado[clave]).trim() !== '')
  if (claveEncontrada) return empleado[claveEncontrada]

  const clavePorNombre = Object.keys(empleado).find((clave) => {
    const nombre = clave.toUpperCase()
    return /(INGR|ALTA)/.test(nombre) && !/(NAC|BAJA|ANTIGU)/.test(nombre)
  })
  if (clavePorNombre) return empleado[clavePorNombre]

  return ''
}

const obtenerCuotaSindical = (legajo: string, codigo: number) => {
  const numeroLegajo = Number(legajo)
  if (codigo === 7003 || [8, 11, 24, 60].includes(numeroLegajo)) {
    return { descripcion: 'ASIMRA 3%', porcentaje: 0.03 }
  }
  if ([70, 74].includes(numeroLegajo)) {
    return { descripcion: 'Aporte Solidario 2%', porcentaje: 0.02 }
  }
  return { descripcion: 'Sindicato 2.5%', porcentaje: 0.025 }
}

const descripcionDescuentoNormalizada = (codigo: number, descripcion: string, legajo: string): string => {
  if ([5001, 5003].includes(codigo)) return 'Jubilación 11%'
  if ([5005, 5006].includes(codigo)) return 'Ley 19032 3%'
  if (codigo === 5007) return 'Ley 23660 Fam Adic'
  if ([5020, 5022].includes(codigo)) return 'Obra Social 3%'
  if (codigo === 7004) return 'Seguro ASIMRA'
  if (codigo === 5900 || codigo === 7003) return obtenerCuotaSindical(legajo, codigo).descripcion

  const texto = descripcion.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
  if (/JUBILACION|SIPA/.test(texto)) return 'Jubilación 11%'
  if (/19032|INSSJP|PAMI/.test(texto)) return 'Ley 19032 3%'
  if (/OBRA SOCIAL|ANSSAL/.test(texto)) return 'Obra Social 3%'
  if (/SINDICATO|ASIMRA|APORTE SOLIDARIO/.test(texto)) return obtenerCuotaSindical(legajo, codigo).descripcion
  return descripcion
}

export function procesarLiquidacionEmpleado(
  movimientos: any[],
  legajo: string,
  conceptosMap: Record<string, string>,
  empleadoDBF: any,
  fechaLiquidacion: any,
  opcionesConceptos: Partial<OpcionesConceptosRecibo> = {},
): DatosReciboProcesados {
  const fechaIngreso = obtenerFechaEmpleadoFlexible(empleadoDBF, 'ingreso')
  const fechaIngresoReconocida = obtenerFechaEmpleadoFlexible(empleadoDBF, 'reconocida') || fechaIngreso
  const fechaPagoDBF = formatearFechaVisual(fechaLiquidacion)
  const fechaPagoManual = opcionesConceptos.fechaPagoManual?.trim()
  const fechaPago = fechaPagoManual && /^\d{4}-\d{2}-\d{2}$/.test(fechaPagoManual)
    ? `${fechaPagoManual.slice(8, 10)}/${fechaPagoManual.slice(5, 7)}/${fechaPagoManual.slice(0, 4)}`
    : fechaPagoDBF
  const lugarPago = obtenerLugarPagoEmpleado(empleadoDBF, opcionesConceptos.bancosPorCodigo)

  const movs = movimientos.filter(
    (m) => String(Number(m.EM_CODIGO)) === String(Number(legajo))
  )

  const haberes: ConceptoRecibo[] = []
  const descuentos: ConceptoRecibo[] = []
  const contribucionesEmpleador: ConceptoRecibo[] = []

  let totalHaberesRem = 0
  let totalHaberesNoRem = 0

  let segSocTrabajador = 0
  let segSocEmpleador = 0
  let osTrabajador = 0
  let osEmpleador = 0
  let inssjpTrabajador = 0
  const inssjpEmpleador = 0
  let artEmpleador = 0
  let cctEmpleador = 0
  let asimraEmpleador = 0
  let scvoEmpleador = 0
  let ffepAgregado = false

  movs.forEach((m) => {
    const codNum = Number(m.CO_CODIGO)
    const codStr = String(codNum)
    const totalDBF = Number(m.MV_TOTALPE) || 0
    const total = totalDBF
    const base = Number(m.MV_VALORPE) || 0
    const cantidad = Number(m.MV_CANTIDA) || 0
    let descripcion = conceptosMap[codStr] || `Concepto ${codStr}`

    if (codNum === 9910) descripcion = opcionesConceptos.incluirFFEP ? 'Contribución ART + FFEP' : 'Contribución ART'
    if (!conceptosMap[codStr] && codNum === 9911) descripcion = 'Contribución Jubilación / SIPA'
    if (!conceptosMap[codStr] && codNum === 9912) descripcion = 'Contribución Obra Social'
    if (!conceptosMap[codStr] && codNum === 9913) descripcion = 'SCVO'

    if (!debeIncluirConceptoOpcional(codStr, descripcion, opcionesConceptos)) return

    if (codNum === 393) {
      descuentos.push({
        codigo: codStr,
        descripcion: 'Adelantos de Sueldo',
        cantidad: cantidad || 1,
        base: Math.abs(base),
        total: Math.abs(total),
      })
      return
    }

    if (codNum === 701 && fechaIngreso) {
      const anios = calcularAniosAntiguedad(fechaIngreso, fechaLiquidacion)
      console.log(`[MAPPER] Concepto 701 detectado. Años calculados: ${anios} usando fecha:`, fechaIngreso)
      
      const leyendaAdicional = anios > 10 
        ? `(1% x ${anios} años + 1% adicional)` 
        : `(1% x ${anios} años)`
        
      descripcion = `${descripcion}\n${leyendaAdicional}`
    }

    if (esLlegadaTarde(codNum, descripcion)) {
      const totalLlegadaTarde = -Math.abs(total)
      if (totalLlegadaTarde !== 0) {
        haberes.push({ codigo: codStr, descripcion, cantidad: Math.abs(cantidad), base: Math.abs(base), total: totalLlegadaTarde })
        totalHaberesRem += totalLlegadaTarde
      }
    } else if (codNum === 211) {
      if (total !== 0) {
        descuentos.push({ codigo: codStr, descripcion, cantidad: Math.abs(cantidad), base: Math.abs(base), total: Math.abs(total) })
      }
    } else if (codNum === 5007 || codNum === 7004) {
      if (total !== 0) {
        descuentos.push({
          codigo: codStr,
          descripcion: descripcionDescuentoNormalizada(codNum, descripcion, legajo),
          cantidad: Math.abs(cantidad),
          base: Math.abs(base),
          total: Math.abs(total),
        })
      }
    } else if (codNum >= 1 && codNum < 4000) {
      if (total > 0) {
        haberes.push({ codigo: codStr, descripcion, cantidad, base, total })
        if (esConceptoNoRemunerativo(codNum, descripcion, m)) {
          totalHaberesNoRem += total
        } else {
          totalHaberesRem += total
        }
      }
    } else if ((codNum >= 5000 && codNum < 5800) || [7001, 7002, 7003, 7015].includes(codNum)) {
      if (total > 0) {
        descuentos.push({ codigo: codStr, descripcion: descripcionDescuentoNormalizada(codNum, descripcion, legajo), cantidad, base, total })

        if (codNum === 5001 || codNum === 5003) segSocTrabajador += total
        if (codNum === 5005 || codNum === 5006) inssjpTrabajador += total
        if (codNum === 5007 || codNum === 5020 || codNum === 5022) osTrabajador += total
      }
    } else if (codNum >= 9910 && codNum <= 9999) {
      const descripcionNormalizada = descripcion.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
      const esSeguroCct = /\bCCT\b|SEGURO.{0,30}CONVENIO COLECTIVO|CONVENIO COLECTIVO.{0,30}SEGURO/.test(descripcionNormalizada)
      const ffep = codNum === 9910 && opcionesConceptos.incluirFFEP && !ffepAgregado
        ? Number(opcionesConceptos.valorFFEP) || 0
        : 0
      const totalContribucion = esSeguroCct
        ? Number(opcionesConceptos.valorSeguroCCT) || 0
        : total + ffep
      if (codNum !== 9911 && totalContribucion > 0) {
        contribucionesEmpleador.push({ codigo: codStr, descripcion, cantidad, base, total: totalContribucion })
        if (ffep > 0) ffepAgregado = true
      }
      if (codNum !== 9911 && /CONTRIBUCION.*(JUBILACION|SIPA)|(JUBILACION|SIPA).*CONTRIBUCION/.test(descripcionNormalizada)) {
        segSocEmpleador += total
      }
      if (codNum === 9912) osEmpleador += total
      if (codNum === 9910) artEmpleador += total + ffep
      if (esSeguroCct) cctEmpleador += totalContribucion
      if (codNum === 9913) scvoEmpleador += total
    }
  })

  const baseTotalHaberes = Number((totalHaberesRem + totalHaberesNoRem).toFixed(2))
  const contribucionObraSocial = contribucionesEmpleador.find((concepto) => Number(concepto.codigo) === 9912)
  if (contribucionObraSocial) {
    contribucionObraSocial.base = baseTotalHaberes
    contribucionObraSocial.total = Number((baseTotalHaberes * 0.06).toFixed(2))
    osEmpleador = contribucionObraSocial.total
  }

  const contribucionArt = contribucionesEmpleador.find((concepto) => Number(concepto.codigo) === 9910)
  if (contribucionArt) {
    const artPura = Number((baseTotalHaberes * 0.0272).toFixed(2))
    const montoFinalART = opcionesConceptos.incluirFFEP
      ? Number((artPura + Number(opcionesConceptos.valorFFEP || 0)).toFixed(2))
      : artPura
    contribucionArt.base = artPura
    contribucionArt.total = montoFinalART
    artEmpleador = montoFinalART
  }

  if (movs.some((movimiento) => Number(movimiento.CO_CODIGO) === 9911)) {
    const categoria = [
      empleadoDBF?.CATEGORIA,
      empleadoDBF?.Categoria,
      empleadoDBF?.CATEGORIA_NOMBRE,
      empleadoDBF?.EM_DESCCAT,
      empleadoDBF?.EM_CATEGORIA,
      empleadoDBF?.EM_CATEGOR,
    ].filter(Boolean).join(' ').toUpperCase()
    const periodo = String(opcionesConceptos.periodo || '').toUpperCase()
    const periodoEsQuincenalOVacaciones = ['1°Q', '2°Q', '1ºQ', '2ºQ', 'QUINCENA', 'VACACION']
      .some((texto) => periodo.includes(texto))
    const esMensual = movs.some((movimiento) => Number(movimiento.CO_CODIGO) === 201) ||
      categoria.includes('MENSUAL') ||
      categoria.includes('ADMINISTRATIVO') ||
      categoria.includes('SUPERVISOR') ||
      !periodoEsQuincenalOVacaciones
    const conceptoVac = movs.find((movimiento) =>
      Number(movimiento.CO_CODIGO) === 331 && Math.abs(Number(movimiento.MV_TOTALPE || 0)) > 0
    )
    const diasVacaciones = Number(conceptoVac?.MV_CANTIDA) > 0
      ? Number(conceptoVac.MV_CANTIDA)
      : 0
    const diasSueldo = movs
      .filter((movimiento) => [201, 203].includes(Number(movimiento.CO_CODIGO)))
      .reduce((acumulado, movimiento) => acumulado + (Number(movimiento.MV_CANTIDA) || 0), 0)
    let detraer = 3501.84

    if (diasVacaciones > 0) {
      detraer = Number(((7003.68 / 25) * diasVacaciones).toFixed(2))
    } else if (esMensual) {
      detraer = diasSueldo > 0 && diasSueldo < 30
        ? Number(((7003.68 / 30) * diasSueldo).toFixed(2))
        : 7003.68
    }

    const base18 = Math.max(0, totalHaberesRem - detraer)
    const previsional = Number((base18 * 0.1077).toFixed(2))
    const pami = Number((base18 * 0.0159).toFixed(2))
    const fne = Number((base18 * 0.0094).toFixed(2))
    const asigFam = Number((base18 * 0.047).toFixed(2))
    const totalContribucion18 = previsional + pami + fne + asigFam

    contribucionesEmpleador.push({
      codigo: '9911',
      descripcion: conceptosMap['9911'] || 'Contribución Jubilación / SIPA',
      cantidad: 1,
      base: base18,
      total: totalContribucion18,
    })
    segSocEmpleador += totalContribucion18
  }

  const totalHab = totalHaberesRem + totalHaberesNoRem
  const existeConceptoAsimra = movs.some((movimiento) => Number(movimiento.CO_CODIGO) === 7003)
  const cuotaSindical = obtenerCuotaSindical(legajo, existeConceptoAsimra ? 7003 : 5900)
  const esAporteSolidario = [70, 74].includes(Number(legajo))
  const periodoLiquidacion = String(opcionesConceptos.periodo || '').toUpperCase()
  const esLiquidacionVacaciones = periodoLiquidacion.includes('VACACION') ||
    periodoLiquidacion.includes('VACAC') ||
    movs.some((movimiento) => Number(movimiento.CO_CODIGO) === 331)
  const movimientoAporteSolidario = esAporteSolidario
    ? movs.find((movimiento) => Number(movimiento.CO_CODIGO) === 7015)
    : undefined
  const baseVacacionesYAntiguedad = movs
    .filter((movimiento) => [331, 380].includes(Number(movimiento.CO_CODIGO)))
    .reduce((acumulado, movimiento) =>
      acumulado + Math.abs(Number(movimiento.MV_TOTALPE || movimiento.MV_VALORPE || 0)), 0)
  const montoAporteSolidarioVacaciones = baseVacacionesYAntiguedad > 0
    ? Number((baseVacacionesYAntiguedad * 0.02).toFixed(2))
    : 0
  const cuotaSindicatoExtraida = movimientoAporteSolidario
    ? esLiquidacionVacaciones && montoAporteSolidarioVacaciones > 0
      ? montoAporteSolidarioVacaciones
      : Math.abs(Number(movimientoAporteSolidario.MV_TOTALPE) || 0)
    : esAporteSolidario
      ? esLiquidacionVacaciones ? 0 : totalHaberesRem * 0.02
      : totalHab * cuotaSindical.porcentaje
  if (opcionesConceptos.incluirSeguroAsimra) {
    const valorSeguroAsimra = Number(opcionesConceptos.valorSeguroAsimra) || 0
    contribucionesEmpleador.push({
      codigo: '7004',
      descripcion: 'Seguro ASIMRA',
      cantidad: 1,
      base: 1,
      total: valorSeguroAsimra,
    })
    asimraEmpleador = valorSeguroAsimra
  }

  const subtotalContribucionesEmpleador =
    segSocEmpleador + osEmpleador + inssjpEmpleador + artEmpleador + cctEmpleador + asimraEmpleador + scvoEmpleador

  const codigosRetencionesForzadas = new Set([5001, 5003, 5005, 5006, 5020, 5022, 5900, 7003, 7015])
  const descuentosNormalizados = descuentos.filter((descuento) => !codigosRetencionesForzadas.has(Number(descuento.codigo)))
  const agregarRetencionForzada = (codigo: string, descripcion: string, porcentaje: number, base: number) => {
    if (base <= 0) return
    descuentosNormalizados.push({ codigo, descripcion, cantidad: porcentaje, base, total: base * porcentaje })
  }

  agregarRetencionForzada('5001', 'Jubilación 11%', 0.11, totalHaberesRem)
  agregarRetencionForzada('5005', 'Ley 19032 3%', 0.03, totalHaberesRem)
  agregarRetencionForzada('5020', 'Obra Social 3%', 0.03, totalHab)
  if (movimientoAporteSolidario || (esAporteSolidario && esLiquidacionVacaciones && montoAporteSolidarioVacaciones > 0)) {
    descuentosNormalizados.push({
      codigo: '7015',
      descripcion: conceptosMap['7015'] ||
        movimientoAporteSolidario?.CO_DESCRI ||
        movimientoAporteSolidario?.CO_DESCRIP ||
        cuotaSindical.descripcion ||
        'Aporte Solidario UOM',
      cantidad: esLiquidacionVacaciones
        ? cuotaSindical.porcentaje
        : Number(movimientoAporteSolidario?.MV_CANTIDA) || cuotaSindical.porcentaje,
      base: esLiquidacionVacaciones && montoAporteSolidarioVacaciones > 0
        ? baseVacacionesYAntiguedad
        : esLiquidacionVacaciones
          ? Math.abs(Number(movimientoAporteSolidario?.MV_VALORPE) || 0)
          : totalHaberesRem,
      total: cuotaSindicatoExtraida,
    })
  } else if (!esLiquidacionVacaciones) {
    agregarRetencionForzada(
      existeConceptoAsimra ? '7003' : '5900',
      cuotaSindical.descripcion,
      cuotaSindical.porcentaje,
      esAporteSolidario ? totalHaberesRem : totalHab,
    )
  }

  const esVacacionesAporteSolidario = periodoLiquidacion.includes('VACAC') ||
    movs.some((movimiento) =>
      Number(movimiento.CO_CODIGO) === 331 && Number(movimiento.MV_TOTALPE || movimiento.MV_VALORPE || 0) > 0
    )
  if (esVacacionesAporteSolidario) {
    const baseVacacionesYAntiguedad = movs
      .filter((movimiento) => [331, 380].includes(Number(movimiento.CO_CODIGO)))
      .reduce((acumulado, movimiento) =>
        acumulado + Math.abs(Number(movimiento.MV_TOTALPE || movimiento.MV_VALORPE || 0)), 0)
    const calculoAporteSolidario = baseVacacionesYAntiguedad > 0
      ? Number((baseVacacionesYAntiguedad * 0.02).toFixed(2))
      : 0
    const indiceAporteSolidario = descuentosNormalizados.findIndex(
      (descuento) => Number(descuento.codigo) === 7015
    )

    if (indiceAporteSolidario >= 0) {
      descuentosNormalizados[indiceAporteSolidario].base = baseVacacionesYAntiguedad
      descuentosNormalizados[indiceAporteSolidario].total = calculoAporteSolidario
    } else if (calculoAporteSolidario > 0) {
      descuentosNormalizados.push({
        codigo: '7015',
        descripcion: conceptosMap['7015'] || 'APORTE SOLIDARIO UOM',
        cantidad: cuotaSindical.porcentaje,
        base: baseVacacionesYAntiguedad,
        total: calculoAporteSolidario,
      })
    }
  }

  segSocTrabajador = totalHaberesRem * 0.11
  inssjpTrabajador = totalHaberesRem * 0.03
  osTrabajador = totalHab * 0.03
  const totalDesc = descuentosNormalizados.reduce((suma, descuento) => suma + descuento.total, 0)
  const basicoConvenio = Number(empleadoDBF?.CATEGORIA_BASICO ?? empleadoDBF?.EM_BASICO ?? empleadoDBF?.EM_SUELDO) || totalHab

  return {
    fechaPago,
    lugarPago,
    haberes: haberes.sort((a, b) => Number(a.codigo) - Number(b.codigo)),
    descuentos: descuentosNormalizados.sort((a, b) => Number(a.codigo) - Number(b.codigo)),
    totalHaberesRemunerativos: totalHaberesRem,
    totalHaberesNoRemunerativos: totalHaberesNoRem,
    totalHaberes: totalHab,
    totalDescuentos: totalDesc,
    netoAPercibir: totalHab - totalDesc,
    sueldoBruto: totalHab,
    basicoConvenio,
    etiquetaCuotaSindicato: cuotaSindical.descripcion,
    fechaIngresoEmpleado: formatearFechaVisual(fechaIngreso),
    fechaIngresoReconocidaEmpleado: formatearFechaVisual(fechaIngresoReconocida),
    subtotalContribucionesEmpleador,
    costoTotalEmpleador: totalHab + subtotalContribucionesEmpleador,
    contribucionesEmpleador,
    cuotaSindicato: cuotaSindicatoExtraida,
    cargasSociales: {
      seguridadSocial: { trabajador: segSocTrabajador, empleador: segSocEmpleador, total: segSocTrabajador + segSocEmpleador },
      obraSocial: { trabajador: osTrabajador, empleador: osEmpleador, total: osTrabajador + osEmpleador },
      inssjp: { trabajador: inssjpTrabajador, empleador: inssjpEmpleador, total: inssjpTrabajador + inssjpEmpleador },
      art: { trabajador: 0, empleador: artEmpleador, total: artEmpleador },
      scvo: { trabajador: 0, empleador: scvoEmpleador, total: scvoEmpleador }
    }
  }
}