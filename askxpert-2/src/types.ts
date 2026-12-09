export interface NotificationRegistration {
  name: string;
  email: string;
  phone: string;
  department: string;
  yearOfStudy: string;
}

export interface Registration {
  name: string;
  email: string;
  phone: string;
  language?: 'English' | 'Malayalam';
  ieeeStatus: 'member' | 'non-member';
  ieeeId?: string;
  college: string;
  department: string;
  yearOfStudy: string;
  expectations?: string;
  ticketId: string;
  createdAt: any; // Firestore timestamp or serverTimestamp
  transactionId?: string;
  screenshot?: string; // Base64 payment screenshot
  paymentStatus?: 'pending' | 'verified' | 'failed';
  paymentMethod?: 'razorpay' | 'upi_qr';
  amount?: number;
  roleType?: 'student' | 'professional';
  institutionName?: string;
  courseName?: string;
  otherCourseName?: string;
  organizationName?: string;
  currentRole?: string;
  designation?: string;
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: 'create' | 'update' | 'delete' | 'list' | 'get' | 'write';
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
  };
}

export interface VideoItem {
  id: string;
  title: string;
  speaker: string;
  speakerRole: string;
  duration: string;
  category: string;
  description: string;
  thumbnail: string;
  previewUrl?: string;
  fullVideoUrl: string;
  price: number; // Always 9 (Rs 9)
  tags: string[];
  keyTakeaways: string[];
}

export interface VideoPurchase {
  id: string; // Document ID (purchaseId)
  userId: string;
  userEmail: string;
  userName?: string;
  videoId: string;
  videoTitle: string;
  amount: number; // 9
  currency: string; // 'INR'
  razorpayPaymentId: string;
  status: 'verified' | 'completed';
  createdAt: any;
  purchasedAt?: string;
}

export interface EventItem {
  id: string;
  title: string;
  description: string;
  type: 'active' | 'upcoming' | 'past';
  date: string;
  time: string;
  venue: string;
  speaker?: string;
  speakerTitle?: string;
  category?: string;
  poster?: string;
  videoUrl?: string; // Legacy field only; new & migrated events store videoUrl privately in event_videos/{eventId}
  hasVideo?: boolean;
  duration?: string;
  createdAt?: any;
}
