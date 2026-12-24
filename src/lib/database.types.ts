export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      graphql: {
        Args: {
          extensions?: Json;
          operationName?: string;
          query?: string;
          variables?: Json;
        };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  public: {
    Tables: {
      audit_log: {
        Row: {
          action: Database["public"]["Enums"]["audit_action"];
          actor_id: string | null;
          entity_id: string;
          entity_type: string;
          field: string | null;
          id: number;
          new_display: string | null;
          new_value: Json | null;
          occurred_at: string;
          old_display: string | null;
          old_value: Json | null;
          row_id: string;
          table_name: string;
        };
        ComputedFields: never;
        Insert: {
          action: Database["public"]["Enums"]["audit_action"];
          actor_id?: string | null;
          entity_id: string;
          entity_type: string;
          field?: string | null;
          id?: never;
          new_display?: string | null;
          new_value?: Json | null;
          occurred_at?: string;
          old_display?: string | null;
          old_value?: Json | null;
          row_id: string;
          table_name: string;
        };
        Update: {
          action?: Database["public"]["Enums"]["audit_action"];
          actor_id?: string | null;
          entity_id?: string;
          entity_type?: string;
          field?: string | null;
          id?: never;
          new_display?: string | null;
          new_value?: Json | null;
          occurred_at?: string;
          old_display?: string | null;
          old_value?: Json | null;
          row_id?: string;
          table_name?: string;
        };
        Relationships: [
          {
            foreignKeyName: "audit_log_actor_id_fkey";
            columns: ["actor_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      autofill_calls: {
        Row: {
          created_at: string;
          error_code: string | null;
          feature: string;
          file_type: string | null;
          id: string;
          input_tokens: number | null;
          member_id: string | null;
          model: string;
          output_tokens: number | null;
          succeeded: boolean;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          error_code?: string | null;
          feature?: string;
          file_type?: string | null;
          id?: string;
          input_tokens?: number | null;
          member_id?: string | null;
          model: string;
          output_tokens?: number | null;
          succeeded: boolean;
        };
        Update: {
          created_at?: string;
          error_code?: string | null;
          feature?: string;
          file_type?: string | null;
          id?: string;
          input_tokens?: number | null;
          member_id?: string | null;
          model?: string;
          output_tokens?: number | null;
          succeeded?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "autofill_calls_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      blockers: {
        Row: {
          description: string;
          id: string;
          initiative_id: string;
          needs_leadership_attention: boolean;
          raised_at: string;
          raised_by: string | null;
          resolution_note: string | null;
          resolved_at: string | null;
          resolved_by: string | null;
          support_needed: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          description: string;
          id?: string;
          initiative_id: string;
          needs_leadership_attention?: boolean;
          raised_at?: string;
          raised_by?: string | null;
          resolution_note?: string | null;
          resolved_at?: string | null;
          resolved_by?: string | null;
          support_needed?: string | null;
          updated_at?: string;
        };
        Update: {
          description?: string;
          id?: string;
          initiative_id?: string;
          needs_leadership_attention?: boolean;
          raised_at?: string;
          raised_by?: string | null;
          resolution_note?: string | null;
          resolved_at?: string | null;
          resolved_by?: string | null;
          support_needed?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "blockers_initiative_id_fkey";
            columns: ["initiative_id"];
            isOneToOne: false;
            referencedRelation: "initiatives";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "blockers_raised_by_fkey";
            columns: ["raised_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "blockers_resolved_by_fkey";
            columns: ["resolved_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      calendar_feeds: {
        Row: {
          created_at: string;
          last_accessed_at: string | null;
          member_id: string;
          token_hash: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          last_accessed_at?: string | null;
          member_id: string;
          token_hash: string;
        };
        Update: {
          created_at?: string;
          last_accessed_at?: string | null;
          member_id?: string;
          token_hash?: string;
        };
        Relationships: [
          {
            foreignKeyName: "calendar_feeds_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: true;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      categories: {
        Row: {
          committee_id: string | null;
          created_at: string;
          description: string | null;
          id: string;
          is_archived: boolean;
          label: string;
          sort_order: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          committee_id?: string | null;
          created_at?: string;
          description?: string | null;
          id?: string;
          is_archived?: boolean;
          label: string;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          committee_id?: string | null;
          created_at?: string;
          description?: string | null;
          id?: string;
          is_archived?: boolean;
          label?: string;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "categories_committee_id_fkey";
            columns: ["committee_id"];
            isOneToOne: true;
            referencedRelation: "committees";
            referencedColumns: ["id"];
          },
        ];
      };
      committee_memberships: {
        Row: {
          added_by: string | null;
          committee_id: string;
          created_at: string;
          id: string;
          joined_at: string;
          left_at: string | null;
          member_id: string;
        };
        ComputedFields: never;
        Insert: {
          added_by?: string | null;
          committee_id: string;
          created_at?: string;
          id?: string;
          joined_at?: string;
          left_at?: string | null;
          member_id: string;
        };
        Update: {
          added_by?: string | null;
          committee_id?: string;
          created_at?: string;
          id?: string;
          joined_at?: string;
          left_at?: string | null;
          member_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "committee_memberships_added_by_fkey";
            columns: ["added_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "committee_memberships_committee_id_fkey";
            columns: ["committee_id"];
            isOneToOne: false;
            referencedRelation: "committees";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "committee_memberships_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      committees: {
        Row: {
          created_at: string;
          description: string | null;
          id: string;
          is_archived: boolean;
          kind: Database["public"]["Enums"]["committee_kind"];
          name: string;
          search_vector: unknown;
          slug: string;
          sort_order: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          description?: string | null;
          id?: string;
          is_archived?: boolean;
          kind?: Database["public"]["Enums"]["committee_kind"];
          name: string;
          search_vector?: never;
          slug: string;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          description?: string | null;
          id?: string;
          is_archived?: boolean;
          kind?: Database["public"]["Enums"]["committee_kind"];
          name?: string;
          search_vector?: never;
          slug?: string;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      communication_channels: {
        Row: {
          created_at: string;
          id: string;
          is_archived: boolean;
          is_default: boolean;
          kind: Database["public"]["Enums"]["channel_kind"];
          label: string;
          sort_order: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          is_archived?: boolean;
          is_default?: boolean;
          kind: Database["public"]["Enums"]["channel_kind"];
          label: string;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          is_archived?: boolean;
          is_default?: boolean;
          kind?: Database["public"]["Enums"]["channel_kind"];
          label?: string;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      communication_commitments: {
        Row: {
          communication_id: string;
          created_at: string;
          created_by: string | null;
          description: string;
          due_date: string | null;
          id: string;
          party: Database["public"]["Enums"]["commitment_party"];
          resolved_at: string | null;
          resolved_by: string | null;
          status: Database["public"]["Enums"]["commitment_status"];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          communication_id: string;
          created_at?: string;
          created_by?: string | null;
          description: string;
          due_date?: string | null;
          id?: string;
          party: Database["public"]["Enums"]["commitment_party"];
          resolved_at?: string | null;
          resolved_by?: string | null;
          status?: Database["public"]["Enums"]["commitment_status"];
          updated_at?: string;
        };
        Update: {
          communication_id?: string;
          created_at?: string;
          created_by?: string | null;
          description?: string;
          due_date?: string | null;
          id?: string;
          party?: Database["public"]["Enums"]["commitment_party"];
          resolved_at?: string | null;
          resolved_by?: string | null;
          status?: Database["public"]["Enums"]["commitment_status"];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "communication_commitments_communication_id_fkey";
            columns: ["communication_id"];
            isOneToOne: false;
            referencedRelation: "communications";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "communication_commitments_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "communication_commitments_resolved_by_fkey";
            columns: ["resolved_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      communication_participants: {
        Row: {
          added_at: string;
          added_by: string | null;
          communication_id: string;
          member_id: string;
        };
        ComputedFields: never;
        Insert: {
          added_at?: string;
          added_by?: string | null;
          communication_id: string;
          member_id: string;
        };
        Update: {
          added_at?: string;
          added_by?: string | null;
          communication_id?: string;
          member_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "communication_participants_added_by_fkey";
            columns: ["added_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "communication_participants_communication_id_fkey";
            columns: ["communication_id"];
            isOneToOne: false;
            referencedRelation: "communications";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "communication_participants_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      communication_responses: {
        Row: {
          communication_id: string;
          created_at: string;
          id: string;
          received_at: string;
          recorded_by: string | null;
          responder_contact_id: string | null;
          responder_name: string | null;
          summary: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          communication_id: string;
          created_at?: string;
          id?: string;
          received_at?: string;
          recorded_by?: string | null;
          responder_contact_id?: string | null;
          responder_name?: string | null;
          summary: string;
          updated_at?: string;
        };
        Update: {
          communication_id?: string;
          created_at?: string;
          id?: string;
          received_at?: string;
          recorded_by?: string | null;
          responder_contact_id?: string | null;
          responder_name?: string | null;
          summary?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "communication_responses_communication_id_fkey";
            columns: ["communication_id"];
            isOneToOne: false;
            referencedRelation: "communications";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "communication_responses_recorded_by_fkey";
            columns: ["recorded_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "communication_responses_responder_contact_id_fkey";
            columns: ["responder_contact_id"];
            isOneToOne: false;
            referencedRelation: "contact_activity";
            referencedColumns: ["contact_id"];
          },
          {
            foreignKeyName: "communication_responses_responder_contact_id_fkey";
            columns: ["responder_contact_id"];
            isOneToOne: false;
            referencedRelation: "contacts";
            referencedColumns: ["id"];
          },
        ];
      };
      communication_statuses: {
        Row: {
          created_at: string;
          id: string;
          is_archived: boolean;
          is_default: boolean;
          kind: Database["public"]["Enums"]["comm_status_kind"];
          label: string;
          sort_order: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          is_archived?: boolean;
          is_default?: boolean;
          kind: Database["public"]["Enums"]["comm_status_kind"];
          label: string;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          is_archived?: boolean;
          is_default?: boolean;
          kind?: Database["public"]["Enums"]["comm_status_kind"];
          label?: string;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      communications: {
        Row: {
          channel_id: string;
          closed_at: string | null;
          closure_notes: string | null;
          contact_id: string;
          created_at: string;
          created_by: string | null;
          custom_fields: NonNullable<Json>;
          department_id: string | null;
          id: string;
          occurred_at: string;
          outcome: string | null;
          questions_raised: string | null;
          ref: string;
          responsible_member_id: string;
          search_vector: unknown;
          source_url: string | null;
          status_id: string;
          subject: string;
          summary: string;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          channel_id: string;
          closed_at?: string | null;
          closure_notes?: string | null;
          contact_id: string;
          created_at?: string;
          created_by?: string | null;
          custom_fields?: NonNullable<Json>;
          department_id?: string | null;
          id?: string;
          occurred_at?: string;
          outcome?: string | null;
          questions_raised?: string | null;
          ref: string;
          responsible_member_id?: string;
          search_vector?: never;
          source_url?: string | null;
          status_id: string;
          subject: string;
          summary: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          channel_id?: string;
          closed_at?: string | null;
          closure_notes?: string | null;
          contact_id?: string;
          created_at?: string;
          created_by?: string | null;
          custom_fields?: NonNullable<Json>;
          department_id?: string | null;
          id?: string;
          occurred_at?: string;
          outcome?: string | null;
          questions_raised?: string | null;
          ref?: string;
          responsible_member_id?: string;
          search_vector?: never;
          source_url?: string | null;
          status_id?: string;
          subject?: string;
          summary?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "communications_channel_id_fkey";
            columns: ["channel_id"];
            isOneToOne: false;
            referencedRelation: "communication_channels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "communications_contact_id_fkey";
            columns: ["contact_id"];
            isOneToOne: false;
            referencedRelation: "contact_activity";
            referencedColumns: ["contact_id"];
          },
          {
            foreignKeyName: "communications_contact_id_fkey";
            columns: ["contact_id"];
            isOneToOne: false;
            referencedRelation: "contacts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "communications_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "communications_department_id_fkey";
            columns: ["department_id"];
            isOneToOne: false;
            referencedRelation: "department_activity";
            referencedColumns: ["department_id"];
          },
          {
            foreignKeyName: "communications_department_id_fkey";
            columns: ["department_id"];
            isOneToOne: false;
            referencedRelation: "departments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "communications_responsible_member_id_fkey";
            columns: ["responsible_member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "communications_status_id_fkey";
            columns: ["status_id"];
            isOneToOne: false;
            referencedRelation: "communication_statuses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "communications_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      contacts: {
        Row: {
          created_at: string;
          created_by: string | null;
          custom_fields: NonNullable<Json>;
          department_id: string | null;
          email: string | null;
          full_name: string;
          id: string;
          is_archived: boolean;
          notes: string | null;
          office_location: string | null;
          other_contact_info: string | null;
          phone: string | null;
          ref: string;
          search_vector: unknown;
          subject_areas: string[];
          title: string | null;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          custom_fields?: NonNullable<Json>;
          department_id?: string | null;
          email?: string | null;
          full_name: string;
          id?: string;
          is_archived?: boolean;
          notes?: string | null;
          office_location?: string | null;
          other_contact_info?: string | null;
          phone?: string | null;
          ref: string;
          search_vector?: never;
          subject_areas?: string[];
          title?: string | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          custom_fields?: NonNullable<Json>;
          department_id?: string | null;
          email?: string | null;
          full_name?: string;
          id?: string;
          is_archived?: boolean;
          notes?: string | null;
          office_location?: string | null;
          other_contact_info?: string | null;
          phone?: string | null;
          ref?: string;
          search_vector?: never;
          subject_areas?: string[];
          title?: string | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "contacts_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "contacts_department_id_fkey";
            columns: ["department_id"];
            isOneToOne: false;
            referencedRelation: "department_activity";
            referencedColumns: ["department_id"];
          },
          {
            foreignKeyName: "contacts_department_id_fkey";
            columns: ["department_id"];
            isOneToOne: false;
            referencedRelation: "departments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "contacts_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      custom_field_defs: {
        Row: {
          created_at: string;
          created_by: string | null;
          entity: Database["public"]["Enums"]["custom_field_entity"];
          field_type: Database["public"]["Enums"]["custom_field_type"];
          help_text: string | null;
          id: string;
          is_archived: boolean;
          key: string;
          label: string;
          options: NonNullable<Json>;
          required: boolean;
          sort_order: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          entity: Database["public"]["Enums"]["custom_field_entity"];
          field_type: Database["public"]["Enums"]["custom_field_type"];
          help_text?: string | null;
          id?: string;
          is_archived?: boolean;
          key: string;
          label: string;
          options?: NonNullable<Json>;
          required?: boolean;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          entity?: Database["public"]["Enums"]["custom_field_entity"];
          field_type?: Database["public"]["Enums"]["custom_field_type"];
          help_text?: string | null;
          id?: string;
          is_archived?: boolean;
          key?: string;
          label?: string;
          options?: NonNullable<Json>;
          required?: boolean;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "custom_field_defs_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      decisions: {
        Row: {
          created_at: string;
          created_by: string | null;
          decided_by: string;
          decided_on: string;
          description: string | null;
          id: string;
          ref: string;
          search_vector: unknown;
          title: string;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          decided_by: string;
          decided_on?: string;
          description?: string | null;
          id?: string;
          ref: string;
          search_vector?: never;
          title: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          decided_by?: string;
          decided_on?: string;
          description?: string | null;
          id?: string;
          ref?: string;
          search_vector?: never;
          title?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "decisions_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "decisions_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      departments: {
        Row: {
          created_at: string;
          created_by: string | null;
          custom_fields: NonNullable<Json>;
          description: string | null;
          email: string | null;
          id: string;
          is_archived: boolean;
          kind: Database["public"]["Enums"]["department_kind"];
          location: string | null;
          name: string;
          notes: string | null;
          parent_id: string | null;
          phone: string | null;
          ref: string;
          search_vector: unknown;
          subject_areas: string[];
          updated_at: string;
          updated_by: string | null;
          website: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          custom_fields?: NonNullable<Json>;
          description?: string | null;
          email?: string | null;
          id?: string;
          is_archived?: boolean;
          kind?: Database["public"]["Enums"]["department_kind"];
          location?: string | null;
          name: string;
          notes?: string | null;
          parent_id?: string | null;
          phone?: string | null;
          ref: string;
          search_vector?: never;
          subject_areas?: string[];
          updated_at?: string;
          updated_by?: string | null;
          website?: string | null;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          custom_fields?: NonNullable<Json>;
          description?: string | null;
          email?: string | null;
          id?: string;
          is_archived?: boolean;
          kind?: Database["public"]["Enums"]["department_kind"];
          location?: string | null;
          name?: string;
          notes?: string | null;
          parent_id?: string | null;
          phone?: string | null;
          ref?: string;
          search_vector?: never;
          subject_areas?: string[];
          updated_at?: string;
          updated_by?: string | null;
          website?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "departments_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "departments_parent_id_fkey";
            columns: ["parent_id"];
            isOneToOne: false;
            referencedRelation: "department_activity";
            referencedColumns: ["department_id"];
          },
          {
            foreignKeyName: "departments_parent_id_fkey";
            columns: ["parent_id"];
            isOneToOne: false;
            referencedRelation: "departments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "departments_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      documents: {
        Row: {
          created_at: string;
          id: string;
          is_archived: boolean;
          kind: Database["public"]["Enums"]["document_kind"];
          mime_type: string | null;
          search_vector: unknown;
          size_bytes: number | null;
          storage_path: string | null;
          title: string;
          updated_at: string;
          uploaded_by: string | null;
          url: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          is_archived?: boolean;
          kind: Database["public"]["Enums"]["document_kind"];
          mime_type?: string | null;
          search_vector?: never;
          size_bytes?: number | null;
          storage_path?: string | null;
          title: string;
          updated_at?: string;
          uploaded_by?: string | null;
          url?: string | null;
        };
        Update: {
          created_at?: string;
          id?: string;
          is_archived?: boolean;
          kind?: Database["public"]["Enums"]["document_kind"];
          mime_type?: string | null;
          search_vector?: never;
          size_bytes?: number | null;
          storage_path?: string | null;
          title?: string;
          updated_at?: string;
          uploaded_by?: string | null;
          url?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "documents_uploaded_by_fkey";
            columns: ["uploaded_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      escalation_recipient_positions: {
        Row: {
          added_at: string;
          added_by: string | null;
          position_id: string;
        };
        ComputedFields: never;
        Insert: {
          added_at?: string;
          added_by?: string | null;
          position_id: string;
        };
        Update: {
          added_at?: string;
          added_by?: string | null;
          position_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "escalation_recipient_positions_added_by_fkey";
            columns: ["added_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "escalation_recipient_positions_position_id_fkey";
            columns: ["position_id"];
            isOneToOne: true;
            referencedRelation: "positions";
            referencedColumns: ["id"];
          },
        ];
      };
      finance_actions: {
        Row: {
          created_at: string;
          created_by: string | null;
          finance_request_id: string;
          id: string;
          member_id: string | null;
          note: string;
          occurred_on: string;
          status_id: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          finance_request_id: string;
          id?: string;
          member_id?: string | null;
          note: string;
          occurred_on?: string;
          status_id?: string | null;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          finance_request_id?: string;
          id?: string;
          member_id?: string | null;
          note?: string;
          occurred_on?: string;
          status_id?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "finance_actions_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "finance_actions_finance_request_id_fkey";
            columns: ["finance_request_id"];
            isOneToOne: false;
            referencedRelation: "finance_requests";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "finance_actions_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "finance_actions_status_id_fkey";
            columns: ["status_id"];
            isOneToOne: false;
            referencedRelation: "finance_statuses";
            referencedColumns: ["id"];
          },
        ];
      };
      finance_requests: {
        Row: {
          approved_amount_cents: number | null;
          closed_at: string | null;
          created_at: string;
          created_by: string | null;
          description: string;
          due_date: string | null;
          id: string;
          is_archived: boolean;
          outcome_note: string | null;
          po_invoice_number: string | null;
          ref: string;
          requested_amount_cents: number;
          rso_email: string | null;
          rso_name: string | null;
          search_vector: unknown;
          sga_contact_member_id: string | null;
          status_changed_at: string;
          status_id: string;
          title: string;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          approved_amount_cents?: number | null;
          closed_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          description: string;
          due_date?: string | null;
          id?: string;
          is_archived?: boolean;
          outcome_note?: string | null;
          po_invoice_number?: string | null;
          ref: string;
          requested_amount_cents: number;
          rso_email?: string | null;
          rso_name?: string | null;
          search_vector?: never;
          sga_contact_member_id?: string | null;
          status_changed_at: string;
          status_id: string;
          title: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          approved_amount_cents?: number | null;
          closed_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          description?: string;
          due_date?: string | null;
          id?: string;
          is_archived?: boolean;
          outcome_note?: string | null;
          po_invoice_number?: string | null;
          ref?: string;
          requested_amount_cents?: number;
          rso_email?: string | null;
          rso_name?: string | null;
          search_vector?: never;
          sga_contact_member_id?: string | null;
          status_changed_at?: string;
          status_id?: string;
          title?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "finance_requests_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "finance_requests_sga_contact_member_id_fkey";
            columns: ["sga_contact_member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "finance_requests_status_id_fkey";
            columns: ["status_id"];
            isOneToOne: false;
            referencedRelation: "finance_statuses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "finance_requests_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      finance_statuses: {
        Row: {
          created_at: string;
          description: string | null;
          id: string;
          is_archived: boolean;
          is_default: boolean;
          kind: Database["public"]["Enums"]["finance_status_kind"];
          label: string;
          sort_order: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          description?: string | null;
          id?: string;
          is_archived?: boolean;
          is_default?: boolean;
          kind: Database["public"]["Enums"]["finance_status_kind"];
          label: string;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          description?: string | null;
          id?: string;
          is_archived?: boolean;
          is_default?: boolean;
          kind?: Database["public"]["Enums"]["finance_status_kind"];
          label?: string;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      initiative_owners: {
        Row: {
          committee_id: string | null;
          created_at: string;
          created_by: string | null;
          id: string;
          initiative_id: string;
          member_id: string | null;
          role: Database["public"]["Enums"]["owner_role"];
        };
        ComputedFields: never;
        Insert: {
          committee_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          initiative_id: string;
          member_id?: string | null;
          role: Database["public"]["Enums"]["owner_role"];
        };
        Update: {
          committee_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          initiative_id?: string;
          member_id?: string | null;
          role?: Database["public"]["Enums"]["owner_role"];
        };
        Relationships: [
          {
            foreignKeyName: "initiative_owners_committee_id_fkey";
            columns: ["committee_id"];
            isOneToOne: false;
            referencedRelation: "committees";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "initiative_owners_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "initiative_owners_initiative_id_fkey";
            columns: ["initiative_id"];
            isOneToOne: false;
            referencedRelation: "initiatives";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "initiative_owners_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      initiative_statuses: {
        Row: {
          created_at: string;
          description: string | null;
          id: string;
          is_archived: boolean;
          is_default: boolean;
          kind: Database["public"]["Enums"]["status_kind"];
          label: string;
          sort_order: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          description?: string | null;
          id?: string;
          is_archived?: boolean;
          is_default?: boolean;
          kind: Database["public"]["Enums"]["status_kind"];
          label: string;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          description?: string | null;
          id?: string;
          is_archived?: boolean;
          is_default?: boolean;
          kind?: Database["public"]["Enums"]["status_kind"];
          label?: string;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      initiatives: {
        Row: {
          category_id: string;
          closed_at: string | null;
          created_at: string;
          created_by: string | null;
          custom_fields: NonNullable<Json>;
          description: string;
          handoff_notes: string | null;
          id: string;
          last_update_at: string;
          lessons_learned: string | null;
          notes: string | null;
          originating_member_id: string;
          outcome_explanation: string | null;
          outcome_id: string | null;
          progress_summary: string | null;
          ref: string;
          search_vector: unknown;
          start_date: string | null;
          status_changed_at: string;
          status_id: string;
          target_date: string;
          title: string;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          category_id: string;
          closed_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          custom_fields?: NonNullable<Json>;
          description: string;
          handoff_notes?: string | null;
          id?: string;
          last_update_at: string;
          lessons_learned?: string | null;
          notes?: string | null;
          originating_member_id?: string;
          outcome_explanation?: string | null;
          outcome_id?: string | null;
          progress_summary?: string | null;
          ref: string;
          search_vector?: never;
          start_date?: string | null;
          status_changed_at: string;
          status_id: string;
          target_date: string;
          title: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          category_id?: string;
          closed_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          custom_fields?: NonNullable<Json>;
          description?: string;
          handoff_notes?: string | null;
          id?: string;
          last_update_at?: string;
          lessons_learned?: string | null;
          notes?: string | null;
          originating_member_id?: string;
          outcome_explanation?: string | null;
          outcome_id?: string | null;
          progress_summary?: string | null;
          ref?: string;
          search_vector?: never;
          start_date?: string | null;
          status_changed_at?: string;
          status_id?: string;
          target_date?: string;
          title?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "initiatives_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "initiatives_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "initiatives_originating_member_id_fkey";
            columns: ["originating_member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "initiatives_outcome_id_fkey";
            columns: ["outcome_id"];
            isOneToOne: false;
            referencedRelation: "outcomes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "initiatives_status_id_fkey";
            columns: ["status_id"];
            isOneToOne: false;
            referencedRelation: "initiative_statuses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "initiatives_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      invitations: {
        Row: {
          accepted_at: string | null;
          created_at: string;
          email: string;
          expires_at: string;
          id: string;
          invited_by: string | null;
          last_sent_at: string;
          member_id: string;
          revoked_at: string | null;
          revoked_by: string | null;
          send_count: number;
          token_hash: string;
        };
        ComputedFields: never;
        Insert: {
          accepted_at?: string | null;
          created_at?: string;
          email: string;
          expires_at: string;
          id?: string;
          invited_by?: string | null;
          last_sent_at?: string;
          member_id: string;
          revoked_at?: string | null;
          revoked_by?: string | null;
          send_count?: number;
          token_hash: string;
        };
        Update: {
          accepted_at?: string | null;
          created_at?: string;
          email?: string;
          expires_at?: string;
          id?: string;
          invited_by?: string | null;
          last_sent_at?: string;
          member_id?: string;
          revoked_at?: string | null;
          revoked_by?: string | null;
          send_count?: number;
          token_hash?: string;
        };
        Relationships: [
          {
            foreignKeyName: "invitations_invited_by_fkey";
            columns: ["invited_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "invitations_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "invitations_revoked_by_fkey";
            columns: ["revoked_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      meeting_minutes: {
        Row: {
          committee_id: string;
          created_at: string;
          document_id: string | null;
          id: string;
          meeting_date: string;
          model: string;
          pasted_text: string | null;
          status: Database["public"]["Enums"]["minutes_status"];
          title: string;
          updated_at: string;
          uploaded_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          committee_id: string;
          created_at?: string;
          document_id?: string | null;
          id?: string;
          meeting_date: string;
          model: string;
          pasted_text?: string | null;
          status?: Database["public"]["Enums"]["minutes_status"];
          title: string;
          updated_at?: string;
          uploaded_by?: string | null;
        };
        Update: {
          committee_id?: string;
          created_at?: string;
          document_id?: string | null;
          id?: string;
          meeting_date?: string;
          model?: string;
          pasted_text?: string | null;
          status?: Database["public"]["Enums"]["minutes_status"];
          title?: string;
          updated_at?: string;
          uploaded_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "meeting_minutes_committee_id_fkey";
            columns: ["committee_id"];
            isOneToOne: false;
            referencedRelation: "committees";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "meeting_minutes_document_id_fkey";
            columns: ["document_id"];
            isOneToOne: true;
            referencedRelation: "documents";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "meeting_minutes_uploaded_by_fkey";
            columns: ["uploaded_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      member_positions: {
        Row: {
          assigned_at: string;
          assigned_by: string | null;
          class_year: number | null;
          committee_id: string | null;
          created_at: string;
          ended_at: string | null;
          id: string;
          member_id: string;
          position_id: string;
          term_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          assigned_at?: string;
          assigned_by?: string | null;
          class_year?: number | null;
          committee_id?: string | null;
          created_at?: string;
          ended_at?: string | null;
          id?: string;
          member_id: string;
          position_id: string;
          term_id?: string | null;
        };
        Update: {
          assigned_at?: string;
          assigned_by?: string | null;
          class_year?: number | null;
          committee_id?: string | null;
          created_at?: string;
          ended_at?: string | null;
          id?: string;
          member_id?: string;
          position_id?: string;
          term_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "member_positions_assigned_by_fkey";
            columns: ["assigned_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "member_positions_committee_id_fkey";
            columns: ["committee_id"];
            isOneToOne: false;
            referencedRelation: "committees";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "member_positions_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "member_positions_position_id_fkey";
            columns: ["position_id"];
            isOneToOne: false;
            referencedRelation: "positions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "member_positions_term_id_fkey";
            columns: ["term_id"];
            isOneToOne: false;
            referencedRelation: "terms";
            referencedColumns: ["id"];
          },
        ];
      };
      members: {
        Row: {
          activated_at: string | null;
          created_at: string;
          created_by: string | null;
          deactivated_at: string | null;
          deactivated_by: string | null;
          display_name: string;
          email: string;
          full_name: string | null;
          id: string;
          preferred_name: string | null;
          profile_confirmed_at: string | null;
          search_vector: unknown;
          status: Database["public"]["Enums"]["member_status"];
          updated_at: string;
          user_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          activated_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          deactivated_at?: string | null;
          deactivated_by?: string | null;
          display_name?: never;
          email: string;
          full_name?: string | null;
          id?: string;
          preferred_name?: string | null;
          profile_confirmed_at?: string | null;
          search_vector?: never;
          status?: Database["public"]["Enums"]["member_status"];
          updated_at?: string;
          user_id?: string | null;
        };
        Update: {
          activated_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          deactivated_at?: string | null;
          deactivated_by?: string | null;
          display_name?: never;
          email?: string;
          full_name?: string | null;
          id?: string;
          preferred_name?: string | null;
          profile_confirmed_at?: string | null;
          search_vector?: never;
          status?: Database["public"]["Enums"]["member_status"];
          updated_at?: string;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "members_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "members_deactivated_by_fkey";
            columns: ["deactivated_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      minutes_suggestions: {
        Row: {
          committee_id: string | null;
          created_at: string;
          created_initiative_id: string | null;
          created_task_id: string | null;
          decided_at: string | null;
          decided_by: string | null;
          description: string;
          id: string;
          kind: Database["public"]["Enums"]["minutes_suggestion_kind"];
          minutes_id: string;
          proposed_due_date: string | null;
          proposed_owner_member_id: string | null;
          proposed_owner_text: string | null;
          sort_order: number;
          source_excerpt: string;
          status: Database["public"]["Enums"]["minutes_suggestion_status"];
          title: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          committee_id?: string | null;
          created_at?: string;
          created_initiative_id?: string | null;
          created_task_id?: string | null;
          decided_at?: string | null;
          decided_by?: string | null;
          description?: string;
          id?: string;
          kind: Database["public"]["Enums"]["minutes_suggestion_kind"];
          minutes_id: string;
          proposed_due_date?: string | null;
          proposed_owner_member_id?: string | null;
          proposed_owner_text?: string | null;
          sort_order?: number;
          source_excerpt?: string;
          status?: Database["public"]["Enums"]["minutes_suggestion_status"];
          title: string;
          updated_at?: string;
        };
        Update: {
          committee_id?: string | null;
          created_at?: string;
          created_initiative_id?: string | null;
          created_task_id?: string | null;
          decided_at?: string | null;
          decided_by?: string | null;
          description?: string;
          id?: string;
          kind?: Database["public"]["Enums"]["minutes_suggestion_kind"];
          minutes_id?: string;
          proposed_due_date?: string | null;
          proposed_owner_member_id?: string | null;
          proposed_owner_text?: string | null;
          sort_order?: number;
          source_excerpt?: string;
          status?: Database["public"]["Enums"]["minutes_suggestion_status"];
          title?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "minutes_suggestions_committee_id_fkey";
            columns: ["committee_id"];
            isOneToOne: false;
            referencedRelation: "committees";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "minutes_suggestions_created_initiative_id_fkey";
            columns: ["created_initiative_id"];
            isOneToOne: false;
            referencedRelation: "initiatives";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "minutes_suggestions_created_task_id_fkey";
            columns: ["created_task_id"];
            isOneToOne: false;
            referencedRelation: "tasks";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "minutes_suggestions_decided_by_fkey";
            columns: ["decided_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "minutes_suggestions_minutes_id_fkey";
            columns: ["minutes_id"];
            isOneToOne: false;
            referencedRelation: "meeting_minutes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "minutes_suggestions_proposed_owner_member_id_fkey";
            columns: ["proposed_owner_member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      notebook_entries: {
        Row: {
          body: string;
          created_at: string;
          id: string;
          owner_id: string;
          title: string | null;
          updated_at: string;
          visibility: Database["public"]["Enums"]["notebook_visibility"];
        };
        ComputedFields: never;
        Insert: {
          body?: string;
          created_at?: string;
          id?: string;
          owner_id?: string;
          title?: string | null;
          updated_at?: string;
          visibility?: Database["public"]["Enums"]["notebook_visibility"];
        };
        Update: {
          body?: string;
          created_at?: string;
          id?: string;
          owner_id?: string;
          title?: string | null;
          updated_at?: string;
          visibility?: Database["public"]["Enums"]["notebook_visibility"];
        };
        Relationships: [
          {
            foreignKeyName: "notebook_entries_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      notification_preferences: {
        Row: {
          email_enabled: boolean;
          event: Database["public"]["Enums"]["notification_event"];
          member_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          email_enabled: boolean;
          event: Database["public"]["Enums"]["notification_event"];
          member_id?: string;
          updated_at?: string;
        };
        Update: {
          email_enabled?: boolean;
          event?: Database["public"]["Enums"]["notification_event"];
          member_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "notification_preferences_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      notifications: {
        Row: {
          actor_id: string | null;
          body: string | null;
          created_at: string;
          dedupe_key: string | null;
          email_claimed_at: string | null;
          email_error: string | null;
          email_sent_at: string | null;
          email_status: Database["public"]["Enums"]["email_status"];
          emailed_at: string | null;
          event: Database["public"]["Enums"]["notification_event"];
          id: string;
          read_at: string | null;
          recipient_id: string;
          subject_id: string | null;
          subject_type: string | null;
          title: string;
          url: string;
        };
        ComputedFields: never;
        Insert: {
          actor_id?: string | null;
          body?: string | null;
          created_at?: string;
          dedupe_key?: string | null;
          email_claimed_at?: string | null;
          email_error?: string | null;
          email_sent_at?: string | null;
          email_status?: Database["public"]["Enums"]["email_status"];
          emailed_at?: string | null;
          event: Database["public"]["Enums"]["notification_event"];
          id?: string;
          read_at?: string | null;
          recipient_id: string;
          subject_id?: string | null;
          subject_type?: string | null;
          title: string;
          url: string;
        };
        Update: {
          actor_id?: string | null;
          body?: string | null;
          created_at?: string;
          dedupe_key?: string | null;
          email_claimed_at?: string | null;
          email_error?: string | null;
          email_sent_at?: string | null;
          email_status?: Database["public"]["Enums"]["email_status"];
          emailed_at?: string | null;
          event?: Database["public"]["Enums"]["notification_event"];
          id?: string;
          read_at?: string | null;
          recipient_id?: string;
          subject_id?: string | null;
          subject_type?: string | null;
          title?: string;
          url?: string;
        };
        Relationships: [
          {
            foreignKeyName: "notifications_actor_id_fkey";
            columns: ["actor_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notifications_recipient_id_fkey";
            columns: ["recipient_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      outcomes: {
        Row: {
          created_at: string;
          description: string | null;
          id: string;
          is_archived: boolean;
          label: string;
          sort_order: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          description?: string | null;
          id?: string;
          is_archived?: boolean;
          label: string;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          description?: string | null;
          id?: string;
          is_archived?: boolean;
          label?: string;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      positions: {
        Row: {
          committee_id: string | null;
          committee_role: Database["public"]["Enums"]["committee_role"] | null;
          created_at: string;
          description: string | null;
          id: string;
          is_archived: boolean;
          name: string;
          position_group: Database["public"]["Enums"]["position_group"];
          requires_class_year: boolean;
          requires_committee: boolean;
          sort_order: number;
          tier: Database["public"]["Enums"]["tier"];
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          committee_id?: string | null;
          committee_role?: Database["public"]["Enums"]["committee_role"] | null;
          created_at?: string;
          description?: string | null;
          id?: string;
          is_archived?: boolean;
          name: string;
          position_group: Database["public"]["Enums"]["position_group"];
          requires_class_year?: boolean;
          requires_committee?: boolean;
          sort_order?: number;
          tier: Database["public"]["Enums"]["tier"];
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          committee_id?: string | null;
          committee_role?: Database["public"]["Enums"]["committee_role"] | null;
          created_at?: string;
          description?: string | null;
          id?: string;
          is_archived?: boolean;
          name?: string;
          position_group?: Database["public"]["Enums"]["position_group"];
          requires_class_year?: boolean;
          requires_committee?: boolean;
          sort_order?: number;
          tier?: Database["public"]["Enums"]["tier"];
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "positions_committee_id_fkey";
            columns: ["committee_id"];
            isOneToOne: false;
            referencedRelation: "committees";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "positions_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      progress_updates: {
        Row: {
          author_id: string | null;
          body: string;
          created_at: string;
          edited_at: string | null;
          id: string;
          initiative_id: string;
          status_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          author_id?: string | null;
          body: string;
          created_at?: string;
          edited_at?: string | null;
          id?: string;
          initiative_id: string;
          status_id?: string | null;
        };
        Update: {
          author_id?: string | null;
          body?: string;
          created_at?: string;
          edited_at?: string | null;
          id?: string;
          initiative_id?: string;
          status_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "progress_updates_author_id_fkey";
            columns: ["author_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "progress_updates_initiative_id_fkey";
            columns: ["initiative_id"];
            isOneToOne: false;
            referencedRelation: "initiatives";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "progress_updates_status_id_fkey";
            columns: ["status_id"];
            isOneToOne: false;
            referencedRelation: "initiative_statuses";
            referencedColumns: ["id"];
          },
        ];
      };
      record_links: {
        Row: {
          a_id: string;
          a_type: Database["public"]["Enums"]["record_type"];
          b_id: string;
          b_type: Database["public"]["Enums"]["record_type"];
          created_at: string;
          created_by: string | null;
          id: string;
          note: string | null;
        };
        ComputedFields: never;
        Insert: {
          a_id: string;
          a_type: Database["public"]["Enums"]["record_type"];
          b_id: string;
          b_type: Database["public"]["Enums"]["record_type"];
          created_at?: string;
          created_by?: string | null;
          id?: string;
          note?: string | null;
        };
        Update: {
          a_id?: string;
          a_type?: Database["public"]["Enums"]["record_type"];
          b_id?: string;
          b_type?: Database["public"]["Enums"]["record_type"];
          created_at?: string;
          created_by?: string | null;
          id?: string;
          note?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "record_links_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      relationship_owners: {
        Row: {
          assigned_at: string;
          assigned_by: string | null;
          contact_id: string | null;
          created_at: string;
          department_id: string | null;
          ended_at: string | null;
          id: string;
          member_id: string;
          role_label: string;
        };
        ComputedFields: never;
        Insert: {
          assigned_at?: string;
          assigned_by?: string | null;
          contact_id?: string | null;
          created_at?: string;
          department_id?: string | null;
          ended_at?: string | null;
          id?: string;
          member_id: string;
          role_label?: string;
        };
        Update: {
          assigned_at?: string;
          assigned_by?: string | null;
          contact_id?: string | null;
          created_at?: string;
          department_id?: string | null;
          ended_at?: string | null;
          id?: string;
          member_id?: string;
          role_label?: string;
        };
        Relationships: [
          {
            foreignKeyName: "relationship_owners_assigned_by_fkey";
            columns: ["assigned_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "relationship_owners_contact_id_fkey";
            columns: ["contact_id"];
            isOneToOne: false;
            referencedRelation: "contact_activity";
            referencedColumns: ["contact_id"];
          },
          {
            foreignKeyName: "relationship_owners_contact_id_fkey";
            columns: ["contact_id"];
            isOneToOne: false;
            referencedRelation: "contacts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "relationship_owners_department_id_fkey";
            columns: ["department_id"];
            isOneToOne: false;
            referencedRelation: "department_activity";
            referencedColumns: ["department_id"];
          },
          {
            foreignKeyName: "relationship_owners_department_id_fkey";
            columns: ["department_id"];
            isOneToOne: false;
            referencedRelation: "departments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "relationship_owners_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      reminder_log: {
        Row: {
          created_at: string;
          id: string;
          kind: Database["public"]["Enums"]["reminder_kind"];
          notification_id: string | null;
          overdue_since: string;
          period_key: string;
          recipient_id: string;
          subject_id: string;
          subject_type: Database["public"]["Enums"]["reminder_subject"];
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          kind: Database["public"]["Enums"]["reminder_kind"];
          notification_id?: string | null;
          overdue_since: string;
          period_key: string;
          recipient_id: string;
          subject_id: string;
          subject_type: Database["public"]["Enums"]["reminder_subject"];
        };
        Update: {
          created_at?: string;
          id?: string;
          kind?: Database["public"]["Enums"]["reminder_kind"];
          notification_id?: string | null;
          overdue_since?: string;
          period_key?: string;
          recipient_id?: string;
          subject_id?: string;
          subject_type?: Database["public"]["Enums"]["reminder_subject"];
        };
        Relationships: [
          {
            foreignKeyName: "reminder_log_notification_id_fkey";
            columns: ["notification_id"];
            isOneToOne: false;
            referencedRelation: "notifications";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reminder_log_recipient_id_fkey";
            columns: ["recipient_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      saved_reports: {
        Row: {
          created_at: string;
          definition: NonNullable<Json>;
          description: string | null;
          id: string;
          name: string;
          owner_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          definition: NonNullable<Json>;
          description?: string | null;
          id?: string;
          name: string;
          owner_id?: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          definition?: NonNullable<Json>;
          description?: string | null;
          id?: string;
          name?: string;
          owner_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "saved_reports_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      settings: {
        Row: {
          autofill_enabled: boolean;
          autofill_monthly_limit: number | null;
          due_soon_days: number;
          escalation_delay_days: number;
          finance_stall_days: number;
          id: boolean;
          invitation_expiry_days: number;
          logo_path: string | null;
          max_upload_mb: number;
          minutes_enabled: boolean;
          overdue_update_days: number;
          time_zone: string;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          autofill_enabled?: boolean;
          autofill_monthly_limit?: number | null;
          due_soon_days?: number;
          escalation_delay_days?: number;
          finance_stall_days?: number;
          id?: boolean;
          invitation_expiry_days?: number;
          logo_path?: string | null;
          max_upload_mb?: number;
          minutes_enabled?: boolean;
          overdue_update_days?: number;
          time_zone?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          autofill_enabled?: boolean;
          autofill_monthly_limit?: number | null;
          due_soon_days?: number;
          escalation_delay_days?: number;
          finance_stall_days?: number;
          id?: boolean;
          invitation_expiry_days?: number;
          logo_path?: string | null;
          max_upload_mb?: number;
          minutes_enabled?: boolean;
          overdue_update_days?: number;
          time_zone?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "settings_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      tasks: {
        Row: {
          closed_at: string | null;
          closed_by: string | null;
          communication_id: string | null;
          contact_id: string | null;
          created_at: string;
          created_by: string | null;
          department_id: string | null;
          details: string | null;
          due_date: string;
          id: string;
          initiative_id: string | null;
          owner_id: string;
          ref: string;
          status: Database["public"]["Enums"]["task_status"];
          title: string;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          closed_at?: string | null;
          closed_by?: string | null;
          communication_id?: string | null;
          contact_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          department_id?: string | null;
          details?: string | null;
          due_date: string;
          id?: string;
          initiative_id?: string | null;
          owner_id: string;
          ref: string;
          status?: Database["public"]["Enums"]["task_status"];
          title: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          closed_at?: string | null;
          closed_by?: string | null;
          communication_id?: string | null;
          contact_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          department_id?: string | null;
          details?: string | null;
          due_date?: string;
          id?: string;
          initiative_id?: string | null;
          owner_id?: string;
          ref?: string;
          status?: Database["public"]["Enums"]["task_status"];
          title?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "tasks_closed_by_fkey";
            columns: ["closed_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tasks_communication_id_fkey";
            columns: ["communication_id"];
            isOneToOne: false;
            referencedRelation: "communications";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tasks_contact_id_fkey";
            columns: ["contact_id"];
            isOneToOne: false;
            referencedRelation: "contact_activity";
            referencedColumns: ["contact_id"];
          },
          {
            foreignKeyName: "tasks_contact_id_fkey";
            columns: ["contact_id"];
            isOneToOne: false;
            referencedRelation: "contacts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tasks_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tasks_department_id_fkey";
            columns: ["department_id"];
            isOneToOne: false;
            referencedRelation: "department_activity";
            referencedColumns: ["department_id"];
          },
          {
            foreignKeyName: "tasks_department_id_fkey";
            columns: ["department_id"];
            isOneToOne: false;
            referencedRelation: "departments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tasks_initiative_id_fkey";
            columns: ["initiative_id"];
            isOneToOne: false;
            referencedRelation: "initiatives";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tasks_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tasks_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      terms: {
        Row: {
          created_at: string;
          ends_on: string;
          id: string;
          name: string;
          starts_on: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          ends_on: string;
          id?: string;
          name: string;
          starts_on: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          ends_on?: string;
          id?: string;
          name?: string;
          starts_on?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      update_requests: {
        Row: {
          created_at: string;
          id: string;
          initiative_id: string;
          message: string | null;
          requested_by: string | null;
          resolved_at: string | null;
          resolved_by_update_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          initiative_id: string;
          message?: string | null;
          requested_by?: string | null;
          resolved_at?: string | null;
          resolved_by_update_id?: string | null;
        };
        Update: {
          created_at?: string;
          id?: string;
          initiative_id?: string;
          message?: string | null;
          requested_by?: string | null;
          resolved_at?: string | null;
          resolved_by_update_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "update_requests_initiative_id_fkey";
            columns: ["initiative_id"];
            isOneToOne: false;
            referencedRelation: "initiatives";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "update_requests_requested_by_fkey";
            columns: ["requested_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "update_requests_resolved_by_update_id_fkey";
            columns: ["resolved_by_update_id"];
            isOneToOne: false;
            referencedRelation: "progress_updates";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      contact_activity: {
        Row: {
          communication_count: number | null;
          contact_id: string;
          last_interaction_at: string | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      department_activity: {
        Row: {
          communication_count: number | null;
          department_id: string;
          last_interaction_at: string | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      initiative_committees: {
        Row: {
          committee_id: string | null;
          initiative_id: string | null;
          via: string | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      member_affiliations: {
        Row: {
          committee_id: string | null;
          ends_at: string | null;
          member_id: string | null;
          source: string | null;
          source_id: string | null;
          starts_at: string | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      member_position_details: {
        Row: {
          assigned_at: string;
          class_year: number | null;
          committee_id: string | null;
          committee_role: Database["public"]["Enums"]["committee_role"] | null;
          ended_at: string | null;
          id: string;
          is_current: boolean | null;
          label: string | null;
          member_id: string;
          position_group: Database["public"]["Enums"]["position_group"];
          position_id: string;
          position_name: string;
          term_id: string | null;
          tier: Database["public"]["Enums"]["tier"];
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "member_positions_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "member_positions_position_id_fkey";
            columns: ["position_id"];
            isOneToOne: false;
            referencedRelation: "positions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "member_positions_term_id_fkey";
            columns: ["term_id"];
            isOneToOne: false;
            referencedRelation: "terms";
            referencedColumns: ["id"];
          },
        ];
      };
      record_links_both: {
        Row: {
          created_at: string | null;
          created_by: string | null;
          link_id: string | null;
          linked_id: string | null;
          linked_type: Database["public"]["Enums"]["record_type"] | null;
          note: string | null;
          record_id: string | null;
          record_type: Database["public"]["Enums"]["record_type"] | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
    };
    Functions: {
      abandon_initiative: {
        Args: {
          p_initiative_id: string;
          p_outcome_id: string;
          p_reason: string;
        };
        Returns: {
          id: string;
          ref: string;
        }[];
      };
      accept_invitation: {
        Args: { p_token_hash: string; p_user_id: string };
        Returns: boolean;
      };
      accept_minutes_suggestion: {
        Args: { p_edit: Json; p_record: Json; p_suggestion_id: string };
        Returns: {
          id: string;
          kind: string;
          ref: string;
        }[];
      };
      add_communication_response: {
        Args: { p: Json };
        Returns: {
          id: string;
          status_changed: boolean;
        }[];
      };
      ai_usage_this_month: {
        Args: Record<PropertyKey, never>;
        Returns: {
          autofill_calls: number;
          minutes_calls: number;
        }[];
      };
      autofill_gate: {
        Args: Record<PropertyKey, never>;
        Returns: {
          calls: number;
          enabled: boolean;
          monthly_limit: number;
        }[];
      };
      autofill_usage_this_month: {
        Args: Record<PropertyKey, never>;
        Returns: {
          calls: number;
          succeeded: number;
        }[];
      };
      calendar_feed: { Args: { p_token: string }; Returns: Json };
      claim_pending_emails: {
        Args: { p_limit?: number };
        Returns: {
          body: string;
          created_at: string;
          event: Database["public"]["Enums"]["notification_event"];
          id: string;
          recipient_email: string;
          recipient_name: string;
          title: string;
          url: string;
        }[];
      };
      committee_report_metrics: {
        Args: { p_committee: string; p_filters?: Json; p_now?: string };
        Returns: {
          group_key: string;
          ids: string[];
          key: string;
          value: number;
        }[];
      };
      config_list_usage: {
        Args: { p_list: string };
        Returns: {
          id: string;
          uses: number;
        }[];
      };
      confirm_profile: {
        Args: { p_full_name: string; p_preferred_name: string };
        Returns: undefined;
      };
      create_initiative: {
        Args: { p: Json };
        Returns: {
          id: string;
          ref: string;
        }[];
      };
      create_minutes: {
        Args: {
          p_committee_id: string;
          p_document: Json;
          p_meeting_date: string;
          p_model: string;
          p_pasted_text: string;
          p_suggestions: Json;
          p_title: string;
        };
        Returns: string;
      };
      custom_fields_match: {
        Args: { p_filter: Json; p_values: Json };
        Returns: boolean;
      };
      dashboard_cards: {
        Args: { p_custom?: Json; p_filters?: Json; p_now?: string };
        Returns: {
          ids: string[];
          key: string;
          previous_from: string;
          previous_to: string;
          previous_value: number;
          value: number;
        }[];
      };
      default_period: {
        Args: Record<PropertyKey, never>;
        Returns: {
          period_from: string;
          period_to: string;
        }[];
      };
      filter_communications: {
        Args: { p_custom?: Json; p_extra?: Json; p_filters?: Json };
        Returns: {
          channel_id: string;
          closed_at: string | null;
          closure_notes: string | null;
          contact_id: string;
          created_at: string;
          created_by: string | null;
          custom_fields: NonNullable<Json>;
          department_id: string | null;
          id: string;
          occurred_at: string;
          outcome: string | null;
          questions_raised: string | null;
          ref: string;
          responsible_member_id: string;
          search_vector: unknown;
          source_url: string | null;
          status_id: string;
          subject: string;
          summary: string;
          updated_at: string;
          updated_by: string | null;
        }[];
        SetofOptions: {
          from: "*";
          to: "communications";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      filter_initiatives: {
        Args: { p_custom?: Json; p_filters?: Json; p_scope?: string };
        Returns: {
          category_id: string;
          closed_at: string | null;
          created_at: string;
          created_by: string | null;
          custom_fields: NonNullable<Json>;
          description: string;
          handoff_notes: string | null;
          id: string;
          last_update_at: string;
          lessons_learned: string | null;
          notes: string | null;
          originating_member_id: string;
          outcome_explanation: string | null;
          outcome_id: string | null;
          progress_summary: string | null;
          ref: string;
          search_vector: unknown;
          start_date: string | null;
          status_changed_at: string;
          status_id: string;
          target_date: string;
          title: string;
          updated_at: string;
          updated_by: string | null;
        }[];
        SetofOptions: {
          from: "*";
          to: "initiatives";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      filter_tasks: {
        Args: { p_extra?: Json; p_filters?: Json };
        Returns: {
          closed_at: string | null;
          closed_by: string | null;
          communication_id: string | null;
          contact_id: string | null;
          created_at: string;
          created_by: string | null;
          department_id: string | null;
          details: string | null;
          due_date: string;
          id: string;
          initiative_id: string | null;
          owner_id: string;
          ref: string;
          status: Database["public"]["Enums"]["task_status"];
          title: string;
          updated_at: string;
          updated_by: string | null;
        }[];
        SetofOptions: {
          from: "*";
          to: "tasks";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      finance_contact_member_ids: {
        Args: Record<PropertyKey, never>;
        Returns: string[];
      };
      invite_member: {
        Args: {
          p_email: string;
          p_full_name: string;
          p_positions: Json;
          p_token_hash: string;
        };
        Returns: {
          expires_at: string;
          invitation_id: string;
          member_id: string;
        }[];
      };
      is_fresh_own_upload: {
        Args: { p_document_id: string; p_name: string };
        Returns: boolean;
      };
      log_communication: {
        Args: { p: Json };
        Returns: {
          id: string;
          ref: string;
          task_id: string;
        }[];
      };
      lookup_invitation: {
        Args: { p_token_hash: string };
        Returns: {
          auth_user_id: string;
          email: string;
          invitation_id: string;
          member_id: string;
          state: string;
        }[];
      };
      mark_email_sent: { Args: { p_id: string }; Returns: undefined };
      match_custom_fields: {
        Args: {
          p_entity: Database["public"]["Enums"]["custom_field_entity"];
          p_filter: Json;
        };
        Returns: string[];
      };
      metric_blockers: {
        Args: { p_custom?: Json; p_filters?: Json; p_now?: string };
        Returns: {
          description: string;
          id: string;
          initiative_id: string;
          needs_leadership_attention: boolean;
          raised_at: string;
          raised_by: string | null;
          resolution_note: string | null;
          resolved_at: string | null;
          resolved_by: string | null;
          support_needed: string | null;
          updated_at: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "blockers";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      metric_communications: {
        Args: {
          p_custom?: Json;
          p_filters?: Json;
          p_key: string;
          p_now?: string;
        };
        Returns: {
          channel_id: string;
          closed_at: string | null;
          closure_notes: string | null;
          contact_id: string;
          created_at: string;
          created_by: string | null;
          custom_fields: NonNullable<Json>;
          department_id: string | null;
          id: string;
          occurred_at: string;
          outcome: string | null;
          questions_raised: string | null;
          ref: string;
          responsible_member_id: string;
          search_vector: unknown;
          source_url: string | null;
          status_id: string;
          subject: string;
          summary: string;
          updated_at: string;
          updated_by: string | null;
        }[];
        SetofOptions: {
          from: "*";
          to: "communications";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      metric_initiatives: {
        Args: {
          p_custom?: Json;
          p_filters?: Json;
          p_group?: string;
          p_key: string;
          p_now?: string;
        };
        Returns: {
          category_id: string;
          closed_at: string | null;
          created_at: string;
          created_by: string | null;
          custom_fields: NonNullable<Json>;
          description: string;
          handoff_notes: string | null;
          id: string;
          last_update_at: string;
          lessons_learned: string | null;
          notes: string | null;
          originating_member_id: string;
          outcome_explanation: string | null;
          outcome_id: string | null;
          progress_summary: string | null;
          ref: string;
          search_vector: unknown;
          start_date: string | null;
          status_changed_at: string;
          status_id: string;
          target_date: string;
          title: string;
          updated_at: string;
          updated_by: string | null;
        }[];
        SetofOptions: {
          from: "*";
          to: "initiatives";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      metric_tasks: {
        Args: {
          p_custom?: Json;
          p_filters?: Json;
          p_key: string;
          p_now?: string;
        };
        Returns: {
          closed_at: string | null;
          closed_by: string | null;
          communication_id: string | null;
          contact_id: string | null;
          created_at: string;
          created_by: string | null;
          department_id: string | null;
          details: string | null;
          due_date: string;
          id: string;
          initiative_id: string | null;
          owner_id: string;
          ref: string;
          status: Database["public"]["Enums"]["task_status"];
          title: string;
          updated_at: string;
          updated_by: string | null;
        }[];
        SetofOptions: {
          from: "*";
          to: "tasks";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      metrics: {
        Args: {
          p_custom?: Json;
          p_filters?: Json;
          p_keys?: string[];
          p_now?: string;
        };
        Returns: {
          group_key: string;
          ids: string[];
          key: string;
          value: number;
        }[];
      };
      minutes_gate: {
        Args: Record<PropertyKey, never>;
        Returns: {
          calls: number;
          enabled: boolean;
          monthly_limit: number;
        }[];
      };
      my_access: { Args: Record<PropertyKey, never>; Returns: Json };
      outreach_brief: {
        Args: { p_contact_id?: string; p_department_id?: string };
        Returns: Json;
      };
      post_progress_update: {
        Args: { p: Json };
        Returns: {
          id: string;
          ref: string;
          task_id: string;
          update_id: string;
        }[];
      };
      previous_period: {
        Args: { p_from: string; p_to: string };
        Returns: {
          period_from: string;
          period_to: string;
        }[];
      };
      public_branding: { Args: Record<PropertyKey, never>; Returns: string };
      reassign_config_entry: {
        Args: { p_from: string; p_list: string; p_to: string };
        Returns: number;
      };
      record_email_result: {
        Args: { p_error?: string; p_id: string; p_sent: boolean };
        Returns: undefined;
      };
      record_finance_action: {
        Args: {
          p_approved_cents?: number;
          p_note: string;
          p_occurred_on?: string;
          p_outcome_note?: string;
          p_request: string;
          p_status?: string;
        };
        Returns: string;
      };
      related_suggestions: {
        Args: {
          p_contact_id?: string;
          p_department_id?: string;
          p_subject?: string;
          p_summary?: string;
        };
        Returns: Json;
      };
      remove_minutes: {
        Args: { p_minutes_id: string };
        Returns: {
          storage_path: string;
        }[];
      };
      reorder_config_list: {
        Args: { p_ids: string[]; p_list: string };
        Returns: number;
      };
      resend_invitation: {
        Args: { p_invitation_id: string; p_token_hash: string };
        Returns: {
          email: string;
          expires_at: string;
          invitation_id: string;
        }[];
      };
      reset_calendar_token: {
        Args: Record<PropertyKey, never>;
        Returns: string;
      };
      revoke_invitation: {
        Args: { p_invitation_id: string };
        Returns: undefined;
      };
      run_reminders: { Args: { p_now?: string }; Returns: Json };
      run_report: {
        Args: { p_definition: Json; p_now?: string };
        Returns: Json;
      };
      search: {
        Args: { p_limit?: number; p_query: string; p_types?: string[] };
        Returns: {
          id: string;
          is_exact: boolean;
          rank: number;
          record_type: string;
          ref: string;
          status_kind: Database["public"]["Enums"]["status_kind"];
          status_label: string;
          subtitle: string;
          title: string;
          url: string;
        }[];
      };
      search_finance: {
        Args: { p_limit?: number; p_query: string };
        Returns: {
          id: string;
          is_exact: boolean;
          rank: number;
          record_type: string;
          ref: string;
          status_kind: Database["public"]["Enums"]["status_kind"];
          status_label: string;
          subtitle: string;
          title: string;
          url: string;
        }[];
      };
      search_minutes: {
        Args: { p_limit?: number; p_query: string };
        Returns: {
          id: string;
          is_exact: boolean;
          rank: number;
          record_type: string;
          ref: string;
          status_kind: Database["public"]["Enums"]["status_kind"];
          status_label: string;
          subtitle: string;
          title: string;
          url: string;
        }[];
      };
      senator_report_metrics: {
        Args: { p_filters?: Json; p_member: string; p_now?: string };
        Returns: {
          group_key: string;
          ids: string[];
          key: string;
          value: number;
        }[];
      };
      set_config_list_default: {
        Args: { p_id: string; p_list: string };
        Returns: undefined;
      };
      set_custom_field_values: {
        Args: {
          p_entity: Database["public"]["Enums"]["custom_field_entity"];
          p_record_id: string;
          p_values: Json;
        };
        Returns: Json;
      };
      set_member_status: {
        Args: {
          p_member_id: string;
          p_status: Database["public"]["Enums"]["member_status"];
        };
        Returns: undefined;
      };
      sign_in_check: { Args: { p_email: string }; Returns: string };
      similar_open_records: {
        Args: { p_titles: string[] };
        Returns: {
          id: string;
          idx: number;
          record_type: string;
          ref: string;
          score: number;
          status_label: string;
          title: string;
        }[];
      };
      term_export_gate: {
        Args: Record<PropertyKey, never>;
        Returns: undefined;
      };
      update_initiative: {
        Args: { p: Json };
        Returns: {
          id: string;
          ref: string;
        }[];
      };
    };
    Enums: {
      audit_action: "insert" | "update" | "delete";
      channel_kind: "email" | "meeting" | "call" | "other";
      comm_status_kind:
        "awaiting_response" | "responded" | "follow_up" | "closed";
      commitment_party: "sga" | "external";
      commitment_status: "open" | "fulfilled" | "dropped";
      committee_kind: "standing" | "executive";
      committee_role: "chair" | "vice_chair";
      custom_field_entity:
        "initiative" | "communication" | "contact" | "department";
      custom_field_type:
        | "short_text"
        | "long_text"
        | "number"
        | "date"
        | "single_select"
        | "multi_select"
        | "member"
        | "checkbox"
        | "url";
      department_kind:
        | "department"
        | "office"
        | "student_organization"
        | "external_organization"
        | "other";
      document_kind: "file" | "link";
      email_status: "pending" | "sent" | "skipped" | "failed";
      finance_status_kind:
        | "requested"
        | "in_review"
        | "approved"
        | "paid"
        | "denied"
        | "withdrawn";
      member_status: "invited" | "active" | "deactivated";
      minutes_status: "needs_review" | "reviewed";
      minutes_suggestion_kind: "task" | "initiative";
      minutes_suggestion_status: "pending" | "accepted" | "rejected";
      notebook_visibility: "personal" | "shared";
      notification_event:
        | "initiative_assigned"
        | "task_assigned"
        | "update_requested"
        | "task_due_soon"
        | "task_overdue"
        | "initiative_update_overdue"
        | "initiative_status_changed"
        | "escalated"
        | "finance_request_overdue"
        | "finance_request_stalled";
      owner_role: "lead" | "supporter";
      position_group:
        "executive" | "senate_internal" | "senate_external" | "advisor";
      record_type:
        | "initiative"
        | "communication"
        | "decision"
        | "document"
        | "contact"
        | "department"
        | "finance_request";
      reminder_kind: "due_soon" | "reminder" | "escalation";
      reminder_subject: "initiative" | "task" | "finance_request";
      status_kind:
        | "proposed"
        | "planned"
        | "active"
        | "attention"
        | "paused"
        | "done"
        | "discontinued";
      task_status: "open" | "done" | "cancelled";
      tier:
        "viewer" | "executive" | "senator" | "committee_lead" | "leadership";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<
  keyof Database,
  "public"
>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      audit_action: ["insert", "update", "delete"],
      channel_kind: ["email", "meeting", "call", "other"],
      comm_status_kind: [
        "awaiting_response",
        "responded",
        "follow_up",
        "closed",
      ],
      commitment_party: ["sga", "external"],
      commitment_status: ["open", "fulfilled", "dropped"],
      committee_kind: ["standing", "executive"],
      committee_role: ["chair", "vice_chair"],
      custom_field_entity: [
        "initiative",
        "communication",
        "contact",
        "department",
      ],
      custom_field_type: [
        "short_text",
        "long_text",
        "number",
        "date",
        "single_select",
        "multi_select",
        "member",
        "checkbox",
        "url",
      ],
      department_kind: [
        "department",
        "office",
        "student_organization",
        "external_organization",
        "other",
      ],
      document_kind: ["file", "link"],
      email_status: ["pending", "sent", "skipped", "failed"],
      finance_status_kind: [
        "requested",
        "in_review",
        "approved",
        "paid",
        "denied",
        "withdrawn",
      ],
      member_status: ["invited", "active", "deactivated"],
      minutes_status: ["needs_review", "reviewed"],
      minutes_suggestion_kind: ["task", "initiative"],
      minutes_suggestion_status: ["pending", "accepted", "rejected"],
      notebook_visibility: ["personal", "shared"],
      notification_event: [
        "initiative_assigned",
        "task_assigned",
        "update_requested",
        "task_due_soon",
        "task_overdue",
        "initiative_update_overdue",
        "initiative_status_changed",
        "escalated",
        "finance_request_overdue",
        "finance_request_stalled",
      ],
      owner_role: ["lead", "supporter"],
      position_group: [
        "executive",
        "senate_internal",
        "senate_external",
        "advisor",
      ],
      record_type: [
        "initiative",
        "communication",
        "decision",
        "document",
        "contact",
        "department",
        "finance_request",
      ],
      reminder_kind: ["due_soon", "reminder", "escalation"],
      reminder_subject: ["initiative", "task", "finance_request"],
      status_kind: [
        "proposed",
        "planned",
        "active",
        "attention",
        "paused",
        "done",
        "discontinued",
      ],
      task_status: ["open", "done", "cancelled"],
      tier: ["viewer", "executive", "senator", "committee_lead", "leadership"],
    },
  },
} as const;
