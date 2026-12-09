import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  collection, 
  doc, 
  getDoc,
  setDoc,
  deleteField,
  getDocs,
  writeBatch,
  Timestamp,
  onSnapshot, 
  query, 
  orderBy, 
  where,
  serverTimestamp 
} from 'firebase/firestore';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import { db, auth } from '../firebase';
import { 
  Calendar, 
  Clock, 
  MapPin, 
  User as UserIcon, 
  Plus, 
  Sparkles, 
  X, 
  Layers, 
  AlertCircle, 
  CheckCircle,
  Database,
  ArrowRight,
  Upload,
  Play,
  Zap,
  Receipt,
  LogOut,
  Video,
  Film,
  Download,
  ScanSearch,
  Lock
} from 'lucide-react';
import { EventItem, VideoPurchase, FirestoreErrorInfo } from '../types';
import { initiateRazorpayPayment } from '../utils/razorpay';
import { GoogleAuthModal } from './GoogleAuthModal';
import { VideoPlayerModal, PlayableVideoData } from './VideoPlayerModal';
import { PaymentReceiptModal } from './PaymentReceiptModal';
import { VideoPurchasesList } from './VideoPurchasesList';
import { ForensicDecoderModal } from './ForensicDecoderModal';

interface EventsDashboardProps {
  onRegisterClick: () => void;
}

// Compact helper to scale down loaded images to keep database storage size lightweight
const compressImage = (base64Str: string, maxWidth = 800, maxHeight = 800): Promise<string> => {
  return new Promise((resolve) => {
    const img = new Image();
    img.src = base64Str;
    img.onload = () => {
      const canvas = document.createElement('canvas');
      let width = img.width;
      let height = img.height;

      if (width > height) {
        if (width > maxWidth) {
          height = Math.round((height * maxWidth) / width);
          width = maxWidth;
        }
      } else {
        if (height > maxHeight) {
          width = Math.round((width * maxHeight) / height);
          height = maxHeight;
        }
      }

      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.75));
      } else {
        resolve(base64Str);
      }
    };
    img.onerror = () => {
      resolve(base64Str);
    };
  });
};

