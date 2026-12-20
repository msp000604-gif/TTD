"use strict";
const $ = id => document.getElementById(id);
const video = $("webcam"), photo = $("photo"), size = $("size");
const MODEL_URL = "./model/";
let model, source, stream, generation = 0, facing = "environment";
function result(title, message) {
  $("title").textContent = title;
  $("message").textContent = message;
  $("scores").replaceChildren();
}
function buttons() {
  const live = source === video;
  $("start-btn").hidden = live;
  $("stop").hidden = $("controls").hidden = !source;
  $("flip").hidden = !live;
  $("scan").hidden = !source || !model;
  video.hidden = !live;
  photo.hidden = source !== photo;
  $("example").hidden = !!source;
  document.body.classList.toggle("active", !!source);
}
async function loadModel() {
  try {
    if (!window.tmImage || !window.tf) throw Error("library");
    model = await tmImage.load(MODEL_URL+"model.json", MODEL_URL+"metadata.json");
    $("status").textContent = "Model klaar · "+model.getTotalClasses()+" klassen";
    buttons();
    if(source) hint();
  } catch(e) {
    $("status").textContent = e.message === "library" ? "Bibliotheek niet geladen · controleer internet" : "Camera beschikbaar · controleer /model";
    console.warn(e);
  }
}
function hint() {
  result("Vul het groene kader",model ? "Houd het pedaal stil en druk op Scan pedaal." : "Voor herkenning moet het model geladen zijn. Voeg de drie modelbestanden toe en vernieuw de pagina.");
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
function match(label) {
  const key=label.toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g,"");
  if(key.includes("spdsl")) return ["Shimano SPD-SL","Shimano SPD-SL-plaatjes · 3 bouten"];
  if(key==="spd" || key==="shimanospd" || key==="shimanospdmtb")
    return ["Shimano SPD","Shimano SPD-plaatjes · 2 bouten"];
  if(key.includes("keo")) return ["LOOK Kéo","LOOK Kéo-plaatjes · 3 bouten"];
  return null;
}
$("scan").onclick = async ()=>{
  if(!model || !source) return;
  const id = generation, fraction = Number(size.value)/100;
  $("scan").disabled=true;
  result("Beeld analyseren…","");
  try {
    const crop=document.createElement("canvas");
    crop.width=crop.height=512;
    drawSquare(source,crop,fraction);
    const predictions=await model.predict(crop,false);
    if(id!==generation || fraction!==Number(size.value)/100) return;
    predictions.sort((a,b)=>b.probability-a.probability);
    const best=predictions[0], info=match(best.className);
    if(!info || !(best.probability>=0.90)) {
      result("Geen duidelijke match","Breng het klikvlak dichterbij of probeer een andere hoek.");
    } else {
      result("Waarschijnlijk "+info[0],info[1]+". Controleer het pedaalmodel en de zool voor je kiest.");
    }
    for(const item of predictions) {
      const row=document.createElement("div"), value=document.createElement("span");
      row.className="score";
      row.textContent=match(item.className)?.[0] || item.className;
      value.textContent=(100*item.probability).toFixed(1).replace(".",",")+"%";
      row.append(value);
      const bar=document.createElement("progress");
      bar.max=1; bar.value=item.probability;
      bar.setAttribute("aria-label",item.className);
      $("scores").append(row,bar);
    }
    $("label-container").scrollIntoView({block:"nearest"});
  } catch(e) {
    if(id===generation) result("Scan mislukt","Controleer je model en probeer opnieuw.");
    console.warn(e);
  } finally { $("scan").disabled=false; }
};
size.oninput=()=>{
  $("percent").textContent=size.value+"%";
  $("frame").style.width=$("frame").style.height=size.value+"%";
  hint();
};
$("start-btn").onclick=openCamera;
$("flip").onclick=()=>{facing=facing==="environment"?"user":"environment";openCamera()};
$("stop").onclick=closeInput;
$("fileBtn").onclick=()=>$("file").click();
window.addEventListener("pagehide",closeInput);
buttons();
loadModel();
