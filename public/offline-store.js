// One encrypted document per local login. Revisions prevent stale tabs overwriting a receipt.
const encoder=new TextEncoder();
const random=size=>crypto.getRandomValues(new Uint8Array(size));
export async function profile(name){
  const hash=await crypto.subtle.digest("SHA-256",encoder.encode(name.trim().toLowerCase()));
  return Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,"0")).join("");
}
export async function derive(passphrase,salt=random(16)){
  const key=await crypto.subtle.importKey("raw",encoder.encode(passphrase),"PBKDF2",false,["deriveKey"]);
  const aes=await crypto.subtle.deriveKey({name:"PBKDF2",hash:"SHA-256",iterations:600000,salt},key,
    {name:"AES-GCM",length:256},true,["encrypt","decrypt"]);
  return {salt,aes};
}
function options(id,rev,iv){
  return {name:"AES-GCM",iv,additionalData:encoder.encode("finansas:1:"+id+":"+rev)};
}
export async function unlock(id,record,passphrase){
  const key=await derive(passphrase,record.salt);
  const data=await crypto.subtle.decrypt(options(id,record.rev,record.iv),key.aes,record.data);
  key.native=record.native;
  return {id,key,rev:record.rev,value:JSON.parse(new TextDecoder().decode(data))};
}
function transaction(id,change){
  return new Promise((resolve,reject)=>{
    const open=indexedDB.open("finansas-register",1);
    open.onupgradeneeded=()=>open.result.createObjectStore("profiles");
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{
      const db=open.result;
      const tx=db.transaction("profiles",change?"readwrite":"readonly");
      const store=tx.objectStore("profiles"),read=store.get(id);
      read.onsuccess=()=>{if(change)change(store,read.result,tx);};
      tx.onabort=()=>{db.close();reject(tx.error||Error("STALE_TAB"));};
      tx.oncomplete=()=>{db.close();resolve(read.result);};
    };
  });
}
export const read=id=>transaction(id);
export async function commit(state,value){
  const {id,key}=state,previous=state.rev,rev=previous+1,iv=random(12);
  const data=await crypto.subtle.encrypt(options(id,rev,iv),key.aes,encoder.encode(JSON.stringify(value)));
  await transaction(id,(store,current,tx)=>{
    if((current?.rev??0)!==previous)return tx.abort();
    store.put({rev,iv,data,salt:key.salt,native:key.native},id);
  });
  state.value=value;
  state.rev=rev;
  return data.byteLength;
}
export async function remove(state){
  await transaction(state.id,(store,current,tx)=>{
    if(current?.rev!==state.rev)return tx.abort();
    store.delete(state.id);
  });
}

// WebAuthn PRF supplies a wrapping key after local user verification. A plain
// WebAuthn assertion alone cannot decrypt a vault when the server is offline.
async function deviceKey(native){
  const assertion=await navigator.credentials.get({publicKey:{
    challenge:random(32),userVerification:"required",timeout:60000,
    allowCredentials:[{type:"public-key",id:native.id,transports:["internal"]}],
    extensions:{prf:{eval:{first:native.salt}}}
  }});
  const raw=assertion.getClientExtensionResults().prf?.results?.first;
  if(!raw)throw Error("PRF_UNAVAILABLE");
  return crypto.subtle.importKey("raw",raw,"AES-GCM",false,["wrapKey","unwrapKey"]);
}
const wrapOptions=(id,native)=>({name:"AES-GCM",iv:native.iv,additionalData:encoder.encode("device:"+id)});
export async function registerDevice(state){
  const credential=await navigator.credentials.create({publicKey:{
    challenge:random(32),rp:{name:"Finansas"},timeout:60000,
    user:{id:random(32),name:"Finansas "+state.id.slice(0,6),displayName:"Finansas · Caja local"},
    pubKeyCredParams:[{alg:-7,type:"public-key"},{alg:-257,type:"public-key"}],
    authenticatorSelection:{authenticatorAttachment:"platform",userVerification:"required",residentKey:"preferred"},
    extensions:{prf:{}}
  }});
  if(!credential.getClientExtensionResults().prf?.enabled)throw Error("PRF_UNAVAILABLE");
  const native={id:credential.rawId,salt:random(32),iv:random(12)};
  native.wrapped=await crypto.subtle.wrapKey("raw",state.key.aes,await deviceKey(native),wrapOptions(state.id,native));
  return native;
}
export async function unlockDevice(id,record){
  const {native,salt,rev,iv,data}=record;
  const aes=await crypto.subtle.unwrapKey("raw",native.wrapped,await deviceKey(native),wrapOptions(id,native),
    "AES-GCM",false,["encrypt","decrypt"]);
  const plain=await crypto.subtle.decrypt(options(id,rev,iv),aes,data);
  return {id,rev,key:{aes,salt,native},value:JSON.parse(new TextDecoder().decode(plain))};
}
