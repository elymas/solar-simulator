// Render the app's original schematic surfaces and matching lit thumbnails.
// No downloads or API calls. The included files are prebuilt for offline use.
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { TEXTURE_MAP } from '../src/utils/constants.js';
import { MODEL_KEYS } from '../src/planets/surfaceModels.js';

process.chdir(fileURLToPath(new URL('..',import.meta.url)));
const out = 'public/textures/models';
await mkdir(out,{ recursive:true });
await mkdir('public/icons/orbs',{recursive:true});
const browser = await chromium.launch({args:['--enable-unsafe-swiftshader']});
try {
  const page = await browser.newPage();
  await page.route('**/*', route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/') return route.fulfill({ contentType:'text/html', body:'<body></body>' });
    if (Object.values(TEXTURE_MAP).includes(path.slice(1)) && path.endsWith('.jpg')) {
      return route.fulfill({path:'public'+path,contentType:'image/jpeg'});
    }
    if (path === '/models.js') return route.fulfill({path:'src/planets/surfaceModels.js',contentType:'text/javascript'});
    if (/^\/three\.(module|core)\.js$/.test(path)) {
      return route.fulfill({path:'node_modules/three/build' + path,contentType:'text/javascript'});
    }
    return route.abort();
  });
  await page.goto('http://model.local/');
  const images = await page.evaluate(async (keys) => {
    const T = await import('/three.module.js');
    const { shapeModel } = await import('/models.js');
    const palette = {
      ceres:'#999089', pluto:'#cd9b7c', haumea:'#dfdddd', makemake:'#cc8563', eris:'#e9eaf1',
      phobos:'#877464', deimos:'#9b8371', io:'#ffcc39', europa:'#d7ecf7', ganymede:'#95867b', callisto:'#766960',
      mimas:'#d2cbc4', enceladus:'#dce8f6', tethys:'#cde1ef', dione:'#adbcc4', rhea:'#bdb8b1', titan:'#e6a13c',
      iapetus:'#e5d7bf', charon:'#aaa4a4', titania:'#a6a2a1', oberon:'#9b8c81', miranda:'#ada4a2',
      triton:'#d9bab1', proteus:'#6a7284', nereid:'#929bac',
    };
    const canvas = document.createElement('canvas');
    canvas.width = 768;
    canvas.height = 384;
    const c = canvas.getContext('2d');
    const renderer = new T.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});
    renderer.setSize(256,256);
    renderer.setClearColor(0,0);
    const camera = new T.OrthographicCamera(-1.02,1.02,1.02,-1.02,.01,20);
    camera.position.z = 5;
    const scene = new T.Scene();
    const keyLight = new T.DirectionalLight(0xfff5eb,3.3);
    keyLight.position.set(-2,2,3);
    scene.add(keyLight, new T.AmbientLight(0xf0f8ff,.38));
    const generated = {};
    for (const key of keys) {
      let seed = 179 + keys.indexOf(key);
      const rand = () => ((seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296);
      const oval = (x,y,r,h,color) => {
        c.fillStyle = color;
        c.beginPath();
        c.ellipse(x,y,r,h,0,0,2*Math.PI);
        c.fill();
      };
      const crater = (x,y,r) => {
        oval(x,y,r*1.12,r*1.1,'#f6e6cc91');
        oval(x,y-1,r,r,'#2d252d65');
        oval(x+r*.07,y+r*.2,r*.81,r*.78,'#ffdca855');
        if (r>14) oval(x+1,y,r*.13,r*.11,'#fff6df95');
      };
      const line = (d,color,w) => {
        c.strokeStyle = color;
        c.lineWidth = w;
        c.stroke(new Path2D(d));
      };
      c.fillStyle = palette[key];
      c.fillRect(0,0,768,384);
      // Multi-scale mottling, using a repeat across the meridian.
      for (const r of [65,27,8,3,1.4]) {
        const n = Math.ceil(460000 / (r*r+3));
        for (let j=0;j<n;j++) {
          const x = rand()*768, y = rand()*384;
          const tint = rand() < .5 ? '#fdf5dc23' : '#2819281b';
          for (const at of [x, x < r ? x+768 : x-768]) {
            if (at > -r && at < 768+r) oval(at,y,r,r*.7,tint);
          }
        }
      }
      c.fillStyle = palette[key] + (['io','europa','enceladus','haumea','eris'].includes(key)?'c4':'89');
      c.fillRect(0,0,768,384);
      if (!['io','titan','europa','pluto','eris','makemake','haumea'].includes(key)) {
        const count = ['rhea','oberon','callisto'].includes(key) ? 920 : 360;
        for (let i=0;i<count;i++) crater(rand()*768,rand()*384,rand()**5*10+1.2);
      }
      if (key==='pluto') {
        c.fillStyle='#673b28bb';
        c.fill(new Path2D('M0 175Q90 142 212 203T500 190L656 215L768 175V229Q605 192 475 238T0 229Z'));
        c.fillStyle='#ffead0';
        c.fill(new Path2D('M192 254C144 231 119 198 129 164C139 134 176 136 192 161C207 134 245 131 256 161C270 194 247 225 192 254Z'));
      }
      if (key==='io') {
        for(let i=0;i<61;i++) {
          const x=rand()*768,y=rand()*384,r=2+rand()*17;
          oval(x,y,r+6,r+4,'#c4361966');
          oval(x,y,r,r*.9,'#7e461fc9');
          oval(x,y,r*.64,r*.5,'#f7d85e');
        }
        for (const [x,y] of [[158,166],[231,228],[434,151]]) {
          oval(x,y,22,17,'#ee471b');
          oval(x,y,17,12,'#4a2722');
          oval(x,y,8,4,'#ffbb3b');
        }
      }
      if (key==='titan') {
        const g=c.createLinearGradient(0,0,0,384);
        ['#8a6440','#e8a544','#ffd277','#d3903e','#b37d4a'].forEach((v,i)=>g.addColorStop(i/4,v+'e9'));
        c.fillStyle=g;
        c.fillRect(0,0,768,384);
      }
      if (key==='mimas') crater(179,172,55);
      if (key==='tethys') crater(512,182,45);
      if (key==='phobos') crater(157,182,29);
      if (key==='iapetus') {
        c.fillStyle='#382a24e0';
        c.fill(new Path2D('M200 0L592 0Q545 134 603 201T585 384L210 384Q245 341 195 266T184 173T200 0Z'));
        line('M0 192L768 192','#ad9274bd',8);
      }
      if (['europa','ganymede','dione','titania','enceladus','miranda','tethys'].includes(key)) {
        const hue = key==='europa' ? '#84412dd1' : key==='dione' ? '#f3faff' : '#3b3f5466';
        for (let i=0;i<(key==='europa'?56:9);i++) {
          const x = rand()*768,y=rand()*384;
          const dx=rand()*420-210,dy=rand()*300-150;
          const d='M'+x+' '+y+'q'+dx+' '+dy+' '+(2*dx+rand()*100-50)+' '+(dy*1.65);
          line(d,hue,1+rand()*2);
        }
        if (key==='tethys' || key==='miranda' || key==='titania') {
          const d='M221 3Q234 97 155 164L150 194L215 254Q244 276 219 367';
          line(d,'#fff8',16);
          line(d,'#352b3a9f',9);
        }
        if (key==='dione') line('M80 140L218 223L286 302M105 218L234 166L284 111',hue,5);
        if (key==='europa') line('M60 99L169 179L178 201L226 216L228 257L304 301','#783821',3.8);
      }
      if (key==='charon') oval(180,37,180,68,'#963a247a');
      if (key==='ceres') for(const x of [171,182,186]) oval(x,170+rand()*10,3,3,'#fff');
      generated[key] = [canvas.toDataURL('image/webp',.77)];
      const map = new T.CanvasTexture(canvas);
      map.colorSpace = T.SRGBColorSpace;
      const mesh = new T.Mesh(new T.SphereGeometry(1,104,68),new T.MeshStandardMaterial({map,roughness:1}));
      shapeModel(key,mesh);
      if (key==='haumea') mesh.rotation.z=.33;
      if (['haumea','phobos','deimos','proteus'].includes(key)) mesh.scale.multiplyScalar(key === 'haumea' ? .71 : .82);
      scene.add(mesh);
      renderer.render(scene,camera);
      generated[key].push(renderer.domElement.toDataURL('image/webp',.91));
      scene.remove(mesh);
      mesh.geometry.dispose();
      mesh.material.dispose();
      map.dispose();
    }
    renderer.dispose();
    return generated;
  },MODEL_KEYS);
  for (const [key,[surface,token]] of Object.entries(images)) {
    for (const [dir,url] of [[out,surface],['public/icons/orbs',token]]) {
      await writeFile(dir+'/'+key+'.webp',Buffer.from(url.split(',')[1],'base64'));
    }
  }
  const orbs = await page.evaluate(renderSolarOrbs, TEXTURE_MAP);
  for (const [key,url] of Object.entries(orbs)) {
    await writeFile('public/icons/orbs/' + key + '.webp',Buffer.from(url.split(',')[1],'base64'));
  }
  console.log('Rendered',MODEL_KEYS.length,'original surfaces and',MODEL_KEYS.length + Object.keys(orbs).length,'thumbnails.');
} finally {
  await browser.close();
}

