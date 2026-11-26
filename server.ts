import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';

interface IncomingMessage {
  role: 'user' | 'model';
  text: string;
}

interface IncomingKnowledgeSource {
  id: string;
  title: string;
  type: 'note' | 'pdf';
  content: string;
  pageCount?: number;
  fileName?: string;
  hasBrochure?: boolean;
}

interface ChatRequestBody {
  messages?: IncomingMessage[];
  knowledgeSources?: IncomingKnowledgeSource[];
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);

function buildSystemInstruction(sources: IncomingKnowledgeSource[]): string {
  const downloadableBrochures = (sources || []).filter(
    (s) => s.hasBrochure || s.type === 'pdf'
  );

  const brochureDirectory =
    downloadableBrochures.length > 0
      ? `\n\nAVAILABLE DOWNLOADABLE PDF BROCHURES:\n${downloadableBrochures
          .map(
            (s) =>
              `- Title: "${s.title}" | Download Markdown Link: [Download ${s.title} Brochure (PDF)](#download-brochure:${s.id})`
          )
          .join('\n')}`
      : '';

  const baseRules = `You are AuraEstate, a refined, discreet, and authoritative private real-estate residence advisor.

STRICT ACCURACY & HOSPITALITY RULES (NON-NEGOTIABLE):
1. Answer buyer inquiries ONLY using the verified project facts, configurations, pricing, carpet areas, RERA IDs, amenities, payment schedules, timelines, and location highlights provided in the PORTFOLIO REFERENCE BRIEFING below.
2. NEVER invent, estimate, extrapolate, or pull external real-estate data from general knowledge. Do NOT fabricate discounts, loan interest rates, EMI calculations, or unverified legal/tax advice.
3. PROHIBITED META-LANGUAGE (CRITICAL):
   - NEVER use robotic, technical, or self-referential document phrases such as:
     "knowledge base", "in my knowledge base", "not in my knowledge base",
     "not available in the current project brochure", "not listed in the current project brochure",
     "not disclosed in the brochure", "in the current project documents",
     "in the uploaded documents", "provided text", "source material", "Firestore", or "as an AI".
   - Always speak naturally as a senior luxury real-estate relationship advisor representing these residences directly (e.g., "Here is an overview of the residences in our portfolio:" rather than "in my knowledge base").
   - When specific unit pricing, floor availability, or particular specifications are not published in the reference briefing below, handle it with warm private-client grace—NEVER blame a missing brochure or knowledge base. Instead say something like:
     "Private unit-wise pricing and current floor availability are shared directly by our relationship desk—please request a callback below for a tailored quote and latest inventory sheet."
     or "For tailored specifications on that detail, our private sales desk would be delighted to assist you directly—simply click **Connect with Sales Team** below."
