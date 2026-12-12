import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const grid="#344153", ink="#B4C3D4", accent="#60A5FA";
const tooltip={backgroundColor:"#141B24",border:"1px solid #344153",color:"#F2F5F8",borderRadius:6};
const tick={fill:ink,fontSize:11};
const timeLabel=(value: unknown)=>{const date=new Date(Number(value));return Number.isFinite(date.getTime())?date.toISOString().slice(0,10):"Unavailable";};

export function HistoryChart({data}:{data:{time:number;score:number|null;eventId:string}[]}) {
  const first=data[0]?.time,last=data.at(-1)?.time;
  const intraday=typeof first==="number"&&typeof last==="number"&&Number.isFinite(first)&&Number.isFinite(last)&&last-first<86400000;
  const axisLabel=(value:unknown)=>intraday&&Number.isFinite(Number(value))?new Date(Number(value)).toISOString().slice(11,16)+" UTC":timeLabel(value);
  return <div className="analytics-chart" data-testid="history-chart" aria-label="Event-derived reconstructed risk step chart">
    <ResponsiveContainer width="100%" height={260} minWidth={0}>
      <LineChart data={data} accessibilityLayer margin={{top:12,right:20,left:0,bottom:8}}>
        <CartesianGrid stroke={grid} strokeDasharray="3 4" vertical={false}/>
        <XAxis type="number" scale="time" dataKey="time" domain={["dataMin","dataMax"]} tick={tick} tickFormatter={axisLabel}/>
        <YAxis type="number" domain={[0,1]} ticks={[0,.25,.5,.75,1]} tick={tick} width={48}/>
        <Tooltip contentStyle={tooltip} labelStyle={{color:ink}} labelFormatter={value=>new Date(Number(value)).toISOString()} formatter={value=>[typeof value==="number"?value.toFixed(3):"Not available","Reconstructed risk"]}/>
        <Line dataKey="score" name="Reconstructed risk" type="stepAfter" stroke={accent} strokeWidth={2} dot={{r:3}} activeDot={{r:5}} connectNulls={false} isAnimationActive={false}/>
      </LineChart>
    </ResponsiveContainer>
  </div>;
}

export function HopChart({data,onSelect}:{data:{hop:number;label:string;count:number|null}[];onSelect:(hop:number)=>void}) {
  return <div className="analytics-chart" data-testid="hop-chart" aria-label="Unique affected companies by representative hop">
    <ResponsiveContainer width="100%" height={224} minWidth={0}>
      <BarChart data={data} accessibilityLayer margin={{top:12,right:20,left:0,bottom:8}}>
        <CartesianGrid stroke={grid} strokeDasharray="3 4" vertical={false}/>
        <XAxis dataKey="label" tick={tick}/><YAxis allowDecimals={false} tick={tick} width={44}/>
        <Tooltip contentStyle={tooltip} labelStyle={{color:ink}}/>
        <Bar dataKey="count" name="Unique returned companies" fill="#5CB7C9" radius={[4,4,0,0]} maxBarSize={56} isAnimationActive={false}
          onClick={(_,index)=>{const row=data[index];if(row?.count!==null&&row)onSelect(row.hop);}}/>
      </BarChart>
    </ResponsiveContainer>
  </div>;
}

export function ContributionChart({data,onSelect}:{data:{label:string;key:string;score:number|null}[];onSelect:(key:string)=>void}) {
  return <div className="analytics-chart" data-testid="contribution-chart" aria-label="Individual propagated risk contributions">
    <ResponsiveContainer width="100%" height={Math.max(180,data.length*40+50)} minWidth={0}>
      <BarChart data={data} layout="vertical" accessibilityLayer margin={{top:8,right:20,left:4,bottom:8}}>
        <CartesianGrid stroke={grid} strokeDasharray="3 4" horizontal={false}/>
        <XAxis type="number" domain={[0,1]} ticks={[0,.25,.5,.75,1]} tick={tick}/>
        <YAxis type="category" dataKey="label" width={150} tick={tick} interval={0}/>
        <Tooltip contentStyle={tooltip} labelStyle={{color:ink}} formatter={value=>[typeof value==="number"?value.toFixed(3):"Not available","Individual propagated risk"]}/>
        <Bar dataKey="score" name="Individual propagated risk" fill={accent} radius={[0,4,4,0]} isAnimationActive={false} maxBarSize={24}
          onClick={(_,index)=>{const row=data[index];if(row)onSelect(row.key);}}/>
      </BarChart>
    </ResponsiveContainer>
  </div>;
}
