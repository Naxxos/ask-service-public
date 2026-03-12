import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Le frontend appelle le backend FastAPI via NEXT_PUBLIC_API_URL
  // Les routes /api/* de Next.js sont réservées aux appels Vercel AI SDK (streaming)
};

export default nextConfig;
