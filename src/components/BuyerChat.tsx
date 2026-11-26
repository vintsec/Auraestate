import React, { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  ArrowRight,
  Building2,
  Check,
  Copy,
  Download,
  FileText,
  Loader2,
  PhoneCall,
  RotateCcw,
  Send,
  SlidersHorizontal,
  Square,
} from 'lucide-react';
import { STARTER_PROMPTS } from '../data/defaultKnowledge';
import type { ChatMessage, KnowledgeSource } from '../types';
import {
  downloadKnowledgeBrochure,
  isDownloadableBrochure,
} from '../utils/pdfDownload';

interface BuyerChatProps {
  activeSources: KnowledgeSource[];
  allSourcesCount: number;
  isLoadingSources: boolean;
  messages: ChatMessage[];
  setMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  onOpenAdmin: () => void;
  onOpenSalesModal: () => void;
}

const HERO_IMAGE_PATH = '/src/assets/images/auraestate_luxury_residence_1795586959708.jpg';

const TITLE_STOPWORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'from',
  'project',
  'dossier',
  'brochure',
  'residences',
  'residence',
  'tower',
  'phase',
  'price',
  'sheet',
]);

function getMatchingBrochures(
  messageText: string,
  activeSources: KnowledgeSource[]
): KnowledgeSource[] {
  const downloadable = activeSources.filter(isDownloadableBrochure);
  if (downloadable.length === 0) return [];

  const lower = messageText.toLowerCase();
  const matched = downloadable.filter((src) => {
    if (lower.includes(`#download-brochure:${src.id.toLowerCase()}`)) {
      return true;
    }
    const keywords = src.title
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 4 && !TITLE_STOPWORDS.has(w));
    return keywords.some((kw) => lower.includes(kw));
  });

  if (matched.length > 0) {
    return matched;
  }

  if (lower.includes('brochure') || lower.includes('pdf') || lower.includes('download')) {
    return downloadable;
  }

  return [];
}

