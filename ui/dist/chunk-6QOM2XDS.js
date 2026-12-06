function y(t){let r=t?.worktreeServer;return r&&typeof r=="object"&&!Array.isArray(r)?r:null}var b=(t,{integer:r,min:e,max:o})=>{let n=String(t??"").trim();if(!n)return{blank:!0};let a=Number(n);return Number.isFinite(a)&&(!r||Number.isInteger(a))&&a>=e&&a<=o?{value:a}:{invalid:!0}};function $(t,{enabled:r,command:e,install:o,copy:n,port:a,readyTimeout:d}){let p=y(t);if(!r){delete t.worktreeServer;return}let l={...p||{}},c=String(e??"").trim();if(c&&(l.command=c),!l.command){p||delete t.worktreeServer;return}let m=String(o??"").trim();m?l.install=m:delete l.install;let u=String(n??"").split(`
`).map(i=>i.trim()).filter(Boolean);u.length?l.copy=u:delete l.copy;for(let[i,v,f]of[["port",a,{integer:!0,min:1,max:65535}],["readyTimeout",d,{integer:!1,min:0,max:1/0}]]){let s=b(v,f);s.blank?delete l[i]:s.invalid||(l[i]=s.value)}t.worktreeServer=l}function h(t={},r,{idPrefix:e="proj-dev"}={}){return`<div class="settings-field">
            <label class="proj-dev-label" for="${e}-command">Command</label>
            <input id="${e}-command" data-proj-dev="command" type="text" maxlength="1000" autocomplete="off" spellcheck="false" translate="no"
                   aria-describedby="hint-${e}-command" placeholder="npm run dev -- --port {port}" value="${r(t.command||"")}">
            <p class="settings-hint" id="hint-${e}-command">Runs in the worktree. Use <code translate="no">{port}</code> and <code translate="no">{path}</code>.</p>
          </div>`}function j(t={},r,{idPrefix:e="proj-dev"}={}){return`<div class="settings-field">
            <label class="proj-dev-label" for="${e}-install">Install command</label>
            <input id="${e}-install" data-proj-dev="install" type="text" maxlength="1000" autocomplete="off" spellcheck="false" translate="no"
                   placeholder="npm install" value="${r(t.install||"")}">
          </div>
          <div class="settings-field">
            <label class="proj-dev-label" for="${e}-copy">Copy into each worktree (one path per line)</label>
            <textarea id="${e}-copy" data-proj-dev="copy" rows="3" spellcheck="false" translate="no" placeholder=".env.local">${r((Array.isArray(t.copy)?t.copy:[]).join(`
`))}</textarea>
          </div>
          <div class="proj-dev-server-row">
            <div class="settings-field">
              <label class="proj-dev-label" for="${e}-port">Port</label>
              <input id="${e}-port" data-proj-dev="port" type="number" min="1" max="65535" step="1" inputmode="numeric" value="${r(String(t.port??""))}">
            </div>
            <div class="settings-field">
              <label class="proj-dev-label" for="${e}-ready">Ready timeout (seconds)</label>
              <input id="${e}-ready" data-proj-dev="readyTimeout" type="number" min="0" step="any" placeholder="60" value="${r(String(t.readyTimeout??""))}">
            </div>
          </div>
          <p class="settings-hint">Install runs once per worktree and existing files are not overwritten. Leave Port blank for a port of the project\u2019s own.</p>`}function g(t,r,e=!0,o={}){return`<div class="proj-dev-server-fields" data-proj-dev-server-fields ${e?"":"hidden"}>
          ${h(t,r,o)}
          ${j(t,r,o)}
        </div>`}function k(t,r=!0){let e=o=>t.querySelector(`[data-proj-dev="${o}"]`)?.value??"";return{enabled:r,command:e("command"),install:e("install"),copy:e("copy"),port:e("port"),readyTimeout:e("readyTimeout")}}export{y as a,$ as b,g as c,k as d};
