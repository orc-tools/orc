var c=i=>String(i??"").replace(/[&<>"']/g,d=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[d]);function $(i){let d=Math.max(0,Math.round(Number(i||0)/1e3)),u=Math.floor(d/60),g=d%60;return`${u}:${String(g).padStart(2,"0")}`}function q(i,d){let u=String(d||"").split("/").map(encodeURIComponent).join("/");return`/api/qa-director/runs/${encodeURIComponent(i)}/media/${u}`}function N(i,d,u){return d?`<a class="qad-btn" href="${q(i,d)}" download="${c(u)}">Download .mp4</a>`:""}async function V(i,d={}){let u=await fetch(i,{cache:"no-store",headers:d.body?{"Content-Type":"application/json"}:void 0,...d,body:d.body?JSON.stringify(d.body):void 0}),g=await u.json().catch(()=>({}));if(!u.ok)throw new Error(g.error||`HTTP ${u.status}`);return g}function F(i,d){return d.email?i?.recordings?.find(u=>u.email===d.email)||{email:d.email,label:d.email}:i?.manifest}function z(i){let d=i.summary;return d?[`${d.passed||0} pass`,d.warned&&`${d.warned} warn`,d.blocked&&`${d.blocked} blocked`,d.failed&&`${d.failed} fail`].filter(Boolean).join(", "):["Loaded","Blocked","Failed"].map(u=>{let g=i.chapters?.filter(A=>A.verdict===u).length;return g&&`${g} ${u.toLowerCase()}`}).filter(Boolean).join(", ")}function X(i,{runId:d,selection:u={},guided:g,getQaData:A,onStepSelect:H,onStepVerdictsApplied:O,onChanged:Q}={}){let t={runId:d,detail:null,loading:!0,error:"",notice:"",subtab:"actions",dualMode:!1,playbackRate:1,activeChapterId:null,pendingSeekMs:null,applyingVerdicts:!1,liveTick:0,destroyed:!1},P=null;function j(){if(clearTimeout(P),t.destroyed||!t.runId)return;let e=!!(t.detail?.recording||t.detail?.queued);P=setTimeout(()=>B({quiet:!0}),e?750:6e3)}async function B({quiet:e=!1}={}){if(!(t.destroyed||!t.runId)){e||(t.loading=!0,f());try{let a=await V(`/api/qa-director/runs/${encodeURIComponent(t.runId)}`);if(t.destroyed)return;if(e&&!t.loading&&!t.error&&!t.notice&&!a.recording&&JSON.stringify(a)===JSON.stringify(t.detail))return j();t.detail=a,t.error="",t.loading=!1,t.liveTick=Date.now(),f(),Q?.(a),j()}catch(a){if(t.destroyed)return;t.loading=!1,t.error=a.message,f(),j()}}}async function k(e,a={}){t.error="",t.notice="",f();try{let n=await V(`/api/qa-director/runs/${encodeURIComponent(t.runId)}/${e}`,{method:"POST",body:a});n.brief?t.notice=`Saved failure brief to ${n.briefPath}.`:n.media&&(t.notice=`Attached ${n.media} to pr-body.md.`),await B({quiet:!0})}catch(n){t.error=n.message,f()}}async function I(e,a={}){try{await V(`/api/qa-director/runs/${encodeURIComponent(t.runId)}/control`,{method:"POST",body:{action:e,payload:a}}),await B({quiet:!0})}catch(n){t.error=n.message,f()}}function C(e){let a=i.querySelector(".qad-video-main");a?(a.currentTime=Math.max(0,Number(e||0)/1e3),a.play().catch(()=>{}),t.pendingSeekMs=null):t.pendingSeekMs=e}function J(){if(g?.())return[];let e=A?.()?.steps||[],a=new Map(e.map(n=>[n.id,n]));return(t.detail?.manifest?.chapters||[]).filter(n=>{if(n.verdict!=="pass"&&n.verdict!=="fail")return!1;let o=a.get(n.stepId);return!!(o&&!o.result?.verdict&&o.hash)})}async function W(){let e=A?.()?.steps||[],a=new Map(e.map(p=>[p.id,p])),n=J();if(!n.length||t.applyingVerdicts)return;t.applyingVerdicts=!0,t.error="",f();let o=0;try{for(let p of n){if(g?.())break;let s=a.get(p.stepId);if(!s)continue;let h=await fetch(`/runs/${encodeURIComponent(t.runId)}/qa`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"verdict",step:s.id,verdict:p.verdict,hash:s.hash})});if(!h.ok){let v=await h.json().catch(()=>({}));throw new Error(v.error||`HTTP ${h.status}`)}o++}t.notice=`Applied ${o} Auto-QA verdict${o===1?"":"s"} to the QA checklist.`,await O?.()}catch(p){t.error=p.message}finally{t.applyingVerdicts=!1,f()}}function D(e){let a=e.manifest||{};if(t.subtab==="console"){let o=e.consoleErrors||[],p=e.networkErrors||[];return!o.length&&!p.length?'<div class="qad-notice">Zero console errors or failed HTTP responses recorded.</div>':`<div class="qad-panel-list">
        ${o.map(s=>`<div class="qad-event-row">
          <button type="button" class="qad-time-btn" data-seek="${s.offsetMs}">${$(s.offsetMs)}</button>
          <span class="qad-badge qad-badge-fail">${c(s.level)}</span>
          <span>${c(s.text)}</span>
        </div>`).join("")}
        ${p.map(s=>`<div class="qad-event-row">
          <button type="button" class="qad-time-btn" data-seek="${s.offsetMs}">${$(s.offsetMs)}</button>
          <span class="qad-badge qad-badge-fail">HTTP ${c(s.status||"ERR")}</span>
          <span>${c(s.method)} ${c(s.url)}</span>
        </div>`).join("")}
      </div>`}if(t.subtab==="before-after"){let o=a.beforeAfter;if(!o||o.state!=="ready"){let p=!!(a.video&&e.main?.url);return`<div class="qad-empty">
          <p>${a.video?e.main?.url?"Replay the recorded walkthrough trace against Main and render a synchronized side-by-side video diff.":"Start the Main app server in the QA rail first to generate a synchronized Before / After video diff.":"Record a walkthrough first to generate a Before / After diff."}</p>
          <button type="button" class="qad-btn" data-act="before-after" ${p?"":"disabled"}>Record Before / After diff</button>
        </div>`}return`<div class="qad-stage">
        <div class="qad-actions">
          <button type="button" class="qad-chip-btn ${t.dualMode?"":"is-active"}" data-act="ba-mode" data-dual="0">Composite side-by-side MP4</button>
          <button type="button" class="qad-chip-btn ${t.dualMode?"is-active":""}" data-act="ba-mode" data-dual="1">Dual lockstep players</button>
          ${N(t.runId,o.video,"before-after.mp4")}
        </div>
        ${t.dualMode?`<div class="qad-dual-grid">
          <div class="qad-dual-pane">
            <h3>Before (main)</h3>
            <video class="qad-video qad-dual-before" controls playsinline preload="metadata" src="${q(t.runId,o.beforeVideo)}"></video>
          </div>
          <div class="qad-dual-pane">
            <h3>After (branch)</h3>
            <video class="qad-video qad-dual-after" controls playsinline preload="metadata" src="${q(t.runId,o.afterVideo)}"></video>
          </div>
        </div>`:`<div class="qad-video-wrap">
          <video class="qad-video" controls playsinline preload="metadata" src="${q(t.runId,o.video)}"></video>
        </div>`}
      </div>`}if(t.subtab==="break-it"){let o=a.breakIt;if(!o||o.state!=="ready")return`<div class="qad-empty">
          <p>Run the exploratory Break-It pass (phone reflow, keyboard traversal, double-click, and reload checks) against this worktree.</p>
          <button type="button" class="qad-btn" data-act="break-it">Run Break-It pass</button>
        </div>`;let p=o.findings||[];return p.length?`<div class="qad-panel-list">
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
      </div>`:`<div class="qad-notice">All Break-It probes passed cleanly (${$(o.durationMs)}): no phone overflow, runtime errors, double-click crashes, or reload failures found.</div>`}let n=e.actions||[];return n.length?`<div class="qad-panel-list">
      ${n.map(o=>`<div class="qad-event-row">
        <button type="button" class="qad-time-btn" data-seek="${o.offsetMs}">${$(o.offsetMs)}</button>
        <span class="qad-badge">${c(o.kind)}</span>
        <span>${c(o.detail)}</span>
      </div>`).join("")}
    </div>`:'<div class="qad-notice">No browser actions recorded yet.</div>'}let U=()=>u.email?k("record-accounts",{email:u.email}):k("record");function f(){if(t.destroyed)return;if(t.loading&&!t.detail){i.innerHTML='<div class="qad-notice">Loading Walkthrough\u2026</div>';return}let e=t.detail;if(!e){i.innerHTML=`<div class="qad-notice qad-notice-error">${c(t.error||"Could not load the walkthrough.")}</div>`;return}let a=F(e,u)||{},n=!!u.email,o=[...e.recordings||[]];n&&!o.includes(a)&&o.push(a);let p=o.filter(r=>r.error&&r.email!==u.email),s=(n||a.state==="ready")&&!!a.video,h=e.live,v=!!(e.recording||e.queued),y=!!h?.paused,M=a.chapters||[],w=n?e.canUseAccounts&&e.pageCount:!!(e.app?.url||(e.steps||[]).some(r=>r.url)),x=s&&!!e.hasPrBody,l=(a.breakIt?.findings||[]).length,S=J();i.innerHTML=`<div class="qad-stage">
      <div class="qad-bar">
        <div class="qad-bar-meta">
          <strong>Auto-QA Walkthrough</strong>
          ${o.length?`<select class="qad-btn" aria-label="Walkthrough account">
            <option value="">Signed out</option>
            ${o.map(r=>`<option value="${c(r.email)}" ${u.email===r.email?"selected":""}>${c(r.label===r.email?r.email:r.label+" \xB7 "+r.email)}${r.error?" \xB7 Retry":""}</option>`).join("")}
          </select>`:""}
          ${s?` \xB7 ${$(a.durationMs)} \xB7 ${z(a)}`:""}
        </div>
        <div class="qad-actions">
          <button type="button" class="qad-btn qad-btn-primary" data-act="record" ${v||!w?"disabled":""}>
            ${v?e.queued?"Queued\u2026":"Recording\u2026":n&&a.error?"Retry":s?"Re-film":"Run Auto-QA"}
          </button>
          ${n?"":`${S.length?`<button type="button" class="qad-btn" data-act="accept-verdicts" ${t.applyingVerdicts?"disabled":""}>Accept ${S.length} verdict${S.length===1?"":"s"}</button>`:""}
          <button type="button" class="qad-btn" data-act="before-after" ${v||!s||!e.main?.url?"disabled":""}>Before / After</button>
          <button type="button" class="qad-btn" data-act="break-it" ${v||!w?"disabled":""}>Break it</button>
          <button type="button" class="qad-btn" data-act="attach-pr" ${x?"":"disabled"}>Attach to PR</button>`}
        </div>
      </div>

      ${t.error?`<div class="qad-notice qad-notice-error" role="status">${c(t.error)}</div>`:""}
      ${t.notice?`<div class="qad-notice" role="status">${c(t.notice)}</div>`:""}
      ${a.error&&!t.error?`<div class="qad-notice qad-notice-error">${c(a.error)}${n&&s?" Showing the previous video.":""}</div>`:""}

      ${!v&&p.length?`<div class="qad-notice" role="status">
        Recording failed for ${p.map(r=>c(r.label)).join(", ")}. Choose the account above to retry.
      </div>`:""}
      ${e.accountJob?`<div role="status" class="qad-notice">Recording ${c(e.accountJob.label)} \xB7 ${e.accountJob.number} of ${e.accountJob.total}</div>`:""}
      ${v&&!e.accountJob&&!n?`<section class="qad-live-box" aria-label="Live QA browser stream">
        <div class="qad-live-head">
          <span class="qad-live-status">
            <span class="qad-dot ${y?"is-paused":""}"></span>
            ${y?"Paused for manual takeover":e.queued?"Waiting in queue\u2026":`Recording \xB7 ${c(h?.currentStepTitle||h?.mode||"Starting\u2026")}`}
            ${h?.elapsedMs?` \xB7 ${$(h.elapsedMs)}`:""}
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
        ${M.length?`<div class="qad-scrub-strip" aria-label="Walkthrough chapters">
          ${M.map((r,m)=>{let b=["pass","Loaded"].includes(r.verdict)?"qad-badge-pass":["fail","Failed"].includes(r.verdict)?"qad-badge-fail":"qad-badge-warn";return`<button type="button" class="qad-scrub-pill ${t.activeChapterId===r.stepId?"is-active":""}" data-chapter="${c(r.stepId)}" data-start="${r.startMs}" title="${c(r.reason)}">
              <span>${m+1}. ${c(r.title)}</span>
              <span class="qad-badge ${b}">${$(r.startMs)} \xB7 ${c(r.verdict)}</span>
            </button>`}).join("")}
        </div>`:""}
      </section>`:!n&&!v?`<div class="qad-empty">
        <p>${w?"No walkthrough video recorded yet. Click Run Auto-QA to drive the steps on the left and film a chaptered video.":"Start the app server in the QA rail first, then click Run Auto-QA."}</p>
      </div>`:""}

      ${n?"":`<nav class="qad-subtabs" role="tablist" aria-label="Walkthrough inspector">
        <button type="button" class="qad-subtab ${t.subtab==="actions"?"is-active":""}" data-subtab="actions">Actions (${(e.actions||[]).length})</button>
        <button type="button" class="qad-subtab ${t.subtab==="console"?"is-active":""}" data-subtab="console">Console & Network (${(e.consoleErrors||[]).length+(e.networkErrors||[]).length})</button>
        <button type="button" class="qad-subtab ${t.subtab==="before-after"?"is-active":""}" data-subtab="before-after">Before / After</button>
        <button type="button" class="qad-subtab ${t.subtab==="break-it"?"is-active":""}" data-subtab="break-it">Break-It (${l})</button>
      </nav>

      <div class="qad-subpanel">${D(e)}</div>`}
    </div>`,i.querySelector("select")?.addEventListener("change",r=>{u.email=r.target.value,t.activeChapterId=t.pendingSeekMs=null,t.notice=t.error="",f(),Q?.(e),i.querySelector("select")?.focus()});let R=i.querySelector(".qad-video-main");if(R&&(R.playbackRate=t.playbackRate,t.pendingSeekMs!=null&&C(t.pendingSeekMs),R.ontimeupdate=()=>{let r=R.currentTime*1e3,m=M.find(b=>r>=b.startMs&&r<=b.endMs)||null;m&&m.stepId!==t.activeChapterId&&(t.activeChapterId=m.stepId,i.querySelectorAll(".qad-scrub-pill").forEach(b=>{b.classList.toggle("is-active",b.dataset.chapter===m.stepId)}))}),t.dualMode){let r=i.querySelector(".qad-dual-before"),m=i.querySelector(".qad-dual-after");if(r&&m){let b=!1,L=(T,E)=>{T.onplay=()=>{b||(b=!0,E.play().catch(()=>{}),b=!1)},T.onpause=()=>{b||(b=!0,E.pause(),b=!1)},T.onseeked=()=>{!b&&Math.abs(E.currentTime-T.currentTime)>.15&&(b=!0,E.currentTime=T.currentTime,b=!1)}};L(r,m),L(m,r)}}}return i.addEventListener("click",async e=>{let a=e.target.closest("[data-send-failure]");if(a)return e.stopPropagation(),k("send-failure",{targetId:a.dataset.sendFailure});let n=e.target.closest("[data-copy-spec]");if(n){try{let l=await fetch(q(t.runId,n.dataset.copySpec)).then(S=>S.text());await navigator.clipboard.writeText(l),t.notice=`Copied ${n.dataset.copySpec} to clipboard.`,f()}catch{t.error="Could not copy spec.",f()}return}let o=e.target.closest("[data-act]");if(o){let l=o.dataset.act;if(l==="record")return U();if(l==="accept-verdicts")return W();if(l==="before-after")return t.subtab="before-after",k("before-after",{});if(l==="break-it")return t.subtab="break-it",k("break-it",{});if(l==="attach-pr")return k("attach-pr",{});l==="ba-mode"&&(t.dualMode=o.dataset.dual==="1",f());return}let p=e.target.closest("[data-ctrl]");if(p)return I(p.dataset.ctrl);let s=e.target.closest("[data-ctrl-press]");if(s)return I("press",{key:s.dataset.ctrlPress});if(e.target.closest("[data-ctrl-type]")){let l=i.querySelector("[data-takeover-text]");l?.value&&(await I("type",{text:l.value}),l.value="");return}let v=e.target.closest(".qad-live-frame.is-paused");if(v){let l=v.getBoundingClientRect();if(l.width>0&&l.height>0){let S=Math.max(0,Math.min(1,(e.clientX-l.left)/l.width)),R=Math.max(0,Math.min(1,(e.clientY-l.top)/l.height));await I("click",{xNorm:S,yNorm:R})}return}let y=e.target.closest("[data-chapter]");if(y){let l=y.dataset.chapter;C(Number(y.dataset.start||0)),u.email||H?.(l);return}let M=e.target.closest("[data-seek]");if(M){C(Number(M.dataset.seek||0));return}let w=e.target.closest("[data-rate]");if(w){t.playbackRate=Number(w.dataset.rate||1),i.querySelector(".qad-video-main").playbackRate=t.playbackRate,i.querySelectorAll("[data-rate]").forEach(l=>l.classList.toggle("is-active",l===w));return}let x=e.target.closest("[data-subtab]");x&&(t.subtab=x.dataset.subtab,f())}),i.addEventListener("keydown",e=>{if(e.key==="Enter"&&e.target.matches("[data-takeover-text]")){e.preventDefault();let a=e.target.value;a&&(I("type",{text:a}).then(()=>I("press",{key:"Enter"})),e.target.value="")}}),d?B():f(),{reload:()=>B({quiet:!0}),seekTo(e){t.activeChapterId=null,C(e)},openSubtab(e){t.subtab=e,f()},triggerRecord:U,triggerBreakIt:()=>(t.subtab="break-it",k("break-it",{})),dispose(){t.destroyed=!0,clearTimeout(P)}}}export{c as a,$ as b,q as c,V as d,F as e,X as f};
