<div align="center">

<br />

<h1>✦ &nbsp; F E E L S T A R S H I P &nbsp; ✦</h1>

<h3>STARBASE 二号发射台 &nbsp;·&nbsp; 实时 3D 星舰发射与「筷子」捕获模拟器</h3>

<p>
  <a href="https://officialbench.com/game/feelstarship">
    <img src="https://img.shields.io/badge/%E7%AB%8B%E5%8D%B3%E5%9C%A8%E7%BA%BF%E4%BD%93%E9%AA%8C-STARBASE%20PAD%202-FF5A1F?style=for-the-badge&logo=spacex&logoColor=white" alt="立即在线体验" />
  </a>
  <a href="https://github.com/hey-simongrove/FeelStarship/stargazers">
    <img src="https://img.shields.io/github/stars/hey-simongrove/FeelStarship?style=for-the-badge&logo=github&color=0F172A&labelColor=1E293B" alt="GitHub Stars" />
  </a>
  <img src="https://img.shields.io/badge/%E6%9E%84%E5%BB%BA%E4%BA%A7%E7%89%A9-%E4%BB%85%20200%2B%20KB%20(GZIP)-0EA5E9?style=for-the-badge" alt="仅 200+ KB Gzip" />
  <img src="https://img.shields.io/badge/%E6%98%9F%E8%88%B0%E5%9E%8B%E5%8F%B7-V3%20%C2%B7%20V4%20BETA-6366F1?style=for-the-badge" alt="星舰 V3 · V4 Beta" />
  <img src="https://img.shields.io/badge/%E5%88%9B%E4%BD%9C%E5%BC%95%E6%93%8E-GPT--6.3--ASTRA%20ULTRA-111827?style=for-the-badge&logo=sparkles&logoColor=38BDF8" alt="由 GPT-6.3-Astra Ultra 创作" />
</p>

<p>
  <a href="../../README.md">English</a> &nbsp;·&nbsp;
  <strong>中文</strong> &nbsp;·&nbsp;
  <a href="README.ja.md">日本語</a> &nbsp;·&nbsp;
  <a href="README.ko.md">한국어</a> &nbsp;·&nbsp;
  <a href="README.es.md">Español</a>
</p>

<p>
  <strong>漫步星舰基地二号发射台、点燃 33 台猛禽发动机、操控机械臂完成双级「筷子」捕获与复装——全部浓缩在单个仅 200+ KB（压缩后）的离线 HTML 文件中。</strong>
</p>

<a href="https://officialbench.com/game/feelstarship">
  <img src="../images/night-overview.jpg" alt="FeelStarship — Starbase 二号发射台夜晚全览" width="100%" />
</a>

<sub><b>STARBASE PAD 2 · 夜晚待发全览</b> — 100% 实时程序化 WebGL 2 渲染 · 零外部模型、零贴图、零音频素材 · <a href="https://officialbench.com/game/feelstarship"><b>立即登舰体验 →</b></a></sub>

<br /><br />

<table>
  <tr>
    <td align="center" width="25%">
      <h3><code>200+ KB</code></h3>
      <sub><b>极致单文件产物（Gzip 后）</b><br />仅约 270 KB · 零外部资源</sub>
    </td>
    <td align="center" width="25%">
      <h3><code>33 台猛禽</code></h3>
      <sub><b>120 Hz 实时飞行物理</b><br />液氧甲烷尾焰与声速延迟声场</sub>
    </td>
    <td align="center" width="25%">
      <h3><code>双级回收</code></h3>
      <sub><b>发射塔「筷子」捕获</b><br />助推器捕获 + 星舰翻转复装</sub>
    </td>
    <td align="center" width="25%">
      <h3><code>V3 / V4</code></h3>
      <sub><b>选择星舰型号</b><br />默认 V3 · 可选 V4 Beta</sub>
    </td>
  </tr>
</table>

</div>

---

## ⚡ 为什么这项技术如此硬核？

你在截图中看到的一切——124.4 米高的不锈钢星舰 V3 组合体、带再生冷却通道与涡轮泵的 33 台猛禽发动机、含可用电梯与 35 段折返楼梯的发射塔、带双路实时监控画面的控制室、可进入探索的三层星舰舱室、体积探照光束、带马赫环的液氧甲烷火焰、动态环境反射、AgX 电影级色调映射以及按声速传播延迟计算的火箭轰鸣——全部由代码实时计算生成，最终构建产物**为单个独立 HTML 文件，gzip 压缩后约 270 KB**。

