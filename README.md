# 我的博客

基于 [Astro](https://astro.build/) + [AstroPaper](https://github.com/satnaing/astro-paper) 的个人博客，暗色、极简，部署在 Cloudflare Workers。

## 本地开发

需要 Node.js >= 22.23。

```bash
pnpm install
pnpm dev        # 本地开发，默认 http://localhost:4321
pnpm build      # 构建到 dist/
pnpm preview    # 预览构建结果
```

`pnpm build` 会依次执行类型检查、静态构建、Pagefind 全文索引，并把索引复制到正确位置，不需要额外操作。

## 写文章

文章放在 `src/content/posts/`，一个 Markdown 文件就是一篇：

```markdown
---
pubDatetime: 2026-12-05T10:00:00+08:00
title: 文章标题
description: 一句话摘要，会显示在列表和搜索结果里
tags: [标签1, 标签2]
featured: false # true 会出现在首页「精选」
draft: false # true 则不会被构建
---

正文从这里开始。
```

支持的写法：

- 标题、列表、引用、表格、图片等标准 Markdown
- 代码块带行高亮、行内高亮、diff 标记
- GitHub 风格提示块（`> [!NOTE]` 等）
- MDX（文件后缀改成 `.mdx`）

文章页会自动生成目录（h2/h3 达到两个以上时显示）。

### 插图（draw.io）

可编辑的图放在 `diagrams/`（`.drawio` 源文件），导出的 SVG 放在 `public/diagrams/`，文章里用 `/diagrams/xxx.svg` 引用。为了手机上也能看清，宽图建议同时导出一份窄版（如 `xxx-mobile.svg`），用 `<picture>` 按屏宽切换：

```html
<picture>
  <source media="(max-width: 640px)" srcset="/diagrams/xxx-mobile.svg" />
  <img src="/diagrams/xxx.svg" alt="图注" />
</picture>
```

## 改配置

站点信息集中在 `astro-paper.config.ts`：

| 字段               | 说明                                                   |
| ------------------ | ------------------------------------------------------ |
| `site.url`         | 站点地址，影响 RSS、sitemap、OG 图，部署前改成真实域名 |
| `site.title`       | 博客标题                                               |
| `site.description` | 站点描述（SEO）                                        |
| `site.author`      | 作者名                                                 |
| `site.profile`     | 作者主页（结构化数据用）                               |
| `site.lang`        | 语言，当前为 `zh-CN`                                   |
| `socials`          | 页头/页脚的社交链接                                    |
| `shareLinks`       | 文章底部的分享链接                                     |
| `posts.perPage`    | 列表页每页文章数                                       |
| `posts.perIndex`   | 首页显示的文章数                                       |

「关于」页在 `src/content/pages/about.md`，改成自己的介绍即可。

## 换配色 / 调整样式

- 颜色变量：`src/styles/theme.css`（背景、文字、强调色、边框，亮暗两套）
- 排版细节：`src/styles/typography.css`（正文行高、代码块、引用等）
- 全局微调：`src/styles/global.css`（暗色顶部光晕、选中色等）
- 代码高亮主题：`astro.config.ts` 里的 `shikiConfig.themes`，当前亮色 `min-light`、暗色 `vesper`

默认是暗色模式，右上角可以切换；用户的选择会存在浏览器里。

## 部署到 Cloudflare Workers

站点是纯静态产物，通过 Cloudflare Workers 的 Static Assets 托管。

1. 把仓库推到 GitHub。
2. 在 Cloudflare Dashboard 的 Workers & Pages 新建项目，导入这个仓库。
3. 构建设置：

   - 构建命令：`pnpm build`
   - 输出目录：`dist`
   - 构建环境变量：`NODE_VERSION=24`、`PNPM_VERSION=11.29.1`

4. 仓库根目录的 `wrangler.jsonc` 已声明 `assets.directory = ./dist`，部署时 Wrangler 会直接上传静态文件，不会安装 Cloudflare 适配器。
5. 部署完成后会得到一个 `*.workers.dev` 域名，也可以在项目的 Custom Domains 里绑定自己的域名。

拿到域名后，把 `astro-paper.config.ts` 里的 `site.url` 改成它，再推送一次，让 RSS、sitemap 和 OG 图里的链接指向正确地址。

## 目录结构

```
src/
├── components/       组件（页头、页脚、卡片、目录等）
├── content/
│   ├── posts/        文章
│   └── pages/        独立页面（关于）
├── i18n/lang/        界面文案，zh-CN.ts 为中文翻译
├── layouts/          页面骨架
├── pages/            路由
├── styles/           主题与排版
└── utils/            工具函数
docs/examples/        AstroPaper 自带的示例文章，仅作参考，不参与构建
public/               静态资源（favicon、默认 OG 图）
```

## 相对上游的改动

- 界面语言改为中文：新增 `src/i18n/lang/zh-CN.ts`，`astro.config.ts` 的 i18n 配置同步为 `zh-CN`
- 默认暗色模式（`Layout.astro` 的内联脚本与 `src/scripts/theme.ts`）
- 暗色/亮色配色改为近黑 + 暖金，代码高亮暗色主题换成 `vesper`
- 中文行高调大到 1.9，去掉中文标题的斜体
- 首页文案、关于页改为中文，示例文章移到 `docs/examples/`
- 自定义 favicon 与默认 OG 图
- 字体改为本地 woff2，使用 `fontProviders.local()`，构建时不再依赖 Google Fonts
