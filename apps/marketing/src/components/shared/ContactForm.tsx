/**
 * @file Contact Form component with strict frontend validation and transparent submission status.
 */

import React, { useState } from 'react';
import { Send, CheckCircle2 } from 'lucide-react';
import { validateContactForm } from '../../utils/validation';
import type { ContactFormValues } from '../../types';

export interface ContactFormProps {
  className?: string;
}

/**
 * @description Contact inquiry form with client-side field validation.
 * @param {ContactFormProps} props - Component styling props.
 * @returns {React.ReactElement} Contact form element.
 */
export function ContactForm({ className = '' }: ContactFormProps): React.ReactElement {
  const [values, setValues] = useState<ContactFormValues>({
    name: '',
    email: '',
    subject: '',
    message: '',
  });

  const [errors, setErrors] = useState<Partial<Record<keyof ContactFormValues, string>>>({});
  const [validatedNotice, setValidatedNotice] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setValues((prev) => ({ ...prev, [name]: value }));
    if (errors[name as keyof ContactFormValues]) {
      setErrors((prev) => ({ ...prev, [name]: undefined }));
    }
    setValidatedNotice(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    const result = validateContactForm(values);

    if (!result.isValid) {
      setErrors(result.errors);
      setIsSubmitting(false);
      setValidatedNotice(null);
      return;
    }

    setErrors({});
    setIsSubmitting(false);
    // Explicitly follows specification: do not simulate fake backend success message
    setValidatedNotice(
      'Client validation passed: All fields are properly formatted. Backend API integration is scheduled for the full platform release.'
    );
  };

  return (
    <div className={`bg-ledger p-6 sm:p-8 rounded-2xl border border-rule font-sans ${className}`}>
      <h3 className="text-xl font-bold text-oven-black mb-1">Send an Inquiry</h3>
      <p className="text-xs text-oven-black/70 mb-6">
        Have questions about scaling across departments or shifts? Our team responds within 24
        hours.
      </p>

      {validatedNotice && (
        <div
          role="status"
          className="mb-6 p-4 rounded-xl bg-verdigris/10 border border-verdigris/30 text-xs text-verdigris flex items-start gap-2.5"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{validatedNotice}</span>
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

        {/* Email */}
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
            placeholder="Inquiry regarding multi-department business setup"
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

        {/* Message */}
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
            placeholder="Tell us about your bakery, current shift volume, and operational challenges..."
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
          disabled={isSubmitting}
          className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-verdigris text-flour font-semibold text-sm hover:bg-verdigris-lift transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-verdigris cursor-pointer"
        >
          <Send className="w-4 h-4" />
          <span>Submit Inquiry</span>
        </button>
      </form>
    </div>
  );
}
