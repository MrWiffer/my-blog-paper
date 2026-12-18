---
pubDatetime: 2026-12-05T22:30:00+08:00
title: "VLA 评测框架源码解析（一）：两个进程，五个角色"
featured: true
draft: false
tags: [VLA, 评测框架, 源码解析, 机器人]
description: "从 vla-evaluation-harness v0.9.0 的进程边界讲起：一次评测如何被拆成 Orchestrator、Benchmark、Runner、Connection、ModelServer 五个角色，以及这些边界为什么必须存在。"
---

读一个评测框架，最容易掉进的坑是从目录结构读起：先看 `src/` 下有哪些包，再逐个文件翻。这样读完，往往记住了很多类名，却说不清一次评测到底是怎么跑起来的。

更有效的切入点是先数进程：**谁和谁不共享内存，谁和谁只通过一条协议说话**。边界画对了，剩下的代码只是边界之间的填充物。

vla-evaluation-harness 的边界很清楚：默认情况下，模型服务在宿主机 GPU 上，benchmark 在 Docker 容器里，两边只通过一条 WebSocket 连接交换 observation 和 action。围绕这条边界，整个仓库被拆成五个角色。

本文基于 `v0.9.0`（tag `v0.9.0`，commit `8798464`，2026-11-03）。仓库迭代很快，后续版本路径可能变化，但这条主线的设计意图短期内不会变。

## 角色分工

| 角色            | 所在进程           | 职责                                                                        |
| :-------------- | :----------------- | :-------------------------------------------------------------------------- |
| `Orchestrator`  | 评测容器（或本机） | 读 YAML、解析 benchmark 的 import string、构造环境、发工作项、记账          |
| `Benchmark`     | 评测容器           | 模拟器或真机环境：`reset` / `step` / `make_obs`，把环境原生观测转成协议字典 |
| `EpisodeRunner` | 评测容器           | episode 循环：sync 一问一答、live 按真实时间跑、vector 多环境同步步进       |
| `Connection`    | 评测容器           | WebSocket 客户端：序号、重连、HELLO、`EPISODE_READY` 等待                   |
| `ModelServer`   | 宿主机 GPU         | 加载权重、批量推理；每条运行中的 episode 是它内部的一行（`Row`）            |

五个角色，两个进程。`Benchmark` 和 `EpisodeRunner` 在同一个进程里，调用是普通的 async 函数调用；`Connection` 和 `ModelServer` 之间才是真正的跨进程通信。

这里有一个容易被忽略的细节：默认路径下，`vla-eval run` 发现自己配了 `docker.image`，会先启动容器，再**在容器里重跑自己**。所以 `Orchestrator`、`Benchmark`、`Connection` 都活在容器内，只有 `ModelServer` 留在宿主机。容器内不会再套一层 Docker，这是 `_inside_docker()` 的判断在起作用。

<picture>
  <source
    media="(max-width: 640px)"
    srcset="/diagrams/vla-harness-architecture-mobile.svg"
  />
  <img
    src="/diagrams/vla-harness-architecture.svg"
    alt="vla-evaluation-harness v0.9.0 的进程与职责边界"
  />
</picture>

_图 1：默认部署拓扑。模型权重不进容器，benchmark 的模拟器依赖也不进模型服务进程。[查看原图](/diagrams/vla-harness-architecture.svg)。_

## 为什么是这三条边界

VLA 评测的麻烦不在“跑一个模型”，而在“把同一个模型接到很多个环境上”。这中间有三处天然耦合，框架分别用三条边界切开。

**第一处是依赖。** LIBERO 要 robosuite 和 MuJoCo，CALVIN 要 PyBullet，ManiSkill 要 SAPIEN，模型侧又要 torch / JAX / CUDA。把这些装进同一个 Python 环境，版本冲突几乎是必然的。所以 benchmark 被推进 Docker 镜像，模型服务留在宿主机，各自用自己的依赖树。代价是镜像动辄几十 GB，首次拉取需要显式确认；于是又有了 Charliecloud（无 root、无 daemon）和 `--no-docker` 这两条退路。

**第二处是接口。** 模型只想收到图像、状态和任务描述，返回动作；环境只知道自己原生的 observation 长什么样。框架没有试图定义一个覆盖所有 benchmark 的观测 schema，而是让协议只规定信封：`type`、`payload`、`seq`、`timestamp`。`payload` 里放什么，由 benchmark 的 `make_obs()` 决定。代价是跨进程没有静态类型检查，所以框架提供了可选的 `get_observation_spec()` / `get_action_spec()`，在启动时做一次维度交叉校验，不匹配只告警、不阻断。

