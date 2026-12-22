import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Lets the dashboard work through a tunnel while running `npm run dev`.
  allowedDevOrigins: ["*.ngrok-free.dev", "*.ngrok-free.app", "*.trycloudflare.com"],
};

export default nextConfig;
