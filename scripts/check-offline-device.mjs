// Exercise real WebCrypto using a virtual CTAP2.1 authenticator on loopback.
import {createRequire} from "node:module";
import assert from "node:assert/strict";
const {chromium}=createRequire(import.meta.url)("playwright-core");
const port=process.env.FINANSAS_SMOKE_PORT||"19485";
assert.match(port,/^\d+$/);
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||"/usr/bin/chromium"});
try{
  const page=await browser.newPage();
  const client=await page.context().newCDPSession(page);
  await client.send("WebAuthn.enable");
  await client.send("WebAuthn.addVirtualAuthenticator",{options:{
    protocol:"ctap2",ctap2Version:"ctap2_1",transport:"internal",hasResidentKey:true,
    hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true,hasPrf:true
  }});
  await page.goto("http://localhost:"+port+"/offline");
  const result=await page.evaluate(async()=>{
    const api=await import("/offline-store.js");
    const state={id:"demo",rev:0,key:await api.derive(crypto.randomUUID()),value:{demo:"sample"}};
    state.key.native=await api.registerDevice(state);
    await api.commit(state,state.value);
    const record=await api.read(state.id);
    const opened=await api.unlockDevice(state.id,record);
    await api.commit(opened,{demo:"updated"});
    let stale=false;
    try{await api.commit(state,state.value);}catch(e){stale=e.message==="STALE_TAB";}
    return {stale,original:state.value.demo,latest:(await api.unlockDevice(state.id,await api.read(state.id))).value.demo};
  });
  assert.deepEqual(result,{stale:true,original:"sample",latest:"updated"});
  console.log("Virtual WebAuthn PRF, decryption and stale tab protection OK");
}finally{await browser.close();}
