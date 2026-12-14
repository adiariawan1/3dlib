import { useEffect, useState, type FormEvent } from 'react';
import { logoutUser } from '../../lib/auth/auth.service';
import {
  createSellerAsset,
  deleteSellerAsset,
  fetchSellerAssets,
} from '../../lib/api/assets.api';
import {
  createOrder,
  downloadPurchasedAsset,
  fetchBuyerOrders,
  getSellerBalanceSummary,
  requestSellerPayout,
  type SellerBalanceSummary,
} from '../../lib/api/orders.api';
import {
  fetchAllPayoutRequests,
  fetchPendingAssets,
  processPayoutRequest,
  reviewAsset,
} from '../../lib/api/admin.api';
import type {
  AssetRow,
  CategoryRow,
  ProfileRow,
  RenderEngineType,
} from '../../types/database.types';
import type { MarketplaceAssetItem, WorkspaceTab } from './types';

interface WorkspaceDrawerProps {
  isOpen: boolean;
  activeTab: WorkspaceTab;
  onChangeTab: (tab: WorkspaceTab) => void;
  onClose: () => void;
  profile: ProfileRow | null;
  categories: CategoryRow[];
  cart: MarketplaceAssetItem[];
  onRemoveFromCart: (assetId: string) => void;
  onClearCart: () => void;
  onOpenAuth: () => void;
  onRefreshCatalog: () => Promise<void>;
  onLoggedOut: () => void;
}

