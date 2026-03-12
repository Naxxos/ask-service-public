import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Les routes /api/* (Route Handlers) gèrent toute la logique backend :
  // auth Supabase, embeddings Albert API, pgvector, streaming Vercel AI SDK, Langfuse
};

export default nextConfig;
