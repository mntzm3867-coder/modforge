([l,m,only])=>{const E=MF16_ENGINE;E.setProjectMeta({modName:'Test All',modId:'testall',modPackage:'com.example.testall',author:'ci',repoName:'testall'});E.setLoader(l);E.setMcVersion(m);E.clearFeatures();window.MF_LOADER="0.20.1";
const skipped={};const kinds=E.cards().map(c=>c.kind).filter(k=>E.loaderCardOk(k)&&!['modconvert','jar'].includes(k)&&(!only||k===only)&&(only==='addon'||k!=='addon'));
if(only==='addon'){const fx=["summon","spawn_aimed","lightning","beam","teleport","area_damage","ignite","iceburst","heal","rain"];
 const cap=(n,i)=>({id:'cap.'+n+i,slug:'object_object',name:n,nameAr:'قدرة '+i,effect:n,cooldownSec:'15',dmg:'6',radius:'5',durability:'100'});
 for(const m of ['A','B'])E.featureAdd('addon',{addon:{modId:m,modName:'TON 618 '+m,jar:'mod.jar',embedding:true,ownerName:'o',license:'MIT',profileFp:'',recipes:true,caps:fx.map(cap)}});}
else for(const k of kinds){const d=E.featureDefaults(k);const p={};
 for(const o of ['gen','loot','boss','trade','adv','recipe','recipeFurn']) if(d[o]&&['block','item'].includes(k)){p[o]=Object.assign({},d[o],{on:true});}
 if(p.recipe)p.recipe.slots=['iron_ingot','','','','stick','','','',''];
 if(p.recipeFurn)p.recipeFurn.input='iron_ingot';
 if(p.loot)p.loot.chests=['chests/simple_dungeon'];
 if(k==='food')p.effects=[{key:'MOVEMENT_SPEED',amplifier:1,amp:1,sec:10}];
 if(k==='brewing')p.effects=[{key:'MOVEMENT_SPEED',amplifier:1,amp:1,sec:30}];
 if(k==='itemmod'){const im=d.itemMod||d.im;p[d.itemMod?'itemMod':'im']=Object.assign({},im,{itemId:'shield',durability:500});}
 if(!E.featureAdd(k,p))skipped[k]='add';}
let v=E.validate();let tries=0;
while(!v.ok&&tries++<10){let hit=false;for(const k of kinds){for(const pr of v.problems){const ins=E.instances(k);if(ins.some(i=>i.slug&&pr.includes(i.slug))||(k==='gwweapon'&&pr.includes('الدمار'))||(k==='yjweapon'&&pr.includes('يوجيان'))){if(ins.length){E.removeFeatureAt(k,0);skipped[k]=pr;hit=true}}}}if(!hit)break;v=E.validate()}
if(!v.ok)return{problems:v.problems,skipped,kinds};
const g=E.generate(v.cfg,v.feats);const lj=E.libJarFilesFor(v.cfg,v.feats);let f=g.files;if(lj.files&&lj.files.length)f=f.filter(x=>!String(x.path).startsWith('libs/')).concat(lj.files);
const z=E.zipFiles(f);let s='';for(let i=0;i<z.length;i+=32768)s+=String.fromCharCode.apply(null,z.subarray(i,i+32768));return{zip:btoa(s),skipped,kinds,problems:g.problems}}