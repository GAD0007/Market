import { ChangeEvent, FormEvent, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Cloud,
  Eye,
  EyeOff,
  ImagePlus,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import grainsImg from '../assets/images/cat_grains_staples_1794668232030.jpg';
import produceImg from '../assets/images/cat_fresh_produce_1794668232819.jpg';
import meatImg from '../assets/images/cat_proteins_meat_1794668233726.jpg';
import oilsImg from '../assets/images/cat_oils_spices_1794668234252.jpg';
import {
  MARKET_CATEGORIES,
  MarketCategory,
  MarketProduct,
  formatNaira,
} from '../data/marketData';
import {
  MergedMarketProduct,
  StorefrontConfig,
  deleteProductCatalogItem,
  saveStorefrontConfig,
  upsertProductCatalogItem,
} from '../lib/marketFirestore';
import {
  CloudinarySettings,
  resolveCloudinarySettings,
  uploadProductImage,
} from '../lib/imageUpload';

interface AdminCatalogManagerProps {
  userUid: string;
  marketId: string;
  products: MergedMarketProduct[];
  storefrontConfig: StorefrontConfig | null;
}

const PRODUCT_CATEGORIES: Exclude<MarketCategory, 'All Items'>[] = [
  'Grains & Staples',
  'Fresh Produce',
  'Proteins & Meat',
  'Oils & Spices',
];

const DEFAULT_CATEGORY_IMAGES: Record<MarketProduct['category'], string> = {
  'Grains & Staples': grainsImg,
  'Fresh Produce': produceImg,
  'Proteins & Meat': meatImg,
  'Oils & Spices': oilsImg,
};

interface ProductRowProps {
  product: MergedMarketProduct;
  userUid: string;
  marketId: string;
  cloudinary: CloudinarySettings;
}

function ProductEditorRow({ product, userUid, marketId, cloudinary }: ProductRowProps) {
  const [name, setName] = useState(product.name);
  const [category, setCategory] = useState<MarketProduct['category']>(product.category);
  const [unit, setUnit] = useState(product.unit);
  const [price, setPrice] = useState(String(product.priceNgn));
  const [marketSource, setMarketSource] = useState(product.marketSource);
  const [note, setNote] = useState(product.note);
  const [image, setImage] = useState(product.image);
  const [isAvailable, setIsAvailable] = useState(product.isAvailable);

  const [isUploading, setIsUploading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [savedFlag, setSavedFlag] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setName(product.name);
    setCategory(product.category);
    setUnit(product.unit);
    setPrice(String(product.priceNgn));
    setMarketSource(product.marketSource);
    setNote(product.note);
    setImage(product.image);
    setIsAvailable(product.isAvailable);
  }, [product]);

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setErrorMsg(null);
    setIsUploading(true);
    try {
      const result = await uploadProductImage(file, cloudinary);
      setImage(result.url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setIsUploading(false);
    }
  }

  async function handleSave(event: FormEvent) {
    event.preventDefault();
    setErrorMsg(null);
    const parsedPrice = Number(price.replace(/[^0-9]/g, ''));
    if (!name.trim() || !unit.trim() || Number.isNaN(parsedPrice)) {
      setErrorMsg('Enter a valid product name, unit, and Naira price.');
      return;
    }

    setIsSaving(true);
    try {
      await upsertProductCatalogItem(product.id, userUid, {
        marketId,
        name: name.trim(),
        category,
        unit: unit.trim(),
        priceNgn: parsedPrice,
        marketSource: marketSource.trim() || 'Abuja Market',
        note: note.trim(),
        image: image.trim() || DEFAULT_CATEGORY_IMAGES[category],
        isAvailable,
        isCustomProduct: product.isCustomProduct,
      });
      setSavedFlag(true);
      setTimeout(() => setSavedFlag(false), 2500);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save product.');
    } finally {
      setIsSaving(false);
    }
  }

  async function handleToggleAvailability() {
    const nextAvailable = !isAvailable;
    setIsAvailable(nextAvailable);
    setErrorMsg(null);
    try {
      await upsertProductCatalogItem(product.id, userUid, {
        marketId,
        name: name.trim() || product.name,
        category,
        unit: unit.trim() || product.unit,
        priceNgn: Number(price.replace(/[^0-9]/g, '')) || product.priceNgn,
        marketSource: marketSource.trim() || product.marketSource,
        note: note.trim(),
        image: image.trim() || product.image,
        isAvailable: nextAvailable,
        isCustomProduct: product.isCustomProduct,
      });
    } catch (err) {
      setIsAvailable(!nextAvailable);
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update visibility.');
    }
  }

  async function handleDeleteProduct() {
    setErrorMsg(null);
    setIsDeleting(true);
    try {
      if (product.isCustomProduct) {
        await deleteProductCatalogItem(product.id);
      } else {
        await upsertProductCatalogItem(product.id, userUid, {
          marketId,
          name: name.trim() || product.name,
          category,
          unit: unit.trim() || product.unit,
          priceNgn: Number(price.replace(/[^0-9]/g, '')) || product.priceNgn,
          marketSource: marketSource.trim() || product.marketSource,
          note: note.trim(),
          image: image.trim() || product.image,
          isAvailable: false,
          isCustomProduct: false,
          isDeleted: true,
        });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete product.');
      setConfirmingDelete(false);
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <form
      onSubmit={handleSave}
      className="rounded-xl border border-[#E7E5E4] bg-white p-4 transition hover:border-[#D6D3D1]"
    >
      <div className="flex flex-col gap-4 sm:flex-row">
        <div className="flex shrink-0 flex-col items-start gap-2 sm:w-32">
          <div className="relative aspect-square w-24 overflow-hidden rounded-xl border border-[#E7E5E4] bg-[#FFF3D6] sm:w-32">
            <img
              src={image || DEFAULT_CATEGORY_IMAGES[category]}
              alt={name}
              className="h-full w-full object-cover"
            />
            {!isAvailable && (
              <span className="absolute inset-x-1 bottom-1 rounded bg-black/75 px-1.5 py-0.5 text-center text-[10px] font-bold text-white">
                Hidden
              </span>
            )}
          </div>

          <label className="inline-flex min-h-[34px] w-24 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#D6D3D1] bg-[#FAFAF8] px-2 text-[11px] font-semibold text-[#14221B] hover:border-[#14221B] sm:w-32">
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isUploading ? 'Uploading...' : 'Upload Photo'}</span>
            <input
              type="file"
              accept="image/*"
              disabled={isUploading}
              onChange={handleFileChange}
              className="sr-only"
            />
          </label>
        </div>

        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-[11px] font-semibold text-[#71717A]">
                {product.id}
              </span>
              {product.isCustomProduct && (
                <span className="rounded-full bg-[#FFF3D6] px-2 py-0.5 text-[10px] font-bold text-[#92400E]">
                  Admin Added
                </span>
              )}
              {!product.isCustomProduct && product.isOverridden && (
                <span className="rounded-full bg-[#E0F2FE] px-2 py-0.5 text-[10px] font-bold text-[#0369A1]">
                  Edited
                </span>
              )}
              <span className="font-mono text-xs font-bold text-[#15803D]">
                {formatNaira(Number(price.replace(/[^0-9]/g, '')) || 0)}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handleToggleAvailability}
                className="inline-flex min-h-[30px] items-center gap-1 rounded-md border border-[#E7E5E4] px-2 py-1 text-[11px] font-semibold text-[#52525B] hover:border-[#14221B] hover:text-[#14221B]"
              >
                {isAvailable ? (
                  <>
                    <EyeOff className="h-3 w-3" aria-hidden="true" />
                    Hide
                  </>
                ) : (
                  <>
                    <Eye className="h-3 w-3" aria-hidden="true" />
                    Show
                  </>
                )}
              </button>

                {!product.isCustomProduct && product.isOverridden && (
              <button
                type="button"
                onClick={() => deleteProductCatalogItem(product.id)}
                className="inline-flex min-h-[30px] items-center gap-1 rounded-md border border-[#E7E5E4] px-2 py-1 text-[11px] font-semibold text-[#52525B] hover:border-[#14221B] hover:text-[#14221B]"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                Reset Default
              </button>
              )}

              {confirmingDelete ? (
                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    disabled={isDeleting}
                    onClick={handleDeleteProduct}
                    className="inline-flex min-h-[30px] items-center gap-1 rounded-md bg-[#DC2626] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#B91C1C] disabled:opacity-60"
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                    {isDeleting ? 'Deleting...' : 'Confirm Delete'}
                  </button>
                  <button
                    type="button"
                    disabled={isDeleting}
                    onClick={() => setConfirmingDelete(false)}
                    className="inline-flex min-h-[30px] items-center rounded-md border border-[#D6D3D1] px-2 py-1 text-[11px] font-semibold text-[#52525B] hover:text-[#14221B]"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmingDelete(true)}
                  className="inline-flex min-h-[30px] items-center gap-1 rounded-md border border-[#DC2626]/30 px-2 py-1 text-[11px] font-semibold text-[#DC2626] hover:bg-[#FEF2F2]"
                >
                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                  Delete
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
            <div className="sm:col-span-5">
              <label className="block text-[11px] font-medium text-[#52525B]">Product Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D6D3D1] px-2.5 py-1.5 text-xs text-[#14221B]"
              />
            </div>

            <div className="sm:col-span-4">
              <label className="block text-[11px] font-medium text-[#52525B]">Unit / Measure</label>
              <input
                type="text"
                required
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D6D3D1] px-2.5 py-1.5 text-xs text-[#14221B]"
              />
            </div>

            <div className="sm:col-span-3">
              <label className="block text-[11px] font-medium text-[#52525B]">Price (₦)</label>
              <input
                type="text"
                inputMode="numeric"
                required
                value={price}
                onChange={(e) => setPrice(e.target.value.replace(/[^0-9]/g, ''))}
                className="mt-1 w-full rounded-lg border border-[#D6D3D1] px-2.5 py-1.5 font-mono text-xs font-semibold text-[#14221B]"
              />
            </div>

            <div className="sm:col-span-4">
              <label className="block text-[11px] font-medium text-[#52525B]">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as MarketProduct['category'])}
                className="mt-1 w-full rounded-lg border border-[#D6D3D1] bg-white px-2.5 py-1.5 text-xs text-[#14221B]"
              >
                {PRODUCT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-4">
              <label className="block text-[11px] font-medium text-[#52525B]">Market Source</label>
              <input
                type="text"
                value={marketSource}
                onChange={(e) => setMarketSource(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D6D3D1] px-2.5 py-1.5 text-xs text-[#14221B]"
              />
            </div>

            <div className="sm:col-span-4">
              <label className="block text-[11px] font-medium text-[#52525B]">
                Image URL (or upload left)
              </label>
              <input
                type="text"
                value={image}
                onChange={(e) => setImage(e.target.value)}
                placeholder="https://res.cloudinary.com/..."
                className="mt-1 w-full rounded-lg border border-[#D6D3D1] px-2.5 py-1.5 font-mono text-[11px] text-[#14221B]"
              />
            </div>

            <div className="sm:col-span-9">
              <label className="block text-[11px] font-medium text-[#52525B]">Short Note</label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D6D3D1] px-2.5 py-1.5 text-xs text-[#14221B]"
              />
            </div>

            <div className="flex items-end sm:col-span-3">
              <button
                type="submit"
                disabled={isSaving || isUploading}
                className="inline-flex min-h-[34px] w-full items-center justify-center gap-1 rounded-lg bg-[#14221B] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#273830] disabled:opacity-60"
              >
                {savedFlag ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#4ADE80]" aria-hidden="true" />
                    Saved
                  </>
                ) : isSaving ? (
                  'Saving...'
                ) : (
                  'Save Product'
                )}
              </button>
            </div>
          </div>

          {errorMsg && (
            <p className="rounded-lg border border-[#DC2626]/30 bg-[#FEF2F2] px-3 py-1.5 text-xs font-medium text-[#DC2626]">
              {errorMsg}
            </p>
          )}
        </div>
      </div>
    </form>
  );
}

export function AdminCatalogManager({
  userUid,
  marketId,
  products,
  storefrontConfig,
}: AdminCatalogManagerProps) {
  const [cloudName, setCloudName] = useState(storefrontConfig?.cloudinaryCloudName || '');
  const [uploadPreset, setUploadPreset] = useState(storefrontConfig?.cloudinaryUploadPreset || '');
  const [cloudinarySaved, setCloudinarySaved] = useState(false);

  // Filter existing products
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<MarketCategory>('All Items');

  // New product form
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState<MarketProduct['category']>('Fresh Produce');
  const [newUnit, setNewUnit] = useState('');
  const [newPrice, setNewPrice] = useState('');
  const [newSource, setNewSource] = useState('Apo & Garki Market');
  const [newNote, setNewNote] = useState('');
  const [newImage, setNewImage] = useState('');
  const [isNewUploading, setIsNewUploading] = useState(false);
  const [isNewSaving, setIsNewSaving] = useState(false);
  const [newError, setNewError] = useState<string | null>(null);
  const [newSuccess, setNewSuccess] = useState(false);

  useEffect(() => {
    setCloudName((prev) => prev || storefrontConfig?.cloudinaryCloudName || '');
    setUploadPreset((prev) => prev || storefrontConfig?.cloudinaryUploadPreset || '');
  }, [storefrontConfig]);

  const activeCloudinary = useMemo(
    () =>
      resolveCloudinarySettings({
        cloudName,
        uploadPreset,
      }),
    [cloudName, uploadPreset]
  );

  const filteredProducts = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return products.filter((item) => {
      const matchCat = categoryFilter === 'All Items' || item.category === categoryFilter;
      const matchSearch =
        !query ||
        item.name.toLowerCase().includes(query) ||
        item.id.toLowerCase().includes(query) ||
        item.marketSource.toLowerCase().includes(query);
      return matchCat && matchSearch;
    });
  }, [products, categoryFilter, searchQuery]);

  async function handleSaveCloudinary(event: FormEvent) {
    event.preventDefault();
    await saveStorefrontConfig({
      cloudinaryCloudName: cloudName.trim(),
      cloudinaryUploadPreset: uploadPreset.trim(),
    });
    setCloudinarySaved(true);
    setTimeout(() => setCloudinarySaved(false), 2500);
  }

  async function handleNewProductFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setNewError(null);
    setIsNewUploading(true);
    try {
      const result = await uploadProductImage(file, { cloudName, uploadPreset });
      setNewImage(result.url);
    } catch (err) {
      setNewError(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setIsNewUploading(false);
    }
  }

  async function handleAddNewProduct(event: FormEvent) {
    event.preventDefault();
    setNewError(null);

    const trimmedName = newName.trim();
    const parsedPrice = Number(newPrice.replace(/[^0-9]/g, ''));
    if (!trimmedName || !newUnit.trim() || !parsedPrice) {
      setNewError('Please enter product name, unit, and price.');
      return;
    }

    const slug = trimmedName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '')
      .slice(0, 28);
    const id = `${slug || 'item'}-${Date.now().toString(36).slice(-4)}`;

    setIsNewSaving(true);
    try {
      await upsertProductCatalogItem(id, userUid, {
        marketId,
        name: trimmedName,
        category: newCategory,
        unit: newUnit.trim(),
        priceNgn: parsedPrice,
        marketSource: newSource.trim() || 'Abuja Market',
        note: newNote.trim(),
        image: newImage.trim() || DEFAULT_CATEGORY_IMAGES[newCategory],
        isAvailable: true,
        isCustomProduct: true,
      });
      setNewName('');
      setNewUnit('');
      setNewPrice('');
      setNewNote('');
      setNewImage('');
      setNewSuccess(true);
      setTimeout(() => setNewSuccess(false), 2500);
    } catch (err) {
      setNewError(err instanceof Error ? err.message : 'Failed to create product.');
    } finally {
      setIsNewSaving(false);
    }
  }

  return (
    <div className="mt-8 space-y-6">
      {/* Cloudinary Settings Bar */}
      <form
        onSubmit={handleSaveCloudinary}
        className="rounded-xl border border-[#E7E5E4] bg-white p-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Cloud className="h-4 w-4 text-[#0369A1]" aria-hidden="true" />
              <h2 className="font-display text-base font-bold text-[#14221B]">
                Cloudinary Image Upload Settings
              </h2>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${activeCloudinary.isConfigured
                    ? 'bg-[#DCFCE7] text-[#15803D]'
                    : 'bg-[#FFF3D6] text-[#92400E]'
                  }`}
              >
                {activeCloudinary.isConfigured
                  ? `Connected (${activeCloudinary.cloudName})`
                  : 'Browser Compression Fallback Active'}
              </span>
            </div>
            <p className="mt-1 text-xs text-[#52525B]">
              In your Cloudinary dashboard, go to{' '}
              <span className="font-semibold">
                Settings → Upload → Upload presets → Add upload preset
              </span>{' '}
              and set Signing Mode to <span className="font-semibold">Unsigned</span>. Enter your
              Cloud Name and Preset Name below (or leave blank to use compressed local photo
              uploads).
            </p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-12">
          <div className="sm:col-span-5">
            <label className="block text-[11px] font-medium text-[#52525B]">
              Cloudinary Cloud Name
            </label>
            <input
              type="text"
              value={cloudName}
              onChange={(e) => setCloudName(e.target.value)}
              placeholder="e.g. dxyz123abc"
              className="mt-1 w-full rounded-lg border border-[#D6D3D1] px-3 py-2 font-mono text-xs text-[#14221B]"
            />
          </div>
          <div className="sm:col-span-5">
            <label className="block text-[11px] font-medium text-[#52525B]">
              Unsigned Upload Preset Name
            </label>
            <input
              type="text"
              value={uploadPreset}
              onChange={(e) => setUploadPreset(e.target.value)}
              placeholder="e.g. marketmadeeasy_unsigned"
              className="mt-1 w-full rounded-lg border border-[#D6D3D1] px-3 py-2 font-mono text-xs text-[#14221B]"
            />
          </div>
          <div className="flex items-end sm:col-span-2">
            <button
              type="submit"
              className="inline-flex min-h-[36px] w-full items-center justify-center gap-1 rounded-lg bg-[#14221B] px-3 py-2 text-xs font-semibold text-white hover:bg-[#273830]"
            >
              {cloudinarySaved ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[#4ADE80]" aria-hidden="true" />
                  Saved
                </>
              ) : (
                'Save Keys'
              )}
            </button>
          </div>
        </div>
      </form>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          {/* Add New Product Form */}
          <form
            onSubmit={handleAddNewProduct}
            className="h-fit rounded-xl border border-[#E7E5E4] bg-white p-5 lg:sticky lg:top-[84px] lg:col-span-4 lg:max-h-[calc(100vh-100px)] lg:overflow-y-auto"
          >
            <h2 className="font-display text-lg font-bold text-[#14221B]">Add New Market Product</h2>
            <p className="mt-1 text-xs text-[#52525B]">
              Add a new foodstuff item directly to the live customer catalog.
            </p>

            <div className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-medium text-[#52525B]">Product Name</label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. Fresh Ugu Leaves Bundle"
                  className="mt-1 w-full rounded-lg border border-[#D6D3D1] px-3 py-2 text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-[#52525B]">Category</label>
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value as MarketProduct['category'])}
                    className="mt-1 w-full rounded-lg border border-[#D6D3D1] bg-white px-2.5 py-2 text-xs"
                  >
                    {PRODUCT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#52525B]">Price (₦)</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    value={newPrice}
                    onChange={(e) => setNewPrice(e.target.value.replace(/[^0-9]/g, ''))}
                    placeholder="3500"
                    className="mt-1 w-full rounded-lg border border-[#D6D3D1] px-3 py-2 font-mono text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-[#52525B]">Unit / Measure</label>
                  <input
                    type="text"
                    required
                    value={newUnit}
                    onChange={(e) => setNewUnit(e.target.value)}
                    placeholder="e.g. 2 Bunches"
                    className="mt-1 w-full rounded-lg border border-[#D6D3D1] px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#52525B]">Market Source</label>
                  <input
                    type="text"
                    value={newSource}
                    onChange={(e) => setNewSource(e.target.value)}
                    placeholder="e.g. Apo Market"
                    className="mt-1 w-full rounded-lg border border-[#D6D3D1] px-3 py-2 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#52525B]">Short Note</label>
                <input
                  type="text"
                  value={newNote}
                  onChange={(e) => setNewNote(e.target.value)}
                  placeholder="Freshly harvested morning batch"
                  className="mt-1 w-full rounded-lg border border-[#D6D3D1] px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#52525B]">
                  Product Image (Upload or Paste URL)
                </label>
                <div className="mt-1 flex items-center gap-2">
                  <label className="inline-flex min-h-[36px] shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-[#D6D3D1] bg-[#FAFAF8] px-3 text-xs font-semibold text-[#14221B] hover:border-[#14221B]">
                    <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{isNewUploading ? 'Uploading...' : 'Upload'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={isNewUploading}
                      onChange={handleNewProductFile}
                      className="sr-only"
                    />
                  </label>
                  <input
                    type="text"
                    value={newImage}
                    onChange={(e) => setNewImage(e.target.value)}
                    placeholder="https://res.cloudinary.com/..."
                    className="min-w-0 flex-1 rounded-lg border border-[#D6D3D1] px-2.5 py-2 font-mono text-[11px]"
                  />
                </div>
                {newImage && (
                  <img
                    src={newImage}
                    alt="New product preview"
                    className="mt-2 h-28 w-full rounded-lg border border-[#E7E5E4] object-cover"
                  />
                )}
              </div>

              {newError && (
                <p className="rounded-lg border border-[#DC2626]/30 bg-[#FEF2F2] px-3 py-2 text-xs font-medium text-[#DC2626]">
                  {newError}
                </p>
              )}
              {newSuccess && (
                <p className="rounded-lg border border-[#15803D]/30 bg-[#F0FDF4] px-3 py-2 text-xs font-bold text-[#15803D]">
                  New product added to live catalog.
                </p>
              )}

              <button
                type="submit"
                disabled={isNewSaving || isNewUploading}
                className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#DC2626] px-4 py-2 text-xs font-semibold text-white hover:bg-[#B91C1C] disabled:opacity-60"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                {isNewSaving ? 'Adding Product...' : 'Add Product to Catalog'}
              </button>
            </div>
          </form>

          {/* Edit Existing Catalog Products */}
          <div className="space-y-4 lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-lg font-bold text-[#14221B]">
                Edit Catalog Prices &amp; Images ({filteredProducts.length})
              </h2>

              <div className="relative w-full sm:w-64">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#71717A]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search items..."
                  className="w-full rounded-lg border border-[#D6D3D1] bg-white py-1.5 pl-8 pr-3 text-xs text-[#14221B]"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {MARKET_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition ${categoryFilter === cat
                      ? 'bg-[#14221B] text-white'
                      : 'border border-[#E7E5E4] bg-white text-[#52525B] hover:border-[#14221B]'
                    }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="space-y-3">
              {filteredProducts.map((product) => (
                <ProductEditorRow
                  key={product.id}
                  product={product}
                  userUid={userUid}
                  marketId={marketId}
                  cloudinary={{ cloudName, uploadPreset }}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
      );
}
