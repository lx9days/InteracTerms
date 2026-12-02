import {chinese, ui, initializeLanguage} from './language.mjs'
import {indexPage, matches} from './matching.mjs'
import * as pdfjs from './pdfjs/pdf.mjs'
pdfjs.GlobalWorkerOptions.workerSrc = './pdfjs/pdf.worker.mjs'
const $ = id => document.getElementById(id)
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]))
initializeLanguage()
const data = await fetch('./catalog.json').then(r=>r.json())
const review = await fetch('./term-review.json').then(r=>r.json())
const presentIds=new Set(data.terms.map(t=>t.id))
for(const term of review.addedTerms || [])if(!presentIds.has(term.id))data.terms.push(term)
if(chinese){
  const translations=await fetch('./catalog.zh.json').then(r=>r.json())
  for(const term of data.terms){
    const translated={...translations[term.id]}
    // The new template is authoritative; legacy translations still apply to
    // usage/evidence but must not restore the retired classification column.
    if(term.interactionTemplate)delete translated.classification
    Object.assign(term,translated)
  }
}
const children = new Map()
for(const term of data.terms){
  const correction={...review.corrections[term.id]}
  if(term.interactionTemplate)delete correction.classification
  Object.assign(term,correction)
  const relation=review.groups[term.id]
  if(!relation)continue
  term.canonicalId=relation.parent
  if(!children.has(relation.parent))children.set(relation.parent,[])
  children.get(relation.parent).push(term)
}
if(!chinese){
  const english=await fetch('./template.en.json').then(r=>r.json())
  function localize(value){
    if(typeof value!=='string' || !/[\u3400-\u9fff]/u.test(value))return value
    return value.split(/(\n|：|；|=|\s*\[[^\]\n]+\]\s*)/u).map(part=>{
      if(part==='：')return ': '
      if(part==='；')return '; '
      const key=part.trim()
      return Object.hasOwn(english,key)?part.replace(key,()=>english[key]):part
    }).join('')
  }
  for(const term of data.terms){
    for(const key of ['classification','legacyClassification','reviewState','unknowns','usage','boundary']){
      if(term[key])term[key]=localize(term[key])
    }
    for(const component of [...(term.lexicalComponents || []),...(term.components || [])]){
      for(const key of ['classification','category','reason'])if(component[key])component[key]=localize(component[key])
    }
    const template=term.interactionTemplate
    if(template){
      template.status=localize(template.status)
      if(template.manual)template.manual.title=localize(template.manual.title)
    }
  }
}
const mainTerms=data.terms.filter(t=>!t.canonicalId)
function contextLinks(t){
  const group=children.get(t.id) || []
  const parent=t.canonicalId && records.get(t.canonicalId)
  const entries=parent?[parent]:group
  if(!entries.length)return ''
  const title=parent?(chinese?'主词条':'Main term'):(chinese?'归入此词条的表达':'Expressions in this context')
  return '<h3>'+title+'</h3>'+entries.map(r=>{
    const rel=review.groups[parent?t.id:r.id]
    const label=parent?r.term:rel.original
    return '<p><button data-context-id="'+esc(r.id)+'">'+esc(label)+'</button> · PDF '+r.page+(chinese?' · '+esc(rel.reason):'')+'</p>'
  }).join('')
}
$('detailBody').addEventListener('click',e=>{
  const button=e.target.closest('button[data-context-id]')
  if(button)openRecord(records.get(button.dataset.contextId))
})
const noteKey = 'InteracTerms.notes.'
function readNotes() {
  const result = {}
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith(noteKey)) result[key.slice(noteKey.length)] = JSON.parse(localStorage.getItem(key))
  }
  return result
}
const notes = readNotes()
const pdfFiles = window.parent === window || !document.referrer.startsWith(location.origin + '/') ? new Map() : window.parent.interacPdfFiles || new Map()
window.interacPdfFiles = pdfFiles
const caseData = await fetch('./cases.json').then(r=>r.json())
const allCases = new Map([...caseData.ambiguities,...caseData.underspecified].map(c=>[c.case_id,c]))
const records = new Map(data.terms.map(t => [t.id,t]))
const papers = new Map(data.papers.map(p => [p.id,p]))
let current, paper, doc, loading, page, revision = 0, dirty = false, anchors, anchorError
const displayStatus = value => ({'待复核':ui('Pending review'),'已核对':ui('Verified'),'存在歧义':ui('Ambiguous'),'信息缺失':ui('Missing information')}[value] || value)
const evidenceLabel = value => ({'术语出现':'Term occurrences','定义／解释引句':'Definition / explanation quote','用法证据':'Usage evidence','来源证据':ui('Source evidence'),'来源证据（未判定为解释）':'Source evidence (not classified as explanation)'}[value] || value)
const status = t => notes[t.id]?.status || t.status || '待复核'
const names = t => t.term.split(/\s*\/\s*|;/).map(s => s.trim().toLowerCase()).filter(Boolean)
const part = (label,value) => '<h3>'+esc(label)+'</h3><p>'+esc(value || ui('Not recorded'))+'</p>'
function componentsOf(t) {
  if(t.components?.length) return t.components
  return (t.legacyClassification || t.classification || '').split(/\r?\n/).map(line => line.match(/^([^:：]+)[:：]\s*(.+)$/))
    .filter(Boolean).map(m => ({text:m[1].trim(),classification:m[2].trim()}))
}
function lexicalText(t) {
  return (t.lexicalComponents || []).map(c => [c.text,c.classification,c.phrase && 'Phrase '+c.phrase].filter(Boolean).join(' · ')).join('\n')
}
const categories = t => t.interactionTemplate ? [t.interactionTemplate.status] : ['尚未套模板']
function componentText(t) {
  return componentsOf(t).map(c => [c.text,c.classification || c.category,c.reason].filter(Boolean).join(' · ')).join('\n')
}
const labels = {word:ui('Author expression'),alias:ui('Synonymous expression'),source:ui('Context evidence')}
function evidenceOf(t) {
  if(t.reviewEvidence) return t.reviewEvidence.map(e=>({...e,label:labels[e.kind]+' · PDF '+e.page}))
  const entries=[]
  const explanation=t.explanationQuote?.trim()
  const quote=t.quote?.trim()
  if(quote && quote!==explanation) {
    const definition=t.evidenceKind==='definition'
    const label=definition?'Definition / explanation quote':t.evidenceKind==='usage'?'Usage evidence':'Source evidence (not classified as explanation)'
    entries.push({quote,kind:definition?'definition':'source',label})
  }
  if(explanation) entries.push({quote:explanation,kind:'definition',label:'Definition / explanation quote'})
  return entries
}
function description(t) {
  return contextLinks(t)+part(ui('Action / feedback template'),t.classification)+(t.legacyClassification ? '<details><summary>'+ui('Previous classification')+'</summary>'+part(ui('Word-level classification'),lexicalText(t))+part(ui('Previous classification'),t.legacyClassification)+'</details>' : '')+(t.reviewState ? part(ui('Review status'),[t.origin,t.reviewState,t.unknowns].filter(Boolean).join(' · ')) : '')+part(ui('Meaning in context'),t.usage)+
    (evidenceOf(t).map(e=>'<h3>'+e.label+'</h3><blockquote>'+esc(e.quote)+'</blockquote>').join('') || part(ui('Source evidence'),ui('Not recorded')))+
    part(ui('Relations, boundaries and ambiguity'),t.boundary)+part(ui('Instance scope'),t.group)+part(ui('Source location'),t.location)
}
function related(t) {
  const keys = new Set(names(t))
  return mainTerms.filter(other => other.paperId !== t.paperId && names(other).some(k => keys.has(k)))
}
function list() {
  const q = $('search').value.trim().toLowerCase()
  const rows = mainTerms.filter(t => matchesConference(papers.get(t.paperId)) && (!$('included').checked || papers.get(t.paperId)?.included) && (!$('paperFilter').value || t.paperId === $('paperFilter').value) &&
    (!$('categoryFilter').value || categories(t).includes($('categoryFilter').value)) &&
    (!$('scopeFilter').value || t.group === $('scopeFilter').value) &&
    (!$('statusFilter').value || status(t) === $('statusFilter').value) &&
    [t.term,t.interactionTemplate?.manual?.title,t.interactionTemplate?.manual?.discussion,...(children.get(t.id)||[]).flatMap(r=>[r.term,review.groups[r.id].original]),...(t.lexicalComponents || []).map(c=>c.text),...componentsOf(t).map(c=>c.text)].some(text=>String(text || '').toLowerCase().includes(q)))
  rows.sort((a,b)=>Number(Boolean(papers.get(b.paperId)?.included))-Number(Boolean(papers.get(a.paperId)?.included)))
  $('counts').textContent = ui('Showing ')+rows.length+' / '+mainTerms.length+(chinese?' 个主词条 · ':' main terms · ')+data.papers.length+ui(' indexed PDFs · ')+data.papers.filter(p=>p.included).length+ui(' PDFs included')
  $('browse').hidden = !$('paperFilter').value
  $('list').innerHTML = rows.map(t => '<tr data-id="'+esc(t.id)+'"><td><button>'+esc(t.term)+'</button></td>'+
    '<td>'+esc(t.source)+'</td><td class="template-cell"><details><summary>'+esc(t.interactionTemplate?.manual?.title || t.interactionTemplate?.status || ui('Action / feedback template'))+'</summary><div>'+esc(t.classification)+'</div></details></td>'+[t.usage,t.location,displayStatus(status(t))].map(v => '<td>'+esc(v)+'</td>').join('')+'</tr>').join('') ||
    '<tr><td colspan="6">No terms match the filters.</td></tr>'
}
if(data.sync) {
  const date = data.sync.snapshotAt && new Date(data.sync.snapshotAt).toLocaleString('en-US')
  $('sync').textContent=[ui('Local catalog snapshot'),ui(data.sync.stage),date && 'Local catalog updated '+date].filter(Boolean).join(' · ')
}
for(const name of [...new Set(data.terms.flatMap(categories))].sort()) $('categoryFilter').add(new Option(name,name))
const alphabet = new Intl.Collator('en',{sensitivity:'base',numeric:true})
function matchesConference(p){
  return !$('conference').value || (p?.conference || 'VIS')===$('conference').value
}
function listPapers(){
  $('paperFilter').length=1
  for(const p of [...data.papers].filter(matchesConference).sort((a,b)=>alphabet.compare(a.title,b.title)))
    $('paperFilter').add(new Option(p.title,p.id))
}
if(chinese)$('conference').options[0].text='全部会议'
const venue=new URLSearchParams(location.search).get('conference')
if(['CHI','VIS'].includes(venue))$('conference').value=venue
listPapers()
$('conference').onchange=()=>{listPapers();list()}
$('included').onchange = $('search').oninput = $('paperFilter').onchange = $('categoryFilter').onchange = $('scopeFilter').onchange = $('statusFilter').onchange = list
$('list').onclick = e => {const row=e.target.closest('tr[data-id]'); if(row) openRecord(records.get(row.dataset.id))}
$('browse').onclick = () => openRecord(null,$('paperFilter').value)
$('termPaper').onclick = () => openRecord(null,paper.id,true,page)
function canLeave() {return !dirty || confirm(ui('You have unsaved notes. Discard changes and leave?'))}
function leave() {
  if (!canLeave()) return
  dirty=false
  revision++
  clearPages()
  loading?.destroy()
  doc=null
  $('workspace').hidden=true
  $('home').hidden=false
  list()
  const row=[...$('list').rows].find(r=>r.dataset.id===current?.id)
  row?.querySelector('button')?.focus({preventScroll:true})
}
$('back').onclick=leave
let paperView=false, paperTerms=[]
function selectPaperTerm(t){
  current=t
  $('term').textContent=t?.term || ui('All terms')
  $('detailBody').innerHTML=t ? description(t) : ''
  $('legend').innerHTML='<span class="word">'+ui('Terms in this paper')+'</span>'+(t?'<span class="source">'+ui('Selected context')+'</span>':'')
  for(const b of $('paperList').children)b.setAttribute('aria-pressed',String(b.dataset.id===t?.id))
  $('allTerms').disabled=!t
  $('occurrencePages').replaceChildren()
  $('occurrences').hidden=!t
  if(t){
    showOccurrences()
    const contexts=t.reviewEvidence.filter(e=>e.kind==='source')
    page=contexts.some(e=>e.page===page)?page:contexts[0]?.page || t.page
    if(doc)draw()
  }else if(doc)draw()
}
$('allTerms').onclick=()=>selectPaperTerm(null)
$('paperList').onclick=e=>{
  const button=e.target.closest('button[data-id]')
  if(button)selectPaperTerm(records.get(button.dataset.id))
}
async function openRecord(t, id=t.paperId, asPaper=!t, startPage=t?.page) {
  if (!canLeave()) return
  dirty=false
  const run=++revision
  clearPages()
  loading?.destroy()
  doc=null
  current=t
  anchors=null;anchorError=null
  paper=papers.get(id)
  paperView=asPaper
  $('termPaper').hidden=!t || !paper || paperView
  $('paperTerms').hidden=!paperView
  if(paperView){
    paperTerms=mainTerms.filter(r=>r.paperId===id).sort((a,b)=>alphabet.compare(a.term,b.term)||a.page-b.page)
    $('paperList').innerHTML=paperTerms.map(r=>'<button data-id="'+esc(r.id)+'" aria-pressed="false">'+esc(r.term)+' · p. '+r.page+'</button>').join('')
  }
  $('comparison').close()
  $('home').hidden=true
  $('workspace').hidden=false
  $('term').textContent=t?.term || ui('Paper reader')
  $('paperTitle').textContent=paper?.title || t?.source || ui('No linked PDF')
  $('detailBody').innerHTML=t ? description(t) : ''
  $('legend').innerHTML=t?.reviewEvidence ? Object.entries(labels).map(([k,v])=>'<span class="'+k+'">'+v+'</span>').join('') : t ? '<span class="word">Term occurrences</span>'+evidenceOf(t).map(e=>'<span class="'+e.kind+'">'+e.label+'</span>').join('') : ''
  $('editor').hidden=!t
  $('compare').hidden=!t || !related(t).length
  if(t) {
    $('review').value=status(t)
    $('note').value=notes[t.id]?.text || ''
    $('saved').textContent=''
  }
  $('occurrences').hidden=!t || !paper
  $('occurrences').open=false
  $('occurrenceSummary').textContent='Term occurrences across pages · Loading'
  $('occurrencePages').replaceChildren()
  $('pages').textContent=''
  page=Math.max(1, Number(startPage) || 1)
  $('page').value=page
  $('original').hidden=true
  $('publisher').hidden=true
  $('localFile').hidden=true
  $('file').value=''
  $('file').disabled=!paper
  if(paperView){selectPaperTerm(t);$('compare').hidden=true;$('editor').hidden=true}
  if(!paper){$('message').textContent=ui('No linked PDF');return}
  $('publisher').hidden=!paper.doi
  $('publisher').href='https://doi.org/'+paper.doi
  $('localFile').hidden=Boolean(paper.included || paper.localPdf)
  const url=pdfFiles.get(id) || ((paper.included || paper.localPdf) && './pdfs/'+id+'.pdf')
  if(!url){$('message').textContent='Full text is available through the publisher. Choose a matching local PDF to display the indexed highlights here.';$('occurrences').hidden=true;return}
  $('original').hidden=false
  $('message').textContent=ui('Loading PDF…')
  try {
    loading=pdfjs.getDocument({url,cMapUrl:new URL('./pdfjs/cmaps/',import.meta.url).href,cMapPacked:true,standardFontDataUrl:new URL('./pdfjs/standard_fonts/',import.meta.url).href,wasmUrl:new URL('./pdfjs/wasm/',import.meta.url).href})
    const [loaded,stored]=await Promise.all([loading.promise,t?.reviewEvidence ? null : t ? fetch('./evidence/'+encodeURIComponent(id)+'.json').then(r=>r.json()).then(entries=>{
      const entry=entries[t.id]
      if(entry?.paperHash!==paper.sha256)throw Error('Matching highlight index unavailable')
      return entry
    }).catch(e=>({error:e.message})) : null])
    if(run!==revision) return
    doc=loaded
    anchors=stored?.error ? null : stored;anchorError=stored?.error
    page=Math.min(page,doc.numPages)
    draw()
    if(t && !paperView) showOccurrences()
  } catch(e) {if(run===revision){$('localFile').hidden=false;$('message').textContent='PDF loading failed: '+e.message}}
}
$('file').onchange=async()=>{
  const target=paper, file=$('file').files[0], run=revision
  if(!file)return
  try {
    const hash=await crypto.subtle.digest('SHA-256',await file.arrayBuffer())
    if(run!==revision)return
    if(Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('')!==target.sha256)throw Error('This file does not match the indexed edition.')
    if(!pdfFiles.has(target.id))pdfFiles.set(target.id,URL.createObjectURL(file))
    const details=$('detailBody').innerHTML
    await openRecord(current,target.id,paperView)
    if(current?.paperId===target.id)$('detailBody').innerHTML=details
  }catch(e){if(run===revision)$('message').textContent=e.message}
}
$('compare').onclick=()=>{
  $('caseSummary').hidden=true
  $('comparison').classList.remove('with-case')
  $('compareTitle').textContent=current.term+ui(' · Usage across papers')
  if(!canLeave())return
  dirty=false
  const available=t=>Boolean(pdfFiles.has(t.paperId) || papers.get(t.paperId)?.included || papers.get(t.paperId)?.localPdf)
  const uses=related(current).sort((a,b)=>Number(available(b))-Number(available(a)) || alphabet.compare(a.source,b.source))
  const frame=(id,side)=>'<iframe title="'+side+' PDF reader" src="./?reader='+encodeURIComponent(id)+'"></iframe>'
  $('cards').innerHTML='<section class="compare-pane"><div class="pane-head">'+(chinese?'左侧':'Left')+' · '+esc(current.source)+'</div>'+frame(current.id,'Left')+'</section>'+
    '<section class="compare-pane"><div class="pane-head"><label for="compareSource">'+(chinese?'右侧论文用例':'Right-hand paper usage')+'</label><select id="compareSource">'+uses.map(t=>'<option value="'+esc(t.id)+'">'+esc(t.source+' — '+t.term)+'</option>').join('')+'</select></div>'+frame(uses[0].id,'Right')+'</section>'
  $('compareSource').onchange=()=>{
    const frame=$('cards').querySelectorAll('iframe')[1]
    if(frame.contentWindow.evidenceCanLeave && !frame.contentWindow.evidenceCanLeave()){$('compareSource').value=frame.dataset.record;return}
    frame.dataset.record=$('compareSource').value
    frame.src='./?reader='+encodeURIComponent($('compareSource').value)
  }
  $('cards').querySelectorAll('iframe')[1].dataset.record=uses[0].id
  $('comparison').showModal()
}
function closeComparison(){
  for(const frame of $('cards').querySelectorAll('iframe'))if(frame.contentWindow.evidenceCanLeave && !frame.contentWindow.evidenceCanLeave())return
  $('comparison').close();$('cards').replaceChildren()
  Promise.resolve(readNotes()).then(saved=>{Object.assign(notes,saved);if(current){$('note').value=notes[current.id]?.text||'';$('review').value=status(current)}})
}
$('close').onclick=closeComparison
$('comparison').addEventListener('cancel',e=>{e.preventDefault();closeComparison()})
window.evidenceCanLeave=canLeave

