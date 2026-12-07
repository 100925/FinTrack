const backend = (process.env.API_BASE_URL || "http://127.0.0.1:5000").replace(
  /\/$/,
  "",
);
export default {
  async rewrites() {
    return [{ source: "/api/:path*", destination: backend + "/api/:path*" }];
  },
};
