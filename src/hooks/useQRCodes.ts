import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

export interface QRCode {
  id: string;
  assigned_to_disfraz_id: string | null;
  assigned_at: string | null;
  created_at: string;
  batch_label: string | null;
}

/** Validate a UUID string */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function isValidUUID(value: string): boolean {
  return UUID_RE.test(value.trim());
}

/** Look up a QR code by UUID and check its status */
export function useQRCodeLookup(uuid: string | null) {
  return useQuery({
    queryKey: ["qrcode-lookup", uuid],
    enabled: !!uuid && isValidUUID(uuid),
    queryFn: async () => {
      const trimmed = uuid!.trim().toLowerCase();

      // Check if QR exists in qrcodes table
      const { data: qr, error: qrError } = await supabase
        .from("qrcodes")
        .select("*")
        .eq("id", trimmed)
        .maybeSingle();

      if (qrError) throw qrError;

      // Check if UUID is already used as a disfraz ID
      const { data: disfraz, error: dError } = await supabase
        .from("disfraces")
        .select("id, sku, nombre")
        .eq("id", trimmed)
        .maybeSingle();

      if (dError) throw dError;

      return {
        qr: qr as QRCode | null,
        existingDisfraz: disfraz as { id: string; sku: string; nombre: string } | null,
        isAvailable: qr !== null && qr.assigned_to_disfraz_id === null && disfraz === null,
        isAssigned: qr?.assigned_to_disfraz_id !== null,
        notFound: qr === null,
      };
    },
    retry: false,
  });
}

/** Generate a batch of pre-printed QR codes */
export function useGenerateQRBatch() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ count, batchLabel }: { count: number; batchLabel?: string }) => {
      if (count < 1 || count > 500) throw new Error("Cantidad debe ser entre 1 y 500");
      const label = batchLabel?.trim().slice(0, 100) || null;

      const rows = Array.from({ length: count }, () => ({
        batch_label: label,
      }));

      const { data, error } = await supabase
        .from("qrcodes")
        .insert(rows)
        .select();

      if (error) throw error;
      return data as QRCode[];
    },
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ["qrcodes"] });
      toast.success(`${data.length} códigos QR generados`);
    },
    onError: (e: Error) => toast.error("Error: " + e.message),
  });
}

/** Fetch QR codes with optional filters */
export function useQRCodes(filter: "all" | "available" | "assigned" = "all") {
  return useQuery({
    queryKey: ["qrcodes", filter],
    queryFn: async () => {
      let query = supabase.from("qrcodes").select("*").order("created_at", { ascending: false });

      if (filter === "available") {
        query = query.is("assigned_to_disfraz_id", null);
      } else if (filter === "assigned") {
        query = query.not("assigned_to_disfraz_id", "is", null);
      }

      const { data, error } = await query.limit(200);
      if (error) throw error;
      return data as QRCode[];
    },
  });
}
