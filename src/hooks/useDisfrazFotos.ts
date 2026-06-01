import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

export interface DisfrazFoto {
  id: string;
  disfraz_id: string;
  url: string;
  storage_path: string | null;
  orden: number;
  es_principal: boolean;
  origen: "manual" | "drive";
  drive_file_id: string | null;
  width: number | null;
  height: number | null;
  size_bytes: number | null;
  created_at: string;
}

export function useDisfrazFotos(disfrazId: string | null | undefined) {
  return useQuery({
    queryKey: ["disfraz-fotos", disfrazId],
    enabled: !!disfrazId,
    queryFn: async (): Promise<DisfrazFoto[]> => {
      const { data, error } = await supabase
        .from("disfraz_fotos")
        .select("*")
        .eq("disfraz_id", disfrazId!)
        .order("es_principal", { ascending: false })
        .order("orden", { ascending: true })
        .order("created_at", { ascending: true });
      if (error) throw error;
      return (data ?? []) as DisfrazFoto[];
    },
  });
}

// Compresión cliente: reescala a max 2000px lado largo y exporta WebP calidad 0.85.
async function compressImage(file: File): Promise<{ blob: Blob; width: number; height: number; ext: string }> {
  const isPng = file.type === "image/png";
  const dataUrl: string = await new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = reject;
    r.readAsDataURL(file);
  });
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = reject;
    im.src = dataUrl;
  });
  const MAX = 2000;
  let { width, height } = img;
  if (Math.max(width, height) > MAX) {
    const r = MAX / Math.max(width, height);
    width = Math.round(width * r);
    height = Math.round(height * r);
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(img, 0, 0, width, height);
  // PNG transparente => preservar PNG; resto => WebP
  const outType = isPng ? "image/png" : "image/webp";
  const ext = isPng ? "png" : "webp";
  const blob: Blob = await new Promise((resolve) => canvas.toBlob((b) => resolve(b!), outType, 0.85));
  return { blob, width, height, ext };
}

export function useUploadDisfrazFoto() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (args: { disfrazId: string; sku: string; file: File; setPrincipal?: boolean }) => {
      const { disfrazId, sku, file, setPrincipal } = args;
      if (!file.type.startsWith("image/")) throw new Error("El archivo debe ser una imagen");
      if (file.size > 15 * 1024 * 1024) throw new Error("La imagen excede 15 MB");

      const { blob, width, height, ext } = await compressImage(file);
      const fname = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const path = `${sku || disfrazId}/${fname}`;

      const { error: upErr } = await supabase.storage
        .from("disfraz-fotos")
        .upload(path, blob, { contentType: blob.type, upsert: false });
      if (upErr) throw upErr;

      const { data: pub } = supabase.storage.from("disfraz-fotos").getPublicUrl(path);

      // ¿hay otras fotos? Si no hay, esta entra como principal aunque setPrincipal sea false.
      const { count } = await supabase
        .from("disfraz_fotos")
        .select("id", { count: "exact", head: true })
        .eq("disfraz_id", disfrazId);
      const principal = setPrincipal ?? (count ?? 0) === 0;

      const { data: { user } } = await supabase.auth.getUser();
      const { error: insErr } = await supabase.from("disfraz_fotos").insert({
        disfraz_id: disfrazId,
        url: pub.publicUrl,
        storage_path: path,
        orden: count ?? 0,
        es_principal: principal,
        origen: "manual",
        width,
        height,
        size_bytes: blob.size,
        uploaded_by: user?.id,
      });
      if (insErr) {
        await supabase.storage.from("disfraz-fotos").remove([path]).catch(() => {});
        throw insErr;
      }
    },
    onSuccess: (_d, vars) => {
      qc.invalidateQueries({ queryKey: ["disfraz-fotos", vars.disfrazId] });
      qc.invalidateQueries({ queryKey: ["disfraces"] });
      toast.success("Foto subida");
    },
    onError: (e: any) => toast.error(e.message ?? "Error al subir la foto"),
  });
}

export function useSetPrincipalFoto() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (args: { fotoId: string; disfrazId: string }) => {
      const { error } = await supabase
        .from("disfraz_fotos")
        .update({ es_principal: true })
        .eq("id", args.fotoId);
      if (error) throw error;
    },
    onSuccess: (_d, vars) => {
      qc.invalidateQueries({ queryKey: ["disfraz-fotos", vars.disfrazId] });
      qc.invalidateQueries({ queryKey: ["disfraces"] });
    },
    onError: (e: any) => toast.error(e.message ?? "Error"),
  });
}

export function useDeleteDisfrazFoto() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (args: { fotoId: string; disfrazId: string; storagePath: string | null }) => {
      const { error } = await supabase.from("disfraz_fotos").delete().eq("id", args.fotoId);
      if (error) throw error;
      if (args.storagePath) {
        await supabase.storage.from("disfraz-fotos").remove([args.storagePath]).catch(() => {});
      }
    },
    onSuccess: (_d, vars) => {
      qc.invalidateQueries({ queryKey: ["disfraz-fotos", vars.disfrazId] });
      qc.invalidateQueries({ queryKey: ["disfraces"] });
      toast.success("Foto eliminada");
    },
    onError: (e: any) => toast.error(e.message ?? "Error al eliminar"),
  });
}
