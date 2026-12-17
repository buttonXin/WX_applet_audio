# oldhigh_audio — 微信小程序「复读机」

面向老人的语音复读小程序。**纯前端：无后端、无云开发、录音只保存在本机 USER_DATA_PATH**。
主要使用场景：录一段音 → 收藏 → 反复听 / 变速 / A-B 循环；以及「跟读」——说完一句自动回放自己的声音。

AppID `wxd124940fbee66d6f`，基础库 `3.12.0`，三个 tab：录音 / 跟读 / 全屏文字。
复读机、收藏已从 tabBar 移出，作为录音首页上的入口按钮进入（`navigateTo`，非 tab 页）。

## 目录

| 路径 | 职责 |
| --- | --- |
| `pages/record_cloud/` | 录音（mp3，最长 10 分钟）+ 播放上次录音 + 重命名 + 收藏；**首页**，含复读机/收藏入口 |
| `pages/fav/` | 收藏列表：播放 / 重命名 / 删除（非 tab，首页入口进入） |
| `pages/repeat/` | 复读机：选收藏、变速、循环（非 tab，首页入口进入） |
| `pages/live/` | **跟读**（核心，见下）：实时 PCM 录音 → VAD 判停 → 自动回放 |
| `pages/text/` | **全屏文字**（迁移自 `big_text`）：输入配色 → 横屏全屏（双指缩放/长按存图）、全屏时钟、功能说明 |
| `app.js` | 首开一次性弹窗（介绍三个 tab） |
| `assets/` | tabBar 图标：`xxx.png` 灰绿 `#8CA09B`，`xxx_on.png` 亮绿 `#1ABC8C`，128×128、<40KB |
| `utils/textImage.js` | 全屏文字：横屏画布尺寸、换行与绘制（首页长按保存和全屏页共用） |

## 录音文件持久化（`pages/record_cloud/`）

`RecorderManager` 返回的 `tempFilePath` 跨启动会失效，所以：

- 停止录音后 `copyFile` 到 `USER_DATA_PATH/rec_<id>.mp3`，`lastRecord` / `favList` 只存持久路径
- 收藏时若路径仍是临时文件（旧数据/复制失败），再兜底复制一次
- 清理规则：换新录音时删不被收藏引用的旧文件；删除收藏时若没被 `lastRecord` 引用则删文件；页面启动时清理孤儿 `rec_*.mp3`
- 不要删这段清理逻辑，否则本地存储会持续增长（10 分钟录音约 7MB）

## 跟读页（`pages/live/`）架构

模块级只有一个 `recorder = wx.getRecorderManager()` 和一个 `audio = wx.createInnerAudioContext()`，
回调通过 `livePage` 单例转发到页面实例。**不要新建第二个 RecorderManager 实例**。

### 数据流

```
recorder.start({format:'PCM', frameSize:2KB, sampleRate:24000})
  → onFrameRecorded 每帧 ~43ms → pushFrame()
  → VAD: RMS 能量 vs 自适应噪声底(前 10 帧标定,静音期慢速 EMA)
  → 连续 2 帧超阈值 = 开口;累计静音 ≥ silenceMs(默认 700) = 说完
  → 拼接帧 + 峰值归一化(目标 88% 满幅,最多 4x) → 手写 44 字节 WAV 头
  → 写入 USER_DATA_PATH/live_<ts>.wav → InnerAudioContext 播放
  → 播完/被打断 → 回到监听,循环
```

### 状态机

`idle → listening(正在听) → playing(正在播放) → listening`
播放期间：耳机模式 + 关闭「等播放完」时，开口即 `audio.stop()` 打断；
外放模式或「等播放完」开启时**完全跳过 VAD**（麦克风会录到自己的声音，必然自激）。

### 录音器三层保护（不要删，删了 10 分钟后会静默断录）

1. **9.5 分钟主动换血** `PRE_RESTART_MS`：等不在说话、不在播放时 `recorder.stop()`，新窗口重新计时
2. **停止后自动重启** `handleRecStop`：会话中任何非用户停止 → 400ms 后 `startRecorder()`
3. **2 秒健康检查** `checkHealth`：超过 `STALL_MS`(2.5s) 没帧 → 强制 stop + 700ms 后 start；
   期间用 `ignoreNextStop` 吞掉自己触发的那次 `onStop`

用户主动结束走 `stopSession()`：先把 `data.session` 置 false，再 `recorder.stop()`，
这样 `handleRecStop` 走「丢弃片段」分支而不是重启。

### 关键约定

- **状态以 `this.data.session` 为准**，不要另设 `this.session`（历史上两套状态导致按钮不切换）
- **监听器用具名引用**注册并在卸载时 `offXxx`：RecorderManager 是全局单例，
  匿名监听会跨页面叠加。`pages/record_cloud` 的 `_onRecStop` / `_onPlayerEnded` 等就是这个原因
- **灰色 `debugText` 是主要排障手段**：帧数、音量倍数、录音路由、重启过程都打在这里；
  默认隐藏，设置面板「显示调试信息」打开（`liveShowDebug`）
