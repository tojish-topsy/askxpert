import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { collection, getDocs, limit, query } from 'firebase/firestore';
import { db } from '../firebase';
import { VideoPurchase } from '../types';
import {
  FORENSIC_ROWS,
  FORENSIC_COLS,
  isAnchorCell,
  computeForensicId,
  formatForensicCode,
  createEmptyForensicGrid,
  encodeEmailToGrid,
  decodeGridToForensic,
  countGridBitDifferences,
} from '../utils/forensicPattern';
import {
  X,
  ScanSearch,
  CheckCircle,
  AlertCircle,
  Upload,
  RotateCcw,
  Search,
  Users,
  Sparkles,
  Contrast,
} from 'lucide-react';

interface ForensicDecoderModalProps {
  isOpen: boolean;
  organizerEmail: string;
  onClose: () => void;
  onFirestoreError?: (err: unknown, operation: 'list', path: string) => void;
}

interface BuyerForensicEntry {
  email: string;
  name: string;
  forensicId: number;
  forensicCode: string;
  grid: boolean[][];
  purchases: VideoPurchase[];
  isOrganizerAccount?: boolean;
}

export const ForensicDecoderModal: React.FC<ForensicDecoderModalProps> = ({
  isOpen,
  organizerEmail,
  onClose,
  onFirestoreError,
}) => {
  const [activeTab, setActiveTab] = useState<'decode' | 'directory'>('decode');
  const [loadingBuyers, setLoadingBuyers] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [buyers, setBuyers] = useState<BuyerForensicEntry[]>([]);
  const [inputGrid, setInputGrid] = useState<boolean[][]>(() => createEmptyForensicGrid());
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Screenshot inspector state
  const [screenshotUrl, setScreenshotUrl] = useState<string | null>(null);
  const [inspectRegion, setInspectRegion] = useState<
    'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'center'
  >('top-right');
  const [enhanceContrast, setEnhanceContrast] = useState<boolean>(true);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Lock background scroll while open
  useEffect(() => {
    if (!isOpen) return;
    const prevBody = document.body.style.overflow;
    const prevHtml = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevBody;
      document.documentElement.style.overflow = prevHtml;
    };
  }, [isOpen]);

  // Fetch all buyers from Firestore video_purchases (bounded to 500 for quota efficiency)
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;

    const loadDirectory = async () => {
      setLoadingBuyers(true);
      setLoadError(null);
      try {
        const snap = await getDocs(query(collection(db, 'video_purchases'), limit(500)));
        if (cancelled) return;

        const byEmail = new Map<string, BuyerForensicEntry>();

        // Always include the organizer preview account so organizer test clips decode too
        const orgNormalized = organizerEmail.trim().toLowerCase();
        if (orgNormalized) {
          const orgId = computeForensicId(orgNormalized);
          byEmail.set(orgNormalized, {
            email: orgNormalized,
            name: 'Organizer Preview Account',
            forensicId: orgId,
            forensicCode: formatForensicCode(orgId),
            grid: encodeEmailToGrid(orgNormalized),
            purchases: [],
            isOrganizerAccount: true,
          });
        }

        snap.forEach((docSnap) => {
          const d = docSnap.data();
          const emailRaw = typeof d.userEmail === 'string' ? d.userEmail.trim().toLowerCase() : '';
          if (!emailRaw) return;

          const purchaseRecord: VideoPurchase = {
            id: docSnap.id,
            userId: d.userId || '',
            userEmail: emailRaw,
            userName: d.userName || emailRaw.split('@')[0],
            videoId: d.videoId || '',
            videoTitle: d.videoTitle || 'Session Recording',
            amount: d.amount || 9,
            currency: d.currency || 'INR',
            razorpayPaymentId: d.razorpayPaymentId || '',
            status: d.status || 'verified',
            createdAt: d.createdAt,
            purchasedAt:
              d.purchasedAt ||
              (d.createdAt?.toDate ? d.createdAt.toDate().toISOString() : ''),
          };

          const existing = byEmail.get(emailRaw);
          if (existing) {
            existing.purchases.push(purchaseRecord);
            if (existing.isOrganizerAccount && d.userName) {
              existing.name = `${d.userName} (Organizer)`;
            }
          } else {
            const fid = computeForensicId(emailRaw);
            byEmail.set(emailRaw, {
              email: emailRaw,
              name: d.userName || emailRaw.split('@')[0],
              forensicId: fid,
              forensicCode: formatForensicCode(fid),
              grid: encodeEmailToGrid(emailRaw),
              purchases: [purchaseRecord],
            });
          }
        });

        setBuyers(Array.from(byEmail.values()));
      } catch (err) {
        if (!cancelled) {
          onFirestoreError?.(err, 'list', 'video_purchases');
          setLoadError('Could not load buyer purchase records from database.');
        }
      } finally {
        if (!cancelled) setLoadingBuyers(false);
      }
    };

    loadDirectory();
    return () => {
      cancelled = true;
    };
  }, [isOpen, organizerEmail]);

  const decoded = useMemo(() => decodeGridToForensic(inputGrid), [inputGrid]);

  const matchedBuyers = useMemo(() => {
    if (decoded.activeDataBits === 0) return [];
    const scored = buyers
      .map((entry) => {
        const diff = countGridBitDifferences(inputGrid, entry.grid);
        const accuracy = Math.round(((26 - diff) / 26) * 100);
        return { entry, diff, accuracy };
      })
      .filter((item) => item.diff <= 4)
      .sort((a, b) => a.diff - b.diff);
    return scored.slice(0, 3);
  }, [buyers, inputGrid, decoded.activeDataBits]);

  const filteredDirectory = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return buyers;
    return buyers.filter(
      (b) =>
        b.email.toLowerCase().includes(q) ||
        b.name.toLowerCase().includes(q) ||
        b.forensicCode.toLowerCase().includes(q)
    );
  }, [buyers, searchQuery]);

  if (!isOpen) return null;

  const toggleCell = (r: number, c: number) => {
    if (isAnchorCell(r, c)) return;
    setInputGrid((prev) =>
      prev.map((row, rIdx) =>
        rIdx === r ? row.map((val, cIdx) => (cIdx === c ? !val : val)) : row
      )
    );
  };

  const handleScreenshotUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setScreenshotUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const loadBuyerIntoDecoder = (entry: BuyerForensicEntry) => {
    setInputGrid(entry.grid.map((row) => [...row]));
    setActiveTab('decode');
  };

  return createPortal(
    <AnimatePresence>
      <div className="fixed inset-0 z-[95] flex items-center justify-center p-3 md:p-6 bg-emerald-950/70 backdrop-blur-sm overscroll-contain">
        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.96 }}
          transition={{ duration: 0.22 }}
          className="relative w-full max-w-4xl max-h-[92vh] bg-[#FAF9F5] border border-emerald-950/20 rounded-2xl shadow-2xl overflow-y-auto overscroll-contain flex flex-col text-emerald-950"
        >
          {/* Sticky Header */}
          <div className="sticky top-0 z-30 flex items-center justify-between px-5 py-4 bg-[#FAF9F5] border-b border-emerald-950/10">
            <div className="flex items-center space-x-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-950 text-[#FAF9F5] flex items-center justify-center shadow-sm">
                <ScanSearch className="w-4.5 h-4.5 text-emerald-300" />
              </div>
              <div>
                <h3 className="font-serif italic font-bold text-lg text-emerald-950 leading-tight">
                  Forensic Pattern Leak Tracer
                </h3>
                <p className="text-[11px] font-mono text-emerald-900/65">
                  Decode the hidden 6×5 micro-dot pattern from any leaked video frame
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-emerald-950/60 hover:text-emerald-950 rounded-lg hover:bg-emerald-950/5 transition-colors cursor-pointer"
              aria-label="Close leak tracer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Tabs */}
          <div className="px-5 pt-4 flex items-center justify-between flex-wrap gap-2">
            <div className="inline-flex bg-white border border-emerald-950/15 rounded-xl p-1 shadow-sm">
              <button
                type="button"
                onClick={() => setActiveTab('decode')}
                className={`inline-flex items-center space-x-1.5 px-3.5 py-1.5 rounded-lg text-xs font-mono font-bold transition-colors cursor-pointer ${
                  activeTab === 'decode'
                    ? 'bg-emerald-950 text-[#FAF9F5]'
                    : 'text-emerald-950/70 hover:text-emerald-950'
                }`}
              >
                <ScanSearch className="w-3.5 h-3.5" />
                <span>Decode Frame</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('directory')}
                className={`inline-flex items-center space-x-1.5 px-3.5 py-1.5 rounded-lg text-xs font-mono font-bold transition-colors cursor-pointer ${
                  activeTab === 'directory'
                    ? 'bg-emerald-950 text-[#FAF9F5]'
                    : 'text-emerald-950/70 hover:text-emerald-950'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>Buyer Patterns ({buyers.length})</span>
              </button>
            </div>

            {loadingBuyers && (
              <span className="text-[11px] font-mono text-emerald-800">
                Syncing buyer records...
              </span>
            )}
          </div>

          {loadError && (
            <div className="mx-5 mt-3 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 flex items-center space-x-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{loadError}</span>
            </div>
          )}

          {/* Content */}
          <div className="p-5 space-y-5">
            {activeTab === 'decode' ? (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {/* Left: Optional Screenshot Magnifier */}
                  <div className="bg-white border border-emerald-950/15 rounded-2xl p-4 flex flex-col justify-between space-y-3 shadow-sm">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-mono uppercase font-bold tracking-wider text-emerald-950">
                        1. Leaked Frame Magnifier (Optional)
                      </h4>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handleScreenshotUpload}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center space-x-1 text-[11px] font-mono font-bold px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-800/20 cursor-pointer transition-colors"
                      >
                        <Upload className="w-3 h-3" />
                        <span>{screenshotUrl ? 'Change Image' : 'Upload Frame'}</span>
                      </button>
                    </div>

                    {screenshotUrl ? (
                      <div className="space-y-2.5">
                        <div className="relative w-full aspect-video bg-black rounded-xl overflow-hidden border border-emerald-950/20">
                          <img
                            src={screenshotUrl}
                            alt="Uploaded video frame"
                            className={`w-full h-full object-cover transition-transform duration-300 scale-[2.6] ${
                              inspectRegion === 'top-left'
                                ? 'origin-top-left'
                                : inspectRegion === 'top-right'
                                  ? 'origin-top-right'
                                  : inspectRegion === 'bottom-left'
                                    ? 'origin-bottom-left'
                                    : inspectRegion === 'bottom-right'
                                      ? 'origin-bottom-right'
                                      : 'origin-center'
                            } ${enhanceContrast ? 'contrast-200 brightness-125' : ''}`}
                          />
                          <div className="absolute bottom-2 right-2 bg-emerald-950/85 text-[#FAF9F5] text-[10px] font-mono px-2 py-0.5 rounded-md capitalize">
                            2.6x Zoom • {inspectRegion.replace('-', ' ')}
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="inline-flex rounded-lg border border-emerald-950/15 overflow-hidden text-[10px] font-mono">
                            {(
                              [
                                { id: 'top-left', label: 'TL' },
                                { id: 'top-right', label: 'TR' },
                                { id: 'bottom-left', label: 'BL' },
                                { id: 'bottom-right', label: 'BR' },
                                { id: 'center', label: 'Mid' },
                              ] as const
                            ).map((region) => (
                              <button
                                key={region.id}
                                type="button"
                                onClick={() => setInspectRegion(region.id)}
                                className={`px-2 py-1 font-bold cursor-pointer ${
                                  inspectRegion === region.id
                                    ? 'bg-emerald-950 text-[#FAF9F5]'
                                    : 'bg-[#FAF9F5] text-emerald-950/75 hover:bg-emerald-50'
                                }`}
                              >
                                {region.label}
                              </button>
                            ))}
                          </div>

                          <button
                            type="button"
                            onClick={() => setEnhanceContrast((v) => !v)}
                            className={`inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold border cursor-pointer transition-colors ${
                              enhanceContrast
                                ? 'bg-emerald-100 text-emerald-950 border-emerald-800/30'
                                : 'bg-white text-emerald-950/70 border-emerald-950/15'
                            }`}
                          >
                            <Contrast className="w-3 h-3" />
                            <span>Boost Dots</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div
                        onClick={() => fileInputRef.current?.click()}
                        className="flex-1 min-h-[190px] border-2 border-dashed border-emerald-950/15 hover:border-emerald-800/40 rounded-xl bg-[#FAF9F5] flex flex-col items-center justify-center p-5 text-center cursor-pointer transition-colors"
                      >
                        <Upload className="w-6 h-6 text-emerald-800/60 mb-2" />
                        <p className="text-xs font-semibold text-emerald-950">
                          Upload a screenshot from the leaked video
                        </p>
                        <p className="text-[11px] text-emerald-900/65 mt-1 max-w-xs">
                          Automatically zooms into any of the 4 corners or center 6×5 pattern and boosts contrast so faint dots stand out clearly.
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Right: Interactive 6x5 Dot Grid Decoder */}
                  <div className="bg-white border border-emerald-950/15 rounded-2xl p-4 flex flex-col justify-between space-y-3 shadow-sm">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-mono uppercase font-bold tracking-wider text-emerald-950">
                        2. Tap Lit Dots to Decode
                      </h4>
                      <button
                        type="button"
                        onClick={() => setInputGrid(createEmptyForensicGrid())}
                        className="inline-flex items-center space-x-1 text-[11px] font-mono font-bold px-2 py-1 rounded-lg bg-[#FAF9F5] hover:bg-emerald-50 text-emerald-900 border border-emerald-950/15 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Clear</span>
                      </button>
                    </div>

                    <div className="flex items-center justify-center py-2">
                      <div className="bg-emerald-950 p-4 rounded-2xl shadow-inner inline-grid grid-cols-6 gap-2.5">
                        {Array.from({ length: FORENSIC_ROWS }).map((_, r) =>
                          Array.from({ length: FORENSIC_COLS }).map((__, c) => {
                            const anchor = isAnchorCell(r, c);
                            const lit = inputGrid[r][c];
                            return (
                              <button
                                key={`${r}-${c}`}
                                type="button"
                                disabled={anchor}
                                onClick={() => toggleCell(r, c)}
                                title={
                                  anchor
                                    ? lit
                                      ? 'Fixed corner anchor (always lit)'
                                      : 'Fixed bottom-right orientation corner (always off)'
                                    : `Row ${r + 1}, Col ${c + 1}: ${lit ? 'Lit (1)' : 'Dim (0)'}`
                                }
                                className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center transition-all ${
                                  anchor
                                    ? lit
                                      ? 'bg-emerald-400/90 ring-2 ring-emerald-300/60 cursor-default'
                                      : 'bg-white/5 border border-dashed border-white/25 cursor-default'
                                    : lit
                                      ? 'bg-[#FAF9F5] shadow-[0_0_10px_rgba(255,255,255,0.6)] scale-105 cursor-pointer'
                                      : 'bg-white/15 hover:bg-white/30 cursor-pointer'
                                }`}
                              >
                                {anchor && lit && (
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-950" />
                                )}
                              </button>
                            );
                          })
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[11px] font-mono bg-[#FAF9F5] border border-emerald-950/10 rounded-xl px-3 py-2">
                      <div>
                        <span className="text-emerald-900/60">Code: </span>
                        <span className="font-bold text-emerald-950">{decoded.code}</span>
                      </div>
                      {decoded.activeDataBits === 0 ? (
                        <span className="text-emerald-900/55">Tap dots matching frame</span>
                      ) : decoded.checksumValid ? (
                        <span className="inline-flex items-center space-x-1 text-emerald-800 font-bold">
                          <CheckCircle className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Checksum Valid</span>
                        </span>
                      ) : (
                        <span className="text-amber-700 font-bold">Fuzzy match mode</span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Decoded Buyer Match Results */}
                <div className="bg-white border border-emerald-950/15 rounded-2xl p-4 space-y-3 shadow-sm">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-mono uppercase font-bold tracking-wider text-emerald-950 flex items-center space-x-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-emerald-700" />
                      <span>Matched Buyer Account</span>
                    </h4>
                    <span className="text-[11px] font-mono text-emerald-900/60">
                      Tolerance: up to 4 blurry dots
                    </span>
                  </div>

                  {decoded.activeDataBits === 0 ? (
                    <p className="text-xs text-emerald-900/70 py-2">
                      Tap the lit white dots you see in the Top-Right (or Bottom-Left) corner of the leaked video frame. The 3 green corner dots are fixed orientation anchors, and the bottom-right corner is always dark.
                    </p>
                  ) : matchedBuyers.length > 0 ? (
                    <div className="space-y-2.5">
                      {matchedBuyers.map(({ entry, diff, accuracy }) => (
                        <div
                          key={entry.email}
                          className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                            diff === 0
                              ? 'bg-emerald-950 text-[#FAF9F5] border-emerald-900'
                              : 'bg-[#FAF9F5] text-emerald-950 border-emerald-950/15'
                          }`}
                        >
                          <div className="space-y-0.5">
                            <div className="flex items-center space-x-2 flex-wrap">
                              <span className="font-bold text-sm">{entry.name}</span>
                              <span
                                className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full ${
                                  diff === 0
                                    ? 'bg-emerald-400 text-emerald-950'
                                    : 'bg-emerald-100 text-emerald-900'
                                }`}
                              >
                                {diff === 0 ? '100% EXACT MATCH' : `${accuracy}% MATCH (${diff} dot diff)`}
                              </span>
                            </div>
                            <div
                              className={`font-mono text-xs ${
                                diff === 0 ? 'text-emerald-200' : 'text-emerald-800'
                              }`}
                            >
                              {entry.email} • Pattern {entry.forensicCode}
                            </div>
                            {entry.purchases.length > 0 && (
                              <div
                                className={`text-[11px] ${
                                  diff === 0 ? 'text-emerald-100/75' : 'text-emerald-900/70'
                                }`}
                              >
                                Unlocked {entry.purchases.length} recording
                                {entry.purchases.length > 1 ? 's' : ''} • Latest Txn:{' '}
                                <span className="font-mono">
                                  {entry.purchases[0].razorpayPaymentId || 'Verified'}
                                </span>
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-xs text-emerald-900/70 py-2">
                      No buyer matched within 4 dots of <span className="font-mono font-bold">{decoded.code}</span>. Double-check the pattern orientation (the 3 lit corners are Top-Left, Top-Right, and Bottom-Left) or browse the <button type="button" onClick={() => setActiveTab('directory')} className="underline font-bold text-emerald-900 cursor-pointer">Buyer Patterns</button> tab to compare visually.
                    </div>
                  )}
                </div>
              </>
            ) : (
              /* Tab 2: Buyer Pattern Directory for instant visual comparison */
              <div className="space-y-3">
                <div className="relative">
                  <Search className="w-4 h-4 text-emerald-900/50 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search buyer by Gmail, name, or pattern code (#XXXXX)..."
                    className="w-full pl-10 pr-4 py-2.5 bg-white border border-emerald-950/15 rounded-xl text-xs font-sans text-emerald-950 placeholder:text-emerald-950/40 focus:outline-none focus:border-emerald-800"
                  />
                </div>

                {filteredDirectory.length === 0 ? (
                  <div className="bg-white border border-emerald-950/10 rounded-2xl p-8 text-center text-xs text-emerald-900/65">
                    No buyer records found matching your search.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[52vh] overflow-y-auto pr-1">
                    {filteredDirectory.map((entry) => (
                      <div
                        key={entry.email}
                        className="bg-white border border-emerald-950/15 rounded-xl p-3.5 flex items-center justify-between gap-3 shadow-sm"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="text-xs font-bold text-emerald-950 truncate">
                            {entry.name}
                          </div>
                          <div className="text-[11px] font-mono text-emerald-800 truncate">
                            {entry.email}
                          </div>
                          <div className="flex items-center space-x-2 pt-1">
                            <span className="text-[10px] font-mono font-bold bg-emerald-100 text-emerald-900 px-2 py-0.5 rounded-md">
                              {entry.forensicCode}
                            </span>
                            <button
                              type="button"
                              onClick={() => loadBuyerIntoDecoder(entry)}
                              className="text-[10px] font-mono font-bold text-emerald-800 hover:text-emerald-950 underline cursor-pointer"
                            >
                              Test in decoder
                            </button>
                          </div>
                        </div>

                        {/* Mini 6x5 Pattern Preview */}
                        <div className="bg-emerald-950 p-2 rounded-lg shrink-0 grid grid-cols-6 gap-1">
                          {entry.grid.map((row, r) =>
                            row.map((lit, c) => (
                              <span
                                key={`${r}-${c}`}
                                className={`w-1.5 h-1.5 rounded-full ${
                                  isAnchorCell(r, c) && lit
                                    ? 'bg-emerald-400'
                                    : lit
                                      ? 'bg-white'
                                      : 'bg-white/15'
                                }`}
                              />
                            ))
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>,
    document.body
  );
};