export const BuyerChat: React.FC<BuyerChatProps> = ({
  activeSources,
  allSourcesCount,
  isLoadingSources,
  messages,
  setMessages,
  onOpenAdmin,
  onOpenSalesModal,
}) => {
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [imageFailed, setImageFailed] = useState(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages]);

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  const handleDownloadBrochure = async (source: KnowledgeSource) => {
    if (downloadingId === source.id) return;
    setDownloadError(null);
    setDownloadingId(source.id);
    try {
      await downloadKnowledgeBrochure(source);
    } catch (err) {
      setDownloadError(
        err instanceof Error ? err.message : 'Unable to download the brochure PDF right now.'
      );
      setTimeout(() => setDownloadError(null), 4500);
    } finally {
      setDownloadingId(null);
    }
  };

  const handleStopStreaming = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setIsStreaming(false);
    setMessages((prev) =>
      prev.map((m) => (m.isStreaming ? { ...m, isStreaming: false } : m))
    );
  };

  const handleSend = async (overridePrompt?: string) => {
    const promptText = (overridePrompt ?? input).trim();
    if (!promptText || isStreaming) return;

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      text: promptText,
      createdAt: new Date().toISOString(),
    };

    const assistantId = `model-${Date.now() + 1}`;
    const assistantPlaceholder: ChatMessage = {
      id: assistantId,
      role: 'model',
      text: '',
      createdAt: new Date().toISOString(),
      isStreaming: true,
    };

    const historyForApi = [...messages, userMsg]
      .filter((m) => !m.isError && m.text.trim().length > 0)
      .map((m) => ({ role: m.role, text: m.text }));

    setMessages((prev) => [...prev, userMsg, assistantPlaceholder]);
    if (!overridePrompt) {
      setInput('');
    }
    setIsStreaming(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: historyForApi,
          knowledgeSources: activeSources.map((s) => ({
            id: s.id,
            title: s.title,
            type: s.type,
            content: s.content,
            pageCount: s.pageCount,
            fileName: s.fileName,
            hasBrochure: isDownloadableBrochure(s),
          })),
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errPayload = await response.json().catch(() => ({}));
        throw new Error(errPayload.error || `Request failed (${response.status})`);
      }

      if (!response.body) {
        throw new Error('Streaming response body is unavailable.');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let accumulatedText = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() ?? '';

        for (const evt of events) {
          const lines = evt.split('\n');
          for (const line of lines) {
            if (!line.startsWith('data: ')) continue;
            const rawJson = line.slice(6).trim();
            if (!rawJson) continue;

            let parsed: { text?: string; error?: string; done?: boolean };
            try {
              parsed = JSON.parse(rawJson);
            } catch {
              continue;
            }

            if (parsed.error) {
              throw new Error(parsed.error);
            }

            if (parsed.text) {
              accumulatedText += parsed.text;
              const nextText = accumulatedText;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId ? { ...m, text: nextText } : m
                )
              );
            }
          }
        }
      }

      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? {
                ...m,
                text:
                  m.text.trim().length > 0
                    ? m.text
                    : 'No response was generated. Please try rephrasing your question.',
                isStreaming: false,
              }
            : m
        )
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      const message =
        err instanceof Error ? err.message : 'Unable to reach the assistant right now.';
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? {
                ...m,
                text: message,
                isStreaming: false,
                isError: true,
              }
            : m
        )
      );
    } finally {
      setIsStreaming(false);
      abortControllerRef.current = null;
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleResetChat = () => {
    if (isStreaming) {
      handleStopStreaming();
    }
    setMessages([]);
    textareaRef.current?.focus();
  };

  const totalIndexedChars = activeSources.reduce((sum, s) => sum + s.charCount, 0);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Main Conversation Column */}
        <section className="lg:col-span-8 flex flex-col bg-white border border-[#E2DDD5] rounded-xl overflow-hidden min-h-[calc(100vh-8.5rem)]">
          {/* Chat Workspace Sub-bar */}
          <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-[#EFECE6] bg-[#FAF8F5]">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#0F172A] truncate">
                Buyer Advisory Concierge
              </p>
              <p className="text-xs text-[#57534E] tabular-nums truncate">
                {isLoadingSources
                  ? 'Syncing project dossiers...'
                  : activeSources.length === 0
                    ? 'No active project dossiers published'
                    : `Advising on ${activeSources.length} active project ${
                        activeSources.length === 1 ? 'dossier' : 'dossiers'
                      } · ${totalIndexedChars.toLocaleString()} chars`}
              </p>
            </div>

            {messages.length > 0 && (
              <button
                type="button"
                onClick={handleResetChat}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D6D1C7] bg-white text-xs font-medium text-[#292524] hover:bg-[#F3F0EA] transition-colors whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                New Chat
              </button>
            )}
          </div>

          {downloadError && (
            <div className="px-5 py-2.5 bg-[#FEF2F2] border-b border-[#FECACA] text-xs text-[#B91C1C]">
              {downloadError}
            </div>
          )}

          {/* Messages or Welcome State */}
          <div className="flex-1 overflow-y-auto px-5 sm:px-7 py-6">
            {messages.length === 0 ? (
              <div className="space-y-7">
                {/* Architectural Welcome Banner */}
                <div className="relative rounded-xl overflow-hidden border border-[#E2DDD5] aspect-[16/8] sm:aspect-[16/7] bg-[#0F172A]">
                  {!imageFailed ? (
                    <img
                      src={HERO_IMAGE_PATH}
                      alt="Contemporary luxury residential tower with landscaped courtyard at golden hour"
                      referrerPolicy="no-referrer"
                      onError={() => setImageFailed(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-[#0F172A] via-[#1E293B] to-[#334155] flex items-center justify-center">
                      <Building2 className="w-12 h-12 text-white/25" />
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0F172A]/90 via-[#0F172A]/45 to-transparent" />
                  <div className="absolute inset-x-0 bottom-0 p-5 sm:p-7">
                    <p className="text-xs font-medium tracking-wider uppercase text-[#E2C99A] mb-1.5">
                      Private Residence Advisory
                    </p>
                    <h1 className="font-display text-3xl sm:text-4xl font-semibold text-white leading-tight [text-wrap:balance] max-w-2xl">
                      Verified project insights, direct from builder documentation.
                    </h1>
                    <p className="text-sm text-white/85 mt-2 max-w-xl leading-relaxed">
                      Ask about floor configurations, RERA carpet areas, milestone payment schedules,
                      and curated amenities. Every detail is verified directly from official developer records.
                    </p>
                  </div>
                </div>

                {/* Empty Notice if no published documents yet */}
                {!isLoadingSources && activeSources.length === 0 && (
                  <div className="rounded-xl border border-[#E6D5B8] bg-[#FDF9F2] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-[#0F172A]">
                        No active project dossiers published yet
                      </p>
                      <p className="text-xs text-[#57534E] mt-0.5">
                        {allSourcesCount > 0
                          ? 'Activate an existing source or upload a PDF brochure in Builder Admin.'
                          : 'Open Builder Admin to load the sample dossier, add notes, or upload PDF brochures.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={onOpenAdmin}
                      className="px-4 py-2 rounded-lg bg-[#0F172A] text-white text-xs font-medium hover:bg-[#1E293B] transition-colors whitespace-nowrap shrink-0"
                    >
                      Open Builder Admin
                    </button>
                  </div>
                )}

                {/* Suggested Starter Prompts */}
                <div>
                  <h2 className="font-sans text-xs font-semibold uppercase tracking-wider text-[#57534E] mb-3">
                    Suggested Inquiries
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {STARTER_PROMPTS.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => handleSend(prompt)}
                        disabled={isStreaming}
                        className="group text-left p-4 rounded-xl border border-[#E2DDD5] bg-[#FAF8F5] hover:bg-white hover:border-[#0F172A] transition-colors flex items-start justify-between gap-3 disabled:opacity-50"
                      >
                        <span className="text-sm font-medium text-[#1C1917] leading-snug">
                          {prompt}
                        </span>
                        <ArrowRight className="w-4 h-4 text-[#8C6D3F] shrink-0 mt-0.5 transition-transform group-hover:translate-x-0.5" />
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-6">
                {messages.map((msg) => {
                  const isUser = msg.role === 'user';
                  const footerBrochures =
                    !isUser && !msg.isStreaming && !msg.isError
                      ? getMatchingBrochures(msg.text, activeSources)
                      : [];

                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                    >
                      <div className="flex items-center gap-2 mb-1.5 text-xs text-[#78716C]">
                        <span className="font-medium text-[#292524]">
                          {isUser ? 'You' : 'AuraEstate Concierge'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {new Date(msg.createdAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>

                      {isUser ? (
                        <div className="max-w-[85%] sm:max-w-[78%] rounded-xl rounded-tr-sm bg-[#0F172A] text-white px-4 py-3 text-sm leading-relaxed">
                          {msg.text}
                        </div>
                      ) : (
                        <div
                          className={`w-full max-w-[96%] sm:max-w-[92%] rounded-xl rounded-tl-sm border px-5 py-4 ${
                            msg.isError
                              ? 'border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]'
                              : 'border-[#E2DDD5] bg-[#FAF8F5]'
                          }`}
                        >
                          {msg.isError ? (
                            <p className="text-sm">{msg.text}</p>
                          ) : msg.text.length === 0 && msg.isStreaming ? (
                            <div className="flex items-center gap-2 text-sm text-[#57534E]">
                              <span>Preparing portfolio guidance</span>
                              <span className="inline-block w-1.5 h-4 bg-[#8C6D3F] animate-pulse align-middle" />
                            </div>
                          ) : (
                            <div className="aura-markdown overflow-x-auto">
                              <ReactMarkdown
                                remarkPlugins={[remarkGfm]}
                                components={{
                                  a: ({ href, children }) => {
                                    if (href && href.startsWith('#download-brochure:')) {
                                      const targetId = href
                                        .slice('#download-brochure:'.length)
                                        .trim();
                                      const matchedSource =
                                        activeSources.find((s) => s.id === targetId) ||
                                        activeSources.find(isDownloadableBrochure);

                                      if (!matchedSource) {
                                        return (
                                          <span className="font-medium text-[#8C6D3F]">
                                            {children}
                                          </span>
                                        );
                                      }

                                      const isDownloadingThis =
                                        downloadingId === matchedSource.id;
                                      return (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            void handleDownloadBrochure(matchedSource)
                                          }
                                          disabled={isDownloadingThis}
                                          className="inline-flex items-center gap-1.5 my-1 px-3 py-1.5 rounded-lg border border-[#D6D1C7] bg-white text-xs font-semibold text-[#0F172A] hover:border-[#0F172A] hover:bg-[#F3F0EA] transition-colors align-middle"
                                        >
                                          {isDownloadingThis ? (
                                            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#8C6D3F]" />
                                          ) : (
                                            <Download className="w-3.5 h-3.5 text-[#8C6D3F]" />
                                          )}
                                          <span>{children}</span>
                                        </button>
                                      );
                                    }

                                    return (
                                      <a
                                        href={href}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="text-[#8C6D3F] underline underline-offset-2 hover:text-[#0F172A]"
                                      >
                                        {children}
                                      </a>
                                    );
                                  },
                                }}
                              >
                                {msg.text}
                              </ReactMarkdown>
                              {msg.isStreaming && (
                                <span className="inline-block w-1.5 h-4 ml-1 bg-[#8C6D3F] animate-pulse align-middle" />
                              )}
                            </div>
                          )}

                          {!msg.isStreaming && !msg.isError && msg.text.length > 0 && (
                            <div className="mt-3 pt-3 border-t border-[#EAE6DE] flex flex-wrap items-center justify-between gap-2.5">
                              <div className="flex flex-wrap items-center gap-3">
                                <button
                                  type="button"
                                  onClick={() => handleCopy(msg.id, msg.text)}
                                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#57534E] hover:text-[#0F172A] transition-colors"
                                >
                                  {copiedId === msg.id ? (
                                    <>
                                      <Check className="w-3.5 h-3.5 text-[#047857]" />
                                      <span>Copied</span>
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="w-3.5 h-3.5" />
                                      <span>Copy response</span>
                                    </>
                                  )}
                                </button>

                                {footerBrochures.map((brochure) => {
                                  const isBusy = downloadingId === brochure.id;
                                  return (
                                    <button
                                      key={brochure.id}
                                      type="button"
                                      onClick={() => void handleDownloadBrochure(brochure)}
                                      disabled={isBusy}
                                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#D6D1C7] bg-white text-xs font-medium text-[#0F172A] hover:border-[#0F172A] hover:bg-[#F3F0EA] transition-colors disabled:opacity-50"
                                    >
                                      {isBusy ? (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#8C6D3F]" />
                                      ) : (
                                        <Download className="w-3.5 h-3.5 text-[#8C6D3F]" />
                                      )}
                                      <span className="truncate max-w-[200px]">
                                        {brochure.title} (PDF)
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>

                              {(msg.text.toLowerCase().includes('sales') ||
                                msg.text.toLowerCase().includes('callback') ||
                                msg.text.toLowerCase().includes('relationship desk')) && (
                                <button
                                  type="button"
                                  onClick={onOpenSalesModal}
                                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#8C6D3F] hover:text-[#0F172A] transition-colors"
                                >
                                  <PhoneCall className="w-3.5 h-3.5" />
                                  <span>Connect with Sales Team</span>
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
                <div ref={messagesEndRef} />
              </div>
            )}
          </div>

          {/* Chat Input Composer */}
          <div className="border-t border-[#EFECE6] bg-white p-4 sm:px-6 sm:py-4">
            <div className="flex items-end gap-3 rounded-xl border border-[#D6D1C7] bg-[#FAF8F5] px-3.5 py-2.5 focus-within:border-[#0F172A] focus-within:bg-white transition-colors">
              <textarea
                ref={textareaRef}
                rows={2}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Ask about configurations, carpet area, pricing, or download brochures..."
                className="flex-1 bg-transparent text-sm leading-relaxed text-[#1C1917] placeholder:text-[#78716C] focus:outline-none resize-none max-h-32 py-1"
                disabled={isStreaming}
                aria-label="Ask a question about the property"
              />
              {isStreaming ? (
                <button
                  type="button"
                  onClick={handleStopStreaming}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#1E293B] text-white text-xs font-medium hover:bg-[#0F172A] transition-colors shrink-0 min-h-[40px]"
                  aria-label="Stop generating"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>Stop</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleSend()}
                  disabled={!input.trim()}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#0F172A] text-white text-xs font-medium hover:bg-[#1E293B] disabled:opacity-40 disabled:cursor-not-allowed transition-colors shrink-0 min-h-[40px]"
                  aria-label="Send message"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Ask</span>
                </button>
              )}
            </div>
            <p className="text-[11px] text-[#78716C] mt-2">
              Official project guidance curated by AuraEstate. Press Enter to send, Shift+Enter for a new line.
            </p>
          </div>
        </section>

        {/* Contextual Knowledge & Advisory Rail */}
        <aside className="lg:col-span-4 space-y-5">
          {/* Active Project Documents Panel */}
          <div className="bg-white border border-[#E2DDD5] rounded-xl p-5">
            <div className="flex items-center justify-between gap-3 pb-3.5 border-b border-[#EFECE6]">
              <div>
                <h2 className="font-sans text-sm font-semibold text-[#0F172A]">
                  Active Project Dossiers
                </h2>
                <p className="text-xs text-[#57534E] mt-0.5 tabular-nums">
                  {isLoadingSources
                    ? 'Loading project dossiers...'
                    : `${activeSources.length} active ${
                        activeSources.length === 1 ? 'dossier' : 'dossiers'
                      } synced`}
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenAdmin}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D6D1C7] text-xs font-medium text-[#292524] hover:bg-[#F3F0EA] transition-colors whitespace-nowrap shrink-0"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Manage
              </button>
            </div>

            {isLoadingSources ? (
              <div className="py-4 space-y-3">
                <div className="h-10 rounded-lg bg-[#F3F0EA] animate-pulse" />
                <div className="h-10 rounded-lg bg-[#F3F0EA] animate-pulse" />
              </div>
            ) : activeSources.length === 0 ? (
              <div className="py-6 text-center">
                <p className="text-sm text-[#57534E]">
                  No project dossiers are currently active.
                </p>
                <button
                  type="button"
                  onClick={onOpenAdmin}
                  className="mt-3 text-xs font-semibold text-[#0F172A] underline underline-offset-4 hover:text-[#8C6D3F]"
                >
                  Open Builder Admin to publish documents
                </button>
              </div>
            ) : (
              <ul className="divide-y divide-[#EFECE6] mt-1">
                {activeSources.map((src) => {
                  const downloadable = isDownloadableBrochure(src);
                  const isBusy = downloadingId === src.id;

                  return (
                    <li key={src.id} className="py-3 flex items-start gap-3">
                      <div className="p-2 rounded-lg bg-[#F3F0EA] text-[#0F172A] shrink-0 mt-0.5">
                        <FileText className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-[#1C1917] leading-snug truncate">
                          {src.title}
                        </p>
                        <p className="text-xs text-[#57534E] mt-1 tabular-nums">
                          {src.type === 'pdf' ? 'PDF Brochure' : 'Project Brief'}
                          {src.pageCount ? ` · ${src.pageCount} pages` : ''}
                          {' · '}
                          {src.charCount.toLocaleString()} chars
                        </p>
                      </div>
                      {downloadable && (
                        <button
                          type="button"
                          onClick={() => void handleDownloadBrochure(src)}
                          disabled={isBusy}
                          title={`Download ${src.title} PDF`}
                          aria-label={`Download ${src.title} PDF`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#D6D1C7] bg-[#FAF8F5] text-xs font-medium text-[#0F172A] hover:border-[#0F172A] hover:bg-white transition-colors shrink-0 disabled:opacity-50"
                        >
                          {isBusy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#8C6D3F]" />
                          ) : (
                            <Download className="w-3.5 h-3.5 text-[#8C6D3F]" />
                          )}
                          <span>PDF</span>
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Private Viewing / Sales Advisory Card */}
          <div className="bg-[#0F172A] text-white rounded-xl p-6">
            <p className="text-xs font-medium tracking-wider uppercase text-[#E2C99A]">
              Private Sales Desk
            </p>
            <h3 className="font-display text-2xl font-semibold text-white mt-1.5 leading-snug">
              Looking for bespoke floor availability or a private site tour?
            </h3>
            <p className="text-sm text-slate-300 mt-2.5 leading-relaxed">
              Connect directly with our relationship team for unit-specific inventory sheets, custom
              site walkthroughs, and official RERA dossiers.
            </p>
            <button
              type="button"
              onClick={onOpenSalesModal}
              className="mt-5 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-white text-[#0F172A] text-sm font-semibold hover:bg-[#F3F0EA] transition-colors whitespace-nowrap"
            >
              <PhoneCall className="w-4 h-4" />
              Request Sales Callback
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
};