// Child-sized tokens rendered from the bundled Solar System Scope maps
// (CC BY 4.0). The rings and Neptune's enhanced hue aid identification.
async function renderSolarOrbs(maps) {
  const T = await import('/three.module.js');
  const renderer = new T.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});
  renderer.setClearColor(0,0);
  renderer.outputColorSpace = T.SRGBColorSpace;
  const camera = new T.OrthographicCamera(-1.015,1.015,1.015,-1.015,.01,12);
  camera.position.z = 5;
  const scene = new T.Scene();
  const light = new T.DirectionalLight(0xfff5ec,3.55);
  light.position.set(-2.2,1.8,2.4);
  const edge = new T.DirectionalLight(0xa7caff,.23);
  edge.position.set(1,.6,-.4);
  scene.add(light,edge,new T.AmbientLight(0xfefeff,.13));
  const sphere = new T.SphereGeometry(1,160,120);
  const result = {};
  for (const [key,y,x,tilt,size] of [
    ['sun',1.47,-.32,-.17,320], ['mercury',1.25,.1,.12,256],
    ['venus',1.31,.16,.07,256], ['earth',-.52,.29,.25,320],
    ['moon',1.43,-.07,.24,288], ['mars',1.39,.2,-.3,288],
    ['jupiter',2.75,-.12,.19,288], ['saturn',.43,.19,0,320],
    ['uranus',1.4,.2,1.32,256], ['neptune',1.2,.05,.15,256],
  ]) {
    renderer.setSize(size,size);
    const map = await new T.TextureLoader().loadAsync('/' + maps[key]);
    map.colorSpace = T.SRGBColorSpace;
    const material = key === 'sun' ? new T.MeshBasicMaterial({map,color:0xffedd0})
      : new T.MeshStandardMaterial({map,roughness:1,metalness:0});
    if (key === 'neptune') {
      material.color.setRGB(.95,1,.72);
      material.emissive.setRGB(.14,.37,.33);
      material.emissiveMap = map;
    }
    const planet = new T.Mesh(sphere,material);
    planet.rotation.set(x,y,tilt,'ZXY');
    const group = new T.Group();
    group.add(planet);
    if (key === 'saturn') {
      for (const [inside,outside,color] of [
        [1.18,1.35,0x9d8b72],[1.35,1.66,0xffe9be],[1.67,1.72,0xb6a386],
        [1.76,1.98,0xe5cc9c],[1.99,2.04,0xe4d5b9],
      ]) {
        const ring = new T.Mesh(new T.RingGeometry(inside,outside,128),
          new T.MeshBasicMaterial({color,side:T.DoubleSide}));
        ring.rotation.x = 1.24;
        group.add(ring);
      }
      group.scale.setScalar(.51);
      group.rotation.z = .38;
    }
    scene.add(group);
    renderer.render(scene,camera);
    result[key] = renderer.domElement.toDataURL('image/webp',.92);
    scene.remove(group);
    for (const child of group.children) {
      if (child.geometry !== sphere) child.geometry.dispose();
      child.material.dispose();
    }
    map.dispose();
  }
  // Same orthographic projection and meridian for both halves of the
  // day/night experiment. A fixed terminator masks the moving surface.
  renderer.setSize(448,448);
  for (const [key,source] of [['north-day','earth'],['north-night','earthNight']]) {
    const map = await new T.TextureLoader().loadAsync('/' + maps[source]);
    map.colorSpace = T.SRGBColorSpace;
    const material = new T.MeshBasicMaterial({map});
    const globe = new T.Mesh(sphere,material);
    globe.rotation.set(Math.PI/2, 53*Math.PI/180, 0, 'ZXY');
    scene.add(globe);
    renderer.render(scene,camera);
    result[key] = renderer.domElement.toDataURL('image/webp',.94);
    scene.remove(globe);
    map.dispose();
    material.dispose();
  }
  sphere.dispose();
  renderer.dispose();
  return result;
}
