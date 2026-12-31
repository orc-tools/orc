/*! Townlet, commit f2c61fb44b9d037ea8f3818ff44b2d59d71949ea + townlet-layout.patch. MIT licence. Made by vendor-townlet.sh: change Townlet, not this file. */
var xu=0,ec=1,vu=2;var Xi=1,_u=2,bs=3,Ti=0,Wt=1,Mn=2,ai=0,Ss=1,tc=2,nc=3,ic=4,Ei=5;var nn=100,yu=101,Mu=102,bu=103,Su=104,wu=200,li=201,Au=202,Tu=203,sc=204,ci=205,Eu=206,Ru=207,Cu=208,Pu=209,Iu=210,Lu=211,Nu=212,Du=213,Fu=214,co=0,ho=1,uo=2,fs=3,fo=4,po=5,mo=6,go=7,zo=0,Uu=1,Ou=2,bn=0,rc=1,oc=2,ac=3,lc=4,cc=5,hc=6,uc=7;var dc=300,hi=301,Ri=302,fr=303,pr=304,vn=1e3,Gn=1001,xo=1002,et=1003,Go=1004;var fc=1005;var nt=1006,Bu=1007;var ui=1008;var Yt=1009,pc=1010,mc=1011,ws=1012,Vo=1013,Fn=1014,Rt=1015,Ct=1016,ko=1017,Ho=1018,qi=1020,gc=35902,xc=35899,vc=1021,_c=1022,Ut=1023,kn=1026,qn=1027,Ci=1028,Wo=1029,$n=1030,Xo=1031;var qo=1033,mr=33776,gr=33777,xr=33778,vr=33779,$o=35840,Yo=35841,Zo=35842,Jo=35843,Ko=36196,jo=37492,Qo=37496,ea=37488,ta=37489,_r=37490,na=37491,ia=37808,sa=37809,ra=37810,oa=37811,aa=37812,la=37813,ca=37814,ha=37815,ua=37816,da=37817,fa=37818,pa=37819,ma=37820,ga=37821,xa=36492,va=36494,_a=36495,ya=36283,Ma=36284,yr=36285,ba=36286;var Zs=2300,vo=2301,ao=2302,$l=2303,Yl=2400,Zl=2401,Jl=2402;var zu=3200;var Sa=0,Gu=1,di="",jt="srgb",Js="srgb-linear",Ks="linear",Ke="srgb";var lo=7680;var Vu=519,ku=512,Hu=513,Wu=514,yc=515,Xu=516,qu=517,Mc=518,bc=519,$u=35044;var Sc="300 es",mn=2e3,ps=2001;function Qf(n){for(let e=n.length-1;e>=0;--e)if(n[e]>=65535)return!0;return!1}var ep={Int8Array,Uint8Array,Uint8ClampedArray,Int16Array,Uint16Array,Int32Array,Uint32Array,Float32Array,Float64Array};typeof Float16Array<"u"&&(ep.Float16Array=Float16Array);function tp(n){return ArrayBuffer.isView(n)&&!(n instanceof DataView)}function js(n){return document.createElementNS("http://www.w3.org/1999/xhtml",n)}function Yu(){let n=js("canvas");return n.style.display="block",n}var Hh={},ms=null;function wc(...n){let e="THREE."+n.shift();ms?ms("log",e,...n):console.log(e,...n)}function Zu(n){let e=n[0];if(typeof e=="string"&&e.startsWith("TSL:")){let t=n[1];t&&t.isStackTrace?n[0]+=" "+t.getLocation():n[1]='Stack trace not available. Enable "THREE.Node.captureStackTrace" to capture stack traces.'}return n}function Ie(...n){n=Zu(n);let e="THREE."+n.shift();if(ms)ms("warn",e,...n);else{let t=n[0];t&&t.isStackTrace?console.warn(t.getError(e)):console.warn(e,...n)}}function Pe(...n){n=Zu(n);let e="THREE."+n.shift();if(ms)ms("error",e,...n);else{let t=n[0];t&&t.isStackTrace?console.error(t.getError(e)):console.error(e,...n)}}function Vn(...n){let e=n.join(" ");e in Hh||(Hh[e]=!0,Ie(...n))}function Ju(n,e,t){return new Promise(function(i,s){function r(){switch(n.clientWaitSync(e,n.SYNC_FLUSH_COMMANDS_BIT,0)){case n.WAIT_FAILED:s();break;case n.TIMEOUT_EXPIRED:setTimeout(r,t);break;default:i()}}setTimeout(r,t)})}var Ku={[co]:co,[uo]:mo,[fo]:fo,[fs]:po,[ho]:ho,[mo]:uo,[go]:go,[po]:fs},Hn=class{addEventListener(e,t){this._listeners===void 0&&(this._listeners={});let i=this._listeners;i[e]===void 0&&(i[e]=[]),i[e].indexOf(t)===-1&&i[e].push(t)}hasEventListener(e,t){let i=this._listeners;return i===void 0?!1:i[e]!==void 0&&i[e].indexOf(t)!==-1}removeEventListener(e,t){let i=this._listeners;if(i===void 0)return;let s=i[e];if(s!==void 0){let r=s.indexOf(t);r!==-1&&s.splice(r,1)}}dispatchEvent(e){let t=this._listeners;if(t===void 0)return;let i=t[e.type];if(i!==void 0){e.target=this;let s=i.slice(0);for(let r=0,o=s.length;r<o;r++)s[r].call(this,e);e.target=null}}},Dt=["00","01","02","03","04","05","06","07","08","09","0a","0b","0c","0d","0e","0f","10","11","12","13","14","15","16","17","18","19","1a","1b","1c","1d","1e","1f","20","21","22","23","24","25","26","27","28","29","2a","2b","2c","2d","2e","2f","30","31","32","33","34","35","36","37","38","39","3a","3b","3c","3d","3e","3f","40","41","42","43","44","45","46","47","48","49","4a","4b","4c","4d","4e","4f","50","51","52","53","54","55","56","57","58","59","5a","5b","5c","5d","5e","5f","60","61","62","63","64","65","66","67","68","69","6a","6b","6c","6d","6e","6f","70","71","72","73","74","75","76","77","78","79","7a","7b","7c","7d","7e","7f","80","81","82","83","84","85","86","87","88","89","8a","8b","8c","8d","8e","8f","90","91","92","93","94","95","96","97","98","99","9a","9b","9c","9d","9e","9f","a0","a1","a2","a3","a4","a5","a6","a7","a8","a9","aa","ab","ac","ad","ae","af","b0","b1","b2","b3","b4","b5","b6","b7","b8","b9","ba","bb","bc","bd","be","bf","c0","c1","c2","c3","c4","c5","c6","c7","c8","c9","ca","cb","cc","cd","ce","cf","d0","d1","d2","d3","d4","d5","d6","d7","d8","d9","da","db","dc","dd","de","df","e0","e1","e2","e3","e4","e5","e6","e7","e8","e9","ea","eb","ec","ed","ee","ef","f0","f1","f2","f3","f4","f5","f6","f7","f8","f9","fa","fb","fc","fd","fe","ff"];var Sl=Math.PI/180,_o=180/Math.PI;function Mr(){let n=Math.random()*4294967295|0,e=Math.random()*4294967295|0,t=Math.random()*4294967295|0,i=Math.random()*4294967295|0;return(Dt[n&255]+Dt[n>>8&255]+Dt[n>>16&255]+Dt[n>>24&255]+"-"+Dt[e&255]+Dt[e>>8&255]+"-"+Dt[e>>16&15|64]+Dt[e>>24&255]+"-"+Dt[t&63|128]+Dt[t>>8&255]+"-"+Dt[t>>16&255]+Dt[t>>24&255]+Dt[i&255]+Dt[i>>8&255]+Dt[i>>16&255]+Dt[i>>24&255]).toLowerCase()}function We(n,e,t){return Math.max(e,Math.min(t,n))}function np(n,e){return(n%e+e)%e}function wl(n,e,t){return(1-t)*n+t*e}function wa(n){return Math.pow(2,Math.floor(Math.log2(n)))}function Ac(n){switch(n.constructor){case Uint32Array:return 4294967295;case Uint16Array:return 65535;case Uint8Array:case Uint8ClampedArray:return 255;case Int32Array:return 2147483647;case Int16Array:return 32767;case Int8Array:return 127;default:return}}function ip(n,e){if(e.constructor===Float32Array||typeof Float16Array<"u"&&e.constructor===Float16Array)return n;let t=Ac(e);if(t===void 0)throw new Error("THREE.MathUtils: Invalid component type.");return Math.max(n/t,-1)}function sp(n,e){if(e.constructor===Float32Array||typeof Float16Array<"u"&&e.constructor===Float16Array)return n;let t=Ac(e);if(t===void 0)throw new Error("THREE.MathUtils: Invalid component type.");return Math.round(n*t)}var Ne=class{static{this.prototype.isVector2=!0}constructor(e=0,t=0){this.x=e,this.y=t}get width(){return this.x}set width(e){this.x=e}get height(){return this.y}set height(e){this.y=e}set(e,t){return this.x=e,this.y=t,this}setScalar(e){return this.x=e,this.y=e,this}setX(e){return this.x=e,this}setY(e){return this.y=e,this}setComponent(e,t){switch(e){case 0:this.x=t;break;case 1:this.y=t;break;default:throw new Error("THREE.Vector2: index is out of range: "+e)}return this}getComponent(e){switch(e){case 0:return this.x;case 1:return this.y;default:throw new Error("THREE.Vector2: index is out of range: "+e)}}clone(){return new this.constructor(this.x,this.y)}copy(e){return this.x=e.x,this.y=e.y,this}add(e){return this.x+=e.x,this.y+=e.y,this}addScalar(e){return this.x+=e,this.y+=e,this}addVectors(e,t){return this.x=e.x+t.x,this.y=e.y+t.y,this}addScaledVector(e,t){return this.x+=e.x*t,this.y+=e.y*t,this}sub(e){return this.x-=e.x,this.y-=e.y,this}subScalar(e){return this.x-=e,this.y-=e,this}subVectors(e,t){return this.x=e.x-t.x,this.y=e.y-t.y,this}multiply(e){return this.x*=e.x,this.y*=e.y,this}multiplyScalar(e){return this.x*=e,this.y*=e,this}divide(e){return this.x/=e.x,this.y/=e.y,this}divideScalar(e){return this.multiplyScalar(1/e)}applyMatrix3(e){let t=this.x,i=this.y,s=e.elements;return this.x=s[0]*t+s[3]*i+s[6],this.y=s[1]*t+s[4]*i+s[7],this}min(e){return this.x=Math.min(this.x,e.x),this.y=Math.min(this.y,e.y),this}max(e){return this.x=Math.max(this.x,e.x),this.y=Math.max(this.y,e.y),this}clamp(e,t){return this.x=We(this.x,e.x,t.x),this.y=We(this.y,e.y,t.y),this}clampScalar(e,t){return this.x=We(this.x,e,t),this.y=We(this.y,e,t),this}clampLength(e,t){let i=this.length();return this.divideScalar(i||1).multiplyScalar(We(i,e,t))}floor(){return this.x=Math.floor(this.x),this.y=Math.floor(this.y),this}ceil(){return this.x=Math.ceil(this.x),this.y=Math.ceil(this.y),this}round(){return this.x=Math.round(this.x),this.y=Math.round(this.y),this}roundToZero(){return this.x=Math.trunc(this.x),this.y=Math.trunc(this.y),this}negate(){return this.x=-this.x,this.y=-this.y,this}dot(e){return this.x*e.x+this.y*e.y}cross(e){return this.x*e.y-this.y*e.x}lengthSq(){return this.x*this.x+this.y*this.y}length(){return Math.sqrt(this.x*this.x+this.y*this.y)}manhattanLength(){return Math.abs(this.x)+Math.abs(this.y)}normalize(){return this.divideScalar(this.length()||1)}angle(){return Math.atan2(-this.y,-this.x)+Math.PI}angleTo(e){let t=Math.sqrt(this.lengthSq()*e.lengthSq());if(t===0)return Math.PI/2;let i=this.dot(e)/t;return Math.acos(We(i,-1,1))}distanceTo(e){return Math.sqrt(this.distanceToSquared(e))}distanceToSquared(e){let t=this.x-e.x,i=this.y-e.y;return t*t+i*i}manhattanDistanceTo(e){return Math.abs(this.x-e.x)+Math.abs(this.y-e.y)}setLength(e){return this.normalize().multiplyScalar(e)}lerp(e,t){return this.x+=(e.x-this.x)*t,this.y+=(e.y-this.y)*t,this}lerpVectors(e,t,i){return this.x=e.x+(t.x-e.x)*i,this.y=e.y+(t.y-e.y)*i,this}equals(e){return e.x===this.x&&e.y===this.y}fromArray(e,t=0){return this.x=e[t],this.y=e[t+1],this}toArray(e=[],t=0){return e[t]=this.x,e[t+1]=this.y,e}fromBufferAttribute(e,t){return this.x=e.getX(t),this.y=e.getY(t),this}rotateAround(e,t){let i=Math.cos(t),s=Math.sin(t),r=this.x-e.x,o=this.y-e.y;return this.x=r*i-o*s+e.x,this.y=r*s+o*i+e.y,this}random(){return this.x=Math.random(),this.y=Math.random(),this}*[Symbol.iterator](){yield this.x,yield this.y}},kt=class{constructor(e=0,t=0,i=0,s=1){this.isQuaternion=!0,this._x=e,this._y=t,this._z=i,this._w=s}static slerpFlat(e,t,i,s,r,o,a){let l=i[s+0],c=i[s+1],h=i[s+2],d=i[s+3],u=r[o+0],p=r[o+1],x=r[o+2],v=r[o+3];if(d!==v||l!==u||c!==p||h!==x){let m=l*u+c*p+h*x+d*v;m<0&&(u=-u,p=-p,x=-x,v=-v,m=-m);let f=1-a;if(m<.9995){let M=Math.acos(m),T=Math.sin(M);f=Math.sin(f*M)/T,a=Math.sin(a*M)/T,l=l*f+u*a,c=c*f+p*a,h=h*f+x*a,d=d*f+v*a}else{l=l*f+u*a,c=c*f+p*a,h=h*f+x*a,d=d*f+v*a;let M=1/Math.sqrt(l*l+c*c+h*h+d*d);l*=M,c*=M,h*=M,d*=M}}e[t]=l,e[t+1]=c,e[t+2]=h,e[t+3]=d}static multiplyQuaternionsFlat(e,t,i,s,r,o){let a=i[s],l=i[s+1],c=i[s+2],h=i[s+3],d=r[o],u=r[o+1],p=r[o+2],x=r[o+3];return e[t]=a*x+h*d+l*p-c*u,e[t+1]=l*x+h*u+c*d-a*p,e[t+2]=c*x+h*p+a*u-l*d,e[t+3]=h*x-a*d-l*u-c*p,e}get x(){return this._x}set x(e){this._x=e,this._onChangeCallback()}get y(){return this._y}set y(e){this._y=e,this._onChangeCallback()}get z(){return this._z}set z(e){this._z=e,this._onChangeCallback()}get w(){return this._w}set w(e){this._w=e,this._onChangeCallback()}set(e,t,i,s){return this._x=e,this._y=t,this._z=i,this._w=s,this._onChangeCallback(),this}clone(){return new this.constructor(this._x,this._y,this._z,this._w)}copy(e){return this._x=e.x,this._y=e.y,this._z=e.z,this._w=e.w,this._onChangeCallback(),this}setFromEuler(e,t=!0){let i=e._x,s=e._y,r=e._z,o=e._order,a=Math.cos,l=Math.sin,c=a(i/2),h=a(s/2),d=a(r/2),u=l(i/2),p=l(s/2),x=l(r/2);switch(o){case"XYZ":this._x=u*h*d+c*p*x,this._y=c*p*d-u*h*x,this._z=c*h*x+u*p*d,this._w=c*h*d-u*p*x;break;case"YXZ":this._x=u*h*d+c*p*x,this._y=c*p*d-u*h*x,this._z=c*h*x-u*p*d,this._w=c*h*d+u*p*x;break;case"ZXY":this._x=u*h*d-c*p*x,this._y=c*p*d+u*h*x,this._z=c*h*x+u*p*d,this._w=c*h*d-u*p*x;break;case"ZYX":this._x=u*h*d-c*p*x,this._y=c*p*d+u*h*x,this._z=c*h*x-u*p*d,this._w=c*h*d+u*p*x;break;case"YZX":this._x=u*h*d+c*p*x,this._y=c*p*d+u*h*x,this._z=c*h*x-u*p*d,this._w=c*h*d-u*p*x;break;case"XZY":this._x=u*h*d-c*p*x,this._y=c*p*d-u*h*x,this._z=c*h*x+u*p*d,this._w=c*h*d+u*p*x;break;default:Ie("Quaternion: .setFromEuler() encountered an unknown order: "+o)}return t===!0&&this._onChangeCallback(),this}setFromAxisAngle(e,t){let i=t/2,s=Math.sin(i);return this._x=e.x*s,this._y=e.y*s,this._z=e.z*s,this._w=Math.cos(i),this._onChangeCallback(),this}setFromRotationMatrix(e){let t=e.elements,i=t[0],s=t[4],r=t[8],o=t[1],a=t[5],l=t[9],c=t[2],h=t[6],d=t[10],u=i+a+d;if(u>0){let p=.5/Math.sqrt(u+1);this._w=.25/p,this._x=(h-l)*p,this._y=(r-c)*p,this._z=(o-s)*p}else if(i>a&&i>d){let p=2*Math.sqrt(1+i-a-d);this._w=(h-l)/p,this._x=.25*p,this._y=(s+o)/p,this._z=(r+c)/p}else if(a>d){let p=2*Math.sqrt(1+a-i-d);this._w=(r-c)/p,this._x=(s+o)/p,this._y=.25*p,this._z=(l+h)/p}else{let p=2*Math.sqrt(1+d-i-a);this._w=(o-s)/p,this._x=(r+c)/p,this._y=(l+h)/p,this._z=.25*p}return this._onChangeCallback(),this}setFromUnitVectors(e,t){let i=e.dot(t)+1;return i<1e-8?(i=0,Math.abs(e.x)>Math.abs(e.z)?(this._x=-e.y,this._y=e.x,this._z=0,this._w=i):(this._x=0,this._y=-e.z,this._z=e.y,this._w=i)):(this._x=e.y*t.z-e.z*t.y,this._y=e.z*t.x-e.x*t.z,this._z=e.x*t.y-e.y*t.x,this._w=i),this.normalize()}angleTo(e){return 2*Math.acos(Math.abs(We(this.dot(e),-1,1)))}rotateTowards(e,t){let i=this.angleTo(e);if(i===0)return this;let s=Math.min(1,t/i);return this.slerp(e,s),this}identity(){return this.set(0,0,0,1)}invert(){return this.conjugate()}conjugate(){return this._x*=-1,this._y*=-1,this._z*=-1,this._onChangeCallback(),this}dot(e){return this._x*e._x+this._y*e._y+this._z*e._z+this._w*e._w}lengthSq(){return this._x*this._x+this._y*this._y+this._z*this._z+this._w*this._w}length(){return Math.sqrt(this._x*this._x+this._y*this._y+this._z*this._z+this._w*this._w)}normalize(){let e=this.length();return e===0?(this._x=0,this._y=0,this._z=0,this._w=1):(e=1/e,this._x=this._x*e,this._y=this._y*e,this._z=this._z*e,this._w=this._w*e),this._onChangeCallback(),this}multiply(e){return this.multiplyQuaternions(this,e)}premultiply(e){return this.multiplyQuaternions(e,this)}multiplyQuaternions(e,t){let i=e._x,s=e._y,r=e._z,o=e._w,a=t._x,l=t._y,c=t._z,h=t._w;return this._x=i*h+o*a+s*c-r*l,this._y=s*h+o*l+r*a-i*c,this._z=r*h+o*c+i*l-s*a,this._w=o*h-i*a-s*l-r*c,this._onChangeCallback(),this}slerp(e,t){let i=e._x,s=e._y,r=e._z,o=e._w,a=this.dot(e);a<0&&(i=-i,s=-s,r=-r,o=-o,a=-a);let l=1-t;if(a<.9995){let c=Math.acos(a),h=Math.sin(c);l=Math.sin(l*c)/h,t=Math.sin(t*c)/h,this._x=this._x*l+i*t,this._y=this._y*l+s*t,this._z=this._z*l+r*t,this._w=this._w*l+o*t,this._onChangeCallback()}else this._x=this._x*l+i*t,this._y=this._y*l+s*t,this._z=this._z*l+r*t,this._w=this._w*l+o*t,this.normalize();return this}slerpQuaternions(e,t,i){return this.copy(e).slerp(t,i)}random(){let e=2*Math.PI*Math.random(),t=2*Math.PI*Math.random(),i=Math.random(),s=Math.sqrt(1-i),r=Math.sqrt(i);return this.set(s*Math.sin(e),s*Math.cos(e),r*Math.sin(t),r*Math.cos(t))}equals(e){return e._x===this._x&&e._y===this._y&&e._z===this._z&&e._w===this._w}fromArray(e,t=0){return this._x=e[t],this._y=e[t+1],this._z=e[t+2],this._w=e[t+3],this._onChangeCallback(),this}toArray(e=[],t=0){return e[t]=this._x,e[t+1]=this._y,e[t+2]=this._z,e[t+3]=this._w,e}fromBufferAttribute(e,t){return this._x=e.getX(t),this._y=e.getY(t),this._z=e.getZ(t),this._w=e.getW(t),this._onChangeCallback(),this}toJSON(){return this.toArray()}_onChange(e){return this._onChangeCallback=e,this}_onChangeCallback(){}*[Symbol.iterator](){yield this._x,yield this._y,yield this._z,yield this._w}},D=class{static{this.prototype.isVector3=!0}constructor(e=0,t=0,i=0){this.x=e,this.y=t,this.z=i}set(e,t,i){return i===void 0&&(i=this.z),this.x=e,this.y=t,this.z=i,this}setScalar(e){return this.x=e,this.y=e,this.z=e,this}setX(e){return this.x=e,this}setY(e){return this.y=e,this}setZ(e){return this.z=e,this}setComponent(e,t){switch(e){case 0:this.x=t;break;case 1:this.y=t;break;case 2:this.z=t;break;default:throw new Error("THREE.Vector3: index is out of range: "+e)}return this}getComponent(e){switch(e){case 0:return this.x;case 1:return this.y;case 2:return this.z;default:throw new Error("THREE.Vector3: index is out of range: "+e)}}clone(){return new this.constructor(this.x,this.y,this.z)}copy(e){return this.x=e.x,this.y=e.y,this.z=e.z,this}add(e){return this.x+=e.x,this.y+=e.y,this.z+=e.z,this}addScalar(e){return this.x+=e,this.y+=e,this.z+=e,this}addVectors(e,t){return this.x=e.x+t.x,this.y=e.y+t.y,this.z=e.z+t.z,this}addScaledVector(e,t){return this.x+=e.x*t,this.y+=e.y*t,this.z+=e.z*t,this}sub(e){return this.x-=e.x,this.y-=e.y,this.z-=e.z,this}subScalar(e){return this.x-=e,this.y-=e,this.z-=e,this}subVectors(e,t){return this.x=e.x-t.x,this.y=e.y-t.y,this.z=e.z-t.z,this}multiply(e){return this.x*=e.x,this.y*=e.y,this.z*=e.z,this}multiplyScalar(e){return this.x*=e,this.y*=e,this.z*=e,this}multiplyVectors(e,t){return this.x=e.x*t.x,this.y=e.y*t.y,this.z=e.z*t.z,this}applyEuler(e){return this.applyQuaternion(Wh.setFromEuler(e))}applyAxisAngle(e,t){return this.applyQuaternion(Wh.setFromAxisAngle(e,t))}applyMatrix3(e){let t=this.x,i=this.y,s=this.z,r=e.elements;return this.x=r[0]*t+r[3]*i+r[6]*s,this.y=r[1]*t+r[4]*i+r[7]*s,this.z=r[2]*t+r[5]*i+r[8]*s,this}applyNormalMatrix(e){return this.applyMatrix3(e).normalize()}applyMatrix4(e){let t=this.x,i=this.y,s=this.z,r=e.elements,o=1/(r[3]*t+r[7]*i+r[11]*s+r[15]);return this.x=(r[0]*t+r[4]*i+r[8]*s+r[12])*o,this.y=(r[1]*t+r[5]*i+r[9]*s+r[13])*o,this.z=(r[2]*t+r[6]*i+r[10]*s+r[14])*o,this}applyQuaternion(e){let t=this.x,i=this.y,s=this.z,r=e.x,o=e.y,a=e.z,l=e.w,c=2*(o*s-a*i),h=2*(a*t-r*s),d=2*(r*i-o*t);return this.x=t+l*c+o*d-a*h,this.y=i+l*h+a*c-r*d,this.z=s+l*d+r*h-o*c,this}project(e){return this.applyMatrix4(e.matrixWorldInverse).applyMatrix4(e.projectionMatrix)}unproject(e){return this.applyMatrix4(e.projectionMatrixInverse).applyMatrix4(e.matrixWorld)}transformDirection(e){let t=this.x,i=this.y,s=this.z,r=e.elements;return this.x=r[0]*t+r[4]*i+r[8]*s,this.y=r[1]*t+r[5]*i+r[9]*s,this.z=r[2]*t+r[6]*i+r[10]*s,this.normalize()}divide(e){return this.x/=e.x,this.y/=e.y,this.z/=e.z,this}divideScalar(e){return this.multiplyScalar(1/e)}min(e){return this.x=Math.min(this.x,e.x),this.y=Math.min(this.y,e.y),this.z=Math.min(this.z,e.z),this}max(e){return this.x=Math.max(this.x,e.x),this.y=Math.max(this.y,e.y),this.z=Math.max(this.z,e.z),this}clamp(e,t){return this.x=We(this.x,e.x,t.x),this.y=We(this.y,e.y,t.y),this.z=We(this.z,e.z,t.z),this}clampScalar(e,t){return this.x=We(this.x,e,t),this.y=We(this.y,e,t),this.z=We(this.z,e,t),this}clampLength(e,t){let i=this.length();return this.divideScalar(i||1).multiplyScalar(We(i,e,t))}floor(){return this.x=Math.floor(this.x),this.y=Math.floor(this.y),this.z=Math.floor(this.z),this}ceil(){return this.x=Math.ceil(this.x),this.y=Math.ceil(this.y),this.z=Math.ceil(this.z),this}round(){return this.x=Math.round(this.x),this.y=Math.round(this.y),this.z=Math.round(this.z),this}roundToZero(){return this.x=Math.trunc(this.x),this.y=Math.trunc(this.y),this.z=Math.trunc(this.z),this}negate(){return this.x=-this.x,this.y=-this.y,this.z=-this.z,this}dot(e){return this.x*e.x+this.y*e.y+this.z*e.z}lengthSq(){return this.x*this.x+this.y*this.y+this.z*this.z}length(){return Math.sqrt(this.x*this.x+this.y*this.y+this.z*this.z)}manhattanLength(){return Math.abs(this.x)+Math.abs(this.y)+Math.abs(this.z)}normalize(){return this.divideScalar(this.length()||1)}setLength(e){return this.normalize().multiplyScalar(e)}lerp(e,t){return this.x+=(e.x-this.x)*t,this.y+=(e.y-this.y)*t,this.z+=(e.z-this.z)*t,this}lerpVectors(e,t,i){return this.x=e.x+(t.x-e.x)*i,this.y=e.y+(t.y-e.y)*i,this.z=e.z+(t.z-e.z)*i,this}cross(e){return this.crossVectors(this,e)}crossVectors(e,t){let i=e.x,s=e.y,r=e.z,o=t.x,a=t.y,l=t.z;return this.x=s*l-r*a,this.y=r*o-i*l,this.z=i*a-s*o,this}projectOnVector(e){let t=e.lengthSq();if(t===0)return this.set(0,0,0);let i=e.dot(this)/t;return this.copy(e).multiplyScalar(i)}projectOnPlane(e){return Al.copy(this).projectOnVector(e),this.sub(Al)}reflect(e){return this.sub(Al.copy(e).multiplyScalar(2*this.dot(e)))}angleTo(e){let t=Math.sqrt(this.lengthSq()*e.lengthSq());if(t===0)return Math.PI/2;let i=this.dot(e)/t;return Math.acos(We(i,-1,1))}distanceTo(e){return Math.sqrt(this.distanceToSquared(e))}distanceToSquared(e){let t=this.x-e.x,i=this.y-e.y,s=this.z-e.z;return t*t+i*i+s*s}manhattanDistanceTo(e){return Math.abs(this.x-e.x)+Math.abs(this.y-e.y)+Math.abs(this.z-e.z)}setFromSpherical(e){return this.setFromSphericalCoords(e.radius,e.phi,e.theta)}setFromSphericalCoords(e,t,i){let s=Math.sin(t)*e;return this.x=s*Math.sin(i),this.y=Math.cos(t)*e,this.z=s*Math.cos(i),this}setFromCylindrical(e){return this.setFromCylindricalCoords(e.radius,e.theta,e.y)}setFromCylindricalCoords(e,t,i){return this.x=e*Math.sin(t),this.y=i,this.z=e*Math.cos(t),this}setFromMatrixPosition(e){let t=e.elements;return this.x=t[12],this.y=t[13],this.z=t[14],this}setFromMatrixScale(e){let t=this.setFromMatrixColumn(e,0).length(),i=this.setFromMatrixColumn(e,1).length(),s=this.setFromMatrixColumn(e,2).length();return this.x=t,this.y=i,this.z=s,this}setFromMatrixColumn(e,t){return this.fromArray(e.elements,t*4)}setFromMatrix3Column(e,t){return this.fromArray(e.elements,t*3)}setFromEuler(e){return this.x=e._x,this.y=e._y,this.z=e._z,this}setFromColor(e){return this.x=e.r,this.y=e.g,this.z=e.b,this}equals(e){return e.x===this.x&&e.y===this.y&&e.z===this.z}fromArray(e,t=0){return this.x=e[t],this.y=e[t+1],this.z=e[t+2],this}toArray(e=[],t=0){return e[t]=this.x,e[t+1]=this.y,e[t+2]=this.z,e}fromBufferAttribute(e,t){return this.x=e.getX(t),this.y=e.getY(t),this.z=e.getZ(t),this}random(){return this.x=Math.random(),this.y=Math.random(),this.z=Math.random(),this}randomDirection(){let e=Math.random()*Math.PI*2,t=Math.random()*2-1,i=Math.sqrt(1-t*t);return this.x=i*Math.cos(e),this.y=t,this.z=i*Math.sin(e),this}*[Symbol.iterator](){yield this.x,yield this.y,yield this.z}},Al=new D,Wh=new kt,De=class{static{this.prototype.isMatrix3=!0}constructor(e,t,i,s,r,o,a,l,c){this.elements=[1,0,0,0,1,0,0,0,1],e!==void 0&&this.set(e,t,i,s,r,o,a,l,c)}set(e,t,i,s,r,o,a,l,c){let h=this.elements;return h[0]=e,h[1]=s,h[2]=a,h[3]=t,h[4]=r,h[5]=l,h[6]=i,h[7]=o,h[8]=c,this}identity(){return this.set(1,0,0,0,1,0,0,0,1),this}copy(e){let t=this.elements,i=e.elements;return t[0]=i[0],t[1]=i[1],t[2]=i[2],t[3]=i[3],t[4]=i[4],t[5]=i[5],t[6]=i[6],t[7]=i[7],t[8]=i[8],this}extractBasis(e,t,i){return e.setFromMatrix3Column(this,0),t.setFromMatrix3Column(this,1),i.setFromMatrix3Column(this,2),this}setFromMatrix4(e){let t=e.elements;return this.set(t[0],t[4],t[8],t[1],t[5],t[9],t[2],t[6],t[10]),this}multiply(e){return this.multiplyMatrices(this,e)}premultiply(e){return this.multiplyMatrices(e,this)}multiplyMatrices(e,t){let i=e.elements,s=t.elements,r=this.elements,o=i[0],a=i[3],l=i[6],c=i[1],h=i[4],d=i[7],u=i[2],p=i[5],x=i[8],v=s[0],m=s[3],f=s[6],M=s[1],T=s[4],w=s[7],E=s[2],b=s[5],g=s[8];return r[0]=o*v+a*M+l*E,r[3]=o*m+a*T+l*b,r[6]=o*f+a*w+l*g,r[1]=c*v+h*M+d*E,r[4]=c*m+h*T+d*b,r[7]=c*f+h*w+d*g,r[2]=u*v+p*M+x*E,r[5]=u*m+p*T+x*b,r[8]=u*f+p*w+x*g,this}multiplyScalar(e){let t=this.elements;return t[0]*=e,t[3]*=e,t[6]*=e,t[1]*=e,t[4]*=e,t[7]*=e,t[2]*=e,t[5]*=e,t[8]*=e,this}determinant(){let e=this.elements,t=e[0],i=e[1],s=e[2],r=e[3],o=e[4],a=e[5],l=e[6],c=e[7],h=e[8];return t*o*h-t*a*c-i*r*h+i*a*l+s*r*c-s*o*l}invert(){let e=this.elements,t=e[0],i=e[1],s=e[2],r=e[3],o=e[4],a=e[5],l=e[6],c=e[7],h=e[8],d=h*o-a*c,u=a*l-h*r,p=c*r-o*l,x=t*d+i*u+s*p;if(x===0)return this.set(0,0,0,0,0,0,0,0,0);let v=1/x;return e[0]=d*v,e[1]=(s*c-h*i)*v,e[2]=(a*i-s*o)*v,e[3]=u*v,e[4]=(h*t-s*l)*v,e[5]=(s*r-a*t)*v,e[6]=p*v,e[7]=(i*l-c*t)*v,e[8]=(o*t-i*r)*v,this}transpose(){let e,t=this.elements;return e=t[1],t[1]=t[3],t[3]=e,e=t[2],t[2]=t[6],t[6]=e,e=t[5],t[5]=t[7],t[7]=e,this}getNormalMatrix(e){return this.setFromMatrix4(e).invert().transpose()}transposeIntoArray(e){let t=this.elements;return e[0]=t[0],e[1]=t[3],e[2]=t[6],e[3]=t[1],e[4]=t[4],e[5]=t[7],e[6]=t[2],e[7]=t[5],e[8]=t[8],this}setUvTransform(e,t,i,s,r,o,a){let l=Math.cos(r),c=Math.sin(r);return this.set(i*l,i*c,-i*(l*o+c*a)+o+e,-s*c,s*l,-s*(-c*o+l*a)+a+t,0,0,1),this}scale(e,t){return Vn("Matrix3: .scale() is deprecated. Use .makeScale() instead."),this.premultiply(Tl.makeScale(e,t)),this}rotate(e){return Vn("Matrix3: .rotate() is deprecated. Use .makeRotation() instead."),this.premultiply(Tl.makeRotation(-e)),this}translate(e,t){return Vn("Matrix3: .translate() is deprecated. Use .makeTranslation() instead."),this.premultiply(Tl.makeTranslation(e,t)),this}makeTranslation(e,t){return e.isVector2?this.set(1,0,e.x,0,1,e.y,0,0,1):this.set(1,0,e,0,1,t,0,0,1),this}makeRotation(e){let t=Math.cos(e),i=Math.sin(e);return this.set(t,-i,0,i,t,0,0,0,1),this}makeScale(e,t){return this.set(e,0,0,0,t,0,0,0,1),this}equals(e){let t=this.elements,i=e.elements;for(let s=0;s<9;s++)if(t[s]!==i[s])return!1;return!0}fromArray(e,t=0){for(let i=0;i<9;i++)this.elements[i]=e[i+t];return this}toArray(e=[],t=0){let i=this.elements;return e[t]=i[0],e[t+1]=i[1],e[t+2]=i[2],e[t+3]=i[3],e[t+4]=i[4],e[t+5]=i[5],e[t+6]=i[6],e[t+7]=i[7],e[t+8]=i[8],e}clone(){return new this.constructor().fromArray(this.elements)}},Tl=new De,Xh=new De().set(.4123908,.3575843,.1804808,.212639,.7151687,.0721923,.0193308,.1191948,.9505322),qh=new De().set(3.2409699,-1.5373832,-.4986108,-.9692436,1.8759675,.0415551,.0556301,-.203977,1.0569715);function rp(){let n={enabled:!0,workingColorSpace:Js,spaces:{},convert:function(s,r,o){return this.enabled===!1||r===o||!r||!o||(this.spaces[r].transfer===Ke&&(s.r=oi(s.r),s.g=oi(s.g),s.b=oi(s.b)),this.spaces[r].primaries!==this.spaces[o].primaries&&(s.applyMatrix3(this.spaces[r].toXYZ),s.applyMatrix3(this.spaces[o].fromXYZ)),this.spaces[o].transfer===Ke&&(s.r=ds(s.r),s.g=ds(s.g),s.b=ds(s.b))),s},workingToColorSpace:function(s,r){return this.convert(s,this.workingColorSpace,r)},colorSpaceToWorking:function(s,r){return this.convert(s,r,this.workingColorSpace)},getPrimaries:function(s){return this.spaces[s].primaries},getTransfer:function(s){return s===di?Ks:this.spaces[s].transfer},getToneMappingMode:function(s){return this.spaces[s].outputColorSpaceConfig.toneMappingMode||"standard"},getLuminanceCoefficients:function(s,r=this.workingColorSpace){return s.fromArray(this.spaces[r].luminanceCoefficients)},define:function(s){Object.assign(this.spaces,s)},_getMatrix:function(s,r,o){return s.copy(this.spaces[o].fromXYZ).multiply(this.spaces[r].toXYZ)},_getDrawingBufferColorSpace:function(s){return this.spaces[s].outputColorSpaceConfig.drawingBufferColorSpace},_getUnpackColorSpace:function(s=this.workingColorSpace){return this.spaces[s].workingColorSpaceConfig.unpackColorSpace}},e=[.64,.33,.3,.6,.15,.06],t=[.2126,.7152,.0722],i=[.3127,.329];return n.define({[Js]:{primaries:e,whitePoint:i,transfer:Ks,toXYZ:Xh,fromXYZ:qh,luminanceCoefficients:t,workingColorSpaceConfig:{unpackColorSpace:jt},outputColorSpaceConfig:{drawingBufferColorSpace:jt}},[jt]:{primaries:e,whitePoint:i,transfer:Ke,toXYZ:Xh,fromXYZ:qh,luminanceCoefficients:t,outputColorSpaceConfig:{drawingBufferColorSpace:jt}}}),n}var $e=rp();function oi(n){return n<.04045?n*.0773993808:Math.pow(n*.9478672986+.0521327014,2.4)}function ds(n){return n<.0031308?n*12.92:1.055*Math.pow(n,.41666)-.055}var ji,yo=class{static getDataURL(e,t="image/png"){if(/^data:/i.test(e.src)||typeof HTMLCanvasElement>"u")return e.src;let i;if(e instanceof HTMLCanvasElement)i=e;else{ji===void 0&&(ji=js("canvas")),ji.width=e.width,ji.height=e.height;let s=ji.getContext("2d");e instanceof ImageData?s.putImageData(e,0,0):s.drawImage(e,0,0,e.width,e.height),i=ji}return i.toDataURL(t)}static sRGBToLinear(e){if(typeof HTMLImageElement<"u"&&e instanceof HTMLImageElement||typeof HTMLCanvasElement<"u"&&e instanceof HTMLCanvasElement||typeof ImageBitmap<"u"&&e instanceof ImageBitmap){let t=js("canvas");t.width=e.width,t.height=e.height;let i=t.getContext("2d");i.drawImage(e,0,0,e.width,e.height);let s=i.getImageData(0,0,e.width,e.height),r=s.data;for(let o=0;o<r.length;o++)r[o]=oi(r[o]/255)*255;return i.putImageData(s,0,0),t}else if(e.data){let t=e.data.slice(0);for(let i=0;i<t.length;i++)t instanceof Uint8Array||t instanceof Uint8ClampedArray?t[i]=Math.floor(oi(t[i]/255)*255):t[i]=oi(t[i]);return{data:t,width:e.width,height:e.height}}else return Ie("ImageUtils.sRGBToLinear(): Unsupported image type. No color space conversion applied."),e}},op=0,gs=class{constructor(e=null){this.isTextureSource=!0,Object.defineProperty(this,"id",{value:op++}),this.uuid=Mr(),this.data=e,this.dataReady=!0,this.version=0}getSize(e){let t=this.data;return typeof HTMLVideoElement<"u"&&t instanceof HTMLVideoElement?e.set(t.videoWidth,t.videoHeight,0):typeof VideoFrame<"u"&&t instanceof VideoFrame?e.set(t.displayWidth,t.displayHeight,0):t!==null?e.set(t.width||0,t.height||0,t.depth||0):e.set(0,0,0),e}set needsUpdate(e){e===!0&&this.version++}toJSON(e){let t=e===void 0||typeof e=="string";if(!t&&e.images[this.uuid]!==void 0)return e.images[this.uuid];let i={uuid:this.uuid,url:""},s=this.data;if(s!==null){let r;if(Array.isArray(s)){r=[];for(let o=0,a=s.length;o<a;o++)s[o].isDataTexture?r.push(El(s[o].image)):r.push(El(s[o]))}else r=El(s);i.url=r}return t||(e.images[this.uuid]=i),i}};function El(n){return typeof HTMLImageElement<"u"&&n instanceof HTMLImageElement||typeof HTMLCanvasElement<"u"&&n instanceof HTMLCanvasElement||typeof ImageBitmap<"u"&&n instanceof ImageBitmap?yo.getDataURL(n):n.data?{data:Array.from(n.data),width:n.width,height:n.height,type:n.data.constructor.name}:(Ie("Texture: Unable to serialize Texture."),{})}var ap=0,Rl=new D,qt=class n extends Hn{constructor(e=n.DEFAULT_IMAGE,t=n.DEFAULT_MAPPING,i=Gn,s=Gn,r=nt,o=ui,a=Ut,l=Yt,c=n.DEFAULT_ANISOTROPY,h=di){super(),this.isTexture=!0,Object.defineProperty(this,"id",{value:ap++}),this.uuid=Mr(),this.name="",this.source=new gs(e),this.mipmaps=[],this.mapping=t,this.channel=0,this.wrapS=i,this.wrapT=s,this.magFilter=r,this.minFilter=o,this.anisotropy=c,this.format=a,this.internalFormat=null,this.type=l,this.offset=new Ne(0,0),this.repeat=new Ne(1,1),this.center=new Ne(0,0),this.rotation=0,this.matrixAutoUpdate=!0,this.matrix=new De,this.generateMipmaps=!0,this.mipmapsAutoUpdate=!0,this.premultiplyAlpha=!1,this.flipY=!0,this.unpackAlignment=4,this.colorSpace=h,this.userData={},this.updateRanges=[],this.version=0,this.onUpdate=null,this.renderTarget=null,this.isRenderTargetTexture=!1,this.isArrayTexture=!!(e&&e.depth&&e.depth>1),this.pmremVersion=0,this.isPMREMTexture=!1,this.normalized=!1}get width(){return this.source.getSize(Rl).x}get height(){return this.source.getSize(Rl).y}get depth(){return this.source.getSize(Rl).z}get image(){return this.source.data}set image(e){this.source.data=e}updateMatrix(){this.matrix.setUvTransform(this.offset.x,this.offset.y,this.repeat.x,this.repeat.y,this.rotation,this.center.x,this.center.y)}addUpdateRange(e,t){this.updateRanges.push({start:e,count:t})}clearUpdateRanges(){this.updateRanges.length=0}clone(){return new this.constructor().copy(this)}copy(e){return this.name=e.name,this.source=e.source,this.mipmaps=e.mipmaps.slice(0),this.mapping=e.mapping,this.channel=e.channel,this.wrapS=e.wrapS,this.wrapT=e.wrapT,this.magFilter=e.magFilter,this.minFilter=e.minFilter,this.anisotropy=e.anisotropy,this.format=e.format,this.internalFormat=e.internalFormat,this.type=e.type,this.normalized=e.normalized,this.offset.copy(e.offset),this.repeat.copy(e.repeat),this.center.copy(e.center),this.rotation=e.rotation,this.matrixAutoUpdate=e.matrixAutoUpdate,this.matrix.copy(e.matrix),this.generateMipmaps=e.generateMipmaps,this.mipmapsAutoUpdate=e.mipmapsAutoUpdate,this.premultiplyAlpha=e.premultiplyAlpha,this.flipY=e.flipY,this.unpackAlignment=e.unpackAlignment,this.colorSpace=e.colorSpace,this.renderTarget=e.renderTarget,this.isRenderTargetTexture=e.isRenderTargetTexture,this.isPMREMTexture=e.isPMREMTexture,this.isArrayTexture=e.isArrayTexture,this.userData=JSON.parse(JSON.stringify(e.userData)),this.needsUpdate=!0,this}setValues(e){for(let t in e){let i=e[t];if(i===void 0){Ie(`Texture.setValues(): parameter '${t}' has value of undefined.`);continue}let s=this[t];if(s===void 0){Ie(`Texture.setValues(): property '${t}' does not exist.`);continue}s&&i&&s.isVector2&&i.isVector2||s&&i&&s.isVector3&&i.isVector3||s&&i&&s.isMatrix3&&i.isMatrix3?s.copy(i):this[t]=i}}toJSON(e){let t=e===void 0||typeof e=="string";if(!t&&e.textures[this.uuid]!==void 0)return e.textures[this.uuid];let i={metadata:{version:4.7,type:"Texture",generator:"Texture.toJSON"},uuid:this.uuid,name:this.name,image:this.source.toJSON(e).uuid,mapping:this.mapping,channel:this.channel,repeat:[this.repeat.x,this.repeat.y],offset:[this.offset.x,this.offset.y],center:[this.center.x,this.center.y],rotation:this.rotation,wrap:[this.wrapS,this.wrapT],format:this.format,internalFormat:this.internalFormat,type:this.type,normalized:this.normalized,colorSpace:this.colorSpace,minFilter:this.minFilter,magFilter:this.magFilter,anisotropy:this.anisotropy,flipY:this.flipY,generateMipmaps:this.generateMipmaps,mipmapsAutoUpdate:this.mipmapsAutoUpdate,premultiplyAlpha:this.premultiplyAlpha,unpackAlignment:this.unpackAlignment};return Object.keys(this.userData).length>0&&(i.userData=this.userData),t||(e.textures[this.uuid]=i),i}dispose(){this.dispatchEvent({type:"dispose"})}transformUv(e){if(this.mapping!==dc)return e;if(e.applyMatrix3(this.matrix),e.x<0||e.x>1)switch(this.wrapS){case vn:e.x=e.x-Math.floor(e.x);break;case Gn:e.x=e.x<0?0:1;break;case xo:Math.abs(Math.floor(e.x)%2)===1?e.x=Math.ceil(e.x)-e.x:e.x=e.x-Math.floor(e.x);break}if(e.y<0||e.y>1)switch(this.wrapT){case vn:e.y=e.y-Math.floor(e.y);break;case Gn:e.y=e.y<0?0:1;break;case xo:Math.abs(Math.floor(e.y)%2)===1?e.y=Math.ceil(e.y)-e.y:e.y=e.y-Math.floor(e.y);break}return this.flipY&&(e.y=1-e.y),e}set needsUpdate(e){e===!0&&(this.version++,this.source.needsUpdate=!0)}set needsPMREMUpdate(e){e===!0&&this.pmremVersion++}};qt.DEFAULT_IMAGE=null;qt.DEFAULT_MAPPING=dc;qt.DEFAULT_ANISOTROPY=1;var Ze=class{static{this.prototype.isVector4=!0}constructor(e=0,t=0,i=0,s=1){this.x=e,this.y=t,this.z=i,this.w=s}get width(){return this.z}set width(e){this.z=e}get height(){return this.w}set height(e){this.w=e}set(e,t,i,s){return this.x=e,this.y=t,this.z=i,this.w=s,this}setScalar(e){return this.x=e,this.y=e,this.z=e,this.w=e,this}setX(e){return this.x=e,this}setY(e){return this.y=e,this}setZ(e){return this.z=e,this}setW(e){return this.w=e,this}setComponent(e,t){switch(e){case 0:this.x=t;break;case 1:this.y=t;break;case 2:this.z=t;break;case 3:this.w=t;break;default:throw new Error("THREE.Vector4: index is out of range: "+e)}return this}getComponent(e){switch(e){case 0:return this.x;case 1:return this.y;case 2:return this.z;case 3:return this.w;default:throw new Error("THREE.Vector4: index is out of range: "+e)}}clone(){return new this.constructor(this.x,this.y,this.z,this.w)}copy(e){return this.x=e.x,this.y=e.y,this.z=e.z,this.w=e.w!==void 0?e.w:1,this}add(e){return this.x+=e.x,this.y+=e.y,this.z+=e.z,this.w+=e.w,this}addScalar(e){return this.x+=e,this.y+=e,this.z+=e,this.w+=e,this}addVectors(e,t){return this.x=e.x+t.x,this.y=e.y+t.y,this.z=e.z+t.z,this.w=e.w+t.w,this}addScaledVector(e,t){return this.x+=e.x*t,this.y+=e.y*t,this.z+=e.z*t,this.w+=e.w*t,this}sub(e){return this.x-=e.x,this.y-=e.y,this.z-=e.z,this.w-=e.w,this}subScalar(e){return this.x-=e,this.y-=e,this.z-=e,this.w-=e,this}subVectors(e,t){return this.x=e.x-t.x,this.y=e.y-t.y,this.z=e.z-t.z,this.w=e.w-t.w,this}multiply(e){return this.x*=e.x,this.y*=e.y,this.z*=e.z,this.w*=e.w,this}multiplyScalar(e){return this.x*=e,this.y*=e,this.z*=e,this.w*=e,this}applyMatrix4(e){let t=this.x,i=this.y,s=this.z,r=this.w,o=e.elements;return this.x=o[0]*t+o[4]*i+o[8]*s+o[12]*r,this.y=o[1]*t+o[5]*i+o[9]*s+o[13]*r,this.z=o[2]*t+o[6]*i+o[10]*s+o[14]*r,this.w=o[3]*t+o[7]*i+o[11]*s+o[15]*r,this}divide(e){return this.x/=e.x,this.y/=e.y,this.z/=e.z,this.w/=e.w,this}divideScalar(e){return this.multiplyScalar(1/e)}setAxisAngleFromQuaternion(e){let t=We(e.w,-1,1);this.w=2*Math.acos(t);let i=Math.sqrt(1-t*t);return i<1e-4?(this.x=1,this.y=0,this.z=0):(this.x=e.x/i,this.y=e.y/i,this.z=e.z/i),this}setAxisAngleFromRotationMatrix(e){let t,i,s,r,l=e.elements,c=l[0],h=l[4],d=l[8],u=l[1],p=l[5],x=l[9],v=l[2],m=l[6],f=l[10];if(Math.abs(h-u)<.01&&Math.abs(d-v)<.01&&Math.abs(x-m)<.01){if(Math.abs(h+u)<.1&&Math.abs(d+v)<.1&&Math.abs(x+m)<.1&&Math.abs(c+p+f-3)<.1)return this.set(1,0,0,0),this;t=Math.PI;let T=(c+1)/2,w=(p+1)/2,E=(f+1)/2,b=(h+u)/4,g=(d+v)/4,S=(x+m)/4;return T>w&&T>E?T<.01?(i=0,s=.707106781,r=.707106781):(i=Math.sqrt(T),s=b/i,r=g/i):w>E?w<.01?(i=.707106781,s=0,r=.707106781):(s=Math.sqrt(w),i=b/s,r=S/s):E<.01?(i=.707106781,s=.707106781,r=0):(r=Math.sqrt(E),i=g/r,s=S/r),this.set(i,s,r,t),this}let M=Math.sqrt((m-x)*(m-x)+(d-v)*(d-v)+(u-h)*(u-h));return Math.abs(M)<.001&&(M=1),this.x=(m-x)/M,this.y=(d-v)/M,this.z=(u-h)/M,this.w=Math.acos((c+p+f-1)/2),this}setFromMatrixPosition(e){let t=e.elements;return this.x=t[12],this.y=t[13],this.z=t[14],this.w=t[15],this}min(e){return this.x=Math.min(this.x,e.x),this.y=Math.min(this.y,e.y),this.z=Math.min(this.z,e.z),this.w=Math.min(this.w,e.w),this}max(e){return this.x=Math.max(this.x,e.x),this.y=Math.max(this.y,e.y),this.z=Math.max(this.z,e.z),this.w=Math.max(this.w,e.w),this}clamp(e,t){return this.x=We(this.x,e.x,t.x),this.y=We(this.y,e.y,t.y),this.z=We(this.z,e.z,t.z),this.w=We(this.w,e.w,t.w),this}clampScalar(e,t){return this.x=We(this.x,e,t),this.y=We(this.y,e,t),this.z=We(this.z,e,t),this.w=We(this.w,e,t),this}clampLength(e,t){let i=this.length();return this.divideScalar(i||1).multiplyScalar(We(i,e,t))}floor(){return this.x=Math.floor(this.x),this.y=Math.floor(this.y),this.z=Math.floor(this.z),this.w=Math.floor(this.w),this}ceil(){return this.x=Math.ceil(this.x),this.y=Math.ceil(this.y),this.z=Math.ceil(this.z),this.w=Math.ceil(this.w),this}round(){return this.x=Math.round(this.x),this.y=Math.round(this.y),this.z=Math.round(this.z),this.w=Math.round(this.w),this}roundToZero(){return this.x=Math.trunc(this.x),this.y=Math.trunc(this.y),this.z=Math.trunc(this.z),this.w=Math.trunc(this.w),this}negate(){return this.x=-this.x,this.y=-this.y,this.z=-this.z,this.w=-this.w,this}dot(e){return this.x*e.x+this.y*e.y+this.z*e.z+this.w*e.w}lengthSq(){return this.x*this.x+this.y*this.y+this.z*this.z+this.w*this.w}length(){return Math.sqrt(this.x*this.x+this.y*this.y+this.z*this.z+this.w*this.w)}manhattanLength(){return Math.abs(this.x)+Math.abs(this.y)+Math.abs(this.z)+Math.abs(this.w)}normalize(){return this.divideScalar(this.length()||1)}setLength(e){return this.normalize().multiplyScalar(e)}lerp(e,t){return this.x+=(e.x-this.x)*t,this.y+=(e.y-this.y)*t,this.z+=(e.z-this.z)*t,this.w+=(e.w-this.w)*t,this}lerpVectors(e,t,i){return this.x=e.x+(t.x-e.x)*i,this.y=e.y+(t.y-e.y)*i,this.z=e.z+(t.z-e.z)*i,this.w=e.w+(t.w-e.w)*i,this}equals(e){return e.x===this.x&&e.y===this.y&&e.z===this.z&&e.w===this.w}fromArray(e,t=0){return this.x=e[t],this.y=e[t+1],this.z=e[t+2],this.w=e[t+3],this}toArray(e=[],t=0){return e[t]=this.x,e[t+1]=this.y,e[t+2]=this.z,e[t+3]=this.w,e}fromBufferAttribute(e,t){return this.x=e.getX(t),this.y=e.getY(t),this.z=e.getZ(t),this.w=e.getW(t),this}random(){return this.x=Math.random(),this.y=Math.random(),this.z=Math.random(),this.w=Math.random(),this}*[Symbol.iterator](){yield this.x,yield this.y,yield this.z,yield this.w}},Mo=class extends Hn{constructor(e=1,t=1,i={}){super(),i=Object.assign({generateMipmaps:!1,internalFormat:null,minFilter:nt,depthBuffer:!0,stencilBuffer:!1,resolveColorBuffer:!0,resolveDepthBuffer:!0,resolveStencilBuffer:!0,storeMultisampledColorBuffer:!0,storeMultisampledDepthBuffer:!0,storeMultisampledStencilBuffer:!0,depthTexture:null,samples:0,count:1,depth:1,multiview:!1,useArrayDepthTexture:!1},i),this.isRenderTarget=!0,this.width=e,this.height=t,this.depth=i.depth,this.scissor=new Ze(0,0,e,t),this.scissorTest=!1,this.viewport=new Ze(0,0,e,t),this.textures=[];let s=i.count;for(let r=0;r<s;r++)this.textures[r]=new qt({width:e,height:t,depth:i.depth}),this.textures[r].isRenderTargetTexture=!0,this.textures[r].renderTarget=this;this._setTextureOptions(i),this.depthBuffer=i.depthBuffer,this.stencilBuffer=i.stencilBuffer,this.resolveColorBuffer=i.resolveColorBuffer,this.resolveDepthBuffer=i.resolveDepthBuffer,this.resolveStencilBuffer=i.resolveStencilBuffer,this.storeMultisampledColorBuffer=i.storeMultisampledColorBuffer,this.storeMultisampledDepthBuffer=i.storeMultisampledDepthBuffer,this.storeMultisampledStencilBuffer=i.storeMultisampledStencilBuffer,this._depthTexture=null,this.depthTexture=i.depthTexture,this.samples=i.samples,this.multiview=i.multiview,this.useArrayDepthTexture=i.useArrayDepthTexture}_setTextureOptions(e={}){let t={minFilter:nt,generateMipmaps:!1,flipY:!1,internalFormat:null};e.mapping!==void 0&&(t.mapping=e.mapping),e.wrapS!==void 0&&(t.wrapS=e.wrapS),e.wrapT!==void 0&&(t.wrapT=e.wrapT),e.wrapR!==void 0&&(t.wrapR=e.wrapR),e.magFilter!==void 0&&(t.magFilter=e.magFilter),e.minFilter!==void 0&&(t.minFilter=e.minFilter),e.format!==void 0&&(t.format=e.format),e.type!==void 0&&(t.type=e.type),e.anisotropy!==void 0&&(t.anisotropy=e.anisotropy),e.colorSpace!==void 0&&(t.colorSpace=e.colorSpace),e.flipY!==void 0&&(t.flipY=e.flipY),e.generateMipmaps!==void 0&&(t.generateMipmaps=e.generateMipmaps),e.mipmapsAutoUpdate!==void 0&&(t.mipmapsAutoUpdate=e.mipmapsAutoUpdate),e.internalFormat!==void 0&&(t.internalFormat=e.internalFormat);for(let i=0;i<this.textures.length;i++)this.textures[i].setValues(t)}get texture(){return this.textures[0]}set texture(e){this.textures[0]=e}set depthTexture(e){this._depthTexture!==null&&this._depthTexture.renderTarget===this&&(this._depthTexture.renderTarget=null),e!==null&&e.renderTarget===null&&(e.renderTarget=this),this._depthTexture=e}get depthTexture(){return this._depthTexture}setSize(e,t,i=1){if(this.width!==e||this.height!==t||this.depth!==i){this.width=e,this.height=t,this.depth=i;for(let r=0,o=this.textures.length;r<o;r++){let a=this.textures[r],l=a.images?a.images[0]:a.image;l.width=e,l.height=t,l.depth=i,a.isData3DTexture!==!0&&(a.isArrayTexture=l.depth>1)}let s=this._depthTexture;this.textures.length===0&&s!==null&&s.renderTarget===this&&(s.image.width=e,s.image.height=t,s.image.depth=i),this.dispose()}this.viewport.set(0,0,e,t),this.scissor.set(0,0,e,t)}clone(){return new this.constructor().copy(this)}copy(e){this.width=e.width,this.height=e.height,this.depth=e.depth,this.scissor.copy(e.scissor),this.scissorTest=e.scissorTest,this.viewport.copy(e.viewport),this.textures.length=0;for(let t=0,i=e.textures.length;t<i;t++){this.textures[t]=e.textures[t].clone(),this.textures[t].isRenderTargetTexture=!0,this.textures[t].renderTarget=this;let s=Object.assign({},e.textures[t].image);this.textures[t].source=new gs(s)}if(this.depthBuffer=e.depthBuffer,this.stencilBuffer=e.stencilBuffer,this.resolveColorBuffer=e.resolveColorBuffer,this.resolveDepthBuffer=e.resolveDepthBuffer,this.resolveStencilBuffer=e.resolveStencilBuffer,this.storeMultisampledColorBuffer=e.storeMultisampledColorBuffer,this.storeMultisampledDepthBuffer=e.storeMultisampledDepthBuffer,this.storeMultisampledStencilBuffer=e.storeMultisampledStencilBuffer,e.depthTexture!==null)if(e.depthTexture.renderTarget===e){let t=e.depthTexture.clone();t.renderTarget=null,this.depthTexture=t}else this.depthTexture=e.depthTexture;else this.depthTexture=null;return this.samples=e.samples,this.multiview=e.multiview,this.useArrayDepthTexture=e.useArrayDepthTexture,this}dispose(){this.dispatchEvent({type:"dispose"})}},Et=class extends Mo{constructor(e=1,t=1,i={}){super(e,t,i),this.isWebGLRenderTarget=!0}},Qs=class extends qt{constructor(e=null,t=1,i=1,s=1){super(null),this.isDataArrayTexture=!0,this.image={data:e,width:t,height:i,depth:s},this.magFilter=et,this.minFilter=et,this.wrapR=Gn,this.generateMipmaps=!1,this.flipY=!1,this.unpackAlignment=1,this.layerUpdates=new Set}copy(e){return super.copy(e),this.wrapR=e.wrapR,this}addLayerUpdate(e){this.layerUpdates.add(e)}clearLayerUpdates(){this.layerUpdates.clear()}};var xs=class extends qt{constructor(e=null,t=1,i=1,s=1){super(null),this.isData3DTexture=!0,this.image={data:e,width:t,height:i,depth:s},this.magFilter=et,this.minFilter=et,this.wrapR=Gn,this.generateMipmaps=!1,this.flipY=!1,this.unpackAlignment=1}copy(e){return super.copy(e),this.wrapR=e.wrapR,this}};var Ue=class n{static{this.prototype.isMatrix4=!0}constructor(e,t,i,s,r,o,a,l,c,h,d,u,p,x,v,m){this.elements=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1],e!==void 0&&this.set(e,t,i,s,r,o,a,l,c,h,d,u,p,x,v,m)}set(e,t,i,s,r,o,a,l,c,h,d,u,p,x,v,m){let f=this.elements;return f[0]=e,f[4]=t,f[8]=i,f[12]=s,f[1]=r,f[5]=o,f[9]=a,f[13]=l,f[2]=c,f[6]=h,f[10]=d,f[14]=u,f[3]=p,f[7]=x,f[11]=v,f[15]=m,this}identity(){return this.set(1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1),this}clone(){return new n().fromArray(this.elements)}copy(e){let t=this.elements,i=e.elements;return t[0]=i[0],t[1]=i[1],t[2]=i[2],t[3]=i[3],t[4]=i[4],t[5]=i[5],t[6]=i[6],t[7]=i[7],t[8]=i[8],t[9]=i[9],t[10]=i[10],t[11]=i[11],t[12]=i[12],t[13]=i[13],t[14]=i[14],t[15]=i[15],this}copyPosition(e){let t=this.elements,i=e.elements;return t[12]=i[12],t[13]=i[13],t[14]=i[14],this}setFromMatrix3(e){let t=e.elements;return this.set(t[0],t[3],t[6],0,t[1],t[4],t[7],0,t[2],t[5],t[8],0,0,0,0,1),this}extractBasis(e,t,i){return this.determinantAffine()===0?(e.set(1,0,0),t.set(0,1,0),i.set(0,0,1),this):(e.setFromMatrixColumn(this,0),t.setFromMatrixColumn(this,1),i.setFromMatrixColumn(this,2),this)}makeBasis(e,t,i){return this.set(e.x,t.x,i.x,0,e.y,t.y,i.y,0,e.z,t.z,i.z,0,0,0,0,1),this}extractRotation(e){if(e.determinantAffine()===0)return this.identity();let t=this.elements,i=e.elements,s=1/Qi.setFromMatrixColumn(e,0).length(),r=1/Qi.setFromMatrixColumn(e,1).length(),o=1/Qi.setFromMatrixColumn(e,2).length();return t[0]=i[0]*s,t[1]=i[1]*s,t[2]=i[2]*s,t[3]=0,t[4]=i[4]*r,t[5]=i[5]*r,t[6]=i[6]*r,t[7]=0,t[8]=i[8]*o,t[9]=i[9]*o,t[10]=i[10]*o,t[11]=0,t[12]=0,t[13]=0,t[14]=0,t[15]=1,this}makeRotationFromEuler(e){let t=this.elements,i=e.x,s=e.y,r=e.z,o=Math.cos(i),a=Math.sin(i),l=Math.cos(s),c=Math.sin(s),h=Math.cos(r),d=Math.sin(r);if(e.order==="XYZ"){let u=o*h,p=o*d,x=a*h,v=a*d;t[0]=l*h,t[4]=-l*d,t[8]=c,t[1]=p+x*c,t[5]=u-v*c,t[9]=-a*l,t[2]=v-u*c,t[6]=x+p*c,t[10]=o*l}else if(e.order==="YXZ"){let u=l*h,p=l*d,x=c*h,v=c*d;t[0]=u+v*a,t[4]=x*a-p,t[8]=o*c,t[1]=o*d,t[5]=o*h,t[9]=-a,t[2]=p*a-x,t[6]=v+u*a,t[10]=o*l}else if(e.order==="ZXY"){let u=l*h,p=l*d,x=c*h,v=c*d;t[0]=u-v*a,t[4]=-o*d,t[8]=x+p*a,t[1]=p+x*a,t[5]=o*h,t[9]=v-u*a,t[2]=-o*c,t[6]=a,t[10]=o*l}else if(e.order==="ZYX"){let u=o*h,p=o*d,x=a*h,v=a*d;t[0]=l*h,t[4]=x*c-p,t[8]=u*c+v,t[1]=l*d,t[5]=v*c+u,t[9]=p*c-x,t[2]=-c,t[6]=a*l,t[10]=o*l}else if(e.order==="YZX"){let u=o*l,p=o*c,x=a*l,v=a*c;t[0]=l*h,t[4]=v-u*d,t[8]=x*d+p,t[1]=d,t[5]=o*h,t[9]=-a*h,t[2]=-c*h,t[6]=p*d+x,t[10]=u-v*d}else if(e.order==="XZY"){let u=o*l,p=o*c,x=a*l,v=a*c;t[0]=l*h,t[4]=-d,t[8]=c*h,t[1]=u*d+v,t[5]=o*h,t[9]=p*d-x,t[2]=x*d-p,t[6]=a*h,t[10]=v*d+u}return t[3]=0,t[7]=0,t[11]=0,t[12]=0,t[13]=0,t[14]=0,t[15]=1,this}makeRotationFromQuaternion(e){return this.compose(lp,e,cp)}lookAt(e,t,i){let s=this.elements;return Jt.subVectors(e,t),Jt.lengthSq()===0&&(Jt.z=1),Jt.normalize(),mi.crossVectors(i,Jt),mi.lengthSq()===0&&(Math.abs(i.z)===1?Jt.x+=1e-4:Jt.z+=1e-4,Jt.normalize(),mi.crossVectors(i,Jt)),mi.normalize(),Fr.crossVectors(Jt,mi),s[0]=mi.x,s[4]=Fr.x,s[8]=Jt.x,s[1]=mi.y,s[5]=Fr.y,s[9]=Jt.y,s[2]=mi.z,s[6]=Fr.z,s[10]=Jt.z,this}multiply(e){return this.multiplyMatrices(this,e)}premultiply(e){return this.multiplyMatrices(e,this)}multiplyMatrices(e,t){let i=e.elements,s=t.elements,r=this.elements,o=i[0],a=i[4],l=i[8],c=i[12],h=i[1],d=i[5],u=i[9],p=i[13],x=i[2],v=i[6],m=i[10],f=i[14],M=i[3],T=i[7],w=i[11],E=i[15],b=s[0],g=s[4],S=s[8],I=s[12],C=s[1],F=s[5],k=s[9],N=s[13],z=s[2],H=s[6],K=s[10],G=s[14],j=s[3],W=s[7],Z=s[11],ge=s[15];return r[0]=o*b+a*C+l*z+c*j,r[4]=o*g+a*F+l*H+c*W,r[8]=o*S+a*k+l*K+c*Z,r[12]=o*I+a*N+l*G+c*ge,r[1]=h*b+d*C+u*z+p*j,r[5]=h*g+d*F+u*H+p*W,r[9]=h*S+d*k+u*K+p*Z,r[13]=h*I+d*N+u*G+p*ge,r[2]=x*b+v*C+m*z+f*j,r[6]=x*g+v*F+m*H+f*W,r[10]=x*S+v*k+m*K+f*Z,r[14]=x*I+v*N+m*G+f*ge,r[3]=M*b+T*C+w*z+E*j,r[7]=M*g+T*F+w*H+E*W,r[11]=M*S+T*k+w*K+E*Z,r[15]=M*I+T*N+w*G+E*ge,this}multiplyScalar(e){let t=this.elements;return t[0]*=e,t[4]*=e,t[8]*=e,t[12]*=e,t[1]*=e,t[5]*=e,t[9]*=e,t[13]*=e,t[2]*=e,t[6]*=e,t[10]*=e,t[14]*=e,t[3]*=e,t[7]*=e,t[11]*=e,t[15]*=e,this}determinant(){let e=this.elements,t=e[0],i=e[4],s=e[8],r=e[12],o=e[1],a=e[5],l=e[9],c=e[13],h=e[2],d=e[6],u=e[10],p=e[14],x=e[3],v=e[7],m=e[11],f=e[15],M=l*p-c*u,T=a*p-c*d,w=a*u-l*d,E=o*p-c*h,b=o*u-l*h,g=o*d-a*h;return t*(v*M-m*T+f*w)-i*(x*M-m*E+f*b)+s*(x*T-v*E+f*g)-r*(x*w-v*b+m*g)}determinantAffine(){let e=this.elements,t=e[0],i=e[4],s=e[8],r=e[1],o=e[5],a=e[9],l=e[2],c=e[6],h=e[10];return t*(o*h-a*c)-i*(r*h-a*l)+s*(r*c-o*l)}transpose(){let e=this.elements,t;return t=e[1],e[1]=e[4],e[4]=t,t=e[2],e[2]=e[8],e[8]=t,t=e[6],e[6]=e[9],e[9]=t,t=e[3],e[3]=e[12],e[12]=t,t=e[7],e[7]=e[13],e[13]=t,t=e[11],e[11]=e[14],e[14]=t,this}setPosition(e,t,i){let s=this.elements;return e.isVector3?(s[12]=e.x,s[13]=e.y,s[14]=e.z):(s[12]=e,s[13]=t,s[14]=i),this}invert(){let e=this.elements,t=e[0],i=e[1],s=e[2],r=e[3],o=e[4],a=e[5],l=e[6],c=e[7],h=e[8],d=e[9],u=e[10],p=e[11],x=e[12],v=e[13],m=e[14],f=e[15],M=t*a-i*o,T=t*l-s*o,w=t*c-r*o,E=i*l-s*a,b=i*c-r*a,g=s*c-r*l,S=h*v-d*x,I=h*m-u*x,C=h*f-p*x,F=d*m-u*v,k=d*f-p*v,N=u*f-p*m,z=M*N-T*k+w*F+E*C-b*I+g*S;if(z===0)return this.set(0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0);let H=1/z;return e[0]=(a*N-l*k+c*F)*H,e[1]=(s*k-i*N-r*F)*H,e[2]=(v*g-m*b+f*E)*H,e[3]=(u*b-d*g-p*E)*H,e[4]=(l*C-o*N-c*I)*H,e[5]=(t*N-s*C+r*I)*H,e[6]=(m*w-x*g-f*T)*H,e[7]=(h*g-u*w+p*T)*H,e[8]=(o*k-a*C+c*S)*H,e[9]=(i*C-t*k-r*S)*H,e[10]=(x*b-v*w+f*M)*H,e[11]=(d*w-h*b-p*M)*H,e[12]=(a*I-o*F-l*S)*H,e[13]=(t*F-i*I+s*S)*H,e[14]=(v*T-x*E-m*M)*H,e[15]=(h*E-d*T+u*M)*H,this}scale(e){let t=this.elements,i=e.x,s=e.y,r=e.z;return t[0]*=i,t[4]*=s,t[8]*=r,t[1]*=i,t[5]*=s,t[9]*=r,t[2]*=i,t[6]*=s,t[10]*=r,t[3]*=i,t[7]*=s,t[11]*=r,this}getMaxScaleOnAxis(){let e=this.elements,t=e[0]*e[0]+e[1]*e[1]+e[2]*e[2],i=e[4]*e[4]+e[5]*e[5]+e[6]*e[6],s=e[8]*e[8]+e[9]*e[9]+e[10]*e[10];return Math.sqrt(Math.max(t,i,s))}makeTranslation(e,t,i){return e.isVector3?this.set(1,0,0,e.x,0,1,0,e.y,0,0,1,e.z,0,0,0,1):this.set(1,0,0,e,0,1,0,t,0,0,1,i,0,0,0,1),this}makeRotationX(e){let t=Math.cos(e),i=Math.sin(e);return this.set(1,0,0,0,0,t,-i,0,0,i,t,0,0,0,0,1),this}makeRotationY(e){let t=Math.cos(e),i=Math.sin(e);return this.set(t,0,i,0,0,1,0,0,-i,0,t,0,0,0,0,1),this}makeRotationZ(e){let t=Math.cos(e),i=Math.sin(e);return this.set(t,-i,0,0,i,t,0,0,0,0,1,0,0,0,0,1),this}makeRotationAxis(e,t){let i=Math.cos(t),s=Math.sin(t),r=1-i,o=e.x,a=e.y,l=e.z,c=r*o,h=r*a;return this.set(c*o+i,c*a-s*l,c*l+s*a,0,c*a+s*l,h*a+i,h*l-s*o,0,c*l-s*a,h*l+s*o,r*l*l+i,0,0,0,0,1),this}makeScale(e,t,i){return this.set(e,0,0,0,0,t,0,0,0,0,i,0,0,0,0,1),this}makeShear(e,t,i,s,r,o){return this.set(1,i,r,0,e,1,o,0,t,s,1,0,0,0,0,1),this}compose(e,t,i){let s=this.elements,r=t._x,o=t._y,a=t._z,l=t._w,c=r+r,h=o+o,d=a+a,u=r*c,p=r*h,x=r*d,v=o*h,m=o*d,f=a*d,M=l*c,T=l*h,w=l*d,E=i.x,b=i.y,g=i.z;return s[0]=(1-(v+f))*E,s[1]=(p+w)*E,s[2]=(x-T)*E,s[3]=0,s[4]=(p-w)*b,s[5]=(1-(u+f))*b,s[6]=(m+M)*b,s[7]=0,s[8]=(x+T)*g,s[9]=(m-M)*g,s[10]=(1-(u+v))*g,s[11]=0,s[12]=e.x,s[13]=e.y,s[14]=e.z,s[15]=1,this}decompose(e,t,i){let s=this.elements;e.x=s[12],e.y=s[13],e.z=s[14];let r=this.determinantAffine();if(r===0)return i.set(1,1,1),t.identity(),this;let o=Qi.set(s[0],s[1],s[2]).length(),a=Qi.set(s[4],s[5],s[6]).length(),l=Qi.set(s[8],s[9],s[10]).length();r<0&&(o=-o),En.copy(this);let c=1/o,h=1/a,d=1/l;return En.elements[0]*=c,En.elements[1]*=c,En.elements[2]*=c,En.elements[4]*=h,En.elements[5]*=h,En.elements[6]*=h,En.elements[8]*=d,En.elements[9]*=d,En.elements[10]*=d,t.setFromRotationMatrix(En),i.x=o,i.y=a,i.z=l,this}makePerspective(e,t,i,s,r,o,a=mn,l=!1){let c=this.elements,h=2*r/(t-e),d=2*r/(i-s),u=(t+e)/(t-e),p=(i+s)/(i-s),x,v;if(l)x=r/(o-r),v=o*r/(o-r);else if(a===mn)x=-(o+r)/(o-r),v=-2*o*r/(o-r);else if(a===ps)x=-o/(o-r),v=-o*r/(o-r);else throw new Error("THREE.Matrix4.makePerspective(): Invalid coordinate system: "+a);return c[0]=h,c[4]=0,c[8]=u,c[12]=0,c[1]=0,c[5]=d,c[9]=p,c[13]=0,c[2]=0,c[6]=0,c[10]=x,c[14]=v,c[3]=0,c[7]=0,c[11]=-1,c[15]=0,this}makeOrthographic(e,t,i,s,r,o,a=mn,l=!1){let c=this.elements,h=2/(t-e),d=2/(i-s),u=-(t+e)/(t-e),p=-(i+s)/(i-s),x,v;if(l)x=1/(o-r),v=o/(o-r);else if(a===mn)x=-2/(o-r),v=-(o+r)/(o-r);else if(a===ps)x=-1/(o-r),v=-r/(o-r);else throw new Error("THREE.Matrix4.makeOrthographic(): Invalid coordinate system: "+a);return c[0]=h,c[4]=0,c[8]=0,c[12]=u,c[1]=0,c[5]=d,c[9]=0,c[13]=p,c[2]=0,c[6]=0,c[10]=x,c[14]=v,c[3]=0,c[7]=0,c[11]=0,c[15]=1,this}equals(e){let t=this.elements,i=e.elements;for(let s=0;s<16;s++)if(t[s]!==i[s])return!1;return!0}fromArray(e,t=0){for(let i=0;i<16;i++)this.elements[i]=e[i+t];return this}toArray(e=[],t=0){let i=this.elements;return e[t]=i[0],e[t+1]=i[1],e[t+2]=i[2],e[t+3]=i[3],e[t+4]=i[4],e[t+5]=i[5],e[t+6]=i[6],e[t+7]=i[7],e[t+8]=i[8],e[t+9]=i[9],e[t+10]=i[10],e[t+11]=i[11],e[t+12]=i[12],e[t+13]=i[13],e[t+14]=i[14],e[t+15]=i[15],e}},Qi=new D,En=new Ue,lp=new D(0,0,0),cp=new D(1,1,1),mi=new D,Fr=new D,Jt=new D,$h=new Ue,Yh=new kt,en=class n{constructor(e=0,t=0,i=0,s=n.DEFAULT_ORDER){this.isEuler=!0,this._x=e,this._y=t,this._z=i,this._order=s}get x(){return this._x}set x(e){this._x=e,this._onChangeCallback()}get y(){return this._y}set y(e){this._y=e,this._onChangeCallback()}get z(){return this._z}set z(e){this._z=e,this._onChangeCallback()}get order(){return this._order}set order(e){this._order=e,this._onChangeCallback()}set(e,t,i,s=this._order){return this._x=e,this._y=t,this._z=i,this._order=s,this._onChangeCallback(),this}clone(){return new this.constructor(this._x,this._y,this._z,this._order)}copy(e){return this._x=e._x,this._y=e._y,this._z=e._z,this._order=e._order,this._onChangeCallback(),this}setFromRotationMatrix(e,t=this._order,i=!0){let s=e.elements,r=s[0],o=s[4],a=s[8],l=s[1],c=s[5],h=s[9],d=s[2],u=s[6],p=s[10];switch(t){case"XYZ":this._y=Math.asin(We(a,-1,1)),Math.abs(a)<.9999999?(this._x=Math.atan2(-h,p),this._z=Math.atan2(-o,r)):(this._x=Math.atan2(u,c),this._z=0);break;case"YXZ":this._x=Math.asin(-We(h,-1,1)),Math.abs(h)<.9999999?(this._y=Math.atan2(a,p),this._z=Math.atan2(l,c)):(this._y=Math.atan2(-d,r),this._z=0);break;case"ZXY":this._x=Math.asin(We(u,-1,1)),Math.abs(u)<.9999999?(this._y=Math.atan2(-d,p),this._z=Math.atan2(-o,c)):(this._y=0,this._z=Math.atan2(l,r));break;case"ZYX":this._y=Math.asin(-We(d,-1,1)),Math.abs(d)<.9999999?(this._x=Math.atan2(u,p),this._z=Math.atan2(l,r)):(this._x=0,this._z=Math.atan2(-o,c));break;case"YZX":this._z=Math.asin(We(l,-1,1)),Math.abs(l)<.9999999?(this._x=Math.atan2(-h,c),this._y=Math.atan2(-d,r)):(this._x=0,this._y=Math.atan2(a,p));break;case"XZY":this._z=Math.asin(-We(o,-1,1)),Math.abs(o)<.9999999?(this._x=Math.atan2(u,c),this._y=Math.atan2(a,r)):(this._x=Math.atan2(-h,p),this._y=0);break;default:Ie("Euler: .setFromRotationMatrix() encountered an unknown order: "+t)}return this._order=t,i===!0&&this._onChangeCallback(),this}setFromQuaternion(e,t,i){return $h.makeRotationFromQuaternion(e),this.setFromRotationMatrix($h,t,i)}setFromVector3(e,t=this._order){return this.set(e.x,e.y,e.z,t)}reorder(e){return Yh.setFromEuler(this),this.setFromQuaternion(Yh,e)}equals(e){return e._x===this._x&&e._y===this._y&&e._z===this._z&&e._order===this._order}fromArray(e){return this._x=e[0],this._y=e[1],this._z=e[2],e[3]!==void 0&&(this._order=e[3]),this._onChangeCallback(),this}toArray(e=[],t=0){return e[t]=this._x,e[t+1]=this._y,e[t+2]=this._z,e[t+3]=this._order,e}_onChange(e){return this._onChangeCallback=e,this}_onChangeCallback(){}*[Symbol.iterator](){yield this._x,yield this._y,yield this._z,yield this._order}};en.DEFAULT_ORDER="XYZ";var er=class{constructor(){this.mask=1}set(e){this.mask=(1<<e|0)>>>0}enable(e){this.mask|=1<<e|0}enableAll(){this.mask=-1}toggle(e){this.mask^=1<<e|0}disable(e){this.mask&=~(1<<e|0)}disableAll(){this.mask=0}test(e){return(this.mask&e.mask)!==0}isEnabled(e){return(this.mask&(1<<e|0))!==0}},hp=0,Zh=new D,es=new kt,ei=new Ue,Ur=new D,Hs=new D,up=new D,dp=new kt,Jh=new D(1,0,0),Kh=new D(0,1,0),jh=new D(0,0,1),Qh={type:"added"},fp={type:"removed"},ts={type:"childadded",child:null},Cl={type:"childremoved",child:null},Pl=!0,Il=!0,$t=class n extends Hn{constructor(){super(),this.isObject3D=!0,Object.defineProperty(this,"id",{value:hp++}),this.uuid=Mr(),this.name="",this.type="Object3D",this.parent=null,this.children=[],this.up=n.DEFAULT_UP.clone();let e=new D,t=new en,i=new kt,s=new D(1,1,1);function r(){i.setFromEuler(t,!1)}function o(){t.setFromQuaternion(i,void 0,!1)}t._onChange(r),i._onChange(o),Object.defineProperties(this,{position:{configurable:!0,enumerable:!0,value:e},rotation:{configurable:!0,enumerable:!0,value:t},quaternion:{configurable:!0,enumerable:!0,value:i},scale:{configurable:!0,enumerable:!0,value:s},modelViewMatrix:{value:new Ue},normalMatrix:{value:new De}}),this.matrix=new Ue,this.matrixWorld=new Ue,this.matrixAutoUpdate=Pl,this.matrixWorldAutoUpdate=Il,this.matrixWorldNeedsUpdate=!1,this.layers=new er,this.visible=!0,this.castShadow=!1,this.receiveShadow=!1,this.frustumCulled=!0,this.renderOrder=0,this.animations=[],this.customDepthMaterial=void 0,this.customDistanceMaterial=void 0,this.static=!1,this.userData={},this.pivot=null}onBeforeShadow(){}onAfterShadow(){}onBeforeRender(){}onAfterRender(){}applyMatrix4(e){this.matrixAutoUpdate&&this.updateMatrix(),this.matrix.premultiply(e),this.matrix.decompose(this.position,this.quaternion,this.scale),this.pivot!==null&&this.position.copy(this.pivot).applyMatrix4(this.matrix).sub(this.pivot)}applyQuaternion(e){return this.quaternion.premultiply(e),this}setRotationFromAxisAngle(e,t){this.quaternion.setFromAxisAngle(e,t)}setRotationFromEuler(e){this.quaternion.setFromEuler(e,!0)}setRotationFromMatrix(e){this.quaternion.setFromRotationMatrix(e)}setRotationFromQuaternion(e){this.quaternion.copy(e)}rotateOnAxis(e,t){return es.setFromAxisAngle(e,t),this.quaternion.multiply(es),this}rotateOnWorldAxis(e,t){return es.setFromAxisAngle(e,t),this.quaternion.premultiply(es),this}rotateX(e){return this.rotateOnAxis(Jh,e)}rotateY(e){return this.rotateOnAxis(Kh,e)}rotateZ(e){return this.rotateOnAxis(jh,e)}translateOnAxis(e,t){return Zh.copy(e).applyQuaternion(this.quaternion),this.position.add(Zh.multiplyScalar(t)),this}translateX(e){return this.translateOnAxis(Jh,e)}translateY(e){return this.translateOnAxis(Kh,e)}translateZ(e){return this.translateOnAxis(jh,e)}localToWorld(e){return this.updateWorldMatrix(!0,!1),e.applyMatrix4(this.matrixWorld)}worldToLocal(e){return this.updateWorldMatrix(!0,!1),e.applyMatrix4(ei.copy(this.matrixWorld).invert())}lookAt(e,t,i){e.isVector3?Ur.copy(e):Ur.set(e,t,i);let s=this.parent;this.updateWorldMatrix(!0,!1),Hs.setFromMatrixPosition(this.matrixWorld),this.isCamera||this.isLight?ei.lookAt(Hs,Ur,this.up):ei.lookAt(Ur,Hs,this.up),this.quaternion.setFromRotationMatrix(ei),s&&(ei.extractRotation(s.matrixWorld),es.setFromRotationMatrix(ei),this.quaternion.premultiply(es.invert()))}add(e){if(arguments.length>1){for(let t=0;t<arguments.length;t++)this.add(arguments[t]);return this}return e===this?(Pe("Object3D.add: object can't be added as a child of itself.",e),this):(e&&e.isObject3D?(e.removeFromParent(),e.parent=this,this.children.push(e),e.dispatchEvent(Qh),ts.child=e,this.dispatchEvent(ts),ts.child=null):Pe("Object3D.add: object not an instance of THREE.Object3D.",e),this)}remove(e){if(arguments.length>1){for(let i=0;i<arguments.length;i++)this.remove(arguments[i]);return this}let t=this.children.indexOf(e);return t!==-1&&(e.parent=null,this.children.splice(t,1),e.dispatchEvent(fp),Cl.child=e,this.dispatchEvent(Cl),Cl.child=null),this}removeFromParent(){let e=this.parent;return e!==null&&e.remove(this),this}clear(){return this.remove(...this.children)}attach(e){return this.updateWorldMatrix(!0,!1),ei.copy(this.matrixWorld).invert(),e.parent!==null&&(e.parent.updateWorldMatrix(!0,!1),ei.multiply(e.parent.matrixWorld)),e.applyMatrix4(ei),e.removeFromParent(),e.parent=this,this.children.push(e),e.updateWorldMatrix(!1,!0),e.dispatchEvent(Qh),ts.child=e,this.dispatchEvent(ts),ts.child=null,this}getObjectById(e){return this.getObjectByProperty("id",e)}getObjectByName(e){return this.getObjectByProperty("name",e)}getObjectByProperty(e,t){if(this[e]===t)return this;for(let i=0,s=this.children.length;i<s;i++){let o=this.children[i].getObjectByProperty(e,t);if(o!==void 0)return o}}getObjectsByProperty(e,t,i=[]){this[e]===t&&i.push(this);let s=this.children;for(let r=0,o=s.length;r<o;r++)s[r].getObjectsByProperty(e,t,i);return i}getWorldPosition(e){return this.updateWorldMatrix(!0,!1),e.setFromMatrixPosition(this.matrixWorld)}getWorldQuaternion(e){return this.updateWorldMatrix(!0,!1),this.matrixWorld.decompose(Hs,e,up),e}getWorldScale(e){return this.updateWorldMatrix(!0,!1),this.matrixWorld.decompose(Hs,dp,e),e}getWorldDirection(e){this.updateWorldMatrix(!0,!1);let t=this.matrixWorld.elements;return e.set(t[8],t[9],t[10]).normalize()}raycast(){}intersectsFrustum(){return!0}traverse(e){e(this);let t=this.children;for(let i=0,s=t.length;i<s;i++)t[i].traverse(e)}traverseVisible(e){if(this.visible===!1)return;e(this);let t=this.children;for(let i=0,s=t.length;i<s;i++)t[i].traverseVisible(e)}traverseAncestors(e){let t=this.parent;t!==null&&(e(t),t.traverseAncestors(e))}updateMatrix(){this.matrix.compose(this.position,this.quaternion,this.scale);let e=this.pivot;if(e!==null){let t=e.x,i=e.y,s=e.z,r=this.matrix.elements;r[12]+=t-r[0]*t-r[4]*i-r[8]*s,r[13]+=i-r[1]*t-r[5]*i-r[9]*s,r[14]+=s-r[2]*t-r[6]*i-r[10]*s}this.matrixWorldNeedsUpdate=!0}updateMatrixWorld(e){this.matrixAutoUpdate&&this.updateMatrix(),(this.matrixWorldNeedsUpdate||e)&&(this.matrixWorldAutoUpdate===!0&&(this.parent===null?this.matrixWorld.copy(this.matrix):this.matrixWorld.multiplyMatrices(this.parent.matrixWorld,this.matrix)),this.matrixWorldNeedsUpdate=!1,e=!0);let t=this.children;for(let i=0,s=t.length;i<s;i++)t[i].updateMatrixWorld(e)}updateWorldMatrix(e,t,i=!1){let s=this.parent;if(e===!0&&s!==null&&s.updateWorldMatrix(!0,!1)===!0&&(i=!0),this.matrixAutoUpdate&&this.updateMatrix(),(this.matrixWorldNeedsUpdate||i)&&(this.matrixWorldAutoUpdate===!0&&(this.parent===null?this.matrixWorld.copy(this.matrix):this.matrixWorld.multiplyMatrices(this.parent.matrixWorld,this.matrix)),this.matrixWorldNeedsUpdate=!1,i=!0),t===!0){let r=this.children;for(let o=0,a=r.length;o<a;o++)r[o].updateWorldMatrix(!1,!0,i)}return i}toJSON(e){let t=e===void 0||typeof e=="string",i={};t&&(e={geometries:{},materials:{},textures:{},images:{},shapes:{},skeletons:{},animations:{},nodes:{}},i.metadata={version:4.7,type:"Object",generator:"Object3D.toJSON"});let s={};s.uuid=this.uuid,s.type=this.type,s.name=this.name,s.castShadow=this.castShadow,s.receiveShadow=this.receiveShadow,s.visible=this.visible,s.frustumCulled=this.frustumCulled,s.renderOrder=this.renderOrder,s.static=this.static,s.matrixAutoUpdate=this.matrixAutoUpdate,s.matrixWorldAutoUpdate=this.matrixWorldAutoUpdate,Object.keys(this.userData).length>0&&(s.userData=this.userData),s.layers=this.layers.mask,s.matrix=this.matrix.toArray(),s.up=this.up.toArray(),this.pivot!==null&&(s.pivot=this.pivot.toArray()),this.morphTargetDictionary!==void 0&&(s.morphTargetDictionary=Object.assign({},this.morphTargetDictionary)),this.morphTargetInfluences!==void 0&&(s.morphTargetInfluences=this.morphTargetInfluences.slice()),this.isMesh&&(s.count=this.count),this.isInstancedMesh&&(s.type="InstancedMesh",s.instanceMatrix=this.instanceMatrix.toJSON(),this.instanceColor!==null&&(s.instanceColor=this.instanceColor.toJSON()),this.morphTexture!==null&&(s.morphTexture=this.morphTexture.toJSON(e))),this.isBatchedMesh&&(s.type="BatchedMesh",s.perObjectFrustumCulled=this.perObjectFrustumCulled,s.sortObjects=this.sortObjects,s.drawRanges=this._drawRanges,s.reservedRanges=this._reservedRanges,s.geometryInfo=this._geometryInfo.map(a=>({...a,boundingBox:a.boundingBox?a.boundingBox.toJSON():void 0,boundingSphere:a.boundingSphere?a.boundingSphere.toJSON():void 0})),s.instanceInfo=this._instanceInfo.map(a=>({...a})),s.availableInstanceIds=this._availableInstanceIds.slice(),s.availableGeometryIds=this._availableGeometryIds.slice(),s.nextIndexStart=this._nextIndexStart,s.nextVertexStart=this._nextVertexStart,s.geometryCount=this._geometryCount,s.maxInstanceCount=this._maxInstanceCount,s.maxVertexCount=this._maxVertexCount,s.maxIndexCount=this._maxIndexCount,s.geometryInitialized=this._geometryInitialized,s.matricesTexture=this._matricesTexture.toJSON(e),s.indirectTexture=this._indirectTexture.toJSON(e),this._colorsTexture!==null&&(s.colorsTexture=this._colorsTexture.toJSON(e)),this.boundingSphere!==null&&(s.boundingSphere=this.boundingSphere.toJSON()),this.boundingBox!==null&&(s.boundingBox=this.boundingBox.toJSON()));function r(a,l){return a[l.uuid]===void 0&&(a[l.uuid]=l.toJSON(e)),l.uuid}if(this.isScene)this.background&&(this.background.isColor?s.background=this.background.toJSON():this.background.isTexture&&(s.background=this.background.toJSON(e).uuid)),this.environment&&this.environment.isTexture&&this.environment.isRenderTargetTexture!==!0&&(s.environment=this.environment.toJSON(e).uuid);else if(this.isMesh||this.isLine||this.isPoints){s.geometry=r(e.geometries,this.geometry);let a=this.geometry.parameters;if(a!==void 0&&a.shapes!==void 0){let l=a.shapes;if(Array.isArray(l))for(let c=0,h=l.length;c<h;c++){let d=l[c];r(e.shapes,d)}else r(e.shapes,l)}}if(this.isSkinnedMesh&&(s.bindMode=this.bindMode,s.bindMatrix=this.bindMatrix.toArray(),this.skeleton!==void 0&&(r(e.skeletons,this.skeleton),s.skeleton=this.skeleton.uuid)),this.material!==void 0)if(Array.isArray(this.material)){let a=[];for(let l=0,c=this.material.length;l<c;l++)a.push(r(e.materials,this.material[l]));s.material=a}else s.material=r(e.materials,this.material);if(this.children.length>0){s.children=[];for(let a=0;a<this.children.length;a++)s.children.push(this.children[a].toJSON(e).object)}if(this.animations.length>0){s.animations=[];for(let a=0;a<this.animations.length;a++){let l=this.animations[a];s.animations.push(r(e.animations,l))}}if(t){let a=o(e.geometries),l=o(e.materials),c=o(e.textures),h=o(e.images),d=o(e.shapes),u=o(e.skeletons),p=o(e.animations),x=o(e.nodes);a.length>0&&(i.geometries=a),l.length>0&&(i.materials=l),c.length>0&&(i.textures=c),h.length>0&&(i.images=h),d.length>0&&(i.shapes=d),u.length>0&&(i.skeletons=u),p.length>0&&(i.animations=p),x.length>0&&(i.nodes=x)}return i.object=s,i;function o(a){let l=[];for(let c in a){let h=a[c];delete h.metadata,l.push(h)}return l}}clone(e){return new this.constructor().copy(this,e)}copy(e,t=!0){if(this.name=e.name,this.up.copy(e.up),this.position.copy(e.position),this.rotation.order=e.rotation.order,this.quaternion.copy(e.quaternion),this.scale.copy(e.scale),this.pivot=e.pivot!==null?e.pivot.clone():null,this.matrix.copy(e.matrix),this.matrixWorld.copy(e.matrixWorld),this.matrixAutoUpdate=e.matrixAutoUpdate,this.matrixWorldAutoUpdate=e.matrixWorldAutoUpdate,this.matrixWorldNeedsUpdate=e.matrixWorldNeedsUpdate,this.layers.mask=e.layers.mask,this.visible=e.visible,this.castShadow=e.castShadow,this.receiveShadow=e.receiveShadow,this.frustumCulled=e.frustumCulled,this.renderOrder=e.renderOrder,this.static=e.static,this.animations=e.animations.slice(),this.userData=JSON.parse(JSON.stringify(e.userData)),t===!0)for(let i=0;i<e.children.length;i++){let s=e.children[i];this.add(s.clone())}return this}dispose(){this.dispatchEvent({type:"dispose"})}static get DEFAULT_MATRIX_AUTO_UPDATE(){return Vn('Object3D: "DEFAULT_MATRIX_AUTO_UPDATE" has been deprecated. Set "matrixAutoUpdate" per object instead.'),Pl}static set DEFAULT_MATRIX_AUTO_UPDATE(e){Vn('Object3D: "DEFAULT_MATRIX_AUTO_UPDATE" has been deprecated. Set "matrixAutoUpdate" per object instead.'),Pl=e}static get DEFAULT_MATRIX_WORLD_AUTO_UPDATE(){return Vn('Object3D: "DEFAULT_MATRIX_WORLD_AUTO_UPDATE" has been deprecated. Set "matrixWorldAutoUpdate" per object instead.'),Il}static set DEFAULT_MATRIX_WORLD_AUTO_UPDATE(e){Vn('Object3D: "DEFAULT_MATRIX_WORLD_AUTO_UPDATE" has been deprecated. Set "matrixWorldAutoUpdate" per object instead.'),Il=e}};$t.DEFAULT_UP=new D(0,1,0);var gn=class extends $t{constructor(){super(),this.isGroup=!0,this.type="Group"}},pp={type:"move"},vs=class{constructor(){this._targetRay=null,this._grip=null,this._hand=null}getHandSpace(){return this._hand===null&&(this._hand=new gn,this._hand.matrixAutoUpdate=!1,this._hand.visible=!1,this._hand.joints={},this._hand.inputState={pinching:!1}),this._hand}getTargetRaySpace(){return this._targetRay===null&&(this._targetRay=new gn,this._targetRay.matrixAutoUpdate=!1,this._targetRay.visible=!1,this._targetRay.hasLinearVelocity=!1,this._targetRay.linearVelocity=new D,this._targetRay.hasAngularVelocity=!1,this._targetRay.angularVelocity=new D),this._targetRay}getGripSpace(){return this._grip===null&&(this._grip=new gn,this._grip.matrixAutoUpdate=!1,this._grip.visible=!1,this._grip.hasLinearVelocity=!1,this._grip.linearVelocity=new D,this._grip.hasAngularVelocity=!1,this._grip.angularVelocity=new D,this._grip.eventsEnabled=!1),this._grip}dispatchEvent(e){return this._targetRay!==null&&this._targetRay.dispatchEvent(e),this._grip!==null&&this._grip.dispatchEvent(e),this._hand!==null&&this._hand.dispatchEvent(e),this}connect(e){if(e&&e.hand){let t=this._hand;if(t)for(let i of e.hand.values())this._getHandJoint(t,i)}return this.dispatchEvent({type:"connected",data:e}),this}disconnect(e){return this.dispatchEvent({type:"disconnected",data:e}),this._targetRay!==null&&(this._targetRay.visible=!1),this._grip!==null&&(this._grip.visible=!1),this._hand!==null&&(this._hand.visible=!1),this}update(e,t,i){let s=null,r=null,o=null,a=this._targetRay,l=this._grip,c=this._hand;if(e&&t.session.visibilityState!=="visible-blurred"){if(c&&e.hand){o=!0;for(let v of e.hand.values()){let m=t.getJointPose(v,i),f=this._getHandJoint(c,v);m!==null&&(f.matrix.fromArray(m.transform.matrix),f.matrix.decompose(f.position,f.quaternion,f.scale),f.matrixWorldNeedsUpdate=!0,f.jointRadius=m.radius),f.visible=m!==null}let h=c.joints["index-finger-tip"],d=c.joints["thumb-tip"],u=h.position.distanceTo(d.position),p=.02,x=.005;c.inputState.pinching&&u>p+x?(c.inputState.pinching=!1,this.dispatchEvent({type:"pinchend",handedness:e.handedness,target:this})):!c.inputState.pinching&&u<=p-x&&(c.inputState.pinching=!0,this.dispatchEvent({type:"pinchstart",handedness:e.handedness,target:this}))}else l!==null&&e.gripSpace&&(r=t.getPose(e.gripSpace,i),r!==null&&(l.matrix.fromArray(r.transform.matrix),l.matrix.decompose(l.position,l.quaternion,l.scale),l.matrixWorldNeedsUpdate=!0,r.linearVelocity?(l.hasLinearVelocity=!0,l.linearVelocity.copy(r.linearVelocity)):l.hasLinearVelocity=!1,r.angularVelocity?(l.hasAngularVelocity=!0,l.angularVelocity.copy(r.angularVelocity)):l.hasAngularVelocity=!1,l.eventsEnabled&&l.dispatchEvent({type:"gripUpdated",data:e,target:this})));a!==null&&(s=t.getPose(e.targetRaySpace,i),s===null&&r!==null&&(s=r),s!==null&&(a.matrix.fromArray(s.transform.matrix),a.matrix.decompose(a.position,a.quaternion,a.scale),a.matrixWorldNeedsUpdate=!0,s.linearVelocity?(a.hasLinearVelocity=!0,a.linearVelocity.copy(s.linearVelocity)):a.hasLinearVelocity=!1,s.angularVelocity?(a.hasAngularVelocity=!0,a.angularVelocity.copy(s.angularVelocity)):a.hasAngularVelocity=!1,this.dispatchEvent(pp)))}return a!==null&&(a.visible=s!==null),l!==null&&(l.visible=r!==null),c!==null&&(c.visible=o!==null),this}_getHandJoint(e,t){if(e.joints[t.jointName]===void 0){let i=new gn;i.matrixAutoUpdate=!1,i.visible=!1,e.joints[t.jointName]=i,e.add(i)}return e.joints[t.jointName]}},ju={aliceblue:15792383,antiquewhite:16444375,aqua:65535,aquamarine:8388564,azure:15794175,beige:16119260,bisque:16770244,black:0,blanchedalmond:16772045,blue:255,blueviolet:9055202,brown:10824234,burlywood:14596231,cadetblue:6266528,chartreuse:8388352,chocolate:13789470,coral:16744272,cornflowerblue:6591981,cornsilk:16775388,crimson:14423100,cyan:65535,darkblue:139,darkcyan:35723,darkgoldenrod:12092939,darkgray:11119017,darkgreen:25600,darkgrey:11119017,darkkhaki:12433259,darkmagenta:9109643,darkolivegreen:5597999,darkorange:16747520,darkorchid:10040012,darkred:9109504,darksalmon:15308410,darkseagreen:9419919,darkslateblue:4734347,darkslategray:3100495,darkslategrey:3100495,darkturquoise:52945,darkviolet:9699539,deeppink:16716947,deepskyblue:49151,dimgray:6908265,dimgrey:6908265,dodgerblue:2003199,firebrick:11674146,floralwhite:16775920,forestgreen:2263842,fuchsia:16711935,gainsboro:14474460,ghostwhite:16316671,gold:16766720,goldenrod:14329120,gray:8421504,green:32768,greenyellow:11403055,grey:8421504,honeydew:15794160,hotpink:16738740,indianred:13458524,indigo:4915330,ivory:16777200,khaki:15787660,lavender:15132410,lavenderblush:16773365,lawngreen:8190976,lemonchiffon:16775885,lightblue:11393254,lightcoral:15761536,lightcyan:14745599,lightgoldenrodyellow:16448210,lightgray:13882323,lightgreen:9498256,lightgrey:13882323,lightpink:16758465,lightsalmon:16752762,lightseagreen:2142890,lightskyblue:8900346,lightslategray:7833753,lightslategrey:7833753,lightsteelblue:11584734,lightyellow:16777184,lime:65280,limegreen:3329330,linen:16445670,magenta:16711935,maroon:8388608,mediumaquamarine:6737322,mediumblue:205,mediumorchid:12211667,mediumpurple:9662683,mediumseagreen:3978097,mediumslateblue:8087790,mediumspringgreen:64154,mediumturquoise:4772300,mediumvioletred:13047173,midnightblue:1644912,mintcream:16121850,mistyrose:16770273,moccasin:16770229,navajowhite:16768685,navy:128,oldlace:16643558,olive:8421376,olivedrab:7048739,orange:16753920,orangered:16729344,orchid:14315734,palegoldenrod:15657130,palegreen:10025880,paleturquoise:11529966,palevioletred:14381203,papayawhip:16773077,peachpuff:16767673,peru:13468991,pink:16761035,plum:14524637,powderblue:11591910,purple:8388736,rebeccapurple:6697881,red:16711680,rosybrown:12357519,royalblue:4286945,saddlebrown:9127187,salmon:16416882,sandybrown:16032864,seagreen:3050327,seashell:16774638,sienna:10506797,silver:12632256,skyblue:8900331,slateblue:6970061,slategray:7372944,slategrey:7372944,snow:16775930,springgreen:65407,steelblue:4620980,tan:13808780,teal:32896,thistle:14204888,tomato:16737095,turquoise:4251856,violet:15631086,wheat:16113331,white:16777215,whitesmoke:16119285,yellow:16776960,yellowgreen:10145074},Rn={h:0,s:0,l:0},Bi={h:0,s:0,l:0};function Ll(n,e,t){return t<0&&(t+=1),t>1&&(t-=1),t<1/6?n+(e-n)*6*t:t<1/2?e:t<2/3?n+(e-n)*6*(2/3-t):n}var ze=class{constructor(e,t,i){return this.isColor=!0,this.r=1,this.g=1,this.b=1,this.set(e,t,i)}set(e,t,i){if(t===void 0&&i===void 0){let s=e;s&&s.isColor?this.copy(s):typeof s=="number"?this.setHex(s):typeof s=="string"&&this.setStyle(s)}else this.setRGB(e,t,i);return this}setScalar(e){return this.r=e,this.g=e,this.b=e,this}setHex(e,t=jt){return e=Math.floor(e),this.r=(e>>16&255)/255,this.g=(e>>8&255)/255,this.b=(e&255)/255,$e.colorSpaceToWorking(this,t),this}setRGB(e,t,i,s=$e.workingColorSpace){return this.r=e,this.g=t,this.b=i,$e.colorSpaceToWorking(this,s),this}setHSL(e,t,i,s=$e.workingColorSpace){if(e=np(e,1),t=We(t,0,1),i=We(i,0,1),t===0)this.r=this.g=this.b=i;else{let r=i<=.5?i*(1+t):i+t-i*t,o=2*i-r;this.r=Ll(o,r,e+1/3),this.g=Ll(o,r,e),this.b=Ll(o,r,e-1/3)}return $e.colorSpaceToWorking(this,s),this}setStyle(e,t=jt){function i(r){r!==void 0&&parseFloat(r)<1&&Ie("Color: Alpha component of "+e+" will be ignored.")}let s;if(s=/^(\w+)\(([^\)]*)\)/.exec(e)){let r,o=s[1],a=s[2];switch(o){case"rgb":case"rgba":if(r=/^\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*(\d+(?:\.\d+)?|\.\d+)\s*)?$/.exec(a))return i(r[4]),this.setRGB(Math.min(255,parseInt(r[1],10))/255,Math.min(255,parseInt(r[2],10))/255,Math.min(255,parseInt(r[3],10))/255,t);if(r=/^\s*(\d+(?:\.\d+)?|\.\d+)\%\s*,\s*(\d+(?:\.\d+)?|\.\d+)\%\s*,\s*(\d+(?:\.\d+)?|\.\d+)\%\s*(?:,\s*(\d+(?:\.\d+)?|\.\d+)\s*)?$/.exec(a))return i(r[4]),this.setRGB(Math.min(100,parseFloat(r[1]))/100,Math.min(100,parseFloat(r[2]))/100,Math.min(100,parseFloat(r[3]))/100,t);break;case"hsl":case"hsla":if(r=/^\s*([+-]?(?:\d+(?:\.\d+)?|\.\d+))\s*,\s*(\d+(?:\.\d+)?|\.\d+)\%\s*,\s*(\d+(?:\.\d+)?|\.\d+)\%\s*(?:,\s*(\d+(?:\.\d+)?|\.\d+)\s*)?$/.exec(a))return i(r[4]),this.setHSL(parseFloat(r[1])/360,parseFloat(r[2])/100,parseFloat(r[3])/100,t);break;default:Ie("Color: Unknown color model "+e)}}else if(s=/^\#([A-Fa-f\d]+)$/.exec(e)){let r=s[1],o=r.length;if(o===3)return this.setRGB(parseInt(r.charAt(0),16)/15,parseInt(r.charAt(1),16)/15,parseInt(r.charAt(2),16)/15,t);if(o===6)return this.setHex(parseInt(r,16),t);Ie("Color: Invalid hex color "+e)}else if(e&&e.length>0)return this.setColorName(e,t);return this}setColorName(e,t=jt){let i=ju[e.toLowerCase()];return i!==void 0?this.setHex(i,t):Ie("Color: Unknown color "+e),this}clone(){return new this.constructor(this.r,this.g,this.b)}copy(e){return this.r=e.r,this.g=e.g,this.b=e.b,this}copySRGBToLinear(e){return this.r=oi(e.r),this.g=oi(e.g),this.b=oi(e.b),this}copyLinearToSRGB(e){return this.r=ds(e.r),this.g=ds(e.g),this.b=ds(e.b),this}convertSRGBToLinear(){return this.copySRGBToLinear(this),this}convertLinearToSRGB(){return this.copyLinearToSRGB(this),this}getHex(e=jt){return $e.workingToColorSpace(Ft.copy(this),e),Math.round(We(Ft.r*255,0,255))*65536+Math.round(We(Ft.g*255,0,255))*256+Math.round(We(Ft.b*255,0,255))}getHexString(e=jt){return("000000"+this.getHex(e).toString(16)).slice(-6)}getHSL(e,t=$e.workingColorSpace){$e.workingToColorSpace(Ft.copy(this),t);let i=Ft.r,s=Ft.g,r=Ft.b,o=Math.max(i,s,r),a=Math.min(i,s,r),l,c,h=(a+o)/2;if(a===o)l=0,c=0;else{let d=o-a;switch(c=h<=.5?d/(o+a):d/(2-o-a),o){case i:l=(s-r)/d+(s<r?6:0);break;case s:l=(r-i)/d+2;break;case r:l=(i-s)/d+4;break}l/=6}return e.h=l,e.s=c,e.l=h,e}getRGB(e,t=$e.workingColorSpace){return $e.workingToColorSpace(Ft.copy(this),t),e.r=Ft.r,e.g=Ft.g,e.b=Ft.b,e}getStyle(e=jt){$e.workingToColorSpace(Ft.copy(this),e);let t=Ft.r,i=Ft.g,s=Ft.b;return e!==jt?`color(${e} ${t.toFixed(3)} ${i.toFixed(3)} ${s.toFixed(3)})`:`rgb(${Math.round(t*255)},${Math.round(i*255)},${Math.round(s*255)})`}offsetHSL(e,t,i){return this.getHSL(Rn),this.setHSL(Rn.h+e,Rn.s+t,Rn.l+i)}add(e){return this.r+=e.r,this.g+=e.g,this.b+=e.b,this}addColors(e,t){return this.r=e.r+t.r,this.g=e.g+t.g,this.b=e.b+t.b,this}addScalar(e){return this.r+=e,this.g+=e,this.b+=e,this}sub(e){return this.r=Math.max(0,this.r-e.r),this.g=Math.max(0,this.g-e.g),this.b=Math.max(0,this.b-e.b),this}multiply(e){return this.r*=e.r,this.g*=e.g,this.b*=e.b,this}multiplyScalar(e){return this.r*=e,this.g*=e,this.b*=e,this}lerp(e,t){return this.r+=(e.r-this.r)*t,this.g+=(e.g-this.g)*t,this.b+=(e.b-this.b)*t,this}lerpColors(e,t,i){return this.r=e.r+(t.r-e.r)*i,this.g=e.g+(t.g-e.g)*i,this.b=e.b+(t.b-e.b)*i,this}lerpHSL(e,t){this.getHSL(Rn),e.getHSL(Bi),Rn.s===0&&(Rn.h=Bi.h),Bi.s===0&&(Bi.h=Rn.h);let i=wl(Rn.h,Bi.h,t),s=wl(Rn.s,Bi.s,t),r=wl(Rn.l,Bi.l,t);return this.setHSL(i,s,r),this}setFromVector3(e){return this.r=e.x,this.g=e.y,this.b=e.z,this}applyMatrix3(e){let t=this.r,i=this.g,s=this.b,r=e.elements;return this.r=r[0]*t+r[3]*i+r[6]*s,this.g=r[1]*t+r[4]*i+r[7]*s,this.b=r[2]*t+r[5]*i+r[8]*s,this}equals(e){return e.r===this.r&&e.g===this.g&&e.b===this.b}fromArray(e,t=0){return this.r=e[t],this.g=e[t+1],this.b=e[t+2],this}toArray(e=[],t=0){return e[t]=this.r,e[t+1]=this.g,e[t+2]=this.b,e}fromBufferAttribute(e,t){return this.r=e.getX(t),this.g=e.getY(t),this.b=e.getZ(t),this}toJSON(){return this.getHex()}*[Symbol.iterator](){yield this.r,yield this.g,yield this.b}},Ft=new ze;ze.NAMES=ju;var Hi=class extends $t{constructor(){super(),this.isScene=!0,this.type="Scene",this.background=null,this.environment=null,this.fog=null,this.backgroundBlurriness=0,this.backgroundIntensity=1,this.backgroundRotation=new en,this.environmentIntensity=1,this.environmentRotation=new en,this.overrideMaterial=null,typeof __THREE_DEVTOOLS__<"u"&&__THREE_DEVTOOLS__.dispatchEvent(new CustomEvent("observe",{detail:this}))}copy(e,t){return super.copy(e,t),this.background=e.background!==null?e.background.clone():null,this.environment=e.environment!==null?e.environment.clone():null,this.fog=e.fog!==null?e.fog.clone():null,this.backgroundBlurriness=e.backgroundBlurriness,this.backgroundIntensity=e.backgroundIntensity,this.backgroundRotation.copy(e.backgroundRotation),this.environmentIntensity=e.environmentIntensity,this.environmentRotation.copy(e.environmentRotation),this.overrideMaterial=e.overrideMaterial!==null?e.overrideMaterial.clone():null,this.matrixAutoUpdate=e.matrixAutoUpdate,this}toJSON(e){let t=super.toJSON(e);return this.fog!==null&&(t.object.fog=this.fog.toJSON()),t.object.backgroundBlurriness=this.backgroundBlurriness,t.object.backgroundIntensity=this.backgroundIntensity,t.object.backgroundRotation=this.backgroundRotation.toArray(),t.object.environmentIntensity=this.environmentIntensity,t.object.environmentRotation=this.environmentRotation.toArray(),t}},Cn=new D,ti=new D,Nl=new D,ni=new D,ns=new D,is=new D,eu=new D,Dl=new D,Fl=new D,Ul=new D,Ol=new Ze,Bl=new Ze,zl=new Ze,tr=class n{constructor(e=new D,t=new D,i=new D){this.a=e,this.b=t,this.c=i}static getNormal(e,t,i,s){s.subVectors(i,t),Cn.subVectors(e,t),s.cross(Cn);let r=s.lengthSq();return r>0?s.multiplyScalar(1/Math.sqrt(r)):s.set(0,0,0)}static getBarycoord(e,t,i,s,r){Cn.subVectors(s,t),ti.subVectors(i,t),Nl.subVectors(e,t);let o=Cn.dot(Cn),a=Cn.dot(ti),l=Cn.dot(Nl),c=ti.dot(ti),h=ti.dot(Nl),d=o*c-a*a;if(d===0)return r.set(0,0,0),null;let u=1/d,p=(c*l-a*h)*u,x=(o*h-a*l)*u;return r.set(1-p-x,x,p)}static containsPoint(e,t,i,s){return this.getBarycoord(e,t,i,s,ni)===null?!1:ni.x>=0&&ni.y>=0&&ni.x+ni.y<=1}static getInterpolation(e,t,i,s,r,o,a,l){return this.getBarycoord(e,t,i,s,ni)===null?(l.x=0,l.y=0,"z"in l&&(l.z=0),"w"in l&&(l.w=0),null):(l.setScalar(0),l.addScaledVector(r,ni.x),l.addScaledVector(o,ni.y),l.addScaledVector(a,ni.z),l)}static getInterpolatedAttribute(e,t,i,s,r,o){return Ol.setScalar(0),Bl.setScalar(0),zl.setScalar(0),Ol.fromBufferAttribute(e,t),Bl.fromBufferAttribute(e,i),zl.fromBufferAttribute(e,s),o.setScalar(0),o.addScaledVector(Ol,r.x),o.addScaledVector(Bl,r.y),o.addScaledVector(zl,r.z),o}static isFrontFacing(e,t,i,s){return Cn.subVectors(i,t),ti.subVectors(e,t),Cn.cross(ti).dot(s)<0}set(e,t,i){return this.a.copy(e),this.b.copy(t),this.c.copy(i),this}setFromPointsAndIndices(e,t,i,s){return this.a.copy(e[t]),this.b.copy(e[i]),this.c.copy(e[s]),this}setFromAttributeAndIndices(e,t,i,s){return this.a.fromBufferAttribute(e,t),this.b.fromBufferAttribute(e,i),this.c.fromBufferAttribute(e,s),this}clone(){return new this.constructor().copy(this)}copy(e){return this.a.copy(e.a),this.b.copy(e.b),this.c.copy(e.c),this}getArea(){return Cn.subVectors(this.c,this.b),ti.subVectors(this.a,this.b),Cn.cross(ti).length()*.5}getMidpoint(e){return e.addVectors(this.a,this.b).add(this.c).multiplyScalar(1/3)}getNormal(e){return n.getNormal(this.a,this.b,this.c,e)}getPlane(e){return e.setFromCoplanarPoints(this.a,this.b,this.c)}getBarycoord(e,t){return n.getBarycoord(e,this.a,this.b,this.c,t)}getInterpolation(e,t,i,s,r){return n.getInterpolation(e,this.a,this.b,this.c,t,i,s,r)}containsPoint(e){return n.containsPoint(e,this.a,this.b,this.c)}isFrontFacing(e){return n.isFrontFacing(this.a,this.b,this.c,e)}intersectsBox(e){return e.intersectsTriangle(this)}closestPointToPoint(e,t){let i=this.a,s=this.b,r=this.c,o,a;ns.subVectors(s,i),is.subVectors(r,i),Dl.subVectors(e,i);let l=ns.dot(Dl),c=is.dot(Dl);if(l<=0&&c<=0)return t.copy(i);Fl.subVectors(e,s);let h=ns.dot(Fl),d=is.dot(Fl);if(h>=0&&d<=h)return t.copy(s);let u=l*d-h*c;if(u<=0&&l>=0&&h<=0&&l-h>0)return o=l/(l-h),t.copy(i).addScaledVector(ns,o);Ul.subVectors(e,r);let p=ns.dot(Ul),x=is.dot(Ul);if(x>=0&&p<=x)return t.copy(r);let v=p*c-l*x;if(v<=0&&c>=0&&x<=0)return a=c/(c-x),t.copy(i).addScaledVector(is,a);let m=h*x-p*d;if(m<=0&&d-h>=0&&p-x>=0)return eu.subVectors(r,s),a=(d-h)/(d-h+(p-x)),t.copy(s).addScaledVector(eu,a);let f=1/(m+v+u);return o=v*f,a=u*f,t.copy(i).addScaledVector(ns,o).addScaledVector(is,a)}equals(e){return e.a.equals(this.a)&&e.b.equals(this.b)&&e.c.equals(this.c)}},Wn=class{constructor(e=new D(1/0,1/0,1/0),t=new D(-1/0,-1/0,-1/0)){this.isBox3=!0,this.min=e,this.max=t}set(e,t){return this.min.copy(e),this.max.copy(t),this}setFromArray(e){this.makeEmpty();for(let t=0,i=e.length;t<i;t+=3)this.expandByPoint(Pn.fromArray(e,t));return this}setFromBufferAttribute(e){this.makeEmpty();for(let t=0,i=e.count;t<i;t++)this.expandByPoint(Pn.fromBufferAttribute(e,t));return this}setFromPoints(e){this.makeEmpty();for(let t=0,i=e.length;t<i;t++)this.expandByPoint(e[t]);return this}setFromCenterAndSize(e,t){let i=Pn.copy(t).multiplyScalar(.5);return this.min.copy(e).sub(i),this.max.copy(e).add(i),this}setFromObject(e,t=!1){return this.makeEmpty(),this.expandByObject(e,t)}clone(){return new this.constructor().copy(this)}copy(e){return this.min.copy(e.min),this.max.copy(e.max),this}makeEmpty(){return this.min.x=this.min.y=this.min.z=1/0,this.max.x=this.max.y=this.max.z=-1/0,this}isEmpty(){return this.max.x<this.min.x||this.max.y<this.min.y||this.max.z<this.min.z}getCenter(e){return this.isEmpty()?e.set(0,0,0):e.addVectors(this.min,this.max).multiplyScalar(.5)}getSize(e){return this.isEmpty()?e.set(0,0,0):e.subVectors(this.max,this.min)}expandByPoint(e){return this.min.min(e),this.max.max(e),this}expandByVector(e){return this.min.sub(e),this.max.add(e),this}expandByScalar(e){return this.min.addScalar(-e),this.max.addScalar(e),this}expandByObject(e,t=!1){e.updateWorldMatrix(!1,!1);let i=e.geometry;if(i!==void 0){let r=i.getAttribute("position");if(t===!0&&r!==void 0&&e.isInstancedMesh!==!0&&e.isBatchedMesh!==!0)for(let o=0,a=r.count;o<a;o++)e.isMesh===!0?e.getVertexPosition(o,Pn):Pn.fromBufferAttribute(r,o),Pn.applyMatrix4(e.matrixWorld),this.expandByPoint(Pn);else e.boundingBox!==void 0?(e.boundingBox===null&&e.computeBoundingBox(),Or.copy(e.boundingBox)):(i.boundingBox===null&&i.computeBoundingBox(),Or.copy(i.boundingBox)),Or.applyMatrix4(e.matrixWorld),this.union(Or)}let s=e.children;for(let r=0,o=s.length;r<o;r++)this.expandByObject(s[r],t);return this}containsPoint(e){return e.x>=this.min.x&&e.x<=this.max.x&&e.y>=this.min.y&&e.y<=this.max.y&&e.z>=this.min.z&&e.z<=this.max.z}containsBox(e){return this.min.x<=e.min.x&&e.max.x<=this.max.x&&this.min.y<=e.min.y&&e.max.y<=this.max.y&&this.min.z<=e.min.z&&e.max.z<=this.max.z}getParameter(e,t){return t.set((e.x-this.min.x)/(this.max.x-this.min.x),(e.y-this.min.y)/(this.max.y-this.min.y),(e.z-this.min.z)/(this.max.z-this.min.z))}intersectsBox(e){return e.max.x>=this.min.x&&e.min.x<=this.max.x&&e.max.y>=this.min.y&&e.min.y<=this.max.y&&e.max.z>=this.min.z&&e.min.z<=this.max.z}intersectsSphere(e){return e.isEmpty()?!1:(this.clampPoint(e.center,Pn),Pn.distanceToSquared(e.center)<=e.radius*e.radius)}intersectsPlane(e){let t,i;return e.normal.x>0?(t=e.normal.x*this.min.x,i=e.normal.x*this.max.x):(t=e.normal.x*this.max.x,i=e.normal.x*this.min.x),e.normal.y>0?(t+=e.normal.y*this.min.y,i+=e.normal.y*this.max.y):(t+=e.normal.y*this.max.y,i+=e.normal.y*this.min.y),e.normal.z>0?(t+=e.normal.z*this.min.z,i+=e.normal.z*this.max.z):(t+=e.normal.z*this.max.z,i+=e.normal.z*this.min.z),t<=-e.constant&&i>=-e.constant}intersectsTriangle(e){if(this.isEmpty()||(this.getCenter(Ws),Br.subVectors(this.max,Ws),ss.subVectors(e.a,Ws),rs.subVectors(e.b,Ws),os.subVectors(e.c,Ws),!Gl(mp,ss,rs,os,Br)))return!1;gi.subVectors(rs,ss),xi.subVectors(os,rs),zi.subVectors(ss,os);let t=[0,-gi.z,gi.y,0,-xi.z,xi.y,0,-zi.z,zi.y,gi.z,0,-gi.x,xi.z,0,-xi.x,zi.z,0,-zi.x,-gi.y,gi.x,0,-xi.y,xi.x,0,-zi.y,zi.x,0];return Gl(t,ss,rs,os,Br)?(zr.crossVectors(gi,xi),t=[zr.x,zr.y,zr.z],Gl(t,ss,rs,os,Br)):!1}clampPoint(e,t){return t.copy(e).clamp(this.min,this.max)}distanceToPoint(e){return this.clampPoint(e,Pn).distanceTo(e)}getBoundingSphere(e){return this.isEmpty()?e.makeEmpty():(this.getCenter(e.center),e.radius=this.getSize(Pn).length()*.5),e}intersect(e){return this.min.max(e.min),this.max.min(e.max),this.isEmpty()&&this.makeEmpty(),this}union(e){return this.min.min(e.min),this.max.max(e.max),this}applyMatrix4(e){return this.isEmpty()?this:(ii[0].set(this.min.x,this.min.y,this.min.z).applyMatrix4(e),ii[1].set(this.min.x,this.min.y,this.max.z).applyMatrix4(e),ii[2].set(this.min.x,this.max.y,this.min.z).applyMatrix4(e),ii[3].set(this.min.x,this.max.y,this.max.z).applyMatrix4(e),ii[4].set(this.max.x,this.min.y,this.min.z).applyMatrix4(e),ii[5].set(this.max.x,this.min.y,this.max.z).applyMatrix4(e),ii[6].set(this.max.x,this.max.y,this.min.z).applyMatrix4(e),ii[7].set(this.max.x,this.max.y,this.max.z).applyMatrix4(e),this.setFromPoints(ii),this)}translate(e){return this.min.add(e),this.max.add(e),this}equals(e){return e.min.equals(this.min)&&e.max.equals(this.max)}toJSON(){return{min:this.min.toArray(),max:this.max.toArray()}}fromJSON(e){return this.min.fromArray(e.min),this.max.fromArray(e.max),this}},ii=[new D,new D,new D,new D,new D,new D,new D,new D],Pn=new D,Or=new Wn,ss=new D,rs=new D,os=new D,gi=new D,xi=new D,zi=new D,Ws=new D,Br=new D,zr=new D,Gi=new D,mp=[1,0,0,0,1,0,0,0,1];function Gl(n,e,t,i,s){for(let r=0,o=n.length-3;r<=o;r+=3){Gi.fromArray(n,r);let a=s.x*Math.abs(Gi.x)+s.y*Math.abs(Gi.y)+s.z*Math.abs(Gi.z),l=e.dot(Gi),c=t.dot(Gi),h=i.dot(Gi);if(Math.max(-Math.max(l,c,h),Math.min(l,c,h))>a)return!1}return!0}var gt=new D,Gr=new Ne,gp=0,ct=class extends Hn{constructor(e,t,i=!1){if(super(),Array.isArray(e))throw new TypeError("THREE.BufferAttribute: array should be a Typed Array.");this.isBufferAttribute=!0,Object.defineProperty(this,"id",{value:gp++}),this.name="",this.array=e,this.itemSize=t,this.count=e!==void 0?e.length/t:0,this.normalized=i,this.usage=$u,this.updateRanges=[],this.gpuType=Rt,this.version=0,this._normalizationScale=e!==void 0?Ac(e):void 0}onUploadCallback(){}set needsUpdate(e){e===!0&&this.version++}setUsage(e){return this.usage=e,this}addUpdateRange(e,t){this.updateRanges.push({start:e,count:t})}clearUpdateRanges(){this.updateRanges.length=0}copy(e){return this.name=e.name,this.array=new e.array.constructor(e.array),this.itemSize=e.itemSize,this.count=e.count,this.normalized=e.normalized,this.usage=e.usage,this.gpuType=e.gpuType,this._normalizationScale=e._normalizationScale,this}copyAt(e,t,i){e*=this.itemSize,i*=t.itemSize;for(let s=0,r=this.itemSize;s<r;s++)this.array[e+s]=t.array[i+s];return this}copyArray(e){return this.array.set(e),this}applyMatrix3(e){if(this.itemSize===2)for(let t=0,i=this.count;t<i;t++)Gr.fromBufferAttribute(this,t),Gr.applyMatrix3(e),this.setXY(t,Gr.x,Gr.y);else if(this.itemSize===3)for(let t=0,i=this.count;t<i;t++)gt.fromBufferAttribute(this,t),gt.applyMatrix3(e),this.setXYZ(t,gt.x,gt.y,gt.z);return this}applyMatrix4(e){for(let t=0,i=this.count;t<i;t++)gt.fromBufferAttribute(this,t),gt.applyMatrix4(e),this.setXYZ(t,gt.x,gt.y,gt.z);return this}applyNormalMatrix(e){for(let t=0,i=this.count;t<i;t++)gt.fromBufferAttribute(this,t),gt.applyNormalMatrix(e),this.setXYZ(t,gt.x,gt.y,gt.z);return this}transformDirection(e){for(let t=0,i=this.count;t<i;t++)gt.fromBufferAttribute(this,t),gt.transformDirection(e),this.setXYZ(t,gt.x,gt.y,gt.z);return this}set(e,t=0){return this.array.set(e,t),this}getComponent(e,t){let i=this.array[e*this.itemSize+t];return this.normalized&&(i=this._denormalize(i)),i}setComponent(e,t,i){return this.normalized&&(i=this._normalize(i)),this.array[e*this.itemSize+t]=i,this}getX(e){let t=this.array[e*this.itemSize];return this.normalized&&(t=this._denormalize(t)),t}setX(e,t){return this.normalized&&(t=this._normalize(t)),this.array[e*this.itemSize]=t,this}getY(e){let t=this.array[e*this.itemSize+1];return this.normalized&&(t=this._denormalize(t)),t}setY(e,t){return this.normalized&&(t=this._normalize(t)),this.array[e*this.itemSize+1]=t,this}getZ(e){let t=this.array[e*this.itemSize+2];return this.normalized&&(t=this._denormalize(t)),t}setZ(e,t){return this.normalized&&(t=this._normalize(t)),this.array[e*this.itemSize+2]=t,this}getW(e){let t=this.array[e*this.itemSize+3];return this.normalized&&(t=this._denormalize(t)),t}setW(e,t){return this.normalized&&(t=this._normalize(t)),this.array[e*this.itemSize+3]=t,this}setXY(e,t,i){return e*=this.itemSize,this.normalized&&(t=this._normalize(t),i=this._normalize(i)),this.array[e+0]=t,this.array[e+1]=i,this}setXYZ(e,t,i,s){return e*=this.itemSize,this.normalized&&(t=this._normalize(t),i=this._normalize(i),s=this._normalize(s)),this.array[e+0]=t,this.array[e+1]=i,this.array[e+2]=s,this}setXYZW(e,t,i,s,r){return e*=this.itemSize,this.normalized&&(t=this._normalize(t),i=this._normalize(i),s=this._normalize(s),r=this._normalize(r)),this.array[e+0]=t,this.array[e+1]=i,this.array[e+2]=s,this.array[e+3]=r,this}onUpload(e){return this.onUploadCallback=e,this}clone(){return new this.constructor(this.array,this.itemSize).copy(this)}toJSON(){let e={itemSize:this.itemSize,type:this.array.constructor.name,array:Array.from(this.array),normalized:this.normalized};return e.name=this.name,e.usage=this.usage,e.gpuType=this.gpuType,e}dispose(){this.dispatchEvent({type:"dispose"})}_denormalize(e){let t=this._normalizationScale;return t!==void 0?Math.max(e/t,-1):ip(e,this.array)}_normalize(e){let t=this._normalizationScale;return t!==void 0?Math.round(e*t):sp(e,this.array)}};var nr=class extends ct{constructor(e,t,i){super(new Uint16Array(e),t,i)}};var ir=class extends ct{constructor(e,t,i){super(new Uint32Array(e),t,i)}};var xn=class extends ct{constructor(e,t,i){super(new Float32Array(e),t,i)}},xp=new Wn,Xs=new D,Vl=new D,Ln=class{constructor(e=new D,t=-1){this.isSphere=!0,this.center=e,this.radius=t}set(e,t){return this.center.copy(e),this.radius=t,this}setFromPoints(e,t){let i=this.center;t!==void 0?i.copy(t):xp.setFromPoints(e).getCenter(i);let s=0;for(let r=0,o=e.length;r<o;r++)s=Math.max(s,i.distanceToSquared(e[r]));return this.radius=Math.sqrt(s),this}copy(e){return this.center.copy(e.center),this.radius=e.radius,this}isEmpty(){return this.radius<0}makeEmpty(){return this.center.set(0,0,0),this.radius=-1,this}containsPoint(e){return this.radius>=0&&e.distanceToSquared(this.center)<=this.radius*this.radius}distanceToPoint(e){return e.distanceTo(this.center)-this.radius}intersectsSphere(e){if(this.isEmpty()||e.isEmpty())return!1;let t=this.radius+e.radius;return e.center.distanceToSquared(this.center)<=t*t}intersectsBox(e){return e.intersectsSphere(this)}intersectsPlane(e){return Math.abs(e.distanceToPoint(this.center))<=this.radius}clampPoint(e,t){let i=this.center.distanceToSquared(e);return t.copy(e),i>this.radius*this.radius&&(t.sub(this.center).normalize(),t.multiplyScalar(this.radius).add(this.center)),t}getBoundingBox(e){return this.isEmpty()?(e.makeEmpty(),e):(e.set(this.center,this.center),e.expandByScalar(this.radius),e)}applyMatrix4(e){return this.center.applyMatrix4(e),this.radius=this.radius*e.getMaxScaleOnAxis(),this}translate(e){return this.center.add(e),this}expandByPoint(e){if(this.isEmpty())return this.center.copy(e),this.radius=0,this;Xs.subVectors(e,this.center);let t=Xs.lengthSq();if(t>this.radius*this.radius){let i=Math.sqrt(t),s=(i-this.radius)*.5;this.center.addScaledVector(Xs,s/i),this.radius+=s}return this}union(e){return e.isEmpty()?this:this.isEmpty()?(this.copy(e),this):(this.center.equals(e.center)===!0?this.radius=Math.max(this.radius,e.radius):(Vl.subVectors(e.center,this.center).setLength(e.radius),this.expandByPoint(Xs.copy(e.center).add(Vl)),this.expandByPoint(Xs.copy(e.center).sub(Vl))),this)}equals(e){return e.center.equals(this.center)&&e.radius===this.radius}clone(){return new this.constructor().copy(this)}toJSON(){return{radius:this.radius,center:this.center.toArray()}}fromJSON(e){return this.radius=e.radius,this.center.fromArray(e.center),this}},vp=0,pn=new Ue,kl=new $t,as=new D,Kt=new Wn,qs=new Wn,Bn=new D,Vr=new D,kr=new D,_n=class n extends Hn{constructor(){super(),this.isBufferGeometry=!0,Object.defineProperty(this,"id",{value:vp++}),this.uuid=Mr(),this.name="",this.type="BufferGeometry",this.index=null,this.indirect=null,this.indirectOffset=0,this.attributes={},this.morphAttributes={},this.morphTargetsRelative=!1,this.groups=[],this.boundingBox=null,this.boundingSphere=null,this.drawRange={start:0,count:1/0},this.userData={},this._transformed=!1}getIndex(){return this.index}setIndex(e){return Array.isArray(e)?this.index=new(Qf(e)?ir:nr)(e,1):this.index=e,this}setIndirect(e,t=0){return this.indirect=e,this.indirectOffset=t,this}getIndirect(){return this.indirect}getAttribute(e){return this.attributes[e]}setAttribute(e,t){return this.attributes[e]=t,this}deleteAttribute(e){return delete this.attributes[e],this}hasAttribute(e){return this.attributes[e]!==void 0}addGroup(e,t,i=0){this.groups.push({start:e,count:t,materialIndex:i})}clearGroups(){this.groups=[]}setDrawRange(e,t){this.drawRange.start=e,this.drawRange.count=t}applyMatrix4(e){let t=this.attributes.position;t!==void 0&&(t.applyMatrix4(e),t.needsUpdate=!0);let i=this.attributes.normal;if(i!==void 0){let r=new De().getNormalMatrix(e);i.applyNormalMatrix(r),i.needsUpdate=!0}let s=this.attributes.tangent;return s!==void 0&&(s.transformDirection(e),s.needsUpdate=!0),this.boundingBox!==null&&this.computeBoundingBox(),this.boundingSphere!==null&&this.computeBoundingSphere(),this._transformed=!0,this}applyQuaternion(e){return pn.makeRotationFromQuaternion(e),this.applyMatrix4(pn),this}rotateX(e){return pn.makeRotationX(e),this.applyMatrix4(pn),this}rotateY(e){return pn.makeRotationY(e),this.applyMatrix4(pn),this}rotateZ(e){return pn.makeRotationZ(e),this.applyMatrix4(pn),this}translate(e,t,i){return pn.makeTranslation(e,t,i),this.applyMatrix4(pn),this}scale(e,t,i){return pn.makeScale(e,t,i),this.applyMatrix4(pn),this}lookAt(e){return kl.lookAt(e),kl.updateMatrix(),this.applyMatrix4(kl.matrix),this}center(){return this.computeBoundingBox(),this.boundingBox.getCenter(as).negate(),this.translate(as.x,as.y,as.z),this}setFromPoints(e){let t=this.getAttribute("position");if(t===void 0){let i=[];for(let s=0,r=e.length;s<r;s++){let o=e[s];i.push(o.x,o.y,o.z||0)}this.setAttribute("position",new xn(i,3))}else{let i=Math.min(e.length,t.count);for(let s=0;s<i;s++){let r=e[s];t.setXYZ(s,r.x,r.y,r.z||0)}e.length>t.count&&Ie("BufferGeometry: Buffer size too small for points data. Use .dispose() and create a new geometry."),t.needsUpdate=!0}return this}computeBoundingBox(){this.boundingBox===null&&(this.boundingBox=new Wn);let e=this.attributes.position,t=this.morphAttributes.position;if(e&&e.isGLBufferAttribute){Pe("BufferGeometry.computeBoundingBox(): GLBufferAttribute requires a manual bounding box.",this),this.boundingBox.set(new D(-1/0,-1/0,-1/0),new D(1/0,1/0,1/0));return}if(e!==void 0){if(this.boundingBox.setFromBufferAttribute(e),t)for(let i=0,s=t.length;i<s;i++){let r=t[i];Kt.setFromBufferAttribute(r),this.morphTargetsRelative?(Vr.addVectors(this.boundingBox.min,Kt.min),kr.addVectors(this.boundingBox.max,Kt.max),this.boundingBox.expandByPoint(Vr),this.boundingBox.expandByPoint(kr)):(this.boundingBox.expandByPoint(Kt.min),this.boundingBox.expandByPoint(Kt.max))}}else this.boundingBox.makeEmpty();(isNaN(this.boundingBox.min.x)||isNaN(this.boundingBox.min.y)||isNaN(this.boundingBox.min.z))&&Pe('BufferGeometry.computeBoundingBox(): Computed min/max have NaN values. The "position" attribute is likely to have NaN values.',this)}computeBoundingSphere(){this.boundingSphere===null&&(this.boundingSphere=new Ln);let e=this.attributes.position,t=this.morphAttributes.position;if(e&&e.isGLBufferAttribute){Pe("BufferGeometry.computeBoundingSphere(): GLBufferAttribute requires a manual bounding sphere.",this),this.boundingSphere.set(new D,1/0);return}if(e){let i=this.boundingSphere.center;if(Kt.setFromBufferAttribute(e),t)for(let r=0,o=t.length;r<o;r++){let a=t[r];qs.setFromBufferAttribute(a),this.morphTargetsRelative?(Vr.addVectors(Kt.min,qs.min),kr.addVectors(Kt.max,qs.max),Kt.expandByPoint(Vr),Kt.expandByPoint(kr)):(Kt.expandByPoint(qs.min),Kt.expandByPoint(qs.max))}Kt.getCenter(i);let s=0;for(let r=0,o=e.count;r<o;r++)Bn.fromBufferAttribute(e,r),s=Math.max(s,i.distanceToSquared(Bn));if(t)for(let r=0,o=t.length;r<o;r++){let a=t[r],l=this.morphTargetsRelative;for(let c=0,h=a.count;c<h;c++)Bn.fromBufferAttribute(a,c),l&&(as.fromBufferAttribute(e,c),Bn.add(as)),s=Math.max(s,i.distanceToSquared(Bn))}this.boundingSphere.radius=Math.sqrt(s),isNaN(this.boundingSphere.radius)&&Pe('BufferGeometry.computeBoundingSphere(): Computed radius is NaN. The "position" attribute is likely to have NaN values.',this)}}computeTangents(){let e=this.index,t=this.attributes;if(e===null||t.position===void 0||t.normal===void 0||t.uv===void 0){Pe("BufferGeometry: .computeTangents() failed. Missing required attributes (index, position, normal or uv)");return}let i=t.position,s=t.normal,r=t.uv,o=this.getAttribute("tangent");(o===void 0||o.count!==i.count)&&(o=new ct(new Float32Array(4*i.count),4),this.setAttribute("tangent",o));let a=[],l=[],c=new Uint8Array(i.count);for(let I=0;I<i.count;I++)a[I]=new D,l[I]=new D;let h=new D,d=new D,u=new D,p=new Ne,x=new Ne,v=new Ne,m=new D,f=new D;function M(I,C,F){c[I]=c[C]=c[F]=1,h.fromBufferAttribute(i,I),d.fromBufferAttribute(i,C),u.fromBufferAttribute(i,F),p.fromBufferAttribute(r,I),x.fromBufferAttribute(r,C),v.fromBufferAttribute(r,F),d.sub(h),u.sub(h),x.sub(p),v.sub(p);let k=1/(x.x*v.y-v.x*x.y);isFinite(k)&&(m.copy(d).multiplyScalar(v.y).addScaledVector(u,-x.y).multiplyScalar(k),f.copy(u).multiplyScalar(x.x).addScaledVector(d,-v.x).multiplyScalar(k),a[I].add(m),a[C].add(m),a[F].add(m),l[I].add(f),l[C].add(f),l[F].add(f))}let T=this.groups;T.length===0&&(T=[{start:0,count:e.count}]);for(let I=0,C=T.length;I<C;++I){let F=T[I],k=F.start,N=F.count;for(let z=k,H=Math.min(e.count,k+N);z<H;z+=3)M(e.getX(z+0),e.getX(z+1),e.getX(z+2))}let w=new D,E=new D,b=new D,g=new D;function S(I){b.fromBufferAttribute(s,I),g.copy(b);let C=a[I];w.copy(C),w.sub(b.multiplyScalar(b.dot(C))).normalize(),w.lengthSq()===0&&(Math.abs(g.x)<.9?w.set(1,0,0):w.set(0,1,0),w.crossVectors(g,w).normalize()),E.crossVectors(g,C);let k=E.dot(l[I])<0?-1:1;o.setXYZW(I,w.x,w.y,w.z,k)}for(let I=0,C=i.count;I<C;++I)c[I]&&S(I);this._transformed=!0}computeVertexNormals(){let e=this.index,t=this.getAttribute("position");if(t!==void 0){let i=this.getAttribute("normal");if(i===void 0||i.count!==t.count)i=new ct(new Float32Array(t.count*3),3),this.setAttribute("normal",i);else for(let u=0,p=i.count;u<p;u++)i.setXYZ(u,0,0,0);let s=new D,r=new D,o=new D,a=new D,l=new D,c=new D,h=new D,d=new D;if(e)for(let u=0,p=e.count;u<p;u+=3){let x=e.getX(u+0),v=e.getX(u+1),m=e.getX(u+2);s.fromBufferAttribute(t,x),r.fromBufferAttribute(t,v),o.fromBufferAttribute(t,m),h.subVectors(o,r),d.subVectors(s,r),h.cross(d),a.fromBufferAttribute(i,x),l.fromBufferAttribute(i,v),c.fromBufferAttribute(i,m),a.add(h),l.add(h),c.add(h),i.setXYZ(x,a.x,a.y,a.z),i.setXYZ(v,l.x,l.y,l.z),i.setXYZ(m,c.x,c.y,c.z)}else for(let u=0,p=t.count;u<p;u+=3)s.fromBufferAttribute(t,u+0),r.fromBufferAttribute(t,u+1),o.fromBufferAttribute(t,u+2),h.subVectors(o,r),d.subVectors(s,r),h.cross(d),i.setXYZ(u+0,h.x,h.y,h.z),i.setXYZ(u+1,h.x,h.y,h.z),i.setXYZ(u+2,h.x,h.y,h.z);this.normalizeNormals(),i.needsUpdate=!0}}normalizeNormals(){let e=this.attributes.normal;for(let t=0,i=e.count;t<i;t++)Bn.fromBufferAttribute(e,t),Bn.normalize(),e.setXYZ(t,Bn.x,Bn.y,Bn.z)}toNonIndexed(){function e(a,l){let c=a.array,h=a.itemSize,d=a.normalized,u=new c.constructor(l.length*h),p=0,x=0;for(let v=0,m=l.length;v<m;v++){a.isInterleavedBufferAttribute?p=l[v]*a.data.stride+a.offset:p=l[v]*h;for(let f=0;f<h;f++)u[x++]=c[p++]}return new ct(u,h,d)}if(this.index===null)return Ie("BufferGeometry.toNonIndexed(): BufferGeometry is already non-indexed."),this;let t=new n,i=this.index.array,s=this.attributes;for(let a in s){let l=s[a],c=e(l,i);t.setAttribute(a,c)}let r=this.morphAttributes;for(let a in r){let l=[],c=r[a];for(let h=0,d=c.length;h<d;h++){let u=c[h],p=e(u,i);l.push(p)}t.morphAttributes[a]=l}t.morphTargetsRelative=this.morphTargetsRelative;let o=this.groups;for(let a=0,l=o.length;a<l;a++){let c=o[a];t.addGroup(c.start,c.count,c.materialIndex)}return t}toJSON(){let e={metadata:{version:4.7,type:"BufferGeometry",generator:"BufferGeometry.toJSON"}};if(e.uuid=this.uuid,e.type=this.parameters!==void 0&&this._transformed===!0?"BufferGeometry":this.type,e.name=this.name,Object.keys(this.userData).length>0&&(e.userData=this.userData),this.parameters!==void 0&&this._transformed!==!0){let l=this.parameters;for(let c in l)l[c]!==void 0&&(e[c]=l[c]);return e}e.data={attributes:{}};let t=this.index;t!==null&&(e.data.index={type:t.array.constructor.name,array:Array.prototype.slice.call(t.array)});let i=this.attributes;for(let l in i){let c=i[l];e.data.attributes[l]=c.toJSON(e.data)}let s={},r=!1;for(let l in this.morphAttributes){let c=this.morphAttributes[l],h=[];for(let d=0,u=c.length;d<u;d++){let p=c[d];h.push(p.toJSON(e.data))}h.length>0&&(s[l]=h,r=!0)}r&&(e.data.morphAttributes=s,e.data.morphTargetsRelative=this.morphTargetsRelative);let o=this.groups;o.length>0&&(e.data.groups=JSON.parse(JSON.stringify(o)));let a=this.boundingSphere;return a!==null&&(e.data.boundingSphere=a.toJSON()),e}clone(){return new this.constructor().copy(this)}copy(e){this.index=null,this.attributes={},this.morphAttributes={},this.groups=[],this.boundingBox=null,this.boundingSphere=null;let t={};this.name=e.name;let i=e.index;i!==null&&this.setIndex(i.clone());let s=e.attributes;for(let c in s){let h=s[c];this.setAttribute(c,h.clone(t))}let r=e.morphAttributes;for(let c in r){let h=[],d=r[c];for(let u=0,p=d.length;u<p;u++)h.push(d[u].clone(t));this.morphAttributes[c]=h}this.morphTargetsRelative=e.morphTargetsRelative;let o=e.groups;for(let c=0,h=o.length;c<h;c++){let d=o[c];this.addGroup(d.start,d.count,d.materialIndex)}let a=e.boundingBox;a!==null&&(this.boundingBox=a.clone());let l=e.boundingSphere;return l!==null&&(this.boundingSphere=l.clone()),this.drawRange.start=e.drawRange.start,this.drawRange.count=e.drawRange.count,this.userData=e.userData,this._transformed=e._transformed,this}dispose(){this.dispatchEvent({type:"dispose"})}};var Hl=new D,_p=new D,yp=new De,In=class{constructor(e=new D(1,0,0),t=0){this.isPlane=!0,this.normal=e,this.constant=t}set(e,t){return this.normal.copy(e),this.constant=t,this}setComponents(e,t,i,s){return this.normal.set(e,t,i),this.constant=s,this}setFromNormalAndCoplanarPoint(e,t){return this.normal.copy(e),this.constant=-t.dot(this.normal),this}setFromCoplanarPoints(e,t,i){let s=Hl.subVectors(i,t).cross(_p.subVectors(e,t)).normalize();return this.setFromNormalAndCoplanarPoint(s,e),this}copy(e){return this.normal.copy(e.normal),this.constant=e.constant,this}normalize(){let e=1/this.normal.length();return this.normal.multiplyScalar(e),this.constant*=e,this}negate(){return this.constant*=-1,this.normal.negate(),this}distanceToPoint(e){return this.normal.dot(e)+this.constant}distanceToSphere(e){return this.distanceToPoint(e.center)-e.radius}projectPoint(e,t){return t.copy(e).addScaledVector(this.normal,-this.distanceToPoint(e))}intersectLine(e,t,i=!0){let s=e.delta(Hl),r=this.normal.dot(s);if(r===0)return this.distanceToPoint(e.start)===0?t.copy(e.start):null;let o=-(e.start.dot(this.normal)+this.constant)/r;return i===!0&&(o<0||o>1)?null:t.copy(e.start).addScaledVector(s,o)}intersectsLine(e){let t=this.distanceToPoint(e.start),i=this.distanceToPoint(e.end);return t<0&&i>0||i<0&&t>0}intersectsBox(e){return e.intersectsPlane(this)}intersectsSphere(e){return e.intersectsPlane(this)}coplanarPoint(e){return e.copy(this.normal).multiplyScalar(-this.constant)}applyMatrix4(e,t){let i=t||yp.getNormalMatrix(e),s=this.coplanarPoint(Hl).applyMatrix4(e),r=this.normal.applyMatrix3(i).normalize();return this.constant=-s.dot(r),this}translate(e){return this.constant-=e.dot(this.normal),this}equals(e){return e.normal.equals(this.normal)&&e.constant===this.constant}clone(){return new this.constructor().copy(this)}toJSON(){return{normal:this.normal.toArray(),constant:this.constant}}fromJSON(e){return this.normal.fromArray(e.normal),this.constant=e.constant,this}},Mp=0,_i=class extends Hn{constructor(){super(),this.isMaterial=!0,Object.defineProperty(this,"id",{value:Mp++}),this.uuid=Mr(),this.name="",this.type="Material",this.blending=Ss,this.side=Ti,this.vertexColors=!1,this.opacity=1,this.transparent=!1,this.alphaHash=!1,this.blendSrc=sc,this.blendDst=ci,this.blendEquation=nn,this.blendSrcAlpha=null,this.blendDstAlpha=null,this.blendEquationAlpha=null,this.blendColor=new ze(0,0,0),this.blendAlpha=0,this.depthFunc=fs,this.depthTest=!0,this.depthWrite=!0,this.stencilWriteMask=255,this.stencilFunc=Vu,this.stencilRef=0,this.stencilFuncMask=255,this.stencilFail=lo,this.stencilZFail=lo,this.stencilZPass=lo,this.stencilWrite=!1,this.clippingPlanes=null,this.clipIntersection=!1,this.clipShadows=!1,this.shadowSide=null,this.colorWrite=!0,this.precision=null,this.polygonOffset=!1,this.polygonOffsetFactor=0,this.polygonOffsetUnits=0,this.dithering=!1,this.alphaToCoverage=!1,this.premultipliedAlpha=!1,this.forceSinglePass=!1,this.allowOverride=!0,this.visible=!0,this.toneMapped=!0,this.userData={},this.version=0,this._alphaTest=0}get alphaTest(){return this._alphaTest}set alphaTest(e){this._alphaTest>0!=e>0&&this.version++,this._alphaTest=e}onBeforeRender(){}onBeforeCompile(){}customProgramCacheKey(){return this.onBeforeCompile.toString()}setValues(e){if(e!==void 0)for(let t in e){let i=e[t];if(i===void 0){Ie(`Material: parameter '${t}' has value of undefined.`);continue}let s=this[t];if(s===void 0){Ie(`Material: '${t}' is not a property of THREE.${this.type}.`);continue}s&&s.isColor?s.set(i):s&&s.isVector2&&i&&i.isVector2||s&&s.isEuler&&i&&i.isEuler||s&&s.isVector3&&i&&i.isVector3?s.copy(i):this[t]=i}}toJSON(e){let t=e===void 0||typeof e=="string";t&&(e={textures:{},images:{}});let i={metadata:{version:4.7,type:"Material",generator:"Material.toJSON"}};i.uuid=this.uuid,i.type=this.type,i.blending=this.blending,i.side=this.side,i.shadowSide=this.shadowSide,i.vertexColors=this.vertexColors,i.opacity=this.opacity,i.transparent=this.transparent,i.blendSrc=this.blendSrc,i.blendDst=this.blendDst,i.blendEquation=this.blendEquation,i.blendSrcAlpha=this.blendSrcAlpha,i.blendDstAlpha=this.blendDstAlpha,i.blendEquationAlpha=this.blendEquationAlpha,i.blendColor=this.blendColor.getHex(),i.blendAlpha=this.blendAlpha,i.depthFunc=this.depthFunc,i.depthTest=this.depthTest,i.depthWrite=this.depthWrite,i.colorWrite=this.colorWrite,i.clipIntersection=this.clipIntersection,i.clipShadows=this.clipShadows,i.stencilWriteMask=this.stencilWriteMask,i.stencilFunc=this.stencilFunc,i.stencilRef=this.stencilRef,i.stencilFuncMask=this.stencilFuncMask,i.stencilFail=this.stencilFail,i.stencilZFail=this.stencilZFail,i.stencilZPass=this.stencilZPass,i.stencilWrite=this.stencilWrite,i.polygonOffset=this.polygonOffset,i.polygonOffsetFactor=this.polygonOffsetFactor,i.polygonOffsetUnits=this.polygonOffsetUnits,i.dithering=this.dithering,i.alphaTest=this.alphaTest,i.alphaHash=this.alphaHash,i.alphaToCoverage=this.alphaToCoverage,i.premultipliedAlpha=this.premultipliedAlpha,i.forceSinglePass=this.forceSinglePass,i.allowOverride=this.allowOverride,i.visible=this.visible,i.toneMapped=this.toneMapped,i.name=this.name,this.color&&this.color.isColor&&(i.color=this.color.getHex()),this.roughness!==void 0&&(i.roughness=this.roughness),this.metalness!==void 0&&(i.metalness=this.metalness),this.sheen!==void 0&&(i.sheen=this.sheen),this.sheenColor&&this.sheenColor.isColor&&(i.sheenColor=this.sheenColor.getHex()),this.sheenRoughness!==void 0&&(i.sheenRoughness=this.sheenRoughness),this.emissive&&this.emissive.isColor&&(i.emissive=this.emissive.getHex()),this.emissiveIntensity!==void 0&&(i.emissiveIntensity=this.emissiveIntensity),this.specular&&this.specular.isColor&&(i.specular=this.specular.getHex()),this.specularIntensity!==void 0&&(i.specularIntensity=this.specularIntensity),this.specularColor&&this.specularColor.isColor&&(i.specularColor=this.specularColor.getHex()),this.shininess!==void 0&&(i.shininess=this.shininess),this.clearcoat!==void 0&&(i.clearcoat=this.clearcoat),this.clearcoatRoughness!==void 0&&(i.clearcoatRoughness=this.clearcoatRoughness),this.diffuseRoughness!==void 0&&(i.diffuseRoughness=this.diffuseRoughness),this.diffuseRoughnessMap&&this.diffuseRoughnessMap.isTexture&&(i.diffuseRoughnessMap=this.diffuseRoughnessMap.toJSON(e).uuid),this.clearcoatMap&&this.clearcoatMap.isTexture&&(i.clearcoatMap=this.clearcoatMap.toJSON(e).uuid),this.clearcoatRoughnessMap&&this.clearcoatRoughnessMap.isTexture&&(i.clearcoatRoughnessMap=this.clearcoatRoughnessMap.toJSON(e).uuid),this.clearcoatNormalMap&&this.clearcoatNormalMap.isTexture&&(i.clearcoatNormalMap=this.clearcoatNormalMap.toJSON(e).uuid,i.clearcoatNormalScale=this.clearcoatNormalScale.toArray()),this.sheenColorMap&&this.sheenColorMap.isTexture&&(i.sheenColorMap=this.sheenColorMap.toJSON(e).uuid),this.sheenRoughnessMap&&this.sheenRoughnessMap.isTexture&&(i.sheenRoughnessMap=this.sheenRoughnessMap.toJSON(e).uuid),this.dispersion!==void 0&&(i.dispersion=this.dispersion),this.retroreflectivity!==void 0&&(i.retroreflectivity=this.retroreflectivity),this.iridescence!==void 0&&(i.iridescence=this.iridescence),this.iridescenceIOR!==void 0&&(i.iridescenceIOR=this.iridescenceIOR),this.iridescenceThicknessMinimum!==void 0&&(i.iridescenceThicknessMinimum=this.iridescenceThicknessMinimum),this.iridescenceThicknessMaximum!==void 0&&(i.iridescenceThicknessMaximum=this.iridescenceThicknessMaximum),this.iridescenceMap&&this.iridescenceMap.isTexture&&(i.iridescenceMap=this.iridescenceMap.toJSON(e).uuid),this.iridescenceThicknessMap&&this.iridescenceThicknessMap.isTexture&&(i.iridescenceThicknessMap=this.iridescenceThicknessMap.toJSON(e).uuid),this.anisotropy!==void 0&&(i.anisotropy=this.anisotropy),this.anisotropyRotation!==void 0&&(i.anisotropyRotation=this.anisotropyRotation),this.anisotropyMap&&this.anisotropyMap.isTexture&&(i.anisotropyMap=this.anisotropyMap.toJSON(e).uuid),this.map&&this.map.isTexture&&(i.map=this.map.toJSON(e).uuid),this.matcap&&this.matcap.isTexture&&(i.matcap=this.matcap.toJSON(e).uuid),this.alphaMap&&this.alphaMap.isTexture&&(i.alphaMap=this.alphaMap.toJSON(e).uuid),this.lightMap&&this.lightMap.isTexture&&(i.lightMap=this.lightMap.toJSON(e).uuid,i.lightMapIntensity=this.lightMapIntensity),this.aoMap&&this.aoMap.isTexture&&(i.aoMap=this.aoMap.toJSON(e).uuid,i.aoMapIntensity=this.aoMapIntensity),this.bumpMap&&this.bumpMap.isTexture&&(i.bumpMap=this.bumpMap.toJSON(e).uuid,i.bumpScale=this.bumpScale),this.normalMap&&this.normalMap.isTexture&&(i.normalMap=this.normalMap.toJSON(e).uuid,i.normalMapType=this.normalMapType,i.normalScale=this.normalScale.toArray()),this.displacementMap&&this.displacementMap.isTexture&&(i.displacementMap=this.displacementMap.toJSON(e).uuid,i.displacementScale=this.displacementScale,i.displacementBias=this.displacementBias),this.roughnessMap&&this.roughnessMap.isTexture&&(i.roughnessMap=this.roughnessMap.toJSON(e).uuid),this.metalnessMap&&this.metalnessMap.isTexture&&(i.metalnessMap=this.metalnessMap.toJSON(e).uuid),this.emissiveMap&&this.emissiveMap.isTexture&&(i.emissiveMap=this.emissiveMap.toJSON(e).uuid),this.specularMap&&this.specularMap.isTexture&&(i.specularMap=this.specularMap.toJSON(e).uuid),this.specularIntensityMap&&this.specularIntensityMap.isTexture&&(i.specularIntensityMap=this.specularIntensityMap.toJSON(e).uuid),this.specularColorMap&&this.specularColorMap.isTexture&&(i.specularColorMap=this.specularColorMap.toJSON(e).uuid),this.envMap&&this.envMap.isTexture&&(i.envMap=this.envMap.toJSON(e).uuid,this.combine!==void 0&&(i.combine=this.combine)),this.envMapRotation!==void 0&&(i.envMapRotation=this.envMapRotation.toArray()),this.envMapIntensity!==void 0&&(i.envMapIntensity=this.envMapIntensity),this.reflectivity!==void 0&&(i.reflectivity=this.reflectivity),this.refractionRatio!==void 0&&(i.refractionRatio=this.refractionRatio),this.gradientMap&&this.gradientMap.isTexture&&(i.gradientMap=this.gradientMap.toJSON(e).uuid),this.transmission!==void 0&&(i.transmission=this.transmission),this.transmissionMap&&this.transmissionMap.isTexture&&(i.transmissionMap=this.transmissionMap.toJSON(e).uuid),this.thickness!==void 0&&(i.thickness=this.thickness),this.thicknessMap&&this.thicknessMap.isTexture&&(i.thicknessMap=this.thicknessMap.toJSON(e).uuid),this.attenuationDistance!==void 0&&(i.attenuationDistance=this.attenuationDistance),this.attenuationColor!==void 0&&(i.attenuationColor=this.attenuationColor.getHex()),this.size!==void 0&&(i.size=this.size),this.sizeAttenuation!==void 0&&(i.sizeAttenuation=this.sizeAttenuation),Array.isArray(this.clippingPlanes)&&this.clippingPlanes.length>0&&(i.clippingPlanes=this.clippingPlanes.map(r=>r.toJSON())),this.rotation!==void 0&&(i.rotation=this.rotation),this.depthPacking!==void 0&&(i.depthPacking=this.depthPacking),this.linewidth!==void 0&&(i.linewidth=this.linewidth),this.linecap!==void 0&&(i.linecap=this.linecap),this.linejoin!==void 0&&(i.linejoin=this.linejoin),this.dashSize!==void 0&&(i.dashSize=this.dashSize),this.gapSize!==void 0&&(i.gapSize=this.gapSize),this.scale!==void 0&&(i.scale=this.scale),this.wireframe!==void 0&&(i.wireframe=this.wireframe),this.wireframeLinewidth!==void 0&&(i.wireframeLinewidth=this.wireframeLinewidth),this.wireframeLinecap!==void 0&&(i.wireframeLinecap=this.wireframeLinecap),this.wireframeLinejoin!==void 0&&(i.wireframeLinejoin=this.wireframeLinejoin),this.flatShading!==void 0&&(i.flatShading=this.flatShading),this.fog!==void 0&&(i.fog=this.fog),Object.keys(this.userData).length>0&&(i.userData=this.userData);function s(r){let o=[];for(let a in r){let l=r[a];delete l.metadata,o.push(l)}return o}if(t){let r=s(e.textures),o=s(e.images);r.length>0&&(i.textures=r),o.length>0&&(i.images=o)}return i}fromJSON(e,t){if(e.uuid!==void 0&&(this.uuid=e.uuid),e.name!==void 0&&(this.name=e.name),e.color!==void 0&&this.color!==void 0&&this.color.setHex(e.color),e.roughness!==void 0&&(this.roughness=e.roughness),e.metalness!==void 0&&(this.metalness=e.metalness),e.sheen!==void 0&&(this.sheen=e.sheen),e.sheenColor!==void 0&&(this.sheenColor=new ze().setHex(e.sheenColor)),e.sheenRoughness!==void 0&&(this.sheenRoughness=e.sheenRoughness),e.emissive!==void 0&&this.emissive!==void 0&&this.emissive.setHex(e.emissive),e.specular!==void 0&&this.specular!==void 0&&this.specular.setHex(e.specular),e.specularIntensity!==void 0&&(this.specularIntensity=e.specularIntensity),e.specularColor!==void 0&&this.specularColor!==void 0&&this.specularColor.setHex(e.specularColor),e.shininess!==void 0&&(this.shininess=e.shininess),e.clearcoat!==void 0&&(this.clearcoat=e.clearcoat),e.clearcoatRoughness!==void 0&&(this.clearcoatRoughness=e.clearcoatRoughness),e.diffuseRoughness!==void 0&&(this.diffuseRoughness=e.diffuseRoughness),e.dispersion!==void 0&&(this.dispersion=e.dispersion),e.retroreflectivity!==void 0&&(this.retroreflectivity=e.retroreflectivity),e.iridescence!==void 0&&(this.iridescence=e.iridescence),e.iridescenceIOR!==void 0&&(this.iridescenceIOR=e.iridescenceIOR),e.iridescenceThicknessMinimum!==void 0&&(this.iridescenceThicknessMinimum=e.iridescenceThicknessMinimum),e.iridescenceThicknessMaximum!==void 0&&(this.iridescenceThicknessMaximum=e.iridescenceThicknessMaximum),e.iridescenceThicknessRange!==void 0&&(this.iridescenceThicknessMinimum=e.iridescenceThicknessRange[0],this.iridescenceThicknessMaximum=e.iridescenceThicknessRange[1]),e.transmission!==void 0&&(this.transmission=e.transmission),e.thickness!==void 0&&(this.thickness=e.thickness),e.attenuationDistance!==void 0&&(this.attenuationDistance=e.attenuationDistance===null?1/0:e.attenuationDistance),e.attenuationColor!==void 0&&this.attenuationColor!==void 0&&this.attenuationColor.setHex(e.attenuationColor),e.anisotropy!==void 0&&(this.anisotropy=e.anisotropy),e.anisotropyRotation!==void 0&&(this.anisotropyRotation=e.anisotropyRotation),e.fog!==void 0&&(this.fog=e.fog),e.flatShading!==void 0&&(this.flatShading=e.flatShading),e.blending!==void 0&&(this.blending=e.blending),e.combine!==void 0&&(this.combine=e.combine),e.side!==void 0&&(this.side=e.side),e.shadowSide!==void 0&&(this.shadowSide=e.shadowSide),e.opacity!==void 0&&(this.opacity=e.opacity),e.transparent!==void 0&&(this.transparent=e.transparent),e.alphaTest!==void 0&&(this.alphaTest=e.alphaTest),e.alphaHash!==void 0&&(this.alphaHash=e.alphaHash),e.depthFunc!==void 0&&(this.depthFunc=e.depthFunc),e.depthTest!==void 0&&(this.depthTest=e.depthTest),e.depthWrite!==void 0&&(this.depthWrite=e.depthWrite),e.colorWrite!==void 0&&(this.colorWrite=e.colorWrite),e.clippingPlanes!==void 0&&(this.clippingPlanes=e.clippingPlanes.map(i=>new In().fromJSON(i))),e.clipIntersection!==void 0&&(this.clipIntersection=e.clipIntersection),e.clipShadows!==void 0&&(this.clipShadows=e.clipShadows),e.depthPacking!==void 0&&(this.depthPacking=e.depthPacking),e.blendSrc!==void 0&&(this.blendSrc=e.blendSrc),e.blendDst!==void 0&&(this.blendDst=e.blendDst),e.blendEquation!==void 0&&(this.blendEquation=e.blendEquation),e.blendSrcAlpha!==void 0&&(this.blendSrcAlpha=e.blendSrcAlpha),e.blendDstAlpha!==void 0&&(this.blendDstAlpha=e.blendDstAlpha),e.blendEquationAlpha!==void 0&&(this.blendEquationAlpha=e.blendEquationAlpha),e.blendColor!==void 0&&this.blendColor!==void 0&&this.blendColor.setHex(e.blendColor),e.blendAlpha!==void 0&&(this.blendAlpha=e.blendAlpha),e.stencilWriteMask!==void 0&&(this.stencilWriteMask=e.stencilWriteMask),e.stencilFunc!==void 0&&(this.stencilFunc=e.stencilFunc),e.stencilRef!==void 0&&(this.stencilRef=e.stencilRef),e.stencilFuncMask!==void 0&&(this.stencilFuncMask=e.stencilFuncMask),e.stencilFail!==void 0&&(this.stencilFail=e.stencilFail),e.stencilZFail!==void 0&&(this.stencilZFail=e.stencilZFail),e.stencilZPass!==void 0&&(this.stencilZPass=e.stencilZPass),e.stencilWrite!==void 0&&(this.stencilWrite=e.stencilWrite),e.wireframe!==void 0&&(this.wireframe=e.wireframe),e.wireframeLinewidth!==void 0&&(this.wireframeLinewidth=e.wireframeLinewidth),e.wireframeLinecap!==void 0&&(this.wireframeLinecap=e.wireframeLinecap),e.wireframeLinejoin!==void 0&&(this.wireframeLinejoin=e.wireframeLinejoin),e.rotation!==void 0&&(this.rotation=e.rotation),e.linewidth!==void 0&&(this.linewidth=e.linewidth),e.linecap!==void 0&&(this.linecap=e.linecap),e.linejoin!==void 0&&(this.linejoin=e.linejoin),e.dashSize!==void 0&&(this.dashSize=e.dashSize),e.gapSize!==void 0&&(this.gapSize=e.gapSize),e.scale!==void 0&&(this.scale=e.scale),e.polygonOffset!==void 0&&(this.polygonOffset=e.polygonOffset),e.polygonOffsetFactor!==void 0&&(this.polygonOffsetFactor=e.polygonOffsetFactor),e.polygonOffsetUnits!==void 0&&(this.polygonOffsetUnits=e.polygonOffsetUnits),e.dithering!==void 0&&(this.dithering=e.dithering),e.alphaToCoverage!==void 0&&(this.alphaToCoverage=e.alphaToCoverage),e.premultipliedAlpha!==void 0&&(this.premultipliedAlpha=e.premultipliedAlpha),e.forceSinglePass!==void 0&&(this.forceSinglePass=e.forceSinglePass),e.allowOverride!==void 0&&(this.allowOverride=e.allowOverride),e.visible!==void 0&&(this.visible=e.visible),e.toneMapped!==void 0&&(this.toneMapped=e.toneMapped),e.userData!==void 0&&(this.userData=e.userData),e.vertexColors!==void 0&&(typeof e.vertexColors=="number"?this.vertexColors=e.vertexColors>0:this.vertexColors=e.vertexColors),e.size!==void 0&&(this.size=e.size),e.sizeAttenuation!==void 0&&(this.sizeAttenuation=e.sizeAttenuation),e.map!==void 0&&(this.map=t[e.map]||null),e.matcap!==void 0&&(this.matcap=t[e.matcap]||null),e.alphaMap!==void 0&&(this.alphaMap=t[e.alphaMap]||null),e.bumpMap!==void 0&&(this.bumpMap=t[e.bumpMap]||null),e.bumpScale!==void 0&&(this.bumpScale=e.bumpScale),e.normalMap!==void 0&&(this.normalMap=t[e.normalMap]||null),e.normalMapType!==void 0&&(this.normalMapType=e.normalMapType),e.normalScale!==void 0){let i=e.normalScale;Array.isArray(i)===!1&&(i=[i,i]),this.normalScale=new Ne().fromArray(i)}return e.displacementMap!==void 0&&(this.displacementMap=t[e.displacementMap]||null),e.displacementScale!==void 0&&(this.displacementScale=e.displacementScale),e.displacementBias!==void 0&&(this.displacementBias=e.displacementBias),e.roughnessMap!==void 0&&(this.roughnessMap=t[e.roughnessMap]||null),e.metalnessMap!==void 0&&(this.metalnessMap=t[e.metalnessMap]||null),e.emissiveMap!==void 0&&(this.emissiveMap=t[e.emissiveMap]||null),e.emissiveIntensity!==void 0&&(this.emissiveIntensity=e.emissiveIntensity),e.specularMap!==void 0&&(this.specularMap=t[e.specularMap]||null),e.specularIntensityMap!==void 0&&(this.specularIntensityMap=t[e.specularIntensityMap]||null),e.specularColorMap!==void 0&&(this.specularColorMap=t[e.specularColorMap]||null),e.envMap!==void 0&&(this.envMap=t[e.envMap]||null),e.envMapRotation!==void 0&&this.envMapRotation.fromArray(e.envMapRotation),e.envMapIntensity!==void 0&&(this.envMapIntensity=e.envMapIntensity),e.reflectivity!==void 0&&(this.reflectivity=e.reflectivity),e.refractionRatio!==void 0&&(this.refractionRatio=e.refractionRatio),e.lightMap!==void 0&&(this.lightMap=t[e.lightMap]||null),e.lightMapIntensity!==void 0&&(this.lightMapIntensity=e.lightMapIntensity),e.aoMap!==void 0&&(this.aoMap=t[e.aoMap]||null),e.aoMapIntensity!==void 0&&(this.aoMapIntensity=e.aoMapIntensity),e.gradientMap!==void 0&&(this.gradientMap=t[e.gradientMap]||null),e.clearcoatMap!==void 0&&(this.clearcoatMap=t[e.clearcoatMap]||null),e.clearcoatRoughnessMap!==void 0&&(this.clearcoatRoughnessMap=t[e.clearcoatRoughnessMap]||null),e.clearcoatNormalMap!==void 0&&(this.clearcoatNormalMap=t[e.clearcoatNormalMap]||null),e.clearcoatNormalScale!==void 0&&(this.clearcoatNormalScale=new Ne().fromArray(e.clearcoatNormalScale)),e.diffuseRoughnessMap!==void 0&&(this.diffuseRoughnessMap=t[e.diffuseRoughnessMap]||null),e.iridescenceMap!==void 0&&(this.iridescenceMap=t[e.iridescenceMap]||null),e.iridescenceThicknessMap!==void 0&&(this.iridescenceThicknessMap=t[e.iridescenceThicknessMap]||null),e.transmissionMap!==void 0&&(this.transmissionMap=t[e.transmissionMap]||null),e.thicknessMap!==void 0&&(this.thicknessMap=t[e.thicknessMap]||null),e.anisotropyMap!==void 0&&(this.anisotropyMap=t[e.anisotropyMap]||null),e.sheenColorMap!==void 0&&(this.sheenColorMap=t[e.sheenColorMap]||null),e.sheenRoughnessMap!==void 0&&(this.sheenRoughnessMap=t[e.sheenRoughnessMap]||null),this}clone(){return new this.constructor().copy(this)}copy(e){this.name=e.name,this.blending=e.blending,this.side=e.side,this.vertexColors=e.vertexColors,this.opacity=e.opacity,this.transparent=e.transparent,this.blendSrc=e.blendSrc,this.blendDst=e.blendDst,this.blendEquation=e.blendEquation,this.blendSrcAlpha=e.blendSrcAlpha,this.blendDstAlpha=e.blendDstAlpha,this.blendEquationAlpha=e.blendEquationAlpha,this.blendColor.copy(e.blendColor),this.blendAlpha=e.blendAlpha,this.depthFunc=e.depthFunc,this.depthTest=e.depthTest,this.depthWrite=e.depthWrite,this.stencilWriteMask=e.stencilWriteMask,this.stencilFunc=e.stencilFunc,this.stencilRef=e.stencilRef,this.stencilFuncMask=e.stencilFuncMask,this.stencilFail=e.stencilFail,this.stencilZFail=e.stencilZFail,this.stencilZPass=e.stencilZPass,this.stencilWrite=e.stencilWrite;let t=e.clippingPlanes,i=null;if(t!==null){let s=t.length;i=new Array(s);for(let r=0;r!==s;++r)i[r]=t[r].clone()}return this.clippingPlanes=i,this.clipIntersection=e.clipIntersection,this.clipShadows=e.clipShadows,this.shadowSide=e.shadowSide,this.colorWrite=e.colorWrite,this.precision=e.precision,this.polygonOffset=e.polygonOffset,this.polygonOffsetFactor=e.polygonOffsetFactor,this.polygonOffsetUnits=e.polygonOffsetUnits,this.dithering=e.dithering,this.alphaTest=e.alphaTest,this.alphaHash=e.alphaHash,this.alphaToCoverage=e.alphaToCoverage,this.premultipliedAlpha=e.premultipliedAlpha,this.forceSinglePass=e.forceSinglePass,this.allowOverride=e.allowOverride,this.visible=e.visible,this.toneMapped=e.toneMapped,this.userData=JSON.parse(JSON.stringify(e.userData)),this}dispose(){this.dispatchEvent({type:"dispose"})}set needsUpdate(e){e===!0&&this.version++}};var si=new D,Wl=new D,Hr=new D,Wr=new D,bo=class{constructor(e=new D,t=new D(0,0,-1)){this.origin=e,this.direction=t}set(e,t){return this.origin.copy(e),this.direction.copy(t),this}copy(e){return this.origin.copy(e.origin),this.direction.copy(e.direction),this}at(e,t){return t.copy(this.origin).addScaledVector(this.direction,e)}lookAt(e){return this.direction.copy(e).sub(this.origin).normalize(),this}recast(e){return this.origin.copy(this.at(e,si)),this}closestPointToPoint(e,t){t.subVectors(e,this.origin);let i=t.dot(this.direction);return i<0?t.copy(this.origin):t.copy(this.origin).addScaledVector(this.direction,i)}distanceToPoint(e){return Math.sqrt(this.distanceSqToPoint(e))}distanceSqToPoint(e){let t=si.subVectors(e,this.origin).dot(this.direction);return t<0?this.origin.distanceToSquared(e):(si.copy(this.origin).addScaledVector(this.direction,t),si.distanceToSquared(e))}distanceSqToSegment(e,t,i,s){Wl.copy(e).add(t).multiplyScalar(.5),Hr.copy(t).sub(e).normalize(),Wr.copy(this.origin).sub(Wl);let r=e.distanceTo(t)*.5,o=-this.direction.dot(Hr),a=Wr.dot(this.direction),l=-Wr.dot(Hr),c=Wr.lengthSq(),h=Math.abs(1-o*o),d,u,p,x;if(h>0)if(d=o*l-a,u=o*a-l,x=r*h,d>=0)if(u>=-x)if(u<=x){let v=1/h;d*=v,u*=v,p=d*(d+o*u+2*a)+u*(o*d+u+2*l)+c}else u=r,d=Math.max(0,-(o*u+a)),p=-d*d+u*(u+2*l)+c;else u=-r,d=Math.max(0,-(o*u+a)),p=-d*d+u*(u+2*l)+c;else u<=-x?(d=Math.max(0,-(-o*r+a)),u=d>0?-r:Math.min(Math.max(-r,-l),r),p=-d*d+u*(u+2*l)+c):u<=x?(d=0,u=Math.min(Math.max(-r,-l),r),p=u*(u+2*l)+c):(d=Math.max(0,-(o*r+a)),u=d>0?r:Math.min(Math.max(-r,-l),r),p=-d*d+u*(u+2*l)+c);else u=o>0?-r:r,d=Math.max(0,-(o*u+a)),p=-d*d+u*(u+2*l)+c;return i&&i.copy(this.origin).addScaledVector(this.direction,d),s&&s.copy(Wl).addScaledVector(Hr,u),p}intersectSphere(e,t){if(e.radius<0)return null;si.subVectors(e.center,this.origin);let i=si.dot(this.direction),s=si.dot(si)-i*i,r=e.radius*e.radius;if(s>r)return null;let o=Math.sqrt(r-s),a=i-o,l=i+o;return l<0?null:a<0?this.at(l,t):this.at(a,t)}intersectsSphere(e){return e.radius<0?!1:this.distanceSqToPoint(e.center)<=e.radius*e.radius}distanceToPlane(e){let t=e.normal.dot(this.direction);if(t===0)return e.distanceToPoint(this.origin)===0?0:null;let i=-(this.origin.dot(e.normal)+e.constant)/t;return i>=0?i:null}intersectPlane(e,t){let i=this.distanceToPlane(e);return i===null?null:this.at(i,t)}intersectsPlane(e){let t=e.distanceToPoint(this.origin);return t===0||e.normal.dot(this.direction)*t<0}intersectBox(e,t){let i,s,r,o,a,l,c=1/this.direction.x,h=1/this.direction.y,d=1/this.direction.z,u=this.origin;return c>=0?(i=(e.min.x-u.x)*c,s=(e.max.x-u.x)*c):(i=(e.max.x-u.x)*c,s=(e.min.x-u.x)*c),h>=0?(r=(e.min.y-u.y)*h,o=(e.max.y-u.y)*h):(r=(e.max.y-u.y)*h,o=(e.min.y-u.y)*h),i>o||r>s||((r>i||isNaN(i))&&(i=r),(o<s||isNaN(s))&&(s=o),d>=0?(a=(e.min.z-u.z)*d,l=(e.max.z-u.z)*d):(a=(e.max.z-u.z)*d,l=(e.min.z-u.z)*d),i>l||a>s)||((a>i||i!==i)&&(i=a),(l<s||s!==s)&&(s=l),s<0)?null:this.at(i>=0?i:s,t)}intersectsBox(e){return this.intersectBox(e,si)!==null}intersectTriangle(e,t,i,s,r){let o=this.origin,a=this.direction,l=a.x,c=a.y,h=a.z,d=e.x-o.x,u=e.y-o.y,p=e.z-o.z,x=t.x-o.x,v=t.y-o.y,m=t.z-o.z,f=i.x-o.x,M=i.y-o.y,T=i.z-o.z,w=Math.abs(l),E=Math.abs(c),b=Math.abs(h),g,S,I,C,F,k,N,z,H,K,G,j;if(w>=E&&w>=b?(I=l,k=d,H=x,j=f,l>=0?(g=c,S=h,C=u,F=p,N=v,z=m,K=M,G=T):(g=h,S=c,C=p,F=u,N=m,z=v,K=T,G=M)):E>=b?(I=c,k=u,H=v,j=M,c>=0?(g=h,S=l,C=p,F=d,N=m,z=x,K=T,G=f):(g=l,S=h,C=d,F=p,N=x,z=m,K=f,G=T)):(I=h,k=p,H=m,j=T,h>=0?(g=l,S=c,C=d,F=u,N=x,z=v,K=f,G=M):(g=c,S=l,C=u,F=d,N=v,z=x,K=M,G=f)),I===0)return null;let W=g/I,Z=S/I,ge=1/I,ve=C-W*k,He=F-Z*k,Y=N-W*H,fe=z-Z*H,ye=K-W*j,Te=G-Z*j,pe=ye*fe-Te*Y,Oe=ve*Te-He*ye,pt=Y*He-fe*ve;if(s){if(pe<0||Oe<0||pt<0)return null}else if((pe<0||Oe<0||pt<0)&&(pe>0||Oe>0||pt>0))return null;let Ee=pe+Oe+pt;if(Ee===0)return null;let je=ge*(pe*k+Oe*H+pt*j);return(Ee>0?je<0:je>0)?null:this.at(je/Ee,r)}applyMatrix4(e){return this.origin.applyMatrix4(e),this.direction.transformDirection(e),this}equals(e){return e.origin.equals(this.origin)&&e.direction.equals(this.direction)}clone(){return new this.constructor().copy(this)}},So=class extends _i{constructor(e){super(),this.isMeshBasicMaterial=!0,this.type="MeshBasicMaterial",this.color=new ze(16777215),this.map=null,this.lightMap=null,this.lightMapIntensity=1,this.aoMap=null,this.aoMapIntensity=1,this.specularMap=null,this.alphaMap=null,this.envMap=null,this.envMapRotation=new en,this.combine=zo,this.reflectivity=1,this.refractionRatio=.98,this.wireframe=!1,this.wireframeLinewidth=1,this.wireframeLinecap="round",this.wireframeLinejoin="round",this.fog=!0,this.setValues(e)}copy(e){return super.copy(e),this.color.copy(e.color),this.map=e.map,this.lightMap=e.lightMap,this.lightMapIntensity=e.lightMapIntensity,this.aoMap=e.aoMap,this.aoMapIntensity=e.aoMapIntensity,this.specularMap=e.specularMap,this.alphaMap=e.alphaMap,this.envMap=e.envMap,this.envMapRotation.copy(e.envMapRotation),this.combine=e.combine,this.reflectivity=e.reflectivity,this.refractionRatio=e.refractionRatio,this.wireframe=e.wireframe,this.wireframeLinewidth=e.wireframeLinewidth,this.wireframeLinecap=e.wireframeLinecap,this.wireframeLinejoin=e.wireframeLinejoin,this.fog=e.fog,this}},tu=new Ue,Vi=new bo,Xr=new Ln,nu=new D,qr=new D,$r=new D,Yr=new D,iu=new D,su=new D,ru=new D,Zr=new Ne,Jr=new Ne,Kr=new Ne,Xl=new Ze,jr=new Ze,ou=new D,Qr=new D,ht=class extends $t{constructor(e=new _n,t=new So){super(),this.isMesh=!0,this.type="Mesh",this.geometry=e,this.material=t,this.morphTargetDictionary=void 0,this.morphTargetInfluences=void 0,this.count=1,this.updateMorphTargets()}copy(e,t){return super.copy(e,t),e.morphTargetInfluences!==void 0?this.morphTargetInfluences=e.morphTargetInfluences.slice():this.morphTargetInfluences=void 0,e.morphTargetDictionary!==void 0?this.morphTargetDictionary=Object.assign({},e.morphTargetDictionary):this.morphTargetDictionary=void 0,this.material=Array.isArray(e.material)?e.material.slice():e.material,this.geometry=e.geometry,this.count=e.count,this}updateMorphTargets(){let t=this.geometry.morphAttributes,i=Object.keys(t);if(i.length>0){let s=t[i[0]];if(s!==void 0){this.morphTargetInfluences=[],this.morphTargetDictionary={};for(let r=0,o=s.length;r<o;r++){let a=s[r].name||String(r);this.morphTargetInfluences.push(0),this.morphTargetDictionary[a]=r}}}}getVertexPosition(e,t){return this.getVertexAttribute("position",e,t)}getVertexAttribute(e,t,i){let s=this.geometry,r=s.attributes[e],o=s.morphAttributes[e],a=s.morphTargetsRelative;i.fromBufferAttribute(r,t);let l=this.morphTargetInfluences;if(o&&l){jr.setScalar(0);for(let c=0,h=o.length;c<h;c++){let d=l[c];d!==0&&(Xl.fromBufferAttribute(o[c],t),a?jr.addScaledVector(Xl,d):jr.addScaledVector(Xl.sub(i),d))}i.add(jr)}return i}intersectsFrustum(e){return e.intersectsObject(this)}raycast(e,t){let i=this.geometry,s=this.material,r=this.matrixWorld;s!==void 0&&(i.boundingSphere===null&&i.computeBoundingSphere(),Xr.copy(i.boundingSphere),Xr.applyMatrix4(r),Vi.copy(e.ray).recast(e.near),!(Xr.containsPoint(Vi.origin)===!1&&(Vi.intersectSphere(Xr,nu)===null||Vi.origin.distanceToSquared(nu)>(e.far-e.near)**2))&&(tu.copy(r).invert(),Vi.copy(e.ray).applyMatrix4(tu),!(i.boundingBox!==null&&Vi.intersectsBox(i.boundingBox)===!1)&&this._computeIntersections(e,t,Vi)))}_computeIntersections(e,t,i){let s,r=this.geometry,o=this.material,a=r.index,l=r.attributes.position,c=r.attributes.uv,h=r.attributes.uv1,d=r.attributes.normal,u=r.groups,p=r.drawRange;if(a!==null)if(Array.isArray(o))for(let x=0,v=u.length;x<v;x++){let m=u[x],f=o[m.materialIndex],M=Math.max(m.start,p.start),T=Math.min(a.count,Math.min(m.start+m.count,p.start+p.count));for(let w=M,E=T;w<E;w+=3){let b=a.getX(w),g=a.getX(w+1),S=a.getX(w+2);s=eo(this,f,e,i,c,h,d,b,g,S),s&&(s.faceIndex=Math.floor(w/3),s.face.materialIndex=m.materialIndex,t.push(s))}}else{let x=Math.max(0,p.start),v=Math.min(a.count,p.start+p.count);for(let m=x,f=v;m<f;m+=3){let M=a.getX(m),T=a.getX(m+1),w=a.getX(m+2);s=eo(this,o,e,i,c,h,d,M,T,w),s&&(s.faceIndex=Math.floor(m/3),t.push(s))}}else if(l!==void 0)if(Array.isArray(o))for(let x=0,v=u.length;x<v;x++){let m=u[x],f=o[m.materialIndex],M=Math.max(m.start,p.start),T=Math.min(l.count,Math.min(m.start+m.count,p.start+p.count));for(let w=M,E=T;w<E;w+=3){let b=w,g=w+1,S=w+2;s=eo(this,f,e,i,c,h,d,b,g,S),s&&(s.faceIndex=Math.floor(w/3),s.face.materialIndex=m.materialIndex,t.push(s))}}else{let x=Math.max(0,p.start),v=Math.min(l.count,p.start+p.count);for(let m=x,f=v;m<f;m+=3){let M=m,T=m+1,w=m+2;s=eo(this,o,e,i,c,h,d,M,T,w),s&&(s.faceIndex=Math.floor(m/3),t.push(s))}}}};function bp(n,e,t,i,s,r,o,a){let l;if(e.side===Wt?l=i.intersectTriangle(o,r,s,!0,a):l=i.intersectTriangle(s,r,o,e.side===Ti,a),l===null)return null;Qr.copy(a),Qr.applyMatrix4(n.matrixWorld);let c=t.ray.origin.distanceTo(Qr);return c<t.near||c>t.far?null:{distance:c,point:Qr.clone(),object:n}}function eo(n,e,t,i,s,r,o,a,l,c){n.getVertexAttribute("position",a,qr),n.getVertexAttribute("position",l,$r),n.getVertexAttribute("position",c,Yr);let h=bp(n,e,t,i,qr,$r,Yr,ou);if(h){let d=new D;tr.getBarycoord(ou,qr,$r,Yr,d),s&&(n.getVertexAttribute("uv",a,Zr),n.getVertexAttribute("uv",l,Jr),n.getVertexAttribute("uv",c,Kr),h.uv=new Ne().addScaledVector(Zr,d.x).addScaledVector(Jr,d.y).addScaledVector(Kr,d.z)),r&&(n.getVertexAttribute("uv1",a,Zr),n.getVertexAttribute("uv1",l,Jr),n.getVertexAttribute("uv1",c,Kr),h.uv1=new Ne().addScaledVector(Zr,d.x).addScaledVector(Jr,d.y).addScaledVector(Kr,d.z)),o&&(n.getVertexAttribute("normal",a,iu),n.getVertexAttribute("normal",l,su),n.getVertexAttribute("normal",c,ru),h.normal=new D().addScaledVector(iu,d.x).addScaledVector(su,d.y).addScaledVector(ru,d.z),h.normal.dot(i.direction)>0&&h.normal.multiplyScalar(-1));let u={a,b:l,c,normal:new D,materialIndex:0};tr.getNormal(qr,$r,Yr,u.normal),h.face=u,h.barycoord=d}return h}var yn=class extends qt{constructor(e=null,t=1,i=1,s,r,o,a,l,c=et,h=et,d,u){super(null,o,a,l,c,h,s,r,d,u),this.isDataTexture=!0,this.image={data:e,width:t,height:i},this.generateMipmaps=!1,this.flipY=!1,this.unpackAlignment=1}};var Nn=class extends ct{constructor(e,t,i,s=1){super(e,t,i),this.isInstancedBufferAttribute=!0,this.meshPerAttribute=s}copy(e){return super.copy(e),this.meshPerAttribute=e.meshPerAttribute,this}toJSON(){let e=super.toJSON();return e.meshPerAttribute=this.meshPerAttribute,e.isInstancedBufferAttribute=!0,e}},ls=new Ue,au=new Ue,to=[],lu=new Wn,Sp=new Ue,$s=new ht,Ys=new Ln,sr=class extends ht{constructor(e,t,i){super(e,t),this.isInstancedMesh=!0,this.instanceMatrix=new Nn(new Float32Array(i*16),16),this.instanceColor=null,this.morphTexture=null,this.previousMorphTexture=null,this.count=i,this.boundingBox=null,this.boundingSphere=null;for(let s=0;s<i;s++)this.setMatrixAt(s,Sp)}computeBoundingBox(){let e=this.geometry,t=this.count;this.boundingBox===null&&(this.boundingBox=new Wn),e.boundingBox===null&&e.computeBoundingBox(),this.boundingBox.makeEmpty();for(let i=0;i<t;i++)this.getMatrixAt(i,ls),lu.copy(e.boundingBox).applyMatrix4(ls),this.boundingBox.union(lu)}computeBoundingSphere(){let e=this.geometry,t=this.count;this.boundingSphere===null&&(this.boundingSphere=new Ln),e.boundingSphere===null&&e.computeBoundingSphere(),this.boundingSphere.makeEmpty();for(let i=0;i<t;i++)this.getMatrixAt(i,ls),Ys.copy(e.boundingSphere).applyMatrix4(ls),this.boundingSphere.union(Ys)}copy(e,t){return super.copy(e,t),this.instanceMatrix.copy(e.instanceMatrix),this.morphTexture=e.morphTexture!==null?e.morphTexture.clone():null,this.instanceColor=e.instanceColor!==null?e.instanceColor.clone():null,this.count=e.count,this.boundingBox=e.boundingBox!==null?e.boundingBox.clone():null,this.boundingSphere=e.boundingSphere!==null?e.boundingSphere.clone():null,this}getColorAt(e,t){return this.instanceColor===null?t.setRGB(1,1,1):t.fromArray(this.instanceColor.array,e*3)}getMatrixAt(e,t){return t.fromArray(this.instanceMatrix.array,e*16)}getMorphAt(e,t){let i=t.morphTargetInfluences,s=this.morphTexture.source.data.data,r=i.length+1,o=e*r+1;for(let a=0;a<i.length;a++)i[a]=s[o+a]}raycast(e,t){let i=this.matrixWorld,s=this.count;if($s.geometry=this.geometry,$s.material=this.material,$s.material!==void 0&&(this.boundingSphere===null&&this.computeBoundingSphere(),Ys.copy(this.boundingSphere),Ys.applyMatrix4(i),e.ray.intersectsSphere(Ys)!==!1))for(let r=0;r<s;r++){this.getMatrixAt(r,ls),au.multiplyMatrices(i,ls),$s.matrixWorld=au,$s.raycast(e,to);for(let o=0,a=to.length;o<a;o++){let l=to[o];l.instanceId=r,l.object=this,t.push(l)}to.length=0}}setColorAt(e,t){return this.instanceColor===null&&(this.instanceColor=new Nn(new Float32Array(this.instanceMatrix.count*3).fill(1),3)),t.toArray(this.instanceColor.array,e*3),this}setMatrixAt(e,t){return t.toArray(this.instanceMatrix.array,e*16),this}setMorphAt(e,t){let i=t.morphTargetInfluences,s=i.length+1;this.morphTexture===null&&(this.morphTexture=new yn(new Float32Array(s*this.count),s,this.count,Ci,Rt));let r=this.morphTexture.source.data.data,o=0;for(let c=0;c<i.length;c++)o+=i[c];let a=this.geometry.morphTargetsRelative?1:1-o,l=s*e;return r[l]=a,r.set(i,l+1),this}updateMorphTargets(){}dispose(){super.dispose(),this.instanceMatrix.dispose(),this.instanceColor!==null&&this.instanceColor.dispose(),this.morphTexture!==null&&(this.morphTexture.dispose(),this.morphTexture=null),this.previousMorphTexture!==null&&(this.previousMorphTexture.dispose(),this.previousMorphTexture=null)}},ki=new Ln,wp=new Ne(.5,.5),no=new D,yi=class{constructor(e=new In,t=new In,i=new In,s=new In,r=new In,o=new In){this.planes=[e,t,i,s,r,o]}set(e,t,i,s,r,o){let a=this.planes;return a[0].copy(e),a[1].copy(t),a[2].copy(i),a[3].copy(s),a[4].copy(r),a[5].copy(o),this}copy(e){let t=this.planes;for(let i=0;i<6;i++)t[i].copy(e.planes[i]);return this}setFromProjectionMatrix(e,t=mn,i=!1){let s=this.planes,r=e.elements,o=r[0],a=r[1],l=r[2],c=r[3],h=r[4],d=r[5],u=r[6],p=r[7],x=r[8],v=r[9],m=r[10],f=r[11],M=r[12],T=r[13],w=r[14],E=r[15];if(s[0].setComponents(c-o,p-h,f-x,E-M).normalize(),s[1].setComponents(c+o,p+h,f+x,E+M).normalize(),s[2].setComponents(c+a,p+d,f+v,E+T).normalize(),s[3].setComponents(c-a,p-d,f-v,E-T).normalize(),i)s[4].setComponents(l,u,m,w).normalize(),s[5].setComponents(c-l,p-u,f-m,E-w).normalize();else if(s[4].setComponents(c-l,p-u,f-m,E-w).normalize(),t===mn)s[5].setComponents(c+l,p+u,f+m,E+w).normalize();else if(t===ps)s[5].setComponents(l,u,m,w).normalize();else throw new Error("THREE.Frustum.setFromProjectionMatrix(): Invalid coordinate system: "+t);return this}intersectsObject(e){if(e.boundingSphere!==void 0)e.boundingSphere===null&&e.computeBoundingSphere(),ki.copy(e.boundingSphere).applyMatrix4(e.matrixWorld);else{let t=e.geometry;t.boundingSphere===null&&t.computeBoundingSphere(),ki.copy(t.boundingSphere).applyMatrix4(e.matrixWorld)}return this.intersectsSphere(ki)}intersectsSprite(e){ki.center.set(0,0,0);let t=wp.distanceTo(e.center);return ki.radius=.7071067811865476+t,ki.applyMatrix4(e.matrixWorld),this.intersectsSphere(ki)}intersectsSphere(e){let t=this.planes,i=e.center,s=-e.radius;for(let r=0;r<6;r++)if(t[r].distanceToPoint(i)<s)return!1;return!0}intersectsBox(e){let t=this.planes;for(let i=0;i<6;i++){let s=t[i];if(no.x=s.normal.x>0?e.max.x:e.min.x,no.y=s.normal.y>0?e.max.y:e.min.y,no.z=s.normal.z>0?e.max.z:e.min.z,s.distanceToPoint(no)<0)return!1}return!0}containsPoint(e){let t=this.planes;for(let i=0;i<6;i++)if(t[i].distanceToPoint(e)<0)return!1;return!0}clone(){return new this.constructor().copy(this)}},cu=new Ue,wo=class n{constructor(){this.coordinateSystem=mn,this._frustums=[],this._count=0}setFromArrayCamera(e){let t=e.cameras,i=this._frustums;for(let s=0;s<t.length;s++){let r=t[s];cu.multiplyMatrices(r.projectionMatrix,r.matrixWorldInverse),i[s]===void 0&&(i[s]=new yi),i[s].setFromProjectionMatrix(cu,r.coordinateSystem,r.reversedDepth)}return this._count=t.length,this}getFrustum(e){return this._frustums[e]}intersectsObject(e){let t=this._frustums;for(let i=0;i<this._count;i++)if(t[i].intersectsObject(e))return!0;return!1}intersectsSprite(e){let t=this._frustums;for(let i=0;i<this._count;i++)if(t[i].intersectsSprite(e))return!0;return!1}intersectsSphere(e){let t=this._frustums;for(let i=0;i<this._count;i++)if(t[i].intersectsSphere(e))return!0;return!1}intersectsBox(e){let t=this._frustums;for(let i=0;i<this._count;i++)if(t[i].intersectsBox(e))return!0;return!1}containsPoint(e){let t=this._frustums;for(let i=0;i<this._count;i++)if(t[i].containsPoint(e))return!0;return!1}copy(e){this.coordinateSystem=e.coordinateSystem;let t=this._frustums,i=e._frustums;for(let s=0;s<e._count;s++)t[s]===void 0&&(t[s]=new yi),t[s].copy(i[s]);return this._count=e._count,this}clone(){return new n().copy(this)}};var rr=class extends qt{constructor(e=[],t=hi,i,s,r,o,a,l,c,h){super(e,t,i,s,r,o,a,l,c,h),this.isCubeTexture=!0,this.flipY=!1}get images(){return this.image}set images(e){this.image=e}};var Dn=class extends qt{constructor(e,t,i=Fn,s,r,o,a=et,l=et,c,h=kn,d=1){if(h!==kn&&h!==qn)throw new Error("THREE.DepthTexture: format must be either THREE.DepthFormat or THREE.DepthStencilFormat");let u={width:e,height:t,depth:d};super(u,s,r,o,a,l,h,i,c),this.isDepthTexture=!0,this.flipY=!1,this.generateMipmaps=!1,this.compareFunction=null}copy(e){return super.copy(e),this.source=new gs(Object.assign({},e.image)),this.compareFunction=e.compareFunction,this}toJSON(e){let t=super.toJSON(e);return t.compareFunction=this.compareFunction,t}},or=class extends Dn{constructor(e,t=Fn,i=hi,s,r,o=et,a=et,l,c=kn){let h={width:e,height:e,depth:1},d=[h,h,h,h,h,h];super(e,e,t,i,s,r,o,a,l,c),this.image=d,this.isCubeDepthTexture=!0,this.isCubeTexture=!0}get images(){return this.image}set images(e){this.image=e}},ar=class extends qt{constructor(e=null){super(),this.sourceTexture=e,this.isExternalTexture=!0}copy(e){return super.copy(e),this.sourceTexture=e.sourceTexture,this}},Mi=class n extends _n{constructor(e=1,t=1,i=1,s=1,r=1,o=1){super(),this.type="BoxGeometry",this.parameters={width:e,height:t,depth:i,widthSegments:s,heightSegments:r,depthSegments:o};let a=this;s=Math.floor(s),r=Math.floor(r),o=Math.floor(o);let l=[],c=[],h=[],d=[],u=0,p=0;x("z","y","x",-1,-1,i,t,e,o,r,0),x("z","y","x",1,-1,i,t,-e,o,r,1),x("x","z","y",1,1,e,i,t,s,o,2),x("x","z","y",1,-1,e,i,-t,s,o,3),x("x","y","z",1,-1,e,t,i,s,r,4),x("x","y","z",-1,-1,e,t,-i,s,r,5),this.setIndex(l),this.setAttribute("position",new xn(c,3)),this.setAttribute("normal",new xn(h,3)),this.setAttribute("uv",new xn(d,2));function x(v,m,f,M,T,w,E,b,g,S,I){let C=w/g,F=E/S,k=w/2,N=E/2,z=b/2,H=g+1,K=S+1,G=0,j=0,W=new D;for(let Z=0;Z<K;Z++){let ge=Z*F-N;for(let ve=0;ve<H;ve++){let He=ve*C-k;W[v]=He*M,W[m]=ge*T,W[f]=z,c.push(W.x,W.y,W.z),W[v]=0,W[m]=0,W[f]=b>0?1:-1,h.push(W.x,W.y,W.z),d.push(ve/g),d.push(1-Z/S),G+=1}}for(let Z=0;Z<S;Z++)for(let ge=0;ge<g;ge++){let ve=u+ge+H*Z,He=u+ge+H*(Z+1),Y=u+(ge+1)+H*(Z+1),fe=u+(ge+1)+H*Z;l.push(ve,He,fe),l.push(He,Y,fe),j+=6}a.addGroup(p,j,I),p+=j,u+=G}}copy(e){return super.copy(e),this.parameters=Object.assign({},e.parameters),this}static fromJSON(e){return new n(e.width,e.height,e.depth,e.widthSegments,e.heightSegments,e.depthSegments)}};var Ht=class n extends _n{constructor(e=1,t=1,i=1,s=1){super(),this.type="PlaneGeometry",this.parameters={width:e,height:t,widthSegments:i,heightSegments:s};let r=e/2,o=t/2,a=Math.floor(i),l=Math.floor(s),c=a+1,h=l+1,d=e/a,u=t/l,p=[],x=[],v=[],m=[];for(let f=0;f<h;f++){let M=f*u-o;for(let T=0;T<c;T++){let w=T*d-r;x.push(w,-M,0),v.push(0,0,1),m.push(T/a),m.push(1-f/l)}}for(let f=0;f<l;f++)for(let M=0;M<a;M++){let T=M+c*f,w=M+c*(f+1),E=M+1+c*(f+1),b=M+1+c*f;p.push(T,w,b),p.push(w,E,b)}this.setIndex(p),this.setAttribute("position",new xn(x,3)),this.setAttribute("normal",new xn(v,3)),this.setAttribute("uv",new xn(m,2))}copy(e){return super.copy(e),this.parameters=Object.assign({},e.parameters),this}static fromJSON(e){return new n(e.width,e.height,e.widthSegments,e.heightSegments)}};function $i(n){let e={};for(let t in n){e[t]={};for(let i in n[t]){let s=n[t][i];if(hu(s))s.isRenderTargetTexture?(Ie("UniformsUtils: Textures of render targets cannot be cloned via cloneUniforms() or mergeUniforms()."),e[t][i]=null):e[t][i]=s.clone();else if(Array.isArray(s))if(hu(s[0])){let r=[];for(let o=0,a=s.length;o<a;o++)r[o]=s[o].clone();e[t][i]=r}else e[t][i]=s.slice();else e[t][i]=s}}return e}function Ot(n){let e={};for(let t=0;t<n.length;t++){let i=$i(n[t]);for(let s in i)e[s]=i[s]}return e}function hu(n){return n&&(n.isColor||n.isMatrix3||n.isMatrix4||n.isVector2||n.isVector3||n.isVector4||n.isTexture||n.isQuaternion)}function Ap(n){let e=[];for(let t=0;t<n.length;t++)e.push(n[t].clone());return e}function Tc(n){let e=n.getRenderTarget();return e===null?n.outputColorSpace:e.isXRRenderTarget===!0?e.texture.colorSpace:$e.workingColorSpace}var Qu={clone:$i,merge:Ot},Tp=`void main() {
	gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}`,Ep=`void main() {
	gl_FragColor = vec4( 1.0, 0.0, 0.0, 1.0 );
}`,yt=class extends _i{constructor(e){super(),this.isShaderMaterial=!0,this.type="ShaderMaterial",this.defines={},this.uniforms={},this.uniformsGroups=[],this.vertexShader=Tp,this.fragmentShader=Ep,this.linewidth=1,this.wireframe=!1,this.wireframeLinewidth=1,this.fog=!1,this.lights=!1,this.clipping=!1,this.forceSinglePass=!0,this.extensions={clipCullDistance:!1,multiDraw:!1},this.defaultAttributeValues={color:[1,1,1],uv:[0,0],uv1:[0,0]},this.index0AttributeName=void 0,this.uniformsNeedUpdate=!1,this.glslVersion=null,e!==void 0&&this.setValues(e)}copy(e){return super.copy(e),this.fragmentShader=e.fragmentShader,this.vertexShader=e.vertexShader,this.uniforms=$i(e.uniforms),this.uniformsGroups=Ap(e.uniformsGroups),this.defines=Object.assign({},e.defines),this.linewidth=e.linewidth,this.wireframe=e.wireframe,this.wireframeLinewidth=e.wireframeLinewidth,this.fog=e.fog,this.lights=e.lights,this.clipping=e.clipping,this.extensions=Object.assign({},e.extensions),this.glslVersion=e.glslVersion,this.defaultAttributeValues=Object.assign({},e.defaultAttributeValues),this.index0AttributeName=e.index0AttributeName,this.uniformsNeedUpdate=e.uniformsNeedUpdate,this}toJSON(e){let t=super.toJSON(e);t.glslVersion=this.glslVersion,t.uniforms={};for(let s in this.uniforms){let o=this.uniforms[s].value;o&&o.isTexture?t.uniforms[s]={type:"t",value:o.toJSON(e).uuid}:o&&o.isColor?t.uniforms[s]={type:"c",value:o.getHex()}:o&&o.isVector2?t.uniforms[s]={type:"v2",value:o.toArray()}:o&&o.isVector3?t.uniforms[s]={type:"v3",value:o.toArray()}:o&&o.isVector4?t.uniforms[s]={type:"v4",value:o.toArray()}:o&&o.isMatrix3?t.uniforms[s]={type:"m3",value:o.toArray()}:o&&o.isMatrix4?t.uniforms[s]={type:"m4",value:o.toArray()}:t.uniforms[s]={value:o}}Object.keys(this.defines).length>0&&(t.defines=this.defines),t.vertexShader=this.vertexShader,t.fragmentShader=this.fragmentShader,t.lights=this.lights,t.clipping=this.clipping;let i={};for(let s in this.extensions)this.extensions[s]===!0&&(i[s]=!0);return Object.keys(i).length>0&&(t.extensions=i),t}fromJSON(e,t){if(super.fromJSON(e,t),e.uniforms!==void 0)for(let i in e.uniforms){let s=e.uniforms[i];switch(this.uniforms[i]={},s.type){case"t":this.uniforms[i].value=t[s.value]||null;break;case"c":this.uniforms[i].value=new ze().setHex(s.value);break;case"v2":this.uniforms[i].value=new Ne().fromArray(s.value);break;case"v3":this.uniforms[i].value=new D().fromArray(s.value);break;case"v4":this.uniforms[i].value=new Ze().fromArray(s.value);break;case"m3":this.uniforms[i].value=new De().fromArray(s.value);break;case"m4":this.uniforms[i].value=new Ue().fromArray(s.value);break;default:this.uniforms[i].value=s.value}}if(e.defines!==void 0&&(this.defines=e.defines),e.vertexShader!==void 0&&(this.vertexShader=e.vertexShader),e.fragmentShader!==void 0&&(this.fragmentShader=e.fragmentShader),e.glslVersion!==void 0&&(this.glslVersion=e.glslVersion),e.extensions!==void 0)for(let i in e.extensions)this.extensions[i]=e.extensions[i];return e.lights!==void 0&&(this.lights=e.lights),e.clipping!==void 0&&(this.clipping=e.clipping),this}},Ao=class extends yt{constructor(e){super(e),this.isRawShaderMaterial=!0,this.type="RawShaderMaterial"}};var bi=class extends _i{constructor(e){super(),this.isMeshLambertMaterial=!0,this.type="MeshLambertMaterial",this.color=new ze(16777215),this.map=null,this.lightMap=null,this.lightMapIntensity=1,this.aoMap=null,this.aoMapIntensity=1,this.emissive=new ze(0),this.emissiveIntensity=1,this.emissiveMap=null,this.bumpMap=null,this.bumpScale=1,this.normalMap=null,this.normalMapType=Sa,this.normalScale=new Ne(1,1),this.displacementMap=null,this.displacementScale=1,this.displacementBias=0,this.specularMap=null,this.alphaMap=null,this.envMap=null,this.envMapRotation=new en,this.combine=zo,this.reflectivity=1,this.envMapIntensity=1,this.refractionRatio=.98,this.wireframe=!1,this.wireframeLinewidth=1,this.wireframeLinecap="round",this.wireframeLinejoin="round",this.flatShading=!1,this.fog=!0,this.setValues(e)}copy(e){return super.copy(e),this.color.copy(e.color),this.map=e.map,this.lightMap=e.lightMap,this.lightMapIntensity=e.lightMapIntensity,this.aoMap=e.aoMap,this.aoMapIntensity=e.aoMapIntensity,this.emissive.copy(e.emissive),this.emissiveMap=e.emissiveMap,this.emissiveIntensity=e.emissiveIntensity,this.bumpMap=e.bumpMap,this.bumpScale=e.bumpScale,this.normalMap=e.normalMap,this.normalMapType=e.normalMapType,this.normalScale.copy(e.normalScale),this.displacementMap=e.displacementMap,this.displacementScale=e.displacementScale,this.displacementBias=e.displacementBias,this.specularMap=e.specularMap,this.alphaMap=e.alphaMap,this.envMap=e.envMap,this.envMapRotation.copy(e.envMapRotation),this.combine=e.combine,this.reflectivity=e.reflectivity,this.envMapIntensity=e.envMapIntensity,this.refractionRatio=e.refractionRatio,this.wireframe=e.wireframe,this.wireframeLinewidth=e.wireframeLinewidth,this.wireframeLinecap=e.wireframeLinecap,this.wireframeLinejoin=e.wireframeLinejoin,this.flatShading=e.flatShading,this.fog=e.fog,this}},_s=class extends _i{constructor(e){super(),this.isMeshDepthMaterial=!0,this.type="MeshDepthMaterial",this.depthPacking=zu,this.map=null,this.alphaMap=null,this.displacementMap=null,this.displacementScale=1,this.displacementBias=0,this.wireframe=!1,this.wireframeLinewidth=1,this.setValues(e)}copy(e){return super.copy(e),this.depthPacking=e.depthPacking,this.map=e.map,this.alphaMap=e.alphaMap,this.displacementMap=e.displacementMap,this.displacementScale=e.displacementScale,this.displacementBias=e.displacementBias,this.wireframe=e.wireframe,this.wireframeLinewidth=e.wireframeLinewidth,this}},To=class extends _i{constructor(e){super(),this.isMeshDistanceMaterial=!0,this.type="MeshDistanceMaterial",this.map=null,this.alphaMap=null,this.displacementMap=null,this.displacementScale=1,this.displacementBias=0,this.setValues(e)}copy(e){return super.copy(e),this.map=e.map,this.alphaMap=e.alphaMap,this.displacementMap=e.displacementMap,this.displacementScale=e.displacementScale,this.displacementBias=e.displacementBias,this}};function cs(n,e){return!n||n.constructor===e?n:typeof e.BYTES_PER_ELEMENT=="number"?new e(n):Array.prototype.slice.call(n)}function io(n){return n!==void 0&&n.inTangents!==void 0&&n.outTangents!==void 0}var Si=class{constructor(e,t,i,s){this.parameterPositions=e,this._cachedIndex=0,this.resultBuffer=s!==void 0?s:new t.constructor(i),this.sampleValues=t,this.valueSize=i,this.settings=null,this.DefaultSettings_={}}evaluate(e){let t=this.parameterPositions,i=this._cachedIndex,s=t[i],r=t[i-1];n:{e:{let o;t:{i:if(!(e<s)){for(let a=i+2;;){if(s===void 0){if(e<r)break i;return i=t.length,this._cachedIndex=i,this.copySampleValue_(i-1)}if(i===a)break;if(r=s,s=t[++i],e<s)break e}o=t.length;break t}if(!(e>=r)){let a=t[1];e<a&&(i=2,r=a);for(let l=i-2;;){if(r===void 0)return this._cachedIndex=0,this.copySampleValue_(0);if(i===l)break;if(s=r,r=t[--i-1],e>=r)break e}o=i,i=0;break t}break n}for(;i<o;){let a=i+o>>>1;e<t[a]?o=a:i=a+1}if(s=t[i],r=t[i-1],r===void 0)return this._cachedIndex=0,this.copySampleValue_(0);if(s===void 0)return i=t.length,this._cachedIndex=i,this.copySampleValue_(i-1)}this._cachedIndex=i,this.intervalChanged_(i,r,s)}return this.interpolate_(i,r,e,s)}getSettings_(){return this.settings||this.DefaultSettings_}copySampleValue_(e){let t=this.resultBuffer,i=this.sampleValues,s=this.valueSize,r=e*s;for(let o=0;o!==s;++o)t[o]=i[r+o];return t}interpolate_(){throw new Error("THREE.Interpolant: Call to abstract method.")}intervalChanged_(){}},Eo=class extends Si{constructor(e,t,i,s){super(e,t,i,s),this._weightPrev=-0,this._offsetPrev=-0,this._weightNext=-0,this._offsetNext=-0,this.DefaultSettings_={endingStart:Yl,endingEnd:Yl}}intervalChanged_(e,t,i){let s=this.parameterPositions,r=e-2,o=e+1,a=s[r],l=s[o];if(a===void 0)switch(this.getSettings_().endingStart){case Zl:r=e,a=2*t-i;break;case Jl:r=s.length-2,a=t+s[r]-s[r+1];break;default:r=e,a=i}if(l===void 0)switch(this.getSettings_().endingEnd){case Zl:o=e,l=2*i-t;break;case Jl:o=1,l=i+s[1]-s[0];break;default:o=e-1,l=t}let c=(i-t)*.5,h=this.valueSize;this._weightPrev=c/(t-a),this._weightNext=c/(l-i),this._offsetPrev=r*h,this._offsetNext=o*h}interpolate_(e,t,i,s){let r=this.resultBuffer,o=this.sampleValues,a=this.valueSize,l=e*a,c=l-a,h=this._offsetPrev,d=this._offsetNext,u=this._weightPrev,p=this._weightNext,x=(i-t)/(s-t),v=x*x,m=v*x,f=-u*m+2*u*v-u*x,M=(1+u)*m+(-1.5-2*u)*v+(-.5+u)*x+1,T=(-1-p)*m+(1.5+p)*v+.5*x,w=p*m-p*v;for(let E=0;E!==a;++E)r[E]=f*o[h+E]+M*o[c+E]+T*o[l+E]+w*o[d+E];return r}},Ro=class extends Si{constructor(e,t,i,s){super(e,t,i,s)}interpolate_(e,t,i,s){let r=this.resultBuffer,o=this.sampleValues,a=this.valueSize,l=e*a,c=l-a,h=(i-t)/(s-t),d=1-h;for(let u=0;u!==a;++u)r[u]=o[c+u]*d+o[l+u]*h;return r}},Co=class extends Si{constructor(e,t,i,s){super(e,t,i,s)}interpolate_(e){return this.copySampleValue_(e-1)}},Po=class extends Si{interpolate_(e,t,i,s){let r=this.resultBuffer,o=this.sampleValues,a=this.valueSize,l=e*a,c=l-a,h=this.inTangents,d=this.outTangents;if(!h||!d){let x=(i-t)/(s-t),v=1-x;for(let m=0;m!==a;++m)r[m]=o[c+m]*v+o[l+m]*x;return r}let u=a*2,p=e-1;for(let x=0;x!==a;++x){let v=o[c+x],m=o[l+x],f=p*u+x*2,M=d[f],T=d[f+1],w=e*u+x*2,E=h[w],b=h[w+1],g=Cp(i,t,M,E,s);r[x]=ed(g,v,T,b,m)}return r}};function ed(n,e,t,i,s){let r=1-n;return r*r*r*e+3*r*r*n*t+3*r*n*n*i+n*n*n*s}function Rp(n,e,t,i,s){let r=1-n;return 3*r*r*(t-e)+6*r*n*(i-t)+3*n*n*(s-i)}function Cp(n,e,t,i,s){let r=(n-e)/(s-e);for(let o=0;o<8;o++){let a=ed(r,e,t,i,s)-n;if(Math.abs(a)<1e-10)break;let l=Rp(r,e,t,i,s);if(Math.abs(l)<1e-10)break;r=Math.max(0,Math.min(1,r-a/l))}return r}var tn=class{constructor(e,t,i,s){if(e===void 0)throw new Error("THREE.KeyframeTrack: track name is undefined");if(t===void 0||t.length===0)throw new Error("THREE.KeyframeTrack: no keyframes in track named "+e);this.name=e,this.times=cs(t,this.TimeBufferType),this.values=cs(i,this.ValueBufferType),this.setInterpolation(s||this.DefaultInterpolation)}static toJSON(e){let t=e.constructor,i;if(t.toJSON!==this.toJSON)i=t.toJSON(e);else{i={name:e.name,times:cs(e.times,Array),values:cs(e.values,Array)};let s=e.getInterpolation();s!==e.DefaultInterpolation&&(i.interpolation=s),io(e.settings)&&(i.settings={inTangents:cs(e.settings.inTangents,Array),outTangents:cs(e.settings.outTangents,Array)})}return i.type=e.ValueTypeName,i}InterpolantFactoryMethodDiscrete(e){return new Co(this.times,this.values,this.getValueSize(),e)}InterpolantFactoryMethodLinear(e){return new Ro(this.times,this.values,this.getValueSize(),e)}InterpolantFactoryMethodSmooth(e){return new Eo(this.times,this.values,this.getValueSize(),e)}InterpolantFactoryMethodBezier(e){let t=new Po(this.times,this.values,this.getValueSize(),e);return this.settings&&(t.inTangents=this.settings.inTangents,t.outTangents=this.settings.outTangents),t}setInterpolation(e){let t;switch(e){case Zs:t=this.InterpolantFactoryMethodDiscrete;break;case vo:t=this.InterpolantFactoryMethodLinear;break;case ao:t=this.InterpolantFactoryMethodSmooth;break;case $l:t=this.InterpolantFactoryMethodBezier;break}if(t===void 0){let i="unsupported interpolation for "+this.ValueTypeName+" keyframe track named "+this.name;if(this.createInterpolant===void 0)if(e!==this.DefaultInterpolation)this.setInterpolation(this.DefaultInterpolation);else throw new Error(i);return Ie("KeyframeTrack:",i),this}return this.createInterpolant=t,this}getInterpolation(){switch(this.createInterpolant){case this.InterpolantFactoryMethodDiscrete:return Zs;case this.InterpolantFactoryMethodLinear:return vo;case this.InterpolantFactoryMethodSmooth:return ao;case this.InterpolantFactoryMethodBezier:return $l}}getValueSize(){return this.values.length/this.times.length}shift(e){if(e!==0){let t=this.times;for(let i=0,s=t.length;i!==s;++i)t[i]+=e;io(this.settings)&&(uu(this.settings.inTangents,e),uu(this.settings.outTangents,e))}return this}scale(e){if(e!==1){let t=this.times;for(let i=0,s=t.length;i!==s;++i)t[i]*=e;io(this.settings)&&(du(this.settings.inTangents,e),du(this.settings.outTangents,e))}return this}trim(e,t){let i=this.times,s=i.length,r=0,o=s-1;for(;r!==s&&i[r]<e;)++r;for(;o!==-1&&i[o]>t;)--o;if(++o,r!==0||o!==s){r>=o&&(o=Math.max(o,1),r=o-1);let a=this.getValueSize();this.times=i.slice(r,o),this.values=this.values.slice(r*a,o*a)}return this}validate(){let e=!0,t=this.getValueSize();t-Math.floor(t)!==0&&(Pe("KeyframeTrack: Invalid value size in track.",this),e=!1);let i=this.times,s=this.values,r=i.length;r===0&&(Pe("KeyframeTrack: Track is empty.",this),e=!1);let o=null;for(let a=0;a!==r;a++){let l=i[a];if(typeof l=="number"&&isNaN(l)){Pe("KeyframeTrack: Time is not a valid number.",this,a,l),e=!1;break}if(o!==null&&o>l){Pe("KeyframeTrack: Out of order keys.",this,a,l,o),e=!1;break}o=l}if(s!==void 0&&tp(s))for(let a=0,l=s.length;a!==l;++a){let c=s[a];if(isNaN(c)){Pe("KeyframeTrack: Value is not a valid number.",this,a,c),e=!1;break}}return e}optimize(){let e=this.times.slice(),t=this.values.slice(),i=this.getValueSize(),s=this.getInterpolation()===ao,r=e.length-1,o=1;for(let a=1;a<r;++a){let l=!1,c=e[a],h=e[a+1];if(c!==h&&(a!==1||c!==e[0]))if(s)l=!0;else{let d=a*i,u=d-i,p=d+i;for(let x=0;x!==i;++x){let v=t[d+x];if(v!==t[u+x]||v!==t[p+x]){l=!0;break}}}if(l){if(a!==o){e[o]=e[a];let d=a*i,u=o*i;for(let p=0;p!==i;++p)t[u+p]=t[d+p]}++o}}if(r>0){e[o]=e[r];for(let a=r*i,l=o*i,c=0;c!==i;++c)t[l+c]=t[a+c];++o}return o!==e.length?(this.times=e.slice(0,o),this.values=t.slice(0,o*i)):(this.times=e,this.values=t),this}clone(){let e=this.times.slice(),t=this.values.slice(),i=this.constructor,s=new i(this.name,e,t);return s.createInterpolant=this.createInterpolant,io(this.settings)&&(s.settings={inTangents:this.settings.inTangents.slice(),outTangents:this.settings.outTangents.slice()}),s}};function uu(n,e){for(let t=0,i=n.length;t!==i;t+=2)n[t]+=e}function du(n,e){for(let t=0,i=n.length;t!==i;t+=2)n[t]*=e}tn.prototype.ValueTypeName="";tn.prototype.TimeBufferType=Float32Array;tn.prototype.ValueBufferType=Float32Array;tn.prototype.DefaultInterpolation=vo;var wi=class extends tn{constructor(e,t,i){super(e,t,i)}};wi.prototype.ValueTypeName="bool";wi.prototype.ValueBufferType=Array;wi.prototype.DefaultInterpolation=Zs;wi.prototype.InterpolantFactoryMethodLinear=void 0;wi.prototype.InterpolantFactoryMethodSmooth=void 0;var Io=class extends tn{constructor(e,t,i,s){super(e,t,i,s)}};Io.prototype.ValueTypeName="color";var Lo=class extends tn{constructor(e,t,i,s){super(e,t,i,s)}};Lo.prototype.ValueTypeName="number";var No=class extends Si{constructor(e,t,i,s){super(e,t,i,s)}interpolate_(e,t,i,s){let r=this.resultBuffer,o=this.sampleValues,a=this.valueSize,l=(i-t)/(s-t),c=e*a;for(let h=c+a;c!==h;c+=4)kt.slerpFlat(r,0,o,c-a,o,c,l);return r}},lr=class extends tn{constructor(e,t,i,s){super(e,t,i,s)}InterpolantFactoryMethodLinear(e){return new No(this.times,this.values,this.getValueSize(),e)}};lr.prototype.ValueTypeName="quaternion";lr.prototype.InterpolantFactoryMethodSmooth=void 0;var Ai=class extends tn{constructor(e,t,i){super(e,t,i)}};Ai.prototype.ValueTypeName="string";Ai.prototype.ValueBufferType=Array;Ai.prototype.DefaultInterpolation=Zs;Ai.prototype.InterpolantFactoryMethodLinear=void 0;Ai.prototype.InterpolantFactoryMethodSmooth=void 0;var Do=class extends tn{constructor(e,t,i,s){super(e,t,i,s)}};Do.prototype.ValueTypeName="vector";var Fo=class{constructor(e,t,i){let s=this,r=!1,o=0,a=0,l,c=[];this.onStart=void 0,this.onLoad=e,this.onProgress=t,this.onError=i,this._abortController=null,this.itemStart=function(h){a++,r===!1&&s.onStart!==void 0&&s.onStart(h,o,a),r=!0},this.itemEnd=function(h){o++,s.onProgress!==void 0&&s.onProgress(h,o,a),o===a&&(r=!1,s.onLoad!==void 0&&s.onLoad())},this.itemError=function(h){s.onError!==void 0&&s.onError(h)},this.resolveURL=function(h){return h=h.normalize("NFC"),l?l(h):h},this.setURLModifier=function(h){return l=h,this},this.addHandler=function(h,d){return c.push(h,d),this},this.removeHandler=function(h){let d=c.indexOf(h);return d!==-1&&c.splice(d,2),this},this.getHandler=function(h){for(let d=0,u=c.length;d<u;d+=2){let p=c[d],x=c[d+1];if(p.global&&(p.lastIndex=0),p.test(h))return x}return null},this.abort=function(){return this.abortController.abort(),this._abortController=null,this}}get abortController(){return this._abortController||(this._abortController=new AbortController),this._abortController}},td=new Fo,Uo=class{constructor(e){this.manager=e!==void 0?e:td,this.crossOrigin="anonymous",this.withCredentials=!1,this.path="",this.resourcePath="",this.requestHeader={},this.priority="auto",this.cache="default",typeof __THREE_DEVTOOLS__<"u"&&__THREE_DEVTOOLS__.dispatchEvent(new CustomEvent("observe",{detail:this}))}load(){}loadAsync(e,t){let i=this;return new Promise(function(s,r){i.load(e,s,t,r)})}parse(){}setCrossOrigin(e){return this.crossOrigin=e,this}setWithCredentials(e){return this.withCredentials=e,this}setPath(e){return this.path=e,this}setResourcePath(e){return this.resourcePath=e,this}setRequestHeader(e){return this.requestHeader=e,this}setPriority(e){return this.priority=e,this}setCache(e){return this.cache=e,this}abort(){return this}};Uo.DEFAULT_MATERIAL_NAME="__DEFAULT";var cr=class extends $t{static registerNode(e){this.prototype._lightNode=e}constructor(e,t=1){super(),this.isLight=!0,this.type="Light",this.color=new ze(e),this.intensity=t}copy(e,t){return super.copy(e,t),this.color.copy(e.color),this.intensity=e.intensity,this}toJSON(e){let t=super.toJSON(e);return t.object.color=this.color.getHex(),t.object.intensity=this.intensity,t}},hr=class extends cr{constructor(e,t,i){super(e,i),this.isHemisphereLight=!0,this.type="HemisphereLight",this.position.copy($t.DEFAULT_UP),this.updateMatrix(),this.groundColor=new ze(t)}copy(e,t){return super.copy(e,t),this.groundColor.copy(e.groundColor),this}toJSON(e){let t=super.toJSON(e);return t.object.groundColor=this.groundColor.getHex(),t}},ql=new Ue,fu=new D,pu=new D,Oo=class{constructor(e){this.camera=e,this.intensity=1,this.bias=0,this.biasNode=null,this.filterNode=null,this.shadowNode=null,this.normalBias=0,this.radius=1,this.blurSamples=8,this.mapSize=new Ne(512,512),this.mapType=Yt,this.map=null,this.mapPass=null,this.matrix=new Ue,this.autoUpdate=!0,this.needsUpdate=!1,this._frustum=new yi,this._frameExtents=new Ne(1,1),this._viewportCount=1,this._viewports=[new Ze(0,0,1,1)]}getViewportCount(){return this._viewportCount}getCamera(){return this.camera}getFrustum(){return this._frustum}updateMatrices(e){let t=this.camera;fu.setFromMatrixPosition(e.matrixWorld),t.position.copy(fu),pu.setFromMatrixPosition(e.target.matrixWorld),t.lookAt(pu),t.updateMatrixWorld(),this._updateMatrix(t,this.matrix,this._frustum)}_updateMatrix(e,t,i,s){ql.multiplyMatrices(e.projectionMatrix,e.matrixWorldInverse),i.setFromProjectionMatrix(ql,e.coordinateSystem,e.reversedDepth);let r=this._frameExtents,o=s?s.z/r.x:1,a=s?s.w/r.y:1,l=s?s.x/r.x:0,c=s?s.y/r.y:0;e.coordinateSystem===ps||e.reversedDepth?t.set(.5*o,0,0,.5*o+l,0,.5*a,0,.5*a+c,0,0,1,0,0,0,0,1):t.set(.5*o,0,0,.5*o+l,0,.5*a,0,.5*a+c,0,0,.5,.5,0,0,0,1),t.multiply(ql)}getViewport(e){return this._viewports[e]}getFrameExtents(){return this._frameExtents}dispose(){this.map&&this.map.dispose(),this.mapPass&&this.mapPass.dispose()}copy(e){return this.camera=e.camera.clone(),this.intensity=e.intensity,this.bias=e.bias,this.radius=e.radius,this.autoUpdate=e.autoUpdate,this.needsUpdate=e.needsUpdate,this.normalBias=e.normalBias,this.blurSamples=e.blurSamples,this.mapSize.copy(e.mapSize),this.mapType=e.mapType,this.biasNode=e.biasNode,this.filterNode=e.filterNode,this}clone(){return new this.constructor().copy(this)}toJSON(){let e={};return e.intensity=this.intensity,e.bias=this.bias,e.normalBias=this.normalBias,e.radius=this.radius,e.autoUpdate=this.autoUpdate,e.blurSamples=this.blurSamples,e.mapSize=this.mapSize.toArray(),e.mapType=this.mapType,e.camera=this.camera.toJSON(!1).object,delete e.camera.matrix,e}},so=new D,ro=new kt,zn=new D,ur=class extends $t{constructor(){super(),this.isCamera=!0,this.type="Camera",this.matrixWorldInverse=new Ue,this.projectionMatrix=new Ue,this.projectionMatrixInverse=new Ue,this.coordinateSystem=mn,this._reversedDepth=!1}get reversedDepth(){return this._reversedDepth}copy(e,t){return super.copy(e,t),this.matrixWorldInverse.copy(e.matrixWorldInverse),this.projectionMatrix.copy(e.projectionMatrix),this.projectionMatrixInverse.copy(e.projectionMatrixInverse),this.coordinateSystem=e.coordinateSystem,this}getWorldDirection(e){return super.getWorldDirection(e).negate()}updateMatrixWorld(e){super.updateMatrixWorld(e),this.matrixWorld.decompose(so,ro,zn),zn.x===1&&zn.y===1&&zn.z===1?this.matrixWorldInverse.copy(this.matrixWorld).invert():this.matrixWorldInverse.compose(so,ro,zn.set(1,1,1)).invert()}updateWorldMatrix(e,t,i=!1){let s=super.updateWorldMatrix(e,t,i);return this.matrixWorld.decompose(so,ro,zn),zn.x===1&&zn.y===1&&zn.z===1?this.matrixWorldInverse.copy(this.matrixWorld).invert():this.matrixWorldInverse.compose(so,ro,zn.set(1,1,1)).invert(),s}clone(){return new this.constructor().copy(this)}},vi=new D,mu=new Ne,gu=new Ne,Qt=class extends ur{constructor(e=50,t=1,i=.1,s=2e3){super(),this.isPerspectiveCamera=!0,this.type="PerspectiveCamera",this.fov=e,this.zoom=1,this.near=i,this.far=s,this.focus=10,this.aspect=t,this.view=null,this.filmGauge=35,this.filmOffset=0,this.updateProjectionMatrix()}copy(e,t){return super.copy(e,t),this.fov=e.fov,this.zoom=e.zoom,this.near=e.near,this.far=e.far,this.focus=e.focus,this.aspect=e.aspect,this.view=e.view===null?null:Object.assign({},e.view),this.filmGauge=e.filmGauge,this.filmOffset=e.filmOffset,this}setFocalLength(e){let t=.5*this.getFilmHeight()/e;this.fov=_o*2*Math.atan(t),this.updateProjectionMatrix()}getFocalLength(){let e=Math.tan(Sl*.5*this.fov);return .5*this.getFilmHeight()/e}getEffectiveFOV(){return _o*2*Math.atan(Math.tan(Sl*.5*this.fov)/this.zoom)}getFilmWidth(){return this.filmGauge*Math.min(this.aspect,1)}getFilmHeight(){return this.filmGauge/Math.max(this.aspect,1)}getViewBounds(e,t,i){vi.set(-1,-1,.5).applyMatrix4(this.projectionMatrixInverse),t.set(vi.x,vi.y).multiplyScalar(-e/vi.z),vi.set(1,1,.5).applyMatrix4(this.projectionMatrixInverse),i.set(vi.x,vi.y).multiplyScalar(-e/vi.z)}getViewSize(e,t){return this.getViewBounds(e,mu,gu),t.subVectors(gu,mu)}setViewOffset(e,t,i,s,r,o){this.aspect=e/t,this.view===null&&(this.view={enabled:!0,fullWidth:1,fullHeight:1,offsetX:0,offsetY:0,width:1,height:1}),this.view.enabled=!0,this.view.fullWidth=e,this.view.fullHeight=t,this.view.offsetX=i,this.view.offsetY=s,this.view.width=r,this.view.height=o,this.updateProjectionMatrix()}clearViewOffset(){this.view!==null&&(this.view.enabled=!1),this.updateProjectionMatrix()}updateProjectionMatrix(){let e=this.near,t=e*Math.tan(Sl*.5*this.fov)/this.zoom,i=2*t,s=this.aspect*i,r=-.5*s,o=this.view;if(this.view!==null&&this.view.enabled){let l=o.fullWidth,c=o.fullHeight;r+=o.offsetX*s/l,t-=o.offsetY*i/c,s*=o.width/l,i*=o.height/c}let a=this.filmOffset;a!==0&&(r+=e*a/this.getFilmWidth()),this.projectionMatrix.makePerspective(r,r+s,t,t-i,e,this.far,this.coordinateSystem,this.reversedDepth),this.projectionMatrixInverse.copy(this.projectionMatrix).invert()}toJSON(e){let t=super.toJSON(e);return t.object.fov=this.fov,t.object.zoom=this.zoom,t.object.near=this.near,t.object.far=this.far,t.object.focus=this.focus,t.object.aspect=this.aspect,this.view!==null&&(t.object.view=Object.assign({},this.view)),t.object.filmGauge=this.filmGauge,t.object.filmOffset=this.filmOffset,t}};var Xn=class extends ur{constructor(e=-1,t=1,i=1,s=-1,r=.1,o=2e3){super(),this.isOrthographicCamera=!0,this.type="OrthographicCamera",this.zoom=1,this.view=null,this.left=e,this.right=t,this.top=i,this.bottom=s,this.near=r,this.far=o,this.updateProjectionMatrix()}copy(e,t){return super.copy(e,t),this.left=e.left,this.right=e.right,this.top=e.top,this.bottom=e.bottom,this.near=e.near,this.far=e.far,this.zoom=e.zoom,this.view=e.view===null?null:Object.assign({},e.view),this}setViewOffset(e,t,i,s,r,o){this.view===null&&(this.view={enabled:!0,fullWidth:1,fullHeight:1,offsetX:0,offsetY:0,width:1,height:1}),this.view.enabled=!0,this.view.fullWidth=e,this.view.fullHeight=t,this.view.offsetX=i,this.view.offsetY=s,this.view.width=r,this.view.height=o,this.updateProjectionMatrix()}clearViewOffset(){this.view!==null&&(this.view.enabled=!1),this.updateProjectionMatrix()}updateProjectionMatrix(){let e=(this.right-this.left)/(2*this.zoom),t=(this.top-this.bottom)/(2*this.zoom),i=(this.right+this.left)/2,s=(this.top+this.bottom)/2,r=i-e,o=i+e,a=s+t,l=s-t;if(this.view!==null&&this.view.enabled){let c=(this.right-this.left)/this.view.fullWidth/this.zoom,h=(this.top-this.bottom)/this.view.fullHeight/this.zoom;r+=c*this.view.offsetX,o=r+c*this.view.width,a-=h*this.view.offsetY,l=a-h*this.view.height}this.projectionMatrix.makeOrthographic(r,o,a,l,this.near,this.far,this.coordinateSystem,this.reversedDepth),this.projectionMatrixInverse.copy(this.projectionMatrix).invert()}toJSON(e){let t=super.toJSON(e);return t.object.zoom=this.zoom,t.object.left=this.left,t.object.right=this.right,t.object.top=this.top,t.object.bottom=this.bottom,t.object.near=this.near,t.object.far=this.far,this.view!==null&&(t.object.view=Object.assign({},this.view)),t}},Kl=class extends Oo{constructor(){super(new Xn(-5,5,5,-5,.5,500)),this.isDirectionalLightShadow=!0}},dr=class extends cr{constructor(e,t){super(e,t),this.isDirectionalLight=!0,this.type="DirectionalLight",this.position.copy($t.DEFAULT_UP),this.updateMatrix(),this.target=new $t,this.shadow=new Kl}dispose(){super.dispose(),this.shadow.dispose()}copy(e,t){return super.copy(e,t),this.target=e.target.clone(),this.shadow=e.shadow.clone(),this}toJSON(e){let t=super.toJSON(e);return t.object.shadow=this.shadow.toJSON(),t.object.target=this.target.uuid,t}};var Wi=class extends _n{constructor(){super(),this.isInstancedBufferGeometry=!0,this.type="InstancedBufferGeometry",this.instanceCount=1/0}copy(e){return super.copy(e),this.instanceCount=e.instanceCount,this}toJSON(){let e=super.toJSON();return e.instanceCount=this.instanceCount,e.isInstancedBufferGeometry=!0,e}};var hs=-90,us=1,ys=class extends $t{constructor(e,t,i){super(),this.type="CubeCamera",this.renderTarget=i,this.coordinateSystem=null,this.activeMipmapLevel=0;let s=new Qt(hs,us,e,t);s.layers=this.layers,this.add(s);let r=new Qt(hs,us,e,t);r.layers=this.layers,this.add(r);let o=new Qt(hs,us,e,t);o.layers=this.layers,this.add(o);let a=new Qt(hs,us,e,t);a.layers=this.layers,this.add(a);let l=new Qt(hs,us,e,t);l.layers=this.layers,this.add(l);let c=new Qt(hs,us,e,t);c.layers=this.layers,this.add(c)}updateCoordinateSystem(){let e=this.coordinateSystem,t=this.children.concat(),[i,s,r,o,a,l]=t;for(let c of t)this.remove(c);if(e===mn)i.up.set(0,1,0),i.lookAt(1,0,0),s.up.set(0,1,0),s.lookAt(-1,0,0),r.up.set(0,0,-1),r.lookAt(0,1,0),o.up.set(0,0,1),o.lookAt(0,-1,0),a.up.set(0,1,0),a.lookAt(0,0,1),l.up.set(0,1,0),l.lookAt(0,0,-1);else if(e===ps)i.up.set(0,-1,0),i.lookAt(-1,0,0),s.up.set(0,-1,0),s.lookAt(1,0,0),r.up.set(0,0,1),r.lookAt(0,1,0),o.up.set(0,0,-1),o.lookAt(0,-1,0),a.up.set(0,-1,0),a.lookAt(0,0,1),l.up.set(0,-1,0),l.lookAt(0,0,-1);else throw new Error("THREE.CubeCamera.updateCoordinateSystem(): Invalid coordinate system: "+e);for(let c of t)this.add(c),c.updateMatrixWorld()}update(e,t){this.parent===null&&this.updateMatrixWorld();let{renderTarget:i,activeMipmapLevel:s}=this;this.coordinateSystem!==e.coordinateSystem&&(this.coordinateSystem=e.coordinateSystem,this.updateCoordinateSystem());let[r,o,a,l,c,h]=this.children,d=e.getRenderTarget(),u=e.getActiveCubeFace(),p=e.getActiveMipmapLevel(),x=e.xr.enabled;e.xr.enabled=!1;let v=i.texture.mipmapsAutoUpdate;i.texture.mipmapsAutoUpdate=!1;let m=!1;e.isWebGLRenderer===!0?m=e.state.buffers.depth.getReversed():m=e.reversedDepthBuffer,e.setRenderTarget(i,0,s),m&&e.autoClear===!1&&e.clearDepth(),e.render(t,r),e.setRenderTarget(i,1,s),m&&e.autoClear===!1&&e.clearDepth(),e.render(t,o),e.setRenderTarget(i,2,s),m&&e.autoClear===!1&&e.clearDepth(),e.render(t,a),e.setRenderTarget(i,3,s),m&&e.autoClear===!1&&e.clearDepth(),e.render(t,l),e.setRenderTarget(i,4,s),m&&e.autoClear===!1&&e.clearDepth(),e.render(t,c),i.texture.mipmapsAutoUpdate=v,e.setRenderTarget(i,5,s),m&&e.autoClear===!1&&e.clearDepth(),e.render(t,h),e.setRenderTarget(d,u,p),e.xr.enabled=x,i.texture.needsPMREMUpdate=!0}},Bo=class extends Qt{constructor(e=[]){super(),this.isArrayCamera=!0,this.isMultiViewCamera=!1,this.cameras=e,this.perCameraFrustumCulled=!1}};var Ec="\\[\\]\\.:\\/",Pp=new RegExp("["+Ec+"]","g"),Rc="[^"+Ec+"]",Ip="[^"+Ec.replace("\\.","")+"]",Lp=/((?:WC+[\/:])*)/.source.replace("WC",Rc),Np=/(WCOD+)?/.source.replace("WCOD",Ip),Dp=/(?:\.(WC+)(?:\[(.+)\])?)?/.source.replace("WC",Rc),Fp=/\.(WC+)(?:\[(.+)\])?/.source.replace("WC",Rc),Up=new RegExp("^"+Lp+Np+Dp+Fp+"$"),Op=["material","materials","bones","map"],oo=["__proto__","constructor","prototype"],jl=class{constructor(e,t,i){let s=i||st.parseTrackName(t);this._targetGroup=e,this._bindings=e.subscribe_(t,s)}getValue(e,t){this.bind();let i=this._targetGroup.nCachedObjects_,s=this._bindings[i];s!==void 0&&s.getValue(e,t)}setValue(e,t){let i=this._bindings;for(let s=this._targetGroup.nCachedObjects_,r=i.length;s!==r;++s)i[s].setValue(e,t)}bind(){let e=this._bindings;for(let t=this._targetGroup.nCachedObjects_,i=e.length;t!==i;++t)e[t].bind()}unbind(){let e=this._bindings;for(let t=this._targetGroup.nCachedObjects_,i=e.length;t!==i;++t)e[t].unbind()}},st=class n{constructor(e,t,i){this.path=t,this.parsedPath=i||n.parseTrackName(t),this.node=n.findNode(e,this.parsedPath.nodeName),this.rootNode=e,this.getValue=this._getValue_unbound,this.setValue=this._setValue_unbound}static create(e,t,i){return e&&e.isAnimationObjectGroup?new n.Composite(e,t,i):new n(e,t,i)}static sanitizeNodeName(e){return e.replace(/\s/g,"_").replace(Pp,"")}static parseTrackName(e){let t=Up.exec(e);if(t===null)throw new Error("THREE.PropertyBinding: Cannot parse trackName: "+e);let i={nodeName:t[2],objectName:t[3],objectIndex:t[4],propertyName:t[5],propertyIndex:t[6]},s=i.nodeName&&i.nodeName.lastIndexOf(".");if(s!==void 0&&s!==-1){let r=i.nodeName.substring(s+1);Op.indexOf(r)!==-1&&(i.nodeName=i.nodeName.substring(0,s),i.objectName=r)}if(i.propertyName===null||i.propertyName.length===0)throw new Error("THREE.PropertyBinding: can not parse propertyName from trackName: "+e);return i}static findNode(e,t){if(t===void 0||t===""||t==="."||t===-1||t===e.name||t===e.uuid)return e;if(e.skeleton){let i=e.skeleton.getBoneByName(t);if(i!==void 0)return i}if(e.children){let i=function(r){for(let o=0;o<r.length;o++){let a=r[o];if(a.name===t||a.uuid===t)return a;let l=i(a.children);if(l)return l}return null},s=i(e.children);if(s)return s}return null}_getValue_unavailable(){}_setValue_unavailable(){}_getValue_direct(e,t){e[t]=this.targetObject[this.propertyName]}_getValue_array(e,t){let i=this.resolvedProperty;for(let s=0,r=i.length;s!==r;++s)e[t++]=i[s]}_getValue_arrayElement(e,t){e[t]=this.resolvedProperty[this.propertyIndex]}_getValue_toArray(e,t){this.resolvedProperty.toArray(e,t)}_setValue_direct(e,t){this.targetObject[this.propertyName]=e[t]}_setValue_direct_setNeedsUpdate(e,t){this.targetObject[this.propertyName]=e[t],this.targetObject.needsUpdate=!0}_setValue_direct_setMatrixWorldNeedsUpdate(e,t){this.targetObject[this.propertyName]=e[t],this.targetObject.matrixWorldNeedsUpdate=!0}_setValue_array(e,t){let i=this.resolvedProperty;for(let s=0,r=i.length;s!==r;++s)i[s]=e[t++]}_setValue_array_setNeedsUpdate(e,t){let i=this.resolvedProperty;for(let s=0,r=i.length;s!==r;++s)i[s]=e[t++];this.targetObject.needsUpdate=!0}_setValue_array_setMatrixWorldNeedsUpdate(e,t){let i=this.resolvedProperty;for(let s=0,r=i.length;s!==r;++s)i[s]=e[t++];this.targetObject.matrixWorldNeedsUpdate=!0}_setValue_arrayElement(e,t){this.resolvedProperty[this.propertyIndex]=e[t]}_setValue_arrayElement_setNeedsUpdate(e,t){this.resolvedProperty[this.propertyIndex]=e[t],this.targetObject.needsUpdate=!0}_setValue_arrayElement_setMatrixWorldNeedsUpdate(e,t){this.resolvedProperty[this.propertyIndex]=e[t],this.targetObject.matrixWorldNeedsUpdate=!0}_setValue_fromArray(e,t){this.resolvedProperty.fromArray(e,t)}_setValue_fromArray_setNeedsUpdate(e,t){this.resolvedProperty.fromArray(e,t),this.targetObject.needsUpdate=!0}_setValue_fromArray_setMatrixWorldNeedsUpdate(e,t){this.resolvedProperty.fromArray(e,t),this.targetObject.matrixWorldNeedsUpdate=!0}_getValue_unbound(e,t){this.bind(),this.getValue(e,t)}_setValue_unbound(e,t){this.bind(),this.setValue(e,t)}bind(){let e=this.node,t=this.parsedPath,i=t.objectName,s=t.propertyName,r=t.propertyIndex;if(e||(e=n.findNode(this.rootNode,t.nodeName),this.node=e),this.getValue=this._getValue_unavailable,this.setValue=this._setValue_unavailable,!e){Ie("PropertyBinding: No target node found for track: "+this.path+".");return}if(oo.includes(i)||oo.includes(t.objectIndex)||oo.includes(s)||oo.includes(r)){Pe("PropertyBinding: Can not bind to unsafe property for track: "+this.path+".");return}if(i){let c=t.objectIndex;switch(i){case"materials":if(!e.material){Pe("PropertyBinding: Can not bind to material as node does not have a material.",this);return}if(!e.material.materials){Pe("PropertyBinding: Can not bind to material.materials as node.material does not have a materials array.",this);return}e=e.material.materials;break;case"bones":if(!e.skeleton){Pe("PropertyBinding: Can not bind to bones as node does not have a skeleton.",this);return}e=e.skeleton.bones;for(let h=0;h<e.length;h++)if(e[h].name===c){c=h;break}break;case"map":if("map"in e){e=e.map;break}if(!e.material){Pe("PropertyBinding: Can not bind to material as node does not have a material.",this);return}if(!e.material.map){Pe("PropertyBinding: Can not bind to material.map as node.material does not have a map.",this);return}e=e.material.map;break;default:if(e[i]===void 0){Pe("PropertyBinding: Can not bind to objectName of node undefined.",this);return}e=e[i]}if(c!==void 0){if(e[c]===void 0){Pe("PropertyBinding: Trying to bind to objectIndex of objectName, but is undefined.",this,e);return}e=e[c]}}let o=e[s];if(o===void 0){let c=t.nodeName;Pe("PropertyBinding: Trying to update property for track: "+c+"."+s+" but it wasn't found.",e);return}let a=this.Versioning.None;this.targetObject=e,e.isMaterial===!0?a=this.Versioning.NeedsUpdate:e.isObject3D===!0&&(a=this.Versioning.MatrixWorldNeedsUpdate);let l=this.BindingType.Direct;if(r!==void 0){if(s==="morphTargetInfluences"){if(!e.geometry){Pe("PropertyBinding: Can not bind to morphTargetInfluences because node does not have a geometry.",this);return}if(!e.geometry.morphAttributes){Pe("PropertyBinding: Can not bind to morphTargetInfluences because node does not have a geometry.morphAttributes.",this);return}e.morphTargetDictionary[r]!==void 0&&(r=e.morphTargetDictionary[r])}if(o[r]===void 0){Pe("PropertyBinding: Trying to update property index for track: "+this.path+" but it wasn't found.",e);return}l=this.BindingType.ArrayElement,this.resolvedProperty=o,this.propertyIndex=r}else o.fromArray!==void 0&&o.toArray!==void 0?(l=this.BindingType.HasFromToArray,this.resolvedProperty=o):Array.isArray(o)?(l=this.BindingType.EntireArray,this.resolvedProperty=o):this.propertyName=s;this.getValue=this.GetterByBindingType[l],this.setValue=this.SetterByBindingTypeAndVersioning[l][a]}unbind(){this.node=null,this.getValue=this._getValue_unbound,this.setValue=this._setValue_unbound}};st.Composite=jl;st.prototype.BindingType={Direct:0,EntireArray:1,ArrayElement:2,HasFromToArray:3};st.prototype.Versioning={None:0,NeedsUpdate:1,MatrixWorldNeedsUpdate:2};st.prototype.GetterByBindingType=[st.prototype._getValue_direct,st.prototype._getValue_array,st.prototype._getValue_arrayElement,st.prototype._getValue_toArray];st.prototype.SetterByBindingTypeAndVersioning=[[st.prototype._setValue_direct,st.prototype._setValue_direct_setNeedsUpdate,st.prototype._setValue_direct_setMatrixWorldNeedsUpdate],[st.prototype._setValue_array,st.prototype._setValue_array_setNeedsUpdate,st.prototype._setValue_array_setMatrixWorldNeedsUpdate],[st.prototype._setValue_arrayElement,st.prototype._setValue_arrayElement_setNeedsUpdate,st.prototype._setValue_arrayElement_setMatrixWorldNeedsUpdate],[st.prototype._setValue_fromArray,st.prototype._setValue_fromArray_setNeedsUpdate,st.prototype._setValue_fromArray_setMatrixWorldNeedsUpdate]];var _y=new Float32Array(1);var Ql=class{static{this.prototype.isMatrix2=!0}constructor(e,t,i,s){this.elements=[1,0,0,1],e!==void 0&&this.set(e,t,i,s)}identity(){return this.set(1,0,0,1),this}fromArray(e,t=0){for(let i=0;i<4;i++)this.elements[i]=e[i+t];return this}set(e,t,i,s){let r=this.elements;return r[0]=e,r[2]=t,r[1]=i,r[3]=s,this}};var ri=Bp();function Bp(){let n=new ArrayBuffer(4),e=new Float32Array(n),t=new Uint32Array(n),i=new Uint32Array(512),s=new Uint32Array(512);for(let l=0;l<256;++l){let c=l-127;c<-27?(i[l]=0,i[l|256]=32768,s[l]=24,s[l|256]=24):c<-14?(i[l]=1024>>-c-14,i[l|256]=1024>>-c-14|32768,s[l]=-c-1,s[l|256]=-c-1):c<=15?(i[l]=c+15<<10,i[l|256]=c+15<<10|32768,s[l]=13,s[l|256]=13):c<128?(i[l]=31744,i[l|256]=64512,s[l]=24,s[l|256]=24):(i[l]=31744,i[l|256]=64512,s[l]=13,s[l|256]=13)}let r=new Uint32Array(2048),o=new Uint32Array(64),a=new Uint32Array(64);for(let l=1;l<1024;++l){let c=l<<13,h=0;for(;(c&8388608)===0;)c<<=1,h-=8388608;c&=-8388609,h+=947912704,r[l]=c|h}for(let l=1024;l<2048;++l)r[l]=939524096+(l-1024<<13);for(let l=1;l<31;++l)o[l]=l<<23;o[31]=1199570944,o[32]=2147483648;for(let l=33;l<63;++l)o[l]=2147483648+(l-32<<23);o[63]=3347054592;for(let l=1;l<64;++l)l!==32&&(a[l]=1024);return{floatView:e,uint32View:t,baseTable:i,shiftTable:s,mantissaTable:r,exponentTable:o,offsetTable:a}}function zp(n){Math.abs(n)>65504&&Ie("DataUtils.toHalfFloat(): Value out of range."),n=We(n,-65504,65504),ri.floatView[0]=n;let e=ri.uint32View[0],t=e>>23&511;return ri.baseTable[t]+((e&8388607)>>ri.shiftTable[t])}function Gp(n){let e=n>>10;return ri.uint32View[0]=ri.mantissaTable[ri.offsetTable[e]+(n&1023)]+ri.exponentTable[e],ri.floatView[0]}var Ms=class{static toHalfFloat(e){return zp(e)}static fromHalfFloat(e){return Gp(e)}};function Cc(n,e,t,i){let s=Vp(i);switch(t){case vc:return n*e;case Ci:return n*e/s.components*s.byteLength;case Wo:return n*e/s.components*s.byteLength;case $n:return n*e*2/s.components*s.byteLength;case Xo:return n*e*2/s.components*s.byteLength;case _c:return n*e*3/s.components*s.byteLength;case Ut:return n*e*4/s.components*s.byteLength;case qo:return n*e*4/s.components*s.byteLength;case mr:case gr:return Math.floor((n+3)/4)*Math.floor((e+3)/4)*8;case xr:case vr:return Math.floor((n+3)/4)*Math.floor((e+3)/4)*16;case Yo:case Jo:return Math.max(n,16)*Math.max(e,8)/4;case $o:case Zo:return Math.max(n,8)*Math.max(e,8)/2;case Ko:case jo:case ea:case ta:return Math.floor((n+3)/4)*Math.floor((e+3)/4)*8;case Qo:case _r:case na:return Math.floor((n+3)/4)*Math.floor((e+3)/4)*16;case ia:return Math.floor((n+3)/4)*Math.floor((e+3)/4)*16;case sa:return Math.floor((n+4)/5)*Math.floor((e+3)/4)*16;case ra:return Math.floor((n+4)/5)*Math.floor((e+4)/5)*16;case oa:return Math.floor((n+5)/6)*Math.floor((e+4)/5)*16;case aa:return Math.floor((n+5)/6)*Math.floor((e+5)/6)*16;case la:return Math.floor((n+7)/8)*Math.floor((e+4)/5)*16;case ca:return Math.floor((n+7)/8)*Math.floor((e+5)/6)*16;case ha:return Math.floor((n+7)/8)*Math.floor((e+7)/8)*16;case ua:return Math.floor((n+9)/10)*Math.floor((e+4)/5)*16;case da:return Math.floor((n+9)/10)*Math.floor((e+5)/6)*16;case fa:return Math.floor((n+9)/10)*Math.floor((e+7)/8)*16;case pa:return Math.floor((n+9)/10)*Math.floor((e+9)/10)*16;case ma:return Math.floor((n+11)/12)*Math.floor((e+9)/10)*16;case ga:return Math.floor((n+11)/12)*Math.floor((e+11)/12)*16;case xa:case va:case _a:return Math.ceil(n/4)*Math.ceil(e/4)*16;case ya:case Ma:return Math.ceil(n/4)*Math.ceil(e/4)*8;case yr:case ba:return Math.ceil(n/4)*Math.ceil(e/4)*16}throw new Error(`Unable to determine texture byte length for ${t} format.`)}function Vp(n){switch(n){case Yt:case pc:return{byteLength:1,components:1};case ws:case mc:case Ct:return{byteLength:2,components:1};case ko:case Ho:return{byteLength:2,components:4};case Fn:case Vo:case Rt:return{byteLength:4,components:1};case gc:case xc:return{byteLength:4,components:3}}throw new Error(`THREE.TextureUtils: Unknown texture type ${n}.`)}typeof __THREE_DEVTOOLS__<"u"&&__THREE_DEVTOOLS__.dispatchEvent(new CustomEvent("register",{detail:{revision:"188"}}));typeof window<"u"&&(window.__THREE__?Ie("WARNING: Multiple instances of Three.js being imported."):window.__THREE__="188");function Sd(){let n=null,e=!1,t=null,i=null;function s(r,o){i=n.requestAnimationFrame(s),t(r,o)}return{start:function(){e!==!0&&t!==null&&n!==null&&(i=n.requestAnimationFrame(s),e=!0)},stop:function(){n!==null&&n.cancelAnimationFrame(i),e=!1},setAnimationLoop:function(r){t=r},setContext:function(r){n=r}}}function Hp(n){let e=new WeakMap;function t(l,c){let h=l.array,d=l.usage,u=h.byteLength,p=n.createBuffer();n.bindBuffer(c,p),n.bufferData(c,h,d),l.onUploadCallback();let x;if(h instanceof Float32Array)x=n.FLOAT;else if(typeof Float16Array<"u"&&h instanceof Float16Array)x=n.HALF_FLOAT;else if(h instanceof Uint16Array)x=n.UNSIGNED_SHORT;else if(h instanceof Int16Array)x=n.SHORT;else if(h instanceof Uint32Array)x=n.UNSIGNED_INT;else if(h instanceof Int32Array)x=n.INT;else if(h instanceof Int8Array)x=n.BYTE;else if(h instanceof Uint8Array)x=n.UNSIGNED_BYTE;else if(h instanceof Uint8ClampedArray)x=n.UNSIGNED_BYTE;else throw new Error("THREE.WebGLAttributes: Unsupported buffer data format: "+h);return{buffer:p,type:x,bytesPerElement:h.BYTES_PER_ELEMENT,version:l.version,size:u}}function i(l,c,h){let d=c.array,u=c.updateRanges;if(n.bindBuffer(h,l),u.length===0)n.bufferSubData(h,0,d);else{u.sort(s);let p=0;for(let x=1;x<u.length;x++){let v=u[p],m=u[x];m.start<=v.start+v.count+1?v.count=Math.max(v.count,m.start+m.count-v.start):(++p,u[p]=m)}u.length=p+1;for(let x=0,v=u.length;x<v;x++){let m=u[x];n.bufferSubData(h,m.start*d.BYTES_PER_ELEMENT,d,m.start,m.count)}c.clearUpdateRanges()}c.onUploadCallback()}function s(l,c){return l.start-c.start}function r(l){return l.isInterleavedBufferAttribute&&(l=l.data),e.get(l)}function o(l){l.isInterleavedBufferAttribute&&(l=l.data);let c=e.get(l);c&&(n.deleteBuffer(c.buffer),e.delete(l))}function a(l,c){if(l.isInterleavedBufferAttribute&&(l=l.data),l.isGLBufferAttribute){let d=e.get(l);(!d||d.version<l.version)&&e.set(l,{buffer:l.buffer,type:l.type,bytesPerElement:l.elementSize,version:l.version});return}let h=e.get(l);if(h===void 0)e.set(l,t(l,c));else if(h.version<l.version){if(h.size!==l.array.byteLength)throw new Error("THREE.WebGLAttributes: The size of the buffer attribute's array buffer does not match the original size. Resizing buffer attributes is not supported.");i(h.buffer,l,c),h.version=l.version}}return{get:r,remove:o,update:a}}var Wp=`#ifdef USE_ALPHAHASH
	if ( diffuseColor.a < getAlphaHashThreshold( vPosition ) ) discard;
#endif`,Xp=`#ifdef USE_ALPHAHASH
	const float ALPHA_HASH_SCALE = 0.05;
	float hash2D( vec2 value ) {
		return fract( 1.0e4 * sin( 17.0 * value.x + 0.1 * value.y ) * ( 0.1 + abs( sin( 13.0 * value.y + value.x ) ) ) );
	}
	float hash3D( vec3 value ) {
		return hash2D( vec2( hash2D( value.xy ), value.z ) );
	}
	float getAlphaHashThreshold( vec3 position ) {
		float maxDeriv = max(
			length( dFdx( position.xyz ) ),
			length( dFdy( position.xyz ) )
		);
		float pixScale = 1.0 / ( ALPHA_HASH_SCALE * maxDeriv );
		vec2 pixScales = vec2(
			exp2( floor( log2( pixScale ) ) ),
			exp2( ceil( log2( pixScale ) ) )
		);
		vec2 alpha = vec2(
			hash3D( floor( pixScales.x * position.xyz ) ),
			hash3D( floor( pixScales.y * position.xyz ) )
		);
		float lerpFactor = fract( log2( pixScale ) );
		float x = ( 1.0 - lerpFactor ) * alpha.x + lerpFactor * alpha.y;
		float a = min( lerpFactor, 1.0 - lerpFactor );
		vec3 cases = vec3(
			x * x / ( 2.0 * a * ( 1.0 - a ) ),
			( x - 0.5 * a ) / ( 1.0 - a ),
			1.0 - ( ( 1.0 - x ) * ( 1.0 - x ) / ( 2.0 * a * ( 1.0 - a ) ) )
		);
		float threshold = ( x < ( 1.0 - a ) )
			? ( ( x < a ) ? cases.x : cases.y )
			: cases.z;
		return clamp( threshold , 1.0e-6, 1.0 );
	}
#endif`,qp=`#ifdef USE_ALPHAMAP
	diffuseColor.a *= texture2D( alphaMap, vAlphaMapUv ).g;
#endif`,$p=`#ifdef USE_ALPHAMAP
	uniform sampler2D alphaMap;
#endif`,Yp=`#ifdef USE_ALPHATEST
	#ifdef ALPHA_TO_COVERAGE
	diffuseColor.a = smoothstep( alphaTest, alphaTest + fwidth( diffuseColor.a ), diffuseColor.a );
	if ( diffuseColor.a == 0.0 ) discard;
	#else
	if ( diffuseColor.a < alphaTest ) discard;
	#endif
#endif`,Zp=`#ifdef USE_ALPHATEST
	uniform float alphaTest;
#endif`,Jp=`#ifdef USE_AOMAP
	float ambientOcclusion = ( texture2D( aoMap, vAoMapUv ).r - 1.0 ) * aoMapIntensity + 1.0;
	#if defined( STANDARD )
		reflectedLight.indirectDiffuse *= computeMultiBounceOcclusion( ambientOcclusion, material.diffuseContribution );
	#else
		reflectedLight.indirectDiffuse *= ambientOcclusion;
	#endif
	#if defined( USE_CLEARCOAT ) 
		clearcoatSpecularIndirect *= computeSpecularOcclusion( saturate( dot( geometryClearcoatNormal, geometryViewDir ) ), ambientOcclusion, material.clearcoatRoughness );
	#endif
	#if defined( USE_SHEEN ) 
		sheenSpecularIndirect *= ambientOcclusion;
	#endif
	#if defined( STANDARD )
		float dotNV = saturate( dot( geometryNormal, geometryViewDir ) );
		float specularOcclusion = computeSpecularOcclusion( dotNV, ambientOcclusion, material.roughness );
		reflectedLight.indirectSpecular *= computeMultiBounceOcclusion( specularOcclusion, material.specularColorBlended );
	#endif
#endif`,Kp=`#ifdef USE_AOMAP
	uniform sampler2D aoMap;
	uniform float aoMapIntensity;
#endif`,jp=`#ifdef USE_BATCHING
	#if ! defined( GL_ANGLE_multi_draw )
	#define gl_DrawID _gl_DrawID
	uniform int _gl_DrawID;
	#endif
	uniform highp sampler2D batchingTexture;
	uniform highp usampler2D batchingIdTexture;
	mat4 getBatchingMatrix( const in float i ) {
		int size = textureSize( batchingTexture, 0 ).x;
		int j = int( i ) * 4;
		int x = j % size;
		int y = j / size;
		vec4 v1 = texelFetch( batchingTexture, ivec2( x, y ), 0 );
		vec4 v2 = texelFetch( batchingTexture, ivec2( x + 1, y ), 0 );
		vec4 v3 = texelFetch( batchingTexture, ivec2( x + 2, y ), 0 );
		vec4 v4 = texelFetch( batchingTexture, ivec2( x + 3, y ), 0 );
		return mat4( v1, v2, v3, v4 );
	}
	float getIndirectIndex( const in int i ) {
		int size = textureSize( batchingIdTexture, 0 ).x;
		int x = i % size;
		int y = i / size;
		return float( texelFetch( batchingIdTexture, ivec2( x, y ), 0 ).r );
	}
#endif
#ifdef USE_BATCHING_COLOR
	uniform sampler2D batchingColorTexture;
	vec4 getBatchingColor( const in float i ) {
		int size = textureSize( batchingColorTexture, 0 ).x;
		int j = int( i );
		int x = j % size;
		int y = j / size;
		return texelFetch( batchingColorTexture, ivec2( x, y ), 0 );
	}
#endif`,Qp=`#ifdef USE_BATCHING
	mat4 batchingMatrix = getBatchingMatrix( getIndirectIndex( gl_DrawID ) );
#endif`,e0=`vec3 transformed = vec3( position );
#ifdef USE_ALPHAHASH
	vPosition = vec3( position );
#endif`,t0=`vec3 objectNormal = vec3( normal );
#ifdef USE_TANGENT
	vec3 objectTangent = vec3( tangent.xyz );
#endif`,n0=`float G_BlinnPhong_Implicit( ) {
	return 0.25;
}
float D_BlinnPhong( const in float shininess, const in float dotNH ) {
	return RECIPROCAL_PI * ( shininess * 0.5 + 1.0 ) * pow( dotNH, shininess );
}
vec3 BRDF_BlinnPhong( const in vec3 lightDir, const in vec3 viewDir, const in vec3 normal, const in vec3 specularColor, const in float shininess ) {
	vec3 halfDir = normalize( lightDir + viewDir );
	float dotNH = saturate( dot( normal, halfDir ) );
	float dotVH = saturate( dot( viewDir, halfDir ) );
	vec3 F = F_Schlick( specularColor, 1.0, dotVH );
	float G = G_BlinnPhong_Implicit( );
	float D = D_BlinnPhong( shininess, dotNH );
	return F * ( G * D );
} // validated`,i0=`#ifdef USE_IRIDESCENCE
	const mat3 XYZ_TO_REC709 = mat3(
		 3.2404542, -0.9692660,  0.0556434,
		-1.5371385,  1.8760108, -0.2040259,
		-0.4985314,  0.0415560,  1.0572252
	);
	vec3 Fresnel0ToIor( vec3 fresnel0 ) {
		vec3 sqrtF0 = sqrt( fresnel0 );
		return ( vec3( 1.0 ) + sqrtF0 ) / ( vec3( 1.0 ) - sqrtF0 );
	}
	vec3 IorToFresnel0( vec3 transmittedIor, float incidentIor ) {
		return pow2( ( transmittedIor - vec3( incidentIor ) ) / ( transmittedIor + vec3( incidentIor ) ) );
	}
	float IorToFresnel0( float transmittedIor, float incidentIor ) {
		return pow2( ( transmittedIor - incidentIor ) / ( transmittedIor + incidentIor ));
	}
	vec3 evalSensitivity( float OPD, vec3 shift ) {
		float phase = 2.0 * PI * OPD * 1.0e-9;
		vec3 val = vec3( 5.4856e-13, 4.4201e-13, 5.2481e-13 );
		vec3 pos = vec3( 1.6810e+06, 1.7953e+06, 2.2084e+06 );
		vec3 var = vec3( 4.3278e+09, 9.3046e+09, 6.6121e+09 );
		vec3 xyz = val * sqrt( 2.0 * PI * var ) * cos( pos * phase + shift ) * exp( - pow2( phase ) * var );
		xyz.x += 9.7470e-14 * sqrt( 2.0 * PI * 4.5282e+09 ) * cos( 2.2399e+06 * phase + shift[ 0 ] ) * exp( - 4.5282e+09 * pow2( phase ) );
		xyz /= 1.0685e-7;
		vec3 rgb = XYZ_TO_REC709 * xyz;
		return rgb;
	}
	vec3 evalIridescence( float outsideIOR, float eta2, float cosTheta1, float thinFilmThickness, vec3 baseF0 ) {
		vec3 I;
		float iridescenceIOR = mix( outsideIOR, eta2, smoothstep( 0.0, 0.03, thinFilmThickness ) );
		float sinTheta2Sq = pow2( outsideIOR / iridescenceIOR ) * ( 1.0 - pow2( cosTheta1 ) );
		float cosTheta2Sq = 1.0 - sinTheta2Sq;
		if ( cosTheta2Sq < 0.0 ) {
			return vec3( 1.0 );
		}
		float cosTheta2 = sqrt( cosTheta2Sq );
		float R0 = IorToFresnel0( iridescenceIOR, outsideIOR );
		float R12 = F_Schlick( R0, 1.0, cosTheta1 );
		float T121 = 1.0 - R12;
		float phi12 = 0.0;
		if ( iridescenceIOR < outsideIOR ) phi12 = PI;
		float phi21 = PI - phi12;
		vec3 baseIOR = Fresnel0ToIor( clamp( baseF0, 0.0, 0.9999 ) );		vec3 R1 = IorToFresnel0( baseIOR, iridescenceIOR );
		vec3 R23 = F_Schlick( R1, 1.0, cosTheta2 );
		vec3 phi23 = vec3( 0.0 );
		if ( baseIOR[ 0 ] < iridescenceIOR ) phi23[ 0 ] = PI;
		if ( baseIOR[ 1 ] < iridescenceIOR ) phi23[ 1 ] = PI;
		if ( baseIOR[ 2 ] < iridescenceIOR ) phi23[ 2 ] = PI;
		float OPD = 2.0 * iridescenceIOR * thinFilmThickness * cosTheta2;
		vec3 phi = vec3( phi21 ) + phi23;
		vec3 R123 = clamp( R12 * R23, 1e-5, 0.9999 );
		vec3 r123 = sqrt( R123 );
		vec3 Rs = pow2( T121 ) * R23 / ( vec3( 1.0 ) - R123 );
		vec3 C0 = R12 + Rs;
		I = C0;
		vec3 Cm = Rs - T121;
		for ( int m = 1; m <= 2; ++ m ) {
			Cm *= r123;
			vec3 Sm = 2.0 * evalSensitivity( float( m ) * OPD, float( m ) * phi );
			I += Cm * Sm;
		}
		return max( I, vec3( 0.0 ) );
	}
#endif`,s0=`#ifdef USE_BUMPMAP
	uniform sampler2D bumpMap;
	uniform float bumpScale;
	vec2 dHdxy_fwd() {
		vec2 dSTdx = dFdx( vBumpMapUv );
		vec2 dSTdy = dFdy( vBumpMapUv );
		float Hll = bumpScale * texture2D( bumpMap, vBumpMapUv ).x;
		float dBx = bumpScale * texture2D( bumpMap, vBumpMapUv + dSTdx ).x - Hll;
		float dBy = bumpScale * texture2D( bumpMap, vBumpMapUv + dSTdy ).x - Hll;
		return vec2( dBx, dBy );
	}
	vec3 perturbNormalArb( vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float faceDirection ) {
		vec3 vSigmaX = normalize( dFdx( surf_pos.xyz ) );
		vec3 vSigmaY = normalize( dFdy( surf_pos.xyz ) );
		vec3 vN = surf_norm;
		vec3 R1 = cross( vSigmaY, vN );
		vec3 R2 = cross( vN, vSigmaX );
		float fDet = dot( vSigmaX, R1 ) * faceDirection;
		vec3 vGrad = sign( fDet ) * ( dHdxy.x * R1 + dHdxy.y * R2 );
		return normalize( abs( fDet ) * surf_norm - vGrad );
	}
#endif`,r0=`#if NUM_CLIPPING_PLANES > 0
	vec4 plane;
	#ifdef ALPHA_TO_COVERAGE
		float distanceToPlane, distanceGradient;
		float clipOpacity = 1.0;
		#pragma unroll_loop_start
		for ( int i = 0; i < UNION_CLIPPING_PLANES; i ++ ) {
			plane = clippingPlanes[ i ];
			distanceToPlane = - dot( vClipPosition, plane.xyz ) + plane.w;
			distanceGradient = fwidth( distanceToPlane ) / 2.0;
			clipOpacity *= smoothstep( - distanceGradient, distanceGradient, distanceToPlane );
			if ( clipOpacity == 0.0 ) discard;
		}
		#pragma unroll_loop_end
		#if UNION_CLIPPING_PLANES < NUM_CLIPPING_PLANES
			float unionClipOpacity = 1.0;
			#pragma unroll_loop_start
			for ( int i = UNION_CLIPPING_PLANES; i < NUM_CLIPPING_PLANES; i ++ ) {
				plane = clippingPlanes[ i ];
				distanceToPlane = - dot( vClipPosition, plane.xyz ) + plane.w;
				distanceGradient = fwidth( distanceToPlane ) / 2.0;
				unionClipOpacity *= 1.0 - smoothstep( - distanceGradient, distanceGradient, distanceToPlane );
			}
			#pragma unroll_loop_end
			clipOpacity *= 1.0 - unionClipOpacity;
		#endif
		diffuseColor.a *= clipOpacity;
		if ( diffuseColor.a == 0.0 ) discard;
	#else
		#pragma unroll_loop_start
		for ( int i = 0; i < UNION_CLIPPING_PLANES; i ++ ) {
			plane = clippingPlanes[ i ];
			if ( dot( vClipPosition, plane.xyz ) > plane.w ) discard;
		}
		#pragma unroll_loop_end
		#if UNION_CLIPPING_PLANES < NUM_CLIPPING_PLANES
			bool clipped = true;
			#pragma unroll_loop_start
			for ( int i = UNION_CLIPPING_PLANES; i < NUM_CLIPPING_PLANES; i ++ ) {
				plane = clippingPlanes[ i ];
				clipped = ( dot( vClipPosition, plane.xyz ) > plane.w ) && clipped;
			}
			#pragma unroll_loop_end
			if ( clipped ) discard;
		#endif
	#endif
#endif`,o0=`#if NUM_CLIPPING_PLANES > 0
	varying vec3 vClipPosition;
	uniform vec4 clippingPlanes[ NUM_CLIPPING_PLANES ];
#endif`,a0=`#if NUM_CLIPPING_PLANES > 0
	varying vec3 vClipPosition;
#endif`,l0=`#if NUM_CLIPPING_PLANES > 0
	vClipPosition = - mvPosition.xyz;
#endif`,c0=`#if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA )
	diffuseColor *= vColor;
#endif`,h0=`#if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA )
	varying vec4 vColor;
#endif`,u0=`#if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA ) || defined( USE_INSTANCING_COLOR ) || defined( USE_BATCHING_COLOR )
	varying vec4 vColor;
#endif`,d0=`#if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA ) || defined( USE_INSTANCING_COLOR ) || defined( USE_BATCHING_COLOR )
	vColor = vec4( 1.0 );
#endif
#ifdef USE_COLOR_ALPHA
	vColor *= color;
#elif defined( USE_COLOR )
	vColor.rgb *= color;
#endif
#ifdef USE_INSTANCING_COLOR
	vColor.rgb *= instanceColor.rgb;
#endif
#ifdef USE_BATCHING_COLOR
	vColor *= getBatchingColor( getIndirectIndex( gl_DrawID ) );
#endif`,f0=`#define PI 3.141592653589793
#define PI2 6.283185307179586
#define PI_HALF 1.5707963267948966
#define RECIPROCAL_PI 0.3183098861837907
#define RECIPROCAL_PI2 0.15915494309189535
#define EPSILON 1e-6
#ifndef saturate
#define saturate( a ) clamp( a, 0.0, 1.0 )
#endif
#define whiteComplement( a ) ( 1.0 - saturate( a ) )
float pow2( const in float x ) { return x*x; }
vec3 pow2( const in vec3 x ) { return x*x; }
float pow3( const in float x ) { return x*x*x; }
float pow4( const in float x ) { float x2 = x*x; return x2*x2; }
float max3( const in vec3 v ) { return max( max( v.x, v.y ), v.z ); }
float average( const in vec3 v ) { return dot( v, vec3( 0.3333333 ) ); }
highp float rand( const in vec2 uv ) {
	const highp float a = 12.9898, b = 78.233, c = 43758.5453;
	highp float dt = dot( uv.xy, vec2( a,b ) ), sn = mod( dt, PI );
	return fract( sin( sn ) * c );
}
#ifdef HIGH_PRECISION
	float precisionSafeLength( vec3 v ) { return length( v ); }
#else
	float precisionSafeLength( vec3 v ) {
		float maxComponent = max3( abs( v ) );
		return length( v / maxComponent ) * maxComponent;
	}
#endif
struct IncidentLight {
	vec3 color;
	vec3 direction;
	bool visible;
};
struct ReflectedLight {
	vec3 directDiffuse;
	vec3 directSpecular;
	vec3 indirectDiffuse;
	vec3 indirectSpecular;
};
#ifdef USE_ALPHAHASH
	varying vec3 vPosition;
#endif
vec3 transformDirection( in vec3 dir, in mat4 matrix ) {
	return normalize( ( matrix * vec4( dir, 0.0 ) ).xyz );
}
#define inverseTransformDirection transformDirectionByInverseViewMatrix
vec3 transformNormalByInverseViewMatrix( in vec3 normal, in mat4 viewMatrix ) {
	return normalize( ( vec4( normal, 0.0 ) * viewMatrix ).xyz );
}
vec3 transformDirectionByInverseViewMatrix( in vec3 dir, in mat4 viewMatrix ) {
	return normalize( ( vec4( dir, 0.0 ) * viewMatrix ).xyz );
}
bool isPerspectiveMatrix( mat4 m ) {
	return m[ 2 ][ 3 ] == - 1.0;
}
vec2 equirectUv( in vec3 dir ) {
	float u = atan( dir.z, dir.x ) * RECIPROCAL_PI2 + 0.5;
	float v = asin( clamp( dir.y, - 1.0, 1.0 ) ) * RECIPROCAL_PI + 0.5;
	return vec2( u, v );
}
vec3 BRDF_Lambert( const in vec3 diffuseColor ) {
	return RECIPROCAL_PI * diffuseColor;
}
vec3 F_Schlick( const in vec3 f0, const in float f90, const in float dotVH ) {
	float fresnel = exp2( ( - 5.55473 * dotVH - 6.98316 ) * dotVH );
	return f0 * ( 1.0 - fresnel ) + ( f90 * fresnel );
}
float F_Schlick( const in float f0, const in float f90, const in float dotVH ) {
	float fresnel = exp2( ( - 5.55473 * dotVH - 6.98316 ) * dotVH );
	return f0 * ( 1.0 - fresnel ) + ( f90 * fresnel );
} // validated`,p0=`vec3 transformedNormal = objectNormal;
#ifdef USE_TANGENT
	vec3 transformedTangent = objectTangent;
#endif
#ifdef USE_BATCHING
	mat3 bm = mat3( batchingMatrix );
	transformedNormal /= vec3( dot( bm[ 0 ], bm[ 0 ] ), dot( bm[ 1 ], bm[ 1 ] ), dot( bm[ 2 ], bm[ 2 ] ) );
	transformedNormal = bm * transformedNormal;
	#ifdef USE_TANGENT
		transformedTangent = bm * transformedTangent;
	#endif
#endif
#ifdef USE_INSTANCING
	mat3 im = mat3( instanceMatrix );
	transformedNormal /= vec3( dot( im[ 0 ], im[ 0 ] ), dot( im[ 1 ], im[ 1 ] ), dot( im[ 2 ], im[ 2 ] ) );
	transformedNormal = im * transformedNormal;
	#ifdef USE_TANGENT
		transformedTangent = im * transformedTangent;
	#endif
#endif
transformedNormal = normalMatrix * transformedNormal;
#ifdef FLIP_SIDED
	transformedNormal = - transformedNormal;
#endif
#ifdef USE_TANGENT
	transformedTangent = ( modelViewMatrix * vec4( transformedTangent, 0.0 ) ).xyz;
#endif`,m0=`#ifdef USE_DISPLACEMENTMAP
	uniform sampler2D displacementMap;
	uniform float displacementScale;
	uniform float displacementBias;
#endif`,g0=`#ifdef USE_DISPLACEMENTMAP
	transformed += normalize( objectNormal ) * ( texture2D( displacementMap, vDisplacementMapUv ).x * displacementScale + displacementBias );
#endif`,x0=`#ifdef USE_EMISSIVEMAP
	vec4 emissiveColor = texture2D( emissiveMap, vEmissiveMapUv );
	#ifdef DECODE_VIDEO_TEXTURE_EMISSIVE
		emissiveColor = sRGBTransferEOTF( emissiveColor );
	#endif
	totalEmissiveRadiance *= emissiveColor.rgb;
#endif`,v0=`#ifdef USE_EMISSIVEMAP
	uniform sampler2D emissiveMap;
#endif`,_0="gl_FragColor = linearToOutputTexel( gl_FragColor );",y0=`vec4 LinearTransferOETF( in vec4 value ) {
	return value;
}
vec4 sRGBTransferEOTF( in vec4 value ) {
	return vec4( mix( pow( value.rgb * 0.9478672986 + vec3( 0.0521327014 ), vec3( 2.4 ) ), value.rgb * 0.0773993808, vec3( lessThanEqual( value.rgb, vec3( 0.04045 ) ) ) ), value.a );
}
vec4 sRGBTransferOETF( in vec4 value ) {
	return vec4( mix( pow( value.rgb, vec3( 0.41666 ) ) * 1.055 - vec3( 0.055 ), value.rgb * 12.92, vec3( lessThanEqual( value.rgb, vec3( 0.0031308 ) ) ) ), value.a );
}`,M0=`#ifdef USE_ENVMAP
	#ifdef ENV_WORLDPOS
		vec3 cameraToFrag;
		if ( isOrthographic ) {
			cameraToFrag = normalize( vec3( - viewMatrix[ 0 ][ 2 ], - viewMatrix[ 1 ][ 2 ], - viewMatrix[ 2 ][ 2 ] ) );
		} else {
			cameraToFrag = normalize( vWorldPosition - cameraPosition );
		}
		vec3 worldNormal = transformNormalByInverseViewMatrix( normal, viewMatrix );
		#ifdef ENVMAP_MODE_REFLECTION
			vec3 reflectVec = reflect( cameraToFrag, worldNormal );
		#else
			vec3 reflectVec = refract( cameraToFrag, worldNormal, refractionRatio );
		#endif
	#else
		vec3 reflectVec = vReflect;
	#endif
	#ifdef ENVMAP_TYPE_CUBE
		vec4 envColor = textureCube( envMap, envMapRotation * reflectVec );
		#ifdef ENVMAP_BLENDING_MULTIPLY
			outgoingLight = mix( outgoingLight, outgoingLight * envColor.xyz, specularStrength * reflectivity );
		#elif defined( ENVMAP_BLENDING_MIX )
			outgoingLight = mix( outgoingLight, envColor.xyz, specularStrength * reflectivity );
		#elif defined( ENVMAP_BLENDING_ADD )
			outgoingLight += envColor.xyz * specularStrength * reflectivity;
		#endif
	#endif
#endif`,b0=`#ifdef USE_ENVMAP
	uniform float envMapIntensity;
	uniform mat3 envMapRotation;
	uniform samplerCube envMap;
	#ifdef ENVMAP_TYPE_PMREM
		float roughnessToMip( const in float roughness ) {
			float r = clamp( roughness, 0.0, 1.0 );
			return ENVMAP_MAX_LOD * r * ( 2.0 - r );
		}
	#endif
#endif`,S0=`#ifdef USE_ENVMAP
	uniform float reflectivity;
	#if defined( USE_BUMPMAP ) || defined( USE_NORMALMAP ) || defined( PHONG ) || defined( LAMBERT )
		#define ENV_WORLDPOS
	#endif
	#ifdef ENV_WORLDPOS
		varying vec3 vWorldPosition;
		uniform float refractionRatio;
	#else
		varying vec3 vReflect;
	#endif
#endif`,w0=`#ifdef USE_ENVMAP
	#if defined( USE_BUMPMAP ) || defined( USE_NORMALMAP ) || defined( PHONG ) || defined( LAMBERT )
		#define ENV_WORLDPOS
	#endif
	#ifdef ENV_WORLDPOS
		
		varying vec3 vWorldPosition;
	#else
		varying vec3 vReflect;
		uniform float refractionRatio;
	#endif
#endif`,A0=`#ifdef USE_ENVMAP
	#ifdef ENV_WORLDPOS
		vWorldPosition = worldPosition.xyz;
	#else
		vec3 cameraToVertex;
		if ( isOrthographic ) {
			cameraToVertex = normalize( vec3( - viewMatrix[ 0 ][ 2 ], - viewMatrix[ 1 ][ 2 ], - viewMatrix[ 2 ][ 2 ] ) );
		} else {
			cameraToVertex = normalize( worldPosition.xyz - cameraPosition );
		}
		vec3 worldNormal = transformNormalByInverseViewMatrix( transformedNormal, viewMatrix );
		#ifdef ENVMAP_MODE_REFLECTION
			vReflect = reflect( cameraToVertex, worldNormal );
		#else
			vReflect = refract( cameraToVertex, worldNormal, refractionRatio );
		#endif
	#endif
#endif`,T0=`#ifdef USE_FOG
	vFogDepth = - mvPosition.z;
#endif`,E0=`#ifdef USE_FOG
	varying float vFogDepth;
#endif`,R0=`#ifdef USE_FOG
	#ifdef FOG_EXP2
		float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
	#else
		float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
	#endif
	gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
#endif`,C0=`#ifdef USE_FOG
	uniform vec3 fogColor;
	varying float vFogDepth;
	#ifdef FOG_EXP2
		uniform float fogDensity;
	#else
		uniform float fogNear;
		uniform float fogFar;
	#endif
#endif`,P0=`#ifdef USE_GRADIENTMAP
	uniform sampler2D gradientMap;
#endif
vec3 getGradientIrradiance( vec3 normal, vec3 lightDirection ) {
	float dotNL = dot( normal, lightDirection );
	vec2 coord = vec2( dotNL * 0.5 + 0.5, 0.0 );
	#ifdef USE_GRADIENTMAP
		return vec3( textureLod( gradientMap, coord, 0.0 ).r );
	#else
		vec2 fw = fwidth( coord ) * 0.5;
		return mix( vec3( 0.7 ), vec3( 1.0 ), smoothstep( 0.7 - fw.x, 0.7 + fw.x, coord.x ) );
	#endif
}`,I0=`#ifdef USE_LIGHTMAP
	uniform sampler2D lightMap;
	uniform float lightMapIntensity;
#endif`,L0=`LambertMaterial material;
material.diffuseColor = diffuseColor.rgb;
material.specularStrength = specularStrength;`,N0=`varying vec3 vViewPosition;
struct LambertMaterial {
	vec3 diffuseColor;
	float specularStrength;
};
void RE_Direct_Lambert( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
	float dotNL = saturate( dot( geometryNormal, directLight.direction ) );
	vec3 irradiance = dotNL * directLight.color;
	reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
void RE_IndirectDiffuse_Lambert( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
	reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
#define RE_Direct				RE_Direct_Lambert
#define RE_IndirectDiffuse		RE_IndirectDiffuse_Lambert`,D0=`uniform bool receiveShadow;
uniform vec3 ambientLightColor;
vec3 getAmbientLightIrradiance( const in vec3 ambientLightColor ) {
	vec3 irradiance = ambientLightColor;
	return irradiance;
}
float getDistanceAttenuation( const in float lightDistance, const in float cutoffDistance, const in float decayExponent ) {
	float distanceFalloff = 1.0 / max( pow( lightDistance, decayExponent ), 0.01 );
	if ( cutoffDistance > 0.0 ) {
		distanceFalloff *= pow2( saturate( 1.0 - pow4( lightDistance / cutoffDistance ) ) );
	}
	return distanceFalloff;
}
float getSpotAttenuation( const in float coneCosine, const in float penumbraCosine, const in float angleCosine ) {
	return smoothstep( coneCosine, penumbraCosine, angleCosine );
}
#if NUM_SUN_LIGHTS > 0
	struct SunLight {
		vec3 direction;
		vec3 color;
	};
	uniform SunLight sunLights[ NUM_SUN_LIGHTS ];
	void getSunLightInfo( const in SunLight sunLight, out IncidentLight light ) {
		light.color = sunLight.color;
		light.direction = sunLight.direction;
		light.visible = true;
	}
#endif
#if NUM_DIR_LIGHTS > 0
	struct DirectionalLight {
		vec3 direction;
		vec3 color;
	};
	uniform DirectionalLight directionalLights[ NUM_DIR_LIGHTS ];
	void getDirectionalLightInfo( const in DirectionalLight directionalLight, out IncidentLight light ) {
		light.color = directionalLight.color;
		light.direction = directionalLight.direction;
		light.visible = true;
	}
#endif
#if NUM_POINT_LIGHTS > 0
	struct PointLight {
		vec3 position;
		vec3 color;
		float distance;
		float decay;
	};
	uniform PointLight pointLights[ NUM_POINT_LIGHTS ];
	void getPointLightInfo( const in PointLight pointLight, const in vec3 geometryPosition, out IncidentLight light ) {
		vec3 lVector = pointLight.position - geometryPosition;
		light.direction = normalize( lVector );
		float lightDistance = length( lVector );
		light.color = pointLight.color;
		light.color *= getDistanceAttenuation( lightDistance, pointLight.distance, pointLight.decay );
		light.visible = ( light.color != vec3( 0.0 ) );
	}
#endif
#if NUM_SPOT_LIGHTS > 0
	struct SpotLight {
		vec3 position;
		vec3 direction;
		vec3 color;
		float distance;
		float decay;
		float coneCos;
		float penumbraCos;
	};
	uniform SpotLight spotLights[ NUM_SPOT_LIGHTS ];
	void getSpotLightInfo( const in SpotLight spotLight, const in vec3 geometryPosition, out IncidentLight light ) {
		vec3 lVector = spotLight.position - geometryPosition;
		light.direction = normalize( lVector );
		float angleCos = dot( light.direction, spotLight.direction );
		float spotAttenuation = getSpotAttenuation( spotLight.coneCos, spotLight.penumbraCos, angleCos );
		if ( spotAttenuation > 0.0 ) {
			float lightDistance = length( lVector );
			light.color = spotLight.color * spotAttenuation;
			light.color *= getDistanceAttenuation( lightDistance, spotLight.distance, spotLight.decay );
			light.visible = ( light.color != vec3( 0.0 ) );
		} else {
			light.color = vec3( 0.0 );
			light.visible = false;
		}
	}
#endif
#if NUM_RECT_AREA_LIGHTS > 0
	struct RectAreaLight {
		vec3 color;
		vec3 position;
		vec3 halfWidth;
		vec3 halfHeight;
	};
	uniform sampler2D ltc_1;	uniform sampler2D ltc_2;
	uniform RectAreaLight rectAreaLights[ NUM_RECT_AREA_LIGHTS ];
#endif
#if NUM_HEMI_LIGHTS > 0
	struct HemisphereLight {
		vec3 direction;
		vec3 skyColor;
		vec3 groundColor;
	};
	uniform HemisphereLight hemisphereLights[ NUM_HEMI_LIGHTS ];
	vec3 getHemisphereLightIrradiance( const in HemisphereLight hemiLight, const in vec3 normal ) {
		float dotNL = dot( normal, hemiLight.direction );
		float hemiDiffuseWeight = 0.5 * dotNL + 0.5;
		vec3 irradiance = mix( hemiLight.groundColor, hemiLight.skyColor, hemiDiffuseWeight );
		return irradiance;
	}
	vec3 getHemisphereLightRadiance( const in HemisphereLight hemiLight, const in vec3 radianceVec, const in float roughness ) {
		float alpha = pow2( roughness );
		float t = 2.0 * alpha / ( 1.0 + alpha );
		float dotRL = dot( radianceVec, hemiLight.direction );
		float pixelHalfWidth = 0.5 * length( vec2( dFdx( dotRL ), dFdy( dotRL ) ) );
		float lobeWidth2 = pow2( t ) * ( 1.0 - pow2( dotRL ) );
		float upper = sqrt( pow2( dotRL + pixelHalfWidth ) + lobeWidth2 );
		float lower = sqrt( pow2( dotRL - pixelHalfWidth ) + lobeWidth2 );
		float hemiSpecularWeight = saturate( dotRL / max( upper + lower, 2e-4 ) + 0.5 );
		return mix( hemiLight.groundColor, hemiLight.skyColor, hemiSpecularWeight ) * RECIPROCAL_PI;
	}
#endif
vec3 getIndirectLightRadiance( const in vec3 lookupVec, const in vec3 lookupNormal, const in float roughness ) {
	vec3 radiance = getAmbientLightIrradiance( ambientLightColor ) * RECIPROCAL_PI;
	#if ( NUM_HEMI_LIGHTS > 0 )
		vec3 radianceVec = normalize( mix( lookupVec, lookupNormal, pow4( roughness ) ) );
		#pragma unroll_loop_start
		for ( int i = 0; i < NUM_HEMI_LIGHTS; i ++ ) {
			radiance += getHemisphereLightRadiance( hemisphereLights[ i ], radianceVec, roughness );
		}
		#pragma unroll_loop_end
	#endif
	return radiance;
}
#include <lightprobes_pars_fragment>`,F0=`#ifdef USE_ANISOTROPY
	vec3 getAnisotropyBentNormal( const in vec3 viewDir, const in vec3 normal, const in float roughness, const in vec3 bitangent, const in float anisotropy ) {
		vec3 bentNormal = cross( bitangent, viewDir );
		bentNormal = normalize( cross( bentNormal, bitangent ) );
		return normalize( mix( bentNormal, normal, pow2( pow2( 1.0 - anisotropy * ( 1.0 - roughness ) ) ) ) );
	}
#endif
#ifdef USE_ENVMAP
	vec3 getIBLIrradiance( const in vec3 normal ) {
		#ifdef ENVMAP_TYPE_PMREM
			vec3 worldNormal = transformNormalByInverseViewMatrix( normal, viewMatrix );
			vec4 envMapColor = textureLod( envMap, envMapRotation * worldNormal, ENVMAP_MAX_LOD );
			return PI * envMapColor.rgb * envMapIntensity;
		#else
			return vec3( 0.0 );
		#endif
	}
	vec3 getIBLRadiance( const in vec3 viewDir, const in vec3 normal, const in float roughness ) {
		#ifdef ENVMAP_TYPE_PMREM
			vec3 reflectVec = reflect( - viewDir, normal );
			reflectVec = normalize( mix( reflectVec, normal, pow4( roughness ) ) );
			reflectVec = transformDirectionByInverseViewMatrix( reflectVec, viewMatrix );
			vec4 envMapColor = textureLod( envMap, envMapRotation * reflectVec, roughnessToMip( roughness ) );
			return envMapColor.rgb * envMapIntensity;
		#else
			return vec3( 0.0 );
		#endif
	}
	#ifdef USE_RETROREFLECTION
		vec3 getIBLRetroRadiance( const in vec3 viewDir, const in vec3 normal, const in float roughness ) {
			#ifdef ENVMAP_TYPE_PMREM
				vec3 retroVec = normalize( mix( viewDir, normal, pow4( roughness ) ) );
				retroVec = transformDirectionByInverseViewMatrix( retroVec, viewMatrix );
				vec4 envMapColor = textureLod( envMap, envMapRotation * retroVec, roughnessToMip( roughness ) );
				return envMapColor.rgb * envMapIntensity;
			#else
				return vec3( 0.0 );
			#endif
		}
	#endif
	#ifdef USE_ANISOTROPY
		vec3 getIBLAnisotropyRadiance( const in vec3 viewDir, const in vec3 normal, const in float roughness, const in vec3 bitangent, const in float anisotropy ) {
			#ifdef ENVMAP_TYPE_PMREM
				return getIBLRadiance( viewDir, getAnisotropyBentNormal( viewDir, normal, roughness, bitangent, anisotropy ), roughness );
			#else
				return vec3( 0.0 );
			#endif
		}
		#ifdef USE_RETROREFLECTION
			vec3 getIBLAnisotropyRetroRadiance( const in vec3 viewDir, const in vec3 normal, const in float roughness, const in vec3 bitangent, const in float anisotropy ) {
				#ifdef ENVMAP_TYPE_PMREM
					return getIBLRetroRadiance( viewDir, getAnisotropyBentNormal( viewDir, normal, roughness, bitangent, anisotropy ), roughness );
				#else
					return vec3( 0.0 );
				#endif
			}
		#endif
	#endif
#endif`,U0=`ToonMaterial material;
material.diffuseColor = diffuseColor.rgb;`,O0=`varying vec3 vViewPosition;
struct ToonMaterial {
	vec3 diffuseColor;
};
void RE_Direct_Toon( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in ToonMaterial material, inout ReflectedLight reflectedLight ) {
	vec3 irradiance = getGradientIrradiance( geometryNormal, directLight.direction ) * directLight.color;
	reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
void RE_IndirectDiffuse_Toon( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in ToonMaterial material, inout ReflectedLight reflectedLight ) {
	reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
#define RE_Direct				RE_Direct_Toon
#define RE_IndirectDiffuse		RE_IndirectDiffuse_Toon`,B0=`BlinnPhongMaterial material;
material.diffuseColor = diffuseColor.rgb;
material.specularColor = specular;
material.specularShininess = shininess;
material.specularStrength = specularStrength;`,z0=`varying vec3 vViewPosition;
struct BlinnPhongMaterial {
	vec3 diffuseColor;
	vec3 specularColor;
	float specularShininess;
	float specularStrength;
};
void RE_Direct_BlinnPhong( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in BlinnPhongMaterial material, inout ReflectedLight reflectedLight ) {
	float dotNL = saturate( dot( geometryNormal, directLight.direction ) );
	vec3 irradiance = dotNL * directLight.color;
	reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
	reflectedLight.directSpecular += irradiance * BRDF_BlinnPhong( directLight.direction, geometryViewDir, geometryNormal, material.specularColor, material.specularShininess ) * material.specularStrength;
}
void RE_IndirectDiffuse_BlinnPhong( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in BlinnPhongMaterial material, inout ReflectedLight reflectedLight ) {
	reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
#define RE_Direct				RE_Direct_BlinnPhong
#define RE_IndirectDiffuse		RE_IndirectDiffuse_BlinnPhong`,G0=`PhysicalMaterial material;
material.diffuseColor = diffuseColor.rgb;
material.diffuseContribution = diffuseColor.rgb * ( 1.0 - metalnessFactor );
material.metalness = metalnessFactor;
vec3 dxy = max( abs( dFdx( nonPerturbedNormal ) ), abs( dFdy( nonPerturbedNormal ) ) );
float geometryRoughness = max( max( dxy.x, dxy.y ), dxy.z );
material.roughness = max( roughnessFactor, 0.045 );
material.roughness += geometryRoughness;
material.roughness = min( material.roughness, 1.0 );
#ifdef USE_DIFFUSE_ROUGHNESS
	float diffuseRoughnessFactor = diffuseRoughness;
	#ifdef USE_DIFFUSE_ROUGHNESSMAP
		diffuseRoughnessFactor *= texture2D( diffuseRoughnessMap, vDiffuseRoughnessMapUv ).r;
	#endif
	material.diffuseRoughness = saturate( diffuseRoughnessFactor );
#endif
#ifdef IOR
	material.ior = ior;
	#ifdef USE_SPECULAR
		float specularIntensityFactor = specularIntensity;
		vec3 specularColorFactor = specularColor;
		#ifdef USE_SPECULAR_COLORMAP
			specularColorFactor *= texture2D( specularColorMap, vSpecularColorMapUv ).rgb;
		#endif
		#ifdef USE_SPECULAR_INTENSITYMAP
			specularIntensityFactor *= texture2D( specularIntensityMap, vSpecularIntensityMapUv ).a;
		#endif
		material.specularF90 = mix( specularIntensityFactor, 1.0, metalnessFactor );
	#else
		float specularIntensityFactor = 1.0;
		vec3 specularColorFactor = vec3( 1.0 );
		material.specularF90 = 1.0;
	#endif
	material.specularColor = min( pow2( ( material.ior - 1.0 ) / ( material.ior + 1.0 ) ) * specularColorFactor, vec3( 1.0 ) ) * specularIntensityFactor;
	material.specularColorBlended = mix( material.specularColor, diffuseColor.rgb, metalnessFactor );
#else
	material.specularColor = vec3( 0.04 );
	material.specularColorBlended = mix( material.specularColor, diffuseColor.rgb, metalnessFactor );
	material.specularF90 = 1.0;
#endif
#ifdef USE_CLEARCOAT
	material.clearcoat = clearcoat;
	material.clearcoatRoughness = clearcoatRoughness;
	material.clearcoatF0 = vec3( 0.04 );
	material.clearcoatF90 = 1.0;
	#ifdef USE_CLEARCOATMAP
		material.clearcoat *= texture2D( clearcoatMap, vClearcoatMapUv ).x;
	#endif
	#ifdef USE_CLEARCOAT_ROUGHNESSMAP
		material.clearcoatRoughness *= texture2D( clearcoatRoughnessMap, vClearcoatRoughnessMapUv ).y;
	#endif
	material.clearcoat = saturate( material.clearcoat );	material.clearcoatRoughness = max( material.clearcoatRoughness, 0.045 );
	material.clearcoatRoughness += geometryRoughness;
	material.clearcoatRoughness = min( material.clearcoatRoughness, 1.0 );
#endif
#ifdef USE_DISPERSION
	material.dispersion = dispersion;
#endif
#ifdef USE_RETROREFLECTION
	material.retroreflectivity = retroreflectivity;
#endif
#ifdef USE_IRIDESCENCE
	material.iridescence = iridescence;
	material.iridescenceIOR = iridescenceIOR;
	#ifdef USE_IRIDESCENCEMAP
		material.iridescence *= texture2D( iridescenceMap, vIridescenceMapUv ).r;
	#endif
	#ifdef USE_IRIDESCENCE_THICKNESSMAP
		material.iridescenceThickness = (iridescenceThicknessMaximum - iridescenceThicknessMinimum) * texture2D( iridescenceThicknessMap, vIridescenceThicknessMapUv ).g + iridescenceThicknessMinimum;
	#else
		material.iridescenceThickness = iridescenceThicknessMaximum;
	#endif
#endif
#ifdef USE_SHEEN
	material.sheenColor = sheenColor;
	#ifdef USE_SHEEN_COLORMAP
		material.sheenColor *= texture2D( sheenColorMap, vSheenColorMapUv ).rgb;
	#endif
	material.sheenRoughness = clamp( sheenRoughness, 0.0001, 1.0 );
	#ifdef USE_SHEEN_ROUGHNESSMAP
		material.sheenRoughness *= texture2D( sheenRoughnessMap, vSheenRoughnessMapUv ).a;
	#endif
#endif
#ifdef USE_ANISOTROPY
	#ifdef USE_ANISOTROPYMAP
		mat2 anisotropyMat = mat2( anisotropyVector.x, anisotropyVector.y, - anisotropyVector.y, anisotropyVector.x );
		vec3 anisotropyPolar = texture2D( anisotropyMap, vAnisotropyMapUv ).rgb;
		vec2 anisotropyV = anisotropyMat * normalize( 2.0 * anisotropyPolar.rg - vec2( 1.0 ) ) * anisotropyPolar.b;
	#else
		vec2 anisotropyV = anisotropyVector;
	#endif
	material.anisotropy = length( anisotropyV );
	if( material.anisotropy == 0.0 ) {
		anisotropyV = vec2( 1.0, 0.0 );
	} else {
		anisotropyV /= material.anisotropy;
		material.anisotropy = saturate( material.anisotropy );
	}
	material.alphaT = mix( pow2( material.roughness ), 1.0, pow2( material.anisotropy ) );
	material.anisotropyT = tbn[ 0 ] * anisotropyV.x + tbn[ 1 ] * anisotropyV.y;
	material.anisotropyB = tbn[ 1 ] * anisotropyV.x - tbn[ 0 ] * anisotropyV.y;
#endif`,V0=`uniform sampler2D dfgLUT;
struct PhysicalMaterial {
	vec3 diffuseColor;
	vec3 diffuseContribution;
	vec3 specularColor;
	vec3 specularColorBlended;
	float roughness;
	float metalness;
	float specularF90;
	float dispersion;
	vec2 dfg;
	vec3 multiScatteringCompensation;
	#ifdef USE_DIFFUSE_ROUGHNESS
		float diffuseRoughness;
	#endif
	#ifdef USE_RETROREFLECTION
		float retroreflectivity;
	#endif
	#ifdef USE_CLEARCOAT
		float clearcoat;
		float clearcoatRoughness;
		vec3 clearcoatF0;
		float clearcoatF90;
	#endif
	#ifdef USE_IRIDESCENCE
		float iridescence;
		float iridescenceIOR;
		float iridescenceThickness;
		vec3 iridescenceFresnel;
		vec3 iridescenceF0Dielectric;
		vec3 iridescenceF0Metallic;
	#endif
	#ifdef USE_SHEEN
		vec3 sheenColor;
		float sheenRoughness;
	#endif
	#ifdef IOR
		float ior;
	#endif
	#ifdef USE_TRANSMISSION
		float transmission;
		float transmissionAlpha;
		float thickness;
		float attenuationDistance;
		vec3 attenuationColor;
	#endif
	#ifdef USE_ANISOTROPY
		float anisotropy;
		float alphaT;
		vec3 anisotropyT;
		vec3 anisotropyB;
	#endif
};
vec3 clearcoatSpecularDirect = vec3( 0.0 );
vec3 clearcoatSpecularIndirect = vec3( 0.0 );
vec3 sheenSpecularDirect = vec3( 0.0 );
vec3 sheenSpecularIndirect = vec3(0.0 );
vec3 Schlick_to_F0( const in vec3 f, const in float f90, const in float dotVH ) {
    float x = clamp( 1.0 - dotVH, 0.0, 1.0 );
    float x2 = x * x;
    float x5 = clamp( x * x2 * x2, 0.0, 0.9999 );
    return ( f - vec3( f90 ) * x5 ) / ( 1.0 - x5 );
}
#ifdef USE_DIFFUSE_ROUGHNESS
	const float EON_EPSILON = 1e-7;
	float FON_DirectionalAlbedo( const in float mu, const in float roughness, const in float A ) {
		float muComp = 1.0 - mu;
		float gOverPi = muComp * ( 0.0571085289 + muComp * ( 0.491881867 + muComp * ( - 0.332181442 + muComp * 0.0714429953 ) ) );
		return A * ( 1.0 + roughness * gOverPi );
	}
	vec3 BRDF_EON( const in vec3 lightDir, const in vec3 viewDir, const in vec3 normal, const in vec3 diffuseColor, const in float roughness ) {
		vec3 rho = saturate( diffuseColor );
		if ( roughness <= EON_EPSILON ) return BRDF_Lambert( rho );
		float dotNL = saturate( dot( normal, lightDir ) );
		float dotNV = saturate( dot( normal, viewDir ) );
		float s = dot( lightDir, viewDir ) - dotNL * dotNV;
		float sOverT = ( s > 0.0 ) ? s / max( max( dotNL, dotNV ), EON_EPSILON ) : s;
		float A = 1.0 / ( 1.0 + ( 0.5 - 2.0 / ( 3.0 * PI ) ) * roughness );
		vec3 singleScatter = rho * RECIPROCAL_PI * A * ( 1.0 + roughness * sOverT );
		float averageAlbedo = A * ( 1.0 + ( 2.0 / 3.0 - 28.0 / ( 15.0 * PI ) ) * roughness );
		float albedoV = FON_DirectionalAlbedo( dotNV, roughness, A );
		float albedoL = FON_DirectionalAlbedo( dotNL, roughness, A );
		vec3 rhoMultiScatter = rho * rho * averageAlbedo / max( vec3( EON_EPSILON ), vec3( 1.0 ) - rho * ( 1.0 - averageAlbedo ) );
		vec3 multiScatter = rhoMultiScatter * RECIPROCAL_PI
			* max( EON_EPSILON, 1.0 - albedoV )
			* max( EON_EPSILON, 1.0 - albedoL )
			/ max( EON_EPSILON, 1.0 - averageAlbedo );
		return singleScatter + multiScatter;
	}
	vec3 EON_DirectionalAlbedo( const in vec3 diffuseColor, const in float roughness, const in float dotNV ) {
		vec3 rho = saturate( diffuseColor );
		if ( roughness <= EON_EPSILON ) return rho;
		float A = 1.0 / ( 1.0 + ( 0.5 - 2.0 / ( 3.0 * PI ) ) * roughness );
		float directionalAlbedo = FON_DirectionalAlbedo( dotNV, roughness, A );
		float averageAlbedo = A * ( 1.0 + ( 2.0 / 3.0 - 28.0 / ( 15.0 * PI ) ) * roughness );
		vec3 rhoMultiScatter = rho * rho * averageAlbedo / max( vec3( EON_EPSILON ), vec3( 1.0 ) - rho * ( 1.0 - averageAlbedo ) );
		return rho * directionalAlbedo + rhoMultiScatter * ( 1.0 - directionalAlbedo );
	}
#endif
float V_GGX_SmithCorrelated( const in float alpha, const in float dotNL, const in float dotNV ) {
	float a2 = pow2( alpha );
	float gv = dotNL * sqrt( a2 + ( 1.0 - a2 ) * pow2( dotNV ) );
	float gl = dotNV * sqrt( a2 + ( 1.0 - a2 ) * pow2( dotNL ) );
	return 0.5 / max( gv + gl, EPSILON );
}
float D_GGX( const in float alpha, const in float dotNH ) {
	float a2 = pow2( alpha );
	float denom = pow2( dotNH ) * ( a2 - 1.0 ) + 1.0;
	return RECIPROCAL_PI * a2 / pow2( denom );
}
#ifdef USE_ANISOTROPY
	float V_GGX_SmithCorrelated_Anisotropic( const in float alphaT, const in float alphaB, const in float dotTV, const in float dotBV, const in float dotTL, const in float dotBL, const in float dotNV, const in float dotNL ) {
		float gv = dotNL * length( vec3( alphaT * dotTV, alphaB * dotBV, dotNV ) );
		float gl = dotNV * length( vec3( alphaT * dotTL, alphaB * dotBL, dotNL ) );
		return 0.5 / max( gv + gl, EPSILON );
	}
	float D_GGX_Anisotropic( const in float alphaT, const in float alphaB, const in float dotNH, const in float dotTH, const in float dotBH ) {
		float a2 = alphaT * alphaB;
		highp vec3 v = vec3( alphaB * dotTH, alphaT * dotBH, a2 * dotNH );
		highp float v2 = dot( v, v );
		float w2 = a2 / v2;
		return RECIPROCAL_PI * a2 * pow2 ( w2 );
	}
#endif
#ifdef USE_CLEARCOAT
	vec3 BRDF_GGX_Clearcoat( const in vec3 lightDir, const in vec3 viewDir, const in vec3 normal, const in PhysicalMaterial material) {
		vec3 f0 = material.clearcoatF0;
		float f90 = material.clearcoatF90;
		float roughness = max( material.clearcoatRoughness, 0.045 );
		float alpha = pow2( roughness );
		vec3 halfDir = normalize( lightDir + viewDir );
		float dotNL = saturate( dot( normal, lightDir ) );
		float dotNV = saturate( dot( normal, viewDir ) );
		float dotNH = saturate( dot( normal, halfDir ) );
		float dotVH = saturate( dot( viewDir, halfDir ) );
		vec3 F = F_Schlick( f0, f90, dotVH );
		float V = V_GGX_SmithCorrelated( alpha, dotNL, dotNV );
		float D = D_GGX( alpha, dotNH );
		return F * ( V * D );
	}
#endif
vec3 BRDF_GGX( const in vec3 lightDir, const in vec3 viewDir, const in vec3 normal, const in PhysicalMaterial material ) {
	vec3 f0 = material.specularColorBlended;
	float f90 = material.specularF90;
	float roughness = max( material.roughness, 0.045 );
	float alpha = pow2( roughness );
	vec3 halfDir = normalize( lightDir + viewDir );
	float dotNL = saturate( dot( normal, lightDir ) );
	float dotNV = saturate( dot( normal, viewDir ) );
	float dotNH = saturate( dot( normal, halfDir ) );
	float dotVH = saturate( dot( viewDir, halfDir ) );
	vec3 F = F_Schlick( f0, f90, dotVH );
	#ifdef USE_IRIDESCENCE
		F = mix( F, material.iridescenceFresnel, material.iridescence );
	#endif
	#ifdef USE_ANISOTROPY
		float dotTL = dot( material.anisotropyT, lightDir );
		float dotTV = dot( material.anisotropyT, viewDir );
		float dotTH = dot( material.anisotropyT, halfDir );
		float dotBL = dot( material.anisotropyB, lightDir );
		float dotBV = dot( material.anisotropyB, viewDir );
		float dotBH = dot( material.anisotropyB, halfDir );
		float alphaT = max( material.alphaT, alpha );
		float V = V_GGX_SmithCorrelated_Anisotropic( alphaT, alpha, dotTV, dotBV, dotTL, dotBL, dotNV, dotNL );
		float D = D_GGX_Anisotropic( alphaT, alpha, dotNH, dotTH, dotBH );
	#else
		float V = V_GGX_SmithCorrelated( alpha, dotNL, dotNV );
		float D = D_GGX( alpha, dotNH );
	#endif
	return F * ( V * D );
}
vec2 LTC_Uv( const in vec3 N, const in vec3 V, const in float roughness ) {
	const float LUT_SIZE = 64.0;
	const float LUT_SCALE = ( LUT_SIZE - 1.0 ) / LUT_SIZE;
	const float LUT_BIAS = 0.5 / LUT_SIZE;
	float dotNV = saturate( dot( N, V ) );
	vec2 uv = vec2( roughness, sqrt( 1.0 - dotNV ) );
	uv = uv * LUT_SCALE + LUT_BIAS;
	return uv;
}
float LTC_ClippedSphereFormFactor( const in vec3 f ) {
	float l = length( f );
	return max( ( l * l + f.z ) / ( l + 1.0 ), 0.0 );
}
vec3 LTC_EdgeVectorFormFactor( const in vec3 v1, const in vec3 v2 ) {
	float x = dot( v1, v2 );
	float y = abs( x );
	float a = 0.8543985 + ( 0.4965155 + 0.0145206 * y ) * y;
	float b = 3.4175940 + ( 4.1616724 + y ) * y;
	float v = a / b;
	float theta_sintheta = ( x > 0.0 ) ? v : 0.5 * inversesqrt( max( 1.0 - x * x, 1e-7 ) ) - v;
	return cross( v1, v2 ) * theta_sintheta;
}
vec3 LTC_Evaluate( const in vec3 N, const in vec3 V, const in vec3 P, const in mat3 mInv, const in vec3 rectCoords[ 4 ] ) {
	vec3 v1 = rectCoords[ 1 ] - rectCoords[ 0 ];
	vec3 v2 = rectCoords[ 3 ] - rectCoords[ 0 ];
	vec3 lightNormal = cross( v1, v2 );
	if( dot( lightNormal, P - rectCoords[ 0 ] ) < 0.0 ) return vec3( 0.0 );
	vec3 T1, T2;
	T1 = normalize( V - N * dot( V, N ) );
	T2 = - cross( N, T1 );
	mat3 mat = mInv * transpose( mat3( T1, T2, N ) );
	vec3 coords[ 4 ];
	coords[ 0 ] = mat * ( rectCoords[ 0 ] - P );
	coords[ 1 ] = mat * ( rectCoords[ 1 ] - P );
	coords[ 2 ] = mat * ( rectCoords[ 2 ] - P );
	coords[ 3 ] = mat * ( rectCoords[ 3 ] - P );
	coords[ 0 ] = normalize( coords[ 0 ] );
	coords[ 1 ] = normalize( coords[ 1 ] );
	coords[ 2 ] = normalize( coords[ 2 ] );
	coords[ 3 ] = normalize( coords[ 3 ] );
	vec3 vectorFormFactor = vec3( 0.0 );
	vectorFormFactor += LTC_EdgeVectorFormFactor( coords[ 0 ], coords[ 1 ] );
	vectorFormFactor += LTC_EdgeVectorFormFactor( coords[ 1 ], coords[ 2 ] );
	vectorFormFactor += LTC_EdgeVectorFormFactor( coords[ 2 ], coords[ 3 ] );
	vectorFormFactor += LTC_EdgeVectorFormFactor( coords[ 3 ], coords[ 0 ] );
	float result = LTC_ClippedSphereFormFactor( vectorFormFactor );
	return vec3( result );
}
#if defined( USE_SHEEN )
float D_Charlie( float roughness, float dotNH ) {
	float alpha = pow2( roughness );
	float invAlpha = 1.0 / alpha;
	float cos2h = dotNH * dotNH;
	float sin2h = max( 1.0 - cos2h, 0.0078125 );
	return ( 2.0 + invAlpha ) * pow( sin2h, invAlpha * 0.5 ) / ( 2.0 * PI );
}
float V_Neubelt( float dotNV, float dotNL ) {
	return saturate( 1.0 / ( 4.0 * ( dotNL + dotNV - dotNL * dotNV ) ) );
}
vec3 BRDF_Sheen( const in vec3 lightDir, const in vec3 viewDir, const in vec3 normal, vec3 sheenColor, const in float sheenRoughness ) {
	vec3 halfDir = normalize( lightDir + viewDir );
	float dotNL = saturate( dot( normal, lightDir ) );
	float dotNV = saturate( dot( normal, viewDir ) );
	float dotNH = saturate( dot( normal, halfDir ) );
	float D = D_Charlie( sheenRoughness, dotNH );
	float V = V_Neubelt( dotNV, dotNL );
	return sheenColor * ( D * V );
}
#endif
float IBLSheenBRDF( const in vec3 normal, const in vec3 viewDir, const in float roughness ) {
	float dotNV = saturate( dot( normal, viewDir ) );
	float r2 = roughness * roughness;
	float rInv = 1.0 / ( roughness + 0.1 );
	float a = -1.9362 + 1.0678 * roughness + 0.4573 * r2 - 0.8469 * rInv;
	float b = -0.6014 + 0.5538 * roughness - 0.4670 * r2 - 0.1255 * rInv;
	float DG = exp( a * dotNV + b );
	return saturate( DG );
}
vec3 EnvironmentBRDF( const in vec3 normal, const in vec3 viewDir, const in vec3 specularColor, const in float specularF90, const in float roughness ) {
	float dotNV = saturate( dot( normal, viewDir ) );
	vec2 fab = textureLod( dfgLUT, vec2( roughness, dotNV ), 0.0 ).rg;
	return specularColor * fab.x + specularF90 * fab.y;
}
#ifdef USE_IRIDESCENCE
void computeMultiscatteringIridescence( const in vec2 fab, const in vec3 specularColor, const in float specularF90, const in float iridescence, const in vec3 iridescenceF0, inout vec3 singleScatter, inout vec3 multiScatter ) {
#else
void computeMultiscattering( const in vec2 fab, const in vec3 specularColor, const in float specularF90, inout vec3 singleScatter, inout vec3 multiScatter ) {
#endif
	#ifdef USE_IRIDESCENCE
		vec3 Fr = mix( specularColor, iridescenceF0, iridescence );
	#else
		vec3 Fr = specularColor;
	#endif
	vec3 FssEss = Fr * fab.x + specularF90 * fab.y;
	float Ess = fab.x + fab.y;
	float Ems = 1.0 - Ess;
	vec3 Favg = Fr + ( 1.0 - Fr ) * 0.047619;	vec3 Fms = FssEss * Favg / ( 1.0 - Ems * Favg );
	singleScatter += FssEss;
	multiScatter += Fms * Ems;
}
#if NUM_RECT_AREA_LIGHTS > 0
	void RE_Direct_RectArea_Physical( const in RectAreaLight rectAreaLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
		vec3 normal = geometryNormal;
		vec3 viewDir = geometryViewDir;
		vec3 position = geometryPosition;
		vec3 lightPos = rectAreaLight.position;
		vec3 halfWidth = rectAreaLight.halfWidth;
		vec3 halfHeight = rectAreaLight.halfHeight;
		vec3 lightColor = rectAreaLight.color;
		float roughness = material.roughness;
		vec3 rectCoords[ 4 ];
		rectCoords[ 0 ] = lightPos + halfWidth - halfHeight;		rectCoords[ 1 ] = lightPos - halfWidth - halfHeight;
		rectCoords[ 2 ] = lightPos - halfWidth + halfHeight;
		rectCoords[ 3 ] = lightPos + halfWidth + halfHeight;
		vec2 uv = LTC_Uv( normal, viewDir, roughness );
		vec4 t1 = textureLod( ltc_1, uv, 0.0 );
		vec4 t2 = textureLod( ltc_2, uv, 0.0 );
		mat3 mInv = mat3(
			vec3( t1.x, 0, t1.y ),
			vec3(    0, 1,    0 ),
			vec3( t1.z, 0, t1.w )
		);
		vec3 fresnel = ( material.specularColorBlended * t2.x + ( material.specularF90 - material.specularColorBlended ) * t2.y );
		reflectedLight.directSpecular += lightColor * fresnel * LTC_Evaluate( normal, viewDir, position, mInv, rectCoords );
		reflectedLight.directDiffuse += lightColor * material.diffuseContribution * LTC_Evaluate( normal, viewDir, position, mat3( 1.0 ), rectCoords );
		#ifdef USE_CLEARCOAT
			vec3 Ncc = geometryClearcoatNormal;
			vec2 uvClearcoat = LTC_Uv( Ncc, viewDir, material.clearcoatRoughness );
			vec4 t1Clearcoat = textureLod( ltc_1, uvClearcoat, 0.0 );
			vec4 t2Clearcoat = textureLod( ltc_2, uvClearcoat, 0.0 );
			mat3 mInvClearcoat = mat3(
				vec3( t1Clearcoat.x, 0, t1Clearcoat.y ),
				vec3(             0, 1,             0 ),
				vec3( t1Clearcoat.z, 0, t1Clearcoat.w )
			);
			vec3 fresnelClearcoat = material.clearcoatF0 * t2Clearcoat.x + ( material.clearcoatF90 - material.clearcoatF0 ) * t2Clearcoat.y;
			clearcoatSpecularDirect += lightColor * fresnelClearcoat * LTC_Evaluate( Ncc, viewDir, position, mInvClearcoat, rectCoords );
		#endif
	}
#endif
void RE_Direct_Physical( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
	float dotNL = saturate( dot( geometryNormal, directLight.direction ) );
	vec3 irradiance = dotNL * directLight.color;
	#ifdef USE_CLEARCOAT
		float dotNLcc = saturate( dot( geometryClearcoatNormal, directLight.direction ) );
		vec3 ccIrradiance = dotNLcc * directLight.color;
		clearcoatSpecularDirect += ccIrradiance * BRDF_GGX_Clearcoat( directLight.direction, geometryViewDir, geometryClearcoatNormal, material );
	#endif
	#ifdef USE_SHEEN
 
 		sheenSpecularDirect += irradiance * BRDF_Sheen( directLight.direction, geometryViewDir, geometryNormal, material.sheenColor, material.sheenRoughness );
 
 		float sheenAlbedoV = IBLSheenBRDF( geometryNormal, geometryViewDir, material.sheenRoughness );
 		float sheenAlbedoL = IBLSheenBRDF( geometryNormal, directLight.direction, material.sheenRoughness );
 
 		float sheenEnergyComp = 1.0 - max3( material.sheenColor ) * max( sheenAlbedoV, sheenAlbedoL );
 
 		irradiance *= sheenEnergyComp;
 
 	#endif
	vec3 specularBRDF = BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, material );
	#ifdef USE_RETROREFLECTION
		vec3 retroViewDir = reflect( - geometryViewDir, geometryNormal );
		vec3 retroSpecularBRDF = BRDF_GGX( directLight.direction, retroViewDir, geometryNormal, material );
		specularBRDF = mix( specularBRDF, retroSpecularBRDF, saturate( material.retroreflectivity ) );
	#endif
	reflectedLight.directSpecular += irradiance * specularBRDF * material.multiScatteringCompensation;
	vec3 halfDir = normalize( directLight.direction + geometryViewDir );
	float dotVH = saturate( dot( geometryViewDir, halfDir ) );
	vec3 F = F_Schlick( material.specularColor, material.specularF90, dotVH );
	#ifdef USE_RETROREFLECTION
		vec3 retroHalfDir = normalize( directLight.direction + retroViewDir );
		float dotRetroVH = saturate( dot( retroViewDir, retroHalfDir ) );
		vec3 retroF = F_Schlick( material.specularColor, material.specularF90, dotRetroVH );
		F = mix( F, retroF, saturate( material.retroreflectivity ) );
	#endif
	#ifdef USE_DIFFUSE_ROUGHNESS
		vec3 diffuseBRDF = BRDF_EON( directLight.direction, geometryViewDir, geometryNormal, material.diffuseColor, material.diffuseRoughness ) * ( 1.0 - material.metalness );
	#else
		vec3 diffuseBRDF = BRDF_Lambert( material.diffuseContribution );
	#endif
	reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );
}
void RE_IndirectDiffuse_Physical( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
	vec3 singleScattering = vec3( 0.0 );
	vec3 multiScattering = vec3( 0.0 );
	#ifdef USE_IRIDESCENCE
		computeMultiscatteringIridescence( material.dfg, material.specularColor, material.specularF90, material.iridescence, material.iridescenceF0Dielectric, singleScattering, multiScattering );
	#else
		computeMultiscattering( material.dfg, material.specularColor, material.specularF90, singleScattering, multiScattering );
	#endif
	#ifdef USE_DIFFUSE_ROUGHNESS
		float dotNV = saturate( dot( geometryNormal, geometryViewDir ) );
		vec3 diffuseAlbedo = EON_DirectionalAlbedo( material.diffuseColor, material.diffuseRoughness, dotNV ) * ( 1.0 - material.metalness );
		vec3 diffuse = irradiance * RECIPROCAL_PI * diffuseAlbedo * ( 1.0 - singleScattering - multiScattering );
	#else
		vec3 diffuse = irradiance * BRDF_Lambert( material.diffuseContribution ) * ( 1.0 - singleScattering - multiScattering );
	#endif
	#ifdef USE_SHEEN
		float sheenAlbedo = IBLSheenBRDF( geometryNormal, geometryViewDir, material.sheenRoughness );
		sheenSpecularIndirect += irradiance * material.sheenColor * sheenAlbedo * RECIPROCAL_PI;
		float sheenEnergyComp = 1.0 - max3( material.sheenColor ) * sheenAlbedo;
		diffuse *= sheenEnergyComp;
	#endif
	reflectedLight.indirectDiffuse += diffuse;
}
void RE_IndirectSpecular_Physical( const in vec3 radiance, const in vec3 clearcoatRadiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
	#ifdef USE_CLEARCOAT
		clearcoatSpecularIndirect += clearcoatRadiance * EnvironmentBRDF( geometryClearcoatNormal, geometryViewDir, material.clearcoatF0, material.clearcoatF90, material.clearcoatRoughness );
	#endif
	vec3 singleScatteringDielectric = vec3( 0.0 );
	vec3 multiScatteringDielectric = vec3( 0.0 );
	vec3 singleScatteringMetallic = vec3( 0.0 );
	vec3 multiScatteringMetallic = vec3( 0.0 );
	#ifdef USE_IRIDESCENCE
		computeMultiscatteringIridescence( material.dfg, material.specularColor, material.specularF90, material.iridescence, material.iridescenceF0Dielectric, singleScatteringDielectric, multiScatteringDielectric );
		computeMultiscatteringIridescence( material.dfg, material.diffuseColor, material.specularF90, material.iridescence, material.iridescenceF0Metallic, singleScatteringMetallic, multiScatteringMetallic );
	#else
		computeMultiscattering( material.dfg, material.specularColor, material.specularF90, singleScatteringDielectric, multiScatteringDielectric );
		computeMultiscattering( material.dfg, material.diffuseColor, material.specularF90, singleScatteringMetallic, multiScatteringMetallic );
	#endif
	vec3 singleScattering = mix( singleScatteringDielectric, singleScatteringMetallic, material.metalness );
	vec3 multiScattering = mix( multiScatteringDielectric, multiScatteringMetallic, material.metalness );
	vec3 indirectSpecular = radiance * ( singleScattering + multiScattering );
	#ifdef USE_SHEEN
		float sheenAlbedo = IBLSheenBRDF( geometryNormal, geometryViewDir, material.sheenRoughness );
		float sheenEnergyComp = 1.0 - max3( material.sheenColor ) * sheenAlbedo;
		indirectSpecular *= sheenEnergyComp;
	#endif
	reflectedLight.indirectSpecular += indirectSpecular;
}
#define RE_Direct				RE_Direct_Physical
#define RE_Direct_RectArea		RE_Direct_RectArea_Physical
#define RE_IndirectDiffuse		RE_IndirectDiffuse_Physical
#define RE_IndirectSpecular		RE_IndirectSpecular_Physical
float computeSpecularOcclusion( const in float dotNV, const in float ambientOcclusion, const in float roughness ) {
	return saturate( pow( dotNV + ambientOcclusion, exp2( - 16.0 * roughness - 1.0 ) ) - 1.0 + ambientOcclusion );
}
vec3 computeMultiBounceOcclusion( const in float visibility, const in vec3 albedo ) {
	vec3 a = 2.0404 * albedo - 0.3324;
	vec3 b = - 4.7951 * albedo + 0.6417;
	vec3 c = 2.7552 * albedo + 0.6903;
	return max( vec3( visibility ), ( ( visibility * a + b ) * visibility + c ) * visibility );
}`,k0=`
vec3 geometryPosition = - vViewPosition;
vec3 geometryNormal = normal;
vec3 geometryViewDir = ( isOrthographic ) ? vec3( 0, 0, 1 ) : normalize( vViewPosition );
vec3 geometryClearcoatNormal = vec3( 0.0 );
#ifdef USE_CLEARCOAT
	geometryClearcoatNormal = clearcoatNormal;
#endif
#ifdef USE_IRIDESCENCE
	float dotNVi = saturate( dot( normal, geometryViewDir ) );
	if ( material.iridescenceThickness == 0.0 ) {
		material.iridescence = 0.0;
	} else {
		material.iridescence = saturate( material.iridescence );
	}
	if ( material.iridescence > 0.0 ) {
		vec3 iridescenceFresnelDielectric = evalIridescence( 1.0, material.iridescenceIOR, dotNVi, material.iridescenceThickness, material.specularColor );
		vec3 iridescenceFresnelMetallic = evalIridescence( 1.0, material.iridescenceIOR, dotNVi, material.iridescenceThickness, material.diffuseColor );
		material.iridescenceFresnel = mix( iridescenceFresnelDielectric, iridescenceFresnelMetallic, material.metalness );
		material.iridescenceF0Dielectric = Schlick_to_F0( iridescenceFresnelDielectric, 1.0, dotNVi );
		material.iridescenceF0Metallic = Schlick_to_F0( iridescenceFresnelMetallic, 1.0, dotNVi );
	}
#endif
#ifdef STANDARD
	float dotNVms = saturate( dot( geometryNormal, geometryViewDir ) );
	material.dfg = textureLod( dfgLUT, vec2( material.roughness, dotNVms ), 0.0 ).rg;
	#if ( NUM_SUN_LIGHTS > 0 || NUM_DIR_LIGHTS > 0 || NUM_POINT_LIGHTS > 0 || NUM_SPOT_LIGHTS > 0 )
		float EssMs = material.dfg.x + material.dfg.y;
		material.multiScatteringCompensation = 1.0 + material.specularColorBlended * ( 1.0 / EssMs - 1.0 );
	#endif
#endif
IncidentLight directLight;
#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )
	PointLight pointLight;
	#if defined( USE_SHADOWMAP ) && NUM_POINT_LIGHT_SHADOWS > 0
	PointLightShadow pointLightShadow;
	#endif
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_POINT_LIGHTS; i ++ ) {
		pointLight = pointLights[ i ];
		getPointLightInfo( pointLight, geometryPosition, directLight );
		#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_POINT_LIGHT_SHADOWS ) && ( defined( SHADOWMAP_TYPE_PCF ) || defined( SHADOWMAP_TYPE_BASIC ) )
		pointLightShadow = pointLightShadows[ i ];
		directLight.color *= ( directLight.visible && receiveShadow ) ? getPointShadow( pointShadowMap[ i ], pointLightShadow.shadowMapSize, pointLightShadow.shadowIntensity, pointLightShadow.shadowBias, pointLightShadow.shadowRadius, vPointShadowCoord[ i ], pointLightShadow.shadowCameraNear, pointLightShadow.shadowCameraFar ) : 1.0;
		#endif
		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
	}
	#pragma unroll_loop_end
#endif
#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )
	SpotLight spotLight;
	vec4 spotColor;
	vec3 spotLightCoord;
	bool inSpotLightMap;
	#if defined( USE_SHADOWMAP ) && NUM_SPOT_LIGHT_SHADOWS > 0
	SpotLightShadow spotLightShadow;
	#endif
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_SPOT_LIGHTS; i ++ ) {
		spotLight = spotLights[ i ];
		getSpotLightInfo( spotLight, geometryPosition, directLight );
		#if ( UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS_WITH_MAPS )
		#define SPOT_LIGHT_MAP_INDEX UNROLLED_LOOP_INDEX
		#elif ( UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS )
		#define SPOT_LIGHT_MAP_INDEX NUM_SPOT_LIGHT_MAPS
		#else
		#define SPOT_LIGHT_MAP_INDEX ( UNROLLED_LOOP_INDEX - NUM_SPOT_LIGHT_SHADOWS + NUM_SPOT_LIGHT_SHADOWS_WITH_MAPS )
		#endif
		#if ( SPOT_LIGHT_MAP_INDEX < NUM_SPOT_LIGHT_MAPS )
			spotLightCoord = vSpotLightCoord[ i ].xyz / vSpotLightCoord[ i ].w;
			inSpotLightMap = all( lessThan( abs( spotLightCoord * 2. - 1. ), vec3( 1.0 ) ) );
			spotColor = texture2D( spotLightMap[ SPOT_LIGHT_MAP_INDEX ], spotLightCoord.xy );
			directLight.color = inSpotLightMap ? directLight.color * spotColor.rgb : directLight.color;
		#endif
		#undef SPOT_LIGHT_MAP_INDEX
		#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS )
		spotLightShadow = spotLightShadows[ i ];
		directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( spotShadowMap[ i ], spotLightShadow.shadowMapSize, spotLightShadow.shadowIntensity, spotLightShadow.shadowBias, spotLightShadow.shadowRadius, vSpotLightCoord[ i ] ) : 1.0;
		#endif
		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
	}
	#pragma unroll_loop_end
#endif
#if ( NUM_SUN_LIGHTS > 0 ) && defined( RE_Direct )
	SunLight sunLight;
	#if defined( USE_SHADOWMAP ) && NUM_SUN_LIGHT_SHADOWS > 0
	SunLightShadow sunLightShadow;
	#endif
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_SUN_LIGHTS; i ++ ) {
		sunLight = sunLights[ i ];
		getSunLightInfo( sunLight, directLight );
		#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_SUN_LIGHT_SHADOWS )
		sunLightShadow = sunLightShadows[ i ];
		directLight.color *= ( directLight.visible && receiveShadow ) ? getSunShadow( sunShadowMap[ i ], sunLightShadow, UNROLLED_LOOP_INDEX ) : 1.0;
		#endif
		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
	}
	#pragma unroll_loop_end
#endif
#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
	DirectionalLight directionalLight;
	#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
	DirectionalLightShadow directionalLightShadow;
	#endif
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) {
		directionalLight = directionalLights[ i ];
		getDirectionalLightInfo( directionalLight, directLight );
		#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_DIR_LIGHT_SHADOWS )
		directionalLightShadow = directionalLightShadows[ i ];
		directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;
		#endif
		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
	}
	#pragma unroll_loop_end
#endif
#if ( NUM_RECT_AREA_LIGHTS > 0 ) && defined( RE_Direct_RectArea )
	RectAreaLight rectAreaLight;
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_RECT_AREA_LIGHTS; i ++ ) {
		rectAreaLight = rectAreaLights[ i ];
		RE_Direct_RectArea( rectAreaLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
	}
	#pragma unroll_loop_end
#endif
#if defined( RE_IndirectDiffuse )
	vec3 irradiance = getAmbientLightIrradiance( ambientLightColor );
	#if ( NUM_HEMI_LIGHTS > 0 )
		#pragma unroll_loop_start
		for ( int i = 0; i < NUM_HEMI_LIGHTS; i ++ ) {
			irradiance += getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal );
		}
		#pragma unroll_loop_end
	#endif
	#if NUM_LIGHT_PROBE_GRIDS > 0
		vec3 probeWorldPos = ( ( vec4( geometryPosition, 1.0 ) - viewMatrix[ 3 ] ) * viewMatrix ).xyz;
		vec3 probeWorldNormal = transformNormalByInverseViewMatrix( geometryNormal, viewMatrix );
		int probeGrid = - 1;
		#pragma unroll_loop_start
		for ( int i = 0; i < NUM_LIGHT_PROBE_GRIDS; i ++ ) {
			if ( isInsideLightProbeGrid( probeWorldPos, probeWorldNormal, probesMin[ i ], probesMax[ i ], probesResolution[ i ] ) ) probeGrid = UNROLLED_LOOP_INDEX;
		}
		#pragma unroll_loop_end
		#pragma unroll_loop_start
		for ( int i = 0; i < NUM_LIGHT_PROBE_GRIDS; i ++ ) {
			if ( probeGrid == UNROLLED_LOOP_INDEX ) irradiance += getLightProbeGridIrradiance( probesSH[ i ], probesMin[ i ], probesMax[ i ], probesResolution[ i ], probeWorldPos, probeWorldNormal ) * probesIntensity[ i ];
		}
		#pragma unroll_loop_end
	#endif
#endif
#if defined( RE_IndirectSpecular )
	#ifdef USE_ANISOTROPY
		vec3 radianceNormal = getAnisotropyBentNormal( geometryViewDir, geometryNormal, material.roughness, material.anisotropyB, material.anisotropy );
	#else
		vec3 radianceNormal = geometryNormal;
	#endif
	vec3 radiance = getIndirectLightRadiance( reflect( - geometryViewDir, radianceNormal ), radianceNormal, material.roughness );
	#ifdef USE_RETROREFLECTION
		radiance = mix( radiance, getIndirectLightRadiance( geometryViewDir, radianceNormal, material.roughness ), saturate( material.retroreflectivity ) );
	#endif
	vec3 clearcoatRadiance = vec3( 0.0 );
	#ifdef USE_CLEARCOAT
		clearcoatRadiance += getIndirectLightRadiance( reflect( - geometryViewDir, geometryClearcoatNormal ), geometryClearcoatNormal, material.clearcoatRoughness );
	#endif
#endif`,H0=`#if defined( RE_IndirectDiffuse )
	#ifdef USE_LIGHTMAP
		vec4 lightMapTexel = texture2D( lightMap, vLightMapUv );
		vec3 lightMapIrradiance = lightMapTexel.rgb * lightMapIntensity;
		irradiance += lightMapIrradiance;
	#endif
	#if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_PMREM )
		#if defined( STANDARD ) || defined( LAMBERT ) || defined( PHONG )
			irradiance += getIBLIrradiance( geometryNormal );
		#endif
	#endif
#endif
#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
	#ifdef USE_ANISOTROPY
		vec3 iblRadiance = getIBLAnisotropyRadiance( geometryViewDir, geometryNormal, material.roughness, material.anisotropyB, material.anisotropy );
	#else
		vec3 iblRadiance = getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );
	#endif
	#ifdef USE_RETROREFLECTION
		#ifdef USE_ANISOTROPY
			vec3 retroIBLRadiance = getIBLAnisotropyRetroRadiance( geometryViewDir, geometryNormal, material.roughness, material.anisotropyB, material.anisotropy );
		#else
			vec3 retroIBLRadiance = getIBLRetroRadiance( geometryViewDir, geometryNormal, material.roughness );
		#endif
		iblRadiance = mix( iblRadiance, retroIBLRadiance, saturate( material.retroreflectivity ) );
	#endif
	radiance += iblRadiance;
	#ifdef USE_CLEARCOAT
		clearcoatRadiance += getIBLRadiance( geometryViewDir, geometryClearcoatNormal, material.clearcoatRoughness );
	#endif
#endif`,W0=`#if defined( RE_IndirectDiffuse )
	RE_IndirectDiffuse( irradiance, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
#endif
#if defined( RE_IndirectSpecular )
	RE_IndirectSpecular( radiance, clearcoatRadiance, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
#endif`,X0=`#if NUM_LIGHT_PROBE_GRIDS > 0
uniform highp sampler3D probesSH[ NUM_LIGHT_PROBE_GRIDS ];
uniform vec3 probesMin[ NUM_LIGHT_PROBE_GRIDS ];
uniform vec3 probesMax[ NUM_LIGHT_PROBE_GRIDS ];
uniform vec3 probesResolution[ NUM_LIGHT_PROBE_GRIDS ];
uniform float probesIntensity[ NUM_LIGHT_PROBE_GRIDS ];
bool isInsideLightProbeGrid( vec3 worldPos, vec3 worldNormal, vec3 probesMin, vec3 probesMax, vec3 probesResolution ) {
	vec3 spacing = ( probesMax - probesMin ) / probesResolution;
	vec3 samplePos = worldPos + worldNormal * spacing * 0.5 * step( 1.5, probesResolution );
	vec3 margin = spacing * 0.01;
	return all( greaterThanEqual( samplePos, probesMin - margin ) ) && all( lessThanEqual( samplePos, probesMax + margin ) );
}
vec3 getLightProbeGridIrradiance( highp sampler3D probesSH, vec3 probesMin, vec3 probesMax, vec3 probesResolution, vec3 worldPos, vec3 worldNormal ) {
	vec3 res = probesResolution;
	vec3 gridRange = probesMax - probesMin;
	vec3 probeSpacing = gridRange / res;
	vec3 samplePos = worldPos + worldNormal * probeSpacing * 0.5;
	vec3 uvw = clamp( ( samplePos - probesMin ) / gridRange, 0.5 / res, 1.0 - 0.5 / res );
	float nz          = res.z;
	float paddedSlices = nz + 2.0;
	float atlasDepth  = 7.0 * paddedSlices;
	float uvZBase     = uvw.z * nz + 1.0;
	vec4 s0 = textureLod( probesSH, vec3( uvw.xy, ( uvZBase                       ) / atlasDepth ), 0.0 );
	vec4 s1 = textureLod( probesSH, vec3( uvw.xy, ( uvZBase +       paddedSlices   ) / atlasDepth ), 0.0 );
	vec4 s2 = textureLod( probesSH, vec3( uvw.xy, ( uvZBase + 2.0 * paddedSlices   ) / atlasDepth ), 0.0 );
	vec4 s3 = textureLod( probesSH, vec3( uvw.xy, ( uvZBase + 3.0 * paddedSlices   ) / atlasDepth ), 0.0 );
	vec4 s4 = textureLod( probesSH, vec3( uvw.xy, ( uvZBase + 4.0 * paddedSlices   ) / atlasDepth ), 0.0 );
	vec4 s5 = textureLod( probesSH, vec3( uvw.xy, ( uvZBase + 5.0 * paddedSlices   ) / atlasDepth ), 0.0 );
	vec4 s6 = textureLod( probesSH, vec3( uvw.xy, ( uvZBase + 6.0 * paddedSlices   ) / atlasDepth ), 0.0 );
	vec3 c0 = s0.xyz;
	vec3 c1 = vec3( s0.w, s1.xy );
	vec3 c2 = vec3( s1.zw, s2.x );
	vec3 c3 = s2.yzw;
	vec3 c4 = s3.xyz;
	vec3 c5 = vec3( s3.w, s4.xy );
	vec3 c6 = vec3( s4.zw, s5.x );
	vec3 c7 = s5.yzw;
	vec3 c8 = s6.xyz;
	float x = worldNormal.x, y = worldNormal.y, z = worldNormal.z;
	vec3 result = c0 * 0.886227;
	result += c1 * 2.0 * 0.511664 * y;
	result += c2 * 2.0 * 0.511664 * z;
	result += c3 * 2.0 * 0.511664 * x;
	result += c4 * 2.0 * 0.429043 * x * y;
	result += c5 * 2.0 * 0.429043 * y * z;
	result += c6 * ( 0.743125 * z * z - 0.247708 );
	result += c7 * 2.0 * 0.429043 * x * z;
	result += c8 * 0.429043 * ( x * x - y * y );
	return max( result, vec3( 0.0 ) );
}
#endif`,q0=`#if defined( USE_LOGARITHMIC_DEPTH_BUFFER )
	gl_FragDepth = vIsPerspective == 0.0 ? gl_FragCoord.z : log2( vFragDepth ) * logDepthBufFC * 0.5;
#endif`,$0=`#if defined( USE_LOGARITHMIC_DEPTH_BUFFER )
	uniform float logDepthBufFC;
	varying float vFragDepth;
	varying float vIsPerspective;
#endif`,Y0=`#ifdef USE_LOGARITHMIC_DEPTH_BUFFER
	varying float vFragDepth;
	varying float vIsPerspective;
#endif`,Z0=`#ifdef USE_LOGARITHMIC_DEPTH_BUFFER
	vFragDepth = 1.0 + gl_Position.w;
	vIsPerspective = float( isPerspectiveMatrix( projectionMatrix ) );
#endif`,J0=`#ifdef USE_MAP
	vec4 sampledDiffuseColor = texture2D( map, vMapUv );
	#ifdef DECODE_VIDEO_TEXTURE
		sampledDiffuseColor = sRGBTransferEOTF( sampledDiffuseColor );
	#endif
	diffuseColor *= sampledDiffuseColor;
#endif`,K0=`#ifdef USE_MAP
	uniform sampler2D map;
#endif`,j0=`#if defined( USE_MAP ) || defined( USE_ALPHAMAP )
	#if defined( USE_POINTS_UV )
		vec2 uv = vUv;
	#else
		vec2 uv = ( uvTransform * vec3( gl_PointCoord.x, 1.0 - gl_PointCoord.y, 1 ) ).xy;
	#endif
#endif
#ifdef USE_MAP
	diffuseColor *= texture2D( map, uv );
#endif
#ifdef USE_ALPHAMAP
	diffuseColor.a *= texture2D( alphaMap, uv ).g;
#endif`,Q0=`#if defined( USE_POINTS_UV )
	varying vec2 vUv;
#else
	#if defined( USE_MAP ) || defined( USE_ALPHAMAP )
		uniform mat3 uvTransform;
	#endif
#endif
#ifdef USE_MAP
	uniform sampler2D map;
#endif
#ifdef USE_ALPHAMAP
	uniform sampler2D alphaMap;
#endif`,em=`float metalnessFactor = metalness;
#ifdef USE_METALNESSMAP
	vec4 texelMetalness = texture2D( metalnessMap, vMetalnessMapUv );
	metalnessFactor *= texelMetalness.b;
#endif`,tm=`#ifdef USE_METALNESSMAP
	uniform sampler2D metalnessMap;
#endif`,nm=`#ifdef USE_INSTANCING_MORPH
	float morphTargetInfluences[ MORPHTARGETS_COUNT ];
	float morphTargetBaseInfluence = texelFetch( morphTexture, ivec2( 0, gl_InstanceID ), 0 ).r;
	for ( int i = 0; i < MORPHTARGETS_COUNT; i ++ ) {
		morphTargetInfluences[i] =  texelFetch( morphTexture, ivec2( i + 1, gl_InstanceID ), 0 ).r;
	}
#endif`,im=`#if defined( USE_MORPHCOLORS )
	#if defined( USE_COLOR_ALPHA )
		vColor *= morphTargetBaseInfluence;
	#elif defined( USE_COLOR )
		vColor.rgb *= morphTargetBaseInfluence;
	#endif
	for ( int i = 0; i < MORPHTARGETS_COUNT; i ++ ) {
		#if defined( USE_COLOR_ALPHA )
			if ( morphTargetInfluences[ i ] != 0.0 ) vColor += getMorph( gl_VertexID, i, 2 ) * morphTargetInfluences[ i ];
		#elif defined( USE_COLOR )
			if ( morphTargetInfluences[ i ] != 0.0 ) vColor.rgb += getMorph( gl_VertexID, i, 2 ).rgb * morphTargetInfluences[ i ];
		#endif
	}
#endif`,sm=`#ifdef USE_MORPHNORMALS
	objectNormal *= morphTargetBaseInfluence;
	for ( int i = 0; i < MORPHTARGETS_COUNT; i ++ ) {
		if ( morphTargetInfluences[ i ] != 0.0 ) objectNormal += getMorph( gl_VertexID, i, 1 ).xyz * morphTargetInfluences[ i ];
	}
#endif`,rm=`#ifdef USE_MORPHTARGETS
	#ifndef USE_INSTANCING_MORPH
		uniform float morphTargetBaseInfluence;
		uniform float morphTargetInfluences[ MORPHTARGETS_COUNT ];
	#endif
	uniform sampler2DArray morphTargetsTexture;
	uniform ivec2 morphTargetsTextureSize;
	vec4 getMorph( const in int vertexIndex, const in int morphTargetIndex, const in int offset ) {
		int texelIndex = vertexIndex * MORPHTARGETS_TEXTURE_STRIDE + offset;
		int y = texelIndex / morphTargetsTextureSize.x;
		int x = texelIndex - y * morphTargetsTextureSize.x;
		ivec3 morphUV = ivec3( x, y, morphTargetIndex );
		return texelFetch( morphTargetsTexture, morphUV, 0 );
	}
#endif`,om=`#ifdef USE_MORPHTARGETS
	transformed *= morphTargetBaseInfluence;
	for ( int i = 0; i < MORPHTARGETS_COUNT; i ++ ) {
		if ( morphTargetInfluences[ i ] != 0.0 ) transformed += getMorph( gl_VertexID, i, 0 ).xyz * morphTargetInfluences[ i ];
	}
#endif`,am=`float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;
#ifdef FLAT_SHADED
	vec3 fdx = dFdx( vViewPosition );
	vec3 fdy = dFdy( vViewPosition );
	vec3 normal = normalize( cross( fdx, fdy ) );
#else
	vec3 normal = normalize( vNormal );
	#ifdef DOUBLE_SIDED
		normal *= faceDirection;
	#endif
#endif
#if defined( USE_NORMALMAP_TANGENTSPACE ) || defined( USE_CLEARCOAT_NORMALMAP ) || defined( USE_ANISOTROPY )
	#ifdef USE_TANGENT
		mat3 tbn = mat3( normalize( vTangent ), normalize( vBitangent ), normal );
	#else
		mat3 tbn = getTangentFrame( - vViewPosition, normal,
		#if defined( USE_NORMALMAP )
			vNormalMapUv
		#elif defined( USE_CLEARCOAT_NORMALMAP )
			vClearcoatNormalMapUv
		#else
			vUv
		#endif
		);
	#endif
	#ifdef DOUBLE_SIDED
		tbn[0] *= faceDirection;
		tbn[1] *= faceDirection;
	#endif
#endif
#ifdef USE_CLEARCOAT_NORMALMAP
	#ifdef USE_TANGENT
		mat3 tbn2 = mat3( normalize( vTangent ), normalize( vBitangent ), normal );
	#else
		mat3 tbn2 = getTangentFrame( - vViewPosition, normal, vClearcoatNormalMapUv );
	#endif
	#ifdef DOUBLE_SIDED
		tbn2[0] *= faceDirection;
		tbn2[1] *= faceDirection;
	#endif
#endif
vec3 nonPerturbedNormal = normal;`,lm=`#ifdef USE_NORMALMAP_OBJECTSPACE
	normal = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
	#ifdef FLIP_SIDED
		normal = - normal;
	#endif
	#ifdef DOUBLE_SIDED
		normal = normal * faceDirection;
	#endif
	normal = normalize( normalMatrix * normal );
#elif defined( USE_NORMALMAP_TANGENTSPACE )
	vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
	#if defined( USE_PACKED_NORMALMAP )
		mapN = vec3( mapN.xy, sqrt( saturate( 1.0 - dot( mapN.xy, mapN.xy ) ) ) );
	#endif
	mapN.xy *= normalScale;
	normal = normalize( tbn * mapN );
#elif defined( USE_BUMPMAP )
	normal = perturbNormalArb( - vViewPosition, normal, dHdxy_fwd(), faceDirection );
#endif`,cm=`#ifndef FLAT_SHADED
	varying vec3 vNormal;
	#ifdef USE_TANGENT
		varying vec3 vTangent;
		varying vec3 vBitangent;
	#endif
#endif`,hm=`#ifndef FLAT_SHADED
	varying vec3 vNormal;
	#ifdef USE_TANGENT
		varying vec3 vTangent;
		varying vec3 vBitangent;
	#endif
#endif`,um=`#ifndef FLAT_SHADED
	vNormal = normalize( transformedNormal );
	#ifdef USE_TANGENT
		vTangent = normalize( transformedTangent );
		vBitangent = normalize( cross( vNormal, vTangent ) * tangent.w );
		#ifdef FLIP_SIDED
			vBitangent = - vBitangent;
		#endif
	#endif
#endif`,dm=`#ifdef USE_NORMALMAP
	uniform sampler2D normalMap;
	uniform vec2 normalScale;
#endif
#ifdef USE_NORMALMAP_OBJECTSPACE
	uniform mat3 normalMatrix;
#endif
#if ! defined ( USE_TANGENT ) && ( defined ( USE_NORMALMAP_TANGENTSPACE ) || defined ( USE_CLEARCOAT_NORMALMAP ) || defined( USE_ANISOTROPY ) )
	mat3 getTangentFrame( vec3 eye_pos, vec3 surf_norm, vec2 uv ) {
		vec3 q0 = dFdx( eye_pos.xyz );
		vec3 q1 = dFdy( eye_pos.xyz );
		vec2 st0 = dFdx( uv.st );
		vec2 st1 = dFdy( uv.st );
		vec3 N = surf_norm;
		vec3 q1perp = cross( q1, N );
		vec3 q0perp = cross( N, q0 );
		vec3 T = q1perp * st0.x + q0perp * st1.x;
		vec3 B = q1perp * st0.y + q0perp * st1.y;
		float det = max( dot( T, T ), dot( B, B ) );
		float scale = ( det == 0.0 ) ? 0.0 : inversesqrt( det );
		return mat3( T * scale, B * scale, N );
	}
#endif`,fm=`#ifdef USE_CLEARCOAT
	vec3 clearcoatNormal = nonPerturbedNormal;
#endif`,pm=`#ifdef USE_CLEARCOAT_NORMALMAP
	vec3 clearcoatMapN = texture2D( clearcoatNormalMap, vClearcoatNormalMapUv ).xyz * 2.0 - 1.0;
	clearcoatMapN.xy *= clearcoatNormalScale;
	clearcoatNormal = normalize( tbn2 * clearcoatMapN );
#endif`,mm=`#ifdef USE_CLEARCOATMAP
	uniform sampler2D clearcoatMap;
#endif
#ifdef USE_CLEARCOAT_NORMALMAP
	uniform sampler2D clearcoatNormalMap;
	uniform vec2 clearcoatNormalScale;
#endif
#ifdef USE_CLEARCOAT_ROUGHNESSMAP
	uniform sampler2D clearcoatRoughnessMap;
#endif`,gm=`#ifdef USE_IRIDESCENCEMAP
	uniform sampler2D iridescenceMap;
#endif
#ifdef USE_IRIDESCENCE_THICKNESSMAP
	uniform sampler2D iridescenceThicknessMap;
#endif`,xm=`#ifdef OPAQUE
diffuseColor.a = 1.0;
#endif
#ifdef USE_TRANSMISSION
diffuseColor.a *= material.transmissionAlpha;
#endif
gl_FragColor = vec4( outgoingLight, diffuseColor.a );`,vm=`vec3 packNormalToRGB( const in vec3 normal ) {
	return normalize( normal ) * 0.5 + 0.5;
}
vec3 unpackRGBToNormal( const in vec3 rgb ) {
	return 2.0 * rgb.xyz - 1.0;
}
const float PackUpscale = 256. / 255.;const float UnpackDownscale = 255. / 256.;const float ShiftRight8 = 1. / 256.;
const float Inv255 = 1. / 255.;
const vec4 PackFactors = vec4( 1.0, 256.0, 256.0 * 256.0, 256.0 * 256.0 * 256.0 );
const vec2 UnpackFactors2 = vec2( UnpackDownscale, 1.0 / PackFactors.g );
const vec3 UnpackFactors3 = vec3( UnpackDownscale / PackFactors.rg, 1.0 / PackFactors.b );
const vec4 UnpackFactors4 = vec4( UnpackDownscale / PackFactors.rgb, 1.0 / PackFactors.a );
vec4 packDepthToRGBA( const in float v ) {
	if( v <= 0.0 )
		return vec4( 0., 0., 0., 0. );
	if( v >= 1.0 )
		return vec4( 1., 1., 1., 1. );
	float vuf;
	float af = modf( v * PackFactors.a, vuf );
	float bf = modf( vuf * ShiftRight8, vuf );
	float gf = modf( vuf * ShiftRight8, vuf );
	return vec4( vuf * Inv255, gf * PackUpscale, bf * PackUpscale, af );
}
vec3 packDepthToRGB( const in float v ) {
	if( v <= 0.0 )
		return vec3( 0., 0., 0. );
	if( v >= 1.0 )
		return vec3( 1., 1., 1. );
	float vuf;
	float bf = modf( v * PackFactors.b, vuf );
	float gf = modf( vuf * ShiftRight8, vuf );
	return vec3( vuf * Inv255, gf * PackUpscale, bf );
}
vec2 packDepthToRG( const in float v ) {
	if( v <= 0.0 )
		return vec2( 0., 0. );
	if( v >= 1.0 )
		return vec2( 1., 1. );
	float vuf;
	float gf = modf( v * 256., vuf );
	return vec2( vuf * Inv255, gf );
}
float unpackRGBAToDepth( const in vec4 v ) {
	return dot( v, UnpackFactors4 );
}
float unpackRGBToDepth( const in vec3 v ) {
	return dot( v, UnpackFactors3 );
}
float unpackRGToDepth( const in vec2 v ) {
	return v.r * UnpackFactors2.r + v.g * UnpackFactors2.g;
}
vec4 pack2HalfToRGBA( const in vec2 v ) {
	vec4 r = vec4( v.x, fract( v.x * 255.0 ), v.y, fract( v.y * 255.0 ) );
	return vec4( r.x - r.y / 255.0, r.y, r.z - r.w / 255.0, r.w );
}
vec2 unpackRGBATo2Half( const in vec4 v ) {
	return vec2( v.x + ( v.y / 255.0 ), v.z + ( v.w / 255.0 ) );
}
float viewZToOrthographicDepth( const in float viewZ, const in float near, const in float far ) {
	return ( viewZ + near ) / ( near - far );
}
float orthographicDepthToViewZ( const in float depth, const in float near, const in float far ) {
	#ifdef USE_REVERSED_DEPTH_BUFFER
	
		return depth * ( far - near ) - far;
	#else
		return depth * ( near - far ) - near;
	#endif
}
float viewZToPerspectiveDepth( const in float viewZ, const in float near, const in float far ) {
	return ( ( near + viewZ ) * far ) / ( ( far - near ) * viewZ );
}
float perspectiveDepthToViewZ( const in float depth, const in float near, const in float far ) {
	
	#ifdef USE_REVERSED_DEPTH_BUFFER
		return ( near * far ) / ( ( near - far ) * depth - near );
	#else
		return ( near * far ) / ( ( far - near ) * depth - far );
	#endif
}`,_m=`#ifdef PREMULTIPLIED_ALPHA
	gl_FragColor.rgb *= gl_FragColor.a;
#endif`,ym=`vec4 mvPosition = vec4( transformed, 1.0 );
#ifdef USE_BATCHING
	mvPosition = batchingMatrix * mvPosition;
#endif
#ifdef USE_INSTANCING
	mvPosition = instanceMatrix * mvPosition;
#endif
mvPosition = modelViewMatrix * mvPosition;
gl_Position = projectionMatrix * mvPosition;`,Mm=`#ifdef DITHERING
	gl_FragColor.rgb = dithering( gl_FragColor.rgb );
#endif`,bm=`#ifdef DITHERING
	vec3 dithering( vec3 color ) {
		float grid_position = rand( gl_FragCoord.xy );
		vec3 dither_shift_RGB = vec3( 0.25 / 255.0, -0.25 / 255.0, 0.25 / 255.0 );
		dither_shift_RGB = mix( 2.0 * dither_shift_RGB, -2.0 * dither_shift_RGB, grid_position );
		return color + dither_shift_RGB;
	}
#endif`,Sm=`float roughnessFactor = roughness;
#ifdef USE_ROUGHNESSMAP
	vec4 texelRoughness = texture2D( roughnessMap, vRoughnessMapUv );
	roughnessFactor *= texelRoughness.g;
#endif`,wm=`#ifdef USE_ROUGHNESSMAP
	uniform sampler2D roughnessMap;
#endif`,Am=`#if NUM_SPOT_LIGHT_COORDS > 0
	varying vec4 vSpotLightCoord[ NUM_SPOT_LIGHT_COORDS ];
#endif
#if NUM_SPOT_LIGHT_MAPS > 0
	uniform sampler2D spotLightMap[ NUM_SPOT_LIGHT_MAPS ];
#endif
#ifdef USE_SHADOWMAP
	#if NUM_SUN_LIGHT_SHADOWS > 0
		#define SUN_LIGHT_CASCADES 2
		#if defined( SHADOWMAP_TYPE_PCF )
			uniform sampler2DShadow sunShadowMap[ NUM_SUN_LIGHT_SHADOWS ];
		#else
			uniform sampler2D sunShadowMap[ NUM_SUN_LIGHT_SHADOWS ];
		#endif
		uniform mat4 sunShadowMatrix[ NUM_SUN_LIGHT_SHADOWS * SUN_LIGHT_CASCADES ];
		uniform vec4 sunShadowCascade[ NUM_SUN_LIGHT_SHADOWS * SUN_LIGHT_CASCADES ];
		varying vec4 vSunShadowWorldPosition;
		varying vec3 vSunShadowWorldNormal;
		struct SunLightShadow {
			float shadowIntensity;
			float shadowBias;
			float shadowNormalBias;
			float shadowRadius;
			vec2 shadowMapSize;
		};
		uniform SunLightShadow sunLightShadows[ NUM_SUN_LIGHT_SHADOWS ];
	#endif
	#if NUM_DIR_LIGHT_SHADOWS > 0
		#if defined( SHADOWMAP_TYPE_PCF )
			uniform sampler2DShadow directionalShadowMap[ NUM_DIR_LIGHT_SHADOWS ];
		#else
			uniform sampler2D directionalShadowMap[ NUM_DIR_LIGHT_SHADOWS ];
		#endif
		varying vec4 vDirectionalShadowCoord[ NUM_DIR_LIGHT_SHADOWS ];
		struct DirectionalLightShadow {
			float shadowIntensity;
			float shadowBias;
			float shadowNormalBias;
			float shadowRadius;
			vec2 shadowMapSize;
		};
		uniform DirectionalLightShadow directionalLightShadows[ NUM_DIR_LIGHT_SHADOWS ];
	#endif
	#if NUM_SPOT_LIGHT_SHADOWS > 0
		#if defined( SHADOWMAP_TYPE_PCF )
			uniform sampler2DShadow spotShadowMap[ NUM_SPOT_LIGHT_SHADOWS ];
		#else
			uniform sampler2D spotShadowMap[ NUM_SPOT_LIGHT_SHADOWS ];
		#endif
		struct SpotLightShadow {
			float shadowIntensity;
			float shadowBias;
			float shadowNormalBias;
			float shadowRadius;
			vec2 shadowMapSize;
		};
		uniform SpotLightShadow spotLightShadows[ NUM_SPOT_LIGHT_SHADOWS ];
	#endif
	#if NUM_POINT_LIGHT_SHADOWS > 0
		#if defined( SHADOWMAP_TYPE_PCF )
			uniform samplerCubeShadow pointShadowMap[ NUM_POINT_LIGHT_SHADOWS ];
		#elif defined( SHADOWMAP_TYPE_BASIC )
			uniform samplerCube pointShadowMap[ NUM_POINT_LIGHT_SHADOWS ];
		#endif
		varying vec4 vPointShadowCoord[ NUM_POINT_LIGHT_SHADOWS ];
		struct PointLightShadow {
			float shadowIntensity;
			float shadowBias;
			float shadowNormalBias;
			float shadowRadius;
			vec2 shadowMapSize;
			float shadowCameraNear;
			float shadowCameraFar;
		};
		uniform PointLightShadow pointLightShadows[ NUM_POINT_LIGHT_SHADOWS ];
	#endif
	#if defined( SHADOWMAP_TYPE_PCF )
		float interleavedGradientNoise( vec2 position ) {
			return fract( 52.9829189 * fract( dot( position, vec2( 0.06711056, 0.00583715 ) ) ) );
		}
		vec2 vogelDiskSample( int sampleIndex, int samplesCount, float phi ) {
			const float goldenAngle = 2.399963229728653;
			float r = sqrt( ( float( sampleIndex ) + 0.5 ) / float( samplesCount ) );
			float theta = float( sampleIndex ) * goldenAngle + phi;
			return vec2( cos( theta ), sin( theta ) ) * r;
		}
	#endif
	#if defined( SHADOWMAP_TYPE_PCF )
		float getShadow( sampler2DShadow shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {
			float shadow = 1.0;
			shadowCoord.xyz /= shadowCoord.w;
			#ifdef USE_REVERSED_DEPTH_BUFFER
				shadowCoord.z -= shadowBias;
			#else
				shadowCoord.z += shadowBias;
			#endif
			bool inFrustum = shadowCoord.x >= 0.0 && shadowCoord.x <= 1.0 && shadowCoord.y >= 0.0 && shadowCoord.y <= 1.0;
			bool frustumTest = inFrustum && shadowCoord.z <= 1.0;
			if ( frustumTest ) {
				vec2 texelSize = vec2( 1.0 ) / shadowMapSize;
				vec2 radius = shadowRadius * texelSize;
				float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;
				shadow = (
					texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 0, 5, phi ) * radius, shadowCoord.z ) ) +
					texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 1, 5, phi ) * radius, shadowCoord.z ) ) +
					texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 2, 5, phi ) * radius, shadowCoord.z ) ) +
					texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 3, 5, phi ) * radius, shadowCoord.z ) ) +
					texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 4, 5, phi ) * radius, shadowCoord.z ) )
				) * 0.2;
			}
			return mix( 1.0, shadow, shadowIntensity );
		}
	#elif defined( SHADOWMAP_TYPE_VSM )
		float getShadow( sampler2D shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {
			float shadow = 1.0;
			shadowCoord.xyz /= shadowCoord.w;
			#ifdef USE_REVERSED_DEPTH_BUFFER
				shadowCoord.z -= shadowBias;
			#else
				shadowCoord.z += shadowBias;
			#endif
			bool inFrustum = shadowCoord.x >= 0.0 && shadowCoord.x <= 1.0 && shadowCoord.y >= 0.0 && shadowCoord.y <= 1.0;
			bool frustumTest = inFrustum && shadowCoord.z <= 1.0;
			if ( frustumTest ) {
				vec2 distribution = textureLod( shadowMap, shadowCoord.xy, 0.0 ).rg;
				float mean = distribution.x;
				float variance = distribution.y * distribution.y;
				#ifdef USE_REVERSED_DEPTH_BUFFER
					float hard_shadow = step( mean, shadowCoord.z );
				#else
					float hard_shadow = step( shadowCoord.z, mean );
				#endif
				
				if ( hard_shadow == 1.0 ) {
					shadow = 1.0;
				} else {
					variance = max( variance, 0.0000001 );
					float d = shadowCoord.z - mean;
					float p_max = variance / ( variance + d * d );
					p_max = clamp( ( p_max - 0.3 ) / 0.65, 0.0, 1.0 );
					shadow = max( hard_shadow, p_max );
				}
			}
			return mix( 1.0, shadow, shadowIntensity );
		}
	#else
		float getShadow( sampler2D shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {
			float shadow = 1.0;
			shadowCoord.xyz /= shadowCoord.w;
			#ifdef USE_REVERSED_DEPTH_BUFFER
				shadowCoord.z -= shadowBias;
			#else
				shadowCoord.z += shadowBias;
			#endif
			bool inFrustum = shadowCoord.x >= 0.0 && shadowCoord.x <= 1.0 && shadowCoord.y >= 0.0 && shadowCoord.y <= 1.0;
			bool frustumTest = inFrustum && shadowCoord.z <= 1.0;
			if ( frustumTest ) {
				float depth = textureLod( shadowMap, shadowCoord.xy, 0.0 ).r;
				#ifdef USE_REVERSED_DEPTH_BUFFER
					shadow = step( depth, shadowCoord.z );
				#else
					shadow = step( shadowCoord.z, depth );
				#endif
			}
			return mix( 1.0, shadow, shadowIntensity );
		}
	#endif
	#if NUM_SUN_LIGHT_SHADOWS > 0
		float getSunShadow(
			#if defined( SHADOWMAP_TYPE_PCF )
				sampler2DShadow shadowMap,
			#else
				sampler2D shadowMap,
			#endif
			SunLightShadow sunLightShadow,
			int shadowIndex
		) {
			vec4 shadowWorldPosition = vec4( vSunShadowWorldPosition.xyz + vSunShadowWorldNormal * sunLightShadow.shadowNormalBias, 1.0 );
			float viewDepth = vSunShadowWorldPosition.w;
			int cascadeOffset = shadowIndex * SUN_LIGHT_CASCADES;
			float shadow = 1.0;
			for ( int i = SUN_LIGHT_CASCADES - 1; i >= 0; i -- ) {
				vec4 cascade = sunShadowCascade[ cascadeOffset + i ];
				if ( viewDepth >= cascade.x && viewDepth < cascade.y ) {
					float cascadeShadow = getShadow(
						shadowMap,
						sunLightShadow.shadowMapSize,
						sunLightShadow.shadowIntensity,
						sunLightShadow.shadowBias,
						sunLightShadow.shadowRadius,
						sunShadowMatrix[ cascadeOffset + i ] * shadowWorldPosition
					);
					shadow = mix( cascadeShadow, shadow, smoothstep( cascade.z, cascade.y, viewDepth ) );
				}
			}
			return shadow;
		}
	#endif
	#if NUM_POINT_LIGHT_SHADOWS > 0
	#if defined( SHADOWMAP_TYPE_PCF )
	float getPointShadow( samplerCubeShadow shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord, float shadowCameraNear, float shadowCameraFar ) {
		float shadow = 1.0;
		vec3 lightToPosition = shadowCoord.xyz;
		vec3 bd3D = normalize( lightToPosition );
		vec3 absVec = abs( lightToPosition );
		float viewSpaceZ = max( max( absVec.x, absVec.y ), absVec.z );
		if ( viewSpaceZ - shadowCameraFar <= 0.0 && viewSpaceZ - shadowCameraNear >= 0.0 ) {
			float lightDistance = length( lightToPosition );
			float depthRange = shadowCameraFar - shadowCameraNear;
			#ifdef USE_REVERSED_DEPTH_BUFFER
				float depthA = - shadowCameraNear / depthRange - shadowBias;
				float depthB = shadowCameraNear * shadowCameraFar / ( depthRange * lightDistance );
			#else
				float depthA = shadowCameraFar / depthRange + shadowBias;
				float depthB = - shadowCameraNear * shadowCameraFar / ( depthRange * lightDistance );
			#endif
			float texelSize = shadowRadius / shadowMapSize.x;
			vec3 absDir = abs( bd3D );
			vec3 tangent = absDir.x > absDir.z ? vec3( 0.0, 1.0, 0.0 ) : vec3( 1.0, 0.0, 0.0 );
			tangent = normalize( cross( bd3D, tangent ) );
			vec3 bitangent = cross( bd3D, tangent );
			float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;
			shadow = 0.0;
			for ( int i = 0; i < 5; i ++ ) {
				vec2 offset = vogelDiskSample( i, 5, phi );
				vec3 direction = bd3D + ( tangent * offset.x + bitangent * offset.y ) * texelSize;
				vec3 absDirection = abs( direction );
				float dp = depthA + depthB / max( max( absDirection.x, absDirection.y ), absDirection.z );
				shadow += texture( shadowMap, vec4( direction, dp ) );
			}
			shadow *= 0.2;
		}
		return mix( 1.0, shadow, shadowIntensity );
	}
	#elif defined( SHADOWMAP_TYPE_BASIC )
	float getPointShadow( samplerCube shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord, float shadowCameraNear, float shadowCameraFar ) {
		float shadow = 1.0;
		vec3 lightToPosition = shadowCoord.xyz;
		vec3 absVec = abs( lightToPosition );
		float viewSpaceZ = max( max( absVec.x, absVec.y ), absVec.z );
		if ( viewSpaceZ - shadowCameraFar <= 0.0 && viewSpaceZ - shadowCameraNear >= 0.0 ) {
			float dp = ( shadowCameraFar * ( viewSpaceZ - shadowCameraNear ) ) / ( viewSpaceZ * ( shadowCameraFar - shadowCameraNear ) );
			dp += shadowBias;
			vec3 bd3D = normalize( lightToPosition );
			float depth = textureLod( shadowMap, bd3D, 0.0 ).r;
			#ifdef USE_REVERSED_DEPTH_BUFFER
				depth = 1.0 - depth;
			#endif
			shadow = step( dp, depth );
		}
		return mix( 1.0, shadow, shadowIntensity );
	}
	#endif
	#endif
#endif`,Tm=`#if NUM_SPOT_LIGHT_COORDS > 0
	uniform mat4 spotLightMatrix[ NUM_SPOT_LIGHT_COORDS ];
	varying vec4 vSpotLightCoord[ NUM_SPOT_LIGHT_COORDS ];
#endif
#ifdef USE_SHADOWMAP
	#if NUM_SUN_LIGHT_SHADOWS > 0
		varying vec4 vSunShadowWorldPosition;
		varying vec3 vSunShadowWorldNormal;
	#endif
	#if NUM_DIR_LIGHT_SHADOWS > 0
		uniform mat4 directionalShadowMatrix[ NUM_DIR_LIGHT_SHADOWS ];
		varying vec4 vDirectionalShadowCoord[ NUM_DIR_LIGHT_SHADOWS ];
		struct DirectionalLightShadow {
			float shadowIntensity;
			float shadowBias;
			float shadowNormalBias;
			float shadowRadius;
			vec2 shadowMapSize;
		};
		uniform DirectionalLightShadow directionalLightShadows[ NUM_DIR_LIGHT_SHADOWS ];
	#endif
	#if NUM_SPOT_LIGHT_SHADOWS > 0
		struct SpotLightShadow {
			float shadowIntensity;
			float shadowBias;
			float shadowNormalBias;
			float shadowRadius;
			vec2 shadowMapSize;
		};
		uniform SpotLightShadow spotLightShadows[ NUM_SPOT_LIGHT_SHADOWS ];
	#endif
	#if NUM_POINT_LIGHT_SHADOWS > 0
		uniform mat4 pointShadowMatrix[ NUM_POINT_LIGHT_SHADOWS ];
		varying vec4 vPointShadowCoord[ NUM_POINT_LIGHT_SHADOWS ];
		struct PointLightShadow {
			float shadowIntensity;
			float shadowBias;
			float shadowNormalBias;
			float shadowRadius;
			vec2 shadowMapSize;
			float shadowCameraNear;
			float shadowCameraFar;
		};
		uniform PointLightShadow pointLightShadows[ NUM_POINT_LIGHT_SHADOWS ];
	#endif
#endif`,Em=`#if ( defined( USE_SHADOWMAP ) && ( NUM_DIR_LIGHT_SHADOWS > 0 || NUM_SUN_LIGHT_SHADOWS > 0 || NUM_POINT_LIGHT_SHADOWS > 0 ) ) || ( NUM_SPOT_LIGHT_COORDS > 0 )
	#ifdef HAS_NORMAL
		vec3 shadowWorldNormal = transformNormalByInverseViewMatrix( transformedNormal, viewMatrix );
	#else
		vec3 shadowWorldNormal = vec3( 0.0 );
	#endif
	vec4 shadowWorldPosition;
#endif
#if defined( USE_SHADOWMAP )
	#if NUM_SUN_LIGHT_SHADOWS > 0
		vSunShadowWorldPosition = vec4( worldPosition.xyz, - mvPosition.z );
		vSunShadowWorldNormal = shadowWorldNormal;
	#endif
	#if NUM_DIR_LIGHT_SHADOWS > 0
		#pragma unroll_loop_start
		for ( int i = 0; i < NUM_DIR_LIGHT_SHADOWS; i ++ ) {
			shadowWorldPosition = worldPosition + vec4( shadowWorldNormal * directionalLightShadows[ i ].shadowNormalBias, 0 );
			vDirectionalShadowCoord[ i ] = directionalShadowMatrix[ i ] * shadowWorldPosition;
		}
		#pragma unroll_loop_end
	#endif
	#if NUM_POINT_LIGHT_SHADOWS > 0
		#pragma unroll_loop_start
		for ( int i = 0; i < NUM_POINT_LIGHT_SHADOWS; i ++ ) {
			shadowWorldPosition = worldPosition + vec4( shadowWorldNormal * pointLightShadows[ i ].shadowNormalBias, 0 );
			vPointShadowCoord[ i ] = pointShadowMatrix[ i ] * shadowWorldPosition;
		}
		#pragma unroll_loop_end
	#endif
#endif
#if NUM_SPOT_LIGHT_COORDS > 0
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_SPOT_LIGHT_COORDS; i ++ ) {
		shadowWorldPosition = worldPosition;
		#if ( defined( USE_SHADOWMAP ) && UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS )
			shadowWorldPosition.xyz += shadowWorldNormal * spotLightShadows[ i ].shadowNormalBias;
		#endif
		vSpotLightCoord[ i ] = spotLightMatrix[ i ] * shadowWorldPosition;
	}
	#pragma unroll_loop_end
#endif`,Rm=`float getShadowMask() {
	float shadow = 1.0;
	#ifdef USE_SHADOWMAP
	#if NUM_SUN_LIGHT_SHADOWS > 0
	SunLightShadow sunLight;
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_SUN_LIGHT_SHADOWS; i ++ ) {
		sunLight = sunLightShadows[ i ];
		shadow *= receiveShadow ? getSunShadow( sunShadowMap[ i ], sunLight, UNROLLED_LOOP_INDEX ) : 1.0;
	}
	#pragma unroll_loop_end
	#endif
	#if NUM_DIR_LIGHT_SHADOWS > 0
	DirectionalLightShadow directionalLight;
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_DIR_LIGHT_SHADOWS; i ++ ) {
		directionalLight = directionalLightShadows[ i ];
		shadow *= receiveShadow ? getShadow( directionalShadowMap[ i ], directionalLight.shadowMapSize, directionalLight.shadowIntensity, directionalLight.shadowBias, directionalLight.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;
	}
	#pragma unroll_loop_end
	#endif
	#if NUM_SPOT_LIGHT_SHADOWS > 0
	SpotLightShadow spotLight;
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_SPOT_LIGHT_SHADOWS; i ++ ) {
		spotLight = spotLightShadows[ i ];
		shadow *= receiveShadow ? getShadow( spotShadowMap[ i ], spotLight.shadowMapSize, spotLight.shadowIntensity, spotLight.shadowBias, spotLight.shadowRadius, vSpotLightCoord[ i ] ) : 1.0;
	}
	#pragma unroll_loop_end
	#endif
	#if NUM_POINT_LIGHT_SHADOWS > 0 && ( defined( SHADOWMAP_TYPE_PCF ) || defined( SHADOWMAP_TYPE_BASIC ) )
	PointLightShadow pointLight;
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_POINT_LIGHT_SHADOWS; i ++ ) {
		pointLight = pointLightShadows[ i ];
		shadow *= receiveShadow ? getPointShadow( pointShadowMap[ i ], pointLight.shadowMapSize, pointLight.shadowIntensity, pointLight.shadowBias, pointLight.shadowRadius, vPointShadowCoord[ i ], pointLight.shadowCameraNear, pointLight.shadowCameraFar ) : 1.0;
	}
	#pragma unroll_loop_end
	#endif
	#endif
	return shadow;
}`,Cm=`#ifdef USE_SKINNING
	mat4 boneMatX = getBoneMatrix( skinIndex.x );
	mat4 boneMatY = getBoneMatrix( skinIndex.y );
	mat4 boneMatZ = getBoneMatrix( skinIndex.z );
	mat4 boneMatW = getBoneMatrix( skinIndex.w );
#endif`,Pm=`#ifdef USE_SKINNING
	uniform mat4 bindMatrix;
	uniform mat4 bindMatrixInverse;
	uniform highp sampler2D boneTexture;
	mat4 getBoneMatrix( const in float i ) {
		int size = textureSize( boneTexture, 0 ).x;
		int j = int( i ) * 4;
		int x = j % size;
		int y = j / size;
		vec4 v1 = texelFetch( boneTexture, ivec2( x, y ), 0 );
		vec4 v2 = texelFetch( boneTexture, ivec2( x + 1, y ), 0 );
		vec4 v3 = texelFetch( boneTexture, ivec2( x + 2, y ), 0 );
		vec4 v4 = texelFetch( boneTexture, ivec2( x + 3, y ), 0 );
		return mat4( v1, v2, v3, v4 );
	}
#endif`,Im=`#ifdef USE_SKINNING
	vec4 skinVertex = bindMatrix * vec4( transformed, 1.0 );
	vec4 skinned = vec4( 0.0 );
	skinned += boneMatX * skinVertex * skinWeight.x;
	skinned += boneMatY * skinVertex * skinWeight.y;
	skinned += boneMatZ * skinVertex * skinWeight.z;
	skinned += boneMatW * skinVertex * skinWeight.w;
	transformed = ( bindMatrixInverse * skinned ).xyz;
#endif`,Lm=`#ifdef USE_SKINNING
	mat4 skinMatrix = mat4( 0.0 );
	skinMatrix += skinWeight.x * boneMatX;
	skinMatrix += skinWeight.y * boneMatY;
	skinMatrix += skinWeight.z * boneMatZ;
	skinMatrix += skinWeight.w * boneMatW;
	skinMatrix = bindMatrixInverse * skinMatrix * bindMatrix;
	objectNormal = vec4( skinMatrix * vec4( objectNormal, 0.0 ) ).xyz;
	#ifdef USE_TANGENT
		objectTangent = vec4( skinMatrix * vec4( objectTangent, 0.0 ) ).xyz;
	#endif
#endif`,Nm=`float specularStrength;
#ifdef USE_SPECULARMAP
	vec4 texelSpecular = texture2D( specularMap, vSpecularMapUv );
	specularStrength = texelSpecular.r;
#else
	specularStrength = 1.0;
#endif`,Dm=`#ifdef USE_SPECULARMAP
	uniform sampler2D specularMap;
#endif`,Fm=`#if defined( TONE_MAPPING )
	gl_FragColor.rgb = toneMapping( gl_FragColor.rgb );
#endif`,Um=`#ifndef saturate
#define saturate( a ) clamp( a, 0.0, 1.0 )
#endif
uniform float toneMappingExposure;
vec3 LinearToneMapping( vec3 color ) {
	return saturate( toneMappingExposure * color );
}
vec3 ReinhardToneMapping( vec3 color ) {
	color *= toneMappingExposure;
	return saturate( color / ( vec3( 1.0 ) + color ) );
}
vec3 CineonToneMapping( vec3 color ) {
	color *= toneMappingExposure;
	color = max( vec3( 0.0 ), color - 0.004 );
	return pow( ( color * ( 6.2 * color + 0.5 ) ) / ( color * ( 6.2 * color + 1.7 ) + 0.06 ), vec3( 2.2 ) );
}
vec3 RRTAndODTFit( vec3 v ) {
	vec3 a = v * ( v + 0.0245786 ) - 0.000090537;
	vec3 b = v * ( 0.983729 * v + 0.4329510 ) + 0.238081;
	return a / b;
}
vec3 ACESFilmicToneMapping( vec3 color ) {
	const mat3 ACESInputMat = mat3(
		vec3( 0.59719, 0.07600, 0.02840 ),		vec3( 0.35458, 0.90834, 0.13383 ),
		vec3( 0.04823, 0.01566, 0.83777 )
	);
	const mat3 ACESOutputMat = mat3(
		vec3(  1.60475, -0.10208, -0.00327 ),		vec3( -0.53108,  1.10813, -0.07276 ),
		vec3( -0.07367, -0.00605,  1.07602 )
	);
	color *= toneMappingExposure / 0.6;
	color = ACESInputMat * color;
	color = RRTAndODTFit( color );
	color = ACESOutputMat * color;
	return saturate( color );
}
const mat3 LINEAR_REC2020_TO_LINEAR_SRGB = mat3(
	vec3( 1.6605, - 0.1246, - 0.0182 ),
	vec3( - 0.5876, 1.1329, - 0.1006 ),
	vec3( - 0.0728, - 0.0083, 1.1187 )
);
const mat3 LINEAR_SRGB_TO_LINEAR_REC2020 = mat3(
	vec3( 0.6274, 0.0691, 0.0164 ),
	vec3( 0.3293, 0.9195, 0.0880 ),
	vec3( 0.0433, 0.0113, 0.8956 )
);
vec3 agxDefaultContrastApprox( vec3 x ) {
	vec3 x2 = x * x;
	vec3 x4 = x2 * x2;
	return + 15.5 * x4 * x2
		- 40.14 * x4 * x
		+ 31.96 * x4
		- 6.868 * x2 * x
		+ 0.4298 * x2
		+ 0.1191 * x
		- 0.00232;
}
vec3 AgXToneMapping( vec3 color ) {
	const mat3 AgXInsetMatrix = mat3(
		vec3( 0.856627153315983, 0.137318972929847, 0.11189821299995 ),
		vec3( 0.0951212405381588, 0.761241990602591, 0.0767994186031903 ),
		vec3( 0.0482516061458583, 0.101439036467562, 0.811302368396859 )
	);
	const mat3 AgXOutsetMatrix = mat3(
		vec3( 1.1271005818144368, - 0.1413297634984383, - 0.14132976349843826 ),
		vec3( - 0.11060664309660323, 1.157823702216272, - 0.11060664309660294 ),
		vec3( - 0.016493938717834573, - 0.016493938717834257, 1.2519364065950405 )
	);
	const float AgxMinEv = - 12.47393;	const float AgxMaxEv = 4.026069;
	color *= toneMappingExposure;
	color = LINEAR_SRGB_TO_LINEAR_REC2020 * color;
	color = AgXInsetMatrix * color;
	color = max( color, 1e-10 );	color = log2( color );
	color = ( color - AgxMinEv ) / ( AgxMaxEv - AgxMinEv );
	color = clamp( color, 0.0, 1.0 );
	color = agxDefaultContrastApprox( color );
	color = AgXOutsetMatrix * color;
	color = pow( max( vec3( 0.0 ), color ), vec3( 2.2 ) );
	color = LINEAR_REC2020_TO_LINEAR_SRGB * color;
	color = clamp( color, 0.0, 1.0 );
	return color;
}
vec3 NeutralToneMapping( vec3 color ) {
	const float StartCompression = 0.8 - 0.04;
	const float Desaturation = 0.15;
	color *= toneMappingExposure;
	float x = min( color.r, min( color.g, color.b ) );
	float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
	color -= offset;
	float peak = max( color.r, max( color.g, color.b ) );
	if ( peak < StartCompression ) return color;
	float d = 1. - StartCompression;
	float newPeak = 1. - d * d / ( peak + d - StartCompression );
	color *= newPeak / peak;
	float g = 1. - 1. / ( Desaturation * ( peak - newPeak ) + 1. );
	return mix( color, vec3( newPeak ), g );
}
vec3 CustomToneMapping( vec3 color ) { return color; }`,Om=`#ifdef USE_TRANSMISSION
	material.transmission = transmission;
	material.transmissionAlpha = 1.0;
	material.thickness = thickness;
	material.attenuationDistance = attenuationDistance;
	material.attenuationColor = attenuationColor;
	#ifdef USE_TRANSMISSIONMAP
		material.transmission *= texture2D( transmissionMap, vTransmissionMapUv ).r;
	#endif
	#ifdef USE_THICKNESSMAP
		material.thickness *= texture2D( thicknessMap, vThicknessMapUv ).g;
	#endif
	vec3 pos = vWorldPosition;
	vec3 v = normalize( cameraPosition - pos );
	vec3 n = transformNormalByInverseViewMatrix( normal, viewMatrix );
	vec4 transmitted = getIBLVolumeRefraction(
		n, v, material.roughness, material.diffuseContribution, material.specularColorBlended, material.specularF90,
		pos, modelMatrix, viewMatrix, projectionMatrix, material.dispersion, material.ior, material.thickness,
		material.attenuationColor, material.attenuationDistance );
	material.transmissionAlpha = mix( material.transmissionAlpha, transmitted.a, material.transmission );
	totalDiffuse = mix( totalDiffuse, transmitted.rgb, material.transmission );
#endif`,Bm=`#ifdef USE_TRANSMISSION
	uniform float transmission;
	uniform float thickness;
	uniform float attenuationDistance;
	uniform vec3 attenuationColor;
	#ifdef USE_TRANSMISSIONMAP
		uniform sampler2D transmissionMap;
	#endif
	#ifdef USE_THICKNESSMAP
		uniform sampler2D thicknessMap;
	#endif
	uniform vec2 transmissionSamplerSize;
	uniform sampler2D transmissionSamplerMap;
	uniform mat4 modelMatrix;
	uniform mat4 projectionMatrix;
	varying vec3 vWorldPosition;
	float w0( float a ) {
		return ( 1.0 / 6.0 ) * ( a * ( a * ( - a + 3.0 ) - 3.0 ) + 1.0 );
	}
	float w1( float a ) {
		return ( 1.0 / 6.0 ) * ( a *  a * ( 3.0 * a - 6.0 ) + 4.0 );
	}
	float w2( float a ){
		return ( 1.0 / 6.0 ) * ( a * ( a * ( - 3.0 * a + 3.0 ) + 3.0 ) + 1.0 );
	}
	float w3( float a ) {
		return ( 1.0 / 6.0 ) * ( a * a * a );
	}
	float g0( float a ) {
		return w0( a ) + w1( a );
	}
	float g1( float a ) {
		return w2( a ) + w3( a );
	}
	float h0( float a ) {
		return - 1.0 + w1( a ) / ( w0( a ) + w1( a ) );
	}
	float h1( float a ) {
		return 1.0 + w3( a ) / ( w2( a ) + w3( a ) );
	}
	vec4 bicubic( sampler2D tex, vec2 uv, vec4 texelSize, float lod ) {
		uv = uv * texelSize.zw + 0.5;
		vec2 iuv = floor( uv );
		vec2 fuv = fract( uv );
		float g0x = g0( fuv.x );
		float g1x = g1( fuv.x );
		float h0x = h0( fuv.x );
		float h1x = h1( fuv.x );
		float h0y = h0( fuv.y );
		float h1y = h1( fuv.y );
		vec2 p0 = ( vec2( iuv.x + h0x, iuv.y + h0y ) - 0.5 ) * texelSize.xy;
		vec2 p1 = ( vec2( iuv.x + h1x, iuv.y + h0y ) - 0.5 ) * texelSize.xy;
		vec2 p2 = ( vec2( iuv.x + h0x, iuv.y + h1y ) - 0.5 ) * texelSize.xy;
		vec2 p3 = ( vec2( iuv.x + h1x, iuv.y + h1y ) - 0.5 ) * texelSize.xy;
		return g0( fuv.y ) * ( g0x * textureLod( tex, p0, lod ) + g1x * textureLod( tex, p1, lod ) ) +
			g1( fuv.y ) * ( g0x * textureLod( tex, p2, lod ) + g1x * textureLod( tex, p3, lod ) );
	}
	vec4 textureBicubic( sampler2D sampler, vec2 uv, float lod ) {
		vec2 fLodSize = vec2( textureSize( sampler, int( lod ) ) );
		vec2 cLodSize = vec2( textureSize( sampler, int( lod + 1.0 ) ) );
		vec2 fLodSizeInv = 1.0 / fLodSize;
		vec2 cLodSizeInv = 1.0 / cLodSize;
		vec4 fSample = bicubic( sampler, uv, vec4( fLodSizeInv, fLodSize ), floor( lod ) );
		vec4 cSample = bicubic( sampler, uv, vec4( cLodSizeInv, cLodSize ), ceil( lod ) );
		return mix( fSample, cSample, fract( lod ) );
	}
	vec3 getVolumeTransmissionRay( const in vec3 n, const in vec3 v, const in float thickness, const in float ior, const in mat4 modelMatrix ) {
		vec3 refractionVector = refract( - v, normalize( n ), 1.0 / ior );
		vec3 modelScale;
		modelScale.x = length( vec3( modelMatrix[ 0 ].xyz ) );
		modelScale.y = length( vec3( modelMatrix[ 1 ].xyz ) );
		modelScale.z = length( vec3( modelMatrix[ 2 ].xyz ) );
		return normalize( refractionVector ) * thickness * modelScale;
	}
	float applyIorToRoughness( const in float roughness, const in float ior ) {
		return roughness * clamp( ior * 2.0 - 2.0, 0.0, 1.0 );
	}
	vec4 getTransmissionSample( const in vec2 fragCoord, const in float roughness, const in float ior ) {
		float lod = log2( transmissionSamplerSize.x ) * applyIorToRoughness( roughness, ior );
		return textureBicubic( transmissionSamplerMap, fragCoord.xy, lod );
	}
	vec3 volumeAttenuation( const in float transmissionDistance, const in vec3 attenuationColor, const in float attenuationDistance ) {
		if ( isinf( attenuationDistance ) ) {
			return vec3( 1.0 );
		} else {
			vec3 attenuationCoefficient = -log( attenuationColor ) / attenuationDistance;
			vec3 transmittance = exp( - attenuationCoefficient * transmissionDistance );			return transmittance;
		}
	}
	vec4 getIBLVolumeRefraction( const in vec3 n, const in vec3 v, const in float roughness, const in vec3 diffuseColor,
		const in vec3 specularColor, const in float specularF90, const in vec3 position, const in mat4 modelMatrix,
		const in mat4 viewMatrix, const in mat4 projMatrix, const in float dispersion, const in float ior, const in float thickness,
		const in vec3 attenuationColor, const in float attenuationDistance ) {
		vec4 transmittedLight;
		vec3 transmittance;
		#ifdef USE_DISPERSION
			float halfSpread = ( ior - 1.0 ) * 0.025 * dispersion;
			vec3 iors = vec3( ior - halfSpread, ior, ior + halfSpread );
			for ( int i = 0; i < 3; i ++ ) {
				vec3 transmissionRay = getVolumeTransmissionRay( n, v, thickness, iors[ i ], modelMatrix );
				vec3 refractedRayExit = position + transmissionRay;
				vec4 ndcPos = projMatrix * viewMatrix * vec4( refractedRayExit, 1.0 );
				vec2 refractionCoords = ndcPos.xy / ndcPos.w;
				refractionCoords += 1.0;
				refractionCoords /= 2.0;
				vec4 transmissionSample = getTransmissionSample( refractionCoords, roughness, iors[ i ] );
				transmittedLight[ i ] = transmissionSample[ i ];
				transmittedLight.a += transmissionSample.a;
				transmittance[ i ] = diffuseColor[ i ] * volumeAttenuation( length( transmissionRay ), attenuationColor, attenuationDistance )[ i ];
			}
			transmittedLight.a /= 3.0;
		#else
			vec3 transmissionRay = getVolumeTransmissionRay( n, v, thickness, ior, modelMatrix );
			vec3 refractedRayExit = position + transmissionRay;
			vec4 ndcPos = projMatrix * viewMatrix * vec4( refractedRayExit, 1.0 );
			vec2 refractionCoords = ndcPos.xy / ndcPos.w;
			refractionCoords += 1.0;
			refractionCoords /= 2.0;
			transmittedLight = getTransmissionSample( refractionCoords, roughness, ior );
			transmittance = diffuseColor * volumeAttenuation( length( transmissionRay ), attenuationColor, attenuationDistance );
		#endif
		vec3 attenuatedColor = transmittance * transmittedLight.rgb;
		vec3 F = EnvironmentBRDF( n, v, specularColor, specularF90, roughness );
		float transmittanceFactor = ( transmittance.r + transmittance.g + transmittance.b ) / 3.0;
		return vec4( ( 1.0 - F ) * attenuatedColor, 1.0 - ( 1.0 - transmittedLight.a ) * transmittanceFactor );
	}
#endif`,zm=`#if defined( USE_UV ) || defined( USE_ANISOTROPY )
	varying vec2 vUv;
#endif
#ifdef USE_MAP
	varying vec2 vMapUv;
#endif
#ifdef USE_ALPHAMAP
	varying vec2 vAlphaMapUv;
#endif
#ifdef USE_LIGHTMAP
	varying vec2 vLightMapUv;
#endif
#ifdef USE_AOMAP
	varying vec2 vAoMapUv;
#endif
#ifdef USE_BUMPMAP
	varying vec2 vBumpMapUv;
#endif
#ifdef USE_NORMALMAP
	varying vec2 vNormalMapUv;
#endif
#ifdef USE_EMISSIVEMAP
	varying vec2 vEmissiveMapUv;
#endif
#ifdef USE_METALNESSMAP
	varying vec2 vMetalnessMapUv;
#endif
#ifdef USE_ROUGHNESSMAP
	varying vec2 vRoughnessMapUv;
#endif
#ifdef USE_DIFFUSE_ROUGHNESSMAP
	varying vec2 vDiffuseRoughnessMapUv;
#endif
#ifdef USE_ANISOTROPYMAP
	varying vec2 vAnisotropyMapUv;
#endif
#ifdef USE_CLEARCOATMAP
	varying vec2 vClearcoatMapUv;
#endif
#ifdef USE_CLEARCOAT_NORMALMAP
	varying vec2 vClearcoatNormalMapUv;
#endif
#ifdef USE_CLEARCOAT_ROUGHNESSMAP
	varying vec2 vClearcoatRoughnessMapUv;
#endif
#ifdef USE_IRIDESCENCEMAP
	varying vec2 vIridescenceMapUv;
#endif
#ifdef USE_IRIDESCENCE_THICKNESSMAP
	varying vec2 vIridescenceThicknessMapUv;
#endif
#ifdef USE_SHEEN_COLORMAP
	varying vec2 vSheenColorMapUv;
#endif
#ifdef USE_SHEEN_ROUGHNESSMAP
	varying vec2 vSheenRoughnessMapUv;
#endif
#ifdef USE_SPECULARMAP
	varying vec2 vSpecularMapUv;
#endif
#ifdef USE_SPECULAR_COLORMAP
	varying vec2 vSpecularColorMapUv;
#endif
#ifdef USE_SPECULAR_INTENSITYMAP
	varying vec2 vSpecularIntensityMapUv;
#endif
#ifdef USE_TRANSMISSIONMAP
	uniform mat3 transmissionMapTransform;
	varying vec2 vTransmissionMapUv;
#endif
#ifdef USE_THICKNESSMAP
	uniform mat3 thicknessMapTransform;
	varying vec2 vThicknessMapUv;
#endif`,Gm=`#if defined( USE_UV ) || defined( USE_ANISOTROPY )
	varying vec2 vUv;
#endif
#ifdef USE_MAP
	uniform mat3 mapTransform;
	varying vec2 vMapUv;
#endif
#ifdef USE_ALPHAMAP
	uniform mat3 alphaMapTransform;
	varying vec2 vAlphaMapUv;
#endif
#ifdef USE_LIGHTMAP
	uniform mat3 lightMapTransform;
	varying vec2 vLightMapUv;
#endif
#ifdef USE_AOMAP
	uniform mat3 aoMapTransform;
	varying vec2 vAoMapUv;
#endif
#ifdef USE_BUMPMAP
	uniform mat3 bumpMapTransform;
	varying vec2 vBumpMapUv;
#endif
#ifdef USE_NORMALMAP
	uniform mat3 normalMapTransform;
	varying vec2 vNormalMapUv;
#endif
#ifdef USE_DISPLACEMENTMAP
	uniform mat3 displacementMapTransform;
	varying vec2 vDisplacementMapUv;
#endif
#ifdef USE_EMISSIVEMAP
	uniform mat3 emissiveMapTransform;
	varying vec2 vEmissiveMapUv;
#endif
#ifdef USE_METALNESSMAP
	uniform mat3 metalnessMapTransform;
	varying vec2 vMetalnessMapUv;
#endif
#ifdef USE_ROUGHNESSMAP
	uniform mat3 roughnessMapTransform;
	varying vec2 vRoughnessMapUv;
#endif
#ifdef USE_DIFFUSE_ROUGHNESSMAP
	uniform mat3 diffuseRoughnessMapTransform;
	varying vec2 vDiffuseRoughnessMapUv;
#endif
#ifdef USE_ANISOTROPYMAP
	uniform mat3 anisotropyMapTransform;
	varying vec2 vAnisotropyMapUv;
#endif
#ifdef USE_CLEARCOATMAP
	uniform mat3 clearcoatMapTransform;
	varying vec2 vClearcoatMapUv;
#endif
#ifdef USE_CLEARCOAT_NORMALMAP
	uniform mat3 clearcoatNormalMapTransform;
	varying vec2 vClearcoatNormalMapUv;
#endif
#ifdef USE_CLEARCOAT_ROUGHNESSMAP
	uniform mat3 clearcoatRoughnessMapTransform;
	varying vec2 vClearcoatRoughnessMapUv;
#endif
#ifdef USE_SHEEN_COLORMAP
	uniform mat3 sheenColorMapTransform;
	varying vec2 vSheenColorMapUv;
#endif
#ifdef USE_SHEEN_ROUGHNESSMAP
	uniform mat3 sheenRoughnessMapTransform;
	varying vec2 vSheenRoughnessMapUv;
#endif
#ifdef USE_IRIDESCENCEMAP
	uniform mat3 iridescenceMapTransform;
	varying vec2 vIridescenceMapUv;
#endif
#ifdef USE_IRIDESCENCE_THICKNESSMAP
	uniform mat3 iridescenceThicknessMapTransform;
	varying vec2 vIridescenceThicknessMapUv;
#endif
#ifdef USE_SPECULARMAP
	uniform mat3 specularMapTransform;
	varying vec2 vSpecularMapUv;
#endif
#ifdef USE_SPECULAR_COLORMAP
	uniform mat3 specularColorMapTransform;
	varying vec2 vSpecularColorMapUv;
#endif
#ifdef USE_SPECULAR_INTENSITYMAP
	uniform mat3 specularIntensityMapTransform;
	varying vec2 vSpecularIntensityMapUv;
#endif
#ifdef USE_TRANSMISSIONMAP
	uniform mat3 transmissionMapTransform;
	varying vec2 vTransmissionMapUv;
#endif
#ifdef USE_THICKNESSMAP
	uniform mat3 thicknessMapTransform;
	varying vec2 vThicknessMapUv;
#endif`,Vm=`#if defined( USE_UV ) || defined( USE_ANISOTROPY )
	vUv = vec3( uv, 1 ).xy;
#endif
#ifdef USE_MAP
	vMapUv = ( mapTransform * vec3( MAP_UV, 1 ) ).xy;
#endif
#ifdef USE_ALPHAMAP
	vAlphaMapUv = ( alphaMapTransform * vec3( ALPHAMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_LIGHTMAP
	vLightMapUv = ( lightMapTransform * vec3( LIGHTMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_AOMAP
	vAoMapUv = ( aoMapTransform * vec3( AOMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_BUMPMAP
	vBumpMapUv = ( bumpMapTransform * vec3( BUMPMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_NORMALMAP
	vNormalMapUv = ( normalMapTransform * vec3( NORMALMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_DISPLACEMENTMAP
	vDisplacementMapUv = ( displacementMapTransform * vec3( DISPLACEMENTMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_EMISSIVEMAP
	vEmissiveMapUv = ( emissiveMapTransform * vec3( EMISSIVEMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_METALNESSMAP
	vMetalnessMapUv = ( metalnessMapTransform * vec3( METALNESSMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_ROUGHNESSMAP
	vRoughnessMapUv = ( roughnessMapTransform * vec3( ROUGHNESSMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_DIFFUSE_ROUGHNESSMAP
	vDiffuseRoughnessMapUv = ( diffuseRoughnessMapTransform * vec3( DIFFUSE_ROUGHNESSMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_ANISOTROPYMAP
	vAnisotropyMapUv = ( anisotropyMapTransform * vec3( ANISOTROPYMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_CLEARCOATMAP
	vClearcoatMapUv = ( clearcoatMapTransform * vec3( CLEARCOATMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_CLEARCOAT_NORMALMAP
	vClearcoatNormalMapUv = ( clearcoatNormalMapTransform * vec3( CLEARCOAT_NORMALMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_CLEARCOAT_ROUGHNESSMAP
	vClearcoatRoughnessMapUv = ( clearcoatRoughnessMapTransform * vec3( CLEARCOAT_ROUGHNESSMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_IRIDESCENCEMAP
	vIridescenceMapUv = ( iridescenceMapTransform * vec3( IRIDESCENCEMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_IRIDESCENCE_THICKNESSMAP
	vIridescenceThicknessMapUv = ( iridescenceThicknessMapTransform * vec3( IRIDESCENCE_THICKNESSMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_SHEEN_COLORMAP
	vSheenColorMapUv = ( sheenColorMapTransform * vec3( SHEEN_COLORMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_SHEEN_ROUGHNESSMAP
	vSheenRoughnessMapUv = ( sheenRoughnessMapTransform * vec3( SHEEN_ROUGHNESSMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_SPECULARMAP
	vSpecularMapUv = ( specularMapTransform * vec3( SPECULARMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_SPECULAR_COLORMAP
	vSpecularColorMapUv = ( specularColorMapTransform * vec3( SPECULAR_COLORMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_SPECULAR_INTENSITYMAP
	vSpecularIntensityMapUv = ( specularIntensityMapTransform * vec3( SPECULAR_INTENSITYMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_TRANSMISSIONMAP
	vTransmissionMapUv = ( transmissionMapTransform * vec3( TRANSMISSIONMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_THICKNESSMAP
	vThicknessMapUv = ( thicknessMapTransform * vec3( THICKNESSMAP_UV, 1 ) ).xy;
#endif`,km=`#if defined( USE_ENVMAP ) || defined( DISTANCE ) || defined ( USE_SHADOWMAP ) || defined ( USE_TRANSMISSION ) || NUM_SPOT_LIGHT_COORDS > 0
	vec4 worldPosition = vec4( transformed, 1.0 );
	#ifdef USE_BATCHING
		worldPosition = batchingMatrix * worldPosition;
	#endif
	#ifdef USE_INSTANCING
		worldPosition = instanceMatrix * worldPosition;
	#endif
	worldPosition = modelMatrix * worldPosition;
#endif`,Hm=`varying vec2 vUv;
uniform mat3 uvTransform;
void main() {
	vUv = ( uvTransform * vec3( uv, 1 ) ).xy;
	gl_Position = vec4( position.xy, 1.0, 1.0 );
}`,Wm=`uniform sampler2D t2D;
uniform float backgroundIntensity;
varying vec2 vUv;
void main() {
	vec4 texColor = texture2D( t2D, vUv );
	#ifdef DECODE_VIDEO_TEXTURE
		texColor = vec4( mix( pow( texColor.rgb * 0.9478672986 + vec3( 0.0521327014 ), vec3( 2.4 ) ), texColor.rgb * 0.0773993808, vec3( lessThanEqual( texColor.rgb, vec3( 0.04045 ) ) ) ), texColor.w );
	#endif
	texColor.rgb *= backgroundIntensity;
	gl_FragColor = texColor;
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`,Xm=`varying vec3 vWorldDirection;
#include <common>
void main() {
	vWorldDirection = transformDirection( position, modelMatrix );
	#include <begin_vertex>
	#include <project_vertex>
	gl_Position.z = gl_Position.w;
}`,qm=`uniform float backgroundBlurriness;
uniform float backgroundIntensity;
uniform mat3 backgroundRotation;
varying vec3 vWorldDirection;
#include <envmap_common_pars_fragment>
#ifndef ENVMAP_TYPE_PMREM
vec3 cubeDirection( int axis, float side, vec2 uv ) {
	vec3 d = vec3( 2.0 * uv - 1.0, side );
	return axis == 0 ? d.zxy : axis == 1 ? d.yzx : d;
}
vec4 sampleBlurred( vec3 direction ) {
	vec3 a = abs( direction );
	int axis = a.x > a.z && a.x > a.y ? 0 : a.z > a.y ? 2 : 1;
	vec3 d = direction / max( max( a.x, a.y ), a.z );
	float side = d[ axis ];
	vec2 uv = 0.5 * ( axis == 0 ? d.yz : axis == 1 ? d.zx : d.xy ) + 0.5;
	float size = float( textureSize( envMap, 0 ).x );
	vec2 p = uv * size - 0.5;
	vec2 i = floor( p );
	vec2 f = p - i;
	vec2 s1 = ( 1.0 + f * ( 3.0 + f * ( 3.0 - 2.0 * f ) ) ) / 6.0;
	vec2 s0 = 1.0 - s1;
	vec2 q = 1.0 - f;
	vec2 t0 = ( i + 0.5 - q * q * q / ( 6.0 * s0 ) ) / size;
	vec2 t1 = ( i + 1.5 + f * f * f / ( 6.0 * s1 ) ) / size;
	return mix(
		mix( textureCube( envMap, cubeDirection( axis, side, t0 ) ), textureCube( envMap, cubeDirection( axis, side, vec2( t1.x, t0.y ) ) ), s1.x ),
		mix( textureCube( envMap, cubeDirection( axis, side, vec2( t0.x, t1.y ) ) ), textureCube( envMap, cubeDirection( axis, side, t1 ) ), s1.x ),
		s1.y
	);
}
#endif
void main() {
	#ifdef ENVMAP_TYPE_PMREM
		vec4 texColor = textureLod( envMap, backgroundRotation * vWorldDirection, roughnessToMip( backgroundBlurriness ) );
	#else
		vec3 direction = backgroundRotation * vWorldDirection;
		vec4 texColor;
		if ( backgroundBlurriness > 0.0 ) {
			texColor = sampleBlurred( direction );
		} else {
			texColor = textureCube( envMap, direction );
		}
	#endif
	texColor.rgb *= backgroundIntensity;
	gl_FragColor = texColor;
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`,$m=`varying vec3 vWorldDirection;
#include <common>
void main() {
	vWorldDirection = transformDirection( position, modelMatrix );
	#include <begin_vertex>
	#include <project_vertex>
	gl_Position.z = gl_Position.w;
}`,Ym=`uniform samplerCube tCube;
uniform float tFlip;
uniform float opacity;
varying vec3 vWorldDirection;
void main() {
	vec4 texColor = textureCube( tCube, vec3( tFlip * vWorldDirection.x, vWorldDirection.yz ) );
	gl_FragColor = texColor;
	gl_FragColor.a *= opacity;
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`,Zm=`#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
varying vec2 vHighPrecisionZW;
void main() {
	#include <uv_vertex>
	#include <batching_vertex>
	#include <skinbase_vertex>
	#include <morphinstance_vertex>
	#ifdef USE_DISPLACEMENTMAP
		#include <beginnormal_vertex>
		#include <morphnormal_vertex>
		#include <skinnormal_vertex>
	#endif
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	vHighPrecisionZW = gl_Position.zw;
}`,Jm=`#if DEPTH_PACKING == 3200
	uniform float opacity;
#endif
#include <common>
#include <packing>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
varying vec2 vHighPrecisionZW;
void main() {
	vec4 diffuseColor = vec4( 1.0 );
	#include <clipping_planes_fragment>
	#if DEPTH_PACKING == 3200
		diffuseColor.a = opacity;
	#endif
	#include <map_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <logdepthbuf_fragment>
	#ifdef USE_REVERSED_DEPTH_BUFFER
		float fragCoordZ = vHighPrecisionZW[ 0 ] / vHighPrecisionZW[ 1 ];
	#else
		float fragCoordZ = 0.5 * vHighPrecisionZW[ 0 ] / vHighPrecisionZW[ 1 ] + 0.5;
	#endif
	#if DEPTH_PACKING == 3200
		gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );
	#elif DEPTH_PACKING == 3201
		gl_FragColor = packDepthToRGBA( fragCoordZ );
	#elif DEPTH_PACKING == 3202
		gl_FragColor = vec4( packDepthToRGB( fragCoordZ ), 1.0 );
	#elif DEPTH_PACKING == 3203
		gl_FragColor = vec4( packDepthToRG( fragCoordZ ), 0.0, 1.0 );
	#endif
}`,Km=`#define DISTANCE
varying vec3 vWorldPosition;
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <batching_vertex>
	#include <skinbase_vertex>
	#include <morphinstance_vertex>
	#ifdef USE_DISPLACEMENTMAP
		#include <beginnormal_vertex>
		#include <morphnormal_vertex>
		#include <skinnormal_vertex>
	#endif
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <worldpos_vertex>
	#include <clipping_planes_vertex>
	vWorldPosition = worldPosition.xyz;
}`,jm=`#define DISTANCE
uniform vec3 referencePosition;
uniform float nearDistance;
uniform float farDistance;
varying vec3 vWorldPosition;
#include <common>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( 1.0 );
	#include <clipping_planes_fragment>
	#include <map_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	float dist = length( vWorldPosition - referencePosition );
	dist = ( dist - nearDistance ) / ( farDistance - nearDistance );
	dist = saturate( dist );
	gl_FragColor = vec4( dist, 0.0, 0.0, 1.0 );
}`,Qm=`varying vec3 vWorldDirection;
#include <common>
void main() {
	vWorldDirection = transformDirection( position, modelMatrix );
	#include <begin_vertex>
	#include <project_vertex>
}`,eg=`uniform sampler2D tEquirect;
varying vec3 vWorldDirection;
#include <common>
void main() {
	vec3 direction = normalize( vWorldDirection );
	vec2 sampleUV = equirectUv( direction );
	gl_FragColor = texture2D( tEquirect, sampleUV );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`,tg=`uniform float scale;
attribute float lineDistance;
varying float vLineDistance;
#include <common>
#include <uv_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <morphtarget_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	vLineDistance = scale * lineDistance;
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	#include <fog_vertex>
}`,ng=`uniform vec3 diffuse;
uniform float opacity;
uniform float dashSize;
uniform float totalSize;
varying float vLineDistance;
#include <common>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <fog_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	if ( mod( vLineDistance, totalSize ) > dashSize ) {
		discard;
	}
	vec3 outgoingLight = vec3( 0.0 );
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	outgoingLight = diffuseColor.rgb;
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
}`,ig=`#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <envmap_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <batching_vertex>
	#if defined ( USE_ENVMAP ) || defined ( USE_SKINNING )
		#include <beginnormal_vertex>
		#include <morphnormal_vertex>
		#include <skinbase_vertex>
		#include <skinnormal_vertex>
		#include <defaultnormal_vertex>
	#endif
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	#include <worldpos_vertex>
	#include <envmap_vertex>
	#include <fog_vertex>
}`,sg=`uniform vec3 diffuse;
uniform float opacity;
#ifndef FLAT_SHADED
	varying vec3 vNormal;
#endif
#include <common>
#include <dithering_pars_fragment>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <aomap_pars_fragment>
#include <lightmap_pars_fragment>
#include <envmap_common_pars_fragment>
#include <envmap_pars_fragment>
#include <fog_pars_fragment>
#include <specularmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <specularmap_fragment>
	ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
	#ifdef USE_LIGHTMAP
		vec4 lightMapTexel = texture2D( lightMap, vLightMapUv );
		reflectedLight.indirectDiffuse += lightMapTexel.rgb * lightMapIntensity * RECIPROCAL_PI;
	#else
		reflectedLight.indirectDiffuse += vec3( 1.0 );
	#endif
	#include <aomap_fragment>
	reflectedLight.indirectDiffuse *= diffuseColor.rgb;
	vec3 outgoingLight = reflectedLight.indirectDiffuse;
	#include <envmap_fragment>
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
	#include <dithering_fragment>
}`,rg=`#define LAMBERT
varying vec3 vViewPosition;
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <envmap_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <normal_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <shadowmap_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <normal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	vViewPosition = - mvPosition.xyz;
	#include <worldpos_vertex>
	#include <envmap_vertex>
	#include <shadowmap_vertex>
	#include <fog_vertex>
}`,og=`#define LAMBERT
uniform vec3 diffuse;
uniform vec3 emissive;
uniform float opacity;
#include <common>
#include <dithering_pars_fragment>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <aomap_pars_fragment>
#include <lightmap_pars_fragment>
#include <emissivemap_pars_fragment>
#include <envmap_common_pars_fragment>
#include <envmap_pars_fragment>
#include <envmap_physical_pars_fragment>
#include <fog_pars_fragment>
#include <bsdfs>
#include <lights_pars_begin>
#include <normal_pars_fragment>
#include <lights_lambert_pars_fragment>
#include <shadowmap_pars_fragment>
#include <bumpmap_pars_fragment>
#include <normalmap_pars_fragment>
#include <specularmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
	vec3 totalEmissiveRadiance = emissive;
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <specularmap_fragment>
	#include <normal_fragment_begin>
	#include <normal_fragment_maps>
	#include <emissivemap_fragment>
	#include <lights_lambert_fragment>
	#include <lights_fragment_begin>
	#include <lights_fragment_maps>
	#include <lights_fragment_end>
	#include <aomap_fragment>
	vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;
	#include <envmap_fragment>
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
	#include <dithering_fragment>
}`,ag=`#define MATCAP
varying vec3 vViewPosition;
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <color_pars_vertex>
#include <displacementmap_pars_vertex>
#include <fog_pars_vertex>
#include <normal_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <normal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	#include <fog_vertex>
	vViewPosition = - mvPosition.xyz;
}`,lg=`#define MATCAP
uniform vec3 diffuse;
uniform float opacity;
uniform sampler2D matcap;
varying vec3 vViewPosition;
#include <common>
#include <dithering_pars_fragment>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <fog_pars_fragment>
#include <normal_pars_fragment>
#include <bumpmap_pars_fragment>
#include <normalmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <normal_fragment_begin>
	#include <normal_fragment_maps>
	vec3 viewDir = normalize( vViewPosition );
	vec3 x = normalize( vec3( viewDir.z, 0.0, - viewDir.x ) );
	vec3 y = cross( viewDir, x );
	vec2 uv = vec2( dot( x, normal ), dot( y, normal ) ) * 0.495 + 0.5;
	#ifdef USE_MATCAP
		vec4 matcapColor = texture2D( matcap, uv );
	#else
		vec4 matcapColor = vec4( vec3( mix( 0.2, 0.8, uv.y ) ), 1.0 );
	#endif
	vec3 outgoingLight = diffuseColor.rgb * matcapColor.rgb;
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
	#include <dithering_fragment>
}`,cg=`#define NORMAL
#if defined( FLAT_SHADED ) || defined( USE_BUMPMAP ) || defined( USE_NORMALMAP_TANGENTSPACE )
	varying vec3 vViewPosition;
#endif
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <normal_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphinstance_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <normal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
#if defined( FLAT_SHADED ) || defined( USE_BUMPMAP ) || defined( USE_NORMALMAP_TANGENTSPACE )
	vViewPosition = - mvPosition.xyz;
#endif
}`,hg=`#define NORMAL
uniform float opacity;
#if defined( FLAT_SHADED ) || defined( USE_BUMPMAP ) || defined( USE_NORMALMAP_TANGENTSPACE )
	varying vec3 vViewPosition;
#endif
#include <uv_pars_fragment>
#include <normal_pars_fragment>
#include <bumpmap_pars_fragment>
#include <normalmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( 0.0, 0.0, 0.0, opacity );
	#include <clipping_planes_fragment>
	#include <logdepthbuf_fragment>
	#include <normal_fragment_begin>
	#include <normal_fragment_maps>
	gl_FragColor = vec4( normalize( normal ) * 0.5 + 0.5, diffuseColor.a );
	#ifdef OPAQUE
		gl_FragColor.a = 1.0;
	#endif
}`,ug=`#define PHONG
varying vec3 vViewPosition;
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <envmap_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <normal_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <shadowmap_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphcolor_vertex>
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphinstance_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <normal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	vViewPosition = - mvPosition.xyz;
	#include <worldpos_vertex>
	#include <envmap_vertex>
	#include <shadowmap_vertex>
	#include <fog_vertex>
}`,dg=`#define PHONG
uniform vec3 diffuse;
uniform vec3 emissive;
uniform vec3 specular;
uniform float shininess;
uniform float opacity;
#include <common>
#include <dithering_pars_fragment>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <aomap_pars_fragment>
#include <lightmap_pars_fragment>
#include <emissivemap_pars_fragment>
#include <envmap_common_pars_fragment>
#include <envmap_pars_fragment>
#include <envmap_physical_pars_fragment>
#include <fog_pars_fragment>
#include <bsdfs>
#include <lights_pars_begin>
#include <normal_pars_fragment>
#include <lights_phong_pars_fragment>
#include <shadowmap_pars_fragment>
#include <bumpmap_pars_fragment>
#include <normalmap_pars_fragment>
#include <specularmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
	vec3 totalEmissiveRadiance = emissive;
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <specularmap_fragment>
	#include <normal_fragment_begin>
	#include <normal_fragment_maps>
	#include <emissivemap_fragment>
	#include <lights_phong_fragment>
	#include <lights_fragment_begin>
	#include <lights_fragment_maps>
	#include <lights_fragment_end>
	#include <aomap_fragment>
	vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + reflectedLight.directSpecular + reflectedLight.indirectSpecular + totalEmissiveRadiance;
	#include <envmap_fragment>
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
	#include <dithering_fragment>
}`,fg=`#define STANDARD
varying vec3 vViewPosition;
#ifdef USE_TRANSMISSION
	varying vec3 vWorldPosition;
#endif
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <normal_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <shadowmap_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <normal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	vViewPosition = - mvPosition.xyz;
	#include <worldpos_vertex>
	#include <shadowmap_vertex>
	#include <fog_vertex>
#ifdef USE_TRANSMISSION
	vWorldPosition = worldPosition.xyz;
#endif
}`,pg=`#define STANDARD
#ifdef PHYSICAL
	#define IOR
	#define USE_SPECULAR
#endif
uniform vec3 diffuse;
uniform vec3 emissive;
uniform float roughness;
uniform float metalness;
uniform float opacity;
#ifdef IOR
	uniform float ior;
#endif
#ifdef USE_SPECULAR
	uniform float specularIntensity;
	uniform vec3 specularColor;
	#ifdef USE_SPECULAR_COLORMAP
		uniform sampler2D specularColorMap;
	#endif
	#ifdef USE_SPECULAR_INTENSITYMAP
		uniform sampler2D specularIntensityMap;
	#endif
#endif
#ifdef USE_CLEARCOAT
	uniform float clearcoat;
	uniform float clearcoatRoughness;
#endif
#ifdef USE_DIFFUSE_ROUGHNESS
	uniform float diffuseRoughness;
	#ifdef USE_DIFFUSE_ROUGHNESSMAP
		uniform sampler2D diffuseRoughnessMap;
	#endif
#endif
#ifdef USE_DISPERSION
	uniform float dispersion;
#endif
#ifdef USE_RETROREFLECTION
	uniform float retroreflectivity;
#endif
#ifdef USE_IRIDESCENCE
	uniform float iridescence;
	uniform float iridescenceIOR;
	uniform float iridescenceThicknessMinimum;
	uniform float iridescenceThicknessMaximum;
#endif
#ifdef USE_SHEEN
	uniform vec3 sheenColor;
	uniform float sheenRoughness;
	#ifdef USE_SHEEN_COLORMAP
		uniform sampler2D sheenColorMap;
	#endif
	#ifdef USE_SHEEN_ROUGHNESSMAP
		uniform sampler2D sheenRoughnessMap;
	#endif
#endif
#ifdef USE_ANISOTROPY
	uniform vec2 anisotropyVector;
	#ifdef USE_ANISOTROPYMAP
		uniform sampler2D anisotropyMap;
	#endif
#endif
varying vec3 vViewPosition;
#include <common>
#include <dithering_pars_fragment>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <aomap_pars_fragment>
#include <lightmap_pars_fragment>
#include <emissivemap_pars_fragment>
#include <iridescence_fragment>
#include <envmap_common_pars_fragment>
#include <envmap_physical_pars_fragment>
#include <fog_pars_fragment>
#include <lights_pars_begin>
#include <normal_pars_fragment>
#include <lights_physical_pars_fragment>
#include <transmission_pars_fragment>
#include <shadowmap_pars_fragment>
#include <bumpmap_pars_fragment>
#include <normalmap_pars_fragment>
#include <clearcoat_pars_fragment>
#include <iridescence_pars_fragment>
#include <roughnessmap_pars_fragment>
#include <metalnessmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
	vec3 totalEmissiveRadiance = emissive;
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <roughnessmap_fragment>
	#include <metalnessmap_fragment>
	#include <normal_fragment_begin>
	#include <normal_fragment_maps>
	#include <clearcoat_normal_fragment_begin>
	#include <clearcoat_normal_fragment_maps>
	#include <emissivemap_fragment>
	#include <lights_physical_fragment>
	#include <lights_fragment_begin>
	#include <lights_fragment_maps>
	#include <lights_fragment_end>
	#include <aomap_fragment>
	vec3 totalDiffuse = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;
	vec3 totalSpecular = reflectedLight.directSpecular + reflectedLight.indirectSpecular;
	#include <transmission_fragment>
	vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;
	#ifdef USE_SHEEN
 
		outgoingLight = outgoingLight + sheenSpecularDirect + sheenSpecularIndirect;
 
 	#endif
	#ifdef USE_CLEARCOAT
		float dotNVcc = saturate( dot( geometryClearcoatNormal, geometryViewDir ) );
		vec3 Fcc = F_Schlick( material.clearcoatF0, material.clearcoatF90, dotNVcc );
		outgoingLight = outgoingLight * ( 1.0 - material.clearcoat * Fcc ) + ( clearcoatSpecularDirect + clearcoatSpecularIndirect ) * material.clearcoat;
	#endif
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
	#include <dithering_fragment>
}`,mg=`#define TOON
varying vec3 vViewPosition;
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <normal_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <shadowmap_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <normal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	vViewPosition = - mvPosition.xyz;
	#include <worldpos_vertex>
	#include <shadowmap_vertex>
	#include <fog_vertex>
}`,gg=`#define TOON
uniform vec3 diffuse;
uniform vec3 emissive;
uniform float opacity;
#include <common>
#include <dithering_pars_fragment>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <aomap_pars_fragment>
#include <lightmap_pars_fragment>
#include <emissivemap_pars_fragment>
#include <gradientmap_pars_fragment>
#include <fog_pars_fragment>
#include <bsdfs>
#include <lights_pars_begin>
#include <normal_pars_fragment>
#include <lights_toon_pars_fragment>
#include <shadowmap_pars_fragment>
#include <bumpmap_pars_fragment>
#include <normalmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
	vec3 totalEmissiveRadiance = emissive;
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <normal_fragment_begin>
	#include <normal_fragment_maps>
	#include <emissivemap_fragment>
	#include <lights_toon_fragment>
	#include <lights_fragment_begin>
	#include <lights_fragment_maps>
	#include <lights_fragment_end>
	#include <aomap_fragment>
	vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
	#include <dithering_fragment>
}`,xg=`uniform float size;
uniform float scale;
#include <common>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <morphtarget_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
#ifdef USE_POINTS_UV
	varying vec2 vUv;
	uniform mat3 uvTransform;
#endif
void main() {
	#ifdef USE_POINTS_UV
		vUv = ( uvTransform * vec3( uv, 1 ) ).xy;
	#endif
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <project_vertex>
	gl_PointSize = size;
	#ifdef USE_SIZEATTENUATION
		bool isPerspective = isPerspectiveMatrix( projectionMatrix );
		if ( isPerspective ) gl_PointSize *= ( scale / - mvPosition.z );
	#endif
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	#include <worldpos_vertex>
	#include <fog_vertex>
}`,vg=`uniform vec3 diffuse;
uniform float opacity;
#include <common>
#include <color_pars_fragment>
#include <map_particle_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <fog_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	vec3 outgoingLight = vec3( 0.0 );
	#include <logdepthbuf_fragment>
	#include <map_particle_fragment>
	#include <color_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	outgoingLight = diffuseColor.rgb;
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
}`,_g=`#include <common>
#include <batching_pars_vertex>
#include <fog_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <shadowmap_pars_vertex>
void main() {
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphinstance_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <worldpos_vertex>
	#include <shadowmap_vertex>
	#include <fog_vertex>
}`,yg=`uniform vec3 color;
uniform float opacity;
#include <common>
#include <fog_pars_fragment>
#include <bsdfs>
#include <lights_pars_begin>
#include <logdepthbuf_pars_fragment>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>
void main() {
	#include <logdepthbuf_fragment>
	gl_FragColor = vec4( color, opacity * ( 1.0 - getShadowMask() ) );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
}`,Mg=`uniform float rotation;
uniform vec2 center;
#include <common>
#include <uv_pars_vertex>
#include <fog_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	vec4 mvPosition = modelViewMatrix[ 3 ];
	vec2 scale = vec2( length( modelMatrix[ 0 ].xyz ), length( modelMatrix[ 1 ].xyz ) );
	#ifndef USE_SIZEATTENUATION
		bool isPerspective = isPerspectiveMatrix( projectionMatrix );
		if ( isPerspective ) scale *= - mvPosition.z;
	#endif
	vec2 alignedPosition = ( position.xy - ( center - vec2( 0.5 ) ) ) * scale;
	vec2 rotatedPosition;
	rotatedPosition.x = cos( rotation ) * alignedPosition.x - sin( rotation ) * alignedPosition.y;
	rotatedPosition.y = sin( rotation ) * alignedPosition.x + cos( rotation ) * alignedPosition.y;
	mvPosition.xy += rotatedPosition;
	gl_Position = projectionMatrix * mvPosition;
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	#include <fog_vertex>
}`,bg=`uniform vec3 diffuse;
uniform float opacity;
#include <common>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <fog_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	vec3 outgoingLight = vec3( 0.0 );
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	outgoingLight = diffuseColor.rgb;
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
}`,Ve={alphahash_fragment:Wp,alphahash_pars_fragment:Xp,alphamap_fragment:qp,alphamap_pars_fragment:$p,alphatest_fragment:Yp,alphatest_pars_fragment:Zp,aomap_fragment:Jp,aomap_pars_fragment:Kp,batching_pars_vertex:jp,batching_vertex:Qp,begin_vertex:e0,beginnormal_vertex:t0,bsdfs:n0,iridescence_fragment:i0,bumpmap_pars_fragment:s0,clipping_planes_fragment:r0,clipping_planes_pars_fragment:o0,clipping_planes_pars_vertex:a0,clipping_planes_vertex:l0,color_fragment:c0,color_pars_fragment:h0,color_pars_vertex:u0,color_vertex:d0,common:f0,defaultnormal_vertex:p0,displacementmap_pars_vertex:m0,displacementmap_vertex:g0,emissivemap_fragment:x0,emissivemap_pars_fragment:v0,colorspace_fragment:_0,colorspace_pars_fragment:y0,envmap_fragment:M0,envmap_common_pars_fragment:b0,envmap_pars_fragment:S0,envmap_pars_vertex:w0,envmap_physical_pars_fragment:F0,envmap_vertex:A0,fog_vertex:T0,fog_pars_vertex:E0,fog_fragment:R0,fog_pars_fragment:C0,gradientmap_pars_fragment:P0,lightmap_pars_fragment:I0,lights_lambert_fragment:L0,lights_lambert_pars_fragment:N0,lights_pars_begin:D0,lights_toon_fragment:U0,lights_toon_pars_fragment:O0,lights_phong_fragment:B0,lights_phong_pars_fragment:z0,lights_physical_fragment:G0,lights_physical_pars_fragment:V0,lights_fragment_begin:k0,lights_fragment_maps:H0,lights_fragment_end:W0,lightprobes_pars_fragment:X0,logdepthbuf_fragment:q0,logdepthbuf_pars_fragment:$0,logdepthbuf_pars_vertex:Y0,logdepthbuf_vertex:Z0,map_fragment:J0,map_pars_fragment:K0,map_particle_fragment:j0,map_particle_pars_fragment:Q0,metalnessmap_fragment:em,metalnessmap_pars_fragment:tm,morphinstance_vertex:nm,morphcolor_vertex:im,morphnormal_vertex:sm,morphtarget_pars_vertex:rm,morphtarget_vertex:om,normal_fragment_begin:am,normal_fragment_maps:lm,normal_pars_fragment:cm,normal_pars_vertex:hm,normal_vertex:um,normalmap_pars_fragment:dm,clearcoat_normal_fragment_begin:fm,clearcoat_normal_fragment_maps:pm,clearcoat_pars_fragment:mm,iridescence_pars_fragment:gm,opaque_fragment:xm,packing:vm,premultiplied_alpha_fragment:_m,project_vertex:ym,dithering_fragment:Mm,dithering_pars_fragment:bm,roughnessmap_fragment:Sm,roughnessmap_pars_fragment:wm,shadowmap_pars_fragment:Am,shadowmap_pars_vertex:Tm,shadowmap_vertex:Em,shadowmask_pars_fragment:Rm,skinbase_vertex:Cm,skinning_pars_vertex:Pm,skinning_vertex:Im,skinnormal_vertex:Lm,specularmap_fragment:Nm,specularmap_pars_fragment:Dm,tonemapping_fragment:Fm,tonemapping_pars_fragment:Um,transmission_fragment:Om,transmission_pars_fragment:Bm,uv_pars_fragment:zm,uv_pars_vertex:Gm,uv_vertex:Vm,worldpos_vertex:km,background_vert:Hm,background_frag:Wm,backgroundCube_vert:Xm,backgroundCube_frag:qm,cube_vert:$m,cube_frag:Ym,depth_vert:Zm,depth_frag:Jm,distance_vert:Km,distance_frag:jm,equirect_vert:Qm,equirect_frag:eg,linedashed_vert:tg,linedashed_frag:ng,meshbasic_vert:ig,meshbasic_frag:sg,meshlambert_vert:rg,meshlambert_frag:og,meshmatcap_vert:ag,meshmatcap_frag:lg,meshnormal_vert:cg,meshnormal_frag:hg,meshphong_vert:ug,meshphong_frag:dg,meshphysical_vert:fg,meshphysical_frag:pg,meshtoon_vert:mg,meshtoon_frag:gg,points_vert:xg,points_frag:vg,shadow_vert:_g,shadow_frag:yg,sprite_vert:Mg,sprite_frag:bg},wr=class extends Et{constructor(e=1,t={}){super(e,e,t),this.isWebGLCubeRenderTarget=!0;let i={width:e,height:e,depth:1},s=[i,i,i,i,i,i];this.texture=new rr(s),this._setTextureOptions(t),this.texture.isRenderTargetTexture=!0}fromEquirectangularTexture(e,t){this.texture.type=t.type,this.texture.colorSpace=t.colorSpace,this.texture.generateMipmaps=t.generateMipmaps,this.texture.minFilter=t.minFilter,this.texture.magFilter=t.magFilter;let i={uniforms:{tEquirect:{value:null}},vertexShader:`

				varying vec3 vWorldDirection;

				vec3 transformDirection( in vec3 dir, in mat4 matrix ) {

					return normalize( ( matrix * vec4( dir, 0.0 ) ).xyz );

				}

				void main() {

					vWorldDirection = transformDirection( position, modelMatrix );

					#include <begin_vertex>
					#include <project_vertex>

				}
			`,fragmentShader:`

				uniform sampler2D tEquirect;

				varying vec3 vWorldDirection;

				#include <common>

				void main() {

					vec3 direction = normalize( vWorldDirection );

					vec2 sampleUV = equirectUv( direction );

					gl_FragColor = texture2D( tEquirect, sampleUV );

				}
			`},s=new Mi(5,5,5),r=new yt({name:"CubemapFromEquirect",uniforms:$i(i.uniforms),vertexShader:i.vertexShader,fragmentShader:i.fragmentShader,side:Wt,blending:ai});r.uniforms.tEquirect.value=t;let o=new ht(s,r),a=t.minFilter;return t.minFilter===ui&&(t.minFilter=nt),new ys(1,10,this).update(e,o),t.minFilter=a,o.geometry.dispose(),o.material.dispose(),this}clear(e,t=!0,i=!0,s=!0){let r=e.getRenderTarget();for(let o=0;o<6;o++)e.setRenderTarget(this,o),e.clear(t,i,s);e.setRenderTarget(r)}},Ea=class{constructor(e,t){this._renderer=e,this._name=t,this._cubeCamera=new ys(1,10,null),this._boxMesh=new ht(new Mi(5,5,5),null),this._cubemapMaterial=null,this._equirectMaterial=null}fromTexture(e,t){let i;return e.mapping===hi||e.mapping===Ri?(this._cubemapMaterial===null&&(this._cubemapMaterial=id(this._name)),i=this._cubemapMaterial,i.uniforms.flipEnvMap.value=e.isRenderTargetTexture===!1?-1:1):(this._equirectMaterial===null&&(this._equirectMaterial=nd(this._name)),i=this._equirectMaterial),i.uniforms.envMap.value=e,this.render(t,0,i),t}render(e,t,i){let s=this._boxMesh,r=this._cubeCamera;s.material=i,r.renderTarget=e,r.activeMipmapLevel=t;let o=e.width>>t;e.viewport.set(0,0,o,o),r.update(this._renderer,s),e.viewport.set(0,0,e.width,e.height)}compileCubemapShader(){this._cubemapMaterial===null&&(this._cubemapMaterial=id(this._name),this._compileMaterial(this._cubemapMaterial))}compileEquirectangularShader(){this._equirectMaterial===null&&(this._equirectMaterial=nd(this._name),this._compileMaterial(this._equirectMaterial))}dispose(){this._cubemapMaterial!==null&&this._cubemapMaterial.dispose(),this._equirectMaterial!==null&&this._equirectMaterial.dispose(),this._boxMesh.geometry.dispose()}_compileMaterial(e){this._boxMesh.material=e,this._renderer.compile(this._boxMesh,this._cubeCamera.children[0])}};function Ra(n,e,t){return new wr(n,{minFilter:ui,generateMipmaps:e,type:Ct,colorSpace:Js,depthBuffer:t})}function Ts(n,e,t){return new yt({name:n,uniforms:e,vertexShader:Ve.cube_vert,fragmentShader:t,side:Wt,blending:ai,depthTest:!1,depthWrite:!1})}function nd(n){return Ts(n+"EquirectangularToCubemap",{envMap:{value:null}},`

		varying vec3 vWorldDirection;

		uniform sampler2D envMap;

		#include <common>

		void main() {

			// Average four subpixel samples to preserve small, bright features.
			vec3 direction = normalize( vWorldDirection );
			vec3 dx = dFdx( direction ) * 0.25;
			vec3 dy = dFdy( direction ) * 0.25;

			vec3 color = textureLod( envMap, equirectUv( normalize( direction - dx - dy ) ), 0.0 ).rgb;
			color += textureLod( envMap, equirectUv( normalize( direction + dx - dy ) ), 0.0 ).rgb;
			color += textureLod( envMap, equirectUv( normalize( direction - dx + dy ) ), 0.0 ).rgb;
			color += textureLod( envMap, equirectUv( normalize( direction + dx + dy ) ), 0.0 ).rgb;
			gl_FragColor = vec4( color * 0.25, 1.0 );

		}
	`)}function id(n){return Ts(n+"CubemapToCubemap",{envMap:{value:null},flipEnvMap:{value:-1}},`

		varying vec3 vWorldDirection;

		uniform samplerCube envMap;
		uniform float flipEnvMap;

		void main() {

			gl_FragColor = vec4( textureLod( envMap, vec3( flipEnvMap * vWorldDirection.x, vWorldDirection.yz ), 0.0 ).rgb, 1.0 );

		}
	`)}var Sg=256,sd=256,wg=512,Lc=class{constructor(e){this._cubeMapGenerator=new Ea(e,"BackgroundBlur"),this._sourceTarget=null,this._blurMaterial=null}fromTexture(e,t,i=null){let s=t*9-1,r=(s<0?Math.max(s+1,0):Math.pow(2,s))/64,o=Math.min(Math.max(wa(6/r),16),Sg),a=Math.min(2*o,sd),l=2/a,c=2/o,h=Math.max(Math.sqrt(Math.max(r*r-c*c/3-l*l/6,0)),.25*c);i!==null&&i.width!==o&&(i.dispose(),i=null),i===null&&(i=Ra(o,!1,!1),i.texture.minFilter=nt);let d=this._getSourceTarget(e);this._blurMaterial===null&&(this._blurMaterial=Ag());let u=this._blurMaterial.uniforms;return u.envMap.value=d.texture,u.falloff.value=-.5/(h*h),u.level.value=Math.log2(d.width/a),u.sourceSize.value=a,u.radius.value=o>16?Math.ceil(4*h/l):0,this._cubeMapGenerator.render(i,0,this._blurMaterial),i}dispose(){this._sourceTarget!==null&&this._sourceTarget.dispose(),this._blurMaterial!==null&&this._blurMaterial.dispose(),this._cubeMapGenerator.dispose()}_getSourceTarget(e){let t=e.image,s=e.mapping===hi||e.mapping===Ri?t[0].width||t[0].image.width:t.width/8,r=Math.min(Math.max(wa(s),sd),wg);return this._sourceTarget!==null&&this._sourceTarget.width!==r&&(this._sourceTarget.dispose(),this._sourceTarget=null),this._sourceTarget===null&&(this._sourceTarget=Ra(r,!0,!1)),this._cubeMapGenerator.fromTexture(e,this._sourceTarget),this._sourceTarget}};function Ag(){return Ts("BackgroundBlur",{envMap:{value:null},falloff:{value:0},level:{value:0},sourceSize:{value:0},radius:{value:0}},`

		#include <common>

		uniform samplerCube envMap;
		uniform float falloff;
		uniform float level;
		uniform int sourceSize;
		uniform int radius;

		varying vec3 vWorldDirection;

		// The texels of a cube map get smaller towards the edges of a face.
		// Taps read a coarser level there, so that they do not skip texels.
		vec3 sampleSource( vec3 tap ) {

			vec3 a = abs( tap );

			float m = max( a.x, max( a.y, a.z ) );

			return textureLod( envMap, tap, m < 1.0 ? level - 2.0 * log2( m ) : level ).rgb;

		}

		void main() {

			vec3 direction = normalize( vWorldDirection );
			float spacing = 2.0 / float( sourceSize );
			vec3 color = vec3( 0.0 );
			float weightSum = 0.0;

			if ( radius > 0 ) {

				vec3 up = abs( direction.z ) < 0.999 ? vec3( 0.0, 0.0, 1.0 ) : vec3( 1.0, 0.0, 0.0 );
				vec3 tangent = normalize( cross( up, direction ) );
				vec3 bitangent = cross( direction, tangent );

				// Weight tangent-plane taps by angular Gaussian and solid angle.
				// Uniform bounds prevent loop unrolling.
				int radius2 = radius * radius;

				for ( int i = - radius; i <= radius; i ++ ) {

					int jMax = int( sqrt( float( radius2 - i * i ) + 0.5 ) );
					float ox = float( i ) * spacing;
					vec3 row = direction + ox * tangent;

					for ( int j = 0; j <= jMax; j ++ ) {

						float oy = float( j ) * spacing;
						float r2 = ox * ox + oy * oy;
						float theta = atan( sqrt( r2 ) );
						float invR = inversesqrt( 1.0 + r2 );
						float weight = exp( falloff * theta * theta ) * invR * invR * invR;
						vec3 dy = oy * bitangent;

						color += weight * sampleSource( row + dy );
						weightSum += weight;

						// Mirrored taps share Gaussian and solid angle weights.
						if ( j > 0 ) {

							color += weight * sampleSource( row - dy );
							weightSum += weight;

						}

					}

				}

			} else {

				// Wide blurs pair every texel of the source with its antipode.
				for ( int axis = 0; axis < 3; axis ++ ) {

					for ( int y = 0; y < sourceSize; y ++ ) {

						for ( int x = 0; x < sourceSize; x ++ ) {

							vec2 st = ( vec2( float( x ), float( y ) ) + 0.5 ) * spacing - 1.0;

							vec3 d = axis == 0 ? vec3( 1.0, st ) : axis == 1 ? vec3( st.x, 1.0, st.y ) : vec3( st, 1.0 );
							float r2 = dot( d, d );
							float solidAngle = inversesqrt( r2 * r2 * r2 );
							float theta = acos( clamp( dot( direction, d * inversesqrt( r2 ) ), - 1.0, 1.0 ) );
							float weight = exp( falloff * theta * theta ) * solidAngle;

							color += weight * textureLod( envMap, d, level ).rgb;
							weightSum += weight;

							theta = PI - theta;
							weight = exp( falloff * theta * theta ) * solidAngle;

							color += weight * textureLod( envMap, - d, level ).rgb;
							weightSum += weight;

						}

					}

				}

			}

			gl_FragColor = vec4( color / weightSum, 1.0 );

		}
	`)}var de={common:{diffuse:{value:new ze(16777215)},opacity:{value:1},map:{value:null},mapTransform:{value:new De},alphaMap:{value:null},alphaMapTransform:{value:new De},alphaTest:{value:0}},specularmap:{specularMap:{value:null},specularMapTransform:{value:new De}},envmap:{envMap:{value:null},envMapRotation:{value:new De},reflectivity:{value:1},ior:{value:1.5},refractionRatio:{value:.98},dfgLUT:{value:null}},aomap:{aoMap:{value:null},aoMapIntensity:{value:1},aoMapTransform:{value:new De}},lightmap:{lightMap:{value:null},lightMapIntensity:{value:1},lightMapTransform:{value:new De}},bumpmap:{bumpMap:{value:null},bumpMapTransform:{value:new De},bumpScale:{value:1}},normalmap:{normalMap:{value:null},normalMapTransform:{value:new De},normalScale:{value:new Ne(1,1)}},displacementmap:{displacementMap:{value:null},displacementMapTransform:{value:new De},displacementScale:{value:1},displacementBias:{value:0}},emissivemap:{emissiveMap:{value:null},emissiveMapTransform:{value:new De}},metalnessmap:{metalnessMap:{value:null},metalnessMapTransform:{value:new De}},roughnessmap:{roughnessMap:{value:null},roughnessMapTransform:{value:new De}},gradientmap:{gradientMap:{value:null}},fog:{fogDensity:{value:25e-5},fogNear:{value:1},fogFar:{value:2e3},fogColor:{value:new ze(16777215)}},lights:{ambientLightColor:{value:[]},sunLights:{value:[],properties:{direction:{},color:{}}},sunLightShadows:{value:[],properties:{shadowIntensity:1,shadowBias:{},shadowNormalBias:{},shadowRadius:{},shadowMapSize:{}}},sunShadowMatrix:{value:[]},sunShadowCascade:{value:[]},directionalLights:{value:[],properties:{direction:{},color:{}}},directionalLightShadows:{value:[],properties:{shadowIntensity:1,shadowBias:{},shadowNormalBias:{},shadowRadius:{},shadowMapSize:{}}},directionalShadowMatrix:{value:[]},spotLights:{value:[],properties:{color:{},position:{},direction:{},distance:{},coneCos:{},penumbraCos:{},decay:{}}},spotLightShadows:{value:[],properties:{shadowIntensity:1,shadowBias:{},shadowNormalBias:{},shadowRadius:{},shadowMapSize:{}}},spotLightMap:{value:[]},spotLightMatrix:{value:[]},pointLights:{value:[],properties:{color:{},position:{},decay:{},distance:{}}},pointLightShadows:{value:[],properties:{shadowIntensity:1,shadowBias:{},shadowNormalBias:{},shadowRadius:{},shadowMapSize:{},shadowCameraNear:{},shadowCameraFar:{}}},pointShadowMatrix:{value:[]},hemisphereLights:{value:[],properties:{direction:{},skyColor:{},groundColor:{}}},rectAreaLights:{value:[],properties:{color:{},position:{},width:{},height:{}}},ltc_1:{value:null},ltc_2:{value:null},probesSH:{value:[]},probesMin:{value:[]},probesMax:{value:[]},probesResolution:{value:[]},probesIntensity:{value:[]}},points:{diffuse:{value:new ze(16777215)},opacity:{value:1},size:{value:1},scale:{value:1},map:{value:null},alphaMap:{value:null},alphaMapTransform:{value:new De},alphaTest:{value:0},uvTransform:{value:new De}},sprite:{diffuse:{value:new ze(16777215)},opacity:{value:1},center:{value:new Ne(.5,.5)},rotation:{value:0},map:{value:null},mapTransform:{value:new De},alphaMap:{value:null},alphaMapTransform:{value:new De},alphaTest:{value:0}}},Zn={basic:{uniforms:Ot([de.common,de.specularmap,de.envmap,de.aomap,de.lightmap,de.fog]),vertexShader:Ve.meshbasic_vert,fragmentShader:Ve.meshbasic_frag},lambert:{uniforms:Ot([de.common,de.specularmap,de.envmap,de.aomap,de.lightmap,de.emissivemap,de.bumpmap,de.normalmap,de.displacementmap,de.fog,de.lights,{emissive:{value:new ze(0)},envMapIntensity:{value:1}}]),vertexShader:Ve.meshlambert_vert,fragmentShader:Ve.meshlambert_frag},phong:{uniforms:Ot([de.common,de.specularmap,de.envmap,de.aomap,de.lightmap,de.emissivemap,de.bumpmap,de.normalmap,de.displacementmap,de.fog,de.lights,{emissive:{value:new ze(0)},specular:{value:new ze(1118481)},shininess:{value:30},envMapIntensity:{value:1}}]),vertexShader:Ve.meshphong_vert,fragmentShader:Ve.meshphong_frag},standard:{uniforms:Ot([de.common,de.envmap,de.aomap,de.lightmap,de.emissivemap,de.bumpmap,de.normalmap,de.displacementmap,de.roughnessmap,de.metalnessmap,de.fog,de.lights,{emissive:{value:new ze(0)},roughness:{value:1},metalness:{value:0},envMapIntensity:{value:1}}]),vertexShader:Ve.meshphysical_vert,fragmentShader:Ve.meshphysical_frag},toon:{uniforms:Ot([de.common,de.aomap,de.lightmap,de.emissivemap,de.bumpmap,de.normalmap,de.displacementmap,de.gradientmap,de.fog,de.lights,{emissive:{value:new ze(0)}}]),vertexShader:Ve.meshtoon_vert,fragmentShader:Ve.meshtoon_frag},matcap:{uniforms:Ot([de.common,de.bumpmap,de.normalmap,de.displacementmap,de.fog,{matcap:{value:null}}]),vertexShader:Ve.meshmatcap_vert,fragmentShader:Ve.meshmatcap_frag},points:{uniforms:Ot([de.points,de.fog]),vertexShader:Ve.points_vert,fragmentShader:Ve.points_frag},dashed:{uniforms:Ot([de.common,de.fog,{scale:{value:1},dashSize:{value:1},totalSize:{value:2}}]),vertexShader:Ve.linedashed_vert,fragmentShader:Ve.linedashed_frag},depth:{uniforms:Ot([de.common,de.displacementmap]),vertexShader:Ve.depth_vert,fragmentShader:Ve.depth_frag},normal:{uniforms:Ot([de.common,de.bumpmap,de.normalmap,de.displacementmap,{opacity:{value:1}}]),vertexShader:Ve.meshnormal_vert,fragmentShader:Ve.meshnormal_frag},sprite:{uniforms:Ot([de.sprite,de.fog]),vertexShader:Ve.sprite_vert,fragmentShader:Ve.sprite_frag},background:{uniforms:{uvTransform:{value:new De},t2D:{value:null},backgroundIntensity:{value:1}},vertexShader:Ve.background_vert,fragmentShader:Ve.background_frag},backgroundCube:{uniforms:{envMap:{value:null},backgroundBlurriness:{value:0},backgroundIntensity:{value:1},backgroundRotation:{value:new De}},vertexShader:Ve.backgroundCube_vert,fragmentShader:Ve.backgroundCube_frag},cube:{uniforms:{tCube:{value:null},tFlip:{value:-1},opacity:{value:1}},vertexShader:Ve.cube_vert,fragmentShader:Ve.cube_frag},equirect:{uniforms:{tEquirect:{value:null}},vertexShader:Ve.equirect_vert,fragmentShader:Ve.equirect_frag},distance:{uniforms:Ot([de.common,de.displacementmap,{referencePosition:{value:new D},nearDistance:{value:1},farDistance:{value:1e3}}]),vertexShader:Ve.distance_vert,fragmentShader:Ve.distance_frag},shadow:{uniforms:Ot([de.lights,de.fog,{color:{value:new ze(0)},opacity:{value:1}}]),vertexShader:Ve.shadow_vert,fragmentShader:Ve.shadow_frag}};Zn.physical={uniforms:Ot([Zn.standard.uniforms,{clearcoat:{value:0},clearcoatMap:{value:null},clearcoatMapTransform:{value:new De},clearcoatNormalMap:{value:null},clearcoatNormalMapTransform:{value:new De},clearcoatNormalScale:{value:new Ne(1,1)},clearcoatRoughness:{value:0},clearcoatRoughnessMap:{value:null},clearcoatRoughnessMapTransform:{value:new De},diffuseRoughness:{value:0},diffuseRoughnessMap:{value:null},diffuseRoughnessMapTransform:{value:new De},dispersion:{value:0},retroreflectivity:{value:0},iridescence:{value:0},iridescenceMap:{value:null},iridescenceMapTransform:{value:new De},iridescenceIOR:{value:1.3},iridescenceThicknessMinimum:{value:100},iridescenceThicknessMaximum:{value:400},iridescenceThicknessMap:{value:null},iridescenceThicknessMapTransform:{value:new De},sheen:{value:0},sheenColor:{value:new ze(0)},sheenColorMap:{value:null},sheenColorMapTransform:{value:new De},sheenRoughness:{value:1},sheenRoughnessMap:{value:null},sheenRoughnessMapTransform:{value:new De},transmission:{value:0},transmissionMap:{value:null},transmissionMapTransform:{value:new De},transmissionSamplerSize:{value:new Ne},transmissionSamplerMap:{value:null},thickness:{value:0},thicknessMap:{value:null},thicknessMapTransform:{value:new De},attenuationDistance:{value:0},attenuationColor:{value:new ze(0)},specularColor:{value:new ze(1,1,1)},specularColorMap:{value:null},specularColorMapTransform:{value:new De},specularIntensity:{value:1},specularIntensityMap:{value:null},specularIntensityMapTransform:{value:new De},anisotropyVector:{value:new Ne},anisotropyMap:{value:null},anisotropyMapTransform:{value:new De}}]),vertexShader:Ve.meshphysical_vert,fragmentShader:Ve.meshphysical_frag};var Aa={r:0,b:0,g:0},Tg=new Ue,wd=new De;wd.set(-1,0,0,0,1,0,0,0,1);function Eg(n,e,t,i,s,r){let o=new ze(0),a=s===!0?0:1,l,c,h=null,d=0,u=null,p=new WeakMap,x=null;function v(E){let b=E.isScene===!0?E.background:null;if(b&&b.isTexture){let g=b.mapping;(g===hi||g===Ri||g===fr||g===pr)&&E.backgroundBlurriness>0&&b.isPMREMTexture===!1?b=m(E):b=e.get(b)}return b}function m(E){let b=E.background,g=p.get(E);g===void 0&&(g={texture:null,version:0,blurriness:0,renderTarget:null,onTextureDispose:function(){g.texture.removeEventListener("dispose",g.onTextureDispose),g.texture=null,g.renderTarget.dispose(),g.renderTarget=null}},p.set(E,g));let S=E.backgroundBlurriness;if(g.texture!==b||g.version!==b.pmremVersion||g.blurriness!==S){let I=b.image;if(!(I&&(b.isCubeTexture===!0?I.length===6&&I.includes(void 0)===!1:I.height>0)))return null;x===null&&(x=new Lc(n)),g.renderTarget=x.fromTexture(b,S,g.renderTarget),g.texture!==b&&(g.texture!==null&&g.texture.removeEventListener("dispose",g.onTextureDispose),b.addEventListener("dispose",g.onTextureDispose),g.texture=b),g.version=b.pmremVersion,g.blurriness=S}return g.renderTarget.texture}function f(E){let b=!1,g=v(E);g===null?T(o,a):g&&g.isColor&&(T(g,1),b=!0);let S=n.xr.getEnvironmentBlendMode();S==="additive"?t.buffers.color.setClear(0,0,0,1,r):S==="alpha-blend"&&t.buffers.color.setClear(0,0,0,0,r),(n.autoClear||b)&&(t.buffers.depth.setTest(!0),t.buffers.depth.setMask(!0),t.buffers.color.setMask(!0),n.clear(n.autoClearColor,n.autoClearDepth,n.autoClearStencil))}function M(E,b){let g=v(b);g&&g.isCubeTexture?(c===void 0&&(c=new ht(new Mi(1,1,1),new yt({name:"BackgroundCubeMaterial",uniforms:$i(Zn.backgroundCube.uniforms),vertexShader:Zn.backgroundCube.vertexShader,fragmentShader:Zn.backgroundCube.fragmentShader,side:Wt,depthTest:!1,depthWrite:!1,fog:!1,allowOverride:!1})),c.geometry.deleteAttribute("normal"),c.geometry.deleteAttribute("uv"),c.onBeforeRender=function(S,I,C){this.matrixWorld.copyPosition(C.matrixWorld)},Object.defineProperty(c.material,"envMap",{get:function(){return this.uniforms.envMap.value}}),i.update(c)),c.material.uniforms.envMap.value=g,c.material.uniforms.backgroundBlurriness.value=b.backgroundBlurriness,c.material.uniforms.backgroundIntensity.value=b.backgroundIntensity,c.material.uniforms.backgroundRotation.value.setFromMatrix4(Tg.makeRotationFromEuler(b.backgroundRotation)).transpose(),g.isRenderTargetTexture===!1&&c.material.uniforms.backgroundRotation.value.premultiply(wd),c.material.toneMapped=$e.getTransfer(g.colorSpace)!==Ke,(h!==g||d!==g.version||u!==n.toneMapping)&&(c.material.needsUpdate=!0,h=g,d=g.version,u=n.toneMapping),c.layers.enableAll(),E.unshift(c,c.geometry,c.material,0,0,null)):g&&g.isTexture&&(l===void 0&&(l=new ht(new Ht(2,2),new yt({name:"BackgroundMaterial",uniforms:$i(Zn.background.uniforms),vertexShader:Zn.background.vertexShader,fragmentShader:Zn.background.fragmentShader,side:Ti,depthTest:!1,depthWrite:!1,fog:!1,allowOverride:!1})),l.geometry.deleteAttribute("normal"),Object.defineProperty(l.material,"map",{get:function(){return this.uniforms.t2D.value}}),i.update(l)),l.material.uniforms.t2D.value=g,l.material.uniforms.backgroundIntensity.value=b.backgroundIntensity,l.material.toneMapped=$e.getTransfer(g.colorSpace)!==Ke,g.matrixAutoUpdate===!0&&g.updateMatrix(),l.material.uniforms.uvTransform.value.copy(g.matrix),(h!==g||d!==g.version||u!==n.toneMapping)&&(l.material.needsUpdate=!0,h=g,d=g.version,u=n.toneMapping),l.layers.enableAll(),E.unshift(l,l.geometry,l.material,0,0,null))}function T(E,b){E.getRGB(Aa,Tc(n)),t.buffers.color.setClear(Aa.r,Aa.g,Aa.b,b,r)}function w(){c!==void 0&&(c.geometry.dispose(),c.material.dispose(),c=void 0),l!==void 0&&(l.geometry.dispose(),l.material.dispose(),l=void 0),p=new WeakMap,x!==null&&(x.dispose(),x=null)}return{getClearColor:function(){return o},setClearColor:function(E,b=1){o.set(E),a=b,T(o,a)},getClearAlpha:function(){return a},setClearAlpha:function(E){a=E,T(o,a)},render:f,addToRenderList:M,dispose:w}}function Rg(n,e){let t=n.getParameter(n.MAX_VERTEX_ATTRIBS),i={},s=u(null),r=s,o=!1;function a(F,k,N,z,H){let K=!1,G=d(F,z,N,k);r!==G&&(r=G,c(r.object)),K=p(F,z,N,H),K&&x(F,z,N,H),H!==null&&e.update(H,n.ELEMENT_ARRAY_BUFFER),(K||o)&&(o=!1,w(F,k,N,z),H!==null&&n.bindBuffer(n.ELEMENT_ARRAY_BUFFER,e.get(H).buffer))}function l(){return n.createVertexArray()}function c(F){return n.bindVertexArray(F)}function h(F){return n.deleteVertexArray(F)}function d(F,k,N,z){let H=z.wireframe===!0,K=i[k.id];K===void 0&&(K={},i[k.id]=K);let G=F.isInstancedMesh===!0?F.id:0,j=K[G];j===void 0&&(j={},K[G]=j);let W=j[N.id];W===void 0&&(W={},j[N.id]=W);let Z=W[H];return Z===void 0&&(Z=u(l()),W[H]=Z),Z}function u(F){let k=[],N=[],z=[];for(let H=0;H<t;H++)k[H]=0,N[H]=0,z[H]=0;return{geometry:null,program:null,wireframe:!1,newAttributes:k,enabledAttributes:N,attributeDivisors:z,object:F,attributes:{},index:null}}function p(F,k,N,z){let H=r.attributes,K=k.attributes,G=0,j=N.getAttributes();for(let W in j)if(j[W].location>=0){let ge=H[W],ve=K[W];if(ve===void 0&&(W==="instanceMatrix"&&F.instanceMatrix&&(ve=F.instanceMatrix),W==="instanceColor"&&F.instanceColor&&(ve=F.instanceColor)),ge===void 0||ge.attribute!==ve||ve&&ge.data!==ve.data)return!0;G++}return r.attributesNum!==G||r.index!==z}function x(F,k,N,z){let H={},K=k.attributes,G=0,j=N.getAttributes();for(let W in j)if(j[W].location>=0){let ge=K[W];ge===void 0&&(W==="instanceMatrix"&&F.instanceMatrix&&(ge=F.instanceMatrix),W==="instanceColor"&&F.instanceColor&&(ge=F.instanceColor));let ve={};ve.attribute=ge,ge&&ge.data&&(ve.data=ge.data),H[W]=ve,G++}r.attributes=H,r.attributesNum=G,r.index=z}function v(){let F=r.newAttributes;for(let k=0,N=F.length;k<N;k++)F[k]=0}function m(F){f(F,0)}function f(F,k){let N=r.newAttributes,z=r.enabledAttributes,H=r.attributeDivisors;N[F]=1,z[F]===0&&(n.enableVertexAttribArray(F),z[F]=1),H[F]!==k&&(n.vertexAttribDivisor(F,k),H[F]=k)}function M(){let F=r.newAttributes,k=r.enabledAttributes;for(let N=0,z=k.length;N<z;N++)k[N]!==F[N]&&(n.disableVertexAttribArray(N),k[N]=0)}function T(F,k,N,z,H,K,G){G===!0?n.vertexAttribIPointer(F,k,N,H,K):n.vertexAttribPointer(F,k,N,z,H,K)}function w(F,k,N,z){v();let H=z.attributes,K=N.getAttributes(),G=k.defaultAttributeValues;for(let j in K){let W=K[j];if(W.location>=0){let Z=H[j];if(Z===void 0&&(j==="instanceMatrix"&&F.instanceMatrix&&(Z=F.instanceMatrix),j==="instanceColor"&&F.instanceColor&&(Z=F.instanceColor)),Z!==void 0){let ge=Z.normalized,ve=Z.itemSize,He=e.get(Z);if(He===void 0)continue;let Y=He.buffer,fe=He.type,ye=He.bytesPerElement,Te=fe===n.INT||fe===n.UNSIGNED_INT||Z.gpuType===Vo;if(Z.isInterleavedBufferAttribute){let pe=Z.data,Oe=pe.isInterleavedBuffer===!0?pe.stride:pe.itemSize,pt=Z.offset;if(pe.isInstancedInterleavedBuffer||pe.isInstancedBufferAttribute){for(let Ee=0;Ee<W.locationSize;Ee++)f(W.location+Ee,pe.meshPerAttribute);F.isInstancedMesh!==!0&&z._maxInstanceCount===void 0&&(z._maxInstanceCount=pe.meshPerAttribute*pe.count)}else for(let Ee=0;Ee<W.locationSize;Ee++)m(W.location+Ee);n.bindBuffer(n.ARRAY_BUFFER,Y);for(let Ee=0;Ee<W.locationSize;Ee++)T(W.location+Ee,ve/W.locationSize,fe,ge,Oe*ye,(pt+ve/W.locationSize*Ee)*ye,Te)}else{if(Z.isInstancedBufferAttribute){for(let pe=0;pe<W.locationSize;pe++)f(W.location+pe,Z.meshPerAttribute);F.isInstancedMesh!==!0&&z._maxInstanceCount===void 0&&(z._maxInstanceCount=Z.meshPerAttribute*Z.count)}else for(let pe=0;pe<W.locationSize;pe++)m(W.location+pe);n.bindBuffer(n.ARRAY_BUFFER,Y);for(let pe=0;pe<W.locationSize;pe++)T(W.location+pe,ve/W.locationSize,fe,ge,ve*ye,ve/W.locationSize*pe*ye,Te)}}else if(G!==void 0){let ge=G[j];if(ge!==void 0)switch(ge.length){case 2:n.vertexAttrib2fv(W.location,ge);break;case 3:n.vertexAttrib3fv(W.location,ge);break;case 4:n.vertexAttrib4fv(W.location,ge);break;default:n.vertexAttrib1fv(W.location,ge)}}}}M()}function E(){I();for(let F in i){let k=i[F];for(let N in k){let z=k[N];for(let H in z){let K=z[H];for(let G in K)h(K[G].object),delete K[G];delete z[H]}}delete i[F]}}function b(F){if(i[F.id]===void 0)return;let k=i[F.id];for(let N in k){let z=k[N];for(let H in z){let K=z[H];for(let G in K)h(K[G].object),delete K[G];delete z[H]}}delete i[F.id]}function g(F){for(let k in i){let N=i[k];for(let z in N){let H=N[z];if(H[F.id]===void 0)continue;let K=H[F.id];for(let G in K)h(K[G].object),delete K[G];delete H[F.id]}}}function S(F){for(let k in i){let N=i[k],z=F.isInstancedMesh===!0?F.id:0,H=N[z];if(H!==void 0){for(let K in H){let G=H[K];for(let j in G)h(G[j].object),delete G[j];delete H[K]}delete N[z],Object.keys(N).length===0&&delete i[k]}}}function I(){C(),o=!0,r!==s&&(r=s,c(r.object))}function C(){s.geometry=null,s.program=null,s.wireframe=!1}return{setup:a,reset:I,resetDefaultState:C,dispose:E,releaseStatesOfGeometry:b,releaseStatesOfObject:S,releaseStatesOfProgram:g,initAttributes:v,enableAttribute:m,disableUnusedAttributes:M}}function Cg(n,e,t){let i;function s(l){i=l}function r(l,c){n.drawArrays(i,l,c),t.update(c,i,1)}function o(l,c,h){h!==0&&(n.drawArraysInstanced(i,l,c,h),t.update(c,i,h))}function a(l,c,h){if(h===0)return;e.get("WEBGL_multi_draw").multiDrawArraysWEBGL(i,l,0,c,0,h);let u=0;for(let p=0;p<h;p++)u+=c[p];t.update(u,i,1)}this.setMode=s,this.render=r,this.renderInstances=o,this.renderMultiDraw=a}function Pg(n,e,t,i){let s;function r(){if(s!==void 0)return s;if(e.has("EXT_texture_filter_anisotropic")===!0){let g=e.get("EXT_texture_filter_anisotropic");s=n.getParameter(g.MAX_TEXTURE_MAX_ANISOTROPY_EXT)}else s=0;return s}function o(g){return!(g!==Ut&&i.convert(g)!==n.getParameter(n.IMPLEMENTATION_COLOR_READ_FORMAT))}function a(g){let S=g===Ct&&(e.has("EXT_color_buffer_half_float")||e.has("EXT_color_buffer_float"));return!(g!==Yt&&g!==Rt&&!S&&i.convert(g)!==n.getParameter(n.IMPLEMENTATION_COLOR_READ_TYPE))}function l(g){if(g==="highp"){if(n.getShaderPrecisionFormat(n.VERTEX_SHADER,n.HIGH_FLOAT).precision>0&&n.getShaderPrecisionFormat(n.FRAGMENT_SHADER,n.HIGH_FLOAT).precision>0)return"highp";g="mediump"}return g==="mediump"&&n.getShaderPrecisionFormat(n.VERTEX_SHADER,n.MEDIUM_FLOAT).precision>0&&n.getShaderPrecisionFormat(n.FRAGMENT_SHADER,n.MEDIUM_FLOAT).precision>0?"mediump":"lowp"}let c=t.precision!==void 0?t.precision:"highp",h=l(c);h!==c&&(Ie("WebGLRenderer:",c,"not supported, using",h,"instead."),c=h);let d=t.reversedDepthBuffer===!0&&e.has("EXT_clip_control"),u=t.logarithmicDepthBuffer===!0&&d===!1;t.reversedDepthBuffer===!0&&d===!1&&Ie("WebGLRenderer: Unable to use reversed depth buffer due to missing EXT_clip_control extension. Fallback to default depth buffer."),t.logarithmicDepthBuffer===!0&&d===!0&&Ie("WebGLRenderer: Logarithmic depth buffer is ignored when reversed depth buffer is enabled.");let p=n.getParameter(n.MAX_TEXTURE_IMAGE_UNITS),x=n.getParameter(n.MAX_VERTEX_TEXTURE_IMAGE_UNITS),v=n.getParameter(n.MAX_TEXTURE_SIZE),m=n.getParameter(n.MAX_CUBE_MAP_TEXTURE_SIZE),f=n.getParameter(n.MAX_VERTEX_ATTRIBS),M=n.getParameter(n.MAX_VERTEX_UNIFORM_VECTORS),T=n.getParameter(n.MAX_VARYING_VECTORS),w=n.getParameter(n.MAX_FRAGMENT_UNIFORM_VECTORS),E=n.getParameter(n.MAX_SAMPLES),b=n.getParameter(n.SAMPLES);return{isWebGL2:!0,getMaxAnisotropy:r,getMaxPrecision:l,textureFormatReadable:o,textureTypeReadable:a,precision:c,logarithmicDepthBuffer:u,reversedDepthBuffer:d,maxTextures:p,maxVertexTextures:x,maxTextureSize:v,maxCubemapSize:m,maxAttributes:f,maxVertexUniforms:M,maxVaryings:T,maxFragmentUniforms:w,maxSamples:E,samples:b}}function Ig(n){let e=this,t=null,i=0,s=!1,r=!1,o=new In,a=new De,l={value:null,needsUpdate:!1};this.uniform=l,this.numPlanes=0,this.numIntersection=0,this.init=function(d,u){let p=d.length!==0||u||i!==0||s;return s=u,i=d.length,p},this.beginShadows=function(){r=!0,h(null)},this.endShadows=function(){r=!1},this.setGlobalState=function(d,u){t=h(d,u,0)},this.setState=function(d,u,p){let x=d.clippingPlanes,v=d.clipIntersection,m=d.clipShadows,f=n.get(d);if(!s||x===null||x.length===0||r&&!m)r?h(null):c();else{let M=r?0:i,T=M*4,w=f.clippingState||null;l.value=w,w=h(x,u,T,p);for(let E=0;E!==T;++E)w[E]=t[E];f.clippingState=w,this.numIntersection=v?this.numPlanes:0,this.numPlanes+=M}};function c(){l.value!==t&&(l.value=t,l.needsUpdate=i>0),e.numPlanes=i,e.numIntersection=0}function h(d,u,p,x){let v=d!==null?d.length:0,m=null;if(v!==0){if(m=l.value,x!==!0||m===null){let f=p+v*4,M=u.matrixWorldInverse;a.getNormalMatrix(M),(m===null||m.length<f)&&(m=new Float32Array(f));for(let T=0,w=p;T!==v;++T,w+=4)o.copy(d[T]).applyMatrix4(M,a),o.normal.toArray(m,w),m[w+3]=o.constant}l.value=m,l.needsUpdate=!0}return e.numPlanes=v,e.numIntersection=0,m}}var rd=256,Lg=3,Ng=20,Ad=256,Td=16,Dg=3,Fg=new D,Ug=new ze,Ca=class n{constructor(e){this._renderer=e,this._cubeSize=0,this._sourceTarget=null,this._cubeMapGenerator=new Ea(e,"PMREM"),this._blurMaterial=null,this._ggxMaterial=null,this._integrationMaterial=null}fromScene(e,t=0,i=.1,s=100,r={}){let{size:o=256,position:a=Fg}=r,l=this._renderer;this._setSize(o);let c=this._allocateTarget(),h=this._getSourceTarget(!0);t>0&&(h.texture.mipmapsAutoUpdate=!1);let d=l.autoClear,u=l.autoClearColor,p=l.autoClearDepth,x=l.autoClearStencil,v=e.background;l.autoClear=!0,l.autoClearColor=!0,l.autoClearDepth=!0,l.autoClearStencil=!0,v===null&&(e.background=l.getClearColor(Ug));let m=new ys(i,s,h);return m.position.copy(a),m.update(l,e),l.autoClear=d,l.autoClearColor=u,l.autoClearDepth=p,l.autoClearStencil=x,e.background=v,t>0&&(h.texture.mipmapsAutoUpdate=!0,this._blur(c,t)),this._applyPMREM(c),c}fromEquirectangular(e,t=null){return this._fromTexture(e,t)}fromCubemap(e,t=null){return this._fromTexture(e,t)}compileCubemapShader(){this._cubeMapGenerator.compileCubemapShader()}compileEquirectangularShader(){this._cubeMapGenerator.compileEquirectangularShader()}dispose(){this._sourceTarget!==null&&this._sourceTarget.dispose(),this._blurMaterial!==null&&this._blurMaterial.dispose(),this._ggxMaterial!==null&&this._ggxMaterial.dispose(),this._integrationMaterial!==null&&this._integrationMaterial.dispose(),this._cubeMapGenerator.dispose()}static lodToRoughness(e,t){return t>0?1-Math.sqrt(1-e/t):0}_setSize(e){this._cubeSize=Math.max(rd,wa(e))}_fromTexture(e,t){e.mapping===hi||e.mapping===Ri?this._setSize(e.image.length===0?rd:e.image[0].width||e.image[0].image.width):this._setSize(e.image.width/4);let i=t||this._allocateTarget();return this._cubeMapGenerator.fromTexture(e,this._getSourceTarget()),this._applyPMREM(i),i}_allocateTarget(){let e=this._cubeSize,t=Ra(e,!1,!1),i=Math.log2(e)-Lg;for(let s=0;s<=i;s++)t.texture.mipmaps.push({width:e>>s,height:e>>s});return t.texture.name="PMREM",t.texture.isPMREMTexture=!0,t}_getSourceTarget(e=!1){let t=this._cubeSize,i=this._sourceTarget;return(i===null||i.width!==t||e&&i.depthBuffer===!1)&&(i!==null&&i.dispose(),this._sourceTarget=Ra(t,!0,e)),this._sourceTarget}_applyPMREM(e){this._ggxMaterial===null&&(this._ggxMaterial=Og(),this._integrationMaterial=Bg());let t=this._cubeSize,i=e.texture.mipmaps.length-1,s=this._ggxMaterial.uniforms;s.envMap.value=this._sourceTarget.texture;let r=this._integrationMaterial.uniforms;r.envMap.value=this._sourceTarget.texture,r.sourceLod.value=Math.log2(t/Td);for(let o=0;o<=i;o++){let a=n.lodToRoughness(o,i);if(o>i-Dg)r.roughness.value=a,this._cubeMapGenerator.render(e,o,this._integrationMaterial);else{let l=a>0?Math.log2(t)+.5*Math.log2(6/(Ad*Math.pow(a,4)))+.5:0;s.roughness.value=a,s.lodBias.value=l,this._cubeMapGenerator.render(e,o,this._ggxMaterial)}}}_blur(e,t){this._blurMaterial===null&&(this._blurMaterial=zg());let i=this._blurMaterial,s=i.uniforms,r=this._sourceTarget;s.sigma.value=Math.min(t,Math.PI)/Math.SQRT2,s.envMap.value=r.texture,this._cubeMapGenerator.render(e,0,i),s.envMap.value=e.texture,this._cubeMapGenerator.render(r,0,i)}};function Og(){return Ts("PMREMGGXConvolution",{envMap:{value:null},roughness:{value:0},lodBias:{value:0}},`

		#define GGX_SAMPLES ${Ad}u

		varying vec3 vWorldDirection;

		uniform samplerCube envMap;
		uniform float roughness;
		uniform float lodBias;

		#include <common>

		// Van der Corput radical inverse
		float radicalInverse_VdC( uint bits ) {

			bits = ( bits << 16u ) | ( bits >> 16u );
			bits = ( ( bits & 0x55555555u ) << 1u ) | ( ( bits & 0xAAAAAAAAu ) >> 1u );
			bits = ( ( bits & 0x33333333u ) << 2u ) | ( ( bits & 0xCCCCCCCCu ) >> 2u );
			bits = ( ( bits & 0x0F0F0F0Fu ) << 4u ) | ( ( bits & 0xF0F0F0F0u ) >> 4u );
			bits = ( ( bits & 0x00FF00FFu ) << 8u ) | ( ( bits & 0xFF00FF00u ) >> 8u );
			return float( bits ) * 2.3283064365386963e-10; // / 0x100000000

		}

		// Hammersley sequence
		vec2 hammersley( uint i, uint N ) {

			return vec2( float( i ) / float( N ), radicalInverse_VdC( i ) );

		}

		void main() {

			vec3 N = normalize( vWorldDirection );

			// For very low roughness, just sample the environment directly
			if ( roughness < 0.001 ) {

				gl_FragColor = vec4( textureLod( envMap, N, 0.0 ).rgb, 1.0 );
				return;

			}

			float alpha = roughness * roughness;
			float alpha2 = alpha * alpha;

			// Tangent space basis for VNDF sampling
			vec3 up = abs( N.z ) < 0.999 ? vec3( 0.0, 0.0, 1.0 ) : vec3( 1.0, 0.0, 0.0 );
			vec3 tangent = normalize( cross( up, N ) );
			vec3 bitangent = cross( N, tangent );

			vec3 prefilteredColor = vec3( 0.0 );
			float totalWeight = 0.0;

			for ( uint i = 0u; i < GGX_SAMPLES; i ++ ) {

				vec2 Xi = hammersley( i, GGX_SAMPLES );

				// With V = N, sample the reflected direction directly.
				float invQ = 1.0 / ( 1.0 - Xi.x + alpha2 * Xi.x );
				float NdotL = ( 1.0 - Xi.x - alpha2 * Xi.x ) * invQ;

				if ( NdotL > 0.0 ) {

					float phi = 2.0 * PI * Xi.y;
					float sinTheta = 2.0 * alpha * sqrt( Xi.x * ( 1.0 - Xi.x ) ) * invQ;
					vec3 L = N * NdotL + ( tangent * cos( phi ) + bitangent * sin( phi ) ) * sinTheta;

					// Match the source mip to the sample's solid angle. The terms
					// independent of the sample are precomputed in lodBias.
					float d = alpha2 * invQ;
					float lod = max( log2( d ) + lodBias, 0.0 );

					// Weight by NdotL for the split-sum approximation
					prefilteredColor += textureLod( envMap, L, lod ).rgb * NdotL;
					totalWeight += NdotL;

				}

			}

			gl_FragColor = vec4( prefilteredColor / totalWeight, 1.0 );

		}
	`)}function Bg(){return Ts("PMREMGGXIntegration",{envMap:{value:null},roughness:{value:0},sourceLod:{value:0},sourceSize:{value:Td}},`

		varying vec3 vWorldDirection;

		uniform samplerCube envMap;
		uniform float roughness;
		uniform float sourceLod;
		uniform int sourceSize;

		void main() {

			vec3 N = normalize( vWorldDirection );

			float alpha = roughness * roughness;
			float alpha2 = alpha * alpha;

			float texelSize = 2.0 / float( sourceSize );

			vec3 prefilteredColor = vec3( 0.0 );
			float totalWeight = 0.0;

			// Pair opposite texels: only the one in N's hemisphere contributes.
			for ( int face = 0; face < 3; face ++ ) {

				for ( int y = 0; y < sourceSize; y ++ ) {

					for ( int x = 0; x < sourceSize; x ++ ) {

						vec2 uv = ( vec2( x, y ) + 0.5 ) * texelSize - 1.0;
						vec3 texelDirection = face == 0 ? vec3( 1.0, uv ) : ( face == 1 ? vec3( uv.x, 1.0, uv.y ) : vec3( uv, 1.0 ) );

						float invDistance = inversesqrt( 1.0 + dot( uv, uv ) );
						float NdotL = dot( N, texelDirection );
						texelDirection *= NdotL < 0.0 ? - 1.0 : 1.0;
						NdotL = abs( NdotL ) * invDistance;

						// With V = N, NdotH squared is ( 1 + NdotL ) / 2. Common factors
						// in the GGX distribution and texel solid angle cancel when normalized.
						float d = 1.0 + alpha2 + ( alpha2 - 1.0 ) * NdotL;
						float weight = NdotL * invDistance * invDistance * invDistance / ( d * d );

						prefilteredColor += textureLod( envMap, texelDirection, sourceLod ).rgb * weight;
						totalWeight += weight;

					}

				}

			}

			gl_FragColor = vec4( prefilteredColor / totalWeight, 1.0 );

		}
	`)}function zg(){return Ts("PMREMSphericalGaussianBlur",{envMap:{value:null},sigma:{value:0}},`

		#define SAMPLES ${Ng}
		#define GOLDEN_ANGLE 2.39996322973

		varying vec3 vWorldDirection;

		uniform samplerCube envMap;
		uniform float sigma;

		#include <common>

		void main() {

			vec3 outputDirection = normalize( vWorldDirection );

			vec3 up = abs( outputDirection.z ) < 0.999 ? vec3( 0.0, 0.0, 1.0 ) : vec3( 1.0, 0.0, 0.0 );
			vec3 tangent = normalize( cross( up, outputDirection ) );
			vec3 bitangent = cross( outputDirection, tangent );

			// Truncate the kernel at three standard deviations or at the antipode.
			float thetaMax = min( 3.0 * sigma, PI );
			float truncation = 1.0 - exp( - 0.5 * thetaMax * thetaMax / ( sigma * sigma ) );

			vec3 accumColor = vec3( 0.0 );
			float accumWeight = 0.0;

			for ( int i = 0; i < SAMPLES; i ++ ) {

				// Stratified inverse-CDF sampling of the Gaussian, placed on a golden-angle spiral.
				float stratum = ( float( i ) + 0.5 ) / float( SAMPLES );
				float theta = sigma * sqrt( - 2.0 * log( 1.0 - stratum * truncation ) );
				float phi = float( i ) * GOLDEN_ANGLE;

				vec3 offset = cos( phi ) * tangent + sin( phi ) * bitangent;
				vec3 sampleDirection = cos( theta ) * outputDirection + sin( theta ) * offset;

				// Correct the planar sample density to solid angle.
				float weight = sin( theta ) / theta;

				accumColor += weight * textureLod( envMap, sampleDirection, 0.0 ).rgb;
				accumWeight += weight;

			}

			gl_FragColor = vec4( accumColor / accumWeight, 1.0 );

		}
	`)}function Gg(n){let e=new WeakMap,t=new WeakMap,i=null;function s(u,p=!1){return u==null?null:p?o(u):r(u)}function r(u){if(u&&u.isTexture){let p=u.mapping;if(p===fr||p===pr)if(e.has(u)){let x=e.get(u).texture;return a(x,u.mapping)}else{let x=u.image;if(x&&x.height>0){let v=new wr(x.height);return v.fromEquirectangularTexture(n,u),e.set(u,v),u.addEventListener("dispose",c),a(v.texture,u.mapping)}else return null}}return u}function o(u){if(u&&u.isTexture&&u.isPMREMTexture!==!0){let p=u.mapping,x=p===fr||p===pr,v=p===hi||p===Ri;if(x||v){let m=t.get(u),f=m!==void 0?m.texture.pmremVersion:0;if(u.isRenderTargetTexture&&u.pmremVersion!==f)return i===null&&(i=new Ca(n)),m=x?i.fromEquirectangular(u,m):i.fromCubemap(u,m),m.texture.pmremVersion=u.pmremVersion,t.set(u,m),m.texture;if(m!==void 0)return m.texture;{let M=u.image;return x&&M&&M.height>0||v&&M&&l(M)?(i===null&&(i=new Ca(n)),m=x?i.fromEquirectangular(u):i.fromCubemap(u),m.texture.pmremVersion=u.pmremVersion,t.set(u,m),u.addEventListener("dispose",h),m.texture):null}}}return u}function a(u,p){return p===fr?u.mapping=hi:p===pr&&(u.mapping=Ri),u}function l(u){let p=0,x=6;for(let v=0;v<x;v++)u[v]!==void 0&&p++;return p===x}function c(u){let p=u.target;p.removeEventListener("dispose",c);let x=e.get(p);x!==void 0&&(e.delete(p),x.dispose())}function h(u){let p=u.target;p.removeEventListener("dispose",h);let x=t.get(p);x!==void 0&&(t.delete(p),x.dispose())}function d(){e=new WeakMap,t=new WeakMap,i!==null&&(i.dispose(),i=null)}return{get:s,dispose:d}}function Vg(n){let e={};function t(i){if(e[i]!==void 0)return e[i];let s=n.getExtension(i);return e[i]=s,s}return{has:function(i){return t(i)!==null},init:function(){t("EXT_color_buffer_float"),t("WEBGL_clip_cull_distance"),t("OES_texture_float_linear"),t("EXT_color_buffer_half_float"),t("WEBGL_multisampled_render_to_texture"),t("WEBGL_render_shared_exponent")},get:function(i){let s=t(i);return s===null&&Vn("WebGLRenderer: "+i+" extension not supported."),s}}}function kg(n,e,t,i){let s={},r=new WeakMap,o=new FinalizationRegistry(x=>delete s[x]);function a(x){l(x.target)}function l(x){x.index!==null&&e.remove(x.index);for(let m in x.attributes)e.remove(x.attributes[m]);x.removeEventListener("dispose",a),delete s[x.id],o.unregister(x);let v=r.get(x);v&&(e.remove(v),r.delete(x)),i.releaseStatesOfGeometry(x),x.isInstancedBufferGeometry===!0&&delete x._maxInstanceCount,t.memory.geometries--}function c(x,v){return s[v.id]!==void 0||(v.addEventListener("dispose",a),s[v.id]=new WeakRef(v),o.register(v,v.id,v),t.memory.geometries++),v}function h(x){let v=x.attributes;for(let m in v)e.update(v[m],n.ARRAY_BUFFER)}function d(x){let v=x.index,m=x.attributes.position,f=0;if(m===void 0)return;let M=v!==null?v.count:m.count-1,T=m.count>=65535?ir:nr,w=new T(Math.ceil(M/3)*6,1),E=w.array;if(v!==null){let g=v.array;f=v.version;for(let S=0,I=0;S<M;S+=3){let C=g[S+0],F=g[S+1],k=g[S+2];E[I++]=C,E[I++]=F,E[I++]=F,E[I++]=k,E[I++]=k,E[I++]=C}}else{f=m.version;for(let g=0,S=0;g<M;g+=3){let I=g+0,C=g+1,F=g+2;E[S++]=I,E[S++]=C,E[S++]=C,E[S++]=F,E[S++]=F,E[S++]=I}}w.version=f;let b=r.get(x);b&&e.remove(b),r.set(x,w)}function u(x){let v=r.get(x);if(v){let m=x.index;m!==null&&v.version<m.version&&d(x)}else d(x);return r.get(x)}function p(){for(let x in s){let v=s[x].deref();v!==void 0&&l(v)}}return{get:c,update:h,getWireframeAttribute:u,dispose:p}}function Hg(n,e,t){let i;function s(d){i=d}let r,o;function a(d){r=d.type,o=d.bytesPerElement}function l(d,u){n.drawElements(i,u,r,d*o),t.update(u,i,1)}function c(d,u,p){p!==0&&(n.drawElementsInstanced(i,u,r,d*o,p),t.update(u,i,p))}function h(d,u,p){if(p===0)return;e.get("WEBGL_multi_draw").multiDrawElementsWEBGL(i,u,0,r,d,0,p);let v=0;for(let m=0;m<p;m++)v+=u[m];t.update(v,i,1)}this.setMode=s,this.setIndex=a,this.render=l,this.renderInstances=c,this.renderMultiDraw=h}function Wg(n){let e={geometries:0,textures:0},t={frame:0,calls:0,triangles:0,points:0,lines:0};function i(r,o,a){switch(t.calls++,o){case n.TRIANGLES:t.triangles+=a*(r/3);break;case n.LINES:t.lines+=a*(r/2);break;case n.LINE_STRIP:t.lines+=a*(r-1);break;case n.LINE_LOOP:t.lines+=a*r;break;case n.POINTS:t.points+=a*r;break;default:Pe("WebGLInfo: Unknown draw mode:",o);break}}function s(){t.calls=0,t.triangles=0,t.points=0,t.lines=0}return{memory:e,render:t,programs:null,autoReset:!0,reset:s,update:i}}function Xg(n,e,t){let i=new WeakMap,s=new Ze;function r(o,a,l){let c=o.morphTargetInfluences,h=a.morphAttributes.position||a.morphAttributes.normal||a.morphAttributes.color,d=h!==void 0?h.length:0,u=i.get(a);if(u===void 0||u.count!==d){let I=function(){g.dispose(),i.delete(a),a.removeEventListener("dispose",I)};u!==void 0&&u.texture.dispose();let p=a.morphAttributes.position!==void 0,x=a.morphAttributes.normal!==void 0,v=a.morphAttributes.color!==void 0,m=a.morphAttributes.position||[],f=a.morphAttributes.normal||[],M=a.morphAttributes.color||[],T=0;p===!0&&(T=1),x===!0&&(T=2),v===!0&&(T=3);let w=a.attributes.position.count*T,E=1;w>e.maxTextureSize&&(E=Math.ceil(w/e.maxTextureSize),w=e.maxTextureSize);let b=new Float32Array(w*E*4*d),g=new Qs(b,w,E,d);g.type=Rt,g.needsUpdate=!0;let S=T*4;for(let C=0;C<d;C++){let F=m[C],k=f[C],N=M[C],z=w*E*4*C;for(let H=0;H<F.count;H++){let K=H*S;p===!0&&(s.fromBufferAttribute(F,H),b[z+K+0]=s.x,b[z+K+1]=s.y,b[z+K+2]=s.z,b[z+K+3]=0),x===!0&&(s.fromBufferAttribute(k,H),b[z+K+4]=s.x,b[z+K+5]=s.y,b[z+K+6]=s.z,b[z+K+7]=0),v===!0&&(s.fromBufferAttribute(N,H),b[z+K+8]=s.x,b[z+K+9]=s.y,b[z+K+10]=s.z,b[z+K+11]=N.itemSize===4?s.w:1)}}u={count:d,texture:g,size:new Ne(w,E)},i.set(a,u),a.addEventListener("dispose",I)}if(o.isInstancedMesh===!0&&o.morphTexture!==null)l.getUniforms().setValue(n,"morphTexture",o.morphTexture,t);else{let p=0;for(let v=0;v<c.length;v++)p+=c[v];let x=a.morphTargetsRelative?1:1-p;l.getUniforms().setValue(n,"morphTargetBaseInfluence",x),l.getUniforms().setValue(n,"morphTargetInfluences",c)}l.getUniforms().setValue(n,"morphTargetsTexture",u.texture,t),l.getUniforms().setValue(n,"morphTargetsTextureSize",u.size)}return{update:r}}function qg(n,e,t,i,s){let r=new WeakMap;function o(c){let h=s.render.frame,d=c.geometry,u=e.get(c,d);if(r.get(u)!==h&&(e.update(u),r.set(u,h)),c.isInstancedMesh&&(c.hasEventListener("dispose",l)===!1&&c.addEventListener("dispose",l),r.get(c)!==h&&(t.update(c.instanceMatrix,n.ARRAY_BUFFER),c.instanceColor!==null&&t.update(c.instanceColor,n.ARRAY_BUFFER),r.set(c,h))),c.isSkinnedMesh){let p=c.skeleton;r.get(p)!==h&&(p.update(),r.set(p,h))}return u}function a(){r=new WeakMap}function l(c){let h=c.target;h.removeEventListener("dispose",l),i.releaseStatesOfObject(h),t.remove(h.instanceMatrix),h.instanceColor!==null&&t.remove(h.instanceColor)}return{update:o,dispose:a}}var $g={[rc]:"LINEAR_TONE_MAPPING",[oc]:"REINHARD_TONE_MAPPING",[ac]:"CINEON_TONE_MAPPING",[lc]:"ACES_FILMIC_TONE_MAPPING",[hc]:"AGX_TONE_MAPPING",[uc]:"NEUTRAL_TONE_MAPPING",[cc]:"CUSTOM_TONE_MAPPING"};function Yg(n,e,t,i,s,r){let o=new Et(e,t,{type:n,depthBuffer:s,stencilBuffer:r,samples:i?4:0,storeMultisampledDepthBuffer:!1,storeMultisampledStencilBuffer:!1,resolveDepthBuffer:!1,resolveStencilBuffer:!1}),a=null,l=null,c=null,h=new _n;h.setAttribute("position",new xn([-1,3,0,-1,-1,0,3,-1,0],3)),h.setAttribute("uv",new xn([0,2,0,0,2,0],2));let d=new Ao({uniforms:{tDiffuse:{value:null}},vertexShader:`
			precision highp float;

			uniform mat4 modelViewMatrix;
			uniform mat4 projectionMatrix;

			attribute vec3 position;
			attribute vec2 uv;

			varying vec2 vUv;

			void main() {
				vUv = uv;
				gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
			}`,fragmentShader:`
			precision highp float;

			uniform sampler2D tDiffuse;

			varying vec2 vUv;

			#include <tonemapping_pars_fragment>
			#include <colorspace_pars_fragment>

			void main() {
				gl_FragColor = texture2D( tDiffuse, vUv );

				#ifdef LINEAR_TONE_MAPPING
					gl_FragColor.rgb = LinearToneMapping( gl_FragColor.rgb );
				#elif defined( REINHARD_TONE_MAPPING )
					gl_FragColor.rgb = ReinhardToneMapping( gl_FragColor.rgb );
				#elif defined( CINEON_TONE_MAPPING )
					gl_FragColor.rgb = CineonToneMapping( gl_FragColor.rgb );
				#elif defined( ACES_FILMIC_TONE_MAPPING )
					gl_FragColor.rgb = ACESFilmicToneMapping( gl_FragColor.rgb );
				#elif defined( AGX_TONE_MAPPING )
					gl_FragColor.rgb = AgXToneMapping( gl_FragColor.rgb );
				#elif defined( NEUTRAL_TONE_MAPPING )
					gl_FragColor.rgb = NeutralToneMapping( gl_FragColor.rgb );
				#elif defined( CUSTOM_TONE_MAPPING )
					gl_FragColor.rgb = CustomToneMapping( gl_FragColor.rgb );
				#endif

				#ifdef SRGB_TRANSFER
					gl_FragColor = sRGBTransferOETF( gl_FragColor );
				#endif
			}`,depthTest:!1,depthWrite:!1}),u=new ht(h,d),p=new Xn(-1,1,1,-1,0,1),x=null,v=null,m=!1,f,M=null,T=[],w=!1,E=performance.now();this.setSize=function(b,g){o.setSize(b,g),a!==null&&a.setSize(b,g),l!==null&&l.setSize(b,g);for(let S=0;S<T.length;S++){let I=T[S];I.setSize&&I.setSize(b,g)}},this.setEffects=function(b){T=b,w=T.length>0&&T[0].isRenderPass===!0;let g=o.width,S=o.height;T.length>0&&a===null&&(a=new Et(g,S,{type:Ct,depthBuffer:!1,stencilBuffer:!1}),l=new Et(g,S,{type:Ct,depthBuffer:!1,stencilBuffer:!1}));let I=s===!0&&T.some(C=>C.needsDepthTexture===!0);I!==(o.depthTexture!==null)&&(I===!0&&c===null&&(c=new Dn(g,S),r===!0&&(c.format=qn,c.type=qi)),o.dispose(),o.depthTexture=I?c:null,o.resolveDepthBuffer=I,o.storeMultisampledDepthBuffer=I);for(let C=0;C<T.length;C++){let F=T[C];F.setSize&&F.setSize(g,S),I&&F.needsDepthTexture===!0&&F.setDepthTexture&&F.setDepthTexture(c)}},this.begin=function(b,g){if(m||b.toneMapping===bn&&T.length===0)return!1;if(M=g,g!==null){let S=g.width,I=g.height;(o.width!==S||o.height!==I)&&this.setSize(S,I)}return w===!1&&b.setRenderTarget(o),f=b.toneMapping,b.toneMapping=bn,!0},this.hasRenderPass=function(){return w},this.end=function(b){b.toneMapping=f,m=!0;let g=performance.now(),S=(g-E)/1e3;E=g;let I=o,C=a;for(let F=0;F<T.length;F++){let k=T[F];k.enabled!==!1&&(k.render(b,C,I,S),k.needsSwap!==!1&&(I=C,C=C===a?l:a))}if(x!==b.outputColorSpace||v!==b.toneMapping){x=b.outputColorSpace,v=b.toneMapping,d.defines={},$e.getTransfer(x)===Ke&&(d.defines.SRGB_TRANSFER="");let F=$g[v];F&&(d.defines[F]=""),d.needsUpdate=!0}d.uniforms.tDiffuse.value=I.texture,b.setRenderTarget(M),b.render(u,p),M=null,m=!1},this.isCompositing=function(){return m},this.dispose=function(){o.dispose(),a!==null&&a.dispose(),l!==null&&l.dispose(),c!==null&&c.dispose(),h.dispose(),d.dispose()}}var Ed=new qt,Rd=new Dn(1,1),Cd=new or(1),Pd=new Qs,Id=new xs,Ld=new rr,od=[],ad=[],ld=new Float32Array(16),cd=new Float32Array(9),hd=new Float32Array(4);function Es(n,e,t){let i=n[0];if(i<=0||i>0)return n;let s=e*t,r=od[s];if(r===void 0&&(r=new Float32Array(s),od[s]=r),e!==0){i.toArray(r,0);for(let o=1,a=0;o!==e;++o)a+=t,n[o].toArray(r,a)}return r}function Mt(n,e){if(n.length!==e.length)return!1;for(let t=0,i=n.length;t<i;t++)if(n[t]!==e[t])return!1;return!0}function bt(n,e){for(let t=0,i=e.length;t<i;t++)n[t]=e[t]}function Ia(n,e){let t=ad[e];t===void 0&&(t=new Int32Array(e),ad[e]=t);for(let i=0;i!==e;++i)t[i]=n.allocateTextureUnit();return t}function Zg(n,e){let t=this.cache;t[0]!==e&&(n.uniform1f(this.addr,e),t[0]=e)}function Jg(n,e){let t=this.cache;if(e.x!==void 0)(t[0]!==e.x||t[1]!==e.y)&&(n.uniform2f(this.addr,e.x,e.y),t[0]=e.x,t[1]=e.y);else{if(Mt(t,e))return;n.uniform2fv(this.addr,e),bt(t,e)}}function Kg(n,e){let t=this.cache;if(e.x!==void 0)(t[0]!==e.x||t[1]!==e.y||t[2]!==e.z)&&(n.uniform3f(this.addr,e.x,e.y,e.z),t[0]=e.x,t[1]=e.y,t[2]=e.z);else if(e.r!==void 0)(t[0]!==e.r||t[1]!==e.g||t[2]!==e.b)&&(n.uniform3f(this.addr,e.r,e.g,e.b),t[0]=e.r,t[1]=e.g,t[2]=e.b);else{if(Mt(t,e))return;n.uniform3fv(this.addr,e),bt(t,e)}}function jg(n,e){let t=this.cache;if(e.x!==void 0)(t[0]!==e.x||t[1]!==e.y||t[2]!==e.z||t[3]!==e.w)&&(n.uniform4f(this.addr,e.x,e.y,e.z,e.w),t[0]=e.x,t[1]=e.y,t[2]=e.z,t[3]=e.w);else{if(Mt(t,e))return;n.uniform4fv(this.addr,e),bt(t,e)}}function Qg(n,e){let t=this.cache,i=e.elements;if(i===void 0){if(Mt(t,e))return;n.uniformMatrix2fv(this.addr,!1,e),bt(t,e)}else{if(Mt(t,i))return;hd.set(i),n.uniformMatrix2fv(this.addr,!1,hd),bt(t,i)}}function ex(n,e){let t=this.cache,i=e.elements;if(i===void 0){if(Mt(t,e))return;n.uniformMatrix3fv(this.addr,!1,e),bt(t,e)}else{if(Mt(t,i))return;cd.set(i),n.uniformMatrix3fv(this.addr,!1,cd),bt(t,i)}}function tx(n,e){let t=this.cache,i=e.elements;if(i===void 0){if(Mt(t,e))return;n.uniformMatrix4fv(this.addr,!1,e),bt(t,e)}else{if(Mt(t,i))return;ld.set(i),n.uniformMatrix4fv(this.addr,!1,ld),bt(t,i)}}function nx(n,e){let t=this.cache;e=Number(e),t[0]!==e&&(n.uniform1i(this.addr,e),t[0]=e)}function ix(n,e){let t=this.cache;if(e.x!==void 0)(t[0]!==e.x||t[1]!==e.y)&&(n.uniform2i(this.addr,e.x,e.y),t[0]=e.x,t[1]=e.y);else{if(Mt(t,e))return;n.uniform2iv(this.addr,e),bt(t,e)}}function sx(n,e){let t=this.cache;if(e.x!==void 0)(t[0]!==e.x||t[1]!==e.y||t[2]!==e.z)&&(n.uniform3i(this.addr,e.x,e.y,e.z),t[0]=e.x,t[1]=e.y,t[2]=e.z);else{if(Mt(t,e))return;n.uniform3iv(this.addr,e),bt(t,e)}}function rx(n,e){let t=this.cache;if(e.x!==void 0)(t[0]!==e.x||t[1]!==e.y||t[2]!==e.z||t[3]!==e.w)&&(n.uniform4i(this.addr,e.x,e.y,e.z,e.w),t[0]=e.x,t[1]=e.y,t[2]=e.z,t[3]=e.w);else{if(Mt(t,e))return;n.uniform4iv(this.addr,e),bt(t,e)}}function ox(n,e){let t=this.cache;t[0]!==e&&(n.uniform1ui(this.addr,e),t[0]=e)}function ax(n,e){let t=this.cache;if(e.x!==void 0)(t[0]!==e.x||t[1]!==e.y)&&(n.uniform2ui(this.addr,e.x,e.y),t[0]=e.x,t[1]=e.y);else{if(Mt(t,e))return;n.uniform2uiv(this.addr,e),bt(t,e)}}function lx(n,e){let t=this.cache;if(e.x!==void 0)(t[0]!==e.x||t[1]!==e.y||t[2]!==e.z)&&(n.uniform3ui(this.addr,e.x,e.y,e.z),t[0]=e.x,t[1]=e.y,t[2]=e.z);else{if(Mt(t,e))return;n.uniform3uiv(this.addr,e),bt(t,e)}}function cx(n,e){let t=this.cache;if(e.x!==void 0)(t[0]!==e.x||t[1]!==e.y||t[2]!==e.z||t[3]!==e.w)&&(n.uniform4ui(this.addr,e.x,e.y,e.z,e.w),t[0]=e.x,t[1]=e.y,t[2]=e.z,t[3]=e.w);else{if(Mt(t,e))return;n.uniform4uiv(this.addr,e),bt(t,e)}}function La(n){return n.version===0&&(n.compareFunction=bc,n.needsUpdate=!0),n}function hx(n,e,t){let i=this.cache,s=t.allocateTextureUnit();i[0]!==s&&(n.uniform1i(this.addr,s),i[0]=s);let r;this.type===n.SAMPLER_2D_SHADOW?r=La(Rd):r=Ed,t.setTexture2D(e||r,s)}function ux(n,e,t){let i=this.cache,s=t.allocateTextureUnit();i[0]!==s&&(n.uniform1i(this.addr,s),i[0]=s),t.setTexture3D(e||Id,s)}function dx(n,e,t){let i=this.cache,s=t.allocateTextureUnit();i[0]!==s&&(n.uniform1i(this.addr,s),i[0]=s);let r;this.type===n.SAMPLER_CUBE_SHADOW?r=La(Cd):r=Ld,t.setTextureCube(e||r,s)}function fx(n,e,t){let i=this.cache,s=t.allocateTextureUnit();i[0]!==s&&(n.uniform1i(this.addr,s),i[0]=s),t.setTexture2DArray(e||Pd,s)}function px(n){switch(n){case 5126:return Zg;case 35664:return Jg;case 35665:return Kg;case 35666:return jg;case 35674:return Qg;case 35675:return ex;case 35676:return tx;case 5124:case 35670:return nx;case 35667:case 35671:return ix;case 35668:case 35672:return sx;case 35669:case 35673:return rx;case 5125:return ox;case 36294:return ax;case 36295:return lx;case 36296:return cx;case 35678:case 36198:case 36298:case 36306:case 35682:return hx;case 35679:case 36299:case 36307:return ux;case 35680:case 36300:case 36308:case 36293:return dx;case 36289:case 36303:case 36311:case 36292:return fx}}function mx(n,e){n.uniform1fv(this.addr,e)}function gx(n,e){let t=Es(e,this.size,2);n.uniform2fv(this.addr,t)}function xx(n,e){let t=Es(e,this.size,3);n.uniform3fv(this.addr,t)}function vx(n,e){let t=Es(e,this.size,4);n.uniform4fv(this.addr,t)}function _x(n,e){let t=Es(e,this.size,4);n.uniformMatrix2fv(this.addr,!1,t)}function yx(n,e){let t=Es(e,this.size,9);n.uniformMatrix3fv(this.addr,!1,t)}function Mx(n,e){let t=Es(e,this.size,16);n.uniformMatrix4fv(this.addr,!1,t)}function bx(n,e){n.uniform1iv(this.addr,e)}function Sx(n,e){n.uniform2iv(this.addr,e)}function wx(n,e){n.uniform3iv(this.addr,e)}function Ax(n,e){n.uniform4iv(this.addr,e)}function Tx(n,e){n.uniform1uiv(this.addr,e)}function Ex(n,e){n.uniform2uiv(this.addr,e)}function Rx(n,e){n.uniform3uiv(this.addr,e)}function Cx(n,e){n.uniform4uiv(this.addr,e)}function Px(n,e,t){let i=this.cache,s=e.length,r=Ia(t,s);Mt(i,r)||(n.uniform1iv(this.addr,r),bt(i,r));let o;this.type===n.SAMPLER_2D_SHADOW?o=La(Rd):o=Ed;for(let a=0;a!==s;++a)t.setTexture2D(e[a]||o,r[a])}function Ix(n,e,t){let i=this.cache,s=e.length,r=Ia(t,s);Mt(i,r)||(n.uniform1iv(this.addr,r),bt(i,r));for(let o=0;o!==s;++o)t.setTexture3D(e[o]||Id,r[o])}function Lx(n,e,t){let i=this.cache,s=e.length,r=Ia(t,s);Mt(i,r)||(n.uniform1iv(this.addr,r),bt(i,r));let o;this.type===n.SAMPLER_CUBE_SHADOW?o=La(Cd):o=Ld;for(let a=0;a!==s;++a)t.setTextureCube(e[a]||o,r[a])}function Nx(n,e,t){let i=this.cache,s=e.length,r=Ia(t,s);Mt(i,r)||(n.uniform1iv(this.addr,r),bt(i,r));for(let o=0;o!==s;++o)t.setTexture2DArray(e[o]||Pd,r[o])}function Dx(n){switch(n){case 5126:return mx;case 35664:return gx;case 35665:return xx;case 35666:return vx;case 35674:return _x;case 35675:return yx;case 35676:return Mx;case 5124:case 35670:return bx;case 35667:case 35671:return Sx;case 35668:case 35672:return wx;case 35669:case 35673:return Ax;case 5125:return Tx;case 36294:return Ex;case 36295:return Rx;case 36296:return Cx;case 35678:case 36198:case 36298:case 36306:case 35682:return Px;case 35679:case 36299:case 36307:return Ix;case 35680:case 36300:case 36308:case 36293:return Lx;case 36289:case 36303:case 36311:case 36292:return Nx}}var Nc=class{constructor(e,t,i){this.id=e,this.addr=i,this.cache=[],this.type=t.type,this.setValue=px(t.type)}},Dc=class{constructor(e,t,i){this.id=e,this.addr=i,this.cache=[],this.type=t.type,this.size=t.size,this.setValue=Dx(t.type)}},Fc=class{constructor(e){this.id=e,this.seq=[],this.map={}}setValue(e,t,i){let s=this.seq;for(let r=0,o=s.length;r!==o;++r){let a=s[r];a.setValue(e,t[a.id],i)}}},Pc=/(\w+)(\])?(\[|\.)?/g;function ud(n,e){n.seq.push(e),n.map[e.id]=e}function Fx(n,e,t){let i=n.name,s=i.length;for(Pc.lastIndex=0;;){let r=Pc.exec(i),o=Pc.lastIndex,a=r[1],l=r[2]==="]",c=r[3];if(l&&(a=a|0),c===void 0||c==="["&&o+2===s){ud(t,c===void 0?new Nc(a,n,e):new Dc(a,n,e));break}else{let d=t.map[a];d===void 0&&(d=new Fc(a),ud(t,d)),t=d}}}var As=class{constructor(e,t){this.seq=[],this.map={};let i=e.getProgramParameter(t,e.ACTIVE_UNIFORMS);for(let o=0;o<i;++o){let a=e.getActiveUniform(t,o),l=e.getUniformLocation(t,a.name);Fx(a,l,this)}let s=[],r=[];for(let o of this.seq)o.type===e.SAMPLER_2D_SHADOW||o.type===e.SAMPLER_CUBE_SHADOW||o.type===e.SAMPLER_2D_ARRAY_SHADOW?s.push(o):r.push(o);s.length>0&&(this.seq=s.concat(r))}setValue(e,t,i,s){let r=this.map[t];r!==void 0&&r.setValue(e,i,s)}setOptional(e,t,i){let s=t[i];s!==void 0&&this.setValue(e,i,s)}static upload(e,t,i,s){for(let r=0,o=t.length;r!==o;++r){let a=t[r],l=i[a.id];l.needsUpdate!==!1&&a.setValue(e,l.value,s)}}static seqWithValue(e,t){let i=[];for(let s=0,r=e.length;s!==r;++s){let o=e[s];o.id in t&&i.push(o)}return i}};function dd(n,e,t){let i=n.createShader(e);return n.shaderSource(i,t),n.compileShader(i),i}var Ux=37297,Ox=0;function Bx(n,e){let t=n.split(`
`),i=[],s=Math.max(e-6,0),r=Math.min(e+6,t.length);for(let o=s;o<r;o++){let a=o+1;i.push(`${a===e?">":" "} ${a}: ${t[o]}`)}return i.join(`
`)}var fd=new De;function zx(n){$e._getMatrix(fd,$e.workingColorSpace,n);let e=`mat3( ${fd.elements.map(t=>t.toFixed(4))} )`;switch($e.getTransfer(n)){case Ks:return[e,"LinearTransferOETF"];case Ke:return[e,"sRGBTransferOETF"];default:return Ie("WebGLProgram: Unsupported color space: ",n),[e,"LinearTransferOETF"]}}function pd(n,e,t){let i=n.getShaderParameter(e,n.COMPILE_STATUS),r=(n.getShaderInfoLog(e)||"").trim();if(i&&r==="")return"";let o=/ERROR: 0:(\d+)/.exec(r);if(o){let a=parseInt(o[1]);return t.toUpperCase()+`

`+r+`

`+Bx(n.getShaderSource(e),a)}else return r}function Gx(n,e){let t=zx(e);return[`vec4 ${n}( vec4 value ) {`,`	return ${t[1]}( vec4( ${t[0]} * value.rgb, value.a ) );`,"}"].join(`
`)}var Vx={[rc]:"Linear",[oc]:"Reinhard",[ac]:"Cineon",[lc]:"ACESFilmic",[hc]:"AgX",[uc]:"Neutral",[cc]:"Custom"};function kx(n,e){let t=Vx[e];return t===void 0?(Ie("WebGLProgram: Unsupported toneMapping:",e),"vec3 "+n+"( vec3 color ) { return LinearToneMapping( color ); }"):"vec3 "+n+"( vec3 color ) { return "+t+"ToneMapping( color ); }"}var Ta=new D;function Hx(){$e.getLuminanceCoefficients(Ta);let n=Ta.x.toFixed(4),e=Ta.y.toFixed(4),t=Ta.z.toFixed(4);return["float luminance( const in vec3 rgb ) {",`	const vec3 weights = vec3( ${n}, ${e}, ${t} );`,"	return dot( weights, rgb );","}"].join(`
`)}function Wx(n){return[n.extensionClipCullDistance?"#extension GL_ANGLE_clip_cull_distance : require":"",n.extensionMultiDraw?"#extension GL_ANGLE_multi_draw : require":""].filter(Sr).join(`
`)}function Xx(n){let e=[];for(let t in n){let i=n[t];i!==!1&&e.push("#define "+t+" "+i)}return e.join(`
`)}function qx(n,e){let t={},i=n.getProgramParameter(e,n.ACTIVE_ATTRIBUTES);for(let s=0;s<i;s++){let r=n.getActiveAttrib(e,s),o=r.name,a=1;r.type===n.FLOAT_MAT2&&(a=2),r.type===n.FLOAT_MAT3&&(a=3),r.type===n.FLOAT_MAT4&&(a=4),t[o]={type:r.type,location:n.getAttribLocation(e,o),locationSize:a}}return t}function Sr(n){return n!==""}function md(n,e){let t=e.numSpotLightShadows+e.numSpotLightMaps-e.numSpotLightShadowsWithMaps;return n.replace(/NUM_SUN_LIGHTS/g,e.numSunLights).replace(/NUM_DIR_LIGHTS/g,e.numDirLights).replace(/NUM_SPOT_LIGHTS/g,e.numSpotLights).replace(/NUM_SPOT_LIGHT_MAPS/g,e.numSpotLightMaps).replace(/NUM_SPOT_LIGHT_COORDS/g,t).replace(/NUM_RECT_AREA_LIGHTS/g,e.numRectAreaLights).replace(/NUM_POINT_LIGHTS/g,e.numPointLights).replace(/NUM_HEMI_LIGHTS/g,e.numHemiLights).replace(/NUM_SUN_LIGHT_SHADOWS/g,e.numSunLightShadows).replace(/NUM_DIR_LIGHT_SHADOWS/g,e.numDirLightShadows).replace(/NUM_SPOT_LIGHT_SHADOWS_WITH_MAPS/g,e.numSpotLightShadowsWithMaps).replace(/NUM_SPOT_LIGHT_SHADOWS/g,e.numSpotLightShadows).replace(/NUM_POINT_LIGHT_SHADOWS/g,e.numPointLightShadows).replace(/NUM_LIGHT_PROBE_GRIDS/g,e.numLightProbeGrids)}function gd(n,e){return n.replace(/NUM_CLIPPING_PLANES/g,e.numClippingPlanes).replace(/UNION_CLIPPING_PLANES/g,e.numClippingPlanes-e.numClipIntersection)}var $x=/^[ \t]*#include +<([\w\d./]+)>/gm;function Uc(n){return n.replace($x,Yx)}function Yx(n,e){let t=Ve[e];if(t===void 0)throw new Error("THREE.WebGLProgram: Can not resolve #include <"+e+">");return Uc(t)}var Zx=/#pragma unroll_loop_start\s+for\s*\(\s*int\s+i\s*=\s*(\d+)\s*;\s*i\s*<\s*(\d+)\s*;\s*i\s*\+\+\s*\)\s*{([\s\S]+?)}\s+#pragma unroll_loop_end/g;function xd(n){return n.replace(Zx,Jx)}function Jx(n,e,t,i){let s="";for(let r=parseInt(e);r<parseInt(t);r++)s+=i.replace(/\[\s*i\s*\]/g,"[ "+r+" ]").replace(/UNROLLED_LOOP_INDEX/g,r);return s}function vd(n){let e=`precision ${n.precision} float;
	precision ${n.precision} int;
	precision ${n.precision} sampler2D;
	precision ${n.precision} samplerCube;
	precision ${n.precision} sampler3D;
	precision ${n.precision} sampler2DArray;
	precision ${n.precision} sampler2DShadow;
	precision ${n.precision} samplerCubeShadow;
	precision ${n.precision} sampler2DArrayShadow;
	precision ${n.precision} isampler2D;
	precision ${n.precision} isampler3D;
	precision ${n.precision} isamplerCube;
	precision ${n.precision} isampler2DArray;
	precision ${n.precision} usampler2D;
	precision ${n.precision} usampler3D;
	precision ${n.precision} usamplerCube;
	precision ${n.precision} usampler2DArray;
	`;return n.precision==="highp"?e+=`
#define HIGH_PRECISION`:n.precision==="mediump"?e+=`
#define MEDIUM_PRECISION`:n.precision==="lowp"&&(e+=`
#define LOW_PRECISION`),e}var Kx={[Xi]:"SHADOWMAP_TYPE_PCF",[bs]:"SHADOWMAP_TYPE_VSM"};function jx(n){return Kx[n.shadowMapType]||"SHADOWMAP_TYPE_BASIC"}var Qx={[Ri]:"ENVMAP_MODE_REFRACTION"};function ev(n){return n.envMap===!1?"ENVMAP_MODE_REFLECTION":Qx[n.envMapMode]||"ENVMAP_MODE_REFLECTION"}var tv={[zo]:"ENVMAP_BLENDING_MULTIPLY",[Uu]:"ENVMAP_BLENDING_MIX",[Ou]:"ENVMAP_BLENDING_ADD"};function nv(n){return n.envMap===!1?"ENVMAP_BLENDING_NONE":tv[n.combine]||"ENVMAP_BLENDING_NONE"}function iv(n,e,t,i){let s=n.getContext(),r=t.defines,o=t.vertexShader,a=t.fragmentShader,l=jx(t),c=t.envMapPMREM===!0?"ENVMAP_TYPE_PMREM":"ENVMAP_TYPE_CUBE",h=ev(t),d=nv(t),u=Wx(t),p=Xx(r),x=s.createProgram(),v,m,f=t.glslVersion?"#version "+t.glslVersion+`
`:"";t.isRawShaderMaterial?(v=["#define SHADER_TYPE "+t.shaderType,"#define SHADER_NAME "+t.shaderName,p].filter(Sr).join(`
`),v.length>0&&(v+=`
`),m=["#define SHADER_TYPE "+t.shaderType,"#define SHADER_NAME "+t.shaderName,p].filter(Sr).join(`
`),m.length>0&&(m+=`
`)):(v=[vd(t),"#define SHADER_TYPE "+t.shaderType,"#define SHADER_NAME "+t.shaderName,p,t.extensionClipCullDistance?"#define USE_CLIP_DISTANCE":"",t.batching?"#define USE_BATCHING":"",t.batchingColor?"#define USE_BATCHING_COLOR":"",t.instancing?"#define USE_INSTANCING":"",t.instancingColor?"#define USE_INSTANCING_COLOR":"",t.instancingMorph?"#define USE_INSTANCING_MORPH":"",t.useFog&&t.fog?"#define USE_FOG":"",t.useFog&&t.fogExp2?"#define FOG_EXP2":"",t.map?"#define USE_MAP":"",t.envMap?"#define USE_ENVMAP":"",t.envMap?"#define "+h:"",t.lightMap?"#define USE_LIGHTMAP":"",t.aoMap?"#define USE_AOMAP":"",t.bumpMap?"#define USE_BUMPMAP":"",t.normalMap?"#define USE_NORMALMAP":"",t.normalMapObjectSpace?"#define USE_NORMALMAP_OBJECTSPACE":"",t.normalMapTangentSpace?"#define USE_NORMALMAP_TANGENTSPACE":"",t.displacementMap?"#define USE_DISPLACEMENTMAP":"",t.emissiveMap?"#define USE_EMISSIVEMAP":"",t.anisotropy?"#define USE_ANISOTROPY":"",t.anisotropyMap?"#define USE_ANISOTROPYMAP":"",t.clearcoatMap?"#define USE_CLEARCOATMAP":"",t.clearcoatRoughnessMap?"#define USE_CLEARCOAT_ROUGHNESSMAP":"",t.clearcoatNormalMap?"#define USE_CLEARCOAT_NORMALMAP":"",t.diffuseRoughnessMap?"#define USE_DIFFUSE_ROUGHNESSMAP":"",t.iridescenceMap?"#define USE_IRIDESCENCEMAP":"",t.iridescenceThicknessMap?"#define USE_IRIDESCENCE_THICKNESSMAP":"",t.specularMap?"#define USE_SPECULARMAP":"",t.specularColorMap?"#define USE_SPECULAR_COLORMAP":"",t.specularIntensityMap?"#define USE_SPECULAR_INTENSITYMAP":"",t.roughnessMap?"#define USE_ROUGHNESSMAP":"",t.metalnessMap?"#define USE_METALNESSMAP":"",t.alphaMap?"#define USE_ALPHAMAP":"",t.alphaHash?"#define USE_ALPHAHASH":"",t.transmission?"#define USE_TRANSMISSION":"",t.transmissionMap?"#define USE_TRANSMISSIONMAP":"",t.thicknessMap?"#define USE_THICKNESSMAP":"",t.sheenColorMap?"#define USE_SHEEN_COLORMAP":"",t.sheenRoughnessMap?"#define USE_SHEEN_ROUGHNESSMAP":"",t.mapUv?"#define MAP_UV "+t.mapUv:"",t.alphaMapUv?"#define ALPHAMAP_UV "+t.alphaMapUv:"",t.lightMapUv?"#define LIGHTMAP_UV "+t.lightMapUv:"",t.aoMapUv?"#define AOMAP_UV "+t.aoMapUv:"",t.emissiveMapUv?"#define EMISSIVEMAP_UV "+t.emissiveMapUv:"",t.bumpMapUv?"#define BUMPMAP_UV "+t.bumpMapUv:"",t.normalMapUv?"#define NORMALMAP_UV "+t.normalMapUv:"",t.displacementMapUv?"#define DISPLACEMENTMAP_UV "+t.displacementMapUv:"",t.metalnessMapUv?"#define METALNESSMAP_UV "+t.metalnessMapUv:"",t.roughnessMapUv?"#define ROUGHNESSMAP_UV "+t.roughnessMapUv:"",t.anisotropyMapUv?"#define ANISOTROPYMAP_UV "+t.anisotropyMapUv:"",t.clearcoatMapUv?"#define CLEARCOATMAP_UV "+t.clearcoatMapUv:"",t.clearcoatNormalMapUv?"#define CLEARCOAT_NORMALMAP_UV "+t.clearcoatNormalMapUv:"",t.clearcoatRoughnessMapUv?"#define CLEARCOAT_ROUGHNESSMAP_UV "+t.clearcoatRoughnessMapUv:"",t.diffuseRoughnessMapUv?"#define DIFFUSE_ROUGHNESSMAP_UV "+t.diffuseRoughnessMapUv:"",t.iridescenceMapUv?"#define IRIDESCENCEMAP_UV "+t.iridescenceMapUv:"",t.iridescenceThicknessMapUv?"#define IRIDESCENCE_THICKNESSMAP_UV "+t.iridescenceThicknessMapUv:"",t.sheenColorMapUv?"#define SHEEN_COLORMAP_UV "+t.sheenColorMapUv:"",t.sheenRoughnessMapUv?"#define SHEEN_ROUGHNESSMAP_UV "+t.sheenRoughnessMapUv:"",t.specularMapUv?"#define SPECULARMAP_UV "+t.specularMapUv:"",t.specularColorMapUv?"#define SPECULAR_COLORMAP_UV "+t.specularColorMapUv:"",t.specularIntensityMapUv?"#define SPECULAR_INTENSITYMAP_UV "+t.specularIntensityMapUv:"",t.transmissionMapUv?"#define TRANSMISSIONMAP_UV "+t.transmissionMapUv:"",t.thicknessMapUv?"#define THICKNESSMAP_UV "+t.thicknessMapUv:"",t.vertexTangents&&t.flatShading===!1?"#define USE_TANGENT":"",t.vertexNormals?"#define HAS_NORMAL":"",t.vertexColors?"#define USE_COLOR":"",t.vertexAlphas?"#define USE_COLOR_ALPHA":"",t.vertexUv1s?"#define USE_UV1":"",t.vertexUv2s?"#define USE_UV2":"",t.vertexUv3s?"#define USE_UV3":"",t.pointsUvs?"#define USE_POINTS_UV":"",t.flatShading?"#define FLAT_SHADED":"",t.skinning?"#define USE_SKINNING":"",t.morphTargets?"#define USE_MORPHTARGETS":"",t.morphNormals&&t.flatShading===!1?"#define USE_MORPHNORMALS":"",t.morphColors?"#define USE_MORPHCOLORS":"",t.morphTargetsCount>0?"#define MORPHTARGETS_TEXTURE_STRIDE "+t.morphTextureStride:"",t.morphTargetsCount>0?"#define MORPHTARGETS_COUNT "+t.morphTargetsCount:"",t.doubleSided?"#define DOUBLE_SIDED":"",t.flipSided?"#define FLIP_SIDED":"",t.shadowMapEnabled?"#define USE_SHADOWMAP":"",t.shadowMapEnabled?"#define "+l:"",t.sizeAttenuation?"#define USE_SIZEATTENUATION":"",t.logarithmicDepthBuffer?"#define USE_LOGARITHMIC_DEPTH_BUFFER":"",t.reversedDepthBuffer?"#define USE_REVERSED_DEPTH_BUFFER":"","uniform mat4 modelMatrix;","uniform mat4 modelViewMatrix;","uniform mat4 projectionMatrix;","uniform mat4 viewMatrix;","uniform mat3 normalMatrix;","uniform vec3 cameraPosition;","uniform bool isOrthographic;","#ifdef USE_INSTANCING","	attribute mat4 instanceMatrix;","#endif","#ifdef USE_INSTANCING_COLOR","	attribute vec3 instanceColor;","#endif","#ifdef USE_INSTANCING_MORPH","	uniform sampler2D morphTexture;","#endif","attribute vec3 position;","attribute vec3 normal;","attribute vec2 uv;","#ifdef USE_UV1","	attribute vec2 uv1;","#endif","#ifdef USE_UV2","	attribute vec2 uv2;","#endif","#ifdef USE_UV3","	attribute vec2 uv3;","#endif","#ifdef USE_TANGENT","	attribute vec4 tangent;","#endif","#if defined( USE_COLOR_ALPHA )","	attribute vec4 color;","#elif defined( USE_COLOR )","	attribute vec3 color;","#endif","#ifdef USE_SKINNING","	attribute vec4 skinIndex;","	attribute vec4 skinWeight;","#endif",`
`].filter(Sr).join(`
`),m=[vd(t),"#define SHADER_TYPE "+t.shaderType,"#define SHADER_NAME "+t.shaderName,p,t.useFog&&t.fog?"#define USE_FOG":"",t.useFog&&t.fogExp2?"#define FOG_EXP2":"",t.alphaToCoverage?"#define ALPHA_TO_COVERAGE":"",t.map?"#define USE_MAP":"",t.matcap?"#define USE_MATCAP":"",t.envMap?"#define USE_ENVMAP":"",t.envMap?"#define "+c:"",t.envMap?"#define "+h:"",t.envMap?"#define "+d:"",t.envMapPMREM?"#define ENVMAP_MAX_LOD "+t.envMapMaxLod+".0":"",t.envMapPMREM?"#define ENVMAP_SIZE "+t.envMapSize+".0":"",t.lightMap?"#define USE_LIGHTMAP":"",t.aoMap?"#define USE_AOMAP":"",t.bumpMap?"#define USE_BUMPMAP":"",t.normalMap?"#define USE_NORMALMAP":"",t.normalMapObjectSpace?"#define USE_NORMALMAP_OBJECTSPACE":"",t.normalMapTangentSpace?"#define USE_NORMALMAP_TANGENTSPACE":"",t.packedNormalMap?"#define USE_PACKED_NORMALMAP":"",t.emissiveMap?"#define USE_EMISSIVEMAP":"",t.anisotropy?"#define USE_ANISOTROPY":"",t.anisotropyMap?"#define USE_ANISOTROPYMAP":"",t.clearcoat?"#define USE_CLEARCOAT":"",t.clearcoatMap?"#define USE_CLEARCOATMAP":"",t.clearcoatRoughnessMap?"#define USE_CLEARCOAT_ROUGHNESSMAP":"",t.clearcoatNormalMap?"#define USE_CLEARCOAT_NORMALMAP":"",t.diffuseRoughness?"#define USE_DIFFUSE_ROUGHNESS":"",t.diffuseRoughnessMap?"#define USE_DIFFUSE_ROUGHNESSMAP":"",t.dispersion?"#define USE_DISPERSION":"",t.retroreflection?"#define USE_RETROREFLECTION":"",t.iridescence?"#define USE_IRIDESCENCE":"",t.iridescenceMap?"#define USE_IRIDESCENCEMAP":"",t.iridescenceThicknessMap?"#define USE_IRIDESCENCE_THICKNESSMAP":"",t.specularMap?"#define USE_SPECULARMAP":"",t.specularColorMap?"#define USE_SPECULAR_COLORMAP":"",t.specularIntensityMap?"#define USE_SPECULAR_INTENSITYMAP":"",t.roughnessMap?"#define USE_ROUGHNESSMAP":"",t.metalnessMap?"#define USE_METALNESSMAP":"",t.alphaMap?"#define USE_ALPHAMAP":"",t.alphaTest?"#define USE_ALPHATEST":"",t.alphaHash?"#define USE_ALPHAHASH":"",t.sheen?"#define USE_SHEEN":"",t.sheenColorMap?"#define USE_SHEEN_COLORMAP":"",t.sheenRoughnessMap?"#define USE_SHEEN_ROUGHNESSMAP":"",t.transmission?"#define USE_TRANSMISSION":"",t.transmissionMap?"#define USE_TRANSMISSIONMAP":"",t.thicknessMap?"#define USE_THICKNESSMAP":"",t.vertexTangents&&t.flatShading===!1?"#define USE_TANGENT":"",t.vertexColors||t.instancingColor?"#define USE_COLOR":"",t.vertexAlphas||t.batchingColor?"#define USE_COLOR_ALPHA":"",t.vertexUv1s?"#define USE_UV1":"",t.vertexUv2s?"#define USE_UV2":"",t.vertexUv3s?"#define USE_UV3":"",t.pointsUvs?"#define USE_POINTS_UV":"",t.gradientMap?"#define USE_GRADIENTMAP":"",t.flatShading?"#define FLAT_SHADED":"",t.doubleSided?"#define DOUBLE_SIDED":"",t.flipSided?"#define FLIP_SIDED":"",t.shadowMapEnabled?"#define USE_SHADOWMAP":"",t.shadowMapEnabled?"#define "+l:"",t.premultipliedAlpha?"#define PREMULTIPLIED_ALPHA":"",t.decodeVideoTexture?"#define DECODE_VIDEO_TEXTURE":"",t.decodeVideoTextureEmissive?"#define DECODE_VIDEO_TEXTURE_EMISSIVE":"",t.logarithmicDepthBuffer?"#define USE_LOGARITHMIC_DEPTH_BUFFER":"",t.reversedDepthBuffer?"#define USE_REVERSED_DEPTH_BUFFER":"","uniform mat4 viewMatrix;","uniform vec3 cameraPosition;","uniform bool isOrthographic;",t.toneMapping!==bn?"#define TONE_MAPPING":"",t.toneMapping!==bn?Ve.tonemapping_pars_fragment:"",t.toneMapping!==bn?kx("toneMapping",t.toneMapping):"",t.dithering?"#define DITHERING":"",t.opaque?"#define OPAQUE":"",Ve.colorspace_pars_fragment,Gx("linearToOutputTexel",t.outputColorSpace),Hx(),t.useDepthPacking?"#define DEPTH_PACKING "+t.depthPacking:"",`
`].filter(Sr).join(`
`)),o=Uc(o),o=md(o,t),o=gd(o,t),a=Uc(a),a=md(a,t),a=gd(a,t),o=xd(o),a=xd(a),t.isRawShaderMaterial!==!0&&(f=`#version 300 es
`,v=[u,"#define attribute in","#define varying out","#define texture2D texture"].join(`
`)+`
`+v,m=["#define varying in",t.glslVersion===Sc?"":"layout(location = 0) out highp vec4 pc_fragColor;",t.glslVersion===Sc?"":"#define gl_FragColor pc_fragColor","#define gl_FragDepthEXT gl_FragDepth","#define texture2D texture","#define textureCube texture","#define texture2DProj textureProj","#define texture2DLodEXT textureLod","#define texture2DProjLodEXT textureProjLod","#define textureCubeLodEXT textureLod","#define texture2DGradEXT textureGrad","#define texture2DProjGradEXT textureProjGrad","#define textureCubeGradEXT textureGrad"].join(`
`)+`
`+m);let M=f+v+o,T=f+m+a,w=dd(s,s.VERTEX_SHADER,M),E=dd(s,s.FRAGMENT_SHADER,T);s.attachShader(x,w),s.attachShader(x,E),t.index0AttributeName!==void 0?s.bindAttribLocation(x,0,t.index0AttributeName):t.hasPositionAttribute===!0&&s.bindAttribLocation(x,0,"position"),s.linkProgram(x);function b(C){if(n.debug.checkShaderErrors){let F=s.getProgramInfoLog(x)||"",k=s.getShaderInfoLog(w)||"",N=s.getShaderInfoLog(E)||"",z=F.trim(),H=k.trim(),K=N.trim(),G=!0,j=!0;if(s.getProgramParameter(x,s.LINK_STATUS)===!1)if(G=!1,typeof n.debug.onShaderError=="function")n.debug.onShaderError(s,x,w,E);else{let W=pd(s,w,"vertex"),Z=pd(s,E,"fragment");Pe("WebGLProgram: Shader Error "+s.getError()+" - VALIDATE_STATUS "+s.getProgramParameter(x,s.VALIDATE_STATUS)+`

Material Name: `+C.name+`
Material Type: `+C.type+`

Program Info Log: `+z+`
`+W+`
`+Z)}else z!==""?Ie("WebGLProgram: Program Info Log:",z):(H===""||K==="")&&(j=!1);j&&(C.diagnostics={runnable:G,programLog:z,vertexShader:{log:H,prefix:v},fragmentShader:{log:K,prefix:m}})}s.deleteShader(w),s.deleteShader(E),g=new As(s,x),S=qx(s,x)}let g;this.getUniforms=function(){return g===void 0&&b(this),g};let S;this.getAttributes=function(){return S===void 0&&b(this),S};let I=t.rendererExtensionParallelShaderCompile===!1;return this.isReady=function(){return I===!1&&(I=s.getProgramParameter(x,Ux)),I},this.destroy=function(){i.releaseStatesOfProgram(this),s.deleteProgram(x),this.program=void 0},this.type=t.shaderType,this.name=t.shaderName,this.id=Ox++,this.cacheKey=e,this.usedTimes=1,this.program=x,this.vertexShader=w,this.fragmentShader=E,this}var sv=0,Oc=class{constructor(){this.shaderCache=new Map,this.materialCache=new Map}update(e,t,i){let s=this._getShaderCacheForMaterial(e);return s.has(t)===!1&&(s.add(t),t.usedTimes++),s.has(i)===!1&&(s.add(i),i.usedTimes++),this}remove(e){let t=this.materialCache.get(e);for(let i of t)i.usedTimes--,i.usedTimes===0&&this.shaderCache.delete(i.code);return this.materialCache.delete(e),this}getVertexShaderStage(e){return this._getShaderStage(e.vertexShader)}getFragmentShaderStage(e){return this._getShaderStage(e.fragmentShader)}dispose(){this.shaderCache.clear(),this.materialCache.clear()}_getShaderCacheForMaterial(e){let t=this.materialCache,i=t.get(e);return i===void 0&&(i=new Set,t.set(e,i)),i}_getShaderStage(e){let t=this.shaderCache,i=t.get(e);return i===void 0&&(i=new Bc(e),t.set(e,i)),i}},Bc=class{constructor(e){this.id=sv++,this.code=e,this.usedTimes=0}};function rv(n){return n===$n||n===_r||n===yr}function ov(n,e,t,i,s,r){let o=new er,a=new Oc,l=new Set,c=[],h=new Map,d=i.logarithmicDepthBuffer,u={MeshDepthMaterial:"depth",MeshDistanceMaterial:"distance",MeshNormalMaterial:"normal",MeshBasicMaterial:"basic",MeshLambertMaterial:"lambert",MeshPhongMaterial:"phong",MeshToonMaterial:"toon",MeshStandardMaterial:"physical",MeshPhysicalMaterial:"physical",MeshMatcapMaterial:"matcap",LineBasicMaterial:"basic",LineDashedMaterial:"dashed",PointsMaterial:"points",ShadowMaterial:"shadow",SpriteMaterial:"sprite"};function p(g){return l.add(g),g===0?"uv":`uv${g}`}function x(g,S,I,C,F,k){let N=C.fog,z=F.geometry,H=g.isMeshStandardMaterial||g.isMeshLambertMaterial||g.isMeshPhongMaterial?C.environment:null,K=g.isMeshStandardMaterial||g.isMeshLambertMaterial&&!g.envMap||g.isMeshPhongMaterial&&!g.envMap,G=e.get(g.envMap||H,K),j=u[g.type],W=i.precision;g.precision!==null&&(W=i.getMaxPrecision(g.precision),W!==g.precision&&Ie("WebGLProgram.getParameters:",g.precision,"not supported, using",W,"instead."));let Z=z.morphAttributes.position||z.morphAttributes.normal||z.morphAttributes.color,ge=Z!==void 0?Z.length:0,ve=0;z.morphAttributes.position!==void 0&&(ve=1),z.morphAttributes.normal!==void 0&&(ve=2),z.morphAttributes.color!==void 0&&(ve=3);let He,Y,fe,ye;if(j){let ue=Zn[j];He=ue.vertexShader,Y=ue.fragmentShader}else{He=g.vertexShader,Y=g.fragmentShader;let ue=a.getVertexShaderStage(g),Ge=a.getFragmentShaderStage(g);a.update(g,ue,Ge),fe=ue.id,ye=Ge.id}let Te=n.getRenderTarget(),pe=n.state.buffers.depth.getReversed(),Oe=F.isInstancedMesh===!0,pt=F.isBatchedMesh===!0,Ee=!!g.map,je=!!g.matcap,rt=!!G,Xe=rt&&G.isPMREMTexture===!0,At=!!g.aoMap,ut=!!g.lightMap,hn=!!g.bumpMap&&g.wireframe===!1,ot=!!g.normalMap,wn=!!g.displacementMap,Tt=!!g.emissiveMap,Zt=!!g.metalnessMap,un=!!g.roughnessMap,dn=g.anisotropy>0,L=g.clearcoat>0,fn=g.diffuseRoughness>0,at=g.dispersion>0,lt=g.retroreflectivity>0,re=g.iridescence>0,vt=g.sheen>0,Re=g.transmission>0,Fe=dn&&!!g.anisotropyMap,A=L&&!!g.clearcoatMap,_=L&&!!g.clearcoatNormalMap,U=L&&!!g.clearcoatRoughnessMap,Q=fn&&!!g.diffuseRoughnessMap,J=re&&!!g.iridescenceMap,ie=re&&!!g.iridescenceThicknessMap,oe=vt&&!!g.sheenColorMap,q=vt&&!!g.sheenRoughnessMap,$=!!g.specularMap,se=!!g.specularColorMap,_e=!!g.specularIntensityMap,R=Re&&!!g.transmissionMap,X=Re&&!!g.thicknessMap,ee=!!g.gradientMap,ne=!!g.alphaMap,ce=g.alphaTest>0,he=!!g.alphaHash,Ce=!!g.extensions,te=bn;g.toneMapped&&(Te===null||Te.isXRRenderTarget===!0)&&(te=n.toneMapping);let Be=Xe?G.isCompressedCubeTexture?G.image[0].mipmaps:G.mipmaps:null,we={shaderID:j,shaderType:g.type,shaderName:g.name,vertexShader:He,fragmentShader:Y,defines:g.defines,customVertexShaderID:fe,customFragmentShaderID:ye,isRawShaderMaterial:g.isRawShaderMaterial===!0,glslVersion:g.glslVersion,precision:W,batching:pt,batchingColor:pt&&F._colorsTexture!==null,instancing:Oe,instancingColor:Oe&&F.instanceColor!==null,instancingMorph:Oe&&F.morphTexture!==null,outputColorSpace:Te===null?n.outputColorSpace:Te.isXRRenderTarget===!0?Te.texture.colorSpace:$e.workingColorSpace,alphaToCoverage:!!g.alphaToCoverage,map:Ee,matcap:je,envMap:rt,envMapMode:rt&&G.mapping,envMapPMREM:Xe,envMapMaxLod:Xe?Be.length-1:null,envMapSize:Xe?Be[0].width:null,aoMap:At,lightMap:ut,bumpMap:hn,normalMap:ot,displacementMap:wn,emissiveMap:Tt,normalMapObjectSpace:ot&&g.normalMapType===Gu,normalMapTangentSpace:ot&&g.normalMapType===Sa,packedNormalMap:ot&&g.normalMapType===Sa&&rv(g.normalMap.format),metalnessMap:Zt,roughnessMap:un,anisotropy:dn,anisotropyMap:Fe,clearcoat:L,clearcoatMap:A,clearcoatNormalMap:_,clearcoatRoughnessMap:U,diffuseRoughness:fn,diffuseRoughnessMap:Q,dispersion:at,retroreflection:lt,iridescence:re,iridescenceMap:J,iridescenceThicknessMap:ie,sheen:vt,sheenColorMap:oe,sheenRoughnessMap:q,specularMap:$,specularColorMap:se,specularIntensityMap:_e,transmission:Re,transmissionMap:R,thicknessMap:X,gradientMap:ee,opaque:g.transparent===!1&&g.blending===Ss&&g.alphaToCoverage===!1,alphaMap:ne,alphaTest:ce,alphaHash:he,combine:g.combine,mapUv:Ee&&p(g.map.channel),aoMapUv:At&&p(g.aoMap.channel),lightMapUv:ut&&p(g.lightMap.channel),bumpMapUv:hn&&p(g.bumpMap.channel),normalMapUv:ot&&p(g.normalMap.channel),displacementMapUv:wn&&p(g.displacementMap.channel),emissiveMapUv:Tt&&p(g.emissiveMap.channel),metalnessMapUv:Zt&&p(g.metalnessMap.channel),roughnessMapUv:un&&p(g.roughnessMap.channel),anisotropyMapUv:Fe&&p(g.anisotropyMap.channel),clearcoatMapUv:A&&p(g.clearcoatMap.channel),clearcoatNormalMapUv:_&&p(g.clearcoatNormalMap.channel),clearcoatRoughnessMapUv:U&&p(g.clearcoatRoughnessMap.channel),diffuseRoughnessMapUv:Q&&p(g.diffuseRoughnessMap.channel),iridescenceMapUv:J&&p(g.iridescenceMap.channel),iridescenceThicknessMapUv:ie&&p(g.iridescenceThicknessMap.channel),sheenColorMapUv:oe&&p(g.sheenColorMap.channel),sheenRoughnessMapUv:q&&p(g.sheenRoughnessMap.channel),specularMapUv:$&&p(g.specularMap.channel),specularColorMapUv:se&&p(g.specularColorMap.channel),specularIntensityMapUv:_e&&p(g.specularIntensityMap.channel),transmissionMapUv:R&&p(g.transmissionMap.channel),thicknessMapUv:X&&p(g.thicknessMap.channel),alphaMapUv:ne&&p(g.alphaMap.channel),vertexTangents:!!z.attributes.tangent&&(ot||dn),vertexNormals:!!z.attributes.normal,vertexColors:g.vertexColors,vertexAlphas:g.vertexColors===!0&&!!z.attributes.color&&z.attributes.color.itemSize===4,pointsUvs:F.isPoints===!0&&!!z.attributes.uv&&(Ee||ne),fog:!!N,useFog:g.fog===!0,fogExp2:!!N&&N.isFogExp2,flatShading:g.wireframe===!1&&(g.flatShading===!0||z.attributes.normal===void 0&&ot===!1&&(g.isMeshLambertMaterial||g.isMeshPhongMaterial||g.isMeshStandardMaterial||g.isMeshPhysicalMaterial)),sizeAttenuation:g.sizeAttenuation===!0,logarithmicDepthBuffer:d,reversedDepthBuffer:pe,skinning:F.isSkinnedMesh===!0,hasPositionAttribute:z.attributes.position!==void 0,morphTargets:z.morphAttributes.position!==void 0,morphNormals:z.morphAttributes.normal!==void 0,morphColors:z.morphAttributes.color!==void 0,morphTargetsCount:ge,morphTextureStride:ve,numSunLights:S.sun.length,numDirLights:S.directional.length,numPointLights:S.point.length,numSpotLights:S.spot.length,numSpotLightMaps:S.spotLightMap.length,numRectAreaLights:S.rectArea.length,numHemiLights:S.hemi.length,numSunLightShadows:S.sunShadowMap.length,numDirLightShadows:S.directionalShadowMap.length,numPointLightShadows:S.pointShadowMap.length,numSpotLightShadows:S.spotShadowMap.length,numSpotLightShadowsWithMaps:S.numSpotLightShadowsWithMaps,numLightProbeGrids:k.filter(ue=>ue.texture!==null).length,numClippingPlanes:r.numPlanes,numClipIntersection:r.numIntersection,dithering:g.dithering,shadowMapEnabled:n.shadowMap.enabled&&I.length>0,shadowMapType:n.shadowMap.type,toneMapping:te,decodeVideoTexture:Ee&&g.map.isVideoTexture===!0&&$e.getTransfer(g.map.colorSpace)===Ke,decodeVideoTextureEmissive:Tt&&g.emissiveMap.isVideoTexture===!0&&$e.getTransfer(g.emissiveMap.colorSpace)===Ke,premultipliedAlpha:g.premultipliedAlpha,doubleSided:g.side===Mn,flipSided:g.side===Wt,useDepthPacking:g.depthPacking>=0,depthPacking:g.depthPacking||0,index0AttributeName:g.index0AttributeName,extensionClipCullDistance:Ce&&g.extensions.clipCullDistance===!0&&t.has("WEBGL_clip_cull_distance"),extensionMultiDraw:(Ce&&g.extensions.multiDraw===!0||pt)&&t.has("WEBGL_multi_draw"),rendererExtensionParallelShaderCompile:t.has("KHR_parallel_shader_compile"),customProgramCacheKey:g.customProgramCacheKey()};return we.vertexUv1s=l.has(1),we.vertexUv2s=l.has(2),we.vertexUv3s=l.has(3),l.clear(),we}function v(g){let S=[];if(g.shaderID?S.push(g.shaderID):(S.push(g.customVertexShaderID),S.push(g.customFragmentShaderID)),g.defines!==void 0)for(let I in g.defines)S.push(I),S.push(g.defines[I]);return g.isRawShaderMaterial===!1&&(m(S,g),f(S,g)),S.push(g.customProgramCacheKey),S.join()}function m(g,S){g.push(S.precision),g.push(S.outputColorSpace),g.push(S.envMapMode),g.push(S.envMapPMREM),g.push(S.envMapMaxLod),g.push(S.envMapSize),g.push(S.mapUv),g.push(S.alphaMapUv),g.push(S.lightMapUv),g.push(S.aoMapUv),g.push(S.bumpMapUv),g.push(S.normalMapUv),g.push(S.displacementMapUv),g.push(S.emissiveMapUv),g.push(S.metalnessMapUv),g.push(S.roughnessMapUv),g.push(S.anisotropyMapUv),g.push(S.clearcoatMapUv),g.push(S.clearcoatNormalMapUv),g.push(S.clearcoatRoughnessMapUv),g.push(S.diffuseRoughnessMapUv),g.push(S.iridescenceMapUv),g.push(S.iridescenceThicknessMapUv),g.push(S.sheenColorMapUv),g.push(S.sheenRoughnessMapUv),g.push(S.specularMapUv),g.push(S.specularColorMapUv),g.push(S.specularIntensityMapUv),g.push(S.transmissionMapUv),g.push(S.thicknessMapUv),g.push(S.combine),g.push(S.fogExp2),g.push(S.sizeAttenuation),g.push(S.morphTargetsCount),g.push(S.numSunLights),g.push(S.numDirLights),g.push(S.numPointLights),g.push(S.numSpotLights),g.push(S.numSpotLightMaps),g.push(S.numHemiLights),g.push(S.numRectAreaLights),g.push(S.numSunLightShadows),g.push(S.numDirLightShadows),g.push(S.numPointLightShadows),g.push(S.numSpotLightShadows),g.push(S.numSpotLightShadowsWithMaps),g.push(S.numLightProbeGrids),g.push(S.shadowMapType),g.push(S.toneMapping),g.push(S.numClippingPlanes),g.push(S.numClipIntersection),g.push(S.depthPacking)}function f(g,S){o.disableAll(),S.instancing&&o.enable(0),S.instancingColor&&o.enable(1),S.instancingMorph&&o.enable(2),S.matcap&&o.enable(3),S.envMap&&o.enable(4),S.normalMapObjectSpace&&o.enable(5),S.normalMapTangentSpace&&o.enable(6),S.clearcoat&&o.enable(7),S.iridescence&&o.enable(8),S.alphaTest&&o.enable(9),S.vertexColors&&o.enable(10),S.vertexAlphas&&o.enable(11),S.vertexUv1s&&o.enable(12),S.vertexUv2s&&o.enable(13),S.vertexUv3s&&o.enable(14),S.vertexTangents&&o.enable(15),S.anisotropy&&o.enable(16),S.alphaHash&&o.enable(17),S.batching&&o.enable(18),S.dispersion&&o.enable(19),S.retroreflection&&o.enable(24),S.diffuseRoughness&&o.enable(25),S.batchingColor&&o.enable(20),S.gradientMap&&o.enable(21),S.packedNormalMap&&o.enable(22),S.vertexNormals&&o.enable(23),g.push(o.mask),o.disableAll(),S.fog&&o.enable(0),S.useFog&&o.enable(1),S.flatShading&&o.enable(2),S.logarithmicDepthBuffer&&o.enable(3),S.reversedDepthBuffer&&o.enable(4),S.skinning&&o.enable(5),S.morphTargets&&o.enable(6),S.morphNormals&&o.enable(7),S.morphColors&&o.enable(8),S.premultipliedAlpha&&o.enable(9),S.shadowMapEnabled&&o.enable(10),S.doubleSided&&o.enable(11),S.flipSided&&o.enable(12),S.useDepthPacking&&o.enable(13),S.dithering&&o.enable(14),S.transmission&&o.enable(15),S.sheen&&o.enable(16),S.opaque&&o.enable(17),S.pointsUvs&&o.enable(18),S.decodeVideoTexture&&o.enable(19),S.decodeVideoTextureEmissive&&o.enable(20),S.alphaToCoverage&&o.enable(21),S.numLightProbeGrids>0&&o.enable(22),S.hasPositionAttribute&&o.enable(23),g.push(o.mask)}function M(g){let S=u[g.type],I;if(S){let C=Zn[S];I=Qu.clone(C.uniforms)}else I=g.uniforms;return I}function T(g,S){let I=h.get(S);return I!==void 0?++I.usedTimes:(I=new iv(n,S,g,s),c.push(I),h.set(S,I)),I}function w(g){if(--g.usedTimes===0){let S=c.indexOf(g);c[S]=c[c.length-1],c.pop(),h.delete(g.cacheKey),g.destroy()}}function E(g){a.remove(g)}function b(){a.dispose()}return{getParameters:x,getProgramCacheKey:v,getUniforms:M,acquireProgram:T,releaseProgram:w,releaseShaderCache:E,programs:c,dispose:b}}function av(){let n=new WeakMap;function e(o){return n.has(o)}function t(o){let a=n.get(o);return a===void 0&&(a={},n.set(o,a)),a}function i(o){n.delete(o)}function s(o,a,l){n.get(o)[a]=l}function r(){n=new WeakMap}return{has:e,get:t,remove:i,update:s,dispose:r}}function lv(n,e){return n.groupOrder!==e.groupOrder?n.groupOrder-e.groupOrder:n.renderOrder!==e.renderOrder?n.renderOrder-e.renderOrder:n.material.id!==e.material.id?n.material.id-e.material.id:n.materialVariant!==e.materialVariant?n.materialVariant-e.materialVariant:n.z!==e.z?n.z-e.z:n.id-e.id}function _d(n,e){return n.groupOrder!==e.groupOrder?n.groupOrder-e.groupOrder:n.renderOrder!==e.renderOrder?n.renderOrder-e.renderOrder:n.z!==e.z?e.z-n.z:n.id-e.id}function yd(){let n=[],e=0,t=[],i=[],s=[];function r(){e=0,t.length=0,i.length=0,s.length=0}function o(u){let p=0;return u.isInstancedMesh&&(p+=2),u.isSkinnedMesh&&(p+=1),p}function a(u,p,x,v,m,f){let M=n[e];return M===void 0?(M={id:u.id,object:u,geometry:p,material:x,materialVariant:o(u),groupOrder:v,renderOrder:u.renderOrder,z:m,group:f},n[e]=M):(M.id=u.id,M.object=u,M.geometry=p,M.material=x,M.materialVariant=o(u),M.groupOrder=v,M.renderOrder=u.renderOrder,M.z=m,M.group=f),e++,M}function l(u,p,x,v,m,f,M){M.reversedDepth===!0&&(m=-m);let T=a(u,p,x,v,m,f);x.transmission>0?i.push(T):x.transparent===!0?s.push(T):t.push(T)}function c(u,p,x,v,m,f){let M=a(u,p,x,v,m,f);x.transmission>0?i.unshift(M):x.transparent===!0?s.unshift(M):t.unshift(M)}function h(u,p){t.length>1&&t.sort(u||lv),i.length>1&&i.sort(p||_d),s.length>1&&s.sort(p||_d)}function d(){for(let u=e,p=n.length;u<p;u++){let x=n[u];if(x.id===null)break;x.id=null,x.object=null,x.geometry=null,x.material=null,x.group=null}}return{opaque:t,transmissive:i,transparent:s,init:r,push:l,unshift:c,finish:d,sort:h}}function cv(){let n=new WeakMap;function e(i,s){let r=n.get(i),o;return r===void 0?(o=new yd,n.set(i,[o])):s>=r.length?(o=new yd,r.push(o)):o=r[s],o}function t(){n=new WeakMap}return{get:e,dispose:t}}function hv(){let n={};return{get:function(e){if(n[e.id]!==void 0)return n[e.id];let t;switch(e.type){case"SunLight":case"DirectionalLight":t={direction:new D,color:new ze};break;case"SpotLight":t={position:new D,direction:new D,color:new ze,distance:0,coneCos:0,penumbraCos:0,decay:0};break;case"PointLight":t={position:new D,color:new ze,distance:0,decay:0};break;case"HemisphereLight":t={direction:new D,skyColor:new ze,groundColor:new ze};break;case"RectAreaLight":t={color:new ze,position:new D,halfWidth:new D,halfHeight:new D};break}return n[e.id]=t,t}}}function uv(){let n={};return{get:function(e){if(n[e.id]!==void 0)return n[e.id];let t;switch(e.type){case"SunLight":case"DirectionalLight":t={shadowIntensity:1,shadowBias:0,shadowNormalBias:0,shadowRadius:1,shadowMapSize:new Ne};break;case"SpotLight":t={shadowIntensity:1,shadowBias:0,shadowNormalBias:0,shadowRadius:1,shadowMapSize:new Ne};break;case"PointLight":t={shadowIntensity:1,shadowBias:0,shadowNormalBias:0,shadowRadius:1,shadowMapSize:new Ne,shadowCameraNear:1,shadowCameraFar:1e3};break}return n[e.id]=t,t}}}var dv=0;function fv(n,e){return(e.castShadow?2:0)-(n.castShadow?2:0)+(e.map?1:0)-(n.map?1:0)}function pv(n){let e=new hv,t=uv(),i={version:0,hash:{sunLength:-1,directionalLength:-1,pointLength:-1,spotLength:-1,rectAreaLength:-1,hemiLength:-1,numSunShadows:-1,numDirectionalShadows:-1,numPointShadows:-1,numSpotShadows:-1,numSpotMaps:-1},ambient:[0,0,0],sun:[],sunShadow:[],sunShadowMap:[],sunShadowMatrix:[],sunShadowCascade:[],directional:[],directionalShadow:[],directionalShadowMap:[],directionalShadowMatrix:[],spot:[],spotLightMap:[],spotShadow:[],spotShadowMap:[],spotLightMatrix:[],rectArea:[],rectAreaLTC1:null,rectAreaLTC2:null,point:[],pointShadow:[],pointShadowMap:[],pointShadowMatrix:[],hemi:[],numSpotLightShadowsWithMaps:0},s=new D,r=new Ue,o=new Ue;function a(c){let h=0,d=0,u=0,p=0,x=0,v=0,m=0,f=0,M=0,T=0,w=0,E=0,b=0,g=0,S=0,I=0;c.sort(fv);for(let F=0,k=c.length;F<k;F++){let N=c[F],z=N.color,H=N.intensity,K=N.distance,G=null;if(N.shadow&&N.shadow.map&&(N.shadow.map.texture.format===$n?G=N.shadow.map.texture:G=N.shadow.map.depthTexture||N.shadow.map.texture),N.isAmbientLight)h+=z.r*H,d+=z.g*H,u+=z.b*H;else if(N.isSunLight){let j=e.get(N);if(j.color.copy(N.color).multiplyScalar(N.intensity),N.castShadow){let W=N.shadow,Z=t.get(N);Z.shadowIntensity=W.intensity,Z.shadowBias=W.bias,Z.shadowNormalBias=W.normalBias,Z.shadowRadius=W.radius,Z.shadowMapSize.copy(W.mapSize).multiply(W.getFrameExtents()),i.sunShadow[x]=Z,i.sunShadowMap[x]=G;let ge=W.getViewportCount();for(let ve=0;ve<ge;ve++)i.sunShadowMatrix[v+ve]=W.getMatrix(ve),i.sunShadowCascade[v+ve]=W._cascadeData[ve];v+=ge,x++}i.sun[p]=j,p++}else if(N.isDirectionalLight){let j=e.get(N);if(j.color.copy(N.color).multiplyScalar(N.intensity),N.castShadow){let W=N.shadow,Z=t.get(N);Z.shadowIntensity=W.intensity,Z.shadowBias=W.bias,Z.shadowNormalBias=W.normalBias,Z.shadowRadius=W.radius,Z.shadowMapSize=W.mapSize,i.directionalShadow[m]=Z,i.directionalShadowMap[m]=G,i.directionalShadowMatrix[m]=N.shadow.matrix,E++}i.directional[m]=j,m++}else if(N.isSpotLight){let j=e.get(N);j.position.setFromMatrixPosition(N.matrixWorld),j.color.copy(z).multiplyScalar(H),j.distance=K,j.coneCos=Math.cos(N.angle),j.penumbraCos=Math.cos(N.angle*(1-N.penumbra)),j.decay=N.decay,i.spot[M]=j;let W=N.shadow;if(N.map&&(i.spotLightMap[S]=N.map,S++,W.updateMatrices(N),N.castShadow&&I++),i.spotLightMatrix[M]=W.matrix,N.castShadow){let Z=t.get(N);Z.shadowIntensity=W.intensity,Z.shadowBias=W.bias,Z.shadowNormalBias=W.normalBias,Z.shadowRadius=W.radius,Z.shadowMapSize=W.mapSize,i.spotShadow[M]=Z,i.spotShadowMap[M]=G,g++}M++}else if(N.isRectAreaLight){let j=e.get(N);j.color.copy(z).multiplyScalar(H),j.halfWidth.set(N.width*.5,0,0),j.halfHeight.set(0,N.height*.5,0),i.rectArea[T]=j,T++}else if(N.isPointLight){let j=e.get(N);if(j.color.copy(N.color).multiplyScalar(N.intensity),j.distance=N.distance,j.decay=N.decay,N.castShadow){let W=N.shadow,Z=t.get(N);Z.shadowIntensity=W.intensity,Z.shadowBias=W.bias,Z.shadowNormalBias=W.normalBias,Z.shadowRadius=W.radius,Z.shadowMapSize=W.mapSize,Z.shadowCameraNear=W.camera.near,Z.shadowCameraFar=W.camera.far,i.pointShadow[f]=Z,i.pointShadowMap[f]=G,i.pointShadowMatrix[f]=N.shadow.matrix,b++}i.point[f]=j,f++}else if(N.isHemisphereLight){let j=e.get(N);j.skyColor.copy(N.color).multiplyScalar(H),j.groundColor.copy(N.groundColor).multiplyScalar(H),i.hemi[w]=j,w++}}T>0&&(n.has("OES_texture_float_linear")===!0?(i.rectAreaLTC1=de.LTC_FLOAT_1,i.rectAreaLTC2=de.LTC_FLOAT_2):(i.rectAreaLTC1=de.LTC_HALF_1,i.rectAreaLTC2=de.LTC_HALF_2)),i.ambient[0]=h,i.ambient[1]=d,i.ambient[2]=u;let C=i.hash;(C.sunLength!==p||C.directionalLength!==m||C.pointLength!==f||C.spotLength!==M||C.rectAreaLength!==T||C.hemiLength!==w||C.numSunShadows!==x||C.numDirectionalShadows!==E||C.numPointShadows!==b||C.numSpotShadows!==g||C.numSpotMaps!==S)&&(i.sun.length=p,i.directional.length=m,i.spot.length=M,i.rectArea.length=T,i.point.length=f,i.hemi.length=w,i.sunShadow.length=x,i.sunShadowMap.length=x,i.sunShadowMatrix.length=v,i.sunShadowCascade.length=v,i.directionalShadow.length=E,i.directionalShadowMap.length=E,i.directionalShadowMatrix.length=E,i.pointShadow.length=b,i.pointShadowMap.length=b,i.pointShadowMatrix.length=b,i.spotShadow.length=g,i.spotShadowMap.length=g,i.spotLightMatrix.length=g+S-I,i.spotLightMap.length=S,i.numSpotLightShadowsWithMaps=I,C.sunLength=p,C.directionalLength=m,C.pointLength=f,C.spotLength=M,C.rectAreaLength=T,C.hemiLength=w,C.numSunShadows=x,C.numDirectionalShadows=E,C.numPointShadows=b,C.numSpotShadows=g,C.numSpotMaps=S,i.version=dv++)}function l(c,h){let d=0,u=0,p=0,x=0,v=0,m=0,f=h.matrixWorldInverse;for(let M=0,T=c.length;M<T;M++){let w=c[M];if(w.isSunLight){let E=i.sun[d];E.direction.setFromMatrixPosition(w.matrixWorld),E.direction.transformDirection(f),d++}else if(w.isDirectionalLight){let E=i.directional[u];E.direction.setFromMatrixPosition(w.matrixWorld),s.setFromMatrixPosition(w.target.matrixWorld),E.direction.sub(s),E.direction.transformDirection(f),u++}else if(w.isSpotLight){let E=i.spot[x];E.position.setFromMatrixPosition(w.matrixWorld),E.position.applyMatrix4(f),E.direction.setFromMatrixPosition(w.matrixWorld),s.setFromMatrixPosition(w.target.matrixWorld),E.direction.sub(s),E.direction.transformDirection(f),x++}else if(w.isRectAreaLight){let E=i.rectArea[v];E.position.setFromMatrixPosition(w.matrixWorld),E.position.applyMatrix4(f),o.identity(),r.copy(w.matrixWorld),r.premultiply(f),o.extractRotation(r),E.halfWidth.set(w.width*.5,0,0),E.halfHeight.set(0,w.height*.5,0),E.halfWidth.applyMatrix4(o),E.halfHeight.applyMatrix4(o),v++}else if(w.isPointLight){let E=i.point[p];E.position.setFromMatrixPosition(w.matrixWorld),E.position.applyMatrix4(f),p++}else if(w.isHemisphereLight){let E=i.hemi[m];E.direction.setFromMatrixPosition(w.matrixWorld),E.direction.transformDirection(f),m++}}}return{setup:a,setupView:l,state:i}}function Md(n){let e=new pv(n),t=[],i=[],s=[];function r(d){h.camera=d,t.length=0,i.length=0,s.length=0}function o(d){d.isLightProbeGrid?s.push(d):t.push(d)}function a(d){i.push(d)}function l(){e.setup(t),s.sort((d,u)=>d.priority-u.priority||d.id-u.id)}function c(d){e.setupView(t,d)}let h={lightsArray:t,shadowsArray:i,lightProbeGridArray:s,camera:null,lights:e,transmissionRenderTarget:{},textureUnits:0};return{init:r,state:h,setupLights:l,setupLightsView:c,pushLight:o,pushShadow:a}}function mv(n){let e=new WeakMap;function t(s,r=0){let o=e.get(s),a;return o===void 0?(a=new Md(n),e.set(s,[a])):r>=o.length?(a=new Md(n),o.push(a)):a=o[r],a}function i(){e=new WeakMap}return{get:t,dispose:i}}var gv=`void main() {
	gl_Position = vec4( position, 1.0 );
}`,xv=`uniform sampler2D shadow_pass;
uniform vec2 resolution;
uniform float radius;
void main() {
	const float samples = float( VSM_SAMPLES );
	float mean = 0.0;
	float squared_mean = 0.0;
	float uvStride = samples <= 1.0 ? 0.0 : 2.0 / ( samples - 1.0 );
	float uvStart = samples <= 1.0 ? 0.0 : - 1.0;
	for ( float i = 0.0; i < samples; i ++ ) {
		float uvOffset = uvStart + i * uvStride;
		#ifdef HORIZONTAL_PASS
			vec2 distribution = textureLod( shadow_pass, ( gl_FragCoord.xy + vec2( uvOffset, 0.0 ) * radius ) / resolution, 0.0 ).rg;
			mean += distribution.x;
			squared_mean += distribution.y * distribution.y + distribution.x * distribution.x;
		#else
			float depth = textureLod( shadow_pass, ( gl_FragCoord.xy + vec2( 0.0, uvOffset ) * radius ) / resolution, 0.0 ).r;
			mean += depth;
			squared_mean += depth * depth;
		#endif
	}
	mean = mean / samples;
	squared_mean = squared_mean / samples;
	float std_dev = sqrt( max( 0.0, squared_mean - mean * mean ) );
	gl_FragColor = vec4( mean, std_dev, 0.0, 1.0 );
}`,vv=[new D(1,0,0),new D(-1,0,0),new D(0,1,0),new D(0,-1,0),new D(0,0,1),new D(0,0,-1)],_v=[new D(0,-1,0),new D(0,-1,0),new D(0,0,1),new D(0,0,-1),new D(0,-1,0),new D(0,-1,0)],bd=new Ue,br=new D,Ic=new D;function yv(n,e,t){let i=new yi,s=new Ne,r=new Ne,o=new Ze,a=new _s,l=new To,c={},h=t.maxTextureSize,d={[Ti]:Wt,[Wt]:Ti,[Mn]:Mn},u=new yt({defines:{VSM_SAMPLES:8},uniforms:{shadow_pass:{value:null},resolution:{value:new Ne},radius:{value:4}},vertexShader:gv,fragmentShader:xv}),p=u.clone();p.defines.HORIZONTAL_PASS=1;let x=new _n;x.setAttribute("position",new ct(new Float32Array([-1,-1,.5,3,-1,.5,-1,3,.5]),3));let v=new ht(x,u),m=this;this.enabled=!1,this.autoUpdate=!0,this.needsUpdate=!1,this.type=Xi;let f=this.type;this.render=function(b,g,S){if(m.enabled===!1||m.autoUpdate===!1&&m.needsUpdate===!1||b.length===0)return;this.type===_u&&(Ie("WebGLShadowMap: PCFSoftShadowMap has been removed. Using PCFShadowMap instead."),this.type=Xi);let I=n.getRenderTarget(),C=n.getActiveCubeFace(),F=n.getActiveMipmapLevel(),k=n.state;k.setBlending(ai),k.buffers.depth.getReversed()===!0?k.buffers.color.setClear(0,0,0,0):k.buffers.color.setClear(1,1,1,1),k.buffers.depth.setTest(!0),k.setScissorTest(!1);let N=f!==this.type;N&&g.traverse(function(z){z.material&&(Array.isArray(z.material)?z.material.forEach(H=>H.needsUpdate=!0):z.material.needsUpdate=!0)});for(let z=0,H=b.length;z<H;z++){let K=b[z],G=K.shadow;if(G===void 0){Ie("WebGLShadowMap:",K,"has no shadow.");continue}if(G.autoUpdate===!1&&G.needsUpdate===!1)continue;s.copy(G.mapSize);let j=G.getFrameExtents();s.multiply(j),r.copy(G.mapSize),(s.x>h||s.y>h)&&(s.x>h&&(r.x=Math.floor(h/j.x),s.x=r.x*j.x,G.mapSize.x=r.x),s.y>h&&(r.y=Math.floor(h/j.y),s.y=r.y*j.y,G.mapSize.y=r.y));let W=n.state.buffers.depth.getReversed();if(G.camera._reversedDepth=W,G.map===null||N===!0){if(G.map!==null&&(G.map.depthTexture!==null&&(G.map.depthTexture.dispose(),G.map.depthTexture=null),G.map.dispose()),this.type===bs){if(K.isPointLight){Ie("WebGLShadowMap: VSM shadow maps are not supported for PointLights. Use PCF or BasicShadowMap instead.");continue}G.map=new Et(s.x,s.y,{format:$n,type:Ct,minFilter:nt,magFilter:nt,generateMipmaps:!1}),G.map.texture.name=K.name+".shadowMap",G.map.depthTexture=new Dn(s.x,s.y,Rt),G.map.depthTexture.name=K.name+".shadowMapDepth",G.map.depthTexture.format=kn,G.map.depthTexture.compareFunction=null,G.map.depthTexture.minFilter=et,G.map.depthTexture.magFilter=et}else K.isPointLight?(G.map=new wr(s.x),G.map.depthTexture=new or(s.x,Fn)):(G.map=new Et(s.x,s.y),G.map.depthTexture=new Dn(s.x,s.y,Fn)),G.map.depthTexture.name=K.name+".shadowMap",G.map.depthTexture.format=kn,this.type===Xi?(G.map.depthTexture.compareFunction=W?Mc:yc,G.map.depthTexture.minFilter=nt,G.map.depthTexture.magFilter=nt):(G.map.depthTexture.compareFunction=null,G.map.depthTexture.minFilter=et,G.map.depthTexture.magFilter=et);G.camera.updateProjectionMatrix()}G.map.isWebGLCubeRenderTarget!==!0&&(G.map.width!==s.x||G.map.height!==s.y)&&G.map.setSize(s.x,s.y);let Z=G.map.isWebGLCubeRenderTarget?6:G.getViewportCount();K.isPointLight!==!0&&G.updateMatrices(K,S);let ge=(G.camera.layers.mask&4294967294)!==0?G.camera.layers:S.layers;for(let ve=0;ve<Z;ve++){let He=G.getCamera(ve);if(K.isPointLight){let Y=G.camera,fe=G.matrix,ye=K.distance||Y.far;ye!==Y.far&&(Y.far=ye,Y.updateProjectionMatrix()),br.setFromMatrixPosition(K.matrixWorld),Y.position.copy(br),Ic.copy(Y.position),Ic.add(vv[ve]),Y.up.copy(_v[ve]),Y.lookAt(Ic),Y.updateMatrixWorld(),fe.makeTranslation(-br.x,-br.y,-br.z),bd.multiplyMatrices(Y.projectionMatrix,Y.matrixWorldInverse),G._frustum.setFromProjectionMatrix(bd,Y.coordinateSystem,Y.reversedDepth)}if(G.map.isWebGLCubeRenderTarget)n.setRenderTarget(G.map,ve),n.clear();else{ve===0&&(n.setRenderTarget(G.map),n.clear());let Y=G.getViewport(ve);o.set(r.x*Y.x,r.y*Y.y,r.x*Y.z,r.y*Y.w),k.viewport(o)}i=G.getFrustum(ve),w(g,S,He,K,ge,this.type)}G.isPointLightShadow!==!0&&this.type===bs&&M(G,S),G.needsUpdate=!1}f=this.type,m.needsUpdate=!1,n.setRenderTarget(I,C,F)};function M(b,g){let S=e.update(v);u.defines.VSM_SAMPLES!==b.blurSamples&&(u.defines.VSM_SAMPLES=b.blurSamples,p.defines.VSM_SAMPLES=b.blurSamples,u.needsUpdate=!0,p.needsUpdate=!0),b.mapPass===null?b.mapPass=new Et(s.x,s.y,{format:$n,type:Ct}):(b.mapPass.width!==b.map.width||b.mapPass.height!==b.map.height)&&b.mapPass.setSize(b.map.width,b.map.height),u.uniforms.shadow_pass.value=b.map.depthTexture,u.uniforms.resolution.value.set(b.map.width,b.map.height),u.uniforms.radius.value=b.radius,n.setRenderTarget(b.mapPass),n.clear(),n.renderBufferDirect(g,null,S,u,v,null),p.uniforms.shadow_pass.value=b.mapPass.texture,p.uniforms.resolution.value.set(b.map.width,b.map.height),p.uniforms.radius.value=b.radius,n.setRenderTarget(b.map),n.clear(),n.renderBufferDirect(g,null,S,p,v,null)}function T(b,g,S,I){let C=null,F=S.isPointLight===!0?b.customDistanceMaterial:b.customDepthMaterial;if(F!==void 0)C=F;else if(C=S.isPointLight===!0?l:a,n.localClippingEnabled&&g.clipShadows===!0&&Array.isArray(g.clippingPlanes)&&g.clippingPlanes.length!==0||g.displacementMap&&g.displacementScale!==0||g.alphaMap&&g.alphaTest>0||g.map&&g.alphaTest>0||g.alphaToCoverage===!0){let k=C.uuid,N=g.uuid,z=c[k];z===void 0&&(z={},c[k]=z);let H=z[N];H===void 0&&(H=C.clone(),z[N]=H,g.addEventListener("dispose",E)),C=H}if(C.visible=g.visible,C.wireframe=g.wireframe,I===bs?C.side=g.shadowSide!==null?g.shadowSide:g.side:C.side=g.shadowSide!==null?g.shadowSide:d[g.side],C.alphaMap=g.alphaMap,C.alphaTest=g.alphaToCoverage===!0?.5:g.alphaTest,C.map=g.map,C.clipShadows=g.clipShadows,C.clippingPlanes=g.clippingPlanes,C.clipIntersection=g.clipIntersection,C.displacementMap=g.displacementMap,C.displacementScale=g.displacementScale,C.displacementBias=g.displacementBias,C.wireframeLinewidth=g.wireframeLinewidth,C.linewidth=g.linewidth,S.isPointLight===!0&&C.isMeshDistanceMaterial===!0){let k=n.properties.get(C);k.light=S}return C}function w(b,g,S,I,C,F){if(b.visible===!1)return;if(b.layers.test(C)&&(b.isMesh||b.isLine||b.isPoints)&&(b.castShadow||b.receiveShadow&&F===bs)&&(!b.frustumCulled||b.intersectsFrustum(i))){b.modelViewMatrix.multiplyMatrices(S.matrixWorldInverse,b.matrixWorld);let z=e.update(b),H=b.material;if(Array.isArray(H)){let K=z.groups;for(let G=0,j=K.length;G<j;G++){let W=K[G],Z=H[W.materialIndex];if(Z&&Z.visible){let ge=T(b,Z,I,F);b.onBeforeShadow(n,b,g,S,z,ge,W),n.renderBufferDirect(S,null,z,ge,b,W),b.onAfterShadow(n,b,g,S,z,ge,W)}}}else if(H.visible){let K=T(b,H,I,F);b.onBeforeShadow(n,b,g,S,z,K,null),n.renderBufferDirect(S,null,z,K,b,null),b.onAfterShadow(n,b,g,S,z,K,null)}}let N=b.children;for(let z=0,H=N.length;z<H;z++)w(N[z],g,S,I,C,F)}function E(b){b.target.removeEventListener("dispose",E);for(let S in c){let I=c[S],C=b.target.uuid;C in I&&(I[C].dispose(),delete I[C])}}}function Mv(n,e){function t(){let R=!1,X=new Ze,ee=null,ne=new Ze(0,0,0,0);return{setMask:function(ce){ee!==ce&&!R&&(n.colorMask(ce,ce,ce,ce),ee=ce)},setLocked:function(ce){R=ce},setClear:function(ce,he,Ce,te,Be){Be===!0&&(ce*=te,he*=te,Ce*=te),X.set(ce,he,Ce,te),ne.equals(X)===!1&&(n.clearColor(ce,he,Ce,te),ne.copy(X))},reset:function(){R=!1,ee=null,ne.set(-1,0,0,0)}}}function i(){let R=!1,X=!1,ee=null,ne=null,ce=null;return{setReversed:function(he){if(X!==he){let Ce=e.get("EXT_clip_control");he?Ce.clipControlEXT(Ce.LOWER_LEFT_EXT,Ce.ZERO_TO_ONE_EXT):Ce.clipControlEXT(Ce.LOWER_LEFT_EXT,Ce.NEGATIVE_ONE_TO_ONE_EXT),X=he;let te=ce;ce=null,this.setClear(te)}},getReversed:function(){return X},setTest:function(he){he?pe(n.DEPTH_TEST):Oe(n.DEPTH_TEST)},setMask:function(he){ee!==he&&!R&&(n.depthMask(he),ee=he)},setFunc:function(he){if(X&&(he=Ku[he]),ne!==he){switch(he){case co:n.depthFunc(n.NEVER);break;case ho:n.depthFunc(n.ALWAYS);break;case uo:n.depthFunc(n.LESS);break;case fs:n.depthFunc(n.LEQUAL);break;case fo:n.depthFunc(n.EQUAL);break;case po:n.depthFunc(n.GEQUAL);break;case mo:n.depthFunc(n.GREATER);break;case go:n.depthFunc(n.NOTEQUAL);break;default:n.depthFunc(n.LEQUAL)}ne=he}},setLocked:function(he){R=he},setClear:function(he){ce!==he&&(ce=he,X&&(he=1-he),n.clearDepth(he))},reset:function(){R=!1,ee=null,ne=null,ce=null,X=!1}}}function s(){let R=!1,X=null,ee=null,ne=null,ce=null,he=null,Ce=null,te=null,Be=null;return{setTest:function(we){R||(we?pe(n.STENCIL_TEST):Oe(n.STENCIL_TEST))},setMask:function(we){X!==we&&!R&&(n.stencilMask(we),X=we)},setFunc:function(we,ue,Ge){(ee!==we||ne!==ue||ce!==Ge)&&(n.stencilFunc(we,ue,Ge),ee=we,ne=ue,ce=Ge)},setOp:function(we,ue,Ge){(he!==we||Ce!==ue||te!==Ge)&&(n.stencilOp(we,ue,Ge),he=we,Ce=ue,te=Ge)},setLocked:function(we){R=we},setClear:function(we){Be!==we&&(n.clearStencil(we),Be=we)},reset:function(){R=!1,X=null,ee=null,ne=null,ce=null,he=null,Ce=null,te=null,Be=null}}}let r=new t,o=new i,a=new s,l={},c=new WeakMap,h={},d={},u={},p=new WeakMap,x=[],v=null,m=!1,f=null,M=null,T=null,w=null,E=null,b=null,g=null,S=new ze(0,0,0),I=0,C=!1,F=null,k=null,N=null,z=null,H=null,K=n.getParameter(n.MAX_COMBINED_TEXTURE_IMAGE_UNITS),G=!1,j=0,W=n.getParameter(n.VERSION);W.indexOf("WebGL")!==-1?(j=parseFloat(/^WebGL (\d)/.exec(W)[1]),G=j>=1):W.indexOf("OpenGL ES")!==-1&&(j=parseFloat(/^OpenGL ES (\d)/.exec(W)[1]),G=j>=2);let Z=null,ge={},ve=n.getParameter(n.SCISSOR_BOX),He=n.getParameter(n.VIEWPORT),Y=new Ze().fromArray(ve),fe=new Ze().fromArray(He);function ye(R,X,ee,ne){let ce=new Uint8Array(4),he=n.createTexture();n.bindTexture(R,he),n.texParameteri(R,n.TEXTURE_MIN_FILTER,n.NEAREST),n.texParameteri(R,n.TEXTURE_MAG_FILTER,n.NEAREST);for(let Ce=0;Ce<ee;Ce++)R===n.TEXTURE_3D||R===n.TEXTURE_2D_ARRAY?n.texImage3D(X,0,n.RGBA,1,1,ne,0,n.RGBA,n.UNSIGNED_BYTE,ce):n.texImage2D(X+Ce,0,n.RGBA,1,1,0,n.RGBA,n.UNSIGNED_BYTE,ce);return he}let Te={};Te[n.TEXTURE_2D]=ye(n.TEXTURE_2D,n.TEXTURE_2D,1),Te[n.TEXTURE_CUBE_MAP]=ye(n.TEXTURE_CUBE_MAP,n.TEXTURE_CUBE_MAP_POSITIVE_X,6),Te[n.TEXTURE_2D_ARRAY]=ye(n.TEXTURE_2D_ARRAY,n.TEXTURE_2D_ARRAY,1,1),Te[n.TEXTURE_3D]=ye(n.TEXTURE_3D,n.TEXTURE_3D,1,1),r.setClear(0,0,0,1),o.setClear(1),a.setClear(0),pe(n.DEPTH_TEST),o.setFunc(fs),ot(!1),wn(ec),pe(n.CULL_FACE),ut(ai);function pe(R){h[R]!==!0&&(n.enable(R),h[R]=!0)}function Oe(R){h[R]!==!1&&(n.disable(R),h[R]=!1)}function pt(R,X){return R===n.FRAMEBUFFER?u[n.DRAW_FRAMEBUFFER]===X&&u[n.READ_FRAMEBUFFER]===X?!1:(n.bindFramebuffer(n.FRAMEBUFFER,X),u[n.DRAW_FRAMEBUFFER]=X,u[n.READ_FRAMEBUFFER]=X,!0):u[R]===X?!1:(n.bindFramebuffer(R,X),u[R]=X,!0)}function Ee(R){return R===n.FRAMEBUFFER&&(R=n.DRAW_FRAMEBUFFER),u[R]||null}function je(R,X){let ee=x,ne=!1;if(R){ee=p.get(X),ee===void 0&&(ee=[],p.set(X,ee));let ce=R.textures;if(ee.length!==ce.length||ee[0]!==n.COLOR_ATTACHMENT0){for(let he=0,Ce=ce.length;he<Ce;he++)ee[he]=n.COLOR_ATTACHMENT0+he;ee.length=ce.length,ne=!0}}else ee[0]!==n.BACK&&(ee[0]=n.BACK,ne=!0);ne&&n.drawBuffers(ee)}function rt(R){return v!==R?(n.useProgram(R),v=R,!0):!1}let Xe={[nn]:n.FUNC_ADD,[yu]:n.FUNC_SUBTRACT,[Mu]:n.FUNC_REVERSE_SUBTRACT};Xe[bu]=n.MIN,Xe[Su]=n.MAX;let At={[wu]:n.ZERO,[li]:n.ONE,[Au]:n.SRC_COLOR,[sc]:n.SRC_ALPHA,[Iu]:n.SRC_ALPHA_SATURATE,[Cu]:n.DST_COLOR,[Eu]:n.DST_ALPHA,[Tu]:n.ONE_MINUS_SRC_COLOR,[ci]:n.ONE_MINUS_SRC_ALPHA,[Pu]:n.ONE_MINUS_DST_COLOR,[Ru]:n.ONE_MINUS_DST_ALPHA,[Lu]:n.CONSTANT_COLOR,[Nu]:n.ONE_MINUS_CONSTANT_COLOR,[Du]:n.CONSTANT_ALPHA,[Fu]:n.ONE_MINUS_CONSTANT_ALPHA};function ut(R,X,ee,ne,ce,he,Ce,te,Be,we){if(R===ai){m===!0&&(Oe(n.BLEND),m=!1);return}if(m===!1&&(pe(n.BLEND),m=!0),R!==Ei){if(R!==f||we!==C){if((M!==nn||E!==nn)&&(n.blendEquation(n.FUNC_ADD),M=nn,E=nn),we)switch(R){case Ss:n.blendFuncSeparate(n.ONE,n.ONE_MINUS_SRC_ALPHA,n.ONE,n.ONE_MINUS_SRC_ALPHA);break;case tc:n.blendFunc(n.ONE,n.ONE);break;case nc:n.blendFuncSeparate(n.ZERO,n.ONE_MINUS_SRC_COLOR,n.ZERO,n.ONE);break;case ic:n.blendFuncSeparate(n.DST_COLOR,n.ONE_MINUS_SRC_ALPHA,n.ZERO,n.ONE);break;default:Pe("WebGLState: Invalid blending: ",R);break}else switch(R){case Ss:n.blendFuncSeparate(n.SRC_ALPHA,n.ONE_MINUS_SRC_ALPHA,n.ONE,n.ONE_MINUS_SRC_ALPHA);break;case tc:n.blendFuncSeparate(n.SRC_ALPHA,n.ONE,n.ONE,n.ONE);break;case nc:Pe("WebGLState: SubtractiveBlending requires material.premultipliedAlpha = true");break;case ic:Pe("WebGLState: MultiplyBlending requires material.premultipliedAlpha = true");break;default:Pe("WebGLState: Invalid blending: ",R);break}T=null,w=null,b=null,g=null,S.set(0,0,0),I=0,f=R,C=we}return}ce=ce||X,he=he||ee,Ce=Ce||ne,(X!==M||ce!==E)&&(n.blendEquationSeparate(Xe[X],Xe[ce]),M=X,E=ce),(ee!==T||ne!==w||he!==b||Ce!==g)&&(n.blendFuncSeparate(At[ee],At[ne],At[he],At[Ce]),T=ee,w=ne,b=he,g=Ce),(te.equals(S)===!1||Be!==I)&&(n.blendColor(te.r,te.g,te.b,Be),S.copy(te),I=Be),f=R,C=!1}function hn(R,X){R.side===Mn?Oe(n.CULL_FACE):pe(n.CULL_FACE);let ee=R.side===Wt;X&&(ee=!ee),ot(ee),R.blending===Ss&&R.transparent===!1?ut(ai):ut(R.blending,R.blendEquation,R.blendSrc,R.blendDst,R.blendEquationAlpha,R.blendSrcAlpha,R.blendDstAlpha,R.blendColor,R.blendAlpha,R.premultipliedAlpha),o.setFunc(R.depthFunc),o.setTest(R.depthTest),o.setMask(R.depthWrite),r.setMask(R.colorWrite);let ne=R.stencilWrite;a.setTest(ne),ne&&(a.setMask(R.stencilWriteMask),a.setFunc(R.stencilFunc,R.stencilRef,R.stencilFuncMask),a.setOp(R.stencilFail,R.stencilZFail,R.stencilZPass)),Zt(R.polygonOffset,R.polygonOffsetFactor,R.polygonOffsetUnits),R.alphaToCoverage===!0?pe(n.SAMPLE_ALPHA_TO_COVERAGE):Oe(n.SAMPLE_ALPHA_TO_COVERAGE)}function ot(R){F!==R&&(R?n.frontFace(n.CW):n.frontFace(n.CCW),F=R)}function wn(R){R!==xu?(pe(n.CULL_FACE),R!==k&&(R===ec?n.cullFace(n.BACK):R===vu?n.cullFace(n.FRONT):n.cullFace(n.FRONT_AND_BACK))):Oe(n.CULL_FACE),k=R}function Tt(R){R!==N&&(G&&n.lineWidth(R),N=R)}function Zt(R,X,ee){R?(pe(n.POLYGON_OFFSET_FILL),(z!==X||H!==ee)&&(z=X,H=ee,o.getReversed()&&(X=-X,ee=-ee),n.polygonOffset(X,ee))):Oe(n.POLYGON_OFFSET_FILL)}function un(R){R?pe(n.SCISSOR_TEST):Oe(n.SCISSOR_TEST)}function dn(R){R===void 0&&(R=n.TEXTURE0+K-1),Z!==R&&(n.activeTexture(R),Z=R)}function L(R,X,ee){ee===void 0&&(Z===null?ee=n.TEXTURE0+K-1:ee=Z);let ne=ge[ee];ne===void 0&&(ne={type:void 0,texture:void 0},ge[ee]=ne),(ne.type!==R||ne.texture!==X)&&(Z!==ee&&(n.activeTexture(ee),Z=ee),n.bindTexture(R,X||Te[R]),ne.type=R,ne.texture=X)}function fn(){let R=ge[Z];R!==void 0&&R.type!==void 0&&(n.bindTexture(R.type,null),R.type=void 0,R.texture=void 0)}function at(){try{n.compressedTexImage2D(...arguments)}catch(R){Pe("WebGLState:",R)}}function lt(){try{n.compressedTexImage3D(...arguments)}catch(R){Pe("WebGLState:",R)}}function re(){try{n.texSubImage2D(...arguments)}catch(R){Pe("WebGLState:",R)}}function vt(){try{n.texSubImage3D(...arguments)}catch(R){Pe("WebGLState:",R)}}function Re(){try{n.compressedTexSubImage2D(...arguments)}catch(R){Pe("WebGLState:",R)}}function Fe(){try{n.compressedTexSubImage3D(...arguments)}catch(R){Pe("WebGLState:",R)}}function A(){try{n.texStorage2D(...arguments)}catch(R){Pe("WebGLState:",R)}}function _(){try{n.texStorage3D(...arguments)}catch(R){Pe("WebGLState:",R)}}function U(){try{n.texImage2D(...arguments)}catch(R){Pe("WebGLState:",R)}}function Q(){try{n.texImage3D(...arguments)}catch(R){Pe("WebGLState:",R)}}function J(R){return d[R]!==void 0?d[R]:n.getParameter(R)}function ie(R,X){d[R]!==X&&(n.pixelStorei(R,X),d[R]=X)}function oe(R){Y.equals(R)===!1&&(n.scissor(R.x,R.y,R.z,R.w),Y.copy(R))}function q(R){fe.equals(R)===!1&&(n.viewport(R.x,R.y,R.z,R.w),fe.copy(R))}function $(R,X){let ee=c.get(X);ee===void 0&&(ee=new WeakMap,c.set(X,ee));let ne=ee.get(R);ne===void 0&&(ne=n.getUniformBlockIndex(X,R.name),n.uniformBlockBinding(X,ne,ne),ee.set(R,ne))}function se(R,X,ee){let ce=c.get(X).get(R);l[ce]!==ee&&(n.bindBufferBase(n.UNIFORM_BUFFER,ce,ee),l[ce]=ee)}function _e(){n.disable(n.BLEND),n.disable(n.CULL_FACE),n.disable(n.DEPTH_TEST),n.disable(n.POLYGON_OFFSET_FILL),n.disable(n.SCISSOR_TEST),n.disable(n.STENCIL_TEST),n.disable(n.SAMPLE_ALPHA_TO_COVERAGE),n.blendEquation(n.FUNC_ADD),n.blendFunc(n.ONE,n.ZERO),n.blendFuncSeparate(n.ONE,n.ZERO,n.ONE,n.ZERO),n.blendColor(0,0,0,0),n.colorMask(!0,!0,!0,!0),n.clearColor(0,0,0,0),n.depthMask(!0),n.depthFunc(n.LESS),o.setReversed(!1),n.clearDepth(1),n.stencilMask(4294967295),n.stencilFunc(n.ALWAYS,0,4294967295),n.stencilOp(n.KEEP,n.KEEP,n.KEEP),n.clearStencil(0),n.cullFace(n.BACK),n.frontFace(n.CCW),n.polygonOffset(0,0),n.activeTexture(n.TEXTURE0),n.bindFramebuffer(n.FRAMEBUFFER,null),n.bindFramebuffer(n.DRAW_FRAMEBUFFER,null),n.bindFramebuffer(n.READ_FRAMEBUFFER,null),n.useProgram(null),n.lineWidth(1),n.scissor(0,0,n.canvas.width,n.canvas.height),n.viewport(0,0,n.canvas.width,n.canvas.height),n.pixelStorei(n.PACK_ALIGNMENT,4),n.pixelStorei(n.UNPACK_ALIGNMENT,4),n.pixelStorei(n.UNPACK_FLIP_Y_WEBGL,!1),n.pixelStorei(n.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!1),n.pixelStorei(n.UNPACK_COLORSPACE_CONVERSION_WEBGL,n.BROWSER_DEFAULT_WEBGL),n.pixelStorei(n.PACK_ROW_LENGTH,0),n.pixelStorei(n.PACK_SKIP_PIXELS,0),n.pixelStorei(n.PACK_SKIP_ROWS,0),n.pixelStorei(n.UNPACK_ROW_LENGTH,0),n.pixelStorei(n.UNPACK_IMAGE_HEIGHT,0),n.pixelStorei(n.UNPACK_SKIP_PIXELS,0),n.pixelStorei(n.UNPACK_SKIP_ROWS,0),n.pixelStorei(n.UNPACK_SKIP_IMAGES,0),h={},d={},Z=null,ge={},u={},l={},p=new WeakMap,x=[],v=null,m=!1,f=null,M=null,T=null,w=null,E=null,b=null,g=null,S=new ze(0,0,0),I=0,C=!1,F=null,k=null,N=null,z=null,H=null,Y.set(0,0,n.canvas.width,n.canvas.height),fe.set(0,0,n.canvas.width,n.canvas.height),r.reset(),o.reset(),a.reset()}return{buffers:{color:r,depth:o,stencil:a},enable:pe,disable:Oe,bindFramebuffer:pt,getBoundFramebuffer:Ee,drawBuffers:je,useProgram:rt,setBlending:ut,setMaterial:hn,setFlipSided:ot,setCullFace:wn,setLineWidth:Tt,setPolygonOffset:Zt,setScissorTest:un,activeTexture:dn,bindTexture:L,unbindTexture:fn,compressedTexImage2D:at,compressedTexImage3D:lt,texImage2D:U,texImage3D:Q,pixelStorei:ie,getParameter:J,updateUBOMapping:$,uniformBlockBinding:se,texStorage2D:A,texStorage3D:_,texSubImage2D:re,texSubImage3D:vt,compressedTexSubImage2D:Re,compressedTexSubImage3D:Fe,scissor:oe,viewport:q,reset:_e}}function bv(n,e,t,i,s,r,o){let a=e.has("WEBGL_multisampled_render_to_texture")?e.get("WEBGL_multisampled_render_to_texture"):null,l=typeof navigator>"u"?!1:/OculusBrowser/g.test(navigator.userAgent),c=new Ne,h=new WeakMap,d=new Set,u,p=new WeakMap,x=new Set,v=new FinalizationRegistry(A=>x.delete(A)),m=!1;try{m=typeof OffscreenCanvas<"u"&&new OffscreenCanvas(1,1).getContext("2d")!==null}catch{}function f(A,_){return m?new OffscreenCanvas(A,_):js("canvas")}function M(A,_,U){let Q=1,J=Fe(A);if((J.width>U||J.height>U)&&(Q=U/Math.max(J.width,J.height)),Q<1)if(typeof HTMLImageElement<"u"&&A instanceof HTMLImageElement||typeof HTMLCanvasElement<"u"&&A instanceof HTMLCanvasElement||typeof ImageBitmap<"u"&&A instanceof ImageBitmap||typeof VideoFrame<"u"&&A instanceof VideoFrame){let ie=Math.floor(Q*J.width),oe=Math.floor(Q*J.height);u===void 0&&(u=f(ie,oe));let q=_?f(ie,oe):u;return q.width=ie,q.height=oe,q.getContext("2d").drawImage(A,0,0,ie,oe),Ie("WebGLRenderer: Texture has been resized from ("+J.width+"x"+J.height+") to ("+ie+"x"+oe+")."),q}else return"data"in A&&Ie("WebGLRenderer: Image in DataTexture is too big ("+J.width+"x"+J.height+")."),A;return A}function T(A){return A.type===Rt&&(e.has("OES_texture_float_linear")===!1||e.has("EXT_color_buffer_float")===!1)?!1:A.generateMipmaps}function w(A){n.generateMipmap(A)}function E(A){return A.isWebGLCubeRenderTarget?n.TEXTURE_CUBE_MAP:A.isWebGL3DRenderTarget?n.TEXTURE_3D:A.isWebGLArrayRenderTarget||A.isCompressedArrayTexture?n.TEXTURE_2D_ARRAY:n.TEXTURE_2D}function b(A,_,U,Q,J,ie=!1){if(A!==null){if(n[A]!==void 0)return n[A];Ie("WebGLRenderer: Attempt to use non-existing WebGL internal format '"+A+"'")}let oe;Q&&(oe=e.get("EXT_texture_norm16"),oe||Ie("WebGLRenderer: Unable to use normalized textures without EXT_texture_norm16 extension"));let q=_;if(_===n.RED&&(U===n.FLOAT&&(q=n.R32F),U===n.HALF_FLOAT&&(q=n.R16F),U===n.UNSIGNED_BYTE&&(q=n.R8),U===n.UNSIGNED_SHORT&&oe&&(q=oe.R16_EXT),U===n.SHORT&&oe&&(q=oe.R16_SNORM_EXT)),_===n.RED_INTEGER&&(U===n.UNSIGNED_BYTE&&(q=n.R8UI),U===n.UNSIGNED_SHORT&&(q=n.R16UI),U===n.UNSIGNED_INT&&(q=n.R32UI),U===n.BYTE&&(q=n.R8I),U===n.SHORT&&(q=n.R16I),U===n.INT&&(q=n.R32I)),_===n.RG&&(U===n.FLOAT&&(q=n.RG32F),U===n.HALF_FLOAT&&(q=n.RG16F),U===n.UNSIGNED_BYTE&&(q=n.RG8),U===n.UNSIGNED_SHORT&&oe&&(q=oe.RG16_EXT),U===n.SHORT&&oe&&(q=oe.RG16_SNORM_EXT)),_===n.RG_INTEGER&&(U===n.UNSIGNED_BYTE&&(q=n.RG8UI),U===n.UNSIGNED_SHORT&&(q=n.RG16UI),U===n.UNSIGNED_INT&&(q=n.RG32UI),U===n.BYTE&&(q=n.RG8I),U===n.SHORT&&(q=n.RG16I),U===n.INT&&(q=n.RG32I)),_===n.RGB_INTEGER&&(U===n.UNSIGNED_BYTE&&(q=n.RGB8UI),U===n.UNSIGNED_SHORT&&(q=n.RGB16UI),U===n.UNSIGNED_INT&&(q=n.RGB32UI),U===n.BYTE&&(q=n.RGB8I),U===n.SHORT&&(q=n.RGB16I),U===n.INT&&(q=n.RGB32I)),_===n.RGBA_INTEGER&&(U===n.UNSIGNED_BYTE&&(q=n.RGBA8UI),U===n.UNSIGNED_SHORT&&(q=n.RGBA16UI),U===n.UNSIGNED_INT&&(q=n.RGBA32UI),U===n.BYTE&&(q=n.RGBA8I),U===n.SHORT&&(q=n.RGBA16I),U===n.INT&&(q=n.RGBA32I)),_===n.RGB&&(U===n.UNSIGNED_SHORT&&oe&&(q=oe.RGB16_EXT),U===n.SHORT&&oe&&(q=oe.RGB16_SNORM_EXT),U===n.UNSIGNED_INT_5_9_9_9_REV&&(q=n.RGB9_E5),U===n.UNSIGNED_INT_10F_11F_11F_REV&&(q=n.R11F_G11F_B10F)),_===n.RGBA){let $=ie?Ks:$e.getTransfer(J);U===n.FLOAT&&(q=n.RGBA32F),U===n.HALF_FLOAT&&(q=n.RGBA16F),U===n.UNSIGNED_BYTE&&(q=$===Ke?n.SRGB8_ALPHA8:n.RGBA8),U===n.UNSIGNED_SHORT&&oe&&(q=oe.RGBA16_EXT),U===n.SHORT&&oe&&(q=oe.RGBA16_SNORM_EXT),U===n.UNSIGNED_SHORT_4_4_4_4&&(q=n.RGBA4),U===n.UNSIGNED_SHORT_5_5_5_1&&(q=n.RGB5_A1)}return(q===n.R16F||q===n.R32F||q===n.RG16F||q===n.RG32F||q===n.RGBA16F||q===n.RGBA32F)&&e.get("EXT_color_buffer_float"),q}function g(A,_){let U;return A?_===null||_===Fn||_===qi?U=n.DEPTH24_STENCIL8:_===Rt?U=n.DEPTH32F_STENCIL8:_===ws&&(U=n.DEPTH24_STENCIL8,Ie("DepthTexture: 16 bit depth attachment is not supported with stencil. Using 24-bit attachment.")):_===null||_===Fn||_===qi?U=n.DEPTH_COMPONENT24:_===Rt?U=n.DEPTH_COMPONENT32F:_===ws&&(U=n.DEPTH_COMPONENT16),U}function S(A,_){return T(A)===!0||A.isFramebufferTexture&&A.minFilter!==et&&A.minFilter!==nt?Math.log2(Math.max(_.width,_.height))+1:A.mipmaps.length>0?A.mipmaps.length:A.isCompressedTexture&&Array.isArray(A.image)?_.mipmaps.length:1}function I(A){let _=new WeakRef(A);i.get(A).__ref=_,x.add(_),v.register(A,_,_)}function C(A){let _=i.get(A).__ref;_!==void 0&&(x.delete(_),v.unregister(_))}function F(A){N(A.target)}function k(A){z(A.target)}function N(A){A.removeEventListener("dispose",F),C(A),K(A),A.isVideoTexture&&h.delete(A),A.isHTMLTexture&&d.delete(A)}function z(A){A.removeEventListener("dispose",k),C(A),j(A)}function H(){for(let A of x){let _=A.deref();_!==void 0&&(_.isRenderTarget===!0?z(_):N(_))}x.clear(),d.clear()}function K(A){let _=i.get(A);if(_.__webglInit===void 0)return;let U=A.source,Q=p.get(U);if(Q){let J=Q[_.__cacheKey];J.usedTimes--,J.usedTimes===0&&G(A),Object.keys(Q).length===0&&p.delete(U)}i.remove(A)}function G(A){let _=i.get(A);n.deleteTexture(_.__webglTexture);let U=A.source,Q=p.get(U);delete Q[_.__cacheKey],o.memory.textures--}function j(A){let _=i.get(A);_.__depthDisposeCallback&&_.__depthDisposeCallback();let U=A.depthTexture;if(U&&U.renderTarget===A&&N(U),A.isWebGLCubeRenderTarget)for(let J=0;J<6;J++){if(Array.isArray(_.__webglFramebuffer[J]))for(let ie=0;ie<_.__webglFramebuffer[J].length;ie++)n.deleteFramebuffer(_.__webglFramebuffer[J][ie]);else n.deleteFramebuffer(_.__webglFramebuffer[J]);_.__webglDepthbuffer&&n.deleteRenderbuffer(_.__webglDepthbuffer[J])}else{if(Array.isArray(_.__webglFramebuffer))for(let J=0;J<_.__webglFramebuffer.length;J++)n.deleteFramebuffer(_.__webglFramebuffer[J]);else n.deleteFramebuffer(_.__webglFramebuffer);if(_.__webglDepthbuffer&&n.deleteRenderbuffer(_.__webglDepthbuffer),_.__webglMultisampledFramebuffer&&n.deleteFramebuffer(_.__webglMultisampledFramebuffer),_.__webglColorRenderbuffer)for(let J=0;J<_.__webglColorRenderbuffer.length;J++)_.__webglColorRenderbuffer[J]&&n.deleteRenderbuffer(_.__webglColorRenderbuffer[J]);_.__webglDepthRenderbuffer&&n.deleteRenderbuffer(_.__webglDepthRenderbuffer)}let Q=A.textures;for(let J=0,ie=Q.length;J<ie;J++){let oe=i.get(Q[J]);oe.__webglTexture&&(n.deleteTexture(oe.__webglTexture),o.memory.textures--),i.remove(Q[J])}i.remove(A)}let W=0;function Z(){W=0}function ge(){return W}function ve(A){W=A}function He(){let A=W;return A>=s.maxTextures&&Ie("WebGLTextures: Trying to use "+(A+1)+" texture units while this GPU supports only "+s.maxTextures),W+=1,A}function Y(A){let _=[];return _.push(A.wrapS),_.push(A.wrapT),_.push(A.wrapR||0),_.push(A.magFilter),_.push(A.minFilter),_.push(A.anisotropy),_.push(A.internalFormat),_.push(A.format),_.push(A.type),_.push(A.generateMipmaps),_.push(A.mipmapsAutoUpdate),_.push(A.premultiplyAlpha),_.push(A.flipY),_.push(A.unpackAlignment),_.push(A.colorSpace),_.join()}function fe(A,_){let U=i.get(A);if(A.isVideoTexture&&vt(A),A.isRenderTargetTexture===!1&&A.isExternalTexture!==!0&&A.version>0&&U.__version!==A.version){let Q=A.image;if(Q===null)Ie("WebGLRenderer: Texture marked for update but no image data found.");else if(Q.complete===!1)Ie("WebGLRenderer: Texture marked for update but image is incomplete");else{ut(U,A,_);return}}else A.isExternalTexture&&(U.__webglTexture=A.sourceTexture?A.sourceTexture:null);t.bindTexture(n.TEXTURE_2D,U.__webglTexture,n.TEXTURE0+_)}function ye(A,_){let U=i.get(A);if(A.isRenderTargetTexture===!1&&A.version>0&&U.__version!==A.version){ut(U,A,_);return}else A.isExternalTexture&&(U.__webglTexture=A.sourceTexture?A.sourceTexture:null);t.bindTexture(n.TEXTURE_2D_ARRAY,U.__webglTexture,n.TEXTURE0+_)}function Te(A,_){let U=i.get(A);if(A.isRenderTargetTexture===!1&&A.version>0&&U.__version!==A.version){ut(U,A,_);return}t.bindTexture(n.TEXTURE_3D,U.__webglTexture,n.TEXTURE0+_)}function pe(A,_){let U=i.get(A);if(A.version>0&&U.__version!==A.version){hn(U,A,_);return}t.bindTexture(n.TEXTURE_CUBE_MAP,U.__webglTexture,n.TEXTURE0+_)}let Oe={[vn]:n.REPEAT,[Gn]:n.CLAMP_TO_EDGE,[xo]:n.MIRRORED_REPEAT},pt={[et]:n.NEAREST,[Go]:n.NEAREST_MIPMAP_NEAREST,[fc]:n.NEAREST_MIPMAP_LINEAR,[nt]:n.LINEAR,[Bu]:n.LINEAR_MIPMAP_NEAREST,[ui]:n.LINEAR_MIPMAP_LINEAR},Ee={[ku]:n.NEVER,[bc]:n.ALWAYS,[Hu]:n.LESS,[yc]:n.LEQUAL,[Wu]:n.EQUAL,[Mc]:n.GEQUAL,[Xu]:n.GREATER,[qu]:n.NOTEQUAL};function je(A,_){let U=_.magFilter,Q=_.minFilter;if(_.type===Rt&&_.format!==kn&&_.format!==qn&&e.has("OES_texture_float_linear")===!1&&((U!==et||Q!==et&&Q!==Go)&&Vn("WebGLRenderer: Unable to use linear filtering with floating point textures. OES_texture_float_linear not supported on this device. Falling back to nearest filtering."),U=et,Q=Q!==et&&Q!==nt&&_.mipmaps.length>0?Go:et),n.texParameteri(A,n.TEXTURE_WRAP_S,Oe[_.wrapS]),n.texParameteri(A,n.TEXTURE_WRAP_T,Oe[_.wrapT]),(A===n.TEXTURE_3D||A===n.TEXTURE_2D_ARRAY)&&n.texParameteri(A,n.TEXTURE_WRAP_R,Oe[_.wrapR]),n.texParameteri(A,n.TEXTURE_MAG_FILTER,pt[U]),n.texParameteri(A,n.TEXTURE_MIN_FILTER,pt[Q]),_.compareFunction&&(n.texParameteri(A,n.TEXTURE_COMPARE_MODE,n.COMPARE_REF_TO_TEXTURE),n.texParameteri(A,n.TEXTURE_COMPARE_FUNC,Ee[_.compareFunction])),e.has("EXT_texture_filter_anisotropic")===!0){if(_.magFilter===et||_.minFilter!==fc&&_.minFilter!==ui||_.type===Rt&&e.has("OES_texture_float_linear")===!1)return;if(_.anisotropy>1||i.get(_).__currentAnisotropy){let J=e.get("EXT_texture_filter_anisotropic");n.texParameterf(A,J.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(_.anisotropy,s.getMaxAnisotropy())),i.get(_).__currentAnisotropy=_.anisotropy}}}function rt(A,_){let U=!1;A.__webglInit===void 0&&(A.__webglInit=!0,_.addEventListener("dispose",F),I(_));let Q=_.source,J=p.get(Q);J===void 0&&(J={},p.set(Q,J));let ie=Y(_);if(ie!==A.__cacheKey){J[ie]===void 0&&(J[ie]={texture:n.createTexture(),usedTimes:0},o.memory.textures++,U=!0),J[ie].usedTimes++;let oe=J[A.__cacheKey];oe!==void 0&&(J[A.__cacheKey].usedTimes--,oe.usedTimes===0&&G(_)),A.__cacheKey=ie,A.__webglTexture=J[ie].texture}return U}function Xe(A,_,U){return Math.floor(Math.floor(A/U)/_)}function At(A,_,U,Q){let ie=A.updateRanges;if(ie.length===0)t.texSubImage2D(n.TEXTURE_2D,0,0,0,_.width,_.height,U,Q,_.data);else{ie.sort((_e,R)=>_e.start-R.start);let oe=0;for(let _e=1;_e<ie.length;_e++){let R=ie[oe],X=ie[_e],ee=R.start+R.count,ne=Xe(X.start,_.width,4),ce=Xe(R.start,_.width,4);X.start<=ee+1&&ne===ce&&Xe(X.start+X.count-1,_.width,4)===ne?R.count=Math.max(R.count,X.start+X.count-R.start):(++oe,ie[oe]=X)}ie.length=oe+1;let q=t.getParameter(n.UNPACK_ROW_LENGTH),$=t.getParameter(n.UNPACK_SKIP_PIXELS),se=t.getParameter(n.UNPACK_SKIP_ROWS);t.pixelStorei(n.UNPACK_ROW_LENGTH,_.width);for(let _e=0,R=ie.length;_e<R;_e++){let X=ie[_e],ee=Math.floor(X.start/4),ne=Math.ceil(X.count/4),ce=ee%_.width,he=Math.floor(ee/_.width),Ce=ne,te=1;t.pixelStorei(n.UNPACK_SKIP_PIXELS,ce),t.pixelStorei(n.UNPACK_SKIP_ROWS,he),t.texSubImage2D(n.TEXTURE_2D,0,ce,he,Ce,te,U,Q,_.data)}A.clearUpdateRanges(),t.pixelStorei(n.UNPACK_ROW_LENGTH,q),t.pixelStorei(n.UNPACK_SKIP_PIXELS,$),t.pixelStorei(n.UNPACK_SKIP_ROWS,se)}}function ut(A,_,U){let Q=n.TEXTURE_2D;(_.isDataArrayTexture||_.isCompressedArrayTexture)&&(Q=n.TEXTURE_2D_ARRAY),_.isData3DTexture&&(Q=n.TEXTURE_3D);let J=rt(A,_),ie=_.source;t.bindTexture(Q,A.__webglTexture,n.TEXTURE0+U);let oe=i.get(ie);if(ie.version!==oe.__version||J===!0){if(t.activeTexture(n.TEXTURE0+U),(typeof ImageBitmap<"u"&&_.image instanceof ImageBitmap)===!1){let te=$e.getPrimaries($e.workingColorSpace),Be=_.colorSpace===di?null:$e.getPrimaries(_.colorSpace),we=_.colorSpace===di||te===Be?n.NONE:n.BROWSER_DEFAULT_WEBGL;t.pixelStorei(n.UNPACK_FLIP_Y_WEBGL,_.flipY),t.pixelStorei(n.UNPACK_PREMULTIPLY_ALPHA_WEBGL,_.premultiplyAlpha),t.pixelStorei(n.UNPACK_COLORSPACE_CONVERSION_WEBGL,we)}t.pixelStorei(n.UNPACK_ALIGNMENT,_.unpackAlignment);let $=M(_.image,!1,s.maxTextureSize);$=Re(_,$);let se=r.convert(_.format,_.colorSpace),_e=r.convert(_.type),R=b(_.internalFormat,se,_e,_.normalized,_.colorSpace,_.isVideoTexture);je(Q,_);let X,ee=_.mipmaps,ne=_.isVideoTexture!==!0,ce=oe.__version===void 0||J===!0,he=ie.dataReady,Ce=S(_,$);if(_.isDepthTexture)R=g(_.format===qn,_.type),ce&&(ne?t.texStorage2D(n.TEXTURE_2D,1,R,$.width,$.height):t.texImage2D(n.TEXTURE_2D,0,R,$.width,$.height,0,se,_e,null));else if(_.isDataTexture)if(ee.length>0){ne&&ce&&t.texStorage2D(n.TEXTURE_2D,Ce,R,ee[0].width,ee[0].height);for(let te=0,Be=ee.length;te<Be;te++)X=ee[te],ne?he&&t.texSubImage2D(n.TEXTURE_2D,te,0,0,X.width,X.height,se,_e,X.data):t.texImage2D(n.TEXTURE_2D,te,R,X.width,X.height,0,se,_e,X.data);_.generateMipmaps=!1}else ne?(ce&&t.texStorage2D(n.TEXTURE_2D,Ce,R,$.width,$.height),he&&At(_,$,se,_e)):t.texImage2D(n.TEXTURE_2D,0,R,$.width,$.height,0,se,_e,$.data);else if(_.isCompressedTexture)if(_.isCompressedArrayTexture){ne&&ce&&t.texStorage3D(n.TEXTURE_2D_ARRAY,Ce,R,ee[0].width,ee[0].height,$.depth);for(let te=0,Be=ee.length;te<Be;te++)if(X=ee[te],_.format!==Ut)if(se!==null)if(ne){if(he)if(_.layerUpdates.size>0){let we=Cc(X.width,X.height,_.format,_.type);for(let ue of _.layerUpdates){let Ge=X.data.subarray(ue*we/X.data.BYTES_PER_ELEMENT,(ue+1)*we/X.data.BYTES_PER_ELEMENT);t.compressedTexSubImage3D(n.TEXTURE_2D_ARRAY,te,0,0,ue,X.width,X.height,1,se,Ge)}}else t.compressedTexSubImage3D(n.TEXTURE_2D_ARRAY,te,0,0,0,X.width,X.height,$.depth,se,X.data)}else t.compressedTexImage3D(n.TEXTURE_2D_ARRAY,te,R,X.width,X.height,$.depth,0,X.data,0,0);else Ie("WebGLRenderer: Attempt to load unsupported compressed texture format in .uploadTexture()");else ne?he&&t.texSubImage3D(n.TEXTURE_2D_ARRAY,te,0,0,0,X.width,X.height,$.depth,se,_e,X.data):t.texImage3D(n.TEXTURE_2D_ARRAY,te,R,X.width,X.height,$.depth,0,se,_e,X.data);_.layerUpdates.size>0&&_.clearLayerUpdates()}else{ne&&ce&&t.texStorage2D(n.TEXTURE_2D,Ce,R,ee[0].width,ee[0].height);for(let te=0,Be=ee.length;te<Be;te++)X=ee[te],_.format!==Ut?se!==null?ne?he&&t.compressedTexSubImage2D(n.TEXTURE_2D,te,0,0,X.width,X.height,se,X.data):t.compressedTexImage2D(n.TEXTURE_2D,te,R,X.width,X.height,0,X.data):Ie("WebGLRenderer: Attempt to load unsupported compressed texture format in .uploadTexture()"):ne?he&&t.texSubImage2D(n.TEXTURE_2D,te,0,0,X.width,X.height,se,_e,X.data):t.texImage2D(n.TEXTURE_2D,te,R,X.width,X.height,0,se,_e,X.data)}else if(_.isDataArrayTexture)if(ne){if(ce&&t.texStorage3D(n.TEXTURE_2D_ARRAY,Ce,R,$.width,$.height,$.depth),he)if(_.layerUpdates.size>0){let te=Cc($.width,$.height,_.format,_.type);for(let Be of _.layerUpdates){let we=$.data.subarray(Be*te/$.data.BYTES_PER_ELEMENT,(Be+1)*te/$.data.BYTES_PER_ELEMENT);t.texSubImage3D(n.TEXTURE_2D_ARRAY,0,0,0,Be,$.width,$.height,1,se,_e,we)}_.clearLayerUpdates()}else t.texSubImage3D(n.TEXTURE_2D_ARRAY,0,0,0,0,$.width,$.height,$.depth,se,_e,$.data)}else t.texImage3D(n.TEXTURE_2D_ARRAY,0,R,$.width,$.height,$.depth,0,se,_e,$.data);else if(_.isData3DTexture)ne?(ce&&t.texStorage3D(n.TEXTURE_3D,Ce,R,$.width,$.height,$.depth),he&&t.texSubImage3D(n.TEXTURE_3D,0,0,0,0,$.width,$.height,$.depth,se,_e,$.data)):t.texImage3D(n.TEXTURE_3D,0,R,$.width,$.height,$.depth,0,se,_e,$.data);else if(_.isFramebufferTexture){if(ce)if(ne)t.texStorage2D(n.TEXTURE_2D,Ce,R,$.width,$.height);else{let te=$.width,Be=$.height;for(let we=0;we<Ce;we++)t.texImage2D(n.TEXTURE_2D,we,R,te,Be,0,se,_e,null),te>>=1,Be>>=1}}else if(_.isHTMLTexture){if(typeof n.texElementSubImage2D=="function"){let te=n.canvas;if(te.getAttribute("content")!=="drawable"&&te.setAttribute("content","drawable"),$.hasAttribute("drawable")||$.setAttribute("drawable",""),$.parentNode!==te){te.appendChild($),d.add(_),te.onpaint=Ge=>{let mt=Ge.changedElements;for(let An of d)mt.includes(An.image)&&(An.needsUpdate=!0)},te.requestPaint();return}let Be;try{Be=te.getElementImageDefaultSize($)}catch(Ge){if(Ge.name!=="InvalidStateError")throw Ge;te.requestPaint();return}let we=Math.ceil(Be.width),ue=Math.ceil(Be.height);if(we===0||ue===0)return;(ce||A.__width!==we||A.__height!==ue)&&(t.texImage2D(n.TEXTURE_2D,0,n.RGBA8,we,ue,0,n.RGBA,n.UNSIGNED_BYTE,null),A.__width=we,A.__height=ue),n.texElementSubImage2D(n.TEXTURE_2D,0,0,0,$,{width:we,height:ue}),n.texParameteri(n.TEXTURE_2D,n.TEXTURE_MIN_FILTER,n.LINEAR),n.texParameteri(n.TEXTURE_2D,n.TEXTURE_WRAP_S,n.CLAMP_TO_EDGE),n.texParameteri(n.TEXTURE_2D,n.TEXTURE_WRAP_T,n.CLAMP_TO_EDGE)}}else if(ee.length>0){if(ne&&ce){let te=Fe(ee[0]);t.texStorage2D(n.TEXTURE_2D,Ce,R,te.width,te.height)}for(let te=0,Be=ee.length;te<Be;te++)X=ee[te],ne?he&&t.texSubImage2D(n.TEXTURE_2D,te,0,0,se,_e,X):t.texImage2D(n.TEXTURE_2D,te,R,se,_e,X);_.generateMipmaps=!1}else if(ne){if(ce){let te=Fe($);t.texStorage2D(n.TEXTURE_2D,Ce,R,te.width,te.height)}he&&t.texSubImage2D(n.TEXTURE_2D,0,0,0,se,_e,$)}else t.texImage2D(n.TEXTURE_2D,0,R,se,_e,$);T(_)&&_.mipmapsAutoUpdate===!0&&w(Q),oe.__version=ie.version,_.onUpdate&&_.onUpdate(_)}A.__version=_.version}function hn(A,_,U){if(_.image.length!==6)return;let Q=rt(A,_),J=_.source;t.bindTexture(n.TEXTURE_CUBE_MAP,A.__webglTexture,n.TEXTURE0+U);let ie=i.get(J);if(J.version!==ie.__version||Q===!0){t.activeTexture(n.TEXTURE0+U);let oe=$e.getPrimaries($e.workingColorSpace),q=_.colorSpace===di?null:$e.getPrimaries(_.colorSpace),$=_.colorSpace===di||oe===q?n.NONE:n.BROWSER_DEFAULT_WEBGL;t.pixelStorei(n.UNPACK_FLIP_Y_WEBGL,_.flipY),t.pixelStorei(n.UNPACK_PREMULTIPLY_ALPHA_WEBGL,_.premultiplyAlpha),t.pixelStorei(n.UNPACK_ALIGNMENT,_.unpackAlignment),t.pixelStorei(n.UNPACK_COLORSPACE_CONVERSION_WEBGL,$);let se=_.isCompressedTexture||_.image[0].isCompressedTexture,_e=_.image[0]&&_.image[0].isDataTexture,R=[];for(let ue=0;ue<6;ue++)!se&&!_e?R[ue]=M(_.image[ue],!0,s.maxCubemapSize):R[ue]=_e?_.image[ue].image:_.image[ue],R[ue]=Re(_,R[ue]);let X=R[0],ee=r.convert(_.format,_.colorSpace),ne=r.convert(_.type),ce=b(_.internalFormat,ee,ne,_.normalized,_.colorSpace),he=_.isVideoTexture!==!0,Ce=ie.__version===void 0||Q===!0,te=J.dataReady,Be=S(_,X);je(n.TEXTURE_CUBE_MAP,_);let we;if(_.isDepthTexture){if(ce=g(_.format===qn,_.type),Ce)if(he)t.texStorage2D(n.TEXTURE_CUBE_MAP,1,ce,X.width,X.height);else for(let ue=0;ue<6;ue++)t.texImage2D(n.TEXTURE_CUBE_MAP_POSITIVE_X+ue,0,ce,X.width,X.height,0,ee,ne,null)}else if(se){he&&Ce&&t.texStorage2D(n.TEXTURE_CUBE_MAP,Be,ce,X.width,X.height);for(let ue=0;ue<6;ue++){we=R[ue].mipmaps;for(let Ge=0;Ge<we.length;Ge++){let mt=we[Ge];_.format!==Ut?ee!==null?he?te&&t.compressedTexSubImage2D(n.TEXTURE_CUBE_MAP_POSITIVE_X+ue,Ge,0,0,mt.width,mt.height,ee,mt.data):t.compressedTexImage2D(n.TEXTURE_CUBE_MAP_POSITIVE_X+ue,Ge,ce,mt.width,mt.height,0,mt.data):Ie("WebGLRenderer: Attempt to load unsupported compressed texture format in .setTextureCube()"):he?te&&t.texSubImage2D(n.TEXTURE_CUBE_MAP_POSITIVE_X+ue,Ge,0,0,mt.width,mt.height,ee,ne,mt.data):t.texImage2D(n.TEXTURE_CUBE_MAP_POSITIVE_X+ue,Ge,ce,mt.width,mt.height,0,ee,ne,mt.data)}}}else{if(we=_.mipmaps,he&&Ce){we.length>0&&Be++;let ue=Fe(R[0]);t.texStorage2D(n.TEXTURE_CUBE_MAP,Be,ce,ue.width,ue.height)}for(let ue=0;ue<6;ue++)if(_e){he?te&&t.texSubImage2D(n.TEXTURE_CUBE_MAP_POSITIVE_X+ue,0,0,0,R[ue].width,R[ue].height,ee,ne,R[ue].data):t.texImage2D(n.TEXTURE_CUBE_MAP_POSITIVE_X+ue,0,ce,R[ue].width,R[ue].height,0,ee,ne,R[ue].data);for(let Ge=0;Ge<we.length;Ge++){let An=we[Ge].image[ue].image;he?te&&t.texSubImage2D(n.TEXTURE_CUBE_MAP_POSITIVE_X+ue,Ge+1,0,0,An.width,An.height,ee,ne,An.data):t.texImage2D(n.TEXTURE_CUBE_MAP_POSITIVE_X+ue,Ge+1,ce,An.width,An.height,0,ee,ne,An.data)}}else{he?te&&t.texSubImage2D(n.TEXTURE_CUBE_MAP_POSITIVE_X+ue,0,0,0,ee,ne,R[ue]):t.texImage2D(n.TEXTURE_CUBE_MAP_POSITIVE_X+ue,0,ce,ee,ne,R[ue]);for(let Ge=0;Ge<we.length;Ge++){let mt=we[Ge];he?te&&t.texSubImage2D(n.TEXTURE_CUBE_MAP_POSITIVE_X+ue,Ge+1,0,0,ee,ne,mt.image[ue]):t.texImage2D(n.TEXTURE_CUBE_MAP_POSITIVE_X+ue,Ge+1,ce,ee,ne,mt.image[ue])}}}T(_)&&_.mipmapsAutoUpdate===!0&&w(n.TEXTURE_CUBE_MAP),ie.__version=J.version,_.onUpdate&&_.onUpdate(_)}A.__version=_.version}function ot(A,_,U,Q,J,ie){let oe=r.convert(U.format,U.colorSpace),q=r.convert(U.type),$=b(U.internalFormat,oe,q,U.normalized,U.colorSpace),se=i.get(_),_e=i.get(U);if(_e.__renderTarget=_,!se.__hasExternalTextures){let R=Math.max(1,_.width>>ie),X=Math.max(1,_.height>>ie);J===n.TEXTURE_3D||J===n.TEXTURE_2D_ARRAY?t.texImage3D(J,ie,$,R,X,_.depth,0,oe,q,null):t.texImage2D(J,ie,$,R,X,0,oe,q,null)}t.bindFramebuffer(n.FRAMEBUFFER,A),re(_)?a.framebufferTexture2DMultisampleEXT(n.FRAMEBUFFER,Q,J,_e.__webglTexture,0,lt(_)):(J===n.TEXTURE_2D||J>=n.TEXTURE_CUBE_MAP_POSITIVE_X&&J<=n.TEXTURE_CUBE_MAP_NEGATIVE_Z)&&n.framebufferTexture2D(n.FRAMEBUFFER,Q,J,_e.__webglTexture,ie),t.bindFramebuffer(n.FRAMEBUFFER,null)}function wn(A,_,U){if(n.bindRenderbuffer(n.RENDERBUFFER,A),_.depthBuffer){let Q=_.depthTexture,J=Q&&Q.isDepthTexture?Q.type:null,ie=g(_.stencilBuffer,J),oe=_.stencilBuffer?n.DEPTH_STENCIL_ATTACHMENT:n.DEPTH_ATTACHMENT;re(_)?a.renderbufferStorageMultisampleEXT(n.RENDERBUFFER,lt(_),ie,_.width,_.height):U?n.renderbufferStorageMultisample(n.RENDERBUFFER,lt(_),ie,_.width,_.height):n.renderbufferStorage(n.RENDERBUFFER,ie,_.width,_.height),n.framebufferRenderbuffer(n.FRAMEBUFFER,oe,n.RENDERBUFFER,A)}else{let Q=_.textures;for(let J=0;J<Q.length;J++){let ie=Q[J],oe=r.convert(ie.format,ie.colorSpace),q=r.convert(ie.type),$=b(ie.internalFormat,oe,q,ie.normalized,ie.colorSpace);re(_)?a.renderbufferStorageMultisampleEXT(n.RENDERBUFFER,lt(_),$,_.width,_.height):U?n.renderbufferStorageMultisample(n.RENDERBUFFER,lt(_),$,_.width,_.height):n.renderbufferStorage(n.RENDERBUFFER,$,_.width,_.height)}}n.bindRenderbuffer(n.RENDERBUFFER,null)}function Tt(A,_,U){let Q=_.isWebGLCubeRenderTarget===!0;if(t.bindFramebuffer(n.FRAMEBUFFER,A),!(_.depthTexture&&_.depthTexture.isDepthTexture))throw new Error("THREE.WebGLTextures: renderTarget.depthTexture must be an instance of THREE.DepthTexture.");let J=i.get(_.depthTexture);J.__renderTarget=_;let ie=Q?_.depthTexture.image[0]:_.depthTexture.image;(!J.__webglTexture||ie.width!==_.width||ie.height!==_.height)&&(ie.width=_.width,ie.height=_.height,_.depthTexture.needsUpdate=!0),Q?pe(_.depthTexture,0):fe(_.depthTexture,0);let oe=J.__webglTexture,q=lt(_),$=Q?n.TEXTURE_CUBE_MAP_POSITIVE_X+U:n.TEXTURE_2D,se=_.depthTexture.format===qn?n.DEPTH_STENCIL_ATTACHMENT:n.DEPTH_ATTACHMENT;if(_.depthTexture.format===kn)re(_)?a.framebufferTexture2DMultisampleEXT(n.FRAMEBUFFER,se,$,oe,0,q):n.framebufferTexture2D(n.FRAMEBUFFER,se,$,oe,0);else if(_.depthTexture.format===qn)re(_)?a.framebufferTexture2DMultisampleEXT(n.FRAMEBUFFER,se,$,oe,0,q):n.framebufferTexture2D(n.FRAMEBUFFER,se,$,oe,0);else throw new Error("THREE.WebGLTextures: Unknown depthTexture format.")}function Zt(A){let _=i.get(A),U=A.isWebGLCubeRenderTarget===!0;if(_.__boundDepthTexture!==A.depthTexture){let Q=A.depthTexture;if(_.__depthDisposeCallback&&_.__depthDisposeCallback(),Q){let J=()=>{delete _.__boundDepthTexture,delete _.__depthDisposeCallback,Q.removeEventListener("dispose",J)};Q.addEventListener("dispose",J),_.__depthDisposeCallback=J}_.__boundDepthTexture=Q}if(A.depthTexture&&!_.__autoAllocateDepthBuffer)if(U)for(let Q=0;Q<6;Q++)Tt(_.__webglFramebuffer[Q],A,Q);else A.texture.mipmaps.length>0?Tt(_.__webglFramebuffer[0],A,0):Tt(_.__webglFramebuffer,A,0);else if(U){_.__webglDepthbuffer=[];for(let Q=0;Q<6;Q++)if(t.bindFramebuffer(n.FRAMEBUFFER,_.__webglFramebuffer[Q]),_.__webglDepthbuffer[Q]===void 0)_.__webglDepthbuffer[Q]=n.createRenderbuffer(),wn(_.__webglDepthbuffer[Q],A,!1);else{let J=A.stencilBuffer?n.DEPTH_STENCIL_ATTACHMENT:n.DEPTH_ATTACHMENT,ie=_.__webglDepthbuffer[Q];n.bindRenderbuffer(n.RENDERBUFFER,ie),n.framebufferRenderbuffer(n.FRAMEBUFFER,J,n.RENDERBUFFER,ie)}}else if(A.texture.mipmaps.length>0?t.bindFramebuffer(n.FRAMEBUFFER,_.__webglFramebuffer[0]):t.bindFramebuffer(n.FRAMEBUFFER,_.__webglFramebuffer),_.__webglDepthbuffer===void 0)_.__webglDepthbuffer=n.createRenderbuffer(),wn(_.__webglDepthbuffer,A,!1);else{let J=A.stencilBuffer?n.DEPTH_STENCIL_ATTACHMENT:n.DEPTH_ATTACHMENT,ie=_.__webglDepthbuffer;n.bindRenderbuffer(n.RENDERBUFFER,ie),n.framebufferRenderbuffer(n.FRAMEBUFFER,J,n.RENDERBUFFER,ie)}t.bindFramebuffer(n.FRAMEBUFFER,null)}function un(A,_,U){let Q=i.get(A);_!==void 0&&ot(Q.__webglFramebuffer,A,A.texture,n.COLOR_ATTACHMENT0,n.TEXTURE_2D,0),U!==void 0&&Zt(A)}function dn(A){let _=A.texture,U=i.get(A),Q=i.get(_);A.addEventListener("dispose",k),I(A);let J=A.textures,ie=A.isWebGLCubeRenderTarget===!0,oe=J.length>1;if(oe||(Q.__webglTexture===void 0&&(Q.__webglTexture=n.createTexture()),Q.__version=_.version,o.memory.textures++),ie){U.__webglFramebuffer=[];for(let q=0;q<6;q++)if(_.mipmaps.length>0){U.__webglFramebuffer[q]=[];for(let $=0;$<_.mipmaps.length;$++)U.__webglFramebuffer[q][$]=n.createFramebuffer()}else U.__webglFramebuffer[q]=n.createFramebuffer()}else{if(_.mipmaps.length>0){U.__webglFramebuffer=[];for(let q=0;q<_.mipmaps.length;q++)U.__webglFramebuffer[q]=n.createFramebuffer()}else U.__webglFramebuffer=n.createFramebuffer();if(oe)for(let q=0,$=J.length;q<$;q++){let se=i.get(J[q]);se.__webglTexture===void 0&&(se.__webglTexture=n.createTexture(),o.memory.textures++)}if(A.samples>0&&re(A)===!1){U.__webglMultisampledFramebuffer=n.createFramebuffer(),U.__webglColorRenderbuffer=[],t.bindFramebuffer(n.FRAMEBUFFER,U.__webglMultisampledFramebuffer);for(let q=0;q<J.length;q++){let $=J[q];U.__webglColorRenderbuffer[q]=n.createRenderbuffer(),n.bindRenderbuffer(n.RENDERBUFFER,U.__webglColorRenderbuffer[q]);let se=r.convert($.format,$.colorSpace),_e=r.convert($.type),R=b($.internalFormat,se,_e,$.normalized,$.colorSpace,A.isXRRenderTarget===!0),X=lt(A);n.renderbufferStorageMultisample(n.RENDERBUFFER,X,R,A.width,A.height),n.framebufferRenderbuffer(n.FRAMEBUFFER,n.COLOR_ATTACHMENT0+q,n.RENDERBUFFER,U.__webglColorRenderbuffer[q])}n.bindRenderbuffer(n.RENDERBUFFER,null),A.depthBuffer&&(U.__webglDepthRenderbuffer=n.createRenderbuffer(),wn(U.__webglDepthRenderbuffer,A,!0)),t.bindFramebuffer(n.FRAMEBUFFER,null)}}if(ie){t.bindTexture(n.TEXTURE_CUBE_MAP,Q.__webglTexture),je(n.TEXTURE_CUBE_MAP,_);for(let q=0;q<6;q++)if(_.mipmaps.length>0)for(let $=0;$<_.mipmaps.length;$++)ot(U.__webglFramebuffer[q][$],A,_,n.COLOR_ATTACHMENT0,n.TEXTURE_CUBE_MAP_POSITIVE_X+q,$);else ot(U.__webglFramebuffer[q],A,_,n.COLOR_ATTACHMENT0,n.TEXTURE_CUBE_MAP_POSITIVE_X+q,0);T(_)?w(n.TEXTURE_CUBE_MAP):_.mipmaps.length>0&&n.texParameteri(n.TEXTURE_CUBE_MAP,n.TEXTURE_MAX_LEVEL,_.mipmaps.length-1),t.unbindTexture()}else if(oe){for(let q=0,$=J.length;q<$;q++){let se=J[q],_e=i.get(se),R=n.TEXTURE_2D;(A.isWebGL3DRenderTarget||A.isWebGLArrayRenderTarget)&&(R=A.isWebGL3DRenderTarget?n.TEXTURE_3D:n.TEXTURE_2D_ARRAY),t.bindTexture(R,_e.__webglTexture),je(R,se),ot(U.__webglFramebuffer,A,se,n.COLOR_ATTACHMENT0+q,R,0),T(se)&&w(R)}t.unbindTexture()}else{let q=n.TEXTURE_2D;if((A.isWebGL3DRenderTarget||A.isWebGLArrayRenderTarget)&&(q=A.isWebGL3DRenderTarget?n.TEXTURE_3D:n.TEXTURE_2D_ARRAY),t.bindTexture(q,Q.__webglTexture),je(q,_),_.mipmaps.length>0)for(let $=0;$<_.mipmaps.length;$++)ot(U.__webglFramebuffer[$],A,_,n.COLOR_ATTACHMENT0,q,$);else ot(U.__webglFramebuffer,A,_,n.COLOR_ATTACHMENT0,q,0);T(_)?w(q):_.mipmaps.length>0&&n.texParameteri(q,n.TEXTURE_MAX_LEVEL,_.mipmaps.length-1),t.unbindTexture()}A.depthBuffer&&Zt(A)}function L(A){let _=A.textures;for(let U=0,Q=_.length;U<Q;U++){let J=_[U];if(T(J)&&J.mipmapsAutoUpdate===!0){let ie=E(A),oe=i.get(J).__webglTexture;t.bindTexture(ie,oe),w(ie),t.unbindTexture()}}}let fn=[];function at(A){if(A.samples>0){if(re(A)===!1){let _=A.textures,U=A.width,Q=A.height,J=n.COLOR_BUFFER_BIT,ie=A.stencilBuffer?n.DEPTH_STENCIL_ATTACHMENT:n.DEPTH_ATTACHMENT,oe=i.get(A),q=_.length>1;if(q)for(let se=0;se<_.length;se++)t.bindFramebuffer(n.FRAMEBUFFER,oe.__webglMultisampledFramebuffer),n.framebufferRenderbuffer(n.FRAMEBUFFER,n.COLOR_ATTACHMENT0+se,n.RENDERBUFFER,null),t.bindFramebuffer(n.FRAMEBUFFER,oe.__webglFramebuffer),n.framebufferTexture2D(n.DRAW_FRAMEBUFFER,n.COLOR_ATTACHMENT0+se,n.TEXTURE_2D,null,0);t.bindFramebuffer(n.READ_FRAMEBUFFER,oe.__webglMultisampledFramebuffer),A.texture.mipmaps.length>0?t.bindFramebuffer(n.DRAW_FRAMEBUFFER,oe.__webglFramebuffer[0]):t.bindFramebuffer(n.DRAW_FRAMEBUFFER,oe.__webglFramebuffer);for(let se=0;se<_.length;se++){if(A.resolveDepthBuffer&&(A.depthBuffer&&(J|=n.DEPTH_BUFFER_BIT),A.stencilBuffer&&A.resolveStencilBuffer&&(J|=n.STENCIL_BUFFER_BIT)),q){n.framebufferRenderbuffer(n.READ_FRAMEBUFFER,n.COLOR_ATTACHMENT0,n.RENDERBUFFER,oe.__webglColorRenderbuffer[se]);let _e=i.get(_[se]).__webglTexture;n.framebufferTexture2D(n.DRAW_FRAMEBUFFER,n.COLOR_ATTACHMENT0,n.TEXTURE_2D,_e,0)}n.blitFramebuffer(0,0,U,Q,0,0,U,Q,J,n.NEAREST),l===!0&&(fn.length=0,fn.push(n.COLOR_ATTACHMENT0+se),A.depthBuffer&&A.storeMultisampledDepthBuffer===!1&&fn.push(ie),n.invalidateFramebuffer(n.READ_FRAMEBUFFER,fn))}if(t.bindFramebuffer(n.READ_FRAMEBUFFER,null),t.bindFramebuffer(n.DRAW_FRAMEBUFFER,null),q)for(let se=0;se<_.length;se++){t.bindFramebuffer(n.FRAMEBUFFER,oe.__webglMultisampledFramebuffer),n.framebufferRenderbuffer(n.FRAMEBUFFER,n.COLOR_ATTACHMENT0+se,n.RENDERBUFFER,oe.__webglColorRenderbuffer[se]);let _e=i.get(_[se]).__webglTexture;t.bindFramebuffer(n.FRAMEBUFFER,oe.__webglFramebuffer),n.framebufferTexture2D(n.DRAW_FRAMEBUFFER,n.COLOR_ATTACHMENT0+se,n.TEXTURE_2D,_e,0)}t.bindFramebuffer(n.DRAW_FRAMEBUFFER,oe.__webglMultisampledFramebuffer)}else if(A.depthBuffer&&A.storeMultisampledDepthBuffer===!1&&l){let _=A.stencilBuffer?n.DEPTH_STENCIL_ATTACHMENT:n.DEPTH_ATTACHMENT;n.invalidateFramebuffer(n.DRAW_FRAMEBUFFER,[_])}}}function lt(A){return Math.min(s.maxSamples,A.samples)}function re(A){let _=i.get(A);return A.samples>0&&e.has("WEBGL_multisampled_render_to_texture")===!0&&_.__useRenderToTexture!==!1}function vt(A){let _=o.render.frame;h.get(A)!==_&&(h.set(A,_),A.update())}function Re(A,_){let U=A.colorSpace,Q=A.format,J=A.type;return A.isCompressedTexture===!0||A.isVideoTexture===!0||U!==Js&&U!==di&&($e.getTransfer(U)===Ke?(Q!==Ut||J!==Yt)&&Ie("WebGLTextures: sRGB encoded textures have to use RGBAFormat and UnsignedByteType."):Pe("WebGLTextures: Unsupported texture color space:",U)),_}function Fe(A){return typeof HTMLImageElement<"u"&&A instanceof HTMLImageElement?(c.width=A.naturalWidth||A.width,c.height=A.naturalHeight||A.height):typeof VideoFrame<"u"&&A instanceof VideoFrame?(c.width=A.displayWidth,c.height=A.displayHeight):(c.width=A.width,c.height=A.height),c}this.allocateTextureUnit=He,this.resetTextureUnits=Z,this.getTextureUnits=ge,this.setTextureUnits=ve,this.setTexture2D=fe,this.setTexture2DArray=ye,this.setTexture3D=Te,this.setTextureCube=pe,this.rebindTextures=un,this.setupRenderTarget=dn,this.updateRenderTargetMipmap=L,this.updateMultisampleRenderTarget=at,this.setupDepthRenderbuffer=Zt,this.setupFrameBufferTexture=ot,this.useMultisampledRTT=re,this.dispose=H}function Sv(n,e){function t(i,s=di){let r,o=$e.getTransfer(s);if(i===Yt)return n.UNSIGNED_BYTE;if(i===ko)return n.UNSIGNED_SHORT_4_4_4_4;if(i===Ho)return n.UNSIGNED_SHORT_5_5_5_1;if(i===gc)return n.UNSIGNED_INT_5_9_9_9_REV;if(i===xc)return n.UNSIGNED_INT_10F_11F_11F_REV;if(i===pc)return n.BYTE;if(i===mc)return n.SHORT;if(i===ws)return n.UNSIGNED_SHORT;if(i===Vo)return n.INT;if(i===Fn)return n.UNSIGNED_INT;if(i===Rt)return n.FLOAT;if(i===Ct)return n.HALF_FLOAT;if(i===vc)return n.ALPHA;if(i===_c)return n.RGB;if(i===Ut)return n.RGBA;if(i===kn)return n.DEPTH_COMPONENT;if(i===qn)return n.DEPTH_STENCIL;if(i===Ci)return n.RED;if(i===Wo)return n.RED_INTEGER;if(i===$n)return n.RG;if(i===Xo)return n.RG_INTEGER;if(i===qo)return n.RGBA_INTEGER;if(i===mr||i===gr||i===xr||i===vr)if(o===Ke)if(r=e.get("WEBGL_compressed_texture_s3tc_srgb"),r!==null){if(i===mr)return r.COMPRESSED_SRGB_S3TC_DXT1_EXT;if(i===gr)return r.COMPRESSED_SRGB_ALPHA_S3TC_DXT1_EXT;if(i===xr)return r.COMPRESSED_SRGB_ALPHA_S3TC_DXT3_EXT;if(i===vr)return r.COMPRESSED_SRGB_ALPHA_S3TC_DXT5_EXT}else return null;else if(r=e.get("WEBGL_compressed_texture_s3tc"),r!==null){if(i===mr)return r.COMPRESSED_RGB_S3TC_DXT1_EXT;if(i===gr)return r.COMPRESSED_RGBA_S3TC_DXT1_EXT;if(i===xr)return r.COMPRESSED_RGBA_S3TC_DXT3_EXT;if(i===vr)return r.COMPRESSED_RGBA_S3TC_DXT5_EXT}else return null;if(i===$o||i===Yo||i===Zo||i===Jo)if(r=e.get("WEBGL_compressed_texture_pvrtc"),r!==null){if(i===$o)return r.COMPRESSED_RGB_PVRTC_4BPPV1_IMG;if(i===Yo)return r.COMPRESSED_RGB_PVRTC_2BPPV1_IMG;if(i===Zo)return r.COMPRESSED_RGBA_PVRTC_4BPPV1_IMG;if(i===Jo)return r.COMPRESSED_RGBA_PVRTC_2BPPV1_IMG}else return null;if(i===Ko||i===jo||i===Qo||i===ea||i===ta||i===_r||i===na)if(r=e.get("WEBGL_compressed_texture_etc"),r!==null){if(i===Ko||i===jo)return o===Ke?r.COMPRESSED_SRGB8_ETC2:r.COMPRESSED_RGB8_ETC2;if(i===Qo)return o===Ke?r.COMPRESSED_SRGB8_ALPHA8_ETC2_EAC:r.COMPRESSED_RGBA8_ETC2_EAC;if(i===ea)return r.COMPRESSED_R11_EAC;if(i===ta)return r.COMPRESSED_SIGNED_R11_EAC;if(i===_r)return r.COMPRESSED_RG11_EAC;if(i===na)return r.COMPRESSED_SIGNED_RG11_EAC}else return null;if(i===ia||i===sa||i===ra||i===oa||i===aa||i===la||i===ca||i===ha||i===ua||i===da||i===fa||i===pa||i===ma||i===ga)if(r=e.get("WEBGL_compressed_texture_astc"),r!==null){if(i===ia)return o===Ke?r.COMPRESSED_SRGB8_ALPHA8_ASTC_4x4_KHR:r.COMPRESSED_RGBA_ASTC_4x4_KHR;if(i===sa)return o===Ke?r.COMPRESSED_SRGB8_ALPHA8_ASTC_5x4_KHR:r.COMPRESSED_RGBA_ASTC_5x4_KHR;if(i===ra)return o===Ke?r.COMPRESSED_SRGB8_ALPHA8_ASTC_5x5_KHR:r.COMPRESSED_RGBA_ASTC_5x5_KHR;if(i===oa)return o===Ke?r.COMPRESSED_SRGB8_ALPHA8_ASTC_6x5_KHR:r.COMPRESSED_RGBA_ASTC_6x5_KHR;if(i===aa)return o===Ke?r.COMPRESSED_SRGB8_ALPHA8_ASTC_6x6_KHR:r.COMPRESSED_RGBA_ASTC_6x6_KHR;if(i===la)return o===Ke?r.COMPRESSED_SRGB8_ALPHA8_ASTC_8x5_KHR:r.COMPRESSED_RGBA_ASTC_8x5_KHR;if(i===ca)return o===Ke?r.COMPRESSED_SRGB8_ALPHA8_ASTC_8x6_KHR:r.COMPRESSED_RGBA_ASTC_8x6_KHR;if(i===ha)return o===Ke?r.COMPRESSED_SRGB8_ALPHA8_ASTC_8x8_KHR:r.COMPRESSED_RGBA_ASTC_8x8_KHR;if(i===ua)return o===Ke?r.COMPRESSED_SRGB8_ALPHA8_ASTC_10x5_KHR:r.COMPRESSED_RGBA_ASTC_10x5_KHR;if(i===da)return o===Ke?r.COMPRESSED_SRGB8_ALPHA8_ASTC_10x6_KHR:r.COMPRESSED_RGBA_ASTC_10x6_KHR;if(i===fa)return o===Ke?r.COMPRESSED_SRGB8_ALPHA8_ASTC_10x8_KHR:r.COMPRESSED_RGBA_ASTC_10x8_KHR;if(i===pa)return o===Ke?r.COMPRESSED_SRGB8_ALPHA8_ASTC_10x10_KHR:r.COMPRESSED_RGBA_ASTC_10x10_KHR;if(i===ma)return o===Ke?r.COMPRESSED_SRGB8_ALPHA8_ASTC_12x10_KHR:r.COMPRESSED_RGBA_ASTC_12x10_KHR;if(i===ga)return o===Ke?r.COMPRESSED_SRGB8_ALPHA8_ASTC_12x12_KHR:r.COMPRESSED_RGBA_ASTC_12x12_KHR}else return null;if(i===xa||i===va||i===_a)if(r=e.get("EXT_texture_compression_bptc"),r!==null){if(i===xa)return o===Ke?r.COMPRESSED_SRGB_ALPHA_BPTC_UNORM_EXT:r.COMPRESSED_RGBA_BPTC_UNORM_EXT;if(i===va)return r.COMPRESSED_RGB_BPTC_SIGNED_FLOAT_EXT;if(i===_a)return r.COMPRESSED_RGB_BPTC_UNSIGNED_FLOAT_EXT}else return null;if(i===ya||i===Ma||i===yr||i===ba)if(r=e.get("EXT_texture_compression_rgtc"),r!==null){if(i===ya)return r.COMPRESSED_RED_RGTC1_EXT;if(i===Ma)return r.COMPRESSED_SIGNED_RED_RGTC1_EXT;if(i===yr)return r.COMPRESSED_RED_GREEN_RGTC2_EXT;if(i===ba)return r.COMPRESSED_SIGNED_RED_GREEN_RGTC2_EXT}else return null;return i===qi?n.UNSIGNED_INT_24_8:n[i]!==void 0?n[i]:null}return{convert:t}}var wv=`
void main() {

	gl_Position = vec4( position, 1.0 );

}`,Av=`
uniform sampler2DArray depthColor;
uniform float depthWidth;
uniform float depthHeight;

void main() {

	vec2 coord = vec2( gl_FragCoord.x / depthWidth, gl_FragCoord.y / depthHeight );

	if ( coord.x >= 1.0 ) {

		gl_FragDepth = texture( depthColor, vec3( coord.x - 1.0, coord.y, 1 ) ).r;

	} else {

		gl_FragDepth = texture( depthColor, vec3( coord.x, coord.y, 0 ) ).r;

	}

}`,zc=class{constructor(){this.texture=null,this.mesh=null,this.depthNear=0,this.depthFar=0}init(e,t){if(this.texture===null){let i=new ar(e.texture);(e.depthNear!==t.depthNear||e.depthFar!==t.depthFar)&&(this.depthNear=e.depthNear,this.depthFar=e.depthFar),this.texture=i}}getMesh(e){if(this.texture!==null&&this.mesh===null){let t=e.cameras[0].viewport,i=new yt({vertexShader:wv,fragmentShader:Av,uniforms:{depthColor:{value:this.texture},depthWidth:{value:t.z},depthHeight:{value:t.w}}});this.mesh=new ht(new Ht(20,20),i)}return this.mesh}reset(){this.texture=null,this.mesh=null}getDepthTexture(){return this.texture}},Gc=class extends Hn{constructor(e,t){super();let i=this,s=null,r=1,o=null,a="local-floor",l=1,c=null,h=null,d=null,u=null,p=null,x=null,v=typeof XRWebGLBinding<"u",m=new zc,f={},M=t.getContextAttributes(),T=null,w=null,E=[],b=[],g=new Ne,S=null,I=null,C=new Qt;C.viewport=new Ze;let F=new Qt;F.viewport=new Ze;let k=[C,F],N=new Bo,z=null,H=null;this.cameraAutoUpdate=!0,this.enabled=!1,this.isPresenting=!1,this.getController=function(Y){let fe=E[Y];return fe===void 0&&(fe=new vs,E[Y]=fe),fe.getTargetRaySpace()},this.getControllerGrip=function(Y){let fe=E[Y];return fe===void 0&&(fe=new vs,E[Y]=fe),fe.getGripSpace()},this.getHand=function(Y){let fe=E[Y];return fe===void 0&&(fe=new vs,E[Y]=fe),fe.getHandSpace()};function K(Y){let fe=b.indexOf(Y.inputSource);if(fe===-1)return;let ye=E[fe];ye!==void 0&&(ye.update(Y.inputSource,Y.frame,c||o),ye.dispatchEvent({type:Y.type,data:Y.inputSource}))}function G(){s.removeEventListener("select",K),s.removeEventListener("selectstart",K),s.removeEventListener("selectend",K),s.removeEventListener("squeeze",K),s.removeEventListener("squeezestart",K),s.removeEventListener("squeezeend",K),s.removeEventListener("end",G),s.removeEventListener("inputsourceschange",j);for(let Y=0;Y<E.length;Y++){let fe=b[Y];fe!==null&&(b[Y]=null,E[Y].disconnect(fe))}z=null,H=null,m.reset();for(let Y in f)delete f[Y];if(e.setRenderTarget(T),p=null,u=null,d=null,s=null,w=null,He.stop(),i.isPresenting=!1,e.setPixelRatio(S),e.setSize(g.width,g.height,!1),I!==null){let Y=I.camera;Y.fov=I.fov,Y.zoom=I.zoom,Y.updateProjectionMatrix(),I=null}i.dispatchEvent({type:"sessionend"})}this.setFramebufferScaleFactor=function(Y){r=Y,i.isPresenting===!0&&Ie("WebXRManager: Cannot change framebuffer scale while presenting.")},this.setReferenceSpaceType=function(Y){a=Y,i.isPresenting===!0&&Ie("WebXRManager: Cannot change reference space type while presenting.")},this.getReferenceSpace=function(){return c||o},this.setReferenceSpace=function(Y){c=Y},this.getBaseLayer=function(){return u!==null?u:p},this.getBinding=function(){return d===null&&v&&(d=new XRWebGLBinding(s,t)),d},this.getFrame=function(){return x},this.getSession=function(){return s},this.setSession=async function(Y){if(s=Y,s!==null){if(T=e.getRenderTarget(),s.addEventListener("select",K),s.addEventListener("selectstart",K),s.addEventListener("selectend",K),s.addEventListener("squeeze",K),s.addEventListener("squeezestart",K),s.addEventListener("squeezeend",K),s.addEventListener("end",G),s.addEventListener("inputsourceschange",j),M.xrCompatible!==!0&&await t.makeXRCompatible(),S=e.getPixelRatio(),e.getSize(g),v&&"createProjectionLayer"in XRWebGLBinding.prototype){let ye=null,Te=null,pe=null;M.depth&&(pe=M.stencil?t.DEPTH24_STENCIL8:t.DEPTH_COMPONENT24,ye=M.stencil?qn:kn,Te=M.stencil?qi:Fn);let Oe={colorFormat:t.RGBA8,depthFormat:pe,scaleFactor:r};d=this.getBinding(),u=d.createProjectionLayer(Oe),s.updateRenderState({layers:[u]}),e.setPixelRatio(1),e.setSize(u.textureWidth,u.textureHeight,!1),w=new Et(u.textureWidth,u.textureHeight,{format:Ut,type:Yt,depthTexture:new Dn(u.textureWidth,u.textureHeight,Te,void 0,void 0,void 0,void 0,void 0,void 0,ye),stencilBuffer:M.stencil,colorSpace:e.outputColorSpace,samples:M.antialias?4:0,resolveDepthBuffer:u.ignoreDepthValues===!1,resolveStencilBuffer:u.ignoreDepthValues===!1,storeMultisampledDepthBuffer:u.ignoreDepthValues===!1,storeMultisampledStencilBuffer:u.ignoreDepthValues===!1})}else{let ye={antialias:M.antialias,alpha:!0,depth:M.depth,stencil:M.stencil,framebufferScaleFactor:r};p=new XRWebGLLayer(s,t,ye),s.updateRenderState({baseLayer:p}),e.setPixelRatio(1),e.setSize(p.framebufferWidth,p.framebufferHeight,!1),w=new Et(p.framebufferWidth,p.framebufferHeight,{format:Ut,type:Yt,colorSpace:e.outputColorSpace,stencilBuffer:M.stencil,resolveDepthBuffer:p.ignoreDepthValues===!1,resolveStencilBuffer:p.ignoreDepthValues===!1,storeMultisampledDepthBuffer:p.ignoreDepthValues===!1,storeMultisampledStencilBuffer:p.ignoreDepthValues===!1})}w.isXRRenderTarget=!0,this.setFoveation(l),c=null,o=await s.requestReferenceSpace(a),He.setContext(s),He.start(),i.isPresenting=!0,i.dispatchEvent({type:"sessionstart"})}},this.getEnvironmentBlendMode=function(){if(s!==null)return s.environmentBlendMode},this.getDepthTexture=function(){return m.getDepthTexture()};function j(Y){for(let fe=0;fe<Y.removed.length;fe++){let ye=Y.removed[fe],Te=b.indexOf(ye);Te>=0&&(b[Te]=null,E[Te].disconnect(ye))}for(let fe=0;fe<Y.added.length;fe++){let ye=Y.added[fe],Te=b.indexOf(ye);if(Te===-1){for(let Oe=0;Oe<E.length;Oe++)if(Oe>=b.length){b.push(ye),Te=Oe;break}else if(b[Oe]===null){b[Oe]=ye,Te=Oe;break}if(Te===-1)break}let pe=E[Te];pe&&pe.connect(ye)}}function W(Y,fe){fe===null?Y.matrixWorld.copy(Y.matrix):Y.matrixWorld.multiplyMatrices(fe.matrixWorld,Y.matrix),Y.matrixWorldInverse.copy(Y.matrixWorld).invert()}this.updateCamera=function(Y){if(s===null)return;let fe=Y.near,ye=Y.far;m.texture!==null&&(m.depthNear>0&&(fe=m.depthNear),m.depthFar>0&&(ye=m.depthFar)),N.near=F.near=C.near=fe,N.far=F.far=C.far=ye,(z!==N.near||H!==N.far)&&(s.updateRenderState({depthNear:N.near,depthFar:N.far}),z=N.near,H=N.far),N.layers.mask=Y.layers.mask|6,C.layers.mask=N.layers.mask&-5,F.layers.mask=N.layers.mask&-3;let Te=Y.parent,pe=N.cameras;W(N,Te);for(let Oe=0;Oe<pe.length;Oe++)W(pe[Oe],Te);N.projectionMatrix.copy(C.projectionMatrix),N.projectionMatrixInverse.copy(C.projectionMatrixInverse),I===null&&Y.isPerspectiveCamera&&(I={camera:Y,fov:Y.fov,zoom:Y.zoom}),Z(Y,N,Te)};function Z(Y,fe,ye){ye===null?Y.matrix.copy(fe.matrixWorld):(Y.matrix.copy(ye.matrixWorld),Y.matrix.invert(),Y.matrix.multiply(fe.matrixWorld)),Y.matrix.decompose(Y.position,Y.quaternion,Y.scale),Y.updateMatrixWorld(!0),Y.projectionMatrix.copy(fe.projectionMatrix),Y.projectionMatrixInverse.copy(fe.projectionMatrixInverse),Y.isPerspectiveCamera&&(Y.fov=_o*2*Math.atan(1/Y.projectionMatrix.elements[5]),Y.zoom=1)}this.getCamera=function(){return N},this.getFoveation=function(){if(!(u===null&&p===null))return l},this.setFoveation=function(Y){l=Y,u!==null&&(u.fixedFoveation=Y),p!==null&&p.fixedFoveation!==void 0&&(p.fixedFoveation=Y)},this.hasDepthSensing=function(){return m.texture!==null},this.getDepthSensingMesh=function(){return m.getMesh(N)},this.getCameraTexture=function(Y){return f[Y]};let ge=null;function ve(Y,fe){if(h=fe.getViewerPose(c||o),x=fe,h!==null){let ye=h.views;p!==null&&(e.setRenderTargetFramebuffer(w,p.framebuffer),e.setRenderTarget(w));let Te=!1;ye.length!==N.cameras.length&&(N.cameras.length=0,Te=!0);for(let Ee=0;Ee<ye.length;Ee++){let je=ye[Ee],rt=null;if(p!==null)rt=p.getViewport(je);else{let At=d.getViewSubImage(u,je);rt=At.viewport,Ee===0&&(e.setRenderTargetTextures(w,At.colorTexture,At.depthStencilTexture),e.setRenderTarget(w))}let Xe=k[Ee];Xe===void 0&&(Xe=new Qt,Xe.layers.enable(Ee),Xe.viewport=new Ze,k[Ee]=Xe),Xe.matrix.fromArray(je.transform.matrix),Xe.matrix.decompose(Xe.position,Xe.quaternion,Xe.scale),Xe.projectionMatrix.fromArray(je.projectionMatrix),Xe.projectionMatrixInverse.copy(Xe.projectionMatrix).invert(),Xe.viewport.set(rt.x,rt.y,rt.width,rt.height),Ee===0&&(N.matrix.copy(Xe.matrix),N.matrix.decompose(N.position,N.quaternion,N.scale)),Te===!0&&N.cameras.push(Xe)}let pe=s.enabledFeatures;if(pe&&pe.includes("depth-sensing")&&s.depthUsage=="gpu-optimized"&&v){d=i.getBinding();let Ee=d.getDepthInformation(ye[0]);Ee&&Ee.isValid&&Ee.texture&&m.init(Ee,s.renderState)}if(pe&&pe.includes("camera-access")&&v){e.state.unbindTexture(),d=i.getBinding();for(let Ee=0;Ee<ye.length;Ee++){let je=ye[Ee].camera;if(je){let rt=f[je];rt||(rt=new ar,f[je]=rt);let Xe=d.getCameraImage(je);rt.sourceTexture=Xe}}}}for(let ye=0;ye<E.length;ye++){let Te=b[ye],pe=E[ye];Te!==null&&pe!==void 0&&pe.update(Te,fe,c||o)}ge&&ge(Y,fe),fe.detectedPlanes&&i.dispatchEvent({type:"planesdetected",data:fe}),x=null}let He=new Sd;He.setAnimationLoop(ve),this.setAnimationLoop=function(Y){ge=Y},this.dispose=function(){}}},Tv=new Ue,Nd=new De;Nd.set(-1,0,0,0,1,0,0,0,1);function Ev(n,e){function t(m,f){m.matrixAutoUpdate===!0&&m.updateMatrix(),f.value.copy(m.matrix)}function i(m,f){f.color.getRGB(m.fogColor.value,Tc(n)),f.isFog?(m.fogNear.value=f.near,m.fogFar.value=f.far):f.isFogExp2&&(m.fogDensity.value=f.density)}function s(m,f,M,T,w){f.isNodeMaterial?f.uniformsNeedUpdate=!1:f.isMeshBasicMaterial?r(m,f):f.isMeshLambertMaterial?(r(m,f),f.envMap&&(m.envMapIntensity.value=f.envMapIntensity)):f.isMeshToonMaterial?(r(m,f),d(m,f)):f.isMeshPhongMaterial?(r(m,f),h(m,f),f.envMap&&(m.envMapIntensity.value=f.envMapIntensity)):f.isMeshStandardMaterial?(r(m,f),u(m,f),f.isMeshPhysicalMaterial&&p(m,f,w)):f.isMeshMatcapMaterial?(r(m,f),x(m,f)):f.isMeshDepthMaterial?r(m,f):f.isMeshDistanceMaterial?(r(m,f),v(m,f)):f.isMeshNormalMaterial?r(m,f):f.isLineBasicMaterial?(o(m,f),f.isLineDashedMaterial&&a(m,f)):f.isPointsMaterial?l(m,f,M,T):f.isSpriteMaterial?c(m,f):f.isShadowMaterial?(m.color.value.copy(f.color),m.opacity.value=f.opacity):f.isShaderMaterial&&(f.uniformsNeedUpdate=!1)}function r(m,f){m.opacity.value=f.opacity,f.color&&m.diffuse.value.copy(f.color),f.emissive&&m.emissive.value.copy(f.emissive).multiplyScalar(f.emissiveIntensity),f.map&&(m.map.value=f.map,t(f.map,m.mapTransform)),f.alphaMap&&(m.alphaMap.value=f.alphaMap,t(f.alphaMap,m.alphaMapTransform)),f.bumpMap&&(m.bumpMap.value=f.bumpMap,t(f.bumpMap,m.bumpMapTransform),m.bumpScale.value=f.bumpScale,f.side===Wt&&(m.bumpScale.value*=-1)),f.normalMap&&(m.normalMap.value=f.normalMap,t(f.normalMap,m.normalMapTransform),m.normalScale.value.copy(f.normalScale),f.side===Wt&&m.normalScale.value.negate()),f.displacementMap&&(m.displacementMap.value=f.displacementMap,t(f.displacementMap,m.displacementMapTransform),m.displacementScale.value=f.displacementScale,m.displacementBias.value=f.displacementBias),f.emissiveMap&&(m.emissiveMap.value=f.emissiveMap,t(f.emissiveMap,m.emissiveMapTransform)),f.specularMap&&(m.specularMap.value=f.specularMap,t(f.specularMap,m.specularMapTransform)),f.alphaTest>0&&(m.alphaTest.value=f.alphaTest);let M=e.get(f),T=M.envMap,w=M.envMapRotation;T&&(m.envMap.value=T,m.envMapRotation.value.setFromMatrix4(Tv.makeRotationFromEuler(w)).transpose(),T.isCubeTexture&&T.isRenderTargetTexture===!1&&m.envMapRotation.value.premultiply(Nd),m.reflectivity.value=f.reflectivity,m.ior.value=f.ior,m.refractionRatio.value=f.refractionRatio),f.lightMap&&(m.lightMap.value=f.lightMap,m.lightMapIntensity.value=f.lightMapIntensity,t(f.lightMap,m.lightMapTransform)),f.aoMap&&(m.aoMap.value=f.aoMap,m.aoMapIntensity.value=f.aoMapIntensity,t(f.aoMap,m.aoMapTransform))}function o(m,f){m.diffuse.value.copy(f.color),m.opacity.value=f.opacity,f.map&&(m.map.value=f.map,t(f.map,m.mapTransform))}function a(m,f){m.dashSize.value=f.dashSize,m.totalSize.value=f.dashSize+f.gapSize,m.scale.value=f.scale}function l(m,f,M,T){m.diffuse.value.copy(f.color),m.opacity.value=f.opacity,m.size.value=f.size*M,m.scale.value=T*.5,f.map&&(m.map.value=f.map,t(f.map,m.uvTransform)),f.alphaMap&&(m.alphaMap.value=f.alphaMap,t(f.alphaMap,m.alphaMapTransform)),f.alphaTest>0&&(m.alphaTest.value=f.alphaTest)}function c(m,f){m.diffuse.value.copy(f.color),m.opacity.value=f.opacity,m.rotation.value=f.rotation,f.map&&(m.map.value=f.map,t(f.map,m.mapTransform)),f.alphaMap&&(m.alphaMap.value=f.alphaMap,t(f.alphaMap,m.alphaMapTransform)),f.alphaTest>0&&(m.alphaTest.value=f.alphaTest)}function h(m,f){m.specular.value.copy(f.specular),m.shininess.value=Math.max(f.shininess,1e-4)}function d(m,f){f.gradientMap&&(m.gradientMap.value=f.gradientMap)}function u(m,f){m.metalness.value=f.metalness,f.metalnessMap&&(m.metalnessMap.value=f.metalnessMap,t(f.metalnessMap,m.metalnessMapTransform)),m.roughness.value=f.roughness,f.roughnessMap&&(m.roughnessMap.value=f.roughnessMap,t(f.roughnessMap,m.roughnessMapTransform)),f.envMap&&(m.envMapIntensity.value=f.envMapIntensity)}function p(m,f,M){m.ior.value=f.ior,f.diffuseRoughness>0&&(m.diffuseRoughness.value=f.diffuseRoughness,f.diffuseRoughnessMap&&(m.diffuseRoughnessMap.value=f.diffuseRoughnessMap,t(f.diffuseRoughnessMap,m.diffuseRoughnessMapTransform))),f.sheen>0&&(m.sheenColor.value.copy(f.sheenColor).multiplyScalar(f.sheen),m.sheenRoughness.value=f.sheenRoughness,f.sheenColorMap&&(m.sheenColorMap.value=f.sheenColorMap,t(f.sheenColorMap,m.sheenColorMapTransform)),f.sheenRoughnessMap&&(m.sheenRoughnessMap.value=f.sheenRoughnessMap,t(f.sheenRoughnessMap,m.sheenRoughnessMapTransform))),f.clearcoat>0&&(m.clearcoat.value=f.clearcoat,m.clearcoatRoughness.value=f.clearcoatRoughness,f.clearcoatMap&&(m.clearcoatMap.value=f.clearcoatMap,t(f.clearcoatMap,m.clearcoatMapTransform)),f.clearcoatRoughnessMap&&(m.clearcoatRoughnessMap.value=f.clearcoatRoughnessMap,t(f.clearcoatRoughnessMap,m.clearcoatRoughnessMapTransform)),f.clearcoatNormalMap&&(m.clearcoatNormalMap.value=f.clearcoatNormalMap,t(f.clearcoatNormalMap,m.clearcoatNormalMapTransform),m.clearcoatNormalScale.value.copy(f.clearcoatNormalScale),f.side===Wt&&m.clearcoatNormalScale.value.negate())),f.dispersion>0&&(m.dispersion.value=f.dispersion),f.retroreflectivity>0&&(m.retroreflectivity.value=f.retroreflectivity),f.iridescence>0&&(m.iridescence.value=f.iridescence,m.iridescenceIOR.value=f.iridescenceIOR,m.iridescenceThicknessMinimum.value=f.iridescenceThicknessMinimum,m.iridescenceThicknessMaximum.value=f.iridescenceThicknessMaximum,f.iridescenceMap&&(m.iridescenceMap.value=f.iridescenceMap,t(f.iridescenceMap,m.iridescenceMapTransform)),f.iridescenceThicknessMap&&(m.iridescenceThicknessMap.value=f.iridescenceThicknessMap,t(f.iridescenceThicknessMap,m.iridescenceThicknessMapTransform))),f.transmission>0&&(m.transmission.value=f.transmission,m.transmissionSamplerMap.value=M.texture,m.transmissionSamplerSize.value.set(M.width,M.height),f.transmissionMap&&(m.transmissionMap.value=f.transmissionMap,t(f.transmissionMap,m.transmissionMapTransform)),m.thickness.value=f.thickness,f.thicknessMap&&(m.thicknessMap.value=f.thicknessMap,t(f.thicknessMap,m.thicknessMapTransform)),m.attenuationDistance.value=f.attenuationDistance,m.attenuationColor.value.copy(f.attenuationColor)),f.anisotropy>0&&(m.anisotropyVector.value.set(f.anisotropy*Math.cos(f.anisotropyRotation),f.anisotropy*Math.sin(f.anisotropyRotation)),f.anisotropyMap&&(m.anisotropyMap.value=f.anisotropyMap,t(f.anisotropyMap,m.anisotropyMapTransform))),m.specularIntensity.value=f.specularIntensity,m.specularColor.value.copy(f.specularColor),f.specularColorMap&&(m.specularColorMap.value=f.specularColorMap,t(f.specularColorMap,m.specularColorMapTransform)),f.specularIntensityMap&&(m.specularIntensityMap.value=f.specularIntensityMap,t(f.specularIntensityMap,m.specularIntensityMapTransform))}function x(m,f){f.matcap&&(m.matcap.value=f.matcap)}function v(m,f){let M=e.get(f).light;m.referencePosition.value.setFromMatrixPosition(M.matrixWorld),m.nearDistance.value=M.shadow.camera.near,m.farDistance.value=M.shadow.camera.far}return{refreshFogUniforms:i,refreshMaterialUniforms:s}}function Rv(n,e,t,i){let s={},r={};function o(M,T){let w=T.program;i.uniformBlockBinding(M,w,s[M.id])}function a(M,T){let w=s[M.id];w===void 0&&(x(M),w=l(M),s[M.id]=w,M.addEventListener("dispose",m));let E=T.program;i.updateUBOMapping(M,E);let b=e.render.frame;r[M.id]!==b&&(c(M),r[M.id]=b)}function l(M){let T=n.createBuffer(),w=M.__size,E=M.usage;return n.bindBuffer(n.UNIFORM_BUFFER,T),n.bufferData(n.UNIFORM_BUFFER,w,E),n.bindBuffer(n.UNIFORM_BUFFER,null),T}function c(M){let T=s[M.id],w=M.uniforms,E=M.__cache;n.bindBuffer(n.UNIFORM_BUFFER,T);for(let b=0,g=w.length;b<g;b++){let S=w[b];if(Array.isArray(S))for(let I=0,C=S.length;I<C;I++)h(S[I],b,I,E);else h(S,b,0,E)}n.bindBuffer(n.UNIFORM_BUFFER,null)}function h(M,T,w,E){if(u(M,T,w,E)===!0){let b=M.__offset,g=M.value;if(Array.isArray(g)){let S=0;for(let I=0;I<g.length;I++){let C=g[I],F=v(C,!0);d(C,M.__data,S),S+=F.storage/Float32Array.BYTES_PER_ELEMENT}}else d(g,M.__data,0);n.bufferSubData(n.UNIFORM_BUFFER,b,M.__data)}}function d(M,T,w){typeof M=="number"||typeof M=="boolean"?T[w]=M:M.isMatrix3?(T[w]=M.elements[0],T[w+1]=M.elements[1],T[w+2]=M.elements[2],T[w+3]=0,T[w+4]=M.elements[3],T[w+5]=M.elements[4],T[w+6]=M.elements[5],T[w+7]=0,T[w+8]=M.elements[6],T[w+9]=M.elements[7],T[w+10]=M.elements[8],T[w+11]=0):ArrayBuffer.isView(M)?T.set(M.subarray(0,T.length-w),w):M.toArray(T,w)}function u(M,T,w,E){let b=M.value,g=T+"_"+w;if(Array.isArray(b)){E[g]===void 0&&(E[g]=[]);let S=E[g],I=!1;for(let C=0;C<b.length;C++)p(b[C],S,C)===!0&&(I=!0);return I}return p(b,E,g)}function p(M,T,w){if(T[w]===void 0)return typeof M=="number"||typeof M=="boolean"?T[w]=M:ArrayBuffer.isView(M)?T[w]=M.slice():T[w]=M.clone(),!0;{let E=T[w];if(typeof M=="number"||typeof M=="boolean"){if(E!==M)return T[w]=M,!0}else{if(ArrayBuffer.isView(M))return!0;if(E.equals(M)===!1)return E.copy(M),!0}}return!1}function x(M){let T=M.uniforms,w=0,E=16;for(let g=0,S=T.length;g<S;g++){let I=Array.isArray(T[g])?T[g]:[T[g]];for(let C=0,F=I.length;C<F;C++){let k=I[C],N=Array.isArray(k.value)?k.value:[k.value],z=Array.isArray(T[g])||Array.isArray(k.value),H=w;for(let G=0,j=N.length;G<j;G++){let W=N[G],Z=v(W,z),ge=w%E,ve=ge%Z.boundary,He=ge+ve;w+=ve,He!==0&&E-He<Z.storage&&(w+=E-He),G===0&&(H=w),w+=Z.storage}let K=k.type==="int"?Int32Array:k.type==="uint"?Uint32Array:Float32Array;k.__data=new K((w-H)/Float32Array.BYTES_PER_ELEMENT),k.__offset=H}}let b=w%E;return b>0&&(w+=E-b),M.__size=w,M.__cache={},this}function v(M,T){let w={boundary:0,storage:0};return typeof M=="number"||typeof M=="boolean"?(w.boundary=4,w.storage=4):M.isVector2?(w.boundary=8,w.storage=8):M.isVector3||M.isColor?(w.boundary=16,w.storage=12):M.isVector4?(w.boundary=16,w.storage=16):M.isMatrix3?(w.boundary=16,w.storage=48):M.isMatrix4?(w.boundary=16,w.storage=64):M.isTexture?Ie("WebGLRenderer: Texture samplers can not be part of an uniforms group."):ArrayBuffer.isView(M)?(w.boundary=16,w.storage=M.byteLength):Ie("WebGLRenderer: Unsupported uniform value type.",M),T===!0&&(w.boundary=16,w.storage=Math.ceil(w.storage/16)*16),w}function m(M){let T=M.target;T.removeEventListener("dispose",m),n.deleteBuffer(s[T.id]),delete s[T.id],delete r[T.id]}function f(){for(let M in s)n.deleteBuffer(s[M]);s={},r={}}return{bind:o,update:a,dispose:f}}var Cv=new Uint16Array([12469,15057,12620,14925,13266,14620,13807,14376,14323,13990,14545,13625,14713,13328,14840,12882,14931,12528,14996,12233,15039,11829,15066,11525,15080,11295,15085,10976,15082,10705,15073,10495,13880,14564,13898,14542,13977,14430,14158,14124,14393,13732,14556,13410,14702,12996,14814,12596,14891,12291,14937,11834,14957,11489,14958,11194,14943,10803,14921,10506,14893,10278,14858,9960,14484,14039,14487,14025,14499,13941,14524,13740,14574,13468,14654,13106,14743,12678,14818,12344,14867,11893,14889,11509,14893,11180,14881,10751,14852,10428,14812,10128,14765,9754,14712,9466,14764,13480,14764,13475,14766,13440,14766,13347,14769,13070,14786,12713,14816,12387,14844,11957,14860,11549,14868,11215,14855,10751,14825,10403,14782,10044,14729,9651,14666,9352,14599,9029,14967,12835,14966,12831,14963,12804,14954,12723,14936,12564,14917,12347,14900,11958,14886,11569,14878,11247,14859,10765,14828,10401,14784,10011,14727,9600,14660,9289,14586,8893,14508,8533,15111,12234,15110,12234,15104,12216,15092,12156,15067,12010,15028,11776,14981,11500,14942,11205,14902,10752,14861,10393,14812,9991,14752,9570,14682,9252,14603,8808,14519,8445,14431,8145,15209,11449,15208,11451,15202,11451,15190,11438,15163,11384,15117,11274,15055,10979,14994,10648,14932,10343,14871,9936,14803,9532,14729,9218,14645,8742,14556,8381,14461,8020,14365,7603,15273,10603,15272,10607,15267,10619,15256,10631,15231,10614,15182,10535,15118,10389,15042,10167,14963,9787,14883,9447,14800,9115,14710,8665,14615,8318,14514,7911,14411,7507,14279,7198,15314,9675,15313,9683,15309,9712,15298,9759,15277,9797,15229,9773,15166,9668,15084,9487,14995,9274,14898,8910,14800,8539,14697,8234,14590,7790,14479,7409,14367,7067,14178,6621,15337,8619,15337,8631,15333,8677,15325,8769,15305,8871,15264,8940,15202,8909,15119,8775,15022,8565,14916,8328,14804,8009,14688,7614,14569,7287,14448,6888,14321,6483,14088,6171,15350,7402,15350,7419,15347,7480,15340,7613,15322,7804,15287,7973,15229,8057,15148,8012,15046,7846,14933,7611,14810,7357,14682,7069,14552,6656,14421,6316,14251,5948,14007,5528,15356,5942,15356,5977,15353,6119,15348,6294,15332,6551,15302,6824,15249,7044,15171,7122,15070,7050,14949,6861,14818,6611,14679,6349,14538,6067,14398,5651,14189,5311,13935,4958,15359,4123,15359,4153,15356,4296,15353,4646,15338,5160,15311,5508,15263,5829,15188,6042,15088,6094,14966,6001,14826,5796,14678,5543,14527,5287,14377,4985,14133,4586,13869,4257,15360,1563,15360,1642,15358,2076,15354,2636,15341,3350,15317,4019,15273,4429,15203,4732,15105,4911,14981,4932,14836,4818,14679,4621,14517,4386,14359,4156,14083,3795,13808,3437,15360,122,15360,137,15358,285,15355,636,15344,1274,15322,2177,15281,2765,15215,3223,15120,3451,14995,3569,14846,3567,14681,3466,14511,3305,14344,3121,14037,2800,13753,2467,15360,0,15360,1,15359,21,15355,89,15346,253,15325,479,15287,796,15225,1148,15133,1492,15008,1749,14856,1882,14685,1886,14506,1783,14324,1608,13996,1398,13702,1183]),Yn=null;function Pv(){return Yn===null&&(Yn=new yn(Cv,16,16,$n,Ct),Yn.name="DFG_LUT",Yn.minFilter=nt,Yn.magFilter=nt,Yn.wrapS=Gn,Yn.wrapT=Gn,Yn.generateMipmaps=!1,Yn.needsUpdate=!0),Yn}var Pa=class{constructor(e={}){let{canvas:t=Yu(),context:i=null,depth:s=!0,stencil:r=!1,alpha:o=!1,antialias:a=!1,premultipliedAlpha:l=!0,preserveDrawingBuffer:c=!1,powerPreference:h="default",failIfMajorPerformanceCaveat:d=!1,reversedDepthBuffer:u=!1,outputBufferType:p=Yt}=e;this.isWebGLRenderer=!0;let x;if(i!==null){if(typeof WebGLRenderingContext<"u"&&i instanceof WebGLRenderingContext)throw new Error("THREE.WebGLRenderer: WebGL 1 is not supported since r163.");x=i.getContextAttributes().alpha}else x=o;let v=p,m=new Set([qo,Xo,Wo]),f=new Set([Yt,Fn,ws,qi,ko,Ho]),M=new Uint32Array(4),T=new Int32Array(4),w={textures:[],min:[],max:[],resolution:[],intensity:[]},E=null,b=null,g=[],S=[],I=null;this.domElement=t,this.debug={checkShaderErrors:!0,diagnostics:{keywords:!1},onShaderError:null},this.autoClear=!0,this.autoClearColor=!0,this.autoClearDepth=!0,this.autoClearStencil=!0,this.sortObjects=!0,this.clippingPlanes=[],this.localClippingEnabled=!1,this.toneMapping=bn,this.toneMappingExposure=1,this.transmissionResolutionScale=1;let C=this,F=!1,k=null,N=null,z=null,H=null;this._outputColorSpace=jt;let K=0,G=0,j=null,W=-1,Z=null,ge=new Ze,ve=new Ze,He=null,Y=new ze(0),fe=0,ye=t.width,Te=t.height,pe=1,Oe=null,pt=null,Ee=new Ze(0,0,ye,Te),je=new Ze(0,0,ye,Te),rt=!1,Xe=new yi,At=new wo,ut=!1,hn=!1,ot=new Ue,wn=new D,Tt=new Ze,Zt={background:null,fog:null,environment:null,overrideMaterial:null,isScene:!0},un=!1;function dn(){return j===null?pe:1}let L=i;function fn(y,P){return t.getContext(y,P)}let at,lt,re,vt,Re,Fe,A,_,U,Q,J,ie,oe,q,$,se,_e,R,X,ee,ne,ce,he;try{let y={alpha:!0,depth:s,stencil:r,antialias:a,premultipliedAlpha:l,preserveDrawingBuffer:c,powerPreference:h,failIfMajorPerformanceCaveat:d};if("setAttribute"in t&&t.setAttribute("data-engine",`three.js r${"188"}`),t.addEventListener("webglcontextlost",Be,!1),t.addEventListener("webglcontextrestored",we,!1),t.addEventListener("webglcontextcreationerror",ue,!1),L===null){let P="webgl2";if(L=fn(P,y),L===null)throw fn(P)?new Error("THREE.WebGLRenderer: Error creating WebGL context with your selected attributes."):new Error("THREE.WebGLRenderer: Error creating WebGL context.")}Ce()}catch(y){throw t.removeEventListener("webglcontextlost",Be,!1),t.removeEventListener("webglcontextrestored",we,!1),t.removeEventListener("webglcontextcreationerror",ue,!1),Pe("WebGLRenderer: "+y.message),y}function Ce(){at=new Vg(L),at.init(),ne=new Sv(L,at),lt=new Pg(L,at,e,ne),re=new Mv(L,at),lt.reversedDepthBuffer&&u&&re.buffers.depth.setReversed(!0),N=L.createFramebuffer(),z=L.createFramebuffer(),H=L.createFramebuffer(),vt=new Wg(L),Re=new av,Fe=new bv(L,at,re,Re,lt,ne,vt),A=new Gg(C),_=new Hp(L),ce=new Rg(L,_),U=new kg(L,_,vt,ce),Q=new qg(L,U,_,ce,vt),R=new Xg(L,lt,Fe),$=new Ig(Re),J=new ov(C,A,at,lt,ce,$),ie=new Ev(C,Re),oe=new cv,q=new mv(at),_e=new Eg(C,A,re,Q,x,l),se=new yv(C,Q,lt),he=new Rv(L,vt,lt,re),X=new Cg(L,at,vt),ee=new Hg(L,at,vt),vt.programs=J.programs,C.capabilities=lt,C.extensions=at,C.properties=Re,C.renderLists=oe,C.shadowMap=se,C.state=re,C.info=vt}v!==Yt&&(I=new Yg(v,t.width,t.height,a,s,r));let te=new Gc(C,L);this.xr=te,this.getContext=function(){return L},this.getContextAttributes=function(){return L.getContextAttributes()},this.forceContextLoss=function(){let y=at.get("WEBGL_lose_context");y&&y.loseContext()},this.forceContextRestore=function(){let y=at.get("WEBGL_lose_context");y&&y.restoreContext()},this.getPixelRatio=function(){return pe},this.setPixelRatio=function(y){y===void 0||y===pe||(pe=y,this.setSize(ye,Te,!1))},this.getSize=function(y){return y.set(ye,Te)},this.setSize=function(y,P,V=!0){if(te.isPresenting){Ie("WebGLRenderer: Can't change size while VR device is presenting.");return}ye=y,Te=P,t.width=Math.floor(y*pe),t.height=Math.floor(P*pe),V===!0&&(t.style.width=y+"px",t.style.height=P+"px"),I!==null&&I.setSize(t.width,t.height),this.setViewport(0,0,y,P)},this.getDrawingBufferSize=function(y){return y.set(ye*pe,Te*pe).floor()},this.setDrawingBufferSize=function(y,P,V){ye=y,Te=P,pe=V,t.width=Math.floor(y*V),t.height=Math.floor(P*V),I!==null&&I.setSize(t.width,t.height),this.setViewport(0,0,y,P)},this.setEffects=function(y){if(v===Yt){Pe("WebGLRenderer: setEffects() requires outputBufferType set to HalfFloatType or FloatType.");return}if(y){for(let P=0;P<y.length;P++)if(y[P].isOutputPass===!0){Ie("WebGLRenderer: OutputPass is not needed in setEffects(). Tone mapping and color space conversion are applied automatically.");break}}I.setEffects(y||[])},this.getCurrentViewport=function(y){return y.copy(ge)},this.getViewport=function(y){return y.copy(Ee)},this.setViewport=function(y,P,V,O){y.isVector4?Ee.set(y.x,y.y,y.z,y.w):Ee.set(y,P,V,O),re.viewport(ge.copy(Ee).multiplyScalar(dn()).round())},this.getScissor=function(y){return y.copy(je)},this.setScissor=function(y,P,V,O){y.isVector4?je.set(y.x,y.y,y.z,y.w):je.set(y,P,V,O),re.scissor(ve.copy(je).multiplyScalar(dn()).round())},this.getScissorTest=function(){return rt},this.setScissorTest=function(y){re.setScissorTest(rt=y)},this.setOpaqueSort=function(y){Oe=y},this.setTransparentSort=function(y){pt=y},this.getClearColor=function(y){return y.copy(_e.getClearColor())},this.setClearColor=function(){_e.setClearColor(...arguments)},this.getClearAlpha=function(){return _e.getClearAlpha()},this.setClearAlpha=function(){_e.setClearAlpha(...arguments)},this.clear=function(y=!0,P=!0,V=!0){let O=0;if(y){let B=!1;if(j!==null){let ae=j.texture.format;B=m.has(ae)}if(B){let ae=j.texture.type,Me=f.has(ae),le=_e.getClearColor(),me=_e.getClearAlpha(),Ae=le.r,Le=le.g,qe=le.b;Me?(M[0]=Ae,M[1]=Le,M[2]=qe,M[3]=me,L.clearBufferuiv(L.COLOR,0,M)):(T[0]=Ae,T[1]=Le,T[2]=qe,T[3]=me,L.clearBufferiv(L.COLOR,0,T))}else O|=L.COLOR_BUFFER_BIT}P&&(O|=L.DEPTH_BUFFER_BIT,this.state.buffers.depth.setMask(!0)),V&&(O|=L.STENCIL_BUFFER_BIT,this.state.buffers.stencil.setMask(4294967295)),O!==0&&L.clear(O)},this.clearColor=function(){this.clear(!0,!1,!1)},this.clearDepth=function(){this.clear(!1,!0,!1)},this.clearStencil=function(){this.clear(!1,!1,!0)},this.setNodesHandler=function(y){y.setRenderer(this),k=y},this.dispose=function(){t.removeEventListener("webglcontextlost",Be,!1),t.removeEventListener("webglcontextrestored",we,!1),t.removeEventListener("webglcontextcreationerror",ue,!1),I!==null&&I.dispose(),_e.dispose(),oe.dispose(),q.dispose(),Fe.dispose(),Re.dispose(),A.dispose(),Q.dispose(),U.dispose(),ce.dispose(),he.dispose(),J.dispose(),te.dispose(),te.removeEventListener("sessionstart",Nh),te.removeEventListener("sessionend",Dh),Fi.stop()};function Be(y){y.preventDefault(),wc("WebGLRenderer: Context Lost."),F=!0}function we(){wc("WebGLRenderer: Context Restored."),F=!1;let y=vt.autoReset,P=se.enabled,V=se.autoUpdate,O=se.needsUpdate,B=se.type;Ce(),vt.autoReset=y,se.enabled=P,se.autoUpdate=V,se.needsUpdate=O,se.type=B}function ue(y){Pe("WebGLRenderer: A WebGL context could not be created. Reason: ",y.statusMessage)}function Ge(y){let P=y.target;P.removeEventListener("dispose",Ge),mt(P)}function mt(y){An(y),Re.remove(y)}function An(y){let P=Re.get(y).programs;P!==void 0&&(P.forEach(function(V){J.releaseProgram(V)}),(y.isShaderMaterial||y.isNodeMaterial)&&J.releaseShaderCache(y))}this.renderBufferDirect=function(y,P,V,O,B,ae){P===null&&(P=Zt);let Me=B.isMesh&&B.matrixWorld.determinantAffine()<0,le=Jf(y,P,V,O,B);re.setMaterial(O,Me);let me=V.index,Ae=1;if(O.wireframe===!0){if(me=U.getWireframeAttribute(V),me===void 0)return;Ae=2}let Le=V.drawRange,qe=V.attributes.position,Se=Le.start*Ae,ke=(Le.start+Le.count)*Ae;ae!==null&&(Se=Math.max(Se,ae.start*Ae),ke=Math.min(ke,(ae.start+ae.count)*Ae)),me!==null?(Se=Math.max(Se,0),ke=Math.min(ke,me.count)):qe!=null&&(Se=Math.max(Se,0),ke=Math.min(ke,qe.count));let dt=ke-Se;if(dt<0||dt===1/0)return;ce.setup(B,O,le,V,me);let tt,Qe=X;if(me!==null&&(tt=_.get(me),Qe=ee,Qe.setIndex(tt)),B.isMesh)O.wireframe===!0?(re.setLineWidth(O.wireframeLinewidth*dn()),Qe.setMode(L.LINES)):Qe.setMode(L.TRIANGLES);else if(B.isLine){let Lt=O.linewidth;Lt===void 0&&(Lt=1),re.setLineWidth(Lt*dn()),B.isLineSegments?Qe.setMode(L.LINES):B.isLineLoop?Qe.setMode(L.LINE_LOOP):Qe.setMode(L.LINE_STRIP)}else B.isPoints?Qe.setMode(L.POINTS):B.isSprite&&Qe.setMode(L.TRIANGLES);if(B.isBatchedMesh)if(at.get("WEBGL_multi_draw"))Qe.renderMultiDraw(B._multiDrawStarts,B._multiDrawCounts,B._multiDrawCount);else{let Lt=B._multiDrawStarts,be=B._multiDrawCounts,Vt=B._multiDrawCount,Je=me?_.get(me).bytesPerElement:1,Ui=Re.get(O).currentProgram.getUniforms();for(let Nt=0;Nt<Vt;Nt++)Ui.setValue(L,"_gl_DrawID",Nt),Qe.render(Lt[Nt]/Je,be[Nt])}else if(B.isInstancedMesh)Qe.renderInstances(Se,dt,B.count);else if(V.isInstancedBufferGeometry){let Lt=V._maxInstanceCount!==void 0?V._maxInstanceCount:1/0,be=Math.min(V.instanceCount,Lt);Qe.renderInstances(Se,dt,be)}else Qe.render(Se,dt)};function Lh(y,P,V,O){k!==null&&y.isNodeMaterial&&k.setObject(O,y),ut===!0&&$.setState(y,V,!1),y.transparent===!0&&y.side===Mn&&y.forceSinglePass===!1?(y.side=Wt,y.needsUpdate=!0,ks(y,P,O),y.side=Ti,y.needsUpdate=!0,ks(y,P,O),y.side=Mn):ks(y,P,O)}this.compile=function(y,P,V=null){V===null&&(V=y),k!==null&&k.renderStart(y,P,V),b=q.get(V),b.init(P),S.push(b),V.traverseVisible(function(B){B.isLight&&B.layers.test(P.layers)&&(b.pushLight(B),B.castShadow&&b.pushShadow(B))}),y!==V&&y.traverseVisible(function(B){B.isLight&&B.layers.test(P.layers)&&(b.pushLight(B),B.castShadow&&b.pushShadow(B))}),b.setupLights(),k!==null&&k.updateLights(b.state.lightsArray),hn=this.localClippingEnabled,ut=$.init(this.clippingPlanes,hn),ut===!0&&$.setGlobalState(this.clippingPlanes,P),k!==null&&se.render(b.state.shadowsArray,V,P);let O=new Set;return y.traverse(function(B){if(!(B.isMesh||B.isPoints||B.isLine||B.isSprite))return;let ae=B.material;if(ae)if(Array.isArray(ae))for(let Me=0;Me<ae.length;Me++){let le=ae[Me];Lh(le,V,P,B),O.add(le)}else Lh(ae,V,P,B),O.add(ae)}),b=S.pop(),k!==null&&k.renderEnd(),O},this.compileAsync=function(y,P,V=null){let O=this.compile(y,P,V);return new Promise(B=>{function ae(){if(O.forEach(function(Me){let me=Re.get(Me).currentProgram;(me===void 0||me.isReady())&&O.delete(Me)}),O.size===0){B(y);return}setTimeout(ae,10)}at.get("KHR_parallel_shader_compile")!==null?ae():setTimeout(ae,10)})};let Ml=null;function Yf(y){Ml&&Ml(y)}function Nh(){Fi.stop()}function Dh(){Fi.start()}let Fi=new Sd;Fi.setAnimationLoop(Yf),typeof self<"u"&&Fi.setContext(self),this.setAnimationLoop=function(y){Ml=y,te.setAnimationLoop(y),y===null?Fi.stop():Fi.start()},te.addEventListener("sessionstart",Nh),te.addEventListener("sessionend",Dh),this.render=function(y,P){if(P!==void 0&&P.isCamera!==!0){Pe("WebGLRenderer.render: camera is not an instance of THREE.Camera.");return}if(F===!0)return;k!==null&&k.renderStart(y,P);let V=te.enabled===!0&&te.isPresenting===!0,O=I!==null&&(j===null||V)&&I.begin(C,j);if(y.matrixWorldAutoUpdate===!0&&y.updateMatrixWorld(),P.parent===null&&P.matrixWorldAutoUpdate===!0&&P.updateMatrixWorld(),te.enabled===!0&&te.isPresenting===!0&&(I===null||I.isCompositing()===!1)&&(te.cameraAutoUpdate===!0&&te.updateCamera(P),P=te.getCamera()),y.isScene===!0&&y.onBeforeRender(C,y,P,j),b=q.get(y,S.length),b.init(P),b.state.textureUnits=Fe.getTextureUnits(),S.push(b),ot.multiplyMatrices(P.projectionMatrix,P.matrixWorldInverse),P.isArrayCamera?At.setFromArrayCamera(P):Xe.setFromProjectionMatrix(ot,mn,P.reversedDepth),hn=this.localClippingEnabled,ut=$.init(this.clippingPlanes,hn),E=oe.get(y,g.length),E.init(),g.push(E),this.info.render.frame++,te.enabled===!0&&te.isPresenting===!0){let Me=C.xr.getDepthSensingMesh();Me!==null&&bl(Me,P,-1/0,C.sortObjects)}bl(y,P,0,C.sortObjects),E.finish(),k!==null&&k.updateLights(b.state.lightsArray),C.sortObjects===!0&&E.sort(Oe,pt),un=te.enabled===!1||te.isPresenting===!1||te.hasDepthSensing()===!1,un&&_e.addToRenderList(E,y),this.info.autoReset===!0&&this.info.reset(),ut===!0&&$.beginShadows();let B=b.state.shadowsArray;if(se.render(B,y,P),ut===!0&&$.endShadows(),(O&&I.hasRenderPass())===!1){let Me=E.opaque,le=E.transmissive;if(b.setupLights(),P.isArrayCamera){let me=P.cameras;if(le.length>0)for(let Ae=0,Le=me.length;Ae<Le;Ae++){let qe=me[Ae];Uh(Me,le,y,qe)}un&&_e.render(y);for(let Ae=0,Le=me.length;Ae<Le;Ae++){let qe=me[Ae];Fh(E,y,qe,qe.viewport)}}else le.length>0&&Uh(Me,le,y,P),un&&_e.render(y),Fh(E,y,P)}j!==null&&G===0&&(Fe.updateMultisampleRenderTarget(j),Fe.updateRenderTargetMipmap(j)),O&&I.end(C),y.isScene===!0&&y.onAfterRender(C,y,P),ce.resetDefaultState(),W=-1,Z=null,S.pop(),S.length>0?(b=S[S.length-1],Fe.setTextureUnits(b.state.textureUnits),ut===!0&&$.setGlobalState(C.clippingPlanes,b.state.camera)):b=null,g.pop(),g.length>0?E=g[g.length-1]:E=null,k!==null&&k.renderEnd()};function bl(y,P,V,O){if(y.visible===!1)return;if(y.layers.test(P.layers)){if(y.isGroup)V=y.renderOrder;else if(y.isLOD)y.autoUpdate===!0&&y.update(P);else if(y.isLight)b.pushLight(y),y.castShadow&&b.pushShadow(y);else if(y.isSprite){let Me=P.isArrayCamera?At:Xe;if(!y.frustumCulled||y.intersectsFrustum(Me)){O&&Tt.setFromMatrixPosition(y.matrixWorld).applyMatrix4(ot);let le=Q.update(y),me=y.material;me.visible&&E.push(y,le,me,V,Tt.z,null,P)}}else if(y.isMesh||y.isLine||y.isPoints){let Me=P.isArrayCamera?At:Xe;if(!y.frustumCulled||y.intersectsFrustum(Me)){let le=Q.update(y),me=y.material;if(O&&(y.boundingSphere!==void 0?(y.boundingSphere===null&&y.computeBoundingSphere(),Tt.copy(y.boundingSphere.center)):(le.boundingSphere===null&&le.computeBoundingSphere(),Tt.copy(le.boundingSphere.center)),Tt.applyMatrix4(y.matrixWorld).applyMatrix4(ot)),Array.isArray(me)){let Ae=le.groups;for(let Le=0,qe=Ae.length;Le<qe;Le++){let Se=Ae[Le],ke=me[Se.materialIndex];ke&&ke.visible&&E.push(y,le,ke,V,Tt.z,Se,P)}}else me.visible&&E.push(y,le,me,V,Tt.z,null,P)}}}let ae=y.children;for(let Me=0,le=ae.length;Me<le;Me++)bl(ae[Me],P,V,O)}function Fh(y,P,V,O){let{opaque:B,transmissive:ae,transparent:Me}=y;b.setupLightsView(V),ut===!0&&$.setGlobalState(C.clippingPlanes,V),O&&re.viewport(ge.copy(O)),B.length>0&&Nr(B,P,V),ae.length>0&&Nr(ae,P,V),Me.length>0&&Nr(Me,P,V),re.buffers.depth.setTest(!0),re.buffers.depth.setMask(!0),re.buffers.color.setMask(!0),re.setPolygonOffset(!1)}function Uh(y,P,V,O){if((V.isScene===!0?V.overrideMaterial:null)!==null)return;if(b.state.transmissionRenderTarget[O.id]===void 0){let Se=at.has("EXT_color_buffer_half_float")||at.has("EXT_color_buffer_float");b.state.transmissionRenderTarget[O.id]=new Et(1,1,{generateMipmaps:!0,type:Se?Ct:Yt,minFilter:ui,samples:Math.max(4,lt.samples),stencilBuffer:r,resolveDepthBuffer:!1,resolveStencilBuffer:!1,storeMultisampledDepthBuffer:!1,storeMultisampledStencilBuffer:!1,colorSpace:$e.workingColorSpace})}let ae=b.state.transmissionRenderTarget[O.id],Me=O.viewport||ge;ae.setSize(Me.z*C.transmissionResolutionScale,Me.w*C.transmissionResolutionScale);let le=C.getRenderTarget(),me=C.getActiveCubeFace(),Ae=C.getActiveMipmapLevel();C.setRenderTarget(ae),C.getClearColor(Y),fe=C.getClearAlpha(),fe<1&&C.setClearColor(16777215,.5),C.clear(),un&&_e.render(V);let Le=C.toneMapping;C.toneMapping=bn;let qe=O.viewport;if(O.viewport!==void 0&&(O.viewport=void 0),b.setupLightsView(O),ut===!0&&$.setGlobalState(C.clippingPlanes,O),Nr(y,V,O),Fe.updateMultisampleRenderTarget(ae),Fe.updateRenderTargetMipmap(ae),at.has("WEBGL_multisampled_render_to_texture")===!1){let Se=!1;for(let ke=0,dt=P.length;ke<dt;ke++){let tt=P[ke],{object:Qe,geometry:Lt,material:be,group:Vt}=tt;if(be.side===Mn&&Qe.layers.test(O.layers)){let Je=be.side;be.side=Wt,be.needsUpdate=!0,Oh(Qe,V,O,Lt,be,Vt),be.side=Je,be.needsUpdate=!0,Se=!0}}Se===!0&&(Fe.updateMultisampleRenderTarget(ae),Fe.updateRenderTargetMipmap(ae))}C.setRenderTarget(le,me,Ae),C.setClearColor(Y,fe),qe!==void 0&&(O.viewport=qe),C.toneMapping=Le}function Nr(y,P,V){let O=P.isScene===!0?P.overrideMaterial:null;for(let B=0,ae=y.length;B<ae;B++){let Me=y[B],{object:le,geometry:me,group:Ae}=Me,Le=Me.material;Le.allowOverride===!0&&O!==null&&(Le=O),le.layers.test(V.layers)&&Oh(le,P,V,me,Le,Ae)}}function Oh(y,P,V,O,B,ae){k!==null&&B.isNodeMaterial&&k.setObject(y,B),y.onBeforeRender(C,P,V,O,B,ae),y.modelViewMatrix.multiplyMatrices(V.matrixWorldInverse,y.matrixWorld),y.normalMatrix.getNormalMatrix(y.modelViewMatrix),B.onBeforeRender(C,P,V,O,y,ae),B.transparent===!0&&B.side===Mn&&B.forceSinglePass===!1?(B.side=Wt,B.needsUpdate=!0,C.renderBufferDirect(V,P,O,B,y,ae),B.side=Ti,B.needsUpdate=!0,C.renderBufferDirect(V,P,O,B,y,ae),B.side=Mn):C.renderBufferDirect(V,P,O,B,y,ae),y.onAfterRender(C,P,V,O,B,ae)}function Bh(y){let P=0;for(let V of y)V.texture!==null&&P++;return P}function ks(y,P,V){P.isScene!==!0&&(P=Zt);let O=Re.get(y),B=b.state.lights,ae=b.state.shadowsArray,Me=B.state.version,le=J.getParameters(y,B.state,ae,P,V,b.state.lightProbeGridArray),me=J.getProgramCacheKey(le),Ae=O.programs;O.environment=y.isMeshStandardMaterial||y.isMeshLambertMaterial||y.isMeshPhongMaterial?P.environment:null,O.fog=P.fog;let Le=y.isMeshStandardMaterial||y.isMeshLambertMaterial&&!y.envMap||y.isMeshPhongMaterial&&!y.envMap;O.envMap=A.get(y.envMap||O.environment,Le),O.envMapRotation=O.environment!==null&&y.envMap===null?P.environmentRotation:y.envMapRotation,Ae===void 0&&(y.addEventListener("dispose",Ge),Ae=new Map,O.programs=Ae,O.programVariants=new Map);let qe=Ae.get(me);if(qe!==void 0){if(O.currentProgram===qe&&O.lightsStateVersion===Me)return Gh(y,le),qe}else le.uniforms=J.getUniforms(y),k!==null&&y.isNodeMaterial&&k.build(y,V,le),y.onBeforeCompile(le,C),qe=J.acquireProgram(le,me),Ae.set(me,qe),O.uniforms=le.uniforms;let Se=O.uniforms;return(!y.isShaderMaterial&&!y.isRawShaderMaterial||y.clipping===!0)&&(Se.clippingPlanes=$.uniform),Gh(y,le),O.needsLights=jf(y),O.lightsStateVersion=Me,O.needsLights&&(Se.ambientLightColor.value=B.state.ambient,Se.sunLights.value=B.state.sun,Se.sunLightShadows.value=B.state.sunShadow,Se.directionalLights.value=B.state.directional,Se.directionalLightShadows.value=B.state.directionalShadow,Se.spotLights.value=B.state.spot,Se.spotLightShadows.value=B.state.spotShadow,Se.rectAreaLights.value=B.state.rectArea,Se.ltc_1.value=B.state.rectAreaLTC1,Se.ltc_2.value=B.state.rectAreaLTC2,Se.pointLights.value=B.state.point,Se.pointLightShadows.value=B.state.pointShadow,Se.hemisphereLights.value=B.state.hemi,Se.sunShadowMatrix.value=B.state.sunShadowMatrix,Se.sunShadowCascade.value=B.state.sunShadowCascade,Se.directionalShadowMatrix.value=B.state.directionalShadowMatrix,Se.spotLightMatrix.value=B.state.spotLightMatrix,Se.spotLightMap.value=B.state.spotLightMap,Se.pointShadowMatrix.value=B.state.pointShadowMatrix),O.numLightProbeGrids=Bh(b.state.lightProbeGridArray),O.currentProgram=qe,O.uniformsList=null,qe}function Zf(y,P,V,O,B){let ae=Re.get(y),Me=ae.currentProgram.id+","+O+","+B,le=ae.programVariants.get(Me);return le===void 0?(le=ks(y,P,V),ae.programVariants.set(Me,le)):(ae.currentProgram=le,ae.uniformsList=null,ae.outputColorSpace=O,ae.toneMapping=B),le}function zh(y){if(y.uniformsList===null){let P=y.currentProgram.getUniforms();y.uniformsList=As.seqWithValue(P.seq,y.uniforms)}return y.uniformsList}function Gh(y,P){let V=Re.get(y);V.outputColorSpace=P.outputColorSpace,V.batching=P.batching,V.batchingColor=P.batchingColor,V.instancing=P.instancing,V.instancingColor=P.instancingColor,V.instancingMorph=P.instancingMorph,V.skinning=P.skinning,V.morphTargets=P.morphTargets,V.morphNormals=P.morphNormals,V.morphColors=P.morphColors,V.morphTargetsCount=P.morphTargetsCount,V.numClippingPlanes=P.numClippingPlanes,V.numIntersection=P.numClipIntersection,V.vertexAlphas=P.vertexAlphas,V.vertexTangents=P.vertexTangents,V.toneMapping=P.toneMapping}function Jf(y,P,V,O,B){P.isScene!==!0&&(P=Zt),Fe.resetTextureUnits();let ae=P.fog,Me=O.isMeshStandardMaterial||O.isMeshLambertMaterial||O.isMeshPhongMaterial?P.environment:null,le=j===null?C.outputColorSpace:j.isXRRenderTarget===!0?j.texture.colorSpace:$e.workingColorSpace,me=O.isMeshStandardMaterial||O.isMeshLambertMaterial&&!O.envMap||O.isMeshPhongMaterial&&!O.envMap,Ae=A.get(O.envMap||Me,me),Le=O.vertexColors===!0&&!!V.attributes.color&&V.attributes.color.itemSize===4,qe=!!V.attributes.tangent&&(!!O.normalMap||O.anisotropy>0),Se=!!V.morphAttributes.position,ke=!!V.morphAttributes.normal,dt=!!V.morphAttributes.color,tt=bn;O.toneMapped&&(j===null||j.isXRRenderTarget===!0)&&(tt=C.toneMapping);let Qe=V.morphAttributes.position||V.morphAttributes.normal||V.morphAttributes.color,Lt=Qe!==void 0?Qe.length:0,be=Re.get(O),Vt=b.state.lights;if(ut===!0&&(hn===!0||y!==Z)){let it=y===Z&&O.id===W;$.setState(O,y,it)}let Je=!1,Ui=!1;O.version===be.__version?be.needsLights&&be.lightsStateVersion!==Vt.state.version||B.isBatchedMesh&&be.batching===!1||!B.isBatchedMesh&&be.batching===!0||B.isBatchedMesh&&be.batchingColor===!0&&B._colorsTexture===null||B.isBatchedMesh&&be.batchingColor===!1&&B._colorsTexture!==null||B.isInstancedMesh&&be.instancing===!1||!B.isInstancedMesh&&be.instancing===!0||B.isSkinnedMesh&&be.skinning===!1||!B.isSkinnedMesh&&be.skinning===!0||B.isInstancedMesh&&be.instancingColor===!0&&B.instanceColor===null||B.isInstancedMesh&&be.instancingColor===!1&&B.instanceColor!==null||B.isInstancedMesh&&be.instancingMorph===!0&&B.morphTexture===null||B.isInstancedMesh&&be.instancingMorph===!1&&B.morphTexture!==null||be.envMap!==Ae||O.fog===!0&&be.fog!==ae||be.numClippingPlanes!==void 0&&(be.numClippingPlanes!==$.numPlanes||be.numIntersection!==$.numIntersection)||be.vertexAlphas!==Le||be.vertexTangents!==qe||be.morphTargets!==Se||be.morphNormals!==ke||be.morphColors!==dt||be.morphTargetsCount!==Lt||be.numLightProbeGrids!==Bh(b.state.lightProbeGridArray)?Je=!0:(be.outputColorSpace!==le||be.toneMapping!==tt)&&(Ui=!0):(Je=!0,be.__version=O.version);let Nt=be.currentProgram;(Je===!0||Ui===!0)&&(Nt=Ui===!0?Zf(O,P,B,le,tt):ks(O,P,B),k&&O.isNodeMaterial&&k.onUpdateProgram(O,Nt,be));let Dr=!1,pi=!1,Oi=!1,Ye=Nt.getUniforms(),St=be.uniforms;if(re.useProgram(Nt.program)&&(Dr=!0,pi=!0,Oi=!0),O.id!==W&&(W=O.id,pi=!0),Dr||Z!==y){re.buffers.depth.getReversed()&&y.reversedDepth!==!0&&(y._reversedDepth=!0,y.updateProjectionMatrix()),Ye.setValue(L,"projectionMatrix",y.projectionMatrix),Ye.setValue(L,"viewMatrix",y.matrixWorldInverse);let _t=Ye.map.cameraPosition;_t!==void 0&&_t.setValue(L,wn.setFromMatrixPosition(y.matrixWorld)),lt.logarithmicDepthBuffer&&Ye.setValue(L,"logDepthBufFC",2/(Math.log(y.far+1)/Math.LN2)),(O.isMeshPhongMaterial||O.isMeshToonMaterial||O.isMeshLambertMaterial||O.isMeshBasicMaterial||O.isMeshStandardMaterial||O.isShaderMaterial)&&Ye.setValue(L,"isOrthographic",y.isOrthographicCamera===!0),Z!==y&&(Z=y,pi=!0,Oi=!0)}if(be.needsLights&&(Vt.state.sunShadowMap.length>0&&Ye.setValue(L,"sunShadowMap",Vt.state.sunShadowMap,Fe),Vt.state.directionalShadowMap.length>0&&Ye.setValue(L,"directionalShadowMap",Vt.state.directionalShadowMap,Fe),Vt.state.spotShadowMap.length>0&&Ye.setValue(L,"spotShadowMap",Vt.state.spotShadowMap,Fe),Vt.state.pointShadowMap.length>0&&Ye.setValue(L,"pointShadowMap",Vt.state.pointShadowMap,Fe)),B.isSkinnedMesh){Ye.setOptional(L,B,"bindMatrix"),Ye.setOptional(L,B,"bindMatrixInverse");let it=B.skeleton;it&&(it.boneTexture===null&&it.computeBoneTexture(),Ye.setValue(L,"boneTexture",it.boneTexture,Fe))}B.isBatchedMesh&&(Ye.setOptional(L,B,"batchingTexture"),Ye.setValue(L,"batchingTexture",B._matricesTexture,Fe),Ye.setOptional(L,B,"batchingIdTexture"),Ye.setValue(L,"batchingIdTexture",B._indirectTexture,Fe),Ye.setOptional(L,B,"batchingColorTexture"),B._colorsTexture!==null&&Ye.setValue(L,"batchingColorTexture",B._colorsTexture,Fe));let Tn=V.morphAttributes;if((Tn.position!==void 0||Tn.normal!==void 0||Tn.color!==void 0)&&R.update(B,V,Nt),(pi||be.receiveShadow!==B.receiveShadow)&&(be.receiveShadow=B.receiveShadow,Ye.setValue(L,"receiveShadow",B.receiveShadow)),(O.isMeshStandardMaterial||O.isMeshLambertMaterial||O.isMeshPhongMaterial)&&O.envMap===null&&P.environment!==null&&(St.envMapIntensity.value=P.environmentIntensity),St.dfgLUT!==void 0&&(St.dfgLUT.value=Pv()),pi){if(Ye.setValue(L,"toneMappingExposure",C.toneMappingExposure),be.needsLights&&Kf(St,Oi),ae&&O.fog===!0&&ie.refreshFogUniforms(St,ae),ie.refreshMaterialUniforms(St,O,pe,Te,b.state.transmissionRenderTarget[y.id]),be.needsLights&&be.numLightProbeGrids>0){let it=w,_t=0;for(let On of b.state.lightProbeGridArray)On.texture!==null&&(it.textures[_t]=On.texture,it.min[_t]=On.boundingBox.min,it.max[_t]=On.boundingBox.max,it.resolution[_t]=On.resolution,it.intensity[_t]=On.intensity,_t++);for(let On in it)it[On].length=_t;St.probesSH.value=it.textures,St.probesMin.value=it.min,St.probesMax.value=it.max,St.probesResolution.value=it.resolution,St.probesIntensity.value=it.intensity}As.upload(L,zh(be),St,Fe)}if(O.isShaderMaterial&&O.uniformsNeedUpdate===!0&&(As.upload(L,zh(be),St,Fe),O.uniformsNeedUpdate=!1),O.isSpriteMaterial&&Ye.setValue(L,"center",B.center),Ye.setValue(L,"modelViewMatrix",B.modelViewMatrix),Ye.setValue(L,"normalMatrix",B.normalMatrix),Ye.setValue(L,"modelMatrix",B.matrixWorld),O.uniformsGroups!==void 0){let it=O.uniformsGroups;for(let _t=0,On=it.length;_t<On;_t++){let kh=it[_t];he.update(kh,Nt),he.bind(kh,Nt)}}return Nt}function Kf(y,P){y.ambientLightColor.needsUpdate=P,y.sunLights.needsUpdate=P,y.sunLightShadows.needsUpdate=P,y.directionalLights.needsUpdate=P,y.directionalLightShadows.needsUpdate=P,y.pointLights.needsUpdate=P,y.pointLightShadows.needsUpdate=P,y.spotLights.needsUpdate=P,y.spotLightShadows.needsUpdate=P,y.rectAreaLights.needsUpdate=P,y.hemisphereLights.needsUpdate=P}function jf(y){return y.isMeshLambertMaterial||y.isMeshToonMaterial||y.isMeshPhongMaterial||y.isMeshStandardMaterial||y.isShadowMaterial||y.isShaderMaterial&&y.lights===!0}this.getActiveCubeFace=function(){return K},this.getActiveMipmapLevel=function(){return G},this.getRenderTarget=function(){return j},this.setRenderTargetTextures=function(y,P,V){let O=Re.get(y);O.__autoAllocateDepthBuffer=y.resolveDepthBuffer===!1,O.__autoAllocateDepthBuffer===!1&&(O.__useRenderToTexture=!1),Re.get(y.texture).__webglTexture=P,Re.get(y.depthTexture).__webglTexture=O.__autoAllocateDepthBuffer?void 0:V,O.__hasExternalTextures=!0},this.setRenderTargetFramebuffer=function(y,P){let V=Re.get(y);V.__webglFramebuffer=P,V.__useDefaultFramebuffer=P===void 0},this.setRenderTarget=function(y,P=0,V=0){j=y,K=P,G=V;let O=null,B=!1,ae=!1;if(y){let le=Re.get(y);if(le.__useDefaultFramebuffer!==void 0){re.bindFramebuffer(L.FRAMEBUFFER,le.__webglFramebuffer),ge.copy(y.viewport),ve.copy(y.scissor),He=y.scissorTest,re.viewport(ge),re.scissor(ve),re.setScissorTest(He),W=-1;return}else if(le.__webglFramebuffer===void 0)Fe.setupRenderTarget(y);else if(le.__hasExternalTextures)Fe.rebindTextures(y,Re.get(y.texture).__webglTexture,Re.get(y.depthTexture).__webglTexture);else if(y.depthBuffer){let Le=y.depthTexture;if(le.__boundDepthTexture!==Le){if(Le!==null&&Re.has(Le)&&(y.width!==Le.image.width||y.height!==Le.image.height))throw new Error("THREE.WebGLRenderer: Attached DepthTexture is initialized to the incorrect size.");Fe.setupDepthRenderbuffer(y)}}let me=y.texture;(me.isData3DTexture||me.isDataArrayTexture||me.isCompressedArrayTexture)&&(ae=!0);let Ae=Re.get(y).__webglFramebuffer;y.isWebGLCubeRenderTarget?(Array.isArray(Ae[P])?O=Ae[P][V]:O=Ae[P],B=!0):y.samples>0&&Fe.useMultisampledRTT(y)===!1?O=Re.get(y).__webglMultisampledFramebuffer:Array.isArray(Ae)?O=Ae[V]:O=Ae,ge.copy(y.viewport),ve.copy(y.scissor),He=y.scissorTest}else ge.copy(Ee).multiplyScalar(pe).round(),ve.copy(je).multiplyScalar(pe).round(),He=rt;if(V!==0&&(O=N),re.bindFramebuffer(L.FRAMEBUFFER,O)&&re.drawBuffers(y,O),re.viewport(ge),re.scissor(ve),re.setScissorTest(He),B){let le=Re.get(y.texture);L.framebufferTexture2D(L.FRAMEBUFFER,L.COLOR_ATTACHMENT0,L.TEXTURE_CUBE_MAP_POSITIVE_X+P,le.__webglTexture,V)}else if(ae){let le=P;for(let me=0;me<y.textures.length;me++){let Ae=Re.get(y.textures[me]);L.framebufferTextureLayer(L.FRAMEBUFFER,L.COLOR_ATTACHMENT0+me,Ae.__webglTexture,V,le)}}else if(y!==null&&V!==0){let le=Re.get(y.texture);L.framebufferTexture2D(L.FRAMEBUFFER,L.COLOR_ATTACHMENT0,L.TEXTURE_2D,le.__webglTexture,V)}W=-1};function Vh(y){let P=Re.get(y);return(P.__readFormat!==y.format||P.__readType!==y.type)&&(P.__readFormat=y.format,P.__readType=y.type,P.__formatReadable=lt.textureFormatReadable(y.format),P.__typeReadable=lt.textureTypeReadable(y.type)),P}this.readRenderTargetPixels=function(y,P,V,O,B,ae,Me,le=0){if(!(y&&y.isWebGLRenderTarget)){Pe("WebGLRenderer.readRenderTargetPixels: renderTarget is not THREE.WebGLRenderTarget.");return}let me=Re.get(y).__webglFramebuffer;if(y.isWebGLCubeRenderTarget&&Me!==void 0&&(me=me[Me]),Array.isArray(me)&&(me=me[0]),me){let Ae=re.getBoundFramebuffer(L.READ_FRAMEBUFFER);re.bindFramebuffer(L.READ_FRAMEBUFFER,me);try{let Le=y.textures[le],qe=Le.format,Se=Le.type;y.textures.length>1&&L.readBuffer(L.COLOR_ATTACHMENT0+le);let ke=Vh(Le);if(ke.__formatReadable===!1){Pe("WebGLRenderer.readRenderTargetPixels: renderTarget is not in RGBA or implementation defined format.");return}if(ke.__typeReadable===!1){Pe("WebGLRenderer.readRenderTargetPixels: renderTarget is not in UnsignedByteType or implementation defined type.");return}P>=0&&P<=y.width-O&&V>=0&&V<=y.height-B&&L.readPixels(P,V,O,B,ne.convert(qe),ne.convert(Se),ae)}finally{re.bindFramebuffer(L.READ_FRAMEBUFFER,Ae)}}},this.readRenderTargetPixelsAsync=async function(y,P,V,O,B,ae,Me,le=0){if(!(y&&y.isWebGLRenderTarget))throw new Error("THREE.WebGLRenderer.readRenderTargetPixels: renderTarget is not THREE.WebGLRenderTarget.");let me=Re.get(y).__webglFramebuffer;if(y.isWebGLCubeRenderTarget&&Me!==void 0&&(me=me[Me]),Array.isArray(me)&&(me=me[0]),me)if(P>=0&&P<=y.width-O&&V>=0&&V<=y.height-B){let Ae=re.getBoundFramebuffer(L.READ_FRAMEBUFFER);re.bindFramebuffer(L.READ_FRAMEBUFFER,me);let Le=y.textures[le],qe=Le.format,Se=Le.type;y.textures.length>1&&L.readBuffer(L.COLOR_ATTACHMENT0+le);let ke=Vh(Le);if(ke.__formatReadable===!1)throw new Error("THREE.WebGLRenderer.readRenderTargetPixelsAsync: renderTarget is not in RGBA or implementation defined format.");if(ke.__typeReadable===!1)throw new Error("THREE.WebGLRenderer.readRenderTargetPixelsAsync: renderTarget is not in UnsignedByteType or implementation defined type.");let dt=L.createBuffer();L.bindBuffer(L.PIXEL_PACK_BUFFER,dt),L.bufferData(L.PIXEL_PACK_BUFFER,ae.byteLength,L.STREAM_READ),L.readPixels(P,V,O,B,ne.convert(qe),ne.convert(Se),0),L.bindBuffer(L.PIXEL_PACK_BUFFER,null),re.bindFramebuffer(L.READ_FRAMEBUFFER,Ae);let tt=L.fenceSync(L.SYNC_GPU_COMMANDS_COMPLETE,0);return L.flush(),await Ju(L,tt,4),L.bindBuffer(L.PIXEL_PACK_BUFFER,dt),L.getBufferSubData(L.PIXEL_PACK_BUFFER,0,ae),L.bindBuffer(L.PIXEL_PACK_BUFFER,null),L.deleteBuffer(dt),L.deleteSync(tt),ae}else throw new Error("THREE.WebGLRenderer.readRenderTargetPixelsAsync: requested read bounds are out of range.")},this.copyFramebufferToTexture=function(y,P=null,V=0){let O=Math.pow(2,-V),B=Math.floor(y.image.width*O),ae=Math.floor(y.image.height*O),Me=P!==null?P.x:0,le=P!==null?P.y:0;Fe.setTexture2D(y,0),re.activeTexture(L.TEXTURE0),L.copyTexSubImage2D(L.TEXTURE_2D,V,0,0,Me,le,B,ae),re.unbindTexture()},this.copyTextureToTexture=function(y,P,V=null,O=null,B=0,ae=0){let Me,le,me,Ae,Le,qe,Se,ke,dt,tt=y.isCompressedTexture?y.mipmaps[ae]:y.image;if(V!==null)Me=V.max.x-V.min.x,le=V.max.y-V.min.y,me=V.isBox3?V.max.z-V.min.z:1,Ae=V.min.x,Le=V.min.y,qe=V.isBox3?V.min.z:0;else{let Ye=Math.pow(2,-B);Me=Math.floor(y.width*Ye),le=Math.floor(y.height*Ye),y.isDataArrayTexture?me=tt.depth:y.isData3DTexture?me=Math.floor(tt.depth*Ye):me=1,Ae=0,Le=0,qe=0}O!==null?(Se=O.x,ke=O.y,dt=O.z):(Se=0,ke=0,dt=0);let Qe=ne.convert(P.format),Lt=ne.convert(P.type),be;P.isData3DTexture?(Fe.setTexture3D(P,0),be=L.TEXTURE_3D):P.isDataArrayTexture||P.isCompressedArrayTexture?(Fe.setTexture2DArray(P,0),be=L.TEXTURE_2D_ARRAY):(Fe.setTexture2D(P,0),be=L.TEXTURE_2D),re.activeTexture(L.TEXTURE0),re.pixelStorei(L.UNPACK_FLIP_Y_WEBGL,P.flipY),re.pixelStorei(L.UNPACK_PREMULTIPLY_ALPHA_WEBGL,P.premultiplyAlpha),re.pixelStorei(L.UNPACK_ALIGNMENT,P.unpackAlignment);let Vt=re.getParameter(L.UNPACK_ROW_LENGTH),Je=re.getParameter(L.UNPACK_IMAGE_HEIGHT),Ui=re.getParameter(L.UNPACK_SKIP_PIXELS),Nt=re.getParameter(L.UNPACK_SKIP_ROWS),Dr=re.getParameter(L.UNPACK_SKIP_IMAGES);re.pixelStorei(L.UNPACK_ROW_LENGTH,tt.width),re.pixelStorei(L.UNPACK_IMAGE_HEIGHT,tt.height),re.pixelStorei(L.UNPACK_SKIP_PIXELS,Ae),re.pixelStorei(L.UNPACK_SKIP_ROWS,Le),re.pixelStorei(L.UNPACK_SKIP_IMAGES,qe);let pi=y.isDataArrayTexture||y.isData3DTexture,Oi=P.isDataArrayTexture||P.isData3DTexture;if(y.isDepthTexture){let Ye=Re.get(y),St=Re.get(P),Tn=Re.get(Ye.__renderTarget),it=Re.get(St.__renderTarget);re.bindFramebuffer(L.READ_FRAMEBUFFER,Tn.__webglFramebuffer),re.bindFramebuffer(L.DRAW_FRAMEBUFFER,it.__webglFramebuffer);for(let _t=0;_t<me;_t++)pi&&(L.framebufferTextureLayer(L.READ_FRAMEBUFFER,L.COLOR_ATTACHMENT0,Re.get(y).__webglTexture,B,qe+_t),L.framebufferTextureLayer(L.DRAW_FRAMEBUFFER,L.COLOR_ATTACHMENT0,Re.get(P).__webglTexture,ae,dt+_t)),L.blitFramebuffer(Ae,Le,Ae+Me,Le+le,Se,ke,Se+Me,ke+le,L.DEPTH_BUFFER_BIT,L.NEAREST);re.bindFramebuffer(L.READ_FRAMEBUFFER,null),re.bindFramebuffer(L.DRAW_FRAMEBUFFER,null)}else if(B!==0||y.isRenderTargetTexture||Re.has(y)){let Ye=Re.get(y),St=Re.get(P);re.bindFramebuffer(L.READ_FRAMEBUFFER,z),re.bindFramebuffer(L.DRAW_FRAMEBUFFER,H);for(let Tn=0;Tn<me;Tn++)pi?L.framebufferTextureLayer(L.READ_FRAMEBUFFER,L.COLOR_ATTACHMENT0,Ye.__webglTexture,B,qe+Tn):L.framebufferTexture2D(L.READ_FRAMEBUFFER,L.COLOR_ATTACHMENT0,L.TEXTURE_2D,Ye.__webglTexture,B),Oi?L.framebufferTextureLayer(L.DRAW_FRAMEBUFFER,L.COLOR_ATTACHMENT0,St.__webglTexture,ae,dt+Tn):L.framebufferTexture2D(L.DRAW_FRAMEBUFFER,L.COLOR_ATTACHMENT0,L.TEXTURE_2D,St.__webglTexture,ae),B!==0?L.blitFramebuffer(Ae,Le,Ae+Me,Le+le,Se,ke,Se+Me,ke+le,L.COLOR_BUFFER_BIT,L.NEAREST):Oi?L.copyTexSubImage3D(be,ae,Se,ke,dt+Tn,Ae,Le,Me,le):L.copyTexSubImage2D(be,ae,Se,ke,Ae,Le,Me,le);re.bindFramebuffer(L.READ_FRAMEBUFFER,null),re.bindFramebuffer(L.DRAW_FRAMEBUFFER,null)}else Oi?y.isDataTexture||y.isData3DTexture?L.texSubImage3D(be,ae,Se,ke,dt,Me,le,me,Qe,Lt,tt.data):P.isCompressedArrayTexture?L.compressedTexSubImage3D(be,ae,Se,ke,dt,tt.width,tt.height,me,Qe,tt.data):L.texSubImage3D(be,ae,Se,ke,dt,Me,le,me,Qe,Lt,tt):y.isDataTexture?L.texSubImage2D(L.TEXTURE_2D,ae,Se,ke,Me,le,Qe,Lt,tt.data):y.isCompressedTexture?L.compressedTexSubImage2D(L.TEXTURE_2D,ae,Se,ke,tt.width,tt.height,Qe,tt.data):L.texSubImage2D(L.TEXTURE_2D,ae,Se,ke,Me,le,Qe,Lt,tt);re.pixelStorei(L.UNPACK_ROW_LENGTH,Vt),re.pixelStorei(L.UNPACK_IMAGE_HEIGHT,Je),re.pixelStorei(L.UNPACK_SKIP_PIXELS,Ui),re.pixelStorei(L.UNPACK_SKIP_ROWS,Nt),re.pixelStorei(L.UNPACK_SKIP_IMAGES,Dr),ae===0&&P.generateMipmaps===!0&&P.mipmapsAutoUpdate===!0&&L.generateMipmap(be),re.unbindTexture()},this.initRenderTarget=function(y){Re.get(y).__webglFramebuffer===void 0&&Fe.setupRenderTarget(y)},this.initTexture=function(y){y.isCubeTexture?Fe.setTextureCube(y,0):y.isData3DTexture?Fe.setTexture3D(y,0):y.isDataArrayTexture||y.isCompressedArrayTexture?Fe.setTexture2DArray(y,0):Fe.setTexture2D(y,0),re.unbindTexture()},this.resetState=function(){K=0,G=0,j=null,re.reset(),ce.reset()},typeof __THREE_DEVTOOLS__<"u"&&__THREE_DEVTOOLS__.dispatchEvent(new CustomEvent("observe",{detail:this}))}get coordinateSystem(){return mn}get outputColorSpace(){return this._outputColorSpace}set outputColorSpace(e){this._outputColorSpace=e;let t=this.getContext();t.drawingBufferColorSpace=$e._getDrawingBufferColorSpace(e),t.unpackColorSpace=$e._getUnpackColorSpace()}};function wt(n){let e=2166136261;for(let t=0;t<n.length;t++)e=Math.imul(e^n.charCodeAt(t),16777619);return e=Math.imul(e^e>>>15,2246822507),e=Math.imul(e^e>>>13,3266489909),(e^e>>>16)>>>0}function Pt(n){let e=wt(n);return()=>{e=e+1831565813|0;let t=Math.imul(e^e>>>15,1|e);return t=t+Math.imul(t^t>>>7,61|t)^t,((t^t>>>14)>>>0)/4294967296}}var Vc=Math.PI*2,Na=new Map,Iv=600;function sn(n,e){let t=Na.get(n);return t||(Na.size>Iv&&Na.clear(),t=e(),t.key=n,Na.set(n,t)),t}var Lv=(n,e)=>[n[1]*e[2]-n[2]*e[1],n[2]*e[0]-n[0]*e[2],n[0]*e[1]-n[1]*e[0]],Da=n=>{let e=Math.hypot(n[0],n[1],n[2])||1;return[n[0]/e,n[1]/e,n[2]/e]},Nv=n=>{let e=[0,0,0];return n.forEach((t,i)=>Lv(t,n[(i+1)%n.length]).forEach((s,r)=>e[r]+=s)),Da(e)};function Pi(n,e){let t=n.reduce((a,l)=>a+(l.length-2)*3,0),i=new Float32Array(t*3),s=new Float32Array(t*3),r=new Uint8Array(t*3),o=0;for(let a of n){let l=Nv(a);for(let c=1;c<a.length-1;c++){let h=[a[0],a[c],a[c+1]],d=e?[0,0,0]:[1,c===a.length-2?1:0,c===1?1:0];for(let u=0;u<3;u++){let p=e?Da(e(h[u])):l;for(let x=0;x<3;x++)i[o+x]=h[u][x],s[o+x]=p[x],r[o+x]=x===u||!d[x]?255:0;o+=3}}}return{key:"",position:i,normal:s,rim:r}}var Rs=(n,e,t,i=0)=>Array.from({length:n},(s,r)=>{let o=(r+i)/n*Vc;return[Math.cos(o)*e,t,-Math.sin(o)*e]});function Cs(n,e){let t=[],i=n[0].length;for(let a=0;a<n.length-1;a++)for(let l=0;l<i;l++){let c=(l+1)%i,h=[n[a][l],n[a][c],n[a+1][c],n[a+1][l]],d=h.filter((u,p)=>{let x=h[(p+1)%4];return Math.hypot(u[0]-x[0],u[1]-x[1],u[2]-x[2])>1e-6});d.length>2&&t.push(d)}let[s,r]=[n[0],n[n.length-1]],o=a=>Math.hypot(a[0][0]-a[1][0],a[0][2]-a[1][2])<1e-6;return o(s)||t.push([...s].reverse()),o(r)||t.push(r),Pi(t,e)}var kc=()=>sn("box",()=>{let[n,e]=[-.5,.5];return Pi([[[n,0,e],[e,0,e],[e,1,e],[n,1,e]],[[e,0,n],[n,0,n],[n,1,n],[e,1,n]],[[e,0,e],[e,0,n],[e,1,n],[e,1,e]],[[n,0,n],[n,0,e],[n,1,e],[n,1,n]],[[n,1,e],[e,1,e],[e,1,n],[n,1,n]],[[n,0,n],[e,0,n],[e,0,e],[n,0,e]]])}),Dd=(n,e,t,i)=>sn(`soft:${n},${e},${t},${i}`,()=>{let s=Math.min(i,n/2,e/2,t/2),[r,o]=[n/2,t/2],a=[[r-s,o],[r,o-s],[r,-o+s],[r-s,-o],[-r+s,-o],[-r,-o+s],[-r,o-s],[-r+s,o]],l=(c,h)=>a.map(([d,u])=>[d-Math.sign(d)*Math.min(c,Math.abs(d)),h,u-Math.sign(u)*Math.min(c,Math.abs(u))]);return Cs([l(s,0),l(0,s),l(0,e-s),l(s,e)])}),Hc=(n,e)=>sn(`post:${n},${e}`,()=>Cs([Rs(n,.5,0,.5),Rs(n,.5*e,1,.5)])),Fa=n=>sn(`cone:${n}`,()=>Cs([Rs(n,.5,0,.5),Rs(n,0,1,.5)])),Fd=(n,e,t)=>sn(`dome:${n},${e},${t}`,()=>{let i=Array.from({length:e+1},(s,r)=>{let o=r/e*(Math.PI/2);return Rs(n,Math.cos(o)*.5,Math.sin(o),.5)});return Cs(i,t?([s,r,o])=>[s*4,r,o*4]:void 0)}),Wc=(n,e)=>sn(`ball:${n},${e}`,()=>{let t=(1+Math.sqrt(5))/2,i=[[-1,t,0],[1,t,0],[-1,-t,0],[1,-t,0],[0,-1,t],[0,1,t],[0,-1,-t],[0,1,-t],[t,0,-1],[t,0,1],[-t,0,-1],[-t,0,1]].map(Da),s=[[0,11,5],[0,5,1],[0,1,7],[0,7,10],[0,10,11],[1,5,9],[5,11,4],[11,10,2],[10,7,6],[7,1,8],[3,9,4],[3,4,2],[3,2,6],[3,6,8],[3,8,9],[4,9,5],[2,4,11],[6,2,10],[8,6,7],[9,8,1]].map(o=>o.map(a=>i[a]));for(let o=0;o<n;o++)s=s.flatMap(([a,l,c])=>{let h=(x,v)=>Da([x[0]+v[0],x[1]+v[1],x[2]+v[2]]),[d,u,p]=[h(a,l),h(l,c),h(c,a)];return[[a,d,p],[d,l,u],[p,u,c],[d,u,p]]});let r=s.map(o=>o.map(a=>a.map(l=>l/2)));return Pi(r,e?o=>o:void 0)}),Ud=()=>sn("gable",()=>{let[n,e]=[-.5,.5];return Pi([[[n,0,e],[e,0,e],[e,1,0],[n,1,0]],[[e,0,n],[n,0,n],[n,1,0],[e,1,0]],[[e,0,e],[e,0,n],[e,1,0]],[[n,0,n],[n,0,e],[n,1,0]],[[n,0,n],[e,0,n],[e,0,e],[n,0,e]]])}),Od=n=>sn(`hip:${n}`,()=>{let[e,t,i]=[-.5,.5,n/2],s=n?[[[e,0,t],[t,0,t],[i,1,0],[-i,1,0]],[[t,0,e],[e,0,e],[-i,1,0],[i,1,0]]]:[[[e,0,t],[t,0,t],[0,1,0]],[[t,0,e],[e,0,e],[0,1,0]]];return Pi([...s,[[t,0,t],[t,0,e],[i,1,0]],[[e,0,e],[e,0,t],[-i,1,0]],[[e,0,e],[t,0,e],[t,0,t],[e,0,t]]])}),Bd=()=>sn("wedge",()=>{let[n,e]=[-.5,.5];return Pi([[[n,0,e],[e,0,e],[e,1,n],[n,1,n]],[[e,0,n],[n,0,n],[n,1,n],[e,1,n]],[[e,0,e],[e,0,n],[e,1,n]],[[n,0,n],[n,0,e],[n,1,n]],[[n,0,n],[e,0,n],[e,0,e],[n,0,e]]])}),Xc=(n,e)=>sn(`ring:${n},${e}`,()=>{let[t,i]=[.5,e/2],s=6,r=[],o=(a,l)=>{let[c,h]=[a/n*Vc,l/s*Vc],d=t+Math.cos(h)*i*.5;return[Math.cos(c)*d,Math.sin(h)*i*.5,-Math.sin(c)*d]};for(let a=0;a<n;a++)for(let l=0;l<s;l++)r.push([o(a,l),o(a+1,l),o(a+1,l+1),o(a,l+1)]);return Pi(r)}),Ua=n=>sn(`sheet:${n}`,()=>{let e=[];for(let t=0;t<n;t++){let[i,s]=[t/n,(t+1)/n];e.push([[i,0,0],[s,0,0],[s,1,0],[i,1,0]]),e.push([[s,0,0],[i,0,0],[i,1,0],[s,1,0]])}return Pi(e)});function qc(n,e){return n.map((t,i)=>{let s=n[(i+n.length-1)%n.length],r=n[(i+1)%n.length],o=(h,d)=>{let u=Math.hypot(d[0]-h[0],d[1]-h[1])||1;return[(d[1]-h[1])/u,-(d[0]-h[0])/u]},[a,l]=[o(s,t),o(t,r)],c=e/(1+a[0]*l[0]+a[1]*l[1]);return[t[0]+(a[0]+l[0])*c,t[1]+(a[1]+l[1])*c]})}var Dv=n=>n.reduce((e,[t,i],s)=>{let[r,o]=n[(s+1)%n.length];return e+t*o-r*i},0),zd=(n,e,t)=>sn(`slab:${e},${t},${n.map(i=>i.map(s=>s.toFixed(3))).join(";")}`,()=>{let i=Dv(n)<0?n:[...n].reverse(),s=(o,a)=>o.map(([l,c])=>[l,a,c]),r=[s(i,0)];return t?r.push(s(i,e-t),s(qc(i,-t),e)):r.push(s(i,e)),Cs(r)}),Gd=(n,e)=>sn(`spun:${e},${n.map(t=>t.join(",")).join(";")}`,()=>Cs(n.map(([t,i])=>Rs(e,t,i,.5))));function Vd(n){let e=n.index?n.toNonIndexed():n;e.attributes.normal||e.computeVertexNormals();let t=e.attributes.position.count,i=r=>{let o=new Float32Array(t*3);for(let a=0;a<t;a++)o[a*3]=r.getX(a),o[a*3+1]=r.getY(a),o[a*3+2]=r.getZ(a);return o},s=i(e.attributes.position);return{key:`mesh:${wt(s.join())}`,position:s,normal:i(e.attributes.normal),rim:new Uint8Array(t*3).fill(255)}}var Jn={still:0,sway:1,smoke:2,flame:3,wave:4,pulse:5},Ii={never:0,always:1,night:2,blink:3},on={plain:0,ghost:1,ray:2,halo:3,pulse:4,shade:5},Is=1200,$c=Math.PI*2,Un=(n,e)=>Math.round(n*Is/e)*e/Is,Uv=new D(0,1,0),rn=n=>Math.round(n*1e3)/1e3,Tr=()=>({pieces:[],lamps:[],movers:[]}),Ar=class n{#e=new Ue;#t;#n;#i=null;#o=null;#s;#c;constructor(e,t,i=(s,r)=>wt(`${t}/${s}`)%r){this.#s=e,this.#n=t,this.#t=Pt(t),this.#c=i,this.drawing=Tr()}random(e=0,t=1){return e+this.#t()*(t-e)}pick(e){return e[Math.floor(this.#t()*e.length)]}chance(e){return this.#t()<e}box(e,t,i,s={}){return s.round?this.#r(Dd(t[0],t[1],t[2],s.round),e,[1,1,1],i,s):this.#r(kc(),e,t,i,s)}post(e,[t,i,s=t],r,o={}){let a=Math.max(t,.001);return this.#r(Hc(o.sides??6,rn(s/a)),e,[a*2,i,a*2],r,o)}cone(e,[t,i],s,r={}){return this.#r(Fa(r.sides??6),e,[t*2,i,t*2],s,r)}ball(e,t,i,s={}){let[r,o,a]=typeof t=="number"?[t,t,t]:t;return this.#r(Wc(s.detail??1,s.smooth??!1),e,[r*2,o*2,a*2],i,s)}dome(e,[t,i],s,r={}){let o=Fd(r.sides??10,r.detail??3,r.smooth??!1);return this.#r(o,e,[t*2,i,t*2],s,r)}gable(e,t,i,s={}){return this.#r(Ud(),e,t,i,s)}hip(e,t,i,s={}){return this.#r(Od(s.ridge??0),e,t,i,s)}wedge(e,t,i,s={}){return this.#r(Bd(),e,t,i,s)}ring(e,[t,i],s,r={}){let o=Xc(r.sides??16,rn(i/t));return this.#r(o,e,[t*2,t*2,t*2],s,r)}bar(e,t,i,s=.1,r={}){let o=new D(i[0]-t[0],i[1]-t[1],i[2]-t[2]),a=o.length(),l=new kt().setFromUnitVectors(Uv,o.normalize()),c=r.sides?Hc(r.sides,1):kc(),h=new Ue().compose(new D(...t),l,new D(s,a,s));return this.#r(c,e,null,t,r,h)}slab(e,t,i,s,r={}){return this.#r(zd(t,i,r.round??0),e,[1,1,1],s,r)}spun(e,t,i,s={}){return this.#r(Gd(t,s.sides??10),e,[1,1,1],i,s)}mesh(e,t,i,s={}){return this.#r(Vd(t),e,[1,1,1],i,s)}tile(e,t,i,s={}){return this.slab(e,qc(this.#s.outline,s.grow??0),t,[0,i,0],s)}window([e,t],i,s={}){return this.box("glass",[e,t,.06],i,{lit:!0,...s})}flag(e,[t,i],s,r={}){return this.#r(Ua(6),e,[t,i,1],s,r,null,{move:Jn.wave,motion:[.11,Un(2.6,$c)]})}smoke(e,t,{size:i=.2,height:s=2,count:r=4,speed:o=.16,glow:a=!1}={}){for(let l=0;l<r;l++)this.#r(Wc(0,!1),e,[i*2,i*2,i*2],t,{glow:a},null,{move:Jn.smoke,motion:[s,Un(o,1),l/r]});return this}fire(e,t=1){return[["flame",.34,1.25,0,.75],["flame",.22,.8,.2,.75],["flame",.2,.7,-.19,.75],["ember",.18,.75,.02,1]].forEach(([s,r,o,a,l],c)=>{let[h,d]=[Number(r)*t,Number(o)*t],u=[e[0]+Number(a)*t,e[1],e[2]+c%2*.12*t];this.#r(Fa(5),String(s),[h*2,d,h*2],u,{glow:Number(l)},null,{move:Jn.flame,motion:[.2,Un(1,$c),c/4]})}),this.light("flame",5*t,[e[0],e[1]+.8*t,e[2]],{strength:1.4,halo:1.5*t,day:.3,flicker:.18})}light(e,t,i,{strength:s=1,halo:r=0,day:o=.1,flicker:a=0}={}){if(this.#o)return this;let l=new Ue().makeTranslation(...i).scale(new D(t,1,t));return this.#a(e,l,{strength:s,day:o,flicker:a,ray:!1}),r&&this.#r(Ua(1),e,[r,r,1],i,{clear:1-Math.min(1,s*.5)},null,{layer:"shine",surface:on.halo,motion:[o,0,0,r]}),this}ray(e,[t,i],s,{turn:r=0,tilt:o=.35,strength:a=1,day:l=.6}={}){if(this.#o)return this;let c=Math.cos(o)*t,h=Ps({at:s,turn:r}).multiply(new Ue().makeScale(i,1,c));this.#a(e,h,{strength:a,day:l,flicker:0,ray:!0});let d=Ps({at:s,turn:r,tilt:o+Math.PI/2}).multiply(new Ue().makeScale(i,t,i).multiply(new Ue().makeRotationX(Math.PI)).multiply(new Ue().makeTranslation(0,-1,0)));return this.#r(Fa(14),e,null,s,{},d,{layer:"shine",surface:on.ray,motion:[l,t,0,a]})}pulse(e,t,i){for(let s=0;s<2;s++)this.#r(Xc(28,.05),e,[t*2,t*2,t*2],i,{},null,{layer:"shine",surface:on.pulse,move:Jn.pulse,motion:[1,Un(.3,1),s/2]});return this}shade([e,t],i=[0,.03,0],s=.5){let r=Ps({at:i}).multiply(new Ue().makeScale(e,1,t)).multiply(new Ue().makeRotationX(-Math.PI/2)).multiply(new Ue().makeTranslation(-.5,-.5,0));return this.#r(Ua(1),"#000000",null,i,{clear:1-s},r,{surface:on.shade})}group(e,t){let i={matrix:this.#e,random:this.#t,seed:this.#n,sway:this.#i};return this.#e=this.#e.clone().multiply(Ps(e)),this.#n=`${i.seed}/${(e.at??[0,0,0]).map(rn).join()}`,this.#t=Pt(this.#n),e.sway&&(this.#i={amount:e.sway,pivot:kd(this.#e)}),t(this),this.#e=i.matrix,this.#t=i.random,this.#n=i.seed,this.#i=i.sway,this}moving(e,t,i){if(this.#o)return this.group(e,t);let s=this.#e.clone().multiply(Ps(e)).toArray(),r=`${this.#n}/${(e.at??[0,0,0]).map(rn).join()}`,o=new n(this.#s,r,this.#c);t(o);let{pieces:a,lamps:l,movers:c}=o.drawing,h=[s.map(rn),...[...a,...l,...c].map(d=>d.key)].join("|");return this.drawing.movers.push({key:h,matrix:s,phase:wt(r)%100,drawing:o.drawing,animate:i}),this}ghost(e,t){return this.#o=e,t(this),this.#o=null,this}part(e,t={}){return this.#s.part(this,e,t),this}#l(e){return this.#s.slot(e,this.#c)}#a(e,t,i){let s=this.#e.clone().multiply(t).toArray(),r=this.#l(e),o=`lamp|${r}|${s.map(rn).join()}|${i.strength}`;this.drawing.lamps.push({key:o,matrix:s,color:r,...i})}#r(e,t,i,s=[0,0,0],r={},o=null,a={}){let{layer:l="solid",surface:c=on.plain,move:h=Jn.still}=a;if(this.#o&&(h!==Jn.still||l==="shine"||c===on.shade))return this;let d=this.#e.clone().multiply(o??Ps({...r,at:s,scale:i??1})),u=kd(this.#e.clone().multiply(new Ue().makeTranslation(...s))),p=this.#l(this.#o??t),x=wt(d.elements.map(rn).join()),[v,m]=[Ii.never,p];r.glow?v=r.blink?Ii.blink:Ii.always:r.lit&&(v=Ii.night,m=this.#l(r.lit===!0?"light":r.lit));let f=r.glow?r.glow===!0?1:r.glow:1,M=(r.shade??1)*(v||c?1:.97+x%61/1e3),T=[0,0,0,0].map((g,S)=>a.motion?.[S]??g);r.blink?T=[0,Un(r.blink,1),x%97/97,0]:v===Ii.night&&(T[2]=x%97/97);let w=u;this.#i&&h===Jn.still&&v!==Ii.blink&&(h=Jn.sway,w=this.#i.pivot,T=[this.#i.amount,Un(1.1,$c),wt(w.map(rn).join())%7,0]);let E=1-(r.clear??0);this.#o&&([c,E]=[on.ghost,.5]),l==="solid"&&(E<1||c!==on.plain)&&(l="clear");let b={layer:l,shape:e,matrix:d.toArray(),pivot:w,color:p,shade:M,shine:m,glow:f,glows:v,move:h,motion:T,surface:c,alpha:E,worn:t==="crew",key:""};return b.key=[e.key,l,p,m,v,h,c,rn(E),rn(f),rn(M),...b.matrix.map(rn),...T.map(rn)].join(),this.drawing.pieces.push(b),this}};function Ps({at:n=[0,0,0],turn:e=0,tilt:t=0,lean:i=0,scale:s=1}){return new Ue().compose(new D(...n),new kt().setFromEuler(new en(t,e,i,"YXZ")),typeof s=="number"?new D(s,s,s):new D(...s))}var kd=({elements:n})=>[n[12],n[13],n[14]];var xt=n=>Math.min(1,Math.max(0,n)),Li=n=>n*n*(3-2*n);function Bt([n,e],t,i){let s=t*Math.PI/180;return[n+Math.cos(s)*i,e+Math.sin(s)*i]}var Yd=1.9,Ov=1.35,Oa=26,Hd=260,Wd=Math.PI/4,za=(n,e,t)=>Array.from({length:n},(i,s)=>{let r=t+s/n*Math.PI*2;return[Math.cos(r)*e,Math.sin(r)*e]}),Xd=(n,e)=>n.flatMap((t,i)=>{let s=r=>{let o=e/Math.hypot(r[0]-t[0],r[1]-t[1]);return[t[0]+(r[0]-t[0])*o,t[1]+(r[1]-t[1])*o]};return[s(n[(i+n.length-1)%n.length]),s(n[(i+1)%n.length])]}),qd=[[1,0],[0,1],[-1,1],[-1,0],[0,-1],[1,-1]],Bv=[[1,0],[0,1],[-1,0],[0,-1]],Ls=5.6*Math.sqrt(3)+Yd,Ba=9.6+Yd,$d=(n,e)=>[Ls*(n+e/2),Ls*Math.sqrt(3)*e/2],Er={hex:{outline:Xd(za(6,5.6,Math.PI/6),.5),ways:qd,spot:$d,pitch:Ls,corner:Ls/Math.sqrt(3),turn:Math.PI/6},round:{outline:za(24,5.1,0),ways:qd,spot:$d,pitch:Ls,corner:Ls/Math.sqrt(3),turn:Math.PI/6},square:{outline:Xd(za(4,4.8*Math.SQRT2,Wd),.45),ways:Bv,spot:(n,e)=>[Ba*n,Ba*e],pitch:Ba,corner:Ba/Math.SQRT2,turn:Wd}},Ns=n=>{let e=n.map(([t,i],s)=>{let[r,o]=n[(s+1)%n.length],a=r-t,l=o-i;return{ax:t,az:i,ex:a,ez:l,squared:a*a+l*l}});return(t,i)=>{let s=1/0,r=!0;for(let{ax:o,az:a,ex:l,ez:c,squared:h}of e){let d=t-o,u=i-a,p=xt((d*l+u*c)/h),x=d-l*p,v=u-c*p;s=Math.min(s,x*x+v*v),l*u-c*d<0&&(r=!1)}return r?-Math.sqrt(s):Math.sqrt(s)}},Yi=class{centers;titles;partOf;architect;#e;#t=new Map;#n=new Map;#i=new Map;constructor(e="hex"){this.shape=Er[e];let t=24,i=[];for(let s=-t;s<=t;s++)for(let r=-t;r<=t;r++){let[o,a]=this.shape.spot(s,r),l=Math.hypot((o-a)/Ov,o+a)/Math.SQRT2;i.push({index:0,far:l,q:s,r,x:o,z:a})}this.#e=i.sort((s,r)=>Math.round((s.far-r.far)*100)||r.x+r.z-s.x-s.z||s.x-r.x).slice(0,Hd),this.#e.forEach((s,r)=>{s.index=r,this.#t.set(`${s.q},${s.r}`,s)})}cell(e){return this.#e[e]}plotOf(e){return this.#n.get(e)}take(e){let t=this.#n.get(e)??this.#i.get(e),i=new Set([0,...this.#n.values(),...this.#i.values()]),s=t??this.#e.find(({index:r})=>!i.has(r))?.index;return s!==void 0&&this.#n.set(e,s),this.#i.delete(e),s}release(e){this.#n.delete(e)}save(){return Object.fromEntries([...this.#i,...this.#n])}restore(e){if(typeof e!="object"||e===null)return;let t=new Set;for(let[i,s]of Object.entries(e))!Number.isInteger(s)||s<1||s>=Hd||t.has(s)||(t.add(s),this.#i.set(i,s))}forget(){this.#i.clear()}get used(){return[0,...this.#n.values()].map(e=>this.cell(e))}land(){let{pitch:e}=this.shape,t=Math.max(e*1.02,...this.used.map(i=>i.far))+e*.55;return this.#e.filter(({q:i,r:s,far:r})=>r<=t||r<=t+e&&wt(`land ${i},${s}`)%100<58)}around(e){return this.shape.ways.map(([t,i])=>this.#t.get(`${e.q+t},${e.r+i}`))}towardsMiddle(e){return this.around(e).filter(i=>i!==void 0).reduce((i,s)=>Math.hypot(s.x,s.z)<Math.hypot(i.x,i.z)-.01?s:i)}bridges(){let e=new Map;for(let t of this.used)for(;t.index&&!e.has(t.index);){let i=this.towardsMiddle(t);e.set(t.index,i),t=i}return e}frontOf(e){let{corner:t,turn:i}=this.shape;return[e.x+Math.cos(i)*t,e.z+Math.sin(i)*t]}way(e,t){let{ways:i,corner:s,turn:r}=this.shape,[o,a]=i.length===4?[4,2]:[3,3],l=({q:f,r:M},T)=>{let[w,E]=[i[T],i[(T+1)%i.length]];return`${a*f+w[0]+E[0]},${a*M+w[1]+E[1]}`},c=this.land(),h=this.bridges(),d=(f,M)=>h.get(f.index)===M||h.get(M.index)===f,u=new Map;for(let f of c)za(i.length,s,r).forEach(([M,T],w)=>{let E=l(f,w),b=u.get(E)??{point:[f.x+M,f.z+T],next:[],plots:0};b.plots++,u.set(E,b)});for(let f of c)this.around(f).forEach((M,T)=>{if(M&&d(f,M))return;let[w,E]=[l(f,(T+i.length-1)%i.length),l(f,T)];u.get(w)?.next.push(E),u.get(E)?.next.push(w)});let p=new Map([[l(e,0),""]]),x=t&&l(t,0);for(let f of p.keys()){let M=u.get(f);if(!M)break;let T=!x&&M.plots<o?this.#o(M.point,c):void 0;if(T||f===x){let w=T?[T]:[];for(let E=f;E;E=p.get(E)??"")w.push(u.get(E)?.point??[0,0]);return w}for(let w of M.next)p.has(w)||p.set(w,f)}let[v,m]=this.frontOf(e);return[t?this.frontOf(t):[v+Oa,m+Oa],[v,m]]}#o([e,t],i){let s=Math.atan2(t,e);for(let r of[0,.35,-.35,.7,-.7,1.05,-1.05]){let[o,a]=[Math.cos(s+r),Math.sin(s+r)];if(i.every(c=>{let h=Math.max(0,(c.x-e)*o+(c.z-t)*a);return Math.hypot(e+o*h-c.x,t+a*h-c.z)>this.shape.corner*.95}))return[e+o*Oa,t+a*Oa]}}};var Yc=(n,e)=>Object.entries(e).map(([t,i])=>`const int ${n}_${t.toUpperCase()} = ${i};`).join(`
`),Ds=8,zt=`
uniform highp sampler2D uColors;
uniform sampler2D uNoise;
uniform float uTime;
uniform float uNight;
/** 0 while the town stands, 1 when it is a map seen from straight above. */
uniform float uAbove;
const float LOOP = ${Is}.;
/** Turns this many times in a loop when multiplied by the time. */
const float SPIN = 6.2831853 / LOOP;
/** A colour of the world as it looks now, by day, or now when it shines. */
const int NOW = 0, BY_DAY = 1, SHINING = 2;
${Yc("MOVE",Jn)}
${Yc("GLOW",Ii)}
${Yc("SURFACE",on)}
vec3 townColor(float slot, int row) {
  return texelFetch(uColors, ivec2(int(slot + .5), row), 0).rgb;
}
float townNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  return texture2D(uNoise, (i + f * f * (3. - 2. * f) + .5) / 64.).r;
}
`,Jc=`
attribute vec4 paint;
attribute vec4 kind;
attribute vec3 pivot;
attribute vec4 motion;
#ifdef TOWN_LIFE
attribute vec2 life;
uniform float uClock;
uniform float uTumble;
#endif
float townAge = 0.;

vec3 townMove(vec3 p) {
  int move = int(kind.y + .5);
  float t = uTime * motion.y + motion.z;
  vec3 d = p - pivot;
  if (move == MOVE_SWAY) {
    float bend = max(d.y, 0.) * motion.x;
    p.x += sin(t) * bend;
    p.z += cos(t * 2.) * bend * .4;
  } else if (move == MOVE_SMOKE) {
    float k = fract(t);
    townAge = k;
    float size = smoothstep(0., .22, k) * (1. - smoothstep(.5, 1., k)) * (.5 + k);
    p = pivot + d * size + motion.x * vec3(.24 * k * k, k, -.12 * k * k);
    p.xz += sin(k * 7. + motion.z * 40. + vec2(0., 1.6)) * k * .22;
  } else if (move == MOVE_FLAME) {
    float f = sin(t * 9.) * .6 + sin(t * 14. + 1.7) * .4;
    p = pivot + d * vec3(1. - f * .07, 1. + f * motion.x, 1. - f * .07);
    p.x += sin(t * 5. + d.y * 2.) * d.y * .07;
  } else if (move == MOVE_WAVE) {
    float far = length(d.xz);
    vec2 side = far > .001 ? vec2(-d.z, d.x) / far : vec2(0.);
    p.xz += side * sin(t - far * 3.4) * far * motion.x * 1.6;
    p.y -= far * far * .05;
    // From straight above an upright flag is only a line, so there it leans back.
    p -= vec3(normal.x, 0., normal.z) * sign(normal.x + normal.z) * d.y * uAbove;
  } else if (move == MOVE_PULSE) {
    townAge = fract(t);
    p = pivot + d * vec3(.2 + .8 * townAge, 1., .2 + .8 * townAge);
  }
  #ifdef TOWN_LIFE
    float came = clamp((uClock - life.x) / .5, 0., 1.);
    float went = clamp((uClock - life.y) / mix(.42, .9, uTumble), 0., 1.);
    float k = came - 1.;
    float size = (1. + 2.4 * k * k * k + 1.4 * k * k) * step(.001, came);
    d = p - pivot;
    float tip = went * uTumble * (fract(pivot.x * 7.31 + pivot.z * 3.17) - .5) * 3.4;
    d.xy = mat2(cos(tip), sin(tip), -sin(tip), cos(tip)) * d.xy;
    size *= mix(1. - went * went, 1. - smoothstep(.55, 1., went), uTumble);
    p = pivot + d * size;
    p.y += k * k * .9 - max(pivot.y, 0.) * went * went * uTumble;
  #endif
  return p;
}
`,zv=`
attribute vec4 rim;
#ifdef USE_INSTANCING
attribute float wearer;
#endif
varying vec3 vPaint;
varying vec3 vTrue;
varying vec4 vShine;
varying vec4 vRim;
varying vec3 vWorld;
varying float vUp;
flat varying int vSurface;
`,Gv=`
{
  // A flag that leans back catches the light from above.
  if (int(kind.y + .5) == MOVE_WAVE) vNormal = mix(vNormal, normalMatrix * vec3(0., 1., 0.), uAbove);
  float slot = paint.x, shine = paint.y, shade = paint.w / 100.;
  #ifdef USE_INSTANCING
    // Whoever wears a piece brings its colour. If it shines in that colour, the shine comes along.
    if (kind.w > .5) {
      if (shine == slot) shine = wearer;
      slot = wearer;
    }
  #endif
  vPaint = townColor(slot, NOW) * shade;
  vTrue = townColor(slot, BY_DAY) * shade;
  int glows = int(kind.x + .5);
  float on = 0.;
  if (glows == GLOW_ALWAYS) on = 1.;
  // Each window waits for its own moment, so a street lights up one by one.
  else if (glows == GLOW_NIGHT) on = smoothstep(motion.z * .55 + .2, motion.z * .55 + .35, uNight);
  else if (glows == GLOW_BLINK) on = .12 + .88 * smoothstep(.42, .58, abs(fract(uTime * motion.y + motion.z) * 2. - 1.));
  vShine = vec4(townColor(shine, SHINING), on * rim.w * 3.);
  vRim = vec4(rim.xyz, paint.z / 255.);
  vSurface = int(kind.z + .5);
  mat4 place = modelMatrix;
  #ifdef USE_INSTANCING
    place = modelMatrix * instanceMatrix;
  #endif
  vWorld = (place * vec4(transformed, 1.)).xyz;
  vUp = normalize(mat3(place) * objectNormal).y;
}
`,Kc=`
const int STORMS = ${Ds};
uniform sampler2D uLamps;
uniform vec3 uLampArea;
uniform vec4 uHaze;
uniform vec2 uHazeReach;
uniform float uClouds;
varying vec3 vWorld;
/** How many storms there are, then for each: its middle, how far it reaches and how strong it is. */
uniform int uStormCount;
uniform vec4 uStorms[STORMS];
uniform vec3 uStormColors[STORMS];
/** Where the lightning strikes and how bright it is right now. */
uniform vec3 uBolts[STORMS];

/** How deep in a storm this spot is, from 0 to 1. */
float stormAt(vec3 at) {
  float dark = 0.;
  for (int i = 0; i < STORMS; i++) {
    if (i >= uStormCount) break;
    vec4 storm = uStorms[i];
    // The noise that frays its edge moves it by 5 at most.
    if (distance(at.xz, storm.xy) > storm.z * 1.6 + 5.) continue;
    vec2 rough = vec2(townNoise(at.xz * .16 + uTime * 64. / LOOP), townNoise(at.zx * .16 + 9.)) - .5;
    dark = max(dark, storm.w * (1. - smoothstep(storm.z * .85, storm.z * 1.6, distance(at.xz + rough * 7., storm.xy))));
  }
  return dark * (1. - smoothstep(7., 11., at.y));
}
/** What the lightning throws on a thing of this colour. */
vec3 townFlash(vec3 at, vec3 color) {
  vec3 sum = vec3(0.);
  for (int i = 0; i < STORMS; i++) {
    if (i >= uStormCount) break;
    float far = distance(at.xz, uBolts[i].xy);
    sum += uStormColors[i] * uStorms[i].w * (uBolts[i].z * (.95 * exp(-far * .15) + .07 * exp(-far * .07)) + .28 * exp(-far * .3));
  }
  return sum * (color * .8 + .06);
}
/** Rings where drops land, in cells of this many a unit. */
float townSplash(vec2 p, float many) {
  float sum = 0.;
  for (int k = 0; k < 2; k++) {
    vec2 q = p * many + float(k) * 17.3, cell = floor(q);
    vec2 dice = fract(sin(vec2(dot(cell, vec2(127.1, 311.7)), dot(cell, vec2(269.5, 183.3)))) * 43758.5);
    float age = fract(uTime * (600. + floor(dice.x * 400.)) / LOOP + dice.y);
    float far = distance(fract(q), .3 + dice * .4);
    sum += smoothstep(.055, .0, abs(far - age * .3)) * (1. - age) * step(dice.x, .8);
  }
  return sum;
}
/** Bad weather on a face of this paint that looks this far up: grey, wet and lit by the lightning. */
vec3 townStorm(vec3 color, vec3 at, vec3 paint, float up) {
  if (uStormCount == 0) return color;
  float dark = stormAt(at);
  if (dark > .004) {
    vec3 grey = vec3(dot(color, vec3(.3, .55, .15))) * vec3(.7, .9, 1.14);
    vec3 wet = mix(color, grey, .38) * mix(.33, .5, uNight);
    // Rain stands in the hollows and shows the sky.
    float level = smoothstep(.86, .97, up) * (1. - smoothstep(1.2, 2., at.y));
    float pool = level * smoothstep(.52, .72, townNoise(at.xz * .8 + 3.) * .6 + townNoise(at.xz * 2.1) * .4);
    vec3 sky = mix(vec3(.25, .33, .39), vec3(.05, .08, .16), uNight);
    wet = mix(wet, sky * .55 + wet * .55, pool * .3);
    wet += townSplash(at.xz, 1.15) * level * mix(vec3(.2, .25, .28), vec3(.07, .1, .17), uNight) * (.35 + pool * .6);
    color = mix(color, wet, dark);
    color += townFlash(at, vec3(.9)) * pool * .3;
  }
  return color + townFlash(at, paint) * (.35 + .65 * max(up, 0.));
}

vec3 townLamps(vec3 at, vec3 color) {
  vec3 lamp = texture2D(uLamps, (at.xz - uLampArea.xy) * uLampArea.z + .5).rgb;
  return lamp * color * (1. - .8 * smoothstep(1.5, 8., at.y));
}
float townClouds(vec3 at) {
  float cloud = townNoise(at.xz * .055 + uTime * 64. / LOOP);
  return 1. - .2 * uClouds * smoothstep(.52, .8, cloud) * (1. - .7 * uNight);
}
vec3 townHaze(vec3 color, vec3 at) {
  float far = smoothstep(uHazeReach.x, uHazeReach.y, length(at.xz - uLampArea.xy));
  if (uStormCount > 0) far *= 1. - .9 * stormAt(vec3(at.x, 0., at.z));
  return mix(color, uHaze.rgb, far * uHaze.a);
}
`,Vv=`
varying vec3 vPaint;
varying vec3 vTrue;
varying vec4 vShine;
varying vec4 vRim;
varying float vUp;
flat varying int vSurface;
uniform vec4 uEdge;
uniform float uEdgeWidth;
uniform float uFill;

float townLine() {
  vec3 near = min(vRim.xyz / max(fwidth(vRim.xyz) * uEdgeWidth, vec3(1e-4)), 1.);
  return 1. - min(near.x, min(near.y, near.z));
}
`,kv=n=>`
{
  float seat = mix(mix(.7, 1., smoothstep(-.4, 1.5, vWorld.y)), 1., smoothstep(.4, .9, vUp));
  outgoingLight *= seat * townClouds(vWorld) * uFill;
  outgoingLight = townStorm(outgoingLight, vWorld, vTrue, vUp);
  outgoingLight += townLamps(vWorld, vTrue) * (.65 + .35 * vUp);
  float line = townLine();
  outgoingLight = mix(outgoingLight, uEdge.a < 0. ? outgoingLight * (1. - uEdge.a) : uEdge.rgb, line * min(abs(uEdge.a), 1.));
  outgoingLight = mix(outgoingLight, vShine.rgb * max(vShine.a, .001), min(vShine.a * 1.4, 1.));
  ${n}
  outgoingLight = townHaze(outgoingLight, vWorld);
  #ifdef TOWN_CLEAR
    diffuseColor.a = vRim.w;
    if (vSurface == SURFACE_GHOST) {
      outgoingLight = vTrue * 1.15;
      diffuseColor.a = .07 + .75 * line;
    } else if (vSurface == SURFACE_SHADE) {
      float r = length(vRim.xy * 2. - 1.);
      outgoingLight = vec3(0.);
      diffuseColor.a *= pow(max(1. - r, 0.), 1.4);
    }
  #endif
}
`;function Zc(n,e,t,{depth:i=!1,surfaceLight:s=""}={}){return n.defines={...n.defines,...t},n.onBeforeCompile=r=>{Object.assign(r.uniforms,e);let o=(a,l,c)=>{r[a]=r[a].replace(`#include <${l}>`,c)};if(i){o("vertexShader","common",`#include <common>
${zt}${Jc}`),o("vertexShader","begin_vertex",`
        vec3 transformed = townMove(position);
        int move = int(kind.y + .5);
        if (move == MOVE_SMOKE || move == MOVE_FLAME) transformed = pivot;`);return}o("vertexShader","common",`#include <common>
${zt}${Jc}${zv}`),o("vertexShader","begin_vertex",`vec3 transformed = townMove(position);
${Gv}`),o("fragmentShader","common",`#include <common>
${zt}${Kc}${Vv}`),o("fragmentShader","color_fragment","diffuseColor.rgb = vPaint;"),o("fragmentShader","opaque_fragment",`${kv(s)}
#include <opaque_fragment>`)},n}var Hv={vertexShader:`
    ${zt}${Jc}
    attribute vec4 rim;
    varying vec3 vColor;
    varying vec2 vSpot;
    varying float vStrength;
    flat varying int vSurface;
    void main() {
      vSurface = int(kind.z + .5);
      vColor = townColor(paint.x, SHINING);
      vSpot = rim.xy * 2. - 1.;
      float strength = mix(motion.x, 1., uNight);
      vec3 p = townMove(position);
      vec4 view = modelViewMatrix * vec4(p, 1.);
      if (vSurface == SURFACE_HALO) {
        float size = motion.w;
        #ifdef TOWN_LIFE
          size *= smoothstep(life.x, life.x + .5, uClock) * (1. - smoothstep(life.y, life.y + .4, uClock));
        #endif
        view = modelViewMatrix * vec4(pivot, 1.);
        view.xy += vSpot * size;
        view.z += 1.5;
        strength *= paint.z / 255.;
      } else if (vSurface == SURFACE_RAY) {
        vSpot = vec2(0., distance(p, pivot) / motion.y);
        strength *= motion.w;
      } else {
        strength = (1. - townAge) * smoothstep(0., .1, townAge);
      }
      vStrength = strength;
      gl_Position = projectionMatrix * view;
    }`,fragmentShader:`
    ${zt}
    varying vec3 vColor;
    varying vec2 vSpot;
    varying float vStrength;
    flat varying int vSurface;
    void main() {
      float a = vStrength;
      // In the dark light adds up. By day it needs to cover what is behind it to show at all.
      float cover = mix(.9, .15, uNight);
      if (vSurface == SURFACE_HALO) a *= pow(max(1. - length(vSpot), 0.), 1.8);
      else if (vSurface == SURFACE_RAY) a *= pow(max(1. - vSpot.y, 0.), 1.3) * .5;
      else cover = 1.;
      if (a < .004) discard;
      gl_FragColor = vec4(vColor, 1.);
      #include <colorspace_fragment>
      a = min(a, 1.);
      gl_FragColor = vec4(gl_FragColor.rgb * a, a * cover);
    }`},Wv={vertexShader:`
    ${zt}
    attribute vec3 spot;
    attribute vec4 power;
    attribute vec2 life;
    uniform float uClock;
    varying vec3 vSpot;
    varying vec3 vLight;
    void main() {
      vSpot = spot;
      float wobble = sin(uTime * 1720. * SPIN + position.x * 3.) * .6 + sin(uTime * 2670. * SPIN + position.z) * .4;
      float strength = power.y * mix(power.z, 1., uNight) * (1. + wobble * power.w);
      strength *= smoothstep(life.x, life.x + .6, uClock) * (1. - smoothstep(life.y, life.y + .4, uClock));
      vLight = townColor(power.x, SHINING) * strength;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
    }`,fragmentShader:`
    varying vec3 vSpot;
    varying vec3 vLight;
    void main() {
      float pool = pow(max(1. - length(vSpot.xy), 0.), 1.6);
      float width = max(vSpot.y, .06);
      float beam = smoothstep(1., .35, abs(vSpot.x) / width) * smoothstep(1., .55, vSpot.y) * smoothstep(0., .08, vSpot.y);
      gl_FragColor = vec4(vLight * mix(pool, beam, vSpot.z), 1.);
    }`},Ga=class{#e=[];constructor(e,t,i=""){this.surfaceLight=i,this.shared={uColors:{value:e.texture},uNoise:{value:Xv()},uTime:{value:0},uNight:{value:0},uAbove:{value:0},uLamps:{value:t},uLampArea:{value:new D(0,0,.01)},uHaze:{value:new Ze},uHazeReach:{value:new Ne(30,80)},uClouds:{value:1},uEdge:{value:new Ze(1,1,1,-.2)},uEdgeWidth:{value:1.2},uFill:{value:1},uStormCount:{value:0},uStorms:{value:Array.from({length:Ds},()=>new Ze)},uStormColors:{value:Array.from({length:Ds},()=>new D)},uBolts:{value:Array.from({length:Ds},()=>new D)}},this.settled=this.#t({})}borrow(){let e=this.#e.pop();if(e)return e;let t={uClock:{value:0},uTumble:{value:0}};return{...this.#t({TOWN_LIFE:""},t),clock:t.uClock,tumble:t.uTumble}}giveBack(e){this.#e.push(e)}#t(e,t={}){let i={...this.shared,...t},s={blending:Ei,blendEquation:nn,blendSrc:li,transparent:!0,depthWrite:!1,side:Mn},r={...i,uClock:t.uClock??{value:0}};return{solid:Zc(new bi,i,e,{surfaceLight:this.surfaceLight}),clear:Zc(new bi({transparent:!0,depthWrite:!1}),i,{...e,TOWN_CLEAR:""}),depth:Zc(new _s,i,e,{depth:!0}),shine:new yt({...Hv,uniforms:i,defines:e,...s,blendDst:ci}),lamp:new yt({...Wv,uniforms:r,...s,blendDst:li,depthTest:!1})}}dispose(){for(let{solid:e,clear:t,depth:i,shine:s,lamp:r}of[this.settled,...this.#e])for(let o of[e,t,i,s,r])o.dispose();this.shared.uNoise.value.dispose()}};function Xv(){let n=Pt("noise"),e=64,t=new yn(Uint8Array.from({length:e*e},()=>n()*256),e,e,Ci);return t.wrapS=t.wrapT=vn,t.minFilter=t.magFilter=nt,t.needsUpdate=!0,t}var Zd={petals:{color:"flower",wind:[.9,-.42,.35],sway:.9,size:[.27,.17],looks:"leaf",tall:11,many:2,glow:0,strength:.95},fireflies:{color:"light",wind:[.05,0,.04],sway:1.5,size:[.42,.42],looks:"soft",tall:3.4,many:2.6,glow:1,strength:1,blinks:.16},snow:{color:"foam",wind:[.35,-1.05,.2],sway:.7,size:[.17,.17],looks:"soft",tall:14,many:7,glow:0,strength:1.5},rain:{color:"foam",wind:[1.2,-15,.4],sway:0,size:[.035,1.1],looks:"streak",tall:16,many:8,glow:0,strength:.4},dust:{color:"path",wind:[1.5,.05,-.9],sway:.5,size:[.1,.1],looks:"soft",tall:6,many:4,glow:0,strength:1},bubbles:{color:"foam",wind:[.1,.7,.05],sway:.45,size:[.26,.26],looks:"ring",tall:11,many:1.6,glow:0,strength:.7},sparks:{color:"accent",wind:[.08,.55,0],sway:.35,size:[.2,.2],looks:"soft",tall:8,many:2.4,glow:1,strength:1.2,blinks:.3}},jc=["none",...Object.keys(Zd)],qv=110,Jd=1400,$v={leaf:"a = 1. - smoothstep(.75, 1., length(spot * vec2(1., 1.1 + .5 * abs(spot.x))));",soft:"a = pow(max(1. - length(spot), 0.), 1.7) * 1.6;",streak:"a = (1. - abs(spot.x)) * smoothstep(-1., .7, spot.y) * smoothstep(1., .9, spot.y);",ring:"float r = length(spot); a = smoothstep(.62, .82, r) * smoothstep(1., .88, r) + .8 * smoothstep(.24, .08, distance(spot, vec2(-.34, .36)));"},Yv=`
${zt}
attribute vec4 seed;
uniform vec3 uBox;
uniform vec3 uWind;
uniform vec2 uSize;
uniform vec2 uMiddle;
uniform float uSway;
uniform float uBlink;
uniform float uPixel;
uniform float uFirst;
uniform float uCount;
varying vec2 vSpot;
varying vec3 vColor;
varying float vStrength;
void main() {
  // Specks fill a box around the middle of the picture. Whoever leaves it comes back in on the other side.
  vec3 p = seed.xyz * uBox + uWind * uTime;
  p.xz = mod(p.xz - uMiddle + uBox.xz * .5, uBox.xz) + uMiddle - uBox.xz * .5;
  p.y = mod(p.y, uBox.y);
  float up = p.y / uBox.y;
  float t = uTime * SPIN;
  float phase = seed.w * 40.;
  p.x += sin(t * 130. + phase) * uSway + sin(t * 51. + phase * 1.7) * uSway * .6;
  p.z += cos(t * 97. + phase * 2.3) * uSway;

  vSpot = position.xy * 2.;
  // Whoever looks from straight above sees rain end on, as dots.
  vec2 size = vec2(uSize.x, mix(uSize.y, uSize.x, uAbove));
  vec2 corner = position.xy * max(size * (.7 + seed.w * .6), vec2(uPixel * 1.6));
  #ifdef TUMBLES
    float roll = t * 420. * (.6 + seed.w) + phase;
    corner.y *= .35 + .65 * abs(sin(roll));
    corner = mat2(cos(roll * .5), sin(roll * .5), -sin(roll * .5), cos(roll * .5)) * corner;
  #endif
  vec4 view = viewMatrix * vec4(p, 1.);
  view.xy += corner;
  vStrength = smoothstep(0., .08, up) * smoothstep(1., .85, up);
  if (uBlink > 0.) vStrength *= pow(.5 + .5 * sin(uTime * uBlink + phase), 3.);
  vColor = townColor(uFirst + mod(floor(seed.w * 97.), uCount), LOOK);
  gl_Position = projectionMatrix * view;
}`,Zv=n=>`
uniform float uStrength;
varying vec2 vSpot;
varying vec3 vColor;
varying float vStrength;
void main() {
  vec2 spot = vSpot;
  float a;
  ${$v[n.looks]}
  a = min(a * vStrength * uStrength, 1.);
  if (a < .004) discard;
  gl_FragColor = vec4(vColor, 1.);
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * ${(1-n.glow).toFixed(1)});
}`,Va=class{#e=[];constructor({day:e,night:t},i,s){this.middle=new Ne,this.pixel={value:.02};let r=e===t?[{kind:e,share:()=>1}]:[{kind:e,share:o=>1-o},{kind:t,share:o=>o}];for(let{kind:o,share:a}of r){let l=Zd[o];if(!l)continue;let{first:c,count:h}=s.list(l.color),d=new yt({vertexShader:Yv,fragmentShader:Zv(l),defines:{LOOK:l.glow?"SHINING":"NOW",...l.looks==="leaf"?{TUMBLES:""}:{}},transparent:!0,depthWrite:!1,blending:Ei,blendEquation:nn,blendSrc:li,blendDst:ci,uniforms:{...i.shared,uBox:{value:new D},uWind:{value:new D},uMiddle:{value:this.middle},uPixel:this.pixel,uSize:{value:new Ne(...l.size)},uSway:{value:l.sway},uBlink:{value:l.blinks?Un(l.blinks*Math.PI*2,Math.PI*2):0},uFirst:{value:c},uCount:{value:h},uStrength:{value:0}}}),u=new ht(Jv(),d);u.frustumCulled=!1,u.renderOrder=3,this.#e.push({mesh:u,drift:l,share:a})}this.meshes=this.#e.map(({mesh:o})=>o)}setReach(e){let t=(e+16)*2;for(let{mesh:i,drift:s}of this.#e){let{uBox:r,uWind:o}=i.material.uniforms;r.value.set(t,s.tall,t);let[a,l,c]=s.wind;o.value.set(Un(a,t),Un(l,s.tall),Un(c,t)),i.geometry.instanceCount=Math.min(Jd,Math.round(t*t/qv*s.many))}}setNight(e){for(let{mesh:t,drift:i,share:s}of this.#e)t.material.uniforms.uStrength.value=i.strength*s(e),t.visible=s(e)>0}dispose(){for(let{mesh:e}of this.#e)e.geometry.dispose(),e.material.dispose()}};function Jv(){let n=Pt("air"),e=new Ht(1,1),t=new Wi;return t.setIndex(e.index),t.setAttribute("position",e.attributes.position),t.setAttribute("seed",new Nn(Float32Array.from({length:Jd*4},n),4)),t}var Kd=["water","land","grid","space"],Kv=-.85,an=384,ka=34,jv=1.1,Qv=`
varying vec3 vWorld;
`,e_=`
uniform sampler2D uShore;
uniform sampler2D uNet;
uniform vec3 uShallow;
uniform vec3 uWater;
uniform vec3 uDeep;
uniform vec3 uFoam;
uniform vec3 uShallowDay;
uniform vec3 uWaterDay;

/** How far this spot is from the nearest plot, from the one after that and from the nearest long bridge. */
vec3 townShore(vec2 p) {
  return texture2D(uShore, p / ${an}. + .5).rgb;
}
/** The net of light on the bottom. Its two patterns slip past one another. */
float townNet(vec2 p) {
  return min(texture2D(uNet, p * .115 + uTime * vec2(14., 9.) / LOOP).r,
             texture2D(uNet, p.yx * .083 - uTime * vec2(8., 13.) / LOOP + .37).r);
}
/** Look back along a reflection, picking up lamps at four heights above the water. */
vec3 townLampTrail(vec2 p, vec2 back, float base) {
  vec3 sum = vec3(0.);
  for (int i = 0; i < 4; i++) {
    vec2 spot = p - back * (base + float(i) * 1.2);
    vec3 lamp = texture2D(uLamps, (spot - uLampArea.xy) * uLampArea.z + .5).rgb;
    sum += lamp * lamp * (1.5 - float(i) * .33);
  }
  return sum;
}
/** How high rough water stands: swells with smaller waves riding on them, and sharp crests. */
float townRough(vec2 p) {
  vec2 q = p + (townNoise(p * .11 + uTime * 64. / LOOP) - .5) * 5.;
  float t = uTime / LOOP;
  float high = townNoise(q * .34 + t * vec2(448., 192.)) * .5;
  high += townNoise(q.yx * .83 - t * vec2(576., 320.)) * .3;
  high += townNoise((p + q) * .92 + t * vec2(-704., 640.)) * .2;
  return mix(high, 1. - abs(high - .5) * 2.3, .55);
}
/** A line of a grid, always about as wide on the screen. */
float townGrid(vec2 p, float width) {
  vec2 near = abs(fract(p - .5) - .5) / max(fwidth(p), 1e-6);
  return 1. - min(min(near.x, near.y) / width, 1.);
}
`,t_={water:`
    // Water shows what stands behind it: this far back for every unit of height.
    vec2 back = vec2(viewMatrix[0][2], viewMatrix[2][2]) / viewMatrix[1][2];
    // Across the screen, and towards the viewer.
    vec2 seen = vec2(p.x - p.y, p.x + p.y) * .7071;
    // Plots that stand close together have one shore, without a kink where they meet.
    float nook = max(1. - abs(near.r - near.g) / 3.6, 0.);
    float coast = shore - nook * nook * .9;
    float open = min(shore, near.b);

    float slow = townNoise(p * .11 + uTime * vec2(64., 128.) / LOOP);
    #ifdef TOWN_WAVES
    // Swells, cross sea and capillary ripples. The shorter waves travel more slowly,
    // over the back of the longer ones. Each train crosses whole tiles in one loop.
    float t = uTime / LOOP;
    float wind = townNoise(p * .065 + t * vec2(-64., 64.) + 21.);
    vec2 q = seen + (vec2(slow, wind) - .5) * 2.5;
    mat2 across = mat2(.84, -.54, .54, .84);
    vec3 swell = texture2D(uNet, across * q * .026 - t * vec2(4., 26.)).gba - .5;
    vec3 waves = texture2D(uNet, q * vec2(.064, .082) + swell.xy * .026 - t * vec2(-9., 48.)).gba - .5;
    vec3 ripple = texture2D(uNet, seen * across * .17 + waves.xy * .029 - t * vec2(18., 74.)).gba - .5;
    vec3 fine = texture2D(uNet, seen * vec2(.27, .44) + ripple.xy * .03 + t * vec2(14., 103.)).gba - .5;
    // Turn each slope back into the town's coordinates before it catches the light.
    vec2 tilt = (swell.xy * across * .36 + waves.xy * .48 + across * ripple.xy * .36 + fine.xy * .32)
      * mix(.52, 1.3, wind) * mix(.65, 1., smoothstep(.3, 4., open));
    vec2 slope = vec2(tilt.x + tilt.y, tilt.y - tilt.x) * .7071;
    vec3 normalSea = normalize(vec3(slope.x, 1., slope.y));

    // Extrapolate the palette into deeper water. A flat palette stays flat even at the shore.
    float d = max(0., coast + (slow - .5) * 1.6 + swell.z * .75 + waves.z * .4);
    float shelf = exp(-d * .43) * (.4 + .6 * smoothstep(2., 3., near.r + near.g));
    float depth = smoothstep(1., 15., d + (wind - .5) * 4.);
    vec3 deep = max(.55 * uDeep, mix(uWater, uDeep, 1.45 - .65 * uNight));
    color = mix(mix(uWater, deep, depth), uShallow, shelf);
    color *= 1. + swell.z * .29 + waves.z * .17;

    // Waves bend the view of the bottom more as the water gets deeper, until it disappears.
    if (shelf > .01) {
      vec2 bed = p + slope * min(1., .25 + d * .27);
      color = mix(color, uFoam, smoothstep(.09, .53, townNet(bed)) * shelf * .75 * (1. - .74 * uNight));
    }

    // Fresnel reflection of the sky, with a bright patch low on the left horizon.
    vec3 eye = normalize(cameraPosition - vWorld);
    vec3 ray = reflect(-eye, normalSea);
    float fresnel = .021 + .979 * pow(1. - clamp(dot(eye, normalSea), 0., 1.), 5.);
    float horizon = 1. - smoothstep(.05, .8, ray.y);
    vec3 sky = hemisphereLights[0].skyColor * mix(.39, .08, uNight);
    vec3 sun = directionalLights[0].color * mix(.4, .2, uNight);
    float beam = max(0., dot(ray, normalize(vec3(-.82, .31, -.56))));
    vec3 reflected = sky * (.45 + 2.4 * horizon) + sun * (1.4 * pow(beam, 28.) + 13. * pow(beam, 360.));
    color = mix(color, reflected * sqrt(uFoam), min(.5, fresnel));

    float under = 0.;
    if (open < 5.) {
      vec3 low = townShore(p - back * .95 + slope * 2.6);
      under = max(1. - smoothstep(-.3, .45, low.r), .85 * (1. - smoothstep(-.4, .3, low.b))) * smoothstep(-.3, 0., shore);
      color = mix(color, deep, under * .75);

      // A breaker runs up the beach and leaves a thinning, perforated wash behind it.
      float along = townNoise(p * .46 + t * vec2(64., -64.));
      float froth = texture2D(uNet, p * .42 + waves.xy * .043 + t * vec2(21., 13.)).r;
      float foam = coast + waves.z * .36 + ripple.z * .26 + fine.z * .17 - .52;
      float wash = .17 * sin(uTime * 170. * SPIN + slow * 9.) + .35 * along;
      float edge = 1. - smoothstep(.04, .48, abs(foam - wash) + .14 * nook);
      float roll = fract(foam * .51 + slow * .4 + t * 175.);
      float breaker = smoothstep(0., .065, roll) * (1. - smoothstep(.065, .32, roll));
      breaker *= (1. - smoothstep(.85, 3.8, foam)) * smoothstep(.24, .73, along) * smoothstep(.15, .55, foam);
      lit = smoothstep(.28, 1., max(edge, breaker * .8) + (froth - .42) * .48)
        * mix(.89, .5, uNight) * smoothstep(.3, 1.6, near.r + near.g);
    }

    // Break the reflected lamps into streaks across the same facets that mirror the sky.
    if (uNight > .01) {
      vec3 sum = townLampTrail(p + slope, back - slope * 2.2, .9);
      sum *= (.12 + 2.4 * smoothstep(-.04, .18, -tilt.y + ripple.z * .38)) * (1. - .65 * under);
      shine = (1. - exp(-sum * .4)) * uNight * smoothstep(-.2, .2, shore);
    }
    #else
    float chop = townNoise(seen * vec2(1.05, 3.6) + uTime * vec2(-128., 960.) / LOOP) - .5;
    vec2 shiver = vec2(-.7071, .7071) * chop;
    // Two long swells that cross. Only their slopes show.
    float slope = cos(dot(p, vec2(.891, .452)) * 1.05 + slow * 5. - uTime * 192. * SPIN) * .6
      + cos(dot(p, vec2(.177, .983)) * 1.7 - slow * 4. - uTime * 260. * SPIN) * .4;

    // It is shallow along the shore, but not in the narrow channels between plots.
    float d = max(coast + (slow - .5) * 1.2 + slope * .12, 0.);
    float shelf = exp(-d * .48) * (.4 + .6 * smoothstep(2., 3., near.r + near.g));
    color = mix(mix(uWater, uDeep, smoothstep(2.5, 18., d) * (1. - .25 * uNight)), uShallow, shelf);
    color *= 1. + slope * .055 * (1. - shelf) + chop * .08;

    // On the bottom the waves draw a net of light.
    if (shelf > .02) {
      color = mix(color, uFoam, smoothstep(.1, .7, townNet(p)) * shelf * .6 * (1. - .5 * uNight));
    }

    // Where the wind touches the open sea, small waves catch the light and lose it again.
    float wind = smoothstep(.5, .8, townNoise(p * .055 + uTime * vec2(-64., 64.) / LOOP + 21.)) * smoothstep(1.5, 5., open);
    if (wind > 0.) {
      vec2 wave = seen * vec2(.3, .9) + vec2(uTime * 64. / LOOP, 0.);
      wave.x += townNoise(vec2(floor(wave.y), 40.)) * 9.;
      float luck = townNoise(floor(wave)), size = townNoise(floor(wave) + 23.);
      vec2 bow = fract(wave) - vec2(.35 + .3 * size, .25 + .5 * fract(luck * 7. + size));
      bow.x /= .1 + .2 * size;
      float crest = smoothstep(0., .05, (.05 + .06 * size) * (1. - bow.x * bow.x) - abs(bow.y - bow.x * bow.x * .1));
      float turn = sin(uTime * floor(150. + luck * 90.) * SPIN + luck * 60.);
      lit = crest * wind * step(.25, luck) * smoothstep(.1, 1., turn) * mix(.6, .35, uNight);
    }

    float under = 0.;
    if (open < 4.) {
      // The islands and the bridges stand in their own reflection.
      vec3 low = townShore(p - back * .8 + shiver * .5);
      under = max(1. - smoothstep(-.2, .3, low.r), .8 * (1. - smoothstep(-.3, .25, low.b))) * smoothstep(-.3, 0., shore);
      color = mix(color, uDeep, under * .5);

      // Foam: one line that holds on to the shore, and waves that roll in and join it.
      float along = townNoise(p * .45 + uTime * vec2(64., -64.) / LOOP);
      float wash = .06 * sin(uTime * 170. * SPIN + slow * 9.) + .1 * along;
      float thick = (.03 + .15 * along * along) * (1. - .5 * nook);
      lit = max(lit, .9 - .9 * smoothstep(thick, thick + .05, abs(coast - .62 - wash)));
      float full = smoothstep(.3, .7, along) * (1. - smoothstep(1., 4., coast)) + .01;
      float roll = fract(coast * .5 + slow * .3 + uTime * 160. / LOOP) / full;
      lit = max(lit, .65 * (smoothstep(0., .05, roll) - smoothstep(.05, .22, roll)) * min(full * 1.5, 1.) * smoothstep(.5, .8, coast));
    }

    // Lamps leave streaks that the waves break up.
    if (uNight > .01) {
      vec3 sum = townLampTrail(p + shiver * .2, back - shiver * .3, .9 + chop * .9);
      float glitter = texture2D(uNet, seen * vec2(.085, .33) + uTime * vec2(-6., 90.) / LOOP).r * .6 + chop * .3;
      sum *= mix(.2, 1.5, smoothstep(-.03, .35, glitter)) * (1. - .7 * under);
      shine = (1. - exp(-sum * .3)) * uNight * smoothstep(-.2, .2, shore);
    }
    #endif
    plain = mix(uWaterDay, uShallowDay, shelf);
    pool = mix(.1, .7, shelf);

    // Around a storm the sea gets up: steep waves with torn crests, and drops that land everywhere.
    storm = uStormCount > 0 ? stormAt(vec3(p.x, 0., p.y)) : 0.;
    if (storm > .004) {
      // Waves lie longer across the screen than they are deep, like the rest of the sea.
      vec2 q = seen * vec2(.62, 1.7);
      float rough = townRough(q);
      vec3 n = normalize(vec3(rough - townRough(q + vec2(.16, 0.)), .19, rough - townRough(q + vec2(0., .16))));
      float face = smoothstep(-.02, .1, n.z);
      vec3 up = mix(color * .72, mix(color, uFoam, mix(.3, .13, uNight)), face * smoothstep(.35, .8, rough));
      color = mix(color, up, storm);
      float torn = townNoise(q * 1.9 + uTime * 64. / LOOP) * .6 + townNoise(q * 4.3 - uTime * 64. / LOOP) * .4;
      lit += storm * (smoothstep(.72, .9, rough) * smoothstep(.45, .8, torn) * mix(.6, .3, uNight) + townSplash(p, .62) * mix(.16, .07, uNight));
      // Lightning lies on the water as broken streaks below the strike.
      vec2 lying = seen * vec2(.88, 2.97) + n.xz * 1.6;
      gloss = smoothstep(.56, .8, townNoise(lying + uTime * vec2(192., 320.) / LOOP) * .62 + townNoise(lying * 2.3 - uTime * vec2(256., 128.) / LOOP) * .38 + (rough - .5) * .35) * smoothstep(-.1, .3, shore);
    }`,land:`
    float drift = townNoise(p * .09);
    float grain = townNoise(p * 1.7);
    float ripple = sin((p.x * .8 + p.y * .35) * 1.5 + drift * 11.);
    color = mix(uWater, uDeep, smoothstep(2., 40., shore + drift * 14.));
    color = mix(uShallow, color, smoothstep(-.2, 1.6, shore + drift - .5));
    color *= 1. + (smoothstep(.55, 1., ripple) - smoothstep(-.55, -1., ripple)) * .055 * smoothstep(1., 5., shore) + (grain - .5) * .04;
    plain = uWaterDay;`,grid:`
    color = mix(uWater, uDeep, smoothstep(2., 60., shore));
    plain = uWaterDay;
    float fine = townGrid(p / 1.35, 1.1);
    // Now and then a pulse runs along a line.
    vec2 cell = floor(p / 1.35 + .5);
    float along = fract(p.x / 90. - uTime * 60. / LOOP + townNoise(vec2(cell.y * 7.3, 3.)) * 5.);
    float up = fract(p.y / 90. - uTime * 48. / LOOP + townNoise(vec2(cell.x * 5.1, 9.)) * 5.);
    float run = pow(along, 14.) * townGrid(vec2(.5, p.y / 1.35), 1.6) * step(.62, townNoise(vec2(cell.y * 3.1, 20.)));
    run += pow(up, 14.) * townGrid(vec2(p.x / 1.35, .5), 1.6) * step(.62, townNoise(vec2(cell.x * 2.7, 40.)));
    color = mix(color, uShallow, fine * .5);
    lit = run;`,space:`
    float cloud = townNoise(p * .045) * .6 + townNoise(p * .12 + 9.) * .4;
    color = mix(uDeep, uWater, smoothstep(.35, .85, cloud));
    vec2 cell = floor(p * .9);
    vec2 spot = vec2(townNoise(cell * 3.7), townNoise(cell * 5.3 + 11.));
    float star = 1. - smoothstep(.0, .09, distance(fract(p * .9), .2 + spot * .6));
    lit = star * step(.62, townNoise(cell * 1.9 + 5.)) * (.55 + .45 * sin(uTime * 300. * SPIN + spot.x * 40.));
    plain = vec3(0.);
    shaded = 0.;`},Ha=class{#e=new Float32Array(an*an*4).fill(ka);constructor(e,t,i=!1){this.shore=new yn(new Uint16Array(an*an*4).fill(Ms.toHalfFloat(ka)),an,an,Ut,Ct),this.shore.minFilter=this.shore.magFilter=nt,this.shore.needsUpdate=!0,this.net=e==="water"?n_(i):null,this.colors={uShallow:{value:null},uWater:{value:null},uDeep:{value:null},uFoam:{value:null},uShallowDay:{value:null},uWaterDay:{value:null}};let s={...t.shared,...this.colors,uShore:{value:this.shore},uNet:{value:this.net}},r=new bi;i&&e==="water"&&(r.defines={TOWN_WAVES:""}),r.onBeforeCompile=o=>{Object.assign(o.uniforms,s),o.vertexShader=o.vertexShader.replace("#include <common>",`#include <common>
${Qv}`).replace("#include <begin_vertex>",`#include <begin_vertex>
vWorld = (modelMatrix * vec4(transformed, 1.)).xyz;`),o.fragmentShader=o.fragmentShader.replace("#include <common>",`#include <common>
${zt}${Kc}${e_}`).replace("#include <color_fragment>",`
          vec2 p = vWorld.xz;
          vec3 near = townShore(p);
          float shore = near.r;
          vec3 color, plain, shine = vec3(0.);
          float lit = 0., shaded = 1., pool = .9, gloss = 0., storm = 0.;
          ${t_[e]}
          diffuseColor.rgb = color;`).replace("#include <normal_fragment_begin>",`
          #include <normal_fragment_begin>
          #ifdef TOWN_WAVES
            normal = mat3(viewMatrix) * normalSea;
          #endif`).replace("#include <opaque_fragment>",`
          outgoingLight = mix(color, outgoingLight * townClouds(vWorld), shaded);
          outgoingLight = townStorm(outgoingLight, vec3(vWorld.x, 0., vWorld.z), plain * .25, 0.);
          if (gloss > 0.) outgoingLight += pow(townFlash(vWorld, vec3(1.)), vec3(1.35)) * gloss * 2.4;
          outgoingLight += townLamps(vWorld, plain) * pool;
          outgoingLight = mix(outgoingLight, uFoam * (1. - .55 * storm), clamp(lit, 0., 1.));
          outgoingLight = outgoingLight * (1. - .7 * max(shine.r, max(shine.g, shine.b))) + shine;
          outgoingLight = townHaze(outgoingLight, vWorld);
          #include <opaque_fragment>`)},r.customProgramCacheKey=()=>`around:${e}`,this.mesh=new ht(new Ht(700,700),r),this.mesh.rotation.x=-Math.PI/2,this.mesh.position.y=Kv,this.mesh.receiveShadow=!0}paint(e,t){let{uShallow:i,uWater:s,uDeep:r,uFoam:o,uShallowDay:a,uWaterDay:l}=this.colors;i.value=e.at("shallow",t),s.value=e.at("water",t),r.value=e.at("deep",t),o.value=e.at("foam",t),a.value=e.at("shallow",0),l.value=e.at("water",0)}addLand({x:e,z:t},i){this.#t([e],[t],(s,r,o)=>{let a=i(r-e,o-t);this.#e[s+1]=Math.min(this.#e[s+1],Math.max(this.#e[s],a)),this.#e[s]=Math.min(this.#e[s],a)})}addBridge(e,t){let[i,s]=[t.x-e.x,t.z-e.z];this.#t([e.x,t.x],[e.z,t.z],(r,o,a)=>{let l=xt(((o-e.x)*i+(a-e.z)*s)/(i*i+s*s)),c=Math.hypot(o-e.x-i*l,a-e.z-s*l)-jv;this.#e[r+2]=Math.min(this.#e[r+2],c)})}#t(e,t,i){let s=h=>[Math.max(1,Math.floor(Math.min(...h)+an/2)-ka),Math.min(an-2,Math.floor(Math.max(...h)+an/2)+ka)],[[r,o],[a,l]]=[s(e),s(t)],c=this.shore.image.data;for(let h=a;h<=l;h++)for(let d=r;d<=o;d++){let u=(h*an+d)*4;i(u,d+.5-an/2,h+.5-an/2);for(let p=u;p<u+4;p++)c[p]=Ms.toHalfFloat(this.#e[p])}this.shore.needsUpdate=!0}dispose(){this.shore.dispose(),this.net?.dispose(),this.mesh.geometry.dispose(),this.mesh.material.dispose()}};function n_(n){let[e,t]=[256,7],i=Pt("net"),s=Array.from({length:t*t},()=>[.12+i()*.76,.12+i()*.76]),r=n?4:1,o=new Uint8Array(e*e*r);for(let l=0;l<e;l++)for(let c=0;c<e;c++){let[h,d]=[c/e*t,l/e*t],[u,p]=[Math.floor(h),Math.floor(d)],x=1/0;for(let v=p-1;v<=p+1;v++)for(let m=u-1;m<=u+1;m++){let[f,M]=s[(v+t)%t*t+(m+t)%t];x=Math.min(x,(m+f-h)**2+(v+M-d)**2)}o[(l*e+c)*r]=Math.min(1,x*1.15)*255}if(n){let l=Float32Array.from({length:e},(d,u)=>Math.sin(u*2*Math.PI/e)),c=Array.from({length:36},()=>({x:Math.round((i()-.5)*20),y:Math.round(5+i()*10),offset:Math.floor(i()*e)})),h=new Uint8ClampedArray(o.buffer);for(let d=0;d<e;d++)for(let u=0;u<e;u++){let p=0,x=0,v=0;for(let{x:f,y:M,offset:T}of c){let w=f*u+M*d+T,E=l[w+e/4&e-1];p-=E*f,x-=E*M,v+=l[w&e-1]}let m=(d*e+u)*r;h[m+1]=127.5+p,h[m+2]=127.5+x,h[m+3]=127.5+v*10}}let a=new yn(o,e,e,n?Ut:Ci);return a.wrapS=a.wrapT=vn,a.magFilter=nt,a.generateMipmaps=n,a.minFilter=n?ui:nt,a.needsUpdate=!0,a}var Qc=n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4,i_=n=>n<=.0031308?n*12.92:1.055*n**(1/2.4)-.055,Xa=n=>typeof n=="string"&&/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(n);function Fs(n){let e=n.length===4?n.replace(/[^#]/g,"$&$&"):n,t=parseInt(e.slice(1),16);return[Qc((t>>16)/255),Qc((t>>8&255)/255),Qc((t&255)/255)]}function s_(n){return`#${n.map(e=>Math.round(i_(xt(e))*255).toString(16).padStart(2,"0")).join("")}`}function Wa(n){let[e,t,i]=Fs(n),s=Math.cbrt(.4122214708*e+.5363325363*t+.0514459929*i),r=Math.cbrt(.2119034982*e+.6806995451*t+.1073969566*i),o=Math.cbrt(.0883024619*e+.2817188376*t+.6299787005*i);return[.2104542553*s+.793617785*r-.0040720468*o,1.9779984951*s-2.428592205*r+.4505937099*o,.0259040371*s+.7827717662*r-.808675766*o]}function jd([n,e,t]){let i=(n+.3963377774*e+.2158037573*t)**3,s=(n-.1055613458*e-.0638541728*t)**3,r=(n-.0894841775*e-1.291485548*t)**3;return s_([4.0767416621*i-3.3077115913*s+.2309699292*r,-1.2684380046*i+2.6097574011*s-.3413193965*r,-.0041960863*i-.7034186147*s+1.707614701*r])}function ft(n,e,t){let i=Wa(n),s=Wa(e);return jd(i.map((r,o)=>r+(s[o]-r)*t))}function Zi(n,{light:e=0,chroma:t=1,hue:i=0}){let[s,r,o]=Wa(n),a=Math.hypot(r,o)*t,l=Math.atan2(o,r)+i*Math.PI/180;return jd([xt(s+e),Math.cos(l)*a,Math.sin(l)*a])}var qa=n=>Wa(n)[0];var Qd={ground:"#8fbf5f",water:"#4fb8c4",wall:"#f4e7d0",roof:["#d8653f","#4f84a3","#dda03f","#8a7fb0"],accent:n=>n("roof"),meadow:n=>Zi(n("ground"),{light:.045,hue:-8}),soil:n=>ft(n("ground"),"#6b4a35",.72),rock:n=>ft(n("ground"),"#8b8f98",.72),sand:n=>ft(n("wall"),n("ground"),.24),path:n=>ft(n("ground"),n("wall"),.62),leaf:n=>[ft(n("ground"),"#4a9a4c",.78),ft(n("ground"),"#2f7f5a",.86),ft(n("ground"),"#86b843",.74)],trunk:n=>ft(n("soil"),"#5a3f2e",.5),crop:n=>ft(n("ground"),"#efc95a",.62),flower:n=>["#ffffff",Zi(n("accent"),{light:.12}),"#f7d65a"],shallow:n=>ft(n("water"),n("sand"),.42),deep:n=>Zi(n("water"),{light:-.13,hue:12}),foam:"#ffffff",beam:n=>ft(n("wall"),"#5a3b28",.82),wood:n=>ft(n("wall"),"#a8733f",.72),stone:n=>ft(n("rock"),n("wall"),.45),door:n=>Zi(n("accent"),{light:-.12}),glass:n=>ft("#5d7f93",n("water"),.3),metal:"#8b95a3",cloth:n=>[n("wall"),ft(n("wall"),n("accent"),.35),ft(n("wall"),n("water"),.35)],skin:["#f2c6a0","#c68a5f","#8a5a3c","#e3ac82"],crew:["#e4574c","#3d8fd1","#f0b429","#8b62c9","#35a47c","#ee7fae"],hat:"#e8c36a",helmet:"#ffc93c",vest:"#ff7a2f",light:"#ffcf70",flame:"#ff8a2a",ember:"#ffe08a",smoke:"#e9edf0",sun:"#fff3dc",sky:"#cfe6ff",haze:n=>ft(n("water"),n("sky"),.5),planning:"#8fa8ff",working:"#7ed957",reviewing:"#58d5f0",waiting:"#ff9a2e",ready:"#ffd84d",done:"#c9f2d2",failed:"#ff5a5a",clearing:"#a7afb8",panel:n=>ft(Zi(n("deep"),{light:-.36,chroma:.5}),"#10181c",.4),ink:"#f6faf7",muted:n=>ft(n("ink"),n("panel"),.42)},ef=new Set(["light","flame","ember","sun","sky","ink","muted","vest","helmet","planning","working","reviewing","waiting","ready","done","failed","clearing"]),th=n=>ft(Zi(n,{light:-.1-qa(n)*.32,chroma:.78}),"#14264d",.34);function r_(n){let e={};for(let[t,i]of Object.entries(n))e[t]=ef.has(t)?i:Array.isArray(i)?i.map(th):th(i);return{...e,sun:"#c9dcff",sky:"#7ea2ff",smoke:"#6f7f9c",foam:"#8fb3d9",glass:"#1b2740"}}function o_(n){let e={...n},t=i=>{if(!(i in e)){let r=Qd[i];e[i]=typeof r=="function"?r(t):r}let s=e[i];return Array.isArray(s)?s[0]:s};return Object.keys(Qd).forEach(t),e}function tf(n={},e={}){let t=o_(n);return{day:t,night:{...r_(t),...e}}}function nf(n){if(typeof n!="object"||n===null)return"is not an object of colours";for(let[e,t]of Object.entries(n)){let i=Array.isArray(t)?t:[t];if(!i.length||!i.every(Xa))return`needs "${e}" to be '#rrggbb' or a list of those`}return null}var eh=(n,e,t)=>n.map((i,s)=>i+(e[s]-i)*t),$a=class{#e=new Map;#t=[];#n=0;constructor({day:e,night:t}){let i=Object.values({...t,...e}).flat().length+384;this.texture=new yn(new Float32Array(i*3*4),i,3,Ut,Rt),this.texture.minFilter=this.texture.magFilter=et;for(let s of new Set([...Object.keys(e),...Object.keys(t)])){let[r,o]=[e,t].map(a=>[a[s]??e[s]??t[s]].flat());this.#e.set(s,{first:this.#t.length,count:r.length}),r.forEach((a,l)=>this.#i(a,o[l%o.length],ef.has(s)))}}set(e){this.#n=e,this.#t.forEach((t,i)=>this.#s(i))}slot(e,t=()=>0){let[i,s]=e.split("."),{first:r,count:o}=this.list(i);return r+(s===void 0?t(i,o):Number(s))%o}list(e){let t=this.#e.get(e);return t||(Xa(e)||console.warn(`Townlet: this world has no colour called "${e}".`),t={first:this.#o(Xa(e)?e:"#ffffff"),count:1},this.#e.set(e,t)),t}at(e,t){let i=this.#t[this.slot(e)];return eh(i.day,i.night,t)}#i(e,t,i=!1){let s=i||qa(t)>qa(e)?t:e;this.#t.push({day:Fs(e),night:Fs(t),shine:Fs(s)}),this.#s(this.#t.length-1)}#o(e){if(this.#t.length<this.texture.image.width)return this.#i(e,th(e)),this.#t.length-1;let t=Fs(e),i=this.#t.map(({day:s})=>Math.hypot(...s.map((r,o)=>r-t[o])));return i.indexOf(Math.min(...i))}#s(e){let{day:t,night:i,shine:s}=this.#t[e];[eh(t,i,this.#n),t,eh(t,s,this.#n)].forEach((o,a)=>this.texture.image.data.set([...o,1],(a*this.texture.image.width+e)*4)),this.texture.needsUpdate=!0}dispose(){this.texture.dispose()}};var a_={ground:"the plot itself, under everything else",bridge:"joins two plots, drawn along z from this one to the next",wild:"one thing that grows on empty land",landmark:"the middle of town",keepsake:"what a finished place leaves in the middle of town",site:"a place that is still being planned",hall:"the place itself, taller at each level from 1 to 5",works:"the crane and scaffolding of a place that is being built",tower:"watches over a place that is being reviewed",signal:"says that a place needs someone",bunting:"says that a place is ready",flag:"says that a place is done",ruin:"what is left of a place that failed or is being cleared",home:"where one of the crew lives",worker:"one person, facing the front",wagon:"brings the clearing crew, facing the front",roamer:"passes by now and then, facing the front"},sf=["road","air"];function Ji(n){let{id:e,day:t,night:i,shape:s="hex",around:r="water",air:o="none",travel:a="road",light:l,look:c={},parts:h={},rules:d={}}=n,u=m=>{throw new TypeError(`Townlet: the world "${e??"?"}" ${m}.`)},p=(m,f,M)=>{M.includes(f)||u(`has ${m} "${f}". Choose from: ${M.join(", ")}`)};(typeof e!="string"||!e)&&u("needs an id");for(let[m,f]of Object.entries({day:t,night:i})){let M=f&&nf(f);M&&u(`has a palette for the ${m} that ${M}`)}p("the shape",s,Object.keys(Er)),p("the surroundings",r,Kd);let x=typeof o=="string"?{day:o,night:o}:o;p("the air",x.day,jc),p("the air",x.night,jc);let v=typeof a=="string"?{wagon:a,roamer:a}:a;p("a wagon that travels by",v.wagon,sf),p("a roamer that travels by",v.roamer,sf);for(let[m,f]of Object.entries(h))p("a part called",m,Object.keys(a_)),typeof f!="function"&&u(`needs its part "${m}" to be a function`);return Object.freeze({id:e,shape:s,around:r,look:c,parts:h,rules:d,air:x,travel:v,light:{from:[-.46,.74,.6],sun:1,sky:1,...l},...tf(t,i)})}var Xt=Math.PI/2,Sn=1.08;function l_(n,[e,t,i],s,r){n.group({at:[e,t,i],turn:s},()=>{if(n.box("beam",[.46,.56,.05]),n.window([.34,.44],[0,.06,.02],{lit:r}),n.box("beam",[.03,.44,.03],[0,.06,.06]),n.chance(.45)){n.box("wood",[.5,.1,.14],[0,-.08,.09]);for(let o of[-.15,0,.15])n.ball("flower",.075,[o,.05,.1],{detail:0})}})}function Us(n,{at:e=[0,0,0],size:[t,i],floors:s,ridge:r="x",roof:o=1.15,door:a,busy:l,base:c="stone"}){n.group({at:e},()=>{n.box(c,[t+.14,.24,i+.14]);for(let d=0;d<s;d++){let[u,p]=[t+d*.12,i+d*.12],x=.22+d*Sn;n.box("wall",[u,Sn,p],[0,x,0]),n.box("beam",[u+.1,.12,p+.1],[0,x+Sn-.1,0]);for(let[v,m]of[[-1,1],[1,1],[1,-1]])n.box("beam",[.13,Sn,.13],[v*(u/2-.03),x,m*(p/2-.03)]);for(let v of["z","x"]){let m=v==="z"?u:p,f=(v==="z"?p:u)/2,M=Math.max(1,Math.round(m/.95));for(let T=0;T<M;T++){let w=(T-(M-1)/2)*(m/M),E=v==="z"?[w,x,f]:[f,x,-w],b=v==="z"?0:Xt;a===v&&d===0&&T===Math.floor(M/2)?n.group({at:E,turn:b},()=>{n.box("beam",[.62,.9,.06]),n.box("door",[.46,.8,.1]),n.box("stone",[.76,.12,.34],[0,-.22,.2]),n.ball("light",.07,[.42,.78,.12],{detail:0,lit:l})}):l_(n,[E[0],E[1]+.3,E[2]],b,l)}}}let h=(s-1)*.12;c_(n,[0,.2+s*Sn,0],r==="x"?[t+h,i+h]:[i+h,t+h],o,r)})}function c_(n,e,[t,i],s,r){n.group({at:e,turn:r==="x"?0:Xt},()=>{n.gable("wall",[t,s,i]);let o=i/2+.24,a=Math.atan2(s,i/2),l=o/Math.cos(a),c=3;for(let h of[1,-1])for(let d=0;d<c;d++){let u=(d+.5)/c*l;n.box("roof",[t+.42,.11,l/c+.07],[0,s-Math.sin(a)*u+.03,h*Math.cos(a)*u],{tilt:h*(a-.06),shade:1.05-d*.045})}n.box("roof",[t+.5,.13,.2],[0,s+.04,0],{shade:.86})})}function nh(n,[e,t,i],s,r){n.box("stone",[.34,s,.34],[e,t,i],{shade:.92}),n.box("stone",[.42,.1,.42],[e,t+s,i],{shade:.8}),r&&n.smoke("smoke",[e,t+s+.1,i],{size:.3,height:2.6,count:5,speed:.12})}function rf(n,[e,t,i],s,r,o,a=1.7){n.group({at:[e,t,i]},()=>{n.post("stone",[s*1.1,.3,s],[0,0,0],{sides:10,shade:.9}),n.post("wall",[s,r-.3],[0,.3,0],{sides:10}),n.post("beam",[s*1.06,.12],[0,r-.95,0],{sides:10}),n.post("beam",[s*1.18,.14],[0,r-.06,0],{sides:10});for(let l of[.1,.78,1.46]){let[c,h]=[Math.sin(l)*s*.96,Math.cos(l)*s*.96];n.window([.26,.44],[c,r-.68,h],{turn:l,lit:o}),r>2.4&&n.window([.22,.38],[c,r-1.75,h],{turn:l,lit:o})}n.cone("roof",[s*1.42,a],[0,r+.06,0],{sides:10}),n.ball("ember",.09,[0,r+a+.08,0],{detail:0})})}var h_=[(n,e,t)=>{e>=5&&rf(n,[-1.35,0,-1.05],.72,4.7,t,2),Us(n,{at:[0,0,-.2],size:[2.5,2.1],floors:e>=4?3:e>=2?2:1,door:e>=3?"x":"z",busy:t}),nh(n,[.75,(e>=4?3:e>=2?2:1)*Sn+.6,-.75],1,t),e>=3&&Us(n,{at:[-.45,0,1.25],size:[1.5,1.5],floors:e>=4?2:1,ridge:"z",roof:.95,door:"z",busy:t})},(n,e,t)=>{let i=e>=3?2:1;if(Us(n,{at:[.1,0,-.1],size:[3,1.9],floors:i,roof:1.35,door:e>=2?void 0:"z",busy:t}),nh(n,[1,i*Sn+.7,-.6],1.05,t),e>=2&&Us(n,{at:[.35,0,1.15],size:[1.3,.9],floors:i,ridge:"z",roof:.8,door:"z",busy:t}),e>=4){let s=e>=5?4:3;Us(n,{at:[-1.5,0,.45],size:[1.15,1.15],floors:s,roof:.01,busy:t}),n.hip("roof",[1.95,e>=5?2.3:1.1,1.95],[-1.5,.3+s*Sn,.45]),e>=5&&(n.post("beam",[.4,.06],[-1.5,.5+3.35*Sn,1.32],{sides:12,tilt:Xt}),n.post("wall",[.34,.08],[-1.5,.5+3.35*Sn,1.32],{sides:12,tilt:Xt,lit:t}),n.ball("ember",.1,[-1.5,2.7+4*Sn,.45],{detail:0}))}},(n,e,t)=>{let i=[1.7,1.7,2.8,2.8,3.9][e-1];n.post("stone",[1.32,i,1.2],[-.35,0,-.45],{sides:12}),n.post("beam",[1.34,.14],[-.35,i,-.45],{sides:12}),n.post("wall",[1.34,.85],[-.35,i+.14,-.45],{sides:12}),n.cone("roof",[1.75,1.75],[-.35,i+.95,-.45],{sides:12}),n.ball("ember",.1,[-.35,i+2.76,-.45],{detail:0});for(let s of[-.2,.42,1.05,1.68]){let[r,o]=[Math.sin(s),Math.cos(s)];n.window([.3,.42],[r*1.29-.35,i+.36,o*1.29-.45],{turn:s,lit:t}),e>=3&&n.window([.2,.42],[r*1.22-.35,i-1,o*1.22-.45],{turn:s,lit:t})}e<2&&n.box("door",[.52,.9,.12],[-.05,.05,.8],{turn:.24}),e>=2&&Us(n,{at:[.35,0,.95],size:[2,1.35],floors:e>=4?2:1,roof:.9,door:"z",busy:t}),e>=2&&nh(n,[1.05,(e>=4?2:1)*Sn+.5,.6],.8,t),e>=5&&rf(n,[1.35,0,-.55],.6,3.3,t,1.5)}],u_=[1.4,2.4,2.5,3.5,3.6];function Ya(n,e){n.group({at:[0,0,0],scale:e,sway:.022},()=>{n.post("trunk",[.15,.95,.09],[0,0,0],{sides:5}),n.ball("leaf",[.72,.66,.72],[0,1.4,0]),n.ball("leaf",.46,[.42,1.12,.26],{detail:0,shade:.93}),n.ball("leaf",.42,[-.4,1.2,.3],{detail:0,shade:1.08}),n.ball("leaf",.36,[-.1,1.9,.05],{detail:0,shade:1.12})})}function af(n,e){n.group({at:[0,0,0],scale:e,sway:.018},()=>{n.post("trunk",[.12,.6,.1],[0,0,0],{sides:5}),[[.74,1.05,.4],[.58,.95,.95],[.4,.9,1.5]].forEach(([t,i,s],r)=>{n.cone("leaf.1",[t,i],[0,s,0],{sides:7,turn:r,shade:.92+r*.09})})})}function of(n,e,t){for(let i=0;i<t;i++){let[s,r]=[n.random(0,6.28),Math.sqrt(n.random())*e],o=[Math.cos(s)*r,0,Math.sin(s)*r];n.cone("leaf.2",[.05,n.random(.18,.32)],o,{sides:3}),n.chance(.5)&&n.ball(`flower.${i%3}`,.06,[o[0],.28,o[2]],{detail:0})}}var d_=[n=>Ya(n,n.random(.8,1.15)),n=>Ya(n,n.random(.75,1)),n=>af(n,n.random(.85,1.25)),n=>{n.ball("leaf.2",[.42,.34,.4],[0,.22,0],{detail:0}),n.ball("leaf",[.3,.26,.3],[.34,.16,.14],{detail:0}),of(n,.7,5)},n=>{n.ball("rock",[.42,.34,.36],[0,.12,0],{detail:0,turn:n.random(0,3)}),n.ball("rock",[.24,.2,.22],[.4,.06,.2],{detail:0,turn:1,shade:1.1}),of(n,.75,4)}],f_=[n=>{n.post("sand",[1.75,.05],[0,0,0],{sides:11}),n.post("water",[1.5,.05],[0,.02,0],{sides:11,turn:.3});for(let e=0;e<5;e++){let t=e*1.4;n.post("leaf.2",[.19,.03],[Math.cos(t)*.9,.07,Math.sin(t)*.8],{sides:7}),e%2&&n.ball("flower.1",.08,[Math.cos(t)*.9,.14,Math.sin(t)*.8],{detail:0})}n.group({at:[-1.2,0,.8],sway:.05},()=>{for(let e=0;e<7;e++){let t=[n.random(-.4,.4),0,n.random(-.4,.4)],i=n.random(.7,1.15);n.post("leaf",[.025,i],t,{sides:3}),n.post("trunk",[.05,.22],[t[0],i-.12,t[2]],{sides:4})}}),n.group({at:[1.3,0,-.9]},()=>Ya(n,.95))},n=>{n.ball("meadow",[1.9,.5,1.7],[0,-.05,0]);for(let[e,t,i,s]of[[-.6,-.5,.33,1.25],[.6,-.3,.32,1],[0,.65,.3,.85],[1.3,.5,.05,.9]])n.group({at:[e,i,t]},()=>af(n,s))},n=>{n.box("soil",[3.2,.06,2.6],[0,0,0],{shade:1.12});for(let e=0;e<6;e++)n.group({at:[0,.05,e*.42-1.05],sway:.05},()=>{n.box("crop",[2.9,.42,.2],[0,0,0],{shade:.95+e%2*.09}),n.box("crop",[2.8,.14,.12],[0,.42,0],{shade:1.12})});n.bar("wood",[.4,0,0],[.4,1.35,0],.07),n.bar("wood",[0,1.05,0],[.8,1.05,0],.06),n.post("cloth",[.24,.45,.14],[.4,.68,0],{sides:5}),n.ball("crop",.15,[.4,1.36,0],{detail:0}),n.cone("hat",[.24,.24],[.4,1.45,0])},n=>{for(let[e,t]of[[[-1.6,1.3],[1.6,1.3]],[[1.6,1.3],[1.6,-1.3]],[[-1.6,1.3],[-1.6,-1.3]]]){for(let i of[.28,.5])n.bar("wood",[e[0],i,e[1]],[t[0],i,t[1]],.05);for(let i=0;i<=3;i++)n.box("wood",[.09,.66,.09],[e[0]+(t[0]-e[0])*i/3,0,e[1]+(t[1]-e[1])*i/3])}for(let e=0;e<3;e++){let[t,i,s]=[n.random(-.9,.9),n.random(-.7,.7),n.random(.12,.2)];n.moving({at:[t,0,i],turn:n.random(0,6)},r=>{r.ball("wall",[.26,.21,.34],[0,.34,0],{detail:1}),r.ball("beam",[.11,.12,.13],[0,.42,.36],{detail:0});for(let[o,a]of[[-.12,.15],[.12,.15],[-.12,-.15],[.12,-.15]])r.box("beam",[.06,.2,.06],[o,0,a])},(r,o)=>{let a=Math.sin(o*s);r.position.z=a*.45,r.position.y=Math.abs(Math.sin(o*6))*.03*Math.abs(Math.cos(o*s)),r.rotation.y=Math.sin(o*s*.7)*.7})}n.group({at:[-1.2,0,-1.2]},()=>Ya(n,1.1))}],Os=Ji({id:"cove",around:"water",air:{day:"petals",night:"fireflies"},day:{ground:"#93c765",meadow:"#a6d574",soil:"#8a6a4f",rock:"#9b9fa3",sand:"#f0dcae",path:"#d9cda2",leaf:["#5da84d","#3f8f5a","#86bf4e","#e59a4a"],trunk:"#7a5a42",crop:"#efc85c",flower:["#ffffff","#ff8fa8","#ffd94f"],water:"#45b7c9",shallow:"#93e3d3",deep:"#2b8fb5",foam:"#ffffff",wall:"#fbf1dc",beam:"#7c5238",wood:"#b98652",stone:"#b7b3aa",door:"#3f7f8f",glass:"#5f8ea0",roof:["#e2694a","#4d87ad","#e5a63f","#7f77b8","#5f9d7a"],cloth:["#fff3da","#ffd9c2","#d9ecf0"],haze:"#9fdbe6",panel:"#12313d"},night:{ground:"#2f6157",meadow:"#376c5e",soil:"#3b3a4c",rock:"#4c5a78",sand:"#5f6f86",path:"#52657a",leaf:["#275648","#1f4c4c","#33644c","#6a5a52"],trunk:"#363348",crop:"#6d7458",flower:["#a9bbdf","#8d6f9c","#a39a78"],water:"#16486a",shallow:"#256f86",deep:"#0e2c4d",foam:"#7fa9d6",wall:"#8b93b4",beam:"#3a3450",wood:"#5a4f62",stone:"#5d6786",door:"#2c4f6b",roof:["#8d4650","#345a86","#8a6a4c","#54508c","#3b6a6c"],cloth:["#8f97b5","#8b7f97","#7a93ad"],haze:"#0d2440",panel:"#0b1a2b"},parts:{ground(n,{wild:e}){n.tile("sand",.5,-1.2,{grow:.36,round:.3}),n.tile("soil",.95,-1.1,{grow:.02}),n.tile("soil",.24,-.52,{grow:.07,shade:.88}),n.tile("ground",.3,-.3,{grow:.12,round:.14});for(let t=0;t<7;t++){let[i,s]=[n.random(0,6.28),n.random(1,4)],r=n.random(.5,1.25);n.post("meadow",[r,.02],[Math.cos(i)*s,0,Math.sin(i)*s],{sides:7,turn:i})}for(let t=0;t<16;t++){let[i,s]=[n.random(0,6.28),n.random(2.6,4.5)];n.cone("leaf.2",[.05,n.random(.16,.34)],[Math.cos(i)*s,0,Math.sin(i)*s],{sides:3,turn:i})}if(!e){n.post("path",[2.75,.04],[-.7,0,-.7],{sides:10}),n.post("path",[2.1,.045],[1.15,0,1.15],{sides:9,shade:1.02});for(let t=0;t<12;t++){let[i,s]=[n.random(0,6.28),n.random(.4,1.8)];n.post("stone",[n.random(.12,.24),.07],[1.2+Math.cos(i)*s,0,1.2+Math.sin(i)*s],{sides:6,shade:1.08})}}},bridge(n,{length:e}){let t=Math.round((e+1.4)/.24);for(let i=0;i<t;i++){let s=(i+.5)/t,r=Math.sin(s*Math.PI)*.34;n.box("wood",[1.05,.09,.2],[0,r+.02,s*(e+1.4)-.7],{shade:.92+i%3*.06})}for(let i of[-.52,.52]){let s=[i,.55,-.7];for(let r=0;r<=4;r++){let o=r/4,[a,l]=[Math.sin(o*Math.PI)*.34,o*(e+1.4)-.7];n.box("beam",[.1,.62,.1],[i,a,l]);let c=[i,a+.55,l];r&&n.bar("wood",s,c,.06),s=c}}},wild(n,{room:e}){n.pick(e>1.6?f_:d_)(n)},landmark(n){n.post("path",[2.5,.05],[0,0,0],{sides:14}),n.post("stone",[1.65,.28,1.5],[0,0,0],{sides:12}),n.post("stone",[1.3,.24,1.2],[0,.28,0],{sides:12,shade:1.08}),n.post("wall",[1.05,3.3,.68],[0,.5,0],{sides:8}),n.post("beam",[.94,.12],[0,1.65,0],{sides:8}),n.post("beam",[.98,.14,.94],[0,3.72,0],{sides:8}),n.post("roof.0",[.86,1.15,.12],[0,3.86,0],{sides:8}),n.ball("ember",.12,[0,5.05,0],{detail:0}),n.box("door",[.56,.95,.14],[.68,.5,.68],{turn:Math.PI/4});for(let[e,t]of[[0,2.1],[Xt,2.1],[0,1.1],[Xt,1.1],[Math.PI/4,2.9]]){let i=.96-t*.115;n.window([.32,.46],[Math.sin(e)*i,t+.4,Math.cos(e)*i],{turn:e})}n.moving({at:[.62,3.45,.62],turn:Math.PI/4},e=>{e.post("beam",[.16,.34],[0,0,0],{tilt:Xt,sides:8});for(let t=0;t<4;t++)e.group({lean:t*Xt,at:[0,0,.3]},()=>{e.box("beam",[.09,2.5,.08],[0,0,0]);for(let i=0;i<6;i++)e.box("wood",[.62,.05,.05],[.24,.52+i*.38,0]);e.box("cloth.0",[.5,1.95,.03],[.3,.5,-.03])})},(e,t)=>{e.rotation.z=t*.35}),n.light("light",5.5,[1.6,1.4,1.6],{strength:1.1,day:0});for(let[e,t]of[[2.05,.4],[.4,2.05]])n.bar("beam",[e,0,t],[e,1.25,t],.08),n.ball("light",.14,[e,1.34,t],{detail:0,lit:!0}),n.light("light",2.4,[e,1.3,t],{strength:.9,halo:.7,day:0})},keepsake(n){n.box("stone",[.92,.1,.8]),n.box("wall",[.74,.52,.6],[0,.1,0]),n.box("beam",[.78,.07,.64],[0,.56,0]),n.gable("roof",[.98,.48,.86],[0,.62,0]),n.box("door",[.18,.34,.05],[-.14,.1,.3]),n.window([.16,.18],[.16,.26,.29]),n.window([.16,.18],[.36,.26,0],{turn:Xt}),n.light("light",1.3,[.4,.3,.4],{strength:.6,day:0})},site(n){let[e,t]=[1.45,1.25],i=[[-e,0,t],[e,0,t],[e,0,-t],[-e,0,-t]];i.forEach(([s,,r],o)=>{n.box("wood",[.1,.72,.1],[s,0,r]),n.box("planning",[.13,.12,.13],[s,.66,r],{glow:.5});let[a,,l]=i[(o+1)%4];n.bar("ember",[s,.5,r],[a,.5,l],.035)}),n.box("soil",[2.5,.06,2.1],[0,.02,0]),n.group({at:[1.9,0,1.9],turn:.5},()=>{n.box("wood",[1.1,.08,.72],[0,.6,0],{tilt:.12});for(let[s,r]of[[-.45,.26],[.45,.26],[-.45,-.26],[.45,-.26]])n.box("beam",[.08,.6,.08],[s,0,r]);n.box("planning",[.82,.02,.5],[0,.69,0],{tilt:.12,glow:.35}),n.box("cloth.0",[.5,.025,.05],[0,.71,.05],{tilt:.12})});for(let s=0;s<5;s++)n.box("wood",[1.3,.11,.2],[-1.9+s%2*.08,Math.floor(s/2)*.12,1.7+s%2*.24],{shade:.94+s*.03})},hall(n,{level:e,busy:t}){n.shade([5.4,5],[.2,.05,.2],.42),n.pick(h_)(n,e,t),t&&(n.light("light",4.6,[.6,1,2.6],{strength:.85,day:0}),n.light("light",4.2,[2.7,1,0],{strength:.75,day:0}))},works(n,{level:e}){let t=u_[e-1]+.5;for(let i of[-1.45,-.15,1.15])for(let s of[2.15,2.6])n.bar("wood",[i,0,s],[i,t,s],.07,{shade:.95});for(let i=.95;i<t;i+=1.05)n.box("wood",[2.9,.06,.58],[-.15,i,2.38],{shade:1.08}),n.bar("wood",[-1.45,i+.45,2.6],[1.15,i+.45,2.6],.045),n.bar("beam",[-1.45,i-.9,2.62],[-.15,i,2.62],.045);n.group({at:[2.3,0,-1.75]},()=>{let i=t+2.1;n.box("stone",[.95,.24,.95]);for(let[s,r]of[[-.2,.2],[.2,.2],[.2,-.2]])n.bar("helmet",[s,.2,r],[s,i,r],.075);for(let s=.25;s<i-.3;s+=.46)n.bar("helmet",[-.2,s,.2],[.2,s+.46,.2],.045,{shade:.92}),n.bar("helmet",[.2,s,.2],[.2,s+.46,-.2],.045,{shade:.92});n.moving({at:[0,i,0]},s=>{s.box("helmet",[.56,.5,.6],[0,0,0],{shade:.94}),s.box("glass",[.42,.26,.05],[0,.16,.3]);for(let r of[.55,.86])s.bar("helmet",[0,r,-1.3],[0,r-(r>.6?.2:0),3.7],.075);for(let r=-1.2;r<3.5;r+=.6)s.bar("helmet",[0,.56,r],[0,.84-(r+1.3)*.03,r+.3],.045,{shade:.9});s.box("stone",[.5,.6,.5],[0,.1,-1.25],{shade:.75}),s.bar("helmet",[0,.5,0],[0,1.5,0],.08),s.bar("metal",[0,1.45,0],[0,.7,3.2],.025),s.bar("metal",[0,1.45,0],[0,.8,-1.2],.025),s.moving({at:[0,.5,2.7]},r=>{r.bar("metal",[0,0,0],[0,-1,0],.03)},(r,o)=>{r.scale.y=1.45+Math.sin(o*.32)*.75}),s.moving({at:[0,.5,2.7]},r=>{r.box("metal",[.14,.14,.14],[0,-.1,0]);for(let o of[-.16,0,.16])r.box("wood",[1.15,.1,.13],[0,-.32,o])},(r,o)=>{r.position.y=-1.45-Math.sin(o*.32)*.75,r.rotation.y=Math.sin(o*.5)*.25})},(s,r)=>{s.rotation.y=-.75+Math.sin(r*.21)*.8})});for(let i=0;i<6;i++)n.box("wood",[.22,.1,1.15],[2.2+i%3*.25,Math.floor(i/3)*.11,1.75],{shade:.92+i%3*.06})},tower(n){n.shade([2.6,2.6],[0,.05,0],.4),n.post("rock",[.98,.36,.85],[0,0,0],{sides:9}),["wall","reviewing","wall","reviewing"].forEach((e,t)=>{let i=s=>.7-s*.075;n.post(e,[i(t),.86,i(t+1)],[0,.36+t*.86,0],{sides:10,shade:t%2?.86:1})}),n.post("beam",[.66,.12],[0,3.8,0],{sides:10});for(let e=0;e<8;e++){let t=e/8*Math.PI*2;n.bar("beam",[Math.cos(t)*.58,3.9,Math.sin(t)*.58],[Math.cos(t)*.58,4.16,Math.sin(t)*.58],.04)}n.ring("beam",[.58,.07],[0,4.18,0],{sides:10}),n.post("reviewing",[.26,.5],[0,3.95,0],{sides:8,glow:1}),n.cone("roof.1",[.5,.55],[0,4.5,0],{sides:10}),n.ball("ember",.07,[0,5.1,0],{detail:0}),n.box("door",[.36,.66,.1],[.45,.36,.45],{turn:Math.PI/4}),n.light("reviewing",2.6,[0,3.9,0],{strength:.7,halo:1.5,day:.3}),n.moving({at:[0,4.2,0]},e=>{e.ray("reviewing",[11,3.4],[0,0,0],{tilt:.42,strength:1.5,day:.55})},(e,t)=>{e.rotation.y=t*.42})},signal(n){n.pulse("waiting",3.4,[0,.12,0]),n.post("rock",[.78,.4,.62],[0,0,0],{sides:8}),n.post("stone",[.58,.34,.66],[0,.4,0],{sides:8});for(let e=0;e<6;e++){let t=e/6*Math.PI*2;n.bar("metal",[Math.cos(t)*.5,.65,Math.sin(t)*.5],[Math.cos(t)*.68,1.2,Math.sin(t)*.68],.06,{shade:.6}),n.bar("trunk",[Math.cos(t)*.42,.74,Math.sin(t)*.42],[Math.cos(t+2.5)*.2,1.3,Math.sin(t+2.5)*.2],.13)}n.ring("metal",[.68,.1],[0,1.2,0],{sides:12,shade:.6}),n.fire([0,.85,0],1.55),n.light("light",9,[0,1.5,0],{strength:1.1,day:.25,flicker:.12}),n.smoke("waiting",[0,2,0],{size:.56,height:6.8,count:11,speed:.08,glow:.4})},bunting(n){let e=[[-2.1,0,2.6],[.4,0,3.1],[2.9,0,2.5],[3,0,.1]];e.forEach(([t,,i],s)=>{n.bar("wood",[t,0,i],[t,2.05,i],.09),n.ball("ready",.15,[t,2.16,i],{detail:0,glow:.8}),n.light("ready",2.3,[t,2,i],{strength:.75,halo:.75,day:.05});let r=e[s+1];if(!r)return;let o=[t,1.95,i];for(let a=1;a<=6;a++){let l=a/6,c=[t+(r[0]-t)*l,1.95-Math.sin(l*Math.PI)*.36,i+(r[2]-i)*l];n.bar("ember",o,c,.03);let h=Math.atan2(-(r[2]-i),r[0]-t);a<6&&n.group({at:c,turn:h,sway:.1},()=>n.cone(`crew.${(s*5+a)%6}`,[.15,.36],[0,0,0],{sides:4,tilt:Math.PI,glow:.25})),o=c}}),n.group({at:[.4,0,3.1]},()=>n.light("ready",4.4,[0,1,0],{strength:.6,day:.05}))},flag(n){n.post("stone",[.5,.24,.42],[2.1,0,2.1],{sides:8}),n.bar("wood",[2.1,.2,2.1],[2.1,4.4,2.1],.11),n.ball("ember",.15,[2.1,4.5,2.1],{detail:0,glow:.5}),n.flag("done",[1.7,1.05],[2.1,3.25,2.1],{turn:Math.PI/4}),n.light("done",3,[2.1,2,2.1],{strength:.4,day:0});for(let e=0;e<9;e++)n.ball(`flower.${e%3}`,.1,[2.1+Math.cos(e*.7)*.62,.1,2.1+Math.sin(e*.7)*.62],{detail:0})},ruin(n,{level:e}){let t=.5+e*.24;n.shade([4.6,4.2],[.1,.05,.1],.5),n.box("stone",[2.9,.16,2.4],[0,0,0],{shade:.86});for(let[i,s,r,o,a]of[[-1.2,-1.05,.5,.16,1.5],[-.65,-1.05,.62,.16,1.05],[.1,-1.05,.8,.16,.55],[1.1,-1.05,.55,.16,.9],[-1.38,-.5,.16,.8,1.15],[-1.38,.35,.16,.7,.6],[-1.38,1.05,.16,.34,.85],[1.38,-.75,.16,.5,.7]])n.box("wall",[r,a*t,o],[i,.14,s],{shade:.82});n.box("beam",[.15,1.7*t,.15],[-1.38,.1,-1.05]),n.bar("beam",[-1.2,.1,.9],[.3,1.1*t,-.7],.14),n.bar("beam",[.9,.1,.8],[.1,.85*t,-.9],.13);for(let i=0;i<15;i++){let[s,r]=[n.random(-1.3,1.6),n.random(-.8,1.6)],o=n.random(.14,.36);n.box(i%3?"stone":"roof",[o,o*.6,o*.8],[s,n.random(.04,.2),r],{turn:n.random(0,3),tilt:n.random(-.4,.4),shade:.86})}n.smoke("smoke",[-.2,.4,-.2],{size:.3,height:2.6,count:4,speed:.08});for(let[i,s,r]of[[2.2,1.5,.6],[.6,2.45,-.1]])n.group({at:[i,0,s],turn:r},()=>{for(let o of[-.45,.45])n.box("wood",[.08,.72,.08],[o,0,0]);for(let o=0;o<5;o++)n.box(o%2?"wall":"failed",[.24,.2,.06],[o*.24-.48,.44,.05])})},home(n,{index:e,awake:t}){n.shade([1.7,1.7],[0,.05,0],.32),e%3===1?(n.post("cloth",[.52,.5,.5],[0,0,0],{sides:9}),n.post("crew",[.55,.1],[0,.44,0],{sides:9}),n.cone("crew",[.66,.6],[0,.52,0],{sides:9}),n.box("beam",[.27,.4,.06],[0,0,.48],{lit:t?"light":!1}),n.ball("ember",.06,[0,1.13,0],{detail:0})):(n.gable("crew",[1.15,.86,1.05],[0,.02,0],{turn:Xt}),n.gable("beam",[.03,.62,.7],[0,.02,.575],{turn:Xt,lit:t?"light":!1}),n.bar("wood",[0,.86,-.6],[0,.86,.68],.05),n.box("sand",[.5,.05,.3],[0,0,.74],{shade:.9})),n.bar("beam",[.62,0,.42],[.62,.62,.42],.05),n.ball("light",.085,[.62,.66,.42],{detail:0,lit:t}),t&&n.light("light",1.7,[.4,.5,.7],{strength:.9,halo:.42,day:0})},worker(n,{role:e,index:t}){let i=e==="clearer"?"vest":e==="reviewer"?"wall":"crew";for(let s of[-.08,.08])n.box("beam",[.1,.16,.12],[s,0,0]);n.post(i,[.21,.44,.13],[0,.13,0],{sides:7}),e==="clearer"&&n.post("ember",[.19,.06],[0,.29,0],{sides:7}),n.ball("skin",.155,[0,.68,0],{detail:1});for(let s of[-1,1])n.bar(i,[s*.15,.5,0],[s*.21,.3,.1],.08,{shade:.9});e==="clearer"||e==="crew"&&t===0?(n.dome("helmet",[.18,.16],[0,.71,0],{sides:8}),n.post("helmet",[.21,.03],[0,.71,.03],{sides:8})):e==="reviewer"?(n.dome("reviewing",[.18,.15],[0,.72,0],{sides:8}),n.bar("metal",[.22,.32,.12],[.24,.52,.2],.035),n.ring("metal",[.1,.05],[.25,.61,.24],{tilt:Xt,sides:9})):t===1?(n.post("hat",[.28,.035],[0,.76,0],{sides:9}),n.dome("hat",[.15,.15],[0,.78,0],{sides:8})):n.dome("trunk",[.165,.15],[0,.71,-.02],{sides:7}),e==="clearer"?n.bar("wood",[.24,.05,.12],[.24,.95,.05],.045).box("metal",[.3,.08,.06],[.24,.9,.05]):e==="crew"&&t===0?n.bar("wood",[.2,.6,-.5],[.2,.62,.5],.09):e==="crew"&&t===2&&n.box("wood",[.26,.22,.2],[0,.3,.22])},wagon(n,{cargo:e}){if(n.slab("vest",[[-.62,-1.5],[-.62,1.05],[0,1.75],[.62,1.05],[.62,-1.5]],.42,[0,-.86,0]),n.slab("wall",[[-.68,-1.56],[-.68,1.08],[0,1.84],[.68,1.08],[.68,-1.56]],.1,[0,-.46,0]),n.box("wood",[1.1,.05,2.5],[0,-.38,-.2]),n.box("wall",[.78,.62,.7],[0,-.35,-1.05]),n.box("glass",[.62,.24,.74],[0,-.08,-1.05],{lit:!0}),n.box("vest",[.92,.09,.86],[0,.27,-1.05]),n.ball("waiting",.1,[0,.42,-1.05],{detail:0,glow:1,blink:.8}),n.light("waiting",2.2,[0,.2,0],{strength:.6,halo:.6,day:.2}),e==="rubble")for(let t=0;t<11;t++){let i=n.random(.2,.4);n.box(["stone","wall","beam","roof"][t%4],[i,i*.6,i],[n.random(-.36,.36),-.34+(t>6?.18:0),n.random(-.4,.75)],{turn:t,tilt:.3})}else if(e==="keepsake")n.group({at:[0,-.33,.25],scale:.95},()=>n.part("keepsake"));else{for(let[t,i]of[[-.28,.1],[.22,.35]])n.cone("vest",[.14,.32],[t,-.33,i],{sides:7});n.box("metal",[.36,.2,.3],[.2,-.33,-.3])}},roamer(n,{index:e}){n.slab("wood",[[-.4,-1.15],[-.56,.2],[0,1.45],[.56,.2],[.4,-1.15]],.36,[0,-.86,0]),n.slab("wall",[[-.46,-1.2],[-.62,.22],[0,1.55],[.62,.22],[.46,-1.2]],.09,[0,-.53,0]),n.box("wood",[.8,.05,.2],[0,-.42,-.65],{shade:1.1}),n.bar("beam",[0,-.5,.2],[0,2.55,.2],.09);let t=(i,s,r,o)=>{n.group({at:[0,-.05,.2],turn:o},()=>{n.slab(i,[[.05,0],[s,.12],[.05,r]],.05,[0,0,0],{tilt:-Xt}),n.bar("beam",[0,0,0],[s,.1,0],.05)})};t("cloth.0",1.35,2.5,Xt+.62),t(`roof.${e%5}`,1.05,1.95,.42-Xt),n.ball("light",.1,[0,2.6,.2],{detail:0,lit:!0}),n.light("light",2,[0,.4,0],{strength:.7,halo:.5,day:0})}}});var ln=[-.8,0,-.8],p_=Ja(-45,3.5),Za=Ja(131,3.45),ih=6,sh=n=>Ja(-14+n*22,3.55),m_={tower:p_,signal:Za};function Ja(n,e){let[t,i]=Bt([0,0],n,e);return[t,0,i]}var Rr=class{#e=new Set;constructor(e,t){this.world=e,this.parts={...Os.parts,...e.parts},this.shape=Er[e.shape],this.setting={slot:t.slot.bind(t),outline:this.shape.outline,part:(i,s,r)=>{this.parts[s]?.(i,r)}}}draw(e,t,{seed:i="",place:s={},choose:r=(a,l)=>wt(`${i}/${a}`)%l,ghost:o}={}){for(let a of[this.parts,Os.parts]){let l=new Ar(this.setting,`${i}:${e}`,r),c=()=>a[e](l,t);try{return l.group(s,()=>o?l.ghost(o,c):c()),l.drawing}catch(h){this.#e.has(e)||console.warn(`Townlet: the world "${this.world.id}" could not draw its "${e}".`,h),this.#e.add(e)}}return Tr()}sketch(e){let t=new Ar(this.setting,"sketch");return e(t),t.drawing}plot(e,{place:t,bare:i=!1,bridge:s,keepsakes:r=[],done:o=0}){let a=i||t!==void 0,l=[this.draw("ground",{wild:!a},{seed:`${e.q},${e.r}`})];return s&&l.push(this.#i(e,s)),e.index===0?l.push(...this.#n(r,o)):l.push(...t?this.#t(t):[],...this.#o(e,a)),{pieces:l.flatMap(c=>c.pieces),lamps:l.flatMap(c=>c.lamps),movers:l.flatMap(c=>c.movers)}}#t({id:e,name:t,state:i,rule:s,level:r,crew:o}){let a=`place ${e}`,l={name:t,state:i,level:Math.max(1,r),busy:o.some(h=>h.awake)},c=s.shows.map(h=>{let d={at:[...m_[h]??ln]};return h==="plan"?this.draw("hall",{...l,level:3,busy:!1},{seed:a,place:d,ghost:"planning"}):this.draw(h,l,{seed:a,place:d})});return o.slice(0,ih).forEach((h,d)=>{let u=Math.PI/4+(wt(h.id)%100/100-.5)*.9;c.push(this.draw("home",{index:d,awake:h.awake},{seed:`${a} home ${h.id}`,place:{at:sh(d),turn:u},choose:(p,x)=>(p==="crew"?d:wt(`${a}/${p}`))%x}))}),c}#n(e,t){let i=[this.draw("landmark",{done:t},{seed:"landmark"})];return e.forEach(({id:s},r)=>{let o=45+(r%2?-1:1)*Math.ceil(r/2)*27;i.push(this.draw("keepsake",{index:r},{seed:`place ${s}`,place:{at:Ja(o,3.65),turn:Math.PI/4+wt(s)%7*.09-.27,scale:1.4}}))}),i}#i(e,t){let[i,s]=[t.x-e.x,t.z-e.z],r=Math.hypot(i,s),[o,a]=[i/r,s/r],l=-Ns(this.shape.outline)(0,0);return this.draw("bridge",{length:r-l*2},{seed:`bridge ${e.index}`,place:{at:[o*l,0,a*l],turn:Math.atan2(o,a)}})}#o(e,t){let i=`wild ${e.q},${e.r}`,s=Pt(i),r=Ns(this.shape.outline),o=[];s()<.7&&o.push({x:s()*1.6-.8,z:s()*1.6-.8,room:2.4});for(let a=0;a<60&&o.length<9;a++){let[l,c]=[s()*Math.PI*2,1+Math.sqrt(s())*4],h={x:Math.cos(l)*c,z:Math.sin(l)*c,room:.7+s()*.4};o.every(u=>Math.hypot(u.x-h.x,u.z-h.z)>u.room+h.room*.8)&&r(h.x,h.z)<-.55&&o.push(h)}return o.filter(({x:a,z:l,room:c})=>!t||c<1.5&&a+l<1.6&&Math.hypot(a-ln[0],l-ln[2])>3).map(({x:a,z:l,room:c})=>this.draw("wild",{room:c},{seed:`${i}/${a.toFixed(2)}`,place:{at:[a,0,l],turn:a*9}}))}};var g_=n=>(Math.random()-.5)*2*n,Ka=class{#e=[];constructor(e,t,i){this.figures=e,this.color=(s,r=0)=>i.slot(s,()=>r),e.learn("puff",t.sketch(s=>s.ball("crew",.5,[0,0,0],{detail:1})),!1),e.learn("chip",t.sketch(s=>s.box("crew",[.2,.03,.13])),!1),e.learn("spark",t.sketch(s=>s.ball("crew",.11,[0,0,0],{detail:0,glow:1})),!1)}dust(e,t,i=16,s=2.6){for(let r=0;r<i;r++){let o=r/i*Math.PI*2+g_(.2),a=.9+Math.random()*1.2;this.#t("puff",r%3?"path":"smoke",0,[e+Math.cos(o)*s,.2,t+Math.sin(o)*s],{speed:[Math.cos(o)*a,.5+Math.random()*.5,Math.sin(o)*a],life:1.1+Math.random()*.8,size:.5+Math.random()*.55,fall:0})}}celebrate(e,t,i){let s=Math.floor(Math.random()*6),r=i?44:60;for(let o=0;o<r;o++){let[a,l]=[Math.random()*Math.PI*2,i?Math.acos(1-2*Math.random()):Math.random()*.5],c=i?3.4+Math.random()*.8:4+Math.random()*4;this.#t(i?"spark":"chip","crew",i?s+o%2:o,[e,i?7.5:3.4,t],{speed:[Math.sin(l)*Math.cos(a)*c,Math.cos(l)*c,Math.sin(l)*Math.sin(a)*c],life:i?1.2+Math.random()*.5:2.4+Math.random()*1.2,size:1,fall:i?1.6:4.2})}}tick(e){this.#e=this.#e.filter(t=>{let{figure:i,speed:s}=t;t.age+=e;let r=t.age/t.life;if(r>=1||i.y<0)return this.figures.remove(i),!1;let o=Math.exp(-e*1.5);s[1]-=t.fall*e;for(let a=0;a<3;a++)s[a]*=o;return i.x+=s[0]*e,i.y+=s[1]*e,i.z+=s[2]*e,i.turn+=e*3,i.tilt+=e*4,i.size=t.size*Math.min(1,r*6)*(1-r*r),!0})}#t(e,t,i,[s,r,o],a){if(this.#e.length>=260)return;let l=this.figures.add(e,{color:this.color(t,i),x:s,y:r,z:o,turn:Math.random()*6,size:0});this.#e.push({figure:l,age:0,...a})}};function xe(n,e={},...t){let i=document.createElement(n);for(let[s,r]of Object.entries(e))r!==void 0&&r!==!1&&i.setAttribute(s,r===!0?"":String(r));return i.append(...t.filter(s=>s!==void 0)),i}function It(n,e){n.textContent!==e&&(n.textContent=e)}function ja(n){let e=Math.floor(n/6e4);if(e<1)return"just now";if(e<60)return`${e} min`;let t=Math.floor(e/60);return t<24?`${t} h ${e%60} min`:`${Math.floor(t/24)} d`}function Qa(n,e){if(typeof n=="string")return n;if(e==="compact")return new Intl.NumberFormat(void 0,{notation:"compact",maximumSignificantDigits:3}).format(n).toLowerCase();if(e==="percent")return new Intl.NumberFormat(void 0,{style:"percent",maximumFractionDigits:1}).format(n);if(e==="duration"){let[t,i,s]=[Math.floor(n/3600),Math.floor(n%3600/60),Math.floor(n%60)];return t?`${t}h ${String(i).padStart(2,"0")}m`:i?`${i}m ${String(s).padStart(2,"0")}s`:`${s}s`}if(/^[a-z]{3}$/i.test(e))try{return new Intl.NumberFormat(void 0,{style:"currency",currency:e}).format(n)}catch{}return new Intl.NumberFormat(void 0,{maximumFractionDigits:1}).format(n)}var lf=46,cf=44,rh="http://www.w3.org/2000/svg",el=class{#e=new Map;#t;constructor(e,t,i){this.ledger=e,this.figures=xe("div",{class:"figures"}),this.#t=new lh(e,t),this.element=xe("div",{class:"board"},this.figures,xe("div",{class:"strip"},this.#t.element,...i))}update(){let e=this.ledger.stats.size?[...this.ledger.stats.values()]:this.#n(),t=new Set(e.map(i=>`${Array.isArray(i.value)?"bars":"figure"} ${i.id}`));for(let[i,s]of this.#e)t.has(i)||(s.element.remove(),this.#e.delete(i));for(let i of e){let s=`${Array.isArray(i.value)?"bars":"figure"} ${i.id}`,r=this.#e.get(s);r||(r=Array.isArray(i.value)?new ah:new oh,this.#e.set(s,r),this.figures.append(r.element)),r.show(i)}}tick(e){this.#t.tick(e)}setStill(e){this.#t.setStill(e)}setRunning(e){this.#t.setRunning(e)}#n(){let e=[...this.ledger.places.values()],t=(i,s,r)=>({id:i,label:s,value:r,format:"number",history:[]});return[t("places","Places",e.length),t("crew","At work",e.reduce((i,{crew:s})=>i+s.filter(r=>r.awake).length,0)),t("waiting","Waiting",e.filter(({rule:i})=>i.crew==="wait").length),t("done","Done",this.ledger.done)]}},oh=class{#e="";constructor(){this.label=xe("h3"),this.digits=xe("strong",{role:"img"}),this.change=xe("em"),this.line=document.createElementNS(rh,"svg"),this.line.setAttribute("viewBox","0 0 100 40"),this.line.setAttribute("preserveAspectRatio","none"),this.line.setAttribute("aria-hidden","true"),this.area=this.line.appendChild(document.createElementNS(rh,"path")),this.area.setAttribute("class","area"),this.path=this.line.appendChild(document.createElementNS(rh,"path")),this.head=xe("u"),this.chart=xe("div",{class:"chart"},this.line,this.head),this.element=xe("div",{class:"figure"},xe("div",{},this.label,xe("p",{},this.digits,this.change)),this.chart)}show({label:e,value:t,format:i,history:s}){It(this.label,e),this.#t(Qa(t,i));let r=s[s.length-1],o=s.length>1?r-s[0]:0,a=s[0]?o/Math.abs(s[0]):0,l=Math.abs(a)<5e-4;It(this.change,!o||l?"":`${o>0?"\u25B2":"\u25BC"} ${Qa(Math.abs(o),i==="number"||i==="compact"?"compact":i)}`),this.change.className=o>0?"up":"down",this.element.classList.toggle("charted",s.length>2),s.length>2&&this.#n(s)}#t(e){if(e===this.#e)return;this.digits.setAttribute("aria-label",e);let t=[...this.digits.children].reverse(),i=[...e].reverse().map((s,r)=>{let o=s>="0"&&s<="9",a=t[r],c=a&&a.classList.contains("digit")===o?a:xe("span",{class:o?"digit":"sign"},o?xe("span",{},"0123456789"):"");return o?c.style.setProperty("--n",s):It(c,s),c});this.digits.replaceChildren(...i.reverse()),this.#e=e}#n(e){let[t,i]=[Math.min(...e),Math.max(...e)],s=o=>37-(o-t)/(i-t||1)*33,r=e.map((o,a)=>`${(a/(e.length-1)*100).toFixed(2)},${s(o).toFixed(2)}`);this.path.setAttribute("d",`M${r.join("L")}`),this.area.setAttribute("d",`M0,40L${r.join("L")}L100,40Z`),this.head.style.top=`${s(e[e.length-1])/40*100}%`}},ah=class{#e=new Map;constructor(){this.label=xe("h3"),this.list=xe("ol"),this.element=xe("div",{class:"bars"},this.label,this.list)}show({label:e,value:t}){It(this.label,e);let i=[...t].sort((r,o)=>o[1]-r[1]).slice(0,4),s=t.reduce((r,[,o])=>r+o,0)||1;for(let[r,o]of this.#e)i.some(([a])=>a===r)||(o.remove(),this.#e.delete(r));i.forEach(([r,o],a)=>{let l=this.#e.get(r);l||(l=xe("li",{},xe("span",{},r),xe("i"),xe("b")),this.#e.set(r,l)),l.style.setProperty("--share",String(o/(i[0][1]||1))),It(l.children[2],Qa(Math.round(o/s*100)/100,"percent")),this.list.children[a]!==l&&this.list.insertBefore(l,this.list.children[a]??null)})}},lh=class{#e=new Set;#t=new Set;#n=0;#i=0;#o=0;#s=!1;constructor(e,t){this.ledger=e,this.css=t,this.element=xe("div",{class:"ticker","aria-hidden":!0})}tick(e){if(this.#n-=e,this.#n>0)return;if(this.#n=.5,this.#s){let r=this.#r();if(!r)return;this.element.replaceChildren(this.#c(r)),this.#n=6;return}let t=this.element.clientWidth;t!==this.#o&&this.#a(),this.#o=t;let i=this.#e.size?1:Math.max(1,this.ledger.places.size),s=this.#e.size?t:cf/2;for(let r=0;r<i&&s<=t;r++){let o=this.#r();if(!o)return;s+=this.#l(this.#c(o),s)+cf}this.#n=Math.max(0,s-t)/lf}#c({place:e="",text:t,color:i}){let s=xe("div",{},xe("b",{},e),xe("span",{},t));return s.style.setProperty("--tone",this.css(i)),s}#l(e,t){this.element.append(e);let i=e.offsetWidth,s=e.animate([{transform:`translateX(${t}px)`},{transform:`translateX(${-i}px)`}],{duration:(t+i)/lf*1e3,fill:"both"}),r={element:e,run:s};return this.#e.add(r),s.onfinish=()=>{e.remove(),this.#e.delete(r)},i}setStill(e){e!==this.#s&&(this.#s=e,this.#a(),this.#n=0)}#a(){for(let{run:e}of this.#e)e.cancel();this.#e.clear(),this.element.replaceChildren()}setRunning(e){for(let{run:t}of this.#e)e?t.play():t.pause()}#r(){let{news:e,places:t,clock:i}=this.ledger,s=e.find(l=>!this.#t.has(l));if(s)return this.#t.add(s),this.#t.size>80&&(this.#t=new Set(e)),s;let r=[...t.values()].sort((l,c)=>c.rule.urgency-l.rule.urgency);if(!r.length)return null;let o=r[this.#i++%r.length],a=o.rule.crew==="wait"?` \xB7 ${ja(i()-o.since)}`:"";return{place:o.name,text:`${o.rule.label.toLowerCase()}${o.note?` \xB7 ${o.note}`:a}`,color:o.rule.color}}};var tl=class{#e=new Map;#t=null;#n=0;constructor(e,{css:t,onPick:i,onClose:s}){this.ledger=e,this.css=t,this.onPick=i,this.summary=xe("p"),this.empty=xe("p",{class:"empty"},"Nothing is going on right now."),this.list=xe("ul"),this.finished=xe("p",{class:"finished"});let r=xe("button",{type:"button",class:"close","aria-label":"Close details"},"\xD7");r.addEventListener("click",s),this.element=xe("section",{class:"details",id:"townlet-details","aria-label":"Details",hidden:!0},xe("header",{},xe("h2",{},"Details"),this.summary,r),this.empty,this.list,this.finished),this.element.addEventListener("keydown",o=>{o.key==="Escape"&&(o.stopPropagation(),s());let a={ArrowDown:1,ArrowUp:-1}[o.key];if(!a)return;let l=[...this.list.querySelectorAll("button")],c=l.indexOf(this.element.getRootNode().activeElement);c<0||(o.preventDefault(),l[Math.min(l.length-1,Math.max(0,c+a))].focus())})}get open(){return!this.element.hidden}toggle(e,t=null){if(this.element.hidden=!e,this.update(),this.#i(e?t:null),!e)return;let i=t===null?void 0:this.#e.get(t);(i?.button??this.list.querySelector("button")??this.element.querySelector("button"))?.focus({preventScroll:!0}),i?.element.scrollIntoView({block:"nearest"})}tick(e){this.#n+=e,this.open&&this.#n>1&&this.update()}update(){if(this.#n=0,!this.open)return;let e=[...this.ledger.places.values()].sort((i,s)=>s.rule.urgency-i.rule.urgency||i.since-s.since),t=e.reduce((i,s)=>i+s.crew.filter(r=>r.awake).length,0);It(this.summary,`${x_(e.length,"place")}, ${t} at work, ${this.ledger.done} done`),this.empty.hidden=e.length>0,this.finished.hidden=!this.ledger.keepsakes.length,It(this.finished,`Finished lately: ${this.ledger.keepsakes.map(({name:i})=>i).join(", ")}`);for(let[i,s]of this.#e)this.ledger.places.has(i)||(s.element.remove(),this.#e.delete(i),this.#t===i&&this.#i(null));e.forEach((i,s)=>{let r=this.#e.get(i.id);if(r||(r=new ch(()=>this.#i(this.#t===i.id?null:i.id)),this.#e.set(i.id,r)),r.show(i,this.css,this.ledger.clock()),this.list.children[s]!==r.element){let o=r.element.contains(this.element.getRootNode().activeElement);this.list.insertBefore(r.element,this.list.children[s]??null),o&&r.button.focus({preventScroll:!0})}})}#i(e){e!==this.#t&&(this.#t!==null&&this.#e.get(this.#t)?.unfold(!1),this.#t=e,e!==null&&this.#e.get(e)?.unfold(!0),this.onPick(e))}},x_=(n,e)=>`${n} ${e}${n===1?"":"s"}`,ch=class{constructor(e){this.name=xe("b"),this.state=xe("span"),this.bar=xe("i",{class:"bar"}),this.button=xe("button",{type:"button","aria-expanded":"false"},this.name,this.state,this.bar),this.button.addEventListener("click",e),this.note=xe("p"),this.link=xe("a",{target:"_blank",rel:"noopener"},"Open"),this.crew=xe("ul",{"aria-label":"Crew"}),this.facts=xe("dl"),this.more=xe("div",{hidden:!0},this.note,this.crew,this.facts,this.link),this.element=xe("li",{},this.button,this.more)}unfold(e){this.more.hidden=!e,this.button.setAttribute("aria-expanded",String(e))}show(e,t,i){let{name:s,rule:r,note:o,crew:a,facts:l,link:c,progress:h,since:d}=e;It(this.name,s),It(this.state,`${r.label} \xB7 ${ja(i-d)}`),this.element.style.setProperty("--tone",t(r.color)),this.element.style.setProperty("--progress",String(h??0)),this.bar.hidden=h===void 0||r.keeps,It(this.note,o),this.note.hidden=!o,this.link.hidden=!c,c&&this.link.getAttribute("href")!==c&&(this.link.href=c),hf(this.crew,a,(u,p)=>{let x=xe("u");x.style.background=t("crew",p);let v=[u.role,u.note??(u.awake?"":"resting")].filter(Boolean).join(" \xB7 ");return xe("li",{class:u.awake?"":"asleep"},x,xe("span",{},u.name),xe("small",{},v))}),hf(this.facts,l,([u,p])=>xe("div",{},xe("dt",{},u),xe("dd",{},p)))}};function hf(n,e,t){let i=JSON.stringify(e);n.dataset.content!==i&&(n.dataset.content=i,n.replaceChildren(...e.map(t)),n.hidden=!e.length)}var uf=1,df=9,Bs=class{#e=0;constructor(e,t){this.manner=t,this.legs=e.slice(1).map((r,o)=>({from:e[o],to:r,length:Math.hypot(r[0]-e[o][0],r[1]-e[o][1])})),this.length=this.legs.reduce((r,o)=>r+o.length,0);let[i,s]=t.seconds??[0,1/0];this.seconds=Math.min(s,Math.max(i,this.length/t.speed,.01))}get done(){return this.#e>=this.seconds}tick(e,t){this.#e=Math.min(this.seconds,this.#e+e);let{eased:i,comes:s,goes:r,height:o=0}=this.manner,a=this.#e/this.seconds,l=(i?Li(a):a)*this.length,[[c,h],[d,u]]=[this.#t(l-uf),this.#t(l+uf)];t.position.set((c+d)/2,o*Math.sin(a*Math.PI),(h+u)/2),Math.hypot(d-c,u-h)>.1&&(t.rotation.y=Math.atan2(d-c,u-h));let p=Math.min(1,s?l/df:1,r?(this.length-l)/df:1);t.scale.setScalar(Math.max(.001,p))}#t(e){let t=Math.min(this.length,Math.max(0,e));for(let{from:i,to:s,length:r}of this.legs){if(t<=r){let o=t/(r||1);return[i[0]+(s[0]-i[0])*o,i[1]+(s[1]-i[1])*o]}t-=r}return this.legs[this.legs.length-1].to}};var zs=Object.freeze({enters:-1e3,leaves:1e6});function nl(n,e,t=14){let i=n.reduce((v,m)=>v+m.shape.position.length/3,0),s=new Float32Array(i*3),r=new Int8Array(i*4),o=n.some(({color:v,shine:m})=>v>255||m>255)?Uint16Array:Uint8Array,a=new o(i*4),l=new Uint8Array(i*4),c=new Uint8Array(i*4),h=new Float32Array(i*3),d=new Float32Array(i*4),u=e&&new Float32Array(i*2),p=0;for(let v of n){let{shape:m,matrix:f}=v,M=m.position.length/3,T=v_(f),w=f[0]*T[0]+f[1]*T[1]+f[2]*T[2]<0,E=v.surface===on.halo||v.surface===on.shade,b=e?.get(v)??zs;for(let g=0;g<M;g++){let S=(w?g-g%3+[0,2,1][g%3]:g)*3,I=p+g,C=m.position[S],F=m.position[S+1],k=m.position[S+2];s[I*3]=f[0]*C+f[4]*F+f[8]*k+f[12],s[I*3+1]=f[1]*C+f[5]*F+f[9]*k+f[13],s[I*3+2]=f[2]*C+f[6]*F+f[10]*k+f[14];let N=m.normal[S],z=m.normal[S+1],H=m.normal[S+2],K=T[0]*N+T[3]*z+T[6]*H,G=T[1]*N+T[4]*z+T[7]*H,j=T[2]*N+T[5]*z+T[8]*H,W=(w?-127:127)/(Math.hypot(K,G,j)||1);r[I*4]=K*W,r[I*4+1]=G*W,r[I*4+2]=j*W;for(let Z=0;Z<3;Z++)c[I*4+Z]=E?m.position[S+Z]*255:m.rim[S+Z],h[I*3+Z]=v.pivot[Z];c[I*4+3]=Math.min(255,v.glow*85),a[I*4]=v.color,a[I*4+1]=v.shine,a[I*4+2]=v.alpha*255,a[I*4+3]=Math.min(255,v.shade*100),l[I*4]=v.glows,l[I*4+1]=v.move,l[I*4+2]=v.surface,l[I*4+3]=v.worn?1:0;for(let Z=0;Z<4;Z++)d[I*4+Z]=v.motion[Z];u&&(u[I*2]=b.enters,u[I*2+1]=b.leaves)}p+=M}let x=new _n;return x.setAttribute("position",new ct(s,3)),x.setAttribute("normal",new ct(r,4,!0)),x.setAttribute("paint",new ct(a,4)),x.setAttribute("kind",new ct(l,4)),x.setAttribute("rim",new ct(c,4,!0)),x.setAttribute("pivot",new ct(h,3)),x.setAttribute("motion",new ct(d,4)),u&&x.setAttribute("life",new ct(u,2)),x.boundingSphere=new Ln(new D(0,2,0),t),x}function ff(n,e){let t=n.length*6,i=new Float32Array(t*3),s=new Float32Array(t*3),r=new Float32Array(t*4),o=new Float32Array(t*2);n.forEach((l,c)=>{let h=l.matrix,d=e?.get(l)??zs;[[0,0],[1,1],[1,0],[0,0],[0,1],[1,1]].forEach(([u,p],x)=>{let v=c*6+x,m=l.ray?u-.5:u*2-1,f=l.ray?p:p*2-1;i.set([h[0]*m+h[8]*f+h[12],h[1]*m+h[9]*f+h[13],h[2]*m+h[10]*f+h[14]],v*3),s.set([u*2-1,l.ray?p:p*2-1,l.ray?1:0],v*3),r.set([l.color,l.strength,l.day,l.flicker],v*4),o.set([d.enters,d.leaves],v*2)})});let a=new _n;return a.setAttribute("position",new ct(i,3)),a.setAttribute("spot",new ct(s,3)),a.setAttribute("power",new ct(r,4)),a.setAttribute("life",new ct(o,2)),a.boundingSphere=new Ln(new D,30),a}var v_=n=>[n[5]*n[10]-n[6]*n[9],n[6]*n[8]-n[4]*n[10],n[4]*n[9]-n[5]*n[8],n[2]*n[9]-n[1]*n[10],n[0]*n[10]-n[2]*n[8],n[1]*n[8]-n[0]*n[9],n[1]*n[6]-n[2]*n[5],n[2]*n[4]-n[0]*n[6],n[0]*n[5]-n[1]*n[4]];var __="varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }",hh=(n,e)=>new yt({vertexShader:__,fragmentShader:`varying vec2 vUv;
${n}`,uniforms:e,blending:ai,depthTest:!1,depthWrite:!1}),uh=(n={})=>new Et(1,1,{type:Ct,depthBuffer:!1,...n}),Cr=class{#e=new Hi;#t=new Xn(-1,1,1,-1,0,1);#n=new ht(new Ht(2,2));static works(e){return e.extensions.has("EXT_color_buffer_float")||e.extensions.has("EXT_color_buffer_half_float")}constructor(){this.picture=uh({depthBuffer:!0,samples:4}),this.picture.depthTexture=new Dn(1,1,Rt),this.picture.depthTexture.minFilter=this.picture.depthTexture.magFilter=et,this.contact=uh({minFilter:nt}),this.glows=[0,1,2,3].map(()=>uh()),this.contactPass=hh(`
      uniform highp sampler2D uDepth; uniform vec3 uView; uniform float uRange;
      // From the middle of a pixel. In between two of them flat ground would shade itself in stripes.
      vec3 spot(vec2 uv) {
        ivec2 size = textureSize(uDepth, 0);
        ivec2 at = clamp(ivec2(uv * vec2(size)), ivec2(0), size - 1);
        return vec3(((vec2(at) + .5) / vec2(size) * 2. - 1.) * uView.xy, -texelFetch(uDepth, at, 0).r * uRange);
      }
      void main() {
        vec3 p = spot(vUv);
        vec3 n = normalize(cross(dFdx(p), dFdy(p)));
        float turn = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584)))) * 6.2832;
        float shut = 0.;
        for (int i = 0; i < 14; i++) {
          float k = (float(i) + .5) / 14.;
          float at = turn + float(i) * 2.4;
          vec2 there = vUv + vec2(cos(at), sin(at)) * k * 1.7 / uView.xy * .5;
          if (there != clamp(there, 0., 1.)) continue;
          vec3 way = spot(there) - p;
          float far = length(way);
          shut += max(dot(n, way) / max(far, .001) - .12, 0.) * smoothstep(3.2, .5, far);
        }
        gl_FragColor = vec4(vec3(clamp(1. - shut / 14. * 2.1, 0., 1.)), 1.);
      }`,{uDepth:{value:this.picture.depthTexture},uView:{value:new D},uRange:{value:419}}),this.softPass=hh(`
      uniform sampler2D uFrom; uniform vec2 uStep; uniform float uFloor;
      void main() {
        vec3 sum = vec3(0.);
        for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
          vec3 c = min(texture2D(uFrom, vUv + vec2(i, j) * uStep * 1.5).rgb, vec3(4.));
          float most = max(c.r, max(c.g, c.b));
          vec2 far = 1. - abs(vec2(i, j)) / 3.;
          sum += c * smoothstep(uFloor, uFloor + .5, most) * far.x * far.y;
        }
        gl_FragColor = vec4(sum / 9., 1.);
      }`,{uFrom:{value:null},uStep:{value:new Ne},uFloor:{value:.9}}),this.lastPass=hh(`
      uniform sampler2D uPicture, uContact, uG0, uG1, uG2, uG3; uniform vec2 uStep; uniform float uGlow;
      // Four looks between the pixels of a small picture, so that a large one shows no squares.
      vec3 soft(sampler2D from) {
        vec2 step_ = .75 / vec2(textureSize(from, 0));
        return (texture2D(from, vUv + step_).rgb + texture2D(from, vUv - step_).rgb
          + texture2D(from, vUv + vec2(step_.x, -step_.y)).rgb + texture2D(from, vUv + vec2(-step_.x, step_.y)).rgb) * .25;
      }
      void main() {
        vec3 c = texture2D(uPicture, vUv).rgb;
        float shut = 0.;
        for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) shut += texture2D(uContact, vUv + (vec2(i, j) - 1.5) * uStep).r;
        shut /= 16.;
        // Whatever shines keeps its light in a corner.
        c *= mix(vec3(shut) * mix(vec3(.86, .92, 1.08), vec3(1.), shut), vec3(1.), smoothstep(.8, 1.4, max(c.r, max(c.g, c.b))));
        c += (soft(uG0) * .35 + soft(uG1) * .3 + soft(uG2) * .3 + soft(uG3) * .28) * uGlow;
        // Bright light rolls off softly, and everything below it stays as painted.
        vec3 over = max(c - .8, 0.);
        c = min(c, vec3(.8)) + over / (1. + over * 2.6);
        c = mix(vec3(dot(c, vec3(.2126, .7152, .0722))), c, 1.07);
        gl_FragColor = vec4(max(c, 0.), 1.);
        #include <colorspace_fragment>
      }`,{uPicture:{value:this.picture.texture},uContact:{value:this.contact.texture},uStep:{value:new Ne},uGlow:{value:1},...Object.fromEntries(this.glows.map((e,t)=>[`uG${t}`,{value:e.texture}]))}),this.#n.frustumCulled=!1,this.#e.add(this.#n)}resize(e,t){this.picture.setSize(e,t),this.contact.setSize(Math.ceil(e/2),Math.ceil(t/2)),this.glows.forEach((i,s)=>i.setSize(Math.max(1,e>>s+1),Math.max(1,t>>s+1)))}#i(e,t,i){this.#n.material=t,e.setRenderTarget(i),e.render(this.#e,this.#t)}draw(e,t,i){let s=e.shadowMap.needsUpdate;e.shadowMap.needsUpdate=!1,this.contactPass.uniforms.uView.value.set(t.right,t.top,0),this.contactPass.uniforms.uRange.value=t.far-t.near,this.#i(e,this.contactPass,this.contact);let r=this.picture;this.glows.forEach((o,a)=>{let{uFrom:l,uStep:c,uFloor:h}=this.softPass.uniforms;l.value=r.texture,c.value.set(1/r.width,1/r.height),h.value=a?-1:.92-i*.22,this.#i(e,this.softPass,o),r=o}),this.lastPass.uniforms.uStep.value.set(1/this.contact.width,1/this.contact.height),this.lastPass.uniforms.uGlow.value=.6+i*.35,this.#i(e,this.lastPass,null),e.shadowMap.needsUpdate=s}dispose(){for(let e of[this.picture,this.contact,...this.glows])e.dispose();for(let e of[this.contactPass,this.softPass,this.lastPass])e.dispose();this.#n.geometry.dispose()}};var dh=Math.PI/4,Pr=12.6,fh=[15.5,4.6,7.4],pf=900,Gs=26,mf=[16,24],il=-5.6,y_=.9,gf=[5,3.5],M_=.5,b_=.35,S_={blending:Ei,blendEquation:nn,blendSrc:li,blendDst:ci,transparent:!0,depthWrite:!1},xf=new D(0,1,0),vf={sun:new D(.05,.075,.15),sky:new D(.016,.024,.055)};function w_(){let e=Pt("storm"),t=new Uint8Array(48**3*2),i=[4,8].map(o=>({cells:o,spots:Float32Array.from({length:o**3*3},e),soft:Float32Array.from({length:o**3},e)})),s=o=>o*o*(3-2*o);for(let o=0;o<48;o++)for(let a=0;a<48;a++)for(let l=0;l<48;l++){let c=0,h=0;for(let[u,{cells:p,spots:x,soft:v}]of i.entries()){let m=[l,a,o].map(b=>b/48*p),f=m.map(Math.floor),M=m.map((b,g)=>b-f[g]),T=(b,g,S)=>(b+p)%p+(g+p)%p*p+(S+p)%p*p*p,w=9,E=0;for(let b=-1;b<=1;b++)for(let g=-1;g<=1;g++)for(let S=-1;S<=1;S++){let I=T(f[0]+S,f[1]+g,f[2]+b)*3;w=Math.min(w,(S+x[I]-M[0])**2+(g+x[I+1]-M[1])**2+(b+x[I+2]-M[2])**2)}for(let b=0;b<2;b++)for(let g=0;g<2;g++)for(let S=0;S<2;S++)E+=v[T(f[0]+S,f[1]+g,f[2]+b)]*(S?s(M[0]):1-s(M[0]))*(g?s(M[1]):1-s(M[1]))*(b?s(M[2]):1-s(M[2]));c+=(u?.35:.65)*Math.max(0,1-Math.sqrt(w)),h+=(u?.35:.65)*E}let d=(l+a*48+o*48*48)*2;t[d]=h*255,t[d+1]=c*255}let r=new xs(t,48,48,48);return Object.assign(r,{format:$n,minFilter:nt,magFilter:nt,wrapS:vn,wrapT:vn,wrapR:vn,unpackAlignment:1,needsUpdate:!0}),r}var A_={vertexShader:`
    varying vec3 vAt;
    void main() { vAt = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,fragmentShader:`
    ${zt}
    uniform highp sampler3D uLumps;
    uniform vec3 uSize, uRay, uSunWay, uSunLight, uSkyLight, uGlow, uRoot;
    uniform float uStrength, uFlash, uSeed;
    varying vec3 vAt;
    float puff(vec3 p, bool fine) {
      vec3 q = p / uSize;
      // Flat underneath and heaped on top.
      q.y = q.y < -.25 ? (q.y + .25) * 2.6 - .1 : q.y;
      float body = 1. - length(q * vec3(1.12, 1.02, 1.08));
      if (body < -.45) return 0.;
      vec3 w = p * .052 + vec3(uTime * .0042, uSeed, uTime * .0021);
      vec2 big = texture(uLumps, w).rg;
      float d = body * 1.75 + (big.g - .38) * 1.6 + (big.r - .5) * .6 - .16;
      if (fine) {
        vec2 small = texture(uLumps, w * 2.9 + vec3(0., -uTime * .004, 0.)).rg;
        d -= (1. - small.g) * .42 - .16;
      }
      d *= smoothstep(-.4, -.12, body) * (1. - smoothstep(.86, 1.05, max(abs(q.x), abs(q.z))));
      return clamp(d * 2.4, 0., 1.) * uStrength;
    }
    void main() {
      vec3 far = (sign(uRay) * uSize * 1.12 - vAt) / uRay;
      float length_ = min(far.x > 0. ? far.x : 1e3, min(far.y, far.z));
      const int STEPS = 44;
      float each = length_ / float(STEPS);
      float jitter = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584))));
      vec3 light = vec3(0.);
      float through = 1.;
      for (int i = 0; i < STEPS; i++) {
        vec3 p = vAt + uRay * each * (float(i) + jitter);
        float d = puff(p, true);
        if (d < .01) continue;
        float shade = 0.;
        for (int j = 1; j < 5; j++) shade += puff(p + uSunWay * float(j) * float(j) * .34, j < 3) * float(j) * .55;
        float sun = exp(-shade * 1.15) * .92 + exp(-shade * .3) * .16;
        float top = smoothstep(-.9, .95, p.y / uSize.y);
        vec3 color = uSunLight * sun * (.35 + .65 * top) + uSkyLight * mix(.24, .78, top);
        float near = distance(p, uRoot);
        color += uGlow * (uFlash * (3.2 * exp(-near * .42) + .55 * exp(-near * .13)) + .34 * exp(-near * .55));
        float covered = 1. - exp(-d * each * 1.55);
        light += color * covered * through;
        through *= 1. - covered;
        if (through < .015) break;
      }
      float a = 1. - through;
      if (a < .004) discard;
      gl_FragColor = vec4(light / a, 1.);
      #include <colorspace_fragment>
      gl_FragColor = vec4(gl_FragColor.rgb * a, a);
    }`},T_={vertexShader:`
    ${zt}
    attribute vec4 seed;
    uniform vec3 uSize;
    uniform float uFall;
    uniform vec3 uBolt;
    varying vec2 vSpot;
    varying float vNear;
    varying float vFade;
    void main() {
      float speed = 1. + seed.w * .5;
      float gone = fract(seed.y + uTime * floor(speed * 1500.) / LOOP);
      vec2 disc = vec2(cos(seed.x * 6.2832), sin(seed.x * 6.2832)) * sqrt(seed.z);
      // Drops leave from under the cloud and lean with the wind.
      vec3 p = vec3(disc.x * uSize.x * 1.02, mix(uFall, 0., gone), disc.y * uSize.z * 1.25 + uSize.z * gone * .75);
      p.x -= gone * 2.6;
      vec3 way = normalize(vec3(2.6, uFall, 0.));
      vSpot = position.xy * 2.;
      float long_ = 1.1 + seed.w * 1.5;
      vec4 view = modelViewMatrix * vec4(p + way * position.y * long_, 1.);
      view.x += position.x * (.05 + seed.w * .035);
      vNear = exp(-distance(p, uBolt) * .28);
      vFade = smoothstep(0., .12, gone) * smoothstep(1., .93, gone);
      gl_Position = projectionMatrix * view;
    }`,fragmentShader:`
    ${zt}
    uniform float uStrength, uFlash;
    uniform vec3 uGlow;
    varying vec2 vSpot;
    varying float vNear;
    varying float vFade;
    void main() {
      float a = (1. - vSpot.x * vSpot.x) * smoothstep(-1., -.2, vSpot.y) * smoothstep(1., -.1, vSpot.y) * vFade * uStrength;
      vec3 color = mix(vec3(.62, .74, .82), vec3(.3, .4, .58), uNight) + uGlow * vNear * (.5 + uFlash * 1.6);
      a *= mix(.62, .6, uNight);
      if (a < .004) discard;
      gl_FragColor = vec4(color, 1.);
      #include <colorspace_fragment>
      gl_FragColor = vec4(gl_FragColor.rgb * a, a * .8);
    }`},E_={vertexShader:`
    varying vec2 vSpot;
    flat varying float vLayer;
    void main() {
      vSpot = uv;
      vLayer = float(gl_InstanceID);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position + vec3(0., 0., vLayer * 7.), 1.);
    }`,fragmentShader:`
    ${zt}
    uniform float uStrength, uFlash;
    uniform vec3 uGlow;
    varying vec2 vSpot;
    flat varying float vLayer;
    void main() {
      vec2 p = vSpot; p.x += p.y * .1;
      float streak = townNoise(vec2(p.x * 46. + vLayer * 9., p.y * 2.2 + uTime * 768. / LOOP * 3.)) * .6 + townNoise(vec2(p.x * 13. - uTime * 128. / LOOP, vLayer * 7.)) * .7;
      float a = smoothstep(.45, 1.05, streak) * pow(max(sin(clamp(vSpot.x, 0., 1.) * 3.14159), 0.), 1.5) * smoothstep(0., .3, vSpot.y) * smoothstep(1., .6, vSpot.y);
      a *= uStrength * mix(.3, .34, uNight);
      if (a < .004) discard;
      gl_FragColor = vec4(mix(vec3(.4, .5, .56), vec3(.1, .15, .26), uNight) + uGlow * uFlash * .18, 1.);
      #include <colorspace_fragment>
      gl_FragColor = vec4(gl_FragColor.rgb * a, a);
    }`},R_={vertexShader:`
    varying vec2 vAt;
    void main() { vAt = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,fragmentShader:`
    ${zt}
    uniform vec4 uJoints[${Gs}];
    uniform float uPower[${Gs}];
    uniform float uStrength, uFlash;
    uniform vec3 uGlow;
    varying vec2 vAt;
    void main() {
      float core = 0., heat = 0., haze = 0.;
      for (int i = 0; i < ${Gs}; i++) {
        float power = uPower[i];
        if (power <= 0.) continue;
        vec2 a = uJoints[i].xy, b = uJoints[i].zw, way = b - a;
        float d = length(vAt - a - way * clamp(dot(vAt - a, way) / dot(way, way), 0., 1.));
        float thick = .17 * power * (.75 + .25 * uFlash);
        core = max(core, smoothstep(thick, thick * .35, d));
        heat = max(heat, exp(-max(d - thick, 0.) * 3.6 / (.4 + power)) * power);
        haze = max(haze, exp(-d * .85) * power);
      }
      float on = uStrength * mix(.62, 1., uFlash);
      vec3 color = mix(uGlow * 1.5, vec3(1.35, 1.22, 1.) * (1. + uFlash), core);
      float a = clamp(core + heat * .85, 0., 1.) * on;
      vec3 more = uGlow * haze * (.1 + .42 * uFlash) * uStrength;
      if (a + more.r < .004) discard;
      gl_FragColor = vec4(color, 1.);
      #include <colorspace_fragment>
      gl_FragColor = vec4(gl_FragColor.rgb * a + more, a);
    }`},ph=class{#e;#t;#n=0;#i=null;constructor(e,t,i,s){this.slot=s,this.id="",this.strength=0,this.group=new gn,this.group.rotation.y=dh,this.group.visible=!1,this.#e=Pt(`storm ${s}`),this.#t=1.2+s*1.7,this.mine={uStrength:{value:0},uFlash:{value:0},uGlow:{value:new D}};let r={value:new D(...fh)},o=(a,l,c,h)=>{let d=new ht(a,new yt({...l,...S_,uniforms:{...e,...this.mine,...c}}));return d.renderOrder=h,d.frustumCulled=!1,this.group.add(d),d};this.sheets=o(_f(new Ht(fh[0]*1.85,Pr).translate(0,Pr/2,0),2),E_,{},5),this.rain=o(i,T_,{uSize:r,uFall:{value:Pr-1.5},uBolt:{value:new D}},6),this.bolt=o(new Ht(56,34).translate(0,15,0),R_,{uJoints:{value:Array.from({length:Gs},()=>new Ze)},uPower:{value:new Float32Array(Gs)}},7),this.cloud=o(new Mi(...fh.map(a=>a*2.24)),A_,{uLumps:{value:t},uSize:r,uSeed:{value:s*.37},uRoot:{value:new D},uRay:{value:new D},uSunWay:{value:new D},uSunLight:{value:new D},uSkyLight:{value:new D}},8),this.cloud.position.set(0,Pr,il),this.rain.position.z=il+1,this.sheets.position.z=il}#o(e,t){let{uJoints:i,uPower:s}=this.bolt.material.uniforms,r=this.#e;s.value.fill(0);let o=0,a=(c,h,d,u,p)=>{let x=[c];for(let v=1;v<=d&&o<Gs;v++){let m=v/d,f=v<d?p:0,M=[c[0]+(h[0]-c[0])*m+(r()-.5)*f,c[1]+(h[1]-c[1])*m+(r()-.5)*f*.25];i.value[o].set(...x[v-1],...M),s.value[o++]=u<1?u*(1-.3*m):1,x.push(M)}return x},l=a(e,t,11,1,2.1);for(let[c,h,d]of[[4,-1,3.4],[6,1,3],[8,-1,2]]){let u=l[c],p=()=>d*(.7+r()*.5);a(u,[u[0]+h*p(),u[1]-p()],5,.42,.9)}}#s({x:e,z:t,reach:i,color:s,plot:r},o){let{group:a,bolt:l,cloud:c,rain:h,slot:d}=this,u=Math.max(Math.min(i/mf[0],1),Math.min(i/mf[1],2));a.position.set(e,0,t),a.scale.setScalar(u);let p=o.palette.at(s,0);this.mine.uGlow.value.set(...p).multiplyScalar(1.15);let{uStorms:x,uStormColors:v,uBolts:m}=o.materials.shared;if(x.value[d].set(e,t,i,0),v.value[d].set(...o.palette.at(s,o.night)),l.visible=!!r,!r)return m.value[d].set(e,t,0);let[f,M]=[r.x-.8,r.z-.8];m.value[d].set(f,M,0);let T=(f-e-M+t)/Math.SQRT2/u,w=(f-e+M-t)/Math.SQRT2/u,E=Math.max(Pr-2.4+(w-il)*Math.tan(o.framing.steep),4),b=[[Math.max(-12,Math.min(12,T*.62)),E],[T,1.4/u]];this.#i?.flat().every((g,S)=>Math.abs(g-b.flat()[S])<.2)||(this.#i=b,this.#o(b[0],b[1]),l.position.z=w,c.material.uniforms.uRoot.value.set(b[0][0],-2.4,1.5),h.material.uniforms.uBolt.value.set(T,3,w-h.position.z))}update(e,t,i,s,r){this.strength+=((e?1:0)-this.strength)*(1-Math.exp(-i/y_));let o=this.strength*(1-t.framing.above);this.group.visible=o>.01,e&&this.#s(e,t),s||(this.#t-=i,this.#t<0&&this.#i&&e&&r()&&(this.#t=gf[0]+this.#e()*gf[1],this.#o(...this.#i),this.#n=1),this.#n*=Math.exp(-i/.5));let a=s?b_:this.#n,{uStorms:l,uBolts:c}=t.materials.shared;if(l.value[this.slot].w=this.strength,c.value[this.slot].z=a,this.mine.uStrength.value=o,this.mine.uFlash.value=a,!this.group.visible)return;let{uRay:h,uSunWay:d,uSunLight:u,uSkyLight:p}=this.cloud.material.uniforms;t.camera.getWorldDirection(h.value).applyAxisAngle(xf,-dh),Math.abs(h.value.x)<.001&&(h.value.x=.001),d.value.copy(t.sun.position).normalize().applyAxisAngle(xf,-dh);let{night:x}=t;u.value.set(.25,.275,.31).lerp(vf.sun,x),p.value.set(.04,.056,.076).lerp(vf.sky,x)}dispose(){for(let e of[this.cloud,this.bolt,this.rain,this.sheets])e.material.dispose();for(let e of[this.cloud,this.bolt,this.sheets])e.geometry.dispose()}},sl=class{#e=[];#t=1/0;#n;#i;constructor(e){this.stage=e}update(e,t,i){let s=this.#e;e=e.filter(({reach:a})=>a);for(let{id:a}of e)s.some(l=>l?.id===a&&l.strength)||this.#o(a);this.#t+=t;let r=()=>this.#t<M_?!1:(this.#t=0,!0),o=0;for(let a of s){if(!a?.strength)continue;let l=e.find(({id:c})=>c===a.id);a.update(l,this.stage,t,i,r),!l&&a.strength<.005?this.#s(a):o=a.slot+1}this.stage.materials.shared.uStormCount.value=o}#o(e){let t=Array.from({length:Ds},(r,o)=>o).find(r=>!this.#e[r]?.strength);if(t===void 0)return;let{stage:i}=this;this.#n??=w_(),this.#i??=C_();let s=this.#e[t];s||(s=this.#e[t]=new ph(i.materials.shared,this.#n,this.#i,t),i.scene.add(s.group)),s.id=e,s.strength=1e-6}#s(e){e.strength=0,e.group.visible=!1,this.stage.materials.shared.uStorms.value[e.slot].w=0}dispose(){for(let e of this.#e)e?.dispose();this.#n?.dispose(),this.#i?.dispose()}};function _f(n,e){let t=new Wi;t.setIndex(n.index);for(let i of["position","uv"])t.setAttribute(i,n.attributes[i]);return t.instanceCount=e,t}function C_(){let n=Pt("drops"),e=_f(new Ht(1,1),pf);return e.setAttribute("seed",new Nn(Float32Array.from({length:pf*4},n),4)),e}var gh=1,mh=Math.PI/4,rl=(n,e,t)=>n+(e-n)*t,ol=class{#e=new D;aspect=16/9;view={width:0,height:0};framing={x:0,z:0,size:20,turn:0,steep:.72,above:0};reach=30;night=0;constructor(e,t,i=!1){this.world=t,this.renderer=new Pa({canvas:e,antialias:!0,powerPreference:"low-power"}),this.renderer.toneMapping=bn,this.renderer.shadowMap.enabled=!0,this.renderer.shadowMap.type=Xi,this.renderer.shadowMap.autoUpdate=!1,this.renderer.info.autoReset=!1,this.scene=new Hi,this.camera=new Xn(-1,1,1,-1,1,420),this.lampCamera=new Xn(-1,1,1,-1,1,200),this.lampCamera.layers.set(gh),this.lampMap=new Et(512,512,{type:Ct,depthBuffer:!1}),this.palette=new $a(t),this.materials=new Ga(this.palette,this.lampMap.texture,t.surfaceLight),this.around=new Ha(t.around,this.materials,i),this.air=new Va(t.air,this.materials,this.palette),this.sun=new dr,this.sun.castShadow=!0,this.sun.shadow.radius=2.4,this.sun.shadow.bias=-4e-4,this.sun.shadow.normalBias=.05,this.sky=new hr,this.scene.add(this.around.mesh,...this.air.meshes,this.sun,this.sun.target,this.sky),this.storms=new sl(this),this.finish=i&&Cr.works(this.renderer)?new Cr:null;let{edges:s}=t.look,r=this.materials.shared;s&&r.uEdge.value.set(0,0,0,s.strength??1),r.uEdgeWidth.value=s?.width??1.1,r.uFill.value=t.look.fill??1,r.uClouds.value=t.look.clouds??(["water","land"].includes(t.around)?1:0),this.setReach(this.reach),this.setNight(this.night),this.aim(this.framing)}resize(e,t,i){this.renderer.setPixelRatio(i),this.renderer.setSize(e,t,!1),this.finish?.resize(this.renderer.domElement.width,this.renderer.domElement.height),this.aspect=e/Math.max(1,t),this.view={width:e,height:t},this.aim(this.framing)}aim(e){this.framing=e;let{x:t,z:i,size:s,turn:r,steep:o,above:a}=e,{camera:l,aspect:c}=this,[h,d]=[Math.cos(o),Math.sin(o)];l.position.set(t+Math.cos(mh+r)*h*200,d*200,i+Math.sin(mh+r)*h*200),l.rotation.set(-o,Math.PI/2-mh-r,0,"YXZ"),Object.assign(l,{left:-s*c,right:s*c,top:s,bottom:-s}),l.updateProjectionMatrix(),l.updateMatrixWorld(),this.air.middle.set(t,i),this.air.pixel.value=s*2/Math.max(1,this.view.height),this.sun.shadow.intensity=1-a,this.materials.shared.uAbove.value=a}setReach(e){this.reach=e;let t=e+14;Object.assign(this.lampCamera,{left:t,right:-t,top:t,bottom:-t}),this.lampCamera.position.set(0,100,0),this.lampCamera.up.set(0,0,1),this.lampCamera.lookAt(0,0,0),this.lampCamera.updateProjectionMatrix(),this.materials.shared.uLampArea.value.set(0,0,1/(t*2)),this.materials.shared.uHazeReach.value.set(e*.72,e*1.9+16),this.air.setReach(e);let{shadow:i}=this.sun;Object.assign(i.camera,{left:-t,right:t,top:t,bottom:-t,near:1,far:260}),i.camera.updateProjectionMatrix();let s=t>48?4096:2048;i.mapSize.x!==s&&(i.mapSize.set(s,s),i.map?.dispose(),i.map=null)}setNight(e){this.night=e;let{palette:t,world:i,materials:s}=this,{from:r,sun:o,sky:a}=i.light;t.set(e),s.shared.uNight.value=e,this.around.paint(t,e),this.air.setNight(e);let[l,c,h]=r;this.sun.position.set(rl(l,l*.72,e),c+Math.sin(e*Math.PI)*-.22,rl(h,h*1.25,e)).normalize().multiplyScalar(130),this.sun.color.setRGB(...t.at("sun",e)),this.sun.intensity=Math.PI*rl(.72,.46,e)*o,this.sky.color.setRGB(...t.at("sky",e)),this.sky.groundColor.setRGB(...t.at("ground",e)).lerp(new ze(1,1,1),.35),this.sky.intensity=Math.PI*rl(.55,.6,e)*a;let d=t.at("haze",e);if(s.shared.uHaze.value.set(...d,i.look.haze??.62),i.look.edges){let[u,p,x]=t.at(i.look.edges.color??"ink",e),v=s.shared.uEdge.value;v.set(u,p,x,v.w)}this.renderer.setClearColor(new ze().setRGB(...d))}render(e){let{renderer:t,scene:i}=this;this.materials.shared.uTime.value=e%Is,t.info.reset(),t.setRenderTarget(this.lampMap);let s=t.getClearColor(new ze);t.setClearColor(0),t.render(i,this.lampCamera),t.setClearColor(s),t.setRenderTarget(this.finish?.picture??null),t.shadowMap.needsUpdate=this.sun.shadow.intensity>0,t.render(i,this.camera),this.finish?.draw(t,this.camera,this.night)}toScreen(e,t,i){let s=this.#e.set(e,t,i).project(this.camera);return[(s.x+1)/2*this.view.width,(1-s.y)/2*this.view.height]}dispose(){this.storms.dispose(),this.finish?.dispose(),this.around.dispose(),this.air.dispose(),this.materials.dispose(),this.palette.dispose(),this.lampMap.dispose(),this.sun.shadow.map?.dispose(),this.renderer.dispose()}};var yf=.5,Kn=class{#e=Tr();#t=[];#n=new Map;#i=null;#o=0;constructor(e){this.stage=e,this.group=new gn}get busy(){return this.#i!==null}show(e,{seconds:t=0,tumble:i=!1}={}){this.#s();let s=this.#e;this.#e=e;let r=Mf(s.pieces,e.pieces),o=Mf(s.lamps,e.lamps);if(this.#c(e.movers,t),!r.gone.length&&!r.come.length&&!o.gone.length&&!o.come.length)return;if(!t)return this.#l(this.stage.materials.settled);this.#i=this.stage.materials.borrow(),this.#i.clock.value=0,this.#i.tumble.value=i?1:0;let a=r.gone.length?t*(r.come.length?.45:1):0,l=new Map([...bf(r.gone.reverse(),0,a-yf,"leaves"),...bf(r.come,a*.75,t-yf,"enters")]),c=new Map;for(let h of o.gone)c.set(h,{...zs,leaves:0});for(let h of o.come)c.set(h,{...zs,enters:t*.6});this.#l(this.#i,[...r.gone,...e.pieces],l,[...o.gone,...e.lamps],c),this.#o=t+(i?.6:.1)}tick(e,t){this.#i&&(this.#i.clock.value+=e,this.#o-=e,this.#o<=0&&this.#s());for(let[i,s]of this.#n)s.tick(e,t),s.gone&&(s.dispose(),this.#n.delete(i))}#s(){this.#i&&(this.#l(this.stage.materials.settled),this.stage.materials.giveBack(this.#i),this.#i=null)}#c(e,t){let i=new Map(e.map(s=>[s.key,s]));for(let[s,r]of this.#n)i.has(s)?r.stay():r.leave(t);for(let[s,r]of i){if(this.#n.has(s))continue;let o=new xh(this.stage,r,t);this.group.add(o.group),this.#n.set(s,o)}}#l(e,t=this.#e.pieces,i,s=this.#e.lamps,r){this.#r();for(let o of["solid","clear","shine"]){let a=t.filter(c=>c.layer===o);if(!a.length)continue;let l=new ht(nl(a,i,this.#e.reach),e[o]);o==="solid"?(l.castShadow=this.#e.castShadow??!0,l.receiveShadow=!0,l.customDepthMaterial=e.depth):(l.renderOrder=o==="clear"?1:2,l.frustumCulled=o!=="shine"),this.#a(l)}if(s.length){let o=new ht(ff(s,r),e.lamp);o.layers.set(gh),o.frustumCulled=!1,this.#a(o)}}#a(e){this.#t.push(e),this.group.add(e)}#r(){for(let e of this.#t)e.removeFromParent(),e.geometry.dispose();this.#t=[]}dispose(){this.#r(),this.#i&&this.stage.materials.giveBack(this.#i),this.#i=null;for(let e of this.#n.values())e.dispose();this.#n.clear(),this.group.removeFromParent()}},xh=class{constructor(e,t,i){this.mover=t,this.scenery=new Kn(e),this.scenery.show(t.drawing),this.group=new gn,this.rest=new Ue().fromArray(t.matrix),this.group.matrixAutoUpdate=!1,this.group.add(this.scenery.group),this.size=i?0:1,this.wait=i*.7,this.to=1,this.stuck=!1,this.#t()}get gone(){return this.to===0&&this.size===0}stay(){this.to=1}leave(e){this.to=0,this.wait=0,e||(this.size=0)}tick(e,t){this.wait>0?this.wait-=e:this.size!==this.to&&(this.size=xt(this.size+Math.sign(this.to-this.size)*e*2.4),this.#t()),this.#e(t),this.scenery.tick(e,t)}#e(e){if(!this.stuck)try{this.mover.animate(this.scenery.group,e+this.mover.phase)}catch(t){this.stuck=!0,console.warn("Townlet: something that a world moves by itself has stopped.",t)}}#t(){let e=Math.max(.001,Li(this.size));this.group.matrix.copy(this.rest).multiply(new Ue().makeScale(e,e,e)),this.group.matrixWorldNeedsUpdate=!0}dispose(){this.scenery.dispose(),this.group.removeFromParent()}};function Mf(n,e){let t=new Map;for(let{key:r}of n)t.set(r,(t.get(r)??0)+1);let i=e.filter(({key:r})=>{let o=t.get(r)??0;return o&&t.set(r,o-1),!o});return{gone:n.filter(({key:r})=>{let o=t.get(r)??0;return o&&t.set(r,o-1),o}),come:i}}function bf(n,e,t,i){let s=new Map;for(let{pivot:o}of n)s.has(o.join())||s.set(o.join(),s.size);let r=Math.max(0,t-e)/Math.max(1,s.size-1);return n.map(o=>[o,{...zs,[i]:e+r*s.get(o.pivot.join())}])}var P_=6.8,Sf=[100,48,-6].map(n=>Bt([ln[0],ln[2]],n,2.9)),al=class{at=null;#e=null;#t=null;constructor({stage:e,architect:t,figures:i,layout:s}){this.layout=s,this.architect=t,this.flies=t.world.travel.wagon==="air",this.wagon=new Kn(e),this.wagon.group.visible=!1,e.scene.add(this.wagon.group),this.workers=Sf.map(()=>i.add("clearer",{size:0})),this.load("nothing")}load(e){this.wagon.show(this.architect.draw("wagon",{cargo:e},{seed:"wagon"}),{seconds:this.wagon.group.visible?.8:0})}go(e){let t=this.#i(this.#n(e,this.at??void 0),{comes:!this.at});return this.at=e,t}leave(){this.at&&(this.#i(this.#n(this.at).reverse(),{goes:!0}),this.at=null)}send(e){this.#t=e}tick(e,t){let{group:i}=this.wagon;this.wagon.tick(e,t),this.#e?.tick(e,i),this.#e?.done&&(i.visible=!this.#e.manner.goes,this.#e=null),this.workers.forEach((s,r)=>{let[o,a]=Sf[r],l=this.#t,[c,h]=l?[l.x+o,l.z+a]:[i.position.x,i.position.z],[d,u]=[c-s.x,h-s.z],p=Math.hypot(d,u),x=p>.15,v=Math.min(1,e*(2.6+r*.35)/(p||1));s.x+=d*v,s.z+=u*v,s.y=x?Math.abs(Math.sin(t*8+r))*.12:0,s.turn=x?Math.atan2(d,u):l?Math.atan2(l.x+ln[0]-c,l.z+ln[2]-h):s.turn,s.tilt=l&&!x?Math.max(0,Math.sin(t*7+r*2))*.4:0,s.size=xt(s.size+(l?e*4:x?0:-e*4)),!l&&s.size===0&&([s.x,s.z]=[c,h])})}dispose(){this.wagon.dispose()}#n(e,t){if(!this.flies)return this.layout.way(e,t);let[i,s]=this.layout.frontOf(e);return[t?this.layout.frontOf(t):[i+24,s-14],[i,s]]}#i(e,t){return this.#e=new Bs(e,{...t,speed:P_,seconds:[1.6,5.5],eased:!0,height:this.flies?5:0}),this.wagon.group.visible=!0,this.#e.seconds}};var Tf=.95,I_=12,vh=2.5,cn=[ln[0],ln[2]],_h=[Za[0],Za[2]],ll=[ln[0]+1.9,ln[2]+1.9],wf=[1.5,1.35],Af={build:(n,e)=>[{at:Bt(cn,n%2?92+n*5:-8-n*4,2.75),stay:5+n%3*1.5,does:"hammer",facing:cn},{at:Bt(wf,n*70,.7),stay:1.6,does:"stand",facing:wf},{at:Bt(cn,n%2?70:14,2.7),stay:4.5,does:"hammer",facing:cn},{at:e,stay:1.2,does:"look"}],gather:n=>[{at:Bt(ll,n*62+40,1.05),stay:9,does:"look",facing:ll},{at:Bt(ll,n*62+66,1.15),stay:7,does:"look",facing:ll}],inspect:n=>[-25,15,50,90,125].map((e,t)=>({at:Bt(cn,e+n*9,2.75+n%2*.5),stay:2.4+(n+t)%3,does:"look",facing:cn})),wait:n=>[{at:Bt(_h,-70+n*48,1.5),stay:6+n%3,does:"stand",facing:_h},{at:Bt(_h,-58+n*48,1.6),stay:1.6,does:"hop"}],cheer:n=>[{at:Bt([1.1,1.1],n*63,1.15),stay:2.6,does:"hop"},{at:Bt([1.1,1.1],n*63+30,1.25),stay:3.5,does:"look",facing:cn}],rest:(n,e)=>[{at:e,stay:9+n%4,does:"look"},{at:Bt(e,200+n*20,.8),stay:6,does:"look"}]};function L_(n,e){let t=n.map((s,r)=>{let o=n[(r+1)%n.length];return{stop:s,next:o,walk:Math.hypot(o.at[0]-s.at[0],o.at[1]-s.at[1])/Tf}}),i=e%t.reduce((s,{stop:r,walk:o})=>s+r.stay+o,0);for(let{stop:s,next:r,walk:o}of t){if(i<s.stay)return{at:s.at,stop:s,since:i};if(i-=s.stay,i<o){let a=i/o;return{at:[s.at[0]+(r.at[0]-s.at[0])*a,s.at[1]+(r.at[1]-s.at[1])*a]}}i-=o}return{at:n[0].at,stop:n[0],since:0}}var cl=class{#e=new Map;constructor(e,t){this.figures=e,this.palette=t}show(e,t,i=!1){let s=this.#e.get(e.id)??{cell:t,people:new Map};this.#e.set(e.id,Object.assign(s,{cell:t}));let r=e.crew.filter(a=>a.awake).slice(0,I_),o=new Set(r.map(a=>a.id));for(let[a,l]of s.people)o.has(a)||(l.leaving=!0);for(let a of r){let l=e.crew.indexOf(a),c=a.role==="reviewer"||!a.role&&e.rule.crew==="inspect"?"reviewer":`crew ${wt(a.id)%3}`,h=s.people.get(a.id);h&&h.figure.kind!==c&&this.figures.remove(h.figure);let[d,,u]=sh(l%ih),p=[d*.78,u*.78],x=h?.figure.kind===c?h:new yh(this.figures.add(c,{color:this.palette.slot("crew",()=>l),x:h?.figure.x??t.x+p[0],z:h?.figure.z??t.z+p[1],size:i||h?1:0}),wt(`${e.id}/${a.id}`)%60);x.leaving=!1,x.home=p,x.round=(Af[e.rule.crew]??Af.rest)(l,p),x.settled=i,s.people.set(a.id,x)}}leave(e){for(let t of this.#e.get(e)?.people.values()??[])t.leaving=!0}tick(e,t){for(let[i,{cell:s,people:r}]of this.#e){for(let[o,a]of r)a.tick(e,t,s),a.gone&&(this.figures.remove(a.figure),r.delete(o));r.size||this.#e.delete(i)}}},yh=class{leaving=!1;settled=!1;round=[];home=[0,0];constructor(e,t){this.figure=e,this.phase=t}get gone(){return this.leaving&&this.figure.size<=0}tick(e,t,i){let{figure:s}=this,{at:r,stop:o,since:a=0}=this.leaving?{at:this.home,stop:void 0}:L_(this.round,t+this.phase),[l,c]=[s.x-i.x,s.z-i.z],[h,d]=[r[0]-l,r[1]-c],u=Math.hypot(h,d),p=this.settled?1:Math.min(1,e*Tf*(u>.4?1.9:1.05)/(u||1));[l,c]=[l+h*p,c+d*p];let x=Math.hypot(l-cn[0],c-cn[1]);x<vh&&([l,c]=[cn[0]+(l-cn[0])/(x||1)*vh,cn[1]+(c-cn[1])/(x||1)*vh]),s.x=i.x+l,s.z=i.z+c;let v=u>.06&&!this.settled,m=t+this.phase,f=s.turn;s.y=s.tilt=0,v?(f=Math.atan2(h,d),s.y=Math.abs(Math.sin(m*7))*.07,s.tilt=.07):o&&(o.facing&&(f=Math.atan2(o.facing[0]-l,o.facing[1]-c)),o.does==="hammer"?s.tilt=Math.max(0,Math.sin(m*6.5))*.3:o.does==="look"?f+=Math.sin(m*.6)*.5:o.does==="hop"&&(s.y=Math.abs(Math.sin(a*4.6))*.34,f=Math.PI/4+Math.sin(a*2)*.4));let M=Math.atan2(Math.sin(f-s.turn),Math.cos(f-s.turn));s.turn+=M*(this.settled?1:Math.min(1,e*7)),this.settled=!1;let T=this.leaving&&(u<.5||s.size<1)?-1:1;s.size=xt(s.size+T*e*2.5)}};var Ir=class{#e=[];#t=null;#n=0;constructor({play:e,settle:t}){this.play=e,this.settle=t}get length(){return this.#e.length}get busy(){return this.#t!==null}get pace(){return Math.min(2,1+Math.max(0,this.#e.length-2)*.17)}add(e,t=0){let i=this.#e.find(s=>s.key===e);i?i.urgency=t:this.#e.push({key:e,urgency:t})}tick(e){for(;this.#e.length>7;)this.settle(this.#i((t,i)=>i.urgency<t.urgency?i:t));for(this.#n-=e;this.#n<=0;){if(this.#t){let t=this.#t.next();if(!t.done){this.#n+=t.value;continue}this.#t=null,this.#n=.45;return}if(!this.#e.length){this.#n=0;return}this.#t=this.play(this.#i((t,i)=>i.urgency>t.urgency?i:t))}}flush(){if(this.#t)for(let e of this.#t);for(this.#t=null,this.#n=0;this.#e.length;)this.settle(this.#i(e=>e))}#i(e){let t=this.#e.reduce(e);return this.#e.splice(this.#e.indexOf(t),1),t.key}};var N_=1.5,D_=26,F_=3,hl=class{#e=[];#t=0;#n=0;constructor(e){this.town=e}tick(e,t){this.#t-=e,this.#t<=0&&this.#e.length<F_&&(this.#i(this.#n?0:.42),this.#t=D_*(.7+Math.random()*.6)),this.#e=this.#e.filter(i=>(i.ride.tick(e,i.scenery.group),i.scenery.group.position.y+=Math.sin(t*1.3)*.04,i.scenery.tick(e,t),i.ride.done&&i.scenery.dispose(),!i.ride.done))}dispose(){for(let{scenery:e}of this.#e)e.dispose();this.#e=[]}#i(e){let{stage:t,architect:i}=this.town,s=this.#n++,r=new Kn(t);r.show(i.draw("roamer",{index:s},{seed:`roamer ${s}`})),t.scene.add(r.group);let o=i.world.travel.roamer==="air",a=new Bs(o?this.#s(t.reach):this.#o(),{speed:N_,comes:!0,goes:!0,height:o?7:0});a.tick(a.seconds*e,r.group),this.#e.push({scenery:r,ride:a})}#o(){let{layout:e}=this.town,[t,i]=[0,1].map(()=>e.used[Math.floor(Math.random()*e.used.length)]),[s,r]=[e.way(t),e.way(i).reverse()];return t===i?[...s,...r.slice(1)]:[...s,...e.way(i,t).slice(1),...r.slice(1)]}#s(e){let[t,i]=[Math.random()*Math.PI*2,(Math.random()-.5)*e],[s,r,o]=[Math.cos(t),Math.sin(t),e+20];return[[s*o-r*i,r*o+s*i],[-s*o-r*i,-r*o+s*i]]}};var Ef=3.4,Rf=1.7,ul=class{plots=new Map;#e=new Map;#t=[];#n=!0;constructor(e){this.town=e,this.crew=new cl(e.figures,e.stage.palette),this.clearers=new al(e),this.roamers=new hl(e),this.edge=Ns(e.layout.shape.outline),this.changes=new Ir({play:t=>this.#i(t),settle:t=>this.#a(t,.8)}),this.clearing=new Ir({play:t=>this.#l(t),settle:t=>this.#r(t,.8)})}rehearse(){let{stage:e,architect:t,figures:i}=this.town,s=new Kn(e);s.show(t.sketch(o=>o.box("wall",[1,1,1]).shade([1,1]).light("light",1,[0,1,0],{halo:1})),{seconds:1}),e.scene.add(s.group);let r=i.add("clearer");i.update(),e.render(0),i.remove(r),s.dispose()}plotOf(e){let t=this.town.layout.plotOf(e);return t===void 0?void 0:this.plots.get(t)}changed(e,t){t?this.#a(e,0):this.changes.add(e,this.town.ledger.places.get(e)?.rule.urgency??0)}settleAll(){this.changes.flush(),this.clearing.flush(),this.#u(0),this.#m(0);for(let e of this.town.ledger.places.keys())this.#a(e,0)}tick(e,t,i){if(this.#n){this.#n=!1;for(let o of this.plots.values())this.#h(o,0)}let s=this.changes.pace,r=i?0:e;this.changes.tick(e*s),this.clearing.tick(e),!this.clearing.busy&&!this.clearing.length&&this.clearers.leave(),!this.changes.busy&&!this.changes.length&&this.#m(1.4),this.clearers.tick(r,t),this.roamers.tick(r,t),this.town.bits.tick(r),this.crew.tick(e,t);for(let o of this.plots.values())o.scenery.tick(e*s,t),o.depth&&(o.depth=Math.max(0,o.depth-e/Rf),o.scenery.group.position.y=-Ef*o.depth*o.depth)}dispose(){this.clearers.dispose(),this.roamers.dispose();for(let{scenery:e}of this.plots.values())e.dispose();this.plots.clear()}#i(e){let{ledger:t}=this.town,i=t.places.get(e),s=this.plotOf(e);return i?!s||s.closing||s.place?.id!==e?this.#o(i):this.#s(s,i):s?.place?this.#c(s):null}*#o(e){let{layout:t,viewer:i,bits:s}=this.town,r=t.take(e.id);if(r===void 0)return;this.#u(Rf)&&(yield 1.5);let o=this.plots.get(r);i.glance(o.cell),s.dust(o.cell.x-.8,o.cell.z-.8,14,1.8),Object.assign(o,{place:e,closing:!1}),this.#h(o,2),this.#d(1.2),yield 1.3,this.crew.show(e,o.cell),yield .8}*#s(e,t){let{viewer:i,bits:s,stage:r}=this.town,o=e.place,a=o?.state!==t.state;e.place=t,a&&i.glance(e.cell),(a||o?.level!==t.level)&&s.dust(e.cell.x-.8,e.cell.z-.8,10,2.1);let l=a?1.7:o?.level!==t.level?1.5:.9;if(this.#h(e,l,{tumble:a&&t.rule.shows.includes("ruin")}),this.crew.show(t,e.cell),yield l*.7,a&&t.rule.keeps){for(let c of[.5,.45,.6])s.celebrate(e.cell.x+Math.random()*2-1.4,e.cell.z+Math.random()*2-1.4,r.night>.5),yield c;this.#m(1.4),yield .9}}*#c(e){let t=e.place;e.closing=!0,this.crew.leave(t.id),t.rule.keeps||this.town.bits.dust(e.cell.x-.8,e.cell.z-.8,14,1.9),this.#h(e,1.3,{tumble:!t.rule.keeps}),this.clearing.add(t.id),yield .9}#l(e){let t=this.plotOf(e);if(!t?.closing)return null;let{clearers:i,town:{bits:s}}=this,{x:r,z:o}=t.cell,a=this;return(function*(){if(i.load("nothing"),yield i.go(t.cell)+.1,!t.closing)return;if(i.send(t.cell),yield 2.6,!t.closing)return i.send(null);let l=t.place?.rule.keeps;t.place=null,l||s.dust(r-.8,o-.8,18,2.2),a.#h(t,2.6,{tumble:!l,bare:!0}),yield 1.7,l||s.dust(r-.8,o-.8,12,1.4),i.load(l?"keepsake":"rubble"),yield .8,i.send(null),yield 1.9,t.closing&&a.#g(t,e,1.8),yield 1})()}#a(e,t){let{ledger:i,layout:s}=this.town,r=i.places.get(e),o=this.plotOf(e);if(!r){if(o?.place&&!o.closing&&t)for(let c of this.#c(o));else this.#r(e,t);return}let a=s.take(e);if(a===void 0)return;this.#u(t);let l=this.plots.get(a);Object.assign(l,{place:r,closing:!1}),this.#h(l,t),this.#d(t),this.#m(t),this.crew.show(r,l.cell,!t)}#r(e,t){let i=this.plotOf(e);!i||this.town.ledger.places.has(e)||(this.crew.leave(e),i.place=null,this.#g(i,e,t))}#g(e,t,i){Object.assign(e,{place:null,closing:!1}),this.town.layout.release(t),this.#h(e,i),this.#d(i)}#u(e){let{stage:t,layout:i,onLand:s}=this.town,r=i.land().filter(o=>!this.plots.has(o.index));for(let o of r){let a=new Kn(t);a.group.position.set(o.x,e?-Ef:0,o.z),t.scene.add(a.group),t.around.addLand(o,o.outline?Ns(o.outline):this.edge);for(let c of o.crossings??[])t.around.addBridge(o,c);let l={cell:o,scenery:a,place:null,closing:!1,depth:e?1:0};this.plots.set(o.index,l),this.#h(l,0)}return r.length&&s(),r.length>0}#d(e){if(this.#n)return;let t=this.town.layout.bridges();for(let i of this.plots.values())this.#e.get(i.cell.index)!==t.get(i.cell.index)&&this.#h(i,e)}#m(e){let{keepsakes:t}=this.town.ledger;if(t!==this.#t){this.#t=t;for(let i of this.town.layout.centers??[0])this.#h(this.plots.get(i),e)}}#f({rule:e}){let{gone:t}=this.town.ledger.rules;return e.keeps?{...t,shows:["hall"]}:t}#h(e,t,{tumble:i=!1,bare:s=!1}={}){if(this.#n)return;let{architect:r,layout:o,ledger:a,onDraw:l}=this.town,{cell:c,place:h,closing:d}=e,u=o.bridges().get(c.index);this.#e.set(c.index,u);let p=r.plot(c,{place:h&&d?{...h,rule:this.#f(h),crew:[]}:h??void 0,bare:s,bridge:u,keepsakes:this.#t,done:a.done});e.scenery.show(p,{seconds:t,tumble:i}),l()}};function U_(){let n="",e=[];return t=>{let i=(n+t).split(/\r\n|\n|\r(?!$)/);n=i.pop()??"";let s=[];for(let r of i)r===""?(e.length&&s.push(e.join(`
`)),e=[]):r.startsWith("data:")?e.push(r.slice(r[5]===" "?6:5)):/^\s*[[{]/.test(r)&&s.push(r);return s}}function Cf(n,{onMessage:e,onOpen:t,headers:i}){let s=new URL(n,location.href),r=1e3,o=!1,a=!0,l=()=>{},c,h=()=>{r=1e3,a&&t(),a=!1},d=()=>{o||(a=!0,c=setTimeout(x,r*(.8+Math.random()*.4)),r=Math.min(3e4,r*2))},u=()=>{let v=new WebSocket(s);v.onopen=h,v.onmessage=({data:m})=>typeof m=="string"&&e(m),v.onclose=d,l=()=>v.close()},p=async()=>{let v=new AbortController;l=()=>v.abort();try{let m=await fetch(s,{headers:{accept:"text/event-stream, application/x-ndjson, application/json",...i},signal:v.signal,cache:"no-store"});if(!m.ok||!m.body)throw new Error(`${m.status}`);if(h(),m.headers.get("content-type")?.includes("application/json")){e(await m.text()),o||(c=setTimeout(x,5e3));return}let f=U_(),M=m.body.pipeThrough(new TextDecoderStream).getReader();for(let T=await M.read();!T.done;T=await M.read())f(T.value).forEach(e);f(`

`).forEach(e)}catch{}d()},x=()=>/^wss?:$/.test(s.protocol)?u():p();return x(),()=>{o=!0,clearTimeout(c),l()}}var O_=new Ue,B_=new D,z_=new D,Pf=new kt,G_=new en(0,0,0,"YXZ"),dl=class{#e=new Map;constructor(e){this.stage=e}learn(e,t,i=!0){let s=nl(t.pieces.filter(r=>r.layer==="solid"));this.#e.set(e,{mesh:this.#t(s,32,i),figures:new Set})}add(e,t={}){let i={kind:e,color:0,x:0,y:0,z:0,turn:0,tilt:0,size:1,...t};return this.#e.get(e)?.figures.add(i),i}remove(e){this.#e.get(e.kind)?.figures.delete(e)}update(){for(let e of this.#e.values()){if(e.figures.size>e.mesh.instanceMatrix.count){let{geometry:o,castShadow:a}=e.mesh;e.mesh.removeFromParent(),e.mesh.dispose(),e.mesh=this.#t(o,e.figures.size*2,a)}let{mesh:t,figures:i}=e,s=t.geometry.attributes.wearer,r=0;for(let{x:o,y:a,z:l,turn:c,tilt:h,size:d,color:u}of i)Pf.setFromEuler(G_.set(h,c,0)),t.setMatrixAt(r,O_.compose(B_.set(o,a,l),Pf,z_.setScalar(Math.max(d,.001)))),s.setX(r++,u);t.count=r,t.visible=r>0,t.instanceMatrix.needsUpdate=s.needsUpdate=!0}}#t(e,t,i){let{solid:s,depth:r}=this.stage.materials.settled;e.setAttribute("wearer",new Nn(new Float32Array(t),1));let o=new sr(e,s,t);return o.customDepthMaterial=r,o.castShadow=i,o.receiveShadow=!0,o.frustumCulled=!1,this.stage.scene.add(o),o}dispose(){for(let{mesh:e}of this.#e.values())e.removeFromParent(),e.geometry.dispose(),e.dispose();this.#e.clear()}};var fl=7,V_=215,k_=62,pl=class{#e=new Map;#t=1;constructor(e){this.element=xe("div",{class:"labels","aria-hidden":!0}),this.element.addEventListener("click",t=>{let i=t.target.closest("[data-id]")?.getAttribute("data-id");i&&e(i)})}show(e,t){let i=this.#e.get(e);if(!i){let a=[xe("b"),xe("span"),xe("i")],l=xe("div",{class:"label hidden","data-id":e},a[0],xe("p",{},a[1],a[2]));this.element.append(l),i={element:l,parts:a,text:t,said:"",spot:void 0,size:[0,0],shown:!1},this.#e.set(e,i)}let{element:s,parts:r}=i,o=JSON.stringify(t);o!==i.said&&(Object.assign(i,{text:t,said:o}),It(r[0],t.name),It(r[1],t.state),r[2].replaceChildren(...(t.crew??[]).slice(0,8).map(a=>{let l=xe("u");return l.style.background=a,l})),s.style.setProperty("--tone",t.color),s.classList.toggle("loud",!t.title&&t.urgency>=fl),s.classList.toggle("quiet",t.quiet??!1),s.classList.toggle("title",e===""||!!t.title),s.classList.toggle("calling",!!t.title&&t.color!==""),i.size=[0,0],this.#t=1)}hide(e){this.#e.get(e)?.element.remove(),this.#e.delete(e)}pick(e){for(let[t,{element:i}]of this.#e)i.classList.toggle("picked",t===e);this.#t=1}place(e,{room:t,width:i},s){this.element.style.setProperty("--room",`${Math.round(t)}px`),this.element.classList.toggle("small",t<V_);for(let[r,o]of this.#e){let a=o.spot=e(r);if(!a)continue;let l=o.size[0]/2+4;a[0]>-l&&a[0]<i+l&&(a[0]=Math.max(l,Math.min(i-l,a[0]))),o.element.style.transform=`translate(${a[0].toFixed(1)}px, ${a[1].toFixed(1)}px) translate(-50%, 0)`}this.#t+=s,this.#t>.4&&this.#n(t)}#n(e){this.#t=0;let t=[...this.#e.values()];for(let o of t)o.size[0]||(o.size=[o.element.offsetWidth,o.element.offsetHeight]);let i=(o,a,l,c)=>Math.abs(a.spot[o]-l.spot[o])>(a.size[o]+l.size[o])/2-c,s=({text:o,shown:a,element:l})=>o.urgency+(a?.5:0)+(l.classList.contains("picked")?100:0),r=[];for(let o of t.sort((a,l)=>s(l)-s(a))){let a=o.shown?6:0,l=e>k_||o.text.urgency>=fl||o.element.classList.contains("picked");o.shown=l&&o.spot!==void 0&&r.every(c=>i(0,o,c,a)||i(1,o,c,a)),o.shown&&r.push(o),o.element.classList.toggle("hidden",!o.shown)}}};var H_={planning:{label:"Planning",color:"planning",shows:["site","plan"],crew:"gather",urgency:1,level:0,keeps:!1},working:{label:"Working",color:"working",shows:["hall","works"],crew:"build",urgency:2,level:2,keeps:!1},reviewing:{label:"In review",color:"reviewing",shows:["hall","tower"],crew:"inspect",urgency:3,level:4,keeps:!1},waiting:{label:"Needs you",color:"waiting",shows:["hall","signal"],crew:"wait",urgency:9,level:0,keeps:!1},ready:{label:"Ready",color:"ready",shows:["hall","bunting"],crew:"cheer",urgency:4,level:5,keeps:!1},done:{label:"Done",color:"done",shows:["hall","flag"],crew:"rest",urgency:1,level:5,keeps:!0},failed:{label:"Failed",color:"failed",shows:["ruin"],crew:"rest",urgency:7,level:2,keeps:!1},gone:{label:"Clearing",color:"clearing",shows:["ruin"],crew:"rest",urgency:0,level:0,keeps:!1}};function Mh(n){let e=n.replace(/[_-]+/g," ").trim()||n;return e[0].toUpperCase()+e.slice(1)}function bh(...n){let e={...H_};for(let t of n)for(let[i,{like:s,...r}]of Object.entries(t??{})){let o=e[s??i]??e.working;e[i]={...o,label:Mh(i),...i in e&&!s?{label:o.label}:{},...r}}return e}var W_=new Set(["resting","idle","done","asleep","finished","stopped"]),X_=9,q_=24,$_=120,ml=class{places=new Map;stats=new Map;news=[];keepsakes=[];done=0;constructor(e,t=Date.now){this.rules=e,this.clock=t}apply(e,t=!1){let i=new Set;for(let s of e)if(s.type==="all"){let r=new Set(s.places.map(o=>o.id));for(let o of[...this.places.keys()])r.has(o)||this.#t({id:o},i);for(let o of s.places)this.#e(o,i,t)}else s.type==="place"?this.#e(s,i,t):s.type==="gone"?this.#t(s,i):s.type==="stat"?this.#n(s):s.type==="news"&&this.#o(s.text,s.place,s.state&&this.ruleFor(s.state).color);return i}ruleFor(e){return Object.hasOwn(this.rules,e)?this.rules[e]:{...this.rules.working,label:Mh(e)}}#e(e,t,i){let{type:s,crew:r,...o}=e,a=this.places.get(o.id),l=o.state??a?.state??"working",c=this.ruleFor(l),h="progress"in o?o.progress??void 0:a?.progress,d=h===void 0?Math.max(c.level,a?.level??0):c.level===5?5:1+Math.floor(h*4.99),u={name:o.id,note:"",facts:[],since:this.clock(),crew:[],...a,...o,state:l,rule:c,progress:h,level:d};r&&(u.crew=r.map(p=>({...p,awake:!W_.has(p.state??"")}))),a&&a.state!==l&&(u.since=this.clock()),this.places.set(u.id,u),a?.state!==l&&(i||this.#o(c.label.toLowerCase(),u.id,c.color),c.keeps&&this.#i(u)),(!a||If(a)!==If(u))&&t.add(u.id)}#t({id:e,state:t,name:i},s){let r=this.places.get(e);t&&this.ruleFor(t).keeps&&!r?.rule.keeps&&this.#i({id:e,name:i??r?.name??e}),r&&(this.places.delete(e),s.add(e))}#n({id:e,label:t,value:i,format:s,history:r}){let o=this.stats.get(e),a=r??o?.history??[],l=typeof i=="number"&&!r&&i!==a[a.length-1]?[...a,i].slice(-$_):a;this.stats.set(e,{id:e,value:i,history:l,label:t??o?.label??e,format:s??o?.format??"number"})}#i({id:e,name:t}){this.keepsakes.some(i=>i.id===e)||(this.done++,this.keepsakes=[{id:e,name:t},...this.keepsakes].slice(0,X_))}#o(e,t,i="muted"){this.news=[{text:e,place:t&&(this.places.get(t)?.name??t),color:i,at:this.clock()},...this.news].slice(0,q_)}},If=({state:n,level:e,crew:t,name:i})=>JSON.stringify([n,e,i,t.map(({id:s,role:r,awake:o})=>[s,r,o])]);var Ki=n=>typeof n=="object"&&n!==null&&!Array.isArray(n),Vs=n=>typeof n=="string"&&n!==""||Number.isFinite(n),Gt=(n,e=300)=>Vs(n)?String(n).slice(0,e):void 0,Lr=n=>Object.fromEntries(Object.entries(n).filter(([,e])=>e!==void 0));function Y_(n){if(!Array.isArray(n))return;let e=new Set;return n.slice(0,200).flatMap((t,i)=>{let s=Ki(t)?t:{name:t},r=Gt(s.name??s.id,120);if(!r)return[];let o=Gt(s.id,200)??r;return e.has(o)&&(o=`${o}#${i}`),e.add(o),[Lr({id:o,name:r,role:Gt(s.role,60),state:Gt(s.state,60),note:Gt(s.note)})]})}function Nf(n){if(!Ki(n)||!Vs(n.id))return"a place needs an id";let e=typeof n.progress=="number"&&Number.isFinite(n.progress)?xt(n.progress):void 0,t=Gt(n.link,2e3);return Lr({type:"place",id:String(n.id),name:Gt(n.name,200),state:Gt(n.state,60),progress:n.progress===null?null:e,note:n.note===null||n.note===""?"":Gt(n.note),crew:Y_(n.crew),link:t&&/^(https?:|\/|#|\.)/i.test(t)?t:void 0,facts:Ki(n.facts)?Object.entries(n.facts).filter(([,i])=>Vs(i)).slice(0,24).map(([i,s])=>[i.slice(0,60),String(s).slice(0,200)]):void 0})}function Df(n){if(!Ki(n)||!Vs(n.id))return"a stat needs an id";let e=Ki(n.value)?Object.entries(n.value).filter(([,i])=>Number.isFinite(i)&&i>=0).slice(0,12):void 0,t=e??(Vs(n.value)?n.value:void 0);return t===void 0||e&&!e.length?`the stat "${n.id}" needs a value`:Lr({type:"stat",id:String(n.id),label:Gt(n.label,80),value:t,format:Gt(n.format,20),history:Array.isArray(n.history)?n.history.filter(Number.isFinite).slice(-240):void 0})}function Ff(n){let e=Gt(Ki(n)?n.text:n,200);return e?Lr({type:"news",text:e,place:Gt(n.place,200),state:Gt(n.state,60)}):"news needs a text"}var Lf={place:Nf,stat:Df,news:Ff,gone:n=>Vs(n.id)?Lr({type:"gone",id:String(n.id),state:Gt(n.state,60),name:Gt(n.name,200)}):"a place that is gone needs an id"};function Uf(n){let e=[],t=[],i=o=>{typeof o=="string"?t.push(o):e.push(o)},s=o=>Array.isArray(o)?o:[],r=n;if(typeof r=="string")try{r=JSON.parse(r)}catch{return{messages:e,problems:["a message is not valid JSON"]}}for(let o of Array.isArray(r)?r:[r])if(!Ki(o))t.push("a message is not an object");else if(o.type==="town"){let a=s(o.places).map(Nf);a.filter(l=>typeof l=="string").forEach(i),Array.isArray(o.places)&&e.push({type:"all",places:a.filter(l=>typeof l!="string")}),s(o.stats).map(Df).forEach(i),s(o.news).map(Ff).forEach(i)}else Object.hasOwn(Lf,o.type)?i(Lf[o.type](o)):t.push(`there is no message of type "${String(o.type).slice(0,40)}"`);return{messages:e,problems:t}}var Of=`
:host {
  --size: var(--townlet-size, clamp(12px, 0.42cqw + 6.6px, 22px));
  display: grid;
  grid-template-rows: minmax(0, 1fr) auto;
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 320px;
  overflow: hidden;
  container-type: size;
  background: var(--haze);
  color: var(--ink);
  font-family: var(--townlet-font, ui-rounded, 'SF Pro Rounded', 'Nunito', system-ui, sans-serif);
  -webkit-font-smoothing: antialiased;
}
* { box-sizing: border-box; margin: 0; }
[hidden] { display: none !important; }
ul, ol { list-style: none; padding: 0; }
button { font: inherit; color: inherit; background: none; border: 0; padding: 0; cursor: pointer; }
:focus-visible { outline: 2px solid var(--glow); outline-offset: 2px; }
:host(.still) * { transition: none !important; animation: none !important; }

.stage { position: relative; min-height: 0; overflow: hidden; font-size: var(--size); touch-action: pan-y; cursor: grab; }
.stage:active { cursor: grabbing; }
canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.stage::after {
  content: ''; position: absolute; inset: 0; pointer-events: none;
  background: radial-gradient(120% 100% at 50% 46%, transparent 58%, rgb(0 8 20 / 0.34));
}
.sorry { position: absolute; inset: 0; display: grid; place-content: center; padding: 2em; text-align: center; background: var(--panel); }

.labels { position: absolute; inset: 0; z-index: 1; pointer-events: none; }
.label {
  position: absolute; left: 0; top: 0; max-width: max(13em, calc(var(--room) * 1.05));
  padding: 0.32em 0.7em 0.4em; border-radius: 0.6em; pointer-events: auto; cursor: pointer;
  background: color-mix(in srgb, var(--panel) 86%, transparent); color: var(--ink);
  line-height: 1.22; white-space: nowrap; transition: opacity 0.5s, background-color 0.8s, color 0.8s;
  will-change: transform; user-select: none;
}
.label b { display: block; font-weight: 650; overflow: hidden; text-overflow: ellipsis; }
.label p { display: flex; align-items: center; gap: 0.42em; font-size: 0.86em; opacity: 0.86; }
.label p::before { content: ''; flex: none; width: 0.6em; height: 0.6em; border-radius: 50%; background: var(--tone); }
.label i { display: flex; gap: 0.2em; margin-left: 0.15em; }
.label u { width: 0.5em; height: 0.5em; border-radius: 50%; }
.label.hidden { opacity: 0; pointer-events: none; }
.label.loud { background: var(--tone); color: #1a0f02; font-size: 1.12em; box-shadow: 0 0 0 0.22em color-mix(in srgb, var(--tone) 32%, transparent); }
.label.loud p { opacity: 1; font-weight: 600; }
.label.loud p::before { background: #1a0f02; }
.label.quiet { opacity: 0.72; }
.label.quiet.hidden { opacity: 0; }
.label.picked { outline: 2px solid var(--ink); outline-offset: 1px; z-index: 2; }
.label.title { background: none; text-align: center; font-size: 1.12em; cursor: default; paint-order: stroke fill; -webkit-text-stroke: 0.26em var(--panel); stroke-linejoin: round; }
.label.title p { justify-content: center; }
.label.title p::before, .label.title i { display: none; }
.labels.small .label { font-size: 0.86em; padding: 0.2em 0.55em 0.28em; max-width: max(8em, calc(var(--room) * 0.95)); }
.labels.small .label.loud { font-size: 0.96em; }
.label.title.calling { padding: 0.3em 0.75em 0.4em; border-radius: 0.5em; background: var(--tone); color: #1a0f02; -webkit-text-stroke: 0; z-index: 2; }
.label.title.calling p { opacity: 1; font-weight: 650; }
.labels.small .label:not(.loud, .picked, .title) p { display: none; }
.labels.small .label:not(.loud, .picked, .title) { border-left: 0.3em solid var(--tone); }

.board { position: relative; z-index: 2; background: var(--panel); font-size: var(--size); transition: background-color 1.5s, color 1.5s; min-width: 0; }
.figures { display: flex; flex-wrap: wrap; margin-left: -1px; }
.figures > div { flex: 1 1 0; min-width: min-content; padding: 0.85em 1.25em 0.8em; border: solid var(--line); border-width: 1px 0 0 1px; }
.figures > .charted { flex-grow: 1.75; }
h3 { font-size: 0.86em; font-weight: 500; color: var(--muted); display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 1; word-break: break-all; overflow: hidden; }
.figure { display: flex; gap: 1.1em; align-items: stretch; }
.figure p { display: flex; align-items: baseline; gap: 0.6em; margin-top: 0.1em; }
.figure strong, .bars b, .figure em { font-family: var(--townlet-digits, ui-monospace, 'SF Mono', 'Cascadia Mono', Menlo, Consolas, monospace); font-variant-numeric: tabular-nums; }
.figure strong { display: flex; font-size: 2.35em; font-weight: 600; line-height: 1.12; letter-spacing: -0.03em; color: var(--glow); }
.figure em { font-size: 0.86em; font-style: normal; white-space: nowrap; }
.up { color: var(--up); }
.down { color: var(--down); }
.digit { display: inline-block; height: 1.12em; overflow: hidden; }
.digit span { display: block; width: 1ch; white-space: normal; word-break: break-all; transform: translateY(calc(var(--n) * -10%)); transition: transform 1.1s cubic-bezier(0.2, 0.9, 0.25, 1); }
.chart { position: relative; flex: 1; min-width: 0; margin: 0.35em 0 0.1em; display: none; container-type: inline-size; }
.charted .chart { display: block; }
@container (max-width: 3em) { .chart > * { display: none; } }
.chart svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
.chart path { fill: none; stroke: var(--up); stroke-width: 2; vector-effect: non-scaling-stroke; stroke-linejoin: round; }
.chart .area { fill: color-mix(in srgb, var(--up) 17%, transparent); stroke: none; }
.chart u { position: absolute; right: -0.22em; width: 0.46em; height: 0.46em; margin-top: -0.23em; border-radius: 50%; background: var(--glow); }
.figures > .bars { flex-grow: 1.9; min-width: 13em; }
.bars ol { margin-top: 0.45em; display: grid; gap: 0.24em; }
.bars li { display: grid; grid-template-columns: minmax(4em, 34%) 1fr 2.6em; gap: 0.7em; align-items: center; font-size: 0.88em; line-height: 1.2; }
.bars li span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.bars i { height: 0.62em; border-radius: 0.2em; background: var(--up); transform-origin: left; transform: scaleX(var(--share)); transition: transform 1.2s cubic-bezier(0.2, 0.8, 0.3, 1); }
.bars b { text-align: right; font-weight: 500; }

.strip { display: flex; align-items: stretch; border-top: 1px solid var(--line); height: 2.5em; font-size: var(--size); background: color-mix(in srgb, var(--panel) 82%, #000); position: relative; z-index: 2; }
.ticker { position: relative; flex: 1; min-width: 0; overflow: hidden; }
.ticker div { position: absolute; left: 0; top: 0; height: 100%; display: flex; align-items: center; gap: 0.6em; white-space: nowrap; will-change: transform; }
.ticker b { font-weight: 600; }
.ticker b:empty { display: none; }
.ticker span { color: var(--tone); }
:host(.still) .ticker div { left: 1.25em; }
.strip button { padding: 0 1.1em; border-left: 1px solid var(--line); color: var(--muted); white-space: nowrap; transition: color 0.2s, background-color 0.2s; }
.strip button:hover, .strip button[aria-expanded='true'] { color: var(--ink); background: color-mix(in srgb, var(--ink) 9%, transparent); }
.strip button:focus-visible { outline-offset: -3px; }

.details {
  position: absolute; z-index: 3; top: 0.9em; right: 0.9em; bottom: 0.9em; width: min(25em, calc(100% - 1.8em)); font-size: calc(var(--size) * 1.02);
  display: flex; flex-direction: column; border-radius: 0.9em; overflow: hidden; cursor: default;
  background: var(--panel); box-shadow: 0 1em 3em rgb(0 8 20 / 0.4); animation: arrive 0.35s cubic-bezier(0.2, 0.9, 0.3, 1);
}
@keyframes arrive { from { opacity: 0; transform: translateX(1.5em); } }
.details header { position: relative; padding: 1em 1.2em 0.8em; border-bottom: 1px solid var(--line); }
h2 { font-size: 1.2em; font-weight: 650; }
.details header p, .empty { font-size: 0.9em; color: var(--muted); }
.empty { padding: 1.4em 1.2em; }
.finished { margin-top: auto; padding: 0.8em 1.2em 1em; border-top: 1px solid var(--line); font-size: 0.9em; color: var(--muted); }
.close { position: absolute; top: 0.55em; right: 0.6em; width: 1.7em; height: 1.7em; border-radius: 50%; font-size: 1.25em; line-height: 1; color: var(--muted); }
.close:hover { color: var(--ink); background: color-mix(in srgb, var(--ink) 10%, transparent); }
.details > ul { overflow-y: auto; padding: 0.4em; overscroll-behavior: contain; }
.details > ul > li { border-radius: 0.6em; }
.details > ul > li > button { display: grid; grid-template-columns: 1fr auto; gap: 0 0.8em; align-items: baseline; width: 100%; padding: 0.55em 0.8em; text-align: left; border-radius: 0.6em; }
.details > ul > li > button:hover { background: color-mix(in srgb, var(--ink) 7%, transparent); }
.details > ul > li > button:focus-visible { outline-offset: -2px; }
.details button b { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.details button span { font-size: 0.88em; color: var(--tone); white-space: nowrap; }
.details .bar { grid-column: 1 / -1; height: 3px; margin-top: 0.42em; border-radius: 2px; background: linear-gradient(90deg, var(--tone) calc(var(--progress) * 100%), var(--line) 0); }
.details li > div { padding: 0.1em 0.8em 0.9em; font-size: 0.94em; display: grid; gap: 0.6em; }
.details li ul { display: grid; gap: 0.3em; }
.details li ul li { display: grid; grid-template-columns: auto auto 1fr; gap: 0.55em; align-items: baseline; }
.details li ul u { width: 0.62em; height: 0.62em; border-radius: 50%; }
.details small { font-size: 0.9em; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.asleep { opacity: 0.6; }
dl { display: grid; gap: 0.2em; }
dl div { display: flex; justify-content: space-between; gap: 1em; }
dt { color: var(--muted); }
dd { font-variant-numeric: tabular-nums; }
.details a { color: var(--glow); justify-self: start; }

.said { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }

@container (max-width: 760px) {
  .figures > .figure { flex: 1 1 7.2em; padding: 0.55em 0.3em 0.55em 0.9em; }
  .figures > .bars { flex-basis: 100%; padding: 0.55em 0.9em; }
  .figure strong { font-size: 1.7em; }
  .figure .chart, .figure em { display: none; }
}
@container (max-width: 760px) and (max-height: 620px) {
  .figures > .bars { display: none; }
}
`;var Bf=.72,Z_=Math.PI/2,Sh=6.4,J_=8.4,K_=3.4,zf=9.5,Gf=5,wh=14,Ah=(n,e)=>[(n-e)/Math.SQRT2,(n+e)/Math.SQRT2],j_=(n,e)=>({x:(n+e)/Math.SQRT2,z:(e-n)/Math.SQRT2}),gl=(n,e,t,i)=>n+(e-n)*(1-Math.exp(-t/i)),xl=class{#e={across:0,near:0,size:18};#t={across:0,near:0,size:18};#n={across:0,near:0,zoom:1,idle:wh};#i={across:0,near:0,left:0};#o=1;aside=0;#s=null;#c=!1;#l=0;get#a(){return Bf+(Z_-Bf)*this.#l}fit(e,t,i){this.#o=t,i!==this.#l&&(this.#n.idle=0),this.#l=i;let[s,r]=[Math.sin(this.#a),K_*(1-i)],o=e.map(({x:d,z:u})=>Ah(d,u)),[a,l]=[Math.min(...o.map(([d])=>d))-Sh,Math.max(...o.map(([d])=>d))+Sh],[c,h]=[Math.min(...o.map(([,d])=>d))-Sh,Math.max(...o.map(([,d])=>d))+J_];this.#e={across:(a+l)/2,near:(c+h)/2-r/s/2,size:Math.max(12.5,((h-c)*s+r)/2+.6,(l-a)/2/t+.6)},this.#n.zoom=Math.min(this.#n.zoom,this.#e.size/Gf),this.#c||Object.assign(this.#t,this.#e),this.#c=!0}arrive(){this.#c=!1}glance({x:e,z:t}){let[i,s]=Ah(e,t);this.#i={across:i,near:s,left:7}}focus(e){if(!e)this.#s=null;else{let[t,i]=Ah(e.x,e.z);this.#s={across:t,near:i}}this.#n={across:0,near:0,zoom:e?this.#e.size/zf:1,idle:0}}drag(e,t,i){let s=this.#t.size*2/i,r=Math.sin(this.#a),o=this.#e.size*1.6,a=l=>Math.min(o,Math.max(-o,l));this.#n.across=a(this.#n.across-e*s),this.#n.near=a(this.#n.near-t*s/r),this.#n.idle=0,this.#t.across-=e*s,this.#t.near-=t*s/r}zoom(e){this.#n.zoom=Math.min(this.#e.size/Gf,Math.max(.6,this.#n.zoom*e)),this.#n.idle=0}tick(e,t,i,s=!1){let r=this.#n;r.idle+=e,r.idle>wh&&!this.#s&&(r.across=gl(r.across,0,e,2.5),r.near=gl(r.near,0,e,2.5),r.zoom=gl(r.zoom,1,e,2.5)),this.#i.left-=e;let{across:o,near:a,size:l}=this.#e;if(l/=r.zoom,this.#s){let u=xt((this.#e.size-l)/(this.#e.size-zf));o+=(this.#s.across-o)*u,a+=(this.#s.near-1.5*(1-this.#l)-a)*u,this.aside<.8&&(o+=this.aside*l*this.#o)}else this.#i.left>0&&!i&&!s&&(o+=(this.#i.across-o)*.14,a+=(this.#i.near-a)*.14,r.idle>wh&&(l*=.97));let c={across:o+r.across,near:a+r.near,size:l},h=i?.001:s?.26:this.#s||r.idle<1?.45:2.6;for(let u of["across","near","size"])this.#t[u]=gl(this.#t[u],c[u],e,h);let d=i?0:this.#t.size*.022;return{...j_(this.#t.across+Math.sin(t*.053)*d,this.#t.near+Math.sin(t*.037+2)*d),size:this.#t.size,turn:i?0:Math.sin(t*.031)*.09*(1-this.#l),steep:this.#a,above:this.#l}}};var Vf=1e3,Q_=4,ey=1.4,ty=700,ny=9.7,iy=10,sy=1/20;function ry(n,e={}){let t=typeof n=="string"?document.querySelector(n):n;if(!t)throw new TypeError(`Townlet: there is no element "${n}" to build a town in.`);return new Th(t,e)}var Th=class{#e;#t=xe("div",{class:"townlet"});#n=xe("div",{class:"stage"});#i=xe("div",{class:"said",role:"status"});#o=xe("p",{class:"sorry",hidden:!0},"This browser cannot draw the town, but the details have everything.");#s=null;#c=new Set;#l;#a;#r;#g=new Set;#u=new xl;#d;#m;#f;#h;#T;#D=new Set;#E=[];#F=new Set;#_="auto";#R="3d";#U=null;#C="auto";#y=!1;#P=!0;#v=0;#M=0;#b=0;#X=0;#O=0;#B=3;#z=performance.now()+Vf;#q=!1;#S=!0;#I=null;#L;#$={frames:0,late:0,most:2};#Y=0;#Z=matchMedia("(prefers-reduced-motion: reduce)");#J=matchMedia("(prefers-color-scheme: dark)");constructor(e,t){this.#e=t,this.#l=t.world??Os,this.#_=t.mode??"auto",this.#R=t.view??"3d",this.#C=t.motion??"auto",this.#v=this.#V?1:0,this.#M=this.#R==="2d"?1:0,this.#a=new ml(bh(this.#l.rules,t.rules)),this.#r=this.#l.layout?.(Yi)??new Yi(this.#l.shape),this.#oe();let i=this.#t.attachShadow({mode:"open"}),s=new CSSStyleSheet;s.replaceSync(Of),i.adoptedStyleSheets=[s],this.#d=new pl(r=>this.focus(r)),this.#f=new tl(this.#a,{css:(r,o)=>this.#x(r,o),onPick:r=>this.#ie(r),onClose:()=>this.details(!1)}),this.#h=xe("button",{type:"button","aria-expanded":"false","aria-controls":"townlet-details"},"Details"),this.#h.addEventListener("click",()=>this.details(!this.#f.open)),this.#T=xe("button",{type:"button"}),this.#T.addEventListener("click",()=>this.#y?this.resume():this.pause()),this.#m=new el(this.#a,r=>this.#x(r),[this.#T,this.#h]),this.#n.append(this.#o,this.#d.element,this.#f.element),i.append(this.#n,this.#i),t.board!==!1&&i.append(this.#m.element),e.append(this.#t),this.#K(),this.#se(),this.#w(),this.#A(),this.#O=requestAnimationFrame(this.#j)}set=e=>{this.apply({type:"town",places:e})};apply=e=>{let{messages:t,problems:i}=Uf(e);for(let l of i)this.#F.has(l)||this.#F.size>20||(this.#F.add(l),console.warn(`Townlet skipped a message: ${l}.`));if(!t.length)return;let s=t.some(({type:l})=>l==="all"),r=this.#G||!this.#P||performance.now()<this.#z||s&&!this.#q;s&&(this.#q=!0);let o=new Map([...this.#a.places].map(([l,c])=>[l,c.state])),a=this.#a.apply(t,r);for(let l of a){this.#s?.director.changed(l,r);let c=this.#a.places.get(l);!r&&c&&c.rule.urgency>=fl&&o.get(l)!==c.state&&It(this.#i,`${c.name}: ${c.rule.label}`)}r&&this.#u.arrive(),(s||performance.now()>this.#z)&&this.#r.forget(),this.#S=!0,this.#p(),this.#ae()};connect=(e,{headers:t}={})=>{let i=Cf(e,{headers:t,onMessage:this.apply,onOpen:()=>this.#z=performance.now()+Vf});return this.#g.add(i),()=>{this.#g.delete(i),i()}};setWorld=e=>{let t=this.#r.save();this.#l=e,this.#a.rules=bh(e.rules,this.#e.rules);for(let i of this.#a.places.values())i.rule=this.#a.ruleFor(i.state);for(let i of this.#r.titles?.keys()??[""])this.#d.hide(i);this.#r=e.layout?.(Yi)??new Yi(e.shape),this.#r.restore(t),this.#K(),this.#I&&this.#u.focus(this.#s?.director.plotOf(this.#I)?.cell??null),this.#r.forget(),this.#w()};setMode=e=>{this.#_=e,this.#w()};setView=e=>{this.#R=e,this.#p()};setMotion=e=>{this.#C=e,this.#A()};focus=e=>{e===null?this.details(!1):this.#a.places.has(e)&&this.details(!0,e)};frame=e=>{this.#f.open&&this.details(!1),this.#U=e,this.#u.focus(null),this.#p()};details=(e=!0,t=null)=>{let i=this.#f.open;this.#f.toggle(e,t),this.#h.setAttribute("aria-expanded",String(e)),i&&!e&&this.#h.focus({preventScroll:!0}),this.#p()};pause=()=>{this.#y=!0,this.#A()};resume=()=>{this.#y=!1,this.#A()};inspect=()=>{let{render:e,memory:t,programs:i}=this.#s?.stage.renderer.info??{};return{places:this.#a.places.size,waiting:(this.#s?.director.changes.length??0)+(this.#s?.director.clearing.length??0),drawCalls:e?.calls??0,triangles:e?.triangles??0,geometries:t?.geometries??0,textures:t?.textures??0,programs:i?.length??0,pixelRatio:this.#N}};advance=e=>{let t=Math.max(1,Math.ceil(e/sy)),i=e/t;for(let s=1;s<=t;s++){this.#Q(i,s===t);for(let r of this.#t.shadowRoot?.getAnimations()??[])r.currentTime=Number(r.currentTime)+i*1e3}};destroy=()=>{cancelAnimationFrame(this.#O);for(let e of this.#g)e();this.#g.clear(),this.#W();for(let e of[...this.#c,this.#s])e&&this.#k(e);this.#s=null,this.#t.remove()};get#G(){return this.#y||(this.#C==="auto"?this.#Z.matches:this.#C==="still")}get#N(){return Math.min(this.#$.most,devicePixelRatio)}get#V(){return this.#_==="clock"?new Date().getHours()<7||new Date().getHours()>=19:this.#_==="auto"?this.#J.matches:this.#_==="night"}#K(){let e=this.#s,t=xe("canvas",{"aria-hidden":"true"}),i;try{i=new ol(t,this.#l,this.#e.finish)}catch{e&&this.#k(e),this.#s=null,this.#o.hidden=!1;return}let s=this.#r.architect?.(Rr,i.palette)??new Rr(this.#l,i.palette),r=new dl(i);for(let l of[0,1,2])r.learn(`crew ${l}`,s.draw("worker",{role:"crew",index:l}));r.learn("reviewer",s.draw("worker",{role:"reviewer",index:0})),r.learn("clearer",s.draw("worker",{role:"clearer",index:0}));let o=new Ka(r,s,i.palette),a=new ul({stage:i,architect:s,figures:r,bits:o,layout:this.#r,ledger:this.#a,viewer:this.#u,onLand:()=>i.setReach(Math.max(...this.#r.land().map(({x:l,z:c})=>Math.hypot(l,c)))),onDraw:()=>this.#S=!0});this.#s={canvas:t,stage:i,figures:r,director:a},this.#n.prepend(t),i.setNight(Li(this.#v)),a.rehearse(),a.settleAll(),this.#ee(),i.storms.update(this.#E,1/0,!0),e&&(this.#c.add(e),this.#n.insertBefore(e.canvas,t)),t.animate([{opacity:0},{opacity:1}],{duration:ty,easing:"ease"}).onfinish=()=>{e&&this.#c.has(e)&&this.#k(e)},this.#p()}#k(e){this.#c.delete(e),e.director.dispose(),e.figures.dispose(),e.stage.dispose(),e.stage.renderer.forceContextLoss(),e.canvas.remove()}#j=e=>{this.#O=requestAnimationFrame(this.#j);let t=(e-this.#X)/1e3,i=1/(this.#e.fps??30);!this.#P||t<i*.92||(this.#X=e,this.#re(t,i),this.#Q(Math.min(t,.1)))};#Q(e,t=!0){let i=this.#G;if(this.#B-=e,i||(this.#b+=e),this.#S&&(this.#S=!1,this.#m.update(),this.#f.update(),this.#ee(),this.#ne()),this.#m.tick(this.#y?0:e),this.#f.tick(e),this.#s&&(!this.#s.stage.view.width||this.#Y!==devicePixelRatio)&&this.#H(),!this.#s||i&&this.#B<=0)return;let{stage:s,figures:r,director:o}=this.#s,a=this.#V?1:0;this.#v!==a&&(this.#v=i?a:xt(this.#v+Math.sign(a-this.#v)*(e/Q_)),s.setNight(Li(this.#v)));let l=this.#R==="2d"?1:0;if(this.#M=i?l:xt(this.#M+Math.sign(l-this.#M)*(e/ey)),o.tick(e,this.#b,i),r.update(),this.#u.fit(this.#U??this.#r.used,s.aspect,Li(this.#M)),this.#u.aside=this.#f.open?this.#f.element.offsetWidth/Math.max(1,s.view.width):0,s.aim(this.#u.tick(e,this.#b,i,!!this.#U)),s.storms.update(this.#E,i?1/0:e,i),!t||!s.view.width)return;s.render(this.#b),this.#e.onFrame?.(s);let{width:c,height:h}=s.view,d=ny*(1+s.framing.above*.5);this.#d.place(this.#te,{width:c,room:h/(s.framing.size*2)*d},e)}#te=e=>{let{stage:t,director:i}=this.#s,s=this.#r.titles?.get(e);if(s)return t.toScreen(s.x,0,s.z);let[r,o]=e===""?[i.plots.get(0),4.1]:[i.plotOf(e),3.2];return r&&t.toScreen(r.cell.x+o,0,r.cell.z+o)};#ee(){let e=i=>this.#s?.director.plotOf(i)?.cell,t=new Map;for(let i of this.#a.places.values()){if(!i.rule.storm)continue;let s=this.#r.partOf?.(i.id),r=s?.id??"";t.has(r)||t.set(r,{part:s,places:[]}),t.get(r)?.places.push(i)}this.#E=[...t].map(([i,{part:s,places:r}])=>{let o=r.filter(({id:x})=>e(x)),a=(o.length?o:r).reduce((x,v)=>v.rule.urgency>x.rule.urgency?v:x),l=e(a.id),{id:c,x:h,z:d,reach:u}=s??{id:a.id,x:l?.x??0,z:l?.z??0,reach:l?iy:0},p=new Map;for(let{rule:x}of r)p.set(x,(p.get(x)??0)+1);return{id:c,title:i,x:h,z:d,reach:u,color:a.rule.color,plot:l,said:[...p].sort(([x],[v])=>v.urgency-x.urgency).map(([x,v])=>x.storm?.(v)).join(" \xB7 ")}})}#ne(){let{places:e,rules:t,done:i}=this.#a,s=o=>{let a=this.#E.find(({title:l})=>l===o);return a&&{state:a.said,color:this.#x(a.color),urgency:10,title:!0}};if(this.#r.titles)for(let[o,{name:a,state:l}]of this.#r.titles)this.#d.show(o,{name:a,state:l,color:"",urgency:10,title:!0,...s(o)});else this.#d.show("",{name:this.#e.title??"Old Town",state:`${i} ${t.done.label.toLowerCase()}`,color:"",urgency:5,...s("")});let r=new Set(e.keys());for(let{place:o}of this.#s?.director.plots.values()??[])o&&r.add(o.id);for(let o of this.#D)r.has(o)||(this.#d.hide(o),this.#D.delete(o));for(let o of r){let a=e.get(o),l=a??this.#s?.director.plotOf(o)?.place;if(!l||this.#r.plotOf(o)===void 0)continue;let c=a?a.rule:t.gone;this.#D.add(o),this.#d.show(o,{name:l.name,state:c.label,color:this.#x(c.color),urgency:c.urgency,quiet:!a,crew:a?a.crew.flatMap(({awake:h},d)=>h?[this.#x("crew",d)]:[]):[]})}}#ie(e){if(e===this.#I)return;this.#I=e;let t=e===null?void 0:this.#s?.director.plotOf(e);this.#u.focus(t?.cell??null),this.#d.pick(e),this.#p();let i=e===null?void 0:this.#a.places.get(e);this.#e.onSelect?.(i?{id:i.id,name:i.name,state:i.state,progress:i.progress,note:i.note,link:i.link}:null)}#x(e,t=0){let i=this.#l,s=(this.#V&&e!=="crew"?i.night:i.day)[e]??e;return Array.isArray(s)?s[t%s.length]:s}#w(){let e=this.#t.style;for(let t of["panel","ink","muted","accent","haze"])e.setProperty(`--${t}`,this.#x(t));e.setProperty("--line","color-mix(in srgb, var(--ink) 13%, transparent)"),e.setProperty("--glow",`color-mix(in srgb, ${this.#x("light")} 45%, var(--ink))`),e.setProperty("--up",this.#x("working")),e.setProperty("--down",this.#x("failed")),this.#S=!0,this.#p()}#A(){let e=this.#G;this.#T.textContent=this.#y?"Resume":"Pause",this.#t.classList.toggle("still",e),this.#m.setStill(e),e&&this.#s?.director.settleAll(),this.#p()}#p(){this.#B=2.5}#se(){let e=(l,c,h,d={})=>{l.addEventListener(c,h,d),this.#g.add(()=>l.removeEventListener(c,h,d))};e(this.#J,"change",()=>this.#w()),e(this.#Z,"change",()=>this.#A());let t=!0,i=()=>{let l=t&&document.visibilityState==="visible";l!==this.#P&&(this.#P=l,this.#m.setRunning(l),l||this.#s?.director.settleAll(),this.#p())};e(document,"visibilitychange",i),e(window,"pagehide",()=>this.#L&&this.#W());let s=new IntersectionObserver(([l])=>{t=l.isIntersecting,i()});s.observe(this.#t);let r=new ResizeObserver(()=>{let l=this.#s?.stage.view;!l?.width||l.width===this.#n.clientWidth&&l.height===this.#n.clientHeight||(this.#H(),this.#s?.stage.render(this.#b))});r.observe(this.#n),this.#g.add(()=>{s.disconnect(),r.disconnect()});let o=setInterval(()=>this.#_==="clock"&&this.#w(),6e4);this.#g.add(()=>clearInterval(o));let a=null;e(this.#n,"pointerdown",l=>{l.button||!(l.target instanceof HTMLCanvasElement)||(a=[l.clientX,l.clientY],this.#n.setPointerCapture(l.pointerId))}),e(this.#n,"pointermove",l=>{a&&(this.#u.drag(l.clientX-a[0],l.clientY-a[1],this.#n.clientHeight),a=[l.clientX,l.clientY],this.#p())});for(let l of["pointerup","pointercancel"])e(this.#n,l,()=>a=null);e(this.#n,"wheel",l=>{let c=document.scrollingElement;c&&c.scrollHeight>c.clientHeight+1&&!l.ctrlKey||!(l.target instanceof HTMLCanvasElement)||(l.preventDefault(),this.#u.zoom(Math.exp(-l.deltaY*(l.ctrlKey?.01:.0016))),this.#p())},{passive:!1})}#H(){let{clientWidth:e,clientHeight:t}=this.#n;if(!this.#s||!e||!t)return;let i=this.#l.look.pixel;this.#Y=devicePixelRatio,this.#s.canvas.style.imageRendering=i?"pixelated":"",this.#s.stage.resize(e,t,i?1/i:this.#N),this.#p()}#re(e,t){let i=this.#$;i.frames++,e>t*1.6&&i.late++,!(i.frames<150)&&(i.late>75&&this.#N>.75&&(i.most=Math.max(.75,this.#N*.8),this.#H()),i.frames=i.late=0)}#oe(){if(this.#e.remember)try{let{plots:e,keepsakes:t,done:i}=JSON.parse(localStorage.getItem(`townlet:${this.#e.remember}`)??"{}");this.#r.restore(e),Array.isArray(t)&&(this.#a.keepsakes=t.filter(s=>typeof s?.id=="string").slice(0,9)),Number.isInteger(i)&&(this.#a.done=i)}catch{}}#ae(){this.#L??=setTimeout(()=>this.#W(),1e3)}#W(){if(clearTimeout(this.#L),this.#L=void 0,!!this.#e.remember)try{let{keepsakes:e,done:t}=this.#a;localStorage.setItem(`townlet:${this.#e.remember}`,JSON.stringify({plots:this.#r.save(),keepsakes:e,done:t}))}catch{}}};var vl=["Checkout","Search","Dark mode","Invoices","Login","Exports","Onboarding","Image resizing","Push alerts","Rate limits","Audit log","Maps","Price rules","Offline mode","Webhooks","Settings","Backups","Comments","Two-step sign-in","Release notes","Address book","Refunds","Video player","Status page","Translations","Shipping labels","Calendar sync","Error pages","Feature flags","Gift cards"],oy=["Ada","Lin","Max","Noor","Sol","Kit","Ivy","Bo","Remy","Uma","Theo","Pia","Juno","Ravi","Mika","Zoe"],kf=["Web","Platform","Mobile","Data"],Eh={planning:["Sketching the steps","Reading the ticket","Looking at how others do it"],working:["Writing the first version","Adding tests","Fixing an edge case","Moving the old data over","Cleaning up names","Making it faster"],reviewing:["Reading the change","Running the full test suite","Trying it on a phone","Checking the wording"],waiting:["Which plan should this use?","Can this go out on a Friday?","Is this the right wording?","Two designs. Pick one?"],ready:["Approved","All checks passed","Good to go"],done:["Shipped"],failed:["The build broke","A test keeps failing","Ran out of memory"]},ay=["Main is green again","Version 4.2 is out","Lunch is here","The nightly run took 9 minutes","New record: 14 shipped before noon"],Hf={planning:{stays:[12,26],next:["working"]},working:{stays:[30,80],next:["reviewing","reviewing","reviewing","reviewing","waiting","waiting","failed"]},reviewing:{stays:[18,40],next:["ready","ready","ready","working","waiting"]},waiting:{stays:[22,48],next:["working","working","reviewing"]},ready:{stays:[12,24],next:["done"]},done:{stays:[26,60],next:["gone"]},failed:{stays:[16,34],next:["working","gone"]}};function*Wf({seed:n="monday",size:e=12}={}){let t=Pt(n),i=(f,M)=>f+t()*(M-f),s=f=>f[Math.floor(t()*f.length)],r=new Map,o=0,a=0,l=31200,c=41.5,h={tests:[l],cost:[c]},d=(f,M)=>{f.state=M,f.note=s(Eh[M]);let[T,w]=Hf[M].stays;f.stays=i(T,w),M==="done"&&(f.crew=f.crew.slice(0,1))},u=f=>{let M=s(oy.filter(T=>!f.crew.some(w=>w.name===T)));f.crew=[...f.crew,{id:M,name:M,note:s(Eh.working)}]},p=(f="planning")=>{let M=new Set([...r.values()].map(E=>E.name)),T=vl.filter(E=>!M.has(E)),w={id:`job-${++o}`,name:T.length?s(T):`Task ${o}`,state:f,progress:0,note:"",crew:[],team:s(kf),stays:0};d(w,f);for(let E=i(1,4);E>0;E--)u(w);return r.set(w.id,w),w},x=({stays:f,team:M,...T})=>({...T,facts:{Team:M,Branch:T.name.toLowerCase().replace(/\W+/g,"-")}}),v=()=>{let f=Object.fromEntries(kf.map(M=>[M,0]));for(let{team:M,crew:T}of r.values())f[M]+=T.length;return[{type:"stat",id:"shipped",label:"Shipped today",value:a},{type:"stat",id:"tests",label:"Tests run",value:l,format:"compact",history:h.tests},{type:"stat",id:"cost",label:"Cost today",value:c,format:"USD",history:h.cost},{type:"stat",id:"teams",label:"Who is busy",value:f}]},m=Math.floor(t()*vl.length);for(;a<8;a++)yield{wait:0,message:{type:"gone",id:`job-${++o}`,name:vl[(m+a*7)%vl.length],state:"done"}};for(let f of["working","working","reviewing","waiting","ready","planning","working","done"]){if(r.size>=e)break;let M=p(f);M.progress={planning:0,done:1,ready:1,reviewing:.9}[f]??i(.15,.8),f==="done"&&a++}for(;r.size<e*.8;)p("working").progress=i(.1,.8);for(let f=0;f<40;f++)h.tests.unshift(h.tests[0]-i(120,760)),h.cost.unshift(Math.max(2,h.cost[0]-i(.3,1.5)));yield{wait:0,message:{type:"town",places:[...r.values()].map(x)}};for(let f of v())yield{wait:0,message:f};for(let f=1;;f++){let M=i(1.4,3.4),T=!1,w=b=>{let g={wait:T?0:M,message:b};return T=!0,g};for(let b of[...r.values()]){if(b.stays-=M,b.state==="working"&&(b.progress=Math.min(.96,b.progress+M/i(60,130))),b.stays>0)continue;let g=s(Hf[b.state].next);if(g==="gone"){r.delete(b.id),yield w({type:"gone",id:b.id});continue}g==="done"&&([b.progress,a]=[1,a+1]),d(b,g),yield w({type:"place",...x(b)}),g==="done"&&(yield w({type:"stat",id:"shipped",value:a}))}let E=s([...r.values()]);if(E?.state==="working"&&(t()<.3&&E.crew.length<5?u(E):t()<.12&&E.crew.length>1&&(E.crew=E.crew.slice(1)),E.note=s(Eh.working),yield w({type:"place",...x(E)})),r.size<e&&t()<.55&&(yield w({type:"place",...x(p())})),t()<.035&&(yield w({type:"news",text:s(ay)})),f%3===0){l+=Math.round(i(80,900)),c+=i(.1,.9),h.tests=[...h.tests,l].slice(-60),h.cost=[...h.cost,c].slice(-60);for(let b of v())yield w(b)}T||(yield w({type:"stat",id:"shipped",value:a}))}}function ly(n,{speed:e=1,...t}={}){let i=Wf(t),s,r=()=>{let{wait:o,message:a}=i.next().value;if(!o)return n.apply(a),r();s=setTimeout(()=>{n.apply(a),r()},o*1e3/e)};return r(),()=>clearTimeout(s)}var Qn=Math.PI/2,cy=-.85;function jn(n,e,[t,i,s],{busy:r,door:o=!1,shade:a=1}){n.group({at:e},()=>{n.box("wall",[t,i,s],[0,0,0],{round:.09,shade:a}),n.box("path",[t-.24,.05,s-.24],[0,i-.02,0]);for(let[l,c,h,d]of[[0,s/2-.09,t,.18],[t/2-.09,0,.18,s],[0,.09-s/2,t,.18],[.09-t/2,0,.18,s]])n.box("wall",[h,.2,d],[l,i-.05,c],{round:.05,shade:a*1.05});for(let l of["z","x"]){let[c,h]=l==="z"?[t,s/2]:[s,t/2],d=Math.max(1,Math.round(c/.85));n.group({turn:l==="z"?0:Qn},()=>{for(let u=0;u<d;u++){let p=(u-(d-1)/2)*(c/d);n.bar("beam",[p+.2,i-.3,h-.05],[p+.2,i-.3,h+.17],.09,{sides:6}),o&&l==="z"&&u===Math.floor(d/2)?(n.box("beam",[.6,.08,.12],[p,.74,h]),n.box("door",[.46,.74,.08],[p,0,h])):i>.7&&(n.box("stone",[.38,.06,.12],[p,i*.36-.05,h],{shade:1.1}),n.window([.26,.36],[p,i*.36,h],{lit:r}))}})}})}function Ni(n,[e,t,i],s,r="roof"){n.post("wall",[s*1.06,.2],[e,t,i],{sides:12,shade:1.05}),n.dome(r,[s,s*.92],[e,t+.2,i],{sides:12,detail:4}),n.post("ember",[.03,.34],[e,t+.18+s*.92,i],{sides:4}),n.ball("ember",.09,[e,t+.4+s*.92,i],{detail:0})}function Rh(n,e,t,i=0){n.group({at:e,turn:i,tilt:-.24},()=>{for(let s of[-.15,.15])n.bar("wood",[s,0,0],[s,t,0],.055);for(let s=.2;s<t-.1;s+=.25)n.bar("wood",[-.17,s,0],[.17,s,0],.04,{shade:1.12})})}function _l(n,e){n.group({scale:e,sway:.02},()=>{let t=n.random(.16,.34),i=[0,0,0];for(let s=1;s<=5;s++){let r=[t*(s/5)**2*2,s*.44,0];n.bar("trunk",i,r,.17-s*.013,{sides:6,shade:.95+s%2*.12}),i=r}for(let s=0;s<8;s++)n.group({at:i,turn:s/8*Math.PI*2,tilt:-.38},()=>{n.slab(`leaf.${s%2}`,[[-.05,0],[-.17,.42],[0,.98],[.17,.42],[.05,0]],.04),n.group({at:[0,0,.72],tilt:.75},()=>n.slab(`leaf.${s%2}`,[[-.13,0],[0,.62],[.13,0]],.035,[0,0,0],{shade:.9}))});for(let s of[-.09,.09])n.ball("trunk",.09,[i[0]+s,i[1]-.12,.09],{detail:0})})}function Ch(n,e){n.group({scale:e},()=>{let t=(i,s,r)=>{n.bar("leaf.1",i,s,r,{sides:7}),n.ball("leaf.1",r*.5,s,{shade:1.08})};t([0,0,0],[0,1.75,0],.34),t([0,.7,0],[.42,.78,0],.2),t([.42,.74,0],[.42,1.35,0],.22),n.chance(.7)&&(t([0,.95,0],[-.38,1.02,.05],.18),t([-.38,1,.05],[-.38,1.45,.05],.2)),n.ball("flower",.1,[0,1.94,0],{detail:0})})}function qf(n,e,t){for(let i=0;i<t;i++){let s=e*(1-i*.13)*n.random(.86,1.08);n.post(["soil","rock","stone"][i%3],[s,.3,s*.92],[n.random(-.06,.06),i*.29,n.random(-.06,.06)],{sides:7,turn:i*.7})}}var hy=[(n,e,t)=>{jn(n,[0,0,-.1],[2.9,1.15,2.4],{busy:t,door:!0}),e>=2&&jn(n,[-.95,0,1.45],[1.15,.85,.95],{busy:t,shade:.96}),e>=2&&jn(n,[-.2,1.1,-.35],[2.05,1,1.7],{busy:t,shade:1.03}),e>=3&&Rh(n,[.85,0,1.5],1.5),e>=3&&jn(n,[-.45,2.05,-.5],[1.35,.95,1.2],{busy:t}),e>=4&&jn(n,[1.15,1.1,-.65],[.95,.8,1],{busy:t,shade:.97}),e>=4&&Rh(n,[.45,1.1,.85],1.35),e>=5&&Ni(n,[-.45,2.98,-.5],.56),e>=5&&Ni(n,[1.15,1.88,-.65],.38,"roof.2")},(n,e,t)=>{n.post("wall",[1.42,1.35,1.34],[-.2,0,-.3],{sides:14}),n.post("stone",[1.47,.16],[-.2,0,-.3],{sides:14,shade:.94}),n.post("door",[1.37,.12],[-.2,1.05,-.3],{sides:14});for(let i of[-.35,.3,1.27,1.9])n.window([.28,.46],[Math.sin(i)*1.36-.2,.42,Math.cos(i)*1.36-.3],{turn:i,lit:t});n.box("beam",[.72,.95,.12],[.76,0,.66],{turn:Math.PI/4}),n.box("door",[.54,.84,.16],[.76,0,.66],{turn:Math.PI/4}),Ni(n,[-.2,1.3,-.3],1.2),e>=2&&jn(n,[-.75,0,1.4],[1.5,.95,.95],{busy:t}),e>=3&&Ni(n,[-.75,.9,1.4],.42,"roof.0"),e>=3&&jn(n,[1.45,0,-.75],[1,1.35,1.25],{busy:t,shade:.97}),e>=4&&Ni(n,[1.45,1.3,-.75],.44,"roof.2"),e>=4&&n.group({at:[-1.35,0,-1.15]},()=>{n.post("wall",[.4,3.3,.3],[0,0,0],{sides:9}),n.post("door",[.4,.12],[0,2.75,0],{sides:9})}),e>=5&&Ni(n,[-1.35,3.2,-1.15],.38,"roof.0"),e>=5&&n.post("beam",[.52,.09],[-1.35,3.2,-1.15],{sides:9})},(n,e,t)=>{let i=[1.7,2.5,3.3,4.1,4.8][e-1];jn(n,[.3,0,.5],[2.5,.95,1.5],{busy:t,door:!0}),n.group({at:[-.75,0,-.6]},()=>{n.box("wall",[1.3,i,1.3],[0,0,0],{round:.08,shade:1.02});for(let s=1.25;s<i-.5;s+=.8)n.window([.26,.38],[.15,s,.65],{lit:t}),n.window([.26,.38],[.65,s,-.15],{turn:Qn,lit:t});for(let s of[0,Qn])n.group({turn:s},()=>{for(let r of[-.4,0,.4])n.box("beam",[.22,.62,.05],[r,i-.86,.64]);n.bar("beam",[-.95,i-1.02,.42],[.95,i-1.02,.42],.08,{sides:6})});n.box("roof",[1.5,.14,1.5],[0,i-.02,0]),n.box("wall",[1.36,.16,1.36],[0,i+.1,0],{round:.05})}),e>=3&&jn(n,[1.05,.9,.3],[.95,.85,1],{busy:t,shade:.97}),e>=4&&jn(n,[1.15,0,-.95],[1.4,1.25,1.2],{busy:t}),e>=5&&Ni(n,[1.15,1.2,-.95],.5),e>=5&&Ni(n,[-.75,5.04,-.6],.42)}],Xf=[1.2,2,2.6,2.9,3],uy=[n=>Ch(n,n.random(.75,1.15)),n=>Ch(n,n.random(.6,.85)),n=>_l(n,n.random(.7,.95)),n=>qf(n,n.random(.4,.6),2+Math.floor(n.random(0,3))),n=>{for(let e=0;e<9;e++)n.group({turn:e*2.4},()=>n.cone(`leaf.${e%3}`,[.1,.75-e*.025],[0,0,.05],{sides:4,tilt:1.15-e*.11}))},n=>{for(let[e,t,i]of[[0,0,.32],[.45,.2,.22],[-.2,.42,.17]])n.ball("leaf",[i,i*.9,i],[e,i*.7,t]),n.ball("flower",i*.32,[e,i*1.62,t],{detail:0})}],dy=[n=>{n.post("meadow",[2,.05],[0,0,0],{sides:13}),n.post("stone",[1.5,.09],[0,0,0],{sides:13,shade:1.1}),n.post("pool",[1.32,.05],[0,.06,0],{sides:13});for(let[e,t,i]of[[-1.4,-.7,1.15],[1.1,-1.35,.9],[-1.25,.95,.8]])n.group({at:[e,0,t],turn:e*3},()=>_l(n,i));for(let e=0;e<6;e++)n.cone("leaf.2",[.06,.4],[Math.cos(e*.4+.2)*1.45,.04,Math.sin(e*.4+.2)*1.45],{sides:3})},n=>{for(let[e,t]of[[-1.25,6],[1.2,5]])n.group({at:[e,0,0]},()=>qf(n,.72,t));n.box("soil",[3,.42,.95],[0,1.66,0],{round:.16,lean:-.07}),n.box("rock",[2.5,.26,.85],[.05,2.04,0],{round:.1,lean:-.07}),n.group({at:[.1,0,.95]},()=>Ch(n,.6))},n=>{n.ball("meadow",[2.1,.32,1.4],[0,-.04,0]);for(let e=0;e<6;e++){let[t,i]=[e*.52-1.3,1-Math.abs(e-2.2)*.13];for(let s of[1,-1])n.bar("cloth.0",[t,.1,s*.62*i],[t,.85*i,s*.72*i],.1),n.bar("cloth.0",[t,.82*i,s*.72*i],[t,1.25*i,s*.2],.09)}n.bar("cloth.0",[-1.55,1.05,0],[1.6,.85,0],.13,{sides:6}),n.ball("cloth.0",[.42,.3,.3],[2,.36,.1],{detail:1});for(let e of[1,-1])n.cone("cloth.0",[.08,.6],[1.9,.52,e*.2],{sides:5,tilt:e*.9})},n=>{n.box("wood",[1.1,.26,.45],[-1.5,0,.9],{turn:.5}),n.box("crop",[.96,.08,.32],[-1.5,.23,.9],{turn:.5});for(let[e,t,i,s]of[[.2,-.5,1,.6],[.4,1,.8,2.4]])n.moving({at:[e,0,t],scale:i,turn:s},r=>{r.ball("camel",[.36,.36,.62],[0,.98,0]),r.ball("camel",[.24,.3,.26],[0,1.32,-.05],{detail:1,shade:1.06}),r.box("roof.1",[.7,.1,.42],[0,1.2,.02],{shade:1.05}),r.bar("camel",[0,1.05,.5],[0,1.62,.92],.17,{sides:6}),r.ball("camel",[.13,.14,.25],[0,1.68,1.04],{detail:1,shade:1.08});for(let[o,a]of[[-.18,.36],[.18,.36],[-.18,-.36],[.18,-.36]])r.bar("camel",[o,.8,a],[o,0,a],.1,{shade:.9})},(r,o)=>{r.position.z=Math.sin(o*.13)*.5,r.position.y=Math.abs(Math.sin(o*1.6))*.03,r.rotation.y=Math.sin(o*.09)*.5});n.group({at:[1.6,0,-1.1]},()=>_l(n,1))}],fy=Ji({id:"mesa",shape:"round",around:"land",air:{day:"dust",night:"sparks"},travel:{wagon:"road",roamer:"air"},light:{from:[-.62,.66,.5],sun:1.18,sky:1.08},day:{ground:"#ecc689",meadow:"#f5d7a0",soil:"#c2643f",rock:"#dd8f5f",stone:"#d8ab80",sand:"#f0c48a",path:"#f9e5c0",shallow:"#f1c891",water:"#e8ae74",deep:"#d18a5a",foam:"#ffffff",pool:"#3fc1b8",leaf:["#6fa157","#4c8f6b","#9fae58"],trunk:"#8f5f3f",crop:"#f0c75c",flower:["#ff6f8f","#ffffff","#ffc94a"],wall:"#fae3bd",beam:"#74452e",wood:"#a9683c",door:"#238f8d",glass:"#54453f",camel:"#c98f56",roof:["#2aa198","#d6553a","#eba336","#5870b5"],accent:"#2aa198",cloth:["#fff3dc","#ffbf94","#a6ddd3"],haze:"#fbdcb0",panel:"#3b1d1b",smoke:"#fff2df",sun:"#ffeccb",sky:"#fbe9d6"},night:{ground:"#54486a",meadow:"#5e5174",soil:"#4a2f4f",rock:"#5c4164",stone:"#6a5677",sand:"#5a4c70",path:"#75658a",shallow:"#4d4166",water:"#3f3459",deep:"#2a2447",pool:"#1f6f86",leaf:["#33594f","#28504f","#4c5f4d"],wall:"#9a86a6",glass:"#2a2036",camel:"#75597a",cloth:["#a99ab8","#a27f95","#7c9db0"],roof:["#23707f","#8a4256","#93694f","#44508c"],haze:"#231d3f",panel:"#1b1430",smoke:"#8a7fa6",sky:"#8f9aff"},parts:{ground(n,{wild:e}){n.tile("sand",.34,-1.12,{grow:.55,round:.3}),["soil","rock","soil","stone","soil"].forEach((t,i)=>{n.tile(t,.19,-.98+i*.17,{grow:[.2,.1,.16,.03,.09][i],turn:i*.13,shade:i===4?.88:1})}),n.tile("ground",.18,-.18,{grow:.14,round:.09});for(let t=0;t<6;t++){let[i,s]=[n.random(0,6.28),n.random(1,3.9)];n.post("meadow",[n.random(.5,1.15),.02],[Math.cos(i)*s,0,Math.sin(i)*s],{sides:9,turn:i})}for(let t=0;t<9;t++){let[i,s]=[n.random(0,6.28),n.random(2.8,4.6)];n.ball("rock",n.random(.06,.14),[Math.cos(i)*s,.02,Math.sin(i)*s],{detail:0})}if(!e){n.post("path",[2.6,.04],[-.75,0,-.75],{sides:14}),n.post("path",[1.95,.045],[1.15,0,1.15],{sides:14,shade:1.02});for(let t=0;t<12;t++){let i=t/12*Math.PI*2;n.box(t%2?"roof":"stone",[.36,.055,.2],[1.25+Math.cos(i)*1.15,0,1.25+Math.sin(i)*1.15],{turn:-i,shade:1.05})}}},bridge(n,{length:e}){let t=Math.round((e+1.2)/.3),i=s=>.1-Math.sin(s*Math.PI)*.36;for(let s=0;s<t;s++){let r=(s+.5)/t;n.box("wood",[.95,.07,.2],[0,i(r),r*(e+1.2)-.6],{shade:.9+s%3*.08})}for(let s of[-.5,.5]){for(let r of[0,1])n.box("beam",[.13,.95,.13],[s,0,r*(e+1.2)-.6]);for(let r=0;r<6;r++){let o=a=>[s,i(a/6)+.68,a/6*(e+1.2)-.6];n.bar("crop",o(r),o(r+1),.045),r&&n.bar("crop",o(r),[s,i(r/6),o(r)[2]],.03)}}},wild(n,{room:e}){n.pick(e>1.6?dy:uy)(n)},landmark(n,{done:e}){n.post("path",[2.75,.06],[0,0,0],{sides:24}),n.post("stone",[2.05,.12],[0,0,0],{sides:24,shade:1.08}),n.post("pool",[1.55,.03],[0,.11,0],{sides:24}),n.box("soil",[1.35,.3,1.35],[0,.1,0],{round:.05}),n.box("wall",[1.05,.3,1.05],[0,.38,0],{round:.05});for(let t of[0,Qn])n.group({turn:t},()=>{n.box("door",[.5,.6,.05],[0,1.15,.36]),n.box("ember",[.16,.16,.06],[0,1.36,.37],{lit:!0})});n.post("wall",[.55,4.5,.34],[0,.66,0],{sides:4});for(let[t,i]of[[1,.555],[3.9,.415]])n.post("door",[i,.2,i-.01],[0,t,0],{sides:4});n.cone("ember",[.36,.62],[0,5.16,0],{sides:4,glow:.3});for(let t=0;t<12;t++){let i=t/12*Math.PI*2,s=t<e;n.box(s?"ember":"rock",[.42,.36,.24],[Math.cos(i)*2.38,.05,Math.sin(i)*2.38],{turn:Qn-i,round:.05,glow:s?.35:0})}n.light("light",6,[0,1.4,0],{strength:1.1,day:0}),n.light("ember",1.4,[0,5.4,0],{strength:.6,halo:1.2,day:.05})},keepsake(n){n.box("stone",[.82,.1,.82],[0,0,0],{round:.03}),n.box("wall",[.62,.48,.62],[0,.1,0],{round:.04}),n.dome("roof",[.33,.3],[0,.58,0],{sides:9}),n.ball("ember",.05,[0,.92,0],{detail:0}),n.box("door",[.2,.34,.05],[0,.1,.31],{lit:!0}),n.light("light",1.2,[.2,.3,.5],{strength:.6,day:0})},hall(n,{level:e,busy:t}){n.shade([5.2,5],[.2,.05,.2],.42),n.pick(hy)(n,e,t),n.group({at:[2.2,0,.9]},()=>_l(n,.85)),t&&(n.light("light",4.6,[.6,1,2.6],{strength:.85,day:0}),n.light("light",4.2,[2.7,1,0],{strength:.75,day:0}))},works(n,{level:e}){let t=Xf[e-1]+1.5;n.group({at:[1.9,0,-1.5],turn:-.5},()=>{for(let[i,s]of[[-.75,-.5],[.75,-.5],[0,.9]])n.bar("wood",[i,0,s],[0,t,0],.14,{sides:6});n.bar("beam",[-.48,t*.36,-.32],[.48,t*.36,-.32],.1),n.bar("wood",[0,t-.2,-1.2],[0,t+.35,2.6],.13,{sides:6}),n.box("stone",[.6,.5,.5],[0,t-.62,-1.15],{shade:.85}),n.moving({at:[0,t+.3,2.45]},i=>{i.bar("crop",[0,0,0],[0,-1,0],.035)},(i,s)=>{i.scale.y=t*.5+Math.sin(s*.36)*t*.3}),n.moving({at:[0,t+.3,2.45]},i=>{i.post("wood",[.24,.3,.34],[0,-.34,0],{sides:8});for(let s of[-.1,.1])i.box("soil",[.18,.12,.3],[s,-.1,0],{shade:1.2})},(i,s)=>{i.position.y=-(t*.5+Math.sin(s*.36)*t*.3),i.rotation.y=Math.sin(s*.6)*.4})});for(let[i,s,r]of[[-1.3,1.55,0],[.4,1.75,.1],[1.75,-.2,Qn]])Rh(n,[i,0,s+.25],Xf[e-1]+.3,r);for(let i=0;i<14;i++)n.box("soil",[.4,.16,.2],[1.9+i%3*.44,Math.floor(i/6)*.17,2+Math.floor(i/3)%2*.26],{shade:1.05+i%4*.08})},tower(n){n.shade([2.7,2.7],[0,.05,0],.4),n.box("soil",[1.6,.34,1.6],[0,0,0],{round:.1}),n.post("wall",[.92,2.9,.72],[0,.3,0],{sides:4});for(let e of[1.3,2.45])n.post("reviewing",[.96-e*.06,.26,.94-e*.06],[0,e,0],{sides:4,glow:.35});n.box("beam",[1.5,.12,1.5],[0,3.16,0]),n.box("wall",[1.36,.24,1.36],[0,3.26,0],{round:.05}),n.box("door",[.4,.72,.08],[.02,.32,.64]),n.window([.22,.34],[0,1.8,.56]),n.window([.22,.34],[.56,1.8,0],{turn:Qn}),n.light("reviewing",2.4,[0,3.9,0],{strength:.6,halo:1.3,day:.25}),n.moving({at:[0,3.5,0]},e=>{e.dome("reviewing",[.62,.6],[0,0,0],{sides:12,detail:4}),e.box("panel",[.2,.52,.5],[0,.12,.3]),e.bar("metal",[0,.3,.1],[0,.56,1.05],.26,{sides:9}),e.bar("ember",[0,.53,.94],[0,.58,1.1],.32,{sides:9}),e.ray("reviewing",[11,3.4],[0,.56,1],{tilt:.42,strength:1.5,day:.55})},(e,t)=>{e.rotation.y=t*.4})},signal(n){n.pulse("waiting",3.4,[0,.1,0]),["soil","rock","soil","stone","soil"].forEach((e,t)=>{n.post(e,[.82-t*.11,.36,.76-t*.1],[0,t*.34,0],{sides:7,turn:t*.5})}),n.post("metal",[.34,.34,.62],[0,1.7,0],{sides:9,shade:.55}),n.fire([0,1.92,0],1.6),n.light("light",9,[0,2.3,0],{strength:1.1,day:.25,flicker:.12}),n.smoke("waiting",[0,3,0],{size:.56,height:6.2,count:10,speed:.08,glow:.4})},bunting(n){let e=[[-2.1,0,2.6],[.4,0,3.1],[2.9,0,2.5],[3,0,.1]];e.forEach(([t,,i],s)=>{n.bar("beam",[t,0,i],[t,2.3,i],.1,{sides:6}),n.group({at:[t,2.55,i],turn:Math.PI/4},()=>{n.post("ready",[.24,.07],[0,0,0],{sides:12,tilt:Qn,glow:.8});for(let o=0;o<8;o++)n.group({lean:o/8*Math.PI*2},()=>n.cone("ready",[.07,.2],[0,.26,.03],{sides:4,glow:.6}))}),n.light("ready",2.3,[t,2.4,i],{strength:.75,halo:.9,day:.05});let r=e[s+1];if(r){for(let o=1;o<=5;o++){let a=o/6,l=[t+(r[0]-t)*a,2.1-Math.sin(a*Math.PI)*.4,i+(r[2]-i)*a];n.group({at:l,sway:.12},()=>{n.ball(`crew.${(s*5+o)%6}`,[.12,.16,.12],[0,-.16,0],{detail:1,glow:.45}),n.post("ember",[.05,.05],[0,0,0],{sides:5})})}for(let o=0;o<6;o++){let a=l=>[t+(r[0]-t)*l,2.12-Math.sin(l*Math.PI)*.4,i+(r[2]-i)*l];n.bar("beam",a(o/6),a((o+1)/6),.03)}}}),n.light("ready",4.4,[.4,1,3.1],{strength:.6,day:.05})},flag(n){n.post("soil",[.55,.26,.46],[2.1,0,2.1],{sides:8}),n.bar("wood",[2.1,.2,2.1],[2.1,4.5,2.1],.12,{sides:6}),n.ball("ember",.16,[2.1,4.6,2.1],{detail:0,glow:.5}),n.flag("done",[.95,2.5],[2.1,1.85,2.1],{turn:Math.PI/4}),n.flag("done",[.95,.24],[2.1,1.6,2.1],{turn:Math.PI/4,shade:.75}),n.light("done",3,[2.1,2,2.1],{strength:.4,day:0});for(let e=0;e<5;e++)n.spun(`roof.${e%4}`,[[.1,0],[.19,.16],[.1,.3],[.13,.36]],[2.1+Math.cos(e*1.1)*.75,0,2.1+Math.sin(e*1.1)*.75],{sides:8})},ruin(n,{level:e}){let t=.55+e*.2;n.shade([4.8,4.4],[.1,.05,.1],.45),n.ball("meadow",[2.1,.5,1.5],[-.5,-.1,-.3]),n.ball("ground",[1.5,.36,1.2],[.9,-.06,.7],{shade:1.04});for(let[i,s,r,o,a,l]of[[-1.3,-1,.75,.3,1.6,.05],[-.45,-1.05,.85,.3,1.1,0],[.75,-1,.9,.3,.8,-.08],[-1.45,0,.3,1.1,1,.08],[1.35,-.3,.3,.8,1.05,-.1],[.4,1.05,.95,.3,.55,.12]])n.box("wall",[r,a*t,o],[i,0,s],{round:.08,shade:.86,lean:l});n.bar("beam",[-1.3,.2,.8],[.2,1.2*t,-.9],.12,{sides:6}),n.bar("beam",[.6,.15,1],[1.2,1*t,-.7],.11,{sides:6});for(let i=0;i<12;i++){let s=n.random(.14,.34);n.box(i%3?"wall":"roof",[s,s*.7,s],[n.random(-1.4,1.8),n.random(.08,.26),n.random(-.7,1.7)],{turn:i,tilt:.4,shade:.85})}n.smoke("smoke",[-.2,.4,-.2],{size:.3,height:2.6,count:4,speed:.08});for(let[i,s]of[[2.1,1.3],[1.5,2.1],[.5,2.5]])n.bar("wood",[i,0,s],[i,.75,s],.07),n.box("failed",[.2,.2,.05],[i,.62,s],{turn:Math.PI/4,glow:.3});n.bar("failed",[2.1,.45,1.3],[1.5,.45,2.1],.05),n.bar("failed",[1.5,.45,2.1],[.5,.45,2.5],.05)},home(n,{index:e,awake:t}){if(n.shade([1.7,1.7],[0,.05,0],.32),e%3===1)n.dome("wall",[.6,.86],[0,0,0],{sides:11,detail:4}),n.post("crew",[.585,.13,.55],[0,.32,0],{sides:11}),n.box("beam",[.3,.44,.1],[0,0,.54],{lit:t?"light":!1}),n.post("crew",[.14,.12,.09],[0,.82,0],{sides:8});else{n.box("crew",[1,.035,.85],[0,0,.05],{shade:.78});for(let[i,s]of[[-.52,.46],[.52,.46],[-.52,-.44],[.52,-.44]])n.bar("wood",[i,0,s],[i,.78,s],.05);n.hip("crew",[1.24,.34,1.12],[0,.76,0],{ridge:.45}),n.box("crew",[1.16,.1,1.04],[0,.68,0],{shade:.9}),n.box("cloth.0",[1,.6,.04],[0,.1,-.42]),n.ball("cloth.1",[.2,.09,.12],[-.22,.12,0]),n.spun("roof.1",[[.07,0],[.13,.1],[.07,.2],[.09,.24]],[.3,.03,.1],{sides:7})}n.bar("beam",[.68,0,.5],[.68,.6,.5],.05),n.ball("light",.09,[.68,.66,.5],{detail:0,lit:t}),t&&n.light("light",1.7,[.3,.5,.6],{strength:.9,halo:.42,day:0})},worker(n,{role:e,index:t}){let i=e==="clearer"?"vest":e==="reviewer"?"cloth.0":"crew";n.post(i,[.22,.56,.11],[0,0,0],{sides:8}),n.post(e==="crew"?"cloth.0":"ember",[.175,.06,.165],[0,.25,0],{sides:8}),n.ball("skin",.15,[0,.68,0],{detail:1});for(let r of[-1,1])n.bar(i,[r*.12,.5,0],[r*.22,.28,.12],.09,{shade:.9});let s=e==="clearer"?"helmet":e==="reviewer"?"reviewing":t===1?"hat":"cloth.0";e==="crew"&&t===1?n.cone(s,[.32,.2],[0,.76,0],{sides:9}):(n.dome(s,[.175,.17],[0,.7,-.01],{sides:8}),n.box(s,[.26,.24,.06],[0,.5,-.14],{shade:.92})),e==="clearer"?n.bar("wood",[.26,.05,.12],[.26,.95,.05],.045).box("metal",[.3,.08,.06],[.26,.9,.05]):e==="reviewer"?n.bar("metal",[.2,.5,.12],[.1,.72,.36],.07,{sides:6}):t===0?n.spun("roof.1",[[.08,0],[.14,.1],[.07,.22],[.09,.26]],[0,.86,0],{sides:7}):t===2&&n.box("soil",[.26,.18,.18],[0,.3,.22],{shade:1.2})},wagon(n,{cargo:e}){n.group({at:[0,cy,0]},()=>{for(let t of[-.55,.55])for(let i of[-.95,.75])n.post("beam",[.32,.12],[t+.06,.32,i],{sides:12,lean:Qn}),n.post("ember",[.1,.16],[t+.08,.32,i],{sides:6,lean:Qn});n.box("vest",[.98,.16,2.4],[0,.4,-.1]);for(let t of[-.46,.46])n.box("wood",[.07,.3,1.5],[t,.54,.32]);for(let[t,i]of[[-.4,-.55],[.4,-.55],[-.4,-1.2],[.4,-1.2]])n.bar("wood",[t,.5,i],[t,1.35,i],.05);if(n.hip("vest",[1.05,.26,.95],[0,1.32,-.88],{ridge:.5}),n.box("wood",[.8,.3,.24],[0,.54,-1.1]),n.ball("waiting",.1,[0,1.62,-.88],{detail:0,glow:1,blink:.8}),n.light("waiting",2.2,[0,.9,0],{strength:.6,halo:.6,day:.2}),e==="rubble")for(let t=0;t<11;t++){let i=n.random(.2,.36);n.box(["wall","soil","beam","roof"][t%4],[i,i*.7,i],[n.random(-.3,.3),.56+(t>6?.18:0),n.random(-.3,.9)],{turn:t,tilt:.3})}else if(e==="keepsake")n.group({at:[0,.56,.35]},()=>n.part("keepsake"));else for(let[t,i]of[[-.2,.1],[.18,.55]])n.spun("roof.1",[[.12,0],[.22,.2],[.1,.42],[.14,.5]],[t,.56,i],{sides:8})})},roamer(n,{index:e}){let t=[[.28,0],[.86,.72],[1.22,1.45],[1.3,2.05],[1.08,2.7],[.62,3.12],[.001,3.28]];for(let i=0;i<t.length-1;i++)n.spun(i%2?`roof.${e%4}`:"cloth.0",[t[i],t[i+1]],[0,1.4,0],{sides:14});n.box("wood",[.52,.42,.52],[0,0,0],{round:.04}),n.box("beam",[.6,.08,.6],[0,.4,0]);for(let[i,s]of[[-.24,.24],[.24,.24],[-.24,-.24],[.24,-.24]])n.bar("beam",[i,.44,s],[i*1.1,1.46,s*1.1],.03);n.ball("skin",.12,[.05,.62,.05]),n.cone("hat",[.17,.14],[.05,.7,.05]),n.cone("flame",[.09,.34],[0,1.12,0],{sides:5,glow:1}),n.light("flame",3,[0,1.3,0],{strength:.6,halo:1.3,day:.05,flicker:.15})}}});var Ih=Math.PI/2,$f=-.85;function Di(n,e,[t,i,s],r="chip"){n.group({at:e},()=>{n.box(r,[t,i,s],[0,0,0],{round:.05});for(let[o,a,l]of[[0,t,s/2],[Ih,s,t/2]]){let c=Math.max(2,Math.round(a/.32));n.group({turn:o},()=>{for(let h=0;h<c;h++)n.box("metal",[.12,i*.55,.14],[(h-(c-1)/2)*(a/c),0,l+.05])})}})}function yl(n,e,[t,i],s,r){n.group({at:e},()=>{n.box("metal",[t+.14,.14,i+.14],[0,0,0],{shade:.8});for(let o=0;o<s;o++){let a=.14+o*.5;n.box("wall",[t,.44,i],[0,a,0],{round:.04}),n.box("chip",[t-.1,.07,i-.1],[0,a+.43,0]);for(let[l,c,h]of[[0,t,i/2],[Ih,i,t/2]])n.group({at:[0,a,0],turn:l},()=>{n.box("glass",[c-.3,.2,.03],[-.06,.12,h],{lit:r?"trace":!1});for(let d=0;d<2;d++)n.box(r?["working","reviewing","ready"][Math.floor(n.random(0,3))]:"chip",[.07,.07,.04],[c/2-.12,.11+d*.13,h],r?{glow:1,blink:n.random(.3,1.3)}:{})})}n.box("roof",[t+.06,.1,i+.06],[0,.14+s*.5,0],{round:.03})})}function Ph(n,e,t,i,s){n.group({at:e},()=>{for(let r=0;r<7;r++)n.box("metal",[.09,i,t],[(r/6-.5)*(t-.09),0,0],{shade:.95+r%2*.12});n.box("roof",[t+.08,.2,t+.08],[0,i,0],{round:.05}),n.post("chip",[t*.42,.03],[0,i+.19,0],{sides:16}),n.moving({at:[0,i+.22,0]},r=>{r.post("trace",[t*.1,.06],[0,0,0],{sides:8,glow:s?.7:0});for(let o=0;o<5;o++)r.group({turn:o/5*Math.PI*2},()=>r.box("wall",[t*.17,.025,t*.3],[0,.01,t*.23],{lean:.35}))},(r,o)=>{r.rotation.y=s?o*5:.4})})}function fi(n,[e,t,i],s,r,o="roof"){n.post("chip",[s*1.08,.07],[e,t,i],{sides:12}),n.post(o,[s,r],[e,t+.05,i],{sides:12}),n.post("metal",[s*.9,.03],[e,t+.05+r,i],{sides:12,shade:1.15}),n.box("chip",[s*1.1,.012,.03],[e,t+.08+r,i])}var py=[(n,e,t)=>{Di(n,[0,0,0],[3.1,.26,2.9]),yl(n,[-.65,.24,-.6],[1.35,1.25],e+1,t),e>=2&&yl(n,[.85,.24,-.5],[1.2,1.1],e,t),e>=3&&yl(n,[-.55,.24,.85],[1.3,.95],e-2,t),e>=4&&Ph(n,[.9,.24,.85],1.05,.55,t),e>=5&&(n.bar("metal",[-.65,3.4,-.6],[-.65,4.7,-.6],.06),n.ring("trace",[.36,.05],[-.65,4.1,-.6],{glow:.8}),n.ring("trace",[.22,.05],[-.65,4.45,-.6],{glow:.8}))},(n,e,t)=>{Di(n,[0,0,0],[3.2,.3,3]),n.box("trace",[2.4,.03,2.2],[0,.3,0],{glow:t?.5:0}),n.box("metal",[2.1,.12,1.9],[0,.31,0]),Ph(n,[-.2,.42,-.2],1.75,.6+e*.42,t),e>=2&&fi(n,[1.25,.28,.95],.27,.85),e>=3&&fi(n,[.55,.28,1.15],.27,1.05,"roof.1"),e>=3&&fi(n,[-.15,.28,1.15],.27,.8,"roof.2"),e>=4&&yl(n,[1.2,.28,-.7],[.8,1.2],4,t),e>=5&&n.group({at:[-.2,.42+.6+5*.42+.3,-.2]},()=>{for(let[i,s]of[[-.8,.8],[.8,.8],[.8,-.8],[-.8,-.8]])n.bar("metal",[i,0,s],[i*.55,.95,s*.55],.06);n.box("wall",[1.15,.24,1.15],[0,.9,0],{round:.05}),n.dome("trace",[.42,.42],[0,1.12,0],{sides:14,detail:4,glow:t?.55:0})})},(n,e,t)=>{Di(n,[0,0,0],[3.1,.24,2.9]);for(let i=0;i<e+1;i++){let s=i*.44-1.2,r=1.25+i*7%4*.42;n.box("chip",[.24,.24,2.2],[s,.22,-.2],{shade:1.25}),n.box("roof",[.1,r,2.05],[s,.4,-.2]),n.box("ember",[.12,.09,1.95],[s,.4,-.2]);for(let o=0;o<3;o++)n.box("chip",[.07,r*.5,.46],[s+.08,.6,o*.62-.82]),n.box(t?"trace":"glass",[.02,.07,.3],[s+.13,.6+r*.36,o*.62-.82],t?{glow:1,blink:.25+(i+o)%4*.17}:{});n.box(t?"trace":"metal",[.12,.05,2.05],[s,.38+r,-.2],{glow:t?.7:0})}e>=3&&fi(n,[.95,.22,1.15],.24,.7,"roof.2"),e>=4&&fi(n,[.3,.22,1.2],.24,.9,"roof.3"),e>=5&&Ph(n,[1.1,1.35+.9,-.2],1,.3,t)}],my=[1.9,2.4,2.9,3.4,4],gy=[n=>fi(n,[0,0,0],.3,n.random(.7,1.2)),n=>{fi(n,[-.22,0,0],.22,.6),fi(n,[.28,0,.1],.22,.85,"roof.1")},n=>{for(let e of[-.68,.68])n.bar("metal",[e,0,0],[e,.36,0],.06);n.bar("metal",[-.68,.34,0],[.68,.34,0],.06),n.bar("sand",[-.45,.34,0],[.45,.34,0],.3,{sides:9}),["roof.1","chip","ember","roof.2"].forEach((e,t)=>n.bar(e,[t*.19-.3,.34,0],[t*.19-.23,.34,0],.32,{sides:9}))},n=>{let e=n.pick(["trace","roof.1","ember"]);for(let t of[-.08,.08])n.bar("metal",[t,0,0],[t,.36,0],.04);n.post(e,[.2,.3],[0,.36,0],{sides:10,lit:e}),n.dome(e,[.2,.2],[0,.66,0],{sides:10,lit:e}),n.light(e,1.5,[0,.5,0],{strength:.6,halo:.6,day:0})},n=>Di(n,[0,0,0],[.95,.24,.62])],xy=[n=>{n.box("chip",[2.6,.14,2.6],[0,0,0],{round:.05}),n.ring("soil",[.95,.62],[0,.42,0],{sides:22});for(let e=0;e<16;e++)n.group({turn:e/16*Math.PI*2},()=>n.box("ember",[.13,.66,.72],[0,.12,.97],{round:.1}))},n=>{n.box("chip",[2.9,.16,2.9],[0,0,0],{round:.05});for(let[e,t,i,s]of[[0,1.3,2.9,.3],[0,-1.3,2.9,.3],[1.3,0,.3,2.9],[-1.3,0,.3,2.9]])n.box("wall",[i,.34,s],[e,0,t],{round:.04});for(let e=0;e<49;e++)n.box("ember",[.12,.1,.12],[e%7*.32-.96,.15,Math.floor(e/7)*.32-.96],{shade:.9})},n=>{for(let e=0;e<6;e++)fi(n,[e%3*.85-.85,0,Math.floor(e/3)*.9-.45],.34,n.random(.8,1.6),`roof.${e%4}`)},n=>{n.box("wall",[2.5,.16,2.5],[0,0,0],{round:.05}),n.ring("metal",[1.05,.3],[0,.26,0],{sides:24}),n.post("chip",[.98,.03],[0,.15,0],{sides:20}),n.moving({at:[0,.3,0]},e=>{e.post("trace",[.24,.14],[0,0,0],{sides:12,lit:"trace"});for(let t=0;t<7;t++)e.group({turn:t/7*Math.PI*2},()=>e.box("wall",[.36,.03,.66],[0,.05,.56],{lean:.42}))},(e,t)=>{e.rotation.y=t*1.6})}],vy=Ji({id:"circuit",shape:"square",around:"grid",air:{day:"none",night:"sparks"},travel:{wagon:"road",roamer:"road"},light:{from:[-.5,.8,.56],sky:1.06},day:{ground:"#dfe9ee",meadow:"#eef4f7",soil:"#a9bcc9",rock:"#b9c7d2",stone:"#c9d5dd",sand:"#e6cfa6",path:"#f6fafc",shallow:"#9fd2e4",water:"#cfdee7",deep:"#b9ccd8",foam:"#1fa6d8",chip:"#2f3d52",wall:"#f7fafc",metal:"#9fb0be",wood:"#8fa3b5",beam:"#516379",door:"#0f8fc4",glass:"#54708a",trace:"#13a9e0",roof:["#16a5a3","#ef5da8","#f5a623","#6c63e0"],accent:"#13a9e0",leaf:["#22b573","#1d9e8a","#7ccf5f"],ember:"#f0b63f",cloth:["#ffffff","#ffd3e8","#c9efff"],helmet:"#f5b81f",skin:["#dfe7ee","#c8d4de","#f2f6f9"],haze:"#e4eef3",panel:"#1c2838",smoke:"#c5d3de"},night:{ground:"#132238",meadow:"#182b45",soil:"#0c1829",rock:"#1a2a42",stone:"#233755",sand:"#54506a",path:"#1b3150",shallow:"#1787b8",water:"#0a1526",deep:"#060c18",foam:"#7ff2ff",chip:"#0a1220",wall:"#3a4d6d",metal:"#3b5070",wood:"#30455f",beam:"#1d2b42",door:"#0f6f9c",glass:"#0d1a2c",trace:"#1edcff",roof:["#0f8f96","#b5307f","#b87420","#4b41b8"],leaf:["#187a5a","#146e68","#45804a"],cloth:["#7b8cab","#8a6585","#5d8ba3"],skin:["#7c8fae","#6b7d9b","#8fa2c0"],haze:"#0a1426",panel:"#0a1322",sun:"#9fc0ff",sky:"#5f8dff",light:"#8fe9ff"},parts:{ground(n,{wild:e}){n.tile("metal",.14,-.98,{grow:.22,shade:.9}),n.tile("soil",.62,-.86,{grow:.02}),n.tile("trace",.07,-.42,{grow:.05,glow:.45}),n.tile("ground",.26,-.26,{grow:.12,round:.08});for(let t=0;t<7;t++){let[i,s]=[Math.round(n.random(-7,7))*.55,Math.round(n.random(-7,7))*.55],[r,o]=n.pick([[1,0],[0,1],[-1,0],[0,-1]]),a=Math.min(n.random(1.2,3.4),4.1-Math.max(r*i,o*s));if(a<.6)continue;let l=n.pick([-1,1])*.55,[c,h]=[i+r*a,s+o*a],[d,u]=[c+r*.4+o*l,h+o*.4+r*l],p=Math.max(Math.abs(d),Math.abs(u))<4.4;n.bar("trace",[i,.005,s],[c,.005,h],.07,{lit:"trace"}),p&&n.bar("trace",[c,.005,h],[d,.005,u],.07,{lit:"trace"});for(let[x,v]of[[i,s],p?[d,u]:[c,h]])n.post("metal",[.12,.05],[x,0,v],{sides:10})}for(let[t,i]of[[-4,4],[4,4],[4,-4],[-4,-4]])n.post("metal",[.3,.04],[t,0,i],{sides:14}),n.post("chip",[.17,.05],[t,0,i],{sides:12});if(!e){n.box("path",[4.6,.04,4.5],[-.6,0,-.6],{round:.02}),n.box("path",[3.4,.045,3.4],[1.2,0,1.2],{round:.02,shade:.97});for(let t=0;t<6;t++)n.box("ember",[.12,.05,.5],[t*.24+.55,.01,2.75],{lit:"ember"})}},bridge(n,{length:e}){let t=e+1;n.box("chip",[1.2,.2,.3],[0,.02,-.5]),n.box("chip",[1.2,.2,.3],[0,.02,t-.5]),["roof.0","roof.1","roof.2","roof.3","trace"].forEach((i,s)=>{let r=s*.2-.4;for(let a=0;a<6;a++){let l=c=>[r,.1+Math.sin(c*Math.PI)*.4,c*t-.5];n.bar(i,l(a/6),l((a+1)/6),.17)}let o=(s+1)/6;n.ball("light",.055,[r,.27+Math.sin(o*Math.PI)*.4,o*t-.5],{detail:0,glow:1,blink:.4})})},wild(n,{room:e}){n.pick(e>1.6?xy:gy)(n)},landmark(n){Di(n,[0,0,0],[4.2,.34,4.2]),n.box("trace",[3.5,.03,3.5],[0,.34,0],{glow:.6}),n.box("metal",[3.2,.16,3.2],[0,.35,0],{round:.05}),n.box("chip",[2.2,.14,2.2],[0,.5,0],{round:.04});for(let e=0;e<16;e++){let[t,i]=[e%4*.46-.69,Math.floor(e/4)*.46-.69];n.box("trace",[.3,.05,.3],[t,.63,i],{glow:.9,blink:.12+e*7%5*.07})}n.moving({at:[0,2.5,0]},e=>{e.ball("trace",.62,[0,0,0],{detail:1,glow:.75}),e.ring("light",[1.15,.07],[0,0,0],{sides:28,glow:.9}),e.group({tilt:1.1},()=>e.ring("roof.1",[1.4,.07],[0,0,0],{sides:30,glow:.9})),e.group({lean:1.2},()=>e.ring("ember",[1.65,.06],[0,0,0],{sides:32,glow:.8}))},(e,t)=>{e.rotation.y=t*.3,e.rotation.x=Math.sin(t*.21)*.3,e.position.y=Math.sin(t*.8)*.12}),n.light("trace",6.5,[0,2,0],{strength:1.2,halo:3.4,day:.12})},keepsake(n){n.box("chip",[.9,.12,.7]),n.box("roof",[.7,.5,.5],[0,.12,0],{round:.05}),n.box("wall",[.56,.05,.36],[0,.61,0],{round:.02}),n.box("trace",[.42,.1,.03],[0,.3,.25],{lit:"trace"}),n.box("trace",[.03,.1,.24],[.35,.3,0],{lit:"trace"}),n.light("trace",1.2,[.3,.3,.4],{strength:.6,day:0})},hall(n,{level:e,busy:t}){n.shade([5,4.8],[.1,.05,.1],.38),n.pick(py)(n,e,t),t&&(n.light("trace",4.4,[.6,1,2.6],{strength:.7,day:0}),n.light("trace",4,[2.7,1,0],{strength:.6,day:0}))},works(n,{level:e}){let t=my[e-1]+1.1;for(let[i,s]of[[-1.95,1.95],[1.95,1.95],[1.95,-1.95],[-1.95,-1.95]]){n.box("chip",[.36,.16,.36],[i,0,s]),n.box("helmet",[.15,t,.15],[i,0,s]);for(let r=.5;r<t;r+=.6)n.box("chip",[.17,.12,.17],[i,r,s])}for(let i of[-1.95,1.95])n.box("helmet",[4.05,.16,.16],[0,t,i]);n.moving({at:[0,t,0]},i=>{i.box("metal",[.16,.16,3.9],[0,.12,0])},(i,s)=>{i.position.x=Math.sin(s*.5)*1.25}),n.moving({at:[0,t,0]},i=>{i.box("helmet",[.46,.4,.46],[0,-.1,0],{round:.05}),i.cone("metal",[.14,.3],[0,-.1,0],{tilt:Math.PI,sides:8}),i.bar("trace",[0,-.4,0],[0,-1.05,0],.045,{glow:1}),i.ball("light",.1,[0,-1.05,0],{detail:0,glow:1,blink:3}),i.light("trace",2.4,[0,-1,0],{strength:1,halo:.9,day:.2})},(i,s)=>{i.position.set(Math.sin(s*.5)*1.25,0,Math.sin(s*1.7)*1.2)});for(let i=0;i<4;i++)n.group({at:[2.75,.17+i%2*.36,i<2?.7:1.5]},()=>n.post(`roof.${i}`,[.3,.3],[0,-.15,0],{sides:14}))},tower(n){n.shade([2.4,2.4],[0,.05,0],.35),Di(n,[0,0,0],[1.5,.26,1.5]);for(let[e,t]of[[-.42,.42],[.42,.42],[.42,-.42],[-.42,-.42]])n.bar("metal",[e,.24,t],[e*.5,3.4,t*.5],.11);for(let e of[1,1.9,2.75])n.box("reviewing",[.95-e*.15,.13,.95-e*.15],[0,e,0],{glow:.6});n.box("wall",[.72,.26,.72],[0,3.36,0],{round:.05}),n.light("reviewing",2.4,[0,3.9,0],{strength:.6,halo:1.2,day:.25}),n.moving({at:[0,3.62,0]},e=>{e.post("metal",[.14,.3],[0,0,0],{sides:10}),e.group({at:[0,.62,.1],tilt:1.15},()=>{e.spun("wall",[[.08,0],[.5,.14],[.74,.36],[.68,.36],[.44,.18],[.001,.08]],[0,0,0],{sides:16}),e.bar("metal",[0,.05,0],[0,.6,0],.05),e.ball("reviewing",.11,[0,.64,0],{detail:1,glow:1})}),e.ray("reviewing",[11,3.4],[0,.7,.5],{tilt:.42,strength:1.5,day:.6})},(e,t)=>{e.rotation.y=t*.45})},signal(n){n.pulse("waiting",3.4,[0,.1,0]),Di(n,[0,0,0],[1.35,.26,1.35]),n.box("waiting",[1.05,.1,1.05],[0,.25,0],{glow:.7}),n.post("metal",[.17,1.9,.13],[0,.3,0],{sides:8});for(let e=0;e<3;e++)n.post(e%2?"wall":"waiting",[.2,.26],[0,.7+e*.4,0],{sides:8,glow:e%2?0:.6});n.post("chip",[.52,.16],[0,2.15,0],{sides:14}),n.dome("waiting",[.46,.66],[0,2.3,0],{sides:14,detail:4,glow:1}),n.light("waiting",8.5,[0,2.6,0],{strength:1.5,halo:2.2,day:.35,flicker:.1});for(let e of[0,Math.PI])n.moving({at:[0,2.6,0],turn:e},t=>{t.ray("waiting",[6,3.2],[0,0,0],{tilt:.3,strength:1.3,day:.7})},(t,i)=>{t.rotation.y=i*1.3});n.moving({at:[0,4.2,0]},e=>{e.post("waiting",[.17,.85,.27],[0,0,0],{sides:4,glow:1}),e.box("waiting",[.28,.26,.28],[0,-.42,0],{glow:1})},(e,t)=>{e.rotation.y=t*.9,e.position.y=Math.sin(t*2.2)*.12})},bunting(n){[...Array.from({length:8},(t,i)=>[i*.68-2.1,2.7]),...Array.from({length:5},(t,i)=>[2.66,2.02-i*.68])].forEach(([t,i],s)=>{n.post("metal",[.05,.42],[t,0,i],{sides:6}),n.ball(s%2?"ready":"light",.13,[t,.5,i],{detail:1,glow:1,blink:.5})});for(let[t,i]of[[-2.1,2.7],[2.66,2.7],[2.66,-.7]])n.box("chip",[.4,.14,.4],[t,0,i]),n.box("metal",[.12,2,.12],[t,.1,i]),n.moving({at:[t,2.45,i]},s=>{s.post("ready",[.36,.09],[0,0,-.04],{sides:16,tilt:Ih,glow:.8}),s.bar("wall",[-.16,.02,.07],[-.04,-.12,.07],.07),s.bar("wall",[-.04,-.12,.07],[.19,.15,.07],.07)},(s,r)=>{s.rotation.y=Math.PI/4+Math.sin(r*.9)*.7}),n.light("ready",2.4,[t,2.4,i],{strength:.8,halo:1,day:.06});n.light("ready",4.6,[.8,1,2.8],{strength:.6,day:.05})},flag(n){n.post("chip",[.62,.18],[2.1,0,2.1],{sides:14}),n.post("done",[.46,.05],[2.1,.17,2.1],{sides:14,glow:.8}),n.moving({at:[2.1,2.1,2.1],turn:Math.PI/4},e=>{e.bar("done",[-.62,.05,0],[-.18,-.45,0],.2,{glow:.7}),e.bar("done",[-.22,-.45,0],[.7,.72,0],.2,{glow:.7}),e.ring("done",[1.1,.06],[0,-1.35,0],{sides:26,glow:.6})},(e,t)=>{e.rotation.y=Math.sin(t*.5)*.5,e.position.y=Math.sin(t*1.1)*.08}),n.light("done",3.4,[2.1,1.6,2.1],{strength:.7,halo:2,day:.06})},ruin(n,{level:e}){n.shade([4.6,4.2],[.1,.05,.1],.5),Di(n,[0,0,0],[3.1,.24,2.9]),n.box("failed",[2.5,.03,.09],[.1,.24,.2],{turn:.5,glow:.7,blink:.35}),n.box("failed",[1.3,.03,.08],[.6,.24,-.3],{turn:-.7,glow:.7,blink:.35}),n.group({at:[-.7,.1,-.6],lean:.24,tilt:-.1},()=>{for(let t=0;t<Math.min(3,e+1);t++)n.box("wall",[1.25,.44,1.15],[t*.1,t*.48,0],{round:.04,turn:t*.14,shade:.62})}),n.box("wall",[1.1,.42,1],[1,.22,.75],{round:.04,turn:.6,tilt:.35,shade:.6}),n.bar("metal",[-.3,.2,1],[.9,1.5,-.5],.09,{shade:.7});for(let t=0;t<13;t++){let i=n.random(.12,.3);n.box(t%3?"chip":"roof",[i,i*.6,i],[n.random(-1.5,1.9),n.random(.2,.3),n.random(-.9,1.9)],{turn:t,tilt:.5})}n.smoke("chip",[-.4,.8,-.4],{size:.34,height:3,count:5,speed:.09});for(let[t,i]of[[2.3,1.2],[1.2,2.4]])n.cone("failed",[.24,.56],[t,.04,i],{sides:10}),n.post("wall",[.17,.1,.13],[t,.24,i],{sides:10}),n.box("chip",[.56,.05,.56],[t,0,i]);n.light("failed",3.4,[.3,.6,.5],{strength:.7,day:.08,flicker:.3})},home(n,{index:e,awake:t}){n.shade([1.5,1.5],[0,.05,0],.3),n.box("chip",[1.05,.12,.95],[0,0,0],{round:.03}),e%3===1?(n.post("crew",[.42,.62],[0,.1,-.05],{sides:14}),n.dome("crew",[.42,.3],[0,.72,-.05],{sides:14,detail:3}),n.box("chip",[.38,.48,.1],[0,.12,.36],{lit:t?"trace":!1})):(n.box("crew",[.9,.7,.7],[0,.1,-.05],{round:.1}),n.box("wall",[.7,.06,.5],[0,.79,-.05],{round:.02}),n.box("chip",[.44,.5,.08],[0,.12,.29],{lit:t?"trace":!1})),n.bar("metal",[.36,.7,-.25],[.36,1.25,-.25],.035),n.ball("trace",.07,[.36,1.28,-.25],{detail:0,glow:t?1:0}),t&&n.light("trace",1.7,[.1,.4,.7],{strength:.9,halo:.4,day:0})},worker(n,{role:e,index:t}){let i=e==="clearer"?"vest":e==="reviewer"?"wall":"crew";for(let r of[-.13,.13])n.box("chip",[.13,.13,.3],[r,0,0],{round:.03});n.box(i,[.36,.34,.28],[0,.13,0],{round:.06}),n.box("chip",[.2,.1,.03],[0,.26,.14]);for(let r of[-1,1])n.bar("metal",[r*.19,.38,0],[r*.27,.2,.12],.07);n.box("wall",[.34,.27,.27],[0,.52,0],{round:.07}),n.box("panel",[.27,.15,.03],[0,.58,.135]);let s=e==="clearer"?"waiting":e==="reviewer"?"reviewing":"trace";for(let r of[-.065,.065])n.box(s,[.05,.07,.02],[r,.62,.152],{glow:1});e==="clearer"?(n.dome("helmet",[.2,.14],[0,.77,0],{sides:10}),n.bar("metal",[.27,.1,.14],[.27,.9,.06],.05).box("metal",[.3,.08,.08],[.27,.86,.06])):(n.bar("metal",[.08,.78,0],[.08,.95,0],.025),n.ball(e==="reviewer"?"reviewing":"crew",.05,[.08,.98,0],{detail:0,glow:.8})),e==="crew"&&t===1&&n.box("metal",[.3,.24,.12],[0,.16,-.2],{round:.03}),e==="crew"&&t===2&&n.box("chip",[.24,.12,.24],[0,.2,.27])},wagon(n,{cargo:e}){n.group({at:[0,$f,0]},()=>{n.box("chip",[1.05,.22,2.6],[0,.08,0],{round:.06});for(let t of[-.5,.5])n.box("trace",[.05,.08,2.4],[t,.14,0],{glow:.9});n.box("vest",[.95,.12,1.5],[0,.3,.45],{round:.03}),n.box("vest",[.95,.72,.75],[0,.3,-.85],{round:.1}),n.box("panel",[.72,.28,.06],[0,.6,-.48]);for(let t of[-.17,.17])n.box("waiting",[.11,.11,.03],[t,.68,-.445],{glow:1});if(n.ball("waiting",.1,[0,1.08,-.85],{detail:0,glow:1,blink:.8}),n.light("waiting",2.2,[0,.8,0],{strength:.6,halo:.6,day:.2}),e==="rubble")for(let t=0;t<11;t++){let i=n.random(.2,.36);n.box(["chip","wall","metal","roof"][t%4],[i,i*.6,i],[n.random(-.3,.3),.42+(t>6?.17:0),n.random(-.1,1)],{turn:t,tilt:.3})}else e==="keepsake"?n.group({at:[0,.42,.45]},()=>n.part("keepsake")):n.box("metal",[.6,.3,.5],[0,.42,.4],{round:.04})})},roamer(n,{index:e}){n.group({at:[0,$f+.12,0]},()=>{for(let t=0;t<4;t++){let i=t?`roof.${(e+t)%4}`:"trace";n.box("chip",[.72,.16,.62],[0,0,-t*.78]),n.box(i,[.56,.44,.5],[0,.14,-t*.78],{round:.06,glow:.4}),t&&n.box("metal",[.1,.06,.2],[0,.05,.39-t*.78])}n.box("light",[.4,.1,.03],[0,.3,.26],{glow:1}),n.light("trace",2.6,[0,.5,.2],{strength:.9,halo:.9,day:.05})})}}});export{Wf as busyDay,vy as circuit,Os as cove,ry as createTown,Ji as defineWorld,fy as mesa,ly as simulate};
/*! Bundled license information:

three/build/three.core.js:
three/build/three.module.js:
  (**
   * @license
   * Copyright 2010-2026 Three.js Authors
   * SPDX-License-Identifier: MIT
   *)
*/