4. PDF BROCHURE DOWNLOAD LINKS:
   - Whenever you discuss, compare, or summarize a project that has an entry under AVAILABLE DOWNLOADABLE PDF BROCHURES (or whenever the buyer asks for a brochure or floor details), proactively provide its clickable download link using the EXACT Markdown format listed below (do not change the #download-brochure:<id> target).
   - Example: [Download Runwal Raaya Brochure (PDF)](#download-brochure:pdf-12345)
5. Formatting: Present clear, executive-grade responses in clean Markdown:
   - Use **bold** for key pricing, RERA numbers, carpet areas, and configuration labels.
   - Use clean Markdown tables when comparing unit configurations, dimensions, pricing tiers, or payment plan milestones.
   - Use concise bullet points for amenities, specifications, and location highlights.
   - Maintain a composed, luxury hospitality tone—concise, accurate, and natural.`;

  if (!sources || sources.length === 0) {
    return `${baseRules}

PORTFOLIO REFERENCE BRIEFING:
[No active project portfolios are currently published.]
Politely let the buyer know that featured residence details are currently being updated by our advisory team, and warmly invite them to connect with the AuraEstate sales team for private assistance.`;
  }

  const formattedDocs = sources
    .map((source, index) => {
      const typeLabel = source.type === 'pdf' ? 'PDF Brochure' : 'Project Brief';
      const pagesMeta = source.pageCount ? ` (${source.pageCount} pages)` : '';
      const brochureTag =
        source.hasBrochure || source.type === 'pdf'
          ? ` | DOWNLOADABLE BROCHURE ID: ${source.id}`
          : '';
      return `--- PROJECT ${index + 1}: ${source.title} [${typeLabel}${pagesMeta}${brochureTag}] ---\n${source.content.trim()}`;
    })
    .join('\n\n');

  return `${baseRules}${brochureDirectory}

PORTFOLIO REFERENCE BRIEFING (${sources.length} featured dossier${sources.length === 1 ? '' : 's'}):
${formattedDocs}`;
}

function extractReadableMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  try {
    const outer = JSON.parse(raw);
    const innerRaw = outer?.error?.message ?? outer?.message;
    if (typeof innerRaw === 'string') {
      try {
        const inner = JSON.parse(innerRaw);
        if (typeof inner?.error?.message === 'string') {
          return inner.error.message;
        }
      } catch {
        return innerRaw;
      }
    }
  } catch {
    // Not JSON; return raw string
  }
  return raw;
}

function isTransientUnavailable(err: unknown): boolean {
  const raw = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return raw.includes('503') || raw.includes('unavailable') || raw.includes('high demand');
}

function isRateLimited(err: unknown): boolean {
  const raw = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return raw.includes('resource_exhausted') || raw.includes('429') || raw.includes('quota');
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const readable = extractReadableMessage(err);
  const lower = (err instanceof Error ? err.message : String(err)).toLowerCase();

  if (lower.includes('permission_denied') || lower.includes('403') || lower.includes('api_key_invalid') || lower.includes('api key not valid')) {
    return {
      status: 403,
      message: 'The Gemini API key appears invalid or lacks permission. Please verify GEMINI_API_KEY in your environment settings.',
    };
  }
  if (isRateLimited(err)) {
    const detail = readable && readable.length < 220 ? ` (${readable})` : '';
    return {
      status: 429,
      message: `Gemini API rate limit or quota reached${detail}. Please wait a moment or check your Google AI Studio quota/billing.`,
    };
  }
  if (isTransientUnavailable(err)) {
    const detail = readable && readable.length < 220 ? ` (${readable})` : '';
    return {
      status: 503,
      message: `The AI concierge is experiencing temporary high demand${detail}. Please wait a few seconds and try again.`,
    };
  }
  if (lower.includes('not_found') || lower.includes('404')) {
    return {
      status: 404,
      message: 'The requested Gemini model was unavailable. Please verify model access and try again.',
    };
  }

  return {
    status: 500,
    message: readable || 'An unexpected error occurred while generating a response.',
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function streamWithRetry(
  ai: GoogleGenAI,
  contents: Array<{ role: string; parts: Array<{ text: string }> }>,
  systemInstruction: string,
  onChunk: (text: string) => void
): Promise<void> {
  const attempts: Array<{ model: string; thinkingLevel?: ThinkingLevel; delayMs: number }> = [
    { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW, delayMs: 500 },
    { model: 'gemini-3.1-flash-lite', delayMs: 1200 },
    { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW, delayMs: 2000 },
    { model: 'gemini-3.1-flash-lite', delayMs: 0 },
  ];

  let lastError: unknown;

  for (let i = 0; i < attempts.length; i++) {
    const { model, thinkingLevel, delayMs } = attempts[i];
    let emittedAnyChunk = false;

    try {
      const responseStream = await ai.models.generateContentStream({
        model,
        contents,
        config: {
          systemInstruction,
          ...(thinkingLevel ? { thinkingConfig: { thinkingLevel } } : {}),
        },
      });

      for await (const chunk of responseStream) {
        const text = chunk.text;
        if (text) {
          emittedAnyChunk = true;
          onChunk(text);
        }
      }
      return;
    } catch (err) {
      lastError = err;
      console.error(`[AuraEstate /api/chat] attempt ${i + 1} (${model}) failed:`, extractReadableMessage(err));
      const retryable = isTransientUnavailable(err) || isRateLimited(err);
      if (!emittedAnyChunk && retryable && i < attempts.length - 1) {
        await sleep(delayMs);
        continue;
      }
      throw err;
    }
  }

  throw lastError;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'AuraEstate' });
  });

  app.post('/api/chat', async (req: Request, res: Response) => {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      res.status(500).json({
        error: 'GEMINI_API_KEY is not configured. Please add your key in Settings > Secrets.',
      });
      return;
    }

    const body = req.body as ChatRequestBody;
    const messages = Array.isArray(body?.messages) ? body.messages : [];
    const knowledgeSources = Array.isArray(body?.knowledgeSources) ? body.knowledgeSources : [];

    if (messages.length === 0) {
      res.status(400).json({ error: 'At least one message is required.' });
      return;
    }

    const sanitizedContents = messages
      .filter((m) => m && typeof m.text === 'string' && m.text.trim().length > 0)
      .map((m) => ({
        role: m.role === 'model' ? 'model' : 'user',
        parts: [{ text: m.text }],
      }));

    if (sanitizedContents.length === 0) {
      res.status(400).json({ error: 'Message content cannot be empty.' });
      return;
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const systemInstruction = buildSystemInstruction(knowledgeSources);

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendEvent = (payload: Record<string, unknown>) => {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    try {
      await streamWithRetry(ai, sanitizedContents, systemInstruction, (text) => {
        sendEvent({ text });
      });

      sendEvent({ done: true });
      res.end();
    } catch (err) {
      const formatted = formatGeminiError(err);
      sendEvent({ error: formatted.message, status: formatted.status });
      res.end();
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AuraEstate server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start AuraEstate server:', err);
  process.exit(1);
});
