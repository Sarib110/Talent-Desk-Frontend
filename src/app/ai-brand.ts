/**
 * Which assistant brand (icon + name) the UI shows: Gemini or Copilot.
 *
 * Runtime setting, no rebuild of the agent needed. Read in this order:
 *   1. window.__AI_CONFIG__.provider                   set by the portal (public/ai-config.js)
 *   2. window.__RUNTIME_CONFIG__.AI_PROVIDER           standalone deployments (runtime-config.js)
 *   3. 'gemini'
 */
import { getAgentBaseUrl } from './agent-base-url';

export type AiProvider = 'gemini' | 'copilot';

const BRANDS: Record<AiProvider, { name: string; icon: string }> = {
  gemini: { name: 'Gemini', icon: 'assets/icons/gemini.png' },
  copilot: { name: 'Copilot', icon: 'assets/icons/copilot.png' },
};

export function aiProvider(): AiProvider {
  if (typeof window === 'undefined') return 'gemini';
  const w = window as any;
  const raw = w.__AI_CONFIG__?.provider ?? w.__RUNTIME_CONFIG__?.AI_PROVIDER;
  const value = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  return value === 'copilot' ? 'copilot' : 'gemini';
}

/** "Gemini" or "Copilot". */
export function aiName(): string {
  return BRANDS[aiProvider()].name;
}

/** Icon URL, resolved against the agent's own folder when embedded in the portal. */
export function aiIcon(): string {
  return getAgentBaseUrl() + BRANDS[aiProvider()].icon;
}

/** Copilot's loading mark (transparent PNG), used by the waiting indicator when provider is copilot. */
export function aiLoaderIcon(): string {
  return getAgentBaseUrl() + 'assets/icons/copilot-loader.png';
}
