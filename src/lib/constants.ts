export const APP_BASE_URL = "https://disfracesjulissa.lovable.app";

export const MODULES = [
  { key: "dashboard", label: "Dashboard" },
  { key: "inventario", label: "Inventario" },
  { key: "ubicaciones", label: "Ubicaciones" },
  { key: "movimientos", label: "Movimientos" },
  { key: "alquileres", label: "Alquileres" },
  { key: "traslados", label: "Traslados" },
  { key: "transferencias", label: "Transferencias" },
  { key: "recepcion", label: "Recepción" },
  { key: "lavanderia", label: "Lavandería" },
  { key: "taller", label: "Taller" },
  { key: "usuarios", label: "Usuarios" },
] as const;

export type ModuleKey = (typeof MODULES)[number]["key"];

export const EMPRESA = {
  nombre: "DISFRACES COMERCIAL JULISSA S.A.C.",
  ruc: "20451717368",
  direccion: "Jr. José Gálvez 1869 Lince",
  sedes: [
    { key: "BRENA", nombre: "Sede Breña", direccion: "Av. Arica 849, Breña" },
    { key: "LINCE", nombre: "Sede Lince", direccion: "Jr. José Gálvez 1869, Lince" },
  ],
  telefono: "983 660 655",
  web: "www.comercialjulissa.com",
  email: "consultas@comercialjulissa.com",
  rubro: "MUÑECOS PUBLICITARIOS",
  servicios: "DISFRACES - VESTUARIOS - TEATRO - CINE - TELEVISIÓN",
  leyenda: "EN 24 HORAS",
} as const;

export const CONTRATO_CLAUSULAS = [
  "Al retirar el disfraz, deberá dejar en garantía su DNI, brevete o pasaporte vigentes y personales, mas recibo de luz y agua. Si Ud. no acepta esta condición no podremos realizar el contrato.",
  "Al realizar su contrato Ud. debe estar seguro del disfraz que va a alquilar, la empresa no se responsabiliza por cambios ni devoluciones, por lo tanto, no se devolverá dinero, aunque solo lo haya separado. Podremos hacer valer el monto que ha dejado del alquiler para otra oportunidad. (Por tiempo indefinido).",
  "El alquiler es solo por 24 horas, en este contrato se indica la fecha de devolución del disfraz. En caso de retraso en la entrega del traje en las fechas acordadas, se cobrará el mismo valor del alquiler acordado o el 50% de este, por día de retraso, (previa autorización de gerencia) comprometiéndose el cliente a abonarlo, a la firma de este contrato.",
  "Dentro del precio del alquiler se incluye solo el servicio de lavado de las prendas post-uso, excluidos por tanto los rotos, desgarros o aquellas manchas que no puedan eliminarse con facilidad. Estos desperfectos que sean subsanables o reparables mediante un servicio de compostura, deberá ser cobrado según las condiciones de la prenda, comprometiéndose el cliente a abonarlo. En aquellos casos en los que los desperfectos o el estado del disfraz a su entrega hagan imposible su uso posterior, el cliente deberá pagar el valor íntegro del traje, descontando el precio pagado por su alquiler.",
  "El Cliente es responsable de la custodia del disfraz desde su recepción hasta su entrega en cualquiera de nuestras sedes. Por ello, el Cliente responderá en caso de la pérdida, robo o extravío del disfraz alquilado. En estos casos y mediante la firma de este contrato, el cliente autoriza expresamente a \"Disfraces Comercial Julissa S.A.C\" con RUC: 20451717368 a cobrar el precio íntegro del disfraz o la prenda. A este precio se le restaría el precio del alquiler que haya pagado por el disfraz o la prenda.",
];

export type SedeKey = "BRENA" | "LINCE";
/** Texto completo de la sede: «Sede Lince: Jr. José Gálvez 1869, Lince». Null si no hay sede. */
export function textoSede(key: string | null | undefined): string | null {
  const s = EMPRESA.sedes.find((x) => x.key === key);
  return s ? `${s.nombre}: ${s.direccion}` : null;
}
