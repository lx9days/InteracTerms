export const chinese = localStorage.getItem('InteracTerms.language') === 'zh'
const labels = {
  "Action / feedback template": "动作／反馈模板",
  "Previous classification": "原九类分类（保留）",
  "All template statuses": "全部模板状态",
  "Filter template status": "筛选模板状态",
  "Evidence Reader": "证据阅读器",
  "Interaction Vocabulary Evidence": "交互术语与证据",
  "Term Usage Catalog": "术语用例目录",
  "Evidence tables": "证据表",
  "Export notes": "导出笔记",
  "Terms": "术语",
  "Ambiguities": "歧义案例",
  "Underspecified expressions": "表意不完整的表达",
  "Search": "搜索",
  "Search term names or phrase components": "搜索术语或短语成分",
  "All papers": "全部论文",
  "All categories": "全部类别",
  "All instance scopes": "全部用例范围",
  "All review statuses": "全部复核状态",
  "Eligible instance": "符合条件的用例",
  "Context / not currently eligible": "上下文或暂不符合条件",
  "Filter papers": "筛选论文",
  "Filter categories": "筛选类别",
  "Filter instance scope": "筛选用例范围",
  "Filter review status": "筛选复核状态",
  "Included PDFs only": "仅显示随附 PDF",
  "Paper view": "论文视图",
  "Term": "术语",
  "Paper": "论文",
  "Framework classification": "框架分类",
  "Meaning in context": "语境中的含义",
  "Source location": "来源位置",
  "Review status": "复核状态",
  "Pending review": "待复核",
  "Verified": "已核对",
  "Ambiguous": "存在歧义",
  "Missing information": "信息缺失",
  "← Catalog": "← 目录",
  "Previous page": "上一页",
  "Next page": "下一页",
  "PDF page": "PDF 页码",
  "Zoom": "缩放",
  "Fit width": "适合宽度",
  "Publisher page ↗": "出版方页面 ↗",
  "Choose local PDF": "选择本地 PDF",
  "Open PDF ↗": "打开 PDF ↗",
  "Terms in this paper": "本文术语",
  "Show all terms": "显示全部术语",
  "Usage in this paper": "本文中的用法",
  "Compare across papers": "跨论文对照",
  "Review and notes": "复核与笔记",
  "Record ambiguities or location corrections": "记录歧义或更正证据位置",
  "Research notes": "研究笔记",
  "Save notes": "保存笔记",
  "Close": "关闭",
  "All terms": "全部术语",
  "Paper reader": "论文阅读器",
  "Word-level classification": "逐词分类",
  "Phrase components and classifications": "短语成分与分类",
  "Not recorded": "未记录",
  "Relations, boundaries and ambiguity": "关联、边界与歧义",
  "Instance scope": "用例范围",
  "Source evidence": "来源证据",
  "Author expression": "作者表达",
  "Synonymous expression": "同义表达",
  "Context evidence": "上下文证据",
  "Selected context": "所选术语的上下文",
  "Local catalog snapshot": "本地术语表快照",
  "Working draft · candidates and ambiguous locations retained": "工作稿 · 保留候选和位置歧义",
  "Local index": "本地索引",
  "Saved locally": "已保存到本机",
  "Previous version saved": "上一版本已保存",
  "Meaning difference": "含义差异",
  "Interpretation status": "解释状态",
  "Boundary": "边界",
  "Limitations": "局限",
  "Missing name components": "名称缺失的成分",
  "Actual mechanism": "实际机制",
  "Possible misreading": "可能的误读",
  "Paper-level explanation gap": "论文解释缺口",
  "Suggested wording": "建议表述",
  "Expression": "表达",
  "Source A": "来源 A",
  "Source B": "来源 B",
  "Case status": "案例状态",
  "Source": "来源",
  "Case evidence": "案例证据",
  "Case location": "案例位置",
  "Case meaning": "案例含义",
  "Loading PDF…": "正在加载 PDF…",
  "Rendering…": "正在渲染…",
  "No linked PDF": "无关联 PDF",
  "No source quote recorded": "未记录原文引句",
  "You have unsaved notes. Discard changes and leave?": "笔记尚未保存。放弃修改并离开吗？",
  "Context-dependent meanings and documented mode differences. Open a case to compare its two source passages.": "查看依赖上下文的含义与模式差异。打开案例可对照两处原文。",
  "Name-level omissions do not necessarily indicate missing explanations in the paper. Open a case to inspect the source.": "名称中省略的成分可能已在论文中解释。打开案例可查看来源。",
  "Showing ": "显示 ",
  " usages · ": " 条用例 · ",
  " indexed PDFs · ": " 篇已索引论文 · ",
  " PDFs included": " 篇附带 PDF",
  " · Usage across papers": " · 跨论文用例",
  "Recorded evidence · ": "已记录证据 · ",
  " pages": " 页",
  "PDF page ": "PDF 第 ",
  " term matches": " 处术语匹配",
  " context matches": " 处上下文匹配",
  " · Term ": " · 术语 ",
  " matches · ": " 处匹配 · ",
  "Exact matches: ": "精确匹配：",
  " matches": " 处",
  "Full quote not located on this page": "本页未定位到完整引文",
  " · PDF text": " · PDF 原文",
  " · Evidence comparison": " · 证据对照"
}
export const ui = value => chinese ? labels[value] ?? value : value
export function initializeLanguage() {
  const button = document.getElementById('language')
  button.textContent = chinese ? 'English' : '中文'
  button.lang = chinese ? 'en' : 'zh-CN'
  button.onclick = () => {
    localStorage.setItem('InteracTerms.language', chinese ? 'en' : 'zh')
    location.reload()
  }
  if (!chinese) return
  document.documentElement.lang = 'zh-CN'
  document.title = '交互术语与证据'
  for (const option of document.querySelectorAll('option:not([value])')) option.value = option.textContent
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    const node = walker.currentNode
    const label = node.data.trim()
    if (label && labels[label]) node.data = node.data.replace(label, labels[label])
  }
  for (const el of document.querySelectorAll('[aria-label],[placeholder]')) {
    for (const attr of ['aria-label','placeholder']) {
      if (el.hasAttribute(attr)) el.setAttribute(attr, ui(el.getAttribute(attr)))
    }
  }
}
