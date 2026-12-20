"use strict";
const $ = id => document.getElementById(id);
const video = $("webcam"), photo = $("photo");
const MODEL_URL = "./model/";
let model, source, stream, generation = 0, facing = "environment";
function result(title, message) {
  $("product").hidden=true; $("link").removeAttribute("href"); $("tag").textContent="Jouw scan";
  $("title").textContent = title;
  $("message").textContent = message;
  $("scores").replaceChildren();
}
function buttons() {
  const live = source === video;
  $("start-btn").hidden = live;
  $("stop").hidden = !source;
  $("flip").hidden = !live;
  $("scan").hidden = !source || !model;
  video.hidden = !live;
  photo.hidden = source !== photo;
  document.body.classList.toggle("active", !!source);
}
async function loadModel() {
  try {
    if (!window.tmImage || !window.tf) throw Error("library");
    model = await tmImage.load(MODEL_URL+"model.json", MODEL_URL+"metadata.json?v=2");
    $("status").textContent = "Scanner klaar";
    buttons();
    if(source) hint();
  } catch(e) {
    $("status").textContent = e.message === "library" ? "Bibliotheek niet geladen · controleer internet" : "Camera beschikbaar · controleer /model";
    console.warn(e);
  }
}
function hint() {
  result("Vul het scankader",model ? "Houd het pedaal stil en druk op Scan pedaal." : "Voor herkenning moet het model geladen zijn. Voeg de drie modelbestanden toe en vernieuw de pagina.");
}
function closeInput() {
  generation++;
  stream?.getTracks().forEach(track=>track.stop());
  stream = source = null;
  video.srcObject = null;
  photo.getContext("2d").clearRect(0,0,900,900);
  buttons();
  result("Klaar om te starten","Open de camera of kies een foto.");
}
async function openCamera() {
  closeInput();
  const id = generation;
  if (!navigator.mediaDevices?.getUserMedia) {
    result("Camera niet beschikbaar","Open de HTTPS-link in Safari of Chrome, of kies een foto.");
    return;
  }
  result("Camera openen…","Geef je browser toestemming om de camera te gebruiken.");
  try {
    const next = await navigator.mediaDevices.getUserMedia({
      audio:false, video:{facingMode:{ideal:facing},width:{ideal:1920},height:{ideal:1080}}
    });
    if(id!==generation) return next.getTracks().forEach(t=>t.stop());
    stream = next;
    video.srcObject = stream;
    const track = stream.getVideoTracks()[0];
    track.onended = ()=>{if(stream===next) closeInput()};
    await video.play();
    if(id!==generation) return;
    source = video;
    buttons(); hint();
  } catch(e) {
    if(id!==generation) return;
    closeInput();
    result("Camera niet geopend",e.name==="NotAllowedError"?
      "Sta cameratoegang toe in je browserinstellingen of kies een foto.":
      "Controleer of de camera vrij is of kies een foto.");
  }
}
// Match the centered square shown by object-fit: cover.
function drawSquare(input, canvas, fraction) {
  const w = input.videoWidth || input.naturalWidth || input.width;
  const h = input.videoHeight || input.naturalHeight || input.height;
  const side = Math.min(w,h)*fraction;
  if(!side) throw Error("Geen beeld");
  canvas.getContext("2d").drawImage(input,(w-side)/2,(h-side)/2,side,side,
    0,0,canvas.width,canvas.height);
}
$("file").onchange = async event=>{
  const file=event.target.files[0];
  if(!file) return;
  event.target.value="";
  closeInput();
  const id=generation, url=URL.createObjectURL(file);
  try {
    const img=new Image();
    img.src=url;
    await img.decode();
    if(id!==generation) return;
    drawSquare(img,photo,1);
    source=photo;
    buttons(); hint();
  } catch {
    if(id===generation) result("Foto niet leesbaar","Probeer een JPG- of PNG-bestand.");
  } finally { URL.revokeObjectURL(url); }
};
const products = {
  keo: {
    name:"LOOK Kéo", cleat:"LOOK Kéo Grip", spec:"3 bouten · grijs · 4,5° speling",
    warning:"Kies Kéo als je pedaal die aanduiding heeft. LOOK Delta en Shimano SPD-SL lijken erop, maar passen niet. Controleer of je schoen drie bevestigingsgaten in een driehoek heeft.",
    url:"https://www.lookcycle.com/en/products/keo-grip-2-cleats"
  },
  spd: {
    name:"Shimano SPD", cleat:"Shimano SM-SH51", spec:"2 bouten · uitklikken in één richting",
    warning:"Controleer of je schoen een tweeboutsbevestiging voor SPD heeft. Met de SM-SH51 klik je uit door je hiel naar buiten te draaien. SPD-SL-plaatjes passen niet.",
    url:"https://bike.shimano.com/nl-BE/products/service-and-upgrade-parts/pdp.P-ISMSH51.html"
  },
  sl: {
    name:"Shimano SPD-SL", cleat:"Shimano SM-SH11", spec:"3 bouten · geel · 6° speling",
    warning:"Controleer de aanduiding SPD-SL op je pedaal en de drie bevestigingsgaten op je schoen. LOOK Kéo heeft ook drie bouten, maar het kliksysteem verschilt. Gewone SPD-plaatjes passen evenmin.",
    url:"https://bike.shimano.com/nl-BE/products/service-and-upgrade-parts/pdp.P-ISMSH11.html"
  }
};
function identify(label,index){
  const raw=label.trim().toLowerCase();
  // The original export abbreviates its third class. Check before removing punctuation.
  if(index===2 && /^shimano\s*spd\s*(\.\.\.|…)$/.test(raw)) return products.sl;
  const key=raw.normalize("NFD").replace(/[^a-z0-9]/g,"");
  if(["shimanospdsl","spdsl"].includes(key)) return products.sl;
  if(["shimanospd","spd","shimanospdmtb"].includes(key)) return products.spd;
  if(["lookkeo","keo"].includes(key)) return products.keo;
  return null;
}
const formatScore=p=>p.toLocaleString("nl-BE",{style:"percent",maximumFractionDigits:1});
function display(predictions){
  const ranked=predictions.map((p,i)=>({product:identify(p.className,i),score:p.probability}));
  if(ranked.length!==3 || ranked.some(x=>!x.product || !Number.isFinite(x.score)) ||
      new Set(ranked.map(x=>x.product)).size!==3){
    result("Controleer het model","Controleer of de drie klassen in metadata.json uniek zijn en overeenkomen met de getrainde volgorde.");
    return;
  }
  ranked.sort((a,b)=>b.score-a.score);
  const {product,score}=ranked[0];
  if(score>=0.70 && score-ranked[1].score>=0.45){
    result(product.name,"Een passend schoenplaatje voor dit systeem");
    $("tag").textContent="Modelscore "+formatScore(score);
    $("cleat").textContent=product.cleat;
    $("spec").textContent=product.spec;
    $("warning").textContent=product.warning;
    $("link").href=product.url;
    $("product").hidden=false;
  } else {
    result("Nog geen duidelijke match","Toon het klikvlak van bovenaf. Kom dichterbij en scan opnieuw.");
    for(const entry of ranked){
      const row=document.createElement("div"),value=document.createElement("span");
      row.className="score";
      row.textContent=entry.product.name;
      value.textContent=formatScore(entry.score);
      row.append(value);
      const bar=document.createElement("progress");
      bar.max=1; bar.value=entry.score;
      bar.setAttribute("aria-label",entry.product.name);
      $("scores").append(row,bar);
    }
  }
}
$("scan").onclick = async ()=>{
  if(!model || !source) return;
  const id=generation;
  $("scan").disabled=true;
  result("Beeld analyseren…","");
  try {
    const crop=document.createElement("canvas");
    crop.width=crop.height=224;
    drawSquare(source,crop,0.8);
    const predictions=await model.predict(crop,false);
    if(id!==generation) return;
    display(predictions);
    $("answer").scrollIntoView({block:"nearest"});
  } catch(e) {
    if(id===generation) result("Scan mislukt","Houd het pedaal stil en probeer opnieuw.");
    console.warn(e);
  } finally { $("scan").disabled=false; }
};
$("start-btn").onclick=openCamera;
$("flip").onclick=()=>{facing=facing==="environment"?"user":"environment";openCamera()};
$("stop").onclick=closeInput;
$("fileBtn").onclick=()=>$("file").click();
window.addEventListener("pagehide",closeInput);
buttons();
loadModel();
