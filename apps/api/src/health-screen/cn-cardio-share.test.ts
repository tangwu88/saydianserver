import { afterEach, describe, expect, it, vi } from "vitest";
import { CnCardiovascularController } from "./cn-cardiovascular.controller";
import { RingExperienceService } from "../ring-experience/ring-experience.service";

afterEach(() => vi.unstubAllEnvs());
function fixture() {
  vi.stubEnv("DEPLOYMENT_SITE","cn");
  vi.stubEnv("SAY_RING_SHARING_ENABLED","true");
  vi.stubEnv("BUSINESS_WRITES_PAUSED","false");
  const flags={cardiovascularEnabled:true,cardiovascularAiEnabled:false,hideAi:true};
  const db:any={appSetting:{findUnique:async()=>({value:{enabled:true}}),findFirst:async()=>({value:flags})},ringShare:{upsert:vi.fn(async({create}:any)=>({...create,id:"fixture-share"}))}};
  const view:any={inputDigest:"a".repeat(64),reportStale:false,report:{id:"private-report",status:"READY"},shareCard:{date:"2026-12-02",age:46,risk10yPercent:.5,insight:null}};
  const screen:any={handle:(fn:any)=>fn(),cardiovascularRiskAge:vi.fn(async()=>view)};
  const ring=new RingExperienceService(db);
  const controller=new CnCardiovascularController(screen,db,ring,{} as never);
  const payload={days:7,inputDigest:view.inputDigest,reportId:null,token:"A".repeat(43),note:"一起记录"};
  const call=(input:any=payload)=>controller.share({id:"member"} as never,{requestId:"fixture-request"} as never,input);
  return {flags,db,screen,view,payload,call,ring};
}
describe("CN verified cardiovascular sharing",()=>{
 it("shares server-selected thirty-year risk without inventing heart age",async()=>{
  const h=fixture();h.view.shareCard={date:'2026-12-04',age:null,risk10yPercent:null,risk30yPercent:5.88,insight:null};
  await h.call({...h.payload,cancerHistory:false,risk30yPercent:99});
  expect(h.screen.cardiovascularRiskAge.mock.calls[0][1]).toMatchObject({cancerHistory:'false'});
  expect(h.db.ringShare.upsert.mock.calls[0][0].create.snapshot.fields).toEqual([{key:'risk30yPercent',value:5.88}]);
 });
 it.each(['false',null,0])("rejects ambiguous young eligibility %s",async cancerHistory=>{
  const h=fixture();await expect(h.call({...h.payload,cancerHistory})).rejects.toMatchObject({status:400});
  expect(h.db.ringShare.upsert).not.toHaveBeenCalled();
 });
 it("uses server results and the CN product while independent AI is closed",async()=>{
  const h=fixture();await h.call({...h.payload,age:999,risk10yPercent:99});
  expect(h.db.ringShare.upsert.mock.calls[0][0].create).toMatchObject({product:"saydian-app-cn",ownerId:"member",snapshot:{kind:"cardiovascular",fields:[{key:"heartAge",value:46},{key:"risk10yPercent",value:.5}]}});
  expect(h.screen.cardiovascularRiskAge.mock.calls[0][4]).toBe("saydian-app-cn");
 });
 it("does not change the default Say Ring service product",async()=>{
  const h=fixture();await h.ring.createCardiovascularShare("member",h.payload.token,"",async()=>h.view.shareCard);
  expect(h.db.ringShare.upsert.mock.calls[0][0].create.product).toBe("say-ring");
 });
 it.each(["0".repeat(64),"b".repeat(64)])("rejects changed input digest %s",async inputDigest=>{
  const h=fixture();await expect(h.call({...h.payload,inputDigest})).rejects.toMatchObject({status:409});expect(h.db.ringShare.upsert).not.toHaveBeenCalled();
 });
 it("requires the matching report when CN AI is enabled",async()=>{
  const h=fixture();h.flags.cardiovascularAiEnabled=true;
  await expect(h.call()).rejects.toMatchObject({status:409});
  await h.call({...h.payload,reportId:"private-report"});
  expect(h.db.ringShare.upsert).toHaveBeenCalledTimes(1);
 });
 it("rejects a disabled CN feature without touching sharing",async()=>{
  const h=fixture();h.flags.cardiovascularEnabled=false;
  await expect(h.call()).rejects.toMatchObject({status:404});expect(h.screen.cardiovascularRiskAge).not.toHaveBeenCalled();
 });
 it("rejects an unsupported period",async()=>{
  const h=fixture();await expect(h.call({...h.payload,days:365})).rejects.toMatchObject({status:400});
 });
 it.each(["cardiovascularAge","eventRisk"])("does not widen a legacy single-result preview %s",async kind=>{
  const h=fixture();await expect(h.call({...h.payload,kind})).rejects.toMatchObject({status:400});expect(h.db.ringShare.upsert).not.toHaveBeenCalled();
 });

});
