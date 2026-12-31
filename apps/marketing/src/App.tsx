/**
 * @file Application router root for Cadence public website.
 */

import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router';
import { Navbar } from './components/layout/Navbar';
import { Footer } from './components/layout/Footer';
import { ScrollToTop } from './components/layout/ScrollToTop';
import { ScrollUpButton } from './components/layout/ScrollUpButton';
import { LiveChatWidget } from './components/layout/LiveChatWidget';
import { RouteMetaManager } from './components/layout/RouteMetaManager';
import { SmoothScrollProvider } from './components/motion/SmoothScroll';
import { ScrollRevealManager } from './components/motion/ScrollReveal';

import { Home } from './pages/Home';
import { About } from './pages/About';
import { Features } from './pages/Features';
import { HowItWorks } from './pages/HowItWorks';
import { Pricing } from './pages/Pricing';
import { Contact } from './pages/Contact';
import { PrivacyPolicy } from './pages/PrivacyPolicy';
import { TermsOfService } from './pages/TermsOfService';

/**
 * @description Master marketing application router providing layout shell, metadata sync, and all public routes.
 * @returns {React.ReactElement} The rendered React tree.
 */
export function App(): React.ReactElement {
  return (
    <BrowserRouter>
      <ScrollToTop />
      <RouteMetaManager />
      <SmoothScrollProvider />
      <ScrollRevealManager />
      <div className="flex min-h-screen flex-col bg-flour font-sans text-oven-black antialiased selection:bg-verdigris selection:text-flour">
        <Navbar />
        <main className="flex-1">
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/about" element={<About />} />
            <Route path="/features" element={<Features />} />
            <Route path="/how-it-works" element={<HowItWorks />} />
            <Route path="/pricing" element={<Pricing />} />
            <Route path="/contact" element={<Contact />} />
            <Route path="/privacy" element={<PrivacyPolicy />} />
            <Route path="/terms" element={<TermsOfService />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
        <Footer />
        <LiveChatWidget />
        <ScrollUpButton />
      </div>
    </BrowserRouter>
  );
}

export default App;
