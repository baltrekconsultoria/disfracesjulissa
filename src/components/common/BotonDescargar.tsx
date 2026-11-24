import { useState } from "react";
import { Download, FileSpreadsheet, FileText, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useAuth } from "@/hooks/useAuth";
import {
  type ColumnaExport, MAX_FILAS_EXPORT, construirTabla, downloadBlob, generarExcel, generarPdf,
} from "@/lib/exportar";

interface Props<T> {
  titulo: string;
  nombreArchivo: string;
  columnas: ColumnaExport<T>[];
  obtenerFilas: () => Promise<{ filas: T[]; truncado: boolean }>;
  filtros?: string;
}

export function BotonDescargar<T>({ titulo, nombreArchivo, columnas, obtenerFilas, filtros }: Props<T>) {
  const [cargando, setCargando] = useState(false);
  const { profile } = useAuth();

  const descargar = async (formato: "xlsx" | "pdf") => {
    setCargando(true);
    try {
      const { filas, truncado } = await obtenerFilas();
      if (filas.length === 0) { toast.info("No hay registros para descargar con estos filtros."); return; }
      const headers = columnas.map((c) => c.header);
      const body = construirTabla(filas, columnas);
      const fecha = new Date().toISOString().slice(0, 10);
      const archivo = `${nombreArchivo}_${fecha}.${formato}`;
      const blob = formato === "xlsx"
        ? await generarExcel(headers, body)
        : generarPdf({ titulo, headers, body, filtros, usuario: profile?.nombre_completo });
      downloadBlob(blob, archivo);
      toast.success(`Descargados ${filas.length.toLocaleString("es-PE")} registros.`);
      if (truncado) toast.warning(`Se descargaron solo los primeros ${MAX_FILAS_EXPORT.toLocaleString("es-PE")}. Ajusta los filtros para ver el resto.`);
    } catch (e: any) {
      toast.error(`No se pudo descargar: ${e?.message ?? "error desconocido"}`);
    } finally {
      setCargando(false);
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" disabled={cargando}>
          {cargando ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
          {cargando ? "Preparando..." : "Descargar"}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={() => descargar("xlsx")}>
          <FileSpreadsheet className="mr-2 h-4 w-4" /> Excel (.xlsx)
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => descargar("pdf")}>
          <FileText className="mr-2 h-4 w-4" /> PDF
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
