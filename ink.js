// A mirrored ink blot. createInk(canvas) returns null when WebGL is unavailable.
// draw({t, seed, ink, unit, cx...}): see the uniforms below. Lengths are in units of `unit` device pixels, y up from the blot's centre.
const INK_SHADER = `precision highp float;
uniform vec2 res;      // canvas size, px
uniform float unit;    // px per blot unit
uniform float cy;      // blot centre, px from the bottom
uniform float t, seed, ink;
uniform float grow;    // 0 dry paper, 1 fully bled
uniform vec3 clear;    // keep ink out: below y (x), above y (y), and 1 to let the middle run down anyway (z)
uniform vec3 pull;     // pointer x, y, strength
uniform float scale, named;
uniform sampler2D word;

float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
float fbm(vec2 p){float v=0.,w=.5;for(int i=0;i<OCT;i++){v+=w*noise(p);p=mat2(1.6,1.2,-1.2,1.6)*p+3.1;w*=.5;}return v;}

void main(){
  vec2 u=(gl_FragCoord.xy-vec2(.5*res.x,cy))/unit;
  float side=mix(1.,smoothstep(.2,.42,abs(u.x)),clear.z);
  float dry=(1.-smoothstep(clear.x,clear.x+.3,u.y))*side;
  dry=max(dry,smoothstep(clear.y-.1,clear.y,u.y));
  float floorY=(-cy/unit);
  dry=max(dry,clear.z*(1.-smoothstep(floorY+.03,floorY+.17,u.y)));

  vec2 m=vec2(abs(u.x),u.y)*scale;               // the fold
  vec2 q=m*2.7+vec2(seed,seed*1.7);
  vec2 w=vec2(fbm(q+t*.05),fbm(q+7.3-t*.04));
  float e=fbm(q+w*1.9);
  float d=e-.47+(1.-length(m*vec2(1.02,1.18))*2.15)*.36;
  d+=.10*exp(-m.x*16.)*smoothstep(.55,.1,abs(m.y));
  vec2 away=m-vec2(abs(pull.x),pull.y)*scale;
  d+=pull.z*.2*exp(-dot(away,away)*22.);          // ink leans to the pointer, on both sides
  d-=dry*dry*.7+step(.985,dry);
  d-=(1.-grow)*(.25+length(m)*1.5);               // bleeds outward from the centre

  float px=1.5/unit;
  float wet=smoothstep(-px*2.,px*3.+.003,d);
  float drop=smoothstep(.70,.72,noise(q*13.)*noise(q*5.+9.))*step(length(m),.5*grow)*(1.-step(.3,dry));
  wet=max(wet,drop);

  float wash=fbm(q*1.6+w*2.4);
  vec3 a=vec3(.075,.045,.27),b=vec3(.80,.07,.29),c=vec3(.34,.20,.80);
  if(ink>.5){a=vec3(.62,.03,.20);b=vec3(.96,.42,.36);c=vec3(.25,.10,.42);}
  if(ink>1.5){a=vec3(.03,.22,.33);b=vec3(.16,.55,.60);c=vec3(.10,.09,.36);}
  if(ink>2.5){a=vec3(.17,.12,.44);b=vec3(.70,.08,.32);c=vec3(.25,.17,.62);}
  vec3 col=mix(b,c,smoothstep(.32,.62,wash));
  col=mix(col,a,smoothstep(.12,.75,smoothstep(0.,.42,d)+wash*.55-.12));
  col=mix(col,a*.8,exp(-max(d,0.)*46.)*.65);
  col+=(hash(gl_FragCoord.xy)-.5)*.035;

  float letter=named>.5?texture2D(word,vec2(gl_FragCoord.x/res.x,1.-gl_FragCoord.y/res.y)).a:0.;
  vec3 over=mix(col,vec3(.945,.941,.965),letter); // letters turn to paper inside the ink
  float alpha=mix(letter,1.,wet);
  gl_FragColor=vec4(mix(vec3(.10,.07,.31),over,wet)*alpha,alpha);
}`;

function createInk(canvas) {
  const gl = canvas.getContext('webgl', { premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false });
  if (!gl) return null;
  const program = gl.createProgram();
  const add = (type, source) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, source);
    gl.compileShader(s);
    gl.attachShader(program, s);
  };
  add(gl.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0,1);}');
  add(gl.FRAGMENT_SHADER, INK_SHADER.replace('OCT', matchMedia('(pointer:coarse)').matches ? '5' : '6'));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn('Ink shader failed', gl.getProgramInfoLog(program));
    return null;
  }
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(program, 'a');
  gl.enableVertexAttribArray(at);
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);

  const loc = {};
  let named = 0;
  const set = (name, ...v) => gl[`uniform${v.length}f`](loc[name] ??= gl.getUniformLocation(program, name), ...v);
  return {
    word(source) {
      named = 1;
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    },
    draw({ t = 0, seed, ink = 0, unit = canvas.height, cy = canvas.height / 2, grow = 1, scale = 1, clear = [-9, 9, 0], pull = [0, 0, 0] }) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT);
      set('res', canvas.width, canvas.height);
      set('unit', unit); set('cy', cy); set('t', t); set('seed', seed); set('ink', ink);
      set('grow', grow); set('scale', scale); set('named', named);
      set('clear', ...clear); set('pull', ...pull);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}