function showOccurrences(){
  if(current?.reviewEvidence){
    const numbers=[...new Set(current.reviewEvidence.map(e=>e.page))].sort((a,b)=>a-b)
    for(const n of numbers){
      const button=document.createElement('button')
      button.textContent='PDF '+n
      button.onclick=()=>go(n)
      $('occurrencePages').append(button)
    }
    $('occurrenceSummary').textContent=ui('Recorded evidence · ')+numbers.length+ui(' pages')
    return
  }
  if(!anchors){$('occurrenceSummary').textContent=anchorError || 'Local index not generated';return}
  const pages=Object.entries(anchors.pages).filter(([,p])=>p.words);
  for(const [number,p] of pages){const button=document.createElement('button');button.textContent='Page '+number+' pages · '+p.words+ui(' matches');button.onclick=()=>go(Number(number));$('occurrencePages').append(button)}
  $('occurrenceSummary').textContent='Term occurrences across pages · '+pages.length+' pages / '+anchors.total+' matches · Local index';
}
function showHighlights(stored,scale,overlay){
  for(const m of [...stored.marks].sort((a,b)=>(a.kind==='word')-(b.kind==='word'))){
    const mark=document.createElement('span');mark.className='hit '+m.kind;
    mark.title=evidenceLabel(m.label)+' · '+m.text+'\n'+(current?.usage || current?.classification || '');
    mark.style.cssText='left:'+m.x*scale+'px;top:'+m.y*scale+'px;width:'+m.width*scale+'px;height:'+m.height*scale+'px';
    overlay.append(mark);
  }
}
async function locateEvidence(pg,viewport,entries){
  const index=indexPage((await pg.getTextContent()).items)
  const result={words:0,evidence:[],marks:[]}
  for(const entry of entries){
    const hits=[...matches(index.text,entry.quote,entry.kind==='source'?'source':'word')]
    result.evidence.push({label:labels[entry.kind]+' · ',count:hits.length})
    if(entry.kind==='word')result.words+=hits.length
    for(const hit of hits){
      const ranges=new Map()
      for(const ref of index.offsets.slice(hit.index,hit.index+hit[0].length)){
        if(!ref)continue
        const range=ranges.get(ref.item)
        if(range)range.end=ref.i+1
        else ranges.set(ref.item,{start:ref.i,end:ref.i+1})
      }
      for(const [item,{start,end}] of ranges){
        const tr=pdfjs.Util.transform(viewport.transform,item.transform)
        const height=Math.hypot(tr[2],tr[3])
        result.marks.push({x:tr[4]+item.width*start/item.str.length,y:tr[5]-height,width:item.width*(end-start)/item.str.length,height,kind:entry.kind,label:labels[entry.kind],text:hit[0]})
      }
    }
  }
  return result
}
let observer, pageSlots=[]
function discard(slot){
  slot.task?.cancel()
  slot.task=null
  slot.token=null
  slot.el.replaceChildren()
}
function clearPages(){
  observer?.disconnect()
  for(const slot of pageSlots)discard(slot)
  pageSlots=[]
  $('sheet').replaceChildren()
}
function updatePage(n){
  page=n
  $('page').value=n
  $('original').href=(pdfFiles.get(paper.id) || './pdfs/'+paper.id+'.pdf')+'#page='+n
  $('message').textContent=pageSlots[n-1]?.message || ui('Rendering…')
}
function go(value){
  if(!doc)return
  const n=Math.max(1,Math.min(doc.numPages,Math.trunc(value)||1))
  const slot=pageSlots[n-1]
  if(slot)$('scroll').scrollTop=slot.el.offsetTop
  updatePage(n)
}
$('scroll').addEventListener('scroll',()=>{
  if(!pageSlots.length)return
  const scroll=$('scroll')
  const y=scroll.scrollTop+Math.min(60,scroll.clientHeight/4)
  const next=pageSlots.find(slot=>slot.el.offsetTop+slot.el.offsetHeight>y) || pageSlots.at(-1)
  if(next.n!==page)updatePage(next.n)
},{passive:true})
async function draw(){
  if(!doc)return
  const run=++revision, pdf=doc
  clearPages()
  try{
    const pages=await Promise.all(Array.from({length:pdf.numPages},(_,i)=>pdf.getPage(i+1)))
    if(run!==revision)return
    const width=$('scroll').clientWidth-48
    pageSlots=pages.map((pg,i)=>{
      const unit=pg.getViewport({scale:1})
      const scale=$('zoom').value==='fit'?Math.max(.25,width/unit.width):Number($('zoom').value)*96/72
      const viewport=pg.getViewport({scale}),el=document.createElement('section')
      el.className='pdf-page'
      el.dataset.page=i+1
      el.style.width=viewport.width+'px'
      el.style.height=viewport.height+'px'
      return {n:i+1,pg,unit,scale,viewport,el}
    })
    $('sheet').append(...pageSlots.map(s=>s.el))
    $('page').max=pdf.numPages
    $('pages').textContent='/ '+pdf.numPages
    go(page)
    observer=new IntersectionObserver(entries=>{
      if(run!==revision)return
      for(const entry of entries){
        const slot=pageSlots[Number(entry.target.dataset.page)-1]
        if(entry.isIntersecting){if(!slot.token)renderPage(slot,run)}
        else discard(slot)
      }
    },{root:$('scroll'),rootMargin:'400px 0px'})
    for(const slot of pageSlots)observer.observe(slot.el)
  }catch(e){if(run===revision)$('message').textContent='PDF layout failed: '+e.message}
}
async function renderPage(slot,run){
  const {pg,unit,scale,viewport:v,n:page}=slot
  const token=slot.token=Symbol()
  const active=()=>run===revision && slot.token===token
  try{
    const canvas=document.createElement('canvas'),overlay=document.createElement('div')
    overlay.className='page-overlay'
    const dpr=Math.min(2,window.devicePixelRatio || 1)
    canvas.width=Math.ceil(v.width*dpr)
    canvas.height=Math.ceil(v.height*dpr)
    slot.el.replaceChildren(canvas,overlay)
    slot.task=pg.render({canvasContext:canvas.getContext('2d'),viewport:v,transform:[dpr,0,0,dpr,0,0]})
    await slot.task.promise
    if(!active())return
    let message=ui('PDF page ')+page
    if(paperView){
      const words=new Set()
      for(const t of paperTerms){
        const pieces=t.reviewEvidence.filter(e=>e.kind==='word')
        if(t.reviewState==='reviewed_multipart_source'){
          for(const e of pieces)if(e.page===page)words.add(e.quote)
        }else if(pieces.length || t.reviewState==='ambiguous_expression_location')words.add(t.term)
      }
      const entries=[...words].map(quote=>({quote,kind:'word'}))
      const context=current?.reviewEvidence.filter(e=>e.kind==='source' && e.page===page) || []
      const found=await locateEvidence(pg,unit,[...entries,...context])
      if(!active())return
      showHighlights(found,scale,overlay)
      message+=' · '+found.words+ui(' term matches')
      if(current)message+=' · '+found.evidence.slice(entries.length).reduce((n,e)=>n+e.count,0)+ui(' context matches')
    }else if(current){
      const stored=current.reviewEvidence ? await locateEvidence(pg,unit,current.reviewEvidence.filter(e=>e.page===page)) : anchors?.pages[page];
      if(!active())return
      if(stored){
        showHighlights(stored,scale,overlay);
        const evidence=stored.evidence.map(e=>evidenceLabel(e.label)+(e.count?ui('Exact matches: ')+e.count+ui(' matches'):ui('Full quote not located on this page')));
        message+=ui(' · Term ')+stored.words+ui(' matches · ')+(evidence.join(' · ') || ui('No source quote recorded'))+(current.reviewEvidence?ui(' · PDF text'):' · Local index');
      }else message+=' · '+(anchorError || 'No index for this page; rebuild the index');
    }
    slot.message=message
    if(Number($('page').value)===page)$('message').textContent=message
  }catch(e){
    if(active()){
      slot.message='Page rendering failed: '+e.message
      if(Number($('page').value)===page)$('message').textContent=slot.message
    }
  }
}
$('prev').onclick=()=>go(page-1)
$('next').onclick=()=>go(page+1)
$('page').onchange=()=>go(Number($('page').value))
$('zoom').onchange=draw
$('note').oninput=$('review').onchange=()=>{dirty=true}
$('save').onclick=async()=>{
  const id=current.id,n={id,text:$('note').value,status:$('review').value}
  $('save').disabled=true
  try{
    localStorage.setItem(noteKey+id,JSON.stringify(n))
    notes[id]=n
    if(current?.id===id){dirty=$('note').value!==n.text || $('review').value!==n.status;$('saved').textContent=dirty?ui('Previous version saved'):ui('Saved locally')}
  }catch(e){$('saved').textContent='Save failed: '+e.message}
  finally{$('save').disabled=false}
}
$('export').onclick=()=>{
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([JSON.stringify({exportedAt:new Date().toISOString(),notes:readNotes()},null,2)],{type:'application/json'}))
  a.download='evidence-notes.json'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
