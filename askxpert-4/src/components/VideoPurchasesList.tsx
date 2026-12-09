import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  X, 
  Receipt, 
  Video, 
  CheckCircle, 
  Play, 
  CreditCard, 
  ShieldCheck, 
  ExternalLink,
  Clock,
  Sparkles
} from 'lucide-react';
import { VideoPurchase, VideoItem } from '../types';

interface VideoPurchasesListProps {
  isOpen: boolean;
  purchases: VideoPurchase[];
  videos: VideoItem[];
  userEmail: string;
  onClose: () => void;
  onWatchVideo: (video: VideoItem, purchase: VideoPurchase) => void;
  onViewReceipt: (purchase: VideoPurchase) => void;
}

export const VideoPurchasesList: React.FC<VideoPurchasesListProps> = ({
  isOpen,
  purchases,
  videos,
  userEmail,
  onClose,
  onWatchVideo,
  onViewReceipt,
}) => {
  if (!isOpen) return null;

  const totalSpent = purchases.length * 9;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-emerald-950/70 backdrop-blur-sm">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 15 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 15 }}
          transition={{ duration: 0.25 }}
          className="relative w-full max-w-2xl bg-[#FAF9F5] border border-emerald-950/20 rounded-2xl shadow-2xl p-6 md:p-8 text-emerald-950 flex flex-col max-h-[90vh]"
        >
          {/* Close */}
          <button
            onClick={onClose}
            className="absolute top-4 right-4 p-1.5 text-emerald-950/60 hover:text-emerald-950 rounded-lg hover:bg-emerald-950/5 transition-colors cursor-pointer"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>

          {/* Header */}
          <div className="pb-4 border-b border-emerald-950/10">
            <div className="flex items-center space-x-2 text-xs font-mono font-bold text-emerald-800 uppercase tracking-wider mb-1">
              <Receipt className="w-4 h-4 text-emerald-700" />
              <span>Database Payment Records</span>
            </div>
            <h3 className="font-display font-bold text-2xl text-emerald-950">
              My Video Payments & Unlocked Library
            </h3>
            <p className="text-xs text-emerald-900/70 mt-1 font-sans">
              Linked to your Google account <span className="font-mono font-semibold text-emerald-900">{userEmail}</span>. Each video purchase is stored as a distinct record in the database.
            </p>
          </div>

          {/* Summary Strip */}
          <div className="my-4 grid grid-cols-3 gap-3">
            <div className="bg-emerald-950/5 border border-emerald-900/10 p-3 rounded-xl text-center">
              <span className="text-[10px] font-mono text-emerald-800 uppercase font-bold block">
                Videos Unlocked
              </span>
              <span className="text-xl font-mono font-bold text-emerald-950">
                {purchases.length}
              </span>
            </div>

            <div className="bg-emerald-950/5 border border-emerald-900/10 p-3 rounded-xl text-center">
              <span className="text-[10px] font-mono text-emerald-800 uppercase font-bold block">
                Total Paid (₹9/ea)
              </span>
              <span className="text-xl font-mono font-bold text-emerald-900">
                ₹{totalSpent}.00
              </span>
            </div>

            <div className="bg-emerald-950/5 border border-emerald-900/10 p-3 rounded-xl text-center">
              <span className="text-[10px] font-mono text-emerald-800 uppercase font-bold block">
                Access Status
              </span>
              <span className="text-xs font-mono font-bold text-emerald-700 flex items-center justify-center space-x-1 mt-1">
                <CheckCircle className="w-3.5 h-3.5 text-emerald-600" />
                <span>Lifetime Unlocked</span>
              </span>
            </div>
          </div>

          {/* Purchases List */}
          <div className="flex-1 overflow-y-auto space-y-3 pr-1 py-1">
            {purchases.length === 0 ? (
              <div className="p-8 text-center bg-emerald-950/5 rounded-2xl border border-dashed border-emerald-900/20">
                <Video className="w-8 h-8 text-emerald-900/40 mx-auto mb-2" />
                <h4 className="font-display font-bold text-sm text-emerald-950">
                  No video purchases found yet
                </h4>
                <p className="text-xs text-emerald-900/60 mt-1 max-w-sm mx-auto">
                  Pick any video masterclass from the catalog and unlock it for ₹9 via Razorpay!
                </p>
              </div>
            ) : (
              purchases.map((purchase) => {
                const matchedVideo = videos.find((v) => v.id === purchase.videoId);
                const dateStr = purchase.purchasedAt 
                  ? new Date(purchase.purchasedAt).toLocaleDateString(undefined, {
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric'
                    })
                  : 'Recorded';

                return (
                  <div
                    key={purchase.id}
                    className="p-4 bg-white border border-emerald-950/10 rounded-xl hover:border-emerald-900/30 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm"
                  >
                    <div className="flex items-start space-x-3 min-w-0">
                      {matchedVideo?.thumbnail ? (
                        <img
                          src={matchedVideo.thumbnail}
                          alt={purchase.videoTitle}
                          className="w-14 h-14 object-cover rounded-lg flex-shrink-0 border border-emerald-950/10"
                        />
                      ) : (
                        <div className="w-14 h-14 bg-emerald-900/10 rounded-lg flex items-center justify-center flex-shrink-0 text-emerald-800">
                          <Video className="w-6 h-6" />
                        </div>
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center space-x-2">
                          <span className="bg-emerald-100 text-emerald-900 text-[9px] font-mono font-bold px-2 py-0.5 rounded-full">
                            ₹{purchase.amount}.00 PAID
                          </span>
                          <span className="text-[10px] font-mono text-emerald-900/60">
                            {dateStr}
                          </span>
                        </div>
                        <h4 className="font-bold text-sm text-emerald-950 truncate mt-0.5">
                          {purchase.videoTitle}
                        </h4>
                        <p className="text-[11px] font-mono text-emerald-800/70 truncate">
                          Razorpay: {purchase.razorpayPaymentId}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center space-x-2 flex-shrink-0 self-end sm:self-center">
                      <button
                        type="button"
                        onClick={() => onViewReceipt(purchase)}
                        className="py-1.5 px-3 bg-emerald-950/5 hover:bg-emerald-950/10 text-emerald-900 border border-emerald-900/10 rounded-lg text-xs font-mono font-semibold transition-colors cursor-pointer"
                        title="View separate payment invoice"
                      >
                        Receipt
                      </button>

                      {matchedVideo && (
                        <button
                          type="button"
                          onClick={() => {
                            onWatchVideo(matchedVideo, purchase);
                            onClose();
                          }}
                          className="py-1.5 px-3 bg-emerald-900 hover:bg-emerald-950 text-white rounded-lg text-xs font-mono font-bold flex items-center space-x-1.5 transition-colors cursor-pointer shadow-sm"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          <span>Watch Now</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Footer reassurance */}
          <div className="pt-4 border-t border-emerald-950/10 flex items-center justify-between text-xs text-emerald-900/70">
            <div className="flex items-center space-x-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-700" />
              <span>Session stays active on this device</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="font-bold text-emerald-950 hover:underline cursor-pointer"
            >
              Done
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
