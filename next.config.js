/**
 * Run `build` or `dev` with `SKIP_ENV_VALIDATION` to skip env validation. This is especially useful
 * for Docker builds.
 */
import createNextIntlPlugin from "next-intl/plugin";

await import("./src/env.js");

/** @type {import("next").NextConfig} */
const config = {
  output: "standalone",
  serverExternalPackages: ["svg-captcha", "@alicloud/dypnsapi20170525", "@alicloud/openapi-core"],
  outputFileTracingIncludes: { "/api/account/sms": ["./node_modules/svg-captcha/fonts/*.ttf"] },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "lh3.googleusercontent.com",
      },
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
      {
        protocol: "https",
        hostname: "*.ufs.sh",
      },
    ],
  },
};

export default createNextIntlPlugin()(config);
