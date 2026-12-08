
/** @type {import('next').NextConfig} */
const nextConfig = {
  allowedDevOrigins: [
    "10.117.202.237",
    "127.0.0.1",
  ],

  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

module.exports = nextConfig;