export const EventsDashboard: React.FC<EventsDashboardProps> = ({ onRegisterClick }) => {
  const [events, setEvents] = useState<EventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddForm, setShowAddForm] = useState(false);

  // Authentication & Device Session State
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [purchases, setPurchases] = useState<VideoPurchase[]>([]);
  const [processingEventId, setProcessingEventId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Check if current user is the authorized organizer (strictly tojishtopsy@gmail.com only)
  const isOrganizer = Boolean(
    currentUser && currentUser.email === 'tojishtopsy@gmail.com'
  );

  // Modal states for Google Sign-in, Video Player, and Receipts
  const [showAuthModal, setShowAuthModal] = useState<boolean>(false);
  const [targetEventForUnlock, setTargetEventForUnlock] = useState<EventItem | null>(null);
  const [activePlayableVideo, setActivePlayableVideo] = useState<PlayableVideoData | null>(null);
  const [activePurchaseForPlayer, setActivePurchaseForPlayer] = useState<VideoPurchase | null>(null);
  const [activeReceipt, setActiveReceipt] = useState<VideoPurchase | null>(null);
  const [showPurchasesDrawer, setShowPurchasesDrawer] = useState<boolean>(false);
  
  // Quick Edit YouTube Link & Duration for Organizers
  const [editingEventForVideo, setEditingEventForVideo] = useState<EventItem | null>(null);
  const [quickVideoUrl, setQuickVideoUrl] = useState('');
  const [quickDuration, setQuickDuration] = useState('45 mins');
  const [loadingEditVideoUrl, setLoadingEditVideoUrl] = useState(false);
  const [savingVideoUrl, setSavingVideoUrl] = useState(false);
  const [openingEventId, setOpeningEventId] = useState<string | null>(null);
  const [migratingVideos, setMigratingVideos] = useState(false);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [restoringCsv, setRestoringCsv] = useState(false);
  const [showLeakTracer, setShowLeakTracer] = useState(false);
  const restoreFileInputRef = useRef<HTMLInputElement | null>(null);
  
  // Form State
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [type, setType] = useState<'active' | 'past'>('active');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [venue, setVenue] = useState('');
  const [speaker, setSpeaker] = useState('');
  const [speakerTitle, setSpeakerTitle] = useState('');
  const [category, setCategory] = useState('Interactive Talk');
  const [poster, setPoster] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [duration, setDuration] = useState('45 mins');
  const [posterInputType, setPosterInputType] = useState<'upload' | 'url'>('upload');
  const [dragActive, setDragActive] = useState(false);
  
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const categories = [
    'Interactive Talk',
    'Workshop',
    'Podcast Session',
    'Panel Discussion',
    'Career Boot Camp',
    'Tech Webinar',
    'Tech Masterclass'
  ];

  // 1. Maintain persistent Google Auth on this device
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
    });
    return () => unsubscribe();
  }, []);

  // 2. Fetch live events from Firestore
  useEffect(() => {
    const q = query(collection(db, 'events'), orderBy('createdAt', 'desc'));
    
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const fetchedEvents: EventItem[] = [];
      snapshot.forEach((docSnap) => {
        fetchedEvents.push({
          id: docSnap.id,
          ...docSnap.data()
        } as EventItem);
      });
      setEvents(fetchedEvents);
      setLoading(false);
    }, (err) => {
      console.error("Error fetching events:", err);
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  // 3. Listen to video purchases in Firestore for the logged-in Google user
  useEffect(() => {
    if (!currentUser) {
      setPurchases([]);
      return;
    }

    const purchasesRef = collection(db, 'video_purchases');
    const q = query(purchasesRef, where('userId', '==', currentUser.uid));

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const loaded: VideoPurchase[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        loaded.push({
          id: docSnap.id,
          userId: data.userId,
          userEmail: data.userEmail,
          userName: data.userName,
          videoId: data.videoId,
          videoTitle: data.videoTitle,
          amount: data.amount || 9,
          currency: data.currency || 'INR',
          razorpayPaymentId: data.razorpayPaymentId,
          status: data.status || 'verified',
          createdAt: data.createdAt,
          purchasedAt: data.purchasedAt || (data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : new Date().toISOString())
        });
      });
      setPurchases(loaded);
    }, (err) => {
      console.error("Error fetching user video purchases:", err);
    });

    return () => unsubscribe();
  }, [currentUser]);

  const unlockedEventIds = new Set(purchases.map(p => p.videoId));

  const isEventUnlocked = (eventId: string): boolean => {
    return unlockedEventIds.has(eventId);
  };

  const getPurchaseForEvent = (eventId: string): VideoPurchase | undefined => {
    return purchases.find(p => p.videoId === eventId);
  };

  // Safe Firestore error logging
  const handleFirestoreError = (err: unknown, operationType: FirestoreErrorInfo['operationType'], path: string) => {
    const errInfo: FirestoreErrorInfo = {
      error: err instanceof Error ? err.message : String(err),
      operationType,
      path,
      authInfo: {
        userId: currentUser?.uid,
        email: currentUser?.email,
        emailVerified: currentUser?.emailVerified,
        isAnonymous: currentUser?.isAnonymous,
      },
    };
    console.error('Firestore Error:', JSON.stringify(errInfo));
  };

  // Helper to construct a playable video representation from a completed event and its resolved private URL
  const buildPlayableData = (event: EventItem, resolvedVideoUrl?: string): PlayableVideoData => {
    const candidateUrl = (resolvedVideoUrl && resolvedVideoUrl.trim() !== '')
      ? resolvedVideoUrl.trim()
      : (event.videoUrl && event.videoUrl.trim() !== '' ? event.videoUrl.trim() : '');
    // Default fallback to a high-quality, reliable streaming lecture video if none set
    const streamUrl = candidateUrl || 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/TearsOfSteel.mp4';

    return {
      id: event.id,
      title: `${event.title} (Session Recording)`,
      fullVideoUrl: streamUrl,
      thumbnail: event.poster,
      poster: event.poster,
      speaker: event.speaker || 'Featured Expert',
      speakerRole: event.speakerTitle || 'Industry Specialist',
      duration: event.duration || '48 mins',
      category: event.category || 'Event Archive',
      description: event.description,
      keyTakeaways: [
        'Complete unedited conference session recording',
        'Speaker keynote presentation & live demonstrations',
        'Audience Q&A discussion and career insights'
      ],
      tags: ['AskXpert', 'SessionRecording', 'IEEE CEK']
    };
  };

  // Fetch locked video URL from private event_videos/{eventId} on demand (with automatic access-key backfill for legacy purchases)
  const openUnlockedVideo = async (
    event: EventItem,
    purchase: VideoPurchase | null,
    userOverride?: User
  ) => {
    const activeUser = userOverride || currentUser;
    if (!activeUser) return;

    setOpeningEventId(event.id);
    try {
      const videoRef = doc(db, 'event_videos', event.id);
      let privateVideoUrl = '';

      try {
        const videoSnap = await getDoc(videoRef);
        if (videoSnap.exists()) {
          privateVideoUrl = String(videoSnap.data()?.videoUrl || '').trim();
        }
      } catch (readErr: any) {
        // Legacy buyer support: if they already have a valid video_purchases record from before
        // video_access keys were introduced, create their deterministic access key and retry once.
        if (purchase && purchase.userId === activeUser.uid) {
          const accessDocId = `${activeUser.uid}_${event.id}`;
          await setDoc(doc(db, 'video_access', accessDocId), {
            userId: activeUser.uid,
            videoId: event.id,
            purchaseId: purchase.id,
            createdAt: serverTimestamp(),
          });
          const retrySnap = await getDoc(videoRef);
          if (retrySnap.exists()) {
            privateVideoUrl = String(retrySnap.data()?.videoUrl || '').trim();
          }
        } else {
          throw readErr;
        }
      }

      setActivePurchaseForPlayer(purchase);
      setActivePlayableVideo(buildPlayableData(event, privateVideoUrl));
    } catch (err: any) {
      console.error('Error loading protected event video:', err);
      handleFirestoreError(err, 'get', `event_videos/${event.id}`);
      setNotice({
        type: 'error',
        message: 'Could not verify video access right now. Please refresh or sign in again.'
      });
    } finally {
      setOpeningEventId(null);
    }
  };

  // 4. Handle Unlock Completed Event Video (₹9)
  const handleUnlockCompletedEvent = (event: EventItem) => {
    if (openingEventId === event.id) return;

    // If already unlocked with this Gmail, fetch private URL and play
    if (isEventUnlocked(event.id)) {
      const purchase = getPurchaseForEvent(event.id) || null;
      void openUnlockedVideo(event, purchase);
      return;
    }

    // MANDATORY REQUIREMENT: Sign in with Google option must pop up first!
    if (!currentUser) {
      setTargetEventForUnlock(event);
      setShowAuthModal(true);
      return;
    }

    // User is logged in, initiate ₹9 payment via Razorpay
    proceedToRazorpayForEvent(event, currentUser);
  };

  // Callback when user signs in with Google inside the modal
  const handleGoogleAuthSuccess = (user: User) => {
    setCurrentUser(user);
    if (targetEventForUnlock) {
      const target = targetEventForUnlock;
      setTargetEventForUnlock(null);
      setTimeout(() => {
        proceedToRazorpayForEvent(target, user);
      }, 300);
    }
  };

  // 5. Razorpay payment execution for the completed event video
  const proceedToRazorpayForEvent = (event: EventItem, user: User) => {
    setProcessingEventId(event.id);
    setNotice(null);

    initiateRazorpayPayment({
      amount: 900, // ₹9.00 in paise
      currency: 'INR',
      name: 'AskXpert Event Recordings',
      description: `Unlock Recording: ${event.title} (₹9)`,
      prefill: {
        name: user.displayName || 'Learner',
        email: user.email || '',
      },
      notes: {
        eventId: event.id,
        eventTitle: event.title,
        userId: user.uid,
        userEmail: user.email || '',
      },
      theme: {
        color: '#064e3b',
      },
      onSuccess: async (paymentId: string) => {
        try {
          // Requirement: "in database each payment for each videos should be stored separately"
          const purchaseDocId = `vp_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
          const purchaseRef = doc(db, 'video_purchases', purchaseDocId);
          const accessDocId = `${user.uid}_${event.id}`;
          const accessRef = doc(db, 'video_access', accessDocId);

          const purchasePayload: VideoPurchase = {
            id: purchaseDocId,
            userId: user.uid,
            userEmail: user.email || '',
            userName: user.displayName || 'Google User',
            videoId: event.id, // Stored separately per completed event!
            videoTitle: event.title,
            amount: 9,
            currency: 'INR',
            razorpayPaymentId: paymentId,
            status: 'verified',
            createdAt: serverTimestamp(),
            purchasedAt: new Date().toISOString(),
          };

          // Atomically create both the individual purchase receipt and the deterministic video_access key
          const batch = writeBatch(db);
          batch.set(purchaseRef, purchasePayload);
          batch.set(accessRef, {
            userId: user.uid,
            videoId: event.id,
            purchaseId: purchaseDocId,
            createdAt: serverTimestamp(),
          });
          await batch.commit();

          // Update local purchases immediately
          setPurchases((prev) => [purchasePayload, ...prev]);
          setProcessingEventId(null);

          // Set celebration notice
          setNotice({
            type: 'success',
            message: `Payment of ₹9.00 received via Razorpay (Txn: ${paymentId})! Event recording is now unlocked.`
          });

          // Fetch the locked video URL and open the video player automatically
          await openUnlockedVideo(event, purchasePayload, user);
        } catch (err: any) {
          console.error('Error saving event video purchase:', err);
          handleFirestoreError(err, 'write', `video_purchases/${event.id}`);
          setNotice({
            type: 'error',
            message: 'Payment received via Razorpay, but saving your receipt failed. Support ID: ' + paymentId
          });
          setProcessingEventId(null);
        }
      },
      onDismiss: () => {
        setProcessingEventId(null);
      },
      onError: (errMsg: string) => {
        setProcessingEventId(null);
        setNotice({
          type: 'error',
          message: errMsg || 'Payment was cancelled or failed.'
        });
      }
    });
  };

  const handleSignOut = async () => {
    try {
      await signOut(auth);
      setNotice({
        type: 'success',
        message: 'Signed out successfully from this device.'
      });
    } catch (err) {
      console.error('Sign out error:', err);
    }
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const processFile = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      setError('Please upload an image file (PNG, JPG, WebP).');
      return;
    }
    const reader = new FileReader();
    reader.onload = async (event) => {
      const result = event.target?.result as string;
      if (result) {
        try {
          const compressed = await compressImage(result);
          setPoster(compressed);
        } catch (err) {
          console.error("Error compressing image:", err);
          setPoster(result);
        }
      }
    };
    reader.readAsDataURL(file);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      await processFile(e.dataTransfer.files[0]);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      await processFile(e.target.files[0]);
    }
  };

  const handleAddEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!title.trim() || !description.trim() || !date.trim() || !venue.trim()) {
      setError('Please fill in all required fields (Title, Description, Date, Venue).');
      return;
    }

    try {
      const cleanVideoUrl = videoUrl.trim().slice(0, 1000);
      const newEventRef = doc(collection(db, 'events'));
      const newEvent = {
        title: title.trim(),
        description: description.trim(),
        type,
        date: date.trim(),
        time: time.trim(),
        venue: venue.trim(),
        speaker: speaker.trim() || null,
        speakerTitle: speakerTitle.trim() || null,
        category: category,
        poster: poster.trim() || null,
        hasVideo: Boolean(cleanVideoUrl),
        duration: duration.trim() || '45 mins',
        createdAt: serverTimestamp()
      };

      const batch = writeBatch(db);
      batch.set(newEventRef, newEvent);
      if (cleanVideoUrl) {
        batch.set(doc(db, 'event_videos', newEventRef.id), {
          eventId: newEventRef.id,
          videoUrl: cleanVideoUrl,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      setSuccess('Event added successfully! Video link stored privately.');
      
      setTitle('');
      setDescription('');
      setType('active');
      setDate('');
      setTime('');
      setVenue('');
      setSpeaker('');
      setSpeakerTitle('');
      setCategory('Interactive Talk');
      setPoster('');
      setVideoUrl('');
      setDuration('45 mins');
      
      setTimeout(() => {
        setShowAddForm(false);
        setSuccess(null);
      }, 1000);
    } catch (err: any) {
      console.error("Error adding event:", err);
      setError(err.message || 'Failed to add event to database.');
    }
  };

  // Open Quick Edit modal and fetch the current private URL from event_videos/{eventId}
  const openEditVideoModal = async (event: EventItem) => {
    setEditingEventForVideo(event);
    setQuickDuration(event.duration || '45 mins');
    setQuickVideoUrl(event.videoUrl || '');
    setLoadingEditVideoUrl(true);
    try {
      const videoSnap = await getDoc(doc(db, 'event_videos', event.id));
      if (videoSnap.exists()) {
        setQuickVideoUrl(String(videoSnap.data()?.videoUrl || ''));
      }
    } catch (err) {
      console.error('Error loading private video URL for edit:', err);
      handleFirestoreError(err, 'get', `event_videos/${event.id}`);
    } finally {
      setLoadingEditVideoUrl(false);
    }
  };

  const handleUpdateVideoUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEventForVideo) return;
    setSavingVideoUrl(true);
    try {
      const eventRef = doc(db, 'events', editingEventForVideo.id);
      const videoRef = doc(db, 'event_videos', editingEventForVideo.id);
      const cleanDuration = quickDuration.trim() || '45 mins';
      const cleanUrl = quickVideoUrl.trim().slice(0, 1000);

      const batch = writeBatch(db);
      batch.set(videoRef, {
        eventId: editingEventForVideo.id,
        videoUrl: cleanUrl,
        updatedAt: serverTimestamp(),
      });
      batch.update(eventRef, {
        duration: cleanDuration,
        hasVideo: Boolean(cleanUrl),
        videoUrl: deleteField(),
      });
      await batch.commit();

      setNotice({
        type: 'success',
        message: `Locked video link and duration (${cleanDuration}) updated for "${editingEventForVideo.title}".`
      });
      setEditingEventForVideo(null);
    } catch (err: any) {
      console.error('Error updating video details:', err);
      handleFirestoreError(err, 'write', `event_videos/${editingEventForVideo.id}`);
      setNotice({
        type: 'error',
        message: 'Failed to update video details: ' + (err.message || String(err))
      });
    } finally {
      setSavingVideoUrl(false);
    }
  };

  // Organizer-only one-click migration: moves legacy public videoUrl fields into locked event_videos and backfills video_access keys
  const legacyExposedEvents = events.filter(
    (ev) => typeof ev.videoUrl === 'string' && ev.videoUrl.trim() !== ''
  );

  const handleMigrateLegacyVideoUrls = async () => {
    if (!isOrganizer || migratingVideos) return;
    setMigratingVideos(true);
    setNotice(null);

    try {
      let movedEvents = 0;
      const eventsToClean = events.filter((ev) => ev.videoUrl !== undefined);

      // 1. Move any public videoUrl out of /events/{id} into /event_videos/{id} and remove the public field
      const EVENT_CHUNK = 200;
      for (let start = 0; start < eventsToClean.length; start += EVENT_CHUNK) {
        const batch = writeBatch(db);
        const chunk = eventsToClean.slice(start, start + EVENT_CHUNK);
        for (const ev of chunk) {
          const cleanUrl = typeof ev.videoUrl === 'string' ? ev.videoUrl.trim().slice(0, 1000) : '';
          if (cleanUrl) {
            batch.set(doc(db, 'event_videos', ev.id), {
              eventId: ev.id,
              videoUrl: cleanUrl,
              updatedAt: serverTimestamp(),
            });
            movedEvents++;
          }
          batch.update(doc(db, 'events', ev.id), {
            hasVideo: Boolean(cleanUrl || ev.hasVideo),
            videoUrl: deleteField(),
          });
        }
        await batch.commit();
      }

      // 2. Backfill /video_access/{userId}_{videoId} for all existing buyers in video_purchases
      const purchasesSnap = await getDocs(collection(db, 'video_purchases'));
      const accessMap = new Map<string, { userId: string; videoId: string; purchaseId: string; createdAt: Timestamp }>();

      purchasesSnap.forEach((pDoc) => {
        const data = pDoc.data();
        const uid = String(data.userId || '').trim();
        const vid = String(data.videoId || '').trim();
        const amount = data.amount;
        if (!uid || !vid || amount !== 9) return;
        const accessId = `${uid}_${vid}`;
        if (accessId.length > 128 || !/^[a-zA-Z0-9_.@-]+$/.test(accessId)) return;
        const createdAt = data.createdAt instanceof Timestamp ? data.createdAt : Timestamp.now();
        accessMap.set(accessId, {
          userId: uid,
          videoId: vid,
          purchaseId: pDoc.id,
          createdAt,
        });
      });

      const accessEntries = Array.from(accessMap.entries());
      const ACCESS_CHUNK = 400;
      for (let start = 0; start < accessEntries.length; start += ACCESS_CHUNK) {
        const batch = writeBatch(db);
        const chunk = accessEntries.slice(start, start + ACCESS_CHUNK);
        for (const [accessId, payload] of chunk) {
          batch.set(doc(db, 'video_access', accessId), payload);
        }
        await batch.commit();
      }

      setNotice({
        type: 'success',
        message: `Locked ${movedEvents} video link${movedEvents === 1 ? '' : 's'} into private storage and synced ${accessEntries.length} buyer access key${accessEntries.length === 1 ? '' : 's'}.`
      });
    } catch (err: any) {
      console.error('Error migrating legacy video URLs:', err);
      handleFirestoreError(err, 'write', 'event_videos');
      setNotice({
        type: 'error',
        message: 'Failed to lock legacy video links: ' + (err.message || String(err))
      });
    } finally {
      setMigratingVideos(false);
    }
  };

  // Organizer-only one-click CSV backup of all video_purchases
  const handleExportPurchasesCsv = async () => {
    if (!isOrganizer || exportingCsv) return;
    setExportingCsv(true);
    setNotice(null);
    try {
      const snapshot = await getDocs(collection(db, 'video_purchases'));
      if (snapshot.empty) {
        setNotice({
          type: 'error',
          message: 'No payment records found in video_purchases to export yet.'
        });
        return;
      }

      const records = snapshot.docs.map((docSnap) => {
        const data = docSnap.data();
        const purchasedAtIso =
          data.purchasedAt ||
          (data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : '');
        return {
          id: docSnap.id,
          purchasedAt: purchasedAtIso,
          userName: data.userName || '',
          userEmail: data.userEmail || '',
          userId: data.userId || '',
          videoId: data.videoId || '',
          videoTitle: data.videoTitle || '',
          amount: data.amount ?? 9,
          currency: data.currency || 'INR',
          razorpayPaymentId: data.razorpayPaymentId || '',
          status: data.status || 'verified',
        };
      });

      // Sort newest first
      records.sort((a, b) => (b.purchasedAt || '').localeCompare(a.purchasedAt || ''));

      const escapeCsvCell = (value: unknown): string => {
        const raw = String(value ?? '');
        // Guard against spreadsheet formula injection
        const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
        return `"${safe.replace(/"/g, '""')}"`;
      };

      const headers = [
        'Purchase ID',
        'Purchased At (ISO)',
        'Buyer Name',
        'Buyer Email',
        'User UID',
        'Video ID',
        'Video Title',
        'Amount',
        'Currency',
        'Razorpay Payment ID',
        'Status',
      ];

      const csvLines = [
        headers.map(escapeCsvCell).join(','),
        ...records.map((r) =>
          [
            r.id,
            r.purchasedAt,
            r.userName,
            r.userEmail,
            r.userId,
            r.videoId,
            r.videoTitle,
            r.amount,
            r.currency,
            r.razorpayPaymentId,
            r.status,
          ]
            .map(escapeCsvCell)
            .join(',')
        ),
      ];

      const csvContent = '\uFEFF' + csvLines.join('\r\n');
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const dateTag = new Date().toISOString().slice(0, 10);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `askxpert-video-purchases-${dateTag}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      setNotice({
        type: 'success',
        message: `Downloaded CSV backup with ${records.length} payment record${records.length === 1 ? '' : 's'}.`
      });
    } catch (err: any) {
      console.error('Error exporting video purchases CSV:', err);
      handleFirestoreError(err, 'list', 'video_purchases');
      setNotice({
        type: 'error',
        message: 'Failed to export payment backup: ' + (err.message || String(err))
      });
    } finally {
      setExportingCsv(false);
    }
  };

  // Organizer-only one-click CSV restore of video_purchases
  const handleRestorePurchasesCsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset input so selecting the same file again still triggers onChange
    e.target.value = '';
    if (!file || !isOrganizer || restoringCsv) return;

    setRestoringCsv(true);
    setNotice(null);

    try {
      const rawText = await file.text();
      const text = rawText.replace(/^\uFEFF/, '');

      // RFC-4180 CSV parser supporting quoted fields, embedded commas, escaped quotes, and CRLF/LF
      const parseCsv = (input: string): string[][] => {
        const rows: string[][] = [];
        let row: string[] = [];
        let field = '';
        let inQuotes = false;

        for (let i = 0; i < input.length; i++) {
          const ch = input[i];
          if (inQuotes) {
            if (ch === '"') {
              if (input[i + 1] === '"') {
                field += '"';
                i++;
              } else {
                inQuotes = false;
              }
            } else {
              field += ch;
            }
          } else {
            if (ch === '"') {
              inQuotes = true;
            } else if (ch === ',') {
              row.push(field);
              field = '';
            } else if (ch === '\r') {
              if (input[i + 1] === '\n') i++;
              row.push(field);
              rows.push(row);
              row = [];
              field = '';
            } else if (ch === '\n') {
              row.push(field);
              rows.push(row);
              row = [];
              field = '';
            } else {
              field += ch;
            }
          }
        }
        if (field.length > 0 || row.length > 0) {
          row.push(field);
          rows.push(row);
        }
        return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
      };

      const rows = parseCsv(text);
      if (rows.length < 2) {
        setNotice({
          type: 'error',
          message: 'CSV file is empty or has no payment rows to restore.'
        });
        return;
      }

      // Normalize header names so matching works reliably
      const normalizeHeader = (h: string) => h.trim().toLowerCase();
      const headerIndex = new Map<string, number>();
      rows[0].forEach((h, idx) => headerIndex.set(normalizeHeader(h), idx));

      const colIdx = {
        id: headerIndex.get('purchase id'),
        purchasedAt: headerIndex.get('purchased at (iso)') ?? headerIndex.get('purchased at'),
        userName: headerIndex.get('buyer name'),
        userEmail: headerIndex.get('buyer email'),
        userId: headerIndex.get('user uid'),
        videoId: headerIndex.get('video id'),
        videoTitle: headerIndex.get('video title'),
        currency: headerIndex.get('currency'),
        razorpayPaymentId: headerIndex.get('razorpay payment id'),
        status: headerIndex.get('status'),
      };

      if (
        colIdx.userId === undefined ||
        colIdx.userEmail === undefined ||
        colIdx.videoId === undefined ||
        colIdx.videoTitle === undefined ||
        colIdx.razorpayPaymentId === undefined
      ) {
        setNotice({
          type: 'error',
          message: 'Invalid backup CSV format. Please upload a CSV exported from the Backup CSV button.'
        });
        return;
      }

      // Undo spreadsheet formula-injection prefix if added on export
      const unescapeCell = (val?: string): string => {
        const trimmed = (val ?? '').trim();
        if (trimmed.length >= 2 && trimmed[0] === "'" && /^[=+\-@\t\r]/.test(trimmed[1])) {
          return trimmed.slice(1);
        }
        return trimmed;
      };

      const validRecords: Array<{ docId: string; payload: Record<string, any> }> = [];
      let skippedCount = 0;

      for (let i = 1; i < rows.length; i++) {
        const row = rows[i];
        const rawId = colIdx.id !== undefined ? unescapeCell(row[colIdx.id]) : '';
        const userId = unescapeCell(row[colIdx.userId]).slice(0, 128);
        const userEmail = unescapeCell(row[colIdx.userEmail]).slice(0, 150);
        const userName = colIdx.userName !== undefined ? unescapeCell(row[colIdx.userName]).slice(0, 150) : 'Google User';
        const videoId = unescapeCell(row[colIdx.videoId]).slice(0, 100);
        const videoTitle = unescapeCell(row[colIdx.videoTitle]).slice(0, 200);
        const razorpayPaymentId = unescapeCell(row[colIdx.razorpayPaymentId]).slice(0, 100);
        const currency = (colIdx.currency !== undefined ? unescapeCell(row[colIdx.currency]) : '') || 'INR';
        const rawStatus = colIdx.status !== undefined ? unescapeCell(row[colIdx.status]) : 'verified';
        const status: 'verified' | 'completed' = rawStatus === 'completed' ? 'completed' : 'verified';
        const rawPurchasedAt = colIdx.purchasedAt !== undefined ? unescapeCell(row[colIdx.purchasedAt]) : '';

        if (!userId || !userEmail || !videoId || !videoTitle || !razorpayPaymentId) {
          skippedCount++;
          continue;
        }

        // Sanitize document ID to match Firestore rule isValidId: ^[a-zA-Z0-9_.@\-]+$ (max 128 chars)
        let docId = rawId.replace(/[^a-zA-Z0-9_.@-]/g, '').slice(0, 128);
        if (!docId) {
          docId = `vp_restore_${razorpayPaymentId.replace(/[^a-zA-Z0-9_.@-]/g, '')}_${videoId.replace(/[^a-zA-Z0-9_.@-]/g, '')}`.slice(0, 128);
        }

        const parsedDate = rawPurchasedAt ? new Date(rawPurchasedAt) : null;
        const hasValidDate = Boolean(parsedDate && !isNaN(parsedDate.getTime()));
        const purchasedAtIso = hasValidDate ? parsedDate!.toISOString() : new Date().toISOString();
        const createdAtTimestamp = hasValidDate
          ? Timestamp.fromDate(parsedDate!)
          : Timestamp.now();

        validRecords.push({
          docId,
          payload: {
            id: docId,
            userId,
            userEmail,
            userName: userName || 'Google User',
            videoId,
            videoTitle,
            amount: 9,
            currency,
            razorpayPaymentId,
            status,
            createdAt: createdAtTimestamp,
            purchasedAt: purchasedAtIso,
          },
        });
      }

      if (validRecords.length === 0) {
        setNotice({
          type: 'error',
          message: 'No valid payment records were found in the uploaded CSV.'
        });
        return;
      }

      // Commit in Firestore write batches of up to 200 records (each writes video_purchases + video_access)
      const CHUNK_SIZE = 200;
      for (let start = 0; start < validRecords.length; start += CHUNK_SIZE) {
        const batch = writeBatch(db);
        const chunk = validRecords.slice(start, start + CHUNK_SIZE);
        const accessWritesInChunk = new Map<string, { userId: string; videoId: string; purchaseId: string; createdAt: Timestamp }>();

        for (const record of chunk) {
          batch.set(doc(db, 'video_purchases', record.docId), record.payload);
          const accessId = `${record.payload.userId}_${record.payload.videoId}`;
          if (accessId.length <= 128 && /^[a-zA-Z0-9_.@-]+$/.test(accessId)) {
            accessWritesInChunk.set(accessId, {
              userId: record.payload.userId,
              videoId: record.payload.videoId,
              purchaseId: record.docId,
              createdAt: record.payload.createdAt,
            });
          }
        }

        for (const [accessId, accessPayload] of accessWritesInChunk.entries()) {
          batch.set(doc(db, 'video_access', accessId), accessPayload);
        }

        await batch.commit();
      }

      setNotice({
        type: 'success',
        message: `Restored ${validRecords.length} payment record${validRecords.length === 1 ? '' : 's'} immediately — users now have their video access back.${skippedCount > 0 ? ` (${skippedCount} incomplete row${skippedCount === 1 ? '' : 's'} skipped.)` : ''}`
      });
    } catch (err: any) {
      console.error('Error restoring video purchases from CSV:', err);
      handleFirestoreError(err, 'write', 'video_purchases');
      setNotice({
        type: 'error',
        message: 'Failed to restore from CSV: ' + (err.message || String(err))
      });
    } finally {
      setRestoringCsv(false);
    }
  };



  // Helper to parse event date strings into epoch milliseconds for accurate sorting
  const parseEventDateToMillis = (dateStr?: string, fallbackTimestamp?: any): number => {
    if (dateStr && typeof dateStr === 'string') {
      const trimmed = dateStr.trim();
      const parsed = Date.parse(trimmed);
      if (!isNaN(parsed)) {
        return parsed;
      }
      // Support DD/MM/YYYY or DD-MM-YYYY formats commonly used in India
      const ddmmyyyy = trimmed.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})/);
      if (ddmmyyyy) {
        const day = parseInt(ddmmyyyy[1], 10);
        const month = parseInt(ddmmyyyy[2], 10) - 1;
        const year = parseInt(ddmmyyyy[3], 10);
        const d = new Date(year, month, day);
        if (!isNaN(d.getTime())) return d.getTime();
      }
    }

    if (fallbackTimestamp) {
      if (typeof fallbackTimestamp.toMillis === 'function') {
        return fallbackTimestamp.toMillis();
      }
      if (typeof fallbackTimestamp.toDate === 'function') {
        return fallbackTimestamp.toDate().getTime();
      }
      if (fallbackTimestamp.seconds) {
        return fallbackTimestamp.seconds * 1000;
      }
      const createdParsed = Date.parse(String(fallbackTimestamp));
      if (!isNaN(createdParsed)) return createdParsed;
    }

    return 0;
  };

  const activeEvents = events.filter(e => e.type === 'active' || e.type === 'upcoming');
  
  // Requirement: "The completed events should be sorted in ascending order of date concluded"
  const pastEvents = [...events]
    .filter(e => e.type === 'past')
    .sort((a, b) => {
      const timeA = parseEventDateToMillis(a.date, a.createdAt);
      const timeB = parseEventDateToMillis(b.date, b.createdAt);
      if (timeA !== timeB) {
        return timeA - timeB; // Ascending order (oldest/earliest concluded to latest)
      }
      return (a.title || '').localeCompare(b.title || '');
    });

  return (
    <div id="events-dashboard-container" className="w-full space-y-10">
      
      {/* ============================================================ */}
      {/* TOP USER BAR: GOOGLE AUTH STATUS ON THIS DEVICE              */}
      {/* ============================================================ */}
      <div className="bg-white/80 border border-emerald-950/10 rounded-2xl p-4 md:p-5 shadow-sm backdrop-blur-md flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center space-x-3 w-full sm:w-auto">
          {currentUser ? (
            <div className="flex items-center space-x-3">
              {currentUser.photoURL ? (
                <img
                  src={currentUser.photoURL}
                  alt={currentUser.displayName || 'Google Profile'}
                  className="w-10 h-10 rounded-full border-2 border-emerald-800/20 shadow-sm"
                />
              ) : (
                <div className="w-10 h-10 rounded-full bg-emerald-900/10 border border-emerald-900/20 flex items-center justify-center text-emerald-900 font-bold">
                  {(currentUser.displayName || currentUser.email || 'G')[0].toUpperCase()}
                </div>
              )}
              <div>
                <div className="flex items-center space-x-1.5">
                  <span className="text-xs font-display font-bold text-emerald-950">
                    {currentUser.displayName || 'Google User'}
                  </span>
                  <span className="bg-emerald-100 text-emerald-900 text-[9px] font-mono font-bold px-2 py-0.5 rounded-full flex items-center space-x-1">
                    <CheckCircle className="w-2.5 h-2.5 text-emerald-700" />
                    <span>Logged In on Device</span>
                  </span>
                </div>
                <p className="text-[11px] font-mono text-emerald-900/70 truncate max-w-[220px]">
                  {currentUser.email}
                </p>
              </div>
            </div>
          ) : (
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 rounded-full bg-emerald-950/5 border border-emerald-950/10 flex items-center justify-center text-emerald-900/60">
                <UserIcon className="w-5 h-5" />
              </div>
              <div>
                <span className="text-xs font-display font-bold text-emerald-950">
                  Guest Visitor
                </span>
                <p className="text-[11px] text-emerald-900/60 font-sans">
                  Sign in with Google to unlock completed event recordings for ₹9
                </p>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center space-x-2.5 w-full sm:w-auto justify-end">
          {currentUser ? (
            <>
              {/* Unlocked video badge */}
              <button
                type="button"
                onClick={() => setShowPurchasesDrawer(true)}
                className="inline-flex items-center space-x-1.5 text-xs font-mono font-bold text-emerald-900 bg-emerald-100/80 hover:bg-emerald-200 border border-emerald-800/20 px-3 py-1.5 rounded-xl transition-all cursor-pointer shadow-sm active:scale-95"
                title="View your database purchase records"
              >
                <CheckCircle className="w-3.5 h-3.5 text-emerald-700" />
                <span>
                  {purchases.length} Recording{purchases.length === 1 ? '' : 's'} Unlocked
                </span>
              </button>

              {/* View Receipts Button */}
              <button
                type="button"
                onClick={() => setShowPurchasesDrawer(true)}
                className="inline-flex items-center space-x-1.5 text-xs font-mono font-semibold text-emerald-950 bg-emerald-950/5 hover:bg-emerald-950/10 border border-emerald-950/10 px-3 py-1.5 rounded-xl transition-colors cursor-pointer"
              >
                <Receipt className="w-3.5 h-3.5 text-emerald-800" />
                <span>Receipts</span>
              </button>

              {/* Sign out */}
              <button
                type="button"
                onClick={handleSignOut}
                className="p-1.5 text-emerald-900/60 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                title="Sign out from this device"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => {
                setTargetEventForUnlock(null);
                setShowAuthModal(true);
              }}
              className="py-2 px-3.5 bg-white hover:bg-emerald-50 text-emerald-950 border border-emerald-950/20 hover:border-emerald-800 rounded-xl font-display font-bold text-xs uppercase tracking-wider flex items-center space-x-2 transition-all cursor-pointer shadow-sm active:scale-95"
            >
              {/* Google G Logo */}
              <svg className="w-4 h-4" viewBox="0 0 24 24">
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
              <span>Sign In with Google</span>
            </button>
          )}

          {/* Organizer Actions: Backup CSV, Restore CSV & Add Event */}
          {isOrganizer && (
            <>
              <input
                ref={restoreFileInputRef}
                type="file"
                accept=".csv,text/csv"
                onChange={handleRestorePurchasesCsv}
                className="hidden"
              />

              <button
                type="button"
                onClick={handleExportPurchasesCsv}
                disabled={exportingCsv || restoringCsv}
                className="p-2 bg-white text-emerald-950 border border-emerald-950/20 rounded-xl hover:bg-emerald-50 transition-colors cursor-pointer text-xs font-mono font-bold flex items-center space-x-1.5 shadow-sm disabled:opacity-50"
                title="Download CSV backup of all video payment records"
              >
                <Download className="w-3.5 h-3.5 text-emerald-800" />
                <span className="hidden sm:inline">{exportingCsv ? 'Exporting...' : 'Backup CSV'}</span>
              </button>

              <button
                type="button"
                onClick={() => restoreFileInputRef.current?.click()}
                disabled={restoringCsv || exportingCsv}
                className="p-2 bg-emerald-50 text-emerald-950 border border-emerald-800/25 rounded-xl hover:bg-emerald-100 transition-colors cursor-pointer text-xs font-mono font-bold flex items-center space-x-1.5 shadow-sm disabled:opacity-50"
                title="Upload a backup CSV to immediately restore users' unlocked video access"
              >
                <Upload className="w-3.5 h-3.5 text-emerald-800" />
                <span className="hidden sm:inline">{restoringCsv ? 'Restoring...' : 'Restore CSV'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowLeakTracer(true)}
                className="p-2 bg-white text-emerald-950 border border-emerald-950/20 rounded-xl hover:bg-emerald-50 transition-colors cursor-pointer text-xs font-mono font-bold flex items-center space-x-1.5 shadow-sm"
                title="Decode hidden forensic dot pattern from a leaked recording to identify the buyer"
              >
                <ScanSearch className="w-3.5 h-3.5 text-emerald-800" />
                <span className="hidden sm:inline">Trace Leak</span>
              </button>

              {legacyExposedEvents.length > 0 && (
                <button
                  type="button"
                  onClick={handleMigrateLegacyVideoUrls}
                  disabled={migratingVideos}
                  className="p-2 bg-amber-100 text-amber-950 border border-amber-400/70 rounded-xl hover:bg-amber-200 transition-colors cursor-pointer text-xs font-mono font-bold flex items-center space-x-1.5 shadow-sm disabled:opacity-50"
                  title="Move public video URLs from existing events into locked event_videos storage"
                >
                  <Lock className="w-3.5 h-3.5 text-amber-800" />
                  <span className="hidden sm:inline">
                    {migratingVideos ? 'Locking...' : `Lock ${legacyExposedEvents.length} Link${legacyExposedEvents.length === 1 ? '' : 's'}`}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowAddForm(!showAddForm)}
                className="p-2 bg-emerald-950 text-white rounded-xl hover:bg-emerald-900 transition-colors cursor-pointer text-xs flex items-center space-x-1"
                title="Create Event"
              >
                <Plus className="w-4 h-4" />
                <span className="hidden sm:inline">Add Event</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Notifications / Feedback Bar */}
      <AnimatePresence>
        {notice && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className={`p-4 rounded-xl text-xs flex items-center justify-between border ${
              notice.type === 'success'
                ? 'bg-emerald-100/90 border-emerald-300 text-emerald-950 font-medium'
                : 'bg-rose-50 border-rose-200 text-rose-900 font-medium'
            }`}
          >
            <div className="flex items-center space-x-2">
              {notice.type === 'success' ? (
                <CheckCircle className="w-4 h-4 text-emerald-700 flex-shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0" />
              )}
              <span>{notice.message}</span>
            </div>
            <button
              onClick={() => setNotice(null)}
              className="text-xs font-bold underline ml-3 cursor-pointer"
            >
              Dismiss
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Admin: Create Event Form (Only visible to organizers) */}
      <AnimatePresence>
        {isOrganizer && showAddForm && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.3 }}
            className="overflow-hidden"
          >
            <div className="p-5 md:p-8 rounded-xl border-2 border-dashed border-emerald-950/20 bg-emerald-950/[0.02] shadow-sm space-y-6">
              <div className="flex items-center justify-between pb-3 border-b border-emerald-950/5">
                <div className="flex items-center space-x-2">
                  <Layers className="w-4 h-4 text-emerald-900" />
                  <span className="text-xs md:text-sm font-mono font-bold text-emerald-950 uppercase tracking-wider">
                    Create Event Announcement
                  </span>
                </div>
                <button 
                  onClick={() => setShowAddForm(false)} 
                  className="text-emerald-950/60 hover:text-emerald-950 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {error && (
                <div className="flex items-start space-x-2 p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 text-xs">
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {success && (
                <div className="flex items-start space-x-2 p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 text-xs">
                  <CheckCircle className="w-4 h-4 mt-0.5 shrink-0" />
                  <span>{success}</span>
                </div>
              )}

              <form onSubmit={handleAddEvent} className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs md:text-sm text-emerald-950">
                <div className="md:col-span-2 flex flex-col space-y-1">
                  <span className="font-mono text-xs text-emerald-950/60">Event Title *</span>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. AskXpert #6: Engineering Resilient Microservices"
                    className="px-3 py-2 border border-emerald-950/10 rounded-lg bg-[#FAF9F5] focus:outline-none focus:border-emerald-950 font-sans"
                  />
                </div>

                <div className="md:col-span-2 flex flex-col space-y-1">
                  <span className="font-mono text-xs text-emerald-950/60">Description *</span>
                  <textarea
                    required
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="A descriptive paragraph outlining topics, key takeaways, etc."
                    className="px-3 py-2 border border-emerald-950/10 rounded-lg bg-[#FAF9F5] focus:outline-none focus:border-emerald-950 font-sans resize-none"
                  />
                </div>

                <div className="flex flex-col space-y-1">
                  <span className="font-mono text-xs text-emerald-950/60">Event Status *</span>
                  <div className="grid grid-cols-2 gap-2">
                    {(['active', 'past'] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setType(t)}
                        className={`py-2 rounded-lg border text-xs font-mono capitalize transition-all cursor-pointer ${
                          type === t 
                            ? 'bg-emerald-950 border-emerald-950 text-[#FAF9F5] font-bold' 
                            : 'border-emerald-950/10 bg-[#FAF9F5] text-emerald-950/80 hover:bg-emerald-950/5'
                        }`}
                      >
                        {t === 'active' ? 'Active / Upcoming' : 'Completed / Past'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col space-y-1">
                  <span className="font-mono text-xs text-emerald-950/60">Theme / Genre *</span>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="px-3 py-2 border border-emerald-950/10 rounded-lg bg-[#FAF9F5] focus:outline-none focus:border-emerald-950 font-sans h-9 md:h-10"
                  >
                    {categories.map(c => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col space-y-1">
                  <span className="font-mono text-xs text-emerald-950/60">Date *</span>
                  <input
                    type="text"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    placeholder="e.g. July 24, 2026"
                    className="px-3 py-2 border border-emerald-950/10 rounded-lg bg-[#FAF9F5] focus:outline-none focus:border-emerald-950 font-sans"
                  />
                </div>

                <div className="flex flex-col space-y-1">
                  <span className="font-mono text-xs text-emerald-950/60">Time</span>
                  <input
                    type="text"
                    value={time}
                    onChange={(e) => setTime(e.target.value)}
                    placeholder="e.g. 5:30 PM IST"
                    className="px-3 py-2 border border-emerald-950/10 rounded-lg bg-[#FAF9F5] focus:outline-none focus:border-emerald-950 font-sans"
                  />
                </div>

                <div className="flex flex-col space-y-1">
                  <span className="font-mono text-xs text-emerald-950/60">Venue / Location *</span>
                  <input
                    type="text"
                    required
                    value={venue}
                    onChange={(e) => setVenue(e.target.value)}
                    placeholder="e.g. Seminar Hall, CEK or Google Meet"
                    className="px-3 py-2 border border-emerald-950/10 rounded-lg bg-[#FAF9F5] focus:outline-none focus:border-emerald-950 font-sans"
                  />
                </div>

                <div className="flex flex-col space-y-1">
                  <span className="font-mono text-xs text-emerald-950/60">Speaker Name</span>
                  <input
                    type="text"
                    value={speaker}
                    onChange={(e) => setSpeaker(e.target.value)}
                    placeholder="e.g. Dr. Jane Doe"
                    className="px-3 py-2 border border-emerald-950/10 rounded-lg bg-[#FAF9F5] focus:outline-none focus:border-emerald-950 font-sans"
                  />
                </div>

                <div className="md:col-span-2 flex flex-col space-y-1">
                  <span className="font-mono text-xs text-emerald-950/60">Speaker Credentials / Designation</span>
                  <input
                    type="text"
                    value={speakerTitle}
                    onChange={(e) => setSpeakerTitle(e.target.value)}
                    placeholder="e.g. Lead Machine Learning Engineer at Meta"
                    className="px-3 py-2 border border-emerald-950/10 rounded-lg bg-[#FAF9F5] focus:outline-none focus:border-emerald-950 font-sans"
                  />
                </div>

                {/* If completed event: video recording link */}
                {type === 'past' && (
                  <div className="md:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-4 bg-emerald-900/5 p-3.5 rounded-xl border border-emerald-900/10">
                    <div className="flex flex-col space-y-1">
                      <span className="font-mono text-xs text-emerald-950 font-bold">
                        YouTube URL (Unlisted) or Video Stream (₹9 Paywall)
                      </span>
                      <input
                        type="text"
                        value={videoUrl}
                        onChange={(e) => setVideoUrl(e.target.value)}
                        placeholder="e.g. https://www.youtube.com/watch?v=... or youtu.be/..."
                        className="px-3 py-2 border border-emerald-950/15 rounded-lg bg-white focus:outline-none focus:border-emerald-950 font-sans text-xs"
                      />
                      <span className="text-[10px] text-emerald-800/70 font-mono">
                        Anti-share protected: Link is hidden, title click disabled & stamped with buyer's Gmail
                      </span>
                    </div>
                    <div className="flex flex-col space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs text-emerald-950 font-bold">
                          Recording Duration
                        </span>
                        <span className="text-[10px] font-mono text-emerald-900/60">
                          e.g. 45 mins
                        </span>
                      </div>
                      <input
                        type="text"
                        value={duration}
                        onChange={(e) => setDuration(e.target.value)}
                        placeholder="e.g. 45 mins or 1 hr 15 mins"
                        className="px-3 py-2 border border-emerald-950/15 rounded-lg bg-white focus:outline-none focus:border-emerald-950 font-sans text-xs"
                      />
                      <div className="flex flex-wrap gap-1 pt-1">
                        {['30m', '45 mins', '1 hr', '1 hr 15m', '1 hr 30m'].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setDuration(preset)}
                            className={`text-[10px] font-mono px-1.5 py-0.5 rounded border transition-colors cursor-pointer ${
                              duration === preset
                                ? 'bg-emerald-950 text-white border-emerald-950 font-bold'
                                : 'bg-white border-emerald-950/15 text-emerald-950/80 hover:bg-emerald-50'
                            }`}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* Poster Image Section */}
                <div className="md:col-span-2 flex flex-col space-y-2 border-t border-emerald-950/5 pt-4">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold text-emerald-950/80">Event Poster / Cover Image</span>
                    <div className="flex space-x-1 bg-emerald-950/5 p-0.5 rounded-lg border border-emerald-950/5 text-[10px] font-mono">
                      <button
                        type="button"
                        onClick={() => setPosterInputType('upload')}
                        className={`px-2 py-1 rounded transition-all cursor-pointer ${posterInputType === 'upload' ? 'bg-emerald-950 text-[#FAF9F5] font-bold' : 'text-emerald-950/60 hover:text-emerald-950'}`}
                      >
                        File Upload
                      </button>
                      <button
                        type="button"
                        onClick={() => setPosterInputType('url')}
                        className={`px-2 py-1 rounded transition-all cursor-pointer ${posterInputType === 'url' ? 'bg-emerald-950 text-[#FAF9F5] font-bold' : 'text-emerald-950/60 hover:text-emerald-950'}`}
                      >
                        Image URL
                      </button>
                    </div>
                  </div>

                  {posterInputType === 'upload' ? (
                    <div className="flex flex-col md:flex-row gap-4 items-center">
                      <div
                        onDragEnter={handleDrag}
                        onDragOver={handleDrag}
                        onDragLeave={handleDrag}
                        onDrop={handleDrop}
                        className={`w-full h-32 border-2 border-dashed rounded-xl flex flex-col items-center justify-center p-4 text-center cursor-pointer select-none transition-all ${
                          dragActive
                            ? 'border-emerald-950 bg-emerald-950/10'
                            : 'border-emerald-950/15 bg-emerald-950/[0.01] hover:bg-emerald-950/[0.03]'
                        }`}
                        onClick={() => document.getElementById('poster-file-input')?.click()}
                      >
                        <input
                          id="poster-file-input"
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={handleFileChange}
                        />
                        <Upload className="w-6 h-6 text-emerald-900/60 mb-1" />
                        <span className="font-mono text-xs font-semibold text-emerald-950">
                          Drag & drop event poster
                        </span>
                        <span className="text-[10px] text-emerald-950/60 mt-0.5">
                          or click to browse from system
                        </span>
                      </div>

                      {poster && (
                        <div className="shrink-0 flex flex-col items-center space-y-1.5 relative">
                          <span className="font-mono text-[9px] text-emerald-950/60">Live Preview</span>
                          <div className="relative w-24 h-24 rounded-lg overflow-hidden border border-emerald-950/20 group">
                            <img
                              src={poster}
                              alt="Poster preview"
                              className="w-full h-full object-cover"
                              referrerPolicy="no-referrer"
                            />
                            <button
                              type="button"
                              onClick={() => setPoster('')}
                              className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white cursor-pointer"
                              title="Remove Poster"
                            >
                              <X className="w-5 h-5" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="flex gap-3 items-center">
                      <div className="flex-grow flex flex-col space-y-1">
                        <input
                          type="text"
                          value={poster}
                          onChange={(e) => setPoster(e.target.value)}
                          placeholder="e.g. https://images.unsplash.com/... or any static image link"
                          className="px-3 py-2 border border-emerald-950/10 rounded-lg bg-[#FAF9F5] focus:outline-none focus:border-emerald-950 font-sans"
                        />
                      </div>
                      {poster && (
                        <div className="shrink-0 relative w-10 h-10 rounded-lg overflow-hidden border border-emerald-950/10">
                          <img
                            src={poster}
                            alt="Poster preview"
                            className="w-full h-full object-cover"
                            referrerPolicy="no-referrer"
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="md:col-span-2 flex justify-end pt-3">
                  <button
                    type="submit"
                    className="px-5 py-2.5 bg-emerald-950 text-[#FAF9F5] font-mono text-xs font-semibold rounded-lg hover:bg-emerald-900 active:scale-98 transition-all cursor-pointer"
                  >
                    Submit Event Announcement
                  </button>
                </div>
              </form>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Loading state */}
      {loading && (
        <div className="flex flex-col items-center justify-center py-20 space-y-3">
          <div className="w-8 h-8 border-2 border-emerald-950/10 border-t-emerald-950 rounded-full animate-spin"></div>
          <span className="font-mono text-xs text-emerald-950/60">Synchronizing live events...</span>
        </div>
      )}

      {/* Empty State */}
      {!loading && events.length === 0 && (
        <div className="text-center py-16 border border-dashed border-emerald-950/15 rounded-2xl bg-emerald-950/[0.01] px-4">
          <Calendar className="w-10 h-10 text-emerald-950/30 mx-auto mb-3" />
          <h3 className="font-serif italic font-bold text-lg text-emerald-950/80">
            No Events Published
          </h3>
          <p className="text-xs text-emerald-950/60 max-w-sm mx-auto mt-1 mb-5">
            There are currently no active or completed events in the database.
          </p>
          {isOrganizer && (
            <button
              type="button"
              onClick={() => setShowAddForm(true)}
              className="inline-flex items-center space-x-1.5 px-4 py-2.5 bg-emerald-950 text-white font-mono text-xs font-bold rounded-xl cursor-pointer hover:bg-emerald-900 transition-colors shadow-sm"
            >
              <Plus className="w-4 h-4" />
              <span>Create First Event</span>
            </button>
          )}
        </div>
      )}

      {/* Main Content Layout */}
      {!loading && events.length > 0 && (
        <div className="space-y-12">
          
          {/* 1. ACTIVE / UPCOMING SESSIONS (GREEN AND WHITE CONTRAST) */}
          {activeEvents.length > 0 && (
            <div className="space-y-4">
              {/* Green & White Contrast Header Bar */}
              <div className="flex items-center justify-between bg-emerald-950 text-[#FAF9F5] px-5 py-3.5 rounded-2xl shadow-sm border border-emerald-900/60">
                <div className="flex items-center space-x-3">
                  <div className="relative flex items-center justify-center">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping absolute" />
                    <span className="w-2 h-2 rounded-full bg-emerald-300 relative" />
                  </div>
                  <div>
                    <span className="text-[10px] font-mono font-extrabold uppercase tracking-widest text-emerald-300 block">
                      Live Registration Open
                    </span>
                    <h3 className="font-serif italic font-bold text-xl md:text-2xl text-[#FAF9F5] leading-tight">
                      Active & Upcoming Events
                    </h3>
                  </div>
                </div>

                <div className="flex items-center space-x-2">
                  <span className="px-3 py-1 bg-white/10 border border-white/20 rounded-xl text-xs font-mono font-bold text-[#FAF9F5]">
                    {activeEvents.length} Active Session{activeEvents.length === 1 ? '' : 's'}
                  </span>
                </div>
              </div>

              {/* Active Events Cards in High-Contrast Green & White */}
              <div className="grid grid-cols-1 gap-6">
                {activeEvents.map((event) => (
                  <div
                    key={event.id}
                    className="relative rounded-2xl border-2 border-emerald-950 bg-emerald-950 text-[#FAF9F5] p-6 md:p-8 shadow-md select-none overflow-hidden group"
                  >
                    {/* Background Sparkle Watermark */}
                    <div className="absolute top-0 right-0 -mr-8 -mt-8 text-white/[0.04] pointer-events-none group-hover:scale-105 transition-transform duration-500">
                      <Sparkles className="w-48 h-48" />
                    </div>

                    <div className="relative z-10 grid grid-cols-1 md:grid-cols-12 gap-6 md:gap-8 items-center">
                      {event.poster && (
                        <div className="md:col-span-4 lg:col-span-3 shrink-0 flex flex-col space-y-3">
                          <div className="aspect-[3/4] w-full rounded-xl overflow-hidden border border-white/15 shadow-xl relative bg-black/20">
                            <img
                              src={event.poster}
                              alt={event.title}
                              className="w-full h-full object-cover group-hover:scale-102 transition-transform duration-500"
                              referrerPolicy="no-referrer"
                            />
                          </div>
                          <button
                            onClick={onRegisterClick}
                            className="w-full flex items-center justify-center space-x-2 px-4 py-3 rounded-xl bg-white text-emerald-950 font-mono text-xs font-black uppercase tracking-wider hover:bg-emerald-50 active:scale-95 transition-all shadow-md cursor-pointer select-none group/btn"
                          >
                            <span>Register Now</span>
                            <ArrowRight className="w-3.5 h-3.5 group-hover/btn:translate-x-1 transition-transform" />
                          </button>
                        </div>
                      )}

                      <div className={`${event.poster ? 'md:col-span-8 lg:col-span-9' : 'md:col-span-12'} flex flex-col justify-between gap-5`}>
                        <div className="space-y-3">
                          <div className="flex items-center space-x-2">
                            <span className="inline-block px-2.5 py-1 rounded-md bg-white/15 border border-white/20 font-mono text-[9px] font-bold uppercase tracking-widest text-emerald-200">
                              {event.category || 'Spotlight Session'}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-emerald-400/20 text-emerald-300 border border-emerald-400/30 text-[9px] font-mono font-bold">
                              OPEN FOR REGISTRATION
                            </span>
                          </div>

                          <h4 className="text-xl md:text-3xl font-serif italic font-bold tracking-tight text-white leading-tight">
                            {event.title}
                          </h4>

                          <p className="text-xs md:text-sm text-emerald-100/80 font-sans leading-relaxed">
                            {event.description}
                          </p>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 font-mono text-[11px] text-emerald-100/70 border-t border-white/10">
                            {event.speaker && (
                              <div className="flex items-center space-x-2 text-white">
                                <UserIcon className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                                <span>
                                  <strong className="text-white font-bold">{event.speaker}</strong>
                                  {event.speakerTitle && ` (${event.speakerTitle})`}
                                </span>
                              </div>
                            )}
                            <div className="flex items-center space-x-2 text-emerald-100">
                              <Calendar className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                              <span>{event.date} {event.time && `| ${event.time}`}</span>
                            </div>
                            <div className="flex items-center space-x-2 sm:col-span-2 text-emerald-100">
                              <MapPin className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                              <span>{event.venue}</span>
                            </div>
                          </div>
                        </div>

                        {!event.poster && (
                          <div className="pt-2">
                            <button
                              onClick={onRegisterClick}
                              className="inline-flex items-center space-x-2.5 px-6 py-3 rounded-xl bg-white text-emerald-950 font-mono text-xs font-black uppercase tracking-wider hover:bg-emerald-50 active:scale-95 transition-all shadow-md cursor-pointer select-none group/btn"
                            >
                              <span>Register Now</span>
                              <ArrowRight className="w-4 h-4 group-hover/btn:translate-x-1 transition-transform" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 2. COMPLETED EVENTS & SESSION RECORDINGS (₹9) */}
          <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between border-b border-emerald-950/10 pb-4 gap-2">
                <div>
                  <h3 className="font-serif italic font-bold text-2xl md:text-3xl text-emerald-950">
                    Completed Events & Video Recordings
                  </h3>
                  <p className="text-xs text-emerald-900/70 font-sans mt-0.5">
                    Watch official recordings of concluded AskXpert events.
                  </p>
                </div>

                {pastEvents.length > 0 && (
                  <div className="text-xs font-mono text-emerald-800 shrink-0">
                    {pastEvents.length} Concluded Event{pastEvents.length === 1 ? '' : 's'}
                  </div>
                )}
              </div>

            {pastEvents.length === 0 ? (
              <div className="p-8 text-center bg-white/70 border border-dashed border-emerald-950/15 rounded-2xl space-y-2">
                <Video className="w-8 h-8 text-emerald-900/40 mx-auto" />
                <h4 className="font-display font-bold text-sm text-emerald-950">
                  No completed event recordings archived yet
                </h4>
                <p className="text-xs text-emerald-900/60 max-w-md mx-auto">
                  Completed event sessions with YouTube recordings will appear here for attendees to unlock.
                </p>
                {isOrganizer && (
                  <button
                    type="button"
                    onClick={() => {
                      setType('past');
                      setShowAddForm(true);
                    }}
                    className="inline-flex items-center space-x-1.5 px-3.5 py-1.5 bg-emerald-950 text-white font-mono text-xs font-bold rounded-xl cursor-pointer hover:bg-emerald-900 transition-colors shadow-sm mt-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Completed Event Recording</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {pastEvents.map((event) => {
                  const unlocked = isEventUnlocked(event.id);
                  const canWatch = unlocked;
                  const purchase = getPurchaseForEvent(event.id);
                  const isProcessing = processingEventId === event.id;

                  return (
                    <motion.div
                      key={event.id}
                      layout
                      className={`group rounded-2xl border bg-white overflow-hidden transition-all shadow-sm hover:shadow-md flex flex-col justify-between ${
                        canWatch 
                          ? 'border-emerald-600/50 ring-1 ring-emerald-500/20' 
                          : 'border-emerald-950/10'
                      }`}
                    >
                      <div>
                        {/* Video Thumbnail & Badges */}
                        <div className="relative aspect-video w-full overflow-hidden bg-black select-none">
                          {event.poster ? (
                            <img 
                              src={event.poster} 
                              alt={event.title} 
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                              referrerPolicy="no-referrer"
                            />
                          ) : (
                            <div className="w-full h-full bg-emerald-950/80 flex items-center justify-center">
                              <Film className="w-12 h-12 text-emerald-300/30" />
                            </div>
                          )}

                          {/* Gradient overlay for bottom badge legibility */}
                          <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent pointer-events-none" />

                          {/* Top Tag Badges */}
                          <div className="absolute top-3 left-3 right-3 flex items-center justify-between">
                            <span className="text-[9px] font-mono font-bold uppercase bg-black/60 backdrop-blur-md text-emerald-300 border border-white/10 px-2 py-0.5 rounded-full">
                              Completed • {event.category || 'Archive'}
                            </span>

                            {unlocked ? (
                              <span className="bg-emerald-600 text-white text-[9px] font-mono font-bold px-2 py-0.5 rounded-full shadow-md flex items-center space-x-1">
                                <CheckCircle className="w-2.5 h-2.5" />
                                <span>UNLOCKED</span>
                              </span>
                            ) : (
                              <span className="bg-amber-400 text-emerald-950 text-[10px] font-mono font-black px-2.5 py-0.5 rounded-full shadow-md">
                                ₹9.00
                              </span>
                            )}
                          </div>

                          {/* Play Overlay (shown when unlocked) */}
                          <div
                            onClick={() => handleUnlockCompletedEvent(event)}
                            className="absolute inset-0 flex items-center justify-center cursor-pointer group-hover:bg-black/20 transition-colors"
                          >
                            {canWatch && (
                              <div className="w-12 h-12 rounded-full bg-emerald-600 text-white flex items-center justify-center shadow-xl transform group-hover:scale-110 transition-transform">
                                <Play className="w-5 h-5 ml-0.5 fill-white" />
                              </div>
                            )}
                          </div>

                          {/* Duration Badge */}
                          <div className="absolute bottom-2 right-2.5 bg-black/75 text-white text-[10px] font-mono font-semibold px-2 py-0.5 rounded flex items-center space-x-1">
                            <Clock className="w-3 h-3 text-emerald-400" />
                            <span>{event.duration || '45 mins'}</span>
                          </div>
                        </div>

                        {/* Content Details */}
                        <div className="p-5 space-y-2">
                          <h4 className="text-base font-serif italic font-bold text-emerald-950 leading-snug line-clamp-2">
                            {event.title}
                          </h4>

                          <p className="text-xs text-emerald-950/70 font-sans line-clamp-2 leading-relaxed">
                            {event.description}
                          </p>

                          <div className="pt-1 border-t border-emerald-950/5 font-mono text-[11px] text-emerald-800/80 space-y-1">
                            {event.speaker && (
                              <div className="flex items-center space-x-1.5">
                                <UserIcon className="w-3.5 h-3.5 text-emerald-900/50 shrink-0" />
                                <span className="truncate">{event.speaker}</span>
                              </div>
                            )}
                            <div className="flex items-center space-x-1.5 text-emerald-900/60">
                              <Calendar className="w-3.5 h-3.5 text-emerald-900/50 shrink-0" />
                              <span>Concluded on {event.date}</span>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Video Purchase & Play Action Footer */}
                      <div className="p-5 pt-0">
                        {canWatch ? (
                          <div className="space-y-2">
                            <button
                              type="button"
                              onClick={() => {
                                void openUnlockedVideo(event, purchase || null);
                              }}
                              disabled={openingEventId === event.id}
                              className="w-full py-2.5 px-4 bg-emerald-900 hover:bg-emerald-950 text-white rounded-xl font-display font-bold text-xs uppercase tracking-wider flex items-center justify-center space-x-2 transition-all cursor-pointer shadow-sm hover:shadow active:scale-[0.99] disabled:opacity-60"
                            >
                              {openingEventId === event.id ? (
                                <>
                                  <div className="w-4 h-4 border-2 border-white/25 border-t-white rounded-full animate-spin" />
                                  <span>Loading Protected Stream...</span>
                                </>
                              ) : (
                                <>
                                  <Play className="w-4 h-4 fill-current" />
                                  <span>Watch Event Recording</span>
                                </>
                              )}
                            </button>

                            {purchase && (
                              <button
                                type="button"
                                onClick={() => setActiveReceipt(purchase)}
                                className="w-full text-center text-[10px] font-mono text-emerald-800 hover:text-emerald-950 underline py-0.5 cursor-pointer"
                              >
                                View ₹9 Database Receipt ({purchase.razorpayPaymentId.substring(0, 10)}...)
                              </button>
                            )}
                          </div>
                        ) : (
                          <div className="space-y-1.5">
                            <button
                              type="button"
                              onClick={() => handleUnlockCompletedEvent(event)}
                              disabled={isProcessing}
                              className="w-full py-2.5 px-4 bg-emerald-900 hover:bg-emerald-950 text-white rounded-xl font-display font-bold text-xs uppercase tracking-wider flex items-center justify-center space-x-2 transition-all cursor-pointer shadow-md hover:shadow-lg active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed group"
                            >
                              {isProcessing ? (
                                <>
                                  <div className="w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin" />
                                  <span>Connecting to Razorpay...</span>
                                </>
                              ) : (
                                <>
                                  <Zap className="w-4 h-4 text-amber-300 group-hover:scale-110 transition-transform" />
                                  <span>Unlock Recording for ₹9.00</span>
                                </>
                              )}
                            </button>

                            <p className="text-[10px] font-mono text-emerald-900/60 text-center">
                              {currentUser ? 'Instant ₹9 Razorpay checkout' : 'Google sign-in popup will appear first'}
                            </p>
                          </div>
                        )}

                        {/* Organizer Direct YouTube Link Management */}
                        {isOrganizer && (
                          <div className="flex items-center pt-2.5 mt-2 border-t border-emerald-950/10">
                            <button
                              type="button"
                              onClick={() => {
                                void openEditVideoModal(event);
                              }}
                              className="w-full inline-flex items-center justify-center space-x-1.5 text-[11px] font-mono font-bold text-emerald-900 bg-emerald-100 hover:bg-emerald-200 px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer"
                              title="Update locked YouTube link and duration badge"
                            >
                              <Film className="w-3.5 h-3.5 text-emerald-800" />
                              <span>{event.hasVideo || event.videoUrl ? 'Edit Video & Duration' : '+ Add Video & Duration'}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            )}
          </div>


        </div>
      )}

      {/* ============================================================ */}
      {/* MODALS INJECTIONS                                            */}
      {/* ============================================================ */}

      {/* 1. Google Sign-In Required Modal (triggers before payment) */}
      <GoogleAuthModal
        isOpen={showAuthModal}
        targetVideo={targetEventForUnlock ? {
          id: targetEventForUnlock.id,
          title: targetEventForUnlock.title,
          speaker: targetEventForUnlock.speaker || undefined,
          poster: targetEventForUnlock.poster || undefined
        } : null}
        onClose={() => setShowAuthModal(false)}
        onSuccess={handleGoogleAuthSuccess}
      />

      {/* 2. Video Player Modal */}
      <VideoPlayerModal
        isOpen={Boolean(activePlayableVideo)}
        video={activePlayableVideo}
        purchase={activePurchaseForPlayer}
        isOrganizerPreview={false}
        viewerEmail={currentUser?.email || undefined}
        onClose={() => {
          setActivePlayableVideo(null);
          setActivePurchaseForPlayer(null);
        }}
        onViewReceipt={(purchase) => setActiveReceipt(purchase)}
      />

      {/* 3. Payment Receipt Modal */}
      <PaymentReceiptModal
        isOpen={Boolean(activeReceipt)}
        purchase={activeReceipt}
        onClose={() => setActiveReceipt(null)}
      />

      {/* 4. Purchases List / Transaction History Drawer */}
      <VideoPurchasesList
        isOpen={showPurchasesDrawer}
        purchases={purchases}
        videos={events.filter(e => e.type === 'past').map(e => ({
          id: e.id,
          title: e.title,
          speaker: e.speaker || 'Expert',
          speakerRole: e.speakerTitle || 'Speaker',
          duration: e.duration || '45 mins',
          category: e.category || 'Archive',
          description: e.description,
          thumbnail: e.poster || '',
          fullVideoUrl: '',
          price: 9,
          tags: ['AskXpert', 'Session'],
          keyTakeaways: ['Full session recording', 'Speaker presentation', 'Live Q&A']
        }))}
        userEmail={currentUser?.email || 'Logged-in User'}
        onClose={() => setShowPurchasesDrawer(false)}
        onWatchVideo={(video, purchase) => {
          const matchedEvent = events.find(e => e.id === video.id);
          if (matchedEvent) {
            void openUnlockedVideo(matchedEvent, purchase);
          }
        }}
        onViewReceipt={(purchase) => setActiveReceipt(purchase)}
      />

      {/* 5. Organizer-Only Forensic Pattern Leak Tracer */}
      {isOrganizer && (
        <ForensicDecoderModal
          isOpen={showLeakTracer}
          organizerEmail={currentUser?.email || 'tojishtopsy@gmail.com'}
          onClose={() => setShowLeakTracer(false)}
          onFirestoreError={(err, op, path) => handleFirestoreError(err, op, path)}
        />
      )}

      {/* 5. Quick Edit YouTube Link & Duration Modal for Organizer */}
      <AnimatePresence>
        {isOrganizer && editingEventForVideo && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-emerald-950/70 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              className="relative w-full max-w-lg bg-[#FAF9F5] border border-emerald-950/20 rounded-2xl shadow-2xl p-6 text-emerald-950"
            >
              <div className="flex items-center justify-between pb-3 border-b border-emerald-950/10">
                <div className="flex items-center space-x-2">
                  <Film className="w-5 h-5 text-emerald-700" />
                  <h3 className="font-serif italic font-bold text-lg text-emerald-950">
                    Edit Video Link & Duration
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingEventForVideo(null)}
                  className="p-1 rounded-lg hover:bg-emerald-950/5 text-emerald-950/60 hover:text-emerald-950 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleUpdateVideoUrl} className="mt-4 space-y-4">
                <div>
                  <span className="text-xs font-mono font-bold text-emerald-950 block">
                    Event Title
                  </span>
                  <p className="text-xs text-emerald-900/80 truncate mt-0.5 font-sans font-medium">
                    {editingEventForVideo.title}
                  </p>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-mono font-bold text-emerald-950 block">
                    Locked YouTube Video URL
                  </label>
                  <input
                    type="text"
                    value={quickVideoUrl}
                    disabled={loadingEditVideoUrl}
                    onChange={(e) => setQuickVideoUrl(e.target.value)}
                    placeholder={loadingEditVideoUrl ? 'Loading locked URL...' : 'e.g. https://www.youtube.com/watch?v=... or https://youtu.be/...'}
                    className="w-full px-3 py-2 border border-emerald-950/15 rounded-xl bg-white text-xs font-mono focus:outline-none focus:border-emerald-950 shadow-inner disabled:opacity-60"
                  />
                  <p className="text-[10px] text-emerald-800/80 font-mono mt-1">
                    Stored privately in locked event_videos storage — hidden from public event cards and readable only after ₹9 unlock or by the organizer.
                  </p>
                </div>

                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-mono font-bold text-emerald-950 block">
                      Video Duration (shows on thumbnail badge)
                    </label>
                    <span className="text-[10px] font-mono text-emerald-900/60">
                      e.g. 45 mins, 1 hr 15 mins
                    </span>
                  </div>
                  <input
                    type="text"
                    value={quickDuration}
                    onChange={(e) => setQuickDuration(e.target.value)}
                    placeholder="e.g. 45 mins or 1 hr 15 mins"
                    className="w-full px-3 py-2 border border-emerald-950/15 rounded-xl bg-white text-xs font-mono focus:outline-none focus:border-emerald-950 shadow-inner"
                  />
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="text-[10px] font-mono text-emerald-900/60 mr-1">Quick Presets:</span>
                    {['30 mins', '45 mins', '1 hr', '1 hr 15 mins', '1 hr 30 mins', '2 hrs'].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setQuickDuration(preset)}
                        className={`text-[10px] font-mono px-2 py-0.5 rounded-md border transition-colors cursor-pointer ${
                          quickDuration === preset
                            ? 'bg-emerald-950 text-white border-emerald-950 font-bold'
                            : 'bg-white border-emerald-950/15 text-emerald-950/80 hover:bg-emerald-50'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-end space-x-2 pt-3 border-t border-emerald-950/10">
                  <button
                    type="button"
                    onClick={() => setEditingEventForVideo(null)}
                    className="px-3.5 py-2 text-xs font-mono font-bold text-emerald-900 hover:bg-emerald-950/5 rounded-xl transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingVideoUrl}
                    className="px-4 py-2 bg-emerald-950 text-white text-xs font-mono font-bold rounded-xl hover:bg-emerald-900 transition-colors shadow-sm cursor-pointer disabled:opacity-50"
                  >
                    {savingVideoUrl ? 'Saving Changes...' : 'Save Video & Duration'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

    </div>
  );
};
