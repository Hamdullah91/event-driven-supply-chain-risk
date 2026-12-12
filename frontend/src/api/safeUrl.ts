/** Source links are untrusted backend text, never executable URL schemes. */
export function safeHttpUrl(value:unknown):string|undefined {
  if(typeof value!=="string"||!value.trim())return undefined;
  try{const url=new URL(value);return ["http:","https:"].includes(url.protocol)&&!url.username&&!url.password?url.href:undefined;}catch{return undefined;}
}
