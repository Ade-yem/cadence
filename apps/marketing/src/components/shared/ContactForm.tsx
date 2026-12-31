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

  if (prevIntent !== initialIntent) {
    setPrevIntent(initialIntent);
    if (initialIntent) {
      const matched = TOPICS.find((t) => t.id === initialIntent);
      if (matched) {
        setSelectedTopic(matched.id);
        setValues((prev) => ({ ...prev, subject: matched.subject }));
      }
    }
  }

  const handleTopicSelect = (topicId: string, subjectText: string) => {
    setSelectedTopic(topicId);
    setValues((prev) => ({ ...prev, subject: subjectText }));
    setErrors((prev) => ({ ...prev, subject: undefined }));
    setSubmittedNotice(null);
  };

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

  const mailtoUrl = `mailto:${CONTACT_INFO.email}?subject=${encodeURIComponent(
    values.subject || 'Cadence Inquiry'
  )}&body=${encodeURIComponent(
    `Name: ${values.name}\nEmail: ${values.email}\n\n${values.message}`
  )}`;

  const whatsappPrefilled = `https://wa.me/2349056333625?text=${encodeURIComponent(
    `Hello Cadence Team, my name is ${values.name || '...'} (${values.email || '...'}). Topic: ${
      values.subject || 'Demo Request'
    }. ${values.message}`
  )}`;

  return (
    <div className={`bg-flour p-6 sm:p-9 rounded-3xl border border-rule shadow-sm ${className}`}>
      <div className="flex items-start justify-between gap-4 mb-6">
        <div>
          <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-copper mb-1">
            {isDemoMode && <Calendar className="w-3.5 h-3.5" aria-hidden="true" />}
            <span>{isDemoMode ? 'Demo Scheduling' : 'Direct Inquiry'}</span>
          </p>
          <h3 className="text-2xl font-extrabold text-oven-black tracking-tight">
            {isDemoMode ? 'Schedule a Live Demo' : 'Send Us a Message'}
          </h3>
          <p className="text-sm text-oven-black/70 mt-1">
            Tell us about your team and shift workflow. We typically respond within one business day.
          </p>
        </div>
      </div>

      {/* Topic Chips */}
      <div className="flex flex-wrap gap-2 mb-6" role="group" aria-label="Inquiry topic">
        {TOPICS.map((topic) => (
          <button
            key={topic.id}
            type="button"
            onClick={() => handleTopicSelect(topic.id, topic.subject)}
            aria-pressed={selectedTopic === topic.id}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
              selectedTopic === topic.id
                ? 'bg-oven-black text-flour border-oven-black'
                : 'bg-ledger/70 text-oven-black/80 border-rule hover:border-verdigris/50'
            }`}
          >
            {topic.label}
          </button>
        ))}
      </div>

      {submittedNotice && (
        <div
          role="status"
          className="mb-6 p-4 rounded-2xl bg-verdigris/10 border border-verdigris/30 text-sm text-oven-black space-y-3"
        >
          <p className="flex items-start gap-2.5 text-verdigris font-semibold">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{submittedNotice}</span>
          </p>
          <div className="flex flex-wrap gap-2.5 pl-6">
            <a
              href={whatsappPrefilled}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-verdigris text-flour text-xs font-bold hover:bg-verdigris-lift transition-colors"
            >
              <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Send via WhatsApp</span>
            </a>
            <a
              href={mailtoUrl}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-flour border border-rule text-oven-black text-xs font-bold hover:bg-ledger transition-colors"
            >
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Open Email Draft</span>
            </a>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="contact-name" className="block text-xs font-semibold text-oven-black mb-1.5">
              Full Name <span className="text-status-unbalanced">*</span>
            </label>
            <input
              id="contact-name"
              name="name"
              type="text"
              value={values.name}
              onChange={handleChange}
              placeholder="Amaka Okafor"
              aria-invalid={!!errors.name}
              aria-describedby={errors.name ? 'contact-name-err' : undefined}
              className={`w-full px-4 py-2.5 rounded-xl bg-ledger/40 border text-sm text-oven-black placeholder-oven-black/40 focus:outline-none focus:ring-2 focus:ring-verdigris ${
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
            <label htmlFor="contact-email" className="block text-xs font-semibold text-oven-black mb-1.5">
              Work Email <span className="text-status-unbalanced">*</span>
            </label>
            <input
              id="contact-email"
              name="email"
              type="email"
              value={values.email}
              onChange={handleChange}
              placeholder="amaka@company.com"
              aria-invalid={!!errors.email}
              aria-describedby={errors.email ? 'contact-email-err' : undefined}
              className={`w-full px-4 py-2.5 rounded-xl bg-ledger/40 border text-sm text-oven-black placeholder-oven-black/40 focus:outline-none focus:ring-2 focus:ring-verdigris ${
                errors.email ? 'border-status-unbalanced' : 'border-rule'
              }`}
            />
            {errors.email && (
              <p id="contact-email-err" className="text-xs text-status-unbalanced mt-1">
                {errors.email}
              </p>
            )}
          </div>
        </div>

        <div>
          <label htmlFor="contact-subject" className="block text-xs font-semibold text-oven-black mb-1.5">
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
            className={`w-full px-4 py-2.5 rounded-xl bg-ledger/40 border text-sm text-oven-black placeholder-oven-black/40 focus:outline-none focus:ring-2 focus:ring-verdigris ${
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
          <label htmlFor="contact-message" className="block text-xs font-semibold text-oven-black mb-1.5">
            Tell us about your operations <span className="text-status-unbalanced">*</span>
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
            className={`w-full px-4 py-2.5 rounded-xl bg-ledger/40 border text-sm text-oven-black placeholder-oven-black/40 focus:outline-none focus:ring-2 focus:ring-verdigris resize-none ${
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
          className="w-full inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-full bg-verdigris text-flour font-bold text-sm hover:bg-verdigris-lift transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-verdigris cursor-pointer"
        >
          <Send className="w-4 h-4" aria-hidden="true" />
          <span>{isDemoMode ? 'Request Demo Slot' : 'Submit Inquiry'}</span>
        </button>
      </form>
    </div>
  );
}
