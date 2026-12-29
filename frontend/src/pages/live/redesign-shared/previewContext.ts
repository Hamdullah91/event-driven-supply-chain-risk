import {useEffect,useState} from "react";
import {resolveScenarioKey} from "../overview-redesign/overviewFixtures";
export function usePreviewContext() {
  const [params,setParams] = useState(()=>new URLSearchParams(window.location.hash.split("?")[1] ?? ""));
  useEffect(()=>{
    const sync=()=>setParams(new URLSearchParams(window.location.hash.split("?")[1] ?? ""));
    window.addEventListener("hashchange",sync);
    return ()=>window.removeEventListener("hashchange",sync);
  },[]);
  return {params,scenario:resolveScenarioKey(params.get("scenario"))};
}

export function navigatePreview(href:string){window.location.assign(href);}
