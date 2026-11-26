import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  FileText,
  FileUp,
  Loader2,
  PauseCircle,
  Pencil,
  PhoneCall,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { DEFAULT_KNOWLEDGE_SOURCES } from '../data/defaultKnowledge';
import {
  MAX_BROCHURE_URL_LEN,
  MAX_CONTENT_LEN,
  MAX_PDF_BLOB_BYTES,
  MAX_TITLE_LEN,
  attachOriginalPdfToSource,
  createKnowledgeSource,
  deleteKnowledgeSource,
  deleteSalesInquiry,
  seedSampleKnowledgeSource,
  toggleKnowledgeSourceActive,
  updateKnowledgeSource,
  updateSalesInquiryStatus,
} from '../services/firestoreService';
import type { KnowledgeSource, SalesInquiry, SalesInquiryStatus } from '../types';
import {
  downloadKnowledgeBrochure,
  isDownloadableBrochure,
} from '../utils/pdfDownload';
import { extractTextFromPdf } from '../utils/pdfExtractor';

interface BuilderAdminProps {
  sources: KnowledgeSource[];
  inquiries: SalesInquiry[];
  isLoadingSources: boolean;
  onSwitchToChat: () => void;
}

type AdminSection = 'knowledge' | 'inquiries';

const PUBLIC_BUILDER_AUTHOR_ID = 'public-builder';

