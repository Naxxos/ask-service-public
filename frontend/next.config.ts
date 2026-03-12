import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Les routes /api/* (Route Handlers) gèrent toute la logique backend :
  // auth Supabase, embeddings Albert API, pgvector, streaming Vercel AI SDK, Langfuse
  serverExternalPackages: ['langfuse', 'langfuse-core'],
  webpack: (config, { isServer }) => {
    if (isServer) {
      // langfuse uses a non-standard exports field that webpack 5 can't resolve.
      // Mark it as external so webpack emits require() at runtime instead of bundling.
      const prev = config.externals ?? [];
      config.externals = [
        ...(Array.isArray(prev) ? prev : [prev]),
        ({ request }: { request?: string }, callback: (err?: Error | null, result?: string) => void) => {
          if (request && /^langfuse/.test(request)) {
            return callback(null, `commonjs ${request}`);
          }
          callback();
        },
      ];
    }
    return config;
  },
};

export default nextConfig;
