export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

// 1. TIPE KHUSUS (ENUM POSTGRESQL)
export type UserRole = 'buyer' | 'seller' | 'admin';
export type RenderEngineType = 'Cycles' | 'Eevee' | 'Both';
export type LicenseType = 'personal' | 'commercial' | 'extended';
export type AssetStatus = 'draft' | 'pending_review' | 'approved' | 'rejected';
export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'refunded';
export type PayoutStatus = 'pending' | 'approved' | 'paid' | 'rejected';
export type LedgerEntryType = 'sale' | 'payout' | 'refund' | 'adjustment';

// 2. ANTARMUKA UTAMA DATABASE UNTUK KLIEN SUPABASE
export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          username: string;
          full_name: string | null;
          role: UserRole;
          avatar_url: string | null;
          store_name: string | null;
          bio: string | null;
          is_active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          username: string;
          full_name?: string | null;
          role?: UserRole;
          avatar_url?: string | null;
          store_name?: string | null;
          bio?: string | null;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          username?: string;
          full_name?: string | null;
          role?: UserRole;
          avatar_url?: string | null;
          store_name?: string | null;
          bio?: string | null;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      categories: {
        Row: {
          id: number;
          name: string;
          slug: string;
          created_at: string;
        };
        Insert: {
          id?: number;
          name: string;
          slug: string;
          created_at?: string;
        };
        Update: {
          id?: number;
          name?: string;
          slug?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      assets: {
        Row: {
          id: string;
          seller_id: string;
          category_id: number | null;
          title: string;
          slug: string;
          description: string | null;
          price: number;
          thumbnail_url: string;
          preview_images: string[];
          file_path: string;
          file_size_bytes: number;
          blender_version: string;
          render_engine: RenderEngineType;
          poly_count: number | null;
          is_rigged: boolean;
          has_textures: boolean;
          license: LicenseType;
          status: AssetStatus;
          rejection_reason: string | null;
          reviewed_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          seller_id: string;
          category_id?: number | null;
          title: string;
          slug: string;
          description?: string | null;
          price: number;
          thumbnail_url: string;
          preview_images?: string[];
          file_path: string;
          file_size_bytes: number;
          blender_version: string;
          render_engine?: RenderEngineType;
          poly_count?: number | null;
          is_rigged?: boolean;
          has_textures?: boolean;
          license?: LicenseType;
          status?: AssetStatus;
          rejection_reason?: string | null;
          reviewed_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          seller_id?: string;
          category_id?: number | null;
          title?: string;
          slug?: string;
          description?: string | null;
          price?: number;
          thumbnail_url?: string;
          preview_images?: string[];
          file_path?: string;
          file_size_bytes?: number;
          blender_version?: string;
          render_engine?: RenderEngineType;
          poly_count?: number | null;
          is_rigged?: boolean;
          has_textures?: boolean;
          license?: LicenseType;
          status?: AssetStatus;
          rejection_reason?: string | null;
          reviewed_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      orders: {
        Row: {
          id: string;
          order_code: string;
          buyer_id: string;
          total_amount: number;
          platform_fee_total: number;
          status: PaymentStatus;
          payment_method: string | null;
          payment_gateway_ref: string | null;
          paid_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          order_code: string;
          buyer_id: string;
          total_amount: number;
          platform_fee_total?: number;
          status?: PaymentStatus;
          payment_method?: string | null;
          payment_gateway_ref?: string | null;
          paid_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          order_code?: string;
          buyer_id?: string;
          total_amount?: number;
          platform_fee_total?: number;
          status?: PaymentStatus;
          payment_method?: string | null;
          payment_gateway_ref?: string | null;
          paid_at?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      order_items: {
        Row: {
          id: string;
          order_id: string;
          asset_id: string;
          seller_id: string;
          price_at_purchase: number;
          platform_fee: number;
          seller_net_amount: number;
          download_count: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          order_id: string;
          asset_id: string;
          seller_id: string;
          price_at_purchase: number;
          platform_fee?: number;
          seller_net_amount: number;
          download_count?: number;
          created_at?: string;
        };
        Update: {
          id?: string;
          order_id?: string;
          asset_id?: string;
          seller_id?: string;
          price_at_purchase?: number;
          platform_fee?: number;
          seller_net_amount?: number;
          download_count?: number;
          created_at?: string;
        };
        Relationships: [];
      };
      payout_requests: {
        Row: {
          id: string;
          seller_id: string;
          amount: number;
          bank_name: string;
          account_number: string;
          account_holder: string;
          status: PayoutStatus;
          admin_note: string | null;
          processed_by: string | null;
          processed_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          seller_id: string;
          amount: number;
          bank_name: string;
          account_number: string;
          account_holder: string;
          status?: PayoutStatus;
          admin_note?: string | null;
          processed_by?: string | null;
          processed_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          seller_id?: string;
          amount?: number;
          bank_name?: string;
          account_number?: string;
          account_holder?: string;
          status?: PayoutStatus;
          admin_note?: string | null;
          processed_by?: string | null;
          processed_at?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      seller_ledgers: {
        Row: {
          id: string;
          seller_id: string;
          order_item_id: string | null;
          payout_id: string | null;
          entry_type: LedgerEntryType;
          gross_amount: number;
          platform_fee: number;
          net_amount: number;
          description: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          seller_id: string;
          order_item_id?: string | null;
          payout_id?: string | null;
          entry_type: LedgerEntryType;
          gross_amount?: number;
          platform_fee?: number;
          net_amount: number;
          description?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          seller_id?: string;
          order_item_id?: string | null;
          payout_id?: string | null;
          entry_type?: LedgerEntryType;
          gross_amount?: number;
          platform_fee?: number;
          net_amount?: number;
          description?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      increment_download_count: {
        Args: {
          p_order_item_id: string;
        };
        Returns: undefined;
      };
    };
    Enums: {
      user_role: UserRole;
      render_engine_type: RenderEngineType;
      license_type: LicenseType;
      asset_status: AssetStatus;
      payment_status: PaymentStatus;
      payout_status: PayoutStatus;
      ledger_entry_type: LedgerEntryType;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
}

// 3. EKSPOR ALIAS BARIS TABEL UNTUK AUTH.SERVICE.TS, ASSETS.API.TS, DAN ORDERS.API.TS
export type ProfileRow = Database['public']['Tables']['profiles']['Row'];
export type CategoryRow = Database['public']['Tables']['categories']['Row'];
export type AssetRow = Database['public']['Tables']['assets']['Row'];
export type OrderRow = Database['public']['Tables']['orders']['Row'];
export type OrderItemRow = Database['public']['Tables']['order_items']['Row'];
export type PayoutRequestRow = Database['public']['Tables']['payout_requests']['Row'];
export type SellerLedgerRow = Database['public']['Tables']['seller_ledgers']['Row'];