export const BuilderAdmin: React.FC<BuilderAdminProps> = ({
  sources,
  inquiries,
  isLoadingSources,
  onSwitchToChat,
}) => {
  const [adminSection, setAdminSection] = useState<AdminSection>('knowledge');

  // Create Note state
  const [projectName, setProjectName] = useState('');
  const [projectDetails, setProjectDetails] = useState('');
  const [noteBrochureUrl, setNoteBrochureUrl] = useState('');
  const [isSavingNote, setIsSavingNote] = useState(false);
  const [noteError, setNoteError] = useState('');
  const [noteSuccess, setNoteSuccess] = useState('');

  // PDF upload state
  const [isDragging, setIsDragging] = useState(false);
  const [pdfBrochureUrl, setPdfBrochureUrl] = useState('');
  const [pdfStatus, setPdfStatus] = useState<'idle' | 'extracting' | 'error' | 'success'>('idle');
  const [pdfProgress, setPdfProgress] = useState('');
  const [pdfMessage, setPdfMessage] = useState('');

  // Inspect / Inline Edit state
  const [expandedSourceId, setExpandedSourceId] = useState<string | null>(null);
  const [editingSourceId, setEditingSourceId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');
  const [editBrochureUrl, setEditBrochureUrl] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [actionError, setActionError] = useState('');
  const [busySourceId, setBusySourceId] = useState<string | null>(null);
  const [downloadingSourceId, setDownloadingSourceId] = useState<string | null>(null);
  const [attachingSourceId, setAttachingSourceId] = useState<string | null>(null);
  const [attachTargetId, setAttachTargetId] = useState<string | null>(null);
  const [attachProgress, setAttachProgress] = useState('');
  const [isSeeding, setIsSeeding] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const attachFileInputRef = useRef<HTMLInputElement | null>(null);

  const parseReadableError = (err: unknown): string => {
    const raw = err instanceof Error ? err.message : String(err);
    try {
      const parsed = JSON.parse(raw);
      return parsed.error || raw;
    } catch {
      return raw;
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    setNoteError('');
    setNoteSuccess('');

    const title = projectName.trim();
    const content = projectDetails.trim();

    if (!title) {
      setNoteError('Please enter a Project Name or Document Title.');
      return;
    }
    if (content.length < 20) {
      setNoteError('Please enter project details, pricing, RERA, or amenities (at least 20 characters).');
      return;
    }

    setIsSavingNote(true);
    try {
      await createKnowledgeSource({
        title,
        type: 'note',
        content,
        brochureUrl: noteBrochureUrl.trim() || undefined,
        isActive: true,
        authorId: PUBLIC_BUILDER_AUTHOR_ID,
      });
      setProjectName('');
      setProjectDetails('');
      setNoteBrochureUrl('');
      setNoteSuccess(`"${title}" saved to Firestore and active for buyers.`);
      setTimeout(() => setNoteSuccess(''), 4000);
    } catch (err) {
      setNoteError(parseReadableError(err));
    } finally {
      setIsSavingNote(false);
    }
  };

  const processPdfFile = async (file: File) => {
    setPdfStatus('extracting');
    setPdfMessage('');
    setPdfProgress('Reading PDF structure...');

    const isPdfMime =
      file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    if (!isPdfMime) {
      setPdfStatus('error');
      setPdfMessage('Please upload a valid .pdf brochure or price sheet.');
      return;
    }

    try {
      const result = await extractTextFromPdf(file, (current, total) => {
        setPdfProgress(`Extracting page ${current} of ${total}...`);
      });

      const docId = `pdf-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const cleanTitle = file.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim();

      setPdfProgress('Saving extracted document to Firestore...');
      await createKnowledgeSource({
        id: docId,
        title: cleanTitle || file.name,
        type: 'pdf',
        content: result.text,
        pageCount: result.pageCount,
        fileName: file.name,
        brochureUrl: pdfBrochureUrl.trim() || undefined,
        hasPdfBlob: false,
        isActive: true,
        authorId: PUBLIC_BUILDER_AUTHOR_ID,
      });

      let storedExactBlob = false;
      let downloadModeNote = '';

      if (file.size <= MAX_PDF_BLOB_BYTES) {
        setPdfProgress('Saving original PDF for buyer download...');
        try {
          await attachOriginalPdfToSource(docId, file, (done, total) => {
            setPdfProgress(`Saving original PDF (${done}/${total} parts)...`);
          });
          storedExactBlob = true;
          downloadModeNote = ' Original PDF saved for direct buyer download.';
        } catch (blobErr) {
          downloadModeNote = ` Parsed text saved, but original PDF storage failed (${parseReadableError(blobErr)}). You can retry via "Attach Original PDF".`;
        }
      } else {
        downloadModeNote =
          ' Parsed text saved. Original file exceeds 20 MB—paste an External Brochure Download URL to enable downloads.';
      }

      setPdfBrochureUrl('');
      setPdfStatus(storedExactBlob || file.size > MAX_PDF_BLOB_BYTES ? 'success' : 'error');
      setPdfProgress('');
      setPdfMessage(
        `Saved ${result.pageCount} ${result.pageCount === 1 ? 'page' : 'pages'} (${result.text.length.toLocaleString()} chars) from "${file.name}".${downloadModeNote}`
      );
    } catch (err) {
      setPdfStatus('error');
      setPdfProgress('');
      setPdfMessage(parseReadableError(err));
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void processPdfFile(file);
    }
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void processPdfFile(file);
    }
  };

  const startEditing = (src: KnowledgeSource) => {
    setActionError('');
    setExpandedSourceId(null);
    setEditingSourceId(src.id);
    setEditTitle(src.title);
    setEditContent(src.content);
    setEditBrochureUrl(src.brochureUrl ?? '');
  };

  const cancelEditing = () => {
    setEditingSourceId(null);
    setEditTitle('');
    setEditContent('');
    setEditBrochureUrl('');
    setActionError('');
  };

  const handleSaveEdit = async (src: KnowledgeSource) => {
    setActionError('');
    if (!editTitle.trim() || editContent.trim().length < 20) {
      setActionError('Title is required and content must be at least 20 characters.');
      return;
    }
    setIsSavingEdit(true);
    try {
      await updateKnowledgeSource(src.id, {
        title: editTitle.trim(),
        content: editContent.trim(),
        brochureUrl: editBrochureUrl.trim(),
        isActive: src.isActive,
      });
      setEditingSourceId(null);
    } catch (err) {
      setActionError(parseReadableError(err));
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleTestDownload = async (src: KnowledgeSource) => {
    setActionError('');
    setDownloadingSourceId(src.id);
    try {
      await downloadKnowledgeBrochure(src);
    } catch (err) {
      setActionError(parseReadableError(err));
    } finally {
      setDownloadingSourceId(null);
    }
  };

  const triggerAttachOriginalPdf = (sourceId: string) => {
    setActionError('');
    setAttachTargetId(sourceId);
    attachFileInputRef.current?.click();
  };

  const handleAttachOriginalFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    const targetId = attachTargetId;
    e.target.value = '';
    if (!file || !targetId) return;

    const isPdfMime =
      file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    if (!isPdfMime) {
      setActionError('Please select a valid .pdf file to attach.');
      return;
    }

    setActionError('');
    setAttachingSourceId(targetId);
    setAttachProgress('Uploading original PDF...');
    try {
      await attachOriginalPdfToSource(targetId, file, (done, total) => {
        setAttachProgress(`Uploading (${done}/${total})...`);
      });
    } catch (err) {
      setActionError(parseReadableError(err));
    } finally {
      setAttachingSourceId(null);
      setAttachTargetId(null);
      setAttachProgress('');
    }
  };

  const handleToggle = async (src: KnowledgeSource) => {
    setActionError('');
    setBusySourceId(src.id);
    try {
      await toggleKnowledgeSourceActive(src.id, !src.isActive);
    } catch (err) {
      setActionError(parseReadableError(err));
    } finally {
      setBusySourceId(null);
    }
  };

  const handleDelete = async (src: KnowledgeSource) => {
    setActionError('');
    setBusySourceId(src.id);
    try {
      await deleteKnowledgeSource(src.id);
      if (editingSourceId === src.id) {
        cancelEditing();
      }
    } catch (err) {
      setActionError(parseReadableError(err));
    } finally {
      setBusySourceId(null);
    }
  };

  const handleRestoreSample = async () => {
    setActionError('');
    setIsSeeding(true);
    try {
      await seedSampleKnowledgeSource(PUBLIC_BUILDER_AUTHOR_ID);
    } catch (err) {
      setActionError(parseReadableError(err));
    } finally {
      setIsSeeding(false);
    }
  };

  const handleStatusChange = async (id: string, status: SalesInquiryStatus) => {
    try {
      await updateSalesInquiryStatus(id, status);
    } catch (err) {
      setActionError(parseReadableError(err));
    }
  };

  const handleDeleteInquiry = async (id: string) => {
    try {
      await deleteSalesInquiry(id);
    } catch (err) {
      setActionError(parseReadableError(err));
    }
  };

  const activeCount = sources.filter((s) => s.isActive).length;
  const totalChars = sources.reduce((acc, s) => acc + s.charCount, 0);
  const hasSample = sources.some((s) => s.id === DEFAULT_KNOWLEDGE_SOURCES[0].id);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8">
      {/* Page Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-[#E2DDD5]">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#8C6D3F]">
            Firestore Knowledge Console
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#0F172A] mt-1 [text-wrap:balance]">
            Builder Project Documentation
          </h1>
          <p className="text-sm text-[#57534E] mt-1.5 max-w-2xl">
            Add project notes, upload PDF brochures, and edit records directly in Firestore. All
            updates sync in real time across every buyer session.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#EAE6DE] border border-[#DDD7CC]">
            <button
              type="button"
              onClick={() => setAdminSection('knowledge')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                adminSection === 'knowledge'
                  ? 'bg-white text-[#0F172A] shadow-xs'
                  : 'text-[#57534E] hover:text-[#0F172A]'
              }`}
            >
              Knowledge Sources ({sources.length})
            </button>
            <button
              type="button"
              onClick={() => setAdminSection('inquiries')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                adminSection === 'inquiries'
                  ? 'bg-white text-[#0F172A] shadow-xs'
                  : 'text-[#57534E] hover:text-[#0F172A]'
              }`}
            >
              Sales Inquiries ({inquiries.length})
            </button>
          </div>

          <button
            type="button"
            onClick={onSwitchToChat}
            className="px-4 py-2 rounded-lg bg-[#0F172A] text-white text-xs font-medium hover:bg-[#1E293B] transition-colors whitespace-nowrap"
          >
            Test in Buyer Chat
          </button>
        </div>
      </div>

      {actionError && (
        <div className="mt-4 flex items-start gap-2 px-4 py-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#B91C1C]">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{actionError}</span>
        </div>
      )}

      {adminSection === 'inquiries' ? (
        <div className="mt-6 bg-white border border-[#E2DDD5] rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-[#EFECE6] bg-[#FAF8F5]">
            <h2 className="font-sans text-base font-semibold text-[#0F172A]">
              Buyer Callback & Site-Visit Inquiries
            </h2>
            <p className="text-xs text-[#57534E] mt-0.5 tabular-nums">
              {inquiries.length} total {inquiries.length === 1 ? 'request' : 'requests'} stored in
              Firestore
            </p>
          </div>

          {inquiries.length === 0 ? (
            <div className="p-10 text-center">
              <div className="mx-auto w-11 h-11 rounded-lg bg-[#F3F0EA] flex items-center justify-center text-[#57534E] mb-3">
                <PhoneCall className="w-5 h-5" />
              </div>
              <h3 className="text-base font-semibold text-[#0F172A]">No sales inquiries yet</h3>
              <p className="text-sm text-[#57534E] mt-1 max-w-md mx-auto">
                When buyers submit a callback request through the concierge, their contact details
                and configuration preferences appear here.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[#EFECE6]">
              {inquiries.map((inq) => (
                <li
                  key={inq.id}
                  className="p-5 sm:px-6 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="text-sm font-semibold text-[#0F172A]">{inq.name}</span>
                      <span className="text-xs text-[#57534E]" aria-hidden="true">·</span>
                      <span className="text-xs font-medium text-[#8C6D3F]">{inq.preferredUnit}</span>
                    </div>
                    <p className="text-xs text-[#292524] font-mono">{inq.contact}</p>
                    {inq.notes && (
                      <p className="text-xs text-[#57534E] leading-relaxed pt-1">{inq.notes}</p>
                    )}
                    <p className="text-[11px] text-[#78716C] tabular-nums pt-0.5">
                      Submitted {new Date(inq.submittedAt).toLocaleString()}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <select
                      aria-label={`Status for ${inq.name}`}
                      value={inq.status}
                      onChange={(e) =>
                        handleStatusChange(inq.id, e.target.value as SalesInquiryStatus)
                      }
                      className="px-3 py-1.5 rounded-lg border border-[#D6D1C7] bg-white text-xs font-medium text-[#1C1917] focus:outline-none focus:border-[#0F172A]"
                    >
                      <option value="new">New</option>
                      <option value="contacted">Contacted</option>
                      <option value="scheduled">Visit Scheduled</option>
                      <option value="closed">Closed</option>
                    </select>

                    <button
                      type="button"
                      onClick={() => handleDeleteInquiry(inq.id)}
                      className="p-2 rounded-lg border border-[#E2DDD5] text-[#78716C] hover:text-[#B91C1C] hover:border-[#FECACA] hover:bg-[#FEF2F2] transition-colors"
                      aria-label={`Delete inquiry from ${inq.name}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mt-6 items-start">
          {/* Left Column: Ingestion Forms */}
          <div className="lg:col-span-5 space-y-6">
            {/* Text / Notes Input */}
            <form
              onSubmit={handleAddNote}
              className="bg-white border border-[#E2DDD5] rounded-xl p-6 space-y-4"
            >
              <div>
                <h2 className="font-sans text-base font-semibold text-[#0F172A]">
                  Add Project Notes & Pricing
                </h2>
                <p className="text-xs text-[#57534E] mt-0.5">
                  Paste RERA numbers, carpet areas, milestone schedules, or sales briefs.
                </p>
              </div>

              {noteError && (
                <div className="flex items-start gap-2 px-3.5 py-2.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#B91C1C]">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{noteError}</span>
                </div>
              )}

              {noteSuccess && (
                <div className="flex items-start gap-2 px-3.5 py-2.5 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] text-xs text-[#047857]">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{noteSuccess}</span>
                </div>
              )}

              <div>
                <label htmlFor="project-name" className="block text-xs font-medium text-[#292524] mb-1.5">
                  Project Name / Document Title
                </label>
                <input
                  id="project-name"
                  type="text"
                  maxLength={MAX_TITLE_LEN}
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  disabled={isSavingNote}
                  placeholder="e.g., Skyline Tower B — Q4 Price Sheet & RERA"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#D6D1C7] bg-white text-sm text-[#1C1917] placeholder:text-[#A8A29E] focus:outline-none focus:border-[#0F172A]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="project-details" className="block text-xs font-medium text-[#292524]">
                    Project Details / Pricing / RERA / Amenities
                  </label>
                  <span className="text-[11px] text-[#78716C] tabular-nums">
                    {projectDetails.length.toLocaleString()} / {MAX_CONTENT_LEN.toLocaleString()}
                  </span>
                </div>
                <textarea
                  id="project-details"
                  rows={7}
                  maxLength={MAX_CONTENT_LEN}
                  value={projectDetails}
                  onChange={(e) => setProjectDetails(e.target.value)}
                  disabled={isSavingNote}
                  placeholder="Include unit configurations (2 BHK, 3 BHK), RERA carpet area, all-inclusive pricing, payment plan milestones, possession date, and location distances..."
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#D6D1C7] bg-white text-sm text-[#1C1917] placeholder:text-[#A8A29E] focus:outline-none focus:border-[#0F172A] leading-relaxed"
                />
              </div>

              <div>
                <label htmlFor="note-brochure-url" className="block text-xs font-medium text-[#292524] mb-1.5">
                  Official Brochure PDF URL <span className="text-[#78716C] font-normal">(optional)</span>
                </label>
                <input
                  id="note-brochure-url"
                  type="url"
                  maxLength={MAX_BROCHURE_URL_LEN}
                  value={noteBrochureUrl}
                  onChange={(e) => setNoteBrochureUrl(e.target.value)}
                  disabled={isSavingNote}
                  placeholder="https://example.com/project-brochure.pdf"
                  className="w-full px-3.5 py-2 rounded-lg border border-[#D6D1C7] bg-white text-sm text-[#1C1917] placeholder:text-[#A8A29E] focus:outline-none focus:border-[#0F172A]"
                />
              </div>

              <button
                type="submit"
                disabled={isSavingNote}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#0F172A] text-white text-sm font-medium hover:bg-[#1E293B] disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                {isSavingNote ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Saving to Firestore...
                  </>
                ) : (
                  <>
                    <Plus className="w-4 h-4" />
                    Add to Knowledge Base
                  </>
                )}
              </button>
            </form>

            {/* PDF Brochure Upload */}
            <div className="bg-white border border-[#E2DDD5] rounded-xl p-6 space-y-4">
              <div>
                <h2 className="font-sans text-base font-semibold text-[#0F172A]">
                  Upload PDF Brochure or Price Sheet
                </h2>
                <p className="text-xs text-[#57534E] mt-0.5">
                  Text is extracted in your browser and the original PDF (up to 20 MB) is stored for exact buyer downloads.
                </p>
              </div>

              <div>
                <label htmlFor="pdf-brochure-url" className="block text-xs font-medium text-[#292524] mb-1.5">
                  External Brochure Download URL <span className="text-[#78716C] font-normal">(optional, for large PDFs)</span>
                </label>
                <input
                  id="pdf-brochure-url"
                  type="url"
                  maxLength={MAX_BROCHURE_URL_LEN}
                  value={pdfBrochureUrl}
                  onChange={(e) => setPdfBrochureUrl(e.target.value)}
                  disabled={pdfStatus === 'extracting'}
                  placeholder="https://example.com/official-brochure.pdf"
                  className="w-full px-3.5 py-2 rounded-lg border border-[#D6D1C7] bg-white text-sm text-[#1C1917] placeholder:text-[#A8A29E] focus:outline-none focus:border-[#0F172A]"
                />
              </div>

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                className={`cursor-pointer rounded-xl border border-dashed px-5 py-8 text-center transition-colors ${
                  isDragging
                    ? 'border-[#0F172A] bg-[#F3F0EA]'
                    : 'border-[#C7C0B5] bg-[#FAF8F5] hover:border-[#0F172A] hover:bg-[#F3F0EA]'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,application/pdf"
                  onChange={handleFileChange}
                  className="hidden"
                  aria-label="Upload PDF brochure"
                />
                <div className="mx-auto w-10 h-10 rounded-lg bg-white border border-[#E2DDD5] flex items-center justify-center text-[#0F172A] mb-3">
                  <FileUp className="w-5 h-5" />
                </div>
                <p className="text-sm font-medium text-[#0F172A]">
                  {pdfStatus === 'extracting'
                    ? pdfProgress
                    : 'Drop a PDF brochure here, or click to browse'}
                </p>
                <p className="text-xs text-[#78716C] mt-1">
                  Supports multi-page PDF brochures, floor spec sheets & payment schedules
                </p>
              </div>

              {pdfStatus === 'error' && pdfMessage && (
                <div className="flex items-start gap-2 px-3.5 py-2.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#B91C1C]">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{pdfMessage}</span>
                </div>
              )}

              {pdfStatus === 'success' && pdfMessage && (
                <div className="flex items-start gap-2 px-3.5 py-2.5 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] text-xs text-[#047857]">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{pdfMessage}</span>
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Active Knowledge Sources List */}
          <div className="lg:col-span-7 bg-white border border-[#E2DDD5] rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[#EFECE6] bg-[#FAF8F5] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-sans text-base font-semibold text-[#0F172A]">
                  Firestore Knowledge Sources
                </h2>
                <p className="text-xs text-[#57534E] mt-0.5 tabular-nums">
                  {isLoadingSources
                    ? 'Syncing with Firestore...'
                    : `${activeCount} active · ${sources.length} total · ${totalChars.toLocaleString()} indexed chars`}
                </p>
              </div>

              {!hasSample && !isLoadingSources && (
                <button
                  type="button"
                  onClick={handleRestoreSample}
                  disabled={isSeeding}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D6D1C7] bg-white text-xs font-medium text-[#292524] hover:bg-[#F3F0EA] disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  {isSeeding ? 'Loading...' : 'Restore Sample Project'}
                </button>
              )}
            </div>

            {isLoadingSources ? (
              <div className="p-6 space-y-4">
                <div className="h-16 rounded-lg bg-[#F3F0EA] animate-pulse" />
                <div className="h-16 rounded-lg bg-[#F3F0EA] animate-pulse" />
              </div>
            ) : sources.length === 0 ? (
              <div className="p-10 text-center">
                <div className="mx-auto w-11 h-11 rounded-lg bg-[#F3F0EA] flex items-center justify-center text-[#57534E] mb-3">
                  <FileText className="w-5 h-5" />
                </div>
                <h3 className="text-base font-semibold text-[#0F172A]">No knowledge sources in Firestore</h3>
                <p className="text-sm text-[#57534E] mt-1.5 max-w-md mx-auto">
                  Add builder notes or upload a PDF brochure on the left, or load the sample luxury
                  project dossier to test Buyer Chat immediately.
                </p>
                <button
                  type="button"
                  onClick={handleRestoreSample}
                  disabled={isSeeding}
                  className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0F172A] text-white text-xs font-medium hover:bg-[#1E293B] disabled:opacity-50 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  {isSeeding ? 'Loading Sample...' : 'Load Sample Project Dossier'}
                </button>
              </div>
            ) : (
              <>
                <input
                  ref={attachFileInputRef}
                  type="file"
                  accept=".pdf,application/pdf"
                  onChange={handleAttachOriginalFileChange}
                  className="hidden"
                  aria-label="Attach original PDF file"
                />
                <ul className="divide-y divide-[#EFECE6]">
                {sources.map((src) => {
                  const isExpanded = expandedSourceId === src.id;
                  const isEditing = editingSourceId === src.id;
                  const isBusy = busySourceId === src.id;

                  return (
                    <li key={src.id} className="p-5 sm:px-6 transition-colors hover:bg-[#FCFBF9]">
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                        <div className="min-w-0 flex-1">
                          <h3 className="text-sm font-semibold text-[#0F172A] truncate">
                            {src.title}
                          </h3>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#57534E] mt-1 tabular-nums">
                            <span>{src.type === 'pdf' ? 'PDF Brochure' : 'Builder Note'}</span>
                            {src.pageCount !== undefined && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>
                                  {src.pageCount} {src.pageCount === 1 ? 'page' : 'pages'}
                                </span>
                              </>
                            )}
                            <span aria-hidden="true">·</span>
                            <span>{src.charCount.toLocaleString()} chars</span>
                            <span aria-hidden="true">·</span>
                            <span>
                              Updated{' '}
                              {new Date(src.updatedAt).toLocaleDateString(undefined, {
                                month: 'short',
                                day: 'numeric',
                              })}
                            </span>
                            {src.isSample && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-[#8C6D3F] font-medium">Sample Dossier</span>
                              </>
                            )}
                            {src.type === 'pdf' && !src.hasPdfBlob && !src.brochureUrl && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-[#B45309] font-medium">
                                  Original PDF not attached
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleToggle(src)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap disabled:opacity-50 ${
                              src.isActive
                                ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857] hover:bg-[#D1FAE5]'
                                : 'border-[#D6D1C7] bg-[#F3F0EA] text-[#57534E] hover:bg-[#EAE6DE]'
                            }`}
                            aria-label={src.isActive ? 'Pause source' : 'Activate source'}
                          >
                            {src.isActive ? (
                              <>
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Active</span>
                              </>
                            ) : (
                              <>
                                <PauseCircle className="w-3.5 h-3.5" />
                                <span>Paused</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              isEditing ? cancelEditing() : startEditing(src)
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D6D1C7] bg-white text-xs font-medium text-[#292524] hover:bg-[#F3F0EA] transition-colors whitespace-nowrap"
                            aria-label={isEditing ? 'Cancel editing' : `Edit ${src.title}`}
                          >
                            {isEditing ? (
                              <>
                                <X className="w-3.5 h-3.5" />
                                <span>Cancel</span>
                              </>
                            ) : (
                              <>
                                <Pencil className="w-3.5 h-3.5" />
                                <span>Edit</span>
                              </>
                            )}
                          </button>

                          {!isEditing && isDownloadableBrochure(src) && (
                            <button
                              type="button"
                              disabled={downloadingSourceId === src.id}
                              onClick={() => void handleTestDownload(src)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D6D1C7] bg-white text-xs font-medium text-[#292524] hover:bg-[#F3F0EA] transition-colors whitespace-nowrap disabled:opacity-50"
                              aria-label={`Download ${src.title} PDF`}
                            >
                              {downloadingSourceId === src.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#8C6D3F]" />
                              ) : (
                                <Download className="w-3.5 h-3.5 text-[#8C6D3F]" />
                              )}
                              <span>PDF</span>
                            </button>
                          )}

                          {!isEditing && src.type === 'pdf' && !src.hasPdfBlob && (
                            <button
                              type="button"
                              disabled={attachingSourceId === src.id}
                              onClick={() => triggerAttachOriginalPdf(src.id)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E6D5B8] bg-[#FDF9F2] text-xs font-medium text-[#8C6D3F] hover:border-[#8C6D3F] hover:bg-[#FAF3E6] transition-colors whitespace-nowrap disabled:opacity-50"
                              aria-label={`Attach original PDF for ${src.title}`}
                            >
                              {attachingSourceId === src.id ? (
                                <>
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  <span>{attachProgress || 'Uploading...'}</span>
                                </>
                              ) : (
                                <>
                                  <FileUp className="w-3.5 h-3.5" />
                                  <span>Attach Original PDF</span>
                                </>
                              )}
                            </button>
                          )}

                          {!isEditing && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedSourceId(isExpanded ? null : src.id)
                              }
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D6D1C7] bg-white text-xs font-medium text-[#292524] hover:bg-[#F3F0EA] transition-colors whitespace-nowrap"
                              aria-label={isExpanded ? 'Hide extracted text' : 'Inspect content'}
                            >
                              {isExpanded ? (
                                <>
                                  <EyeOff className="w-3.5 h-3.5" />
                                  <span>Hide</span>
                                </>
                              ) : (
                                <>
                                  <Eye className="w-3.5 h-3.5" />
                                  <span>Inspect</span>
                                </>
                              )}
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDelete(src)}
                            className="p-2 rounded-lg border border-[#E2DDD5] text-[#78716C] hover:text-[#B91C1C] hover:border-[#FECACA] hover:bg-[#FEF2F2] disabled:opacity-50 transition-colors"
                            aria-label={`Delete ${src.title}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {isEditing && (
                        <div className="mt-4 rounded-lg border border-[#D6D1C7] bg-[#FAF8F5] p-4 space-y-3">
                          <div>
                            <label className="block text-xs font-medium text-[#292524] mb-1">
                              Document Title
                            </label>
                            <input
                              type="text"
                              maxLength={MAX_TITLE_LEN}
                              value={editTitle}
                              onChange={(e) => setEditTitle(e.target.value)}
                              className="w-full px-3 py-2 rounded-lg border border-[#D6D1C7] bg-white text-sm text-[#1C1917] focus:outline-none focus:border-[#0F172A]"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-[#292524] mb-1">
                              Official Brochure PDF URL <span className="text-[#78716C] font-normal">(optional)</span>
                            </label>
                            <input
                              type="url"
                              maxLength={MAX_BROCHURE_URL_LEN}
                              value={editBrochureUrl}
                              onChange={(e) => setEditBrochureUrl(e.target.value)}
                              placeholder="https://example.com/official-brochure.pdf"
                              className="w-full px-3 py-2 rounded-lg border border-[#D6D1C7] bg-white text-sm text-[#1C1917] placeholder:text-[#A8A29E] focus:outline-none focus:border-[#0F172A]"
                            />
                          </div>
                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <label className="block text-xs font-medium text-[#292524]">
                                Grounded Document Content
                              </label>
                              <span className="text-[11px] text-[#78716C] tabular-nums">
                                {editContent.length.toLocaleString()} chars
                              </span>
                            </div>
                            <textarea
                              rows={8}
                              maxLength={MAX_CONTENT_LEN}
                              value={editContent}
                              onChange={(e) => setEditContent(e.target.value)}
                              className="w-full px-3 py-2 rounded-lg border border-[#D6D1C7] bg-white text-xs text-[#1C1917] leading-relaxed focus:outline-none focus:border-[#0F172A]"
                            />
                          </div>
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={cancelEditing}
                              disabled={isSavingEdit}
                              className="px-3.5 py-2 rounded-lg border border-[#D6D1C7] bg-white text-xs font-medium text-[#292524] hover:bg-[#F3F0EA]"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSaveEdit(src)}
                              disabled={isSavingEdit}
                              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F172A] text-white text-xs font-medium hover:bg-[#1E293B] disabled:opacity-50"
                            >
                              {isSavingEdit ? (
                                <>
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  Saving...
                                </>
                              ) : (
                                <>
                                  <Save className="w-3.5 h-3.5" />
                                  Save Changes
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      )}

                      {isExpanded && !isEditing && (
                        <div className="mt-4 rounded-lg border border-[#E2DDD5] bg-[#FAF8F5] p-4">
                          <div className="flex items-center justify-between mb-2">
                            <span className="text-xs font-semibold text-[#292524]">
                              Extracted Grounding Context
                            </span>
                            {src.fileName && (
                              <span className="text-xs font-mono text-[#57534E]">
                                {src.fileName}
                              </span>
                            )}
                          </div>
                          <pre className="text-xs text-[#292524] whitespace-pre-wrap font-sans leading-relaxed max-h-64 overflow-y-auto">
                            {src.content}
                          </pre>
                        </div>
                      )}
                    </li>
                  );
                })}
                </ul>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
