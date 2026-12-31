import { defineConfig } from "vitest/config";

// belge çizimi testleri JSX kullanır; tsconfig'deki "preserve" Next içindir
export default defineConfig({ esbuild: { jsx: "automatic" } });
