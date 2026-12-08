const createGarmentScene = (() => {
  "use strict";
  const radians = Math.PI / 180;
  let bundle;
  function loadViews() {
    if (!bundle) bundle = new Promise((resolve,reject) => {
      const script = document.createElement("script");
      script.src = "assets/clothing/hanging-views.js";
      script.onload = () => resolve(window.clothingHangingViews);
      script.onerror = () => reject(new Error("Could not load hanging garment views."));
      document.head.append(script);
    });
    return bundle;
  }

  const vertexSource = `
    attribute vec3 a_pos, a_print;
    attribute vec3 a_surface;
    uniform vec2 u_view, u_anchor, u_pose, u_motion;
    uniform float u_height, u_drop, u_perspective;
    varying vec3 v_print, v_surface;
    varying float v_facing;
    void main() {
      float freeCloth = pow(clamp(a_pos.y,0.0,1.0),1.6);
      float yaw = u_pose.x + freeCloth*u_motion.x;
      // The rack's 78-degree resting pose corresponds to the photographed side elevation.
      yaw += .219 * sin(yaw)*sin(yaw);
      float roll = u_pose.y + freeCloth*u_motion.y;
      float c = cos(yaw), s = sin(yaw);
      vec3 p = vec3(c*a_pos.x+s*a_pos.z,a_pos.y,-s*a_pos.x+c*a_pos.z)*u_height;
      p.y += u_drop;
      vec2 tilted = mat2(cos(roll),sin(roll),-sin(roll),cos(roll))*p.xy;
      float w = 1.0-p.z/u_perspective;
      vec2 clip = ((u_anchor*w+tilted)/u_view*2.0-w)*vec2(1.0,-1.0);
      gl_Position = vec4(clip,-p.z/1800.0,w);
      v_surface = a_surface;
      v_print = a_print;
      v_facing = cos(yaw);
    }`;
  const fragmentSource = `
    precision highp float;
    uniform sampler2D u_front, u_back, u_side;
    uniform float u_alpha, u_hasBack;
    uniform vec2 u_sideSeam;
    varying vec3 v_print, v_surface;
    varying float v_facing;
    void main() {
      float y = v_surface.x;
      // Each fragment belongs to one panel. At a grazing angle the narrow seam becomes the visible side.
      float frontal = abs(v_facing);
      // Hide the far panel before its different sleeve and shoulder outline can protrude.
      // This applies to every garment and reverses continuously on the way to the back.
      if (frontal > .12 && v_surface.y*v_facing < 0.0) discard;
      float seam = .52 + .53*(1.0-smoothstep(.05,.50,frontal)) - .55*smoothstep(.86,.99,frontal);
      bool sidePanel = abs(v_surface.y)<seam;
      bool backPanel = frontal>.96 ? v_facing<0.0 : v_surface.y<0.0;
      vec4 f = texture2D(u_front,vec2(v_print.x,y));
      float blankU = min(v_print.x,1.0-v_print.x);
      float backU = u_hasBack>.5 ? v_print.y : mix(blankU,min(blankU,.28),smoothstep(.32,.54,y));
      vec4 b = texture2D(u_back,vec2(backU,y));
      // On the two white pieces, the profile also shows part of the illustrated front panel.
      // As that panel opens, keep only the sleeve/seam portion of the profile on the adjacent surface.
      float exposeFront = smoothstep(.045,.26,frontal)*smoothstep(u_sideSeam.y,u_sideSeam.y+.06,y);
      float sideU = mix(v_print.z,mix(v_surface.z,v_print.z,u_sideSeam.x),exposeFront);
      vec4 profile = texture2D(u_side,vec2(sideU,y));
      vec4 cloth = sidePanel ? profile : (backPanel ? b : f);
      if (cloth.a < .48) discard;
      gl_FragColor = vec4(mix(vec3(1.0),cloth.rgb,u_alpha),1.0);
    }`;

  function compile(gl) {
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER,vertexSource],[gl.FRAGMENT_SHADER,fragmentSource]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader,source); gl.compileShader(shader);
      if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program,shader); gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    return program;
  }

  async function texture(gl, view) {
    const image = new Image();
    image.src = "data:image/webp;base64,"+view.image;
    await image.decode();
    // The mesh supplies the silhouette. Extend edge colours across the texture's
    // transparent padding so a seam never samples an empty cutout pixel.
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext("2d",{willReadFrequently:true});
    context.drawImage(image,0,0);
    const pixels = context.getImageData(0,0,canvas.width,canvas.height);
    const data = pixels.data;
    const width = canvas.width;
    for (let y=0;y<canvas.height;y++) {
      const valid = [];
      for (let x=0;x<width;x++) if (data[(y*width+x)*4+3]>220) valid.push(x);
      if (!valid.length) continue;
      let next = 0;
      for (let x=0;x<width;x++) {
        const i = (y*width+x)*4;
        while (next<valid.length-1 && valid[next]<x) next++;
        if (data[i+3]>220) continue;
        const right = valid[next], left = valid[Math.max(0,next-1)];
        const source = (y*width+(x-left<right-x ? left : right))*4;
        data[i] = data[source];
        data[i+1] = data[source+1];
        data[i+2] = data[source+2];
        if (y>canvas.height*.095) data[i+3] = 255;
      }
    }
    context.putImageData(pixels,0,0);
    const handle = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D,handle);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,canvas);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    return handle;
  }

  return async function create(canvas, stage, items) {
    const gl = canvas.getContext("webgl",{alpha:true,antialias:true,premultipliedAlpha:true});
    if (!gl) return null;
    const shader = compile(gl);
    const views = await loadViews();
    const models = await Promise.all(items.map(async item => {
      const {garment,category} = item.button.dataset, images = views[garment];
      const mesh = makeHangingGarment(images,category);
      const verts = gl.createBuffer(), elements = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER,verts); gl.bufferData(gl.ARRAY_BUFFER,mesh.vertices,gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,elements); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,mesh.indices,gl.STATIC_DRAW);
      const [front,back,side] = await Promise.all([texture(gl,images.front),images.back && texture(gl,images.back),texture(gl,images.side)]);
      const sideSeam = garment==="boxy" ? [.49,.24] : garment==="button-up" ? [.40,.48] : [1,1];
      return {verts,elements,count:mesh.indices.length,textures:[front,back || front,side],hasBack:Boolean(back),sideSeam};
    }));
    const attributes = ["pos","print","surface"].map(key => gl.getAttribLocation(shader,"a_"+key));
    const uniforms = Object.fromEntries(["view","anchor","pose","motion","height","drop","perspective","front","back","side","sideSeam","hasBack","alpha"]
      .map(key => [key,gl.getUniformLocation(shader,"u_"+key)]));
    gl.useProgram(shader);
    attributes.forEach(id => gl.enableVertexAttribArray(id));
    gl.enable(gl.CULL_FACE);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    ["front","back","side"].forEach((key,i) => gl.uniform1i(uniforms[key],i));
    gl.clearColor(0,0,0,0);
    let size;
    function measure() {
      const rect = canvas.getBoundingClientRect(), rack = stage.getBoundingClientRect();
      const density = Math.min(devicePixelRatio || 1,1.75);
      canvas.width = Math.max(1,Math.round(rect.width*density)); canvas.height = Math.max(1,Math.round(rect.height*density));
      gl.viewport(0,0,canvas.width,canvas.height);
      gl.uniform2f(uniforms.view,rect.width,rect.height);
      gl.uniform1f(uniforms.perspective,Math.max(7000,rack.width*8));
      size = {left:rack.left-rect.left,top:rack.top-rect.top,width:rack.width};
    }
    function draw(i,alpha) {
      const item = items[i], model = models[i];
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.uniform2f(uniforms.anchor,size.left+size.width*item.position+item.slide.value,size.top+item.top+item.lift.value);
      gl.uniform2f(uniforms.pose,item.turn.value*radians,item.sway.value*radians);
      gl.uniform2f(uniforms.motion,item.twist.value*radians,item.drift.value*radians);
      gl.uniform1f(uniforms.height,item.bodyHeight); gl.uniform1f(uniforms.drop,item.drop);
      gl.uniform1f(uniforms.hasBack,model.hasBack ? 1 : 0); gl.uniform1f(uniforms.alpha,alpha);
      gl.uniform2fv(uniforms.sideSeam,model.sideSeam);
      model.textures.forEach((tex,j) => { gl.activeTexture(gl.TEXTURE0+j); gl.bindTexture(gl.TEXTURE_2D,tex); });
      gl.bindBuffer(gl.ARRAY_BUFFER,model.verts);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,model.elements);
      attributes.forEach((attribute,j) => gl.vertexAttribPointer(attribute,3,gl.FLOAT,false,36,12*j));
      gl.drawElements(gl.TRIANGLES,model.count,gl.UNSIGNED_SHORT,0);
    }
    function render(selected, preview, dim) {
      if (!size || gl.isContextLost()) return;
      gl.clear(gl.COLOR_BUFFER_BIT);
      const raised = selected < 0 ? preview : selected;
      for (let i=0;i<items.length;i++) if (i !== raised) draw(i,selected < 0 ? 1 : 1-.76*dim);
      if (raised >= 0) draw(raised,1);
    }
    return {measure,render};
  };
})();
