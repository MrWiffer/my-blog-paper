---
pubDatetime: 2026-12-05T10:00:00+08:00
title: 你好，世界
featured: true
draft: false
tags: [随笔, 博客]
description: 第一篇文章，记录这个博客是怎么搭起来的。
---

这是这个博客的第一篇文章。

博客用 [Astro](https://astro.build/) + [AstroPaper](https://github.com/satnaing/astro-paper) 搭起来，托管在 Cloudflare Workers 上。写文章只需要新建一个 Markdown 文件，提交推送，剩下的交给自动构建。

## 怎么写一篇新文章

在 `src/content/posts/` 下新建一个 `.md` 文件，开头的 frontmatter 填上标题、日期和标签：

```markdown
---
pubDatetime: 2026-12-05T10:00:00+08:00
title: 文章标题
description: 一句话摘要
tags: [标签1, 标签2]
draft: false
---

正文从这里开始。
```

然后：

```bash
pnpm dev      # 本地预览
pnpm build    # 构建
git push      # 推送到 GitHub，Cloudflare Workers 自动部署
```

## 接下来要做的事

- 改成自己的名字和社交链接
- 删掉 `docs/examples/` 里的模板示例
- 绑定自定义域名（可选）
- 加上评论系统（Giscus，免费）

就这样，开写吧。
