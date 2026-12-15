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
      ajustes_precio: {
        Row: {
          aplicado_por: string
          cantidad: number
          created_at: string
          direccion: string
          filtros: NonNullable<Json>
          id: string
          motivo: string | null
          omitidos_revertir: number | null
          porcentaje: number
          revertido_at: string | null
          revertido_por: string | null
          revertidos: number | null
        }
        ComputedFields: never
        Insert: {
          aplicado_por: string
          cantidad?: number
          created_at?: string
          direccion: string
          filtros?: NonNullable<Json>
          id?: string
          motivo?: string | null
          omitidos_revertir?: number | null
          porcentaje: number
          revertido_at?: string | null
          revertido_por?: string | null
          revertidos?: number | null
        }
        Update: {
          aplicado_por?: string
          cantidad?: number
          created_at?: string
          direccion?: string
          filtros?: NonNullable<Json>
          id?: string
          motivo?: string | null
          omitidos_revertir?: number | null
          porcentaje?: number
          revertido_at?: string | null
          revertido_por?: string | null
          revertidos?: number | null
        }
        Relationships: []
      }
      ajustes_precio_detalle: {
        Row: {
          ajuste_id: string
          disfraz_id: string
          id: string
          precio_anterior: number
          precio_nuevo: number
        }
        ComputedFields: never
        Insert: {
          ajuste_id: string
          disfraz_id: string
          id?: string
          precio_anterior: number
          precio_nuevo: number
        }
        Update: {
          ajuste_id?: string
          disfraz_id?: string
          id?: string
          precio_anterior?: number
          precio_nuevo?: number
        }
        Relationships: [
          {
            foreignKeyName: "ajustes_precio_detalle_ajuste_id_fkey"
            columns: ["ajuste_id"]
            isOneToOne: false
            referencedRelation: "ajustes_precio"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ajustes_precio_detalle_disfraz_id_fkey"
            columns: ["disfraz_id"]
            isOneToOne: false
            referencedRelation: "disfraces"
            referencedColumns: ["id"]
          },
        ]
      }
      alquiler_pagos: {
        Row: {
          anulado_at: string | null
          anulado_por: string | null
          created_at: string
          id: string
          medio_pago: string | null
          monto: number
          motivo_anulacion: string | null
          nota: string | null
          numero_contrato: string
          registrado_por: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          anulado_at?: string | null
          anulado_por?: string | null
          created_at?: string
          id?: string
          medio_pago?: string | null
          monto: number
          motivo_anulacion?: string | null
          nota?: string | null
          numero_contrato: string
          registrado_por?: string | null
          updated_at?: string
        }
        Update: {
          anulado_at?: string | null
          anulado_por?: string | null
          created_at?: string
          id?: string
          medio_pago?: string | null
          monto?: number
          motivo_anulacion?: string | null
          nota?: string | null
          numero_contrato?: string
          registrado_por?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "alquiler_pagos_numero_contrato_fkey"
            columns: ["numero_contrato"]
            isOneToOne: false
            referencedRelation: "contratos"
            referencedColumns: ["numero_contrato"]
          },
        ]
      }
      alquileres: {
        Row: {
          a_cuenta: number | null
          actividad: string | null
          almacen_destino_id: string | null
          almacen_origen_id: string | null
          anulado_at: string | null
          anulado_por: string | null
          cliente_id: string
          contrato_generado_at: string | null
          created_at: string
          descuento: number | null
          detalles: string | null
          disfraz_id: string
          estado: Database["public"]["Enums"]["alquiler_estado"]
          fecha_devolucion_esperada: string | null
          fecha_devolucion_real: string | null
          fecha_devuelve: string | null
          fecha_recoge: string | null
          fecha_salida: string
          firma_cliente: string | null
          firma_cliente_at: string | null
          firma_cliente_by: string | null
          firma_recibi: string | null
          firma_recibi_at: string | null
          firma_recibi_by: string | null
          garantia: number | null
          garantia_doc: string | null
          garantia_tipo: string | null
          garantia_titular_doc_numero: string | null
          garantia_titular_doc_tipo: string | null
          garantia_titular_nombre: string | null
          garantia_titular_relacion: string | null
          id: string
          importe_original: number | null
          kommo_lead_id: number | null
          medio_pago: string | null
          monto: number | null
          motivo_anulacion: string | null
          notas: string | null
          numero_contrato: string
          promocion_uso_id: string | null
          recoge_doc_numero: string | null
          recoge_doc_tipo: string | null
          recoge_nombre: string | null
          recoge_relacion: string | null
          requiere_traslado: boolean
          sede_recojo: string | null
          total: number | null
          traslado_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          a_cuenta?: number | null
          actividad?: string | null
          almacen_destino_id?: string | null
          almacen_origen_id?: string | null
          anulado_at?: string | null
          anulado_por?: string | null
          cliente_id: string
          contrato_generado_at?: string | null
          created_at?: string
          descuento?: number | null
          detalles?: string | null
          disfraz_id: string
          estado?: Database["public"]["Enums"]["alquiler_estado"]
          fecha_devolucion_esperada?: string | null
          fecha_devolucion_real?: string | null
          fecha_devuelve?: string | null
          fecha_recoge?: string | null
          fecha_salida?: string
          firma_cliente?: string | null
          firma_cliente_at?: string | null
          firma_cliente_by?: string | null
          firma_recibi?: string | null
          firma_recibi_at?: string | null
          firma_recibi_by?: string | null
          garantia?: number | null
          garantia_doc?: string | null
          garantia_tipo?: string | null
          garantia_titular_doc_numero?: string | null
          garantia_titular_doc_tipo?: string | null
          garantia_titular_nombre?: string | null
          garantia_titular_relacion?: string | null
          id?: string
          importe_original?: number | null
          kommo_lead_id?: number | null
          medio_pago?: string | null
          monto?: number | null
          motivo_anulacion?: string | null
          notas?: string | null
          numero_contrato?: string
          promocion_uso_id?: string | null
          recoge_doc_numero?: string | null
          recoge_doc_tipo?: string | null
          recoge_nombre?: string | null
          recoge_relacion?: string | null
          requiere_traslado?: boolean
          sede_recojo?: string | null
          total?: number | null
          traslado_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Update: {
          a_cuenta?: number | null
          actividad?: string | null
          almacen_destino_id?: string | null
          almacen_origen_id?: string | null
          anulado_at?: string | null
          anulado_por?: string | null
          cliente_id?: string
          contrato_generado_at?: string | null
          created_at?: string
          descuento?: number | null
          detalles?: string | null
          disfraz_id?: string
          estado?: Database["public"]["Enums"]["alquiler_estado"]
          fecha_devolucion_esperada?: string | null
          fecha_devolucion_real?: string | null
          fecha_devuelve?: string | null
          fecha_recoge?: string | null
          fecha_salida?: string
          firma_cliente?: string | null
          firma_cliente_at?: string | null
          firma_cliente_by?: string | null
          firma_recibi?: string | null
          firma_recibi_at?: string | null
          firma_recibi_by?: string | null
          garantia?: number | null
          garantia_doc?: string | null
          garantia_tipo?: string | null
          garantia_titular_doc_numero?: string | null
          garantia_titular_doc_tipo?: string | null
          garantia_titular_nombre?: string | null
          garantia_titular_relacion?: string | null
          id?: string
          importe_original?: number | null
          kommo_lead_id?: number | null
          medio_pago?: string | null
          monto?: number | null
          motivo_anulacion?: string | null
          notas?: string | null
          numero_contrato?: string
          promocion_uso_id?: string | null
          recoge_doc_numero?: string | null
          recoge_doc_tipo?: string | null
          recoge_nombre?: string | null
          recoge_relacion?: string | null
          requiere_traslado?: boolean
          sede_recojo?: string | null
          total?: number | null
          traslado_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "alquileres_almacen_destino_id_fkey"
            columns: ["almacen_destino_id"]
            isOneToOne: false
            referencedRelation: "ubicaciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alquileres_almacen_origen_id_fkey"
            columns: ["almacen_origen_id"]
            isOneToOne: false
            referencedRelation: "ubicaciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alquileres_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alquileres_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes_publico"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alquileres_contrato_fkey"
            columns: ["numero_contrato"]
            isOneToOne: false
            referencedRelation: "contratos"
            referencedColumns: ["numero_contrato"]
          },
          {
            foreignKeyName: "alquileres_disfraz_id_fkey"
            columns: ["disfraz_id"]
            isOneToOne: false
            referencedRelation: "disfraces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alquileres_promocion_uso_id_fkey"
            columns: ["promocion_uso_id"]
            isOneToOne: false
            referencedRelation: "promocion_usos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_alquileres_traslado"
            columns: ["traslado_id"]
            isOneToOne: false
            referencedRelation: "traslados"
            referencedColumns: ["id"]
          },
        ]
      }
      app_internal_config: {
        Row: {
          created_at: string
          key: string
          updated_at: string
          value: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          key: string
          updated_at?: string
          value: string
        }
        Update: {
          created_at?: string
          key?: string
          updated_at?: string
          value?: string
        }
        Relationships: []
      }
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
        ComputedFields: never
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
      campana_aprobaciones: {
        Row: {
          aprobado_por: string
          audiencia_huella: string
          campana_id: string
          campana_revision: number
          contenido_huella: string
          created_at: string
          destinatarios: number
          id: string
          plantilla_huella: string
          plantilla_id: number
          promocion_id: string | null
          promocion_version: number | null
        }
        ComputedFields: never
        Insert: {
          aprobado_por?: string
          audiencia_huella: string
          campana_id: string
          campana_revision: number
          contenido_huella: string
          created_at?: string
          destinatarios: number
          id?: string
          plantilla_huella: string
          plantilla_id: number
          promocion_id?: string | null
          promocion_version?: number | null
        }
        Update: {
          aprobado_por?: string
          audiencia_huella?: string
          campana_id?: string
          campana_revision?: number
          contenido_huella?: string
          created_at?: string
          destinatarios?: number
          id?: string
          plantilla_huella?: string
          plantilla_id?: number
          promocion_id?: string | null
          promocion_version?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "campana_aprobaciones_campana_id_fkey"
            columns: ["campana_id"]
            isOneToOne: false
            referencedRelation: "campanas"
            referencedColumns: ["id"]
          },
        ]
      }
      campana_cambios: {
        Row: {
          antes: Json | null
          campana_id: string
          created_at: string
          despues: NonNullable<Json>
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          antes?: Json | null
          campana_id: string
          created_at?: string
          despues: NonNullable<Json>
          id?: string
          user_id?: string
        }
        Update: {
          antes?: Json | null
          campana_id?: string
          created_at?: string
          despues?: NonNullable<Json>
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "campana_cambios_campana_id_fkey"
            columns: ["campana_id"]
            isOneToOne: false
            referencedRelation: "campanas"
            referencedColumns: ["id"]
          },
        ]
      }
      campana_destinatarios: {
        Row: {
          aprobacion_id: string | null
          campana_id: string
          campana_revision: number
          claim_token: string | null
          cliente_id: string
          consentimiento_id: string | null
          created_at: string
          estado: string
          id: string
          idempotencia: string
          intentos: number
          kommo_contact_id: number | null
          motivo: string | null
          qa_autorizacion_id: string | null
          reclamado_at: string | null
          resultado: NonNullable<Json>
          solicitado_at: string | null
          telefono: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          aprobacion_id?: string | null
          campana_id: string
          campana_revision: number
          claim_token?: string | null
          cliente_id: string
          consentimiento_id?: string | null
          created_at?: string
          estado: string
          id?: string
          idempotencia: string
          intentos?: number
          kommo_contact_id?: number | null
          motivo?: string | null
          qa_autorizacion_id?: string | null
          reclamado_at?: string | null
          resultado?: NonNullable<Json>
          solicitado_at?: string | null
          telefono?: string | null
          updated_at?: string
        }
        Update: {
          aprobacion_id?: string | null
          campana_id?: string
          campana_revision?: number
          claim_token?: string | null
          cliente_id?: string
          consentimiento_id?: string | null
          created_at?: string
          estado?: string
          id?: string
          idempotencia?: string
          intentos?: number
          kommo_contact_id?: number | null
          motivo?: string | null
          qa_autorizacion_id?: string | null
          reclamado_at?: string | null
          resultado?: NonNullable<Json>
          solicitado_at?: string | null
          telefono?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "campana_destinatarios_aprobacion_id_fkey"
            columns: ["aprobacion_id"]
            isOneToOne: false
            referencedRelation: "campana_aprobaciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campana_destinatarios_campana_id_fkey"
            columns: ["campana_id"]
            isOneToOne: false
            referencedRelation: "campanas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campana_destinatarios_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campana_destinatarios_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes_publico"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campana_destinatarios_consentimiento_id_fkey"
            columns: ["consentimiento_id"]
            isOneToOne: false
            referencedRelation: "consentimientos_promocionales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campana_destinatarios_qa_autorizacion_id_fkey"
            columns: ["qa_autorizacion_id"]
            isOneToOne: false
            referencedRelation: "campana_qa_autorizaciones"
            referencedColumns: ["id"]
          },
        ]
      }
      campana_ejecuciones: {
        Row: {
          actor: string
          campana_id: string
          created_at: string
          lease_until: string | null
          lotes: number
          ultimo_at: string | null
          ultimo_codigo: string | null
          updated_at: string
          worker: string | null
        }
        ComputedFields: never
        Insert: {
          actor: string
          campana_id: string
          created_at?: string
          lease_until?: string | null
          lotes?: number
          ultimo_at?: string | null
          ultimo_codigo?: string | null
          updated_at?: string
          worker?: string | null
        }
        Update: {
          actor?: string
          campana_id?: string
          created_at?: string
          lease_until?: string | null
          lotes?: number
          ultimo_at?: string | null
          ultimo_codigo?: string | null
          updated_at?: string
          worker?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "campana_ejecuciones_campana_id_fkey"
            columns: ["campana_id"]
            isOneToOne: true
            referencedRelation: "campanas"
            referencedColumns: ["id"]
          },
        ]
      }
      campana_qa_autorizaciones: {
        Row: {
          campana_id: string
          campana_revision: number
          cliente_id: string
          consumido_at: string | null
          created_at: string
          destinatario_id: string | null
          estado: string
          evidencia: string
          expira_at: string
          id: string
          kommo_contact_id: number
          motivo_revocacion: string | null
          otorgado_at: string
          otorgado_por: string
          resultado: string | null
          revocado_at: string | null
          revocado_por: string | null
          telefono: string
        }
        ComputedFields: never
        Insert: {
          campana_id: string
          campana_revision: number
          cliente_id: string
          consumido_at?: string | null
          created_at?: string
          destinatario_id?: string | null
          estado?: string
          evidencia: string
          expira_at: string
          id?: string
          kommo_contact_id: number
          motivo_revocacion?: string | null
          otorgado_at: string
          otorgado_por: string
          resultado?: string | null
          revocado_at?: string | null
          revocado_por?: string | null
          telefono: string
        }
        Update: {
          campana_id?: string
          campana_revision?: number
          cliente_id?: string
          consumido_at?: string | null
          created_at?: string
          destinatario_id?: string | null
          estado?: string
          evidencia?: string
          expira_at?: string
          id?: string
          kommo_contact_id?: number
          motivo_revocacion?: string | null
          otorgado_at?: string
          otorgado_por?: string
          resultado?: string | null
          revocado_at?: string | null
          revocado_por?: string | null
          telefono?: string
        }
        Relationships: [
          {
            foreignKeyName: "campana_qa_autorizaciones_campana_id_fkey"
            columns: ["campana_id"]
            isOneToOne: false
            referencedRelation: "campanas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campana_qa_autorizaciones_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campana_qa_autorizaciones_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes_publico"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campana_qa_autorizaciones_destinatario_id_fkey"
            columns: ["destinatario_id"]
            isOneToOne: false
            referencedRelation: "campana_destinatarios"
            referencedColumns: ["id"]
          },
        ]
      }
      campana_qa_procesamientos: {
        Row: {
          actor: string
          actualizado_at: string
          codigo: string
          creado_at: string
          destinatario_id: string
          estado: string
          historial: NonNullable<Json>
          id: string
          revisado_at: string | null
          revisado_por: string | null
          revision_motivo: string | null
          ventana_id: string
        }
        ComputedFields: never
        Insert: {
          actor: string
          actualizado_at?: string
          codigo: string
          creado_at?: string
          destinatario_id: string
          estado: string
          historial?: NonNullable<Json>
          id: string
          revisado_at?: string | null
          revisado_por?: string | null
          revision_motivo?: string | null
          ventana_id: string
        }
        Update: {
          actor?: string
          actualizado_at?: string
          codigo?: string
          creado_at?: string
          destinatario_id?: string
          estado?: string
          historial?: NonNullable<Json>
          id?: string
          revisado_at?: string | null
          revisado_por?: string | null
          revision_motivo?: string | null
          ventana_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "campana_qa_procesamientos_destinatario_id_fkey"
            columns: ["destinatario_id"]
            isOneToOne: false
            referencedRelation: "campana_destinatarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campana_qa_procesamientos_ventana_id_fkey"
            columns: ["ventana_id"]
            isOneToOne: true
            referencedRelation: "campana_qa_ventanas"
            referencedColumns: ["id"]
          },
        ]
      }
      campana_qa_ventanas: {
        Row: {
          abierta_at: string
          campana_id: string
          campana_revision: number
          claim_token: string | null
          consumida_at: string | null
          destinatario_id: string
          estado: string
          expira_at: string
          fuente_id: number
          id: string
          kommo_contact_id: number
          plantilla_id: number
          qa_autorizacion_id: string
          responsable: string
          revocada_at: string | null
          revocada_por: string | null
          salesbot_id: number
          telefono: string
        }
        ComputedFields: never
        Insert: {
          abierta_at?: string
          campana_id: string
          campana_revision: number
          claim_token?: string | null
          consumida_at?: string | null
          destinatario_id: string
          estado?: string
          expira_at: string
          fuente_id?: number
          id?: string
          kommo_contact_id: number
          plantilla_id?: number
          qa_autorizacion_id: string
          responsable: string
          revocada_at?: string | null
          revocada_por?: string | null
          salesbot_id?: number
          telefono: string
        }
        Update: {
          abierta_at?: string
          campana_id?: string
          campana_revision?: number
          claim_token?: string | null
          consumida_at?: string | null
          destinatario_id?: string
          estado?: string
          expira_at?: string
          fuente_id?: number
          id?: string
          kommo_contact_id?: number
          plantilla_id?: number
          qa_autorizacion_id?: string
          responsable?: string
          revocada_at?: string | null
          revocada_por?: string | null
          salesbot_id?: number
          telefono?: string
        }
        Relationships: [
          {
            foreignKeyName: "campana_qa_ventanas_campana_id_fkey"
            columns: ["campana_id"]
            isOneToOne: false
            referencedRelation: "campanas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campana_qa_ventanas_destinatario_id_fkey"
            columns: ["destinatario_id"]
            isOneToOne: false
            referencedRelation: "campana_destinatarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campana_qa_ventanas_qa_autorizacion_id_fkey"
            columns: ["qa_autorizacion_id"]
            isOneToOne: false
            referencedRelation: "campana_qa_autorizaciones"
            referencedColumns: ["id"]
          },
        ]
      }
      campanas: {
        Row: {
          contenido: NonNullable<Json>
          created_at: string
          created_by: string
          estado: string
          id: string
          programada_para: string | null
          promocion_id: string | null
          revision: number
          updated_at: string
          updated_by: string
        }
        ComputedFields: never
        Insert: {
          contenido: NonNullable<Json>
          created_at?: string
          created_by?: string
          estado?: string
          id?: string
          programada_para?: string | null
          promocion_id?: string | null
          revision?: number
          updated_at?: string
          updated_by?: string
        }
        Update: {
          contenido?: NonNullable<Json>
          created_at?: string
          created_by?: string
          estado?: string
          id?: string
          programada_para?: string | null
          promocion_id?: string | null
          revision?: number
          updated_at?: string
          updated_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "campanas_promocion_id_fkey"
            columns: ["promocion_id"]
            isOneToOne: false
            referencedRelation: "promociones"
            referencedColumns: ["id"]
          },
        ]
      }
      cliente_clasificacion_marcas: {
        Row: {
          accion: string
          cliente_id: string
          created_at: string
          id: string
          motivo: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          accion: string
          cliente_id: string
          created_at?: string
          id?: string
          motivo: string
          user_id: string
        }
        Update: {
          accion?: string
          cliente_id?: string
          created_at?: string
          id?: string
          motivo?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cliente_clasificacion_marcas_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cliente_clasificacion_marcas_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes_publico"
            referencedColumns: ["id"]
          },
        ]
      }
      cliente_cumpleanos: {
        Row: {
          actualizado_at: string
          actualizado_por: string
          cliente_id: string
          dia: number
          mes: number
          origen: string
          revision: number
          solicitud_id: string | null
        }
        ComputedFields: never
        Insert: {
          actualizado_at?: string
          actualizado_por: string
          cliente_id: string
          dia: number
          mes: number
          origen?: string
          revision?: number
          solicitud_id?: string | null
        }
        Update: {
          actualizado_at?: string
          actualizado_por?: string
          cliente_id?: string
          dia?: number
          mes?: number
          origen?: string
          revision?: number
          solicitud_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cliente_cumpleanos_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: true
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cliente_cumpleanos_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: true
            referencedRelation: "clientes_publico"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cliente_cumpleanos_solicitud_id_fkey"
            columns: ["solicitud_id"]
            isOneToOne: false
            referencedRelation: "cumpleanos_solicitudes"
            referencedColumns: ["id"]
          },
        ]
      }
      clientes: {
        Row: {
          acepta_datos_personales: boolean
          acepta_datos_personales_at: string | null
          acepta_datos_personales_version: string | null
          activo: boolean
          created_at: string
          direccion: string | null
          dni: string | null
          email: string | null
          id: string
          kommo_contact_id: number | null
          kommo_lead_id: number | null
          nombre: string
          notas: string | null
          telefono: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          acepta_datos_personales?: boolean
          acepta_datos_personales_at?: string | null
          acepta_datos_personales_version?: string | null
          activo?: boolean
          created_at?: string
          direccion?: string | null
          dni?: string | null
          email?: string | null
          id?: string
          kommo_contact_id?: number | null
          kommo_lead_id?: number | null
          nombre: string
          notas?: string | null
          telefono?: string | null
          updated_at?: string
        }
        Update: {
          acepta_datos_personales?: boolean
          acepta_datos_personales_at?: string | null
          acepta_datos_personales_version?: string | null
          activo?: boolean
          created_at?: string
          direccion?: string | null
          dni?: string | null
          email?: string | null
          id?: string
          kommo_contact_id?: number | null
          kommo_lead_id?: number | null
          nombre?: string
          notas?: string | null
          telefono?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      consentimiento_bajas_v5: {
        Row: {
          created_at: string
          evidencia: string | null
          kommo_contact_id: number | null
          mensaje_id: string
          origen: string
          qa_revocadas: number
          recibido_at: string
          registrado_por: string | null
          resultado: string
          revocados: number
          telefono: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          evidencia?: string | null
          kommo_contact_id?: number | null
          mensaje_id: string
          origen?: string
          qa_revocadas?: number
          recibido_at: string
          registrado_por?: string | null
          resultado?: string
          revocados?: number
          telefono: string
        }
        Update: {
          created_at?: string
          evidencia?: string | null
          kommo_contact_id?: number | null
          mensaje_id?: string
          origen?: string
          qa_revocadas?: number
          recibido_at?: string
          registrado_por?: string | null
          resultado?: string
          revocados?: number
          telefono?: string
        }
        Relationships: []
      }
      consentimiento_contrato_aceptaciones: {
        Row: {
          cliente_id: string
          consentimiento_id: string | null
          created_at: string
          firma_at: string
          firma_por: string
          id: string
          numero_contrato: string
          registrado_por: string
          resultado: string
          telefono: string | null
          texto: string
          texto_sha256: string
          texto_version: string
        }
        ComputedFields: never
        Insert: {
          cliente_id: string
          consentimiento_id?: string | null
          created_at?: string
          firma_at: string
          firma_por: string
          id: string
          numero_contrato: string
          registrado_por: string
          resultado: string
          telefono?: string | null
          texto: string
          texto_sha256: string
          texto_version: string
        }
        Update: {
          cliente_id?: string
          consentimiento_id?: string | null
          created_at?: string
          firma_at?: string
          firma_por?: string
          id?: string
          numero_contrato?: string
          registrado_por?: string
          resultado?: string
          telefono?: string | null
          texto?: string
          texto_sha256?: string
          texto_version?: string
        }
        Relationships: [
          {
            foreignKeyName: "consentimiento_contrato_aceptaciones_consentimiento_id_fkey"
            columns: ["consentimiento_id"]
            isOneToOne: false
            referencedRelation: "consentimientos_promocionales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consentimiento_contrato_aceptaciones_texto_version_fkey"
            columns: ["texto_version"]
            isOneToOne: false
            referencedRelation: "consentimiento_textos"
            referencedColumns: ["version"]
          },
        ]
      }
      consentimiento_textos: {
        Row: {
          created_at: string
          texto: string
          texto_sha256: string
          version: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          texto: string
          texto_sha256: string
          version: string
        }
        Update: {
          created_at?: string
          texto?: string
          texto_sha256?: string
          version?: string
        }
        Relationships: []
      }
      consentimientos_promocionales: {
        Row: {
          canal: string
          cliente_id: string
          created_at: string
          estado: string
          evidencia: string
          finalidad: string
          id: string
          ocurrido_at: string
          origen: string
          registrado_por: string
          revision: number
          telefono: string
          texto_version: string
        }
        ComputedFields: never
        Insert: {
          canal?: string
          cliente_id: string
          created_at?: string
          estado: string
          evidencia: string
          finalidad?: string
          id?: string
          ocurrido_at: string
          origen: string
          registrado_por?: string
          revision: number
          telefono: string
          texto_version: string
        }
        Update: {
          canal?: string
          cliente_id?: string
          created_at?: string
          estado?: string
          evidencia?: string
          finalidad?: string
          id?: string
          ocurrido_at?: string
          origen?: string
          registrado_por?: string
          revision?: number
          telefono?: string
          texto_version?: string
        }
        Relationships: [
          {
            foreignKeyName: "consentimientos_promocionales_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consentimientos_promocionales_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes_publico"
            referencedColumns: ["id"]
          },
        ]
      }
      contrato_correcciones: {
        Row: {
          antes: NonNullable<Json>
          corregido_por: string
          created_at: string
          despues: NonNullable<Json>
          id: string
          motivo: string
          numero_contrato: string
        }
        ComputedFields: never
        Insert: {
          antes: NonNullable<Json>
          corregido_por: string
          created_at?: string
          despues: NonNullable<Json>
          id?: string
          motivo: string
          numero_contrato: string
        }
        Update: {
          antes?: NonNullable<Json>
          corregido_por?: string
          created_at?: string
          despues?: NonNullable<Json>
          id?: string
          motivo?: string
          numero_contrato?: string
        }
        Relationships: [
          {
            foreignKeyName: "contrato_correcciones_numero_contrato_fkey"
            columns: ["numero_contrato"]
            isOneToOne: false
            referencedRelation: "contratos"
            referencedColumns: ["numero_contrato"]
          },
        ]
      }
      contrato_creaciones: {
        Row: {
          clave: string
          creado_por: string
          created_at: string
          numero_contrato: string
          resultado: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          clave: string
          creado_por: string
          created_at?: string
          numero_contrato: string
          resultado: NonNullable<Json>
        }
        Update: {
          clave?: string
          creado_por?: string
          created_at?: string
          numero_contrato?: string
          resultado?: NonNullable<Json>
        }
        Relationships: []
      }
      contratos: {
        Row: {
          cliente_acepta_datos_at_snapshot: string | null
          cliente_acepta_datos_snapshot: boolean
          cliente_direccion_snapshot: string | null
          cliente_dni_snapshot: string | null
          cliente_id: string
          cliente_nombre_snapshot: string
          cliente_telefono_snapshot: string | null
          created_at: string
          numero_contrato: string
          sellado_at: string | null
          sellado_por: string | null
          snapshot_confianza: string
          snapshot_origen: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cliente_acepta_datos_at_snapshot?: string | null
          cliente_acepta_datos_snapshot?: boolean
          cliente_direccion_snapshot?: string | null
          cliente_dni_snapshot?: string | null
          cliente_id: string
          cliente_nombre_snapshot: string
          cliente_telefono_snapshot?: string | null
          created_at?: string
          numero_contrato: string
          sellado_at?: string | null
          sellado_por?: string | null
          snapshot_confianza?: string
          snapshot_origen?: string
          updated_at?: string
        }
        Update: {
          cliente_acepta_datos_at_snapshot?: string | null
          cliente_acepta_datos_snapshot?: boolean
          cliente_direccion_snapshot?: string | null
          cliente_dni_snapshot?: string | null
          cliente_id?: string
          cliente_nombre_snapshot?: string
          cliente_telefono_snapshot?: string | null
          created_at?: string
          numero_contrato?: string
          sellado_at?: string | null
          sellado_por?: string | null
          snapshot_confianza?: string
          snapshot_origen?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "contratos_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contratos_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes_publico"
            referencedColumns: ["id"]
          },
        ]
      }
      cumpleanos_solicitudes: {
        Row: {
          bot_iniciado_at: string | null
          bot_iniciado_por: string | null
          cerrado_at: string | null
          cerrado_por: string | null
          cliente_id: string
          creado_por: string
          created_at: string
          estado: string
          id: string
          kommo_contact_id: number
          kommo_lead_id: number
          numero_contrato: string | null
          origen: string
          outbox_id: string | null
          respuesta_dia: number | null
          respuesta_mes: number | null
          respuesta_texto: string | null
          resultado: NonNullable<Json>
          telefono_autorizado: string | null
          ultima_revision_at: string | null
          updated_at: string
          vence_at: string
        }
        ComputedFields: never
        Insert: {
          bot_iniciado_at?: string | null
          bot_iniciado_por?: string | null
          cerrado_at?: string | null
          cerrado_por?: string | null
          cliente_id: string
          creado_por: string
          created_at?: string
          estado?: string
          id?: string
          kommo_contact_id: number
          kommo_lead_id: number
          numero_contrato?: string | null
          origen?: string
          outbox_id?: string | null
          respuesta_dia?: number | null
          respuesta_mes?: number | null
          respuesta_texto?: string | null
          resultado?: NonNullable<Json>
          telefono_autorizado?: string | null
          ultima_revision_at?: string | null
          updated_at?: string
          vence_at: string
        }
        Update: {
          bot_iniciado_at?: string | null
          bot_iniciado_por?: string | null
          cerrado_at?: string | null
          cerrado_por?: string | null
          cliente_id?: string
          creado_por?: string
          created_at?: string
          estado?: string
          id?: string
          kommo_contact_id?: number
          kommo_lead_id?: number
          numero_contrato?: string | null
          origen?: string
          outbox_id?: string | null
          respuesta_dia?: number | null
          respuesta_mes?: number | null
          respuesta_texto?: string | null
          resultado?: NonNullable<Json>
          telefono_autorizado?: string | null
          ultima_revision_at?: string | null
          updated_at?: string
          vence_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cumpleanos_solicitudes_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cumpleanos_solicitudes_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes_publico"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cumpleanos_solicitudes_outbox_id_fkey"
            columns: ["outbox_id"]
            isOneToOne: false
            referencedRelation: "kommo_devolucion_outbox"
            referencedColumns: ["id"]
          },
        ]
      }
      devolucion_inspeccion_rectificaciones: {
        Row: {
          created_at: string
          detalle: NonNullable<Json>
          id: string
          inspeccion_id: string
          motivo: string
          rectificado_por: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          detalle: NonNullable<Json>
          id?: string
          inspeccion_id: string
          motivo: string
          rectificado_por?: string
        }
        Update: {
          created_at?: string
          detalle?: NonNullable<Json>
          id?: string
          inspeccion_id?: string
          motivo?: string
          rectificado_por?: string
        }
        Relationships: [
          {
            foreignKeyName: "devolucion_inspeccion_rectificaciones_inspeccion_id_fkey"
            columns: ["inspeccion_id"]
            isOneToOne: false
            referencedRelation: "devolucion_inspecciones"
            referencedColumns: ["id"]
          },
        ]
      }
      devolucion_inspecciones: {
        Row: {
          alquiler_id: string
          created_at: string
          id: string
          inspeccionado_por: string
          numero_contrato: string
          observacion: string | null
          piezas: NonNullable<Json>
          recibido_fisicamente_at: string
          tiene_incidencias: boolean
        }
        ComputedFields: never
        Insert: {
          alquiler_id: string
          created_at?: string
          id?: string
          inspeccionado_por?: string
          numero_contrato: string
          observacion?: string | null
          piezas?: NonNullable<Json>
          recibido_fisicamente_at: string
          tiene_incidencias: boolean
        }
        Update: {
          alquiler_id?: string
          created_at?: string
          id?: string
          inspeccionado_por?: string
          numero_contrato?: string
          observacion?: string | null
          piezas?: NonNullable<Json>
          recibido_fisicamente_at?: string
          tiene_incidencias?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "devolucion_inspecciones_alquiler_id_fkey"
            columns: ["alquiler_id"]
            isOneToOne: true
            referencedRelation: "alquileres"
            referencedColumns: ["id"]
          },
        ]
      }
      disfraces: {
        Row: {
          activo: boolean
          categoria: Database["public"]["Enums"]["disfraz_categoria"]
          categoria_vestuario: string | null
          condicion_general: Database["public"]["Enums"]["disfraz_condicion"]
          created_at: string
          created_by: string | null
          deactivated_at: string | null
          deactivated_reason: string | null
          descripcion: string | null
          estado_alquiler: Database["public"]["Enums"]["disfraz_estado_alquiler"]
          estado_antes_baja:
            | Database["public"]["Enums"]["disfraz_estado_alquiler"]
            | null
          fecha_alta: string
          genero: Database["public"]["Enums"]["disfraz_genero"]
          id: string
          imagen_url: string | null
          importacion_id: string | null
          nombre: string
          notas: string | null
          precio_alquiler: number | null
          sku: string
          subcategoria: string | null
          subcategorias: string[]
          talla: string | null
          temporada: string | null
          ubicacion_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          categoria?: Database["public"]["Enums"]["disfraz_categoria"]
          categoria_vestuario?: string | null
          condicion_general?: Database["public"]["Enums"]["disfraz_condicion"]
          created_at?: string
          created_by?: string | null
          deactivated_at?: string | null
          deactivated_reason?: string | null
          descripcion?: string | null
          estado_alquiler?: Database["public"]["Enums"]["disfraz_estado_alquiler"]
          estado_antes_baja?:
            | Database["public"]["Enums"]["disfraz_estado_alquiler"]
            | null
          fecha_alta?: string
          genero?: Database["public"]["Enums"]["disfraz_genero"]
          id?: string
          imagen_url?: string | null
          importacion_id?: string | null
          nombre: string
          notas?: string | null
          precio_alquiler?: number | null
          sku: string
          subcategoria?: string | null
          subcategorias?: string[]
          talla?: string | null
          temporada?: string | null
          ubicacion_id?: string | null
          updated_at?: string
        }
        Update: {
          activo?: boolean
          categoria?: Database["public"]["Enums"]["disfraz_categoria"]
          categoria_vestuario?: string | null
          condicion_general?: Database["public"]["Enums"]["disfraz_condicion"]
          created_at?: string
          created_by?: string | null
          deactivated_at?: string | null
          deactivated_reason?: string | null
          descripcion?: string | null
          estado_alquiler?: Database["public"]["Enums"]["disfraz_estado_alquiler"]
          estado_antes_baja?:
            | Database["public"]["Enums"]["disfraz_estado_alquiler"]
            | null
          fecha_alta?: string
          genero?: Database["public"]["Enums"]["disfraz_genero"]
          id?: string
          imagen_url?: string | null
          importacion_id?: string | null
          nombre?: string
          notas?: string | null
          precio_alquiler?: number | null
          sku?: string
          subcategoria?: string | null
          subcategorias?: string[]
          talla?: string | null
          temporada?: string | null
          ubicacion_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "disfraces_importacion_id_fkey"
            columns: ["importacion_id"]
            isOneToOne: false
            referencedRelation: "importaciones_inventario"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "disfraces_ubicacion_id_fkey"
            columns: ["ubicacion_id"]
            isOneToOne: false
            referencedRelation: "ubicaciones"
            referencedColumns: ["id"]
          },
        ]
      }
      disfraz_fotos: {
        Row: {
          created_at: string
          disfraz_id: string
          drive_file_id: string | null
          es_principal: boolean
          height: number | null
          id: string
          orden: number
          origen: string
          size_bytes: number | null
          storage_path: string | null
          updated_at: string
          uploaded_by: string | null
          url: string
          width: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          disfraz_id: string
          drive_file_id?: string | null
          es_principal?: boolean
          height?: number | null
          id?: string
          orden?: number
          origen?: string
          size_bytes?: number | null
          storage_path?: string | null
          updated_at?: string
          uploaded_by?: string | null
          url: string
          width?: number | null
        }
        Update: {
          created_at?: string
          disfraz_id?: string
          drive_file_id?: string | null
          es_principal?: boolean
          height?: number | null
          id?: string
          orden?: number
          origen?: string
          size_bytes?: number | null
          storage_path?: string | null
          updated_at?: string
          uploaded_by?: string | null
          url?: string
          width?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "disfraz_fotos_disfraz_id_fkey"
            columns: ["disfraz_id"]
            isOneToOne: false
            referencedRelation: "disfraces"
            referencedColumns: ["id"]
          },
        ]
      }
      drive_folders_default: {
        Row: {
          activo: boolean
          created_at: string
          created_by: string | null
          id: string
          label: string | null
          orden: number
          updated_at: string
          url: string
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          created_at?: string
          created_by?: string | null
          id?: string
          label?: string | null
          orden?: number
          updated_at?: string
          url: string
        }
        Update: {
          activo?: boolean
          created_at?: string
          created_by?: string | null
          id?: string
          label?: string | null
          orden?: number
          updated_at?: string
          url?: string
        }
        Relationships: []
      }
      drive_sync_jobs: {
        Row: {
          created_at: string
          error_message: string | null
          errors: number
          finished_at: string | null
          folder_urls: string[]
          id: string
          log: NonNullable<Json>
          matched: number
          not_found: number
          pending_files: NonNullable<Json>
          processed: number
          review_items: NonNullable<Json>
          skipped_ambiguous: number
          skipped_has_photo: number
          status: string
          total: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_message?: string | null
          errors?: number
          finished_at?: string | null
          folder_urls?: string[]
          id?: string
          log?: NonNullable<Json>
          matched?: number
          not_found?: number
          pending_files?: NonNullable<Json>
          processed?: number
          review_items?: NonNullable<Json>
          skipped_ambiguous?: number
          skipped_has_photo?: number
          status?: string
          total?: number
          updated_at?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          error_message?: string | null
          errors?: number
          finished_at?: string | null
          folder_urls?: string[]
          id?: string
          log?: NonNullable<Json>
          matched?: number
          not_found?: number
          pending_files?: NonNullable<Json>
          processed?: number
          review_items?: NonNullable<Json>
          skipped_ambiguous?: number
          skipped_has_photo?: number
          status?: string
          total?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      importaciones_inventario: {
        Row: {
          archivo: string
          creados: number
          created_at: string
          estado: string
          id: string
          importado_por: string
          revertido_at: string | null
          revertido_por: string | null
          total_filas: number
        }
        ComputedFields: never
        Insert: {
          archivo: string
          creados?: number
          created_at?: string
          estado?: string
          id?: string
          importado_por: string
          revertido_at?: string | null
          revertido_por?: string | null
          total_filas?: number
        }
        Update: {
          archivo?: string
          creados?: number
          created_at?: string
          estado?: string
          id?: string
          importado_por?: string
          revertido_at?: string | null
          revertido_por?: string | null
          total_filas?: number
        }
        Relationships: []
      }
      kommo_devolucion_outbox: {
        Row: {
          claim_generation: number
          claim_owner: string | null
          claim_phase: string
          claim_token: string | null
          created_at: string
          estado: string
          id: string
          intentos: number
          kommo_lead_id: number
          numero_contrato: string
          procesado_at: string | null
          recepcion_final_at: string
          resultado: NonNullable<Json>
          ultimo_error: string | null
          ultimo_error_codigo: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          claim_generation?: number
          claim_owner?: string | null
          claim_phase?: string
          claim_token?: string | null
          created_at?: string
          estado?: string
          id?: string
          intentos?: number
          kommo_lead_id: number
          numero_contrato: string
          procesado_at?: string | null
          recepcion_final_at: string
          resultado?: NonNullable<Json>
          ultimo_error?: string | null
          ultimo_error_codigo?: string | null
          updated_at?: string
        }
        Update: {
          claim_generation?: number
          claim_owner?: string | null
          claim_phase?: string
          claim_token?: string | null
          created_at?: string
          estado?: string
          id?: string
          intentos?: number
          kommo_lead_id?: number
          numero_contrato?: string
          procesado_at?: string | null
          recepcion_final_at?: string
          resultado?: NonNullable<Json>
          ultimo_error?: string | null
          ultimo_error_codigo?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "kommo_devolucion_outbox_numero_contrato_fkey"
            columns: ["numero_contrato"]
            isOneToOne: true
            referencedRelation: "contratos"
            referencedColumns: ["numero_contrato"]
          },
        ]
      }
      kommo_devolucion_scheduler_runs: {
        Row: {
          created_at: string
          detalle: NonNullable<Json>
          estado: string
          finished_at: string | null
          id: string
          owner: string
          started_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          detalle?: NonNullable<Json>
          estado: string
          finished_at?: string | null
          id?: string
          owner: string
          started_at?: string
        }
        Update: {
          created_at?: string
          detalle?: NonNullable<Json>
          estado?: string
          finished_at?: string | null
          id?: string
          owner?: string
          started_at?: string
        }
        Relationships: []
      }
      kommo_envios: {
        Row: {
          alquiler_id: string | null
          cliente_id: string | null
          created_at: string
          enviado_kommo_at: string | null
          estado: Database["public"]["Enums"]["kommo_envio_estado"]
          id: string
          intentos: number
          kommo_contact_id: number | null
          kommo_file_uuid: string | null
          kommo_lead_id: number | null
          kommo_version_uuid: string | null
          mensaje_usuario: string | null
          numero_contrato: string
          pdf_path: string | null
          proximo_intento_at: string | null
          reintentable: boolean
          respuesta: NonNullable<Json>
          tipo: Database["public"]["Enums"]["kommo_envio_tipo"]
          ultimo_error: string | null
          ultimo_intento_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alquiler_id?: string | null
          cliente_id?: string | null
          created_at?: string
          enviado_kommo_at?: string | null
          estado?: Database["public"]["Enums"]["kommo_envio_estado"]
          id?: string
          intentos?: number
          kommo_contact_id?: number | null
          kommo_file_uuid?: string | null
          kommo_lead_id?: number | null
          kommo_version_uuid?: string | null
          mensaje_usuario?: string | null
          numero_contrato: string
          pdf_path?: string | null
          proximo_intento_at?: string | null
          reintentable?: boolean
          respuesta?: NonNullable<Json>
          tipo: Database["public"]["Enums"]["kommo_envio_tipo"]
          ultimo_error?: string | null
          ultimo_intento_at?: string | null
          updated_at?: string
        }
        Update: {
          alquiler_id?: string | null
          cliente_id?: string | null
          created_at?: string
          enviado_kommo_at?: string | null
          estado?: Database["public"]["Enums"]["kommo_envio_estado"]
          id?: string
          intentos?: number
          kommo_contact_id?: number | null
          kommo_file_uuid?: string | null
          kommo_lead_id?: number | null
          kommo_version_uuid?: string | null
          mensaje_usuario?: string | null
          numero_contrato?: string
          pdf_path?: string | null
          proximo_intento_at?: string | null
          reintentable?: boolean
          respuesta?: NonNullable<Json>
          tipo?: Database["public"]["Enums"]["kommo_envio_tipo"]
          ultimo_error?: string | null
          ultimo_intento_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "kommo_envios_alquiler_id_fkey"
            columns: ["alquiler_id"]
            isOneToOne: false
            referencedRelation: "alquileres"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kommo_envios_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kommo_envios_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes_publico"
            referencedColumns: ["id"]
          },
        ]
      }
      kommo_eventos_inbound: {
        Row: {
          account_id: number | null
          created_at: string
          dedupe_key: string
          estado: string
          id: string
          intentos: number
          kommo_lead_id: number
          last_modified: number | null
          motivo_ignorado: string | null
          old_status_id: number | null
          payload: NonNullable<Json>
          pipeline_id: number | null
          procesado_at: string | null
          proximo_intento_at: string | null
          reintentable: boolean
          status_id: number | null
          ultimo_error: string | null
          ultimo_intento_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_id?: number | null
          created_at?: string
          dedupe_key: string
          estado?: string
          id?: string
          intentos?: number
          kommo_lead_id: number
          last_modified?: number | null
          motivo_ignorado?: string | null
          old_status_id?: number | null
          payload?: NonNullable<Json>
          pipeline_id?: number | null
          procesado_at?: string | null
          proximo_intento_at?: string | null
          reintentable?: boolean
          status_id?: number | null
          ultimo_error?: string | null
          ultimo_intento_at?: string | null
          updated_at?: string
        }
        Update: {
          account_id?: number | null
          created_at?: string
          dedupe_key?: string
          estado?: string
          id?: string
          intentos?: number
          kommo_lead_id?: number
          last_modified?: number | null
          motivo_ignorado?: string | null
          old_status_id?: number | null
          payload?: NonNullable<Json>
          pipeline_id?: number | null
          procesado_at?: string | null
          proximo_intento_at?: string | null
          reintentable?: boolean
          status_id?: number | null
          ultimo_error?: string | null
          ultimo_intento_at?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      kommo_prereservas: {
        Row: {
          a_cuenta: number | null
          alquiler_numero_contrato: string | null
          canal_origen: string | null
          cliente_id: string | null
          cliente_match_origen: string | null
          created_at: string
          direccion: string | null
          dni: string | null
          estado: string
          faltantes: string[]
          fecha_devuelve: string | null
          fecha_recoge: string | null
          id: string
          kommo_contact_id: number | null
          kommo_last_modified: number | null
          kommo_lead_id: number
          medio_pago: string | null
          nombre: string | null
          payload: NonNullable<Json>
          pipeline_id: number | null
          revisado_at: string | null
          revisado_por: string | null
          sku_texto: string | null
          status_id: number | null
          telefono: string | null
          texto_disfraz_solicitado: string | null
          total: number | null
          ultimo_error: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          a_cuenta?: number | null
          alquiler_numero_contrato?: string | null
          canal_origen?: string | null
          cliente_id?: string | null
          cliente_match_origen?: string | null
          created_at?: string
          direccion?: string | null
          dni?: string | null
          estado?: string
          faltantes?: string[]
          fecha_devuelve?: string | null
          fecha_recoge?: string | null
          id?: string
          kommo_contact_id?: number | null
          kommo_last_modified?: number | null
          kommo_lead_id: number
          medio_pago?: string | null
          nombre?: string | null
          payload?: NonNullable<Json>
          pipeline_id?: number | null
          revisado_at?: string | null
          revisado_por?: string | null
          sku_texto?: string | null
          status_id?: number | null
          telefono?: string | null
          texto_disfraz_solicitado?: string | null
          total?: number | null
          ultimo_error?: string | null
          updated_at?: string
        }
        Update: {
          a_cuenta?: number | null
          alquiler_numero_contrato?: string | null
          canal_origen?: string | null
          cliente_id?: string | null
          cliente_match_origen?: string | null
          created_at?: string
          direccion?: string | null
          dni?: string | null
          estado?: string
          faltantes?: string[]
          fecha_devuelve?: string | null
          fecha_recoge?: string | null
          id?: string
          kommo_contact_id?: number | null
          kommo_last_modified?: number | null
          kommo_lead_id?: number
          medio_pago?: string | null
          nombre?: string | null
          payload?: NonNullable<Json>
          pipeline_id?: number | null
          revisado_at?: string | null
          revisado_por?: string | null
          sku_texto?: string | null
          status_id?: number | null
          telefono?: string | null
          texto_disfraz_solicitado?: string | null
          total?: number | null
          ultimo_error?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "kommo_prereservas_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kommo_prereservas_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes_publico"
            referencedColumns: ["id"]
          },
        ]
      }
      movimientos: {
        Row: {
          created_at: string
          disfraz_id: string
          id: string
          motivo: string | null
          tipo: Database["public"]["Enums"]["movimiento_tipo"]
          ubicacion_destino_id: string | null
          ubicacion_origen_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          disfraz_id: string
          id?: string
          motivo?: string | null
          tipo: Database["public"]["Enums"]["movimiento_tipo"]
          ubicacion_destino_id?: string | null
          ubicacion_origen_id?: string | null
          user_id?: string
        }
        Update: {
          created_at?: string
          disfraz_id?: string
          id?: string
          motivo?: string | null
          tipo?: Database["public"]["Enums"]["movimiento_tipo"]
          ubicacion_destino_id?: string | null
          ubicacion_origen_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "movimientos_disfraz_id_fkey"
            columns: ["disfraz_id"]
            isOneToOne: false
            referencedRelation: "disfraces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimientos_ubicacion_destino_id_fkey"
            columns: ["ubicacion_destino_id"]
            isOneToOne: false
            referencedRelation: "ubicaciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimientos_ubicacion_origen_id_fkey"
            columns: ["ubicacion_origen_id"]
            isOneToOne: false
            referencedRelation: "ubicaciones"
            referencedColumns: ["id"]
          },
        ]
      }
      ordenes_lavanderia: {
        Row: {
          comentarios: string | null
          comentarios_recepcion: string | null
          created_at: string
          disfraz_id: string
          estado: Database["public"]["Enums"]["orden_lavanderia_estado"]
          fecha_ingreso: string
          fecha_salida_estimada: string | null
          fecha_salida_real: string | null
          id: string
          origen: string | null
          prioridad: Database["public"]["Enums"]["orden_prioridad"]
          tipo_lavado: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          comentarios?: string | null
          comentarios_recepcion?: string | null
          created_at?: string
          disfraz_id: string
          estado?: Database["public"]["Enums"]["orden_lavanderia_estado"]
          fecha_ingreso?: string
          fecha_salida_estimada?: string | null
          fecha_salida_real?: string | null
          id?: string
          origen?: string | null
          prioridad?: Database["public"]["Enums"]["orden_prioridad"]
          tipo_lavado?: string | null
          updated_at?: string
          user_id?: string
        }
        Update: {
          comentarios?: string | null
          comentarios_recepcion?: string | null
          created_at?: string
          disfraz_id?: string
          estado?: Database["public"]["Enums"]["orden_lavanderia_estado"]
          fecha_ingreso?: string
          fecha_salida_estimada?: string | null
          fecha_salida_real?: string | null
          id?: string
          origen?: string | null
          prioridad?: Database["public"]["Enums"]["orden_prioridad"]
          tipo_lavado?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ordenes_lavanderia_disfraz_id_fkey"
            columns: ["disfraz_id"]
            isOneToOne: false
            referencedRelation: "disfraces"
            referencedColumns: ["id"]
          },
        ]
      }
      ordenes_taller: {
        Row: {
          comentarios: string | null
          comentarios_lavanderia: string | null
          comentarios_recepcion: string | null
          costo: number | null
          created_at: string
          disfraz_id: string
          estado: Database["public"]["Enums"]["orden_taller_estado"]
          fecha_ingreso: string
          fecha_salida_estimada: string | null
          fecha_salida_real: string | null
          id: string
          origen: Database["public"]["Enums"]["orden_taller_origen"]
          pieza_id: string | null
          prioridad: Database["public"]["Enums"]["orden_prioridad"]
          tipo_trabajo: Database["public"]["Enums"]["orden_taller_tipo_trabajo"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          comentarios?: string | null
          comentarios_lavanderia?: string | null
          comentarios_recepcion?: string | null
          costo?: number | null
          created_at?: string
          disfraz_id: string
          estado?: Database["public"]["Enums"]["orden_taller_estado"]
          fecha_ingreso?: string
          fecha_salida_estimada?: string | null
          fecha_salida_real?: string | null
          id?: string
          origen?: Database["public"]["Enums"]["orden_taller_origen"]
          pieza_id?: string | null
          prioridad?: Database["public"]["Enums"]["orden_prioridad"]
          tipo_trabajo?: Database["public"]["Enums"]["orden_taller_tipo_trabajo"]
          updated_at?: string
          user_id?: string
        }
        Update: {
          comentarios?: string | null
          comentarios_lavanderia?: string | null
          comentarios_recepcion?: string | null
          costo?: number | null
          created_at?: string
          disfraz_id?: string
          estado?: Database["public"]["Enums"]["orden_taller_estado"]
          fecha_ingreso?: string
          fecha_salida_estimada?: string | null
          fecha_salida_real?: string | null
          id?: string
          origen?: Database["public"]["Enums"]["orden_taller_origen"]
          pieza_id?: string | null
          prioridad?: Database["public"]["Enums"]["orden_prioridad"]
          tipo_trabajo?: Database["public"]["Enums"]["orden_taller_tipo_trabajo"]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ordenes_taller_disfraz_id_fkey"
            columns: ["disfraz_id"]
            isOneToOne: false
            referencedRelation: "disfraces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordenes_taller_pieza_id_fkey"
            columns: ["pieza_id"]
            isOneToOne: false
            referencedRelation: "piezas"
            referencedColumns: ["id"]
          },
        ]
      }
      permissions: {
        Row: {
          action: string
          id: string
          module: string
        }
        ComputedFields: never
        Insert: {
          action: string
          id?: string
          module: string
        }
        Update: {
          action?: string
          id?: string
          module?: string
        }
        Relationships: []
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
        ComputedFields: never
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
          almacen_operativo_id: string | null
          apellidos: string | null
          celular: string | null
          created_at: string
          dni: string
          exclude_from_metrics: boolean
          id: string
          nombre_completo: string
          role_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          almacen_operativo_id?: string | null
          apellidos?: string | null
          celular?: string | null
          created_at?: string
          dni: string
          exclude_from_metrics?: boolean
          id: string
          nombre_completo: string
          role_id?: string | null
          updated_at?: string
        }
        Update: {
          activo?: boolean
          almacen_operativo_id?: string | null
          apellidos?: string | null
          celular?: string | null
          created_at?: string
          dni?: string
          exclude_from_metrics?: boolean
          id?: string
          nombre_completo?: string
          role_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_almacen_operativo_id_fkey"
            columns: ["almacen_operativo_id"]
            isOneToOne: false
            referencedRelation: "ubicaciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
        ]
      }
      promocion_usos: {
        Row: {
          aplicado_por: string
          cliente_id: string
          condiciones: NonNullable<Json>
          created_at: string
          descuento: number
          estado: string
          estado_at: string | null
          estado_motivo: string | null
          estado_por: string | null
          id: string
          importe_original: number
          numero_contrato: string | null
          periodo: string
          promocion_id: string
          promocion_version: number
        }
        ComputedFields: never
        Insert: {
          aplicado_por: string
          cliente_id: string
          condiciones: NonNullable<Json>
          created_at?: string
          descuento: number
          estado?: string
          estado_at?: string | null
          estado_motivo?: string | null
          estado_por?: string | null
          id?: string
          importe_original: number
          numero_contrato?: string | null
          periodo: string
          promocion_id: string
          promocion_version: number
        }
        Update: {
          aplicado_por?: string
          cliente_id?: string
          condiciones?: NonNullable<Json>
          created_at?: string
          descuento?: number
          estado?: string
          estado_at?: string | null
          estado_motivo?: string | null
          estado_por?: string | null
          id?: string
          importe_original?: number
          numero_contrato?: string | null
          periodo?: string
          promocion_id?: string
          promocion_version?: number
        }
        Relationships: [
          {
            foreignKeyName: "promocion_usos_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "promocion_usos_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes_publico"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "promocion_usos_numero_contrato_fkey"
            columns: ["numero_contrato"]
            isOneToOne: false
            referencedRelation: "contratos"
            referencedColumns: ["numero_contrato"]
          },
          {
            foreignKeyName: "promocion_usos_promocion_id_fkey"
            columns: ["promocion_id"]
            isOneToOne: false
            referencedRelation: "promociones"
            referencedColumns: ["id"]
          },
        ]
      }
      promociones: {
        Row: {
          activo: boolean
          created_at: string
          created_by: string | null
          descripcion: string | null
          descuento_tipo: string
          descuento_valor: number
          id: string
          limite_por_cliente: number
          nombre: string
          periodo_limite: string
          segmentos: string[]
          tipo: string
          updated_at: string
          updated_by: string | null
          version: number
          vigencia_fin: string | null
          vigencia_inicio: string | null
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          created_at?: string
          created_by?: string | null
          descripcion?: string | null
          descuento_tipo: string
          descuento_valor: number
          id?: string
          limite_por_cliente?: number
          nombre: string
          periodo_limite?: string
          segmentos?: string[]
          tipo: string
          updated_at?: string
          updated_by?: string | null
          version?: number
          vigencia_fin?: string | null
          vigencia_inicio?: string | null
        }
        Update: {
          activo?: boolean
          created_at?: string
          created_by?: string | null
          descripcion?: string | null
          descuento_tipo?: string
          descuento_valor?: number
          id?: string
          limite_por_cliente?: number
          nombre?: string
          periodo_limite?: string
          segmentos?: string[]
          tipo?: string
          updated_at?: string
          updated_by?: string | null
          version?: number
          vigencia_fin?: string | null
          vigencia_inicio?: string | null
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
        ComputedFields: never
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
      role_permissions: {
        Row: {
          id: string
          permission_id: string
          role_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          permission_id: string
          role_id: string
        }
        Update: {
          id?: string
          permission_id?: string
          role_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "role_permissions_permission_id_fkey"
            columns: ["permission_id"]
            isOneToOne: false
            referencedRelation: "permissions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "role_permissions_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
        ]
      }
      roles: {
        Row: {
          created_at: string | null
          descripcion: string | null
          es_sistema: boolean | null
          id: string
          nombre: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          descripcion?: string | null
          es_sistema?: boolean | null
          id?: string
          nombre: string
        }
        Update: {
          created_at?: string | null
          descripcion?: string | null
          es_sistema?: boolean | null
          id?: string
          nombre?: string
        }
        Relationships: []
      }
      subcategoria_suggestions_cache: {
        Row: {
          categoria: string
          created_at: string
          hash: string
          payload: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          categoria: string
          created_at?: string
          hash: string
          payload: NonNullable<Json>
        }
        Update: {
          categoria?: string
          created_at?: string
          hash?: string
          payload?: NonNullable<Json>
        }
        Relationships: []
      }
      subcategoria_suggestions_feedback: {
        Row: {
          aceptadas: string[]
          categoria: string
          created_at: string
          id: string
          nombre: string
          sugeridas: string[]
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          aceptadas?: string[]
          categoria: string
          created_at?: string
          id?: string
          nombre: string
          sugeridas?: string[]
          user_id?: string | null
        }
        Update: {
          aceptadas?: string[]
          categoria?: string
          created_at?: string
          id?: string
          nombre?: string
          sugeridas?: string[]
          user_id?: string | null
        }
        Relationships: []
      }
      taxonomia_keywords: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          keyword: string
          peso: number
          tipo: string
          valor: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          keyword: string
          peso?: number
          tipo: string
          valor: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          keyword?: string
          peso?: number
          tipo?: string
          valor?: string
        }
        Relationships: []
      }
      taxonomias: {
        Row: {
          activo: boolean
          created_at: string
          created_by: string | null
          id: string
          orden: number
          parent_valor: string | null
          tipo: string
          updated_at: string
          valor: string
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          created_at?: string
          created_by?: string | null
          id?: string
          orden?: number
          parent_valor?: string | null
          tipo: string
          updated_at?: string
          valor: string
        }
        Update: {
          activo?: boolean
          created_at?: string
          created_by?: string | null
          id?: string
          orden?: number
          parent_valor?: string | null
          tipo?: string
          updated_at?: string
          valor?: string
        }
        Relationships: []
      }
      transferencia_comentarios: {
        Row: {
          comentario: string
          created_at: string
          id: string
          rol: string
          transferencia_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          comentario: string
          created_at?: string
          id?: string
          rol: string
          transferencia_id: string
          user_id: string
        }
        Update: {
          comentario?: string
          created_at?: string
          id?: string
          rol?: string
          transferencia_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "transferencia_comentarios_transferencia_id_fkey"
            columns: ["transferencia_id"]
            isOneToOne: false
            referencedRelation: "transferencias"
            referencedColumns: ["id"]
          },
        ]
      }
      transferencia_items: {
        Row: {
          created_at: string
          disfraz_id: string
          id: string
          observacion: string | null
          recepcionado_at: string | null
          recepcionado_por: string | null
          transferencia_id: string
          ubicacion_destino_final_id: string | null
          ubicacion_origen_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          disfraz_id: string
          id?: string
          observacion?: string | null
          recepcionado_at?: string | null
          recepcionado_por?: string | null
          transferencia_id: string
          ubicacion_destino_final_id?: string | null
          ubicacion_origen_id?: string | null
        }
        Update: {
          created_at?: string
          disfraz_id?: string
          id?: string
          observacion?: string | null
          recepcionado_at?: string | null
          recepcionado_por?: string | null
          transferencia_id?: string
          ubicacion_destino_final_id?: string | null
          ubicacion_origen_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "transferencia_items_disfraz_id_fkey"
            columns: ["disfraz_id"]
            isOneToOne: false
            referencedRelation: "disfraces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transferencia_items_transferencia_id_fkey"
            columns: ["transferencia_id"]
            isOneToOne: false
            referencedRelation: "transferencias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transferencia_items_ubicacion_destino_final_id_fkey"
            columns: ["ubicacion_destino_final_id"]
            isOneToOne: false
            referencedRelation: "ubicaciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transferencia_items_ubicacion_origen_id_fkey"
            columns: ["ubicacion_origen_id"]
            isOneToOne: false
            referencedRelation: "ubicaciones"
            referencedColumns: ["id"]
          },
        ]
      }
      transferencias: {
        Row: {
          almacen_destino_id: string
          almacen_origen_id: string
          cerrada_con_discrepancia: boolean
          codigo: string
          created_at: string
          estado: Database["public"]["Enums"]["traslado_estado"]
          fecha_inicio_traslado: string | null
          fecha_limite: string
          fecha_preparado: string | null
          fecha_recepcion: string | null
          fecha_recibido_destino: string | null
          fecha_solicitud: string
          id: string
          motivo: string | null
          notas: string | null
          preparado_por: string | null
          prioridad: Database["public"]["Enums"]["orden_prioridad"]
          recepcionado_por: string | null
          recibido_en_destino_por: string | null
          solicitado_por: string
          total_items: number
          trasladado_por: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          almacen_destino_id: string
          almacen_origen_id: string
          cerrada_con_discrepancia?: boolean
          codigo: string
          created_at?: string
          estado?: Database["public"]["Enums"]["traslado_estado"]
          fecha_inicio_traslado?: string | null
          fecha_limite: string
          fecha_preparado?: string | null
          fecha_recepcion?: string | null
          fecha_recibido_destino?: string | null
          fecha_solicitud?: string
          id?: string
          motivo?: string | null
          notas?: string | null
          preparado_por?: string | null
          prioridad?: Database["public"]["Enums"]["orden_prioridad"]
          recepcionado_por?: string | null
          recibido_en_destino_por?: string | null
          solicitado_por: string
          total_items?: number
          trasladado_por?: string | null
          updated_at?: string
        }
        Update: {
          almacen_destino_id?: string
          almacen_origen_id?: string
          cerrada_con_discrepancia?: boolean
          codigo?: string
          created_at?: string
          estado?: Database["public"]["Enums"]["traslado_estado"]
          fecha_inicio_traslado?: string | null
          fecha_limite?: string
          fecha_preparado?: string | null
          fecha_recepcion?: string | null
          fecha_recibido_destino?: string | null
          fecha_solicitud?: string
          id?: string
          motivo?: string | null
          notas?: string | null
          preparado_por?: string | null
          prioridad?: Database["public"]["Enums"]["orden_prioridad"]
          recepcionado_por?: string | null
          recibido_en_destino_por?: string | null
          solicitado_por?: string
          total_items?: number
          trasladado_por?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "transferencias_almacen_destino_id_fkey"
            columns: ["almacen_destino_id"]
            isOneToOne: false
            referencedRelation: "ubicaciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transferencias_almacen_origen_id_fkey"
            columns: ["almacen_origen_id"]
            isOneToOne: false
            referencedRelation: "ubicaciones"
            referencedColumns: ["id"]
          },
        ]
      }
      traslado_comentarios: {
        Row: {
          comentario: string
          created_at: string
          id: string
          rol: Database["public"]["Enums"]["traslado_comentario_rol"]
          traslado_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          comentario: string
          created_at?: string
          id?: string
          rol: Database["public"]["Enums"]["traslado_comentario_rol"]
          traslado_id: string
          user_id?: string
        }
        Update: {
          comentario?: string
          created_at?: string
          id?: string
          rol?: Database["public"]["Enums"]["traslado_comentario_rol"]
          traslado_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "traslado_comentarios_traslado_id_fkey"
            columns: ["traslado_id"]
            isOneToOne: false
            referencedRelation: "traslados"
            referencedColumns: ["id"]
          },
        ]
      }
      traslados: {
        Row: {
          almacen_destino_id: string
          almacen_origen_id: string
          alquiler_id: string | null
          created_at: string
          disfraz_id: string
          estado: Database["public"]["Enums"]["traslado_estado"]
          fecha_inicio_traslado: string | null
          fecha_limite: string
          fecha_preparado: string | null
          fecha_recepcion: string | null
          fecha_recibido_destino: string | null
          fecha_solicitud: string
          id: string
          motivo: string | null
          notas: string | null
          preparado_por: string | null
          prioridad: Database["public"]["Enums"]["orden_prioridad"]
          recepcionado_por: string | null
          recibido_en_destino_por: string | null
          solicitado_por: string
          trasladado_por: string | null
          ubicacion_destino_final_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          almacen_destino_id: string
          almacen_origen_id: string
          alquiler_id?: string | null
          created_at?: string
          disfraz_id: string
          estado?: Database["public"]["Enums"]["traslado_estado"]
          fecha_inicio_traslado?: string | null
          fecha_limite: string
          fecha_preparado?: string | null
          fecha_recepcion?: string | null
          fecha_recibido_destino?: string | null
          fecha_solicitud?: string
          id?: string
          motivo?: string | null
          notas?: string | null
          preparado_por?: string | null
          prioridad?: Database["public"]["Enums"]["orden_prioridad"]
          recepcionado_por?: string | null
          recibido_en_destino_por?: string | null
          solicitado_por: string
          trasladado_por?: string | null
          ubicacion_destino_final_id?: string | null
          updated_at?: string
        }
        Update: {
          almacen_destino_id?: string
          almacen_origen_id?: string
          alquiler_id?: string | null
          created_at?: string
          disfraz_id?: string
          estado?: Database["public"]["Enums"]["traslado_estado"]
          fecha_inicio_traslado?: string | null
          fecha_limite?: string
          fecha_preparado?: string | null
          fecha_recepcion?: string | null
          fecha_recibido_destino?: string | null
          fecha_solicitud?: string
          id?: string
          motivo?: string | null
          notas?: string | null
          preparado_por?: string | null
          prioridad?: Database["public"]["Enums"]["orden_prioridad"]
          recepcionado_por?: string | null
          recibido_en_destino_por?: string | null
          solicitado_por?: string
          trasladado_por?: string | null
          ubicacion_destino_final_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "traslados_almacen_destino_id_fkey"
            columns: ["almacen_destino_id"]
            isOneToOne: false
            referencedRelation: "ubicaciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "traslados_almacen_origen_id_fkey"
            columns: ["almacen_origen_id"]
            isOneToOne: false
            referencedRelation: "ubicaciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "traslados_alquiler_id_fkey"
            columns: ["alquiler_id"]
            isOneToOne: false
            referencedRelation: "alquileres"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "traslados_disfraz_id_fkey"
            columns: ["disfraz_id"]
            isOneToOne: false
            referencedRelation: "disfraces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "traslados_ubicacion_destino_final_id_fkey"
            columns: ["ubicacion_destino_final_id"]
            isOneToOne: false
            referencedRelation: "ubicaciones"
            referencedColumns: ["id"]
          },
        ]
      }
      ubicaciones: {
        Row: {
          activo: boolean
          created_at: string
          es_sistema: boolean
          id: string
          level: number
          nombre: string
          parent_id: string | null
          path: string
          tipo: Database["public"]["Enums"]["ubicacion_tipo"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          created_at?: string
          es_sistema?: boolean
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
          es_sistema?: boolean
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
      user_permissions: {
        Row: {
          id: string
          permission_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          permission_id: string
          user_id: string
        }
        Update: {
          id?: string
          permission_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_permissions_permission_id_fkey"
            columns: ["permission_id"]
            isOneToOne: false
            referencedRelation: "permissions"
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
        ComputedFields: never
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
      clientes_publico: {
        Row: {
          activo: boolean | null
          created_at: string | null
          id: string | null
          nombre: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          activo?: boolean | null
          created_at?: string | null
          id?: string | null
          nombre?: string | null
          updated_at?: string | null
        }
        Update: {
          activo?: boolean | null
          created_at?: string | null
          id?: string | null
          nombre?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      _ajuste_precio_coincide: {
        Args: {
          _cat: string
          _cat_vest: string[]
          _categorias: string[]
          _cv: string
          _subcategorias: string[]
          _subs: string[]
          _temp: string
          _temporadas: string[]
        }
        Returns: boolean
      }
      _categoria_comercial: {
        Args: {
          p_12m: number
          p_activo: boolean
          p_excluido: boolean
          p_fecha: string
          p_pendiente: boolean
          p_total: number
          p_ultima: string
        }
        Returns: string
      }
      _clasificacion_comercial_base: {
        Args: { p_fecha: string; p_ids?: string[] }
        Returns: {
          alertas: string[]
          categoria: string
          cliente_id: string
          contratos_12m: number
          contratos_total: number
          motivos_revision: string[]
          ultima_operacion: string
          volumen_confirmado: boolean
        }[]
      }
      _contratos_validos_comerciales: {
        Args: { p_fecha: string }
        Returns: {
          cliente_id: string
          fecha: string
          numero_contrato: string
          total: number
        }[]
      }
      _factor_ajuste: { Args: { _dir: string; _pct: number }; Returns: number }
      _promocion_motivo: {
        Args: {
          p: Omit<
            Database["public"]["Tables"]["promociones"]["Row"],
            Database["public"]["Tables"]["promociones"]["ComputedFields"]
          >
          p_categoria: string
          p_cliente: string
          p_hoy: string
        }
        Returns: string
      }
      _v3_elegibilidad_cumpleanos: {
        Args: { p_cliente: string; p_telefono: string }
        Returns: Json
      }
      _v5_aceptacion_json: {
        Args: {
          a: Omit<
            Database["public"]["Tables"]["consentimiento_contrato_aceptaciones"]["Row"],
            Database["public"]["Tables"]["consentimiento_contrato_aceptaciones"]["ComputedFields"]
          >
          p_repetido: boolean
        }
        Returns: Json
      }
      _v5_alcance_qa_valido: { Args: { p_qa: string }; Returns: boolean }
      _v5_aprobacion_vigente: { Args: { p_id: string }; Returns: string }
      _v5_envio_habilitado: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      _v5_exigir_admin: { Args: Record<PropertyKey, never>; Returns: undefined }
      _v5_frecuencia_dias: { Args: Record<PropertyKey, never>; Returns: number }
      _v5_huella_audiencia: {
        Args: { p_campana: string; p_revision: number }
        Returns: string
      }
      _v5_huella_contenido: { Args: { p: Json }; Returns: string }
      _v5_limpiar_alcance_qa: {
        Args: { p_campana: string; p_contacto: number }
        Returns: undefined
      }
      _v5_mismo_telefono: { Args: { a: string; b: string }; Returns: boolean }
      _v5_motivo_destinatario: {
        Args: {
          p_cliente: string
          p_consentimiento: string
          p_contacto: number
          p_segmentos: string[]
          p_telefono: string
        }
        Returns: string
      }
      _v5_motivo_ejecucion: { Args: { p_id: string }; Returns: string }
      _v5_motivo_frecuencia: {
        Args: {
          p_campana: string
          p_cliente: string
          p_contacto: number
          p_telefono: string
        }
        Returns: string
      }
      _v5_motivo_qa: {
        Args: {
          p_campana: string
          p_cliente: string
          p_contacto: number
          p_qa: string
          p_revision: number
          p_telefono: string
        }
        Returns: string
      }
      _v5_normalizar_telefono: { Args: { p_valor: string }; Returns: string }
      _v5_revocar_baja: {
        Args: {
          p_actor: string
          p_contacto: number
          p_evidencia: string
          p_mensaje_id: string
          p_origen: string
          p_recibido_at: string
          p_telefono: string
        }
        Returns: {
          qa_revocadas: number
          resultado: string
          revocados: number
        }[]
      }
      _v5_segmentos: { Args: { p: Json }; Returns: string[] }
      _v5_validar_contenido: { Args: { p: Json }; Returns: undefined }
      _v5_ventana_base: {
        Args: { p_actor: string; p_campana: string; p_revision: number }
        Returns: string
      }
      abrir_ventana_qa_v5: {
        Args: {
          p_campana: string
          p_confirmo_configuracion?: boolean
          p_minutos?: number
          p_revision: number
        }
        Returns: Json
      }
      aplicar_ajuste_precio: {
        Args: {
          _cat_vest?: string[]
          _categorias?: string[]
          _direccion: string
          _motivo: string
          _porcentaje: number
          _subcategorias?: string[]
          _temporadas?: string[]
        }
        Returns: Json
      }
      aprobar_campana_v5: {
        Args: {
          p_id: string
          p_plantilla_huella: string
          p_plantilla_id: number
          p_revision: number
        }
        Returns: {
          aprobado_por: string
          audiencia_huella: string
          campana_id: string
          campana_revision: number
          contenido_huella: string
          created_at: string
          destinatarios: number
          id: string
          plantilla_huella: string
          plantilla_id: number
          promocion_id: string | null
          promocion_version: number | null
        }
        SetofOptions: {
          from: "*"
          to: "campana_aprobaciones"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      cancelar_alquiler_contrato: {
        Args: { _motivo: string; _numero_contrato: string }
        Returns: Json
      }
      cerrar_lote_v5: {
        Args: {
          p_accion: string
          p_campana: string
          p_codigo: string
          p_worker: string
        }
        Returns: Json
      }
      cerrar_revision_kommo_envio: {
        Args: { p_envio_id: string; p_motivo: string }
        Returns: Json
      }
      cerrar_ventana_qa_v5: { Args: { p_ventana: string }; Returns: Json }
      claim_kommo_devolucion_outbox: {
        Args: { p_cutoff: string; p_owner: string; p_token: string }
        Returns: {
          claim_generation: number
          id: string
          kommo_lead_id: number
          numero_contrato: string
          recepcion_final_at: string
        }[]
      }
      claim_kommo_devolucion_outbox_exacto: {
        Args: {
          p_cutoff: string
          p_outbox: string
          p_owner: string
          p_token: string
        }
        Returns: {
          claim_generation: number
          id: string
          kommo_lead_id: number
          numero_contrato: string
          recepcion_final_at: string
        }[]
      }
      claim_kommo_devolucion_reconciliacion: {
        Args: {
          p_before: string
          p_cutoff: string
          p_outbox?: string
          p_owner: string
          p_token: string
        }
        Returns: {
          claim_generation: number
          id: string
          kommo_lead_id: number
          numero_contrato: string
          recepcion_final_at: string
        }[]
      }
      clasificacion_comercial_clientes: {
        Args: { p_fecha: string; p_ids?: string[] }
        Returns: {
          alertas: string[]
          categoria: string
          cliente_id: string
          contratos_12m: number
          contratos_total: number
          motivos_revision: string[]
          ultima_operacion: string
          volumen_confirmado: boolean
        }[]
      }
      clientes_con_baja_v5: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      completar_disfraces_masivo: {
        Args: { _ids: string[]; _piezas: string[]; _ubicacion_id: string }
        Returns: Json
      }
      confirmar_antes_de_envio_v5: {
        Args: { p_dest: string; p_token: string }
        Returns: boolean
      }
      constancia_consentimiento_contrato_v5: {
        Args: { p_numero_contrato: string }
        Returns: Json
      }
      consultar_ventana_qa_v5: {
        Args: { p_campana: string; p_revision: number }
        Returns: Json
      }
      consumir_procesamiento_qa_v5: {
        Args: { p_actor: string; p_proceso: string }
        Returns: Json
      }
      consumir_ventana_qa_v5: {
        Args: {
          p_actor: string
          p_campana: string
          p_contacto: number
          p_revision: number
          p_ventana: string
        }
        Returns: Json
      }
      convert_kommo_prereserva: {
        Args: { p_prereserva_id: string; p_user_id: string }
        Returns: {
          cantidad_disfraces: number
          cliente_id: string
          kommo_lead_id: number
          numero_contrato: string
        }[]
      }
      corregir_identidad_contrato: {
        Args: {
          _direccion: string
          _dni: string
          _motivo: string
          _nombre: string
          _numero_contrato: string
          _telefono: string
        }
        Returns: Json
      }
      crear_contrato_transaccional: {
        Args: { p_clave: string; p_payload: Json; p_promocion?: Json }
        Returns: Json
      }
      cumpleanos_devolucion_siguiente: {
        Args: { p_inicio: string; p_outbox?: string }
        Returns: {
          id: string
          kommo_lead_id: number
          numero_contrato: string
          recepcion_final_at: string
        }[]
      }
      cumpleanos_marcar_revision: {
        Args: { p_at: string; p_id: string }
        Returns: boolean
      }
      cumpleanos_solicitud_autorizar_bot: {
        Args: {
          p_actor: string
          p_control?: string
          p_id: string
          p_scheduler?: string
          p_telefono_verificado: string
        }
        Returns: Json
      }
      cumpleanos_solicitud_consumir: {
        Args: { p_actor: string; p_dia: number; p_id: string; p_mes: number }
        Returns: Json
      }
      cumpleanos_solicitud_crear: {
        Args: {
          p_actor: string
          p_cliente: string
          p_contacto: number
          p_contrato: string
          p_lead: number
          p_vigencia_horas: number
        }
        Returns: Json
      }
      cumpleanos_solicitud_desde_devolucion: {
        Args: { p_actor: string; p_outbox: string; p_vigencia_horas: number }
        Returns: Json
      }
      cumpleanos_solicitud_transicion: {
        Args: {
          p_actor: string
          p_desde: string[]
          p_dia: number
          p_hacia: string
          p_id: string
          p_mes: number
          p_respuesta: string
          p_resultado: Json
        }
        Returns: Json
      }
      delete_taxonomia_safe: { Args: { _id: string }; Returns: Json }
      elegibilidad_promociones_cliente: {
        Args: { p_cliente: string; p_importe: number }
        Returns: {
          descuento: number
          elegible: boolean
          importe_original: number
          motivo: string
          nombre: string
          promocion_id: string
          tipo: string
          total: number
          version: number
        }[]
      }
      eliminar_cliente_definitivo: {
        Args: { p_cliente: string }
        Returns: Json
      }
      estado_ejecucion_campana_v5: { Args: { p_id?: string }; Returns: Json }
      fijar_frecuencia_campanas_v5: {
        Args: { p_dias: number }
        Returns: number
      }
      finalizar_kommo_devolucion_scheduler_run: {
        Args: {
          p_detalle?: Json
          p_estado: string
          p_owner: string
          p_run: string
        }
        Returns: boolean
      }
      finalizar_procesamiento_qa_v5: {
        Args: {
          p_actor: string
          p_codigo: string
          p_estado: string
          p_no_recibido?: boolean
          p_proceso: string
        }
        Returns: Json
      }
      fn_ubicacion_en_almacen: {
        Args: { _almacen_id: string; _ubicacion_id: string }
        Returns: boolean
      }
      fn_ubicacion_en_transito: {
        Args: { _almacen_id: string }
        Returns: string
      }
      get_user_permissions: {
        Args: { _user_id: string }
        Returns: {
          action: string
          module: string
        }[]
      }
      guardar_campana_v5: {
        Args: {
          p_contenido: Json
          p_estado?: string
          p_id: string
          p_revision: number
        }
        Returns: {
          contenido: NonNullable<Json>
          created_at: string
          created_by: string
          estado: string
          id: string
          programada_para: string | null
          promocion_id: string | null
          revision: number
          updated_at: string
          updated_by: string
        }
        SetofOptions: {
          from: "*"
          to: "campanas"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      guardar_cumpleanos_revision: {
        Args: {
          p_cliente: string
          p_dia: number
          p_mes: number
          p_revision: number
        }
        Returns: Json
      }
      has_permission: {
        Args: { _action: string; _module: string; _user_id: string }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      importar_disfraces: {
        Args: { _archivo: string; _filas: Json }
        Returns: Json
      }
      indicadores_campana_v5: {
        Args: { p_id: string }
        Returns: {
          estado: string
          total: number
        }[]
      }
      iniciar_kommo_devolucion_scheduler_run: {
        Args: { p_owner: string }
        Returns: Json
      }
      iniciar_lote_v5: {
        Args: { p_campana: string; p_ttl?: number; p_worker: string }
        Returns: Json
      }
      iniciar_procesamiento_qa_v5: {
        Args: { p_actor: string; p_request: string; p_ventana: string }
        Returns: Json
      }
      is_active_staff: { Args: { _user_id: string }; Returns: boolean }
      kommo_alta_cliente_inbound: {
        Args: {
          p_contact_id: number
          p_direccion: string
          p_dni: string
          p_nombre: string
          p_telefono: string
        }
        Returns: Json
      }
      listar_aceptaciones_contrato_v5: {
        Args: { p_cliente: string }
        Returns: {
          cliente_id: string
          consentimiento_id: string | null
          created_at: string
          firma_at: string
          firma_por: string
          id: string
          numero_contrato: string
          registrado_por: string
          resultado: string
          telefono: string | null
          texto: string
          texto_sha256: string
          texto_version: string
        }[]
        SetofOptions: {
          from: "*"
          to: "consentimiento_contrato_aceptaciones"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      listar_autorizaciones_qa_v5: {
        Args: { p_cliente: string }
        Returns: {
          campana_id: string
          campana_revision: number
          cliente_id: string
          consumido_at: string
          created_at: string
          destinatario_id: string
          estado: string
          estado_actual: string
          evidencia: string
          expira_at: string
          id: string
          kommo_contact_id: number
          motivo_revocacion: string
          otorgado_at: string
          otorgado_por: string
          resultado: string
          revocado_at: string
          revocado_por: string
          telefono: string
        }[]
      }
      listar_campanas_v5: {
        Args: Record<PropertyKey, never>
        Returns: {
          contenido: NonNullable<Json>
          created_at: string
          created_by: string
          estado: string
          id: string
          programada_para: string | null
          promocion_id: string | null
          revision: number
          updated_at: string
          updated_by: string
        }[]
        SetofOptions: {
          from: "*"
          to: "campanas"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      listar_consentimientos_v5: {
        Args: { p_cliente: string }
        Returns: {
          canal: string
          cliente_id: string
          created_at: string
          estado: string
          evidencia: string
          finalidad: string
          id: string
          ocurrido_at: string
          origen: string
          registrado_por: string
          revision: number
          telefono: string
          texto_version: string
        }[]
        SetofOptions: {
          from: "*"
          to: "consentimientos_promocionales"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      marcar_clasificacion_cliente: {
        Args: { p_accion: string; p_cliente: string; p_motivo: string }
        Returns: Json
      }
      metricas_comerciales_2a: {
        Args: { p_cliente: string; p_fecha: string }
        Returns: {
          contratos_con_importe_incierto: number
          contratos_validos: number
          dias_desde_ultima: number
          frecuencia_anual: number
          importe_contractual: string
          importe_pagado: string
          primera_operacion: string
          ultima_operacion: string
        }[]
      }
      motivo_bloqueo_baja: { Args: { _id: string }; Returns: string }
      preparar_destinatarios_v5: {
        Args: { p_clientes: string[]; p_id: string; p_revision: number }
        Returns: number
      }
      previsualizar_ajuste_precio: {
        Args: {
          _cat_vest?: string[]
          _categorias?: string[]
          _direccion: string
          _porcentaje: number
          _subcategorias?: string[]
          _temporadas?: string[]
        }
        Returns: Json
      }
      reclamar_destinatarios_v5: {
        Args: { p_campana: string; p_limite: number }
        Returns: {
          aprobacion_id: string | null
          campana_id: string
          campana_revision: number
          claim_token: string | null
          cliente_id: string
          consentimiento_id: string | null
          created_at: string
          estado: string
          id: string
          idempotencia: string
          intentos: number
          kommo_contact_id: number | null
          motivo: string | null
          qa_autorizacion_id: string | null
          reclamado_at: string | null
          resultado: NonNullable<Json>
          solicitado_at: string | null
          telefono: string | null
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "campana_destinatarios"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      rectificar_devolucion_inspeccion: {
        Args: { p_detalle: Json; p_inspeccion_id: string; p_motivo: string }
        Returns: string
      }
      recuperar_claim_devolucion_exacto: {
        Args: { p_before: string; p_outbox: string }
        Returns: number
      }
      recuperar_claims_devolucion: {
        Args: { p_before: string }
        Returns: number
      }
      registrar_autorizacion_qa_v5: {
        Args: {
          p_campana: string
          p_cliente: string
          p_contacto: number
          p_evidencia: string
          p_expira: string
          p_otorgado: string
          p_revision: number
          p_telefono: string
        }
        Returns: {
          campana_id: string
          campana_revision: number
          cliente_id: string
          consumido_at: string | null
          created_at: string
          destinatario_id: string | null
          estado: string
          evidencia: string
          expira_at: string
          id: string
          kommo_contact_id: number
          motivo_revocacion: string | null
          otorgado_at: string
          otorgado_por: string
          resultado: string | null
          revocado_at: string | null
          revocado_por: string | null
          telefono: string
        }
        SetofOptions: {
          from: "*"
          to: "campana_qa_autorizaciones"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      registrar_baja_administrativa_v5: {
        Args: {
          p_contacto: number
          p_evidencia: string
          p_mensaje_id: string
          p_recibido_at: string
          p_telefono: string
        }
        Returns: {
          qa_revocadas: number
          resultado: string
          revocados: number
        }[]
      }
      registrar_consentimiento_contrato_v5: {
        Args: {
          p_numero_contrato: string
          p_texto: string
          p_texto_version: string
        }
        Returns: Json
      }
      registrar_consentimiento_v5: {
        Args: {
          p_cliente: string
          p_estado: string
          p_evidencia: string
          p_ocurrido_at: string
          p_origen: string
          p_revision: number
          p_telefono: string
          p_texto_version: string
        }
        Returns: {
          canal: string
          cliente_id: string
          created_at: string
          estado: string
          evidencia: string
          finalidad: string
          id: string
          ocurrido_at: string
          origen: string
          registrado_por: string
          revision: number
          telefono: string
          texto_version: string
        }
        SetofOptions: {
          from: "*"
          to: "consentimientos_promocionales"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      registrar_devolucion_con_inspeccion: {
        Args: {
          p_alquiler_id: string
          p_cobro_adicional?: number
          p_comentarios?: string
          p_observacion_incidencia?: string
          p_piezas?: Json
          p_prioridad?: string
          p_recibido_fisicamente_at: string
          p_tiene_incidencias?: boolean
        }
        Returns: Json
      }
      registrar_resultado_v5: {
        Args: {
          p_dest: string
          p_detalle: Json
          p_estado: string
          p_token: string
        }
        Returns: boolean
      }
      rescatar_eventos_inbound_colgados: {
        Args: { p_minutos?: number }
        Returns: number
      }
      revertir_ajuste_precio: { Args: { _ajuste_id: string }; Returns: Json }
      revertir_importacion: { Args: { _id: string }; Returns: Json }
      revisar_fallo_qa_v5: {
        Args: { p_motivo: string; p_proceso: string }
        Returns: Json
      }
      revocar_autorizacion_qa_v5: {
        Args: { p_evidencia: string; p_id: string }
        Returns: {
          campana_id: string
          campana_revision: number
          cliente_id: string
          consumido_at: string | null
          created_at: string
          destinatario_id: string | null
          estado: string
          evidencia: string
          expira_at: string
          id: string
          kommo_contact_id: number
          motivo_revocacion: string | null
          otorgado_at: string
          otorgado_por: string
          resultado: string | null
          revocado_at: string | null
          revocado_por: string | null
          telefono: string
        }
        SetofOptions: {
          from: "*"
          to: "campana_qa_autorizaciones"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      revocar_por_baja_v5: {
        Args: {
          p_contacto: number
          p_mensaje_id: string
          p_recibido_at: string
          p_telefono: string
        }
        Returns: {
          resultado: string
          revocados: number
        }[]
      }
      show_limit: { Args: Record<PropertyKey, never>; Returns: number }
      show_trgm: { Args: { "": string }; Returns: string[] }
      taxonomia_usage_count: {
        Args: { _parent: string; _tipo: string; _valor: string }
        Returns: number
      }
      transicion_campana_v5: {
        Args: {
          p_estado: string
          p_id: string
          p_programada?: string
          p_revision: number
        }
        Returns: {
          contenido: NonNullable<Json>
          created_at: string
          created_by: string
          estado: string
          id: string
          programada_para: string | null
          promocion_id: string | null
          revision: number
          updated_at: string
          updated_by: string
        }
        SetofOptions: {
          from: "*"
          to: "campanas"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      verificar_antes_lanzamiento_qa_v5: {
        Args: { p_dest: string; p_proceso: string; p_token: string }
        Returns: boolean
      }
    }
    Enums: {
      alquiler_estado:
        | "reservado"
        | "activo"
        | "devuelto"
        | "vencido"
        | "observado"
        | "perdido"
        | "anulado"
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
      disfraz_estado_alquiler:
        | "disponible"
        | "alquilado"
        | "reservado"
        | "devuelto"
        | "observado"
        | "perdido"
        | "vencido"
        | "de_baja"
        | "dañado"
        | "nuevo"
        | "canje"
      disfraz_genero: "masculino" | "femenino" | "unisex" | "adulto" | "niño"
      kommo_envio_estado: "pendiente" | "procesando" | "enviado_kommo" | "error"
      kommo_envio_tipo: "ACEPTADO" | "RECIBI"
      movimiento_tipo:
        | "entrada"
        | "salida"
        | "transferencia"
        | "envio_lavanderia"
        | "retorno_lavanderia"
        | "envio_taller"
        | "retorno_taller"
      orden_lavanderia_estado: "pendiente" | "en_proceso" | "completado"
      orden_prioridad: "alta" | "media" | "baja"
      orden_taller_estado: "pendiente" | "en_reparacion" | "completado"
      orden_taller_origen: "lavanderia" | "devolucion" | "inspeccion"
      orden_taller_tipo_trabajo:
        | "costura"
        | "parche"
        | "reemplazo"
        | "limpieza_profunda"
        | "otro"
        | "ajuste_talla"
        | "corte"
        | "reforzado"
        | "cambio_cierre"
        | "cambio_botones"
        | "reparacion"
        | "reemplazo_piezas"
        | "reparacion_espuma"
        | "pegado"
        | "cambio_relleno"
        | "aplicacion_accesorios"
        | "decoracion"
      pieza_estado: "ok" | "dañado" | "perdido" | "en_reparacion"
      traslado_comentario_rol:
        | "solicitante"
        | "preparador"
        | "transportista"
        | "receptor_destino"
        | "recepcionista_final"
      traslado_estado:
        | "pendiente"
        | "preparado"
        | "en_transito"
        | "en_destino"
        | "recepcionado"
        | "cancelado"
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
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
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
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
      alquiler_estado: [
        "reservado",
        "activo",
        "devuelto",
        "vencido",
        "observado",
        "perdido",
        "anulado",
      ],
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
      disfraz_estado_alquiler: [
        "disponible",
        "alquilado",
        "reservado",
        "devuelto",
        "observado",
        "perdido",
        "vencido",
        "de_baja",
        "dañado",
        "nuevo",
        "canje",
      ],
      disfraz_genero: ["masculino", "femenino", "unisex", "adulto", "niño"],
      kommo_envio_estado: ["pendiente", "procesando", "enviado_kommo", "error"],
      kommo_envio_tipo: ["ACEPTADO", "RECIBI"],
      movimiento_tipo: [
        "entrada",
        "salida",
        "transferencia",
        "envio_lavanderia",
        "retorno_lavanderia",
        "envio_taller",
        "retorno_taller",
      ],
      orden_lavanderia_estado: ["pendiente", "en_proceso", "completado"],
      orden_prioridad: ["alta", "media", "baja"],
      orden_taller_estado: ["pendiente", "en_reparacion", "completado"],
      orden_taller_origen: ["lavanderia", "devolucion", "inspeccion"],
      orden_taller_tipo_trabajo: [
        "costura",
        "parche",
        "reemplazo",
        "limpieza_profunda",
        "otro",
        "ajuste_talla",
        "corte",
        "reforzado",
        "cambio_cierre",
        "cambio_botones",
        "reparacion",
        "reemplazo_piezas",
        "reparacion_espuma",
        "pegado",
        "cambio_relleno",
        "aplicacion_accesorios",
        "decoracion",
      ],
      pieza_estado: ["ok", "dañado", "perdido", "en_reparacion"],
      traslado_comentario_rol: [
        "solicitante",
        "preparador",
        "transportista",
        "receptor_destino",
        "recepcionista_final",
      ],
      traslado_estado: [
        "pendiente",
        "preparado",
        "en_transito",
        "en_destino",
        "recepcionado",
        "cancelado",
      ],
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
