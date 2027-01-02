import {useEffect,useState} from "react";
export function liveEventsHref(eventId?:string){
  return "#/experiment/live/events"+(eventId?"?"+new URLSearchParams({eventId}).toString():"");
}
export const liveIntelligenceHref="#/experiment/live/intelligence";
export function useLiveEventId(){
  const read=()=>new URLSearchParams(window.location.hash.split("?")[1]??"").get("eventId")??undefined;
  const [id,setId]=useState(read);
  useEffect(()=>{const sync=()=>setId(read());window.addEventListener("hashchange",sync);return()=>window.removeEventListener("hashchange",sync);},[]);
  return id;
}
export function liveHref(page:string,params:Record<string,string|number|undefined>={}){
  const query=new URLSearchParams();
  for(const [key,value] of Object.entries(params))if(value!==undefined&&value!=="")query.set(key,String(value));
  return "#/experiment/live/"+page+(query.size?"?"+query.toString():"");
}
export function useLiveParams(){
  const read=()=>new URLSearchParams(window.location.hash.split("?")[1]??"");
  const [params,setParams]=useState(read);
  useEffect(()=>{const sync=()=>setParams(read());window.addEventListener("hashchange",sync);return()=>window.removeEventListener("hashchange",sync);},[]);
  return params;
}
export function liveDepth(value:string|null):1|2|3{return value==="1"?1:value==="2"?2:3;}
export function parseHopCap(value:string|null):1|2|3{return value==="1"?1:value==="2"?2:3;}
export function parseStructureDepth(value:string|null):1|2|3{return value==="2"?2:value==="3"?3:1;}
export function liveCompanyHref(id:string,opts?:{maxHops?:1|2|3;eventId?:string}){
  return liveHref("companies",{companyId:id,maxHops:opts?.maxHops,eventId:opts?.eventId});
}
export function liveImpactHref(id:string,maxHops:1|2|3=3){
  return liveHref("network",{mode:"impact",eventId:id,maxHops});
}
