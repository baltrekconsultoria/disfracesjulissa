import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Loader2, Send } from "lucide-react";

type Estado = "pendiente" | "enviando" | "ok" | "error";

interface KommoResult {
  success: boolean;
  message: string;
  kommoStatus?: number;
  kommoResponse?: { id?: number; updated_at?: number } | null;
}

const DEFAULT_VALUE = "Actualizado desde Lovable Cloud";

export function KommoTestPanel() {
  const [value, setValue] = useState(DEFAULT_VALUE);
  const [estado, setEstado] = useState<Estado>("pendiente");
  const [result, setResult] = useState<KommoResult | null>(null);

  const handleSend = async () => {
    setEstado("enviando");
    setResult(null);
    try {
      const { data, error } = await supabase.functions.invoke("kommo-update-test", {
        body: { value },
      });
      if (error) {
        setEstado("error");
        setResult({ success: false, message: "No se pudo contactar la Edge Function." });
        return;
      }
      const r = data as KommoResult;
      setResult(r);
      setEstado(r.success ? "ok" : "error");
    } catch {
      setEstado("error");
      setResult({ success: false, message: "Error inesperado al invocar la función." });
    }
  };

  const badge = () => {
    switch (estado) {
      case "pendiente": return <Badge variant="secondary">Pendiente</Badge>;
      case "enviando": return <Badge className="bg-primary/10 text-primary hover:bg-primary/10"><Loader2 className="h-3 w-3 mr-1 animate-spin" />Enviando…</Badge>;
      case "ok": return <Badge className="bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/10">Enviado correctamente</Badge>;
      case "error": return <Badge variant="destructive">Error</Badge>;
    }
  };

  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <div className="flex items-center justify-between gap-4">
          <div>
            <CardTitle>Prueba de conexión Kommo</CardTitle>
            <CardDescription>
              Actualiza el campo personalizado de prueba (field 3898049) en el lead 61115445.
            </CardDescription>
          </div>
          {badge()}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="kommo-value">Valor a enviar</Label>
          <Input
            id="kommo-value"
            value={value}
            maxLength={2000}
            onChange={(e) => setValue(e.target.value)}
            placeholder={DEFAULT_VALUE}
            disabled={estado === "enviando"}
          />
        </div>

        <Button onClick={handleSend} disabled={estado === "enviando" || value.trim().length === 0}>
          {estado === "enviando" ? (
            <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Enviando…</>
          ) : (
            <><Send className="h-4 w-4 mr-2" />Enviar prueba a Kommo</>
          )}
        </Button>

        {result && (
          <div className={`rounded-md border p-3 text-sm ${
            result.success ? "border-emerald-500/30 bg-emerald-500/5" : "border-destructive/30 bg-destructive/5"
          }`}>
            <p className="font-medium">{result.message}</p>
            {typeof result.kommoStatus === "number" && (
              <p className="text-xs text-muted-foreground mt-1">HTTP {result.kommoStatus}</p>
            )}
            {result.kommoResponse && (
              <pre className="mt-2 text-xs bg-muted/50 rounded p-2 overflow-x-auto">
{JSON.stringify(result.kommoResponse, null, 2)}
              </pre>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export default KommoTestPanel;
