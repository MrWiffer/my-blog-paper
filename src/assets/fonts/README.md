# Google Sans Code

本目录下的字体文件来自 [Google Fonts](https://fonts.google.com/specimen/Google+Sans+Code)，
是拉丁子集的静态 woff2 文件，字重 300/400/500/600/700 常规体与 400 斜体。

构建时通过 `astro.config.ts` 中的 `fontProviders.local()` 引用，不再依赖
`fonts.gstatic.com` 在线拉取字体，因此 EdgeOne Pages 等无法访问 Google 的构建环境
也能正常构建。

许可证见同目录的 `OFL.txt`（SIL Open Font License 1.1）。