**第三处是状态。** 一个模型服务通常要同时服务很多条 episode：可能是多个 shard 进程连过来，也可能是一个 vector benchmark 的多个环境槽位。如果模型把“当前 episode”存在一个全局变量里，并发一上来就串了。框架的解法是把每条运行中的 episode 变成模型服务内部的一行 `Row`，用 `row.id` 索引这条 episode 的模型侧状态。行号会被复用，所以还配了一个 generation 计数器，用来识别“这条消息属于上一任 row”。

这三条边界对应三个设计选择：Docker 隔离、无 schema 协议、episode-as-row。后面的所有代码，基本都是在维护这三个不变量。

## 一次 run 的因果链

配置里写的是“用什么 benchmark、跑多少 episode”；命令行要做的，是把这句话翻译成一系列跨进程消息。按时间顺序看，一次 sync 评测是这样的：

1. **`vla-eval run` 先做一次路由判断。** 配置里有 `docker.image`，且当前不在容器内，就把配置、镜像、shard 参数一起交给容器运行时，在容器里重新执行自己。模型服务不在这里启动，它应该已经在宿主机上等着了。

2. **`Orchestrator` 先连模型服务，再构造 benchmark。** 这个顺序不是随手写的：`Connection` 完成 HELLO 后，会拿到服务端的 `observation_params`、`action_spec`、`observation_spec` 和 `capabilities`。`Orchestrator` 把 `observation_params` 合并进 benchmark 的构造参数，让环境按模型期望的相机分辨率、观测布局来初始化。配置里显式写的参数优先，服务端只能补缺。

3. **工作项被摊平成 `(task, episode)` 列表。** 如果开了 sharding，就用固定种子打乱，再按 `item_index % num_shards` 取自己那一份，最后按 task 重新排序——这样同一个 shard 不会在每个 task 上都拿到同一个 episode 序号，同时尽量少重建环境。如果带了 SQLite 录制库，工作项还会进入一个共享队列，各 shard 动态领取，谁跑完谁拿下一项。

4. **`EpisodeRunner` 开始一条 episode。** 它先让 benchmark `start_episode` 并取出初始观测，然后通过 `Connection` 发 `EPISODE_START`。如果双方 HELLO 都声明了 `episode_ready`，它还会等一个 `EPISODE_READY`，确认模型侧的 episode 状态已经重置完成，再开始计时。旧服务端没有这个能力，就跳过等待，保持兼容。

5. **步进循环。** 每一步，runner 把观测交给 `Connection.act()`，后者发一条 `OBSERVATION` 并等回一条 `ACTION`；拿到动作后交给 benchmark `apply_action`，再问 `is_done()`，没结束就取下一帧观测。sync 模式下，模型推理期间环境是停住的，这也是它和 live 模式的根本区别。

6. **收尾。** episode 结束（成功、失败或超步数），runner 发 `EPISODE_END`，把结果交给 `Orchestrator`。后者先写 SQLite 录制，再交给 `ResultCollector` 做 episode → task → benchmark 的聚合。最终导出成 JSONL 和汇总 JSON。

<picture>
  <source
    media="(max-width: 640px)"
    srcset="/diagrams/vla-harness-episode-sequence-mobile.svg"
  />
  <img
    src="/diagrams/vla-harness-episode-sequence.svg"
    alt="一个 sync episode 的生命周期"
  />
</picture>

_图 2：控制面只有开始和结束两次握手，数据面是每一步一次 round trip。[查看原图](/diagrams/vla-harness-episode-sequence.svg)。_

图中的 ② 和 ⑦ 是容器内的本地调用，不经过 WebSocket；③ 到 ⑥ 才是跨进程的部分。把这张图和图 1 对照着看，就能明白哪些延迟是网络造成的，哪些是模拟器本身造成的。

## 几个设计取舍

源码解析如果只停在“它做了什么”，价值有限。更有意思的是看它**为什么这么做，以及为此付出了什么**。

### 为什么 benchmark 用 import string，而不是注册表

配置里写的是完整的 `"vla_eval.benchmarks.libero.benchmark:LIBEROBenchmark"`，不是 `"libero"` 这样的短名。短名需要维护一张全局映射表，新增 benchmark 就得改框架代码；完整路径让适配器可以完全放在仓库外，配置本身也自带出处。

代价是路径写错只能在运行时发现。所以 CLI 提供了 `vla-eval test --validate`，在真正开跑前把所有 import string 解析一遍。解析本身走 `lazyregistry.ImportString`，robosuite、MuJoCo、SAPIEN 这些重依赖只有真正构造 benchmark 时才会被导入。

