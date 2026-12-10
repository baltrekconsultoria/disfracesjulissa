import asyncio, base64
from playwright.async_api import async_playwright
JS = """async () => {
  const m = await import('/src/components/alquileres/ContractPDF.ts');
  const base = { numero_contrato: '999901', cliente: { nombre: 'CLIENTE SINTETICO QA', dni: '00000000', telefono: '+51900000000', direccion: 'AV. PRUEBA 123' },
    garantia_tipo: 'efectivo', garantia_monto: 100, garantia_doc: null, medio_pago: 'YAPE', sede_recojo: 'BRENA', fecha: new Date('2027-03-02T15:00:00Z'),
    sku: 'DJ-000001', nombre_disfraz: 'DISFRAZ SINTETICO', piezas: ['VESTIDO','CORONA'], total: 120, a_cuenta: 50, importe_original: 133.33, descuento: 13.33,
    fecha_recoge: '2027-03-05T15:00:00Z', fecha_devuelve: '2027-03-07T15:00:00Z', disfraz_id: '00000000-0000-0000-0000-000000000001', pagos: [] };
  const out = {};
  for (const [k, c] of Object.entries({ con: base, sin: { ...base, total: 150, importe_original: null, descuento: null } })) {
    const b = await m.construirContratoPdfBlob(c);
    out[k] = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(String(fr.result).split(',')[1]); fr.readAsDataURL(b); });
  }
  return out;
}"""
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(headless=True); pg = await b.new_page()
        await pg.goto('http://localhost:8080/login')
        r = await pg.evaluate(JS)
        for k, v in r.items(): open(f'/tmp/browser/pdfv4/{k}.pdf','wb').write(base64.b64decode(v))
        await b.close()
asyncio.run(main())
