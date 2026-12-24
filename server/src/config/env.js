import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load .env from monorepo root if present (falls back to server/.env or process env)
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT) || 4000,
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  databaseUrl: process.env.DATABASE_URL || '',
  jwtSecret: process.env.JWT_SECRET || '',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
  geminiTimeoutMs: Number(process.env.GEMINI_TIMEOUT_MS) || 3000,
  geminiQuotaCooldownMs: Number(process.env.GEMINI_QUOTA_COOLDOWN_MS) || 60000,
  geminiCommentaryCooldownMs: Number(process.env.GEMINI_COMMENTARY_COOLDOWN_MS) || 15000,
  geminiGlobalBudgetPerMin: Number(process.env.GEMINI_GLOBAL_BUDGET_PER_MIN) || 12,
  geminiMatchBudgetPerMin: Number(process.env.GEMINI_MATCH_BUDGET_PER_MIN) || 8,
};
