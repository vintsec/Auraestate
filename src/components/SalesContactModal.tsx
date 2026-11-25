import React, { useState } from 'react';
import { CheckCircle2, Loader2, PhoneCall, X } from 'lucide-react';
import {
  MAX_INQUIRY_CONTACT_LEN,
  MAX_INQUIRY_NAME_LEN,
  MAX_INQUIRY_NOTES_LEN,
  submitSalesInquiry,
} from '../services/firestoreService';

interface SalesContactModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeProjectNames: string[];
}

export const SalesContactModal: React.FC<SalesContactModalProps> = ({
  isOpen,
  onClose,
  activeProjectNames,
}) => {
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const [preferredUnit, setPreferredUnit] = useState('3 BHK Residence');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!name.trim()) {
      setError('Please enter your full name.');
      return;
    }
    if (!contact.trim() || contact.trim().length < 4) {
      setError('Please enter a valid phone number or email address.');
      return;
    }

    setIsSubmitting(true);
    try {
      await submitSalesInquiry({
        name: name.trim(),
        contact: contact.trim(),
        preferredUnit: preferredUnit.trim(),
        notes: notes.trim(),
      });
      setSubmitted(true);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to save your request right now.';
      try {
        const parsed = JSON.parse(msg);
        setError(parsed.error || 'Unable to submit request. Please try again.');
      } catch {
        setError(msg);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetAndClose = () => {
    setSubmitted(false);
    setName('');
    setContact('');
    setNotes('');
    setError('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/60 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sales-modal-title"
    >
      <div className="w-full max-w-lg rounded-xl bg-white border border-[#E2DDD5] shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#EFECE6] bg-[#FAF8F5]">
          <div>
            <h2 id="sales-modal-title" className="font-display text-2xl font-semibold text-[#0F172A]">
              Connect with Sales Advisory
            </h2>
            <p className="text-xs text-[#57534E] mt-0.5">
              {activeProjectNames.length > 0
                ? `Regarding ${activeProjectNames[0]}`
                : 'Private consultation & site visit scheduling'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleResetAndClose}
            className="p-2 rounded-lg text-[#57534E] hover:text-[#0F172A] hover:bg-[#EFECE6] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F172A]"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {submitted ? (
          <div className="p-8 text-center">
            <div className="mx-auto w-12 h-12 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] flex items-center justify-center text-[#047857] mb-4">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <h3 className="text-lg font-semibold text-[#0F172A]">Request Saved</h3>
            <p className="text-sm text-[#57534E] mt-2 max-w-sm mx-auto leading-relaxed">
              Thank you, {name}. Your callback request has been logged for our sales advisory
              desk, and a specialist will reach out via{' '}
              <span className="font-medium text-[#1C1917]">{contact}</span>.
            </p>
            <button
              type="button"
              onClick={handleResetAndClose}
              className="mt-6 px-5 py-2.5 rounded-lg bg-[#0F172A] text-white text-sm font-medium hover:bg-[#1E293B] transition-colors whitespace-nowrap"
            >
              Return to Concierge
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-6 space-y-4">
            {error && (
              <div className="px-3.5 py-2.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#B91C1C]">
                {error}
              </div>
            )}

            <div>
              <label htmlFor="buyer-name" className="block text-xs font-medium text-[#292524] mb-1.5">
                Full Name
              </label>
              <input
                id="buyer-name"
                type="text"
                maxLength={MAX_INQUIRY_NAME_LEN}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Aarav Mehta"
                disabled={isSubmitting}
                className="w-full px-3.5 py-2.5 rounded-lg border border-[#D6D1C7] bg-white text-sm text-[#1C1917] placeholder:text-[#A8A29E] focus:outline-none focus:border-[#0F172A]"
              />
            </div>

            <div>
              <label htmlFor="buyer-contact" className="block text-xs font-medium text-[#292524] mb-1.5">
                Phone Number or Email
              </label>
              <input
                id="buyer-contact"
                type="text"
                maxLength={MAX_INQUIRY_CONTACT_LEN}
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                placeholder="+91 98200 00000 or name@domain.com"
                disabled={isSubmitting}
                className="w-full px-3.5 py-2.5 rounded-lg border border-[#D6D1C7] bg-white text-sm text-[#1C1917] placeholder:text-[#A8A29E] focus:outline-none focus:border-[#0F172A]"
              />
            </div>

            <div>
              <label htmlFor="preferred-unit" className="block text-xs font-medium text-[#292524] mb-1.5">
                Configuration Interest
              </label>
              <select
                id="preferred-unit"
                value={preferredUnit}
                onChange={(e) => setPreferredUnit(e.target.value)}
                disabled={isSubmitting}
                className="w-full px-3.5 py-2.5 rounded-lg border border-[#D6D1C7] bg-white text-sm text-[#1C1917] focus:outline-none focus:border-[#0F172A]"
              >
                <option value="2 BHK Residence">2 BHK Residence</option>
                <option value="3 BHK Residence">3 BHK Residence</option>
                <option value="4 BHK / Penthouse Suite">4 BHK / Penthouse Suite</option>
                <option value="General Project Walkthrough">General Project Walkthrough</option>
              </select>
            </div>

            <div>
              <label htmlFor="buyer-notes" className="block text-xs font-medium text-[#292524] mb-1.5">
                Specific Questions or Preferred Visit Time
              </label>
              <textarea
                id="buyer-notes"
                rows={3}
                maxLength={MAX_INQUIRY_NOTES_LEN}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Share floor preference, viewing schedule, or specific queries..."
                disabled={isSubmitting}
                className="w-full px-3.5 py-2.5 rounded-lg border border-[#D6D1C7] bg-white text-sm text-[#1C1917] placeholder:text-[#A8A29E] focus:outline-none focus:border-[#0F172A] resize-none"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={handleResetAndClose}
                disabled={isSubmitting}
                className="px-4 py-2.5 rounded-lg border border-[#D6D1C7] text-sm font-medium text-[#44403C] hover:bg-[#F3F0EA] transition-colors whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0F172A] text-white text-sm font-medium hover:bg-[#1E293B] disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Saving...
                  </>
                ) : (
                  <>
                    <PhoneCall className="w-4 h-4" />
                    Request Callback
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
