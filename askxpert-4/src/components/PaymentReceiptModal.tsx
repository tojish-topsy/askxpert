import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, CheckCircle, Printer, ShieldCheck, Download, Video, Calendar, CreditCard, Hash } from 'lucide-react';
import { VideoPurchase } from '../types';

interface PaymentReceiptModalProps {
  isOpen: boolean;
  purchase: VideoPurchase | null;
  onClose: () => void;
}

export const PaymentReceiptModal: React.FC<PaymentReceiptModalProps> = ({
  isOpen,
  purchase,
  onClose,
}) => {
  if (!isOpen || !purchase) return null;

  const handlePrint = () => {
    window.print();
  };

  const formattedDate = purchase.purchasedAt 
    ? new Date(purchase.purchasedAt).toLocaleString() 
    : 'Verified & Recorded';

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-emerald-950/70 backdrop-blur-sm print:p-0 print:bg-white">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 15 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 15 }}
          transition={{ duration: 0.25 }}
          className="relative w-full max-w-lg bg-[#FAF9F5] border border-emerald-950/20 rounded-2xl shadow-2xl p-6 md:p-8 text-emerald-950 print:border-none print:shadow-none print:w-full print:max-w-none"
        >
          {/* Close button (hidden in print) */}
          <button
            onClick={onClose}
            className="absolute top-4 right-4 p-1.5 text-emerald-950/60 hover:text-emerald-950 rounded-lg hover:bg-emerald-950/5 transition-colors cursor-pointer print:hidden"
            aria-label="Close receipt"
          >
            <X className="w-5 h-5" />
          </button>

          {/* Receipt Brand Header */}
          <div className="text-center pb-5 border-b border-emerald-950/10 space-y-1">
            <div className="inline-flex items-center space-x-1.5 bg-emerald-100 text-emerald-900 border border-emerald-800/20 px-3 py-1 rounded-full text-[11px] font-mono font-bold mb-2">
              <CheckCircle className="w-3.5 h-3.5 text-emerald-700" />
              <span>PAYMENT SUCCESSFUL • RS 9</span>
            </div>
            <h2 className="font-serif italic font-bold text-2xl md:text-3xl text-emerald-950">
              Ask<span className="not-italic font-sans text-emerald-800">X</span>pert Masterclasses
            </h2>
            <p className="text-xs text-emerald-900/70 font-sans">
              Official Video Access & Tax Payment Invoice
            </p>
          </div>

          {/* Receipt Body */}
          <div className="py-5 space-y-4 font-sans text-xs">
            {/* Amount Banner */}
            <div className="bg-emerald-900 text-[#FAF9F5] p-4 rounded-xl flex items-center justify-between shadow-inner">
              <div>
                <span className="text-[10px] font-mono uppercase tracking-wider text-emerald-200 block">
                  Amount Received
                </span>
                <span className="text-3xl font-mono font-black text-white">₹9.00</span>
                <span className="text-[10px] text-emerald-200/80 block">INR (Indian Rupee)</span>
              </div>
              <div className="text-right">
                <span className="bg-emerald-800/80 border border-emerald-700 text-emerald-200 text-[10px] font-mono font-bold px-2.5 py-1 rounded-lg inline-block">
                  Via Razorpay
                </span>
              </div>
            </div>

            {/* Video Details */}
            <div className="bg-white border border-emerald-950/10 rounded-xl p-4 space-y-2">
              <div className="flex items-start space-x-2.5">
                <Video className="w-4 h-4 text-emerald-800 flex-shrink-0 mt-0.5" />
                <div>
                  <span className="text-[10px] font-mono text-emerald-800/70 uppercase font-bold block">
                    Unlocked Video Item
                  </span>
                  <span className="font-bold text-sm text-emerald-950 block">
                    {purchase.videoTitle}
                  </span>
                  <span className="text-[11px] font-mono text-emerald-900/60 block">
                    Video ID: {purchase.videoId}
                  </span>
                </div>
              </div>
            </div>

            {/* Invariant Meta Breakdown */}
            <div className="space-y-2.5 bg-emerald-950/5 p-4 rounded-xl border border-emerald-900/10">
              <div className="flex justify-between items-center">
                <span className="text-emerald-900/70">Google Account / Email:</span>
                <span className="font-mono font-bold text-emerald-950 truncate max-w-[220px]">
                  {purchase.userEmail}
                </span>
              </div>

              {purchase.userName && (
                <div className="flex justify-between items-center">
                  <span className="text-emerald-900/70">Buyer Name:</span>
                  <span className="font-medium text-emerald-950">{purchase.userName}</span>
                </div>
              )}

              <div className="flex justify-between items-center">
                <span className="text-emerald-900/70">Razorpay Payment ID:</span>
                <span className="font-mono font-bold text-emerald-900 select-all">
                  {purchase.razorpayPaymentId}
                </span>
              </div>

              <div className="flex justify-between items-center">
                <span className="text-emerald-900/70">Database Record ID:</span>
                <span className="font-mono text-[11px] text-emerald-800 select-all">
                  {purchase.id}
                </span>
              </div>

              <div className="flex justify-between items-center">
                <span className="text-emerald-900/70">Payment Timestamp:</span>
                <span className="font-mono text-emerald-950">{formattedDate}</span>
              </div>

              <div className="flex justify-between items-center pt-2 border-t border-emerald-950/10">
                <span className="text-emerald-900/70">Storage Invariant:</span>
                <span className="font-mono text-[11px] font-bold text-emerald-800">
                  Separately Stored in Firestore
                </span>
              </div>
            </div>

            {/* Device re-login reassurance note */}
            <div className="p-3 bg-white border border-emerald-950/10 rounded-xl text-[11px] text-emerald-900/80 space-y-1">
              <div className="flex items-center space-x-1.5 font-bold text-emerald-950">
                <ShieldCheck className="w-4 h-4 text-emerald-700" />
                <span>Automatic Device Re-access Active</span>
              </div>
              <p className="leading-relaxed">
                Your Gmail session stays logged in on this device. Whenever you return to this app, this video is unlocked without requiring another payment.
              </p>
            </div>
          </div>

          {/* Actions (hidden in print) */}
          <div className="pt-2 flex items-center space-x-3 print:hidden">
            <button
              type="button"
              onClick={handlePrint}
              className="flex-1 py-3 px-4 bg-emerald-900 hover:bg-emerald-950 text-white rounded-xl font-display font-bold text-xs uppercase tracking-wider flex items-center justify-center space-x-2 transition-all cursor-pointer shadow-md hover:shadow-lg active:scale-[0.99]"
            >
              <Printer className="w-4 h-4" />
              <span>Print / Save Receipt</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="py-3 px-4 bg-emerald-950/5 hover:bg-emerald-950/10 text-emerald-950 rounded-xl font-display font-bold text-xs uppercase tracking-wider transition-colors cursor-pointer"
            >
              Close
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