export function WorkspaceDrawer({
  isOpen,
  activeTab,
  onChangeTab,
  onClose,
  profile,
  categories,
  cart,
  onRemoveFromCart,
  onClearCart,
  onOpenAuth,
  onRefreshCatalog,
  onLoggedOut,
}: WorkspaceDrawerProps) {
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [buyerOrders, setBuyerOrders] = useState<Awaited<ReturnType<typeof fetchBuyerOrders>>>([]);
  const [sellerAssets, setSellerAssets] = useState<AssetRow[]>([]);
  const [balance, setBalance] = useState<SellerBalanceSummary | null>(null);
  const [title, setTitle] = useState('');
  const [price, setPrice] = useState('75000');
  const [categoryId, setCategoryId] = useState<string>('');
  const [blenderVersion, setBlenderVersion] = useState('Blender 4.2');
  const [renderEngine, setRenderEngine] = useState<RenderEngineType>('Cycles');
  const [description, setDescription] = useState('');
  const [thumbnailFile, setThumbnailFile] = useState<File | null>(null);
  const [blendFile, setBlendFile] = useState<File | null>(null);
  const [bankName, setBankName] = useState('BCA');
  const [accountNumber, setAccountNumber] = useState('');
  const [accountHolder, setAccountHolder] = useState('');

  const [pendingAssets, setPendingAssets] = useState<Awaited<ReturnType<typeof fetchPendingAssets>>>([]);
  const [payoutList, setPayoutList] = useState<Awaited<ReturnType<typeof fetchAllPayoutRequests>>>([]);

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
            setStatusMessage(
              err instanceof Error ? err.message : 'Gagal memuat riwayat pesanan'
            );
          }
        });
    } else if (
      activeTab === 'seller' &&
      (profile.role === 'seller' || profile.role === 'admin')
    ) {
      Promise.all([
        fetchSellerAssets(profile.id),
        getSellerBalanceSummary(profile.id),
      ])
        .then(([assetsData, balanceData]) => {
          if (!cancelled) {
            setSellerAssets(assetsData);
            setBalance(balanceData);
          }
        })
        .catch((err: unknown) => {
          if (!cancelled) {
            setStatusMessage(
              err instanceof Error ? err.message : 'Gagal memuat data studio'
            );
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
            setStatusMessage(
              err instanceof Error ? err.message : 'Gagal memuat data moderasi'
            );
          }
        });
    }

    return () => {
      cancelled = true;
    };
  }, [isOpen, activeTab, profile]);

  if (!isOpen) return null;

  const totalCart = cart.reduce((sum, item) => sum + Number(item.price), 0);

  const handleCheckout = async () => {
    if (!profile) {
      onClose();
      onOpenAuth();
      return;
    }
    setBusy(true);
    setStatusMessage(null);
    try {
      const order = await createOrder(
        profile.id,
        cart.map((item) => ({
          assetId: item.id,
          sellerId: item.seller_id ?? item.profiles?.id ?? profile.id,
          price: Number(item.price),
        })),
        'QRIS / Transfer Bank'
      );
      onClearCart();
      setStatusMessage(`Pesanan ${order.order_code} berhasil dibuat! Silakan lunasi untuk mengunduh.`);
      onChangeTab('downloads');
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Gagal membuat pesanan');
    } finally {
      setBusy(false);
    }
  };

  const handleUploadAsset = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!profile || !thumbnailFile || !blendFile) return;

    setBusy(true);
    setStatusMessage(null);
    try {
      await createSellerAsset({
        sellerId: profile.id,
        categoryId: categoryId ? Number(categoryId) : null,
        title,
        description,
        price: Number(price),
        blenderVersion,
        renderEngine,
        thumbnailFile,
        blendFile,
      });
      setTitle('');
      setDescription('');
      setThumbnailFile(null);
      setBlendFile(null);
      const updated = await fetchSellerAssets(profile.id);
      setSellerAssets(updated);
      setStatusMessage('Aset 3D berhasil diunggah dan menunggu tinjauan admin.');
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Gagal mengunggah aset');
    } finally {
      setBusy(false);
    }
  };

  const handleRequestPayout = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!profile || !balance || balance.availableBalance <= 0) return;

    setBusy(true);
    try {
      await requestSellerPayout({
        sellerId: profile.id,
        amount: balance.availableBalance,
        bankName,
        accountNumber,
        accountHolder,
      });
      const updatedBalance = await getSellerBalanceSummary(profile.id);
      setBalance(updatedBalance);
      setStatusMessage('Pengajuan pencairan dana berhasil dikirim.');
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Gagal mengajukan pencairan');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm">
      <div className="flex h-full w-full max-w-xl flex-col border-l border-white/15 bg-[#181e16] p-6 text-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 pb-4">
          <div>
            <h3 className="text-lg font-bold">Workspace 3DLib.</h3>
            {profile && (
              <p className="text-xs text-lime-300">
                {profile.store_name || profile.username} ({profile.role})
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            {profile && (
              <button
                type="button"
                onClick={async () => {
                  await logoutUser();
                  onLoggedOut();
                  onClose();
                }}
                className="rounded-lg border border-red-400/30 px-3 py-1.5 text-xs text-red-300 hover:bg-red-500/15"
              >
                Keluar
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-white/20 px-3 py-1.5 text-xs text-neutral-300 hover:bg-white/10"
            >
              Tutup
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onChangeTab('cart')}
            className={`rounded-xl px-3.5 py-1.5 text-xs font-medium ${
              activeTab === 'cart' ? 'bg-lime-400 text-neutral-950' : 'bg-white/5 text-neutral-300'
            }`}
          >
            Keranjang ({cart.length})
          </button>
          {profile && (
            <button
              type="button"
              onClick={() => onChangeTab('downloads')}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-medium ${
                activeTab === 'downloads'
                  ? 'bg-lime-400 text-neutral-950'
                  : 'bg-white/5 text-neutral-300'
              }`}
            >
              Pustaka Unduhan
            </button>
          )}
          {profile && (profile.role === 'seller' || profile.role === 'admin') && (
            <button
              type="button"
              onClick={() => onChangeTab('seller')}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-medium ${
                activeTab === 'seller' ? 'bg-lime-400 text-neutral-950' : 'bg-white/5 text-neutral-300'
              }`}
            >
              Studio Kreator
            </button>
          )}
          {profile?.role === 'admin' && (
            <button
              type="button"
              onClick={() => onChangeTab('admin')}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-medium ${
                activeTab === 'admin' ? 'bg-lime-400 text-neutral-950' : 'bg-white/5 text-neutral-300'
              }`}
            >
              Moderasi Admin
            </button>
          )}
        </div>

        {statusMessage && (
          <div className="mt-4 rounded-xl border border-lime-400/30 bg-lime-400/10 p-3 text-xs text-lime-200">
            {statusMessage}
          </div>
        )}

        <div className="mt-5 flex-1 space-y-6 overflow-y-auto pr-1">
          {activeTab === 'cart' && (
            <div>
              {cart.length === 0 ? (
                <p className="py-12 text-center text-sm text-neutral-400">
                  Keranjang aset 3D Anda masih kosong.
                </p>
              ) : (
                <>
                  <div className="space-y-3">
                    {cart.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/5 p-3"
                      >
                        <div className="flex items-center gap-3">
                          <img
                            src={item.thumbnail_url}
                            alt={item.title}
                            className="h-14 w-14 rounded-xl object-cover"
                          />
                          <div>
                            <p className="text-sm font-semibold">{item.title}</p>
                            <p className="text-xs text-lime-300">
                              Rp {Number(item.price).toLocaleString('id-ID')}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onRemoveFromCart(item.id)}
                          className="text-xs text-red-300 hover:underline"
                        >
                          Hapus
                        </button>
                      </div>
                    ))}
                  </div>

                  <div className="mt-6 rounded-2xl border border-white/15 bg-black/30 p-4">
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-neutral-300">Total Pembayaran</span>
                      <span className="text-lg font-bold text-white">
                        Rp {totalCart.toLocaleString('id-ID')}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleCheckout}
                      className="mt-4 w-full rounded-xl bg-lime-400 py-3 text-sm font-bold text-neutral-950 transition hover:bg-lime-300"
                    >
                      {busy ? 'Membuat Pesanan...' : 'Buat Pesanan Sekarang'}
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          {activeTab === 'downloads' && (
            <div className="space-y-4">
              {buyerOrders.length === 0 ? (
                <p className="py-10 text-center text-sm text-neutral-400">
                  Belum ada riwayat pembelian aset.
                </p>
              ) : (
                buyerOrders.map((order) => (
                  <div
                    key={order.id}
                    className="rounded-2xl border border-white/10 bg-white/5 p-4"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono text-neutral-300">{order.order_code}</span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-semibold ${
                          order.status === 'paid'
                            ? 'bg-lime-400/20 text-lime-300'
                            : 'bg-amber-400/20 text-amber-300'
                        }`}
                      >
                        {order.status.toUpperCase()}
                      </span>
                    </div>

                    <div className="mt-3 space-y-2">
                      {order.order_items.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between rounded-xl bg-black/25 p-2.5 text-xs"
                        >
                          <span>{item.assets?.title ?? 'Model 3D'}</span>
                          {order.status === 'paid' && item.assets ? (
                            <button
                              type="button"
                              onClick={async () => {
                                const url = await downloadPurchasedAsset(
                                  item.id,
                                  item.assets!.file_path
                                );
                                window.open(url, '_blank', 'noopener,noreferrer');
                              }}
                              className="rounded-lg bg-lime-400 px-3 py-1 font-bold text-neutral-950"
                            >
                              Unduh .blend
                            </button>
                          ) : (
                            <span className="text-neutral-500">Menunggu Pelunasan</span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === 'seller' && profile && (
            <div className="space-y-6">
              {balance && (
                <div className="rounded-2xl border border-lime-400/30 bg-lime-400/10 p-4">
                  <p className="text-xs text-lime-200">Saldo Bersih Tersedia</p>
                  <p className="mt-1 text-2xl font-bold text-white">
                    Rp {balance.availableBalance.toLocaleString('id-ID')}
                  </p>
                  {balance.availableBalance > 0 && (
                    <form onSubmit={handleRequestPayout} className="mt-3 grid grid-cols-3 gap-2">
                      <input
                        type="text"
                        required
                        value={bankName}
                        onChange={(e) => setBankName(e.target.value)}
                        placeholder="Bank"
                        className="rounded-lg border border-white/20 bg-black/30 px-2.5 py-1.5 text-xs"
                      />
                      <input
                        type="text"
                        required
                        value={accountNumber}
                        onChange={(e) => setAccountNumber(e.target.value)}
                        placeholder="No. Rekening"
                        className="rounded-lg border border-white/20 bg-black/30 px-2.5 py-1.5 text-xs"
                      />
                      <input
                        type="text"
                        required
                        value={accountHolder}
                        onChange={(e) => setAccountHolder(e.target.value)}
                        placeholder="Atas Nama"
                        className="rounded-lg border border-white/20 bg-black/30 px-2.5 py-1.5 text-xs"
                      />
                      <button
                        type="submit"
                        disabled={busy}
                        className="col-span-3 mt-1 rounded-lg bg-lime-400 py-2 text-xs font-bold text-neutral-950"
                      >
                        Tarik Semua Saldo
                      </button>
                    </form>
                  )}
                </div>
              )}

              <form
                onSubmit={handleUploadAsset}
                className="space-y-3 rounded-2xl border border-white/10 bg-white/5 p-4"
              >
                <h4 className="text-sm font-bold text-white">Unggah Aset Blender Baru</h4>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Judul Model 3D (contoh: Sci-Fi Drone Rig)"
                  className="w-full rounded-xl border border-white/15 bg-black/30 px-3 py-2 text-xs"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    required
                    min={0}
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    placeholder="Harga (IDR)"
                    className="rounded-xl border border-white/15 bg-black/30 px-3 py-2 text-xs"
                  />
                  <select
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="rounded-xl border border-white/15 bg-[#181e16] px-3 py-2 text-xs"
                  >
                    <option value="">Pilih Kategori</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    required
                    value={blenderVersion}
                    onChange={(e) => setBlenderVersion(e.target.value)}
                    placeholder="Blender 4.2"
                    className="rounded-xl border border-white/15 bg-black/30 px-3 py-2 text-xs"
                  />
                  <select
                    value={renderEngine}
                    onChange={(e) => setRenderEngine(e.target.value as RenderEngineType)}
                    className="rounded-xl border border-white/15 bg-[#181e16] px-3 py-2 text-xs"
                  >
                    <option value="Both">Cycles & Eevee</option>
                    <option value="Cycles">Cycles</option>
                    <option value="Eevee">Eevee</option>
                  </select>
                </div>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Deskripsi topologi, tekstur PBR, dan kelengkapan rig..."
                  className="w-full rounded-xl border border-white/15 bg-black/30 px-3 py-2 text-xs"
                />
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <label className="cursor-pointer rounded-xl border border-dashed border-white/25 p-2.5 text-center">
                    <span className="block truncate text-neutral-400">
                      {thumbnailFile ? thumbnailFile.name : 'Pilih Thumbnail (.png/.jpg)'}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      required
                      onChange={(e) => setThumbnailFile(e.target.files?.[0] ?? null)}
                      className="hidden"
                    />
                  </label>
                  <label className="cursor-pointer rounded-xl border border-dashed border-white/25 p-2.5 text-center">
                    <span className="block truncate text-neutral-400">
                      {blendFile ? blendFile.name : 'Pilih Berkas (.blend/.zip)'}
                    </span>
                    <input
                      type="file"
                      required
                      onChange={(e) => setBlendFile(e.target.files?.[0] ?? null)}
                      className="hidden"
                    />
                  </label>
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-xl bg-lime-400 py-2.5 text-xs font-bold text-neutral-950"
                >
                  {busy ? 'Mengunggah...' : 'Publikasikan Aset'}
                </button>
              </form>

              <div className="space-y-2">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-neutral-400">
                  Aset Saya ({sellerAssets.length})
                </h4>
                {sellerAssets.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 p-3 text-xs"
                  >
                    <div>
                      <p className="font-medium text-white">{item.title}</p>
                      <span className="text-[11px] text-neutral-400">{item.status}</span>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteSellerAsset(item.id, profile.id, item.file_path);
                        setSellerAssets((prev) => prev.filter((a) => a.id !== item.id));
                        await onRefreshCatalog();
                      }}
                      className="text-xs text-red-300 hover:underline"
                    >
                      Hapus
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'admin' && profile?.role === 'admin' && (
            <div className="space-y-6">
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-neutral-400">
                  Menunggu Moderasi ({pendingAssets.length})
                </h4>
                <div className="mt-2 space-y-2">
                  {pendingAssets.map((asset) => (
                    <div
                      key={asset.id}
                      className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 p-3 text-xs"
                    >
                      <div>
                        <p className="font-semibold">{asset.title}</p>
                        <p className="text-neutral-400">
                          Rp {Number(asset.price).toLocaleString('id-ID')}
                        </p>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            await reviewAsset({
                              assetId: asset.id,
                              adminId: profile.id,
                              decision: 'approved',
                            });
                            setPendingAssets((prev) => prev.filter((a) => a.id !== asset.id));
                            await onRefreshCatalog();
                          }}
                          className="rounded-lg bg-lime-400 px-3 py-1 font-bold text-neutral-950"
                        >
                          Setujui
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await reviewAsset({
                              assetId: asset.id,
                              adminId: profile.id,
                              decision: 'rejected',
                              rejectionReason: 'Perlu perbaikan topologi atau pratinjau.',
                            });
                            setPendingAssets((prev) => prev.filter((a) => a.id !== asset.id));
                          }}
                          className="rounded-lg border border-red-400/40 px-3 py-1 text-red-300"
                        >
                          Tolak
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-neutral-400">
                  Pengajuan Pencairan Dana ({payoutList.length})
                </h4>
                <div className="mt-2 space-y-2">
                  {payoutList.map((payout) => (
                    <div
                      key={payout.id}
                      className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 p-3 text-xs"
                    >
                      <div>
                        <p className="font-semibold">
                          Rp {Number(payout.amount).toLocaleString('id-ID')} • {payout.bank_name}
                        </p>
                        <p className="text-neutral-400">
                          {payout.account_number} ({payout.account_holder})
                        </p>
                      </div>
                      {payout.status === 'pending' ? (
                        <button
                          type="button"
                          onClick={async () => {
                            await processPayoutRequest({
                              payoutId: payout.id,
                              adminId: profile.id,
                              status: 'paid',
                              adminNote: 'Transfer selesai diproses.',
                            });
                            const refreshed = await fetchAllPayoutRequests();
                            setPayoutList(refreshed);
                          }}
                          className="rounded-lg bg-lime-400 px-3 py-1 font-bold text-neutral-950"
                        >
                          Tandai Lunas
                        </button>
                      ) : (
                        <span className="text-lime-300">{payout.status}</span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}