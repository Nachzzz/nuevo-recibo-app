import { DatosReciboProcesados, OpcionesConceptosRecibo, debeIncluirConceptoOpcional, calcularAniosAntiguedad, esConceptoNoRemunerativo, formatearFechaVisual } from '../utils/reciboMapper'
import { numeroALetras } from '../utils/numeroALetras'

export interface DatosDepositoSocial {
  fechaPagoSueldo: string
  fechaUltimoPago: string
  periodoPagado: string
  bancoPagoAportes: string
  bancoPagoHaberes: string
}

interface Props {
  empresa: any
  empleado: any
  liquidacion: any
  datos: DatosReciboProcesados
  datosDeposito?: DatosDepositoSocial
  mostrarCodigo?: boolean
  opcionesConceptos: OpcionesConceptosRecibo
}

const fmt = (valor: number) =>
  valor.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const formatearCantidad = (valor: number) =>
  valor > 0
    ? Number.isInteger(valor)
      ? valor.toLocaleString('es-AR')
      : `${(valor * 100).toLocaleString('es-AR', { maximumFractionDigits: 2 })}%`
    : '-'

function detectarCuitEmpresa(empresa: any): string {
  if (!empresa) return 'S/D'
  for (const key of Object.keys(empresa)) {
    const k = key.toLowerCase()
    if (k.includes('cuit') || k.includes('rut') || k.includes('cui') || k.includes('identif')) {
      if (empresa[key]) return String(empresa[key]).trim()
    }
  }
  for (const val of Object.values(empresa)) {
    const s = String(val).replace(/\D/g, '')
    if (s.length === 11 && (s.startsWith('20') || s.startsWith('23') || s.startsWith('27') || s.startsWith('30') || s.startsWith('33'))) {
      return String(val).trim()
    }
  }
  return 'S/D'
}

function obtenerDomicilioFiscalEmpresa(empresa: any) {
  if (!empresa) return { direccion: '', cp: '', partido: '', provincia: '' }

  const calle = String(empresa.EM_CALLE || '').trim()
  const numero = String(empresa.EM_NUMERO || '').trim()
  const piso = empresa.EM_PISO ? `Piso ${String(empresa.EM_PISO).trim()}` : ''
  const dpto = empresa.EM_APTO ? `Dpto ${String(empresa.EM_APTO).trim()}` : ''
  const direccion = [calle, numero, piso, dpto].filter(Boolean).join(' ')

  let cp = ''
  for (const k of ['EM_CPOSTAL', 'EM_CP', 'EM_CODPOST', 'CPOSTAL', 'CP']) {
    if (empresa[k]) {
      cp = String(empresa[k]).trim()
      break
    }
  }

  let partido = ''
  for (const k of ['EM_PARTIDO', 'EM_LOCALID', 'EM_CIUDAD', 'EM_LOCAL', 'EM_SECCPOL', 'PARTIDO']) {
    if (empresa[k]) {
      partido = String(empresa[k]).trim()
      break
    }
  }

  let provincia = ''
  if (empresa.PROVINCIA_NOMBRE) {
    provincia = String(empresa.PROVINCIA_NOMBRE).trim()
  } else {
    for (const k of ['EM_PROVINC', 'EM_PROV', 'PROVINCIA']) {
      if (empresa[k]) {
        provincia = String(empresa[k]).trim()
        break
      }
    }
  }

  return { direccion, cp, partido, provincia }
}

