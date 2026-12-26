// A skin in atlas pixel coordinates. Joint weights stay in bind space, so the
// damp patches follow the head and shoulders when the kitten leans in.
const vs = `#version 300 es
precision highp float;
layout(location=0) in vec2 point;
uniform highp int pose;
uniform vec4 body; // breath, flinch, twitch, time
uniform vec4 face; // lean x/y, knead, curl
uniform float lap;
out vec2 p;
float field(vec2 q,vec2 radius) { q/=radius; return exp(-dot(q,q)); }
vec2 turn(vec2 d,float a) {
  return mat2(cos(a),sin(a),-sin(a),cos(a))*d;
}
void main(){
  p=point;
  vec2 q=p;
  float breath=body.x, fear=body.y, t=body.w;
  vec2 place;
  if (pose==0) {
    vec2 d=p-vec2(307,244);
    float head=1.-smoothstep(.72,1.22,length(d/vec2(211,214)));
    float side=sign(d.x);
    vec2 base=vec2(307.+side*102.,166.);
    float ear=(1.-smoothstep(78.,230.,p.y))*smoothstep(45.,105.,abs(d.x))*(1.-smoothstep(176.,256.,abs(d.x)));
    float angle=side*(fear*.63+body.z*(side<0.?1.:-.6));
    q+=ear*(turn(p-base,angle)-(p-base)+vec2(30.*side,27.)*fear);
    q+=head*face.xy;
    q.y+=fear*23.*head;
    q.y-=breath*field(p-vec2(442,242),vec2(240,154))*9.;
    q.x+=breath*field(p-vec2(598,258),vec2(130,185))*6.;
    q.y+=face.z*11.*(field(p-vec2(323,460),vec2(43,52))-field(p-vec2(404,465),vec2(43,52)));
    q=vec2(375,470)+(q-vec2(375,470))*(1.-fear*.12);
    place=vec2(24,274)+q*.397+vec2(12.+sin(t*65.)*1.3,-18.+sin(t*83.)*.98)*fear;
  } else if (pose==1) {
    float chin=field(p-vec2(310,390),vec2(180,175));
    q.y+=lap*21.*smoothstep(426.,460.,p.y)*chin;
    q.y+=chin*(sin(t*4.)*5.+lap*6.+face.y);
    q.y-=breath*field(p-vec2(445,151),vec2(220,156))*9.;
    place=vec2(9,280)+q*.402;
  } else {
    float tail=smoothstep(357.,435.,p.y)*smoothstep(210.,311.,p.x);
    q+=vec2(79.,38.)*tail*(1.-face.w);
    q.y-=breath*(4.+7.*field(p-vec2(477,177),vec2(178,159)));
    q.y+=face.z*13.*(field(p-vec2(177,382),vec2(50,45))-field(p-vec2(240,399),vec2(39,36)));
    place=vec2(24,303)+q*.373;
  }
  gl_Position=vec4(place.x/170.-1.,1.-(place.y-230.)/150.,0,1);
}`;

