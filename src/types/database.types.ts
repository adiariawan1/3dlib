export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

// 1. TIPE KHUSUS (ENUM POSTGRESQL)
export type UserRole = 'buyer' | 'seller' | 'admin';
export type RenderEngineType = 'Cycles' | 'EEVEE' | 'Both';
export type LicenseType = 'personal' | 'commercial';
export type AssetStatus = 'draft' | 'pending_review' | 'published' | 'rejected';
export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'refunded';
export type PayoutStatus = 'pending' | 'approved' | 'transferred' | 'rejected';
export type LedgerEntryType =
  | 'sale_income'
  | 'sale'
  | 'payout'
  | 'refund_deduction'
  | 'refund'
  | 'adjustment';
export type PlatformTreasuryEntryType = 'platform_fee' | 'withdrawal' | 'adjustment';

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
        Relationships: [
          {
            foreignKeyName: 'assets_seller_id_fkey';
            columns: ['seller_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'assets_reviewed_by_fkey';
            columns: ['reviewed_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'assets_category_id_fkey';
            columns: ['category_id'];
            isOneToOne: false;
            referencedRelation: 'categories';
            referencedColumns: ['id'];
          },
        ];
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
        Relationships: [
          {
            foreignKeyName: 'orders_buyer_id_fkey';
            columns: ['buyer_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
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
        Relationships: [
          {
            foreignKeyName: 'order_items_order_id_fkey';
            columns: ['order_id'];
            isOneToOne: false;
            referencedRelation: 'orders';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'order_items_asset_id_fkey';
            columns: ['asset_id'];
            isOneToOne: false;
            referencedRelation: 'assets';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'order_items_seller_id_fkey';
            columns: ['seller_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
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
        Relationships: [
          {
            foreignKeyName: 'payout_requests_seller_id_fkey';
            columns: ['seller_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'payout_requests_processed_by_fkey';
            columns: ['processed_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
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
        Relationships: [
          {
            foreignKeyName: 'seller_ledgers_seller_id_fkey';
            columns: ['seller_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'seller_ledgers_order_item_id_fkey';
            columns: ['order_item_id'];
            isOneToOne: false;
            referencedRelation: 'order_items';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'seller_ledgers_payout_id_fkey';
            columns: ['payout_id'];
            isOneToOne: false;
            referencedRelation: 'payout_requests';
            referencedColumns: ['id'];
          },
        ];
      };
      asset_reviews: {
        Row: {
          id: string;
          asset_id: string;
          buyer_id: string;
          order_item_id: string;
          rating: number;
          title: string | null;
          comment: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          asset_id: string;
          buyer_id: string;
          order_item_id: string;
          rating: number;
          title?: string | null;
          comment?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          asset_id?: string;
          buyer_id?: string;
          order_item_id?: string;
          rating?: number;
          title?: string | null;
          comment?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'asset_reviews_asset_id_fkey';
            columns: ['asset_id'];
            isOneToOne: false;
            referencedRelation: 'assets';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'asset_reviews_buyer_id_fkey';
            columns: ['buyer_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'asset_reviews_order_item_id_fkey';
            columns: ['order_item_id'];
            isOneToOne: true;
            referencedRelation: 'order_items';
            referencedColumns: ['id'];
          },
        ];
      };
      platform_treasury: {
        Row: {
          id: string;
          order_id: string | null;
          order_item_id: string | null;
          order_code: string | null;
          entry_type: PlatformTreasuryEntryType;
          gross_sale_amount: number;
          amount: number;
          bank_name: string | null;
          account_number: string | null;
          account_holder: string | null;
          description: string | null;
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          order_id?: string | null;
          order_item_id?: string | null;
          order_code?: string | null;
          entry_type: PlatformTreasuryEntryType;
          gross_sale_amount?: number;
          amount: number;
          bank_name?: string | null;
          account_number?: string | null;
          account_holder?: string | null;
          description?: string | null;
          created_by?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          order_id?: string | null;
          order_item_id?: string | null;
          order_code?: string | null;
          entry_type?: PlatformTreasuryEntryType;
          gross_sale_amount?: number;
          amount?: number;
          bank_name?: string | null;
          account_number?: string | null;
          account_holder?: string | null;
          description?: string | null;
          created_by?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'platform_treasury_order_id_fkey';
            columns: ['order_id'];
            isOneToOne: false;
            referencedRelation: 'orders';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'platform_treasury_order_item_id_fkey';
            columns: ['order_item_id'];
            isOneToOne: true;
            referencedRelation: 'order_items';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'platform_treasury_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      platform_settings: {
        Row: {
          id: number;
          platform_fee_percent: number;
          min_payout_amount: number;
          require_asset_review: boolean;
          regulation_title: string;
          regulation_content: string;
          updated_by: string | null;
          updated_at: string;
        };
        Insert: {
          id?: number;
          platform_fee_percent?: number;
          min_payout_amount?: number;
          require_asset_review?: boolean;
          regulation_title?: string;
          regulation_content?: string;
          updated_by?: string | null;
          updated_at?: string;
        };
        Update: {
          id?: number;
          platform_fee_percent?: number;
          min_payout_amount?: number;
          require_asset_review?: boolean;
          regulation_title?: string;
          regulation_content?: string;
          updated_by?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'platform_settings_updated_by_fkey';
            columns: ['updated_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
    };
    Views: {
      asset_rating_summary: {
        Row: {
          asset_id: string;
          review_count: number;
          average_rating: number;
        };
        Relationships: [];
      };
    };
    Functions: {
      activate_seller_studio: {
        Args: {
          p_store_name: string;
        };
        Returns: Database['public']['Tables']['profiles']['Row'];
      };
      admin_delete_user: {
        Args: {
          p_user_id: string;
        };
        Returns: undefined;
      };
      admin_set_user_active: {
        Args: {
          p_user_id: string;
          p_is_active: boolean;
        };
        Returns: Database['public']['Tables']['profiles']['Row'];
      };
      increment_download_count: {
        Args: {
          p_order_item_id: string;
        };
        Returns: undefined;
      };
      simulate_order_payment: {
        Args: {
          p_order_id: string;
          p_payment_method?: string;
        };
        Returns: Database['public']['Tables']['orders']['Row'];
      };
      withdraw_admin_treasury: {
        Args: {
          p_amount: number;
          p_bank_name?: string;
          p_account_number?: string;
          p_account_holder?: string;
          p_note?: string;
        };
        Returns: Database['public']['Tables']['platform_treasury']['Row'];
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

// 3. EKSPOR ALIAS BARIS TABEL UNTUK AUTH.SERVICE.TS, ASSETS.API.TS, ORDERS.API.TS, DAN REVIEWS.API.TS
export type ProfileRow = Database['public']['Tables']['profiles']['Row'];
export type CategoryRow = Database['public']['Tables']['categories']['Row'];
export type AssetRow = Database['public']['Tables']['assets']['Row'];
export type OrderRow = Database['public']['Tables']['orders']['Row'];
export type OrderItemRow = Database['public']['Tables']['order_items']['Row'];
export type PayoutRequestRow = Database['public']['Tables']['payout_requests']['Row'];
export type SellerLedgerRow = Database['public']['Tables']['seller_ledgers']['Row'];
export type AssetReviewRow = Database['public']['Tables']['asset_reviews']['Row'];
export type PlatformTreasuryRow = Database['public']['Tables']['platform_treasury']['Row'];
export type PlatformSettingsRow = Database['public']['Tables']['platform_settings']['Row'];
export type AssetRatingSummaryRow = Database['public']['Views']['asset_rating_summary']['Row'];