### 为什么协议不定义 observation schema

一旦协议规定“观测必须有 `images`、`states`、`task_description`”，任何不满足这个形状的环境都要先做一层适配，框架也就被锁死在这三种字段上。现在的做法是只规定消息信封，字段由 benchmark 自己定义；模型服务通过 HELLO 拿到 benchmark 名字和可选的 spec，自行决定怎么读。

这是一个典型的“ generality 优先”取舍：框架不阻止你做任何事，但也不替你做太多事。真正的兼容性保证落在两处——适配器作者实现的 `make_obs()`，以及双方自愿声明的 spec 校验。

### 为什么 episode 要变成 row

这是整条吞吐链路的关键。模型服务如果按“连接”组织状态，一个连接同时只能跑一条 episode，batch 就无从谈起。改成 row 之后，一个 `OBSERVATION` 可以携带多行，`PredictModelServer` 的引擎把不同连接、不同槽位的请求攒成一个 batch，一次前向全部回答。再叠加 episode sharding，环境侧和模型侧两个维度相乘，才有了 README 里“2000 条 LIBERO 18 分钟”的数字。

代价是模型侧的状态管理变复杂：行号复用、generation 校验、迟到的回复要丢弃、episode 结束后到达的结果不能再写回。这些细节会在第三篇展开。

### 为什么结果先写 SQLite，再导出

sharded 运行时，多个进程同时写结果；中途崩溃还要能续跑。直接追加 JSON 文件很难处理“这一条到底提交完没有”。SQLite 提供事务、队列领取和“最后一次提交为准”的语义，导出时再物化成 JSONL 和汇总 JSON。代价是多了一层数据库和一次 export，但换来了中断恢复和分片汇总的正确性。

## 代码落点

原理层讲完，最后给一张“想看什么、去哪看”的表。这一节可以当索引，不必从头读。

| 想看什么                               | 去哪看                                                          |
| :------------------------------------- | :-------------------------------------------------------------- |
| CLI 入口、Docker 路由、参数覆盖        | `src/vla_eval/cli/main.py` 的 `cmd_run`                         |
| 编排、分片、恢复、错误隔离             | `src/vla_eval/orchestrator.py`                                  |
| sync / live / vector 三种 episode 循环 | `src/vla_eval/runners/`                                         |
| 协议消息、numpy 编解码                 | `src/vla_eval/protocol/`                                        |
| WebSocket 客户端、序号、重连           | `src/vla_eval/connection.py`                                    |
| 环境契约                               | `src/vla_eval/benchmarks/base.py`                               |
| 模型服务契约与批处理引擎               | `src/vla_eval/model_servers/base.py`、`predict.py`、`engine.py` |
| 模型服务的 WebSocket 外壳              | `src/vla_eval/model_servers/serve.py`                           |
| 录制、结果聚合、导出                   | `src/vla_eval/recording.py`、`src/vla_eval/results/`            |
| 训练中调用评测                         | `src/vla_eval/api.py` 的 `evaluate()`                           |
| 设计文档                               | `docs/architecture.md`、`docs/rfcs/0001`–`0009`                 |

仓库规模不大：`src/vla_eval` 下 107 个 Python 文件、约 2.27 万行。真正的主干集中在 `orchestrator.py`（约 800 行）、`connection.py`（约 360 行）、`runners/` 和 `model_servers/` 下的几个基类。适配器很多，但它们是叶节点，读主干时可以先跳过。

## 本系列

这是系列的第一篇，先立骨架。后面按“协议 → 模型服务 → 环境适配 → 执行策略 → 编排与吞吐 → 工程化 → 实战”的顺序逐层展开：

1. **两个进程，五个角色**（本篇）：整体边界与一次评测的生命周期
2. 一条协议如何同时服务 sync、live 和 vector
3. 模型服务端：`Row`、`PredictionEngine` 与 daemon 循环
4. Benchmark 适配层：`StepBenchmark` 到底替用户做了什么
5. Runner 三态：同步、实时与向量化
6. 吞吐从哪来：episode sharding、SQLite 队列与结果导出
7. 可复现的工程细节：配置合并、镜像、watchdog 与 leaderboard
8. 实战：用仓库自带的 skill 新增一个 benchmark 或 model server

下一篇从协议层开始：HELLO 为什么要在正式开跑前交换 capabilities，`EPISODE_START` / `EPISODE_READY` 解决的到底是什么 race，以及 numpy 数组是怎样塞进 msgpack 而又不至于变成反序列化漏洞的。
