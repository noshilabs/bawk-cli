// BAWK's entire inference engine. Pure JS, no training answers, remote model or response routing.
export function decode(bytes) {
  const fail = () => {throw new Error('Bad BAWK weights')}
  if (!(bytes instanceof Uint8Array) || bytes.length < 8) fail()
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let offset = 4 + view.getUint32(0,true)
  if (offset > bytes.length || offset > 1024*1024) fail()
  const info = JSON.parse(new TextDecoder().decode(bytes.subarray(4,offset)))
  const {format,dim:d,heads:h,layers,ff,p,r,bits,vocab,tensors,params} = info
  if (format!=='bawk-2' || ![d,h,layers,ff,p,r,bits].every(n=>Number.isInteger(n)&&n>0)
      || bits<3 || bits>8 || d%h || p+r>256 || d>1024 || ff>4096 || layers>24
      || !Array.isArray(vocab) || vocab.length>65536 || new Set(vocab).size!==vocab.length) fail()
  const expected={'token.weight':[vocab.length,d],'position.weight':[p+r,d],'norm.scale':[d]}
  for(let i=0;i<layers;i++)for(const [name,shape] of Object.entries({
    head_gain:[h],'attnorm.scale':[d],'qkv.weight':[3*d,d],'proj.weight':[d,d],
    'ffnorm.scale':[d],'up.weight':[ff,d],'down.weight':[d,ff]
  }))expected['blocks.'+i+'.'+name]=shape
  if(!tensors||Object.keys(tensors).length!==Object.keys(expected).length)fail()
  for(const [name,shape] of Object.entries(expected))if(JSON.stringify(tensors[name])!==JSON.stringify(shape))fail()
  let count = 0
  const w = Object.create(null)
  const scale = () => {
    const x=view.getFloat32(offset,true)
    offset+=4
    if (!Number.isFinite(x)) fail()
    return x
  }
  const bound=(1<<(bits-1))-1, mask=(1<<bits)-1
  for (const [name,shape] of Object.entries(tensors)) {
    const [rows,cols]=shape
    if (!Number.isSafeInteger(rows) || rows<=0 || rows>65536 || (cols!==undefined && (!Number.isSafeInteger(cols)||cols<=0||cols>8192))) fail()
    const len=rows*(cols||1)
    if ((count+=len)>params || len>bytes.length*3) fail()
    const a=w[name]=new Float32Array(len)
    if (shape.length===1) {
      for (let i=0;i<rows;i++) a[i]=scale()
      continue
    }
    if (shape.length!==2 || (bits*len)%8) fail()
    const s=new Float32Array(rows)
    for (let i=0;i<rows;i++) s[i]=scale()
    let word=0, avail=0, at=0
    for (let i=0;i<rows;i++) {
      for (let j=0;j<cols;j++) {
        if (avail<bits) {word|=bytes[offset++]<<avail;avail+=8}
        a[at++]=((word&mask)-bound)*s[i]
        word>>>=bits
        avail-=bits
      }
    }
  }
  if (offset!==bytes.length || count!==params || w['token.weight'].length!==d*vocab.length) fail()
  const id=new Map(vocab.map((s,i)=>[s,i]))
  const encode = (q,previous="") => {
    const words=t=>(t.toLowerCase().replace(/[‘’]/g,"'").match(/[a-z]+(?:'[a-z]+)?|[0-9]+/g)||[]).slice(1-p)
    const tokenize=text=>words(text).map(t=>id.get(t)??4)
    const context=previous&&vocab[5]==='<then>'?[...tokenize(previous),5]:[]
    const tokens=[...context,...tokenize(q)].slice(1-p)
    return [...Array(p-1-tokens.length).fill(0),1,...tokens,2]
  }
  const H=d/h, factor=1/Math.sqrt(H)
  const blocks=Array.from({length:layers},(_,i)=>{
    const get=name=>w['blocks.'+i+'.'+name]
    return {gain:get('head_gain'),a:get('attnorm.scale'),q:get('qkv.weight'),o:get('proj.weight'),
            f:get('ffnorm.scale'),up:get('up.weight'),down:get('down.weight')}
  })
  function dot(out,matrix,x) {
    for (let i=0,u=0;i<out.length;i++) {
      let z=0
      for (let j=0;j<x.length;j++) z+=matrix[u++]*x[j]
      out[i]=z
    }
  }
  // One cache per human turn. Never send the prompt anywhere.
  function sequence() {
    const vec=n=>new Float32Array(n)
    const kv=blocks.map(()=>({k:vec((p+r)*d),v:vec((p+r)*d)}))
    const x=vec(d),norm=vec(d),qkv=vec(3*d),mix=vec(d),tmp=vec(d)
    const att=vec(p+r),wide=vec(ff),logits=vec(vocab.length)
    let pos=0
    function normalize(gamma) {
      let ss=0
      for (let j=0;j<d;j++) ss+=x[j]*x[j]
      const inv=1/Math.sqrt(ss/d+1e-5)
      for (let j=0;j<d;j++) norm[j]=x[j]*inv*gamma[j]
    }
    return (tok,read=true) => {
      if (pos>=p+r) throw Error('Context limit')
      const dest=pos*d
      for (let j=0;j<d;j++) x[j]=w['token.weight'][tok*d+j]+w['position.weight'][dest+j]
      for (let i=0;i<layers;i++) {
        const block=blocks[i],{k,v}=kv[i]
        normalize(block.a)
        dot(qkv,block.q,norm)
        for (let j=0;j<d;j++) {
          k[dest+j]=qkv[d+j]
          v[dest+j]=qkv[d+d+j]
          mix[j]=0
        }
        for (let a=0;a<d;a+=H) {
          let peak=-Infinity, sum=0
          for (let t=0;t<=pos;t++) {
            let s=0
            for (let j=a;j<a+H;j++) s+=qkv[j]*k[t*d+j]
            peak=Math.max(peak,att[t]=s*factor*block.gain[a/H])
          }
          for (let t=0;t<=pos;t++) sum+=att[t]=Math.exp(att[t]-peak)
          for (let t=0;t<=pos;t++) {
            const prob=att[t]/sum
            for (let j=a;j<a+H;j++) mix[j]+=prob*v[t*d+j]
          }
        }
        dot(tmp,block.o,mix)
        for (let j=0;j<d;j++) x[j]+=tmp[j]
        normalize(block.f)
        dot(wide,block.up,norm)
        for (let j=0;j<ff;j++) wide[j]/=1+Math.exp(-wide[j])
        dot(tmp,block.down,wide)
        for (let j=0;j<d;j++) x[j]+=tmp[j]
      }
      pos++
      if (!read) return
      normalize(w['norm.scale'])
      dot(logits,w['token.weight'],norm)
      return logits
    }
  }
  function start(q,previous) {
    const step=sequence(),prefix=encode(q,previous)
    for (let i=0;i<p;i++) step(prefix[i],false)
    return {step,logits:step(2)}
  }
  function reply(q,{temperature=.67,topP=.86,seed=null,previous="",inspect=false}={}) {
    const model=start(q,previous),out=[],trace=[]
    let logits=model.logits,stopped=false
    const draw=()=>seed==null ? Math.random() : (seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296
    for (let i=0;i<r;i++) {
      logits[0]=logits[1]=logits[2]=logits[4]=-Infinity
      if (vocab[5]==='<then>') logits[5]=-Infinity
      if (i===0) logits[3]=-Infinity
      let best=3
      for (let j=5;j<logits.length;j++) if (logits[j]>logits[best]) best=j
      const peak=logits[best]
      if (temperature>0) {
        let sum=0
        const options=[]
        const cutoff=logits[best]-temperature*10
        for (let j=3;j<logits.length;j++) if (logits[j]>=cutoff) {
          const prob=Math.exp((logits[j]-logits[best])/temperature)
          options.push([prob,j])
          sum+=prob
        }
        options.sort((a,b)=>b[0]-a[0])
        let keep=0,mass=0
        while (keep<options.length && mass<topP*sum) mass+=options[keep++][0]
        let rnd=draw()*mass
        for (let j=0;j<keep;j++) if ((rnd-=options[j][0])<=0) {best=options[j][1];break}
      }
      if (best===3) {stopped=true;break}
      if (inspect) {
        // Normalize the full allowed vocabulary, before temperature, cutoff or top-p.
        // Inspection never consumes random numbers or mutates the model's logits.
        let total=0
        const ranked=[]
        for (let j=3;j<logits.length;j++) if (Number.isFinite(logits[j])) {
          total+=Math.exp(logits[j]-peak)
          if(ranked.length<4||logits[j]>logits[ranked[3]]){
            let k=0
            while(k<ranked.length&&logits[ranked[k]]>=logits[j]) k++
            ranked.splice(k,0,j)
            if(ranked.length>4)ranked.pop()
          }
        }
        if(!ranked.includes(best))ranked.push(best)
        const candidate=id=>({id,token:vocab[id],prob:Math.exp(logits[id]-peak)/total})
        trace.push({...candidate(best),choices:ranked.map(candidate)})
      }
      out.push(vocab[best])
      if (i<r-1) logits=model.step(best)
    }
    return {text:out.join(' ').replace(/ ([,.!?])/g,'$1').replace(/(\d), (?=\d{3}\b)/g,'$1,'),tokens:out.length,stopped,...(inspect?{trace}:{})}
  }
  function weights(){
    const values=new Float32Array(params)
    let cursor=0
    for(const t of Object.values(w)){values.set(t,cursor);cursor+=t.length}
    return values
  }
  return {info,encode,start,reply,weights}
}
