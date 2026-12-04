import{A as u,B as _,x as E}from"./chunk-D6SVHL7M.js";import{m as c}from"./chunk-4CB3LGCQ.js";var A=`
  .control-tooltip {
    position: fixed;
    inset: auto;
    margin: 0;
    display: block;
    box-sizing: border-box;
    width: max-content;
    max-width: min(300px, calc(100vw - 16px));
    padding: 6px 10px;
    overflow: visible;
    border: 1px solid var(--orc-border, #3b4540);
    border-radius: var(--orc-radius-md, 8px);
    background: var(--orc-panel, #16181b);
    color: var(--orc-text, #c7cfca);
    box-shadow: none;
    font-family: var(--orc-font-sans, "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif);
    font-size: 12px;
    font-weight: 400;
    line-height: 1.4;
    text-align: left;
    white-space: normal;
    pointer-events: none;
  }

  .control-tooltip:not([data-open]) {
    display: none;
  }

  .control-tooltip::before {
    content: "";
    position: absolute;
    top: -5px;
    left: calc(var(--arrow-x, 50%) - 4.5px);
    width: 9px;
    height: 9px;
    box-sizing: border-box;
    background: var(--orc-panel, #16181b);
    border-left: 1px solid var(--orc-border, #3b4540);
    border-top: 1px solid var(--orc-border, #3b4540);
    transform: rotate(45deg);
  }

  .control-tooltip[data-side="top"]::before {
    top: auto;
    bottom: -5px;
    border: 0;
    border-right: 1px solid var(--orc-border, #3b4540);
    border-bottom: 1px solid var(--orc-border, #3b4540);
  }

  .control-tooltip strong {
    color: var(--orc-heading, #e0e5e2);
    font-weight: 600;
  }

  .control-tooltip .sep {
    color: var(--orc-muted, #707a73);
  }

  .control-tooltip .next {
    color: var(--orc-muted-strong, #aeb5b0);
  }

  @media (forced-colors: active) {
    .control-tooltip {
      border-color: CanvasText;
      background: Canvas;
      color: CanvasText;
    }

    .control-tooltip::before {
      background: Canvas;
      border-color: CanvasText;
    }

    .control-tooltip strong,
    .control-tooltip .sep,
    .control-tooltip .next {
      color: CanvasText;
    }
  }
`,b=class{constructor(t,{hover:e,focus:o=e,anchor:i=e,placement:n="below-end",id:l="",suppressed:d=()=>!1}){this.anchor=i,this.placement=n,this.suppressed=d,this._hovered=!1,this._focused=!1,this._dismissed=!1,this._pointerDown=!1,this._listenersBound=!1;let h=t.ownerDocument||t;this.doc=h;let p=h.createElement("style");p.textContent=A;let a=h.createElement("span");a.className="control-tooltip",l&&(a.id=l),a.setAttribute("role","tooltip"),a.setAttribute("popover","manual"),this.strong=h.createElement("strong"),this.sep=h.createElement("span"),this.sep.className="sep",this.sep.textContent="\u2014",this.next=h.createElement("span"),this.next.className="next",a.append(this.strong),t.append(p,a),this.el=a,e.addEventListener("pointerenter",r=>{r.pointerType!=="touch"&&(this._hovered=!0,this._dismissed=!1,this.sync())}),e.addEventListener("pointerleave",r=>{r.pointerType!=="touch"&&(this._hovered=!1,this._focused||(this._dismissed=!1),this.sync())}),e.addEventListener("pointerdown",()=>{this._pointerDown=!0});for(let r of["pointerup","pointercancel","click"])e.addEventListener(r,()=>{this._pointerDown=!1});for(let r of[o].flat())r.addEventListener("focus",()=>{(!this._pointerDown||r.matches(":focus-visible"))&&(this._focused=!0,this._dismissed=!1),this._pointerDown=!1,this.sync()}),r.addEventListener("blur",()=>{this._focused=!1,this._pointerDown=!1,this._hovered||(this._dismissed=!1),this.sync()})}set(t,e=""){this.strong.textContent=t,this.next.textContent=e,e?this.el.replaceChildren(this.strong," ",this.sep," ",this.next):this.el.replaceChildren(this.strong),this.isOpen()?this.position():this.sync()}isOpen(){let t=this.el;return typeof t.showPopover=="function"?t.matches(":popover-open"):t.hasAttribute("data-open")}sync(){if(!this.anchor.isConnected||this.suppressed()||this._dismissed||!this._hovered&&!this._focused){this.hide();return}this.show()}forget(){this._hovered=this._focused=this._dismissed=this._pointerDown=!1,this.hide()}show(){let t=this.anchor.getBoundingClientRect();if(!t.width&&!t.height){this.hide();return}let e=this.el;if(e.setAttribute("data-open",""),typeof e.showPopover=="function"&&!e.matches(":popover-open"))try{e.showPopover()}catch{}this.position(),this._bindOpenListeners()}hide(){let t=this.el;if(this._unbindOpenListeners(),t.removeAttribute("data-open"),typeof t.hidePopover=="function"&&t.matches(":popover-open"))try{t.hidePopover()}catch{}}position(){let t=this.el,e=this.doc.defaultView;if(!e)return;let o=this.anchor.getBoundingClientRect();if(!o.width&&!o.height){this.hide();return}let i=t.getBoundingClientRect(),n=e.innerWidth||this.doc.documentElement.clientWidth,l=e.innerHeight||this.doc.documentElement.clientHeight,d=Math.max(8,n-8-i.width),h=o.left+o.width/2,p=this.placement==="above"?h-i.width/2:o.right+8-i.width,a=Math.max(8,Math.min(p,d)),r=o.top-9-i.height,w=o.bottom+9,y=this.placement==="above"?r>=8||w+i.height>l-8:!1,T=y?Math.max(8,r):Math.max(8,Math.min(w,Math.max(8,l-8-i.height))),$=Math.max(14,Math.min(h-a,Math.max(14,i.width-14)));t.dataset.side=y?"top":"bottom",t.style.left=`${Math.round(a)}px`,t.style.top=`${Math.round(T)}px`,t.style.setProperty("--arrow-x",`${Math.round($*2)/2}px`)}_onDocumentKeydown=t=>{t.key!=="Escape"||!this.isOpen()||(this._dismissed=!0,this.hide())};_onViewportChange=()=>{this.isOpen()&&this.position()};_bindOpenListeners(){if(this._listenersBound)return;this._listenersBound=!0;let t=this.doc.defaultView;this.doc.addEventListener("keydown",this._onDocumentKeydown,!0),t?.addEventListener("scroll",this._onViewportChange,{passive:!0,capture:!0}),t?.addEventListener("resize",this._onViewportChange,{passive:!0}),t?.addEventListener("hashchange",this._onViewportChange)}_unbindOpenListeners(){if(!this._listenersBound)return;this._listenersBound=!1;let t=this.doc.defaultView;this.doc.removeEventListener("keydown",this._onDocumentKeydown,!0),t?.removeEventListener("scroll",this._onViewportChange,{capture:!0}),t?.removeEventListener("resize",this._onViewportChange),t?.removeEventListener("hashchange",this._onViewportChange)}};function f(s,t,e="hint"){return new b(s.shadowRoot,{hover:s,focus:t,placement:"above",id:e})}var g=new WeakMap;function R(s,{detail:t=()=>""}={}){if(g.has(s))return g.get(s);let e=s.control;if(!s.shadowRoot||!e)return{refresh(){}};let o=()=>s.getAttribute("label")?.trim()||"",i=new b(s.shadowRoot,{hover:s,focus:e,placement:"above",suppressed:()=>!o()}),n=()=>{e.removeAttribute("title")},l=()=>{n(),i.set(o(),o()?t(o()):"")};new MutationObserver(n).observe(e,{attributes:!0,attributeFilter:["title"]}),new MutationObserver(l).observe(s,{attributes:!0,attributeFilter:["label"]}),l();let d={refresh:l};return g.set(s,d),d}var m=(s,t="")=>{let e=t?`:host(${t}) ${s}`:`:host ${s}`,o=`:host(${t}[compact]) ${s}`;return`
  .name { display: none; }
  ${e} { width: auto; min-width: 30px; gap: 6px; grid-auto-flow: column; padding: 0 11px 0 9px; }
  ${e} .name { display: inline; font-size: 12.5px; font-weight: 600; line-height: 1; white-space: nowrap; }
  @media ${c} { ${e} { min-width: 44px; padding: 0 14px 0 12px; } }
  ${o} { width: 30px; padding: 0; }
  ${o} .name { display: none; }
  @media (forced-colors: active) { ${e} { color: HighlightText; } }`};function G(s,{label:t,about:e,icon:o,css:i=""}){customElements.get(s)||customElements.define(s,class extends HTMLElement{constructor(){super(),this.attachShadow({mode:"open"}),this.shadowRoot.innerHTML=`
        <style>
          :host { display: inline-block; color: var(--text); font: inherit; }
          :host([hidden]) { display: none; }
          * { box-sizing: border-box; }
          button { display: inline-grid; place-items: center; width: 30px; height: 30px; padding: 0; border: 1px solid var(--orc-control-border, var(--border)); border-radius: 999px; background: none; color: var(--muted-strong); font: inherit; cursor: var(--orc-cursor-pointer, pointer); }
          button:hover { border-color: var(--orc-green, var(--border)); color: var(--heading); }
          svg { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
          button[aria-pressed="true"] { border-color: color-mix(in srgb, var(--yellow) 60%, transparent); background: color-mix(in srgb, var(--yellow) 12%, transparent); color: var(--heading); }
          button[aria-pressed="true"] svg { stroke: var(--yellow); }
          button:focus-visible { outline: var(--orc-focus-ring, 2px solid var(--focus, var(--green))); outline-offset: 2px; }
          @media ${c} { button { width: 44px; height: 44px; } }
          ${m('button[aria-pressed="true"]')}
          button { transition: background-color .15s ease-out, border-color .15s ease-out, color .15s ease-out; }
          @media (forced-colors: active) {
            button[aria-pressed="true"] { border-color: Highlight; background: Highlight; }
            button[aria-pressed="true"] svg { stroke: HighlightText; }
          }
          ${i}
        </style>
        <button type="button" part="button" aria-pressed="false" aria-describedby="hint">
          <svg part="icon" viewBox="0 0 24 24" aria-hidden="true">${o}</svg><span class="name" part="name" aria-hidden="true"></span>
        </button>`,this.button=this.shadowRoot.querySelector("button"),this._label=t,this.button.setAttribute("aria-label",t),this.shadowRoot.querySelector(".name").textContent=t,this._tooltip=f(this,this.button),this._tooltip.set(t,e)}set about(n){this._tooltip.set(this._label,n)}focus(n){this.button.focus(n)}get checked(){return this.button.getAttribute("aria-pressed")==="true"}set checked(n){this.button.setAttribute("aria-pressed",String(!!n))}})}var k=new Map([[!1,!0],[!0,"ultrafast"],["ultrafast",!1]]),L="quicker responses, billed at a higher rate",v=_('class="bolt" part="icon"'),x=class extends HTMLElement{constructor(){super(),this.attachShadow({mode:"open"}),this.shadowRoot.innerHTML=`
      <style>
        :host { display: inline-block; color: var(--text); font: inherit; }
        :host([hidden]) { display: none; }
        * { box-sizing: border-box; }
        :is(label, button) { padding: 0; margin: 0; background: transparent; display: inline-grid; place-items: center; width: 30px; height: 30px; border: 1px solid var(--orc-control-border, var(--border)); border-radius: 999px; color: var(--muted-strong); cursor: var(--orc-cursor-pointer, pointer); user-select: none; }
        :is(label, button):hover { border-color: var(--orc-green, var(--border)); color: var(--heading); }
        [hidden] { display: none !important; }
        input { position: absolute; width: 1px; height: 1px; margin: 0; opacity: 0; }
        .bolt { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linejoin: round; }
        .bolts { display: flex; }
        .bolts .bolt + .bolt { display: none; }
        :host([data-ultrafast]) .bolts .bolt + .bolt { display: block; margin-left: -4px; }
        :is(input:checked + label, button[data-active]) { border-color: color-mix(in srgb, var(--yellow) 60%, transparent); background: color-mix(in srgb, var(--yellow) 12%, transparent); color: var(--heading); }
        :is(input:checked + label, button[data-active]) .bolt { fill: var(--yellow); stroke: var(--yellow); }
        :is(input:focus-visible + label, button:focus-visible) { outline: var(--orc-focus-ring, 2px solid var(--focus, var(--green))); outline-offset: 2px; }
        :is(input:disabled + label, button:disabled) { opacity: .45; cursor: not-allowed; }
        :is(input:disabled + label, button:disabled):hover { border-color: var(--orc-control-border, var(--border)); color: var(--muted-strong); }
        @media ${c} { :is(label, button) { width: 44px; height: 44px; } }
        :is(label, button) { transition: background-color .15s ease-out, border-color .15s ease-out, color .15s ease-out; }
        @media (forced-colors: active) {
          :is(input:disabled + label, button:disabled) { border-color: GrayText; color: GrayText; opacity: 1; }
          :is(input:checked + label, button[data-active]) { border-color: Highlight; background: Highlight; }
          :is(input:checked + label, button[data-active]) .bolt { fill: none; stroke: HighlightText; }
        }
        /* The new-run composer's toggle names its speed when on, as the other
           launch toggles do; elsewhere Fast stays a round icon. */
        ${m(":is(input:checked + label, button[data-active])","[named]")}
      </style>
      <input id="fast" type="checkbox" part="input" aria-describedby="hint">
      <label for="fast" part="button">${v}<span class="name" part="name" aria-hidden="true"></span></label>
      <button type="button" part="button" aria-describedby="hint" hidden>
        <span class="bolts">${v}${v}</span><span class="name" part="name" aria-hidden="true"></span>
      </button>`,this.input=this.shadowRoot.querySelector("input"),this.label=this.shadowRoot.querySelector("label"),this.button=this.shadowRoot.querySelector("button"),this.tooltip=f(this,[this.input,this.button]),this.selection={},this.input.addEventListener("change",()=>this.changeSpeed(this.input.checked)),this.button.addEventListener("click",()=>this.changeSpeed(k.get(this.speed)))}changeSpeed(t){this.speed=t,this.render(),this.dispatchEvent(new Event("change",{bubbles:!0,composed:!0}))}activate(){(this.supportsUltrafast?this.button:this.input).click()}get checked(){return this.input.checked}set checked(t){this.speed=!!t,this.render()}set selection(t){this.supportsUltrafast=E(t),this.context=t.context,this.speed=t.fast||!1,this.render()}render(){let t=u(this.speed)||"Off",e=u(k.get(this.speed))||"Off",o=this.context?` for ${this.context}`:"",i=`Speed${o}: ${t}. Next: ${e}`;this.input.hidden=this.label.hidden=this.supportsUltrafast,this.button.hidden=!this.supportsUltrafast,this.input.checked=!!this.speed,this.button.toggleAttribute("data-active",this.input.checked),this.toggleAttribute("data-ultrafast",this.speed==="ultrafast");for(let n of this.shadowRoot.querySelectorAll(".name"))n.textContent=u(this.speed);this.input.setAttribute("aria-label",`Fast mode${o}`),this.button.setAttribute("aria-label",i),this.supportsUltrafast?this.tooltip.set(`Speed${o}: ${t}`,this.reason||`next: ${e}`):this.tooltip.set(`Fast mode${o}`,this.reason||L)}get unavailable(){return this.input.disabled?this.reason:""}set unavailable(t){this.input.disabled=this.button.disabled=!!t,this.reason=t,this.render()}};customElements.define("orc-fast-toggle",x);export{b as a,f as b,R as c,m as d,G as e};
