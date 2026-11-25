import { useEffect, useMemo, useRef, useState } from 'react';
import { PhoneCall } from 'lucide-react';
import { BuilderAdmin } from './components/BuilderAdmin';
import { BuyerChat } from './components/BuyerChat';
import { SalesContactModal } from './components/SalesContactModal';
import {
  seedSampleKnowledgeSource,
  subscribeAllKnowledgeSources,
  subscribeSalesInquiries,
} from './services/firestoreService';
import type { ActiveTab, ChatMessage, KnowledgeSource, SalesInquiry } from './types';

const SEEDED_FLAG_KEY = 'auraestate_firestore_seeded_v1';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('chat');
  const [knowledgeSources, setKnowledgeSources] = useState<KnowledgeSource[]>([]);
  const [isLoadingSources, setIsLoadingSources] = useState(true);
  const [inquiries, setInquiries] = useState<SalesInquiry[]>([]);
  const [firestoreError, setFirestoreError] = useState<Error | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isSalesModalOpen, setIsSalesModalOpen] = useState(false);
  const autoSeedTriggeredRef = useRef(false);

  // Subscribe directly to Firestore collections (public, no sign-in required)
  useEffect(() => {
    const unsubSources = subscribeAllKnowledgeSources(
      (items) => {
        setKnowledgeSources(items);
        setIsLoadingSources(false);

        if (
          items.length === 0 &&
          !autoSeedTriggeredRef.current &&
          !localStorage.getItem(SEEDED_FLAG_KEY)
        ) {
          autoSeedTriggeredRef.current = true;
          localStorage.setItem(SEEDED_FLAG_KEY, 'true');
          void seedSampleKnowledgeSource('public-builder').catch((err) => {
            setFirestoreError(err instanceof Error ? err : new Error(String(err)));
          });
        }
      },
      (err) => {
        setIsLoadingSources(false);
        setFirestoreError(err);
      }
    );

    const unsubInquiries = subscribeSalesInquiries(
      (items) => {
        setInquiries(items);
      },
      (err) => {
        setFirestoreError(err);
      }
    );

    return () => {
      unsubSources();
      unsubInquiries();
    };
  }, []);

  if (firestoreError) {
    throw firestoreError;
  }

  const activeSources = useMemo(
    () => knowledgeSources.filter((src) => src.isActive),
    [knowledgeSources]
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F5F0] text-[#1C1917]">
      {/* Top Navigation */}
      <header className="sticky top-0 z-30 bg-[#F7F5F0]/95 backdrop-blur-sm border-b border-[#E2DDD5]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4 sm:gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('chat')}
            className="font-display text-2xl font-semibold tracking-tight text-[#0F172A] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F172A] rounded"
          >
            AuraEstate
          </button>

          <nav
            aria-label="Workspace views"
            className="flex items-center gap-1 p-1 rounded-lg bg-[#EAE6DE] border border-[#DDD7CC]"
          >
            <button
              type="button"
              onClick={() => setActiveTab('chat')}
              className={`px-3.5 py-1.5 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'chat'
                  ? 'bg-white text-[#0F172A] shadow-xs'
                  : 'text-[#57534E] hover:text-[#0F172A]'
              }`}
            >
              Buyer Chat
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('admin')}
              className={`px-3.5 py-1.5 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'admin'
                  ? 'bg-white text-[#0F172A] shadow-xs'
                  : 'text-[#57534E] hover:text-[#0F172A]'
              }`}
            >
              Builder Admin
            </button>
          </nav>

          <div className="hidden sm:flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setIsSalesModalOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0F172A] text-white text-xs font-medium hover:bg-[#1E293B] transition-colors whitespace-nowrap shrink-0"
            >
              <PhoneCall className="w-3.5 h-3.5" />
              <span>
                {inquiries.length > 0
                  ? `Sales Team (${inquiries.length})`
                  : 'Connect with Sales'}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Active View */}
      <main className="flex-1">
        {activeTab === 'chat' ? (
          <BuyerChat
            activeSources={activeSources}
            allSourcesCount={knowledgeSources.length}
            isLoadingSources={isLoadingSources}
            messages={messages}
            setMessages={setMessages}
            onOpenAdmin={() => setActiveTab('admin')}
            onOpenSalesModal={() => setIsSalesModalOpen(true)}
          />
        ) : (
          <BuilderAdmin
            sources={knowledgeSources}
            inquiries={inquiries}
            isLoadingSources={isLoadingSources}
            onSwitchToChat={() => setActiveTab('chat')}
          />
        )}
      </main>

      <SalesContactModal
        isOpen={isSalesModalOpen}
        onClose={() => setIsSalesModalOpen(false)}
        activeProjectNames={activeSources.map((s) => s.title)}
      />
    </div>
  );
}
