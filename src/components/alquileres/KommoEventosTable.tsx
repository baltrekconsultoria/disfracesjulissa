import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useKommoEventosInbound } from "@/hooks/useKommoPrereservas";
import { fmtFechaCalendario } from "@/lib/fechas";

/** Diagnóstico SOLO LECTURA de los eventos del webhook Kommo. Sin reproceso desde UI. */
export default function KommoEventosTable() {
  const { data = [], isLoading } = useKommoEventosInbound();

  return (
    <Card>
      <CardContent className="p-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Fecha</TableHead>
              <TableHead>Lead</TableHead>
              <TableHead>Pipeline / Etapa</TableHead>
              <TableHead>Estado</TableHead>
              <TableHead className="text-right">Intentos</TableHead>
              <TableHead>Último error</TableHead>
              <TableHead>Motivo ignorado</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && (
              <TableRow><TableCell colSpan={7} className="py-8 text-center text-muted-foreground">Cargando…</TableCell></TableRow>
            )}
            {!isLoading && data.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="py-10 text-center text-muted-foreground">
                  <p className="font-medium">No hay eventos registrados todavía.</p>
                  <p className="text-xs">Los eventos entrantes se registrarán aquí para diagnóstico.</p>
                </TableCell>
              </TableRow>
            )}
            {data.map((e) => (
              <TableRow key={e.id}>
                <TableCell className="text-xs">{fmtFechaCalendario(e.created_at)}</TableCell>
                <TableCell className="font-mono text-xs">{e.kommo_lead_id}</TableCell>
                <TableCell className="text-xs">{e.pipeline_id ?? "—"} / {e.status_id ?? "—"}</TableCell>
                <TableCell><Badge variant="outline" className="text-xs">{e.estado}</Badge></TableCell>
                <TableCell className="text-right text-xs">{e.intentos}</TableCell>
                <TableCell className="text-xs text-muted-foreground max-w-[220px] truncate">{e.ultimo_error ?? "—"}</TableCell>
                <TableCell className="text-xs text-muted-foreground">{e.motivo_ignorado ?? "—"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
