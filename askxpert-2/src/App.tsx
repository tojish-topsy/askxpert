import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { FloatingSparkles } from './components/FloatingSparkles';
import { RegisterForm } from './components/RegisterForm';
import { PaymentPage } from './components/PaymentPage';
import { TicketLookup } from './components/TicketLookup';
import { AboutAskXpert } from './components/AboutAskXpert';
import { EventsDashboard } from './components/EventsDashboard';
import { Globe, Ticket, ArrowLeft, Calendar } from 'lucide-react';

type TabType = 'dashboard' | 'register' | 'ticket';

export default function App() {
  const [activeTab, setActiveTab] = useState<TabType>('dashboard');
  const [registeredEmail, setRegisteredEmail] = useState<string>('');
  const [pendingRegistration, setPendingRegistration] = useState<any>(null);

  const handleRegistrationSuccess = (email: string) => {
    setRegisteredEmail(email);
    setPendingRegistration(null);
    setActiveTab('ticket');
  };

  return (
    <div className="min-h-screen bg-[#FAF9F5] text-emerald-950 font-sans halftone-dots flex flex-col justify-between overflow-x-hidden relative">
      {/* Decorative background visual layers */}
      <FloatingSparkles />

      {/* Main Container */}
      <main className="w-full max-w-7xl mx-auto px-4 sm:px-6 py-6 md:py-10 flex-grow relative z-10 print:p-0">
        
        {/* Top Brand Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between border-b border-emerald-950/10 pb-6 mb-8 select-none print:hidden gap-4">
          <div className="flex flex-col space-y-1">
            <h2 className="text-[10px] md:text-xs font-display font-extrabold tracking-[0.18em] text-emerald-950/70 uppercase">
              IEEE CE Kidangoor Student Branch
            </h2>
            <div className="flex items-center space-x-2">
              <h1 className="font-serif italic font-bold text-3xl md:text-4xl tracking-tight text-emerald-900 leading-none">
                Ask<span className="not-italic font-sans font-bold text-emerald-950 hover:text-emerald-800 transition-colors cursor-default">X</span>pert
              </h1>
              <div className="animate-pulse">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <path d="M12 0L14.5 9.5L24 12L14.5 14.5L12 24L9.5 14.5L0 12L9.5 9.5L12 0Z" fill="#0D5232" />
                </svg>
              </div>
            </div>
          </div>

          {/* Top Actions: Back button only if navigating in register/ticket flow */}
          {activeTab !== 'dashboard' && (
            <div className="flex items-center space-x-2">
              <button
                type="button"
                onClick={() => setActiveTab('dashboard')}
                className="inline-flex items-center space-x-1.5 py-2 px-3.5 bg-white hover:bg-emerald-50 text-emerald-950 border border-emerald-950/20 rounded-xl text-xs font-mono font-bold transition-colors cursor-pointer shadow-sm"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Events & Recordings</span>
              </button>
            </div>
          )}
        </div>

        <AnimatePresence mode="wait">
          {activeTab === 'dashboard' ? (
            /* FULL EVENTS DASHBOARD: CURRENT EVENTS + COMPLETED EVENTS WITH ₹9 VIDEO PAYWALL */
            <motion.div
              key="events-dashboard-view"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.3 }}
              className="w-full"
            >
              <EventsDashboard 
                onRegisterClick={() => {
                  setPendingRegistration(null);
                  setActiveTab('register');
                }} 
              />
            </motion.div>
          ) : (
            /* SPLIT LAYOUT FOR REGISTER & TICKET */
            <motion.div
              key="visitor-grid"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.3 }}
              className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center"
            >
              {/* Left Column: Slogans & Titles */}
              <div className="lg:col-span-7 flex flex-col items-center lg:items-start text-center lg:text-left space-y-6 md:space-y-8 select-none print:hidden">
                <div className="flex flex-col space-y-1.5">
                  <h2 className="text-sm md:text-base font-display font-extrabold tracking-[0.18em] text-emerald-950/80 leading-snug">
                    A CONVERSATION TODAY, A CAREER INSIGHT TOMORROW.
                  </h2>
                </div>

                <div className="relative py-2">
                  <h1 className="font-serif italic font-bold text-7xl md:text-8xl lg:text-9xl tracking-tight text-emerald-900 leading-none relative z-10">
                    Ask<span className="not-italic font-sans font-bold text-emerald-950 hover:text-emerald-800 transition-colors cursor-default">X</span>pert
                  </h1>
                  
                  <div className="absolute top-1 right-[-15px] md:right-[-25px] animate-pulse">
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                      <path d="M12 0L14.5 9.5L24 12L14.5 14.5L12 24L9.5 14.5L0 12L9.5 9.5L12 0Z" fill="#0D5232" />
                    </svg>
                  </div>
                </div>
              </div>

              {/* Right Column: Panels */}
              <div className="lg:col-span-5 flex flex-col items-center space-y-8 lg:space-y-6 print:col-span-12 print:w-full">
                <div className="w-full flex justify-center">
                  {activeTab === 'register' ? (
                    pendingRegistration ? (
                      <PaymentPage
                        registrationData={pendingRegistration}
                        onBack={() => setPendingRegistration(null)}
                        onSuccess={handleRegistrationSuccess}
                      />
                    ) : (
                      <RegisterForm
                        onRegisterProceed={(data) => setPendingRegistration(data)}
                        onSwitchToLookup={() => setActiveTab('ticket')}
                        onBackToEvents={() => setActiveTab('dashboard')}
                      />
                    )
                  ) : (
                    <TicketLookup
                      initialEmail={registeredEmail}
                      onBackToRegister={() => {
                        setRegisteredEmail('');
                        setPendingRegistration(null);
                        setActiveTab('register');
                      }}
                      onBackToEvents={() => setActiveTab('dashboard')}
                    />
                  )}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Static Info Section */}
        <div className="print:hidden mt-12">
          <AboutAskXpert />
        </div>
      </main>

      {/* Footer Details & Social handles (Print Hidden) */}
      <footer className="w-full max-w-7xl mx-auto px-6 py-6 border-t border-emerald-950/5 flex flex-col md:flex-row justify-between items-center space-y-4 md:space-y-0 text-[11px] font-sans text-emerald-800/80 tracking-wide z-10 relative print:hidden">
        <div className="flex items-center space-x-2 select-none group">
          <Globe className="w-3.5 h-3.5 text-emerald-900/60 group-hover:text-emerald-800 transition-colors" />
          <a
            href="https://ieee.ce-kgr.org"
            target="_blank"
            rel="noopener noreferrer"
            className="font-mono hover:text-emerald-950 underline decoration-emerald-900/20 hover:decoration-emerald-950 transition-all font-medium"
          >
            ieee.ce-kgr.org
          </a>
        </div>

        <div className="font-sans select-none">
          © {new Date().getFullYear()} IEEE CE Kidangoor.All rights reserved
        </div>

        <div className="w-4 h-4 md:w-auto" />
      </footer>
    </div>
  );
}
