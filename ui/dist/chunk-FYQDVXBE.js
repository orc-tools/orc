var H=`
.orc-sd-dialog { width: min(520px, calc(100vw - 32px)); box-sizing: border-box; margin: auto;
  padding: 20px 22px; border: 1px solid var(--border, #3b4540); border-radius: var(--dialog-radius, 12px);
  background: var(--panel, #16181b); color: var(--text, #c7cfca);
  font: 400 14px/1.5 var(--orc-font-sans, Inter, -apple-system, sans-serif); }
.orc-sd-dialog::backdrop { background: rgb(0 0 0 / .45); }
.orc-sd-dialog h2 { margin: 0 0 4px; font-size: 18px; line-height: 1.3; font-weight: 600;
  color: var(--heading, #e0e5e2); }
.orc-sd-lead { margin: 0 0 14px; color: var(--muted-strong, #a9b2ac); }
.orc-sd-dialog label.orc-sd-label { display: block; margin: 14px 0 6px; font-weight: 600; font-size: 13px;
  color: var(--heading, #e0e5e2); }
.orc-sd-dialog input[type="text"] { box-sizing: border-box; width: 100%; min-height: 40px; padding: 6px 10px;
  border: 1px solid var(--border, #3b4540); border-radius: 8px; background: var(--bg, #1a1c20);
  color: var(--heading, #e0e5e2); font: 14px/1.4 var(--orc-font-mono, ui-monospace, monospace); }
.orc-sd-dialog input[type="text"]:focus-visible { outline: 2px solid var(--focus, var(--green, #9dc76b));
  outline-offset: 1px; }
.orc-sd-dialog button:focus-visible { outline: 2px solid var(--focus, var(--green, #9dc76b));
  outline-offset: 2px; }
.orc-sd-foot { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; justify-content: space-between;
  margin-top: 18px; }
.orc-sd-note { font-size: 13px; color: var(--muted-strong, #a9b2ac); }
.orc-sd-note:empty { display: none; }
.orc-sd-note[data-error] { color: var(--red-text, var(--red, #e87878)); }
.orc-sd-buttons { display: flex; gap: 8px; margin-left: auto; }
.orc-sd-dialog button.orc-sd-cancel, .orc-sd-dialog button.orc-sd-go { min-height: 36px; padding: 0 14px;
  border-radius: 8px; font: 500 14px/1 var(--orc-font-sans, Inter, sans-serif); cursor: var(--orc-cursor-pointer, pointer); }
.orc-sd-dialog button.orc-sd-cancel { border: 1px solid var(--border, #3b4540); background: transparent;
  color: var(--heading, #e0e5e2); }
.orc-sd-dialog button.orc-sd-go { border: 1px solid var(--green, #9dc76b); background: var(--green, #9dc76b);
  color: var(--bg, #16200f); max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.orc-sd-dialog button.orc-sd-go:disabled { opacity: .6; cursor: default; }
`;function r(e,o,d={},s=[]){let l=e.createElement(o);return Object.entries(d).forEach(([n,p])=>{n==="text"?l.textContent=p:n==="className"?l.className=p:l.setAttribute(n,p)}),s.forEach(n=>l.appendChild(n)),l}function z(e,o,d){e.getElementById(o)||e.head.appendChild(r(e,"style",{id:o,text:d}))}function B(e,{id:o,title:d,lead:s="",opener:l=null}){e.getElementById(o)?.remove(),z(e,"orc-ship-dialog-style",H);let n=r(e,"dialog",{id:o,className:"orc-sd-dialog","aria-labelledby":`${o}-title`}),p=r(e,"form",{method:"dialog"});p.appendChild(r(e,"h2",{id:`${o}-title`,text:d})),s&&p.appendChild(r(e,"p",{className:"orc-sd-lead",text:s}));let w=r(e,"div"),x=r(e,"p",{className:"orc-sd-note",role:"status","aria-live":"polite"}),u=r(e,"button",{type:"button",className:"orc-sd-cancel",text:"Cancel"}),v=r(e,"button",{type:"submit",className:"orc-sd-go",translate:"no"});p.append(w,r(e,"div",{className:"orc-sd-foot"},[x,r(e,"div",{className:"orc-sd-buttons"},[u,v])])),n.appendChild(p),e.body.appendChild(n);let b=!1,k=()=>{!b&&n.open&&n.close()};n.addEventListener("cancel",h=>{b&&h.preventDefault()}),n.addEventListener("close",()=>{n.remove();try{l?.focus?.()}catch{}}),u.addEventListener("click",k);let c=(h,a=!1)=>{x.toggleAttribute("data-error",a),x.textContent=h};return{dialog:n,form:p,body:w,note:x,cancel:u,go:v,say:c,hold:async(h,a)=>{b=v.disabled=u.disabled=!0,c(h);try{await a()}catch(C){return b=v.disabled=u.disabled=!1,c(C?.message||"That did not work. Try again.",!0),C}return b=!1,k(),null}}}import{_qc as G}from"/dist/main.js";var j=300,M=2e3,D="Use letters, numbers, dots, dashes and underscores.",F=`
.orc-gh-row { display: flex; flex-wrap: wrap; gap: 14px 10px; }
.orc-gh-row > :first-child { flex: 0 1 auto; min-width: 128px; max-width: 100%; }
.orc-gh-row > :last-child { flex: 1 1 220px; min-width: 0; }
.orc-gh-title { display: block; margin: 14px 0 6px; font-weight: 600; font-size: 13px;
  color: var(--heading, #e0e5e2); }
.orc-gh-row .orc-gh-title, .orc-gh-body .orc-gh-row label.orc-sd-label { margin-top: 0; }
.orc-gh-row orc-select { display: block; }
.orc-gh-row orc-select::part(trigger) { box-sizing: border-box; width: 100%; min-height: 40px; border-radius: 8px;
  border-color: var(--border, #3b4540); background: var(--bg, #1a1c20); font-size: 14px; }
.orc-gh-status { margin: 6px 0 0; min-height: 20px; font-size: 13px; line-height: 20px; overflow-wrap: anywhere;
  color: var(--muted-strong, #a9b2ac); }
.orc-gh-status[data-tone="free"] { color: var(--green-text, var(--green, #9dc76b)); }
.orc-gh-status[data-tone="error"] { color: var(--red-text, var(--red, #e87878)); }
.orc-gh-body orc-segmented { --orc-button-hover-chip: var(--bg, #1a1c20); --orc-bg: var(--chip, #29312c); }
.orc-gh-body orc-segmented::part(group) { box-shadow: inset 0 0 0 1px var(--border, #3b4540); }
.orc-gh-body orc-segmented::part(option) { font: 400 13px/1.4 var(--orc-font-sans, Inter, sans-serif); }
.orc-gh-after { margin: 14px 0 0; font-size: 13px; color: var(--muted-strong, #a9b2ac); }
.orc-gh-help { margin: 0; }
.orc-gh-help code { font: 13px/1.4 var(--orc-font-mono, ui-monospace, monospace); color: var(--heading, #e0e5e2); }
`,R={signin:"Sign in to GitHub",missing:"Check again",failed:"Try again"};async function P(e,o={}){let d=await fetch("/api/github-setup",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:e,...o})}),s=await d.json().catch(()=>({}));if(!d.ok)throw Object.assign(new Error(s.error||"Orc did not answer. Try again."),{created:!!s.created});return s}function Y(e,o,d){if(o.state==="free")return{text:`${e} is free`,tone:"free",ok:!0};if(o.state!=="empty")return{text:`${e} is taken. Choose another name.`,tone:"error",ok:!1};if(o.private!==d){let s=o.private?"private":"public";return{text:`${e} already exists and is ${s}. Choose ${o.private?"Private":"Public"}, or another name.`,tone:"error",ok:!1}}return{text:`${e} is yours and still empty. Orc will use it.`,tone:"free",ok:!0}}var q=e=>/^[\w.][\w.-]{0,99}$/.test(e)&&!/^\.\.?$|\.git$/i.test(e);function V(e,{names:o,values:d={},picked:s={},computer:l,visibilityLabel:n,allowLater:p=!1,changed:w,say:x}){z(e,"orc-github-fields-style",F);let u=r(e,"orc-select",{"aria-label":"Owner"}),v=p&&s.visibility==="later"?"later":s.private===!1?"public":"private",b=r(e,"orc-segmented",{label:n,value:v},[r(e,"button",{type:"button",value:"private",text:"Private"}),...p?[r(e,"button",{type:"button",value:"later",text:"Public later"})]:[],r(e,"button",{type:"button",value:"public",text:p?"Public now":"Public"})]),k=()=>b.value!=="public",c=o.map(({label:t,value:i},g)=>{let f=g?`orc-gh-name-${g+1}`:"orc-gh-name",m=r(e,"input",{id:f,type:"text",name:"repository",autocomplete:"off",autocapitalize:"off",spellcheck:"false",translate:"no",maxlength:"100","aria-describedby":`${f}-status`});m.value=i;let y=r(e,"p",{id:`${f}-status`,className:"orc-gh-status",role:"status",translate:"no"}),N={input:m,status:y,answer:null,checks:0,timer:0,full:()=>`${u.value}/${m.value.trim()}`,usable:()=>N.answer&&Y(N.full(),N.answer,k()),tell:(_,A="")=>{y.textContent=_,y.dataset.tone=A}};return N.field=r(e,"div",{},[r(e,"label",{className:"orc-sd-label",for:f,text:t}),m]),N}),$=r(e,"div",{},[...c.flatMap((t,i)=>[i?t.field:r(e,"div",{className:"orc-gh-row"},[r(e,"div",{},[r(e,"span",{className:"orc-gh-title",text:"Owner"}),u]),t.field]),t.status]),r(e,"span",{className:"orc-gh-title",text:n}),b]),h=r(e,"p",{className:"orc-gh-help"}),a="loading",C="",O=0,T=!1;function E(){if(T)return;let t=a==="ready"||a==="loading";$.hidden=!t,h.hidden=t,c.forEach(i=>{let g=t&&i.usable();g&&i.tell(g.text,g.tone)}),t||(h.textContent={signin:l?`Sign in to GitHub first. Orc will open Terminal on ${l}.`:"Sign in to GitHub first, so Orc can create the repository for you.",waiting:l?`Finish signing in on ${l}. Orc will check again automatically.`:"Finish signing in in the Terminal window that opened. This carries on by itself.",missing:l?`Install the GitHub CLI on ${l}, then check again: `:"Orc creates the repository with the GitHub CLI. Install it, then check again: "}[a]||"",a==="missing"&&h.appendChild(r(e,"code",{text:C}))),w()}function I(t){let i=++t.checks;t.answer=null,clearTimeout(t.timer);let g=t.input.value.trim();if(!q(g)){t.tell(g?D:"Give the repository a name.","error"),E();return}t.tell(`Checking ${t.full()}\u2026`),E(),t.timer=setTimeout(async()=>{try{let f=await P("check",{...d,owner:u.value,name:g});if(i!==t.checks)return;t.answer=f}catch(f){if(i!==t.checks)return;t.tell(f.message,"error")}E()},j)}let L=()=>c.forEach(I);async function S(t=!1){x("");try{let i=await P("options",{...d,...t?{refresh:t}:{}});if(T)return;let g=a;if(a=i.state,C=i.install||"",a==="ready"){let f=i.owners.includes(s.owner)?s.owner:i.owners[0];u.replaceChildren(...i.owners.map(m=>{let y=r(e,"option",{value:m,text:m});return y.selected=m===f,y})),u.value=f,L(),g!=="loading"&&c[0].input.focus()}else a==="waiting"&&(clearTimeout(O),O=setTimeout(S,M))}catch(i){if(T)return;a="failed",x(i.message,!0)}E()}return c.forEach(t=>{t.input.addEventListener("input",()=>I(t)),t.tell("")}),c[0].tell("Checking your GitHub sign-in\u2026"),u.addEventListener("change",L),b.addEventListener("change",E),$.hidden=!1,h.hidden=!0,{node:$,help:h,load:S,visibility:b,usable:()=>a==="ready"&&c.every(t=>t.usable()?.ok),waiting:()=>a==="waiting",ready:()=>a==="ready"||a==="loading",next:()=>R[a]||"",async takeNext(){if(a!=="signin")return S(!0);try{await G("sign-in"),await S()}catch(t){x(t.message,!0),w()}},answer:()=>({owner:u.value,names:c.map(t=>t.input.value.trim()),private:k()}),focus(){let[{input:t}]=c;t.focus(),t.setSelectionRange(t.value.length,t.value.length)},stop(){T=!0,clearTimeout(O),c.forEach(t=>clearTimeout(t.timer))}}}export{r as a,z as b,B as c,P as d,V as e};
