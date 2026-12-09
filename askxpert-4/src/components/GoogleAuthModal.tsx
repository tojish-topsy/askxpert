import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { signInWithPopup, User } from 'firebase/auth';
import { auth, googleProvider } from '../firebase';
import { X, ShieldCheck, Lock, AlertCircle, Loader2, Sparkles, Video } from 'lucide-react';
import { VideoItem } from '../types';

interface GoogleAuthModalProps {
  isOpen: boolean;
  targetVideo?: {
    id: string;
    title: string;
    speaker?: string;
    thumbnail?: string;
    poster?: string;
  } | null;
  onClose: () => void;
  onSuccess: (user: User) => void;
}

export const GoogleAuthModal: React.FC<GoogleAuthModalProps> = ({
  isOpen,
  targetVideo,
  onClose,
  onSuccess,
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleGoogleSignIn = async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      if (result.user) {
        onSuccess(result.user);
        onClose();
      }
    } catch (err: any) {
      console.error('Google sign-in error:', err);
      if (err.code === 'auth/popup-closed-by-user') {
        setError('Sign-in cancelled. Please complete the Google sign-in to proceed with unlocking.');
      } else if (err.code === 'auth/popup-blocked') {
        setError('Google sign-in popup was blocked by your browser. Please allow popups for this site and retry.');
      } else {
        setError(err.message || 'Failed to sign in with Google. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-emerald-950/60 backdrop-blur-sm">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 15 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 15 }}
          transition={{ duration: 0.25 }}
          className="relative w-full max-w-md bg-[#FAF9F5] border border-emerald-950/15 rounded-2xl shadow-2xl p-6 md:p-8 text-emerald-950 overflow-hidden"
        >
          {/* Decorative Corner accents */}
          <div className="absolute top-0 left-0 w-8 h-8 border-t-2 border-l-2 border-emerald-900/30 rounded-tl-2xl" />
          <div className="absolute bottom-0 right-0 w-8 h-8 border-b-2 border-r-2 border-emerald-900/30 rounded-br-2xl" />

          {/* Close button */}
          <button
            onClick={onClose}
            disabled={loading}
            className="absolute top-4 right-4 p-1.5 text-emerald-950/60 hover:text-emerald-950 rounded-lg hover:bg-emerald-950/5 transition-colors cursor-pointer"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>

          {/* Header icon */}
          <div className="flex items-center space-x-3 mb-4">
            <div className="w-12 h-12 rounded-2xl bg-emerald-900/10 border border-emerald-900/20 flex items-center justify-center text-emerald-900 shadow-sm">
              <Lock className="w-6 h-6 text-emerald-800" />
            </div>
            <div>
              <span className="text-[10px] font-mono uppercase font-bold tracking-widest text-emerald-800">
                Authentication Required
              </span>
              <h3 className="font-display font-bold text-xl text-emerald-950 tracking-tight leading-snug">
                Sign In with Google
              </h3>
            </div>
          </div>

          {/* Video preview target context */}
          {targetVideo && (
            <div className="bg-emerald-950/5 border border-emerald-900/10 rounded-xl p-3.5 mb-5 flex items-start space-x-3">
              {(targetVideo.thumbnail || targetVideo.poster) ? (
                <div className="w-12 h-12 rounded-lg overflow-hidden flex-shrink-0 bg-emerald-900/20">
                  <img
                    src={targetVideo.thumbnail || targetVideo.poster}
                    alt={targetVideo.title}
                    className="w-full h-full object-cover"
                  />
                </div>
              ) : (
                <div className="w-12 h-12 rounded-lg bg-emerald-900/10 flex items-center justify-center flex-shrink-0 text-emerald-800">
                  <Video className="w-5 h-5" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <span className="text-[10px] font-mono text-emerald-800/80 font-bold block uppercase">
                  Completed Event Recording (₹9.00)
                </span>
                <h4 className="text-xs font-bold text-emerald-950 truncate leading-snug">
                  {targetVideo.title}
                </h4>
                {targetVideo.speaker && (
                  <p className="text-[11px] text-emerald-900/70 truncate">
                    By {targetVideo.speaker}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Value proposition & explanation */}
          <div className="space-y-3 mb-6 text-xs text-emerald-900/80 leading-relaxed font-sans">
            <p>
              Before completing your <strong>₹9 payment</strong> via Razorpay, please sign in with Google.
            </p>
            <div className="bg-white/80 border border-emerald-950/10 rounded-xl p-3 space-y-2 text-[11px]">
              <div className="flex items-start space-x-2">
                <ShieldCheck className="w-4 h-4 text-emerald-700 flex-shrink-0 mt-0.5" />
                <span>
                  <strong>Individual Database Record:</strong> Each ₹9 video payment is recorded separately under your Gmail account.
                </span>
              </div>
              <div className="flex items-start space-x-2">
                <Sparkles className="w-4 h-4 text-emerald-700 flex-shrink-0 mt-0.5" />
                <span>
                  <strong>Permanent Device Access:</strong> When you return, your logged-in Gmail automatically unlocks this video forever.
                </span>
              </div>
            </div>
          </div>

          {/* Error Message */}
          {error && (
            <div className="mb-4 p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 text-xs flex items-start space-x-2">
              <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
              <div className="flex-1">{error}</div>
            </div>
          )}

          {/* Google Sign-in Action Button */}
          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={loading}
            className="w-full py-3 px-4 bg-white hover:bg-emerald-50/50 text-emerald-950 border-2 border-emerald-950/20 hover:border-emerald-800 rounded-xl font-medium text-sm flex items-center justify-center space-x-3 transition-all duration-200 shadow-sm hover:shadow cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed group active:scale-[0.99]"
          >
            {loading ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin text-emerald-800" />
                <span className="font-semibold text-emerald-900">Connecting to Google...</span>
              </>
            ) : (
              <>
                {/* Official Google 'G' SVG Logo */}
                <svg className="w-5 h-5 flex-shrink-0" viewBox="0 0 24 24">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                  />
                </svg>
                <span className="font-display font-bold text-emerald-950 group-hover:text-emerald-900 transition-colors">
                  Continue with Google (Gmail)
                </span>
              </>
            )}
          </button>

          <p className="mt-3 text-[10px] text-center text-emerald-900/60 font-mono">
            Secure Google OAuth via Firebase • Safe & Instant Session
          </p>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
