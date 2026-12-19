'use strict';

// Only UI strings are translated. Projects, preset IDs and exported files stay language independent.
const zhStrings = new Map();
const registerZh = (entries) => {
  for (const [key, value] of Object.entries(entries)) zhStrings.set(key, value);
};
function tr(key, ...values) {
  const label = document.documentElement.lang === 'zh-CN' ? tr.zh(key) : key;
  return values.length ? label.replace(/\{(\d+)\}/g, (token, i) => values[i] ?? token) : label;
}
tr.zh = (key) => {
  if (typeof key === 'string' && key.startsWith('Invalid project · '))
    return '项目无效 · ' + key.slice('Invalid project · '.length);
  return zhStrings.get(key) ?? key;
};

function setupLanguage() {
  const storage = 'displaykit.language';
  const toggle = $('#language');
  // Capture the fixed toolbar labels once, before loading any project or rendering editable values.
  const labels = [];
  for (const el of $$('header, main, #transport')) {
    for (const node of el.querySelectorAll('[title], [aria-label], [placeholder]')) {
      for (const attr of ['title', 'aria-label', 'placeholder']) {
        const key = node.getAttribute(attr);
        if (key) labels.push(() => node.setAttribute(attr, tr(key)));
      }
    }
    for (const node of el.querySelectorAll('button, button span, #transport strong')) {
      if (node.closest('#language, .brand')) continue;
      for (const child of node.childNodes) {
        if (child.nodeType !== Node.TEXT_NODE || !child.data.trim()) continue;
        const key = child.data;
        labels.push(() => (child.data = tr(key)));
      }
    }
  }
  function apply(language) {
    document.documentElement.lang = language;
    for (const label of labels) label();
    const zh = language === 'zh-CN';
    toggle.setAttribute('aria-pressed', String(zh));
    toggle.title = zh ? '切换到英文 · Switch to English' : 'Switch to Chinese · 切换到中文';
    toggle.setAttribute('aria-label', toggle.title);
  }
  let initial = 'en';
  try {
    if (localStorage.getItem(storage) === 'zh-CN') initial = 'zh-CN';
  } catch {
    // A session without local storage can still use either language.
  }
  apply(initial);
  toggle.onkeydown = (e) => {
    if (e.key === ' ') e.stopPropagation();
  };
  toggle.onclick = () => {
    const language = document.documentElement.lang === 'zh-CN' ? 'en' : 'zh-CN';
    apply(language);
    try {
      localStorage.setItem(storage, language);
    } catch {
      // Keep the current choice for this tab.
    }
    updateStatus();
    if (S.tab === 'library') tab('library');
    refresh();
  };
}
