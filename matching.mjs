export function indexPage(items) {
  let text='', prev
  const offsets=[]
  function append(c,ref) {
    if(/\s/.test(c)){if(text.endsWith(' '))return;c=' '}
    text+=c
    offsets.push(ref)
  }
  for(const item of items){
    if(!item.str) continue
    if(prev && (prev.hasEOL || Math.abs(prev.transform[5]-item.transform[5])>1 ||
      item.transform[4]-prev.transform[4]-prev.width>1)) append(' ',null)
    for(let i=0;i<item.str.length;i++) append(item.str[i],{item,i})
    prev=item
  }
  return {text,offsets}
}
export function matches(text,needle,kind) {
  const cleaned=needle.trim().replace(/\s+/g,' ')
  if(!cleaned) return []
  const literal=cleaned.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
  const pattern=kind==='word' ? new RegExp('(?<![\\p{L}\\p{N}_])'+literal+'(?![\\p{L}\\p{N}_])','giu') : new RegExp(literal,'gu')
  return text.matchAll(pattern)
}

