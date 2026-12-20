import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import handler from "./api/workspace.js";
export default defineConfig({
  optimizeDeps: { exclude: ["@electric-sql/pglite"] },
  plugins: [
    react(),
    {
      name: "workspace-api",
      configureServer(server) {
        server.middlewares.use("/api/workspace", handler);
      },
      configurePreviewServer(server) {
        server.middlewares.use("/api/workspace", handler);
      },
    },
  ],
});
