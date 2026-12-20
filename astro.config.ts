import {
  defineConfig,
  envField,
  fontProviders,
  svgoOptimizer,
} from "astro/config";
import tailwindcss from "@tailwindcss/vite";
import mdx from "@astrojs/mdx";
import sitemap from "@astrojs/sitemap";
import { rehypeHeadingIds, unified } from "@astrojs/markdown-remark";
import rehypeCallouts from "rehype-callouts";
import {
  transformerNotationDiff,
  transformerNotationHighlight,
  transformerNotationWordHighlight,
} from "@shikijs/transformers";
import { transformerFileName } from "./src/utils/transformers/fileName";
import { rehypeTableWrapper } from "./src/utils/rehypeTableWrapper";
import {
  inlineTocDeprecation,
  rehypeInlineToc,
} from "./src/utils/rehypeInlineToc";
import config from "./astro-paper.config";

export default defineConfig({
  site: config.site.url,
  integrations: [
    mdx(),
    sitemap({
      filter: page =>
        config.features?.showArchives !== false || !/\/archives\/?$/.test(page),
    }),
    inlineTocDeprecation(),
  ],
  i18n: {
    locales: ["zh-CN", "en"],
    defaultLocale: "zh-CN",
    routing: {
      prefixDefaultLocale: false,
    },
  },
  markdown: {
    // Deprecated: the theme no longer uses remark-toc or remark-collapse. They
    // stay in package.json so a customised config importing them still builds,
    // and are removed in v8.
    processor: unified({
      rehypePlugins: [
        rehypeHeadingIds,
        rehypeInlineToc,
        rehypeCallouts,
        rehypeTableWrapper,
      ],
    }),
    shikiConfig: {
      themes: { light: "min-light", dark: "vesper" },
      defaultColor: false,
      wrap: false,
      transformers: [
        transformerFileName({ style: "v2", hideDot: false }),
        transformerNotationHighlight(),
        transformerNotationWordHighlight(),
        transformerNotationDiff({ matchAlgorithm: "v3" }),
      ],
    },
  },
  vite: {
    plugins: [tailwindcss()],
  },
  fonts: [
    {
      name: "Google Sans Code",
      cssVariable: "--font-google-sans-code",
      provider: fontProviders.local(),
      options: {
        variants: [
          {
            weight: 300,
            style: "normal",
            src: [
              {
                url: "./src/assets/fonts/google-sans-code-latin-300-normal.woff2",
              },
            ],
          },
          {
            weight: 400,
            style: "normal",
            src: [
              {
                url: "./src/assets/fonts/google-sans-code-latin-400-normal.woff2",
              },
            ],
          },
          {
            weight: 500,
            style: "normal",
            src: [
              {
                url: "./src/assets/fonts/google-sans-code-latin-500-normal.woff2",
              },
            ],
          },
          {
            weight: 600,
            style: "normal",
            src: [
              {
                url: "./src/assets/fonts/google-sans-code-latin-600-normal.woff2",
              },
            ],
          },
          {
            weight: 700,
            style: "normal",
            src: [
              {
                url: "./src/assets/fonts/google-sans-code-latin-700-normal.woff2",
              },
            ],
          },
          {
            weight: 400,
            style: "italic",
            src: [
              {
                url: "./src/assets/fonts/google-sans-code-latin-400-italic.woff2",
              },
            ],
          },
        ],
      },
      fallbacks: [
        "PingFang SC",
        "Hiragino Sans GB",
        "Microsoft YaHei",
        "monospace",
      ],
    },
  ],
  env: {
    schema: {
      PUBLIC_GOOGLE_SITE_VERIFICATION: envField.string({
        access: "public",
        context: "client",
        optional: true,
      }),
    },
  },
  experimental: {
    svgOptimizer: svgoOptimizer(),
  },
});
