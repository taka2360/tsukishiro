/*
 * ink.js — 摺り
 *
 * 一枚の木版画を WebGL2 で摺る。白い絵具は使わない。
 * 月も、波の光も、星も、文字も、インクを置かなかったところに残った紙の色である。
 *
 * 絵具は4色(ベロ藍・墨・紅・黄檗)。それぞれの濃さを場所ごとに決め、
 * 紙の反射率に exp(-吸収率 × 濃さ) を掛けて重ね摺りの色を出す。
 */
(function (root) {
  'use strict';

  const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
`;

  const NOISE = `
float hash1(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 hash2(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
float noise(vec2 p){
  vec2 i=floor(p), f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(hash1(i),hash1(i+vec2(1,0)),f.x), mix(hash1(i+vec2(0,1)),hash1(i+vec2(1,1)),f.x), f.y);
}
float fbm(vec2 p){
  float a=.5, s=0.; mat2 m=mat2(1.6,1.2,-1.2,1.6);
  for(int i=0;i<5;i++){ s+=a*noise(p); p=m*p+3.7; a*=.5; }
  return s;
}
`;

  const VERT = HEAD + `
void main(){ vec2 p=vec2((gl_VertexID<<1)&2, gl_VertexID&2); gl_Position=vec4(p*2.-1.,0,1); }`;

  /* ---- 紙と版木。動かないので一度だけ描く ---- */
  const PAPER = HEAD + NOISE + `
uniform vec2 uRes;
uniform float uPx;
uniform sampler2D uFiber;
out vec4 o;

float fib(vec2 p){ return texture(uFiber, p/1024.).r; }

/* 板目。年輪を斜めに切った、横に流れる模様 */
float wood(vec2 p){
  float warp = fbm(p*vec2(.0013,.0052)+vec2(3.1,1.7));
  float field = warp*8.5 + p.y*.010 + fbm(p*vec2(.0035,.026))*.55;
  float ring = fract(field*1.55);
  float late = smoothstep(.05,.80,ring)*(1.-smoothstep(.86,.99,ring));
  float pore = noise(p*vec2(.016,.95))*.6 + noise(p*vec2(.045,2.1))*.4;
  return late*.62 + pore*.38;
}

/* ばれんの跡。円を描いてこすった、ごく淡い弧 */
float baren(vec2 p){
  float v=0.;
  for(int l=0;l<2;l++){
    float cell = l==0 ? 190. : 128.;
    vec2 g=p/cell+float(l)*7.3, id=floor(g);
    for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){
      vec2 c=id+vec2(i,j), r=hash2(c+float(l)*31.);
      vec2 e=(g-(c+.5+(r-.5)*.9))*vec2(1.,1.12);
      float d=length(e), a=atan(e.y,e.x);
      float arc=smoothstep(.1,.9,sin(a+r.x*17.)*.5+.5);      // 弧の一部だけが残る
      v += (sin(d*cell*(.20+.16*r.y)+r.x*6.283+noise(g*3.1)*3.)*.5)*arc*smoothstep(.95,.4,d)*smoothstep(0.,.25,d);
    }
  }
  return clamp(.5+v*.55,0.,1.);
}

void main(){
  vec2 p=vec2(gl_FragCoord.x, uRes.y-gl_FragCoord.y)/uPx;
  float s = fib(p)-fib(p+vec2(1.,1.3));
  s += .45*(fib(p*.53+77.)-fib(p*.53+77.+vec2(.7,.9)));
  float cloud = fbm(p*.0042)-.5 + (fbm(p*.021)-.5)*.35 + (noise(p*.31)-.5)*.10;
  float g = noise(p*.83)*.42 + noise(p*1.71+9.)*.33 + fib(p*1.3+31.)*.55 - .15;
  g = smoothstep(.12,.88,g);
  o = vec4(.5+s*1.35+cloud*.11, g, wood(p), baren(p));
}`;

  /* ---- 星。紙の点として残す ---- */
  const STAR_V = HEAD + `
layout(location=0) in vec3 aStar;   // 赤経, 赤緯 (ラジアン), 等級
uniform mat3 uSky;                  // 赤道座標 → 画面の右・上・奥
uniform vec2 uSize;
uniform vec3 uView;                 // 中心x, 地平線y, 焦点距離 (px)
uniform float uPx, uTime, uLimit;
out float vA; out float vR;
void main(){
  float cd=cos(aStar.y);
  vec3 d=uSky*vec3(cd*cos(aStar.x), cd*sin(aStar.x), sin(aStar.y));
  vec2 p=vec2(uView.x+d.x/d.z*uView.z, uView.y-d.y/d.z*uView.z);
  float vis = uLimit-aStar.z;
  float low = smoothstep(.0,.16,d.y);
  float tw = 1.-.30*(1.-low)*(.5+.5*sin(uTime*(2.1+fract(aStar.x*91.)*2.7)+aStar.x*777.));
  float r = (.50+.36*pow(max(0.,5.4-aStar.z),.86))*uPx*mix(.62,1.,low);
  vR=r; vA=clamp(vis*.8,0.,1.)*tw*mix(.70,1.,low);
  gl_PointSize=ceil(r*2.+3.);
  gl_Position=vec4(p/uSize*vec2(2,-2)+vec2(-1,1),0,1);
  if(d.z<.15||d.y<.002||vis<=0.) gl_Position=vec4(9,9,9,1);
}`;
  const STAR_F = HEAD + `
in float vA; in float vR; out vec4 o;
void main(){
  vec2 q=(gl_PointCoord-.5)*ceil(vR*2.+3.);
  float a=1.-smoothstep(vR-.65,vR+.65,length(q));
  o=vec4(a*vA);
}`;

  /* ---- 摺り ---- */
  const MAIN = HEAD + NOISE + `
uniform vec2 uRes;
uniform float uPx, uTime, uInk, uStripInk;
uniform vec4 uStone;               // 石の足もとx, y, 大きさ, 有無
uniform vec4 uPrint, uStrip;      // x, y, w, h (画素, 左上原点)
uniform vec3 uView;               // 中心x, 地平線y, 焦点距離 (絵の中の画素)
uniform sampler2D uStatic, uWords, uStars, uLut;
uniform vec4 uMoon;               // x, y(地平線から上), 半径, cos(位相角)
uniform vec4 uLimb;               // 光る側の向き(xy), 地球照, 月の有無
uniform vec4 uGlow;               // 月のまわり(近・遠), 月白, 月白の広がり
uniform vec3 uWave;               // 風向き, 傾き, 目の高さ
uniform vec4 uSea;                // 濃淡の強さ, 光の道の強さ, 縁取り, 波の大きさ
uniform vec4 uCloud;              // 筋の数, 太さ, 流れ, 濃さ
uniform vec4 uLit;                // 文字の明るさ, 岸, 漁火, 天の川
uniform vec4 uShore;              // 岸のインク
uniform vec3 uTide;               // 寄せ引き(-1..1), 泡の量, 泡の白さ
uniform mat3 uGal;                // 画面の右・上・奥 → 銀河座標
uniform vec4 uWaves[60];          // kx, ky, ω, 初期位相
uniform vec4 uPhase[31];          // 帯の月: cos(位相角), 向きx, 向きy, 有無
uniform int uCount;
out vec4 o;

const vec3 BERO=vec3(1.60,.77,.46), SUMI=vec3(1.02,1.00,.95), BENI=vec3(.07,1.02,.58), KIHADA=vec3(.03,.17,1.10);
const vec3 PAPER=vec3(.838,.872,.898);

vec4 lut(float row, float x){
  float f=clamp(x,0.,1.)*95.; int i=int(f); int y=int(row);
  return mix(texelFetch(uLut,ivec2(i,y),0), texelFetch(uLut,ivec2(min(i+1,95),y),0), fract(f));
}

/* 月の形。d は月の半径を1とした座標(上が正)。返すのは紙のまま残る割合 */
vec3 moonShape(vec2 d, float cosPhase, vec2 limb, float aa){
  float ang=atan(d.y,d.x);
  float r=length(d)+.0045*sin(ang*3.+1.)+.0035*sin(ang*7.+4.);
  float disc=1.-smoothstep(1.-aa,1.+aa,r);
  float a=dot(d,limb), b=dot(d,vec2(-limb.y,limb.x));
  float w=max(0.,1.-b*b);
  float edge=-cosPhase*sqrt(w);
  /* 月の縁は彫り、欠けぎわはぼかす。縁の近くではぼかしを細くして、角を立てない */
  float soft=mix(.035,.15,smoothstep(-.75,.35,cosPhase))*(1.-smoothstep(.93,1.,cosPhase))*sqrt(w)+aa*.6;
  float lit=smoothstep(edge-soft,edge+soft,a+soft*.25);
  if(cosPhase>.997) lit=1.;
  return vec3(disc*lit, disc, lit);
}

/* 海面の傾き。遠くほど大きな波だけを見る(どの距離でも同じ細かさの絵になる) */
vec2 slope(vec2 P, float t){
  float o0=log2(uSea.w*pow(t,.70));
  float base=floor(o0), f=o0-base;
  vec2 s=vec2(0);
  for(int j=-1;j<=2;j++){
    float x=float(j)-f;
    float w=exp(-x*x*.62);
    int oct=int(base)+j+4;
    if(oct<0||oct>11) continue;
    for(int i=0;i<5;i++){
      vec4 k=uWaves[oct*5+i];
      s+=normalize(k.xy)*cos(dot(k.xy,P)-k.z*uTime+k.w)*w;
    }
  }
  return s*.52;
}

/* 岸の線。絵の幅・高さを1とした座標で、右端から左下へ下る。縦長の絵では裾を長くひく */
float shoreLine(float u){
  float s=max(0.,1.02-u)/mix(.60,.80,smoothstep(.95,1.30,uPrint.w/uPrint.z));
  return .742+.258*pow(s,1.72)+(noise(vec2(u*6.,2.))-.5)*.012*s+(noise(vec2(u*31.,5.))-.5)*.0025;
}

/* 雲の筋。上の縁は彫り、下の縁はぼかす。d は月の中心から、R は月の半径 */
float streak(vec2 d, float R, float i){
  float a=hash1(vec2(i,3.)), b=hash1(vec2(i,7.)), k=hash1(vec2(i,11.));
  float len=R*(3.0+4.6*a), thick=R*(.07+.13*b)*uCloud.y;
  float span=R*19.;
  float x=d.x+R*2.-(mod(k*span+uCloud.z*R*(.75+.5*a), span)-span*.5);
  float t=x/len;
  if(abs(t)>1.) return 0.;
  float row=(mod(i,2.)<.5?-1.:1.)*(.22+.27*i)+.20*(b-.5);
  float body=pow(1.-t*t,.75);
  float y=d.y-R*row-(fbm(vec2(d.x/R*.30+i*7.,i*3.))-.47)*thick*2.2;
  float up=thick*body*(.35+.95*noise(vec2(d.x/R*.95,i*5.)));
  float low=thick*body*(1.1+1.2*noise(vec2(d.x/R*.7,i*9.+2.)));
  return smoothstep(up+.8*uPx,up-.8*uPx,y)*smoothstep(-low,-low*.12,y)*smoothstep(0.,.12,body);
}

float cover(float amount, float order, float g){
  float front=amount*1.75-order*.75;
  return smoothstep(g*.6, g*.6+.4, front);
}

void main(){
  vec2 px=vec2(gl_FragCoord.x, uRes.y-gl_FragCoord.y);
  vec4 st=texelFetch(uStatic, ivec2(gl_FragCoord.xy), 0);
  float shade=st.r-.5, grain=st.g, grainWood=st.b-.5, bar=st.a-.5;
  vec4 D=vec4(0);
  float press=0.;                                   // 版に押された跡

  vec2 p=px-uPrint.xy;
  vec2 S=uPrint.zw;

  /* 版の縁は彫りの分だけ、わずかに揺れる */
  vec2 wob=vec2(noise(vec2(p.y/uPx*.035,3.))-.5, noise(vec2(p.x/uPx*.035,9.))-.5)*1.0*uPx
          +vec2(noise(vec2(p.y/uPx*.4,5.))-.5, noise(vec2(p.x/uPx*.4,1.))-.5)*.4*uPx;
  vec2 q=abs(p+wob-S*.5)-S*.5+2.*uPx;
  float edge=length(max(q,0.))+min(max(q.x,q.y),0.)-2.*uPx;
  float inside=1.-smoothstep(-.6,.6,edge);

  if(abs(edge)<9.*uPx){
    vec2 gr=vec2(q.x>q.y?sign(p.x-S.x*.5):0., q.x>q.y?0.:sign(p.y-S.y*.5));
    press+=dot(gr,vec2(.62,.78))*exp(-pow((edge-1.6*uPx)/(2.2*uPx),2.))*.055;
  }

  if(inside>0.){
    vec2 c=vec2(p.x-uView.x, uView.y-p.y);          // 地平線の中央が原点、上が正
    float F=uView.z;
    float R=uMoon.z;
    float aa=.75/R;
    float skyH=uView.y;
    float seaH=S.y-uView.y;
    float dy=c.y;

    vec3 m=vec3(0);                                 // 紙のまま残すところ
    vec4 sky=vec4(0), sea=vec4(0);
    float paper=0.;
    float isSky=smoothstep(-.5,.5,dy);

    /* 空 */
    if(isSky>0.){
      float h=dy/skyH;
      sky=lut(0.,h);
      sky*=1.+grainWood*vec4(.19,.15,.22,.2)+bar*.06;

      /* 天の川。紙の目で散らす */
      if(uLit.w>0.){
        vec3 g=uGal*normalize(vec3(c/F,1.));
        float lat=asin(clamp(g.z,-1.,1.));
        vec2 lon=normalize(g.xy);                     // 経度は円のまま使い、一周の継ぎ目をつくらない
        float band=exp(-lat*lat*30.)*(.25+1.25*smoothstep(.25,.75,fbm(lon*(6.+lat*10.)+14.)));
        float dust=smoothstep(.46,.72,fbm(lon*(7.+lat*15.)+29.))*exp(-lat*lat*220.);
        band=max(0.,band-dust*.55)*uLit.w*smoothstep(.0,.55,h);
        sky.xy*=1.-vec2(.20,.30)*band;
        float seed=noise(p/uPx*.62+40.)*.62+grain*.38;
        paper=max(paper, smoothstep(.93-.20*band,1.-.15*band,seed)*.62*smoothstep(.0,.25,band));
      }

      vec2 d=(c-uMoon.xy)/R;
      vec3 ms=moonShape(d,uMoon.w,uLimb.xy,aa)*uLimb.w;
      float r=length(d);
      float glow=uGlow.x*exp(-max(0.,r-1.)*1.15)+uGlow.y*exp(-r*.22);
      /* 月白。月が出る前に、地平線がほの白む */
      vec2 e=vec2(c.x-uMoon.x, max(0.,dy))/skyH;
      float dawn=uGlow.z*exp(-e.x*e.x/(uGlow.w*uGlow.w)*1.0-e.y*e.y*22.-e.y*2.2);
      float lift=clamp(glow+dawn,0.,.93);
      sky.xy*=1.-lift*vec2(.62,.92);
      sky.zw*=1.-lift*.5;

      /* 欠けた側は空の色。細い月のときだけ、地球の照り返しでうっすら見える */
      sky.xy*=1.-(ms.y-ms.x)*max(uLimb.z,.09*uLimb.w);

      /* 星 */
      ivec2 ip=ivec2(p);
      float star=texelFetch(uStars, ivec2(ip.x, int(S.y)-1-ip.y), 0).r;
      star*=1.-ms.y;
      star*=1.-smoothstep(0.,.85,lift);
      paper=max(paper,star);
      m=ms;

      /* 薄雲。月の前を横ぎる筋。月にかかったところは淡い藍を一度だけ重ねる */
      if(uCloud.x>0.){
        float veil=0.;
        for(int i=0;i<7;i++){
          if(float(i)>=uCloud.x) break;
          veil=1.-(1.-veil)*(1.-streak(c-uMoon.xy,R,float(i))*min(1.,uCloud.x-float(i)));
        }
        float near=exp(-r*r*.05);
        sky.xy*=1.-veil*mix(-.10,.30,near);
        sky=mix(sky, vec4(.40,.07,0.,0.)*uCloud.w, ms.x*step(.001,veil));
        paper*=1.-veil;
        m.x*=1.-veil;
      }
      paper=max(paper,m.x);
      /* 摺らなかったところは、紙がわずかに高い */
      press-=dot(vec2(d.x,-d.y),vec2(.62,.78))*exp(-pow((r-1.)*R/(1.7*uPx),2.))*.075*ms.z*step(0.,dy);
      /* 月の縁に絵具がわずかに溜まる */
      sky*=1.+.10*exp(-pow((r-1.)*R/(1.6*uPx),2.))*(1.-ms.x)*uLimb.w*step(1.,r);
    }

    /* 海 */
    if(isSky<1.){
      float Y=max(-dy,.25)/F;
      float v=clamp(-dy/seaH,0.,1.);
      float t=uWave.z/(Y+.030);
      vec2 P=vec2(c.x/F*t, t);
      float cw=cos(uWave.x), sw=sin(uWave.x);
      P=vec2(P.x*cw-P.y*sw, P.x*sw+P.y*cw);
      vec2 s=slope(P,t);
      float calm=uWave.y*mix(.55,1.,smoothstep(0.,.35,v));
      vec3 n=normalize(vec3(-s.x*calm*1.15,1.,-s.y*calm));
      vec3 dir=normalize(vec3(c.x/F,-Y,1.));
      vec3 rf=reflect(dir,n);
      rf.y=abs(rf.y);
      vec2 Q=rf.xy/max(rf.z,.05)*F;                 // 波が映している空の場所

      sea=lut(1.,v);
      float up=Q.y/F, flatUp=Y;                     // 高い空を映すほど暗い
      float rel=(up-flatUp)/(2.*uWave.y+1e-4);
      float fw=clamp(fwidth(rel)*.8,.02,1.2);
      float dark1=smoothstep(.55-fw,.55+fw,rel);
      float dark2=smoothstep(1.25-fw,1.25+fw,rel);
      float light=smoothstep(.75-fw,.75+fw,-rel);
      float con=uSea.x*mix(.35,1.,smoothstep(0.,.5,v));
      sea.xy*=1.+con*(dark1*.26+dark2*.30-light*.24);
      sea*=1.+bar*.05+grainWood*.06;

      /* 光の道。月の像が波に割られて並ぶ。そこだけ摺らない */
      vec2 d=(Q-uMoon.xy)/R;
      float far=length(d);
      float w=clamp(fwidth(far)*.75,aa,1.1);
      vec3 g=moonShape(d/1.02,uMoon.w,uLimb.xy,w)*uLimb.w*uSea.y;
      float halo=(1.-smoothstep(1.5-w,1.5+w,far))*uLimb.w*uSea.y*uSea.z;
      sea.xy*=1.-halo*.42;
      float wide=exp(-pow((Q.x-uMoon.x)/(R*5.),2.))*uGlow.y*uSea.y;
      sea.xy*=1.-.38*wide;
      /* 月白は海にも映る */
      float e=(c.x-uMoon.x)/skyH;
      sea.xy*=1.-uGlow.z*.62*exp(-e*e/(uGlow.w*uGlow.w)*1.3)*exp(-v*4.2);
      paper=mix(max(paper,g.x),paper,isSky);

      /* 漁火 */
      if(uLit.z>0.){
        for(int i=0;i<4;i++){
          float fi=float(i);
          float bx=(-.31+.115*fi+.03*sin(fi*5.+1.))*S.x;
          vec2 bd=vec2(c.x-bx,dy+1.5*uPx);
          float wob2=s.x*3.*uPx*(1.+v*20.);
          float trail=exp(-pow((bd.x+wob2)/(1.5*uPx),2.))*exp(-v*9.)*smoothstep(-.1,.5,s.y+.25);
          sea.xy*=1.-.75*trail*uLit.z;
          sea.w+=.55*trail*uLit.z;
        }
      }
    }

    vec4 dens=mix(sea,sky,isSky);
    /* 地平線。版がほんの少しずれて、紙が髪の毛ほど覗く */
    float hair=exp(-pow((dy+.2*uPx)/(.55*uPx),2.))*(.25+.5*noise(vec2(p.x/uPx*.02,2.)));
    dens*=1.-.32*hair;

    if(uLit.z>0.){
      for(int i=0;i<4;i++){
        float fi=float(i);
        float bx=(-.31+.115*fi+.03*sin(fi*5.+1.))*S.x;
        float r=length(vec2(c.x-bx,dy-1.2*uPx))/uPx;
        float core=1.-smoothstep(1.3,2.1,r);
        float ha=exp(-r*r*.02)*.5;
        dens.xy*=1.-uLit.z*max(core,ha);
        dens.w+=uLit.z*(core*.35+ha*.55); dens.z+=uLit.z*(core*.03+ha*.10);
      }
    }

    /* 岸。濡れた砂は空を映し、波打ちぎわの泡は摺り残す */
    vec4 wd=texelFetch(uWords, ivec2(p), 0);          // r 文字, g ぼかした文字, b 石
    if(uLit.y>0.){
      float u=p.x/S.x, v=p.y/S.y;
      float depth=clamp((v-.742)/.258,0.,1.);         // 手前ほど寄せ引きが大きく見える
      float lap=uTide.x*(.004+.014*depth)*(1.+.35*sin(u*5.+uTime*.21));
      float line=shoreLine(u);
      float ds=(v-line-lap)*S.y;                      // 正が陸
      float dw=(v-line+(.004+.014*depth))*S.y;        // 波が届くいちばん奥からの距離
      float land=smoothstep(-.6,.6,ds);
      vec4 sand=uShore*(1.+(grain-.5)*.22+bar*.05+grainWood*.07);
      float far=max(0.,ds)/((.020+.150*depth)*S.y);
      float wet=exp(-far*1.15);
      sand=mix(sand, lut(0.,.10+.25*depth)*1.10+uShore*.16, wet*.74);
      for(int i=1;i<4;i++){                           // 前の波が残した跡
        float fi=float(i);
        float mk=ds/S.y-(.012+.050*depth)*fi*(1.+.25*noise(vec2(u*5.,fi*7.)))-.006*noise(vec2(u*16.,fi));
        sand.xy*=1.+.10*exp(-fi*.35)*smoothstep(.0012,-.0004,abs(mk)-.0006);
      }
      dens=mix(dens,sand,land);
      paper*=1.-land;
      float px1=uPx*(.55+1.1*depth);
      float fo=noise(vec2(u*42.,uTime*.10+3.))*.6+noise(vec2(u*140.,uTime*.16))*.4;
      float wid=(.5+3.4*smoothstep(.30,.85,fo)*(.5+.5*uTide.y))*px1;
      float foam=smoothstep(-wid-.7*px1,-wid+.4*px1,ds)*(1.-smoothstep(-.3*px1,.9*px1,ds));
      paper=max(paper,foam*uTide.z);
      press+=.022*exp(-pow((v-line)*S.y/(1.5*uPx),2.));
    }
    press+=.020*exp(-pow(dy/(1.1*uPx),2.))*step(p.y/S.y,shoreLine(p.x/S.x));

    /* 石。月のほうを向いた縁だけが光る。足もとは砂にうもれる */
    if(uStone.w>0.){
      float stone=wd.b;
      float side=texelFetch(uWords, ivec2(p+vec2(-2.4,-1.5)*uPx), 0).b;
      float face=fbm(p/uPx*vec2(.030,.022)+5.);
      float foot=smoothstep(.930,.905,p.y/S.y+(noise(vec2(p.x/uPx*.06,4.))-.5)*.022);
      vec2 at=(p-uStone.xy)/uStone.z;
      float shadow=exp(-pow((at.x-.24)/1.28,4.))*exp(-pow((at.y+.03)/.15,2.))*(1.-stone*foot);
      vec4 rock=(uShore*vec4(.96,1.10,1.,1.)+vec4(.10,.30,0.,0.))*(.80+.42*face+(grain-.5)*.30);
      dens=mix(dens, rock, stone*foot);
      dens.xy*=1.+.26*shadow;
      paper=mix(paper, clamp(stone-side,0.,1.)*(.35+.65*noise(p/uPx*.11))*uLit.x, stone*foot);
    }

    /* 紙の目。薄いところほど絵具がのりきらない */
    float thin=exp(-(dens.x+dens.y)*.55);
    dens*=1.+(grain-.5)*mix(.16,.46,thin);
    float pin=smoothstep(.972,1.,grain)*.5;           // 目に残る小さな白
    dens*=1.-pin;

    dens*=1.-paper;

    /* 文字。摺り残しなので、月が出るまでは空より少し薄いだけ */
    dens*=1.+.10*wd.g*(1.-wd.r);
    dens*=1.-wd.r*mix(.30,1.,uLit.x);
    ivec2 lean=ivec2(vec2(1.0,1.25)*uPx+.5);
    press+=(texelFetch(uWords, ivec2(p)+lean, 0).g-texelFetch(uWords, ivec2(p)-lean, 0).g)*.13;

    /* 摺り。藍から順に、右から左へばれんを運ぶ */
    float ox=1.-p.x/S.x, oy=p.y/S.y;
    float sw1=.12*sin(oy*9.+ox*3.)+bar*.35;
    float a=uInk;
    dens.x*=cover(clamp(a*1.55,0.,1.),       clamp(ox*.8+oy*.1+sw1,0.,1.), grain);
    dens.z*=cover(clamp(a*1.6-.1,0.,1.),     clamp(ox*.7+oy*.2+sw1,0.,1.), grain);
    dens.w*=cover(clamp(a*1.6-.1,0.,1.),     clamp(ox*.7+oy*.2+sw1,0.,1.), grain);
    dens.y*=cover(clamp(a*1.75-.75,0.,1.),   clamp(ox*.6+oy*.3-sw1,0.,1.), grain);

    /* 縁に溜まる絵具 */
    dens*=1.+.16*exp(-pow((edge+1.4*uPx)/(1.1*uPx),2.));
    D=dens*inside;
  }

  /* 三十夜の帯 */
  vec2 b=px-uStrip.xy;
  if(uStripInk>0. && b.y>-6.*uPx && b.y<uStrip.w+6.*uPx && b.x>-6.*uPx && b.x<uStrip.z+6.*uPx){
    vec2 bw=vec2(noise(vec2(b.y/uPx*.05,13.))-.5, noise(vec2(b.x/uPx*.05,19.))-.5)*1.3*uPx;
    vec2 bq=abs(b+bw-uStrip.zw*.5)-uStrip.zw*.5;
    float be=max(bq.x,bq.y);
    float bin=1.-smoothstep(-.6,.6,be);
    if(bin>0.){
      float cw=uStrip.z/float(uCount);
      float id=clamp(floor(b.x/cw),0.,float(uCount-1));
      vec4 ph=uPhase[int(id)];
      float r=min(cw,uStrip.w)*.315;
      vec2 d=vec2(b.x-(id+.5)*cw, uStrip.w*.5-b.y)/r;
      vec3 ms=moonShape(d,ph.x,ph.yz,.7/r)*ph.w;
      vec4 dens=vec4(2.35,1.0,0.,0.)*(1.+grainWood*.16+bar*.08);
      dens*=1.+(grain-.5)*.18;
      dens.xy*=1.-(ms.y-ms.x)*.10;
      dens*=1.-ms.x;
      dens*=cover(clamp(uStripInk*1.2,0.,1.), clamp(1.-b.x/uStrip.z,0.,1.), grain);
      dens*=1.+.14*exp(-pow((be+1.2*uPx)/(1.*uPx),2.));
      D+=dens*bin;
    }
    vec2 bs=vec2(bq.x>bq.y?sign(b.x-uStrip.z*.5):0., bq.x>bq.y?0.:sign(b.y-uStrip.w*.5));
    press+=dot(bs,vec2(.62,.78))*exp(-pow((be-1.4*uPx)/(1.8*uPx),2.))*.05;
  }

  vec3 tone=exp(-(BERO*D.x+SUMI*D.y+BENI*D.z+KIHADA*D.w));
  float wet=1.-exp(-(D.x+D.y)*.8);
  float light=1.+shade*mix(.34,.56,wet)+press;
  vec3 col=PAPER*tone*light;
  col=mix(col*12.92, 1.055*pow(max(col,1e-5),vec3(1./2.4))-.055, step(.0031308,col));
  col+=(hash1(px+fract(uTime)*61.)-.5)/255.;
  o=vec4(col,1.);
}`;

  /* 版を彫りはじめる。できあがりは finish で確かめる */
  function carve(gl, vs, fs) {
    const prog = gl.createProgram();
    const shaders = [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].map(([type, src]) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      gl.attachShader(prog, sh);
      return sh;
    });
    gl.linkProgram(prog);
    return { prog, shaders };
  }
  function finish(gl, { prog, shaders }) {
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS) && !gl.isContextLost()) {
      throw new Error('shader: ' + gl.getProgramInfoLog(prog) + '\n' + shaders.map((s) => gl.getShaderInfoLog(s)).join('\n'));
    }
    const u = {};
    for (let i = 0, n = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS); i < n; i++) {
      const name = gl.getActiveUniform(prog, i).name;
      u[name.replace('[0]', '')] = gl.getUniformLocation(prog, name);
    }
    return { prog, u };
  }

  /* 決まった並びの乱数。だれが開いても同じ紙、同じ波になる */
  function seeded(a) {
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* 楮の繊維を一本ずつ引いた、継ぎ目のない紙の起伏 */
  function fibers() {
    const N = 1024, c = document.createElement('canvas');
    c.width = c.height = N;
    const g = c.getContext('2d'), rnd = seeded(1222);
    g.fillStyle = '#808080';
    g.fillRect(0, 0, N, N);
    g.lineCap = 'round';
    for (let i = 0; i < 7000; i++) {
      const long = rnd() < 0.035;
      const len = long ? 90 + rnd() * 130 : 10 + rnd() * 52;
      const a = rnd() * Math.PI * 2, bend = (rnd() - 0.5) * (long ? 1.8 : 1.6);
      const x = rnd() * N, y = rnd() * N;
      const x1 = Math.cos(a) * len * 0.5, y1 = Math.sin(a) * len * 0.5;
      const x2 = Math.cos(a + bend) * len, y2 = Math.sin(a + bend) * len;
      g.strokeStyle = rnd() < 0.55 ? '#fff' : '#000';
      g.globalAlpha = long ? 0.05 + rnd() * 0.07 : 0.03 + rnd() * 0.075;
      g.lineWidth = long ? 0.9 + rnd() * 1.2 : 0.7 + rnd() * 1.3;
      const reach = len + 4;
      for (let oy = -N; oy <= N; oy += N) for (let ox = -N; ox <= N; ox += N) {
        const X = x + ox, Y = y + oy;
        if (X < -reach || Y < -reach || X > N + reach || Y > N + reach) continue;
        g.beginPath();
        g.moveTo(X, Y);
        g.quadraticCurveTo(X + x1, Y + y1, X + x2, Y + y2);
        g.stroke();
      }
    }
    /* 紙らしく角を落とす。端がつながるように、まわりの分も描く */
    const soft = document.createElement('canvas');
    soft.width = soft.height = N;
    const h = soft.getContext('2d');
    [[-0.6, -0.3], [0.6, 0.3], [0.3, -0.6], [-0.3, 0.6]].forEach(([dx, dy], i) => {
      h.globalAlpha = 1 / (i + 1);
      for (let oy = -N; oy <= N; oy += N) for (let ox = -N; ox <= N; ox += N) h.drawImage(c, ox + dx, oy + dy);
    });
    return soft;
  }

  /* 波。12の幅の帯に5つずつ */
  function waves(dir, spread) {
    const rnd = seeded(77), out = new Float32Array(240);
    for (let o = 0; o < 12; o++) for (let i = 0; i < 5; i++) {
      const L = Math.pow(2, o - 4 + (i + rnd()) / 5 - 0.5);
      const k = (2 * Math.PI) / L;
      const a = dir + ((i * 2) % 5 / 4 - 0.5) * 2 * spread + (rnd() - 0.5) * 0.35;
      out.set([Math.sin(a) * k, Math.cos(a) * k, Math.sqrt(9.81 * k), rnd() * Math.PI * 2], (o * 5 + i) * 4);
    }
    return out;
  }

  const HORIZON = 0.6;

  class Print {
    constructor(canvas) {
      /* まだ摺っていないあいだは透けて、下の紙の色が見える */
      const gl = canvas.getContext('webgl2', { antialias: false, alpha: true, depth: false, stencil: false, powerPreference: 'high-performance' });
      if (!gl) throw new Error('WebGL2 が使えません');
      this.gl = gl;
      this.canvas = canvas;
      this.plates = [carve(gl, VERT, PAPER), carve(gl, STAR_V, STAR_F), carve(gl, VERT, MAIN)];
      this.parallel = gl.getExtension('KHR_parallel_shader_compile');
      this.vao = gl.createVertexArray();

      this.fiberTex = this.texture(gl.REPEAT, gl.LINEAR_MIPMAP_LINEAR);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, fibers());
      gl.generateMipmap(gl.TEXTURE_2D);

      this.staticTex = this.texture(gl.CLAMP_TO_EDGE, gl.NEAREST);
      this.staticFbo = gl.createFramebuffer();
      this.wordTex = this.texture(gl.CLAMP_TO_EDGE, gl.NEAREST);
      this.starTex = this.texture(gl.CLAMP_TO_EDGE, gl.NEAREST);
      this.starFbo = gl.createFramebuffer();
      this.lutTex = this.texture(gl.CLAMP_TO_EDGE, gl.NEAREST);
      this.waveData = waves(0.0, 0.95);

      this.starVao = gl.createVertexArray();
      this.starCount = 0;
      this.words = document.createElement('canvas');
    }

    /* 版が彫りあがったか。確かめられないブラウザでは、finish で待つ */
    carved() {
      return !this.parallel || this.plates.every(({ prog }) => this.gl.getProgramParameter(prog, this.parallel.COMPLETION_STATUS_KHR));
    }
    finish() {
      [this.paper, this.star, this.main] = this.plates.map((p) => finish(this.gl, p));
    }

    texture(wrap, filter) {
      const gl = this.gl, t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter === gl.NEAREST ? gl.NEAREST : gl.LINEAR);
      return t;
    }

    setStars(base64) {
      const gl = this.gl, bin = atob(base64), n = bin.length / 5;
      const a = new Float32Array(n * 3);
      const at = (i) => bin.charCodeAt(i);
      for (let i = 0; i < n; i++) {
        const o = i * 5;
        a[i * 3] = ((at(o) | (at(o + 1) << 8)) / 65535) * Math.PI * 2;
        a[i * 3 + 1] = ((at(o + 2) | (at(o + 3) << 8)) / 65535) * Math.PI - Math.PI / 2;
        a[i * 3 + 2] = at(o + 4) / 32 - 2;
      }
      gl.bindVertexArray(this.starVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, a, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
      gl.bindVertexArray(null);
      this.starCount = n;
      this.starData = a;
    }

    /* 画面の大きさと、絵・帯の位置(CSS px)が決まったら呼ぶ */
    resize(width, height, scale, print, strip) {
      const gl = this.gl;
      const w = Math.max(1, Math.round(width * scale)), h = Math.max(1, Math.round(height * scale));
      const px = (r) => [Math.round(r.x * scale), Math.round(r.y * scale), Math.round(r.w * scale), Math.round(r.h * scale)];
      this.scale = scale;
      this.printRect = px(print);
      this.stripRect = px(strip);
      if (this.canvas.width !== w || this.canvas.height !== h || !this.ready) {
        this.canvas.width = w;
        this.canvas.height = h;
        gl.bindTexture(gl.TEXTURE_2D, this.staticTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.staticFbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.staticTex, 0);
        gl.viewport(0, 0, w, h);
        gl.disable(gl.BLEND);
        gl.useProgram(this.paper.prog);
        gl.uniform2f(this.paper.u.uRes, w, h);
        gl.uniform1f(this.paper.u.uPx, scale);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.fiberTex);
        gl.uniform1i(this.paper.u.uFiber, 0);
        gl.bindVertexArray(this.vao);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      const [, , pw, ph] = this.printRect;
      gl.bindTexture(gl.TEXTURE_2D, this.starTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, pw, ph, 0, gl.RED, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.starFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.starTex, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      this.ready = true;
    }

    /*
     * 文字の版。glyphs: [{ch, x, y, rot, size, alpha}] 座標は絵の中の画素。
     * 赤に文字、緑にぼかした文字(紙の起伏に使う)、青に石の形を入れる。
     */
    setWords(glyphs, font, stone) {
      const gl = this.gl, [, , w, h] = this.printRect, c = this.words;
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
      const g = c.getContext('2d');
      const plate = this.plate || (this.plate = document.createElement('canvas'));
      if (plate.width !== w || plate.height !== h) { plate.width = w; plate.height = h; }
      const t = plate.getContext('2d');
      const stamp = (colour, blur) => {
        t.globalCompositeOperation = 'source-over';
        t.clearRect(0, 0, w, h);
        t.fillStyle = colour;
        for (const k of glyphs) {
          t.save();
          t.translate(k.x, k.y);
          t.rotate((k.rot || 0) * Math.PI / 180);
          t.font = `${k.size}px ${font}`;
          t.textAlign = 'center';
          t.textBaseline = 'middle';
          t.globalAlpha = k.alpha == null ? 1 : k.alpha;
          t.fillText(k.ch, 0, 0);
          t.restore();
        }
        if (!blur) { g.drawImage(plate, 0, 0); return; }
        /* 少しずつずらして重ね、ぼかす */
        g.globalAlpha = 1 / 13;
        g.drawImage(plate, 0, 0);
        for (let i = 0; i < 12; i++) {
          const a = i * 2.4, r = blur * 2 * Math.sqrt((i + 0.5) / 12);
          g.drawImage(plate, Math.cos(a) * r, Math.sin(a) * r);
        }
        g.globalAlpha = 1;
      };
      g.globalCompositeOperation = 'source-over';
      g.fillStyle = '#000';
      g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = 'lighter';
      stamp('#0f0', 1.1 * this.scale);
      stamp('#f00', 0);
      this.stone = stone ? [stone.x, stone.y, stone.k, 1] : [0, 0, 1, 0];
      if (stone) {
        g.fillStyle = '#00f';
        g.fill(stone.path);
      }
      g.globalCompositeOperation = 'source-over';
      gl.bindTexture(gl.TEXTURE_2D, this.wordTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, c);
    }

    /* 絵の寸法(画素)。cx は視線の中心、hy は地平線、f は焦点距離、unit は月などの大きさの基準 */
    view() {
      const [, , w, h] = this.printRect, unit = Math.sqrt(w * h);
      return { w, h, unit, cx: w / 2, hy: Math.round(h * HORIZON), f: unit * 0.76 };
    }

    render(s) {
      const gl = this.gl, V = this.view(), pw = V.w, ph = V.h;
      const view = [V.cx, V.hy, V.f];

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.starFbo);
      gl.viewport(0, 0, pw, ph);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (s.stars > 0 && s.sky3) {
        const u = this.star.u;
        gl.useProgram(this.star.prog);
        gl.enable(gl.BLEND);
        gl.blendEquation(gl.MAX);
        gl.uniformMatrix3fv(u.uSky, true, s.sky3);
        gl.uniform2f(u.uSize, pw, ph);
        gl.uniform3f(u.uView, view[0], view[1], view[2]);
        gl.uniform1f(u.uPx, this.scale);
        gl.uniform1f(u.uTime, s.time);
        gl.uniform1f(u.uLimit, s.stars);
        gl.bindVertexArray(this.starVao);
        gl.drawArrays(gl.POINTS, 0, this.starCount);
        gl.disable(gl.BLEND);
        gl.blendEquation(gl.FUNC_ADD);
      }

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      const u = this.main.u;
      gl.useProgram(this.main.prog);
      const bind = (unit, tex, loc) => {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.uniform1i(loc, unit);
      };
      bind(1, this.staticTex, u.uStatic);
      bind(2, this.wordTex, u.uWords);
      bind(3, this.starTex, u.uStars);
      bind(4, this.lutTex, u.uLut);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 96, 2, 0, gl.RGBA, gl.FLOAT, s.lut);

      gl.uniform2f(u.uRes, this.canvas.width, this.canvas.height);
      gl.uniform1f(u.uPx, this.scale);
      gl.uniform1f(u.uTime, s.time);
      gl.uniform1f(u.uInk, s.ink);
      gl.uniform1f(u.uStripInk, s.stripInk);
      gl.uniform4fv(u.uStone, this.stone);
      gl.uniform4fv(u.uPrint, this.printRect);
      gl.uniform4fv(u.uStrip, this.stripRect);
      gl.uniform3f(u.uView, view[0], view[1], view[2]);
      gl.uniform4f(u.uMoon, s.moon.x, s.moon.y, s.moon.r * V.unit, s.moon.cosPhase);
      gl.uniform4f(u.uLimb, Math.cos(s.moon.dir), Math.sin(s.moon.dir), s.moon.earthshine, s.moon.on);
      gl.uniform4fv(u.uGlow, s.glow);
      gl.uniform3fv(u.uWave, s.wave);
      gl.uniform4fv(u.uSea, s.sea);
      gl.uniform4fv(u.uCloud, s.cloud);
      gl.uniform4fv(u.uLit, s.lit);
      gl.uniform4fv(u.uShore, s.shore);
      gl.uniform3fv(u.uTide, s.tide);
      gl.uniformMatrix3fv(u.uGal, true, s.gal);
      gl.uniform4fv(u.uWaves, this.waveData);
      gl.uniform4fv(u.uPhase, s.phases);
      gl.uniform1i(u.uCount, s.count);
      gl.bindVertexArray(this.vao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  }

  root.Print = Print;
})(window);
