/**
 * @file Contact & Demo Scheduling form with strict validation, topic chips, and WhatsApp fallback.
 */

import React, { useState } from 'react';
import { Send, CheckCircle2, MessageCircle, Calendar } from 'lucide-react';
import { validateContactForm } from '../../utils/validation';
import { CONTACT_INFO } from '../../utils/appUrl';
import type { ContactFormValues } from '../../types';

const TOPICS = [
  { id: 'demo', label: 'Schedule a Demo', subject: 'Request to schedule a live product demo' },
  { id: 'pricing', label: 'Multi-Branch Pricing', subject: 'Inquiry about multi-branch enterprise pricing' },
  { id: 'enterprise', label: 'Enterprise Rollout', subject: 'Enterprise rollout & onboarding inquiry' },
  { id: 'support', label: 'Technical Question', subject: 'Technical question about Cadence' },
] as const;

export interface ContactFormProps {
  /** Optional initial intent mode triggered by query params or buttons. */
  initialIntent?: string | null;
  className?: string;
}

/**
 * @description Renders the inquiry and demo scheduling form with field-level accessibility validation.
 * @param {ContactFormProps} props - Form configuration and optional intent mode.
 * @returns {React.ReactElement} Contact form card.
 */
export function ContactForm({
  initialIntent = null,
  className = '',
}: ContactFormProps): React.ReactElement {
  const isDemoMode = initialIntent === 'demo';
  const defaultTopic = TOPICS.find((t) => t.id === initialIntent) ?? TOPICS[0];

  const [values, setValues] = useState<ContactFormValues>({
    name: '',
    email: '',
    subject: initialIntent ? defaultTopic.subject : '',
    message: '',
  });
  const [selectedTopic, setSelectedTopic] = useState<string>(initialIntent ?? 'demo');
  const [prevIntent, setPrevIntent] = useState<string | null>(initialIntent);
  const [errors, setErrors] = useState<Partial<Record<keyof ContactFormValues, string>>>({});
  const [submittedNotice, setSubmittedNotice] = useState<string | null>(null);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setValues((prev) => ({ ...prev, [name]: value }));
    if (errors[name as keyof ContactFormValues]) {
      setErrors((prev) => ({ ...prev, [name]: undefined }));
    }
    setSubmittedNotice(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const result = validateContactForm(values);
    if (!result.isValid) {
      setErrors(result.errors);
      setSubmittedNotice(null);
      return;
    }

    setErrors({});
    setSubmittedNotice(
      'Your request is validated and ready to send. For the fastest response right now, open WhatsApp or send this directly by email below.'
    );
  };

  return (
    <div className={`bg-ledger p-6 sm:p-8 rounded-2xl border border-rule font-sans ${className}`}>
      <h3 className="text-xl font-bold text-oven-black mb-1">Send an Inquiry</h3>
      <p className="text-xs text-oven-black/70 mb-6">
        Have questions about scaling across departments or shifts? Our team responds within 24
        hours.
      </p>

  const whatsappPrefilled = `https://wa.me/2349056333625?text=${encodeURIComponent(
    `Hello Cadence Team, my name is ${values.name || '...'} (${values.email || '...'}). Topic: ${
      values.subject || 'Demo Request'
    }. ${values.message}`
  )}`;

  return (
    <div className={`rounded-3xl border border-rule bg-flour p-6 shadow-sm sm:p-9 ${className}`}>
      <div className="mb-6 flex items-start justify-between gap-4">
        <div>
          <p className="mb-1 inline-flex items-center gap-1.5 text-xs font-bold tracking-wider text-copper uppercase">
            {isDemoMode && <Calendar className="size-3.5" aria-hidden="true" />}
            <span>{isDemoMode ? 'Demo Scheduling' : 'Direct Inquiry'}</span>
          </p>
          <h3 className="text-2xl font-extrabold tracking-tight text-oven-black">
            {isDemoMode ? 'Schedule a Live Demo' : 'Send Us a Message'}
          </h3>
          <p className="mt-1 text-sm text-oven-black/70">
            Tell us about your team and shift workflow. We typically respond within one business day.
          </p>
        </div>
      </div>

      {/* Topic Chips */}
      <div className="mb-6 flex flex-wrap gap-2" role="group" aria-label="Inquiry topic">
        {TOPICS.map((topic) => (
          <button
            key={topic.id}
            type="button"
            onClick={() => handleTopicSelect(topic.id, topic.subject)}
            aria-pressed={selectedTopic === topic.id}
            className={`cursor-pointer rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              selectedTopic === topic.id
                ? 'border-oven-black bg-oven-black text-flour'
                : 'border-rule bg-ledger/70 text-oven-black/80 hover:border-verdigris/50'
            }`}
          >
            {topic.label}
          </button>
        ))}
      </div>

      {submittedNotice && (
        <div
          role="status"
          className="mb-6 space-y-3 rounded-2xl border border-verdigris/30 bg-verdigris/10 p-4 text-sm text-oven-black"
        >
          <p className="flex items-start gap-2.5 font-semibold text-verdigris">
            <CheckCircle2 className="mt-0.5 shrink-0 size-4" aria-hidden="true" />
            <span>{submittedNotice}</span>
          </p>
          <div className="flex flex-wrap gap-2.5 pl-6">
            <a
              href={whatsappPrefilled}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full bg-verdigris px-4 py-2 text-xs font-bold text-flour transition-colors hover:bg-verdigris-lift"
            >
              <MessageCircle className="size-3.5" aria-hidden="true" />
              <span>Send via WhatsApp</span>
            </a>
            <a
              href={mailtoUrl}
              className="inline-flex items-center gap-1.5 rounded-full border border-rule bg-flour px-4 py-2 text-xs font-bold text-oven-black transition-colors hover:bg-ledger"
            >
              <Send className="size-3.5" aria-hidden="true" />
              <span>Open Email Draft</span>
            </a>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {/* Name */}
        <div>
          <label
            htmlFor="contact-name"
            className="block text-xs font-semibold text-oven-black mb-1"
          >
            Full Name <span className="text-status-unbalanced">*</span>
          </label>
          <input
            id="contact-name"
            name="name"
            type="text"
            value={values.name}
            onChange={handleChange}
            placeholder="Sarah Jenkins"
            aria-invalid={!!errors.name}
            aria-describedby={errors.name ? 'contact-name-err' : undefined}
            className={`w-full px-3.5 py-2.5 rounded-lg bg-flour border text-sm text-oven-black placeholder-oven-black/40 focus:outline-none focus:ring-2 focus:ring-verdigris ${
              errors.name ? 'border-status-unbalanced' : 'border-rule'
            }`}
          />
          {errors.name && (
            <p id="contact-name-err" className="text-xs text-status-unbalanced mt-1">
              {errors.name}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="contact-email"
            className="block text-xs font-semibold text-oven-black mb-1"
          >
            Email Address <span className="text-status-unbalanced">*</span>
          </label>
          <input
            id="contact-email"
            name="email"
            type="email"
            value={values.email}
            onChange={handleChange}
            placeholder="sarah@company.com"
            aria-invalid={!!errors.email}
            aria-describedby={errors.email ? 'contact-email-err' : undefined}
            className={`w-full px-3.5 py-2.5 rounded-lg bg-flour border text-sm text-oven-black placeholder-oven-black/40 focus:outline-none focus:ring-2 focus:ring-verdigris ${
              errors.email ? 'border-status-unbalanced' : 'border-rule'
            }`}
          />
          {errors.email && (
            <p id="contact-email-err" className="text-xs text-status-unbalanced mt-1">
              {errors.email}
            </p>
          )}
        </div>

        {/* Subject */}
        <div>
          <label
            htmlFor="contact-subject"
            className="block text-xs font-semibold text-oven-black mb-1"
          >
            Subject <span className="text-status-unbalanced">*</span>
          </label>
          <input
            id="contact-subject"
            name="subject"
            type="text"
            value={values.subject}
            onChange={handleChange}
            placeholder="Request to schedule a live product demo"
            aria-invalid={!!errors.subject}
            aria-describedby={errors.subject ? 'contact-subject-err' : undefined}
            className={`w-full px-3.5 py-2.5 rounded-lg bg-flour border text-sm text-oven-black placeholder-oven-black/40 focus:outline-none focus:ring-2 focus:ring-verdigris ${
              errors.subject ? 'border-status-unbalanced' : 'border-rule'
            }`}
          />
          {errors.subject && (
            <p id="contact-subject-err" className="text-xs text-status-unbalanced mt-1">
              {errors.subject}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="contact-message"
            className="block text-xs font-semibold text-oven-black mb-1"
          >
            Message <span className="text-status-unbalanced">*</span>
          </label>
          <textarea
            id="contact-message"
            name="message"
            rows={4}
            value={values.message}
            onChange={handleChange}
            placeholder="Share your industry, number of branches/departments, daily shift count, and preferred demo time..."
            aria-invalid={!!errors.message}
            aria-describedby={errors.message ? 'contact-message-err' : undefined}
            className={`w-full px-3.5 py-2.5 rounded-lg bg-flour border text-sm text-oven-black placeholder-oven-black/40 focus:outline-none focus:ring-2 focus:ring-verdigris resize-none ${
              errors.message ? 'border-status-unbalanced' : 'border-rule'
            }`}
          />
          {errors.message && (
            <p id="contact-message-err" className="text-xs text-status-unbalanced mt-1">
              {errors.message}
            </p>
          )}
        </div>

        <button
          type="submit"
          className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-verdigris px-6 py-3.5 text-sm font-bold text-flour transition-colors hover:bg-verdigris-lift focus:outline-none focus-visible:ring-2 focus-visible:ring-verdigris focus-visible:ring-offset-2"
        >
          <Send className="size-4" aria-hidden="true" />
          <span>{isDemoMode ? 'Request Demo Slot' : 'Submit Inquiry'}</span>
        </button>
      </form>
    </div>
  );
}
