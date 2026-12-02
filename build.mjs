import {cp, mkdir} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import path from 'node:path'
const output = 'dist'
await mkdir(output, {recursive:true})
for (const file of ['index.html','app.mjs','matching.mjs','style.css','cases.json','catalog.json','catalog.zh.json','term-review.json','template-contexts.json','template.en.json','language.mjs','evidence','pdfs']) {
  await cp(file,path.join(output,file),{recursive:true})
}
const pdfjs = path.dirname(fileURLToPath(import.meta.resolve('pdfjs-dist/package.json')))
for (const file of ['build/pdf.mjs','build/pdf.worker.mjs','cmaps','standard_fonts','wasm','LICENSE']) {
  await cp(path.join(pdfjs,file),path.join(output,'pdfjs',path.basename(file)),{recursive:true})
}

