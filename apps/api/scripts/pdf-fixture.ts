// A single blank page, generated locally. Keep private resumes out of CI.
export function samplePdf(size = 0) {
  let text = '%PDF-1.4\n';
  const entries = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 600] /Resources << >> >>',
  ];
  const offsets = entries.map((body, i) => {
    const offset = String(text.length).padStart(10, '0');
    text += i + 1 + ' 0 obj\n' + body + '\nendobj\n';
    return offset + ' 00000 n \n';
  });
  const start = text.length;
  text += 'xref\n0 4\n0000000000 65535 f \n' + offsets.join('') + 'trailer\n<< /Size 4 /Root 1 0 R >>\n';
  const tail = 'startxref\n' + start + '\n%%EOF\n';
  return Buffer.from(text.padEnd(size - tail.length, ' ') + tail);
}
