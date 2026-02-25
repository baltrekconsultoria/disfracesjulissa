export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      audit_log: {
        Row: {
          accion: Database["public"]["Enums"]["audit_accion"]
          antes: Json | null
          created_at: string
          despues: Json | null
          entidad: string
          entidad_id: string
          id: string
          user_id: string | null
        }
        Insert: {
          accion: Database["public"]["Enums"]["audit_accion"]
          antes?: Json | null
          created_at?: string
          despues?: Json | null
          entidad: string
          entidad_id: string
          id?: string
          user_id?: string | null
        }
        Update: {
          accion?: Database["public"]["Enums"]["audit_accion"]
          antes?: Json | null
          created_at?: string
          despues?: Json | null
          entidad?: string
          entidad_id?: string
          id?: string
          user_id?: string | null
        }
        Relationships: []
      }
      disfraces: {
        Row: {
          activo: boolean
          categoria: Database["public"]["Enums"]["disfraz_categoria"]
          condicion_general: Database["public"]["Enums"]["disfraz_condicion"]
          created_at: string
          created_by: string | null
          deactivated_at: string | null
          deactivated_reason: string | null
          descripcion: string | null
          estado_general: Database["public"]["Enums"]["disfraz_estado_general"]
          fecha_alta: string
          genero: Database["public"]["Enums"]["disfraz_genero"]
          id: string
          imagen_url: string | null
          nombre: string
          notas: string | null
          sku: string
          subcategoria: string | null
          talla: string | null
          temporada: string | null
          ubicacion_id: string | null
          updated_at: string
        }
        Insert: {
          activo?: boolean
          categoria?: Database["public"]["Enums"]["disfraz_categoria"]
          condicion_general?: Database["public"]["Enums"]["disfraz_condicion"]
          created_at?: string
          created_by?: string | null
          deactivated_at?: string | null
          deactivated_reason?: string | null
          descripcion?: string | null
          estado_general?: Database["public"]["Enums"]["disfraz_estado_general"]
          fecha_alta?: string
          genero?: Database["public"]["Enums"]["disfraz_genero"]
          id?: string
          imagen_url?: string | null
          nombre: string
          notas?: string | null
          sku: string
          subcategoria?: string | null
          talla?: string | null
          temporada?: string | null
          ubicacion_id?: string | null
          updated_at?: string
        }
        Update: {
          activo?: boolean
          categoria?: Database["public"]["Enums"]["disfraz_categoria"]
          condicion_general?: Database["public"]["Enums"]["disfraz_condicion"]
          created_at?: string
          created_by?: string | null
          deactivated_at?: string | null
          deactivated_reason?: string | null
          descripcion?: string | null
          estado_general?: Database["public"]["Enums"]["disfraz_estado_general"]
          fecha_alta?: string
          genero?: Database["public"]["Enums"]["disfraz_genero"]
          id?: string
          imagen_url?: string | null
          nombre?: string
          notas?: string | null
          sku?: string
          subcategoria?: string | null
          talla?: string | null
          temporada?: string | null
          ubicacion_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "disfraces_ubicacion_id_fkey"
            columns: ["ubicacion_id"]
            isOneToOne: false
            referencedRelation: "ubicaciones"
            referencedColumns: ["id"]
          },
        ]
      }
      piezas: {
        Row: {
          created_at: string
          disfraz_id: string
          estado_pieza: Database["public"]["Enums"]["pieza_estado"]
          id: string
          nombre_pieza: string
          observaciones: string | null
          orden: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          disfraz_id: string
          estado_pieza?: Database["public"]["Enums"]["pieza_estado"]
          id?: string
          nombre_pieza: string
          observaciones?: string | null
          orden?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          disfraz_id?: string
          estado_pieza?: Database["public"]["Enums"]["pieza_estado"]
          id?: string
          nombre_pieza?: string
          observaciones?: string | null
          orden?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "piezas_disfraz_id_fkey"
            columns: ["disfraz_id"]
            isOneToOne: false
            referencedRelation: "disfraces"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          activo: boolean
          created_at: string
          dni: string
          id: string
          nombre_completo: string
          updated_at: string
        }
        Insert: {
          activo?: boolean
          created_at?: string
          dni: string
          id: string
          nombre_completo: string
          updated_at?: string
        }
        Update: {
          activo?: boolean
          created_at?: string
          dni?: string
          id?: string
          nombre_completo?: string
          updated_at?: string
        }
        Relationships: []
      }
      qrcodes: {
        Row: {
          assigned_at: string | null
          assigned_to_disfraz_id: string | null
          batch_label: string | null
          created_at: string
          id: string
        }
        Insert: {
          assigned_at?: string | null
          assigned_to_disfraz_id?: string | null
          batch_label?: string | null
          created_at?: string
          id?: string
        }
        Update: {
          assigned_at?: string | null
          assigned_to_disfraz_id?: string | null
          batch_label?: string | null
          created_at?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "qrcodes_assigned_to_disfraz_id_fkey"
            columns: ["assigned_to_disfraz_id"]
            isOneToOne: true
            referencedRelation: "disfraces"
            referencedColumns: ["id"]
          },
        ]
      }
      ubicaciones: {
        Row: {
          activo: boolean
          created_at: string
          id: string
          level: number
          nombre: string
          parent_id: string | null
          path: string
          tipo: Database["public"]["Enums"]["ubicacion_tipo"]
          updated_at: string
        }
        Insert: {
          activo?: boolean
          created_at?: string
          id?: string
          level?: number
          nombre: string
          parent_id?: string | null
          path?: string
          tipo: Database["public"]["Enums"]["ubicacion_tipo"]
          updated_at?: string
        }
        Update: {
          activo?: boolean
          created_at?: string
          id?: string
          level?: number
          nombre?: string
          parent_id?: string | null
          path?: string
          tipo?: Database["public"]["Enums"]["ubicacion_tipo"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ubicaciones_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "ubicaciones"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      compute_estado_general: {
        Args: { p_disfraz_id: string }
        Returns: Database["public"]["Enums"]["disfraz_estado_general"]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      show_limit: { Args: never; Returns: number }
      show_trgm: { Args: { "": string }; Returns: string[] }
    }
    Enums: {
      app_role: "admin" | "usuario"
      audit_accion: "CREATE" | "UPDATE" | "SOFT_DELETE"
      disfraz_categoria:
        | "infantil"
        | "adulto"
        | "unisex"
        | "accesorios"
        | "otros"
        | "vestuario"
        | "disfraz"
        | "muñeco"
      disfraz_condicion: "nuevo" | "bueno" | "desgastado" | "dañado"
      disfraz_estado_general:
        | "disponible"
        | "incompleto"
        | "no_disponible"
        | "baja"
      disfraz_genero: "masculino" | "femenino" | "unisex" | "adulto" | "niño"
      pieza_estado: "ok" | "dañado" | "perdido" | "en_reparacion"
      ubicacion_tipo:
        | "almacen"
        | "piso"
        | "cuarto"
        | "bloque"
        | "seccion"
        | "sector"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "usuario"],
      audit_accion: ["CREATE", "UPDATE", "SOFT_DELETE"],
      disfraz_categoria: [
        "infantil",
        "adulto",
        "unisex",
        "accesorios",
        "otros",
        "vestuario",
        "disfraz",
        "muñeco",
      ],
      disfraz_condicion: ["nuevo", "bueno", "desgastado", "dañado"],
      disfraz_estado_general: [
        "disponible",
        "incompleto",
        "no_disponible",
        "baja",
      ],
      disfraz_genero: ["masculino", "femenino", "unisex", "adulto", "niño"],
      pieza_estado: ["ok", "dañado", "perdido", "en_reparacion"],
      ubicacion_tipo: [
        "almacen",
        "piso",
        "cuarto",
        "bloque",
        "seccion",
        "sector",
      ],
    },
  },
} as const
