var c=i=>String(i??"").replace(/[&<>"']/g,o=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[o]);function $(i){let o=Math.max(0,Math.round(Number(i||0)/1e3)),l=Math.floor(o/60),v=o%60;return`${l}:${String(v).padStart(2,"0")}`}function q(i,o){let l=String(o||"").split("/").map(encodeURIComponent).join("/");return`/api/qa-director/runs/${encodeURIComponent(i)}/media/${l}`}function N(i,o,l){return o?`<a class="qad-btn" href="${q(i,o)}" download="${c(l)}">Download .mp4</a>`:""}async function V(i,o={}){let l=await fetch(i,{cache:"no-store",headers:o.body?{"Content-Type":"application/json"}:void 0,...o,body:o.body?JSON.stringify(o.body):void 0}),v=await l.json().catch(()=>({}));if(!l.ok)throw new Error(v.error||`HTTP ${l.status}`);return v}function z(i,o){return o.email?i?.recordings?.find(l=>l.email===o.email)||{email:o.email,label:o.email}:i?.manifest}function X(i){let o=i.summary;return o?[`${o.passed||0} pass`,o.warned&&`${o.warned} warn`,o.blocked&&`${o.blocked} blocked`,o.failed&&`${o.failed} fail`].filter(Boolean).join(", "):["Loaded","Blocked","Failed"].map(l=>{let v=i.chapters?.filter(I=>I.verdict===l).length;return v&&`${v} ${l.toLowerCase()}`}).filter(Boolean).join(", ")}function Y(i,{runId:o,selection:l={},guided:v,getQaData:I,onStepSelect:O,onStepVerdictsApplied:W,onChanged:Q}={}){let t={runId:o,detail:null,loading:!0,error:"",notice:"",subtab:"actions",dualMode:!1,playbackRate:1,activeChapterId:null,pendingSeekMs:null,applyingVerdicts:!1,liveTick:0,destroyed:!1},j=null;function P(){if(clearTimeout(j),t.destroyed||!t.runId)return;let e=!!(t.detail?.recording||t.detail?.queued);j=setTimeout(()=>T({quiet:!0}),e?750:6e3)}async function T({quiet:e=!1}={}){if(!(t.destroyed||!t.runId)){e||(t.loading=!0,f());try{let a=await V(`/api/qa-director/runs/${encodeURIComponent(t.runId)}`);if(t.destroyed)return;if(e&&!t.loading&&!t.error&&!t.notice&&!a.recording&&JSON.stringify(a)===JSON.stringify(t.detail))return P();t.detail=a,t.error="",t.loading=!1,t.liveTick=Date.now(),f(),Q?.(a),P()}catch(a){if(t.destroyed)return;t.loading=!1,t.error=a.message,f(),P()}}}async function k(e,a={}){t.error="",t.notice="",f();try{let d=await V(`/api/qa-director/runs/${encodeURIComponent(t.runId)}/${e}`,{method:"POST",body:a});d.brief?t.notice=`Saved failure brief to ${d.briefPath}.`:d.media&&(t.notice=`Attached ${d.media} to pr-body.md.`),await T({quiet:!0})}catch(d){t.error=d.message,f()}}async function M(e,a={}){try{await V(`/api/qa-director/runs/${encodeURIComponent(t.runId)}/control`,{method:"POST",body:{action:e,payload:a}}),await T({quiet:!0})}catch(d){t.error=d.message,f()}}function C(e){let a=i.querySelector(".qad-video-main");a?(a.currentTime=Math.max(0,Number(e||0)/1e3),a.play().catch(()=>{}),t.pendingSeekMs=null):t.pendingSeekMs=e}function J(){if(v?.())return[];let e=I?.()?.steps||[],a=new Map(e.map(d=>[d.id,d]));return(t.detail?.manifest?.chapters||[]).filter(d=>{if(d.verdict!=="pass"&&d.verdict!=="fail")return!1;let n=a.get(d.stepId);return!!(n&&!n.result?.verdict&&n.hash)})}async function D(){let e=I?.()?.steps||[],a=new Map(e.map(p=>[p.id,p])),d=J();if(!d.length||t.applyingVerdicts)return;t.applyingVerdicts=!0,t.error="",f();let n=0;try{for(let p of d){if(v?.())break;let s=a.get(p.stepId);if(!s)continue;let m=await fetch(`/runs/${encodeURIComponent(t.runId)}/qa`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"verdict",step:s.id,verdict:p.verdict,hash:s.hash})});if(!m.ok){let g=await m.json().catch(()=>({}));throw new Error(g.error||`HTTP ${m.status}`)}n++}t.notice=`Applied ${n} Auto-QA verdict${n===1?"":"s"} to the QA checklist.`,await W?.()}catch(p){t.error=p.message}finally{t.applyingVerdicts=!1,f()}}function F(e){let a=e.manifest||{};if(t.subtab==="console"){let n=e.consoleErrors||[],p=e.networkErrors||[];return!n.length&&!p.length?'<div class="qad-notice">Zero console errors or failed HTTP responses recorded.</div>':`<div class="qad-panel-list">
        ${n.map(s=>`<div class="qad-event-row">
          <button type="button" class="qad-time-btn" data-seek="${s.offsetMs}">${$(s.offsetMs)}</button>
          <span class="qad-badge qad-badge-fail">${c(s.level)}</span>
          <span>${c(s.text)}</span>
        </div>`).join("")}
        ${p.map(s=>`<div class="qad-event-row">
          <button type="button" class="qad-time-btn" data-seek="${s.offsetMs}">${$(s.offsetMs)}</button>
          <span class="qad-badge qad-badge-fail">HTTP ${c(s.status||"ERR")}</span>
          <span>${c(s.method)} ${c(s.url)}</span>
        </div>`).join("")}
      </div>`}if(t.subtab==="before-after"){let n=a.beforeAfter;if(!n||n.state!=="ready"){let p=!!(a.video&&e.main?.url);return`<div class="qad-empty">
          <p>${a.video?e.main?.url?"Replay the recorded walkthrough trace against Main and render a synchronized side-by-side video diff.":"Start the Main app server in the QA rail first to generate a synchronized Before / After video diff.":"Record a walkthrough first to generate a Before / After diff."}</p>
          <button type="button" class="qad-btn" data-act="before-after" ${p?"":"disabled"}>Record Before / After diff</button>
        </div>`}return`<div class="qad-stage">
        <div class="qad-actions">
          <button type="button" class="qad-chip-btn ${t.dualMode?"":"is-active"}" data-act="ba-mode" data-dual="0">Composite side-by-side MP4</button>
          <button type="button" class="qad-chip-btn ${t.dualMode?"is-active":""}" data-act="ba-mode" data-dual="1">Dual lockstep players</button>
          ${N(t.runId,n.video,"before-after.mp4")}
        </div>
        ${t.dualMode?`<div class="qad-dual-grid">
          <div class="qad-dual-pane">
            <h3>Before (main)</h3>
            <video class="qad-video qad-dual-before" controls playsinline preload="metadata" src="${q(t.runId,n.beforeVideo)}"></video>
          </div>
          <div class="qad-dual-pane">
            <h3>After (branch)</h3>
            <video class="qad-video qad-dual-after" controls playsinline preload="metadata" src="${q(t.runId,n.afterVideo)}"></video>
          </div>
        </div>`:`<div class="qad-video-wrap">
          <video class="qad-video" controls playsinline preload="metadata" src="${q(t.runId,n.video)}"></video>
        </div>`}
      </div>`}if(t.subtab==="break-it"){let n=a.breakIt;if(!n||n.state!=="ready")return`<div class="qad-empty">
          <p>Run the exploratory Break-It pass (phone reflow, keyboard traversal, double-click, and reload checks) against this worktree.</p>
          <button type="button" class="qad-btn" data-act="break-it">Run Break-It pass</button>
        </div>`;let p=n.findings||[];return p.length?`<div class="qad-panel-list">
        ${p.map(s=>`<div class="qad-finding">
          <div class="qad-finding-head">
            <div>
              <strong>${c(s.title)}</strong>
              <div class="qad-finding-sub">${c(s.probe)} \xB7 ${c(s.route)} \xB7 ${$(s.startMs)}</div>
            </div>
            <div class="qad-actions">
              <span class="qad-badge qad-badge-fail">${c(s.severity)}</span>
              ${s.spec?`<button type="button" class="qad-btn" data-copy-spec="${c(s.spec)}">Copy Playwright spec</button>`:""}
              ${N(t.runId,s.clip,`break-it-${s.id}.mp4`)}
              ${e.isReview?"":`<button type="button" class="qad-btn" data-send-failure="${c(s.id)}">Send to Build</button>`}
            </div>
          </div>
          <div class="qad-finding-detail">${c(s.detail)}</div>
          ${s.clip?`<video class="qad-video" controls playsinline preload="metadata" src="${q(t.runId,s.clip)}"></video>`:""}
        </div>`).join("")}
      </div>`:`<div class="qad-notice">All Break-It probes passed cleanly (${$(n.durationMs)}): no phone overflow, runtime errors, double-click crashes, or reload failures found.</div>`}let d=e.actions||[];return d.length?`<div class="qad-panel-list">
      ${d.map(n=>`<div class="qad-event-row">
        <button type="button" class="qad-time-btn" data-seek="${n.offsetMs}">${$(n.offsetMs)}</button>
        <span class="qad-badge">${c(n.kind)}</span>
        <span>${c(n.detail)}</span>
      </div>`).join("")}
    </div>`:'<div class="qad-notice">No browser actions recorded yet.</div>'}let H=()=>l.email?k("record-accounts",{email:l.email}):k("record");function f(){if(t.destroyed)return;if(t.loading&&!t.detail){i.innerHTML='<div class="qad-notice">Loading Walkthrough\u2026</div>';return}let e=t.detail;if(!e){i.innerHTML=`<div class="qad-notice qad-notice-error">${c(t.error||"Could not load the walkthrough.")}</div>`;return}let a=z(e,l)||{},d=!!l.email,n=[...e.recordings||[]];d&&!n.includes(a)&&n.push(a);let p=n.filter(r=>r.error&&r.email!==l.email),s=(d||a.state==="ready")&&!!a.video,m=e.live,g=!!(e.recording||e.queued),y=!!m?.paused,R=a.chapters||[],w=d?e.canUseAccounts&&e.pageCount:!!(e.app?.url||(e.steps||[]).some(r=>r.url)),x=s&&!!e.hasPrBody,u=(a.breakIt?.findings||[]).length,S=J();i.innerHTML=`<div class="qad-stage">
      <div class="qad-bar">
        <div class="qad-bar-meta">
          <strong>Auto-QA Walkthrough</strong>
          ${n.length?`<select class="qad-btn" aria-label="Walkthrough account">
            <option value="">Signed out</option>
            ${n.map(r=>`<option value="${c(r.email)}" ${l.email===r.email?"selected":""}>${c(r.label===r.email?r.email:r.label+" \xB7 "+r.email)}${r.error?" \xB7 Retry":""}</option>`).join("")}
          </select>`:""}
          ${s?` \xB7 ${$(a.durationMs)} \xB7 ${X(a)}`:""}
        </div>
        <div class="qad-actions">
          <button type="button" class="qad-btn qad-btn-primary" data-act="record" ${g||!w?"disabled":""}>
            ${g?e.queued?"Queued\u2026":"Recording\u2026":d&&a.error?"Retry":s?"Re-film":"Run Auto-QA"}
          </button>
          ${d?"":`${S.length?`<button type="button" class="qad-btn" data-act="accept-verdicts" ${t.applyingVerdicts?"disabled":""}>Accept ${S.length} verdict${S.length===1?"":"s"}</button>`:""}
          <button type="button" class="qad-btn" data-act="before-after" ${g||!s||!e.main?.url?"disabled":""}>Before / After</button>
          <button type="button" class="qad-btn" data-act="break-it" ${g||!w?"disabled":""}>Break it</button>
          <button type="button" class="qad-btn" data-act="attach-pr" ${x?"":"disabled"}>Attach to PR</button>`}
        </div>
      </div>

      ${t.error?`<div class="qad-notice qad-notice-error" role="status">${c(t.error)}</div>`:""}
      ${t.notice?`<div class="qad-notice" role="status">${c(t.notice)}</div>`:""}
      ${a.error&&!t.error?`<div class="qad-notice qad-notice-error">${c(a.error)}${d&&s?" Showing the previous video.":""}</div>`:""}

      ${!g&&p.length?`<div class="qad-notice" role="status">
        Recording failed for ${p.map(r=>c(r.label)).join(", ")}. Choose the account above to retry.
      </div>`:""}
      ${e.accountJob?`<div role="status" class="qad-notice">Recording ${c(e.accountJob.label)} \xB7 ${e.accountJob.number} of ${e.accountJob.total}</div>`:""}
      ${g&&!e.accountJob&&!d?`<section class="qad-live-box" aria-label="Live QA browser stream">
        <div class="qad-live-head">
          <span class="qad-live-status">
            <span class="qad-dot ${y?"is-paused":""}"></span>
            ${y?"Paused for manual takeover":e.queued?"Waiting in queue\u2026":`Recording \xB7 ${c(m?.currentStepTitle||m?.mode||"Starting\u2026")}`}
            ${m?.elapsedMs?` \xB7 ${$(m.elapsedMs)}`:""}
          </span>
          <div class="qad-actions">
            ${e.recording?y?'<button type="button" class="qad-btn qad-btn-primary" data-ctrl="resume">Resume Auto-QA</button>':'<button type="button" class="qad-btn" data-ctrl="pause">Pause & take over</button>':""}
            ${e.recording?'<button type="button" class="qad-btn qad-btn-danger" data-ctrl="stop">Stop</button>':""}
          </div>
        </div>
        <img class="qad-live-frame ${y?"is-paused":""}" alt="Live QA browser view" src="${q(t.runId,"live-frame.jpg")}?t=${t.liveTick}" />
        ${y?`<div class="qad-takeover-bar">
          <input class="qad-input" type="text" data-takeover-text placeholder="Type into focused element and press Enter\u2026" />
          <button type="button" class="qad-btn" data-ctrl-type="1">Send text</button>
          <button type="button" class="qad-btn" data-ctrl-press="Enter">Enter</button>
          <button type="button" class="qad-btn" data-ctrl-press="Tab">Tab</button>
          <button type="button" class="qad-btn" data-ctrl-press="Escape">Esc</button>
        </div>`:""}
      </section>`:""}

      ${s?`<section class="qad-video-wrap" aria-label="Recorded walkthrough">
        <video class="qad-video qad-video-main" controls playsinline preload="metadata" src="${q(t.runId,a.video)}"></video>
        <div class="qad-video-bar">
          <span>Speed:
            ${[.5,1,1.5,2].map(r=>`<button type="button" class="qad-chip-btn ${t.playbackRate===r?"is-active":""}" data-rate="${r}">${r}\xD7</button>`).join(" ")}
          </span>
          <span>
            ${N(t.runId,a.video,"qa-walkthrough.mp4")}
          </span>
        </div>
        ${R.length?`<div class="qad-scrub-strip" aria-label="Walkthrough chapters">
          ${R.map((r,h)=>{let b=["pass","Loaded"].includes(r.verdict)?"qad-badge-pass":["fail","Failed"].includes(r.verdict)?"qad-badge-fail":"qad-badge-warn";return`<button type="button" class="qad-scrub-pill ${t.activeChapterId===r.stepId?"is-active":""}" data-chapter="${c(r.stepId)}" data-start="${r.startMs}" title="${c(r.reason)}">
              <span>${h+1}. ${c(r.title)}</span>
              <span class="qad-badge ${b}">${$(r.startMs)} \xB7 ${c(r.verdict)}</span>
            </button>`}).join("")}
        </div>`:""}
      </section>`:!d&&!g?`<div class="qad-empty">
        <p>${w?"No walkthrough video recorded yet. Click Run Auto-QA to drive the steps on the left and film a chaptered video.":"Start the app server in the QA rail first, then click Run Auto-QA."}</p>
      </div>`:""}

      ${d?"":`<nav class="qad-subtabs" role="tablist" aria-label="Walkthrough inspector">
        <button type="button" class="qad-subtab ${t.subtab==="actions"?"is-active":""}" data-subtab="actions">Actions (${(e.actions||[]).length})</button>
        <button type="button" class="qad-subtab ${t.subtab==="console"?"is-active":""}" data-subtab="console">Console & Network (${(e.consoleErrors||[]).length+(e.networkErrors||[]).length})</button>
        <button type="button" class="qad-subtab ${t.subtab==="before-after"?"is-active":""}" data-subtab="before-after">Before / After</button>
        <button type="button" class="qad-subtab ${t.subtab==="break-it"?"is-active":""}" data-subtab="break-it">Break-It (${u})</button>
      </nav>

      <div class="qad-subpanel">${F(e)}</div>`}
    </div>`,i.querySelector("select")?.addEventListener("change",r=>{l.email=r.target.value,t.activeChapterId=t.pendingSeekMs=null,t.notice=t.error="",f(),Q?.(e),i.querySelector("select")?.focus()});let B=i.querySelector(".qad-video-main");if(B&&(B.playbackRate=t.playbackRate,t.pendingSeekMs!=null&&C(t.pendingSeekMs),B.ontimeupdate=()=>{let r=B.currentTime*1e3,h=R.find(b=>r>=b.startMs&&r<=b.endMs)||null;h&&h.stepId!==t.activeChapterId&&(t.activeChapterId=h.stepId,i.querySelectorAll(".qad-scrub-pill").forEach(b=>{b.classList.toggle("is-active",b.dataset.chapter===h.stepId)}))}),t.dualMode){let r=i.querySelector(".qad-dual-before"),h=i.querySelector(".qad-dual-after");if(r&&h){let b=!1,L=(A,E)=>{A.onplay=()=>{b||(b=!0,E.play().catch(()=>{}),b=!1)},A.onpause=()=>{b||(b=!0,E.pause(),b=!1)},A.onseeked=()=>{!b&&Math.abs(E.currentTime-A.currentTime)>.15&&(b=!0,E.currentTime=A.currentTime,b=!1)}};L(r,h),L(h,r)}}}return i.addEventListener("click",async e=>{let a=e.target.closest("[data-send-failure]");if(a)return e.stopPropagation(),k("send-failure",{targetId:a.dataset.sendFailure});let d=e.target.closest("[data-copy-spec]");if(d){try{let u=await fetch(q(t.runId,d.dataset.copySpec)).then(S=>S.text());await navigator.clipboard.writeText(u),t.notice=`Copied ${d.dataset.copySpec} to clipboard.`,f()}catch{t.error="Could not copy spec.",f()}return}let n=e.target.closest("[data-act]");if(n){let u=n.dataset.act;if(u==="record")return H();if(u==="accept-verdicts")return D();if(u==="before-after")return t.subtab="before-after",k("before-after",{});if(u==="break-it")return t.subtab="break-it",k("break-it",{});if(u==="attach-pr")return k("attach-pr",{});u==="ba-mode"&&(t.dualMode=n.dataset.dual==="1",f());return}let p=e.target.closest("[data-ctrl]");if(p)return M(p.dataset.ctrl);let s=e.target.closest("[data-ctrl-press]");if(s)return M("press",{key:s.dataset.ctrlPress});if(e.target.closest("[data-ctrl-type]")){let u=i.querySelector("[data-takeover-text]");u?.value&&(await M("type",{text:u.value}),u.value="");return}let g=e.target.closest(".qad-live-frame.is-paused");if(g){let u=g.getBoundingClientRect();if(u.width>0&&u.height>0){let S=Math.max(0,Math.min(1,(e.clientX-u.left)/u.width)),B=Math.max(0,Math.min(1,(e.clientY-u.top)/u.height));await M("click",{xNorm:S,yNorm:B})}return}let y=e.target.closest("[data-chapter]");if(y){let u=y.dataset.chapter;C(Number(y.dataset.start||0)),l.email||O?.(u);return}let R=e.target.closest("[data-seek]");if(R){C(Number(R.dataset.seek||0));return}let w=e.target.closest("[data-rate]");if(w){t.playbackRate=Number(w.dataset.rate||1),i.querySelector(".qad-video-main").playbackRate=t.playbackRate,i.querySelectorAll("[data-rate]").forEach(u=>u.classList.toggle("is-active",u===w));return}let x=e.target.closest("[data-subtab]");x&&(t.subtab=x.dataset.subtab,f())}),i.addEventListener("keydown",e=>{if(e.key==="Enter"&&e.target.matches("[data-takeover-text]")){e.preventDefault();let a=e.target.value;a&&(M("type",{text:a}).then(()=>M("press",{key:"Enter"})),e.target.value="")}}),o?T():f(),{reload:()=>T({quiet:!0}),seekTo(e){t.activeChapterId=null,C(e)},openSubtab(e){t.subtab=e,f()},triggerRecord:H,triggerBreakIt:()=>(t.subtab="break-it",k("break-it",{})),dispose(){t.destroyed=!0,clearTimeout(j)}}}var U=i=>String(i??"").replace(/[&<>"']/g,o=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[o]);function G(i){return String(i??"").split("`").map((o,l,v)=>{if(l%2===1&&l<v.length-1)return`<code class="mono">${U(o)}</code>`;let I=l%2===1?"`"+o:o;return U(I).replace(/\*\*(.+?)\*\*/g,"<b>$1</b>")}).join("")}export{c as a,$ as b,q as c,V as d,z as e,Y as f,U as g,G as h};
