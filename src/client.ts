/** Thin client for the TranscriptFetch API, used by the tool handlers. */

import { VERSION } from "./version.js";

const DEFAULT_BASE_URL = "https://transcriptfetch.com";
const ENV_API_KEY = "TRANSCRIPTFETCH_API_KEY";

export interface Usage {
  credits_spent?: number;
  balance?: number | null;
}

export interface ApiClient {
  post(path: string, body: Record<string, unknown>): Promise<unknown>;
  get(path: string): Promise<unknown>;
  delete(path: string): Promise<unknown>;
  /** A POST that also returns what the call cost. */
  postWithUsage(path: string, body: Record<string, unknown>): Promise<{ data: unknown; usage: Usage }>;
}

/** An error the API answered with: its message, code and details. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly code?: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

/** Resolve the API key from env and return a client bound to it. */
export function createClient(): ApiClient {
  const apiKey = process.env[ENV_API_KEY];
  if (!apiKey) {
    throw new Error(
      `Missing ${ENV_API_KEY}. Get a key at https://transcriptfetch.com/app and set it in your MCP client config.`,
    );
  }
  const baseUrl = (process.env.TRANSCRIPTFETCH_BASE_URL ?? DEFAULT_BASE_URL).replace(/\/+$/, "");

  async function request(path: string, init: RequestInit): Promise<{ data: unknown; usage: Usage }> {
      const res = await fetch(baseUrl + path, {
        ...init,
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          Accept: "application/json",
          "User-Agent": `transcriptfetch-mcp/${VERSION}`,
        },
      });

      const text = await res.text();
      let payload: unknown = null;
      try {
        payload = text ? JSON.parse(text) : null;
      } catch {
        payload = null;
      }

      if (!res.ok) {
        const error = (payload as { error?: { code?: string; message?: string; details?: Record<string, unknown> } } | null)
          ?.error;
        throw new ApiError(error?.message ?? `Request failed with status ${res.status}`, error?.code, error?.details);
      }

      // The API wraps successes as { ok, request_id, data, usage }.
      const envelope = payload as { data?: unknown; usage?: Usage } | null;
      return { data: envelope?.data ?? payload, usage: envelope?.usage ?? {} };
  }

  const postWithUsage = (path: string, body: Record<string, unknown>) =>
    request(path, { method: "POST", body: JSON.stringify(body) });

  return {
    postWithUsage,
    post: async (path, body) => (await postWithUsage(path, body)).data,
    get: async (path) => (await request(path, { method: "GET" })).data,
    delete: async (path) => (await request(path, { method: "DELETE" })).data,
  };
}