- **零外部 3D 模型（无 `.glb` / `.obj`）** — 每一根塔架桁架、压紧夹具、304L 不锈钢焊缝与隔热瓦均由 TypeScript 程序化构建。
- **零外部贴图与音频文件** — PBR 金属质感、昼夜天空反射、界面图标与多声道发动机轰鸣全部实时合成。
- **完全离线运行** — 直接用支持 WebGL 2 的桌面浏览器打开 `dist/index.html`，无需服务器和网络连接即可畅玩。
- **由 GPT-6.3-Astra Ultra 倾力创作** — 整个项目的程序化 3D 架构、定制着色器、120 Hz 飞行动力学与声场合成均由 **GPT-6.3-Astra Ultra** 打造，展现前沿 AI 工程创作的极限表现力。

---

## 🛸 星舰型号选择

| 星舰型号 | 当前状态 | 核心亮点 |
| :--- | :---: | :--- |
| **星舰 V3** | 默认 | 完整支持超重助推器 + 星舰 V3 组合体、33 台猛禽发动机阵列、热分离环、二号发射台、OLIT-03 机械臂、三层星舰舱室、全流程发射与双级捕获复装 |
| **星舰 V4** | Beta | 全箭高 150 米（80 米助推器 + 70 米飞船），共 42 台猛禽 4 发动机（33 + 9），一级峰值推力 99 MN，配备 190 米发射塔，支持双级捕获与复装 |

> [!TIP]
> 本地版开始页默认选中 **V3**，也可以手动切换到 **V4 Beta**。进入游戏后，发射台上只显示你选中的一台星舰，等待你启动发射倒计时。

---

## 🎯 在这里你可以做什么

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="../images/launch-liftoff.jpg" alt="33 台猛禽发动机夜间点火起飞" width="100%" />
      <h4>🔥 33 台猛禽点火与全流程发射</h4>
      <p>按 <code>2</code> 开始倒计时。V3 倒数 5 秒，在 T−3.5 秒启动水冷导流。V4 倒数 15 秒，在 T−6 秒启动水冷导流。两款星舰都从 T−2.5 秒开始分三圈依次点燃 33 台一级发动机。</p>
    </td>
    <td width="50%" valign="top">
      <img src="../images/mechazilla-catch.jpg" alt="机械臂筷子空中捕获星舰" width="100%" />
      <h4>🦾 双级「筷子」捕获与发射台复装</h4>
      <p>升至 1,500 米后按 <code>4</code> 回收超重助推器，按 <code>5</code> 下放锁紧夹具，再按 <code>B</code> 让星舰历经等离子体再入、腹部平坠与神龙摆尾翻转，被机械臂稳稳接住并复装——也可在待机时直接按 <code>B</code> 体验星舰单级返航。</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="../images/control-bunker.jpg" alt="发射控制室实景" width="100%" />
      <h4>🎛️ 坐镇防爆发射控制室</h4>
      <p>透过防爆玻璃和双路实时监控观察发射台。V4 的遥测屏显示全部 42 台发动机的状态。瞄准控制台上的 6 枚实体按键之一，按 <code>E</code> 操作。</p>
    </td>
    <td width="50%" valign="top">
      <img src="../images/raptor-closeup.jpg" alt="猛禽发动机喷管与涡轮泵特写" width="100%" />
      <h4>🔬 15 个专业机位近距离检视硬件</h4>
      <p>打开「机位」里的「二级发动机阵列」，可以看到 V4 中央的 3 台海平面猛禽和外围的 6 台真空猛禽。15 个机位还可近看六边形隔热瓦、栅格翼、热分离环、压紧夹具和捕获导轨。</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="../images/ground-walk.jpg" alt="第一人称地面仰望星舰" width="100%" />
      <h4>🚶 1:1 真实比例漫步星舰基地</h4>
      <p>走到发射台下方仰望星舰，或乘电梯从 L0 直达 L3。喜欢徒步登塔，也可以沿折返楼梯向上爬，V3 有 35 段，V4 有 47 段。</p>
    </td>
    <td width="50%" valign="top">
      <img src="../images/starship-cabin.jpg" alt="星舰三层内部舱室" width="100%" />
      <h4>🧑‍🚀 登舰探索三层星舰舱室</h4>
      <p>从 L2 登舰栈桥走向气闸门，V3 的栈桥高 124 米，V4 高 150 米。按 <code>E</code> 开门登舰，沿中央爬梯上下穿梭三层甲板，透过全景舷窗俯瞰发射场。</p>
    </td>
  </tr>
</table>

<div align="center">
  <img src="../images/day-overview.jpg" alt="Starbase 二号发射台日间全景" width="100%" />
  <sub><b>无缝昼夜光照与纯净观影模式</b> — 随时按 <code>N</code> 切换博卡奇卡日景与探照灯夜景，按 <code>C</code> 一键隐藏界面拍出壁纸级星舰大片。</sub>
</div>

---

## 🎮 常用快捷键

