function b(t){let l=t?.worktreeServer;return l&&typeof l=="object"&&!Array.isArray(l)?l:null}var k=(t,{integer:l,min:e,max:r})=>{let o=String(t??"").trim();if(!o)return{blank:!0};let a=Number(o);return Number.isFinite(a)&&(!l||Number.isInteger(a))&&a>=e&&a<=r?{value:a}:{invalid:!0}};function g(t,{enabled:l,command:e,install:r,copy:o,port:a,readyTimeout:p,linkedAppEnv:f}){let c=b(t);if(!l){delete t.worktreeServer;return}let n={...c||{}},v=String(e??"").trim();if(v&&(n.command=v),!n.command){c||delete t.worktreeServer;return}let m=String(r??"").trim();m?n.install=m:delete n.install;let u=String(o??"").split(`
`).map(i=>i.trim()).filter(Boolean);u.length?n.copy=u:delete n.copy;let s=String(f??"").trim();s?/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(s)&&(n.linkedAppEnv=s):delete n.linkedAppEnv;for(let[i,h,y]of[["port",a,{integer:!0,min:1,max:65535}],["readyTimeout",p,{integer:!1,min:0,max:1/0}]]){let d=k(h,y);d.blank?delete n[i]:d.invalid||(n[i]=d.value)}t.worktreeServer=n}function $(t={},l,{idPrefix:e="proj-dev"}={}){return`<div class="settings-field">
            <label class="proj-dev-label" for="${e}-command">Command</label>
            <input id="${e}-command" data-proj-dev="command" type="text" maxlength="1000" autocomplete="off" spellcheck="false" translate="no"
                   aria-describedby="hint-${e}-command" placeholder="npm run dev -- --port {port}" value="${l(t.command||"")}">
            <p class="settings-hint" id="hint-${e}-command">Runs in the worktree. Use <code translate="no">{port}</code> and <code translate="no">{path}</code>.</p>
          </div>`}function j(t={},l,{idPrefix:e="proj-dev"}={}){return`<div class="settings-field">
            <label class="proj-dev-label" for="${e}-install">Install command</label>
            <input id="${e}-install" data-proj-dev="install" type="text" maxlength="1000" autocomplete="off" spellcheck="false" translate="no"
                   placeholder="npm install" value="${l(t.install||"")}">
          </div>
          <div class="settings-field">
            <label class="proj-dev-label" for="${e}-copy">Copy into each worktree (one path per line)</label>
            <textarea id="${e}-copy" data-proj-dev="copy" rows="3" spellcheck="false" translate="no" placeholder=".env.local">${l((Array.isArray(t.copy)?t.copy:[]).join(`
`))}</textarea>
          </div>
          <div class="proj-dev-server-row">
            <div class="settings-field">
              <label class="proj-dev-label" for="${e}-port">Port</label>
              <input id="${e}-port" data-proj-dev="port" type="number" min="1" max="65535" step="1" inputmode="numeric" value="${l(String(t.port??""))}">
            </div>
            <div class="settings-field">
              <label class="proj-dev-label" for="${e}-ready">Ready timeout (seconds)</label>
              <input id="${e}-ready" data-proj-dev="readyTimeout" type="number" min="0" step="any" placeholder="60" value="${l(String(t.readyTimeout??""))}">
            </div>
          </div>
          <p class="settings-hint">Install runs once per worktree and existing files are not overwritten. Leave Port blank for a port of the project\u2019s own.</p>
          <div class="settings-field">
            <label class="proj-dev-label" for="${e}-linked-env">App address variable</label>
            <input id="${e}-linked-env" data-proj-dev="linkedAppEnv" type="text" maxlength="64" autocomplete="off" spellcheck="false" translate="no"
                   aria-describedby="hint-${e}-linked-env" placeholder="APP_URL" value="${l(t.linkedAppEnv||"")}">
            <p class="settings-hint" id="hint-${e}-linked-env">When QA tests this project with a run in another project, the server starts with this variable set to that run\u2019s app.</p>
          </div>`}function S(t,l,e=!0,r={}){return`<div class="proj-dev-server-fields" data-proj-dev-server-fields ${e?"":"hidden"}>
          ${$(t,l,r)}
          ${j(t,l,r)}
        </div>`}function w(t,l=!0){let e=r=>t.querySelector(`[data-proj-dev="${r}"]`)?.value??"";return{enabled:l,command:e("command"),install:e("install"),copy:e("copy"),port:e("port"),readyTimeout:e("readyTimeout"),linkedAppEnv:e("linkedAppEnv")}}export{b as a,g as b,$ as c,j as d,S as e,w as f};
