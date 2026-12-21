import tailwind from "tailwindcss";
import autoprefixer from "autoprefixer";
const backend = "http://127.0.0.1:" + (process.env.PORT || 4000);
export default {
  css: {
    postcss: {
      plugins: [tailwind({ content: ["./web/src/**/*.jsx"] }), autoprefixer()],
    },
  },
  server: {
    proxy: {
      "/api": backend,
      "/docs": backend,
      "/socket.io": { target: backend, ws: true },
    },
  },
};