- 页面切走（`onHide`）必须结束会话：`live` 直接 `endSession()`，`record_cloud` 自动 `onStop()`
- 会话期间 `wx.setKeepScreenOn(true)`；手动锁屏/切后台会结束录音（微信限制，无解）
- 进入跟读页会 `cleanupOldSegs()` 清理崩溃残留的 `live_*.wav`

### 为什么手写 WAV

`InnerAudioContext` 不支持裸 PCM，RecorderManager 的 PCM 帧也没有文件路径，
所以每段自己拼 WAV 头写临时文件。`frameSize` 仅支持 mp3 / pcm，`format` 必须写大写 `'PCM'`。

### 麦克风选择：做不到

小程序没有选择输入设备的 API。`audioSource: 'auto'` 名义上插耳机切耳机麦，
但鸿蒙/部分安卓不落实；试过 `audioMode: 'voiceChat'`（通话路由，需基础库 3.17.3+）**在鸿蒙上无效，已回退**。
蓝牙耳机基本无解。不要重复尝试这条线。

## 全屏文字页（`pages/text/`，迁移自独立小程序 big_text）

- 入口 tab：`pages/text/index`（输入文字、选背景/文字颜色）
- 该页「全屏显示」：点击进 `fullscreen`；**长按直接保存图片**（页面内隐藏 canvas `saveCanvas`，横屏尺寸，逻辑与全屏页一致）
- 「长按可直接保存图片」提示仅首次显示，标记存 `textSaveHintShownV1`
- 子页面：`fullscreen` 横屏全屏（双指缩放、长按存相册）、`clock` 横屏时钟（长按呼出设置：电量/OLED 漂移/常亮）、`help` 功能说明
- 两个横屏页都是自定义导航，原生返回被隐藏；`clock` 左上角固定「返回」按钮（`onBack`，兜底 `switchTab`），`fullscreen` 已去掉返回按钮
- 存图片先确认相册授权，**授权通过后才 `showLoading`**；取消/拒绝分支必须 `cancelGenerate`，不能残留遮罩
- **已去掉 Skyline**（原 `renderer: "skyline"`），改用默认 WebView 渲染，避免全局切换 `glass-easel` 影响老页面
- **已去掉微信分享**（`onShareAppMessage` / `onShareTimeline`），遵循本项目已下线分享类功能的约定
- 横屏靠页面 json 的 `pageOrientation: "landscape"`；存图用旧版 `wx.createCanvasContext`，该 API 仅 WebView 支持，**不要把全屏页切回 Skyline**
- 未迁移 big_text 的 `landscape` / `logs`（死代码）及其 `utils/util.js`
- 未迁移的大坑：原 `showColor` 缓存默认值 `cache.showColor || true` 恒为 true，已改为布尔判断

## 声纹授权（审核硬要求，不要绕过）

审核驳回原因：采集用户声音属于收集个人信息，必须有独立的《声纹授权协议》并取得同意后才能调用麦克风。

- 协议页：`pages/agreement/`（非 tabBar，`?consent=1` 时显示「同意并继续」）
- 工具：`utils/voiceConsent.js` — `hasConsent()` / `grantConsent()` / `openAgreement()`
- 拦截点：`record_cloud.onStart` 与 `live.startSession` 的第一行，未同意就跳到协议页，
  同意后靠页面的 `onShow` 里 `pendingConsentStart` 续跑
- 存储 key `voiceConsentV1`，协议有实质修改时把版本号加一，用户会被要求重新同意
- 入口：录音页底部、跟读页设置面板里各有一个《声纹授权协议》链接
- **新增任何调用 `recorder.start` / `wx.authorize({scope:'scope.record'})` 的路径，都必须先过 `hasConsent()`**

## 本地存储 key

| key | 内容 |
| --- | --- |
| `favList` | 收藏列表 `[{id,name,duration,path,startedAt,startedAtText}]` |
| `lastRecord` | 上次录音 |
| `liveSilenceMs` | 判停阈值 500–2000，默认 700 |
| `liveMode` | `headphone` / `speaker` |
| `liveWaitPlayEnd` | 是否等播放完再继续听，默认 true |
| `liveShowDebug` | 跟读页是否显示调试信息，默认 false |
| `appIntroShownV2` | 首开介绍弹窗已展示标记 |
| `voiceConsentV1` | 《声纹授权协议》已同意 |
| `TEXT_FULLSCREEN_CONFIG` | 全屏文字：文案草稿 / 背景色 / 文字色 / 是否显示配色 |
| `textSaveHintShownV1` | 「长按可直接保存图片」提示已显示 |

## 开发约定

- 注释、提示文案都写中文；UI 面向老人：大字号、大按钮、少层级（设置收在右上角「设置」胶囊里）
- 改完 JS 跑一次 `node --check pages/live/index.js`（没有构建步骤、没有测试）
- 真机验证为主：开发者工具只能看 UI，录音/播放行为必须真机测（iOS + 安卓/鸿蒙）
- 分支：默认分支 `main`，当前直接在 `main` 上提交
- 不做：后端、云存储、保存跟读片段、分享/阅后即焚类功能（已被下过线）
- 待真机验证：安卓回放时说话能否打断、来电挂断后能否自动恢复、蓝牙耳机路由