// --- Generador Matemático del Gráfico SVG Mejorado ---
function GraficoCargasSVG({ sueldoNeto, seguridadSocialEmpleador, costoSindical, obraSocial }: { sueldoNeto: number, seguridadSocialEmpleador: number, costoSindical: number, obraSocial: number }) {
  const importes = [
    { name: 'Sueldo Neto', importe: sueldoNeto, color: '#4f81bd' },
    { name: 'Seg. Social Empl.', importe: seguridadSocialEmpleador, color: '#c0504d' },
    { name: 'Costo Sindical', importe: costoSindical, color: '#9bbb59' },
    { name: 'Obra Social', importe: obraSocial, color: '#8064a2' },
  ]
  const totalImportes = importes.reduce((total, item) => total + Math.max(0, item.importe), 0)
  const data = importes
    .map(item => ({ ...item, value: totalImportes > 0 ? (Math.max(0, item.importe) / totalImportes) * 100 : 0 }))
    .filter(item => item.value > 0)

  // Tamaño aumentado a 145px
  const size = 145
  const radius = size / 2
  let cumulativePercent = 0

  function getCoords(percent: number) {
    const x = Math.cos(2 * Math.PI * percent) * radius
    const y = Math.sin(2 * Math.PI * percent) * radius
    return [x, y]
  }

  return (
    <div className="flex flex-col items-center gap-1">
      <div className="flex flex-wrap justify-center gap-x-2 gap-y-0.5 text-[7px] leading-tight">
        {importes.map(item => (
          <span key={item.name} className="inline-flex items-center gap-0.5 whitespace-nowrap">
            <span className="inline-block h-1.5 w-1.5" style={{ backgroundColor: item.color }} />
            {item.name}
          </span>
        ))}
      </div>
      <svg
        viewBox={`0 0 ${size} ${size}`}
        width={size}
        height={size}
        style={{ transform: 'rotate(-90deg)', margin: '0 auto', display: 'block' }}
        className="drop-shadow-sm"
      >
        {data.map(slice => {
          if (slice.value >= 99.999) {
            return (
              <g key={slice.name}>
                <circle cx={radius} cy={radius} r={radius} fill={slice.color} />
                <text
                  x={radius}
                  y={radius}
                  fill="#000000"
                  fontSize="11"
                  fontWeight="900"
                  textAnchor="middle"
                  dominantBaseline="central"
                  transform={`rotate(90, ${radius}, ${radius})`}
                  style={{ paintOrder: 'stroke', stroke: '#ffffff', strokeWidth: '3px', strokeLinejoin: 'round' }}
                >
                  {slice.name} 100%
                </text>
              </g>
            )
          }

          const [startX, startY] = getCoords(cumulativePercent / 100)
          const midPercent = (cumulativePercent + slice.value / 2) / 100
          cumulativePercent += slice.value
          const [endX, endY] = getCoords(cumulativePercent / 100)

          const largeArcFlag = slice.value > 50 ? 1 : 0
          const pathData = [
            `M ${radius} ${radius}`,
            `L ${radius + startX} ${radius + startY}`,
            `A ${radius} ${radius} 0 ${largeArcFlag} 1 ${radius + endX} ${radius + endY}`,
            'Z'
          ].join(' ')

          // Alejar el texto hacia los bordes (0.72) para dar más espacio a las porciones chicas
          const labelX = radius + Math.cos(2 * Math.PI * midPercent) * (radius * 0.72)
          const labelY = radius + Math.sin(2 * Math.PI * midPercent) * (radius * 0.72)

          return (
            <g key={slice.name}>
              <path d={pathData} fill={slice.color} stroke="#ffffff" strokeWidth="1.5" />

              {/* Umbral bajado a 5% para asegurar que se impriman todas las etiquetas relevantes */}
              {slice.value > 5 && (
                <text
                  x={labelX}
                  y={labelY - 5}
                  fill="#000000" // Texto negro
                  fontSize="9" // Más grande
                  fontWeight="900" // Extra Bold
                  textAnchor="middle"
                  dominantBaseline="central"
                  transform={`rotate(90, ${labelX}, ${labelY})`}
                  // Borde blanco por detrás del texto para contraste perfecto
                  style={{ paintOrder: 'stroke', stroke: '#ffffff', strokeWidth: '3px', strokeLinejoin: 'round' }}
                >
                  <tspan x={labelX} dy="0">{slice.name}</tspan>
                  <tspan x={labelX} dy="11">{Math.round(slice.value)}%</tspan>
                </text>
              )}
            </g>
          )
        })}
      </svg>
    </div>
  )
}
// -----------------------------------------------------------

