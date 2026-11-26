export type KnowledgeSourceType = 'note' | 'pdf';

export interface KnowledgeSource {
  id: string;
  title: string;
  type: KnowledgeSourceType;
  content: string;
  charCount: number;
  pageCount?: number;
  fileName?: string;
  brochureUrl?: string;
  hasPdfBlob?: boolean;
  isActive: boolean;
  isSample?: boolean;
  authorId: string;
  addedAt: string;
  updatedAt: string;
}

export interface KnowledgeBlob {
  fileName: string;
  mimeType: 'application/pdf';
  byteSize: number;
  chunkCount: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  createdAt: string;
  isStreaming?: boolean;
  isError?: boolean;
}

export type SalesInquiryStatus = 'new' | 'contacted' | 'scheduled' | 'closed';

export interface SalesInquiry {
  id: string;
  name: string;
  contact: string;
  preferredUnit: string;
  notes: string;
  status: SalesInquiryStatus;
  submittedAt: string;
  updatedAt: string;
}

export type ActiveTab = 'chat' | 'admin';
