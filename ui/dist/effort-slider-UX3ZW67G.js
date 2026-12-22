import{_87 as h,_88 as k,_89 as _}from"/dist/main.js";import{_on as L,_oo as T,_op as M,_oq as A,_or as C,_os as R,_ot as p,_ou as q,_ov as B,_ow as O,_ox as H,_oy as z,_oz as N,_p0 as j,_p1 as D,_p2 as F,_p3 as I,_p4 as P}from"/dist/main.js";var g={low:"Fast responses with lighter reasoning",medium:"Balances speed and reasoning depth for everyday tasks",high:"Greater reasoning depth for complex problems",xhigh:"Extra high reasoning depth for complex problems",max:"Maximum reasoning depth for the hardest problems",ultra:"Maximum reasoning with automatic task delegation",persistent:"Keep working on long-running tasks"},b={low:"Quick exchanges where you review each result, such as brainstorming, a first sketch, or a small change like a rename",medium:"The default on the Fable 5.2, Opus 5.6, Opus 5.5, Sonnet 5.5, and Haiku 5.5 models.",high:"Work where verification matters or edge cases are likely, such as fixing a bug in an existing codebase.",xhigh:"Deeper reasoning at higher token spend.",max:"Hard problems you want Claude to work through without you, such as finding security vulnerabilities."};function m(u,t,e){return u==="codex"?g[e]:u!=="claude"?"":e==="medium"&&["claude-opus-5-6","claude-opus-5-5","claude-sonnet-5-5"].includes(t)?"On Opus 5.6, Opus 5.5, and Sonnet 5.5, it fits day-to-day engineering work with a clear scope, such as implementing a new feature.":b[e]}var c=class extends HTMLElement{constructor(){super(),this.effortLevels=null,this.fixedEffort=null,this.options=p().options,this.attachShadow({mode:"open"}),this.shadowRoot.innerHTML=`
      <style>
        :host { display: block; color: var(--text); }
        :host([hidden]) { display: none; }
        * { box-sizing: border-box; }
        .control { display: flex; align-items: center; gap: 8px; height: 34px; --effort-accent: var(--green); }
        .control.ultra { --effort-accent: var(--purple); }
        .control.disabled { --effort-accent: var(--muted); }
        .control.disabled .track { opacity: .55; }
        .control.disabled output { color: var(--muted-strong); }
        .ultra output { color: var(--purple-text); }
        .heading { display: contents; }
        output { order: 1; flex: 0 0 68px; color: var(--heading); font-size: 12px; line-height: 1; font-weight: 600; white-space: nowrap; }
        .track { flex: 1; position: relative; height: 34px; margin: 0 10px; }
        .rail, .fill, .stops { position: absolute; left: 0; right: 0; top: 14px; height: 6px; border-radius: 6px; pointer-events: none; }
        .rail { background: color-mix(in srgb, var(--border) 75%, var(--panel)); }
        .fill { right: auto; width: var(--fill); background: var(--effort-accent); }
        .stops { display: flex; justify-content: space-between; align-items: center; }
        .stop { width: 6px; height: 6px; flex: none; border-radius: 50%; background: var(--muted); outline: 2px solid var(--panel); }
        .stop.lit { background: var(--effort-accent); }
        .stop:first-child { transform: translateX(-3px); }
        .stop:last-child { transform: translateX(3px); }
        input { appearance: none; position: absolute; top: -5px; left: -16px; width: calc(100% + 32px); height: 44px; margin: 0; padding: 0 6px; background: transparent; cursor: grab; accent-color: var(--effort-accent); }
        input::-webkit-slider-runnable-track { background: transparent; }
        input::-webkit-slider-thumb { appearance: none; width: 20px; height: 20px; opacity: 0; }
        input::-moz-range-track { background: transparent; }
        input::-moz-range-thumb { width: 20px; height: 20px; border: 0; opacity: 0; }
        /* The fill and thumb share the same position, while the range input
           handles pointer and keyboard interaction. */
        .thumb {
          position: absolute; top: 7px; left: var(--fill); width: 20px; height: 20px;
          translate: -50% 0; border: 2px solid var(--panel); border-radius: 50%; pointer-events: none;
          background: radial-gradient(circle at 35% 25%, color-mix(in srgb, var(--effort-accent) 55%, white), var(--effort-accent) 55%, color-mix(in srgb, var(--effort-accent) 65%, black));
          outline: 1px solid var(--effort-accent); transition: transform 120ms ease-out;
        }
        input:focus-visible { outline: none; }
        input:focus-visible + .thumb { outline: 2px solid var(--focus); outline-offset: 2px; transform: scale(1.1); }
        input:not(:disabled):hover + .thumb { transform: scale(1.1); }
        input:not(:disabled):active { cursor: grabbing; }
        input:not(:disabled):active + .thumb { transform: scale(1.05); }
        input:disabled { cursor: not-allowed; }
        label, .caption { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
        @media (forced-colors: active) {
          input { appearance: auto; }
          input:focus-visible { outline: 2px solid Highlight; outline-offset: 2px; }
          input::-webkit-slider-thumb { appearance: auto; background: ButtonText; opacity: 1; }
          input::-moz-range-thumb { background: ButtonText; opacity: 1; }
          .rail, .fill, .stops, .thumb { display: none; }
          .control.disabled .track { opacity: 1; }
          .control.disabled output { color: GrayText; }
        }
      </style>
      <div class="control" part="control">
        <div class="heading" part="heading"><label for="effort" part="label">Effort</label><output for="effort" part="output"></output></div>
        <div class="track" part="track">
          <div class="rail" part="rail"></div><div class="fill" part="fill"></div>
          <div class="stops" aria-hidden="true">${this.options.map(()=>'<span class="stop"></span>').join("")}</div>
          <input id="effort" part="input" type="range" min="0" max="${this.options.length-1}" step="1" aria-label="Effort level" aria-describedby="caption">
          <span class="thumb" aria-hidden="true"></span>
        </div>
        <div id="caption" class="caption"></div>
      </div>`,this.input=this.shadowRoot.querySelector("input"),this.input.tabIndex=0,this.input.addEventListener("input",()=>this.update()),this.input.addEventListener("change",()=>{this.update(),this.dispatchEvent(new Event("change",{bubbles:!0,composed:!0}))});let t=this.shadowRoot.querySelector("output");this.tooltip=new h(this.shadowRoot,{hover:t,focus:this.input,anchor:t,placement:"above"}),this.tooltip.sep.textContent="\xB7",this.value=p().value}disconnectedCallback(){this.tooltip.forget()}connectedCallback(){for(let t of["selection","value","ultraAvailable"])if(Object.prototype.hasOwnProperty.call(this,t)){let e=this[t];delete this[t],this[t]=e}}get value(){return this.options[Number(this.input.value)][0]}step(t){if(this.input.disabled)return;let e=Math.min(Math.max(Number(this.input.value)+t,0),this.options.length-1);e!==Number(this.input.value)&&(this.input.value=String(e),this.input.dispatchEvent(new Event("change")))}set value(t){let e=p(t,this.ultraAvailable,this.effortLevels),o=String(this.options.findIndex(([i])=>i===e.value));this.input.value!==o&&(this.input.value=o),this.update()}get disabled(){return!!this.input.disabled}get ultraAvailable(){return this.options.some(([t])=>t==="ultra")}set ultraAvailable(t){this.selection={agent:this.agent,model:this.model,effort:this.value,ultraAvailable:t,effortLevels:this.effortLevels,takesEffort:!this.input.disabled,fixedEffort:this.fixedEffort}}set selection({agent:t,model:e,effort:o,ultraAvailable:i,effortLevels:n=null,takesEffort:s=!0,fixedEffort:r=null}={}){let a=!s&&!!r,l=p(a?r:o,!a&&i,n);if(!l.options.length)return;this.agent=t,this.model=e,this.effortLevels=n,this.fixedEffort=a?r:null,this.input.disabled=a,l.options.length===this.options.length&&l.options.every(([d],f)=>d===this.options[f][0])||(this.options=l.options,this.input.max=String(this.options.length-1),this.shadowRoot.querySelector(".stops").innerHTML=this.options.map(()=>'<span class="stop"></span>').join("")),this.value=l.value}update(){let t=Number(this.input.value),[e,o]=this.options[t],i=!!this.input.disabled,n=i?"Fixed by this model":m(this.agent,this.model,e)||"";this.input.setAttribute("aria-valuetext",o),this.shadowRoot.querySelector("output").textContent=o.replace(" effort",""),this.shadowRoot.querySelector(".caption").textContent=n;let s=this.shadowRoot.querySelector(".control");this.tooltip.set(o,n),s.classList.toggle("ultra",!i&&e==="ultra"),s.classList.toggle("disabled",i),s.style.setProperty("--fill",`${t/(this.options.length-1||1)*100}%`),this.shadowRoot.querySelectorAll(".stop").forEach((r,a)=>r.classList.toggle("lit",a<=t))}};customElements.define("orc-effort-slider",c);
