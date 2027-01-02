import{_1db as y,_1dc as Z}from"/dist/main.js";var xt=8e3,Lt=700,jt='<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2 3.5 5 6.5 8 3.5"/></svg>',ft={low:"Low",medium:"Medium",high:"High"},Nt=/<code class="mono">((?:[\w@.-]+\/)*[\w@.-]+\.[A-Za-z0-9]+(?::\d+(?:-\d+)?)?)<\/code>/g;function Ot(s,n){try{return s.getItem(n)}catch{return null}}function Ht(s,n,d){try{s.setItem(n,d)}catch{}}function Pt(){let s=document.documentElement.dataset.funMode,n=(window.ORC_APP_PLUGINS?.plugins||[]).find(f=>f.enabled&&!f.error&&f.contributes?.theme?.id===s),d=n?.contributes.theme.gary;return n?.base&&d?n.base+d:"/assets/persona/gary.png"}function bt(s){let n=[],d=[],f=null,C=null,N=()=>{d.length&&n.push(`<p>${d.map(Z).join("<br>")}</p>`),d=[]},S=()=>{f&&n.push(`<${f.tag}>${f.items.map(E=>`<li>${Z(E)}</li>`).join("")}</${f.tag}>`),f=null};for(let E of String(s??"").replace(/\r\n?/g,`
`).split(`
`)){if(C){/^\s*```/.test(E)?(n.push(`<pre class="mono">${y(C.join(`
`))}</pre>`),C=null):C.push(E);continue}if(/^\s*```/.test(E)){N(),S(),C=[];continue}let a=E.match(/^\s*(?:([-*+])|(\d+)[.)])\s+(.*)$/);if(a){N();let $=a[1]?"ul":"ol";f&&f.tag!==$&&S(),f=f||{tag:$,items:[]},f.items.push(a[3]);continue}if(!E.trim()){N(),S();continue}if(f&&/^\s+\S/.test(E)){f.items[f.items.length-1]+=" "+E.trim();continue}S();let V=E.match(/^\s*#{1,6}\s+(.*)$/);V?(N(),n.push(`<p><b>${Z(V[1].replace(/\*\*/g,""))}</b></p>`)):d.push(E.trim())}return C&&n.push(`<pre class="mono">${y(C.join(`
`))}</pre>`),N(),S(),n.join("").replace(Nt,'<code class="mono qa-chat-ref">$1</code>')}var Dt={page:"Page",step:"Step","add-step":"Step added","edit-step":"Step changed","move-step":"Step moved","remove-step":"Step removed",setup:"Set up"},mt=["add-step","edit-step","move-step","remove-step"],nt=["page","step","tab"];function Ut(s,{waits:n}){return nt.includes(s.kind)?{label:n?"Open":s.kind==="step"?"Shown":"Opened",act:"again",press:!0}:mt.includes(s.kind)?s.state==="done"?{label:"Undo",act:"undo",press:!0}:s.state==="undone"?{label:"Undone",act:null,press:!1}:{label:"Not done",act:null,press:!1}:s.state==="running"?{label:"Running\u2026",act:null,press:!1}:s.state==="done"?{label:"Done",act:null,press:!1}:s.state==="failed"?{label:"Try again",act:"do",press:!0}:{label:"Do it",act:"do",press:!0}}function Vt(s){return(s||[]).filter(n=>n.kind==="setup"&&(n.state==="ready"||n.state==="failed"))}function Jt(s){return s===2?"Do both":`Do all ${s}`}var et=new Map,ht=s=>`/runs/${encodeURIComponent(s)}/qa/chat`;function gt(s){try{navigator.sendBeacon(ht(s),JSON.stringify({action:"leave",session:et.get(s).session}))}catch{}}window.addEventListener("pagehide",()=>{for(let[s,{kept:n,shown:d}]of et)(n||d)&&gt(s)});function _t(s){let n=et.get(s);if(!n){let d="orc-qa-chat-session:"+s,f=Ot(sessionStorage,d);/^[A-Za-z0-9_-]{8,64}$/.test(f||"")||(f=(crypto.randomUUID?.()||`w-${Date.now()}-${Math.random().toString(36).slice(2)}`).slice(0,64),Ht(sessionStorage,d,f)),et.set(s,n={session:f,kept:!1,shown:0,draft:""})}return n}function Kt({runId:s,where:n,announce:d,perform:f=()=>null,stepsChanged:C=()=>{},isActive:N=()=>!0,onPaint:S,onInput:E=()=>{},onEscape:a=()=>{},submits:V=O=>O.key==="Enter"&&!O.shiftKey&&!O.isComposing,inline:$=!1,scroller:F=null,placeholder:P,hello:J=""}){let O=new AbortController,{signal:W}=O,B=_t(s),{session:X}=B;$&&(B.kept=!0),B.shown+=1;let z=ht(s),M=Pt(),t={data:$&&B.data||null,sending:null,stopping:!1,error:null,cardErrors:{},menu:!1},r=0,u=0,p=null,h=!1,l=null,L=null,v=document.createElement("div");v.className="qa-chat-msgs",v.setAttribute("role","log"),v.setAttribute("aria-live","polite"),v.setAttribute("aria-label","Conversation"),$||(v.tabIndex=0);let k=document.createElement("form");k.className="qa-chat-composer",k.innerHTML=`<textarea rows="${$?1:2}" maxlength="${xt}" aria-label="Message Greg"></textarea>
    <div class="qa-chat-row">
      <button type="button" class="qa-chat-model" data-chat="menu" aria-haspopup="true" aria-expanded="false"></button>
      ${$?'<button type="button" class="qa-chat-clear" data-chat="clear">Clear chat</button>':""}
      <button type="submit" class="qa-chat-send"></button>
    </div>
    <div class="qa-chat-menu" hidden></div>
    <p class="qa-error qa-chat-error" role="alert" hidden></p>`;let I=k.querySelector("textarea"),R=k.querySelector(".qa-chat-model"),D=k.querySelector(".qa-chat-clear"),m=k.querySelector(".qa-chat-send"),j=k.querySelector(".qa-chat-menu"),U=k.querySelector(".qa-chat-error"),c=F||v;$&&(I.value=B.draft);let A=()=>t.sending?{status:"Thinking",draft:""}:t.data?.working||null,w=()=>!!(t.sending||t.data?.messages.length);async function K(e){let o=await e.json();if(!Array.isArray(o?.messages))throw new Error("no chat in the answer");return o}async function H(){if(h)return;let e=++r;try{let o=await fetch(`/api${z}?session=${encodeURIComponent(X)}${B.kept?"&kept=1":""}`,{cache:"no-store"});if(!o.ok)throw new Error("HTTP "+o.status);let i=await K(o);if(e<u||h)return;u=e,it(i)}catch{if(e<u)return;G()}}function G(){clearTimeout(p),!h&&(t.data?.working||t.data?.running)&&(p=setTimeout(H,Lt))}function vt(e,o){if(!($||!N()))for(let i of e.actions||[]){if(!nt.includes(i.kind))continue;let b=f(i);b&&(t.cardErrors[`${o}/${i.id}`]=b)}}function it(e){let o=t.data;if(t.data=B.data=e,o?.working&&!e.working){let i=e.messages.length-1,b=e.messages[i];d(b?.error?"Greg could not answer.":b?.stopped?"Greg stopped.":"Greg answered."),b?.actions?.length&&(vt(b,i),b.actions.some(q=>mt.includes(q.kind)&&q.state==="done")&&C())}if(o?.running&&!e.running){let i=e.messages.some(b=>(b.actions||[]).some(q=>q.kind==="setup"&&q.state==="failed"));d(i?"A setup did not work.":"The setup finished.")}S(),G()}async function Y(e){t.error=null;try{let o=await fetch(z,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...e,session:X})});if(!o.ok){let b=await o.json().catch(()=>null);return t.error=b?.error||`That did not work (HTTP ${o.status}).`,!1}let i=await K(o);return t.sending=null,u=++r,it(i),!0}catch{return t.error="Orc did not answer. Is it still running?",null}}async function dt(){let e=I.value.trim();if(!e||A())return;let o=n(),i=t.data?.messages.length||0;t.sending=e,lt(""),S();let b=await Y({action:"send",text:e,step:o.step?.id||null,page:o.page||null,...o.screen&&{screen:o.screen},...B.kept&&{kept:!0}});b===null&&(await H(),b=(t.data?.messages||[]).slice(i).some(q=>q.role==="you"&&q.text===e),b&&(t.error=null)),t.sending=null,!b&&!I.value&&lt(e),S()}function ct(){$&&(B.draft=I.value),E(I)}function lt(e){I.value=e,ct()}async function $t(){t.stopping=!0,S(),await Y({action:"stop"}),t.stopping=!1,S()}async function yt(){D.disabled=!0;try{let e=await fetch(z,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"close",session:X})});if(!e.ok)throw new Error("HTTP "+e.status);t.error=null,t.cardErrors={},t.data=B.data={...t.data,messages:[],working:null,running:!1},u=++r,d("Chat cleared."),await H(),I.focus({preventScroll:!0})}catch{t.error="Orc could not clear the chat. Try again."}D.disabled=!1,S()}async function ut(e,o){await Y({action:"model",model:e,effort:o}),S()}async function qt(e){let o=Number(e.dataset.message),i=e.dataset.card||null,b=e.dataset.chat,q=t.data?.messages?.[o]?.actions?.find(T=>T.id===i);if(b==="again"&&q){let T=f(q);t.cardErrors[`${o}/${i}`]=T||void 0,S();return}e.disabled=!0;let x=await Y({action:b==="undo"?"undo":"do",message:o,act:b==="do-all"?null:i});x&&b==="undo"&&(C(),d("Undone.")),x||(l=null),S()}function tt(e,o=""){return`<div class="qa-chat-him${o}"><img src="${y(M)}" alt=""><div class="qa-chat-said">${e}</div></div>`}function kt(e,o){let i=Ut(e,{waits:$}),b=e.kind==="tab"?e.tab:Dt[e.kind]||e.kind,q=nt.includes(e.kind)?!$:e.state==="done"||e.state==="undone",x=t.cardErrors[`${o}/${e.id}`]||e.error,T=e.secretSaved?`<span class="qa-act-note">Saved to Secrets as <code class="mono">${y(e.secretSaved)}</code>.</span>`:"",st=e.kind==="setup"?`<details class="qa-act-more"><summary>${e.output?"Command and output":"Command"}</summary><pre class="mono">${y(e.command)}</pre>${e.output?`<pre class="mono qa-act-output">${y(e.output)}</pre>`:""}</details>`:"",Rt=i.press?`<button type="button" data-chat="${i.act}" data-message="${o}" data-card="${y(e.id)}">${y(i.label)}</button>`:`<span class="qa-act-state">${y(i.label)}</span>`;return`<div class="qa-act${q?" is-done":""}${e.state==="running"?" is-running":""}" data-state="${y(e.state||"")}">
      <span class="qa-act-kind">${y(b)}</span>
      <span class="qa-act-what">${Z(e.what||"")}</span>
      ${Rt}
      ${x?`<span class="qa-act-note qa-error">${y(x)}</span>`:T}
      ${st}
    </div>`}function wt(e,o){if(!e.actions?.length)return"";let i=Vt(e.actions),b=i.length>1&&!e.actions.some(q=>q.state==="running")?`<div class="qa-acts-all"><button type="button" data-chat="do-all" data-message="${o}">${Jt(i.length)}</button></div>`:"";return`<div class="qa-acts">${e.actions.map(q=>kt(q,o)).join("")}</div>${b}`}function St(e,o){if(e.role==="you")return`<div class="qa-chat-me">${y(e.text)}</div>`;if(e.error)return tt(`<p class="qa-error">${y(e.error)}</p>`);let i=e.stopped?'<p class="qa-chat-stopped">You stopped Greg here.</p>':"";return tt((e.text?bt(e.text):"")+i+wt(e,o))}function Tt(){let e=[...t.data?.messages||[]];t.sending&&e.push({role:"you",text:t.sending});let o=A(),i=e.map(St).join("");if(!e.length&&!o&&!$&&(i=tt(`<p>${y(t.data?.unavailable||J)}</p>`," qa-chat-hello")),o?.draft&&(i+=tt(bt(o.draft))),o&&(i+=`<div class="qa-chat-working"><img src="${y(M)}" alt=""><span class="qa-chat-dots" aria-hidden="true"><i></i><i></i><i></i></span><span>${y(o.status||"Thinking")}</span></div>`),i===l)return;let b=!($&&l===null)&&c.scrollTop+c.clientHeight>=c.scrollHeight-24,q=[...v.querySelectorAll("details")].map(T=>T.open),x=v.contains(document.activeElement)?document.activeElement.closest("[data-card]")?.dataset:null;l=i,v.innerHTML=i,v.querySelectorAll("details").forEach((T,st)=>{T.open=!!q[st]}),x&&v.querySelector(`[data-message="${x.message}"][data-card="${CSS.escape(x.card)}"]`)?.focus({preventScroll:!0}),(b||t.sending)&&pt()}function pt(){c.scrollTop=c.scrollHeight}function Mt(){if(j.hidden=!t.menu,R.setAttribute("aria-expanded",String(t.menu)),!t.menu||!t.data)return;let{models:e=[],efforts:o=[],model:i,effort:b}=t.data,q=`<div class="qa-chat-menu-label" id="qa-chat-models-label">Model for this window</div>
      <div class="qa-chat-models" role="radiogroup" aria-labelledby="qa-chat-models-label">${e.map(T=>`<button type="button" role="radio" aria-checked="${T.id===i}" data-chat="model" data-model="${y(T.id)}">${y(T.label)}</button>`).join("")}</div>
      <div class="qa-chat-menu-label" id="qa-chat-effort-label">Effort</div>
      <div class="qa-chat-efforts" role="radiogroup" aria-labelledby="qa-chat-effort-label">${o.map(T=>`<button type="button" role="radio" aria-checked="${T===b}" data-chat="effort" data-effort="${y(T)}">${y(ft[T]||T)}</button>`).join("")}</div>`;if(q===L)return;let x=j.contains(document.activeElement)?document.activeElement.dataset:null;if(L=q,j.innerHTML=q,x){let T=x.chat==="model"?`[data-model="${CSS.escape(x.model)}"]`:`[data-effort="${CSS.escape(x.effort)}"]`;j.querySelector(T)?.focus()}}function It(){let e=!!A(),o=t.data?.unavailable;I.placeholder=$&&o||P,I.disabled=!!o,m.textContent=e?"Stop":"Send",m.dataset.chat=e?"stop":"send",m.disabled=!!(o||t.sending||t.stopping),R.hidden=$&&!w(),D&&(D.hidden=!w()||e);let i=(t.data?.models||[]).find(b=>b.id===t.data?.model);R.innerHTML=t.data?`${y(i?.label||t.data.model)} \xB7 ${y(ft[t.data.effort]||t.data.effort)} ${jt}`:"Loading\u2026",R.disabled=!t.data,U.hidden=!t.error,U.textContent=t.error||"",Tt(),Mt()}function Et(){t.menu=!1}function Bt(e){$||e.stopPropagation(),e.key==="Escape"?t.menu?(e.preventDefault(),t.menu=!1,S(),R.focus()):a(e):e.target===I&&V(e)&&(e.preventDefault(),dt())}function At(e){$&&e.stopPropagation();let o=e.target.closest("[data-chat]");if(!o)return;let i=o.dataset.chat;i==="menu"?(t.menu=!t.menu,S()):i==="model"?ut(o.dataset.model,t.data.effort):i==="effort"?ut(t.data.model,o.dataset.effort):i==="clear"?yt():["do","do-all","undo","again"].includes(i)&&qt(o)}for(let e of[v,k])e.addEventListener("keydown",Bt),e.addEventListener("click",At);k.addEventListener("submit",e=>{e.preventDefault(),$&&e.stopPropagation(),m.dataset.chat==="stop"?$t():dt()}),I.addEventListener("input",ct);let at=()=>{!h&&N()&&document.visibilityState==="visible"&&!A()&&H()};document.addEventListener("visibilitychange",at,{signal:W}),window.addEventListener("focus",at,{signal:W}),window.addEventListener("pageshow",e=>{e.persisted&&at()},{signal:W}),document.addEventListener("pointerdown",e=>{N()&&t.menu&&!j.contains(e.target)&&!R.contains(e.target)&&(t.menu=!1,S())},{signal:W});function Ct(){h||(h=!0,clearTimeout(p),O.abort(),B.shown-=1,!B.kept&&!B.shown&&gt(s))}return{face:M,messages:v,form:k,input:I,load:H,paint:It,scrollToEnd:pt,closeMenu:Et,dispose:Ct,working:()=>!!A(),talking:w,kept:()=>B.kept||!!t.data?.kept,knowsDiff:()=>t.data?.knowsDiff,loaded:()=>!!t.data}}var g=s=>String(s??"").replace(/[&<>"']/g,n=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[n]);function _(s){let n=Math.max(0,Math.round(Number(s||0)/1e3)),d=Math.floor(n/60),f=n%60;return`${d}:${String(f).padStart(2,"0")}`}function Q(s,n){let d=String(n||"").split("/").map(encodeURIComponent).join("/");return`/api/qa-director/runs/${encodeURIComponent(s)}/media/${d}`}function ot(s,n,d){return n?`<a class="qad-btn" href="${Q(s,n)}" download="${g(d)}">Download .mp4</a>`:""}async function rt(s,n={}){let d=await fetch(s,{cache:"no-store",headers:n.body?{"Content-Type":"application/json"}:void 0,...n,body:n.body?JSON.stringify(n.body):void 0}),f=await d.json().catch(()=>({}));if(!d.ok)throw new Error(f.error||`HTTP ${d.status}`);return f}function Qt(s,n){return n.email?s?.recordings?.find(d=>d.email===n.email)||{email:n.email,label:n.email}:s?.manifest}function Ft(s){let n=s.summary;return n?[`${n.passed||0} pass`,n.warned&&`${n.warned} warn`,n.blocked&&`${n.blocked} blocked`,n.failed&&`${n.failed} fail`].filter(Boolean).join(", "):["Loaded","Blocked","Failed"].map(d=>{let f=s.chapters?.filter(C=>C.verdict===d).length;return f&&`${f} ${d.toLowerCase()}`}).filter(Boolean).join(", ")}function Zt(s,{runId:n,selection:d={},guided:f,getQaData:C,onStepSelect:N,onStepVerdictsApplied:S,onChanged:E}={}){let a={runId:n,detail:null,loading:!0,error:"",notice:"",subtab:"actions",dualMode:!1,playbackRate:1,activeChapterId:null,pendingSeekMs:null,applyingVerdicts:!1,liveTick:0,destroyed:!1},V=null;function $(){if(clearTimeout(V),a.destroyed||!a.runId)return;let t=!!(a.detail?.recording||a.detail?.queued);V=setTimeout(()=>F({quiet:!0}),t?750:6e3)}async function F({quiet:t=!1}={}){if(!(a.destroyed||!a.runId)){t||(a.loading=!0,M());try{let r=await rt(`/api/qa-director/runs/${encodeURIComponent(a.runId)}`);if(a.destroyed)return;if(t&&!a.loading&&!a.error&&!a.notice&&!r.recording&&JSON.stringify(r)===JSON.stringify(a.detail))return $();a.detail=r,a.error="",a.loading=!1,a.liveTick=Date.now(),M(),E?.(r),$()}catch(r){if(a.destroyed)return;a.loading=!1,a.error=r.message,M(),$()}}}async function P(t,r={}){a.error="",a.notice="",M();try{let u=await rt(`/api/qa-director/runs/${encodeURIComponent(a.runId)}/${t}`,{method:"POST",body:r});u.brief?a.notice=`Saved failure brief to ${u.briefPath}.`:u.media&&(a.notice=`Attached ${u.media} to pr-body.md.`),await F({quiet:!0})}catch(u){a.error=u.message,M()}}async function J(t,r={}){try{await rt(`/api/qa-director/runs/${encodeURIComponent(a.runId)}/control`,{method:"POST",body:{action:t,payload:r}}),await F({quiet:!0})}catch(u){a.error=u.message,M()}}function O(t){let r=s.querySelector(".qad-video-main");r?(r.currentTime=Math.max(0,Number(t||0)/1e3),r.play().catch(()=>{}),a.pendingSeekMs=null):a.pendingSeekMs=t}function W(){if(f?.())return[];let t=C?.()?.steps||[],r=new Map(t.map(u=>[u.id,u]));return(a.detail?.manifest?.chapters||[]).filter(u=>{if(u.verdict!=="pass"&&u.verdict!=="fail")return!1;let p=r.get(u.stepId);return!!(p&&!p.result?.verdict&&p.hash)})}async function B(){let t=C?.()?.steps||[],r=new Map(t.map(h=>[h.id,h])),u=W();if(!u.length||a.applyingVerdicts)return;a.applyingVerdicts=!0,a.error="",M();let p=0;try{for(let h of u){if(f?.())break;let l=r.get(h.stepId);if(!l)continue;let L=await fetch(`/runs/${encodeURIComponent(a.runId)}/qa`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"verdict",step:l.id,verdict:h.verdict,hash:l.hash})});if(!L.ok){let v=await L.json().catch(()=>({}));throw new Error(v.error||`HTTP ${L.status}`)}p++}a.notice=`Applied ${p} Auto-QA verdict${p===1?"":"s"} to the QA checklist.`,await S?.()}catch(h){a.error=h.message}finally{a.applyingVerdicts=!1,M()}}function X(t){let r=t.manifest||{};if(a.subtab==="console"){let p=t.consoleErrors||[],h=t.networkErrors||[];return!p.length&&!h.length?'<div class="qad-notice">Zero console errors or failed HTTP responses recorded.</div>':`<div class="qad-panel-list">
        ${p.map(l=>`<div class="qad-event-row">
          <button type="button" class="qad-time-btn" data-seek="${l.offsetMs}">${_(l.offsetMs)}</button>
          <span class="qad-badge qad-badge-fail">${g(l.level)}</span>
          <span>${g(l.text)}</span>
        </div>`).join("")}
        ${h.map(l=>`<div class="qad-event-row">
          <button type="button" class="qad-time-btn" data-seek="${l.offsetMs}">${_(l.offsetMs)}</button>
          <span class="qad-badge qad-badge-fail">HTTP ${g(l.status||"ERR")}</span>
          <span>${g(l.method)} ${g(l.url)}</span>
        </div>`).join("")}
      </div>`}if(a.subtab==="before-after"){let p=r.beforeAfter;if(!p||p.state!=="ready"){let h=!!(r.video&&t.main?.url);return`<div class="qad-empty">
          <p>${r.video?t.main?.url?"Replay the recorded walkthrough trace against Main and render a synchronized side-by-side video diff.":"Start the Main app server in the QA rail first to generate a synchronized Before / After video diff.":"Record a walkthrough first to generate a Before / After diff."}</p>
          <button type="button" class="qad-btn" data-act="before-after" ${h?"":"disabled"}>Record Before / After diff</button>
        </div>`}return`<div class="qad-stage">
        <div class="qad-actions">
          <button type="button" class="qad-chip-btn ${a.dualMode?"":"is-active"}" data-act="ba-mode" data-dual="0">Composite side-by-side MP4</button>
          <button type="button" class="qad-chip-btn ${a.dualMode?"is-active":""}" data-act="ba-mode" data-dual="1">Dual lockstep players</button>
          ${ot(a.runId,p.video,"before-after.mp4")}
        </div>
        ${a.dualMode?`<div class="qad-dual-grid">
          <div class="qad-dual-pane">
            <h3>Before (main)</h3>
            <video class="qad-video qad-dual-before" controls playsinline preload="metadata" src="${Q(a.runId,p.beforeVideo)}"></video>
          </div>
          <div class="qad-dual-pane">
            <h3>After (branch)</h3>
            <video class="qad-video qad-dual-after" controls playsinline preload="metadata" src="${Q(a.runId,p.afterVideo)}"></video>
          </div>
        </div>`:`<div class="qad-video-wrap">
          <video class="qad-video" controls playsinline preload="metadata" src="${Q(a.runId,p.video)}"></video>
        </div>`}
      </div>`}if(a.subtab==="break-it"){let p=r.breakIt;if(!p||p.state!=="ready")return`<div class="qad-empty">
          <p>Run the exploratory Break-It pass (phone reflow, keyboard traversal, double-click, and reload checks) against this worktree.</p>
          <button type="button" class="qad-btn" data-act="break-it">Run Break-It pass</button>
        </div>`;let h=p.findings||[];return h.length?`<div class="qad-panel-list">
        ${h.map(l=>`<div class="qad-finding">
          <div class="qad-finding-head">
            <div>
              <strong>${g(l.title)}</strong>
              <div class="qad-finding-sub">${g(l.probe)} \xB7 ${g(l.route)} \xB7 ${_(l.startMs)}</div>
            </div>
            <div class="qad-actions">
              <span class="qad-badge qad-badge-fail">${g(l.severity)}</span>
              ${l.spec?`<button type="button" class="qad-btn" data-copy-spec="${g(l.spec)}">Copy Playwright spec</button>`:""}
              ${ot(a.runId,l.clip,`break-it-${l.id}.mp4`)}
              ${t.isReview?"":`<button type="button" class="qad-btn" data-send-failure="${g(l.id)}">Send to Build</button>`}
            </div>
          </div>
          <div class="qad-finding-detail">${g(l.detail)}</div>
          ${l.clip?`<video class="qad-video" controls playsinline preload="metadata" src="${Q(a.runId,l.clip)}"></video>`:""}
        </div>`).join("")}
      </div>`:`<div class="qad-notice">All Break-It probes passed cleanly (${_(p.durationMs)}): no phone overflow, runtime errors, double-click crashes, or reload failures found.</div>`}let u=t.actions||[];return u.length?`<div class="qad-panel-list">
      ${u.map(p=>`<div class="qad-event-row">
        <button type="button" class="qad-time-btn" data-seek="${p.offsetMs}">${_(p.offsetMs)}</button>
        <span class="qad-badge">${g(p.kind)}</span>
        <span>${g(p.detail)}</span>
      </div>`).join("")}
    </div>`:'<div class="qad-notice">No browser actions recorded yet.</div>'}let z=()=>d.email?P("record-accounts",{email:d.email}):P("record");function M(){if(a.destroyed)return;if(a.loading&&!a.detail){s.innerHTML='<div class="qad-notice">Loading Walkthrough\u2026</div>';return}let t=a.detail;if(!t){s.innerHTML=`<div class="qad-notice qad-notice-error">${g(a.error||"Could not load the walkthrough.")}</div>`;return}let r=Qt(t,d)||{},u=!!d.email,p=[...t.recordings||[]];u&&!p.includes(r)&&p.push(r);let h=p.filter(c=>c.error&&c.email!==d.email),l=(u||r.state==="ready")&&!!r.video,L=t.live,v=!!(t.recording||t.queued),k=!!L?.paused,I=r.chapters||[],R=u?t.canUseAccounts&&t.pageCount:!!(t.app?.url||(t.steps||[]).some(c=>c.url)),D=l&&!!t.hasPrBody,m=(r.breakIt?.findings||[]).length,j=W();s.innerHTML=`<div class="qad-stage">
      <div class="qad-bar">
        <div class="qad-bar-meta">
          <strong>Auto-QA Walkthrough</strong>
          ${p.length?`<select class="qad-btn" aria-label="Walkthrough account">
            <option value="">Signed out</option>
            ${p.map(c=>`<option value="${g(c.email)}" ${d.email===c.email?"selected":""}>${g(c.label===c.email?c.email:c.label+" \xB7 "+c.email)}${c.error?" \xB7 Retry":""}</option>`).join("")}
          </select>`:""}
          ${l?` \xB7 ${_(r.durationMs)} \xB7 ${Ft(r)}`:""}
        </div>
        <div class="qad-actions">
          <button type="button" class="qad-btn qad-btn-primary" data-act="record" ${v||!R?"disabled":""}>
            ${v?t.queued?"Queued\u2026":"Recording\u2026":u&&r.error?"Retry":l?"Re-film":"Run Auto-QA"}
          </button>
          ${u?"":`${j.length?`<button type="button" class="qad-btn" data-act="accept-verdicts" ${a.applyingVerdicts?"disabled":""}>Accept ${j.length} verdict${j.length===1?"":"s"}</button>`:""}
          <button type="button" class="qad-btn" data-act="before-after" ${v||!l||!t.main?.url?"disabled":""}>Before / After</button>
          <button type="button" class="qad-btn" data-act="break-it" ${v||!R?"disabled":""}>Break it</button>
          <button type="button" class="qad-btn" data-act="attach-pr" ${D?"":"disabled"}>Attach to PR</button>`}
        </div>
      </div>

      ${a.error?`<div class="qad-notice qad-notice-error" role="status">${g(a.error)}</div>`:""}
      ${a.notice?`<div class="qad-notice" role="status">${g(a.notice)}</div>`:""}
      ${r.error&&!a.error?`<div class="qad-notice qad-notice-error">${g(r.error)}${u&&l?" Showing the previous video.":""}</div>`:""}

      ${!v&&h.length?`<div class="qad-notice" role="status">
        Recording failed for ${h.map(c=>g(c.label)).join(", ")}. Choose the account above to retry.
      </div>`:""}
      ${t.accountJob?`<div role="status" class="qad-notice">Recording ${g(t.accountJob.label)} \xB7 ${t.accountJob.number} of ${t.accountJob.total}</div>`:""}
      ${v&&!t.accountJob&&!u?`<section class="qad-live-box" aria-label="Live QA browser stream">
        <div class="qad-live-head">
          <span class="qad-live-status">
            <span class="qad-dot ${k?"is-paused":""}"></span>
            ${k?"Paused for manual takeover":t.queued?"Waiting in queue\u2026":`Recording \xB7 ${g(L?.currentStepTitle||L?.mode||"Starting\u2026")}`}
            ${L?.elapsedMs?` \xB7 ${_(L.elapsedMs)}`:""}
          </span>
          <div class="qad-actions">
            ${t.recording?k?'<button type="button" class="qad-btn qad-btn-primary" data-ctrl="resume">Resume Auto-QA</button>':'<button type="button" class="qad-btn" data-ctrl="pause">Pause & take over</button>':""}
            ${t.recording?'<button type="button" class="qad-btn qad-btn-danger" data-ctrl="stop">Stop</button>':""}
          </div>
        </div>
        <img class="qad-live-frame ${k?"is-paused":""}" alt="Live QA browser view" src="${Q(a.runId,"live-frame.jpg")}?t=${a.liveTick}" />
        ${k?`<div class="qad-takeover-bar">
          <input class="qad-input" type="text" data-takeover-text placeholder="Type into focused element and press Enter\u2026" />
          <button type="button" class="qad-btn" data-ctrl-type="1">Send text</button>
          <button type="button" class="qad-btn" data-ctrl-press="Enter">Enter</button>
          <button type="button" class="qad-btn" data-ctrl-press="Tab">Tab</button>
          <button type="button" class="qad-btn" data-ctrl-press="Escape">Esc</button>
        </div>`:""}
      </section>`:""}

      ${l?`<section class="qad-video-wrap" aria-label="Recorded walkthrough">
        <video class="qad-video qad-video-main" controls playsinline preload="metadata" src="${Q(a.runId,r.video)}"></video>
        <div class="qad-video-bar">
          <span>Speed:
            ${[.5,1,1.5,2].map(c=>`<button type="button" class="qad-chip-btn ${a.playbackRate===c?"is-active":""}" data-rate="${c}">${c}\xD7</button>`).join(" ")}
          </span>
          <span>
            ${ot(a.runId,r.video,"qa-walkthrough.mp4")}
          </span>
        </div>
        ${I.length?`<div class="qad-scrub-strip" aria-label="Walkthrough chapters">
          ${I.map((c,A)=>{let w=["pass","Loaded"].includes(c.verdict)?"qad-badge-pass":["fail","Failed"].includes(c.verdict)?"qad-badge-fail":"qad-badge-warn";return`<button type="button" class="qad-scrub-pill ${a.activeChapterId===c.stepId?"is-active":""}" data-chapter="${g(c.stepId)}" data-start="${c.startMs}" title="${g(c.reason)}">
              <span>${A+1}. ${g(c.title)}</span>
              <span class="qad-badge ${w}">${_(c.startMs)} \xB7 ${g(c.verdict)}</span>
            </button>`}).join("")}
        </div>`:""}
      </section>`:!u&&!v?`<div class="qad-empty">
        <p>${R?"No walkthrough video recorded yet. Click Run Auto-QA to drive the steps on the left and film a chaptered video.":"Start the app server in the QA rail first, then click Run Auto-QA."}</p>
      </div>`:""}

      ${u?"":`<nav class="qad-subtabs" role="tablist" aria-label="Walkthrough inspector">
        <button type="button" class="qad-subtab ${a.subtab==="actions"?"is-active":""}" data-subtab="actions">Actions (${(t.actions||[]).length})</button>
        <button type="button" class="qad-subtab ${a.subtab==="console"?"is-active":""}" data-subtab="console">Console & Network (${(t.consoleErrors||[]).length+(t.networkErrors||[]).length})</button>
        <button type="button" class="qad-subtab ${a.subtab==="before-after"?"is-active":""}" data-subtab="before-after">Before / After</button>
        <button type="button" class="qad-subtab ${a.subtab==="break-it"?"is-active":""}" data-subtab="break-it">Break-It (${m})</button>
      </nav>

      <div class="qad-subpanel">${X(t)}</div>`}
    </div>`,s.querySelector("select")?.addEventListener("change",c=>{d.email=c.target.value,a.activeChapterId=a.pendingSeekMs=null,a.notice=a.error="",M(),E?.(t),s.querySelector("select")?.focus()});let U=s.querySelector(".qad-video-main");if(U&&(U.playbackRate=a.playbackRate,a.pendingSeekMs!=null&&O(a.pendingSeekMs),U.ontimeupdate=()=>{let c=U.currentTime*1e3,A=I.find(w=>c>=w.startMs&&c<=w.endMs)||null;A&&A.stepId!==a.activeChapterId&&(a.activeChapterId=A.stepId,s.querySelectorAll(".qad-scrub-pill").forEach(w=>{w.classList.toggle("is-active",w.dataset.chapter===A.stepId)}))}),a.dualMode){let c=s.querySelector(".qad-dual-before"),A=s.querySelector(".qad-dual-after");if(c&&A){let w=!1,K=(H,G)=>{H.onplay=()=>{w||(w=!0,G.play().catch(()=>{}),w=!1)},H.onpause=()=>{w||(w=!0,G.pause(),w=!1)},H.onseeked=()=>{!w&&Math.abs(G.currentTime-H.currentTime)>.15&&(w=!0,G.currentTime=H.currentTime,w=!1)}};K(c,A),K(A,c)}}}return s.addEventListener("click",async t=>{let r=t.target.closest("[data-send-failure]");if(r)return t.stopPropagation(),P("send-failure",{targetId:r.dataset.sendFailure});let u=t.target.closest("[data-copy-spec]");if(u){try{let m=await fetch(Q(a.runId,u.dataset.copySpec)).then(j=>j.text());await navigator.clipboard.writeText(m),a.notice=`Copied ${u.dataset.copySpec} to clipboard.`,M()}catch{a.error="Could not copy spec.",M()}return}let p=t.target.closest("[data-act]");if(p){let m=p.dataset.act;if(m==="record")return z();if(m==="accept-verdicts")return B();if(m==="before-after")return a.subtab="before-after",P("before-after",{});if(m==="break-it")return a.subtab="break-it",P("break-it",{});if(m==="attach-pr")return P("attach-pr",{});m==="ba-mode"&&(a.dualMode=p.dataset.dual==="1",M());return}let h=t.target.closest("[data-ctrl]");if(h)return J(h.dataset.ctrl);let l=t.target.closest("[data-ctrl-press]");if(l)return J("press",{key:l.dataset.ctrlPress});if(t.target.closest("[data-ctrl-type]")){let m=s.querySelector("[data-takeover-text]");m?.value&&(await J("type",{text:m.value}),m.value="");return}let v=t.target.closest(".qad-live-frame.is-paused");if(v){let m=v.getBoundingClientRect();if(m.width>0&&m.height>0){let j=Math.max(0,Math.min(1,(t.clientX-m.left)/m.width)),U=Math.max(0,Math.min(1,(t.clientY-m.top)/m.height));await J("click",{xNorm:j,yNorm:U})}return}let k=t.target.closest("[data-chapter]");if(k){let m=k.dataset.chapter;O(Number(k.dataset.start||0)),d.email||N?.(m);return}let I=t.target.closest("[data-seek]");if(I){O(Number(I.dataset.seek||0));return}let R=t.target.closest("[data-rate]");if(R){a.playbackRate=Number(R.dataset.rate||1),s.querySelector(".qad-video-main").playbackRate=a.playbackRate,s.querySelectorAll("[data-rate]").forEach(m=>m.classList.toggle("is-active",m===R));return}let D=t.target.closest("[data-subtab]");D&&(a.subtab=D.dataset.subtab,M())}),s.addEventListener("keydown",t=>{if(t.key==="Enter"&&t.target.matches("[data-takeover-text]")){t.preventDefault();let r=t.target.value;r&&(J("type",{text:r}).then(()=>J("press",{key:"Enter"})),t.target.value="")}}),n?F():M(),{reload:()=>F({quiet:!0}),seekTo(t){a.activeChapterId=null,O(t)},openSubtab(t){a.subtab=t,M()},triggerRecord:z,triggerBreakIt:()=>(a.subtab="break-it",P("break-it",{})),dispose(){a.destroyed=!0,clearTimeout(V)}}}export{Ot as a,Ht as b,Kt as c,g as d,_ as e,Q as f,rt as g,Qt as h,Zt as i};