export function ReciboImprimible({ empresa, empleado, liquidacion, datos, datosDeposito, mostrarCodigo = true, opcionesConceptos }: Props) {
  const tipoLiquidacion = String(liquidacion?.IN_ABREVIA || liquidacion?.IN_DESCRIP || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase()
  const esSA = tipoLiquidacion === 'SA' || tipoLiquidacion.trim() === 'SA' || tipoLiquidacion.includes('SIN APORTES')
  const nombreEmpresa = String(empresa?.EM_NOMBRE || '').trim()
  const cuitEmpresa = detectarCuitEmpresa(empresa)
  const { direccion, cp, partido, provincia } = obtenerDomicilioFiscalEmpresa(empresa)

  const ape = [empleado?.EM_APE1, empleado?.EM_APE2].filter(Boolean).map((s: string) => String(s).trim()).join(' ')
  const nom = [empleado?.EM_NOM1, empleado?.EM_NOM2].filter(Boolean).map((s: string) => String(s).trim()).join(' ')
  const nombreEmpleado = `${ape}, ${nom}`
  const cuilEmpleado = empleado?.EM_CUIL || 'S/D'
  const legajo = String(empleado?.EM_CODIGO || '').trim()
  const clavesCategoria = ['CATEGORIA_NOMBRE', 'EM_DESCCAT', 'EM_CATEGORIA', 'EM_CATEGOR', 'EM_CATEG', 'CATEGORIA', 'CALIFICACION', 'EM_CALIFIC', 'EM_CODCAT', 'EM_CODCATE']
  const claveCategoria = clavesCategoria.find((clave) => empleado?.[clave] !== undefined && empleado?.[clave] !== null && String(empleado[clave]).trim() !== '')
  const categoriaDinamica = (claveCategoria ? empleado[claveCategoria] : undefined) ?? Object.entries(empleado || {}).find(([clave, valor]) =>
    /(CATEG|CALIFIC)/i.test(clave) && valor !== undefined && valor !== null && String(valor).trim() !== ''
  )?.[1]
  const categoriaEmpleado = String(categoriaDinamica ?? '').trim() || 'S/D'
  const categoriaNormalizada = categoriaEmpleado.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
  const etiquetaSueldoBasico = esSA || categoriaNormalizada.includes('GERENTE')
    ? 'Sueldo Básico'
    : 'Básico de Convenio'
  if (import.meta.env.DEV) {
    console.debug('[RECIBO] Diagnóstico completo de categoría:', { empleado, campoCategoria: claveCategoria || 'propiedad dinámica', categoria: categoriaEmpleado })
  }

  const fechaIngreso = formatearFechaVisual(datos.fechaIngresoEmpleado)
  const fechaIngresoReconocida = String(datos.fechaIngresoReconocidaEmpleado || '-')
  const antiguedad = calcularAniosAntiguedad(datos.fechaIngresoEmpleado, liquidacion?.IN_FECHA)

  const letras = numeroALetras(datos.netoAPercibir)
  const letrasFormateadas = letras.charAt(0).toUpperCase() + letras.slice(1)

  const sueldoNeto = datos.netoAPercibir
  const basicoConvenio = datos.basicoConvenio
  const seguridadSocialEmpleador = datos.cargasSociales.seguridadSocial.empleador
  const costoSindical = datos.cuotaSindicato
  const obraSocial = datos.cargasSociales.obraSocial.total

  console.debug('[RECIBO] Valores para gráfico de composición:', {
    legajo,
    sueldoNeto,
    seguridadSocialEmpleador,
    costoSindical,
    obraSocial,
  })

  // Cálculo de la cuota sindical del 2% sobre el total de haberes brutos
  const cuotaSindicato = datos.cuotaSindicato

  const haberesRemunerativos = datos.haberes.filter((concepto) => {
    const codigo = Number(concepto.codigo)
    return !esConceptoNoRemunerativo(codigo, concepto.descripcion, undefined, opcionesConceptos.perfil)
  })
  const haberesNoRemunerativos = datos.haberes.filter((concepto) => {
    const codigo = Number(concepto.codigo)
    return esConceptoNoRemunerativo(codigo, concepto.descripcion, undefined, opcionesConceptos.perfil)
  })

  const renderFilaConcepto = (concepto: typeof datos.haberes[number], indice: number, esDescuento = false) => (
    <tr key={`${esDescuento ? 'd' : 'h'}-${indice}`}>
      {mostrarCodigo && <td className="p-1 font-mono text-center text-gray-600 border-r border-gray-200">{concepto.codigo}</td>}
      <td className="p-1 border-r border-gray-200">
        {concepto.descripcion.split('\n').map((linea, indiceLinea) => (
          <span
            key={indiceLinea}
            className={indiceLinea === 1 ? "block text-[10px] font-bold mt-0.5" : "block"}
          >
            {linea}
          </span>
        ))}
      </td>
      <td className="p-1 text-right font-mono border-r border-gray-200">
        {Number(concepto.codigo) === 380
          ? formatearCantidad(concepto.cantidad).replace('%', '')
          : formatearCantidad(concepto.cantidad)}
      </td>
      <td className="p-1 text-right font-mono text-black border-r border-gray-200">{esDescuento ? '-' : `$${fmt(concepto.total)}`}</td>
      <td className="p-1 text-right font-mono font-medium">{esDescuento ? `$${fmt(concepto.total)}` : '-'}</td>
    </tr>
  )

  return (
    <div
      id="area-recibo"
      className="bg-white text-black p-6 max-w-[800px] mx-auto font-sans text-[11px] leading-tight border border-slate-300 shadow-2xl [print-color-adjust:exact] [-webkit-print-color-adjust:exact]"
    >
      <table className="w-full border border-black mb-2" style={{ tableLayout: 'fixed' }}>
        <tbody>
          <tr>
            <td className="p-2.5 align-top" style={{ width: '75%' }}>
              <div className="text-sm font-black uppercase tracking-wide">{nombreEmpresa}</div>
              <div className="text-[11px] font-medium text-gray-800 mt-0.5">CUIT: {cuitEmpresa}</div>
              <div className="text-[11px] text-gray-700">
                Dirección: {direccion || 'S/D'} {cp ? `— CP: ${cp}` : ''}
              </div>
              {(partido || provincia) && (
                <div className="text-[11px] text-gray-700">
                  {partido ? `Partido / Localidad: ${partido}` : ''}
                  {partido && provincia ? ' — ' : ''}
                  {provincia ? `Provincia: ${provincia}` : ''}
                </div>
              )}
            </td>
            <td className="p-2.5 text-right align-top" style={{ width: '25%' }}>
              <span className="inline-block border border-black px-2 py-1 text-[9px] font-bold uppercase bg-gray-100">
                Original - Trabajador
              </span>
            </td>
          </tr>
        </tbody>
      </table>

      <div className="border border-black mb-2">
        <div className="bg-gray-100 border-b border-black px-2 py-1 text-[9px] font-bold uppercase tracking-wide">
          DATOS DEL EMPLEADO Y LIQUIDACIÓN
        </div>
        <table className="w-full border-collapse" style={{ tableLayout: 'fixed' }}>
          <tbody>
            <tr className="border-b border-gray-300">
              <td className="p-1.5 border-r border-gray-300 align-top" style={{ width: '35%' }}>
                <span className="block text-[8px] text-gray-500 uppercase font-bold">Empleado</span>
                <span className="font-bold text-[11px]">{nombreEmpleado}</span>
              </td>
              <td className="p-1.5 border-r border-gray-300 align-top" style={{ width: '22%' }}>
                <span className="block text-[8px] text-gray-500 uppercase font-bold">CUIL</span>
                <span className="font-bold text-[11px]">{cuilEmpleado}</span>
              </td>
              <td className="p-1.5 border-r border-gray-300 align-top text-[10px]" style={{ width: '28%' }}>
                <div>
                  <span className="block text-[8px] text-gray-500 uppercase font-bold">Fecha de Ingreso</span>
                  <span className="font-semibold">{fechaIngreso}</span>
                </div>
                <div className="mt-0.5">
                  <span className="block text-[8px] text-gray-500 uppercase font-bold">Fecha de Ingreso Reconocida</span>
                  <span className="block font-semibold">{fechaIngresoReconocida}</span>
                </div>
                <div className="mt-0.5">
                  <span className="block text-[8px] text-gray-500 uppercase font-bold">Antigüedad</span>
                  <span className="block font-semibold">{antiguedad} {antiguedad === 1 ? 'año' : 'años'}</span>
                </div>
              </td>
              <td className="p-1.5 align-top" style={{ width: '15%' }}>
                <span className="block text-[8px] text-gray-500 uppercase font-bold">Legajo</span>
                <span className="font-bold text-[11px]">{legajo}</span>
              </td>
            </tr>
            <tr className="border-b border-gray-300">
              <td className="p-1.5 border-r border-gray-300 align-top" style={{ width: '35%' }}>
                <span className="block text-[8px] text-gray-500 uppercase font-bold">Liquidación</span>
                <span className="font-semibold">{liquidacion?.IN_DESCRIP || 'MENSUAL'}</span>
              </td>
              <td className="p-1.5 border-r border-gray-300 align-top" style={{ width: '40%' }}>
                <span className="block text-[8px] text-gray-500 uppercase font-bold">Categoría</span>
                <span className="font-semibold">{categoriaEmpleado}</span>
              </td>
              <td className="p-1.5 align-top" style={{ width: '25%' }}>
                <span className="block text-[8px] text-gray-500 uppercase font-bold">{etiquetaSueldoBasico}</span>
                <span className="font-semibold">${fmt(basicoConvenio)}</span>
              </td>
            </tr>
            <tr className="bg-gray-50/70">
              <td className="p-1.5 border-r border-gray-300 align-top">
                <span className="block text-[8px] text-gray-600 uppercase font-bold">Fecha Pago Aportes</span>
                <span className="font-medium text-[10px]">{datosDeposito?.fechaUltimoPago || '-'}</span>
              </td>
              <td className="p-1.5 border-r border-gray-300 align-top">
                <span className="block text-[8px] text-gray-600 uppercase font-bold">Período Depositado</span>
                <span className="font-medium text-[10px]">{datosDeposito?.periodoPagado || '-'}</span>
              </td>
              <td className="p-1.5 align-top" colSpan={2}>
                <span className="block text-[8px] text-gray-600 uppercase font-bold">Lugar de Pago Aportes</span>
                <span className="font-medium text-[10px] truncate block">{opcionesConceptos.bancoPagoAportes || datosDeposito?.bancoPagoAportes || '-'}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div className="border border-black mb-2">
        <table className="w-full border-collapse text-[10px]" style={{ tableLayout: 'fixed' }}>
          <tbody>
            <tr className="bg-[#2f5597] text-white border-b border-black">
              <td className="p-1.5 text-center font-bold uppercase" colSpan={3}>
                Costo Total Empleador
              </td>
              <td className="p-1.5 text-right font-bold" style={{ width: '20%' }}>
                ${fmt(datos.costoTotalEmpleador)}
              </td>
            </tr>
            <tr className="bg-[#595959] text-white border-b border-black text-[9px] uppercase">
              <th className="p-1 text-left" style={{ width: '52%' }}>Concepto</th>
              <th className="p-1 text-right" style={{ width: '13%' }}>Unidad</th>
              <th className="p-1 text-right" style={{ width: '15%' }}>Base</th>
              <th className="p-1 text-right" style={{ width: '20%' }}>Monto</th>
            </tr>
            {datos.contribucionesEmpleador
              .filter((concepto) => Number(concepto.total) > 0)
              .filter((concepto) => esSA
                ? ![9911, 9912].includes(Number(concepto.codigo)) &&
                  !/SIPA|OBRA SOCIAL/.test(concepto.descripcion.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()) &&
                  [9910, 9913].includes(Number(concepto.codigo))
                : debeIncluirConceptoOpcional(concepto.codigo, concepto.descripcion, opcionesConceptos))
              .slice().sort((a, b) => Number(a.codigo) - Number(b.codigo)).map((concepto, indice) => (
              <tr key={`contribucion-empleador-${concepto.codigo}-${indice}`} className="border-b border-gray-200">
                <td className="p-1">{concepto.descripcion}</td>
                <td className="p-1 text-right font-mono">{formatearCantidad(concepto.cantidad)}</td>
                <td className="p-1 text-right font-mono text-[#2f5597]">{Number(concepto.codigo) === 9914 ? '-' : fmt(concepto.base)}</td>
                <td className="p-1 text-right font-mono">{fmt(concepto.total)}</td>
              </tr>
            ))}
            <tr className="bg-[#d9e7f2]">
              <td className="p-1.5 text-center font-bold uppercase" colSpan={3}>
                Subtotal Contribuciones Empleador
              </td>
              <td className="p-1.5 text-right font-bold">${fmt(datos.subtotalContribucionesEmpleador)}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div className="border border-black min-h-[270px] flex flex-col justify-between mb-2">
        <table className="w-full border-collapse" style={{ tableLayout: 'fixed' }}>
          <thead>
            <tr className="border-b border-black bg-gray-100 text-[10px]">
              {mostrarCodigo && <th className="p-1.5 text-center border-r border-gray-300" style={{ width: '12%' }}>Código</th>}
              <th className="p-1.5 text-left border-r border-gray-300" style={{ width: mostrarCodigo ? '42%' : '54%' }}>Concepto</th>
              <th className="p-1.5 text-right border-r border-gray-300" style={{ width: '10%' }}>Unidades</th>
              <th className="p-1.5 text-right border-r border-gray-300" style={{ width: '18%' }}>Haberes</th>
              <th className="p-1.5 text-right" style={{ width: '18%' }}>Descuentos</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200 text-[11px]">
            <tr className="bg-gray-100">
              <td colSpan={mostrarCodigo ? 5 : 4} className="p-1 text-center text-[9px] font-bold uppercase">Remunerativo</td>
            </tr>
            {haberesRemunerativos.map((concepto, indice) => renderFilaConcepto(concepto, indice))}
            <tr className="bg-gray-100">
              <td colSpan={mostrarCodigo ? 5 : 4} className="p-1 text-center text-[9px] font-bold uppercase">No Remunerativo</td>
            </tr>
            {haberesNoRemunerativos.map((concepto, indice) => renderFilaConcepto(concepto, indice))}
            <tr className="bg-gray-100">
              <td colSpan={mostrarCodigo ? 5 : 4} className="p-1 text-center text-[9px] font-bold uppercase">Descuentos</td>
            </tr>
            {datos.descuentos.map((concepto, indice) => renderFilaConcepto(concepto, indice, true))}
          </tbody>
        </table>
      </div>

      <table className="w-full border border-black mb-2 bg-gray-50 text-[11px]" style={{ tableLayout: 'fixed' }}>
        <tbody>
          <tr>
            <td className="p-2 align-middle font-bold" style={{ width: '33%' }}>
              Total Haberes: ${fmt(datos.totalHaberes)}
            </td>
            <td className="p-2 align-middle font-bold text-center" style={{ width: '33%' }}>
              Total Descuentos: ${fmt(datos.totalDescuentos)}
            </td>
            <td className="p-2 align-middle text-right" style={{ width: '34%' }}>
              <span className="inline-block bg-black text-white px-2.5 py-1 rounded font-black text-xs">
                Neto a Percibir: ${fmt(datos.netoAPercibir)}
              </span>
            </td>
          </tr>
        </tbody>
      </table>

      <table className="w-full border border-black mb-2 bg-gray-50 text-[10px]" style={{ tableLayout: 'fixed' }}>
        <tbody>
          <tr>
            <td className="p-1.5 border-r border-gray-300" style={{ width: '25%' }}>
              <span className="block text-[8px] text-gray-500 uppercase font-bold">Remunerativo</span>
              <span className="font-bold">${fmt(datos.totalHaberesRemunerativos)}</span>
            </td>
            <td className="p-1.5 border-r border-gray-300" style={{ width: '25%' }}>
              <span className="block text-[8px] text-gray-500 uppercase font-bold">No Remunerativo</span>
              <span className="font-bold">${fmt(datos.totalHaberesNoRemunerativos)}</span>
            </td>
            <td className="p-1.5 border-r border-gray-300" style={{ width: '25%' }}>
              <span className="block text-[8px] text-gray-500 uppercase font-bold">Descuentos</span>
              <span className="font-bold">${fmt(datos.totalDescuentos)}</span>
            </td>
            <td className="p-1.5" style={{ width: '25%' }}>
              <span className="block text-[8px] text-gray-500 uppercase font-bold">{etiquetaSueldoBasico}</span>
              <span className="font-bold">${fmt(basicoConvenio)}</span>
            </td>
          </tr>
        </tbody>
      </table>

      <div className="border border-black p-2 mb-2 bg-gray-50 text-[10px]">
        Son: <span className="font-bold">{letrasFormateadas}</span>
        <div className="mt-1.5 pt-1.5 border-t border-gray-300 flex flex-wrap gap-x-6 gap-y-1">
          <span><span className="font-bold">Fecha de Pago:</span> {datos.fechaPago || datosDeposito?.fechaPagoSueldo || '-'}</span>
          <span><span className="font-bold">Lugar de Pago:</span> {opcionesConceptos.bancoPagoHaberes || datos.lugarPago || datosDeposito?.bancoPagoHaberes || '-'}</span>
        </div>
      </div>

      <div className="border border-black p-2.5 mb-3">
        <div className="text-[9px] font-bold uppercase border-b border-gray-300 pb-1 mb-1.5">
          DETALLE POR CATEGORÍA (CARGAS SOCIALES)
        </div>
        <table className="w-full" style={{ tableLayout: 'fixed' }}>
          <tbody>
            <tr>
              <td className="align-middle space-y-0.5 text-[10px]" style={{ width: '65%' }}>
                <div>
                  <span className="font-bold">Seguridad Social:</span> Total ${fmt(datos.cargasSociales.seguridadSocial.total)}
                  <span className="text-gray-600 ml-2">(Trab: ${fmt(datos.cargasSociales.seguridadSocial.trabajador)} | Empl: ${fmt(datos.cargasSociales.seguridadSocial.empleador)})</span>
                </div>
                <div>
                  <span className="font-bold">Obra Social:</span> Total ${fmt(datos.cargasSociales.obraSocial.total)}
                  <span className="text-gray-600 ml-2">(Trab: ${fmt(datos.cargasSociales.obraSocial.trabajador)} | Empl: ${fmt(datos.cargasSociales.obraSocial.empleador)})</span>
                </div>
                <div>
                  <span className="font-bold">INSSJP (PAMI):</span> Total ${fmt(datos.cargasSociales.inssjp.total)}
                  <span className="text-gray-600 ml-2">(Trab: ${fmt(datos.cargasSociales.inssjp.trabajador)} | Empl: ${fmt(datos.cargasSociales.inssjp.empleador)})</span>
                </div>
                {opcionesConceptos.incluirArt && (
                  <div>
                    <span className="font-bold">ART:</span> Total ${fmt(datos.cargasSociales.art.total)}
                  </div>
                )}
                {opcionesConceptos.incluirScvo && (
                  <div>
                    <span className="font-bold">SCVO:</span> Total ${fmt(datos.cargasSociales.scvo.total)}
                  </div>
                )}
                <div>
                  <span className="font-bold">{datos.etiquetaCuotaSindicato.toUpperCase()}:</span> Total ${fmt(cuotaSindicato)}
                </div>
              </td>
              <td className="text-center align-middle border-l border-gray-300 pl-2 py-1" style={{ width: '35%' }}>
                <GraficoCargasSVG
                  sueldoNeto={sueldoNeto}
                  seguridadSocialEmpleador={seguridadSocialEmpleador}
                  costoSindical={costoSindical}
                  obraSocial={obraSocial}
                />
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <table className="w-full mt-10" style={{ tableLayout: 'fixed' }}>
        <tbody>
          <tr>
            <td className="text-center align-top p-2" style={{ width: '50%' }}>
              <div className="border-t border-black pt-1 mx-auto w-48 font-bold text-[10px]">
                Firma del Empleador
              </div>
            </td>
            <td className="text-center align-top p-2" style={{ width: '50%' }}>
              <div className="border-t border-black pt-1 mx-auto w-48 font-bold text-[10px]">
                Firma del Empleado
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  )
}