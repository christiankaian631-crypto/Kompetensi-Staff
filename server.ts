import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface EssayEvalInput {
  id: string;
  topic: string;
  question: string;
  referenceText: string;
  userAnswer: string;
}

interface EssayEvalOutput {
  id: string;
  accuracyScore: number;
  verdict: 'Sangat Tepat' | 'Tepat' | 'Perlu Dilengkapi' | 'Kurang Tepat';
  matchedPoints: string[];
  missingPoints: string[];
  analysis: string;
}

function normalizeVerdict(
  score: number,
  raw?: string
): 'Sangat Tepat' | 'Tepat' | 'Perlu Dilengkapi' | 'Kurang Tepat' {
  if (
    raw === 'Sangat Tepat' ||
    raw === 'Tepat' ||
    raw === 'Perlu Dilengkapi' ||
    raw === 'Kurang Tepat'
  ) {
    return raw;
  }
  if (score >= 85) return 'Sangat Tepat';
  if (score >= 70) return 'Tepat';
  if (score >= 45) return 'Perlu Dilengkapi';
  return 'Kurang Tepat';
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.post('/api/analyze-essay', async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(503).json({
        error:
          'GEMINI_API_KEY belum terpasang di Secrets server. Silakan cek pengaturan Secrets.',
      });
      return;
    }

    const items = req.body?.items as EssayEvalInput[] | undefined;
    if (!Array.isArray(items) || items.length === 0 || items.length > 20) {
      res.status(400).json({
        error: 'Permintaan analisa essay tidak valid (jumlah soal harus 1–20).',
      });
      return;
    }

    const emptyResults: EssayEvalOutput[] = [];
    const nonEmptyItems: EssayEvalInput[] = [];

    for (const item of items) {
      const answerClean = String(item?.userAnswer || '').trim();
      if (!answerClean) {
        emptyResults.push({
          id: String(item?.id || ''),
          accuracyScore: 0,
          verdict: 'Kurang Tepat',
          matchedPoints: [],
          missingPoints: ['Jawaban essay belum diisi'],
          analysis:
            'Jawaban essay masih kosong. Tuliskan penjelasan promo beserta deskripsi atau Term & Condition yang berlaku.',
        });
      } else {
        nonEmptyItems.push({
          id: String(item.id),
          topic: String(item.topic || '').slice(0, 120),
          question: String(item.question || '').slice(0, 600),
          referenceText: String(item.referenceText || '').slice(0, 1000),
          userAnswer: answerClean.slice(0, 2000),
        });
      }
    }

    if (nonEmptyItems.length === 0) {
      res.json({ results: emptyResults });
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

    const promptPayload = nonEmptyItems.map((it) => ({
      id: it.id,
      topik: it.topic,
      pertanyaan: it.question,
      kunciReferensiResmi: it.referenceText,
      jawabanStaff: it.userAnswer,
    }));

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents:
          'Analisa seberapa tepat dan lengkap jawaban essay staff berikut dibandingkan Kunci Referensi Resmi promo Justus Steakhouse (Nama Promo, Description, dan Term & Condition). Berikan skor 0-100, daftar poin yang sudah tepat, poin yang masih terlewat/keliru, serta analisa singkat dalam Bahasa Indonesia yang jelas dan konstruktif.\n\nData Jawaban:\n' +
          JSON.stringify(promptPayload, null, 2),
        config: {
          systemInstruction:
            'Anda adalah Quality Control & Training Manager di Justus Steakhouse. Nilai jawaban essay staff secara objektif berdasarkan ketepatan makna terhadap kunciReferensiResmi (tidak harus kata per kata sama persis, namun fakta angka, persentase, syarat & ketentuan, dan penawaran harus akurat). Skala accuracyScore: 85-100 Sangat Tepat, 70-84 Tepat, 45-69 Perlu Dilengkapi, 0-44 Kurang Tepat. Selalu kembalikan JSON array sesuai schema untuk setiap id.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                accuracyScore: { type: Type.INTEGER },
                verdict: { type: Type.STRING },
                matchedPoints: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                missingPoints: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                analysis: { type: Type.STRING },
              },
            },
          },
        },
      });

      const rawJson = (response.text ?? '[]').trim();
      const parsed = JSON.parse(rawJson) as Array<Partial<EssayEvalOutput>>;
      const byId = new Map<string, EssayEvalOutput>();

      if (Array.isArray(parsed)) {
        for (const r of parsed) {
          const rid = String(r?.id || '');
          if (!rid) continue;
          const score = Math.max(0, Math.min(100, Math.round(Number(r?.accuracyScore ?? 0))));
          byId.set(rid, {
            id: rid,
            accuracyScore: score,
            verdict: normalizeVerdict(score, r?.verdict),
            matchedPoints: Array.isArray(r?.matchedPoints)
              ? r.matchedPoints.map((x) => String(x)).filter(Boolean).slice(0, 6)
              : [],
            missingPoints: Array.isArray(r?.missingPoints)
              ? r.missingPoints.map((x) => String(x)).filter(Boolean).slice(0, 6)
              : [],
            analysis: String(r?.analysis || 'Analisa AI selesai.').slice(0, 600),
          });
        }
      }

      const aiResults: EssayEvalOutput[] = nonEmptyItems.map((it) => {
        const hit = byId.get(it.id);
        if (hit) return hit;
        return {
          id: it.id,
          accuracyScore: 0,
          verdict: 'Kurang Tepat',
          matchedPoints: [],
          missingPoints: ['Analisa AI tidak mengembalikan skor untuk soal ini'],
          analysis: 'Silakan periksa kembali jawaban Anda dan coba kirim ulang.',
        };
      });

      res.json({ results: [...emptyResults, ...aiResults] });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menghubungi layanan Gemini AI.';
      res.status(502).json({ error: `Analisa AI gagal: ${msg}` });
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
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