const fs = `#version 300 es
precision highp float;
uniform sampler2D art;
uniform highp int pose;
uniform vec4 dry;
uniform float rump;
uniform vec4 eyes; // blink, dilation, gaze x/y
uniform float lap;
in vec2 p;
out vec4 color;
vec4 ink(vec2 v) {
  return texture(art,v/vec2(1536.,1024.));
}
float zoneWeight(vec2 center,vec2 radius) {
  vec2 d=(p-center)/radius;
  return exp(-dot(d,d));
}
void main(){
  vec4 c;
  if(pose==0){
    vec4 w=vec4(zoneWeight(vec2(299,103),vec2(176,117)),zoneWeight(vec2(270,275),vec2(175,134)),
                zoneWeight(vec2(553,157),vec2(117,128)),zoneWeight(vec2(430,360),vec2(135,122)));
    float z=zoneWeight(vec2(609,320),vec2(112,140));
    float f=(dot(w,dry)+rump*z)/(dot(w,vec4(1))+z+.00001);
    float rightEye=step(298.,p.x);
    vec2 center=mix(vec2(239,225),vec2(358,233),rightEye);
    vec2 d=p-center;
    float lid=eyes.x;
    float r=length(d/vec2(29.,26.));
    vec2 uv=p;
    float mask=1.-smoothstep(.92,1.42,r);
    float slit=1.-lid*.965;
    // Compress the painted iris into the slit, pulling short fur over both lids.
    float bow=3.5*(1.-d.x*d.x/784.);
    float y=d.y-lid*bow;
    float ay=abs(y);
    float edge=slit*24.;
    float row=ay<edge ? ay/slit : 24.+(ay-edge)*.34;
    uv.y=mix(p.y,center.y+sign(y)*row,mask);
    vec2 iris=uv-center;
    float pupil=1.-smoothstep(11.,23.,length(iris));
    uv.x-=pupil*(iris.x*eyes.y+eyes.z);
    uv.y-=pupil*(iris.y*max(0.,eyes.y)+eyes.w);
    vec2 offset=vec2(734.+3.*(1.-rightEye),-4.);
    offset=mix(offset,vec2(759.,0.),smoothstep(416.,624.,p.x));
    offset=mix(offset,vec2(739.,0.),smoothstep(320.,453.,p.y));
    c=mix(ink(uv),ink(uv+offset),smoothstep(.015,.96,f));
    float line=(1.-smoothstep(1.,3.,ay))*mask*smoothstep(.72,1.,lid);
    c.rgb=mix(c.rgb,vec3(.095,.075,.063),line);
  } else if(pose==1) {
    c=ink(p+vec2(0,512));
    if(p.y>433. && p.x>288. && p.x<343.) c*=smoothstep(.0,.35,lap);
  } else {
    c=ink(p+vec2(768,512));
  }
  color=c*vec4(.98,.967,.955,1.);
}`;

export function rig(canvas, image) {
  const gl=canvas.getContext('webgl2',{alpha:true,antialias:false,depth:false});
  if (!gl) return fallback(canvas,image);
  const program=gl.createProgram();
  for (const [kind,src] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]) {
    const shader=gl.createShader(kind);
    gl.shaderSource(shader,src);
    gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program,shader);
  }
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const loc=Object.fromEntries(['pose','body','face','dry','rump','eyes','lap'].map(k=>[k,gl.getUniformLocation(program,k)]));
  const grid=[];
  for(let y=0;y<512;y+=8) for(let x=0;x<768;x+=8)
    grid.push(x,y,x+8,y,x,y+8,x+8,y,x,y+8,x+8,y+8);
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(grid),gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
  gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  return s=>{
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform4f(loc.body,s.breath,s.fear,s.twitch,s.t);
    gl.uniform4f(loc.face,s.leanX,s.leanY,s.knead,s.curl);
    gl.uniform4f(loc.eyes,s.blink,s.dilate,s.lookX,s.lookY);
    gl.uniform4f(loc.dry,...s.dry.slice(0,4));
    gl.uniform1f(loc.rump,s.dry[4]);
    gl.uniform1f(loc.lap,s.lap);
    gl.uniform1i(loc.pose,s.pose);
    gl.drawArrays(gl.TRIANGLES,0,grid.length/2);
  };
}

// Older embedded browsers with WebGL disabled can still finish the story.
function fallback(canvas,img) {
  const g=canvas.getContext('2d');
  g.scale(2,2);
  return s=>{
    g.clearRect(0,0,340,300);
    if(s.pose===2) g.drawImage(img,768,512,768,512,30,65-3*s.breath,286,191);
    else if(s.pose===1) g.drawImage(img,0,512,768,512,9,50+s.lap*4,309,206);
    else {
      const x=24+12*s.fear+s.leanX*.3, y=39-18*s.fear+s.leanY*.3;
      g.drawImage(img,s.mean>.5?736:0,0,735,512,x,y,292,203);
    }
  };
}
