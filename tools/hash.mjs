#!/usr/bin/env node
// Cloudflare Pages asset hashes for tools/deploy.py.
// hashFile (wrangler): blake3(base64(contents) + extension).hex.slice(0,32)
// Usage: node tools/hash.mjs <dist-dir>  -> JSON {"/rel/path": "hash32", ...}
import fs from "node:fs";
import path from "node:path";

const IV = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
const MSG_PERMUTATION = [2,6,3,10,7,0,4,13,1,11,12,5,9,14,15,8];
const CHUNK_START=1, CHUNK_END=2, PARENT=4, ROOT=8;
const rotr=(x,n)=>((x>>>n)|(x<<(32-n)))>>>0;
function g(s,a,b,c,d,mx,my){
  s[a]=(s[a]+s[b]+mx)>>>0; s[d]=rotr(s[d]^s[a],16);
  s[c]=(s[c]+s[d])>>>0;   s[b]=rotr(s[b]^s[c],12);
  s[a]=(s[a]+s[b]+my)>>>0; s[d]=rotr(s[d]^s[a],8);
  s[c]=(s[c]+s[d])>>>0;   s[b]=rotr(s[b]^s[c],7);
}
function roundFn(s,m){
  g(s,0,4,8,12,m[0],m[1]); g(s,1,5,9,13,m[2],m[3]);
  g(s,2,6,10,14,m[4],m[5]); g(s,3,7,11,15,m[6],m[7]);
  g(s,0,5,10,15,m[8],m[9]); g(s,1,6,11,12,m[10],m[11]);
  g(s,2,7,8,13,m[12],m[13]); g(s,3,4,9,14,m[14],m[15]);
  return s;
}
const permute=m=>MSG_PERMUTATION.map(i=>m[i]);
function wordsFromBlock(block){
  const w=[]; for(let i=0;i<16;i++) w.push(block.readUInt32LE(i*4)); return w;
}
function compress(cv,block,counter,blockLen,flags){
  let m=wordsFromBlock(block);
  const s=[...cv,IV[0],IV[1],IV[2],IV[3],counter>>>0,Math.floor(counter/2**32)>>>0,blockLen,flags];
  roundFn(s,m);
  for(let r=0;r<6;r++){ m=permute(m); roundFn(s,m); }
  for(let i=0;i<8;i++){ s[i]=(s[i]^s[i+8])>>>0; s[i+8]=(s[i+8]^cv[i])>>>0; }
  return s;
}
// Output object: {cv, block, counter, blockLen, flags}
const chainingValue=o=>compress(o.cv,o.block,o.counter,o.blockLen,o.flags).slice(0,8);
function rootBytes(o,n){
  const out=Buffer.alloc(n); let written=0, counter=0;
  while(written<n){
    const words=compress(o.cv,o.block,counter,o.blockLen,o.flags|ROOT);
    for(const w of words){ if(written>=n)break; const b=Buffer.alloc(4); b.writeUInt32LE(w>>>0); b.copy(out,written,0,Math.min(4,n-written)); written+=4; }
    counter++;
  }
  return out;
}
function chunkOutput(input,chunkCounter,flags){
  let cv=[...IV]; let blocks=0; let offset=0;
  while(input.length-offset>64){
    const block=input.subarray(offset,offset+64);
    const f=flags|(blocks===0?CHUNK_START:0);
    cv=compress(cv,block,chunkCounter,64,f).slice(0,8);
    blocks++; offset+=64;
  }
  const rest=input.subarray(offset);
  const block=Buffer.alloc(64); rest.copy(block);
  const f=flags|(blocks===0?CHUNK_START:0)|CHUNK_END;
  return {cv,block,counter:chunkCounter,blockLen:rest.length,flags:f};
}
function parentOutput(leftCv,rightCv,flags){
  const block=Buffer.alloc(64);
  leftCv.forEach((w,i)=>block.writeUInt32LE(w>>>0,i*4));
  rightCv.forEach((w,i)=>block.writeUInt32LE(w>>>0,32+i*4));
  return {cv:[...IV],block,counter:0,blockLen:64,flags:flags|PARENT};
}
function subtreeOutput(input,chunkCounter,flags){
  if(input.length<=1024) return chunkOutput(input,chunkCounter,flags);
  // largest power-of-two number of chunks strictly less than total
  let leftChunks=1; while(leftChunks*2*1024<input.length) leftChunks*=2;
  const leftLen=leftChunks*1024;
  const leftCv=chainingValue(subtreeOutput(input.subarray(0,leftLen),chunkCounter,flags));
  const rightCv=chainingValue(subtreeOutput(input.subarray(leftLen),chunkCounter+leftChunks,flags));
  return parentOutput(leftCv,rightCv,flags);
}
export function blake3Hex(data){
  const input=Buffer.isBuffer(data)?data:Buffer.from(String(data),"utf8");
  return rootBytes(subtreeOutput(input,0,0),32).toString("hex");
}
export function hashFile(filepath){
  const contents=fs.readFileSync(filepath);
  const extension=path.extname(filepath).substring(1);
  return blake3Hex(contents.toString("base64")+extension).slice(0,32);
}
if(import.meta.url===`file://${process.argv[1]}`){
  if(process.argv[2]==="--selftest"){
    const empty=blake3Hex("");
    console.log("blake3('')",empty);
    if(empty!=="af1349b9f5f9a1a6a0404dea36dcc9499bcb25c9adc112b7cc9a93cae41f3262")process.exit(1);
    console.log("blake3('abc')",blake3Hex("abc"));
    console.log("blake3(1024 zero bytes)",blake3Hex(Buffer.alloc(1024)));
    console.log("blake3(2048 zero bytes)",blake3Hex(Buffer.alloc(2048)));
    process.exit(0);
  }
  const dist=process.argv[2];
  if(!dist){console.error("usage: node tools/hash.mjs <dist-dir>");process.exit(2)}
  const hashes={};
  const walk=dir=>{for(const e of fs.readdirSync(dir,{withFileTypes:true})){
    const p=path.join(dir,e.name);
    if(e.isDirectory())walk(p);
    else hashes["/"+path.relative(dist,p)]=hashFile(p);
  }};
  walk(dist);
  console.log(JSON.stringify(hashes));
}
