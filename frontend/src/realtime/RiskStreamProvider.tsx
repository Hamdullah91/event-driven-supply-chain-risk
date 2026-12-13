import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { adaptRiskStreamMessage } from "../api/adapters";
import { environment } from "../config/environment";
import { useUiStore } from "../state/uiStore";
import { reconnectDelayForAttempt, STABLE_CONNECTION_RESET_MS } from "./riskStreamBackoff";
import { RiskStreamContext, type RiskStreamConnectionState } from "./riskStreamContext";
import { invalidateAfterDeliveryGap, invalidateForRiskUpdate } from "./riskStreamInvalidation";
import { parseRiskStreamPayload } from "./riskStreamPayload";

export const MAX_RECONNECT_ATTEMPTS=8;
export function RiskStreamProvider({children}:{children:ReactNode}){
  const client=useQueryClient();
  const [connectionState,setConnectionState]=useState<RiskStreamConnectionState>("CONNECTING");
  const [lastUpdated,setLastUpdated]=useState<string>();
  const [deliveryGap,setDeliveryGap]=useState<number>();
  const [generation,setGeneration]=useState(0);
  const revision=useRef(0);
  useEffect(()=>{
    let disposed=false, socket:WebSocket|null=null, retryTimer:number|undefined, stableTimer:number|undefined, attempts=0;
    const clearStable=()=>{if(stableTimer!==undefined)window.clearTimeout(stableTimer);stableTimer=undefined;};
    const gap=()=>{setDeliveryGap(++revision.current);void invalidateAfterDeliveryGap(client);};
    const connect=()=>{
      retryTimer=undefined;
      if(disposed)return;
      const base=environment.wsBaseUrl.replace(/\/+$/,"");
      if(!base){setConnectionState("DISCONNECTED");return;}
      setConnectionState(attempts?"RECONNECTING":"CONNECTING");
      let current:WebSocket;
      try { current=new WebSocket(base+"/risk-stream"); }
      catch { setConnectionState("DISCONNECTED"); return; }
      socket=current;
      const active=()=>!disposed&&socket===current;
      current.onopen=()=>{
        if(!active())return;
        clearStable();
        if(revision.current>0)gap(); // reconcile the full disconnected interval, not only its start
        setConnectionState("CONNECTED");
        stableTimer=window.setTimeout(()=>{if(active())attempts=0;},STABLE_CONNECTION_RESET_MS);
      };
      current.onmessage=event=>{
        if(!active()||typeof event.data!=="string")return;
        const dto=parseRiskStreamPayload(event.data);
        if(!dto)return;
        const message=adaptRiskStreamMessage(dto);
        if(message.type==="connection.established"){setConnectionState("CONNECTED");return;}
        setLastUpdated(message.timestamp);
        useUiStore.getState().setNewRiskNotification({companyId:message.companyId,...(message.eventId?{eventId:message.eventId}:{}),timestamp:message.timestamp});
        void invalidateForRiskUpdate(client,message);
      };
      current.onerror=()=>{if(active())setConnectionState("ERROR");};
      current.onclose=()=>{
        if(!active())return;
        socket=null;clearStable();gap();
        if(attempts>=MAX_RECONNECT_ATTEMPTS){setConnectionState("DISCONNECTED");return;}
        attempts+=1;setConnectionState("RECONNECTING");
        retryTimer=window.setTimeout(connect,reconnectDelayForAttempt(attempts));
      };
    };
    // Defer the initial handshake until after the current effect setup/cleanup.
    // StrictMode development replay cancels the discarded setup before it opens a socket.
    retryTimer=window.setTimeout(connect,0);
    return ()=>{
      disposed=true;clearStable();
      if(retryTimer!==undefined)window.clearTimeout(retryTimer);
      if(socket){socket.onopen=null;socket.onmessage=null;socket.onerror=null;socket.onclose=null;socket.close();}
    };
  },[client,generation]);
  const value=useMemo(()=>({connectionState,lastUpdated,deliveryGap,
    acknowledgeGap:(seen:number)=>setDeliveryGap(current=>current===seen?undefined:current),
    reconnect:()=>setGeneration(n=>n+1)}),[connectionState,lastUpdated,deliveryGap]);
  return <RiskStreamContext.Provider value={value}>{children}</RiskStreamContext.Provider>;
}
