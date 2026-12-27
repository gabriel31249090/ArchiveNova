// HorizonX Drops: this engine is copied unchanged from the HorizonX editor
// (horizonx-frontend src/lib/tools/opalLoop.engine.js at 00b7cec).
// Licensed under the HorizonX Drops License in this repository's LICENSE file.
// Do not edit here: change it in horizonx-frontend and run scripts/sync-from-horizonx.mjs.
// --- end of HorizonX Drops banner ---
// Opal Loop: original procedural glass sphere. No background, external model or texture.
export function buildOpalLoop(root, initial) {
  let dead=false, scene=null, config=initial;
  const canvas=root.querySelector('.opal-canvas');
  const status=root.querySelector('.opal-status');
  const ready=import('three').then(THREE=>{
    if(dead)return;


const CONFIG = {
  geometry: { radius: 1.04, height: 1.04, twist: 6.8, segments: 128, rings: 96 },
  material: { color: '#f6f5ff', metalness: .7, roughness: .075, transmission: .9, ior: 1.46, thickness: 1.6, iridescence: 1, iridescenceIOR: 1.8, iridescenceThicknessRange: [180, 520], dispersion: .28, clearcoat: 1, clearcoatRoughness: .035, envMapIntensity: 1.5 },
  // Two-start symmetry produces a visual recurrence twice per full revolution.
  animation: { duration: 4, tilt: .38 },
};

function geometry() {
  const { radius, height, twist, segments: nu, rings: nv } = CONFIG.geometry;
  const positions = [], uvs = [], indices = [];
  for (let j = 0; j <= nv; j++) {
    const v = j / nv, phi = v * Math.PI, y = Math.cos(phi);
    for (let i = 0; i <= nu; i++) {
      const u = i / nu, theta = u * Math.PI * 2;
      const envelope = Math.max(0, Math.sin(phi));
      const wave = 2 * theta + twist * y;
      const lip = Math.pow(.5 + .5 * Math.cos(wave), 9);
      const groove = Math.pow(.5 + .5 * Math.cos(wave + .55), 12);
      // Fade the shallow spiral relief toward the poles to retain a round envelope.
      const r = radius * envelope * (1 + envelope ** 2 * (.015*Math.cos(wave) + .065 * lip - .015 * groove));
      positions.push(r * Math.cos(theta), height * y, r * Math.sin(theta));
      uvs.push(u, v);
      if (j < nv && i < nu) {
        const a = j * (nu + 1) + i, b = a + nu + 1;
        indices.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices); g.computeVertexNormals();
  const normals = g.attributes.normal, n = new THREE.Vector3();
  for (let j = 0; j <= nv; j++) {
    const a = j * (nu + 1), b = a + nu;
    n.set(normals.getX(a)+normals.getX(b), normals.getY(a)+normals.getY(b), normals.getZ(a)+normals.getZ(b)).normalize();
    normals.setXYZ(a,n.x,n.y,n.z); normals.setXYZ(b,n.x,n.y,n.z);
  }
  // Every longitude meets at each pole: unify their normals, not just the seam.
  for(let i=0;i<=nu;i++){normals.setXYZ(i,0,1,0);normals.setXYZ(nv*(nu+1)+i,0,-1,0);}
  return g;
}

function studio(renderer) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#898592');
  function panel(x,y,z,w,h,color,intensity) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w,h), new THREE.MeshBasicMaterial({color:new THREE.Color(color).multiplyScalar(intensity),side:THREE.DoubleSide}));
    p.position.set(x,y,z); p.lookAt(0,0,0); scene.add(p);
  }
  panel(-3,4,4,2,5,'#ffffff',4);
  panel(3,1,3,.5,5,'#e7eeff',3);
  panel(-4,-1,1,1,4,'#d1ffff',2);
  panel(0,4,-2,4,2,'#ffffff',3);
  panel(1,-3,2,3,.65,'#fff0ff',2);
  panel(3,0,-3,2,4,'#bdb1e8',1.5);
  panel(-1,1,-4,2,3,'#282335',.5);
  panel(0,-2,4,.4,3,'#393344',.6);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(scene,.035,.1,100);
  scene.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
  pmrem.dispose();
  return target;
}

function maps() {
  const size=256, optics=new Uint8Array(size*size*4), film=new Uint8Array(size*size*4);
  for (let y=0;y<size;y++) for (let x=0;x<size;x++) {
    const u=x/(size-1)*Math.PI*2, h=Math.cos(y/(size-1)*Math.PI);
    const ridge=Math.pow(.5+.5*Math.cos(2*u+CONFIG.geometry.twist*h),5);
    const polish=Math.max(ridge,Math.pow(Math.abs(h),5)*.9), i=(y*size+x)*4;
    optics[i]=255*(1-.50*polish); optics[i+1]=255*(.85-.55*polish); optics[i+2]=255*(.04+.75*polish); optics[i+3]=255;
    const t=150+(1-Math.pow(Math.abs(h),8))*(65*Math.sin(u*2+h*3)+35*Math.sin(h*5-u));
    film[i]=film[i+1]=film[i+2]=t;film[i+3]=255;
  }
  return [optics,film].map(data=>{
    const texture=new THREE.DataTexture(data,size,size);
    texture.wrapS=THREE.RepeatWrapping;texture.magFilter=texture.minFilter=THREE.LinearFilter;texture.needsUpdate=true;return texture;
  });
}

function createOpal(canvas, initial) {
  let config = initial;
  const renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:true,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.25));
  // The refracted body is intentionally cloudy; a half-resolution transmission
  // pass preserves its look without shading a full-size second scene each frame.
  renderer.transmissionResolutionScale=0.5;
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;
  const scene=new THREE.Scene();
  // Keep alpha outside the sphere; the rear surface provides the refracted body.
  renderer.setClearColor('#e3e2e8',0);
  const camera=new THREE.PerspectiveCamera(28,1,.1,100);
  const environment=studio(renderer);scene.environment=environment.texture;
  const [optics,film]=maps();
  const spectral = { value: config.iridescence };
  const material=new THREE.MeshPhysicalMaterial({...CONFIG.material,metalnessMap:optics,roughnessMap:optics,transmissionMap:optics,iridescenceThicknessMap:film});
  // Reinforce thin-film optics in reflected directions, not painted UV stripes.
  material.onBeforeCompile=shader=>{
    shader.uniforms.opalIridescence=spectral;
    shader.vertexShader='varying vec3 opalPosition;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nopalPosition=position;');
    shader.fragmentShader='uniform float opalIridescence;\nvarying vec3 opalPosition;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 V = normalize(vViewPosition);
      vec3 R = reflect(-V,normal);
      float F = pow(1.0-abs(dot(normal,V)),0.7);
      float polish = smoothstep(0.05,0.43,metalnessFactor);
      float cloud = sin(opalPosition.y*8.0+sin(opalPosition.x*9.0))*sin(opalPosition.z*7.0+opalPosition.y*4.0);
      float phase = dot(R,vec3(0.62,0.48,0.33))*1.5+F*0.35+cloud*0.06;
      vec3 spectrum = 0.5+0.5*cos(6.283185*(phase+vec3(0.0,0.33,0.67)));
      float streak = pow(0.5+0.5*sin(R.x*6.0+R.y*4.0),4.0);
      vec3 pearl = mix(vec3(0.13,0.055,0.55),vec3(0.12,0.92,1.0),smoothstep(0.1,0.82,spectrum.b));
      pearl = mix(pearl,vec3(1.0,0.91,0.38),pow(spectrum.r,4.0)*0.7);
      pearl = mix(pearl,vec3(1.0,0.45,0.75),pow(spectrum.g,9.0)*.25);
      pearl = mix(vec3(dot(pearl,vec3(0.2126,0.7152,0.0722))),pearl,opalIridescence);
      vec3 reflection = mix(vec3(0.08,0.055,0.24),pearl*1.55,0.6+streak*0.4);
      float glint = pow(max(0.0,1.0-abs(R.x*.75+R.y*.65-.12)),65.0);
      reflection += vec3(glint*3.8);
      vec3 milk = mix(vec3(0.69,0.71,0.79),spectrum,(0.07+F*0.1)*opalIridescence)+cloud*0.018;
      outgoingLight = mix(outgoingLight,milk,0.18*(1.0-polish));
      outgoingLight = mix(outgoingLight,reflection,polish*.87);
      #include <opaque_fragment>
    `);
  };
  const mesh=new THREE.Mesh(geometry(),material), tilt=new THREE.Group();
  // Approximate the exit surface: the front glass refracts these rear folds.
  // This gives the milky center optical depth instead of a flat background.
  const interiorMaterial=new THREE.MeshPhysicalMaterial({color:'#d1dbea',metalness:.38,roughness:.16,iridescence:1,iridescenceIOR:1.8,iridescenceThicknessRange:[180,420],iridescenceThicknessMap:film,envMapIntensity:1.1,side:THREE.BackSide});
  const interior=new THREE.Mesh(mesh.geometry,interiorMaterial);interior.scale.setScalar(.96);mesh.add(interior);
  tilt.rotation.set(.15,0,CONFIG.animation.tilt);tilt.add(mesh);scene.add(tilt);
  const light=new THREE.DirectionalLight('#ffffff',1.1);light.position.set(-3,4,5);scene.add(light);
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let elapsed=0, previous=performance.now(), frame=0, disposed=false, visible=true, contextLost=false;
  const paused=()=>!config.animate || config.speed===0 || reduced.matches;
  function draw(){if(disposed||contextLost)return;mesh.rotation.y=elapsed/CONFIG.animation.duration*Math.PI*2+.7;renderer.render(scene,camera);}
  function tick(now){frame=0;if(disposed||contextLost||document.hidden||!visible)return;if(!paused())elapsed+=Math.min((now-previous)/1000,.1)*config.speed;previous=now;draw();if(!paused())frame=requestAnimationFrame(tick);}
  function resume(){cancelAnimationFrame(frame);frame=0;previous=performance.now();if(!disposed&&!contextLost&&!document.hidden&&visible){draw();if(!paused())frame=requestAnimationFrame(tick);}}
  function resize(){const {width,height}=canvas.getBoundingClientRect();if(!width||!height)return;renderer.setSize(width,height,false);camera.aspect=width/height;const span=5.05*Math.max(1,.8/camera.aspect);camera.position.set(0,0,span/(2*Math.tan(THREE.MathUtils.degToRad(camera.fov/2))));camera.updateProjectionMatrix();draw();}
  function apply(next){config=next;material.color.set(config.color);material.roughness=config.roughness;if((material.transmission===0)!==(config.transmission===0))material.needsUpdate=true;material.transmission=config.transmission;material.iridescence=config.iridescence;interiorMaterial.iridescence=config.iridescence;spectral.value=config.iridescence;renderer.toneMappingExposure=config.exposure;tilt.rotation.z=config.tilt;tilt.scale.setScalar(config.scale);resume();}
  function visibility(){resume();}
  function motion(){resume();}
  function lost(event){event.preventDefault();contextLost=true;cancelAnimationFrame(frame);}
  function restored(){contextLost=false;resize();resume();}
  const observer=new ResizeObserver(resize);observer.observe(canvas);
  const intersection=new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;resume();});intersection.observe(canvas);
  document.addEventListener('visibilitychange',visibility);reduced.addEventListener('change',motion);
  canvas.addEventListener('webglcontextlost',lost);canvas.addEventListener('webglcontextrestored',restored);
  resize();apply(config);
  return {
    update:apply,
    setTime(seconds){elapsed=seconds;draw();},
    getState(){return{elapsed,paused:paused(),drawCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles};},
    destroy(){if(disposed)return;disposed=true;cancelAnimationFrame(frame);observer.disconnect();intersection.disconnect();document.removeEventListener('visibilitychange',visibility);reduced.removeEventListener('change',motion);canvas.removeEventListener('webglcontextlost',lost);canvas.removeEventListener('webglcontextrestored',restored);mesh.geometry.dispose();material.dispose();interiorMaterial.dispose();optics.dispose();film.dispose();environment.dispose();renderer.dispose();renderer.forceContextLoss();},
  };
}

    scene=createOpal(canvas,config);
    root.dataset.opalReady='true';
  }).catch(()=>{if(!dead){status.textContent='WebGL 2 is required to display Opal Loop.';root.dataset.opalReady='error';}});
  return {
    ready,
    update(next){if(dead)return;config=next;scene?.update(config);},
    setTime(seconds){scene?.setTime(seconds);},
    getState(){return scene?.getState();},
    destroy(){if(dead)return;dead=true;scene?.destroy();scene=null;delete root.dataset.opalReady;}
  };
}
