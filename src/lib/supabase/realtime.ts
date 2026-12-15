import type { RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import { supabase } from './client';

export type RealtimeTable =
  | 'assets'
  | 'categories'
  | 'orders'
  | 'order_items'
  | 'payout_requests'
  | 'seller_ledgers'
  | 'asset_reviews'
  | 'platform_treasury'
  | 'platform_settings'
  | 'profiles';

export interface RealtimeChangePayload {
  table: RealtimeTable;
  eventType: 'INSERT' | 'UPDATE' | 'DELETE';
}

const DEFAULT_DEBOUNCE_MS = 250;
let channelCounter = 0;

function isSupportedEventType(
  value: string
): value is RealtimeChangePayload['eventType'] {
  return value === 'INSERT' || value === 'UPDATE' || value === 'DELETE';
}

export function subscribeToTables(
  channelName: string,
  tables: RealtimeTable[],
  onChange: (payload: RealtimeChangePayload) => void,
  onStatus?: (connected: boolean) => void
): () => void {
  const uniqueTables = Array.from(new Set(tables));
  if (uniqueTables.length === 0) {
    return () => {};
  }

  let disposed = false;
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  const pendingByTable = new Map<RealtimeTable, RealtimeChangePayload>();

  const flushPending = () => {
    debounceTimer = null;
    if (disposed || pendingByTable.size === 0) return;

    const payloads = Array.from(pendingByTable.values());
    pendingByTable.clear();

    for (const payload of payloads) {
      if (disposed) break;
      onChange(payload);
    }
  };

  const scheduleChange = (
    table: RealtimeTable,
    rawPayload: RealtimePostgresChangesPayload<Record<string, unknown>>
  ) => {
    if (disposed) return;
    if (!isSupportedEventType(rawPayload.eventType)) return;

    pendingByTable.set(table, {
      table,
      eventType: rawPayload.eventType,
    });

    if (debounceTimer !== null) {
      clearTimeout(debounceTimer);
    }
    debounceTimer = setTimeout(flushPending, DEFAULT_DEBOUNCE_MS);
  };

  channelCounter += 1;
  const scopedChannelName = `${channelName}-${channelCounter}`;
  let channel = supabase.channel(scopedChannelName);

  for (const table of uniqueTables) {
    channel = channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table },
      (payload) => scheduleChange(table, payload)
    );
  }

  channel.subscribe((status) => {
    if (disposed) return;

    if (status === 'SUBSCRIBED') {
      onStatus?.(true);
    } else if (
      status === 'CHANNEL_ERROR' ||
      status === 'TIMED_OUT' ||
      status === 'CLOSED'
    ) {
      onStatus?.(false);
    }
  });

  return () => {
    disposed = true;
    if (debounceTimer !== null) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    pendingByTable.clear();
    void supabase.removeChannel(channel);
  };
}
