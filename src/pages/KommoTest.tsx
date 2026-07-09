import AppLayout from "@/components/layout/AppLayout";
import KommoTestPanel from "@/components/kommo/KommoTestPanel";

export default function KommoTest() {
  return (
    <AppLayout>
      <div className="p-6 space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold">Prueba Kommo</h1>
          <p className="text-sm text-muted-foreground">
            Prueba controlada de integración con Kommo CRM vía Edge Function.
          </p>
        </div>
        <KommoTestPanel />
      </div>
    </AppLayout>
  );
}
