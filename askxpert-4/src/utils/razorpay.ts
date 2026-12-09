export interface RazorpayCheckoutOptions {
  key?: string;
  amount: number; // in paise (e.g., 900 for Rs 9)
  currency: string;
  name: string;
  description: string;
  image?: string;
  prefill?: {
    name?: string;
    email?: string;
    contact?: string;
  };
  notes?: Record<string, string>;
  theme?: {
    color?: string;
  };
  onSuccess: (paymentId: string) => void;
  onDismiss?: () => void;
  onError?: (error: string) => void;
}

export const loadRazorpayScript = (): Promise<boolean> => {
  return new Promise((resolve) => {
    if ((window as any).Razorpay) {
      resolve(true);
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
};

export const initiateRazorpayPayment = async (options: RazorpayCheckoutOptions): Promise<void> => {
  const isLoaded = await loadRazorpayScript();
  if (!isLoaded) {
    if (options.onError) {
      options.onError('Unable to connect to Razorpay gateway. Please check your internet connection.');
    }
    return;
  }

  // @ts-ignore
  const configuredKey = import.meta.env.VITE_RAZORPAY_KEY_ID || 'rzp_live_TTWhBVZABEJn8e';
  const razorpayKey = options.key || configuredKey;

  const rzpOptions = {
    key: razorpayKey,
    amount: options.amount,
    currency: options.currency || 'INR',
    name: options.name || 'AskXpert Masterclasses',
    description: options.description || 'Video Unlock Fee (₹9)',
    image: options.image || 'https://images.unsplash.com/photo-1516321318423-f06f85e504b3?w=128&auto=format&fit=crop&q=80',
    prefill: options.prefill || {},
    notes: options.notes || {},
    theme: options.theme || { color: '#064e3b' },
    modal: {
      ondismiss: () => {
        if (options.onDismiss) options.onDismiss();
      },
      escape: true,
      backdropclose: false,
    },
    handler: (response: { razorpay_payment_id: string }) => {
      if (response && response.razorpay_payment_id) {
        options.onSuccess(response.razorpay_payment_id);
      } else {
        if (options.onError) {
          options.onError('Payment response received without payment ID verification.');
        }
      }
    },
  };

  try {
    const razorpayInstance = new (window as any).Razorpay(rzpOptions);

    razorpayInstance.on('payment.failed', (response: any) => {
      console.error('Razorpay payment failed:', response.error);
      if (options.onError) {
        options.onError(response.error?.description || 'Payment was unsuccessful or cancelled.');
      }
    });

    razorpayInstance.open();
  } catch (err: any) {
    console.error('Failed to open Razorpay modal:', err);
    if (options.onError) {
      options.onError(err.message || 'Failed to open Razorpay checkout modal.');
    }
  }
};