| 按键 | 功能 | 按键 | 功能 |
| :---: | :--- | :---: | :--- |
| <kbd>1</kbd> | 启闭水冷导流系统 | <kbd>N</kbd> / <kbd>C</kbd> | 昼夜切换 · 隐藏 / 显示界面 |
| <kbd>2</kbd> | 发射倒计时（V3 5 秒 / V4 15 秒） | <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> + <kbd>Shift</kbd> | 第一人称步行与奔跑 |
| <kbd>3</kbd> | 切换双路监控机位 | <kbd>Space</kbd> / <kbd>Q</kbd> | 跳跃 · 舱内爬梯上行 / 下行 |
| <kbd>4</kbd> | 回收超重助推器 | <kbd>E</kbd> | 操作控制台按键 / 开关气闸门 / 乘梯 |
| <kbd>B</kbd> | 星舰主体再入与捕获 | <kbd>V</kbd> / <kbd>Esc</kbd> | 锁定鼠标第一人称 · 恢复拖动视角 |
| <kbd>5</kbd> | 下放就位 / 对接复装 | <kbd>F</kbd> / <kbd>M</kbd> / <kbd>R</kbd> / <kbd>H</kbd> | 头灯 · 声音 · 复位任务 · 帮助 |

<details>
<summary><b>📊 双级捕获净空参数与架构细节</b></summary>

<br />

| 回收目标 | 导轨标高 | 接触瞬间净空 | 稳定悬吊净空 |
| :--- | :---: | :---: | :---: |
| **V3 · 超重助推器** | 92 m | 距发射台 11.8 m | 11.45 m |
| **V3 · 飞船（空台）** | 85 m | 距发射台 25.5 m | 25.15 m |
| **V3 · 飞船（复装）** | 136 m | 距热分离环 4.2 m | 3.85 m |
| **V4 · 超重助推器** | 100 m | 距发射台 12.3 m | 11.95 m |
| **V4 · 飞船（空台）** | 102 m | 距发射台 25.5 m | 25.15 m |
| **V4 · 飞船（复装）** | 162 m | 距热分离环 5.5 m | 5.15 m |

- **导轨液压缓冲**：接触后约 0.4 秒达到最大压缩量（助推器 0.8 m / 星舰 0.6 m），随后回弹至 0.35 m 静载压缩。
- **渲染管线**：预计算昼夜环境反射、动态塔架与场坪倒影、深度估算环境遮蔽、高光扩散、AgX 色调映射以及静止机位多帧时间抗锯齿累积。
- **仿真核心**：120 Hz 刚体飞行与回收动力学（`src/flight.ts`、`src/recovery.ts`）、定制液氧甲烷羽流着色器（`src/plume.ts`、`src/upperPlume.ts`）与真实声速传播延迟（`src/audio.ts`）。

</details>

---

## 🚀 本地运行与构建

需要安装 Node.js 及支持 WebGL 2 的现代桌面浏览器。

```bash
git clone https://github.com/hey-simongrove/FeelStarship.git
cd FeelStarship
npm ci
npm run dev       # 启动本地开发服务
```

运行类型检查、自动化测试并构建单文件离线产物（`dist/index.html`）：

```bash
npm run check     # TypeScript 类型检查
npm test          # 飞行、捕获、交互与渲染测试
npm run build     # 生成仅约 270 KB（gzip 后）的单文件 dist/index.html
```

---

## 🤝 特别鸣谢

<div align="center">

<table>
  <tr>
    <td align="center" width="760">
      <br />
      <a href="https://officialbench.com">
        <img src="https://img.shields.io/badge/%E6%84%9F%E8%B0%A2%E8%B5%9E%E5%8A%A9-OFFICIALBENCH.COM-0F172A?style=for-the-badge&logo=sparkles&logoColor=FF5A1F" alt="感谢 officialbench 的赞助" />
      </a>
      <br /><br />
      <b>✨ 感谢 <a href="https://officialbench.com">officialbench</a> 的赞助 ✨</b>
      <br />
      <sub>感谢 officialbench 对独立 WebGL 工程项目的支持，并提供 <a href="https://officialbench.com/game/feelstarship">Starbase 二号发射台</a> 线上实时体验托管。</sub>
      <br /><br />
      <a href="https://officialbench.com"><b>访问 officialbench 官网 →</b></a>
      <br /><br />
    </td>
  </tr>
</table>

<br />

<a href="https://www.spacex.com/">
  <img src="https://img.shields.io/badge/%E8%87%B4%E8%B0%A2-SPACEX-0B1220?style=flat-square&logo=spacex&logoColor=white" alt="致谢 SpaceX" />
</a>
<br />
<sub>致敬并感谢 <a href="https://www.spacex.com/">SpaceX</a> 不断突破航天边界，为本项目带来灵感。</sub>

<br /><br />

<sub>如果 FeelStarship 让你起了一身鸡皮疙瘩，欢迎在 <a href="https://github.com/hey-simongrove/FeelStarship">GitHub</a> 点一颗 <b>⭐ Star</b>。</sub>

</div>
