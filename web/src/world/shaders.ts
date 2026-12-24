// The shaders of the sample world (WebGL2). One vertex shader and one lit fragment shader for every surface, by its material number
// (geo.ts M); a sky; and the pass that turns the linear picture into the one seen: motion blur, bloom, tone, vignette, drops on the lens.

const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2DShadow;
`
const NOISE = `
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float ns(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float s=0.,a=.5; for(int i=0;i<4;i++){ s+=a*ns(p); p=mat2(1.6,1.2,-1.2,1.6)*p+7.1; a*=.5; } return s; }
`
const SKY = `
uniform vec3 uZen,uHor,uSunD,uSunC,uCloudL,uCloudD,uHillA,uHillB,uFog; uniform vec4 uSkyK; uniform vec3 uHillK; uniform float uIndoor;
// uSkyK: cloud cover, stars, sun size, glow; uHillK: height, kind (0 hills, 1 peaks, 2 mesas, 3 town, 4 sea), lit windows
vec3 skyBase(vec3 d){
  float y=max(d.y,0.); vec3 c=mix(uHor,uZen,pow(smoothstep(0.,.75,y),.55));
  float s=max(dot(d,uSunD),0.); c+=uSunC*(pow(s,6.)*.10+pow(s,48.)*.28)*uSkyK.w; return c;
}
vec3 sky(vec3 d){
  if(uIndoor>.5) return uHor;
  vec3 c=skyBase(d); float s=max(dot(d,uSunD),0.);
  if(uSkyK.y>0.&&d.y>0.){ vec2 g=vec2(atan(d.z,d.x)*90.,d.y*130.),i=floor(g); float r=h21(i); vec2 o=fract(g)-.5-(vec2(h21(i+3.),h21(i+9.))-.5)*.6; c+=uSkyK.y*step(.975,r)*smoothstep(.16,.0,length(o))*smoothstep(.02,.3,d.y)*fract(r*91.); }
  c+=uSunC*smoothstep(1.-uSkyK.z,1.-uSkyK.z*.55,s)*6.*step(.001,uSkyK.z);
  if(d.y>.005){
    vec2 p=d.xz/(d.y+.14)*1.15; float q=fbm(p*1.5+vec2(3.1,8.2)),e=fbm(p*4.+q*2.);
    float k=smoothstep(1.02-uSkyK.x,1.42-uSkyK.x,q*.82+e*.42+.18);
    float lit=clamp(.55+.75*(fbm(p*1.5+vec2(3.1,8.2)+uSunD.xz*.22)-q)*-3.,0.,1.);
    vec3 cl=mix(uCloudD,uCloudL,lit)+uSunC*pow(s,9.)*.5; c=mix(c,cl,k*smoothstep(.005,.13,d.y));
  }
  float a=atan(d.z,d.x)/6.28318+.5;
  for(int l=0;l<2;l++){
    float f=float(l),u=a*(l==0?26.:17.)+f*11.,h=0.;
    float per=(l==0?26.:17.);
    u=mod(u,per);
    if(uHillK.y<.5) h=ns(vec2(u,f))*.6+ns(vec2(u*2.7,f+4.))*.25+ns(vec2(u*21.,f))*.035;
    else if(uHillK.y<1.5) h=pow(1.-abs(2.*ns(vec2(u*1.2,f+2.))-1.),1.3)*.8+(1.-abs(2.*ns(vec2(u*4.1,f))-1.))*.22+ns(vec2(u*17.,f))*.06;
    else if(uHillK.y<2.5) h=smoothstep(.45,.56,ns(vec2(u*1.3,f+6.)))*(.5+.14*ns(vec2(u*9.,2.)))+ns(vec2(u*3.,f))*.12;
    else if(uHillK.y<3.5){ float b=floor(u*7.); h=.12+pow(h21(vec2(b,f+1.)),2.2)*.95*(.35+.65*ns(vec2(u*.7,f))); }
    else h=l==0?.03:.05+.35*smoothstep(.62,.8,ns(vec2(u*.6,5.)));
    h*=uHillK.x*(l==0?1.:.55); float edge=smoothstep(-.0015,.0015,h-d.y);
    vec3 hc=mix(uHillA,uHillB,f); float rel=clamp(d.y/max(h,.001),0.,1.);
    if(uHillK.y>.5&&uHillK.y<1.5){ float sn=smoothstep(.52,.62,rel*.9+.35*(ns(vec2(u*30.,d.y*90.))-.5)+h*.9); float sh=ns(vec2(u*9.+d.y*40.,3.)); hc=mix(hc*(.75+.5*sh),vec3(.72,.78,.88)*(.45+.65*sh),sn*(1.-.35*f)*uHillK.z); }
    if(uHillK.y>1.5&&uHillK.y<2.5) hc*=.8+.35*ns(vec2(3.,d.y*160.));
    if(uHillK.y>2.5&&uHillK.y<3.5){ vec2 w=vec2(u*7.*6.,d.y*210.); vec2 i=floor(w),q=fract(w); float on=step(.62,h21(i+f*7.))*step(.25,q.x)*step(q.x,.8)*step(.3,q.y)*step(q.y,.8); hc+=uHillK.z*on*mix(vec3(1.,.62,.28),vec3(.5,.75,1.),step(.8,h21(i+2.)))*(l==0?.5:.9); }
    else hc=mix(hc,uFog,(1.-rel)*(l==0?.75:.45));
    c=mix(c,hc,edge*step(-.2,d.y));
  }
  return c;
}
`

export const VERT = `${HEAD}
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec2 aU; layout(location=3) in vec3 aC; layout(location=4) in float aM;
layout(location=5) in vec4 iP; layout(location=6) in vec4 iS;
uniform mat4 uVP,uModel,uShadowM; uniform float uFlipY;
out vec3 vW,vN,vC,vL; out vec2 vU; out vec4 vS; flat out int vM; out float vT;
void main(){
  float c=cos(iP.w),s=sin(iP.w); vec3 p=aP*iS.xyz; p=vec3(c*p.x+s*p.z,p.y,-s*p.x+c*p.z)+iP.xyz;
  vec3 n=aN/iS.xyz; n=vec3(c*n.x+s*n.z,n.y,-s*n.x+c*n.z);
  vec4 w=uModel*vec4(p,1.); vW=w.xyz; vN=mat3(uModel)*n; vC=aC; vU=aU; vM=int(aM+.5); vT=iS.w; vL=aP; vS=uShadowM*w;
  vec4 q=w; q.y*=uFlipY; gl_Position=uVP*q;
}`
export const DEPTH_FRAG = `${HEAD} flat in int vM; void main(){ if(vM==6||vM==7) discard; }`

export const FRAG = `${HEAD}${NOISE}${SKY}
in vec3 vW,vN,vC,vL; in vec2 vU; in vec4 vS; flat in int vM; in float vT;
uniform vec3 uEye,uAmbS,uAmbG,uG0,uG1,uG2,uRoad; uniform float uFogD,uWet,uWorldA,uGround,uFlipY,uTime,uShadowK,uNight; uniform vec4 uLP[10]; uniform vec3 uLC[10]; uniform vec2 uRes;
uniform vec4 uKartP; uniform sampler2DShadow uShadow; uniform sampler2D uAtlas,uPlate,uMirror; uniform float uMirrorK;
layout(location=0) out vec4 o;
float shadowAt(vec3 n){
  vec3 q=vS.xyz/vS.w*.5+.5; vec2 e=abs(q.xy-.5)*2.; float far=smoothstep(.86,1.,max(e.x,e.y)); if(far>=1.||q.z>1.) return 1.;
  float a=h21(gl_FragCoord.xy)*6.283,s=0.; mat2 r=mat2(cos(a),sin(a),-sin(a),cos(a));
  const vec2 k[8]=vec2[8](vec2(-.33,-.94),vec2(.94,-.33),vec2(.2,.6),vec2(-.75,.3),vec2(.5,.1),vec2(-.2,-.35),vec2(.7,.75),vec2(-.6,-.7));
  for(int i=0;i<8;i++) s+=texture(uShadow,vec3(q.xy+r*k[i]*uShadowK,q.z-.0009)); return mix(s/8.,1.,far);
}
float ggx(vec3 n,vec3 v,vec3 l,float r){ vec3 h=normalize(v+l); float a=r*r,nh=max(dot(n,h),0.),d=nh*nh*(a*a-1.)+1.,f=pow(1.-max(dot(v,h),0.),5.); return a*a/(3.1416*d*d+1e-5)*.25*(1.+20.*f)/max(.12,max(dot(n,l),0.)+.1); }
void main(){
  vec3 V=uEye-vW; float dist=length(V); V/=dist; vec3 N=normalize(vN); if(dot(N,V)<0.) N=-N;
  if(uFlipY<0.&&vW.y<.03&&vM!=0) discard;
  vec3 alb=vC,emi=vec3(0); float rough=.85,f0=.03,env=0.,sub=0.,ao=1.,alpha=1.; float px=dist*.0018;
  if(vM==0||vM==16){ rough=vM==0?.28:.1; f0=.05; env=vM==0?.75:1.; }
  else if(vM==2){ // road
    float n=fbm(vU*vec2(.9,.23)),g=h21(floor(vW.xz*170.)),fade=exp(-dist*.09);
    alb=uRoad*(.82+.36*n)*(1.+(g-.5)*.5*fade); float seg=floor(vU.y/7.+floor(vU.x*.25+4.)*3.7); alb*=.93+.14*h21(vec2(seg,3.));
    float cr=abs(ns(vW.xz*1.7)-.5)+abs(ns(vW.xz*7.)-.5)*.16; alb*=1.-.35*smoothstep(.022,.0,cr)*fade;
    float r=vU.x-vC.r; float rub=exp(-r*r*.55)*(.35+.65*vC.g); float tr=exp(-pow((abs(r)-.52)*4.5,2.))*(.3+.7*vC.g)*(.65+.35*ns(vec2(vU.y*.25,1.)));
    alb*=1.-.34*rub-.30*tr; float ed=abs(vU.x); float w=max(px,.015);
    alb=mix(alb,mix(alb,vec3(.30),.25),smoothstep(3.2,4.,ed)*.6);
    float line=smoothstep(.07+w,.07,abs(ed-3.72)); alb=mix(alb,vec3(.72),line*(.80-.3*n));
    float st=vC.b; if(st>.001){ vec2 q=floor(vec2(vU.x*2.,st*2.*1.5)); float ch=mod(q.x+q.y,2.); alb=mix(vec3(.02),vec3(.78),ch); }
    rough=.72-.12*vC.g; f0=.04; ao=1.;
    if(uWet>0.){ float p=smoothstep(.62-.34*uWet,.80-.2*uWet,fbm(vW.xz*.16+3.)*.8+.28*ns(vW.xz*.55)); float wet=clamp(uWet*.75+p*uWet,0.,1.); alb*=mix(1.,.45,wet); rough=mix(rough,.12,wet*.9); N=normalize(N+vec3(ns(vW.xz*9.)-.5,0.,ns(vW.xz*9.+7.)-.5)*.05*(1.-p)); f0=mix(f0,.06,wet); env=wet*(.5+.5*p); }
  } else if(vM==3){ // ground beside the road
    float a=fbm(vW.xz*.07),b=fbm(vW.xz*.55),c=ns(vW.xz*vec2(7.)),fade=exp(-dist*.05),fine=h21(floor(vW.xz*60.));
    alb=mix(uG0,uG1,smoothstep(.3,.7,a*.6+b*.45)); alb=mix(alb,uG2,smoothstep(.55,.75,fbm(vW.xz*.021+9.))*.6);
    if(uGround<.5){ float mow=step(.5,fract((vW.x*.8+vW.z*.6)*.09)); alb*=.88+.2*mow; alb*=1.+((c-.5)*.7+(fine-.5)*.7)*fade; sub=.25; float bl=ns(vW.xz*vec2(38.,38.)); alb*=.72+.56*bl*fade+.28*(1.-fade); }
    else if(uGround<1.5){ alb*=.86+.28*c*fade+.14*(1.-fade); float rp=sin(dot(vW.xz,vec2(1.6,3.8))+4.*b); alb*=1.+.10*rp*fade; alb*=1.+(fine-.5)*.3*fade; }
    else { alb*=.85+.3*b; vec2 q=abs(fract(vW.xz/6.)-.5); alb*=1.-.4*smoothstep(.012+px*.2,.0,.5-max(q.x,q.y)); rough=.35; env=.45; }
    if(vU.x>.0){ alb=mix(alb,uG2*.8,.35*vU.x); }
    if(uWet>0.){ alb*=mix(1.,.62,uWet); float p=smoothstep(.66,.74,fbm(vW.xz*.3+8.)); if(uGround<1.5) p*=.6; rough=mix(rough,.1,p*uWet); env=max(env,p*uWet*.8); }
  } else if(vM==4){ // kerb
    float w=max(px*.6,.02),s=abs(fract(vU.y/1.6)-.5); float k=smoothstep(.25-w,.25+w,s); alb=mix(vC,vec3(.80,.79,.76),k); float d=fbm(vW.xz*2.2); alb*=.72+.4*d; alb=mix(alb,vec3(.03),.5*smoothstep(.35,.0,vU.x)*ns(vec2(vU.y*.6,2.)));
    rough=.5; if(uWet>0.){ rough=.18; env=.5*uWet; alb*=.8; }
  } else if(vM==5){ // leaves
    float n=ns(vL.xy*7.+vT*9.)+ns(vL.zy*11.+vT*5.)*.8; float e=dot(normalize(vN),V); float lf=ns(vL.xy*31.+vT*3.)*.6+ns(vL.zy*47.)*.55; if(uFlipY>0.&&abs(e)<(lf-.32)*.85) discard; N=normalize(N+vec3(ns(vL.zy*24.)-.5,ns(vL.xz*24.)-.3,ns(vL.xy*24.)-.5)*1.5); alb*=.45+.95*lf;
    alb*=(.30+.62*n*.8)*(.7+.5*vT); alb=mix(alb,alb*vec3(1.5,1.15,.6),.4*fract(vT*7.3)); sub=.42; ao=.4+.55*clamp(vL.y*.9+.25,0.,1.); rough=.8;
  } else if(vM==6){ // wire
    vec2 q=vec2(vU.x+vU.y,vU.x-vU.y)*9.; vec2 f=abs(fract(q)-.5),w=fwidth(q); float l=max(smoothstep(.46-w.x,.5,f.x),smoothstep(.46-w.y,.5,f.y)); l=mix(l,.16,clamp(max(w.x,w.y)*1.1-.15,0.,1.)); alpha=l*.75; if(alpha<.02) discard; rough=.5;
  } else if(vM==7){ emi=vC; alb=vec3(0); }
  else if(vM==8){ vec4 t=texture(uAtlas,vU); alb=pow(t.rgb,vec3(2.2))*vC; rough=.45; f0=.04; emi=alb*uNight; }
  else if(vM==9){ // people in their seats
    vec2 q=vU*vec2(1.,1.),i=floor(q),f=fract(q); float r=h21(i),r2=h21(i+17.); vec3 seat=mix(vC,vC*.7,step(.5,fract(i.x*.5))); alb=seat*(.6+.4*f.y);
    if(r<.78){ f.x+=(r2-.5)*.25; vec3 sh=.5+.5*cos(6.283*(r2*3.+vec3(0,.33,.67))); sh=mix(vec3(dot(sh,vec3(.33))),sh,.7)*.6+.05; float bd=smoothstep(.36,.30,abs(f.x-.5)*1.05+max(0.,f.y-.42)*1.2)*step(f.y,.62); float hd=smoothstep(.17,.13,length((f-vec2(.5,.74))*vec2(1.,.95))); alb=mix(alb,sh,bd); alb=mix(alb,mix(vec3(.55,.33,.22),vec3(.16,.09,.06),r2),hd); alb=mix(alb,sh.zxy*.8,hd*step(.78,f.y)*step(.4,fract(r2*9.))); }
  } else if(vM==10){ alb=vec3(.018)+.02*ns(vU*vec2(60.,9.)); rough=.62; f0=.045; }
  else if(vM==11){ float c=h21(floor(vW.xz*32.)),b=fbm(vW.xz*.8); alb=mix(uG2,vec3(.42,.37,.29),.6)*(.62+.45*b)*(.7+.6*mix(c,.5,1.-exp(-dist*.12))); }
  else if(vM==12){ vec4 t=texture(uPlate,vU); if(t.a<.4) discard; alb=pow(t.rgb,vec3(2.2)); rough=.3; f0=.05; env=.5; }
  else if(vM==13){ rough=.3; f0=.06; env=1.; }
  else if(vM==14){ N=normalize(vec3((fbm(vW.xz*.7+uTime*.3)-.5)*.35,1.,(fbm(vW.xz*.7+40.)-.5)*.35)); rough=.12; f0=.03; env=1.; }
  else if(vM==15){ alb*=.8+.4*ns(vL.xy*90.); float f=fbm(vL.xy*9.+vL.z*7.); N=normalize(N+vec3(f-.5,ns(vL.zy*14.)-.5,0.)*.55); rough=.9; sub=.1; }
  else if(vM==17){ // plastic barrier blocks
    float k=fract(vU.x),e=smoothstep(.0,.02+px*.3,min(k,1.-k)); alb*=mix(.25,1.,e)*(.75+.25*smoothstep(0.,.25,vU.y)); alb*=.8+.3*ns(vW.xz*3.+vW.y*4.); alb*=1.-.3*smoothstep(.06,.0,abs(vU.y-.5)); rough=.42; f0=.045; env=.25; }
  else if(vM==18){ vec2 q=vU; float g=abs(fract(q.x)-.5); alb*=.8+.35*smoothstep(.0,.12,.5-g); alb*=.7+.3*ns(q*3.); rough=.6; }
  if(vM>=2&&vM<=4||vM==11){ vec2 k=vW.xz-uKartP.xy; k=vec2(k.x*uKartP.z-k.y*uKartP.w,k.x*uKartP.w+k.y*uKartP.z); vec2 q=abs(k-vec2(0.,-.06))-vec2(.6,.72); float d=length(max(q,0.))+min(max(q.x,q.y),0.); ao*=mix(.16,1.,smoothstep(-.12,.42,d)); alb*=mix(.35,1.,smoothstep(-.1,.2,d)); }
  float sh=uShadowK>0.?shadowAt(N):1.; float nl=dot(N,uSunD); vec3 L=uSunC*sh; float wrap=mix(max(nl,0.),max((nl+.45)/1.45,0.),sub);
  float up=N.y*.5+.5; vec3 amb=mix(uAmbG,uAmbS,up)*ao; vec3 c=alb*(amb+L*wrap*mix(1.,ao,.4)); if(nl>0.) c+=L*ggx(N,V,uSunD,rough)*f0*2.4*nl;
  if(sub>0.) c+=alb*L*sub*pow(max(dot(-V,uSunD),0.),3.)*1.2;
  for(int i=0;i<10;i++){ if(uLP[i].w<=0.) continue; vec3 l=uLP[i].xyz-vW; float d2=dot(l,l),R=uLP[i].w; float at=1./(1.+d2*.012)*pow(clamp(1.-d2/(R*R),0.,1.),2.); if(at<=0.) continue; l/=sqrt(d2); float k=dot(N,l); k=mix(max(k,0.),max((k+.4)/1.4,0.),max(sub,.12)); c+=uLC[i]*at*(alb*k+ggx(N,V,l,max(rough,.16))*f0*2.4*max(k,0.)); }
  if(env>0.){ vec3 R=reflect(-V,N); float fr=f0+(1.-f0)*pow(1.-max(dot(N,V),0.),5.); vec3 e;
    if((vM==2||vM==3||vM==14)&&uMirrorK>0.){ vec2 s=gl_FragCoord.xy/uRes; s+=N.xz*.25+(vec2(ns(vW.xz*4.),ns(vW.xz*4.+9.))-.5)*.02*rough; e=texture(uMirror,clamp(s,.002,.998)).rgb; e=mix(e,texture(uMirror,clamp(s+vec2(0.,.03),.002,.998)).rgb,.4); c=mix(c,e,clamp(env*(fr*1.9+.10),0.,.92)); }
    else { R.y=abs(R.y)*.9+.05; e=uIndoor>.5?uAmbS*(.4+1.6*smoothstep(.55,.95,R.y)):skyBase(normalize(R)); if(R.y<.12) e*=.6; c+=e*fr*env*(1.-rough*.6)*mix(.5,1.,sh); if(vM==13) c+=e*alb*.9; } }
  c+=emi;
  float fo=1.-exp(-pow(dist*uFogD,1.35)); vec3 fc=uIndoor>.5?uFog:mix(uFog,skyBase(normalize(vec3(-V.x,.03,-V.z))),.55); if(vM==7) fo*=.35; c=mix(c,fc,fo);
  o=vec4(c*alpha,vM==6?alpha:uWorldA); if(vM!=6) o.a=uWorldA;
}`

export const SKY_VERT = `${HEAD} out vec2 vQ; void main(){ vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.); vQ=p; gl_Position=vec4(p,1.,1.); }`
export const SKY_FRAG = `${HEAD}${NOISE}${SKY} in vec2 vQ; uniform mat4 uInv; uniform vec3 uEye; layout(location=0) out vec4 o; uniform float uFlip;
void main(){ vec4 p=uInv*vec4(vQ,1.,1.); vec3 d=normalize(p.xyz/p.w-uEye); if(d.y<-.02&&uIndoor<.5){ o=vec4(uFog,1.); return; } o=vec4(sky(d),1.); }`

/** Down (4 taps) and up again (a tent): the bloom's chain. */
export const BLUR_FRAG = `${HEAD} in vec2 vQ; uniform sampler2D uT; uniform vec2 uPx; uniform vec2 uK; layout(location=0) out vec4 o;
void main(){ vec2 u=vQ*.5+.5; vec3 c=vec3(0); for(int i=0;i<4;i++){ vec2 s=vec2(i&1,i>>1)*2.-1.; vec3 q=texture(uT,u+s*uPx*uK.x).rgb; c+=min(q,vec3(24.)); } c*=.25; if(uK.y>0.){ float l=max(c.r,max(c.g,c.b)); c*=max(l-uK.y,0.)/max(l,1e-4); } o=vec4(c,1.); }`

export const POST_FRAG = `${HEAD}${NOISE} in vec2 vQ; uniform sampler2D uT,uD,uB0,uB1,uB2; uniform mat4 uInv,uPrev; uniform vec2 uRes; uniform float uExpo,uSat,uVig,uGrain,uDrops,uTime,uBloom,uContrast; uniform vec3 uTintL,uTintH; uniform int uTaps; layout(location=0) out vec4 o;
vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
vec3 seen(vec2 u){
  vec4 b=texture(uT,u); vec3 c=b.rgb; if(uTaps<2) return c;
  float z=texture(uD,u).r; vec4 p=uInv*vec4(u*2.-1.,z*2.-1.,1.); p/=p.w; vec4 q=uPrev*p; vec2 v=(u-(q.xy/q.w*.5+.5)); if(q.w<=0.) v=vec2(0); float l=length(v); if(l>.09) v*=.09/l;
  if(b.a<.5){ return c; }
  float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5; float w=1.; for(int i=0;i<uTaps;i++){ vec2 s=u+v*((float(i)+.5+j)/float(uTaps)-.5); vec4 t=texture(uT,s); float k=step(.5,t.a); c+=t.rgb*k; w+=k; } return c/w;
}
void main(){
  vec2 u=vQ*.5+.5; float asp=uRes.x/uRes.y; vec2 du=vec2(0); float rim=0.;
  if(uDrops>0.){ for(int k=0;k<2;k++){ float s=k==0?5.:9.; vec2 g=vec2(u.x*asp,u.y)*s+float(k)*3.7,i=floor(g),f=fract(g)-.5; float r=h21(i+float(k)*31.); if(r<uDrops*(k==0?.2:.34)){ vec2 c=(vec2(h21(i+5.),h21(i+8.))-.5)*.5; float R=.05+.12*fract(r*57.); vec2 q=(f-c)*vec2(1.,.86); float d=length(q)/R; if(d<1.){ du+=-q/s*vec2(1./asp,1.)*2.4*(.4+d*d); rim=max(rim,smoothstep(.3,1.,d)*smoothstep(1.,.86,d)); } } } }
  vec3 c=seen(u+du); c*=1.-.28*rim;
  vec3 bl=texture(uB0,u).rgb*.45+texture(uB1,u).rgb*.33+texture(uB2,u).rgb*.3; c+=bl*uBloom;
  c*=uExpo; vec2 e=(u-.5)*vec2(min(asp,1.35),1./max(asp,.0001)*min(asp,1.35)); e=(u-.5)*vec2(1.05,1.); c*=1.-uVig*smoothstep(.18,1.05,dot(e,e)*2.6);
  c=aces(c); float l=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(l),c,uSat); c*=mix(uTintL,uTintH,smoothstep(0.,.85,l)); c=mix(c,c*c*(3.-2.*c),uContrast);
  c=pow(clamp(c,0.,1.),vec3(1./2.2)); c+=(h21(gl_FragCoord.xy+fract(uTime)*91.)-.5)*uGrain; o=vec4(c,1.);
}`
