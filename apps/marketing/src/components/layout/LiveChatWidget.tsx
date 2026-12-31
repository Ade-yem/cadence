/**
 * @file Floating Live Chat & Quick Actions widget routing to WhatsApp, phone, email, and demo scheduling.
 */

import React, { useState } from 'react';
import { Link } from 'react-router';
import { MessageCircle, X, Calendar, Mail, Phone, ArrowUpRight } from 'lucide-react';
import { CONTACT_INFO } from '../../utils/appUrl';

/**
 * @description Renders a compact floating Live Chat button that expands into direct support and demo channels.
 * @returns {React.ReactElement} Floating live chat trigger and popover panel.
 */
export function LiveChatWidget(): React.ReactElement {
  const [open, setOpen] = useState(false);

  return (
    <div className="fixed bottom-6 left-6 z-50 flex flex-col items-start gap-3">
      {open && (
        <div
          role="dialog"
          aria-label="Live chat and support options"
          className="w-72 overflow-hidden rounded-2xl border border-dark-verdigris/25 bg-dark-ground text-dark-paper shadow-2xl sm:w-80"
        >
          <div className="flex items-center justify-between border-b border-white/10 bg-oven-black px-5 py-4">
            <div>
              <p className="text-sm font-bold text-flour">Chat with Cadence</p>
              <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-dark-verdigris">
                <span className="rounded-full bg-dark-rye size-1.5" aria-hidden="true" />
                {CONTACT_INFO.hours}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close live chat panel"
              className="cursor-pointer rounded-lg p-1.5 text-dark-paper/70 transition-colors hover:bg-white/10 hover:text-flour"
            >
              <X className="size-4" />
            </button>
          </div>

          <div className="space-y-2 p-3">
            <a
              href={CONTACT_INFO.whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between rounded-xl border border-dark-verdigris/30 bg-verdigris/25 p-3 transition-colors hover:bg-verdigris/40"
            >
              <span className="flex items-center gap-3">
                <MessageCircle className="shrink-0 text-dark-rye size-4" />
                <span>
                  <span className="block text-xs font-bold text-flour">WhatsApp Live Chat</span>
                  <span className="block text-[11px] text-dark-paper/75">
                    {CONTACT_INFO.phoneDisplay}
                  </span>
                </span>
              </span>
              <ArrowUpRight className="shrink-0 text-dark-verdigris size-4" />
            </a>

            <Link
              to="/contact?intent=demo"
              onClick={() => setOpen(false)}
              className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 p-3 transition-colors hover:bg-white/10"
            >
              <span className="flex items-center gap-3">
                <Calendar className="shrink-0 text-dark-copper size-4" />
                <span>
                  <span className="block text-xs font-bold text-flour">Schedule a Demo</span>
                  <span className="block text-[11px] text-dark-paper/75">
                    Walk through your shift workflow
                  </span>
                </span>
              </span>
              <ArrowUpRight className="shrink-0 text-dark-paper/60 size-4" />
            </Link>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <a
                href={CONTACT_INFO.phoneHref}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-[11px] font-semibold text-flour transition-colors hover:bg-white/10"
              >
                <Phone className="text-dark-verdigris size-3.5" />
                <span>Call Us</span>
              </a>
              <a
                href={`mailto:${CONTACT_INFO.email}`}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-[11px] font-semibold text-flour transition-colors hover:bg-white/10"
              >
                <Mail className="text-dark-copper size-3.5" />
                <span>Email</span>
              </a>
            </div>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label={open ? 'Close live chat' : 'Open live chat'}
        className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-dark-verdigris/30 bg-verdigris px-4 py-3 text-xs font-bold text-flour shadow-xl transition-all hover:-translate-y-0.5 hover:bg-verdigris-lift focus:outline-none focus-visible:ring-2 focus-visible:ring-dark-verdigris"
      >
        {open ? <X className="size-4" /> : <MessageCircle className="size-4" />}
        <span>{open ? 'Close' : 'Live Chat'}</span>
      </button>
    </div>
  );
}
