// Exports the user's original procedural car, not a replacement approximation.
import fs from 'node:fs';
import * as THREE from 'three';
import {createCanvas, ImageData} from '@napi-rs/canvas';
import {GLTFExporter} from 'three/examples/jsm/exporters/GLTFExporter.js';
import {createCarModel} from './src/drive/carModel';
function exportCanvas(){const c=createCanvas(1,1);(c as any).toBlob=(done:any,type='image/png')=>done(new Blob([c.toBuffer(type as any)],{type}));return c;}
(globalThis as any).document={createElement:exportCanvas,createElementNS:exportCanvas};
(globalThis as any).HTMLCanvasElement=createCanvas(1,1).constructor;
(globalThis as any).ImageData=ImageData;
let reads=Promise.resolve();
(globalThis as any).FileReader=class {result:any;onloadend:any;readAsArrayBuffer(b:Blob){reads=reads.then(()=>b.arrayBuffer()).then(x=>{this.result=x;this.onloadend?.();});}readAsDataURL(b:Blob){b.arrayBuffer().then(x=>{this.result=`data:${b.type};base64,${Buffer.from(x).toString('base64')}`;this.onloadend?.();});}};
let seed=469;Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
const car=createCarModel();
// Seed the exact reference suspension at static ride height; exporter stores wheel nodes.
car.root.children.slice(1).forEach((wheel,i)=>{wheel.position.set(i%2===0?-.72:.72,-.38,i<2?-1.19:1.19);wheel.name=`wheel_${i}`;});
// Reference nose = -Z; native car nose = +X. Bake once, preserving native transforms.
car.root.rotation.y=-Math.PI/2;
car.root.name='ReferenceOffroad469';
const textures=new Map<THREE.Texture,THREE.DataTexture>();
car.root.traverse(o=>{const mesh=o as THREE.Mesh;if(!mesh.isMesh)return;
 for(const m of (Array.isArray(mesh.material)?mesh.material:[mesh.material])){
  const mat=m as THREE.MeshStandardMaterial;const old=mat.map;
  if(!old?.image?.getContext)continue;
  let tex=textures.get(old);
  if(!tex){const c=old.image;const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;tex=new THREE.DataTexture(new Uint8Array(d),c.width,c.height);tex.colorSpace=old.colorSpace;tex.wrapS=old.wrapS;tex.wrapT=old.wrapT;tex.repeat.copy(old.repeat);tex.flipY=old.flipY;textures.set(old,tex);}
  mat.map=tex;
 }
});
car.root.updateMatrixWorld(true);
const data=await new GLTFExporter().parseAsync(car.root,{binary:true,maxTextureSize:1024});
const output=new URL('../../sys/android/app/src/main/assets/models/reference_offroad_469.glb',import.meta.url);
fs.writeFileSync(output,Buffer.from(data as ArrayBuffer));
console.log(`Exported ${Buffer.byteLength(data as ArrayBuffer)} bytes to ${output.pathname}`);
// Catalog thumbnail uses this same geometry (flat material lighting, no invented icon).
const triangles:{p:THREE.Vector3[];depth:number;color:string;opacity:number}[]=[];
const project=(p:THREE.Vector3)=>new THREE.Vector3(.82*p.x+.57*p.z,.88*p.y-.39*p.z+.27*p.x,-.50*p.x+.46*p.y+.72*p.z);
car.root.traverse(o=>{const mesh=o as THREE.Mesh;if(!mesh.isMesh)return;
 const geo=mesh.geometry.index?mesh.geometry.toNonIndexed():mesh.geometry;const a=geo.getAttribute('position');
 for(let i=0;i<a.count;i+=3){
  const pts=[0,1,2].map(k=>new THREE.Vector3().fromBufferAttribute(a,i+k).applyMatrix4(mesh.matrixWorld));
  const group=geo.groups.find(g=>i>=g.start&&i<g.start+g.count);
  const mat=(Array.isArray(mesh.material)?mesh.material[group?.materialIndex??0]:mesh.material) as THREE.MeshStandardMaterial;
  const n=new THREE.Vector3().crossVectors(pts[1].clone().sub(pts[0]),pts[2].clone().sub(pts[0])).normalize();
  const light=.45+.55*Math.abs(n.dot(new THREE.Vector3(-.4,.8,.4).normalize()));
  const color=mat.color.clone().multiplyScalar(light).getStyle();const p=pts.map(project);
  triangles.push({p,depth:p.reduce((s,v)=>s+v.z,0)/3,color,opacity:mat.opacity});
 }
});
const all=triangles.flatMap(t=>t.p),minX=Math.min(...all.map(p=>p.x)),maxX=Math.max(...all.map(p=>p.x)),minY=Math.min(...all.map(p=>p.y)),maxY=Math.max(...all.map(p=>p.y));
const canvas=createCanvas(320,320),ctx=canvas.getContext('2d'),scale=280/Math.max(maxX-minX,maxY-minY);
ctx.fillStyle='#1e282e';ctx.fillRect(0,0,320,320);
for(const t of triangles.sort((a,b)=>a.depth-b.depth)){
 ctx.beginPath();t.p.forEach((p,i)=>{const x=160+(p.x-(minX+maxX)/2)*scale,y=160-(p.y-(minY+maxY)/2)*scale;if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);});
 ctx.closePath();ctx.fillStyle=t.color;ctx.globalAlpha=t.opacity;ctx.fill();
}
fs.writeFileSync(new URL('../../sys/android/app/src/main/assets/catalog/rendered/reference_offroad.webp',import.meta.url),canvas.toBuffer('image/webp'));