window.onbeforeunload=e=>{if(dirty){e.preventDefault();e.returnValue=''}}
if(!new URLSearchParams(location.search).has('reader'))list()

const titleOf = id => papers.get('S'+id)?.title || id
const readable = value => Array.isArray(value) ? value.join(', ') : String(value ?? '')
const caseDetails = c => c.difference
  ? part(ui('Meaning difference'),c.difference)+part(ui('Interpretation status'),c.status.replaceAll('_',' '))+part(ui('Boundary'),c.boundary)+part(ui('Limitations'),c.limitations)
  : part(ui('Missing name components'),readable(c.missing_components))+part(ui('Actual mechanism'),c.actual_mechanism)+part(ui('Possible misreading'),c.possible_misreading)+part(ui('Paper-level explanation gap'),c.paper_unspecified===false?'No — the paper explains the mechanism':c.paper_unspecified===true?'Yes — see evidence':c.paper_unspecified)+part(ui('Suggested wording'),c.suggested_expression)+part(ui('Limitations'),c.limitations)
function caseRecord(c,side='a') {
  const source=String(c['source_'+side] ?? c.source_id)
  const candidates=c.term_ids.map(id=>records.get(id)).filter(t=>t?.paperId==='S'+source)
  const loc=String(c['location_'+side] ?? readable(c.pdf_page))
  const page=Number(loc.match(/\d+/)?.[0]) || candidates[0]?.page || 1
  return {record:candidates.find(t=>t.page===page) || candidates[side==='b'?1:0] || candidates[0],page}
}
function openCase(c) {
  if(!canLeave())return
  if(c.difference){
    const frame=side=>{
      const {record,page}=caseRecord(c,side)
      return '<section class="compare-pane"><div class="pane-head">'+esc(titleOf(c['source_'+side]))+' · '+esc(c['location_'+side])+'</div><iframe title="'+side.toUpperCase()+' case evidence" src="./?reader='+encodeURIComponent(record.id)+'&case='+encodeURIComponent(c.case_id)+'&side='+side+'&page='+page+'"></iframe></section>'
    }
    $('compareTitle').textContent=c.term+ui(' · Evidence comparison')
    $('caseSummary').innerHTML=caseDetails(c)
    $('caseSummary').hidden=false
    $('comparison').classList.add('with-case')
    $('cards').innerHTML=frame('a')+frame('b')
    $('comparison').showModal()
  }else{
    const {record,page}=caseRecord(c)
    openRecord({...record,page}).then(()=>{
      $('detailBody').insertAdjacentHTML('afterbegin',caseDetails(c)+part(ui('Case evidence'),c.evidence))
    })
  }
}
function showTab(tab){
  document.querySelectorAll('[data-tab]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.tab===tab)))
  $('termPanel').hidden=tab!=='terms';$('casePanel').hidden=tab==='terms'
  if(tab==='terms')return
  const ambiguity=tab==='ambiguities',rows=caseData[tab]
  $('caseHeading').textContent=(ambiguity?ui('Ambiguities'):ui('Underspecified expressions'))+' · '+rows.length
  $('caseIntro').textContent=ambiguity?ui('Context-dependent meanings and documented mode differences. Open a case to compare its two source passages.'):ui('Name-level omissions do not necessarily indicate missing explanations in the paper. Open a case to inspect the source.')
  const headers=ambiguity?[ui('Expression'),ui('Source A'),ui('Source B'),ui('Meaning difference'),ui('Case status')]:[ui('Expression'),'Source',ui('Missing name components'),ui('Actual mechanism'),ui('Paper-level explanation gap')]
  $('caseHead').innerHTML='<tr>'+headers.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr>'
  $('caseList').innerHTML=rows.map(c=>'<tr><td><button data-case="'+esc(c.case_id)+'">'+esc(c.term)+'</button></td>'+ (ambiguity?[titleOf(c.source_a)+' · '+c.location_a,titleOf(c.source_b)+' · '+c.location_b,c.difference,c.status.replaceAll('_',' ')]:[c.title,readable(c.missing_components),c.actual_mechanism,c.paper_unspecified===false?'No — explained in paper':c.paper_unspecified===true?'Yes':'See case']).map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')
}
document.querySelectorAll('[data-tab]').forEach(b=>{
 b.textContent+=' ('+(b.dataset.tab==='terms'?mainTerms.length:caseData[b.dataset.tab].length)+')'
 b.onclick=()=>showTab(b.dataset.tab)
})
$('caseList').onclick=e=>{const b=e.target.closest('[data-case]');if(b)openCase(allCases.get(b.dataset.case))}
const params=new URLSearchParams(location.search),readerId=params.get('reader')
if(params.has('paper') && papers.has(params.get('paper')))await openRecord(null,params.get('paper'))
else if(readerId){
 document.body.classList.add('embedded-reader')
 const record=records.get(readerId),c=allCases.get(params.get('case')),side=params.get('side') || 'a'
 if(record)await openRecord({...record,page:Number(params.get('page')) || record.page})
 if(c)$('detailBody').insertAdjacentHTML('afterbegin',part(ui('Case meaning'),c['meaning_'+side])+part(ui('Case evidence'),c['evidence_'+side])+part(ui('Case location'),c['location_'+side]))
}




