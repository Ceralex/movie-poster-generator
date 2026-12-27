// Wraps one JPEG in a single-page PDF, centred. Page size and margin are in points (1/72 in).
export function jpegToPdf(jpeg, { pxWidth, pxHeight, pageWidth, pageHeight, margin }) {
  const height = pageHeight - 2 * margin
  const width = (height * pxWidth) / pxHeight
  const draw = `q ${width.toFixed(2)} 0 0 ${height.toFixed(2)} ${((pageWidth - width) / 2).toFixed(2)} ${margin} cm /Im Do Q`

  const parts = []
  const offsets = []
  let length = 0
  const add = part => {
    const bytes = typeof part === 'string' ? new TextEncoder().encode(part) : part
    parts.push(bytes)
    length += bytes.length
  }
  const object = (...body) => {
    offsets.push(length)
    add(`${offsets.length} 0 obj\n`)
    body.forEach(add)
    add('\nendobj\n')
  }

  add('%PDF-1.4\n')
  object('<< /Type /Catalog /Pages 2 0 R >>')
  object('<< /Type /Pages /Kids [3 0 R] /Count 1 >>')
  object(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Contents 4 0 R /Resources << /XObject << /Im 5 0 R >> >> >>`)
  object(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`)
  object(
    `<< /Type /XObject /Subtype /Image /Width ${pxWidth} /Height ${pxHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`,
    jpeg,
    '\nendstream',
  )
  const xref = length
  add(`xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n`)
  for (const offset of offsets) add(`${String(offset).padStart(10, '0')} 00000 n \n`)
  add(`trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`)
  return new Blob(parts, { type: 'application/pdf' })
}
