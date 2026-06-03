import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type DriveFolder = {
  id: string;
  url: string;
  label: string | null;
  orden: number;
  activo: boolean;
};

export function useDriveFolders() {
  const qc = useQueryClient();

  const query = useQuery({
    queryKey: ["drive_folders_default"],
    queryFn: async (): Promise<DriveFolder[]> => {
      const { data, error } = await supabase
        .from("drive_folders_default")
        .select("id,url,label,orden,activo")
        .order("orden", { ascending: true })
        .order("created_at", { ascending: true });
      if (error) throw error;
      return (data ?? []) as DriveFolder[];
    },
  });

  const invalidate = () => qc.invalidateQueries({ queryKey: ["drive_folders_default"] });

  const create = useMutation({
    mutationFn: async (input: { url: string; label?: string | null }) => {
      const { error } = await supabase
        .from("drive_folders_default")
        .insert({ url: input.url.trim(), label: input.label?.trim() || null });
      if (error) throw error;
    },
    onSuccess: invalidate,
  });

  const update = useMutation({
    mutationFn: async (input: { id: string; patch: Partial<Pick<DriveFolder, "url" | "label" | "activo" | "orden">> }) => {
      const { error } = await supabase
        .from("drive_folders_default")
        .update(input.patch)
        .eq("id", input.id);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("drive_folders_default").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });

  return { ...query, create, update, remove };
}
