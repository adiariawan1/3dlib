import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  createOrder,
  downloadPurchasedAsset,
  fetchBuyerOrders,
  getSellerBalanceSummary,
  type SellerBalanceSummary,
} from '../../lib/api/orders.api';
import {
  fetchAllPayoutRequests,
  fetchPendingAssets,
  processPayoutRequest,
  reviewAsset,
} from '../../lib/api/admin.api';
import { formatRupiah, getErrorMessage } from '../../lib/format';
import type { PaymentStatus, ProfileRow, UserRole } from '../../types/database.types';
import type {
  MarketplaceAssetItem,
  SimulatedOrderTarget,
  WorkspaceTab,
} from './types';
import {
  PAYOUT_STATUS_LABEL,
  PAYOUT_STATUS_STYLE,
  STUDIO_SECTIONS,
} from './constants';
import { PaymentSimulationModal } from './PaymentSimulationModal';

interface WorkspaceDrawerProps {
  isOpen: boolean;
  activeTab: WorkspaceTab;
  onChangeTab: (tab: WorkspaceTab) => void;
  onClose: () => void;
  profile: ProfileRow | null;
  cart: MarketplaceAssetItem[];
  onRemoveFromCart: (assetId: string) => void;
  onClearCart: () => void;
  onOpenAuth: () => void;
  onRefreshCatalog: () => void;
  onLogout: () => Promise<void>;
}

type BuyerOrders = Awaited<ReturnType<typeof fetchBuyerOrders>>;
type PendingAssets = Awaited<ReturnType<typeof fetchPendingAssets>>;
type PayoutList = Awaited<ReturnType<typeof fetchAllPayoutRequests>>;

interface StatusNotice {
  type: 'success' | 'error';
  text: string;
}

const ROLE_TAG: Record<UserRole, { label: string; dotClass: string; textClass: string }> = {
  buyer: { label: 'Pembeli', dotClass: 'bg-sky-400', textClass: 'text-sky-300' },
  seller: { label: 'Kreator', dotClass: 'bg-lime-400', textClass: 'text-lime-300' },
  admin: { label: 'Admin', dotClass: 'bg-amber-400', textClass: 'text-amber-300' },
};

const ORDER_STATUS_LABEL: Record<PaymentStatus, string> = {
  paid: 'Lunas',
  pending: 'Menunggu',
  failed: 'Gagal',
  refunded: 'Dikembalikan',
};

const ORDER_STATUS_STYLE: Record<PaymentStatus, string> = {
  paid: 'bg-sky-400/20 text-sky-200',
  pending: 'bg-amber-400/20 text-amber-300',
  failed: 'bg-red-400/20 text-red-300',
  refunded: 'bg-neutral-400/20 text-neutral-300',
};

function getTabClass(tab: WorkspaceTab, active: boolean, role: UserRole | 'guest'): string {
  const base = 'rounded-xl px-3 py-1.5 text-xs font-semibold transition';
  if (!active) {
    return `${base} bg-white/5 text-neutral-300 hover:bg-white/10 hover:text-white`;
  }
  if (tab === 'admin') return `${base} bg-amber-400 text-neutral-950`;
  if (tab === 'seller') return `${base} bg-lime-400 text-neutral-950`;
  if (tab === 'downloads') return `${base} bg-sky-400 text-neutral-950`;
  if (role === 'buyer') return `${base} bg-sky-400 text-neutral-950`;
  if (role === 'admin') return `${base} bg-amber-400 text-neutral-950`;
  return `${base} bg-lime-400 text-neutral-950`;
}

