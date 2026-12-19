# DisplayKit Designer

[打开在线编辑器](https://sl-plugins-cement.github.io/displaykit-designer/) · [下载离线版](https://github.com/sl-plugins-cement/displaykit-designer/archive/refs/heads/main.zip)

在浏览器里用图层和关键帧制作 DisplayKit 动画，预览后可导出 C#。首次打开默认为英文，点击顶部的 **EN / 中文** 即可切换。浏览器会记住你的选择。

## 做一个向上移动的标题

1. 如果要保留当前草稿，先点 **保存**。点击左上角的项目名，选择 **新建项目**。
2. 点击左侧图层面板的 **＋**，选择 **文字**。在右侧把默认文字改成「你好，世界」，再把画布上的标题拖到靠下的位置。
3. 确认播放头在 **0 秒**，保持选中标题，点击时间线工具栏的菱形按钮，记录起始位置。
4. 把时间线上的时间码改成 `2`，按回车跳到第 2 秒。把标题拖到画布中央，编辑器会自动添加第二个位置关键帧。
5. 按 `Home` 回到开头，再按空格播放。想让标题移动得更慢，可以把第 2 秒的菱形往右拖。

## 给图层换颜色

点击画布上方蒙版工具右侧的色块，选择色板中的颜色，或输入十六进制色值。下方的「项目颜色」可以复用当前画面里的颜色。

- 要修改已有图层，按 `V` 切换到选择工具，选中一个或多个图层后再选色。
- 要给新图形选色，先选绘图工具，再选色并在画布上拖动。原图层的颜色会保持不变。

## 选择、分组和排列图层

- 在图层面板或时间线点击第一行，按住 `Shift` 点击最后一行，即可选中这段范围。按住 `Ctrl`（Mac 上用 `Cmd`）点击可逐个增减选择。
- 拖动任意一个选中的图层，放到组或蒙版行的中间即可移入。拖到行的上缘或下缘可调整顺序。要移出组，可拖到面板底部的「移至最外层」，也可用右键菜单。
- 右键点击图层可选择「置于顶层」「上移一层」「下移一层」或「置于底层」。操作在各自的父级内生效，并保留所选图层的相对顺序。按 `]` / `[` 可移动一层，加按 `Shift` 可置顶或置底。
- 在画布上选中单个图层，拖动选框上方的旋转箭头调整角度。按住 `Shift` 可按 15° 吸附。

## 保存、继续编辑和导出

- **保存** 会下载 `.dk.json` 项目文件。下次点击顶部的文件夹图标打开它。浏览器的自动保存只保留当前草稿，换设备前请先下载项目。
- **导出 C#** 会生成 `.cs` 文件。勾选嵌入可编辑项目后，也能用编辑器打开这个文件，恢复导出时的项目。之后手动修改的 C# 不会同步回项目。
- 点击时间线上的音符按钮可载入本地 **音轨**。请单独保存音频文件，重新打开项目后再次加载。所有导出模式都只播放画面。`AudioPath` 只记录路径，游戏内的音频需要由插件另行播放。

## 在 SCP:SL 15.0 中播放

点击 **导出 C#**，按用途选择 **导出模式**。使用 C# 10 或更高版本编译生成的源码，引用服务端的 Northwood.SCPSL、Mirror 和 Unity 程序集。前两种模式还需要引用 LabAPI，它们会自动等待客户端就绪，并在播放结束、超时、玩家断线或回合重启时清理画面。

- **独立播放**（默认）适合已有 LabAPI 插件。将文件加入插件项目，添加 `using DisplayKitDesigner;`。假设类名是 `SequenceLayer`，在主线程调用 `SequenceLayer.Play(player)` 即可为指定的 LabAPI 玩家播放。用 `SequenceLayer.Stop(player)` 提前停止，在插件的 `Disable()` 中调用 `SequenceLayer.StopAll()`。
- **完整 LabAPI 插件** 适合单独安装。在 **播放时机** 中选择玩家加入（默认）、玩家出生或回合开始。将源码编译为插件 DLL 后安装。可在插件的 `config.yml` 中用 `enabled` 开关播放，用 `trigger` 选择 `Join`、`Spawn` 或 `Round`。
- **DisplayKit 图层（高级）** 适合自行控制时间轴。为每名玩家创建图层，下一帧调用 `SpawnTo(viewer)`，限时等待 `Ready`，再逐帧调用 `Render(已播放秒数)`。播放结束、超时或中断时调用 `Destroy()`。接入 ReinforcementsSystem 的项目可选择 **ReinforcementsSystem 15.0**。

## 常用操作

| 操作 | 快捷键 |
| --- | --- |
| 选择 / 平移画布 | `V` / `H` |
| 插入变换关键帧 | `I` |
| 上一帧 / 下一帧 | `←` / `→` |
| 上一个 / 下一个关键帧 | `J` / `K` |
| 全屏预览 | `F` |
| 查看快捷键 | `?` |

离线使用时，解压下载的完整文件夹，用桌面浏览器打开其中的 `index.html` 即可。字体和发光效果可能与游戏内略有差异，交付前建议在游戏中确认。

## C# export for SCP:SL 15.0

Choose **Export C# → Export mode**. Compile the generated source with C# 10+ against the server's Northwood.SCPSL, Mirror and Unity assemblies. The first two modes also need LabAPI. Both wait for the client and clean up on completion, timeout, disconnect or round restart.

- **Standalone playback** (default) fits an existing LabAPI plugin. Add the file to your project and import `DisplayKitDesigner`. For a class named `SequenceLayer`, call `SequenceLayer.Play(player)` on the main thread with a LabAPI player. Call `SequenceLayer.Stop(player)` to cancel and `SequenceLayer.StopAll()` in your plugin's `Disable()` method.
- **Complete LabAPI plugin** provides its own entry point. Choose **Play on**, compile the source into a plugin DLL and install it. In the plugin's `config.yml`, use `enabled` to switch playback on or off and `trigger` to select `Join` (default), `Spawn` or `Round` (everyone at round start).
- **DisplayKit layer (advanced)** gives you manual timing. Create one instance per viewer, call `SpawnTo(viewer)` next frame, wait for `Ready` with a timeout, then call `Render(elapsedSeconds)` each frame. Call `Destroy()` on completion, timeout or interruption. Choose **ReinforcementsSystem 15.0** for the existing Kit integration.

All modes export visuals only. `AudioPath` records a path. Your plugin must load and play audio separately.

Node 20+ uses the same export modes. Add `--editable` to embed the original project or `--exact` to disable motion reduction.

```sh
node studio.cjs cs intro.dk.json Intro.cs SequenceLayer
node studio.cjs cs intro.dk.json IntroPlugin.cs SequenceLayer --plugin --trigger round
node studio.cjs cs intro.dk.json Layer.cs SequenceLayer --layer
node studio.cjs cs intro.dk.json KitLayer.cs SequenceLayer --kit
```
