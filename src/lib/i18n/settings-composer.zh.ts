/**
 * Chinese for the settings keys of Settings → Chat → Composer's optional buttons and chips (and their one row of chips), of Settings → Agents → Other agents herdr knows, of Settings → Chat → Compaction and failed requests, of Settings → Terminal → Codex panes, of Settings → Appearance → Background workspaces apart, and of Settings → Shortcuts → herdr prefix keys: the rest of the
 * settings part (./settings.zh.ts), kept apart so each file stays short. Both files are the one settings part,
 * so a key lives in only one of them; its header lists the settings files and the register.
 */
export const SETTINGS_COMPOSER_ZH: Record<string, string> = {
  "Paste and send button": "粘贴并发送按钮",
  "A button in the empty message box sends the text copied on this device as a message.": "空输入框中的按钮会把在此设备上复制的文本作为消息发送。",

  "Background workspaces apart": "单独放置后台工作区",
  "Go to tab 1-9": "转到第 1-9 个标签页",
  "Prefix": "前缀键",
  "This PC's server does not report herdr's keys yet.": "此 PC 的服务器尚未报告 herdr 的按键。",
  "Use herdr's prefix keys": "使用 herdr 前缀键",
  "herdr prefix keys": "herdr 前缀键",
  "herdr's prefix in its config.toml cannot be used here, so no key is taken.": "config.toml 中的 herdr 前缀键无法在此使用，因此不会占用任何按键。",
  "herdr's prefix, then a key that herdr's config.toml on this PC binds, runs that action here; the actions are listed below. The prefix then no longer reaches the pane (press it twice to send it), while fields, dialogs and IME input keep their keys.": "按下 herdr 前缀键后，再按此 PC 的 herdr config.toml 绑定的键，即可在这里执行下方列出的操作。前缀键将不再发送到窗格（按两次即可发送），输入框、对话框和输入法输入保留其按键。",
  "Codex panes: let Codex select and scroll": "Codex 窗格：由 Codex 选择和滚动",
  "On this device, adds the Memory page to Settings: notes kept for your agents, which agents do not get yet.": "在此设备的设置中添加记忆页面：为智能体保存的笔记，智能体暂时还不会收到。",
  "Message length limit": "消息长度上限",
  "The most characters one message in the message box holds on this device. Typing and pasting stop there, and a quote or comment that would go past it is refused.": "此设备上输入框中一条消息最多可容纳的字符数。输入和粘贴到此为止，超出的引用或评论会被拒绝。",
  "{count} characters": "{count} 个字符",
  "Lower the message length limit": "降低消息长度上限",
  "Raise the message length limit": "提高消息长度上限",
  "characters": "个字符",
  "Enter {min}–{max} characters": "请输入 {min}–{max} 个字符。",
  "Composer buttons": "输入框按钮",
  "Artifacts (Claude Code)": "工件 (Claude Code)",
  "Suggestion": "建议",
  "Suggestion chip": "建议标签",
  "Artifacts chip": "Artifact 标签",
  "A chip above the message box puts the prompt the agent suggests next (Claude Code, GJC or omp) into the box. With a keyboard, Tab does it.": "输入框上方的标签会把 Agent（Claude Code、GJC、omp）建议的下一条提示填入输入框。使用键盘时按 Tab 即可。",
  "A chip in a Claude Code pane's message box lists the pages its session published with the Artifact tool.": "在 Claude Code 面板的输入框中显示一个标签，列出该会话用 Artifact 工具发布的页面。",
  "The site in that tab can see and navigate this Ovis tab.": "该标签页中的网站可以查看并跳转这个 Ovis 标签页。",
};