export function WorkspaceDrawer({
  isOpen,
  activeTab,
  onChangeTab,
  onClose,
  profile,
  cart,
  onRemoveFromCart,
  onClearCart,
  onOpenAuth,
  onRefreshCatalog,
  onLogout,
}: WorkspaceDrawerProps) {
  const [statusMessage, setStatusMessage] = useState<StatusNotice | null>(null);
  const [busy, setBusy] = useState(false);

  const [buyerOrders, setBuyerOrders] = useState<BuyerOrders>([]);
  const [balance, setBalance] = useState<SellerBalanceSummary | null>(null);
  const [pendingAssets, setPendingAssets] = useState<PendingAssets>([]);
  const [payoutList, setPayoutList] = useState<PayoutList>([]);
  const [rejectReasons, setRejectReasons] = useState<Record<string, string>>({});
  const [paymentTarget, setPaymentTarget] = useState<SimulatedOrderTarget | null>(null);
  const [ordersVersion, setOrdersVersion] = useState(0);

  useEffect(() => {
    if (!isOpen || !profile) return;
    let cancelled = false;

    if (activeTab === 'downloads') {
      fetchBuyerOrders(profile.id)
        .then((orders) => {
          if (!cancelled) setBuyerOrders(orders);
        })
        .catch((err: unknown) => {
          if (!cancelled) {
            setStatusMessage({
              type: 'error',
              text: getErrorMessage(err, 'Gagal memuat riwayat pesanan'),
            });
          }
        });
    } else if (
      activeTab === 'seller' &&
      (profile.role === 'seller' || profile.role === 'admin')
    ) {
      getSellerBalanceSummary(profile.id)
        .then((balanceData) => {
          if (!cancelled) setBalance(balanceData);
        })
        .catch((err: unknown) => {
          if (!cancelled) {
            setStatusMessage({
              type: 'error',
              text: getErrorMessage(err, 'Gagal memuat saldo studio'),
            });
          }
        });
    } else if (activeTab === 'admin' && profile.role === 'admin') {
      Promise.all([fetchPendingAssets(), fetchAllPayoutRequests()])
        .then(([pending, payouts]) => {
          if (!cancelled) {
            setPendingAssets(pending);
            setPayoutList(payouts);
          }
        })
        .catch((err: unknown) => {
          if (!cancelled) {
            setStatusMessage({
              type: 'error',
              text: getErrorMessage(err, 'Gagal memuat antrean moderasi'),
            });
          }
        });
    }

    return () => {
      cancelled = true;
    };
  }, [isOpen, activeTab, profile, ordersVersion]);

  if (!isOpen) return null;

  const currentRole: UserRole | 'guest' = profile?.role ?? 'guest';
  const roleTag = profile ? ROLE_TAG[profile.role] : null;
  const totalCart = cart.reduce((sum, item) => sum + Number(item.price), 0);
  const ownCartAssets = profile
    ? cart.filter(
        (item) => item.seller_id === profile.id || item.profiles?.id === profile.id
      )
    : [];

  const runAction = async (action: () => Promise<void>, fallbackError: string) => {
    setBusy(true);
    setStatusMessage(null);
    try {
      await action();
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: getErrorMessage(err, fallbackError),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleCheckout = () => {
    if (!profile) {
      onClose();
      onOpenAuth();
      return;
    }
    if (ownCartAssets.length > 0) {
      setStatusMessage({
        type: 'error',
        text: 'Hapus aset milik studio Anda sebelum checkout.',
      });
      return;
    }
    void runAction(async () => {
      const itemCount = cart.length;
      const order = await createOrder(
        profile.id,
        cart.map((item) => ({
          assetId: item.id,
          sellerId: item.seller_id ?? item.profiles?.id ?? profile.id,
          price: Number(item.price),
        })),
        'QRIS Instan (Simulasi)'
      );
      onClearCart();
      onChangeTab('downloads');
      setOrdersVersion((v) => v + 1);
      setPaymentTarget({
        id: order.id,
        orderCode: order.order_code,
        totalAmount: Number(order.total_amount),
        itemCount,
      });
      setStatusMessage({
        type: 'success',
        text: `Pesanan ${order.order_code} dibuat.`,
      });
    }, 'Gagal membuat pesanan');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Workspace"
    >
      <div className="flex h-full w-full max-w-xl flex-col border-l border-white/10 bg-[#101612] p-4 text-white shadow-[0_32px_72px_-16px_rgba(0,0,0,0.95)] sm:p-6">
        <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-4">
          <div className="min-w-0">
            <h3 className="text-base font-bold sm:text-lg">Workspace</h3>
            {profile && roleTag && (
              <div className="mt-0.5 flex items-center gap-2 text-xs">
                <span className="truncate text-neutral-300">@{profile.username}</span>
                <span className="text-neutral-600">•</span>
                <span className={`inline-flex items-center gap-1.5 font-medium ${roleTag.textClass}`}>
                  <span className={`h-1.5 w-1.5 rounded-full ${roleTag.dotClass}`} />
                  {roleTag.label}
                </span>
              </div>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {profile ? (
              <button
                type="button"
                onClick={() => void onLogout()}
                className="rounded-lg border border-red-400/25 px-2.5 py-1.5 text-xs text-red-300 transition hover:bg-red-500/15"
              >
                Keluar
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAuth();
                }}
                className="rounded-lg bg-lime-400 px-3 py-1.5 text-xs font-bold text-neutral-950 transition hover:bg-lime-300"
              >
                Masuk
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup workspace"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 text-sm text-neutral-300 transition hover:bg-white/10 hover:text-white"
            >
              ×
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onChangeTab('cart')}
            className={getTabClass('cart', activeTab === 'cart', currentRole)}
          >
            Keranjang ({cart.length})
          </button>
          {profile && (
            <button
              type="button"
              onClick={() => onChangeTab('downloads')}
              className={getTabClass('downloads', activeTab === 'downloads', currentRole)}
            >
              Unduhan
            </button>
          )}
          {profile && (profile.role === 'seller' || profile.role === 'admin') && (
            <button
              type="button"
              onClick={() => onChangeTab('seller')}
              className={getTabClass('seller', activeTab === 'seller', currentRole)}
            >
              Studio
            </button>
          )}
          {profile?.role === 'admin' && (
            <button
              type="button"
              onClick={() => onChangeTab('admin')}
              className={getTabClass('admin', activeTab === 'admin', currentRole)}
            >
              Moderasi
            </button>
          )}
        </div>

        {statusMessage && (
          <div
            className={`mt-4 flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-xs ${
              statusMessage.type === 'success'
                ? 'border-lime-400/30 bg-lime-400/10 text-lime-200'
                : 'border-red-400/35 bg-red-500/10 text-red-200'
            }`}
          >
            <span className="min-w-0">{statusMessage.text}</span>
            <button
              type="button"
              onClick={() => setStatusMessage(null)}
              aria-label="Tutup pesan"
              className="shrink-0 px-1 text-neutral-300 hover:text-white"
            >
              ×
            </button>
          </div>
        )}

        <div className="mt-4 flex-1 space-y-5 overflow-y-auto pr-1">
          {activeTab === 'cart' && (
            <div>
              {cart.length === 0 ? (
                <div className="py-12 text-center">
                  <p className="text-sm text-neutral-400">Keranjang masih kosong.</p>
                  <Link
                    to="/#top-selling"
                    onClick={onClose}
                    className="mt-4 inline-block rounded-xl border border-white/15 px-4 py-2 text-xs text-neutral-200 transition hover:border-lime-400/40 hover:text-white"
                  >
                    Jelajahi Katalog
                  </Link>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="space-y-2.5">
                    {cart.map((item) => {
                      const isOwnAsset =
                        profile !== null &&
                        (item.seller_id === profile.id || item.profiles?.id === profile.id);
                      return (
                        <div
                          key={item.id}
                          className={`flex items-center justify-between gap-3 rounded-2xl border p-3 ${
                            isOwnAsset
                              ? 'border-amber-400/35 bg-amber-400/[0.06]'
                              : 'border-white/10 bg-white/[0.04]'
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <img
                              src={item.thumbnail_url}
                              alt={item.title}
                              className="h-13 w-13 shrink-0 rounded-xl object-cover"
                            />
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-white">
                                {item.title}
                              </p>
                              <p className="text-xs text-lime-300">{formatRupiah(item.price)}</p>
                              {isOwnAsset && (
                                <p className="text-[11px] text-amber-300">Aset studio Anda</p>
                              )}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => onRemoveFromCart(item.id)}
                            className="shrink-0 text-xs text-neutral-400 transition hover:text-red-300"
                          >
                            Hapus
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  <div className="rounded-2xl border border-white/10 bg-black/30 p-4">
                    <div className="flex items-center justify-between gap-3 text-sm">
                      <span className="text-neutral-400">Total</span>
                      <span className="text-lg font-bold text-white">{formatRupiah(totalCart)}</span>
                    </div>
                    <button
                      type="button"
                      disabled={busy || ownCartAssets.length > 0}
                      onClick={handleCheckout}
                      className={`mt-4 w-full rounded-xl py-3 text-xs font-bold text-neutral-950 transition disabled:opacity-50 ${
                        profile?.role === 'buyer'
                          ? 'bg-sky-400 hover:bg-sky-300'
                          : 'bg-lime-400 hover:bg-lime-300'
                      }`}
                    >
                      {!profile
                        ? 'Masuk untuk Checkout'
                        : busy
                          ? 'Membuat Pesanan...'
                          : 'Checkout Sekarang'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'downloads' && (
            <div className="space-y-4">
              <Link
                to="/library"
                onClick={onClose}
                className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 text-xs font-semibold text-white transition hover:border-sky-400/40"
              >
                <span>Buka Pustaka Saya</span>
                <span aria-hidden className="text-sky-300">
                  &rsaquo;
                </span>
              </Link>

              {buyerOrders.length === 0 ? (
                <p className="py-10 text-center text-sm text-neutral-400">
                  Belum ada riwayat pesanan.
                </p>
              ) : (
                buyerOrders.map((order) => (
                  <div key={order.id} className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="truncate font-mono text-neutral-300">{order.order_code}</span>
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${ORDER_STATUS_STYLE[order.status]}`}
                      >
                        {ORDER_STATUS_LABEL[order.status]}
                      </span>
                    </div>

                    {order.status === 'pending' && (
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-black/30 px-3 py-2 text-xs">
                        <span className="text-neutral-300">{formatRupiah(order.total_amount)}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setPaymentTarget({
                              id: order.id,
                              orderCode: order.order_code,
                              totalAmount: Number(order.total_amount),
                              itemCount: order.order_items.length,
                            })
                          }
                          className="rounded-lg bg-sky-400 px-3 py-1 font-bold text-neutral-950 transition hover:bg-sky-300"
                        >
                          Bayar
                        </button>
                      </div>
                    )}

                    <div className="mt-3 space-y-2">
                      {order.order_items.map((item) => {
                        const asset = item.assets;
                        return (
                          <div
                            key={item.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-black/30 p-2.5 text-xs"
                          >
                            <span className="min-w-0 flex-1 truncate text-neutral-100">
                              {asset?.title ?? 'Model 3D'}
                            </span>
                            {order.status === 'paid' && asset ? (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void runAction(async () => {
                                    const url = await downloadPurchasedAsset(
                                      item.id,
                                      asset.file_path
                                    );
                                    window.open(url, '_blank', 'noopener,noreferrer');
                                    setStatusMessage({
                                      type: 'success',
                                      text: `Tautan unduhan "${asset.title}" siap.`,
                                    });
                                  }, 'Gagal membuat tautan unduhan')
                                }
                                className="shrink-0 rounded-lg bg-sky-400 px-3 py-1 font-bold text-neutral-950 hover:bg-sky-300 disabled:opacity-60"
                              >
                                Unduh .blend
                              </button>
                            ) : (
                              <span className="shrink-0 text-neutral-500">Menunggu</span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === 'seller' && profile && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-lime-400/25 bg-lime-400/[0.08] p-4">
                <p className="text-xs text-lime-200">Saldo Tersedia</p>
                <p className="mt-1 text-2xl font-bold text-white">
                  {balance ? formatRupiah(balance.availableBalance) : '—'}
                </p>
                {balance && balance.pendingPayoutAmount > 0 && (
                  <p className="mt-1 text-[11px] text-neutral-300">
                    {formatRupiah(balance.pendingPayoutAmount)} dalam pencairan
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 gap-2">
                {STUDIO_SECTIONS.map((section) => (
                  <Link
                    key={section.id}
                    to={section.id === 'overview' ? '/studio' : `/studio/${section.id}`}
                    onClick={onClose}
                    className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-3 text-xs transition hover:border-lime-400/40"
                  >
                    <span className="font-semibold text-white">{section.label}</span>
                    <span aria-hidden className="text-lime-300">
                      &rsaquo;
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'admin' && profile?.role === 'admin' && (
            <div className="space-y-5">
              <Link
                to="/admin"
                onClick={onClose}
                className="flex w-full items-center justify-between rounded-2xl bg-amber-400 px-4 py-3 text-xs font-bold text-neutral-950 transition hover:bg-amber-300"
              >
                <span>Buka Dasbor Moderasi</span>
                <span aria-hidden>&rarr;</span>
              </Link>

              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-neutral-400">
                  Antrean Aset ({pendingAssets.length})
                </h4>
                <div className="mt-2.5 space-y-2.5">
                  {pendingAssets.length === 0 && (
                    <p className="py-4 text-center text-xs text-neutral-500">
                      Tidak ada aset menunggu moderasi.
                    </p>
                  )}
                  {pendingAssets.map((asset) => {
                    const categoryName = asset.categories?.name ?? 'Katalog';
                    return (
                      <div
                        key={asset.id}
                        className="rounded-xl border border-white/10 bg-white/[0.04] p-3 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2.5">
                          <div className="flex min-w-0 flex-1 items-center gap-3">
                            <img
                              src={asset.thumbnail_url}
                              alt={asset.title}
                              className="h-10 w-10 shrink-0 rounded-lg object-cover"
                            />
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-white">{asset.title}</p>
                              <p className="truncate text-[11px] text-neutral-400">
                                {categoryName} • {formatRupiah(asset.price)}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void runAction(async () => {
                                await reviewAsset({
                                  assetId: asset.id,
                                  adminId: profile.id,
                                  decision: 'published',
                                });
                                setPendingAssets((prev) => prev.filter((a) => a.id !== asset.id));
                                onRefreshCatalog();
                                setStatusMessage({
                                  type: 'success',
                                  text: `"${asset.title}" dipublikasikan ke ${categoryName}.`,
                                });
                              }, 'Gagal memublikasikan aset')
                            }
                            className="shrink-0 rounded-lg bg-lime-400 px-3 py-1.5 font-bold text-neutral-950 transition hover:bg-lime-300 disabled:opacity-60"
                          >
                            Publikasikan
                          </button>
                        </div>
                        <div className="mt-2.5 flex gap-2">
                          <input
                            type="text"
                            value={rejectReasons[asset.id] ?? ''}
                            onChange={(e) =>
                              setRejectReasons((prev) => ({ ...prev, [asset.id]: e.target.value }))
                            }
                            placeholder="Alasan penolakan..."
                            className="min-w-0 flex-1 rounded-lg border border-white/12 bg-black/35 px-2.5 py-1.5 text-xs text-white placeholder-neutral-500 outline-none focus:border-amber-400"
                          />
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              const reason = (rejectReasons[asset.id] ?? '').trim();
                              if (!reason) {
                                setStatusMessage({
                                  type: 'error',
                                  text: `Isi alasan penolakan untuk "${asset.title}".`,
                                });
                                return;
                              }
                              void runAction(async () => {
                                await reviewAsset({
                                  assetId: asset.id,
                                  adminId: profile.id,
                                  decision: 'rejected',
                                  rejectionReason: reason,
                                });
                                setPendingAssets((prev) => prev.filter((a) => a.id !== asset.id));
                                setStatusMessage({
                                  type: 'success',
                                  text: `"${asset.title}" ditolak.`,
                                });
                              }, 'Gagal menolak aset');
                            }}
                            className="shrink-0 rounded-lg border border-red-400/35 px-3 py-1.5 text-red-300 transition hover:bg-red-500/15 disabled:opacity-60"
                          >
                            Tolak
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-neutral-400">
                  Pencairan Dana ({payoutList.length})
                </h4>
                <div className="mt-2.5 space-y-2.5">
                  {payoutList.length === 0 && (
                    <p className="py-4 text-center text-xs text-neutral-500">
                      Belum ada pengajuan pencairan.
                    </p>
                  )}
                  {payoutList.map((payout) => (
                    <div
                      key={payout.id}
                      className="rounded-xl border border-white/10 bg-white/[0.04] p-3 text-xs"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-semibold text-white">
                            {formatRupiah(payout.amount)} • {payout.bank_name}
                          </p>
                          <p className="truncate text-[11px] text-neutral-400">
                            {payout.account_number} ({payout.account_holder})
                          </p>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${PAYOUT_STATUS_STYLE[payout.status]}`}
                        >
                          {PAYOUT_STATUS_LABEL[payout.status]}
                        </span>
                      </div>

                      {(payout.status === 'pending' || payout.status === 'approved') && (
                        <div className="mt-2.5 flex flex-wrap gap-2">
                          {payout.status === 'pending' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void runAction(async () => {
                                  await processPayoutRequest({
                                    payoutId: payout.id,
                                    adminId: profile.id,
                                    status: 'approved',
                                    adminNote: 'Disetujui untuk transfer.',
                                  });
                                  setPayoutList(await fetchAllPayoutRequests());
                                  setStatusMessage({
                                    type: 'success',
                                    text: `Pencairan ${formatRupiah(payout.amount)} disetujui.`,
                                  });
                                }, 'Gagal menyetujui pencairan')
                              }
                              className="rounded-lg border border-sky-400/35 bg-sky-400/10 px-2.5 py-1 font-semibold text-sky-200 hover:bg-sky-400/20 disabled:opacity-60"
                            >
                              Setujui
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void runAction(async () => {
                                await processPayoutRequest({
                                  payoutId: payout.id,
                                  adminId: profile.id,
                                  status: 'transferred',
                                  adminNote: 'Transfer selesai diproses.',
                                });
                                setPayoutList(await fetchAllPayoutRequests());
                                setStatusMessage({
                                  type: 'success',
                                  text: `Pencairan ${formatRupiah(payout.amount)} ditandai ditransfer.`,
                                });
                              }, 'Gagal memproses pencairan')
                            }
                            className="rounded-lg bg-lime-400 px-3 py-1 font-bold text-neutral-950 hover:bg-lime-300 disabled:opacity-60"
                          >
                            Tandai Ditransfer
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void runAction(async () => {
                                await processPayoutRequest({
                                  payoutId: payout.id,
                                  adminId: profile.id,
                                  status: 'rejected',
                                  adminNote: 'Pengajuan pencairan ditolak.',
                                });
                                setPayoutList(await fetchAllPayoutRequests());
                                setStatusMessage({
                                  type: 'success',
                                  text: `Pencairan ${formatRupiah(payout.amount)} ditolak.`,
                                });
                              }, 'Gagal menolak pencairan')
                            }
                            className="rounded-lg border border-red-400/35 px-2.5 py-1 text-red-300 hover:bg-red-500/15 disabled:opacity-60"
                          >
                            Tolak
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      <PaymentSimulationModal
        order={paymentTarget}
        onClose={() => setPaymentTarget(null)}
        onPaid={(paidOrder) => {
          setOrdersVersion((v) => v + 1);
          setStatusMessage({
            type: 'success',
            text: `Pembayaran ${paidOrder.order_code} lunas. Berkas .blend siap diunduh.`,
          });
        }}
      />
    </div>
  );
}
