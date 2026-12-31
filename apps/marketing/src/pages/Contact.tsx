/**
 * @file Contact page with phone, WhatsApp, live chat, and interactive demo scheduling form.
 */

import React, { useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Mail, Phone, MapPin, MessageCircle, Calendar, ArrowUpRight } from 'lucide-react';
import { InnerPageHero } from '../components/shared/InnerPageHero';
import { ContactForm } from '../components/shared/ContactForm';
import { CONTACT_INFO, getAppUrl } from '../utils/appUrl';

/**
 * @description Renders the Contact & Demo Scheduling page.
 * @returns {React.ReactElement} Contact page view.
 */
export function Contact(): React.ReactElement {
  const [searchParams, setSearchParams] = useSearchParams();
  const formRef = useRef<HTMLDivElement>(null);
  const [manualIntent, setManualIntent] = useState<string | null>(null);
  const activeIntent = manualIntent ?? searchParams.get('intent');

  const handleScheduleDemo = () => {
    setManualIntent('demo');
    setSearchParams({ intent: 'demo' });
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="bg-flour font-sans text-oven-black">
      <InnerPageHero
        eyebrow="Contact & Support"
        heading="Let's Walk Through Your Shift Workflow."
        description="Reach our team directly on WhatsApp, phone, email or schedule a tailored demo for your branches and departments."
        backgroundImage="/images/hero-contact-studio.jpg"
        primaryCta={{ text: 'Get Started Free', href: getAppUrl('/register') }}
        secondaryCta={{ text: 'WhatsApp Live Chat', href: CONTACT_INFO.whatsappHref }}
      />

      <section className="border-b border-rule bg-ledger/40 py-20 sm:py-28">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12 lg:gap-14">
            {/* Left Contact Info & Quick Actions */}
            <div className="space-y-6 text-left lg:col-span-5">
              <div>
                <p className="mb-2 text-xs font-bold tracking-widest text-verdigris uppercase">
                  Get in Touch
                </p>
                <h2 className="text-3xl font-extrabold tracking-tight text-oven-black sm:text-4xl">
                  Talk to a Real Team
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-oven-black/75 sm:text-base">
                  Based in {CONTACT_INFO.location}. Supporting shift-based teams{' '}
                  {CONTACT_INFO.hours}.
                </p>
              </div>

              {/* Action Buttons: Live Chat + Schedule Demo */}
              <div className="flex flex-wrap gap-3">
                <a
                  href={CONTACT_INFO.whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-full bg-verdigris px-5 py-3 text-sm font-bold text-flour shadow-xs transition-colors hover:bg-verdigris-lift"
                >
                  <MessageCircle className="size-4" aria-hidden="true" />
                  <span>Live Chat on WhatsApp</span>
                </a>
                <button
                  type="button"
                  onClick={handleScheduleDemo}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-copper px-5 py-3 text-sm font-bold text-flour shadow-xs transition-colors hover:bg-copper-lift"
                >
                  <Calendar className="size-4" aria-hidden="true" />
                  <span>Schedule a Demo</span>
                </button>
              </div>

              {/* Direct Channel Cards */}
              <div className="space-y-3 pt-2">
                <a
                  href={CONTACT_INFO.phoneHref}
                  className="flex items-center justify-between gap-4 rounded-2xl border border-rule bg-flour p-5 transition-colors hover:border-verdigris/60"
                >
                  <span className="flex items-start gap-3.5">
                    <span className="flex shrink-0 items-center justify-center rounded-xl bg-verdigris/10 text-verdigris size-10">
                      <Phone className="size-5" aria-hidden="true" />
                    </span>
                    <span>
                      <span className="block text-sm font-bold text-oven-black">Phone Support</span>
                      <span className="mt-0.5 block font-mono text-sm text-oven-black/80 tabular-nums">
                        {CONTACT_INFO.phoneDisplay}
                      </span>
                      <span className="block text-xs text-oven-black/60">{CONTACT_INFO.hours}</span>
                    </span>
                  </span>
                  <ArrowUpRight className="shrink-0 text-oven-black/40 size-4" aria-hidden="true" />
                </a>

                <a
                  href={CONTACT_INFO.whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between gap-4 rounded-2xl border border-rule bg-flour p-5 transition-colors hover:border-verdigris/60"
                >
                  <span className="flex items-start gap-3.5">
                    <span className="flex shrink-0 items-center justify-center rounded-xl bg-status-balanced/15 text-status-balanced size-10">
                      <MessageCircle className="size-5" aria-hidden="true" />
                    </span>
                    <span>
                      <span className="block text-sm font-bold text-oven-black">WhatsApp Direct</span>
                      <span className="mt-0.5 block font-mono text-sm text-oven-black/80 tabular-nums">
                        {CONTACT_INFO.phoneDisplay}
                      </span>
                      <span className="block text-xs text-oven-black/60">Quick chat &amp; onboarding help</span>
                    </span>
                  </span>
                  <ArrowUpRight className="shrink-0 text-oven-black/40 size-4" aria-hidden="true" />
                </a>

                <a
                  href={`mailto:${CONTACT_INFO.email}`}
                  className="flex items-center justify-between gap-4 rounded-2xl border border-rule bg-flour p-5 transition-colors hover:border-verdigris/60"
                >
                  <span className="flex items-start gap-3.5">
                    <span className="flex shrink-0 items-center justify-center rounded-xl bg-copper/10 text-copper size-10">
                      <Mail className="size-5" aria-hidden="true" />
                    </span>
                    <span>
                      <span className="block text-sm font-bold text-oven-black">Email Inquiries</span>
                      <span className="mt-0.5 block text-sm text-oven-black/80">
                        {CONTACT_INFO.email}
                      </span>
                    </span>
                  </span>
                  <ArrowUpRight className="shrink-0 text-oven-black/40 size-4" aria-hidden="true" />
                </a>

                <div className="flex items-start gap-3.5 rounded-2xl border border-rule bg-flour p-5">
                  <span className="flex shrink-0 items-center justify-center rounded-xl bg-verdigris/10 text-verdigris size-10">
                    <MapPin className="size-5" aria-hidden="true" />
                  </span>
                  <div>
                    <span className="block text-sm font-bold text-oven-black">Central Office</span>
                    <span className="mt-0.5 block text-sm text-oven-black/75">
                      {CONTACT_INFO.location}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Single Clean Form Card */}
            <div ref={formRef} className="scroll-mt-28 lg:col-span-7">
              <ContactForm initialIntent={activeIntent} />
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
